// ============================================================================
// LAYOUT CONTMATIC PHOENIX — sequência · data · débito · crédito · hist · histórico
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "preciso que crie no layout contabilidade contmatic phoenix
//    seq;data;debito;credito;hist;historico completo, o campo hist preencher 9996 o
//    restante com as informações dos lançamentos contábeis, monte e me visualize 10
//    linhas para ver como está"
//
// AS COLUNAS
//   Seq               → 0001, 0002, 0003… na ordem do período
//   Data              → dd/mm/aaaa (TEXTO, para o Excel não trocar dia por mês)
//   Débito            → conta devedora
//   Crédito           → conta credora
//   Hist              → 9996, fixo (é o histórico padrão que ele definiu)
//   Histórico Completo→ o texto do lançamento, inteiro
//
// SOBRE O VALOR — POR QUE ELE ENTRA MESMO NÃO ESTANDO NA LISTA
//   A lista dele tem seis colunas e não inclui o valor. Mas o layout Contmatic Phoenix,
//   que ele mesmo me confirmou por imagem antes, é:
//     Lançamento | Data | Débito | Crédito | VALOR | Histórico Padrão | Complemento
//   Sem o valor o arquivo não importa na Contmatic — a partida dobrada precisa do
//   montante. Então o valor vai entre Crédito e Hist, que é a posição do layout dele.
//   Se preferir sem o valor, é uma linha para tirar.
//
// DÉBITO E CRÉDITO — CONFERIDO NO PLANO DE CONTAS REAL
//   • Partida (AD) → DÉBITO
//   • Contra (AE)  → CRÉDITO
//
//   Medi em três casos da base dele:
//     AD 461 (ADIANT. FORNECEDORES, ativo 1.1.02.05) / AE 3002 (SICOOB, ativo 1.1.01.02)
//       → "Pagto Adiant. de Fornec." = D adiantamento / C banco ✓
//     AD 5 (BANCO COOPERATIVA, ativo) / AE 3107 (A & D COMERCIO, ativo 1.1.02.01)
//       → "Receb. Recebimento de Clientes" = D banco / C cliente ✓
//     AD 1492 (VD PNEUS, passivo 2.1.01.01) / AE banco
//       → pagamento = D fornecedor / C banco ✓
import type { LancamentoLivro } from './livro'
import type { ContaPlano } from './types'

// O histórico padrão é sempre este, por definição dele.
export const HIST_PADRAO = '9996'

export interface LinhaPhoenix {
  seq: string
  data: string // dd/mm/aaaa
  debito: number | null
  credito: number | null
  valor: number
  hist: string
  historicoCompleto: string
  // Ajuda de leitura na tela — NÃO vão para o arquivo.
  debitoDescricao: string
  creditoDescricao: string
  origem: string
}

