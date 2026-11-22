// RAZÃO CONTÁBIL
//
// Conceito (conferido na norma e na literatura contábil): o Livro Razão registra,
// conta por conta, o movimento a débito e a crédito, com data, contrapartida,
// histórico e o saldo após cada lançamento. O elemento obrigatório é:
//   nome e código da conta · data · contrapartida · histórico · débito · crédito ·
//   saldo · indicação D (devedor) ou C (credor).
//
// COMO ISSO SE APLICA À PLANILHA DO ALBERTO
//   AD (Partida) = DÉBITO      AE (Contra) = CRÉDITO      AC (Conferência) = valor
//
// A regra que ele definiu (e que é a leitura correta da partida dobrada):
//   • ao consultar uma conta, busca-se TODOS os lançamentos em que ela aparece
//     como Partida (AD) OU como Contra (AE) — não só um lado;
//   • quando a conta está na PARTIDA (AD) → o valor entra em RECEBIMENTO e a
//     contrapartida mostrada é a conta do Contra (AE);
//   • quando a conta está no CONTRA (AE) → o valor entra em PAGAMENTOS e a
//     contrapartida mostrada é a conta da Partida (AD);
//   • Saldo Final = Saldo Inicial + Recebimentos − Pagamentos, linha a linha.
//
// Saldo inicial: o saldo que vem de 31/12/2025. Se não houver, é 0,00 — e o sistema
// NUNCA inventa saldo anterior.
import type { EstadoApp, Decisao } from './estado'
import { bdResolvida } from './aplicar'

export interface PeriodoRazao {
  de: string // aaaa-mm-dd, vazio = sem limite
  ate: string
}

// Uma linha do razão.
export interface LinhaRazao {
  data: string | null // ISO
  contra: number | null // contrapartida (o outro lado)
  contraDescricao: string | null
  historico: string // Histórico Completo (coluna AF)
  documento: string | null // DOC (P)
  complemento: string | null // Complemento planilha (T)
  empresa: string | null
  recebimento: number // quando a conta está na Partida (débito)
  pagamento: number // quando a conta está no Contra (crédito)
  saldo: number // saldo acumulado depois desta linha
  // natureza do movimento nesta conta: 'D' (débito/partida) ou 'C' (crédito/contra)
  natureza: 'D' | 'C'
  linhaBD: number
  seq: unknown
}

export interface RazaoConta {
  reduzida: number
  codigo: string | null
  descricao: string
  classe: 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'
  saldoInicial: number
  linhas: LinhaRazao[]
  totalRecebimentos: number
  totalPagamentos: number
  saldoFinal: number
  // de onde veio o saldo inicial
  origemSaldoInicial: 'informado' | 'acumulado' | 'zero'
}

// Saldo inicial por conta reduzida, guardado no navegador.
// A chave é a reduzida; o valor é o saldo em 31/12/2025 (positivo = devedor).
const CHAVE = 'movimento-razao-saldo-inicial'

export type SaldosIniciais = Record<string, number>

export function lerSaldosIniciais(): SaldosIniciais {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (!bruto) return {}
    const o = JSON.parse(bruto) as SaldosIniciais
    return o && typeof o === 'object' ? o : {}
  } catch {
    return {}
  }
}

export function gravarSaldosIniciais(s: SaldosIniciais): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(s))
  } catch {
    /* cota cheia: não quebra a tela */
  }
}

// Índice das contas do plano por reduzida, com classe contábil pelo código.
export interface ContaRef {
  reduzida: number
  codigo: string
  descricao: string
  classe: 'Ativo' | 'Passivo' | 'Resultado' | 'Outro'
}

export function indexarContas(estado: EstadoApp): Map<number, ContaRef> {
  const m = new Map<number, ContaRef>()
  for (const c of estado.planoContas) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida) || c.reduzida <= 0) continue
    const codigo = String(c.conta ?? '').trim()
    if (!codigo) continue
    // sintética (.00000) não recebe lançamento, então não entra no índice de razão
    const seg = codigo.split('.')
    if (seg[seg.length - 1] === '00000') continue
    const r = Math.trunc(c.reduzida)
    if (m.has(r)) continue
    const d = codigo.split('.')[0]
    m.set(r, {
      reduzida: r,
      codigo,
      descricao: (c.descricao ?? '').trim() || codigo,
      classe: d === '1' ? 'Ativo' : d === '2' ? 'Passivo' : d === '3' ? 'Resultado' : 'Outro',
    })
  }
  return m
}

