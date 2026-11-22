// DASHBOARDS — agregações para análise do movimento bancário.
//
// Tudo aqui é calculado a partir dos 20.548 lançamentos reais (base sem os de teste)
// e do Plano de Contas. A classificação contábil vem do CÓDIGO da conta:
//
//   1.xx  → ATIVO      2.xx → PASSIVO      3.xx → RESULTADO
//
// Conferido no Plano de Contas do Alberto: 1.869 contas no 1, 1.938 no 2, 265 no 3.
//
// Cada agregação faz UMA passada pelas linhas, porque 20 mil linhas × várias telas
// travariam o navegador. O resultado fica em cache por estado.
import type { EstadoApp } from './estado'
import type { LinhaBD, ContaPlano } from './types'
import { bdResolvida } from './aplicar'
import type { Decisao } from './estado'
import { revisao } from './revisao'

export type Classe = 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'

export const CLASSES: Classe[] = ['Ativo', 'Passivo', 'Resultado', 'Outro']

// Meses de 2026, na ordem do ano (o Alberto quer "janeiro a dezembro").
export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export const MESES_CURTO = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

export interface ContaInfo {
  reduzida: number
  descricao: string | null
  conta: string | null
  grupo: string | null
  classe: Classe
}

export interface DadosDashboard {
  // conta reduzida -> informação da conta
  contas: Map<number, ContaInfo>
  // índice do mês (0..11) com algum lançamento
  mesesComDados: number[]
  total: number
  totalValor: number
  porClasse: Record<Classe, { debitos: number; creditos: number; valor: number; n: number }>
  // mês -> classe -> débito/crédito
  classePorMes: Array<Record<Classe, { d: number; c: number }>>
  // TP Movimentos
  tp: Array<{
    nome: string
    n: number
    valor: number
    partidas: Array<{ reduzida: number; n: number }>
    contras: Array<{ reduzida: number; n: number }>
  }>
  // Registro cc
  registro: Array<{
    reduzida: number
    info: ContaInfo | null
    n: number
    valor: number
    pares: Array<{ reduzida: number; n: number }>
  }>
  // Contas do plano (partida e contra) ordenadas por valor movimentado
  plano: Array<{
    reduzida: number
    info: ContaInfo | null
    n: number
    valor: number
    debito: number
    credito: number
  }>
  // Cli-For
  clifor: Array<{
    cnpj: string
    nome: string
    n: number
    valor: number
    debito: number
    credito: number
  }>
  // mês -> valor total (para o gráfico de evolução)
  valorPorMes: number[]
  // ---- POR MÊS, para a tabela mensal completa ----
  // Quantos lançamentos houve no mês.
  lancamentosPorMes: number[]
  // Recebimentos (débito/partida) e pagamentos (crédito/contra) somados no mês.
  recebimentosPorMes: number[]
  pagamentosPorMes: number[]
  // Saldo do mês = recebimentos − pagamentos.
  saldoPorMes: number[]
  // Mês corrente do relógio (0..11), para abrir destacando o mês de hoje.
  mesAtual: number
  // mês -> empresa -> valor
  empresaPorMes: Array<Record<string, number>>
  empresas: string[]
  // situação dos campos
  situacao: {
    completa: number
    pendente: number
    camposVazios: Record<string, number>
  }
}

// Código da conta -> classe contábil.
function classeDaConta(codigo: string | null): Classe {
  const d = String(codigo ?? '')
    .trim()
    .split('.')[0]
  if (d === '1') return 'Ativo'
  if (d === '2') return 'Passivo'
  if (d === '3') return 'Resultado'
  return 'Outro'
}

