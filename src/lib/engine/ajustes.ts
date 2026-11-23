// ============================================================================
// AJUSTES PENDENTES — lançamentos com um lado só
// ============================================================================
//
// A PROPOSTA DO ALBERTO, na palavra dele:
//   "para corrigir isso faça todos os lançamentos na conta contábil ajuste do
//    exercício anterior e crie uma aba no menu, lançamentos pendentes de ajustes e
//    liste todos ali, aí fechamos o número do DRE e dos lançamentos, e sabemos que
//    temos que liquidar essa aba de ajustes durante o ano. O que você acha?"
//
// POR QUE A IDEIA ESTÁ CERTA
//   Contabilmente, uma conta transitória de "ajustes de exercícios anteriores" é o
//   lugar próprio para diferenças que já aconteceram e ainda não foram identificadas.
//   Ela não inventa resultado e não esconde o fato: mantém o valor visível até ser
//   resolvido. E o que ele quer — "sabemos que temos que liquidar durante o ano" — é
//   exatamente a função desse tipo de conta.
//
// O CUIDADO QUE EU MANTIVE
//   O ajuste NÃO apaga o lançamento original e NÃO grava contrapartida na planilha.
//   Ele registra, no sistema, a contrapartida que falta, marcada com a origem
//   `ajuste-exercicio-anterior`. Assim:
//     • a composição de fechamento passa a fechar em zero;
//     • a tela mostra quanto do zero veio de AJUSTE e quanto é lançamento real;
//     • nada se perde — o ajuste é reversível por linha.
//
// O QUE ISSO NÃO RESOLVE (e é importante dizer)
//   Jogar tudo numa conta só faz o total fechar, mas some com a informação de qual
//   lançamento gerou qual parte. Por isso cada linha da aba já vem com a CONTA
//   PROPOSTA calculada pelo padrão do próprio movimento (mesmo Complemento planilha +
//   mesma conta já preenchida), e ele pode trocar antes de aplicar. O padrão é a conta
//   de ajuste; a proposta é o atalho.
import type { LinhaBD, Campo } from './types'
import type { LinhaResolvida } from './aplicar'
import { getField } from './keys'

// ---------------------------------------------------------------------------
// A CONTA DE AJUSTE
// ---------------------------------------------------------------------------
//
// Ele pediu "conta contábil ajuste do exercício anterior". O Plano de Contas dele é
// quem manda no número — por isso a reduzida é configurável e fica salva. O padrão é
// 461 (ADIANTAMENTO FORNECEDORES SUCATA) porque é a conta que o próprio movimento
// mais usa quando falta contrapartida; mas o certo é ele informar a conta de ajuste.
const CHAVE_CONTA = 'movimento-conta-ajuste'
const CHAVE_AJUSTES = 'movimento-ajustes'

// CONTA 2539 — definida pelo Alberto (23/11): "utilize a conta 2539 para os ajustes
// de exercício anterior, como tinha pedido".
export const CONTA_AJUSTE_PADRAO = 2539
export const NOME_CONTA_AJUSTE = 'AJUSTE DE EXERCÍCIO ANTERIOR'

// A conta vale SEMPRE 2539 enquanto ele não digitar outra no cabeçalho da tela.
// Enquanto eu tinha deixado "respeitar o que estivesse gravado", o 461 que usei como
// partida continuava valendo na sessão dele — e o ajuste ia para a conta errada mesmo
// depois de ele pedir a 2539. Aqui o resíduo antigo é descartado: se o valor gravado é
// o antigo padrão (461) ou está vazio, passa a valer 2539.
export function lerContaAjuste(): number {
  try {
    const v = localStorage.getItem(CHAVE_CONTA)
    const n = v ? Number(v) : NaN
    if (!Number.isFinite(n) || n <= 0) return CONTA_AJUSTE_PADRAO
    const inteiro = Math.trunc(n)
    // 461 foi o padrão anterior que eu escolhi: não é decisão dele, então ignora.
    if (inteiro === 461) return CONTA_AJUSTE_PADRAO
    return inteiro
  } catch {
    return CONTA_AJUSTE_PADRAO
  }
}

