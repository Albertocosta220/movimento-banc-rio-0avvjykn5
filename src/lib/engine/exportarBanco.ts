// Exportação completa do banco de dados.
//
// Dois tipos de saída, conforme o pedido do Alberto:
//
//  1. BANCO INTEIRO em .xlsx — do mesmo jeito que foi importado. Sai uma aba por
//     origem (BD com as 33 colunas A..AG na mesma ordem e com o mesmo cabeçalho da
//     linha 31), mais Cli-For e Plano de Contas. Assim o arquivo pode ser aberto no
//     Excel e conferido contra a planilha original, coluna a coluna.
//
//  2. LANÇAMENTOS CONTÁBEIS por período — o formato da contabilidade:
//     Seq · Data · Partida · Contra · Conferência · Hist (9996) · Histórico Completo.
//     TODOS os lançamentos do banco entram: os que já estavam completos na planilha
//     e os que o Alberto liberou. O que estiver vazio sai vazio (nunca inventado).
import type { LinhaBD } from './types'
import { CAMPOS, COLUNA } from './types'
import type { EstadoApp, Decisao } from './estado'
import { bdResolvida } from './aplicar'

// ---------- 1. banco inteiro em xlsx ----------

// Cabeçalho na MESMA ordem da planilha (linha 31 da BD): A..AG.
const CABECALHO_BD = [
  'Seq',
  'Contas Principal',
  'Empresa',
  'Conc',
  'Status',
  'Tipo',
  'Mês',
  'DATA',
  'DIA DA SEMANA',
  'Contas Bancarias',
  'Conta Corrente',
  'TP Movimentos',
  'Destino',
  'CNPJ/CPF',
  'Registro cc',
  'DOC',
  'Complemento',
  'Plano Contas',
  'Historico',
  'Complemento planilha',
  'Pagto/Recto',
  'Complementar',
  'Contrato',
  'FIDC',
  'Bx Titulo',
  'RECEBIMENTO',
  'PAGAMENTOS',
  'Valor Fiscal',
  'Conferencia',
  'Partida',
  'Contra',
  'Historico Completo',
  'Origem Bancaria',
]

// Valor de cada linha na ordem do cabeçalho acima.
function valoresBD(l: LinhaBD): unknown[] {
  return [
    l.seq ?? null,
    l.b ?? null,
    l.emp ?? null,
    l.d ?? null,
    l.e ?? null,
    l.tipo ?? null,
    l.g ?? null,
    l.dt ?? null,
    l.i ?? null,
    l.j ?? null,
    l.k ?? null,
    l.l ?? null,
    l.m ?? null,
    l.n ?? null,
    l.o ?? null,
    l.p ?? null,
    l.q ?? null,
    l.pc ?? null,
    l.s ?? null,
    l.t ?? null,
    l.u ?? null,
    l.v ?? null,
    l.w ?? null,
    l.x ?? null,
    l.y ?? null,
    l.z ?? null,
    l.aa ?? null,
    l.ab ?? null,
    l.ac ?? null,
    l.ad ?? null,
    l.ae ?? null,
    l.af ?? null,
    l.ag ?? null,
  ]
}

export interface OpcoesXlsx {
  // Incluir uma coluna final dizendo o que veio do app (para auditar).
  marcarOrigem?: boolean
}

