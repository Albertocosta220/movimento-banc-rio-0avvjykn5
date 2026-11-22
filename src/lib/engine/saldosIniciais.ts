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
const CHAVE_REVISAO = 'movimento-saldos-revisao'

// ============================================================================
// POR QUE EXISTE UMA REVISÃO DOS SALDOS
// ============================================================================
// Relato do Alberto: "o saldo inicial sumiu as informações".
//
// A tela lia os saldos UMA VEZ, ao montar, e guardava no estado do React. Se o saldo
// fosse gravado por outro caminho (fechamento, importação, outra aba), a tela
// continuava mostrando o que leu na abertura — inclusive nada, se abriu antes.
//
// Aqui cada gravação incrementa uma revisão. A tela observa essa revisão e relê.
// É o mesmo mecanismo que corrigiu o Dashboard do mês 10: guardar em cache sem uma
// chave que mude é o que faz informação "sumir" sem que o dado tenha sido perdido.
export function revisaoSaldos(): number {
  try {
    return Number(localStorage.getItem(CHAVE_REVISAO) ?? '0') || 0
  } catch {
    return 0
  }
}

export function marcarSaldosAlterados(): number {
  const n = Date.now()
  try {
    localStorage.setItem(CHAVE_REVISAO, String(n))
  } catch {
    /* ignora */
  }
  try {
    window.dispatchEvent(new CustomEvent('saldos-mudaram', { detail: n }))
  } catch {
    /* ambiente sem window */
  }
  return n
}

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
  marcarSaldosAlterados()
}

// ============================================================================
// RESOLVEDOR ÚNICO DE SALDO INICIAL — a correção do "o saldo não aparece no razão"
// ============================================================================
//
// O PROBLEMA, medido no código antes desta correção.
//
// Existiam TRÊS depósitos separados de saldo inicial, em chaves de localStorage
// diferentes, e cada tela lia o seu:
//
//   • 'movimento-saldos-iniciais'   → a TELA de Saldo Inicial grava aqui
//                                     (por empresa e exercício; chave = reduzida)
//   • 'movimento-razao-saldo-inicial' → só o RAZÃO lê aqui
//   • 'movimento-saldo-inicial'     → Balancete e Balanço liam aqui (chave = reduzida)
//
// Resultado: ele gravava o saldo na tela de Saldo Inicial, e o Razão continuava em
// zero — porque o Razão olhava outra gaveta. O Balancete chegava a ler a gaveta certa,
// mas `calcularBalancete()` **não recebia o saldo** (o parâmetro `saldoInicial` existia
// só na versão mensal), então também mostrava apenas movimento.
//
// A CORREÇÃO: uma função que junta as três gavetas numa resposta só, com a precedência
// certa, e que TODAS as telas passam a usar. Assim é impossível uma tela ver um saldo e
// outra não ver.
//
// PRECEDÊNCIA
//   1. o saldo novo (por empresa e exercício) — é o que ele mantém na tela dedicada;
//   2. o saldo antigo do razão — para não perder o que já foi digitado lá;
//   3. o saldo legado do balancete — idem.
// Somam-se apenas chaves que ainda não vieram de uma fonte mais forte, nunca
// sobrescrevendo em silêncio.

export interface SaldoResolvido {
  // reduzida (texto) -> saldo devedor positivo
  saldos: Record<string, number>
  // de onde veio cada valor, para a tela poder explicar
  origem: 'empresa' | 'razao' | 'legado' | 'vazio'
  // quantas contas em cada gaveta (relatório honesto)
  detalhe: { empresa: number; razao: number; legado: number }
}

/**
 * Junta as três gavetas de saldo inicial numa única resposta.
 *
 * @param empresa  apelido (VB, ALENA, ALL). Vazio → usa o salvo no navegador.
 * @param ano      exercício. Vazio → ano corrente.
 */
