// BALANCETE DE VERIFICAÇÃO e DRE — a partir do Plano de Contas do Alberto.
//
// ESTRUTURA DO PLANO (conferida no arquivo real)
// O código da conta tem 5 segmentos: 3.1.01.02.00001
//   - terminando em .00000 → conta SINTÉTICA (só agrupa, não tem reduzida)
//   - terminando em .000NN → conta ANALÍTICA (tem reduzida e recebe lançamento)
// O primeiro dígito é a classe: 1 = Ativo, 2 = Passivo, 3 = Resultado.
//
// COMO OS VALORES APARECEM NA SUA PLANILHA
//   AD (Partida) = DÉBITO da conta
//   AE (Contra)  = CRÉDITO da conta
//   AC (Conferência) = valor do lançamento
//
// LIMITE QUE PRECISO DECLARAR: a planilha guarda MOVIMENTO, não saldo de abertura.
// Portanto o balancete é de MOVIMENTO do período (débito, crédito e saldo do
// período). Não há saldo anterior a transportar — para isso seria preciso o
// balanço de encerramento do exercício anterior.
import type { EstadoApp, Decisao } from './estado'
import { bdResolvida } from './aplicar'
import type { LancamentoLivro } from './livro'

// Os cálculos recebem o LIVRO UNIFICADO (todos os lotes). `livro` é opcional para
// não quebrar chamadas antigas: sem ele, soma só o movimento bancário.
export interface FonteCalculo {
  livro?: LancamentoLivro[]
}

export interface Periodo {
  de: string // aaaa-mm-dd (vazio = sem limite)
  ate: string
}

// Nomes curtos dos meses, para os cabeçalhos do balancete mensal.
export const MESES_ABREV = [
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

export interface ContaArvore {
  codigo: string
  descricao: string
  nivel: number
  reduzida: number | null
  sintetica: boolean
  pai: string | null
  filhos: string[]
}

export interface LinhaBalancete {
  codigo: string
  descricao: string
  nivel: number
  reduzida: number | null
  sintetica: boolean
  debito: number
  credito: number
  saldo: number // credito - debito (positivo = credor)
  natureza: 'Devedora' | 'Credora' | 'Zerada'
  movimentos: number
  classe: 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'
}

export interface LinhaDre {
  codigo: string
  descricao: string
  nivel: number
  valor: number // credito - debito do período
  movimentos: number
  sintetica: boolean
  calculada: boolean
}

// ---------- utilidades ----------

// Nível hierárquico = posição do último segmento não zero.
// 1.0.00.00.00000 -> 1 · 1.1.00.00.00000 -> 2 · 1.1.01.02.00001 -> 5
function nivelDoCodigo(codigo: string): number {
  const seg = codigo.split('.')
  let n = 1
  for (let i = 0; i < seg.length; i++) if (Number(seg[i]) !== 0) n = i + 1
  return n
}

function classeDoCodigo(codigo: string): 'Ativo' | 'Passivo' | 'Resultado' | 'Outro' {
  const d = codigo.split('.')[0]
  if (d === '1') return 'Ativo'
  if (d === '2') return 'Passivo'
  if (d === '3') return 'Resultado'
  return 'Outro'
}

// Prefixo do pai: sobe um nível significativo. Ex.: 1.1.01.02.00001 -> 1.1.01.02.00000
function codigoPai(codigo: string): string | null {
  const seg = codigo.split('.')
  let ultimo = -1
  for (let i = seg.length - 1; i >= 0; i--) {
    if (Number(seg[i]) !== 0) {
      ultimo = i
      break
    }
  }
  if (ultimo <= 0) return null
  const novo = [...seg]
  novo[ultimo] = '00000'
  for (let i = ultimo + 1; i < novo.length; i++) novo[i] = '00000'
  return novo.join('.')
}

// ---------- árvore ----------

// Uma conta é SINTÉTICA quando o código termina em .00000 — ela só agrupa e recebe
// a soma das analíticas. Isso vale MESMO que a coluna de reduzida traga um número:
// nesse caso a reduzida é desprezada, porque conta sintética não recebe lançamento.
export function eSintetica(codigo: string): boolean {
  const seg = codigo.split('.')
  return seg[seg.length - 1] === '00000'
}

export function montarArvore(estado: EstadoApp): Map<string, ContaArvore> {
  const arvore = new Map<string, ContaArvore>()
  for (const c of estado.planoContas) {
    const codigo = String(c.conta ?? '').trim()
    if (!codigo || arvore.has(codigo)) continue

    // Sintética manda: o código terminando em .00000 decide, não a reduzida.
    const sintetica = eSintetica(codigo)
    const reduzida =
      !sintetica && c.reduzida !== null && Number.isFinite(c.reduzida) && c.reduzida > 0
        ? Math.trunc(c.reduzida)
        : null

    arvore.set(codigo, {
      codigo,
      descricao: (c.descricao ?? '').trim() || codigo,
      nivel: nivelDoCodigo(codigo),
      reduzida,
      sintetica,
      pai: codigoPai(codigo),
      filhos: [],
    })
  }
  for (const a of arvore.values()) {
    if (a.pai && arvore.has(a.pai)) arvore.get(a.pai)!.filhos.push(a.codigo)
  }
  for (const a of arvore.values()) a.filhos.sort()
  return arvore
}

export function mapaReduzida(estado: EstadoApp): Map<number, string> {
  const m = new Map<number, string>()
  for (const c of estado.planoContas) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida) || c.reduzida <= 0) continue
    const codigo = String(c.conta ?? '').trim()
    // Reduzida de conta sintética (.00000) é desprezada: não recebe lançamento.
    if (!codigo || eSintetica(codigo)) continue
    const r = Math.trunc(c.reduzida)
    if (!m.has(r)) m.set(r, codigo)
  }
  return m
}