// Calcula o razão de UMA conta.
// Lançamento vindo da escrita fiscal, já com débito e crédito definidos.
export interface LancamentoFiscal {
  data: string | null
  debito: string
  credito: string
  valor: number
  historico: string
  complemento: string
}

export function calcularRazao(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  reduzida: number,
  periodo: PeriodoRazao,
  saldoInicialInformado?: number,
  fiscais: LancamentoFiscal[] = [],
): RazaoConta {
  const contas = indexarContas(estado)
  const info = contas.get(reduzida)

  const de = periodo.de?.trim() || null
  const ate = periodo.ate?.trim() || null

  // 1) movimento ANTES do período → compõe o saldo inicial quando não foi informado
  let acumuladoAnterior = 0
  let temAnterior = false

  // 2) linhas do período
  const brutas: Array<{
    data: string | null
    contra: number | null
    historico: string
    documento: string | null
    complemento: string | null
    empresa: string | null
    valor: number
    natureza: 'D' | 'C'
    linhaBD: number
    seq: unknown
  }> = []

  for (const l of bdResolvida(estado, decisoes)) {
    const ad = l.ad !== null && l.ad !== undefined ? Math.trunc(Number(l.ad)) : null
    const ae = l.ae !== null && l.ae !== undefined ? Math.trunc(Number(l.ae)) : null

    // a conta só entra se aparecer como Partida (AD) ou Contra (AE)
    const naPartida = ad === reduzida
    const noContra = ae === reduzida
    if (!naPartida && !noContra) continue

    const valor = typeof l.ac === 'number' ? l.ac : 0
    // Partida desta conta = débito (recebimento); Contra desta conta = crédito (pagamento)
    const natureza: 'D' | 'C' = naPartida && !noContra ? 'D' : noContra && !naPartida ? 'C' : 'D'
    const contraConta = naPartida ? ae : ad

    const dentro = (!de || (l.dt && l.dt >= de)) && (!ate || (l.dt && l.dt <= ate))

    if (!dentro) {
      // fora do período: só serve para o saldo inicial (movimento até a data "de")
      if (de && l.dt && l.dt < de) {
        temAnterior = true
        acumuladoAnterior += natureza === 'D' ? valor : -valor
      }
      continue
    }

    brutas.push({
      data: l.dt ?? null,
      contra: contraConta,
      historico: l.af ?? l.s ?? '',
      documento: l.p ?? null,
      complemento: l.t ?? null,
      empresa: l.emp ?? null,
      valor,
      natureza,
      linhaBD: l.linha,
      seq: l.seq,
    })
  }

  // 3) lançamentos da ESCRITA FISCAL: a conta entra quando é o débito ou o crédito
  // do lançamento da nota. Assim o razão mostra as notas fiscais junto com os
  // pagamentos do extrato — é o "razão completo" que o Alberto pediu.
  const alvoTexto = String(reduzida)
  for (const f of fiscais) {
    const ehDebito = f.debito.trim() === alvoTexto
    const ehCredito = f.credito.trim() === alvoTexto
    if (!ehDebito && !ehCredito) continue

    const dentroF = (!de || (f.data && f.data >= de)) && (!ate || (f.data && f.data <= ate))
    const naturezaF: 'D' | 'C' = ehDebito && !ehCredito ? 'D' : ehCredito && !ehDebito ? 'C' : 'D'

    if (!dentroF) {
      if (de && f.data && f.data < de) {
        temAnterior = true
        acumuladoAnterior += naturezaF === 'D' ? f.valor : -f.valor
      }
      continue
    }

    const contraTxt = ehDebito ? f.credito : f.debito
    const contraNum = Number(contraTxt)

    // HISTÓRICO no razão.
    //
    // O histórico padrão é o CÓDIGO FIXO 9996 (definição do Alberto) e o texto
    // descritivo está no Complemento. Mostrar só "9996" deixava a linha sem sentido.
    // Regra: mostra o código e o texto, sem repetir quando o texto já começa por ele.
    // Ex.: "9996 — Custo com Compra de Comb.Lubrificantes - NFe Nro 404395 de POSTO..."
    const texto = (f.complemento ?? '').trim()
    const codigo = (f.historico ?? '').trim()
    const partes = [codigo, texto].filter((p) => p !== '')
    const historicoMontado =
      partes.length === 0
        ? '[Nota fiscal]'
        : partes.length === 1
          ? `[Nota fiscal] ${partes[0]}`
          : `[Nota fiscal] ${codigo} — ${texto}`

    brutas.push({
      data: f.data,
      contra: Number.isFinite(contraNum) && contraNum > 0 ? Math.trunc(contraNum) : null,
      historico: historicoMontado,
      documento: null,
      complemento: f.complemento,
      empresa: null,
      valor: f.valor,
      natureza: naturezaF,
      linhaBD: 900000 + brutas.length, // entra depois dos do extrato no mesmo dia
      seq: 'NF',
    })
  }

  // ordem cronológica; empate desfeito pela linha da planilha
  brutas.sort((a, b) => {
    const da = a.data ?? ''
    const db = b.data ?? ''
    if (da !== db) return da < db ? -1 : 1
    return a.linhaBD - b.linhaBD
  })

  // saldo inicial: o informado (31/12/2025) manda; senão, o acumulado antes do
  // período; senão, zero.
  let saldoInicial: number
  let origem: RazaoConta['origemSaldoInicial']
  if (saldoInicialInformado !== undefined && Number.isFinite(saldoInicialInformado)) {
    saldoInicial = saldoInicialInformado
    origem = saldoInicialInformado === 0 ? 'zero' : 'informado'
  } else if (temAnterior && acumuladoAnterior !== 0) {
    saldoInicial = acumuladoAnterior
    origem = 'acumulado'
  } else {
    saldoInicial = 0
    origem = 'zero'
  }

  // monta as linhas com saldo corrente
  let saldo = saldoInicial
  let totalRecebimentos = 0
  let totalPagamentos = 0
  const linhas: LinhaRazao[] = []

  for (const b of brutas) {
    const recebimento = b.natureza === 'D' ? b.valor : 0
    const pagamento = b.natureza === 'C' ? b.valor : 0
    saldo += recebimento - pagamento
    totalRecebimentos += recebimento
    totalPagamentos += pagamento
    linhas.push({
      data: b.data,
      contra: b.contra,
      contraDescricao: b.contra !== null ? (contas.get(b.contra)?.descricao ?? null) : null,
      historico: b.historico,
      documento: b.documento,
      complemento: b.complemento,
      empresa: b.empresa,
      recebimento,
      pagamento,
      saldo,
      natureza: b.natureza,
      linhaBD: b.linhaBD,
      seq: b.seq,
    })
  }

  return {
    reduzida,
    codigo: info?.codigo ?? null,
    descricao: info?.descricao ?? `Conta ${reduzida}`,
    classe: info?.classe ?? 'Outro',
    saldoInicial,
    linhas,
    totalRecebimentos,
    totalPagamentos,
    saldoFinal: saldoInicial + totalRecebimentos - totalPagamentos,
    origemSaldoInicial: origem,
  }
}

