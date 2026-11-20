// Rótulos das 33 colunas da BD (A..AG, cabeçalho na linha 31 da planilha).
// Serve para mostrar a linha inteira na tela com o nome de cada campo.
import type { LinhaBD } from './types'

export interface Coluna {
  letra: string
  rotulo: string
  campo: keyof LinhaBD
  largura?: 'curta' | 'longa'
}

export const COLUNAS_BD: Coluna[] = [
  { letra: 'A', rotulo: 'Seq', campo: 'linha' },
  { letra: 'B', rotulo: 'Contas Principal', campo: 'b' },
  { letra: 'C', rotulo: 'Empresa', campo: 'emp' },
  { letra: 'D', rotulo: 'Conc', campo: 'd' },
  { letra: 'E', rotulo: 'Status', campo: 'e' },
  { letra: 'F', rotulo: 'Tipo', campo: 'tipo' },
  { letra: 'G', rotulo: 'Mês', campo: 'g' },
  { letra: 'H', rotulo: 'Data', campo: 'dt' },
  { letra: 'I', rotulo: 'Dia da semana', campo: 'i' },
  { letra: 'J', rotulo: 'Contas bancárias', campo: 'j', largura: 'longa' },
  { letra: 'K', rotulo: 'Conta corrente', campo: 'k' },
  { letra: 'L', rotulo: 'TP Movimentos', campo: 'l' },
  { letra: 'M', rotulo: 'Destino', campo: 'm', largura: 'longa' },
  { letra: 'N', rotulo: 'CNPJ/CPF', campo: 'n' },
  { letra: 'O', rotulo: 'Registro cc', campo: 'o' },
  { letra: 'P', rotulo: 'DOC', campo: 'p' },
  { letra: 'Q', rotulo: 'Complemento (banco)', campo: 'q', largura: 'longa' },
  { letra: 'R', rotulo: 'Plano de contas', campo: 'pc' },
  { letra: 'S', rotulo: 'Histórico (banco)', campo: 's', largura: 'longa' },
  { letra: 'T', rotulo: 'Complemento planilha', campo: 't', largura: 'longa' },
  { letra: 'U', rotulo: 'Pagto/Recto', campo: 'u' },
  { letra: 'V', rotulo: 'Complementar', campo: 'v' },
  { letra: 'W', rotulo: 'Contrato', campo: 'w' },
  { letra: 'X', rotulo: 'FIDC', campo: 'x' },
  { letra: 'Y', rotulo: 'Bx Título', campo: 'y' },
  { letra: 'Z', rotulo: 'Recebimento', campo: 'z' },
  { letra: 'AA', rotulo: 'Pagamentos', campo: 'aa' },
  { letra: 'AB', rotulo: 'Valor fiscal', campo: 'ab' },
  { letra: 'AC', rotulo: 'Conferência', campo: 'ac' },
  { letra: 'AD', rotulo: 'Partida', campo: 'ad' },
  { letra: 'AE', rotulo: 'Contra', campo: 'ae' },
  { letra: 'AF', rotulo: 'Histórico completo', campo: 'af', largura: 'longa' },
  { letra: 'AG', rotulo: 'Origem bancária', campo: 'ag' },
]

export function moeda(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

export function vazio(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
}

// Valor pronto para exibir: moeda nas colunas de valor, data nas datas.
export function exibir(col: Coluna, linha: LinhaBD): string {
  const v = linha[col.campo]
  if (vazio(v)) return '—'
  if (col.campo === 'dt') return dataBR(v as string)
  if (col.campo === 'z' || col.campo === 'aa' || col.campo === 'ab' || col.campo === 'ac')
    return moeda(v as number)
  return String(v)
}