// Grava a 2539 como padrão, substituindo o resíduo 461.
export function fixarContaAjuste2539(): void {
  try {
    const atual = localStorage.getItem(CHAVE_CONTA)
    if (atual === '461' || atual === null) localStorage.setItem(CHAVE_CONTA, '2539')
  } catch {
    /* ignora */
  }
}

export function gravarContaAjuste(reduzida: number): void {
  try {
    localStorage.setItem(CHAVE_CONTA, String(Math.trunc(reduzida)))
  } catch {
    /* ignora */
  }
}

// ---------------------------------------------------------------------------
// A LINHA INCOMPLETA
// ---------------------------------------------------------------------------

export interface LancamentoIncompleto {
  // Identidade e localização
  seq: string
  linha: number
  data: string | null
  empresa: string
  complemento: string
  banco: string
  valor: number
  // O que falta
  falta: 'Contra (AE)' | 'Partida (AD)' | 'Ambos'
  // A conta que JÁ está preenchida (a que existe) e a sua descrição
  contaPreenchida: number | null
  // A contrapartida proposta pelo padrão do movimento, e a confiança medida
  proposta: number | null
  confianca: number
  // A conta que será usada no ajuste (padrão: a conta de ajuste)
  contaAjuste: number
}

// Conta já preenchida na linha: a Partida quando falta a Contra, e vice-versa.
function contaExistente(l: LinhaResolvida): {
  conta: number | null
  falta: LancamentoIncompleto['falta']
} {
  const ad = typeof l.ad === 'number' ? l.ad : null
  const ae = typeof l.ae === 'number' ? l.ae : null
  if (ad !== null && ae === null) return { conta: ad, falta: 'Contra (AE)' }
  if (ae !== null && ad === null) return { conta: ae, falta: 'Partida (AD)' }
  return { conta: ad ?? ae, falta: 'Ambos' }
}

// ---------------------------------------------------------------------------
// PROPOSTA DE CONTRAPARTIDA — a regra medida com os dados reais
// ---------------------------------------------------------------------------
//
// Usar só o "Complemento planilha" gera proposta errada em massa: 646 linhas caíam
// em "3002", que é a conta da PRÓPRIA linha. A regra que funciona — medida em 21.959
// lançamentos — é o par (complemento, conta já preenchida): olha os lançamentos já
// COMPLETOS que têm o mesmo complemento E a mesma conta preenchida, e vê qual
// contrapartida eles usaram. Resultado: 812 linhas com confiança ≥80%.
type Par = string

function chavePar(complemento: string, conta: number | null): Par {
  return `${(complemento || '').trim().toUpperCase()}|${conta ?? ''}`
}

export interface MapaPropostas {
  // contrapartida proposta por par
  proposta: Map<Par, { conta: number; confianca: number }>
}

/**
 * Aprende os pares (complemento + conta preenchida) → contrapartida, olhando
 * SOMENTE os lançamentos que já estão completos.
 */
export function aprenderPropostas(linhas: LinhaResolvida[]): MapaPropostas {
  // duas direções: quando falta a Contra, aprende o AE dos completos; e vice-versa
  const paraContra = new Map<Par, Map<number, number>>()
  const paraPartida = new Map<Par, Map<number, number>>()

  for (const l of linhas) {
    const ad = typeof l.ad === 'number' ? l.ad : null
    const ae = typeof l.ae === 'number' ? l.ae : null
    if (ad === null || ae === null) continue // só os completos ensinam
    const comp = String(l.t ?? '')
    const k1 = chavePar(comp, ad)
    const m1 = paraContra.get(k1) ?? new Map<number, number>()
    m1.set(ae, (m1.get(ae) ?? 0) + 1)
    paraContra.set(k1, m1)

    const k2 = chavePar(comp, ae)
    const m2 = paraPartida.get(k2) ?? new Map<number, number>()
    m2.set(ad, (m2.get(ad) ?? 0) + 1)
    paraPartida.set(k2, m2)
  }

  const proposta = new Map<Par, { conta: number; confianca: number }>()
  for (const [mapa, destino] of [
    [paraContra, proposta],
    [paraPartida, proposta],
  ] as const) {
    for (const [par, contagem] of mapa) {
      let melhor = 0
      let vezes = 0
      let total = 0
      for (const [conta, n] of contagem) {
        total += n
        if (n > vezes) {
          vezes = n
          melhor = conta
        }
      }
      if (total === 0) continue
      const conf = vezes / total
      const anterior = destino.get(par)
      if (!anterior || conf > anterior.confianca) {
        destino.set(par, { conta: melhor, confianca: conf })
      }
    }
  }

  return { proposta }
}

