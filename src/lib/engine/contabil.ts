// BALANCETE DE VERIFICAÇÃO, DRE e BALANCETE MENSAL — a partir do Plano de Contas.
//
// ESTRUTURA DO PLANO (conferida no arquivo real)
// O código da conta tem 5 segmentos: 3.1.01.02.00001
//   - terminando em .00000 → conta SINTÉTICA (só agrupa, não tem reduzida)
//   - terminando em .000NN → conta ANALÍTICA (tem reduzida e recebe lançamento)
// O primeiro dígito é a classe: 1 = Ativo, 2 = Passivo, 3 = Resultado.
//
// COMO OS VALORES APARECEM NA PLANILHA
//   AD (Partida) = DÉBITO da conta
//   AE (Contra)  = CRÉDITO da conta
//   AC (Conferência) = valor do lançamento
//
// SALDO DE ABERTURA — pedido do Alberto (2026-11-22)
//   "o saldo inicial tem que estar no início dos razões, do balanço patrimonial e do
//    balancete de verificação, em todas as contas que têm movimento… o DRE não precisa
//    de saldo de abertura."
//
//   Então: o saldo de abertura entra no BALANCETE, no BALANÇO e no RAZÃO. No DRE, não —
//   porque resultado é fluxo do exercício, não tem saldo anterior a transportar.
//
//   Cada linha do balancete carrega três números distintos:
//     debito/credito  → movimento do PERÍODO escolhido (o que se moveu agora)
//     saldo           → credito − debito do período
//     saldoInicial    → abertura da conta (o que já existia antes do período)
//     saldoFinal      → saldoInicial + saldo (o que existe ao fim do período)
//   A abertura NÃO é somada ao movimento: somar destruiria a conferência
//   débito = crédito do período, que é a razão de existir do balancete de verificação.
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
  // credito − debito do PERÍODO (positivo = credor)
  saldo: number
  // SALDO INICIAL da conta, no mesmo sinal do `saldo`: positivo = credor,
  // negativo = devedor. Zero quando não há abertura informada.
  saldoInicial: number
  // saldoInicial + saldo = saldo acumulado ao fim do período.
  saldoFinal: number
  natureza: 'Devedora' | 'Credora' | 'Zerada'
  movimentos: number
  classe: 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'
}