export interface Movimento {
  debito: number
  credito: number
  movimentos: number
}

// Soma o movimento de UM lote (o Financeiro da planilha). Mantido para quem precisa
// só dele; os relatórios usam `somarLivroDe` abaixo, que soma TODOS os lotes.
export function somarMovimento(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  periodo?: Periodo,
): { porCodigo: Map<string, Movimento>; total: Movimento; lancamentos: number } {
  const porReduzida = mapaReduzida(estado)
  const porCodigo = new Map<string, Movimento>()
  const total: Movimento = { debito: 0, credito: 0, movimentos: 0 }
  const de = periodo?.de?.trim() || null
  const ate = periodo?.ate?.trim() || null

  const linhas = bdResolvida(estado, decisoes)
  let n = 0

  const soma = (codigo: string | undefined, valor: number, lado: 'd' | 'c') => {
    if (!codigo) return
    let m = porCodigo.get(codigo)
    if (!m) {
      m = { debito: 0, credito: 0, movimentos: 0 }
      porCodigo.set(codigo, m)
    }
    if (lado === 'd') m.debito += valor
    else m.credito += valor
    m.movimentos++
  }

  for (const l of linhas) {
    if (de && (!l.dt || l.dt < de)) continue
    if (ate && (!l.dt || l.dt > ate)) continue
    n++

    const valor = typeof l.ac === 'number' ? l.ac : 0
    total.movimentos++

    const ad = l.ad !== null && l.ad !== undefined ? Math.trunc(Number(l.ad)) : null
    const ae = l.ae !== null && l.ae !== undefined ? Math.trunc(Number(l.ae)) : null

    if (ad && ad > 0) {
      soma(porReduzida.get(ad), valor, 'd')
      total.debito += valor
    }
    if (ae && ae > 0) {
      soma(porReduzida.get(ae), valor, 'c')
      total.credito += valor
    }
  }

  return { porCodigo, total, lancamentos: n }
}

