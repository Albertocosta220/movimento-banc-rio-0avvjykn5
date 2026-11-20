// Sincronização incremental entre a planilha importada e o banco.
//
// Regra: nada é reimportado. A chave natural é o `seq` (coluna A), que é único
// na BD inteira (21.959 lançamentos, 21.959 valores distintos). A linha da
// planilha NÃO serve de chave — ela muda quando alguém insere ou apaga uma linha.
//
// Resultado da comparação: inseridos, alterados (com o campo a campo) e excluídos.
import { norm, digits, isEmpty } from './normalize'
import { CAMPOS, type Campo, type LinhaBD } from './types'

// Retrato de um lançamento como fica gravado no banco.
export interface LancamentoGravado {
  chave: string // seq, em texto
  linha: number
  data: string | null
  empresa: string | null
  tipo: string | null
  complemento: string | null
  tp_movimentos: string | null
  destino: string | null
  cnpj_cpf: string | null
  registro_cc: string | null
  partida: string | null
  contra: string | null
  conferencia: number | null
  historico: string | null
  hash: string
  excluido?: boolean
  origens?: Record<string, string>
}

export type TipoEvento = 'inserido' | 'alterado' | 'excluido'

export interface Evento {
  chave: string
  tipo: TipoEvento
  campo: string
  valorAnterior: string | null
  valorNovo: string | null
  linhaAntiga?: number | null
  linhaNova?: number | null
}

export interface ResultadoSync {
  inseridos: LancamentoGravado[]
  alterados: Array<{ antes: LancamentoGravado; depois: LancamentoGravado }>
  excluidos: LancamentoGravado[]
  inalterados: number
  eventos: Evento[]
}

// Chave natural do lançamento. Usa o seq; se faltar, cai num composto estável.
export function chaveDe(r: LinhaBD): string {
  const seq = String(r.seq ?? '').trim()
  if (seq !== '' && seq !== '0') return `SEQ:${seq}`
  const partes = [r.dt ?? '', norm(r.emp), norm(r.tipo), norm(r.t), String(r.ac ?? '')]
  return `CMP:${partes.join('|')}`
}

// Hash estável dos campos que importam para o diff.
// Inclui a linha porque uma mudança de posição também é uma alteração a registrar.
export function hashDe(r: {
  linha: number
  data: string | null
  empresa: string | null
  tipo: string | null
  complemento: string | null
  tp_movimentos: string | null
  destino: string | null
  cnpj_cpf: string | null
  registro_cc: string | null
  partida: string | null
  contra: string | null
  conferencia: number | null
  historico: string | null
}): string {
  const s = [
    r.linha,
    r.data ?? '',
    norm(r.empresa),
    norm(r.tipo),
    norm(r.complemento),
    norm(r.tp_movimentos),
    norm(r.destino),
    digits(r.cnpj_cpf),
    r.registro_cc ?? '',
    r.partida ?? '',
    r.contra ?? '',
    r.conferencia === null ? '' : r.conferencia.toFixed(2),
    norm(r.historico),
  ].join('\u0001')
  // FNV-1a de 32 bits, suficiente para detectar mudança e curto para o banco
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// Converte a linha da planilha no registro que vai ao banco.
export function paraGravado(r: LinhaBD): LancamentoGravado {
  const base = {
    linha: r.linha,
    data: r.dt ?? null,
    empresa: r.emp ?? null,
    tipo: r.tipo ?? null,
    complemento: r.t ?? null,
    tp_movimentos: r.l ?? null,
    destino: r.m ?? null,
    cnpj_cpf: r.n ?? null,
    registro_cc: r.o === null || r.o === undefined || r.o === '' ? null : String(r.o),
    partida: r.ad === null || r.ad === undefined ? null : String(r.ad),
    contra: r.ae === null || r.ae === undefined ? null : String(r.ae),
    conferencia: typeof r.ac === 'number' ? r.ac : null,
    historico: r.af ?? null,
  }
  return { chave: chaveDe(r), ...base, hash: hashDe(base) }
}

const ROTULO_CAMPO: Record<string, string> = {
  linha: 'Linha',
  data: 'Data',
  empresa: 'Empresa',
  tipo: 'Tipo',
  complemento: 'Complemento planilha',
  tp_movimentos: 'TP Movimentos',
  destino: 'Destino',
  cnpj_cpf: 'CNPJ/CPF',
  registro_cc: 'Registro cc',
  partida: 'Partida',
  contra: 'Contra',
  conferencia: 'Conferência',
  historico: 'Histórico Completo',
}

const CAMPOS_COMPARADOS = [
  'linha',
  'data',
  'empresa',
  'tipo',
  'complemento',
  'tp_movimentos',
  'destino',
  'cnpj_cpf',
  'registro_cc',
  'partida',
  'contra',
  'conferencia',
  'historico',
] as const

function iguais(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || a === undefined) return b === null || b === undefined
  if (b === null || b === undefined) return false
  return String(a) === String(b)
}

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v)
  return s === '' ? null : s
}