export interface LinhaDre {
  codigo: string
  descricao: string
  nivel: number
  // A REDUZIDA na linha do DRE — Alberto (23/11): "a conta reduzida não está
  // aparecendo no relatório, como as contas no Balanço Patrimonial".
  //
  // A causa era simples e minha: a interface `LinhaDre` NÃO TINHA este campo, então o
  // DRE nunca o carregava. A tela já tinha a coluna, o Excel já tinha a coluna, o
  // `ContaLink` já estava ligado — todos liam `l.reduzida`, que chegava `undefined`.
  // A coluna existia e aparecia vazia.
  //
  // É `null` para conta SINTÉTICA (.00000), porque ela só agrupa e a sua "reduzida" no
  // plano é desprezada em todo o sistema. Mostrar um número ali seria enganoso.
  reduzida: number | null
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

// ---------- SALDO INICIAL ----------

// Saldo inicial por conta reduzida, informado pelo usuário.
//
// A planilha guarda MOVIMENTO, não saldo de abertura. Quando o Alberto tem o saldo
// anterior (do balanço de encerramento), ele informa e o balancete passa a mostrar:
// saldo inicial + movimento do período = saldo final. Sem saldo inicial informado, o
// sistema soma apenas o período — e diz isso na tela, sem fingir que há saldo anterior.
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
//
// O saldo informado segue a convenção do razão: POSITIVO = DEVEDOR, NEGATIVO = CREDOR.
// Na estrutura de `Movimento`, devedor entra como débito e credor como crédito. Assim a
// abertura sobe pela hierarquia pelo mesmo caminho do movimento, e a sintética passa a
// somar a abertura das filhas — que é o que faz o total do Ativo e do Passivo fecharem.
export function aplicarSaldoInicial(
  arvore: Map<string, ContaArvore>,
  acumulado: Map<string, Movimento>,
  saldoInicial: SaldoInicial,
  mapaRed: Map<number, string>,
): Map<string, Movimento> {
  if (Object.keys(saldoInicial).length === 0) return acumulado

  const base = new Map<string, Movimento>()
  for (const [k, v] of acumulado) base.set(k, { ...v })

  // ========================================================================
  // BUG CORRIGIDO (2026-11-22): o saldo gravado por CÓDIGO era IGNORADO
  // ========================================================================
  //
  // O saldo inicial pode estar gravado de duas formas:
  //   • REDUZIDA  — "463"                (número simples)
  //   • CÓDIGO    — "1.1.01.02.00002"    (como vem do arquivo RELATORIO DE SALDOS)
  //
  // A versão anterior fazia `Number(chave)`. Para "1.1.01.02.00002" isso dá `NaN`,
  // e o `continue` descartava a linha em SILÊNCIO. Resultado medido: as 177 contas
  // gravadas por código contribuíam com ZERO no Balancete e no Balanço, enquanto o
  // Razão e a tela de Saldo Inicial mostravam os valores — daí "os saldos não batem
  // entre as telas".
  //
  // Agora as duas formas são aceitas. A chave com ponto é resolvida pela própria
  // árvore do plano (é o código mesmo); se a conta for SINTÉTICA (.00000), ela é
  // ignorada de propósito, porque sintética é a soma das filhas — somá-la dobraria.
  let aplicadas = 0
  let ignoradasSemPlano = 0

  for (const [chave, saldo] of Object.entries(saldoInicial)) {
    if (!saldo) continue

    // A chave pode vir no formato composto "CODIGO#descricao" (fornecedores que
    // repetem o mesmo código): aqui interessa só o código.
    const bruta = chave.split('#')[0].trim()
    let codigo: string | undefined

    if (bruta.includes('.')) {
      // CÓDIGO CONTÁBIL
      const noPlano = arvore.get(bruta)
      if (noPlano) {
        // Sintética não recebe lançamento: somá-la duplicaria as filhas.
        if (noPlano.sintetica) continue
        codigo = bruta
      } else {
        // Código fora do plano carregado: tenta pela reduzida do último segmento.
        const ultimo = Number(bruta.split('.').pop())
        if (Number.isFinite(ultimo) && ultimo > 0) codigo = mapaRed.get(Math.trunc(ultimo))
        if (!codigo) ignoradasSemPlano++
      }
    } else {
      // REDUZIDA
      const r = Number(bruta)
      if (!Number.isFinite(r) || r === 0) continue
      codigo = mapaRed.get(Math.trunc(r))
    }

    if (!codigo) continue

    const m = base.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    if (saldo >= 0) m.debito += saldo
    else m.credito += -saldo
    base.set(codigo, m)
    aplicadas++
  }

  // Guarda o resultado para a tela poder mostrar quantas contas entraram de fato.
  ultimaAbertura = { aplicadas, ignoradasSemPlano, total: Object.keys(saldoInicial).length }
  return acumular(arvore, base)
}

// Diagnóstico da última aplicação de saldo inicial, lido pelas telas.
// Sem isto, não há como distinguir "saldo aplicado" de "saldo ignorado" olhando o
// relatório — foi exatamente o que impediu de achar o bug acima antes.
export let ultimaAbertura: {
  aplicadas: number
  ignoradasSemPlano: number
  total: number
} = { aplicadas: 0, ignoradasSemPlano: 0, total: 0 }

// ---------- BALANCETE DE VERIFICAÇÃO ----------

export function calcularBalancete(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  periodo?: Periodo,
  incluirSinteticas = true,
  livro?: LancamentoLivro[],
  // SALDO INICIAL — parâmetro que faltava. Antes só a versão mensal o aceitava, então
  // o balancete mostrava apenas movimento e a abertura simplesmente não aparecia.
  saldoInicial?: SaldoInicial,
): { linhas: LinhaBalancete[]; total: Movimento; lancamentos: number } {
  const arvore = montarArvore(estado)
  const mapaRed = mapaReduzida(estado)
  // Com o livro, soma TODOS os lotes (Financeiro + Fiscal). Sem ele, só o
  // movimento bancário — comportamento antigo, preservado.
  const { porCodigo, total, lancamentos } = livro
    ? somarLivroDe(estado, livro, periodo)
    : somarMovimento(estado, decisoes, periodo)

  // Movimento do período, propagado para as sintéticas.
  const acumulado = acumular(arvore, porCodigo)

  // ABERTURA, propagada para as sintéticas do mesmo jeito. Uso `aplicarSaldoInicial`
  // sobre um mapa vazio: o resultado é, por conta, quanto de abertura entrou como
  // débito (saldo devedor) e como crédito (saldo credor), já somado nas filhas.
  const abertura: Map<string, Movimento> =
    saldoInicial && Object.keys(saldoInicial).length > 0
      ? aplicarSaldoInicial(arvore, new Map(), saldoInicial, mapaRed)
      : new Map()

  const out: LinhaBalancete[] = []
  if (total.debito === 0 && total.credito === 0 && abertura.size === 0) {
    return { linhas: out, total, lancamentos }
  }

  for (const [codigo, a] of arvore) {
    if (!incluirSinteticas && a.sintetica) continue
    const m = acumulado.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    const ab = abertura.get(codigo)
    // No sinal do `saldo` (credor positivo), a abertura é credito − debito.
    const aberturaCredor = ab ? ab.credito - ab.debito : 0
    if (m.debito === 0 && m.credito === 0 && aberturaCredor === 0) continue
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
      saldoInicial: aberturaCredor,
      saldoFinal: aberturaCredor + saldo,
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
//
// O DRE NÃO recebe saldo inicial — decisão do Alberto: "o DRE não precisa de saldo de
// abertura". Resultado é fluxo do exercício: o que se moveu nas contas 3.x no período.
// Transportar saldo de resultado de um ano para outro seria erro contábil, porque o
// resultado é encerrado, não acumulado.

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
  for (const [codigo, a] of arvore) {
    if (classeDoCodigo(codigo) !== 'Resultado') continue
    const m = acumulado.get(codigo) ?? { debito: 0, credito: 0, movimentos: 0 }
    if (m.debito === 0 && m.credito === 0) continue
    out.push({
      codigo,
      descricao: a.descricao,
      nivel: a.nivel,
      // A reduzida vem da ÁRVORE do plano. `a.reduzida` já é `null` para sintética
      // (ver montarArvore), então a regra de não numerar conta de grupo fica mantida.
      reduzida: a.reduzida,
      valor: m.credito - m.debito,
      movimentos: m.movimentos,
      sintetica: a.sintetica,
      calculada: false,
    })
  }

  out.sort((x, y) => x.codigo.localeCompare(y.codigo, 'pt-BR', { numeric: true }))
  return { linhas: out, total, lancamentos }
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
  // Saldo inicial da conta (abertura), no sinal credor positivo. Entra em JANEIRO.
  saldoInicial: number
}

// Movimento separado por mês — uma passada só pelas linhas.
export function somarMovimentoPorMes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  ano?: number,
  livro?: LancamentoLivro[],
): { porCodigoMes: Map<string, Movimento[]>; totaisMes: Movimento[]; lancamentos: number } {
  const porReduzida = mapaReduzida(estado)
  const porCodigoMes = new Map<string, Movimento[]>()
  const totaisMes: Movimento[] = Array.from({ length: 12 }, () => ({
    debito: 0,
    credito: 0,
    movimentos: 0,
  }))
  let n = 0

  const anoAlvo = ano ?? new Date().getFullYear()

  const soma = (codigo: string | undefined, valor: number, mes: number, lado: 'd' | 'c') => {
    if (!codigo) return
    let arr = porCodigoMes.get(codigo)
    if (!arr) {
      arr = Array.from({ length: 12 }, () => ({ debito: 0, credito: 0, movimentos: 0 }))
      porCodigoMes.set(codigo, arr)
    }
    if (lado === 'd') arr[mes].debito += valor
    else arr[mes].credito += valor
    arr[mes].movimentos++
  }

  // Uma função só, para os dois caminhos (livro unificado ou só o extrato).
  const processar = (
    data: string | null,
    debito: number | null,
    credito: number | null,
    valor: number,
  ) => {
    if (!data) return
    if (Number(data.slice(0, 4)) !== anoAlvo) return
    const mes = Number(data.slice(5, 7)) - 1
    if (mes < 0 || mes > 11) return
    n++
    totaisMes[mes].movimentos++
    if (debito !== null && debito > 0) {
      soma(porReduzida.get(debito), valor, mes, 'd')
      totaisMes[mes].debito += valor
    }
    if (credito !== null && credito > 0) {
      soma(porReduzida.get(credito), valor, mes, 'c')
      totaisMes[mes].credito += valor
    }
  }

  if (livro) {
    for (const l of livro) processar(l.data, l.debito, l.credito, l.valor)
  } else {
    for (const l of bdResolvida(estado, decisoes)) {
      const valor = typeof l.ac === 'number' ? l.ac : 0
      const ad = l.ad !== null && l.ad !== undefined ? Math.trunc(Number(l.ad)) : null
      const ae = l.ae !== null && l.ae !== undefined ? Math.trunc(Number(l.ae)) : null
      processar(l.dt ?? null, ad, ae, valor)
    }
  }

  return { porCodigoMes, totaisMes, lancamentos: n }
}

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
  const { porCodigoMes, totaisMes, lancamentos } = somarMovimentoPorMes(
    estado,
    decisoes,
    ano,
    livro,
  )