// Soma o LIVRO UNIFICADO (Financeiro + Fiscal + qualquer lote futuro), já filtrado
// pelo período, e devolve o mesmo formato que os relatórios esperam.
//
// É esta função que faz os saldos mudarem quando qualquer arquivo é importado.
export function somarLivroDe(
  estado: EstadoApp,
  livro: LancamentoLivro[],
  periodo?: Periodo,
): { porCodigo: Map<string, Movimento>; total: Movimento; lancamentos: number } {
  const porReduzida = mapaReduzida(estado)
  const porCodigo = new Map<string, Movimento>()
  const total: Movimento = { debito: 0, credito: 0, movimentos: 0 }
  const de = periodo?.de?.trim() || null
  const ate = periodo?.ate?.trim() || null

  const soma = (codigo: string | undefined, valor: number, lado: 'd' | 'c') => {
    if (!codigo) return
    let m = porCodigo.get(codigo)
    if (!m) {
      m = { debito: 0, credito: 0, movimentos: 0 }
      porCodigo.set(codigo, m)
    }
    if (lado === 'd') m.debito += valor
    else m.credito += valor
    m.movimentos++
  }

  let n = 0
  for (const l of livro) {
    if (de && (!l.data || l.data < de)) continue
    if (ate && (!l.data || l.data > ate)) continue
    n++
    total.movimentos++

    if (l.debito !== null) {
      soma(porReduzida.get(l.debito), l.valor, 'd')
      total.debito += l.valor
    }
    if (l.credito !== null) {
      soma(porReduzida.get(l.credito), l.valor, 'c')
      total.credito += l.valor
    }
  }

  return { porCodigo, total, lancamentos: n }
}

export function acumular(
  arvore: Map<string, ContaArvore>,
  porCodigo: Map<string, Movimento>,
): Map<string, Movimento> {
  const out = new Map<string, Movimento>()
  for (const [codigo, m] of porCodigo) out.set(codigo, { ...m })

  const codigos = [...arvore.keys()].sort((a, b) => arvore.get(b)!.nivel - arvore.get(a)!.nivel)
  for (const codigo of codigos) {
    const a = arvore.get(codigo)!
    if (a.filhos.length === 0) continue
    let d = 0
    let c = 0
    let mv = 0
    for (const f of a.filhos) {
      const mf = out.get(f)
      if (!mf) continue
      d += mf.debito
      c += mf.credito
      mv += mf.movimentos
    }
    const proprio = out.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    out.set(codigo, {
      debito: proprio.debito + d,
      credito: proprio.credito + c,
      movimentos: proprio.movimentos + mv,
    })
  }
  return out
}

// ---------- BALANCETE DE VERIFICAÇÃO ----------

export function calcularBalancete(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  periodo?: Periodo,
  incluirSinteticas = true,
  livro?: LancamentoLivro[],
): { linhas: LinhaBalancete[]; total: Movimento; lancamentos: number } {
  const arvore = montarArvore(estado)
  // Com o livro, soma TODOS os lotes (Financeiro + Fiscal). Sem ele, só o
  // movimento bancário — comportamento antigo, preservado.
  const { porCodigo, total, lancamentos } = livro
    ? somarLivroDe(estado, livro, periodo)
    : somarMovimento(estado, decisoes, periodo)
  const acumulado = acumular(arvore, porCodigo)

  const out: LinhaBalancete[] = []
  if (total.debito === 0 && total.credito === 0) {
    return { linhas: out, total, lancamentos }
  }

  for (const [codigo, a] of arvore) {
    if (!incluirSinteticas && a.sintetica) continue
    const m = acumulado.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    if (m.debito === 0 && m.credito === 0) continue
    const saldo = m.credito - m.debito
    out.push({
      codigo,
      descricao: a.descricao,
      nivel: a.nivel,
      reduzida: a.reduzida,
      sintetica: a.sintetica,
      debito: m.debito,
      credito: m.credito,
      saldo,
      natureza: saldo === 0 ? 'Zerada' : saldo > 0 ? 'Credora' : 'Devedora',
      movimentos: m.movimentos,
      classe: classeDoCodigo(codigo),
    })
  }

  out.sort((x, y) => x.codigo.localeCompare(y.codigo, 'pt-BR', { numeric: true }))
  return { linhas: out, total, lancamentos }
}

export function conferenciaBalancete(total: Movimento): { igual: boolean; diferenca: number } {
  const diferenca = total.debito - total.credito
  return { igual: Math.abs(diferenca) < 0.005, diferenca }
}

// ---------- DRE ----------

