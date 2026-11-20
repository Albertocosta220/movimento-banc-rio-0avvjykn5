// As três rotinas de preenchimento, portadas do protótipo já testado.
// Precisão medida em hold-out: CNPJ 95,9% | Registro cc 94,5% | TP 98,4% | Destino 90,4%.
import { norm, digits, isEmpty, tokens } from './normalize'
import {
  CAMPOS,
  type Campo,
  type LinhaBD,
  type CliFor,
  type Sugestao,
  type Pendencia,
} from './types'
import { pick, getField, setField, contaDo, type Bases } from './keys'

const ORIGEM_DEDUZIDO = 'deduzido'

// ---------------- ROTINA 1: mesmo Complemento planilha ----------------
export function rotina1(rows: LinhaBD[], bases: Bases): Sugestao[] {
  const out: Sugestao[] = []
  for (const r of rows) {
    const t = norm(r.t)
    if (!t) continue
    const ka = `${t}|${norm(r.emp)}|${norm(r.tipo)}`
    for (const campo of CAMPOS) {
      if (!isEmpty(getField(r, campo))) continue
      let achado: { value: string; votes: number; conflict: boolean; level: string } | null = null
      const tentativas: Array<[string, Map<Campo, Map<string, number>> | undefined]> = [
        ['A', bases.keyA.get(ka)],
        ['B', bases.keyB.get(t)],
      ]
      for (const [level, porCampo] of tentativas) {
        const res = pick(porCampo?.get(campo))
        if (res.value) {
          achado = { ...res, value: res.value, level }
          break
        }
      }
      if (!achado) continue
      out.push({
        linha: r.linha,
        campo,
        valor: bases.orig.get(`${campo}|${achado.value}`) ?? achado.value,
        status: achado.conflict ? 'conflito' : 'deduzido',
        via: `rotina1-${achado.level}`,
        votos: achado.votes,
      })
    }
  }
  return out
}

// ---------------- índice de razão social ----------------
export interface IndiceNomes {
  records: Array<CliFor & { ntk: Set<string> }>
  inv: Map<string, Set<number>>
}

export function buildNameIndex(cliFor: CliFor[]): IndiceNomes {
  const records: Array<CliFor & { ntk: Set<string> }> = []
  const inv = new Map<string, Set<number>>()
  for (const c of cliFor) {
    const tk = new Set(tokens(c.nome))
    if (tk.size === 0) continue
    const idx = records.length
    records.push({ ...c, ntk: tk })
    for (const t of tk) {
      if (!inv.has(t)) inv.set(t, new Set())
      inv.get(t)!.add(idx)
    }
  }
  return { records, inv }
}

// Casa a razão social inteira dentro do texto. Prefere a mais completa;
// se duas empresas diferentes empatarem, devolve null (ambíguo).
export function matchRazaoSocial(texto: unknown, index: IndiceNomes): CliFor | null {
  const tk = new Set(tokens(texto))
  if (tk.size === 0) return null
  const cand = new Map<number, number>()
  for (const t of tk) {
    for (const idx of index.inv.get(t) ?? []) cand.set(idx, (cand.get(idx) ?? 0) + 1)
  }
  const completos: number[] = []
  for (const [idx, shared] of cand) {
    const rec = index.records[idx]
    const inteiro = shared === rec.ntk.size
    const distintivo = rec.ntk.size >= 2 || Math.max(...[...rec.ntk].map((w) => w.length)) >= 6
    if (inteiro && distintivo) completos.push(idx)
  }
  if (completos.length === 0) return null
  completos.sort((a, b) => index.records[b].ntk.size - index.records[a].ntk.size)
  const best = index.records[completos[0]]
  const empatados = completos
    .filter((i) => index.records[i].ntk.size === best.ntk.size)
    .map((i) => index.records[i])
  const cnpjs = new Set(empatados.map((r) => r.cnpj))
  if (cnpjs.size !== 1) return null
  return best
}