  // Abertura por código (propagada). Ela entra em JANEIRO, como saldo anterior ao
  // primeiro mês — é o que faz o saldo de janeiro já começar do saldo de abertura.
  const abertura: Map<string, Movimento> =
    saldoInicial && Object.keys(saldoInicial).length > 0
      ? aplicarSaldoInicial(arvore, new Map(), saldoInicial, mapaRed)
      : new Map()

  // Sobe o movimento mês a mês para as sintéticas.
  const acumuladoMes = new Map<string, Movimento[]>()
  for (const [codigo, arr] of porCodigoMes) {
    acumuladoMes.set(
      codigo,
      arr.map((m) => ({ ...m })),
    )
  }
  const codigos = [...arvore.keys()].sort((a, b) => arvore.get(b)!.nivel - arvore.get(a)!.nivel)
  for (const codigo of codigos) {
    const a = arvore.get(codigo)!
    if (a.filhos.length === 0) continue
    const arr: Movimento[] = Array.from({ length: 12 }, () => ({
      debito: 0,
      credito: 0,
      movimentos: 0,
    }))
    for (let mes = 0; mes < 12; mes++) {
      for (const f of a.filhos) {
        const mf = acumuladoMes.get(f)
        if (!mf) continue
        arr[mes].debito += mf[mes].debito
        arr[mes].credito += mf[mes].credito
        arr[mes].movimentos += mf[mes].movimentos
      }
      const proprio = acumuladoMes.get(codigo)
      if (proprio) {
        arr[mes].debito += proprio[mes].debito
        arr[mes].credito += proprio[mes].credito
        arr[mes].movimentos += proprio[mes].movimentos
      }
    }
    acumuladoMes.set(codigo, arr)
  }