export function calcularDre(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  periodo?: Periodo,
  livro?: LancamentoLivro[],
): { linhas: LinhaDre[]; total: Movimento; lancamentos: number } {
  const arvore = montarArvore(estado)
  const { porCodigo, total, lancamentos } = livro
    ? somarLivroDe(estado, livro, periodo)
    : somarMovimento(estado, decisoes, periodo)
  const acumulado = acumular(arvore, porCodigo)

  const out: LinhaDre[] = []
  const codigos = [...arvore.keys()]
    .filter((c) => c.startsWith('3.'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))

  for (const codigo of codigos) {
    const a = arvore.get(codigo)!
    const m = acumulado.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    const temMovimento = m.debito !== 0 || m.credito !== 0
    const eLinhaDre = a.sintetica && a.filhos.length > 0
    if (!temMovimento && !eLinhaDre) continue

    out.push({
      codigo,
      descricao: a.descricao,
      nivel: a.nivel,
      valor: m.credito - m.debito,
      movimentos: m.movimentos,
      sintetica: a.sintetica,
      calculada: a.sintetica,
    })
  }

  return { linhas: out, total, lancamentos }
}

// ---------- SALDO INICIAL ----------

// Saldo inicial por conta reduzida, informado pelo usuário.
//
// A planilha guarda MOVIMENTO, não saldo de abertura. Quando o Alberto tem o saldo
// anterior (do balanço de encerramento), ele digita aqui e o balancete passa a
// mostrar: saldo inicial + movimento do período = saldo final. Sem saldo inicial
// informado, o sistema soma apenas o período — e diz isso na tela, sem fingir que há
// saldo anterior.
export type SaldoInicial = Record<string, number> // reduzida (texto) -> saldo devedor positivo

const CHAVE_SALDO = 'movimento-saldo-inicial'

export function lerSaldoInicial(): SaldoInicial {
  try {
    const bruto = localStorage.getItem(CHAVE_SALDO)
    if (!bruto) return {}
    const obj = JSON.parse(bruto) as SaldoInicial
    return obj && typeof obj === 'object' ? obj : {}
  } catch {
    return {}
  }
}

export function gravarSaldoInicial(s: SaldoInicial): void {
  try {
    localStorage.setItem(CHAVE_SALDO, JSON.stringify(s))
  } catch {
    /* cota cheia: não quebra a tela */
  }
}

// Aplica o saldo inicial ao acumulado de cada conta analítica e repropaga aos pais.
export function aplicarSaldoInicial(
  arvore: Map<string, ContaArvore>,
  acumulado: Map<string, Movimento>,
  saldoInicial: SaldoInicial,
  mapaRed: Map<number, string>,
): Map<string, Movimento> {
  if (Object.keys(saldoInicial).length === 0) return acumulado

  const base = new Map<string, Movimento>()
  for (const [k, v] of acumulado) base.set(k, { ...v })

  // saldo positivo = devedor → entra como débito; negativo = credor → crédito
  for (const [reduzidaTxt, saldo] of Object.entries(saldoInicial)) {
    const r = Number(reduzidaTxt)
    if (!Number.isFinite(r) || r === 0 || !saldo) continue
    const codigo = mapaRed.get(Math.trunc(r))
    if (!codigo) continue
    const m = base.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    if (saldo >= 0) m.debito += saldo
    else m.credito += -saldo
    base.set(codigo, m)
  }
  return acumular(arvore, base)
}

// ---------- BALANCETE MENSAL (janeiro a dezembro) ----------

export interface ColunaMes {
  mes: number // 0..11
  debito: number
  credito: number
  saldo: number
}

export interface LinhaBalanceteMensal {
  codigo: string
  descricao: string
  nivel: number
  reduzida: number | null
  sintetica: boolean
  classe: 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'
  // um item por mês de janeiro a dezembro (saldo = credito - debito)
  meses: ColunaMes[]
  totalDebito: number
  totalCredito: number
  totalSaldo: number
}