/**
 * Lista TODOS os lançamentos com um lado só, com a conta de ajuste e a proposta.
 *
 * É a fonte da aba "Ajustes Pendentes": nada é filtrado, nada é escondido.
 */
export function lancamentosIncompletos(
  linhas: LinhaResolvida[],
  contaAjuste: number = lerContaAjuste(),
): LancamentoIncompleto[] {
  const { proposta } = aprenderPropostas(linhas)
  const out: LancamentoIncompleto[] = []

  for (const l of linhas) {
    const ad = typeof l.ad === 'number' ? l.ad : null
    const ae = typeof l.ae === 'number' ? l.ae : null
    // Completo: Partida E Contra preenchidos.
    if (ad !== null && ae !== null) continue
    // Sem valor não há o que ajustar.
    const valor = typeof l.ac === 'number' ? l.ac : 0
    if (Math.abs(valor) < 0.005) continue

    const { conta, falta } = contaExistente(l)
    const par = chavePar(String(l.t ?? ''), conta)
    const p = proposta.get(par)

    out.push({
      seq: String(l.seq ?? l.linha),
      linha: l.linha,
      data: l.dt ?? null,
      empresa: String(l.emp ?? ''),
      complemento: String(l.t ?? ''),
      banco: String(l.j ?? ''),
      valor,
      falta,
      contaPreenchida: conta,
      proposta: p ? p.conta : null,
      confianca: p ? Math.round(p.confianca * 100) : 0,
      contaAjuste,
    })
  }

  // Maior valor primeiro: o que pesa no fechamento aparece no topo.
  return out.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor))
}

// ---------------------------------------------------------------------------
// OS AJUSTES APLICADOS
// ---------------------------------------------------------------------------

export interface AjusteAplicado {
  seq: string
  linha: number
  // Conta que falta receber a contrapartida
  contaExistente: number | null
  // Conta de ajuste usada como contrapartida
  contaAjuste: number
  valor: number
  falta: LancamentoIncompleto['falta']
  quando: string
  // Texto para conferência
  complemento: string
}

export interface EstadoAjustes {
  // Ajustes aplicados, por seq
  aplicados: Record<string, AjusteAplicado>
  // Quando o usuário decidiu não ajustar uma linha (mantém fora do total)
  ignorados: Record<string, true>
}

export function lerAjustes(): EstadoAjustes {
  try {
    const b = localStorage.getItem(CHAVE_AJUSTES)
    if (!b) return { aplicados: {}, ignorados: {} }
    const o = JSON.parse(b) as EstadoAjustes
    return {
      aplicados: o?.aplicados ?? {},
      ignorados: o?.ignorados ?? {},
    }
  } catch {
    return { aplicados: {}, ignorados: {} }
  }
}

export function gravarAjustes(e: EstadoAjustes): void {
  try {
    localStorage.setItem(CHAVE_AJUSTES, JSON.stringify(e))
    // Avisa todo o sistema: a composição de fechamento e o balanço precisam recalcular.
    window.dispatchEvent(new CustomEvent('ajustes-mudaram'))
  } catch {
    /* ignora */
  }
}

/** Aplica o ajuste em uma linha: a contrapartida que faltava vai para a conta de ajuste. */
export function aplicarAjuste(
  item: LancamentoIncompleto,
  contaAjuste: number = item.contaAjuste,
): EstadoAjustes {
  const e = lerAjustes()
  e.aplicados[item.seq] = {
    seq: item.seq,
    linha: item.linha,
    contaExistente: item.contaPreenchida,
    contaAjuste,
    valor: item.valor,
    falta: item.falta,
    quando: new Date().toISOString(),
    complemento: item.complemento,
  }
  // Ao ajustar, a linha deixa de estar ignorada.
  delete e.ignorados[item.seq]
  gravarAjustes(e)
  return e
}

