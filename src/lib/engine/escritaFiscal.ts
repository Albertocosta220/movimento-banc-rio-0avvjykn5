// ESCRITA FISCAL → LANÇAMENTOS CONTÁBEIS (leiaute Contmatic Phoenix)
//
// O que a Contmatic documenta para importar lançamentos contábeis no Phoenix
// (artigo "Montando um layout configurável para a importação de lançamentos
// contábeis", autoatendimento.contmatic.com.br) é um arquivo com estas colunas:
//
//   Data do lançamento · Conta Débito · Conta Crédito · Valor ·
//   Histórico padrão · Complemento
//
// E o Phoenix aceita: XLSX, XLS e ODS; a conta pode ser informada pela REDUZIDA;
// o histórico pode vir fixo ("Fixar") e o complemento identifica o documento.
//
// É esse o formato que este módulo gera. Duas coisas que NÃO invento:
//   1. não existe um leiaute único e público de "escrita fiscal" — cada escritório
//      configura o seu. O que faço é montar o arquivo com os campos que o Phoenix
//      exige, na ordem documentada;
//   2. a conta de cada nota depende do CFOP (natureza da operação) e da política
//      contábil da empresa. Por isso o sistema mostra os CFOPs encontrados e deixa
//      o Alberto ligar cada um à conta de débito e de crédito; a ligação fica
//      guardada e vale para as próximas importações.
import * as XLSX from 'xlsx'

// ---------- documento fiscal lido do arquivo ----------

export interface DocumentoFiscal {
  linha: number // linha no arquivo original (para rastrear)
  data: string | null // ISO aaaa-mm-dd
  numero: string | null // número da nota / documento
  cfop: string | null
  participante: string | null // nome ou CNPJ
  valor: number // valor contábil do documento
  serie: string | null
  especie: string | null
  // Contas do lançamento — SÓ existem quando o arquivo já vem pronto do Phoenix
  // (arquivo de lançamentos contábeis, não de notas fiscais).
  debito: string | null
  credito: string | null
  historico: string | null
  complemento: string | null
  numeroLancamento: number | null
  // Impostos destacados no documento (0 quando o arquivo não traz a coluna).
  icms: number
  pis: number
  cofins: number
  iss: number
  ipi: number
  irpj: number
  csll: number
  baseCalculo: number
  // campos extras que o arquivo possa trazer
  extras: Record<string, string>
}

export interface ArquivoFiscal {
  nomeArquivo: string
  colunas: string[] // cabeçalhos detectados
  documentos: DocumentoFiscal[]
  // colunas que não foram reconhecidas automaticamente
  naoReconhecidas: string[]
  // quantas linhas foram descartadas por não ter valor
  descartadas: number
}