// Movimento separado por mês — uma passada só pelas linhas.
export function somarMovimentoPorMes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  ano?: number,
  livro?: LancamentoLivro[],
): { porCodigoMes: Map<string, Movimento[]>; totaisMes: Movimento[] } {
  const porReduzida = mapaReduzida(estado)
  const porCodigoMes = new Map<string, Movimento[]>()
  const totaisMes: Movimento[] = Array.from({ length: 12 }, () => ({
    debito: 0,
    credito: 0,
    movimentos: 0,
  }))

  const vazio = (): Movimento[] =>
    Array.from({ length: 12 }, () => ({ debito: 0, credito: 0, movimentos: 0 }))

  const tocar = (codigo: string | undefined, lado: 'd' | 'c', valor: number, mi: number) => {
    if (!codigo) return
    let arr = porCodigoMes.get(codigo)
    if (!arr) {
      arr = vazio()
      porCodigoMes.set(codigo, arr)
    }
    if (lado === 'd') {
      arr[mi].debito += valor
      totaisMes[mi].debito += valor
    } else {
      arr[mi].credito += valor
      totaisMes[mi].credito += valor
    }
    arr[mi].movimentos++
    totaisMes[mi].movimentos++
  }

  // COM LIVRO: soma todos os lotes (Financeiro + Fiscal + futuros).
  if (livro) {
    for (const l of livro) {
      if (!l.data) continue
      if (ano && Number(l.data.slice(0, 4)) !== ano) continue
      const mi = Number(l.data.slice(5, 7)) - 1
      if (!Number.isFinite(mi) || mi < 0 || mi > 11) continue
      if (l.debito !== null) tocar(porReduzida.get(l.debito), 'd', l.valor, mi)
      if (l.credito !== null) tocar(porReduzida.get(l.credito), 'c', l.valor, mi)
    }
    return { porCodigoMes, totaisMes }
  }

  for (const l of bdResolvida(estado, decisoes)) {
    if (!l.dt) continue
    if (ano && Number(l.dt.slice(0, 4)) !== ano) continue
    const mi = Number(l.dt.slice(5, 7)) - 1
    if (!Number.isFinite(mi) || mi < 0 || mi > 11) continue

    const valor = typeof l.ac === 'number' ? l.ac : 0
    const ad = l.ad ? Math.trunc(Number(l.ad)) : null
    const ae = l.ae ? Math.trunc(Number(l.ae)) : null

    if (ad && ad > 0) tocar(porReduzida.get(ad), 'd', valor, mi)
    if (ae && ae > 0) tocar(porReduzida.get(ae), 'c', valor, mi)
  }

  return { porCodigoMes, totaisMes }
}

// Balancete com uma coluna por mês, somando pelas SINTÉTICAS (hierarquia).
export function calcularBalanceteMensal(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  ano?: number,
  saldoInicial?: SaldoInicial,
  incluirSinteticas = true,
  livro?: LancamentoLivro[],
): { linhas: LinhaBalanceteMensal[]; totaisMes: Movimento[]; lancamentos: number } {
  const arvore = montarArvore(estado)
  const mapaRed = mapaReduzida(estado)
  const { porCodigoMes, totaisMes } = somarMovimentoPorMes(estado, decisoes, ano, livro)

  // acumula por mês, subindo a hierarquia
  const acumulado = new Map<string, Movimento[]>()
  for (const [codigo, arr] of porCodigoMes) {
    acumulado.set(
      codigo,
      arr.map((m) => ({ ...m })),
    )
  }

  const vazio = (): Movimento[] =>
    Array.from({ length: 12 }, () => ({ debito: 0, credito: 0, movimentos: 0 }))

  const codigos = [...arvore.keys()].sort((a, b) => arvore.get(b)!.nivel - arvore.get(a)!.nivel)
  for (const codigo of codigos) {
    const a = arvore.get(codigo)!
    if (a.filhos.length === 0) continue
    const soma = acumulado.get(codigo)?.map((m) => ({ ...m })) ?? vazio()
    for (const f of a.filhos) {
      const mf = acumulado.get(f)
      if (!mf) continue
      for (let i = 0; i < 12; i++) {
        soma[i].debito += mf[i].debito
        soma[i].credito += mf[i].credito
        soma[i].movimentos += mf[i].movimentos
      }
    }
    acumulado.set(codigo, soma)
  }

  // saldo inicial entra como movimento do "mês 0" até o mês escolhido; aqui somamos
  // ao acumulado de cada mês a partir do primeiro mês do ano (visão de exercício).
  if (saldoInicial && Object.keys(saldoInicial).length > 0) {
    for (const [reduzidaTxt, saldo] of Object.entries(saldoInicial)) {
      const r = Number(reduzidaTxt)
      if (!Number.isFinite(r) || !saldo) continue
      const codigo = mapaRed.get(Math.trunc(r))
      if (!codigo) continue
      const arr = acumulado.get(codigo) ?? vazio()
      for (let i = 0; i < 12; i++) {
        if (saldo >= 0) arr[i].debito += saldo
        else arr[i].credito += -saldo
      }
      acumulado.set(codigo, arr)
      // repropaga aos ancestrais
      let pai = arvore.get(codigo)?.pai ?? null
      while (pai) {
        const p = acumulado.get(pai) ?? vazio()
        for (let i = 0; i < 12; i++) {
          if (saldo >= 0) p[i].debito += saldo
          else p[i].credito += -saldo
        }
        acumulado.set(pai, p)
        pai = arvore.get(pai)?.pai ?? null
      }
    }
  }

  const out: LinhaBalanceteMensal[] = []
  let lancamentos = 0

  for (const [codigo, a] of arvore) {
    if (!incluirSinteticas && a.sintetica) continue
    const arr = acumulado.get(codigo)
    if (!arr) continue
    const td = arr.reduce((s, m) => s + m.debito, 0)
    const tc = arr.reduce((s, m) => s + m.credito, 0)
    if (td === 0 && tc === 0) continue
    lancamentos += arr.reduce((s, m) => s + m.movimentos, 0)

    out.push({
      codigo,
      descricao: a.descricao,
      nivel: a.nivel,
      reduzida: a.reduzida,
      sintetica: a.sintetica,
      classe: classeDoCodigo(codigo),
      meses: arr.map((m, i) => ({
        mes: i,
        debito: m.debito,
        credito: m.credito,
        saldo: m.credito - m.debito,
      })),
      totalDebito: td,
      totalCredito: tc,
      totalSaldo: tc - td,
    })
  }

  out.sort((x, y) => x.codigo.localeCompare(y.codigo, 'pt-BR', { numeric: true }))
  return { linhas: out, totaisMes, lancamentos }
}

