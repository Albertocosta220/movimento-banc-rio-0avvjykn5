// SALDO INICIAL POR EMPRESA E EXERCÍCIO
//
// O QUE FOI PEDIDO
//   "uma tela de importação do saldo inicial por empresa: VB o seu saldo, ALL o seu
//    saldo, ALENA o seu saldo. A partir deste saldo alimenta todo o sistema. E quando
//    fechar 31/12/2026 ele gera um saldo para o outro ano, como inicial 2027."
//
// COMO FICA
//   • O saldo é guardado POR EMPRESA (apelido) e POR ANO. VB de 2026 não se mistura
//     com VB de 2027 nem com ALL.
//   • Cada linha é uma conta (reduzida) com o seu saldo: positivo = devedor,
//     negativo = credor. É o saldo com que o ano começa.
//   • Esse saldo entra no balancete, no balanço e no razão como saldo de abertura.
//   • No FECHAMENTO do exercício, o sistema apura o saldo final de cada conta
//     (inicial + movimento) e grava como saldo inicial do ano seguinte.
//
// O QUE O FECHAMENTO NÃO FAZ, e eu não escondo: ele NÃO encerra as contas de
// resultado (3.x) contra o patrimônio líquido. Transporta o saldo como está. O
// encerramento do resultado depende de você indicar a conta de lucros/prejuízos.

export interface LinhaSaldo {
  reduzida: number
  saldo: number
}

// saldos[empresa][ano] = { "463": 1234.56 }
export type SaldosPorEmpresa = Record<string, Record<string, Record<string, number>>>

const CHAVE = 'movimento-saldos-iniciais'
const CHAVE_FECHAMENTO = 'movimento-fechamentos'

// ---------- persistência ----------

export function lerSaldos(): SaldosPorEmpresa {
  try {
    const b = localStorage.getItem(CHAVE)
    if (!b) return {}
    const o = JSON.parse(b) as SaldosPorEmpresa
    return o && typeof o === 'object' ? o : {}
  } catch {
    return {}
  }
}

export function gravarSaldos(s: SaldosPorEmpresa): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(s))
  } catch {
    /* cota cheia: não quebra a tela */
  }
}

// Saldo de UMA empresa em UM ano, no formato { "463": valor }.
export function saldoDe(empresa: string, ano: number): Record<string, number> {
  const todos = lerSaldos()
  return todos[empresa]?.[String(ano)] ?? {}
}

// Grava o saldo de uma empresa num ano (substitui o conjunto daquele ano).
export function gravarSaldoDe(empresa: string, ano: number, saldos: Record<string, number>): void {
  const todos = lerSaldos()
  const emp = todos[empresa] ?? {}
  const limpo: Record<string, number> = {}
  for (const [k, v] of Object.entries(saldos)) {
    if (!Number.isFinite(v) || Math.abs(v) < 0.005) continue
    limpo[k] = Number(v.toFixed(2))
  }
  emp[String(ano)] = limpo
  todos[empresa] = emp
  gravarSaldos(todos)
}

export function anosComSaldo(empresa: string): number[] {
  const todos = lerSaldos()
  return Object.keys(todos[empresa] ?? {})
    .map((a) => Number(a))
    .filter((a) => Number.isFinite(a))
    .sort((a, b) => a - b)
}

// Todas as empresas que já têm saldo gravado.
export function empresasComSaldo(): string[] {
  return Object.keys(lerSaldos()).sort()
}

// ---------- totais ----------

export function totalSaldo(saldos: Record<string, number>): {
  devedor: number
  credor: number
  liquido: number
  contas: number
} {
  let devedor = 0
  let credor = 0
  let contas = 0
  for (const v of Object.values(saldos)) {
    if (!Number.isFinite(v) || v === 0) continue
    contas++
    if (v > 0) devedor += v
    else credor += -v
  }
  return { devedor, credor, liquido: devedor - credor, contas }
}

// ---------- fechamento do exercício ----------

// Apura o saldo final de cada conta no ano e devolve o que seria o saldo inicial do
// ano seguinte. Não grava: quem decide é a tela.
export function apurarFechamento(
  lancamentosDoAno: Array<{ debito: number | null; credito: number | null; valor: number }>,
  empresa: string,
  ano: number,
): {
  saldoInicial: Record<string, number>
  movimento: Record<string, number>
  saldoFinal: Record<string, number>
  contas: number
  lancamentos: number
} {
  const inicial = saldoDe(empresa, ano)

  const movimento: Record<string, number> = {}
  for (const l of lancamentosDoAno) {
    if (l.debito !== null) {
      const k = String(l.debito)
      movimento[k] = (movimento[k] ?? 0) + l.valor
    }
    if (l.credito !== null) {
      const k = String(l.credito)
      movimento[k] = (movimento[k] ?? 0) - l.valor
    }
  }

  const contas = new Set<string>([...Object.keys(inicial), ...Object.keys(movimento)])
  const saldoFinal: Record<string, number> = {}
  for (const c of contas) {
    const v = (inicial[c] ?? 0) + (movimento[c] ?? 0)
    if (Math.abs(v) < 0.005) continue
    saldoFinal[c] = Number(v.toFixed(2))
  }

  return {
    saldoInicial: inicial,
    movimento,
    saldoFinal,
    contas: Object.keys(saldoFinal).length,
    lancamentos: lancamentosDoAno.length,
  }
}

export interface FechamentoRegistrado {
  empresa: string
  ano: number
  quando: string
  contas: number
  total: number
}

