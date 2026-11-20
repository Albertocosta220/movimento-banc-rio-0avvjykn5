// Chaves e regra de voto dominante (Rotina 1).
import { norm, digits, isEmpty } from './normalize'
import { CAMPOS, type Campo, type LinhaBD, type CliFor } from './types'

export const KEY: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

export function getField(r: LinhaBD, campo: Campo): unknown {
  return r[KEY[campo]]
}

export function setField(r: LinhaBD, campo: Campo, valor: unknown): void {
  ;(r as Record<string, unknown>)[KEY[campo]] = valor
}

// Valor normalizado: CNPJ sem pontuação, Registro cc numérico, resto texto normalizado.
export function normVal(campo: Campo, v: unknown): string {
  if (campo === 'CNPJ/CPF') return digits(v)
  if (campo === 'Registro cc') {
    const n = Number(v)
    return Number.isFinite(n) && String(v).trim() !== '' ? String(Math.trunc(n)) : norm(v)
  }
  return norm(v)
}

export interface Voto {
  value: string | null
  votes: number
  conflict: boolean
}

// Voto dominante: >=80% dos votos e >=2 votos => dedução segura.
export function pick(counter: Map<string, number> | undefined): Voto {
  if (!counter || counter.size === 0) return { value: null, votes: 0, conflict: false }
  const entries = [...counter.entries()].sort((a, b) => b[1] - a[1])
  const total = entries.reduce((a, [, n]) => a + n, 0)
  const [top, votes] = entries[0]
  if (entries.length === 1) return { value: top, votes, conflict: false }
  const safe = votes >= Math.max(2, total * 0.8)
  return { value: top, votes, conflict: !safe }
}

export interface Bases {
  keyA: Map<string, Map<Campo, Map<string, number>>>
  keyB: Map<string, Map<Campo, Map<string, number>>>
  tpByCnpj: Map<string, Map<string, number>>
  destByCnpj: Map<string, Map<string, number>>
  orig: Map<string, unknown>
  cliFor: CliFor[]
  byCnpj: Map<string, CliFor>
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1)
}

function bumpCampo(
  base: Map<string, Map<Campo, Map<string, number>>>,
  chave: string,
  campo: Campo,
  valor: string,
): void {
  let porCampo = base.get(chave)
  if (!porCampo) {
    porCampo = new Map()
    base.set(chave, porCampo)
  }
  let c = porCampo.get(campo)
  if (!c) {
    c = new Map()
    porCampo.set(campo, c)
  }
  bump(c, valor)
}

// Constrói as bases A (Complemento + Empresa + Tipo) e B (só Complemento) e os índices por CNPJ.
export function buildBases(rows: LinhaBD[], cliFor: CliFor[]): Bases {
  const keyA: Bases['keyA'] = new Map()
  const keyB: Bases['keyB'] = new Map()
  const tpByCnpj = new Map<string, Map<string, number>>()
  const destByCnpj = new Map<string, Map<string, number>>()
  const orig = new Map<string, unknown>()

  for (const r of rows) {
    const t = norm(r.t)
    if (t) {
      const ka = `${t}|${norm(r.emp)}|${norm(r.tipo)}`
      for (const campo of CAMPOS) {
        const raw = getField(r, campo)
        if (isEmpty(raw)) continue
        const nv = normVal(campo, raw)
        if (!nv) continue
        bumpCampo(keyA, ka, campo, nv)
        bumpCampo(keyB, t, campo, nv)
        const ok = `${campo}|${nv}`
        if (!orig.has(ok)) orig.set(ok, raw)
      }
    }
    const cp = digits(r.n)
    if (cp.length >= 11) {
      if (!isEmpty(r.l)) {
        if (!tpByCnpj.has(cp)) tpByCnpj.set(cp, new Map())
        bump(tpByCnpj.get(cp)!, norm(r.l))
      }
      if (!isEmpty(r.m)) {
        if (!destByCnpj.has(cp)) destByCnpj.set(cp, new Map())
        bump(destByCnpj.get(cp)!, norm(r.m))
      }
    }
  }

  const byCnpj = new Map<string, CliFor>()
  for (const c of cliFor) if (!byCnpj.has(c.cnpj)) byCnpj.set(c.cnpj, c)

  return { keyA, keyB, tpByCnpj, destByCnpj, orig, cliFor, byCnpj }
}

// Conta 17 (cliente) ou 18 (fornecedor) conforme o tipo do lançamento.
export function contaDo(cli: CliFor, tipo: unknown): number | null {
  const pref = norm(tipo) === 'SAIDA' ? cli.forn : cli.cli
  const alt = norm(tipo) === 'SAIDA' ? cli.cli : cli.forn
  if (Number.isFinite(pref as number)) return pref as number
  if (Number.isFinite(alt as number)) return alt as number
  return null
}