export async function exportarBancoXlsx(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  opcoes: OpcoesXlsx = {},
): Promise<Blob> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  // --- aba BD: o banco inteiro, com os valores já aplicados ---
  const resolvidas = bdResolvida(estado, decisoes)
  const cabecalho = [...CABECALHO_BD]
  if (opcoes.marcarOrigem) cabecalho.push('Origem do preenchimento')

  const aoa: unknown[][] = [cabecalho]
  for (const l of resolvidas) {
    const linha = valoresBD(l)
    if (opcoes.marcarOrigem) {
      const marcas = CAMPOS.filter((c) => l.origemPorCampo[c]).map(
        (c) => `${COLUNA[c]}=${l.origemPorCampo[c]}`,
      )
      linha.push(marcas.join(' '))
    }
    aoa.push(linha)
  }
  const wsBD = XLSX.utils.aoa_to_sheet(aoa)
  wsBD['!cols'] = cabecalho.map((c) => ({
    wch: c === 'Complemento planilha' || c === 'Historico Completo' ? 46 : c === 'Seq' ? 8 : 18,
  }))
  XLSX.utils.book_append_sheet(wb, wsBD, 'BD')

  // --- aba Cli-For ---
  const cliAoa: unknown[][] = [['CNPJ/CPF', 'NOME', 'CONTACLIENTE (17)', 'CONTAFORNECEDOR (18)']]
  for (const c of estado.cliFor) cliAoa.push([c.cnpj, c.nome, c.cli, c.forn])
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cliAoa), 'Cli-For')

  // --- aba Plano de Contas ---
  const planoAoa: unknown[][] = [['Conta', 'Descrição', 'CC-C (grupo)', 'Reduzida']]
  for (const p of estado.planoContas) {
    planoAoa.push([p.conta, p.descricao, p.grupo, p.reduzida])
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(planoAoa), 'Plano de Contas')

  // --- aba de decisões do Alberto (auditoria) ---
  const decAoa: unknown[][] = [['Linha BD', 'Campo', 'Valor', 'Quando']]
  for (const d of Object.values(decisoes)) {
    decAoa.push([d.linha, d.campo, d.valor, d.quando ?? ''])
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(decAoa), 'Decisoes')

  const saida = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([saida], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

// ---------- 2. lançamentos contábeis por período ----------

export interface Periodo {
  de?: string // aaaa-mm-dd
  ate?: string // aaaa-mm-dd
}

export interface LinhaContabil {
  seq: string
  data: string | null
  partida: number | null
  contra: number | null
  conferencia: number | null
  hist: string
  historicoCompleto: string
  linhaBD: number
  empresa: string | null
  origem: 'planilha' | 'app'
}

// Converte aaaa-mm-dd em dd/mm/aaaa (formato da contabilidade).
function dataBR(iso: string | null | undefined): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

// TODOS os lançamentos do banco, filtrados pelo período.
//
// "Liberado para exportar" aqui significa: entra tudo o que existe no banco, com os
// valores já resolvidos (planilha + decisões). Nada é barrado por estar incompleto —
// o que faltar sai vazio, para o contador ver e tratar.
export function lancamentosContabeis(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  periodo: Periodo = {},
): LinhaContabil[] {
  const resolvidas = bdResolvida(estado, decisoes)
  const de = periodo.de && periodo.de.trim() !== '' ? periodo.de : null
  const ate = periodo.ate && periodo.ate.trim() !== '' ? periodo.ate : null

  const out: LinhaContabil[] = []
  let n = 0
  for (const l of resolvidas) {
    if (de && (!l.dt || l.dt < de)) continue
    if (ate && (!l.dt || l.dt > ate)) continue
    n++
    const ganhoPorApp = Object.keys(l.origemPorCampo).length > 0
    out.push({
      seq: String(n).padStart(4, '0'),
      data: l.dt ?? null,
      partida: typeof l.ad === 'number' ? l.ad : null,
      contra: typeof l.ae === 'number' ? l.ae : null,
      conferencia: typeof l.ac === 'number' ? l.ac : null,
      hist: '9996',
      historicoCompleto: l.af ?? '',
      linhaBD: l.linha,
      empresa: l.emp ?? null,
      origem: ganhoPorApp ? 'app' : 'planilha',
    })
  }
  return out
}

// CSV no formato da contabilidade (Excel abre direto, com BOM UTF-8).
export function contabilCSV(linhas: LinhaContabil[]): string {
  const cab = [
    'Seq',
    'Data',
    'Partida',
    'Contra',
    'Conferencia',
    'Hist',
    'Historico Completo',
    'Linha BD',
    'Empresa',
    'Origem',
  ]
  const corpo = linhas.map((l) => [
    l.seq,
    dataBR(l.data),
    l.partida ?? '',
    l.contra ?? '',
    l.conferencia === null
      ? ''
      : l.conferencia.toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
    l.hist,
    `"${l.historicoCompleto.replace(/"/g, '""')}"`,
    l.linhaBD,
    l.empresa ?? '',
    l.origem,
  ])
  return ['\ufeff' + cab.join(';'), ...corpo.map((r) => r.join(';'))].join('\r\n')
}

// Também em xlsx, para quem prefere planilha.
export async function contabilXlsx(linhas: LinhaContabil[]): Promise<Blob> {
  const XLSX = await import('xlsx')
  const aoa: unknown[][] = [
    [
      'Seq',
      'Data',
      'Partida',
      'Contra',
      'Conferencia',
      'Hist',
      'Historico Completo',
      'Linha BD',
      'Empresa',
    ],
    ...linhas.map((l) => [
      l.seq,
      dataBR(l.data),
      l.partida,
      l.contra,
      l.conferencia,
      l.hist,
      l.historicoCompleto,
      l.linhaBD,
      l.empresa,
    ]),
  ]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = [
    { wch: 8 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 8 },
    { wch: 60 },
    { wch: 10 },
    { wch: 12 },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Contabil')
  const saida = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([saida], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export function baixarBlob(nome: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

// Datas de apoio para o seletor de período: menor e maior data do banco.
export function periodoDoBanco(estado: EstadoApp): { min: string | null; max: string | null } {
  let min: string | null = null
  let max: string | null = null
  for (const l of estado.bd) {
    if (!l.dt) continue
    if (!min || l.dt < min) min = l.dt
    if (!max || l.dt > max) max = l.dt
  }
  return { min, max }
}