// Nomes aceitos para cada campo (variações que aparecem em arquivos fiscais).
const SINONIMOS: Record<string, string[]> = {
  data: [
    'data',
    'dt',
    'data emissao',
    'data de emissao',
    'data emissão',
    'data emissão',
    'emissao',
    'data doc',
    'data documento',
    'data da nota',
  ],
  numero: [
    'numero',
    'nro',
    'num',
    'numero nota',
    'numero da nota',
    'numero documento',
    'nº',
    'no',
    'numero nf',
    'nf',
    'documento',
  ],
  cfop: ['cfop', 'c f o p', 'nat operacao', 'natureza', 'natureza da operacao', 'cod cfop'],
  participante: [
    'participante',
    'nome',
    'razao social',
    'razao',
    'cliente',
    'fornecedor',
    'cnpj',
    'cnpj/cpf',
    'cnpj cpf',
  ],
  valor: [
    'valor',
    'valor contabil',
    'valor total',
    'total',
    'vlr',
    'valor da nota',
    'valor documento',
    'total da nota',
  ],
  serie: ['serie', 'serie nf', 'serie nota'],
  eespecie: ['especie', 'tipo', 'tipo documento', 'modelo', 'espécie'],
  // Impostos destacados — quando o arquivo traz, viram apuração real.
  icms: ['icms', 'vl icms', 'valor icms', 'icms destacado', 'icms proprio'],
  pis: ['pis', 'vl pis', 'valor pis'],
  cofins: ['cofins', 'vl cofins', 'valor cofins'],
  iss: ['iss', 'vl iss', 'valor iss', 'issqn'],
  ipi: ['ipi', 'vl ipi', 'valor ipi'],
  irpj: ['irpj', 'ir', 'imposto de renda'],
  csll: ['csll', 'contribuicao social'],
  baseCalculo: ['base calculo', 'base de calculo', 'bc icms', 'base icms'],
  // Colunas do padrão de importação do Contmatic que também podem vir no arquivo.
  lancamento: ['lancamento', 'lanc', 'n lancamento', 'numero lancamento'],
  // CONTAS DO LANÇAMENTO — quando o arquivo já vem pronto do Phoenix.
  debito: ['debito', 'conta debito', 'conta de débito', 'débito', 'c debito', 'cd'],
  credito: ['credito', 'conta credito', 'conta de crédito', 'crédito', 'c credito', 'cc'],
  // TEXTOS do lançamento.
  historico: ['historico padrao', 'histórico padrão', 'historico', 'histórico', 'hist padrao'],
  complemento: [
    'complemento',
    'historico completo',
    'histórico completo',
    'descricao',
    'descrição',
  ],
  ccdb: ['ccdb', 'cc db', 'centro custo debito', 'cc debito'],
  cccr: ['cccr', 'cc cr', 'centro custo credito', 'cc credito'],
  cnpj: ['cnpj', 'cnpj/cpf', 'cnpj cpf', 'cpf cnpj'],
}