function numero(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// Índice do mês a partir da data ISO (aaaa-mm-dd). -1 quando não há data.
function indiceMes(dt: string | null | undefined): number {
  if (!dt) return -1
  const m = Number(dt.slice(5, 7))
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m - 1 : -1
}

const cache = new WeakMap<EstadoApp, Map<number, DadosDashboard>>()

export function calcularDashboard(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): DadosDashboard {
  // A chave do cache junta a CONTAGEM DE DECISÕES com a REVISÃO.
  //
  // Antes era só a contagem. Quando uma importação nova chegava sem alterar a
  // quantidade de decisões, o cache devolvia o resultado velho — foi exatamente por
  // isso que os lançamentos do mês 10 não apareceram no Dashboard. A revisão muda a
  // cada importação, então o cache é descartado e o Dashboard recalcula.
  const chaveCache = Object.keys(decisoes).length * 1_000_000 + (revisao() % 1_000_000)
  let porChave = cache.get(estado)
  if (!porChave) {
    porChave = new Map()
    cache.set(estado, porChave)
  }
  const salvo = porChave.get(chaveCache)
  if (salvo) return salvo

  // --- índice das contas do Plano ---
  const contas = new Map<number, ContaInfo>()
  for (const c of estado.planoContas as ContaPlano[]) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida) || c.reduzida <= 0) continue
    const r = Math.trunc(c.reduzida)
    if (contas.has(r)) continue
    contas.set(r, {
      reduzida: r,
      descricao: c.descricao,
      conta: c.conta,
      grupo: c.grupo,
      classe: classeDaConta(c.conta),
    })
  }

  const linhas = bdResolvida(estado, decisoes)

  // --- acumuladores ---
  const porClasse: Record<Classe, { debitos: number; creditos: number; valor: number; n: number }> =
    {
      Ativo: { debitos: 0, creditos: 0, valor: 0, n: 0 },
      Passivo: { debitos: 0, creditos: 0, valor: 0, n: 0 },
      Resultado: { debitos: 0, creditos: 0, valor: 0, n: 0 },
      Outro: { debitos: 0, creditos: 0, valor: 0, n: 0 },
    }
  const classePorMes = Array.from({ length: 12 }, () => ({
    Ativo: { d: 0, c: 0 },
    Passivo: { d: 0, c: 0 },
    Resultado: { d: 0, c: 0 },
    Outro: { d: 0, c: 0 },
  }))
  const valorPorMes = Array(12).fill(0)
  // Acumuladores mensais completos: contagem, recebimentos, pagamentos e saldo.
  const lancamentosPorMes = Array(12).fill(0)
  const recebimentosPorMes = Array(12).fill(0)
  const pagamentosPorMes = Array(12).fill(0)
  const empresaPorMes = Array.from({ length: 12 }, () => ({}) as Record<string, number>)
  const empresas = new Set<string>()
  const mesesComDados = new Set<number>()

  const tp = new Map<
    string,
    { n: number; valor: number; partidas: Map<number, number>; contras: Map<number, number> }
  >()
  const registro = new Map<number, { n: number; valor: number; pares: Map<number, number> }>()
  const plano = new Map<number, { n: number; valor: number; debito: number; credito: number }>()
  const clifor = new Map<string, { n: number; valor: number; debito: number; credito: number }>()

  let totalValor = 0
  const camposVazios: Record<string, number> = {
    'TP Movimentos': 0,
    Destino: 0,
    'CNPJ/CPF': 0,
    'Registro cc': 0,
  }
  let completa = 0
  let pendente = 0

  const nomePorCnpj = new Map<string, string>()
  for (const c of estado.cliFor) if (!nomePorCnpj.has(c.cnpj)) nomePorCnpj.set(c.cnpj, c.nome)

  for (const l of linhas) {
    const valor = numero(l.ac) // conferência = valor do lançamento
    totalValor += valor

    // situação
    if (l.pendentes.length === 0) completa++
    else pendente++
    for (const c of Object.keys(camposVazios)) {
      const v = (l as unknown as Record<string, unknown>)[
        c === 'TP Movimentos' ? 'l' : c === 'Destino' ? 'm' : c === 'CNPJ/CPF' ? 'n' : 'o'
      ]
      if (v === null || v === undefined || String(v).trim() === '') camposVazios[c]++
    }

    const ad = l.ad ? Math.trunc(numero(l.ad)) : null
    const ae = l.ae ? Math.trunc(numero(l.ae)) : null
    const classeD = ad ? (contas.get(ad)?.classe ?? 'Outro') : 'Outro'
    const classeC = ae ? (contas.get(ae)?.classe ?? 'Outro') : 'Outro'

    // classes
    if (ad) {
      porClasse[classeD].debitos += valor
      porClasse[classeD].valor += valor
      porClasse[classeD].n++
    }
    if (ae) {
      porClasse[classeC].creditos += valor
      porClasse[classeC].valor += valor
      porClasse[classeC].n++
    }

    // mês
    const mi = indiceMes(l.dt)
    if (mi >= 0) {
      mesesComDados.add(mi)
      if (ad) classePorMes[mi][classeD].d += valor
      if (ae) classePorMes[mi][classeC].c += valor
      valorPorMes[mi] += valor
      // Acumula as colunas mensais: contagem e os dois lados do lançamento.
      lancamentosPorMes[mi] += 1
      if (ad) recebimentosPorMes[mi] += valor
      if (ae) pagamentosPorMes[mi] += valor
      const emp = String(l.emp ?? '—').toUpperCase()
      empresas.add(emp)
      empresaPorMes[mi][emp] = (empresaPorMes[mi][emp] ?? 0) + valor
    }

    // TP Movimentos
    const nomeTp = (l.l ?? '(vazio)').trim() || '(vazio)'
    let t = tp.get(nomeTp)
    if (!t) {
      t = { n: 0, valor: 0, partidas: new Map(), contras: new Map() }
      tp.set(nomeTp, t)
    }
    t.n++
    t.valor += valor
    if (ad) t.partidas.set(ad, (t.partidas.get(ad) ?? 0) + 1)
    if (ae) t.contras.set(ae, (t.contras.get(ae) ?? 0) + 1)

    // Registro cc
    if (l.o !== null && l.o !== undefined && String(l.o).trim() !== '') {
      const r = Math.trunc(numero(l.o))
      let g = registro.get(r)
      if (!g) {
        g = { n: 0, valor: 0, pares: new Map() }
        registro.set(r, g)
      }
      g.n++
      g.valor += valor
      // o "par" é a contrapartida: em saída, a Contra; em entrada, a Partida
      const par = numero(l.aa) > 0 ? ae : ad
      if (par) g.pares.set(par, (g.pares.get(par) ?? 0) + 1)
    }

    // Plano de contas
    if (ad) {
      const p = plano.get(ad) ?? { n: 0, valor: 0, debito: 0, credito: 0 }
      p.n++
      p.valor += valor
      p.debito += valor
      plano.set(ad, p)
    }
    if (ae) {
      const p = plano.get(ae) ?? { n: 0, valor: 0, debito: 0, credito: 0 }
      p.n++
      p.valor += valor
      p.credito += valor
      plano.set(ae, p)
    }

    // Cli-For
    const cnpj = String(l.n ?? '').replace(/\D/g, '')
    if (cnpj.length >= 11) {
      const c = clifor.get(cnpj) ?? { n: 0, valor: 0, debito: 0, credito: 0 }
      c.n++
      c.valor += valor
      if (numero(l.aa) > 0) c.debito += valor
      else c.credito += valor
      clifor.set(cnpj, c)
    }
  }

  const ordenaMapa = (m: Map<number, number>, limite = 5) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limite)
      .map(([reduzida, n]) => ({ reduzida, n }))

  const dados: DadosDashboard = {
    contas,
    mesesComDados: [...mesesComDados].sort((a, b) => a - b),
    total: linhas.length,
    totalValor,
    porClasse,
    classePorMes,
    tp: [...tp.entries()]
      .map(([nome, v]) => ({
        nome,
        n: v.n,
        valor: v.valor,
        partidas: ordenaMapa(v.partidas, 4),
        contras: ordenaMapa(v.contras, 4),
      }))
      .sort((a, b) => b.valor - a.valor),
    registro: [...registro.entries()]
      .map(([reduzida, v]) => ({
        reduzida,
        info: contas.get(reduzida) ?? null,
        n: v.n,
        valor: v.valor,
        pares: ordenaMapa(v.pares, 3),
      }))
      .sort((a, b) => b.valor - a.valor),
    plano: [...plano.entries()]
      .map(([reduzida, v]) => ({
        reduzida,
        info: contas.get(reduzida) ?? null,
        n: v.n,
        valor: v.valor,
        debito: v.debito,
        credito: v.credito,
      }))
      .sort((a, b) => b.valor - a.valor),
    clifor: [...clifor.entries()]
      .map(([cnpj, v]) => ({
        cnpj,
        nome: nomePorCnpj.get(cnpj) ?? cnpj,
        n: v.n,
        valor: v.valor,
        debito: v.debito,
        credito: v.credito,
      }))
      .sort((a, b) => b.valor - a.valor),
    valorPorMes,
    lancamentosPorMes,
    recebimentosPorMes,
    pagamentosPorMes,
    saldoPorMes: recebimentosPorMes.map((r, i) => r - pagamentosPorMes[i]),
    mesAtual: new Date().getMonth(),
    empresaPorMes,
    empresas: [...empresas].sort(),
    situacao: { completa, pendente, camposVazios },
  }

  porChave.set(chaveCache, dados)
  return dados
}

// Nome curto de uma conta, para caber em gráfico e tabela.
export function rotuloConta(info: ContaInfo | null, reduzida: number): string {
  if (!info?.descricao) return `${reduzida}`
  const d = info.descricao.trim()
  return d.length > 26 ? `${d.slice(0, 24)}…` : d
}

// O Alberto quer SEMPRE o valor inteiro no padrão brasileiro: 1.726.127,31 —
// nunca "1,7 mi" nem "mil". Por isso a função antiga de valor compacto agora
// devolve o valor completo. `decimais = 0` arredonda (opção do balancete).
export function moedaCompacta(v: number, decimais = 2): string {
  return `R$ ${v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })}`
}

export function moedaCompleta(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}

export function linhasDoMes(dados: DadosDashboard, mes: number): LinhaBD[] {
  void dados
  void mes
  return []
}
