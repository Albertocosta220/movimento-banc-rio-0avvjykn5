// CONFLITO ENTRE PLANILHA E SISTEMA
//
// A regra que o Alberto definiu, e que este módulo implementa:
//
//   • o que foi alterado NO SISTEMA nunca é substituído pela planilha;
//   • o que foi alterado NA PLANILHA substitui o valor do sistema;
//   • o que é novo na planilha é inserido.
//
// Como se distingue um caso do outro: toda alteração feita no sistema passa por
// `salvarDecisao`, que grava na loja `decisoes` com data/hora, presa à chave natural
// (SEQ:<seq>). Então, na hora de importar, o sistema sabe exatamente quais campos
// ele mesmo alterou. Esses campos são "blindados": o valor do sistema é recolocado
// por cima do valor da planilha antes da comparação, e a divergência é relatada.
//
// O que NÃO é blindado: campo que a planilha mudou e ninguém tocou no sistema — esse
// é atualizado normalmente, que é o comportamento esperado.
import type { LinhaBD, Campo } from './types'
import { chaveDe } from './sincronizar'
import { todasDecisoes } from './db'
import { setField } from './keys'

// Campo -> propriedade da LinhaBD.
const PROP: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

export interface DivergenciaProtegida {
  seq: string
  linha: number
  campo: Campo
  valorSistema: string
  valorPlanilha: string | null
  quandoSistema: string
}

export interface ProtecaoResultado {
  // linhas com o valor do sistema recolocado por cima do da planilha
  bd: LinhaBD[]
  // o que foi protegido, para relatar ao usuário
  protegidos: DivergenciaProtegida[]
  // quantos campos foram blindados, mesmo sem divergência (planilha igual)
  camposBlindados: number
}

// Aplica as decisões do sistema sobre as linhas da planilha recém-lida.
//
// Devolve uma NOVA lista de linhas (não altera a original) e o relatório do que
// divergiu — é isso que a tela mostra: "N campos mantidos porque você alterou no
// sistema, a planilha trazia outro valor".
export async function protegerAlteracoesDoSistema(
  bd: LinhaBD[],
  apelido?: string | null,
): Promise<ProtecaoResultado> {
  const gravadas = await todasDecisoes()
  const protegidos: DivergenciaProtegida[] = []
  let camposBlindados = 0

  if (gravadas.length === 0) {
    return { bd, protegidos, camposBlindados }
  }

  // seq -> [{campo, valor, quando}]
  const porSeq = new Map<string, Array<{ campo: Campo; valor: string; quando: string }>>()
  for (const d of gravadas) {
    const arr = porSeq.get(d.seq) ?? []
    arr.push({ campo: d.campo as Campo, valor: d.valor, quando: d.quando })
    porSeq.set(d.seq, arr)
  }

  // índice seq -> posição na lista, para não varrer 20 mil linhas por decisão
  const posicao = new Map<string, number>()
  bd.forEach((r, i) => {
    const chave = chaveDe(r)
    if (chave.startsWith('SEQ:')) posicao.set(chave.slice(4), i)
  })

  // Copia rasa das linhas que serão tocadas: não mexemos no array original.
  const novas = bd.slice()

  for (const [seq, decisoes] of porSeq) {
    const i = posicao.get(seq)
    if (i === undefined) continue // lançamento não está nesta importação

    const original = novas[i]
    const linha: LinhaBD = { ...original }
    let tocou = false

    for (const d of decisoes) {
      // Com apelido escolhido, só protege o que pertence àquela empresa já está
      // filtrado na leitura — então aqui vale sempre.
      void apelido
      const prop = PROP[d.campo]
      if (!prop) continue

      const daPlanilha = (original as unknown as Record<string, unknown>)[prop]
      const textoPlanilha =
        daPlanilha === null || daPlanilha === undefined || String(daPlanilha).trim() === ''
          ? null
          : String(daPlanilha)

      // O sistema manda: recoloca o valor decidido por cima do da planilha.
      const valorFinal =
        d.campo === 'Registro cc' && Number.isFinite(Number(d.valor)) ? Number(d.valor) : d.valor
      setField(linha, d.campo, valorFinal)
      tocou = true
      camposBlindados++

      // Divergiu? A planilha trazia outra coisa que não a decisão do sistema.
      if (textoPlanilha !== null && textoPlanilha !== String(d.valor)) {
        protegidos.push({
          seq,
          linha: original.linha,
          campo: d.campo,
          valorSistema: d.valor,
          valorPlanilha: textoPlanilha,
          quandoSistema: d.quando,
        })
      }
    }

    if (tocou) novas[i] = linha
  }

  return { bd: novas, protegidos, camposBlindados }
}

// Texto curto para a tela.
export function resumoProtecao(p: ProtecaoResultado): string {
  if (p.camposBlindados === 0) return ''
  if (p.protegidos.length === 0) {
    return `${p.camposBlindados} campos seus preservados (a planilha não os alterou)`
  }
  return `${p.protegidos.length} valores mantidos do sistema porque você os alterou — a planilha trazia outro valor`
}