// Normaliza o cabeçalho para comparar.
function norm(s: string): string {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

// Descobre qual coluna do arquivo corresponde a qual campo.
export function mapearColunas(cabecalhos: string[]): Record<string, number> {
  const mapa: Record<string, number> = {}
  const normalizados = cabecalhos.map(norm)

  for (const [campo, nomes] of Object.entries(SINONIMOS)) {
    // primeiro tenta igualdade exata, depois "contém"
    let idx = normalizados.findIndex((h) => nomes.includes(h))
    if (idx < 0) {
      idx = normalizados.findIndex(
        (h) => h !== '' && nomes.some((n) => h === n || h.startsWith(n) || h.includes(n)),
      )
    }
    if (idx >= 0) mapa[campo] = idx
  }
  return mapa
}

// Converte o valor de data em ISO, aceitando Date, serial do Excel e texto.
export function dataISO(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) {
    const d = new Date(v.getTime() + v.getTimezoneOffset() * 60000)
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400 * 1000)
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  // dd/mm/aaaa ou dd-mm-aaaa
  const br = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  if (br) {
    const [, d, m, a] = br
    const ano = a.length === 2 ? `20${a}` : a
    return `${ano}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  // aaaa-mm-dd
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return iso[0]
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

// Converte valor monetário em número, aceitando "1.234,56" e "1234.56".
export function valorNum(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  let s = String(v)
    .trim()
    .replace(/[R$\s]/g, '')
  if (s === '') return 0
  const temVirgula = s.includes(',')
  const temPonto = s.includes('.')
  if (temVirgula && temPonto) {
    // formato brasileiro: ponto é milhar, vírgula é decimal
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (temVirgula) {
    s = s.replace(',', '.')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

// Lê a escrita fiscal de um arquivo XLSX/XLS/CSV/TXT.
export async function lerEscritaFiscal(file: File): Promise<ArquivoFiscal> {
  const buf = await file.arrayBuffer()
  const nome = file.name.toLowerCase()

  let aoa: unknown[][] = []

  if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    // Texto: detecta separador mais provável
    const texto = new TextDecoder('latin1').decode(buf)
    const primeiraLinha = texto.split(/\r?\n/)[0] ?? ''
    const candidatos = [';', '|', '\t', ',']
    const sep = candidatos.reduce(
      (melhor, c) =>
        primeiraLinha.split(c).length > primeiraLinha.split(melhor).length ? c : melhor,
      ';',
    )
    aoa = texto
      .split(/\r?\n/)
      .filter((l) => l.trim() !== '')
      .map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()))
  } else {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true, dense: false })
    const primeira = wb.SheetNames[0]
    if (!primeira) throw new Error('O arquivo não tem nenhuma aba.')
    const ws = wb.Sheets[primeira]
    aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false, defval: '' })
  }

  if (aoa.length === 0) throw new Error('O arquivo está vazio.')

  // Acha a linha de cabeçalho: a primeira com pelo menos 3 células de texto.
  let linhaCabecalho = 0
  for (let i = 0; i < Math.min(aoa.length, 15); i++) {
    const l = aoa[i] ?? []
    const textos = l.filter((c) => typeof c === 'string' && String(c).trim() !== '')
    if (textos.length >= 3) {
      linhaCabecalho = i
      break
    }
  }

  const cabecalhos = (aoa[linhaCabecalho] ?? []).map((c) => String(c ?? '').trim())
  const mapa = mapearColunas(cabecalhos)

  if (mapa.valor === undefined) {
    throw new Error(
      'Não encontrei a coluna de VALOR no arquivo. Renomeie a coluna para "Valor" ou "Valor Contábil".',
    )
  }

  const reconhecidas = new Set(Object.values(mapa))
  const naoReconhecidas = cabecalhos.filter((c, i) => c !== '' && !reconhecidas.has(i))

  const documentos: DocumentoFiscal[] = []
  let descartadas = 0

  for (let i = linhaCabecalho + 1; i < aoa.length; i++) {
    const l = aoa[i] ?? []
    if (l.every((c) => String(c ?? '').trim() === '')) continue

    const pega = (campo: string): unknown => {
      const idx = mapa[campo]
      return idx === undefined ? '' : l[idx]
    }

    const valor = valorNum(pega('valor'))
    const data = dataISO(pega('data'))

    if (valor === 0 && !data) {
      descartadas++
      continue
    }

    const extras: Record<string, string> = {}
    cabecalhos.forEach((c, idx) => {
      if (!c || reconhecidas.has(idx)) return
      const v = l[idx]
      if (v !== undefined && v !== null && String(v).trim() !== '') extras[c] = String(v).trim()
    })

    documentos.push({
      linha: i + 1,
      data,
      numero: String(pega('numero') ?? '').trim() || null,
      cfop: String(pega('cfop') ?? '').replace(/\D/g, '') || null,
      participante: String(pega('participante') ?? '').trim() || null,
      valor,
      serie: String(pega('serie') ?? '').trim() || null,
      especie: String(pega('especie') ?? '').trim() || null,
      // Contas e textos do lançamento: existem quando o arquivo já vem pronto
      // do Phoenix (Lançamento/Data/Débito/Crédito/Valor/Histórico/Complemento).
      debito: String(pega('debito') ?? '').trim() || null,
      credito: String(pega('credito') ?? '').trim() || null,
      historico: String(pega('historico') ?? '').trim() || null,
      complemento: String(pega('complemento') ?? '').trim() || null,
      numeroLancamento: (() => {
        const n = Number(pega('lancamento'))
        return Number.isFinite(n) && n > 0 ? n : null
      })(),
      // Impostos destacados no arquivo (0 quando a coluna não existe).
      icms: valorNum(pega('icms')),
      pis: valorNum(pega('pis')),
      cofins: valorNum(pega('cofins')),
      iss: valorNum(pega('iss')),
      ipi: valorNum(pega('ipi')),
      irpj: valorNum(pega('irpj')),
      csll: valorNum(pega('csll')),
      baseCalculo: valorNum(pega('baseCalculo')) || valor,
      extras,
    })
  }

  return { nomeArquivo: file.name, colunas: cabecalhos, documentos, naoReconhecidas, descartadas }
}

// ---------- ligação CFOP -> contas ----------

// Um tributo dentro da regra de CFOP.
//
// No padrão do Alberto, a nota NÃO gera um lançamento só: gera o lançamento
// principal e mais uma linha por tributo destacado. Exemplo do arquivo dele, para a
// mesma nota 404395 do POSTO RIO NEGRO:
//
//   2  02/01/2026  435 → 1062   1.370,82   Custo com Compra de Comb. Lubrificantes...
//   3  02/01/2026   42 → 269       22,62   PIS Sobre Compras Custo com Compra de Comb...
//
// 22,62 / 1.370,82 = 1,65% → alíquota de PIS. Ou seja: a linha do tributo é
// calculada sobre o valor do documento e lançada em contas próprias.
export interface RegraTributo {
  tributo: 'PIS' | 'COFINS' | 'ICMS' | 'IPI' | 'ISS'
  // Alíquota em %. Quando for 0, a linha não é gerada.
  aliquota: number
  debito: string
  credito: string
}

export interface RegraCfop {
  cfop: string
  descricao: string // descrição que o usuário dá (ex.: "Compra para revenda")
  debito: string // reduzida ou código da conta de débito
  credito: string
  historico: string // Histórico Padrão do lançamento principal
  // quando a nota é de entrada ou de saída — ajuda o usuário a se organizar
  direcao?: 'entrada' | 'saida' | 'ambos'
  // Tributos que geram linha própria. Vazio = a nota gera só o lançamento principal.
  tributos?: RegraTributo[]
}

const CHAVE_REGRAS = 'movimento-escrita-fiscal-cfop'

export function lerRegrasCfop(): Record<string, RegraCfop> {
  try {
    const b = localStorage.getItem(CHAVE_REGRAS)
    if (!b) return {}
    return JSON.parse(b) as Record<string, RegraCfop>
  } catch {
    return {}
  }
}

export function gravarRegrasCfop(r: Record<string, RegraCfop>): void {
  try {
    localStorage.setItem(CHAVE_REGRAS, JSON.stringify(r))
  } catch {
    /* ignora */
  }
}

// Descrição conhecida dos CFOPs mais usados (tabela oficial, resumida).
export const CFOP_CONHECIDOS: Record<string, string> = {
  '1101': 'Compra para industrialização ou produção rural',
  '1102': 'Compra para comercialização',
  '1103': 'Compra de mercadoria para uso ou consumo',
  '1151': 'Transferência de material para industrialização',
  '1251': 'Compra de energia elétrica',
  '1301': 'Aquisição de serviço de comunicação',
  '1351': 'Aquisição de serviço de transporte',
  '1401': 'Compra para industrialização — ST',
  '1403': 'Compra para comercialização — ST',
  '1556': 'Compra de material para uso e consumo — ST',
  '2101': 'Compra para industrialização — interestadual',
  '2102': 'Compra para comercialização — interestadual',
  '2151': 'Transferência de material — interestadual',
  '2202': 'Compra para comercialização — interestadual com ST',
  '5101': 'Venda de produção do estabelecimento',
  '5102': 'Venda de mercadoria adquirida de terceiros',
  '5103': 'Venda de produção — fora do estabelecimento',
  '5104': 'Venda de mercadoria de terceiros — fora do estabelecimento',
  '5105': 'Venda de produção — ST',
  '5106': 'Venda de mercadoria de terceiros — ST',
  '5401': 'Venda de produção — ST como substituto',
  '5403': 'Venda de mercadoria — ST como substituto',
  '5405': 'Venda de mercadoria — ST como substituto',
  '5651': 'Venda de combustível',
  '5656': 'Venda de combustível — ST',
  '5910': 'Remessa para industrialização por encomenda',
  '5915': 'Remessa para conserto ou reparo',
  '5916': 'Retorno de mercadoria remetida para conserto',
  '5922': 'Lançamento efetuado a título de simples faturamento',
  '5949': 'Outra saída não especificada',
  '6102': 'Venda de mercadoria — interestadual',
  '6101': 'Venda de produção — interestadual',
  '6106': 'Venda de mercadoria — interestadual com ST',
  '6401': 'Venda de produção — ST substituto — interestadual',
  '6403': 'Venda de mercadoria — ST substituto — interestadual',
  '6910': 'Remessa para industrialização — interestadual',
  '7101': 'Compra para industrialização — exterior',
  '7102': 'Compra para comercialização — exterior',
  '7501': 'Exportação de produção',
  '7102 ': 'Compra para comercialização — exterior',
}

// ---------- geração do leiaute Contmatic Phoenix ----------

export interface LancamentoContabil {
  data: string | null
  debito: string
  credito: string
  valor: number
  historico: string
  complemento: string
  // rastreio
  documento: string | null
  cfop: string | null
  linhaFiscal: number
  problema?: string // quando falta regra ou conta
  // tributo que gerou esta linha (ausente no lançamento principal)
  tributo?: string
}

// Monta os lançamentos contábeis a partir da escrita fiscal + regras de CFOP.
//
// Uma nota pode gerar MAIS DE UM lançamento: o principal (valor cheio) e uma linha
// por tributo configurado. Isso é o padrão do arquivo do Alberto — a mesma nota
// aparece duas (ou três) vezes, com valores diferentes por conta de tributo.
// Alíquotas padrão (o Alberto confirmou: PIS 1,65% e COFINS 7,60%).
export const ALIQUOTAS_PADRAO: Record<string, number> = {
  PIS: 1.65,
  COFINS: 7.6,
}

// HISTÓRICO PADRÃO FIXO.
//
// No arquivo do Alberto a coluna "Histórico Padrão" vem em branco. Ele define que o
// histórico do lançamento é SEMPRE "9996" — é o código de histórico padrão usado na
// contabilidade dele. O texto descritivo vai inteiro no Complemento, como no layout
// do Contmatic. Se algum dia quiser outro código, é esta constante.
export const HISTORICO_PADRAO = '9996'

// O dia 1º passa para o dia 2 do MESMO mês.
//
// Motivo: lançamento em 01/01 é feriado e não tem movimento bancário real — é data de
// competência. O Alberto autorizou mover todos os lançamentos do dia 01 para o dia 02.
export function ajustarPrimeiroDia(iso: string | null): string | null {
  if (!iso) return iso
  const partes = iso.split('-')
  if (partes.length !== 3) return iso
  if (partes[2] !== '01') return iso
  return `${partes[0]}-${partes[1]}-02`
}

export interface OpcoesIntegracao {
  // O FISCAL já tratou os impostos. Na integração contábil sai UMA linha por
  // documento — a nota, com o valor cheio. Ligando isto, o sistema volta a gerar
  // as linhas de tributo (só use se o arquivo fiscal vier sem os impostos).
  gerarTributos?: boolean
  // Move os lançamentos do dia 1º para o dia 2 (autorizado pelo Alberto).
  ajustarPrimeiroDia?: boolean
}

export function montarLancamentos(
  documentos: DocumentoFiscal[],
  regras: Record<string, RegraCfop>,
  opcoes: OpcoesIntegracao = {},
): { lancamentos: LancamentoContabil[]; semRegra: Map<string, number> } {
  const lancamentos: LancamentoContabil[] = []
  const semRegra = new Map<string, number>()
  // Padrão: NÃO gera tributos (já vieram do fiscal) e ajusta o dia 1º para o dia 2.
  const gerarTributos = opcoes.gerarTributos ?? false
  const moverDia1 = opcoes.ajustarPrimeiroDia ?? true

  for (const d of documentos) {
    const cfop = d.cfop ?? ''
    const regra = regras[cfop]
    // Dia 1º → dia 2 do mesmo mês, quando autorizado.
    const dataDoc = moverDia1 ? ajustarPrimeiroDia(d.data) : d.data

    // CASO IMPORTANTE: o arquivo JÁ VEM PRONTO do Phoenix, com Débito, Crédito,
    // Histórico e Complemento preenchidos. Nesse caso não há regra de CFOP a
    // aplicar — a conta já está no arquivo. Antes isso era descartado e só a data
    // e o valor sobreviviam.
    if (d.debito && d.credito) {
      // HISTÓRICO FIXO: no arquivo do Alberto a coluna "Histórico Padrão" vem em
      // branco, e ele definiu que o histórico é SEMPRE 9996. O texto descritivo
      // vai inteiro no Complemento, como no leiaute do Contmatic.
      lancamentos.push({
        data: dataDoc,
        debito: d.debito,
        credito: d.credito,
        valor: d.valor,
        historico: HISTORICO_PADRAO,
        complemento: d.complemento ?? '',
        documento: d.numero,
        cfop: d.cfop,
        linhaFiscal: d.linha,
      })
      continue
    }

    if (!regra || !regra.debito || !regra.credito) {
      semRegra.set(cfop || '(sem CFOP)', (semRegra.get(cfop || '(sem CFOP)') ?? 0) + 1)
      lancamentos.push({
        data: dataDoc,
        debito: regra?.debito ?? '',
        credito: regra?.credito ?? '',
        valor: d.valor,
        historico: regra?.historico ?? '',
        complemento: [
          d.numero ? `NF ${d.numero}` : '',
          d.participante ?? '',
          cfop ? `CFOP ${cfop}` : '',
        ]
          .filter(Boolean)
          .join(' - '),
        documento: d.numero,
        cfop: d.cfop,
        linhaFiscal: d.linha,
        problema: regra
          ? 'Regra de CFOP incompleta (falta débito ou crédito)'
          : `CFOP ${cfop || '(vazio)'} sem conta ligada`,
      })
      continue
    }

    // Texto de referência do documento, no padrão do arquivo do Alberto:
    //   "<descrição> - NFe Nro 404395 de POSTO RIO NEGRO LTDA no mes 01/2026"
    const especieDoc = d.especie?.toLowerCase().includes('servi')
      ? 'NFS'
      : d.especie?.toLowerCase().includes('conhec')
        ? 'CTe'
        : 'NFe'
    const mesAno = d.data ? `${d.data.slice(5, 7)}/${d.data.slice(0, 4)}` : ''
    const referencia = [
      d.numero ? `${especieDoc} Nro ${d.numero}` : '',
      d.participante ? `de ${d.participante}` : '',
      mesAno ? `no mes ${mesAno}` : '',
    ]
      .filter(Boolean)
      .join(' ')

    const descricao =
      regra.historico || CFOP_CONHECIDOS[cfop] || regra.descricao || 'Lançamento fiscal'
    const complemento = `${descricao} - ${referencia}`

    // UMA LINHA POR DOCUMENTO — é o padrão da integração contábil, porque os
    // impostos já foram tratados no fiscal (PIS 1,65%, COFINS 7,60% etc.). Gerar
    // imposto aqui de novo duplicaria o lançamento.
    lancamentos.push({
      data: dataDoc,
      debito: regra.debito,
      credito: regra.credito,
      valor: d.valor,
      // Histórico SEMPRE fixo em 9996 (definição do Alberto); a descrição vai no
      // Complemento, que é o que aparece na contabilidade.
      historico: HISTORICO_PADRAO,
      complemento,
      documento: d.numero,
      cfop: d.cfop,
      linhaFiscal: d.linha,
    })

    // Só gera linha de tributo se for pedido explicitamente (arquivo fiscal que
    // veio sem os impostos destacados).
    if (!gerarTributos) continue
    for (const t of regra.tributos ?? []) {
      if (!t.aliquota || t.aliquota <= 0) continue
      if (!t.debito || !t.credito) continue
      const valorTributo = Number(((d.valor * t.aliquota) / 100).toFixed(2))
      if (valorTributo === 0) continue
      const titulo =
        t.tributo === 'PIS'
          ? 'PIS Sobre Compras'
          : t.tributo === 'COFINS'
            ? 'COFINS Sobre Compras'
            : t.tributo === 'ICMS'
              ? 'ICMS Sobre Compras'
              : t.tributo === 'IPI'
                ? 'IPI Sobre Compras'
                : 'ISS Sobre Serviços'
      lancamentos.push({
        data: dataDoc,
        debito: t.debito,
        credito: t.credito,
        valor: valorTributo,
        historico: titulo,
        complemento: `${titulo} ${descricao} -${referencia}`,
        documento: d.numero,
        cfop: d.cfop,
        linhaFiscal: d.linha,
        tributo: t.tributo,
      })
    }
  }

  return { lancamentos, semRegra }
}

// Colunas EXATAS do padrão que o Alberto usa na importação (conferido na imagem
// do layout real): a ordem é Lançamento · Data · Débito · Crédito · Valor ·
// Histórico Padrão · Complemento.
//
//   • "Lançamento" é o número sequencial do lançamento (1, 2, 3…) — primeira coluna.
//   • Os títulos são "Débito" e "Crédito" (curtos), não "Conta Debito".
//   • "Histórico Padrão" com acento e "Padrão".
//   • As três últimas colunas (CCDB, CCCR, CNPJ) são opcionais: só entram quando
//     ligadas, porque no arquivo de referência elas vêm vazias.
const COLUNAS_PHOENIX = [
  'Lançamento',
  'Data',
  'Débito',
  'Crédito',
  'Valor',
  'Histórico Padrão',
  'Complemento',
]

const COLUNAS_EXTRAS = ['CCDB', 'CCCR', 'CNPJ']

function dataBR(iso: string | null): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

// Gera o XLSX no leiaute do Phoenix (é o formato que ele importa direto).
export interface OpcoesPhoenix {
  // Inclui as colunas CCDB, CCCR e CNPJ ao final, quando o importador as exige.
  incluirExtras?: boolean
}

export function gerarXlsxPhoenix(
  lancamentos: LancamentoContabil[],
  opcoes: OpcoesPhoenix = {},
): Blob {
  const incluirExtras = opcoes.incluirExtras ?? false
  const cabecalho = incluirExtras ? [...COLUNAS_PHOENIX, ...COLUNAS_EXTRAS] : COLUNAS_PHOENIX

  const aoa: unknown[][] = [
    cabecalho,
    ...lancamentos.map((l, i) => {
      const base: unknown[] = [
        i + 1, // Lançamento: número sequencial
        dataBR(l.data), // Data: TEXTO dd/mm/aaaa
        l.debito, // Débito: conta reduzida
        l.credito, // Crédito: conta reduzida
        Number(l.valor.toFixed(2)), // Valor: número
        l.historico, // Histórico Padrão
        l.complemento, // Complemento
      ]
      if (incluirExtras) base.push('', '', '') // CCDB, CCCR, CNPJ vazios
      return base
    }),
  ]

  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = [
    { wch: 11 },
    { wch: 11 },
    { wch: 9 },
    { wch: 9 },
    { wch: 15 },
    { wch: 42 },
    { wch: 62 },
    ...(incluirExtras ? [{ wch: 8 }, { wch: 8 }, { wch: 20 }] : []),
  ]
  // Valor como número formatado; data como texto, para não virar serial
  for (let r = 2; r <= aoa.length; r++) {
    const v = ws[`E${r}`]
    if (v) {
      v.t = 'n'
      v.z = '#,##0.00'
    }
    const d = ws[`B${r}`]
    if (d) {
      d.t = 's'
      d.z = '@'
    }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Lancamentos')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

// Gera o TXT delimitado por "|" (alternativa que alguns escritórios usam).
export function gerarTxtPhoenix(lancamentos: LancamentoContabil[]): string {
  const linhas = lancamentos.map((l) =>
    [
      dataBR(l.data),
      l.debito,
      l.credito,
      l.valor.toFixed(2).replace('.', ','),
      l.historico.replace(/\|/g, ' '),
      l.complemento.replace(/\|/g, ' '),
    ].join('|'),
  )
  return linhas.join('\r\n')
}