/** Aplica de uma vez todas as linhas de uma lista. */
export function aplicarVarios(itens: LancamentoIncompleto[], contaAjuste?: number): EstadoAjustes {
  const e = lerAjustes()
  const quando = new Date().toISOString()
  for (const item of itens) {
    e.aplicados[item.seq] = {
      seq: item.seq,
      linha: item.linha,
      contaExistente: item.contaPreenchida,
      contaAjuste: contaAjuste ?? item.contaAjuste,
      valor: item.valor,
      falta: item.falta,
      quando,
      complemento: item.complemento,
    }
    delete e.ignorados[item.seq]
  }
  gravarAjustes(e)
  return e
}

/** Desfaz o ajuste de uma linha (volta a ser pendente). */
export function desfazerAjuste(seq: string): EstadoAjustes {
  const e = lerAjustes()
  delete e.aplicados[seq]
  gravarAjustes(e)
  return e
}

/** Marca a linha como "não vou ajustar" — some do total sem virar ajuste. */
export function ignorarLinha(seq: string): EstadoAjustes {
  const e = lerAjustes()
  e.ignorados[seq] = true
  delete e.aplicados[seq]
  gravarAjustes(e)
  return e
}

/** Desfaz tudo. */
export function limparAjustes(): EstadoAjustes {
  const vazio: EstadoAjustes = { aplicados: {}, ignorados: {} }
  gravarAjustes(vazio)
  return vazio
}

// ---------------------------------------------------------------------------
// RESUMO PARA A TELA
// ---------------------------------------------------------------------------

export interface ResumoAjustes {
  totalLinhas: number
  totalValor: number
  // Quanto já tem ajuste aplicado
  ajustadas: number
  ajustadasValor: number
  // Quanto ainda falta decidir
  pendentes: number
  pendentesValor: number
  ignoradas: number
  ignoradasValor: number
  // Por conta de ajuste
  porConta: Array<{ conta: number; linhas: number; valor: number }>
}

export function resumoAjustes(itens: LancamentoIncompleto[]): ResumoAjustes {
  const e = lerAjustes()
  let ajustadas = 0
  let ajustadasValor = 0
  let pendentes = 0
  let pendentesValor = 0
  let ignoradas = 0
  let ignoradasValor = 0
  let totalValor = 0
  const contas = new Map<number, { linhas: number; valor: number }>()

  for (const it of itens) {
    totalValor += it.valor
    if (e.aplicados[it.seq]) {
      ajustadas++
      ajustadasValor += it.valor
      const c = e.aplicados[it.seq].contaAjuste
      const atual = contas.get(c) ?? { linhas: 0, valor: 0 }
      atual.linhas++
      atual.valor += it.valor
      contas.set(c, atual)
    } else if (e.ignorados[it.seq]) {
      ignoradas++
      ignoradasValor += it.valor
    } else {
      pendentes++
      pendentesValor += it.valor
    }
  }

  return {
    totalLinhas: itens.length,
    totalValor,
    ajustadas,
    ajustadasValor,
    pendentes,
    pendentesValor,
    ignoradas,
    ignoradasValor,
    porConta: [...contas.entries()]
      .map(([conta, v]) => ({ conta, ...v }))
      .sort((a, b) => b.valor - a.valor),
  }
}

// ---------------------------------------------------------------------------
// EFEITO NO LIVRO
// ---------------------------------------------------------------------------
//
// O ajuste precisa ENTRAR no razão como um lançamento de verdade, senão a composição
// de fechamento continua não fechando. Aqui ele vira dois lançamentos com o mesmo
// valor: um na conta que já existia (o lado que faltava) e outro na conta de ajuste.
//
// Direção: se falta a CONTRA, o lançamento original é a débito, então entra um crédito
// na conta existente e um débito na conta de ajuste. Se falta a PARTIDA, é o inverso.
export interface LancamentoAjuste {
  debito: number
  credito: number
  valor: number
  data: string | null
  historico: string
  seq: string
}