// Compara o que está no banco com o que veio da planilha.
export function comparar(
  noBanco: LancamentoGravado[],
  daPlanilha: LancamentoGravado[],
): ResultadoSync {
  const mapaBanco = new Map<string, LancamentoGravado>()
  for (const l of noBanco) mapaBanco.set(l.chave, l)

  const mapaPlanilha = new Map<string, LancamentoGravado>()
  for (const l of daPlanilha) mapaPlanilha.set(l.chave, l)

  const inseridos: LancamentoGravado[] = []
  const alterados: ResultadoSync['alterados'] = []
  const eventos: Evento[] = []
  let inalterados = 0

  for (const [chave, novo] of mapaPlanilha) {
    const antigo = mapaBanco.get(chave)

    if (!antigo) {
      inseridos.push(novo)
      eventos.push({
        chave,
        tipo: 'inserido',
        campo: '—',
        valorAnterior: null,
        valorNovo: novo.complemento ?? novo.chave,
        linhaNova: novo.linha,
      })
      continue
    }

    if (antigo.hash === novo.hash) {
      inalterados++
      continue
    }

    // Mudou: registra campo a campo o que mudou (inclusive a posição).
    alterados.push({ antes: antigo, depois: novo })
    for (const campo of CAMPOS_COMPARADOS) {
      const a = (antigo as unknown as Record<string, unknown>)[campo]
      const b = (novo as unknown as Record<string, unknown>)[campo]
      if (iguais(a, b)) continue
      eventos.push({
        chave,
        tipo: 'alterado',
        campo: ROTULO_CAMPO[campo] ?? campo,
        valorAnterior: texto(a),
        valorNovo: texto(b),
        linhaAntiga: antigo.linha,
        linhaNova: novo.linha,
      })
    }
  }

  const excluidos: LancamentoGravado[] = []
  for (const [chave, antigo] of mapaBanco) {
    if (mapaPlanilha.has(chave)) continue
    if ((antigo as unknown as { excluido?: boolean }).excluido) continue
    excluidos.push(antigo)
    eventos.push({
      chave,
      tipo: 'excluido',
      campo: '—',
      valorAnterior: antigo.complemento ?? antigo.chave,
      valorNovo: null,
      linhaAntiga: antigo.linha,
    })
  }

  return { inseridos, alterados, excluidos, inalterados, eventos }
}

// Quantos campos da BD ainda estão vazios num registro vindo do banco.
export function camposVazios(l: LancamentoGravado): Campo[] {
  const valores: Record<Campo, unknown> = {
    'TP Movimentos': l.tp_movimentos,
    Destino: l.destino,
    'CNPJ/CPF': l.cnpj_cpf,
    'Registro cc': l.registro_cc,
  }
  return CAMPOS.filter((c) => isEmpty(valores[c]))
}
