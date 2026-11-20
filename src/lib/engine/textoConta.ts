// Casamento entre o texto do Complemento planilha (coluna T) e as contas do Plano.
//
// A regra do Alberto: o Complemento planilha é sempre texto; se a parte do texto
// condiz com uma conta do Plano de Contas, e essa conta tem uma reduzida, então
// essa reduzida é o Registro cc — a conta "fecha".
//
// O que a medição mostrou nos 21.959 lançamentos reais (e por que isto NÃO preenche
// sozinho, só sugere): o texto da coluna T costuma trazer MAIS DE UM nome —
//   "040 OFICINA DE FREIOS - NFS 62 - PARCELA 01/04 - (58.424.917/0001-01 POTENCIAL FREIOS - PIX)"
// traz a nota ("040 FREIOS", conta 3795) e o favorecido ("POTENCIAL FREIOS", conta
// 3924). Casar por texto puro acerta só ~5% das vezes: é ambíguo por natureza.
//
// Então o texto serve para duas coisas, ambas úteis:
//   1. REFERÊNCIA: mostra as contas do Plano que casam com o texto, para o contador
//      confirmar com um clique (com "J. B. da Silva" casando "JB DA SILVA").
//   2. CONFIRMAÇÃO: quando o texto e a contrapartida (AD/AE) apontam a MESMA conta,
//      aí sim "fecha a conta" — as duas fontes independentes concordam.
import type { ContaPlano } from './types'

// Tokens com tratamento de iniciais: "J. B. da Silva" -> ["JB", "SILVA"].
// É o caso que o Alberto citou e que um tokenizador comum perde.
export function tokenizar(s: unknown): string[] {
  const base = String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!base) return []

  const IGNORAR = new Set(
    'DE DA DO DAS DOS E EM A O AS OS PARA COM LTDA ME EIRELI SA CIA NFS NF NFE PARC PARCELA PIX DOC DOCS DESP REPASSE TED TRANSF PGTO PAGTO RECEB NFSE BOLETO COMPRA VENDA MES BR BRASIL FILIAL MATRIZ'.split(
      ' ',
    ),
  )

  const palavras = base.split(' ')
  const out: string[] = []
  let sigla = ''
  for (const w of palavras) {
    // letra única vira parte de uma sigla: "J B" -> "JB"
    if (w.length === 1 && /[A-Z]/.test(w)) {
      sigla += w
      continue
    }
    if (sigla) {
      out.push(sigla)
      sigla = ''
    }
    if (IGNORAR.has(w)) continue
    if (/^\d+$/.test(w)) continue
    if (w.length < 2) continue
    out.push(w)
  }
  if (sigla) out.push(sigla)
  return [...new Set(out)]
}

// Iguais, ou um é prefixo do outro com pelo menos 4 letras ("SILVA"/"SILVANA").
// Siglas e palavras curtas só contam se forem idênticas.
function parecido(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length <= 3 || b.length <= 3) return false
  const menor = Math.min(a.length, b.length)
  if (menor < 4) return false
  let i = 0
  while (i < menor && a[i] === b[i]) i++
  return i >= 4
}

export interface ContaComTokens extends ContaPlano {
  reduzida: number
  tk: string[]
}

export interface IndiceTexto {
  contas: ContaComTokens[]
  porToken: Map<string, Set<number>>
}

export function indexarContas(plano: ContaPlano[]): IndiceTexto {
  const contas: ContaComTokens[] = []
  for (const c of plano) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida) || c.reduzida <= 0) continue
    const tk = tokenizar(c.descricao)
    if (tk.length === 0) continue
    contas.push({ ...c, reduzida: Math.trunc(c.reduzida), tk })
  }
  const porToken = new Map<string, Set<number>>()
  contas.forEach((c, i) => {
    for (const t of c.tk) {
      let s = porToken.get(t)
      if (!s) {
        s = new Set()
        porToken.set(t, s)
      }
      s.add(i)
    }
  })
  return { contas, porToken }
}

export interface CasamentoTexto {
  conta: ContaComTokens
  cobertura: number // fração dos tokens da conta encontrados no texto
  tokens: number // quantos tokens tem o nome da conta (nomes maiores são mais específicos)
  ambiguo: boolean // outra conta empatou com reduzida diferente
}

// Contas do Plano cujo nome aparece no texto, da mais específica para a menos.
export function contasNoTexto(
  indice: IndiceTexto,
  texto: unknown,
  coberturaMinima = 0.75,
): CasamentoTexto[] {
  const T = tokenizar(texto)
  if (T.length === 0) return []

  // só contas que compartilham ao menos um token
  const candidatas = new Set<number>()
  for (const t of T) {
    for (const i of indice.porToken.get(t) ?? []) candidatas.add(i)
    // também procura tokens parecidos (prefixo), para "OFICINA" x "OFICINAS"
    for (const [chave, idxs] of indice.porToken) {
      if (parecido(t, chave)) for (const i of idxs) candidatas.add(i)
    }
  }

  const out: CasamentoTexto[] = []
  for (const i of candidatas) {
    const c = indice.contas[i]
    let acertos = 0
    for (const w of c.tk) if (T.some((x) => parecido(x, w))) acertos++
    const cobertura = acertos / c.tk.length
    if (cobertura < coberturaMinima) continue
    out.push({ conta: c, cobertura, tokens: c.tk.length, ambiguo: false })
  }

  // mais coberto primeiro; entre iguais, o nome mais longo é mais específico
  out.sort((a, b) => b.cobertura - a.cobertura || b.tokens - a.tokens)

  // marca ambiguidade: mesmo grau de cobertura e mesmo tamanho, contas diferentes
  for (const r of out) {
    const empatadas = out.filter((x) => x.cobertura === r.cobertura && x.tokens === r.tokens)
    if (new Set(empatadas.map((x) => x.conta.reduzida)).size > 1) r.ambiguo = true
  }
  return out
}