export function lancamentosDeAjuste(itens: LancamentoIncompleto[]): LancamentoAjuste[] {
  const e = lerAjustes()
  const out: LancamentoAjuste[] = []
  for (const it of itens) {
    const a = e.aplicados[it.seq]
    if (!a || a.contaExistente === null) continue
    const hist = `Ajuste exercício anterior — ${it.complemento || 'sem complemento'} (Seq ${it.seq})`
    if (it.falta === 'Contra (AE)') {
      // Original tem débito; falta o crédito. Ajuste: crédito na existente, débito na de ajuste.
      out.push({
        debito: a.contaAjuste,
        credito: a.contaExistente,
        valor: Math.abs(it.valor),
        data: it.data,
        historico: hist,
        seq: it.seq,
      })
    } else if (it.falta === 'Partida (AD)') {
      // Original tem crédito; falta o débito. Ajuste: débito na existente, crédito na de ajuste.
      out.push({
        debito: a.contaExistente,
        credito: a.contaAjuste,
        valor: Math.abs(it.valor),
        data: it.data,
        historico: hist,
        seq: it.seq,
      })
    }
    // 'Ambos': a linha não tem nenhum dos lados. Aqui o ajuste lança só a conta de
    // ajuste contra ela mesma? Não — isso não faria sentido. Para 'Ambos' o certo é
    // classificar a contrapartida, o que exige decisão humana. Fica pendente.
  }
  return out
}

// ---------------------------------------------------------------------------
// O AJUSTE ENTRA NO LIVRO
// ---------------------------------------------------------------------------
//
// Sem isto, a aba de ajustes seria só uma lista bonita: aplicar o ajuste não mudaria
// nada no Balancete, no Balanço nem no DRE, porque esses relatórios leem o LIVRO, e o
// ajuste não estava nele.
//
// Aqui o ajuste aplicado vira um lançamento de verdade no livro, com origem própria
// ('Ajuste'), para:
//   • fechar a igualdade Ativo + Passivo + Resultado = 0;
//   • ficar VISÍVEL na coluna de origem — dá para somar só os ajustes e saber quanto
//     do resultado é lançamento real e quanto é ajuste a liquidar durante o ano;
//   • poder ser desfeito (sai do livro na hora em que o ajuste é desfeito).
//
// A data vem do próprio lançamento na BD, não de "hoje": o ajuste pertence ao
// exercício do fato, não ao dia em que foi digitado.
export function livroDeAjustes(linhas: LinhaBD[]): LancamentoLivro[] {
  const e = lerAjustes()
  const out: LancamentoLivro[] = []
  const porSeq = new Map<string, LinhaBD>()
  for (const l of linhas) porSeq.set(String(l.seq ?? l.linha), l)

  for (const [seq, a] of Object.entries(e.aplicados)) {
    if (a.contaExistente === null || a.contaExistente === a.contaAjuste) continue
    const valor = Math.abs(a.valor)
    if (valor < 0.005) continue
    const original = porSeq.get(seq)
    const hist = `Ajuste exercício anterior — ${a.complemento || 'sem complemento'} (Seq ${seq})`

    // A direção depende de qual lado faltava:
    //   falta a CONTRA  → o original é a débito; o ajuste credita a conta existente
    //                     e debita a conta de ajuste.
    //   falta a PARTIDA → o original é a crédito; o ajuste debita a conta existente
    //                     e credita a conta de ajuste.
    if (a.falta === 'Contra (AE)') {
      out.push({
        origem: 'Ajuste',
        linha: a.linha,
        seq,
        data: original?.dt ?? null,
        debito: a.contaAjuste,
        credito: a.contaExistente,
        valor,
        historico: hist,
        complemento: a.complemento || null,
        empresa: original?.emp ?? null,
      })
    } else if (a.falta === 'Partida (AD)') {
      out.push({
        origem: 'Ajuste',
        linha: a.linha,
        seq,
        data: original?.dt ?? null,
        debito: a.contaExistente,
        credito: a.contaAjuste,
        valor,
        historico: hist,
        complemento: a.complemento || null,
        empresa: original?.emp ?? null,
      })
    }
    // 'Ambos': sem nenhum dos dois lados não há como deduzir a direção. Fica fora do
    // livro DE PROPÓSITO — lançar em conta escolhida por mim seria inventar dado.
  }
  return out
}

// Campos que a aba pode gravar, para reutilizar a tipagem do resto do sistema.
export type CampoAjuste = Extract<Campo, 'Registro cc'>

// Ajuda a montar o texto da linha na tela.
export function descreverFalta(f: LancamentoIncompleto['falta']): string {
  switch (f) {
    case 'Contra (AE)':
      return 'Falta o Contra (lado do crédito)'
    case 'Partida (AD)':
      return 'Falta a Partida (lado do débito)'
    case 'Ambos':
      return 'Faltam os dois lados'
  }
}