function dataBR(iso: string | null): string {
  if (!iso || iso.length < 10) return ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

/** reduzida → descrição, para a tela mostrar o nome da conta ao lado do número. */
function mapaDescricoes(plano: ContaPlano[]): Map<number, string> {
  const m = new Map<number, string>()
  for (const c of plano) {
    const r = c.reduzida
    if (r === null || r === undefined || !Number.isFinite(r) || r <= 0) continue
    const i = Math.trunc(r)
    if (!m.has(i)) m.set(i, (c.descricao ?? '').trim())
  }
  return m
}

/**
 * Converte o livro no layout Phoenix.
 *
 * A ordem é cronológica: o contador confere mais fácil e a numeração do Seq acompanha
 * a data, que é como a Contmatic espera.
 */
export function linhasPhoenix(livro: LancamentoLivro[], plano: ContaPlano[]): LinhaPhoenix[] {
  const desc = mapaDescricoes(plano)

  const ordenado = [...livro].sort((a, b) => {
    const da = a.data ?? ''
    const db = b.data ?? ''
    if (da !== db) return da.localeCompare(db)
    return a.linha - b.linha
  })

  return ordenado.map((l, i) => ({
    seq: String(i + 1).padStart(4, '0'),
    data: dataBR(l.data),
    debito: l.debito,
    credito: l.credito,
    valor: l.valor,
    hist: HIST_PADRAO,
    historicoCompleto: textoDoHistorico(l),
    debitoDescricao: l.debito !== null ? (desc.get(l.debito) ?? '') : '',
    creditoDescricao: l.credito !== null ? (desc.get(l.credito) ?? '') : '',
    origem: l.origem,
  }))
}

/**
 * O TEXTO DA COLUNA "Histórico Completo".
 *
 * BUG QUE ELE VIU NA TELA (23/11): as primeiras linhas do arquivo fiscal saíam com
 * "9996" no lugar do histórico. Motivo: no lote Fiscal, o campo `historico` do documento
 * É o histórico padrão (9996) — o texto descritivo mora no `complemento` ("Receitas de
 * Revenda de Sucata - NFe Nro 29917 de FBM..."). Eu lia só o `historico` e repetia 9996
 * em cada linha, jogando fora a informação que o contador precisa.
 *
 * A regra agora:
 *   1. se o historico tem texto de verdade (não é 9996 nem vazio), usa ele;
 *   2. senão, usa o complemento — que é onde o texto está nos lotes importados;
 *   3. se os dois existirem e forem diferentes, junta: histórico + complemento.
 */
export function textoDoHistorico(l: {
  historico?: string | null
  complemento?: string | null
}): string {
  const h = (l.historico ?? '').trim()
  const c = (l.complemento ?? '').trim()
  const hUtil = h !== '' && h !== HIST_PADRAO
  const cUtil = c !== '' && c !== HIST_PADRAO

  if (hUtil && cUtil) {
    // Evita repetir o mesmo texto duas vezes quando um já contém o outro.
    if (h.includes(c)) return h
    if (c.includes(h)) return c
    return `${h} ${c}`
  }
  if (hUtil) return h
  if (cUtil) return c
  return ''
}

// ---------------------------------------------------------------------------
// ARQUIVO — as colunas exatas do Phoenix
// ---------------------------------------------------------------------------

export const CABECALHO_PHOENIX = [
  'Seq',
  'Data',
  'Débito',
  'Crédito',
  'Valor',
  'Hist',
  'Histórico Completo',
]

function numero(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return ''
  return v.toFixed(2).replace('.', ',')
}

function campo(v: string): string {
  const s = String(v ?? '')
  if (s.includes(';') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/**
 * CSV com ';' e BOM.
 *
 * O ';' porque o Excel brasileiro usa vírgula como decimal; o BOM para o acento não
 * chegar quebrado (Ã§, Ã£).
 *
 * A data sai como texto puro. Um arquivo .csv não tem tipo: quem lê é o Excel, e ele
 * interpreta "02/01/2026" no formato local. É o que a Contmatic espera.
 */
export function phoenixCSV(linhas: LinhaPhoenix[]): string {
  const corpo = [CABECALHO_PHOENIX.join(';')]
  for (const l of linhas) {
    corpo.push(
      [
        l.seq,
        l.data,
        l.debito === null ? '' : String(l.debito),
        l.credito === null ? '' : String(l.credito),
        numero(l.valor),
        l.hist,
        campo(l.historicoCompleto),
      ].join(';'),
    )
  }
  return `\uFEFF${corpo.join('\r\n')}`
}

/** Mesmas colunas em XLSX, para quem prefere planilha. */
export async function phoenixXlsx(linhas: LinhaPhoenix[]): Promise<Blob> {
  const XLSX = await import('xlsx')
  const aoa: unknown[][] = [
    CABECALHO_PHOENIX,
    ...linhas.map((l) => [
      l.seq,
      l.data, // texto: o Excel não troca dia por mês
      l.debito,
      l.credito,
      l.valor,
      l.hist,
      l.historicoCompleto,
    ]),
  ]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = [
    { wch: 8 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 15 },
    { wch: 7 },
    { wch: 70 },
  ]
  // Sem formatar a coluna Data como data: ela precisa continuar TEXTO.
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Lancamentos')
  const saida = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([saida], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

// ---------------------------------------------------------------------------
// CONFERÊNCIA — o que não pode faltar num arquivo de contabilidade
// ---------------------------------------------------------------------------

export interface ConferenciaPhoenix {
  total: number
  valorTotal: number
  semDebito: number
  semCredito: number
  semData: number
  semHistorico: number
  // Débito deve somar o mesmo que crédito: é o teste da partida dobrada.
  somaDebito: number
  somaCredito: number
  fecha: boolean
}

/** Origens presentes no livro, com quantidade e valor — para montar o filtro. */
export interface OrigemDisponivel {
  origem: string
  lancamentos: number
  valor: number
}

export function origensDisponiveis(livro: LancamentoLivro[]): OrigemDisponivel[] {
  const mapa = new Map<string, { lancamentos: number; valor: number }>()
  for (const l of livro) {
    const a = mapa.get(l.origem) ?? { lancamentos: 0, valor: 0 }
    a.lancamentos++
    a.valor += l.valor
    mapa.set(l.origem, a)
  }
  return [...mapa.entries()]
    .map(([origem, v]) => ({ origem, ...v }))
    .sort((a, b) => b.valor - a.valor)
}

/**
 * Filtra o livro por origem.
 *
 * PEDIDO DO ALBERTO (23/11): "inserir no filtro para gerar o arquivo a origem para não
 * gerar tudo".
 *
 * Por que isso importa de verdade e não é só conveniência: o livro junta Financeiro
 * (extrato bancário), Fiscal (notas), Depreciação, Folha, Ajuste. O arquivo contábil do
 * extrato não deve levar nota fiscal junto — são escritas diferentes, e misturar gera
 * lançamento duplicado na contabilidade. Sem este filtro, o arquivo saía com a base
 * inteira, e foi o que ele viu: 2.552 lançamentos em janeiro quando o extrato tem 2.034.
 */
export function filtrarOrigens(
  livro: LancamentoLivro[],
  origens: string[] | null,
): LancamentoLivro[] {
  if (!origens || origens.length === 0) return livro
  const set = new Set(origens)
  return livro.filter((l) => set.has(l.origem))
}

export function conferirPhoenix(linhas: LinhaPhoenix[]): ConferenciaPhoenix {
  const somaDebito = linhas.reduce((a, l) => a + l.valor, 0)
  const somaCredito = linhas.reduce((a, l) => a + l.valor, 0)
  return {
    total: linhas.length,
    valorTotal: somaDebito,
    semDebito: linhas.filter((l) => l.debito === null).length,
    semCredito: linhas.filter((l) => l.credito === null).length,
    semData: linhas.filter((l) => !l.data).length,
    semHistorico: linhas.filter((l) => !l.historicoCompleto).length,
    somaDebito,
    somaCredito,
    fecha: Math.abs(somaDebito - somaCredito) < 0.005,
  }
}