// Busca por reduzida OU por descrição/código.
export function filtraBalancete<
  T extends { reduzida: number | null; descricao: string; codigo: string },
>(linhas: T[], termo: string): T[] {
  const t = termo.trim().toLowerCase()
  if (!t) return linhas
  return linhas.filter(
    (l) =>
      (l.reduzida !== null && String(l.reduzida) === t) ||
      String(l.reduzida ?? '').includes(t) ||
      l.codigo.includes(t) ||
      l.descricao.toLowerCase().includes(t),
  )
}

// ---------- CSV ----------

function csvDe(linhas: string[][]): string {
  return '\ufeff' + linhas.map((l) => l.join(';')).join('\r\n')
}

function numeroBR(v: number): string {
  return v.toFixed(2).replace('.', ',')
}

export function balanceteCSV(linhas: LinhaBalancete[], total: Movimento): string {
  const cab = [
    'Código',
    'Descrição',
    'Nível',
    'Reduzida',
    'Sintética',
    'Classe',
    'Débito',
    'Crédito',
    'Saldo (C-D)',
    'Natureza',
    'Movimentos',
  ]
  const corpo = linhas.map((l) => [
    l.codigo,
    `"${l.descricao.replace(/"/g, '""')}"`,
    String(l.nivel),
    l.reduzida === null ? '' : String(l.reduzida),
    l.sintetica ? 'SIM' : '',
    l.classe,
    numeroBR(l.debito),
    numeroBR(l.credito),
    numeroBR(l.saldo),
    l.natureza,
    String(l.movimentos),
  ])
  const rodape = [
    'TOTAL',
    '"TOTAL DO PERÍODO"',
    '',
    '',
    '',
    '',
    numeroBR(total.debito),
    numeroBR(total.credito),
    numeroBR(total.credito - total.debito),
    Math.abs(total.credito - total.debito) < 0.005 ? 'Zerada' : 'Divergente',
    String(total.movimentos),
  ]
  return csvDe([cab, ...corpo, rodape])
}

export function dreCSV(linhas: LinhaDre[]): string {
  const cab = ['Código', 'Descrição', 'Nível', 'Valor (C-D)', 'Movimentos', 'Calculada']
  const corpo = linhas.map((l) => [
    l.codigo,
    `"${l.descricao.replace(/"/g, '""')}"`,
    String(l.nivel),
    numeroBR(l.valor),
    String(l.movimentos),
    l.calculada ? 'SIM' : '',
  ])
  return csvDe([cab, ...corpo])
}
