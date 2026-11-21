// LOTES DE LANÇAMENTO
//
// Cada importação pertence a um LOTE — o tipo de origem do lançamento. O Alberto
// definiu que o lote financeiro (o movimento bancário, montado antes) se chama
// "Financeiro", e este novo se chama "Fiscal". Vêm outros: Folha de Pagamento,
// Impostos, Transf. por Antecipação Fornecedores VB, Ativo Imobilizado,
// Parcelamentos, Financiamentos, Empréstimos, Depreciação…
//
// Por que separar por lote: cada origem tem uma natureza diferente. Faturamento vem
// do Fiscal; os pagamentos de salário vêm da Folha; a depreciação não passa por banco
// nenhum. Misturados, o balancete fica certo mas o DRE mente. Separados, dá para
// conferir cada origem e somar só o que faz sentido em cada relatório.
//
// O catálogo é editável: ele cria os lotes conforme as rotinas aparecem.

export interface LoteConfig {
  nome: string
  descricao: string
  // classe Tailwind do selo (cor fixa por lote, para reconhecer de relance)
  selo: string
  // true quando o lote já vem com a escrituração pronta (não precisa ligar contas)
  pronto?: boolean
}

// Catálogo inicial. A ordem é a de uso: os que já existem primeiro.
export const LOTES_PADRAO: LoteConfig[] = [
  {
    nome: 'Financeiro',
    descricao: 'Movimento bancário — extrato das contas, conciliação e contrapartidas',
    selo: 'bg-sky-100 text-sky-800 border-sky-200',
    pronto: true,
  },
  {
    nome: 'Fiscal',
    descricao: 'Escrita fiscal — notas de entrada e saída, faturamento e impostos',
    selo: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  {
    nome: 'Folha de Pagamento',
    descricao: 'Salários, encargos, INSS, FGTS e provisões',
    selo: 'bg-violet-100 text-violet-800 border-violet-200',
  },
  {
    nome: 'Impostos',
    descricao: 'Tributos apurados — ICMS, PIS, COFINS, IRPJ, CSLL, ISS',
    selo: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  {
    nome: 'Transf. por Antecipação Fornecedores VB',
    descricao: 'Adiantamentos a fornecedores da VB, baixados por antecipação',
    selo: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  {
    nome: 'Ativo Imobilizado',
    descricao: 'Bens incorporados ao imobilizado, com vida útil e taxa de depreciação',
    selo: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  {
    nome: 'Parcelamentos',
    descricao: 'Parcelamento de tributos e demais débitos em cotas',
    selo: 'bg-teal-100 text-teal-800 border-teal-200',
  },
  {
    nome: 'Financiamentos',
    descricao: 'Contratos de financiamento — liberação, juros e amortização',
    selo: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    nome: 'Empréstimos',
    descricao: 'Empréstimos obtidos e concedidos, juros e principal',
    selo: 'bg-lime-100 text-lime-800 border-lime-200',
  },
  {
    nome: 'Depreciação',
    descricao: 'Depreciação do imobilizado, mês a mês, por taxa',
    selo: 'bg-slate-100 text-slate-700 border-slate-300',
  },
]

const CHAVE_CATALOGO = 'movimento-lotes-catalogo'
const CHAVE_ATIVO = 'movimento-lote-ativo'

// Catálogo = padrão + os que ele criou. Um lote criado não apaga um padrão.
export function lerCatalogoLotes(): LoteConfig[] {
  let extras: LoteConfig[] = []
  try {
    const bruto = localStorage.getItem(CHAVE_CATALOGO)
    if (bruto) {
      const obj = JSON.parse(bruto) as LoteConfig[]
      if (Array.isArray(obj)) extras = obj
    }
  } catch {
    extras = []
  }
  const nomes = new Set(LOTES_PADRAO.map((l) => l.nome))
  return [...LOTES_PADRAO, ...extras.filter((e) => e && e.nome && !nomes.has(e.nome))]
}

// Cria (ou atualiza) um lote no catálogo. Devolve o catálogo atualizado.
export function gravarLote(lote: LoteConfig): LoteConfig[] {
  const todos = lerCatalogoLotes()
  if (todos.some((l) => l.nome === lote.nome)) return todos
  const extras = lerExtras()
  extras.push(lote)
  try {
    localStorage.setItem(CHAVE_CATALOGO, JSON.stringify(extras))
  } catch {
    /* ignora */
  }
  return lerCatalogoLotes()
}

function lerExtras(): LoteConfig[] {
  try {
    const bruto = localStorage.getItem(CHAVE_CATALOGO)
    if (!bruto) return []
    const obj = JSON.parse(bruto) as LoteConfig[]
    return Array.isArray(obj) ? obj : []
  } catch {
    return []
  }
}

export function removerLoteDoCatalogo(nome: string): LoteConfig[] {
  const extras = lerExtras().filter((l) => l.nome !== nome)
  try {
    localStorage.setItem(CHAVE_CATALOGO, JSON.stringify(extras))
  } catch {
    /* ignora */
  }
  return lerCatalogoLotes()
}

// Lote escolhido na tela (fica guardado entre sessões).
export function lerLoteAtivo(): string {
  try {
    return localStorage.getItem(CHAVE_ATIVO) || 'Fiscal'
  } catch {
    return 'Fiscal'
  }
}

export function gravarLoteAtivo(nome: string): void {
  try {
    localStorage.setItem(CHAVE_ATIVO, nome)
  } catch {
    /* ignora */
  }
}

// Selo de um lote; lote criado pelo usuário ganha um cinza neutro.
export function seloDeLote(nome: string): string {
  const achado = lerCatalogoLotes().find((l) => l.nome === nome)
  return achado?.selo ?? 'bg-slate-100 text-slate-700 border-slate-300'
}

// Nome curto para caber em coluna de tabela.
export function loteCurto(nome: string): string {
  if (nome === 'Transf. por Antecipação Fornecedores VB') return 'Transf. Antec. VB'
  if (nome === 'Folha de Pagamento') return 'Folha'
  if (nome === 'Ativo Imobilizado') return 'Imobilizado'
  return nome
}

// LOTE A PARTIR DO NOME DO ARQUIVO.
//
// Mesma ideia do apelido: o nome já diz de que origem é o lote. O arquivo
// "VBMETAIS_2026_Deprecia_o.Lctos.xlsx" é Depreciação; o "VBMETAIS_2026_Lctos.xlsx"
// é Fiscal (contas fiscais).
//
// POR QUE ISSO É CRÍTICO: o lote separa as origens. Se a depreciação for gravada no
// lote Fiscal por engano, a conferência vai comparar 420 documentos contra os 13.853
// do Fiscal e concluir que 13.853 foram REMOVIDOS — e removidos são apagados de
// verdade. Este detector existe para evitar esse acidente.
export function loteDoNomeArquivo(nomeArquivo: string): string | null {
  const chave = String(nomeArquivo ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

  // Ordem importa: o mais específico primeiro.
  const FORMAS: Array<{ lote: string; padroes: string[] }> = [
    { lote: 'Depreciação', padroes: ['DEPRECIACAO', 'DEPRECIA'] },
    { lote: 'Folha de Pagamento', padroes: ['FOLHA', 'PAGAMENTO', 'SALARIO'] },
    { lote: 'Ativo Imobilizado', padroes: ['IMOBILIZADO', 'ATIVOFIXO'] },
    { lote: 'Parcelamentos', padroes: ['PARCELAMENTO'] },
    { lote: 'Financiamentos', padroes: ['FINANCIAMENTO'] },
    { lote: 'Empréstimos', padroes: ['EMPRESTIMO'] },
    { lote: 'Impostos', padroes: ['IMPOSTO', 'TRIBUTO'] },
    { lote: 'Transf. por Antecipação Fornecedores VB', padroes: ['ANTECIPACAO', 'ADIANTAMENTO'] },
    { lote: 'Fiscal', padroes: ['FISCAL', 'NOTA', 'NFE', 'LCTOS'] },
  ]

  for (const { lote, padroes } of FORMAS) {
    for (const p of padroes) {
      if (chave.includes(p)) return lote
    }
  }
  return null
}

// Nome de arquivo: apelido na frente, lote no meio.
// Ex.: VB_Fiscal_lancamentos-phoenix.xlsx
export function nomeComLote(apelido: string | null, lote: string | null, nome: string): string {
  const partes: string[] = []
  if (apelido) {
    partes.push(
      String(apelido)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    )
  }
  if (lote) {
    partes.push(
      String(lote)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    )
  }
  return partes.length > 0 ? `${partes.join('_')}_${nome}` : nome
}