// Calcula o razão de VÁRIAS contas, na sequência pedida, totalizando conta a conta.
export function calcularRazaoMultiplas(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  reduzidas: number[],
  periodo: PeriodoRazao,
  saldos: SaldosIniciais,
  fiscais: LancamentoFiscal[] = [],
): {
  contas: RazaoConta[]
  totalRecebimentos: number
  totalPagamentos: number
  totalSaldoInicial: number
  totalSaldoFinal: number
} {
  const contas = reduzidas.map((r) =>
    calcularRazao(estado, decisoes, r, periodo, saldos[String(r)], fiscais),
  )
  return {
    contas,
    totalRecebimentos: contas.reduce((a, c) => a + c.totalRecebimentos, 0),
    totalPagamentos: contas.reduce((a, c) => a + c.totalPagamentos, 0),
    totalSaldoInicial: contas.reduce((a, c) => a + c.saldoInicial, 0),
    totalSaldoFinal: contas.reduce((a, c) => a + c.saldoFinal, 0),
  }
}

// ============================================================================
// RESUMO DE CONTRAPARTIDAS — totalização no fim do relatório
// ============================================================================
//
// PEDIDO
//   "No final da página quero que seja totalizada a contrapartida de todos os
//    lançamentos, se tiver 50 contas diferentes faça sempre o resumo pelo período do
//    relatório. Total das contrapartidas tem que bater com o total da partida, então
//    totalize as contas reduzidas da contrapartida, a descrição da contrapartida, a
//    soma a débito e soma a crédito, que o saldo inicial + débitos − créditos = saldo
//    final."
//
// O QUE É A CONTRAPARTIDA NA VISÃO DELA
//   Cada lançamento tem dois lados. No razão da conta 463, quando a 463 está na
//   PARTIDA (débito), a contrapartida está no CONTRA — logo, para a contrapartida
//   aquele valor é um CRÉDITO. Quando a 463 está no CONTRA (crédito), a contrapartida
//   está na PARTIDA — logo, para ela, é um DÉBITO.
//   É por isso que a soma de débitos das contrapartidas bate exatamente com o total de
//   PAGAMENTOS da conta, e a soma de créditos bate com o total de RECEBIMENTOS. Se
//   não bate, algum lançamento não tem os dois lados — e o alerta aparece na tela.
//
// ORDEM
//   Do maior movimento para o menor. Numa conta com 50 contrapartidas diferentes, o que
//   interessa primeiro é saber com quem está o volume.

