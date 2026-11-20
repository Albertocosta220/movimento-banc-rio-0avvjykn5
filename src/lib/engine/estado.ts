// Estado da sessão: planilha carregada, resultado das rotinas e decisões da revisão.
import type { LinhaBD, CliFor, Resultado, Campo } from './types'

export interface EstadoApp {
  nomeArquivo: string
  bd: LinhaBD[]
  cliFor: CliFor[]
  resultado: Resultado
}

export interface Decisao {
  linha: number
  campo: Campo
  valor: string
}

const CHAVE_ESTADO = 'movimento:estado'
const CHAVE_DECISOES = 'movimento:decisoes'

export function salvarEstado(e: EstadoApp): void {
  try {
    sessionStorage.setItem(CHAVE_ESTADO, JSON.stringify(e))
  } catch {
    // planilha grande demais para o sessionStorage: segue só em memória
  }
}

export function lerEstado(): EstadoApp | null {
  try {
    const raw = sessionStorage.getItem(CHAVE_ESTADO)
    return raw ? (JSON.parse(raw) as EstadoApp) : null
  } catch {
    return null
  }
}

export function lerDecisoes(): Record<string, Decisao> {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE_DECISOES) ?? '{}') as Record<string, Decisao>
  } catch {
    return {}
  }
}

export function salvarDecisoes(d: Record<string, Decisao>): void {
  sessionStorage.setItem(CHAVE_DECISOES, JSON.stringify(d))
}

export function limparSessao(): void {
  sessionStorage.removeItem(CHAVE_ESTADO)
  sessionStorage.removeItem(CHAVE_DECISOES)
}
