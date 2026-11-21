// SNAPSHOT DO ÚLTIMO BANCO — abrir o sistema sem reimportar a planilha.
//
// O Alberto pediu: ao abrir, o sistema pergunta se ele quer importar uma nova
// atualização da planilha. Se ele disser NÃO, o sistema tem de abrir com o último
// banco já atualizado e deixar trabalhar normalmente.
//
// Como isso funciona: toda importação bem-sucedida grava um snapshot do estado
// (lançamentos, Cli-For, Plano de Contas, apelido, exercício) no IndexedDB. Ao abrir
// sem planilha, o snapshot é reconstruído e as rotinas rodam nele — as abas ficam
// exatamente como estavam, sem depender do arquivo .xlsm.
//
// Por que salvar o estado inteiro e não só o banco de lançamentos: Cli-For e Plano de
// Contas são a base das rotinas (dedução de conta, descrição). Sem eles o sistema
// abriria "oco". O snapshot é a fotografia completa.
import type { EstadoApp } from './estado'
import type { LinhaBD, CliFor, ContaPlano } from './types'
import { gravarMeta, lerMeta } from './db'

const CHAVE = 'snapshotBanco'

export interface Snapshot {
  nomeArquivo: string
  apelido?: string
  executadoEm: string
  ignoradosTeste?: number
  ignoradosOutraEmpresa?: number
  bd: LinhaBD[]
  cliFor: CliFor[]
  planoContas: ContaPlano[]
  // Quantos lançamentos o banco tinha quando o snapshot foi feito.
  total: number
}

// Grava a fotografia do estado atual. Chamado ao fim de cada importação.
export async function salvarSnapshot(estado: EstadoApp): Promise<void> {
  const snap: Snapshot = {
    nomeArquivo: estado.nomeArquivo,
    apelido: estado.apelido,
    executadoEm: estado.executadoEm,
    ignoradosTeste: estado.ignoradosTeste,
    ignoradosOutraEmpresa: estado.ignoradosOutraEmpresa,
    bd: estado.bd,
    cliFor: estado.cliFor,
    planoContas: estado.planoContas,
    total: estado.bd.length,
  }
  await gravarMeta(CHAVE, snap)
}

// Lê a fotografia. Devolve null quando nunca houve importação.
export async function lerSnapshot(): Promise<Snapshot | null> {
  const s = await lerMeta<Snapshot>(CHAVE)
  if (!s || !Array.isArray(s.bd) || s.bd.length === 0) return null
  return s
}

// Resumo para a tela de abertura: o que existe para abrir e de quando é.
export async function resumoSnapshot(): Promise<{
  existe: boolean
  total: number
  apelido?: string
  executadoEm?: string
  nomeArquivo?: string
  valorTotal?: number
  serieMensal?: number[]
  mesesComMovimento?: number
} | null> {
  const s = await lerSnapshot()
  if (!s) return { existe: false, total: 0 }

  // Valor e movimento mês a mês: é o que alimenta os cartões e o gráfico da
  // segunda tela de abertura, sem precisar reimportar a planilha.
  let valorTotal = 0
  const serie = Array.from({ length: 12 }, () => 0)
  let mesesComMovimento = 0
  for (const l of s.bd) {
    const v = typeof l.ac === 'number' ? l.ac : 0
    valorTotal += v
    if (l.dt) {
      const m = Number(l.dt.slice(5, 7)) - 1
      if (m >= 0 && m < 12) serie[m] += v
    }
  }
  mesesComMovimento = serie.filter((x) => x > 0).length

  return {
    existe: true,
    total: s.total,
    apelido: s.apelido,
    executadoEm: s.executadoEm,
    nomeArquivo: s.nomeArquivo,
    valorTotal,
    serieMensal: serie,
    mesesComMovimento,
  }
}

// Data legível (dd/mm/aaaa hh:mm) para mostrar na abertura.
export function quandoLegivel(iso: string | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