export function resolverSaldoInicial(empresa?: string | null, ano?: number): SaldoResolvido {
  const emp = (empresa ?? '').trim() || lerApelidoSalvoLocal() || 'VB'
  const ex = ano ?? new Date().getFullYear()

  // --- gaveta 1: o saldo novo, da tela Saldo Inicial (por empresa e exercício) ---
  const daEmpresa: Record<string, number> = {}
  const todos = lerSaldos()
  const porAno = todos[emp]?.[String(ex)] ?? {}
  for (const [k, v] of Object.entries(porAno)) {
    const n = Number(v)
    if (Number.isFinite(n) && Math.abs(n) >= 0.005) daEmpresa[k] = n
  }

  // --- gaveta 2: o saldo antigo do razão ---
  const doRazao: Record<string, number> = {}
  try {
    const br = localStorage.getItem('movimento-razao-saldo-inicial')
    if (br) {
      const o = JSON.parse(br) as Record<string, number>
      for (const [k, v] of Object.entries(o ?? {})) {
        const n = Number(v)
        if (Number.isFinite(n) && Math.abs(n) >= 0.005) doRazao[k] = n
      }
    }
  } catch {
    /* gaveta ilegível: segue com as outras */
  }

  // --- gaveta 3: o saldo legado (informado no próprio Balancete) ---
  const legado: Record<string, number> = {}
  try {
    const br = localStorage.getItem('movimento-saldo-inicial')
    if (br) {
      const o = JSON.parse(br) as Record<string, number>
      for (const [k, v] of Object.entries(o ?? {})) {
        const n = Number(v)
        if (Number.isFinite(n) && Math.abs(n) >= 0.005) legado[k] = n
      }
    }
  } catch {
    /* ignora */
  }

  // Precedência: quem já apareceu numa gaveta mais forte não é sobrescrito.
  const saldos: Record<string, number> = {}
  for (const [k, v] of Object.entries(legado)) saldos[k] = v
  for (const [k, v] of Object.entries(doRazao)) saldos[k] = v
  for (const [k, v] of Object.entries(daEmpresa)) saldos[k] = v

  const temEmpresa = Object.keys(daEmpresa).length > 0
  const temRazao = Object.keys(doRazao).length > 0
  const origem: SaldoResolvido['origem'] = temEmpresa
    ? 'empresa'
    : temRazao
      ? 'razao'
      : Object.keys(legado).length > 0
        ? 'legado'
        : 'vazio'

  return {
    saldos,
    origem,
    detalhe: {
      empresa: Object.keys(daEmpresa).length,
      razao: Object.keys(doRazao).length,
      legado: Object.keys(legado).length,
    },
  }
}

// Lê o apelido salvo sem importar empresa.ts (evita dependência circular).
//
// ATENÇÃO À CHAVE — foi um bug real: eu havia escrito 'movimento-apelido-ativo', mas
// `empresa.ts` grava em 'movimento-empresa-apelido'. Com a chave errada, o resolvedor
// sempre caía no padrão 'VB' e, quando a tela estava em ALENA ou ALL, procurava o saldo
// na gaveta errada e mostrava zero.
//
// As duas chaves são lidas: a correta primeiro, a antiga como reserva (para não perder
// o que já tenha sido gravado com ela).
function lerApelidoSalvoLocal(): string | null {
  try {
    return (
      localStorage.getItem('movimento-empresa-apelido') ||
      localStorage.getItem('movimento-apelido-ativo') ||
      null
    )
  } catch {
    return null
  }
}

// Resumo de TUDO o que existe gravado — usado pelo botão "Atualizar saldos" do
// Dashboard e pela abertura da tela. Devolve por empresa e por ano.
export function resumoSaldos(): Array<{
  empresa: string
  ano: number
  contas: number
  devedor: number
  credor: number
  liquido: number
}> {
  const todos = lerSaldos()
  const out: Array<{
    empresa: string
    ano: number
    contas: number
    devedor: number
    credor: number
    liquido: number
  }> = []
  for (const [empresa, porAno] of Object.entries(todos)) {
    for (const [ano, saldos] of Object.entries(porAno ?? {})) {
      const t = totalSaldo(saldos as Record<string, number>)
      if (t.contas === 0) continue
      out.push({
        empresa,
        ano: Number(ano),
        contas: t.contas,
        devedor: t.devedor,
        credor: t.credor,
        liquido: t.liquido,
      })
    }
  }
  return out.sort((a, b) => a.ano - b.ano || a.empresa.localeCompare(b.empresa))
}