// ---------------- ROTINA 2: razão social e CNPJ ----------------
export function rotina2(rows: LinhaBD[], bases: Bases, jaResolvido: Set<string>): Sugestao[] {
  const index = buildNameIndex(bases.cliFor)
  const out: Sugestao[] = []
  const trabalho: LinhaBD[] = rows.map((r) => ({ ...r }))
  const push = (r: LinhaBD, campo: Campo, valor: unknown, via: string, certeza: number): void => {
    if (isEmpty(valor)) return
    if (jaResolvido.has(`${r.linha}|${campo}`)) return
    setField(r, campo, valor)
    out.push({ linha: r.linha, campo, valor, status: 'deduzido', via, certeza })
  }

  // 1) CNPJ/CPF pela razão social (95,9%)
  for (const r of trabalho) {
    if (!isEmpty(r.n)) continue
    const rec = matchRazaoSocial(r.t, index)
    if (rec) push(r, 'CNPJ/CPF', rec.cnpj, 'rotina2-razao-social', 0.959)
  }
  // 2) Registro cc pela razão social ou CNPJ (94,5%)
  for (const r of trabalho) {
    if (!isEmpty(r.o)) continue
    const rec = matchRazaoSocial(r.t, index) ?? bases.byCnpj.get(digits(r.n))
    if (!rec) continue
    const conta = contaDo(rec, r.tipo)
    if (conta !== null) push(r, 'Registro cc', conta, 'rotina2-conta-17-18', 0.945)
  }
  // 3) TP Movimentos por CNPJ (98,4%)
  for (const r of trabalho) {
    if (!isEmpty(r.l)) continue
    const m = bases.tpByCnpj.get(digits(r.n))
    const res = pick(m)
    if (!res.value || res.conflict || res.votes < 2) continue
    push(
      r,
      'TP Movimentos',
      bases.orig.get(`TP Movimentos|${res.value}`) ?? res.value,
      'rotina2-cnpj',
      0.984,
    )
  }
  // 4) Destino por CNPJ (90,4%)
  for (const r of trabalho) {
    if (!isEmpty(r.m)) continue
    const m = bases.destByCnpj.get(digits(r.n))
    const res = pick(m)
    if (!res.value || res.conflict || res.votes < 3) continue
    push(r, 'Destino', bases.orig.get(`Destino|${res.value}`) ?? res.value, 'rotina2-cnpj', 0.904)
  }
  return out
}

// ---------------- ROTINA 3: fila manual com sugestão ----------------
export function rotina3(rows: LinhaBD[], bases: Bases, jaResolvido: Set<string>): Pendencia[] {
  const index = buildNameIndex(bases.cliFor)
  const out: Pendencia[] = []
  for (const r of rows) {
    const t = norm(r.t)
    const ka = `${t}|${norm(r.emp)}|${norm(r.tipo)}`
    for (const campo of CAMPOS) {
      if (!isEmpty(getField(r, campo))) continue
      if (jaResolvido.has(`${r.linha}|${campo}`)) continue
      let sugestao: unknown = null
      let confianca: Pendencia['confianca'] = ''
      let origem = ''

      for (const [level, porCampo] of [
        ['A', bases.keyA.get(ka)],
        ['B', bases.keyB.get(t)],
      ] as Array<[string, Map<Campo, Map<string, number>> | undefined]>) {
        const res = pick(porCampo?.get(campo))
        if (!res.value) continue
        sugestao = bases.orig.get(`${campo}|${res.value}`) ?? res.value
        confianca = res.conflict ? 'Média' : 'Alta'
        origem = `rotina1-chave-${level}-${res.votes}-votos`
        break
      }

      if (sugestao === null) {
        const rec = matchRazaoSocial(r.t, index)
        if (rec) {
          if (campo === 'CNPJ/CPF') {
            sugestao = rec.cnpj
            confianca = 'Média'
            origem = 'rotina2-razao-social'
          } else if (campo === 'Destino') {
            sugestao = rec.nome
            confianca = 'Baixa'
            origem = 'rotina2-razao-social'
          } else if (campo === 'Registro cc') {
            const conta = contaDo(rec, r.tipo)
            if (conta !== null) {
              sugestao = conta
              confianca = 'Média'
              origem = 'rotina2-conta'
            }
          }
        }
      }

      if (sugestao === null && (campo === 'TP Movimentos' || campo === 'Destino')) {
        const m =
          campo === 'TP Movimentos'
            ? bases.tpByCnpj.get(digits(r.n))
            : bases.destByCnpj.get(digits(r.n))
        const res = pick(m)
        if (res.value) {
          sugestao = bases.orig.get(`${campo}|${res.value}`) ?? res.value
          confianca = res.conflict ? 'Baixa' : 'Média'
          origem = 'rotina2-cnpj'
        }
      }

      if (sugestao === null && campo === 'Registro cc') {
        const rec = bases.byCnpj.get(digits(r.n))
        if (rec) {
          const conta = contaDo(rec, r.tipo)
          if (conta !== null) {
            sugestao = conta
            confianca = 'Alta'
            origem = 'rotina2-cnpj'
          }
        }
      }

      out.push({
        linha: r.linha,
        campo,
        sugestao,
        confianca,
        origem,
        t: r.t ?? null,
        emp: r.emp ?? null,
        tipo: r.tipo ?? null,
        dt: r.dt ?? null,
      })
    }
  }
  return out
}

export { ORIGEM_DEDUZIDO }
