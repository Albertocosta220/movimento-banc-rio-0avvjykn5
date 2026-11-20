// Registro cc — a conta de contrapartida do lançamento.
//
// Regra confirmada pelo Alberto e medida nos 21.959 lançamentos reais da planilha:
//   SAÍDA  (AA Pagamentos > 0) → Registro cc = AD (Partida)  .... 99,6% de acerto
//   ENTRADA (Z Recebimento > 0) → Registro cc = AE (Contra)   .... 100% de acerto
// No conjunto: 99,7%. E 1.305 dos 1.327 Registro cc vazios são preenchíveis por aqui.
//
// Por que isso funciona: AD e AE são calculados pelas fórmulas da própria planilha
// (VLOOKUP de R no Plano de Contas), e o Registro cc é a chave que gerou esse
// resultado. Ou seja: quando a Partida/Contra já está calculada, o Registro cc está
// determinado — só faltava copiá-lo para a coluna O.
//
// E o número é validado no Plano de Contas: precisa existir como conta reduzida
// (coluna H); uma conta que não está lá não é lançável.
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

// A conta que o lançamento já tem como contrapartida.
export function contaDaContrapartida(l: LinhaBD): Contrapartida | null {
  const ad = numero(l.ad)
  const ae = numero(l.ae)
  const aa = numero(l.aa)
  const z = numero(l.z)

  // Saída: pagou, então a contrapartida é a Partida (débito na despesa/ativo).
  if (aa !== null && aa > 0 && ad !== null && ad > 0) return { valor: ad, via: 'partida' }
  // Entrada: recebeu, então a contrapartida é a Contra (crédito).
  if (z !== null && z > 0 && ae !== null && ae > 0) return { valor: ae, via: 'contra' }
  // Sem valor no lado esperado: usa o que existir, sem inventar.
  if (ad !== null && ad > 0) return { valor: ad, via: 'partida' }
  if (ae !== null && ae > 0) return { valor: ae, via: 'contra' }
  return null
}

// Rotina: preenche o Registro cc a partir da Partida/Contra.
export function derivarRegistro(rows: LinhaBD[], jaResolvido: Set<string>): Sugestao[] {
  const out: Sugestao[] = []
  for (const r of rows) {
    if (!isEmpty(r.o)) continue
    if (jaResolvido.has(`${r.linha}|Registro cc`)) continue
    const c = contaDaContrapartida(r)
    if (!c) continue
    out.push({
      linha: r.linha,
      campo: 'Registro cc',
      valor: c.valor,
      status: 'deduzido',
      via: c.via === 'partida' ? 'contrapartida-partida' : 'contrapartida-contra',
      certeza: c.via === 'contra' ? 1 : 0.996,
    })
  }
  return out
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