// Todas as empresas que têm saldo — inclusive uma que não esteja na lista de
// apelidos padrão. Sem isto, um saldo gravado sob um nome fora da lista ficaria
// invisível na tela (foi uma das formas de "sumir").
export function empresasComSaldoGravado(): string[] {
  return Object.keys(lerSaldos())
    .filter((e) => Object.values(lerSaldos()[e] ?? {}).some((a) => Object.keys(a ?? {}).length > 0))
    .sort()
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

// APAGA o saldo de uma empresa num exercício.
//
// Por que é necessário: o botão "Fechar 2026 e abrir 2027" pode ser clicado mais de uma
// vez, e cada clique transporta o saldo para o ano seguinte — gerando 2027, 2028… em
// cascata. Quando ele percebe, existem anos que não deviam existir. Apagar o saldo do
// ano sozinho não bastava: o registro do fechamento também precisa sair, senão a tela
// continua anunciando "fechado".
//
// Devolve quantas contas foram apagadas, para a tela poder confirmar.
export function apagarAno(empresa: string, ano: number): number {
  const todos = lerSaldos()
  const emp = todos[empresa]
  const contas = emp ? Object.keys(emp[String(ano)] ?? {}).length : 0

  if (emp) {
    delete emp[String(ano)]
    // Se a empresa ficou sem nenhum ano, remove a empresa também — não deixa casca vazia.
    if (Object.keys(emp).length === 0) delete todos[empresa]
    gravarSaldos(todos)
  }

  // ------------------------------------------------------------------------
  // O BUG QUE DEIXAVA "2026 JÁ FECHADO" NA TELA PARA SEMPRE
  // ------------------------------------------------------------------------
  // O registro de fechamento é gravado com o ano FECHADO (2026), não com o ano
  // criado (2027). Então apagar 2027 não removia o registro de 2026, e a tela
  // continuava anunciando "2026 já fechado em 22/11/2026 — 487 contas
  // transportadas", mesmo sem nenhum saldo em 2027.
  //
  // Aqui o registro é limpo dos DOIS lados:
  //   • ano - 1 → o fechamento que PRODUZIU este ano (foi ele que criou 2027)
  //   • ano     → o fechamento DESTE ano (o que criou 2028)
  // Apagar 2027, portanto, desfaz o fechamento de 2026 — que é o que o Alberto
  // esperava ao "excluir os lotes de fechamento".
  if (ano > 1) removerFechamento(empresa, ano - 1)
  removerFechamento(empresa, ano)

  return contas
}

// ---------------------------------------------------------------------------
// CONVERTER CÓDIGO CONTÁBIL -> REDUZIDA
// ---------------------------------------------------------------------------
//
// Quando o saldo é importado SEM a planilha de movimento carregada, não existe Plano
// de Contas para traduzir o código (1.1.01.02.00002) na reduzida (463). O saldo fica
// gravado pelo CÓDIGO — o valor não se perde, mas nada casa com ele, porque os
// lançamentos usam a reduzida. Na tela isso aparece como "0 contas com saldo".
//
// É exatamente o que a mensagem da tela avisa: "o saldo será gravado pelo código e
// convertido quando você importar a planilha e gravar de novo".
//
// Esta função faz essa conversão de uma vez, para o botão "Atualizar saldo": pega o que
// está gravado por código, traduz pelo Plano de Contas carregado e regrava por
// reduzida. Código sem correspondência no plano FICA como está — nunca é descartado
// em silêncio.
export function converterCodigosParaReduzida(
  empresa: string,
  ano: number,
  plano: Array<{ reduzida: number | null; conta: string | null }>,
): { convertidas: number; semCorrespondencia: number; resultado: Record<string, number> } {
  const atual = saldoDe(empresa, ano)
  const chaves = Object.keys(atual)
  if (chaves.length === 0 || plano.length === 0) {
    return { convertidas: 0, semCorrespondencia: 0, resultado: atual }
  }

  // código contábil -> reduzida
  const mapa = new Map<string, number>()
  for (const c of plano) {
    if (c.reduzida === null || !Number.isFinite(c.reduzida) || c.reduzida <= 0) continue
    const codigo = String(c.conta ?? '').trim()
    if (!codigo) continue
    if (!mapa.has(codigo)) mapa.set(codigo, Math.trunc(c.reduzida))
  }

  const resultado: Record<string, number> = {}
  let convertidas = 0
  let semCorrespondencia = 0

  for (const [chave, valor] of Object.entries(atual)) {
    // Só o que é CÓDIGO (tem ponto) precisa de tradução. Reduzida passa direto.
    if (!chave.includes('.')) {
      resultado[chave] = (resultado[chave] ?? 0) + valor
      continue
    }
    const { codigo } = partesDaChave(chave)
    const r = mapa.get(codigo)
    if (r === undefined) {
      // Sem correspondência: mantém pela chave original, valor preservado.
      resultado[chave] = (resultado[chave] ?? 0) + valor
      semCorrespondencia++
      continue
    }
    resultado[String(r)] = (resultado[String(r)] ?? 0) + valor
    convertidas++
  }

  if (convertidas > 0) gravarSaldoDe(empresa, ano, resultado)
  return { convertidas, semCorrespondencia, resultado }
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
  const f = lerFechamentos().find((x) => x.empresa === empresa && x.ano === ano) ?? null
  if (!f) return null

  // ------------------------------------------------------------------------
  // O AVISO "JÁ FECHADO" NÃO PODE SOBREVIVER AO SALDO QUE ELE CRIOU
  // ------------------------------------------------------------------------
  // O registro diz "2026 fechado, 487 contas transportadas para 2027". Se o saldo de
  // 2027 não existe mais (porque ele apagou o exercício), esse registro é MENTIRA:
  // nada foi transportado. A tela continuava exibindo "2026 já fechado" para sempre,
  // porque o registro tem o ano 2026 e apagar 2027 não o alcançava.
  //
  // Aqui o registro é verificado contra a realidade: só vale se o saldo do ano
  // seguinte realmente existir. Se não existir, o registro é limpo e a tela volta a
  // oferecer o fechamento — auto-corrigindo sem precisar de botão.
  const doAnoSeguinte = Object.keys(saldoDe(empresa, ano + 1)).length
  if (doAnoSeguinte === 0) {
    removerFechamento(empresa, ano)
    return null
  }
  return f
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
// ATENÇÃO — A REGRA CERTA, medida no arquivo real do Alberto.
//
// O arquivo "RELATORIO DE SALDOS" tem TRÊS tipos de linha:
//   • 1.0.00.00.00000          → SINTÉTICA de nível 1 (Ativo). Soma das filhas.
//   • 2.1.01.01.01278          → ANALÍTICA completa (5 segmentos).
//   • 2.1.01.01   (fornecedor) → ANALÍTICA SEM O 5º SEGMENTO.
//
// Aquele bloco de "2.1.01.01" NÃO é agregado: cada linha é um FORNECEDOR diferente
// (PAU DE VELA, GOBRAX, FERRO VELHO, GUERRA IMPLEMENTOS…), com o seu próprio saldo.
// São 154 fornecedores que perderam o sequencial no arquivo.
//
// Exigir 5 segmentos descartava esses fornecedores: a leitura dava 465 contas e o
// líquido ficava em R$ 115.520,61 em vez de zero. O valor descartado era exatamente
// a soma deles (−21.321,30 − 48.584,31 − 45.615,00…).
//
// REGRA CORRETA: é analítica toda linha que NÃO termina em .00000 — qualquer que
// seja o número de segmentos. Com ela, 623 contas entram e o total fecha em 0,00.
export function normalizarConta(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  const s = String(v).trim()
  if (s.includes('.')) {
    // Qualquer código com pontos é válido, desde que comece com dígito.
    if (!/^\d(\.[0-9]*){1,5}$/.test(s)) return null
    return s
  }
  const n = Number(s.replace(/[^\d-]/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  return String(Math.trunc(n))
}

// Só a SINTÉTICA é descartada — e sintética aqui é EXCLUSIVAMENTE o que termina em
// .00000. Código curto como "2.1.01.01" é fornecedor analítico e ENTRA no saldo.
export function ehSintetica(codigo: string): boolean {
  return String(codigo).trim().endsWith('.00000')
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
// A chave de fornecedor vem no formato "codigo#descricao" — a descrição é a parte
// depois do "#" e é ela que se mostra na tela.
export function descricaoDaConta(
  chave: string,
  plano: Array<{ reduzida: number | null; conta: string | null; descricao: string | null }>,
): string | null {
  if (chave.includes('#')) {
    const [, desc] = chave.split('#')
    if (desc) return desc
  }
  if (chave.includes('.')) {
    const c = plano.find((x) => String(x.conta ?? '').trim() === chave)
    return c?.descricao ?? null
  }
  const r = Number(chave)
  const c = plano.find((x) => x.reduzida !== null && Math.trunc(x.reduzida) === r)
  return c?.descricao ?? null
}

// CHAVE ÚNICA da conta no saldo.
//
// Por que isto é necessário: no arquivo do Alberto, 154 fornecedores aparecem com o
// MESMO código "2.1.01.01" (perderam o sequencial), cada um com o seu saldo. Se a
// chave fosse só o código, 153 fornecedores seriam sobrescritos por um único valor —
// e o total do passivo não fecharia com o ativo.
//
// Então: quando o código aparece mais de uma vez, a chave leva a descrição junto:
//   "2.1.01.01#FERRO VELHO VITORIA LTDA"
// Código que aparece uma vez só continua sendo a chave limpa.
export function chaveDeSaldo(codigo: string, descricao: string, repetido: boolean): string {
  if (!repetido) return codigo
  const d = String(descricao ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
  return `${codigo}#${d}`
}

// Separa a chave em código (para converter em reduzida) e descrição.
export function partesDaChave(chave: string): { codigo: string; descricao: string | null } {
  if (chave.includes('#')) {
    const [codigo, descricao] = chave.split('#')
    return { codigo, descricao: descricao ?? null }
  }
  return { codigo: chave, descricao: null }
}

// Converte as chaves-código para REDUZIDA, respeitando a chave composta do
// fornecedor: todas as linhas de "2.1.01.01#…" somam na reduzida daquele código.
export function paraReduzidasChave(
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
  for (const [chave, v] of Object.entries(saldos)) {
    const { codigo } = partesDaChave(chave)
    let destino = codigo
    if (codigo.includes('.')) {
      const r = mapa.get(codigo)
      if (r !== undefined) destino = String(r)
    }
    out[destino] = (out[destino] ?? 0) + v
  }
  return out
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