  const out: LinhaBalanceteMensal[] = []
  const zero = () => ({ debito: 0, credito: 0, movimentos: 0 })

  for (const [codigo, a] of arvore) {
    if (!incluirSinteticas && a.sintetica) continue
    const arr = acumuladoMes.get(codigo)
    const ab = abertura.get(codigo)
    const aberturaCredor = ab ? ab.credito - ab.debito : 0
    if (!arr && aberturaCredor === 0) continue
    const meses: ColunaMes[] = []
    let totalDebito = 0
    let totalCredito = 0
    for (let mes = 0; mes < 12; mes++) {
      const m = arr?.[mes] ?? zero()
      // Janeiro recebe a abertura como saldo anterior.
      const deb = m.debito + (mes === 0 && aberturaCredor < 0 ? -aberturaCredor : 0)
      const cre = m.credito + (mes === 0 && aberturaCredor > 0 ? aberturaCredor : 0)
      totalDebito += m.debito
      totalCredito += m.credito
      meses.push({ mes, debito: deb, credito: cre, saldo: cre - deb })
    }
    out.push({
      codigo,
      descricao: a.descricao,
      nivel: a.nivel,
      reduzida: a.reduzida,
      sintetica: a.sintetica,
      classe: classeDoCodigo(codigo),
      meses,
      totalDebito,
      totalCredito,
      totalSaldo: totalCredito - totalDebito,
      saldoInicial: aberturaCredor,
    })
  }

