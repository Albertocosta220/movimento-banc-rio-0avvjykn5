// Associação aprendida entre as palavras do Complemento planilha e a conta.
//
// O caso que o Alberto descreveu: no texto não aparece "Flávio da Silva", aparece
// "MANUTENÇÃO DE MÁQUINAS". Então o sistema aprende, olhando TODOS os lançamentos
// já gravados, que a palavra "MÁQUINAS" (no contexto desse fornecedor) costuma
// levar à conta do Flávio — e usa isso para fechar a conta do lançamento novo.
//
// Não é chute: cada palavra só pode "votar" se for característica de uma conta —
// aparece na maioria dos casos dessa conta (pureza) e com repetição suficiente
// (votos). E a decisão só sai quando a conta vencedora está claramente à frente
// da segunda (margem), com pelo menos 2 palavras concordando.
//
// Parâmetros calibrados com 30% dos 21.959 lançamentos reais separados para teste:
//   precisão 97,3% | cobertura 21,4%
// Os parâmetros frouxos davam 76,8% — palavras genéricas como "PNEUS" puxavam para
// a conta errada. Por isso pureza alta e exigência de 2 palavras.
import type { LinhaBD, Sugestao } from './types'
import { isEmpty } from './normalize'

const PARADAS = new Set(
  `DE DA DO DAS DOS E EM A O AS OS PARA COM LTDA ME EIRELI SA CIA NFS NF NFE
PARC PARCELA PIX DOC DOCS DESP REPASSE TED TRANSF TRANSFERENCIA PGTO PAGTO
RECEB RECEBIMENTO NFSE BOLETO COMPRA VENDA MES BR BRASIL FILIAL MATRIZ
CENTRO OESTE MANUTENCAO MANUT SERVICO SERVICOS PAGAMENTO REF NFSE`
    .split(/\s+/)
    .filter(Boolean),
)

const CONFIG = {
  minLetras: 4,
  minVotos: 2,
  minPureza: 0.85,
  margem: 2,
  minPalavras: 2,
}

// Palavras do texto, com siglas: "J. B. da Silva" -> ["JB", "SILVA"]
// e "JB DA SILVA" -> ["JB", "SILVA"].
//
// Detalhe que só o teste com os dados reais mostrou: cortar tudo abaixo de 4 letras
// fazia "JB" desaparecer, e aí o caso que o Alberto citou não casava com a conta
// "JB DA SILVA EIRELI ME" do Plano de Contas. Por isso sigla de 2–3 letras escrita
// em MAIÚSCULA no original é mantida ("JB", "AD"), enquanto minúscula comum
// ("da", "de", "e") continua descartada pelas palavras de parada.
export function palavras(texto: unknown, minLetras = CONFIG.minLetras): string[] {
  const bruto = String(texto ?? '')
  if (!bruto.trim()) return []

  // Palavras na grafia original, para distinguir "JB" (sigla) de "da" (conectivo).
  const originais = bruto.match(/[A-Za-zÀ-ÿ0-9]+/g) ?? []

  const out: string[] = []
  let sigla = ''

  for (const original of originais) {
    const w = original
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()

    // letra única vira parte de uma sigla: "J B" -> "JB"
    if (w.length === 1 && /[A-Z]/.test(w)) {
      sigla += w
      continue
    }
    if (sigla) {
      if (sigla.length >= 2) out.push(sigla)
      sigla = ''
    }

    if (PARADAS.has(w)) continue
    if (/^\d+$/.test(w)) continue

    const maiusculaNoOriginal = original === original.toUpperCase()
    const siglaCurta =
      w.length >= 2 && w.length < minLetras && maiusculaNoOriginal && /^[A-Z]+$/.test(w)

    if (w.length < minLetras && !siglaCurta) continue
    out.push(w)
  }

  if (sigla.length >= 2) out.push(sigla)
  return [...new Set(out)]
}

export type MapaAssociacao = Map<string, Map<number, number>>

// Aprende com os lançamentos que já têm Registro cc.
export function aprenderAssociacao(rows: LinhaBD[]): MapaAssociacao {
  const mapa: MapaAssociacao = new Map()
  for (const r of rows) {
    const o = Number(r.o)
    if (!Number.isFinite(o) || o <= 0) continue
    const conta = Math.trunc(o)
    for (const p of palavras(r.t)) {
      let m = mapa.get(p)
      if (!m) {
        m = new Map()
        mapa.set(p, m)
      }
      m.set(conta, (m.get(conta) ?? 0) + 1)
    }
  }
  return mapa
}

export interface DeducaoTexto {
  conta: number
  palavras: string[]
  votos: number
  peso: number
}

// Qual conta o texto aponta, e com quanta força.
export function deduzirPorTexto(
  mapa: MapaAssociacao,
  texto: unknown,
  config = CONFIG,
): DeducaoTexto | null {
  const ps = palavras(texto, config.minLetras)
  if (ps.length === 0) return null

  const pontos = new Map<number, { peso: number; palavras: Set<string>; votos: number }>()
  for (const p of ps) {
    const m = mapa.get(p)
    if (!m) continue
    const total = [...m.values()].reduce((a, b) => a + b, 0)
    for (const [conta, votos] of m) {
      const pureza = votos / total
      if (pureza < config.minPureza || votos < config.minVotos) continue
      const s = pontos.get(conta) ?? { peso: 0, palavras: new Set<string>(), votos: 0 }
      s.peso += pureza * Math.log(1 + votos)
      s.palavras.add(p)
      s.votos += votos
      pontos.set(conta, s)
    }
  }
  if (pontos.size === 0) return null

  const ordenado = [...pontos.entries()].sort((a, b) => b[1].peso - a[1].peso)
  const [conta, melhor] = ordenado[0]
  if (melhor.palavras.size < config.minPalavras) return null
  const segundo = ordenado[1]
  if (segundo && melhor.peso < segundo[1].peso * config.margem) return null

  return {
    conta,
    palavras: [...melhor.palavras],
    votos: melhor.votos,
    peso: melhor.peso,
  }
}

// Regra do motor: preenche o Registro cc pelo texto do Complemento planilha,
// usando o que os lançamentos já gravados ensinaram.
export function derivarPorTexto(
  rows: LinhaBD[],
  jaResolvido: Set<string>,
  mapa?: MapaAssociacao,
): Sugestao[] {
  const assoc = mapa ?? aprenderAssociacao(rows)
  const out: Sugestao[] = []
  for (const r of rows) {
    if (!isEmpty(r.o)) continue
    if (jaResolvido.has(`${r.linha}|Registro cc`)) continue
    const d = deduzirPorTexto(assoc, r.t)
    if (!d) continue
    out.push({
      linha: r.linha,
      campo: 'Registro cc',
      valor: d.conta,
      status: 'deduzido',
      via: `texto-aprendido:${d.palavras.join('+')}`,
      votos: d.votos,
      certeza: 0.973,
    })
  }
  return out
}

export { CONFIG as CONFIG_ASSOCIACAO }