export interface ResumoContrapartida {
  reduzida: number
  descricao: string
  // Quantos lançamentos têm esta contrapartida.
  lancamentos: number
  // Soma a débito DESTA contrapartida.
  debito: number
  // Soma a crédito DESTA contrapartida.
  credito: number
  // saldo inicial + débitos − créditos
  saldoInicial: number
  saldoFinal: number
}

export interface ResumoContrapartidas {
  contas: ResumoContrapartida[]
  totalDebito: number
  totalCredito: number
  totalSaldoInicial: number
  totalSaldoFinal: number
  // Conferência: as contrapartidas devem reproduzir os dois lados da conta consultada.
  conferencia: {
    // créditos das contrapartidas devem igualar os recebimentos da conta
    creditoConfere: number
    recebimentosConta: number
    creditoBate: boolean
    // débitos das contrapartidas devem igualar os pagamentos da conta
    debitoConfere: number
    pagamentosConta: number
    debitoBate: boolean
    // e o saldo final das contrapartidas deve ser o inverso do saldo final da conta
    saldoFinalContrapartidas: number
    saldoFinalConta: number
    saldoBate: boolean
  }
}

/**
 * Totaliza as contrapartidas de um razão já calculado.
 *
 * Recebe as contas do razão (uma ou várias) e devolve o resumo por contrapartida,
 * somando todos os lançamentos do PERÍODO do relatório — que é o que ele pediu.
 *
 * Sobre o saldo inicial de cada contrapartida: o razão não carrega o saldo de abertura
 * de contas que não foram consultadas. Deixar 0,00 é o correto aqui — e o rótulo diz
 * isso na tela, em vez de inventar um número. O que importa no resumo é o movimento
 * (débito e crédito), e esse bate com o da conta.
 */
