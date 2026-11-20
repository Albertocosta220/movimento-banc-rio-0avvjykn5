// Leitura da planilha no navegador: BD, Cli-For e Plano de Contas.
// `sheetRows` corta a leitura em 21.991 linhas — a aba GPT cache tem 739 mil
// linhas e é a causa da lentidão ao abrir o arquivo.
import type { LinhaBD, CliFor, ContaPlano } from './types'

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

// Todas as 33 colunas da BD (A..AG). A tela mostra a linha inteira; a leitura
// completa custa pouco e evita a frustração de não ver um dado que está na planilha.
const TEXTO_BD: Record<string, keyof LinhaBD> = {
  B: 'b',
  C: 'emp',
  D: 'd',
  E: 'e',
  F: 'tipo',
  G: 'g',
  I: 'i',
  J: 'j',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  P: 'p',
  Q: 'q',
  R: 'pc',
  S: 's',
  T: 't',
  U: 'u',
  V: 'v',
  W: 'w',
  X: 'x',
  Y: 'y',
  AG: 'ag',
}

// Colunas que ficam vazias quando a fórmula devolve "" — o que interessa aqui é o valor.
const TODAS_BD = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  'AA',
  'AB',
  'AC',
  'AD',
  'AE',
  'AF',
  'AG',
] as const

export interface Importado {
  bd: LinhaBD[]
  cliFor: CliFor[]
  planoContas: ContaPlano[]
  nomeArquivo: string
}

export async function lerPlanilha(
  file: File,
  aoProgredir?: (etapa: string) => void,
): Promise<Importado> {
  aoProgredir?.('Lendo o arquivo…')
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()

  aoProgredir?.('Abrindo as abas BD, Cli-For e Plano de Contas…')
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
    for (const col of TODAS_BD) {
      const celula = abaBD[`${col}${row}`] as Celula
      c[col] = celula?.v
      if (celula?.v !== undefined && celula?.v !== null && String(celula.v).trim() !== '')
        temDado = true
    }
    if (!temDado) continue

    const linha: LinhaBD = {
      linha: row,
      seq: typeof c.A === 'number' ? (c.A as number) : texto(c.A),
      dt: dataISO(c.H),
      o: numero(c.O),
      ad: numero(c.AD),
      ae: numero(c.AE),
      ac: numero(c.AC),
      af: texto(c.AF),
      z: numero(c.Z),
      aa: numero(c.AA),
      ab: numero(c.AB),
    }
    for (const [col, campo] of Object.entries(TEXTO_BD)) {
      linha[campo] = texto(c[col])
    }
    bd.push(linha)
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
      // ATENÇÃO às colunas (cabeçalho real da aba Cli-For):
      //   B = CNPJ/CPF · C = NOME · Q = EMAIL · R = CONTACLIENTE · S = CONTAFORNECEDOR
      // A conta do cliente é R (17) e a do fornecedor é S (18). Ler Q/R aqui
      // devolvia e-mail no lugar da conta e corrompia todo o Registro cc.
      cliFor.push({
        cnpj,
        nome: String(nomeRaw),
        cli: numero((abaCli[`R${row}`] as Celula)?.v),
        forn: numero((abaCli[`S${row}`] as Celula)?.v),
      })
    }
  }

  aoProgredir?.('Lendo o Plano de Contas…')
  const planoContas: ContaPlano[] = []
  const abaPlano = wb.Sheets['Plano de Contas']
  if (abaPlano) {
    for (let row = 2; row <= 6000; row++) {
      const descricao = texto((abaPlano[`D${row}`] as Celula)?.v)
      const conta = texto((abaPlano[`C${row}`] as Celula)?.v)
      const reduzida = numero((abaPlano[`H${row}`] as Celula)?.v)
      const grupo = texto((abaPlano[`G${row}`] as Celula)?.v)
      if (!descricao && !conta) continue
      planoContas.push({ reduzida, conta, descricao, grupo })
    }
  }

  if (bd.length === 0) throw new Error('Não encontrei lançamentos na aba BD (linha 32 em diante).')
  return { bd, cliFor, planoContas, nomeArquivo: file.name }
}
