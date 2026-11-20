// Registro cc — a conta de contrapartida do lançamento.
//
// ATENÇÃO — ERRO ENCONTRADO NA VERIFICAÇÃO DAS FÓRMULAS (v0.0.18)
//
// A regra "Registro cc = Partida (saída) / Contra (entrada)" é verdadeira, mas só
// quando a coluna R (Plano Contas) está preenchida. As fórmulas da planilha são:
//
//   R  = IF(ISNA(VLOOKUP(O,'Plano de Contas'!B:G,6,0)),"",VLOOKUP(...))   ← vem do O
//   AD = IF(AA>0, VLOOKUP(R,'Plano de Contas'!G:H,2,0), VLOOKUP(J,$C$2:$D$15,2,0))
//   AE = IF(Z>0,  VLOOKUP(R,'Plano de Contas'!G:H,2,0), VLOOKUP(J,$C$2:$D$15,2,0))
//
// Ou seja: R depende de O, e AD/AE dependem de R. Quando o O está vazio, o R também
// fica vazio e o VLOOKUP(R,...) não acha nada — aí a fórmula cai no outro ramo do IF
// e devolve a conta do BANCO (VLOOKUP(J,$C$2:$D$15,2,0)), que nos dados é sempre 42.
//
// Medido nos 21.959 lançamentos: dos 1.327 Registro cc vazios, 1.305 mostram 42 em
// AD/AE. São exatamente as linhas sem R. Aplicar a regra ali gravaria "42" em 1.305
// lançamentos — valor de fallback, não a contrapartida. Era um erro silencioso grave.
//
// Regra corrigida: a contrapartida só CONFIRMA o Registro cc; ela nunca preenche.
// Se R existe, AD/AE vêm do plano e batem com o O (99,7%). Se R não existe, não há
// informação nenhuma a aproveitar — e a conta tem de ser escolhida à mão.
import type { LinhaBD, Sugestao, ContaPlano } from './types'
import { isEmpty } from './normalize'
import type { IndiceReferencia } from './referencias'

export interface Contrapartida {
  valor: number
  via: 'partida' | 'contra'
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Texto do Plano Contas (coluna R) preenchido? É o que legitima AD/AE.
export function temPlanoContas(l: LinhaBD): boolean {
  return !isEmpty(l.pc)
}

// A conta de contrapartida do lançamento — SÓ quando o Plano Contas existe.
export function contaDaContrapartida(l: LinhaBD): Contrapartida | null {
  // Sem R, AD/AE trazem a conta do banco (fallback da fórmula), não a contrapartida.
  if (!temPlanoContas(l)) return null

  const ad = numero(l.ad)
  const ae = numero(l.ae)
  const aa = numero(l.aa)
  const z = numero(l.z)

  // Saída: pagou, então a contrapartida é a Partida (débito na despesa/ativo).
  if (aa !== null && aa > 0 && ad !== null && ad > 0) return { valor: ad, via: 'partida' }
  // Entrada: recebeu, então a contrapartida é a Contra (crédito).
  if (z !== null && z > 0 && ae !== null && ae > 0) return { valor: ae, via: 'contra' }
  return null
}

// Rotina: NÃO preenche mais o Registro cc pela contrapartida.
//
// Antes esta função gravava o valor em 1.305 lançamentos errados (conta 42, vinda do
// fallback do banco). Agora ela só devolve sugestão para linhas onde R existe — o que
// na prática confirma um O já preenchido, então não há o que gravar. Fica mantida
// devolvendo lista vazia para não quebrar o pipeline e para documentar a correção.
export function derivarRegistro(_rows: LinhaBD[], _jaResolvido: Set<string>): Sugestao[] {
  return []
}

export interface ValidacaoConta {
  ok: boolean
  conta?: ContaPlano
  aviso: string
}

// O Registro cc tem de existir no Plano de Contas (conta reduzida, coluna H).
export function validarRegistro(indice: IndiceReferencia, valor: unknown): ValidacaoConta {
  const n = numero(valor)
  if (n === null || n <= 0) {
    return { ok: false, aviso: 'Registro cc precisa ser o número de uma conta reduzida.' }
  }
  const conta = indice.planoPorReduzida.get(Math.trunc(n))
  if (!conta) {
    return {
      ok: false,
      aviso: `A conta ${Math.trunc(n)} não existe no Plano de Contas — não seria lançável.`,
    }
  }
  return {
    ok: true,
    conta,
    aviso: `conta ${Math.trunc(n)} · ${conta.descricao ?? conta.conta ?? '—'}`,
  }
}
