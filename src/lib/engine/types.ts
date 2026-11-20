// Tipos de dados do Movimento Bancário.
// A linha da BD reflete as colunas da planilha; os nomes curtos vêm do protótipo.

export type Campo = 'TP Movimentos' | 'Destino' | 'CNPJ/CPF' | 'Registro cc'

export const CAMPOS: Campo[] = ['TP Movimentos', 'Destino', 'CNPJ/CPF', 'Registro cc']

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
}

export interface CliFor {
  cnpj: string
  nome: string
  cli: number | null
  forn: number | null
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