  out.sort((x, y) => x.codigo.localeCompare(y.codigo, 'pt-BR', { numeric: true }))
  return { linhas: out, totaisMes, lancamentos }
}

// ---------- filtro ----------

// Filtra mantendo a hierarquia: se uma conta analítica casa, os pais dela também
// entram (senão o total da sintética desaparece e a leitura fica errada).
export function filtraBalancete<
  T extends { codigo: string; descricao: string; reduzida: number | null },
>(linhas: T[], busca: string): T[] {
  const t = busca.trim().toLowerCase()
  if (!t) return linhas

  const casa = (l: T) =>
    (l.reduzida !== null && String(l.reduzida).includes(t)) ||
    l.codigo.toLowerCase().includes(t) ||
    l.descricao.toLowerCase().includes(t)

  const diretos = new Set(linhas.filter(casa).map((l) => l.codigo))
  const manter = new Set(diretos)
  // Sobe: se um filho casa, mantém os ancestrais.
  for (const l of linhas) {
    if (!diretos.has(l.codigo)) continue
    let p = codigoPai(l.codigo)
    while (p) {
      manter.add(p)
      p = codigoPai(p)
    }
  }
  return linhas.filter((l) => manter.has(l.codigo))
}

// ---------- CSV ----------

function numeroBR(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function csvDe(linhas: string[][]): string {
  return '\ufeff' + linhas.map((l) => l.join(';')).join('\r\n')
}

export function balanceteCSV(linhas: LinhaBalancete[], total: Movimento): string {
  const cab = [
    'Código',
    'Descrição',
    'Nível',
    'Reduzida',
    'Débito',
    'Crédito',
    'Saldo do período',
    'Saldo inicial',
    'Saldo final',
    'Movimentos',
  ]
  const corpo = linhas.map((l) => [
    l.codigo,
    `"${l.descricao.replace(/"/g, '""')}"`,
    String(l.nivel),
    l.reduzida === null ? '' : String(l.reduzida),
    numeroBR(l.debito),
    numeroBR(l.credito),
    numeroBR(l.saldo),
    numeroBR(l.saldoInicial),
    numeroBR(l.saldoFinal),
    String(l.movimentos),
  ])
  const rodape = [
    'TOTAL',
    '',
    '',
    '',
    numeroBR(total.debito),
    numeroBR(total.credito),
    numeroBR(total.credito - total.debito),
    '',
    '',
    Math.abs(total.credito - total.debito) < 0.005 ? 'Zerada' : 'Divergente',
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