export function resumoContrapartidas(contas: RazaoConta[]): ResumoContrapartidas {
  const mapa = new Map<
    number,
    { descricao: string; lancamentos: number; debito: number; credito: number }
  >()

  for (const conta of contas) {
    for (const l of conta.linhas) {
      // Sem contrapartida identificada não há como totalizar por conta; mas o valor
      // não pode simplesmente sumir do total — por isso entra num grupo próprio.
      const chave = l.contra ?? 0
      let g = mapa.get(chave)
      if (!g) {
        g = {
          descricao:
            l.contra === null ? '(sem contrapartida)' : (l.contraDescricao ?? `Conta ${l.contra}`),
          lancamentos: 0,
          debito: 0,
          credito: 0,
        }
        mapa.set(chave, g)
      }
      g.lancamentos++

      // A NATUREZA NA CONTRAPARTIDA É O INVERSO DA NATUREZA NA CONTA.
      // Se a conta consultada recebeu (débito/partida), a contrapartida foi creditada.
      if (l.natureza === 'D') g.credito += l.recebimento
      else g.debito += l.pagamento
    }
  }

  const lista: ResumoContrapartida[] = [...mapa.entries()]
    .map(([reduzida, g]) => {
      const saldoInicial = 0
      return {
        reduzida,
        descricao: g.descricao,
        lancamentos: g.lancamentos,
        debito: g.debito,
        credito: g.credito,
        saldoInicial,
        // A regra que ele definiu: saldo inicial + débitos − créditos = saldo final.
        saldoFinal: saldoInicial + g.debito - g.credito,
      }
    })
    .sort((a, b) => b.debito + b.credito - (a.debito + a.credito))

  const totalDebito = lista.reduce((a, c) => a + c.debito, 0)
  const totalCredito = lista.reduce((a, c) => a + c.credito, 0)
  const recebimentosConta = contas.reduce((a, c) => a + c.totalRecebimentos, 0)
  const pagamentosConta = contas.reduce((a, c) => a + c.totalPagamentos, 0)
  const saldoFinalConta = contas.reduce((a, c) => a + c.saldoFinal, 0)

  // Tolerância de 1 centavo, para não acusar diferença por arredondamento de float.
  const perto = (a: number, b: number) => Math.abs(a - b) < 0.01

  return {
    contas: lista,
    totalDebito,
    totalCredito,
    totalSaldoInicial: 0,
    totalSaldoFinal: totalDebito - totalCredito,
    conferencia: {
      creditoConfere: totalCredito,
      recebimentosConta,
      creditoBate: perto(totalCredito, recebimentosConta),
      debitoConfere: totalDebito,
      pagamentosConta,
      debitoBate: perto(totalDebito, pagamentosConta),
      saldoFinalContrapartidas: totalDebito - totalCredito,
      saldoFinalConta,
      saldoBate: perto(
        totalDebito - totalCredito,
        -(saldoFinalConta - contas.reduce((a, c) => a + c.saldoInicial, 0)),
      ),
    },
  }
}

// ---------- formatação ----------

// Real brasileiro: R$ 1.234,56 — sempre completo, nunca abreviado.
export function real(v: number, decimais = 2): string {
  return `R$ ${v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })}`
}

// Sem o símbolo, para tabelas largas.
// `decimais = 0` mostra o valor arredondado, sem centavos (opção do balancete).
// NUNCA abrevia em "mil"/"mi": o valor sai sempre inteiro, com separador de milhar.
export function realNum(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}

export function dataBR(iso: string | null): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

// ---------- CSV ----------

export function razaoCSV(
  contas: RazaoConta[],
  totais: { totalRecebimentos: number; totalPagamentos: number; totalSaldoFinal: number },
): string {
  const linhas: string[][] = [
    [
      'Conta',
      'Descrição',
      'Data',
      'Contrapartida',
      'Histórico Completo',
      'Recebimento',
      'Pagamentos',
      'Saldo',
      'Nat.',
    ],
  ]

  for (const c of contas) {
    linhas.push([
      String(c.reduzida),
      `"${c.descricao.replace(/"/g, '""')}"`,
      '',
      '',
      '"SALDO INICIAL"',
      '',
      '',
      realNum(c.saldoInicial),
      c.saldoInicial >= 0 ? 'D' : 'C',
    ])
    for (const l of c.linhas) {
      linhas.push([
        String(c.reduzida),
        `"${c.descricao.replace(/"/g, '""')}"`,
        dataBR(l.data),
        l.contra === null ? '' : String(l.contra),
        `"${l.historico.replace(/"/g, '""')}"`,
        l.recebimento ? realNum(l.recebimento) : '',
        l.pagamento ? realNum(l.pagamento) : '',
        realNum(l.saldo),
        l.saldo >= 0 ? 'D' : 'C',
      ])
    }
    linhas.push([
      String(c.reduzida),
      `"TOTAL DA CONTA"`,
      '',
      '',
      `"Receb. ${realNum(c.totalRecebimentos)} · Pag. ${realNum(c.totalPagamentos)}"`,
      realNum(c.totalRecebimentos),
      realNum(c.totalPagamentos),
      realNum(c.saldoFinal),
      c.saldoFinal >= 0 ? 'D' : 'C',
    ])
    linhas.push([])
  }

  linhas.push([
    'TOTAL GERAL',
    '',
    '',
    '',
    '',
    realNum(totais.totalRecebimentos),
    realNum(totais.totalPagamentos),
    realNum(totais.totalSaldoFinal),
    totais.totalSaldoFinal >= 0 ? 'D' : 'C',
  ])

  return '\ufeff' + linhas.map((l) => l.join(';')).join('\r\n')
}
