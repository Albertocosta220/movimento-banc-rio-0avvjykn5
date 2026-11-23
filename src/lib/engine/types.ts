// Tipos de dados do Movimento Bancário.
// A linha da BD reflete as 33 colunas da planilha (A..AG); os nomes curtos vêm
// do protótipo (l, m, n, o, t, pc) e os demais são legíveis para a tela.

export type Campo = 'TP Movimentos' | 'Destino' | 'CNPJ/CPF' | 'Registro cc'

export const CAMPOS: Campo[] = ['TP Movimentos', 'Destino', 'CNPJ/CPF', 'Registro cc']

// Campos que precisam estar preenchidos para o lançamento fechar.
//
// REGRA DO ALBERTO (23/11), reafirmada com a imagem da tela de pendentes:
//
//   "quando não é contas a pagar e nem receber, estes campos podem ficar em branco"
//
// Então:
//   • DESTINO e CNPJ/CPF → OPCIONAIS. Só fazem sentido em documento de cliente ou
//     fornecedor (conta a pagar / a receber). Num desconto de duplicata, numa tarifa,
//     num consórcio, não existe fornecedor — e o sistema não deve cobrar.
//   • REGISTRO CC (a conta contábil) → OBRIGATÓRIO SEMPRE. Sem a conta não há
//     lançamento: é ela que classifica o fato na contabilidade. Não é "campo de
//     cadastro", é o próprio razão.
//   • TP MOVIMENTOS → OBRIGATÓRIO, porque define a natureza do lançamento e vem
//     deduzido em 98% das linhas; quando falta, é sinal de que o complemento é
//     ambíguo e vale a conferência.
//
// Por que destravar Destino e CNPJ resolve o problema da tela dele: os 385 pendentes
// que ele viu eram quase todos de "Desconto de Duplicatas" e "Demais saídas", com
// Destino e CNPJ "a escolher". Com a regra correta, essas linhas deixam de ser
// pendência assim que tiverem o Registro cc.
export const CAMPOS_OBRIGATORIOS: Campo[] = ['TP Movimentos', 'Registro cc']

// Exibidos e preenchíveis, porém opcionais — podem ficar em branco.
export const OPCIONAIS: Campo[] = ['Destino', 'CNPJ/CPF']

// coluna da planilha (letra) para exibir na tela
export const COLUNA: Record<Campo, string> = {
  'TP Movimentos': 'L',
  Destino: 'M',
  'CNPJ/CPF': 'N',
  'Registro cc': 'O',
}

export interface LinhaBD {
  linha: number
  seq?: number | string | null
  dt?: string | null
  emp?: string | null
  tipo?: string | null
  t?: string | null // T - Complemento planilha
  pc?: string | null // R - Plano Contas
  l?: string | null // L - TP Movimentos
  m?: string | null // M - Destino
  n?: string | null // N - CNPJ/CPF
  o?: number | string | null // O - Registro cc
  ad?: number | null
  ae?: number | null
  ac?: number | null
  af?: string | null
  s?: string | null // S - Histórico (banco)
  u?: string | null // U - Pagto/Recto
  // --- demais colunas, para exibir o contexto completo da linha ---
  b?: string | null // B - Contas Principal
  d?: string | null // D - Conc
  e?: string | null // E - Status
  g?: string | null // G - Mês
  i?: string | null // I - Dia da semana
  j?: string | null // J - Contas Bancárias
  k?: string | null // K - Conta Corrente
  p?: string | null // P - DOC
  q?: string | null // Q - Complemento (banco)
  s?: string | null // S - Histórico (banco)
  u?: string | null // U - Pagto/Recto
  v?: string | null // V - Complementar
  w?: string | null // W - Contrato
  x?: string | null // X - FIDC
  y?: string | null // Y - Bx Título
  z?: number | null // Z - Recebimento
  aa?: number | null // AA - Pagamentos
  ab?: number | null // AB - Valor Fiscal
  ag?: string | null // AG - Origem bancária
}

export interface CliFor {
  cnpj: string
  nome: string
  cli: number | null
  forn: number | null
}

// Aba "Plano de Contas": B/G = grupo, C = conta, D = descrição, H = reduzida.
export interface ContaPlano {
  reduzida: number | null // H (e B quando numérica)
  conta: string | null // C
  descricao: string | null // D
  grupo: string | null // G
}

export interface Sugestao {
  linha: number
  campo: Campo
  valor: unknown
  status: 'deduzido' | 'conflito'
  via: string
  votos?: number
  certeza?: number
}

export interface Pendencia {
  linha: number
  campo: Campo
  sugestao: unknown
  confianca: 'Alta' | 'Média' | 'Baixa' | ''
  origem: string
  t: string | null
  emp: string | null
  tipo: string | null
  dt?: string | null
}

export interface Resultado {
  rotina1: Sugestao[]
  rotina2: Sugestao[]
  rotina3: Pendencia[]
  resumo: {
    total: number
    deduzidos: number
    conflitos: number
    pendentes: number
    porCampo: Record<Campo, number>
  }
}