export function lerFechamentos(): FechamentoRegistrado[] {
  try {
    const b = localStorage.getItem(CHAVE_FECHAMENTO)
    if (!b) return []
    const o = JSON.parse(b) as FechamentoRegistrado[]
    return Array.isArray(o) ? o : []
  } catch {
    return []
  }
}

export function gravarFechamento(f: FechamentoRegistrado): void {
  const todos = lerFechamentos().filter((x) => !(x.empresa === f.empresa && x.ano === f.ano))
  todos.push(f)
  try {
    localStorage.setItem(CHAVE_FECHAMENTO, JSON.stringify(todos))
  } catch {
    /* ignora */
  }
}

export function jaFechado(empresa: string, ano: number): FechamentoRegistrado | null {
  return lerFechamentos().find((f) => f.empresa === empresa && f.ano === ano) ?? null
}

export function removerFechamento(empresa: string, ano: number): void {
  const todos = lerFechamentos().filter((x) => !(x.empresa === empresa && x.ano === ano))
  try {
    localStorage.setItem(CHAVE_FECHAMENTO, JSON.stringify(todos))
  } catch {
    /* ignora */
  }
}

// ---------- normalização de valores lidos do arquivo ----------

// A conta pode vir de DUAS formas, e as duas são aceitas:
//   • CÓDIGO CONTÁBIL — é o formato do arquivo "RELATORIO DE SALDOS" do Alberto:
//       1.1.01.02.00002  →  BANCO ITAU S.A
//   • REDUZIDA — número inteiro simples: 463
// Devolve sempre uma CHAVE de texto; quem converte para reduzida é `paraReduzidas`.
export function normalizarConta(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  const s = String(v).trim()
  if (s.includes('.')) {
    // Valida o formato do código: N.N.NN.NN.NNNNN (tolera níveis a menos).
    if (!/^\d(\.\d+){2,4}$/.test(s)) return null
    return s
  }
  const n = Number(s.replace(/[^\d-]/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  return String(Math.trunc(n))
}

// Conta sintética não recebe lançamento e não deve virar saldo inicial: ela é a
// soma das filhas. O arquivo do Alberto traz as duas, então a sintética é ignorada.
export function ehSintetica(codigo: string): boolean {
  return codigo.endsWith('.00000')
}

// Converte as chaves-código para REDUZIDA, que é como o plano indexa os lançamentos.
// Chave que já é reduzida passa direto. Código sem correspondência no plano fica
// pelo próprio código — o valor nunca é perdido em silêncio.
export function paraReduzidas(
  saldos: Record<string, number>,
  plano: Array<{ reduzida: number | null; conta: string | null }>,
): Record<string, number> {
  const mapa = new Map<string, number>()
  for (const c of plano) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida)) continue
    const codigo = String(c.conta ?? '').trim()
    if (!codigo) continue
    if (!mapa.has(codigo)) mapa.set(codigo, Math.trunc(c.reduzida))
  }

  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(saldos)) {
    if (!k.includes('.')) {
      out[k] = v
      continue
    }
    const r = mapa.get(k)
    if (r !== undefined) out[String(r)] = (out[String(r)] ?? 0) + v
    else out[k] = v
  }
  return out
}

// Descrição de uma conta, achada pelo código ou pela reduzida.
export function descricaoDaConta(
  chave: string,
  plano: Array<{ reduzida: number | null; conta: string | null; descricao: string | null }>,
): string | null {
  if (chave.includes('.')) {
    const c = plano.find((x) => String(x.conta ?? '').trim() === chave)
    return c?.descricao ?? null
  }
  const r = Number(chave)
  const c = plano.find((x) => x.reduzida !== null && Math.trunc(x.reduzida) === r)
  return c?.descricao ?? null
}

// Aceita 1.234,56 · -1.234,56 · (1.234,56) · 1234.56 · R$ 1.234,56
export function normalizarValor(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  let s = String(v)
    .trim()
    .replace(/[R$\s]/g, '')
  if (s === '' || s === '-') return 0
  const negativo = /^\(.*\)$/.test(s) || s.startsWith('-')
  s = s.replace(/[()]/g, '').replace(/^-/, '')
  const temVirgula = s.includes(',')
  const temPonto = s.includes('.')
  if (temVirgula && temPonto) s = s.replace(/\./g, '').replace(',', '.')
  else if (temVirgula) s = s.replace(',', '.')
  const n = Number(s)
  if (!Number.isFinite(n)) return 0
  return negativo ? -n : n
}

// Descobre as colunas de conta e de valor pelos nomes aceitos.
export function acharColunas(cabecalhos: string[]): { conta: number; valor: number } {
  const norm = (s: string) =>
    String(s ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  const n = cabecalhos.map(norm)
  const nomesConta = ['CONTA', 'REDUZIDA', 'CONTA REDUZIDA', 'CODIGO', 'COD', 'RED']
  const nomesValor = [
    'SALDO',
    'VALOR',
    'SALDO INICIAL',
    'VL',
    'VLR',
    'SALDO ANTERIOR',
    'SALDO FINAL',
    'TOTAL',
  ]

  const exato = (lista: string[]) => n.findIndex((h) => lista.includes(h))
  let conta = exato(nomesConta)
  let valor = exato(nomesValor)
  if (conta < 0) conta = n.findIndex((h) => h !== '' && nomesConta.some((x) => h.includes(x)))
  if (valor < 0) valor = n.findIndex((h) => h !== '' && nomesValor.some((x) => h.includes(x)))

  return { conta, valor }
}
