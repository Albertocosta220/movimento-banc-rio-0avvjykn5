// Leitura da planilha no navegador: BD e Cli-For.
// `sheetRows` corta a leitura em 21.991 linhas — a aba GPT cache tem 739 mil
// linhas e é a causa da lentidão ao abrir o arquivo.
import type { LinhaBD, CliFor } from './types'

type Celula = { v?: unknown; w?: string; f?: string } | undefined

interface Aba {
  [endereco: string]: { v?: unknown; w?: string; f?: string }
}

interface Livro {
  SheetNames: string[]
  Sheets: Record<string, Aba>
}

const MAX_LINHAS = 21991

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function dataISO(v: unknown): string | null {
  if (!v) return null
  if (v instanceof Date) {
    const d = new Date(v.getTime() + v.getTimezoneOffset() * 60000)
    return d.toISOString().slice(0, 10)
  }
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400 * 1000)
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

const COLUNAS_BD = [
  'A',
  'C',
  'F',
  'H',
  'L',
  'M',
  'N',
  'O',
  'R',
  'T',
  'AD',
  'AE',
  'AC',
  'AF',
] as const

export interface Importado {
  bd: LinhaBD[]
  cliFor: CliFor[]
  nomeArquivo: string
}

export async function lerPlanilha(
  file: File,
  aoProgredir?: (etapa: string) => void,
): Promise<Importado> {
  aoProgredir?.('Lendo o arquivo…')
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()

  aoProgredir?.('Abrindo as abas BD e Cli-For…')
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    sheetRows: MAX_LINHAS,
  }) as unknown as Livro

  const abaBD = wb.Sheets.BD
  if (!abaBD) throw new Error('A planilha precisa ter a aba "BD".')

  aoProgredir?.('Lendo os lançamentos…')
  const bd: LinhaBD[] = []
  for (let row = 32; row <= 21990; row++) {
    const c: Record<string, unknown> = {}
    let temDado = false
    for (const col of COLUNAS_BD) {
      const celula = abaBD[`${col}${row}`] as Celula
      c[col] = celula?.v
      if (celula?.v !== undefined && celula?.v !== null && String(celula.v).trim() !== '')
        temDado = true
    }
    if (!temDado) continue

    const seqRaw = c.A
    bd.push({
      linha: row,
      seq: typeof seqRaw === 'number' ? seqRaw : texto(seqRaw),
      dt: dataISO(c.H),
      emp: texto(c.C),
      tipo: texto(c.F),
      t: texto(c.T),
      pc: texto(c.R),
      l: texto(c.L),
      m: texto(c.M),
      n: texto(c.N),
      o: numero(c.O),
      ad: numero(c.AD),
      ae: numero(c.AE),
      ac: numero(c.AC),
      af: texto(c.AF),
    })
  }

  aoProgredir?.('Lendo clientes e fornecedores…')
  const cliFor: CliFor[] = []
  const abaCli = wb.Sheets['Cli-For']
  if (abaCli) {
    for (let row = 2; row <= 12000; row++) {
      const cnpjRaw = (abaCli[`B${row}`] as Celula)?.v
      const nomeRaw = (abaCli[`C${row}`] as Celula)?.v
      const cnpj = String(cnpjRaw ?? '').replace(/\D/g, '')
      if (cnpj.length < 11 || !nomeRaw) continue
      cliFor.push({
        cnpj,
        nome: String(nomeRaw),
        cli: numero((abaCli[`Q${row}`] as Celula)?.v),
        forn: numero((abaCli[`R${row}`] as Celula)?.v),
      })
    }
  }

  if (bd.length === 0) throw new Error('Não encontrei lançamentos na aba BD (linha 32 em diante).')
  return { bd, cliFor, nomeArquivo: file.name }
}
