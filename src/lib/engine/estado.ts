// Estado em memória do app.
//
// Antes o estado ia para o sessionStorage e, com 21.959 lançamentos, estourava a
// cota de ~5 MB: o setItem lançava, o erro era engolido e a navegação perdia tudo
// — a tela voltava vazia. Agora vive em memória, com store mínimo e assinatura.
import { useSyncExternalStore } from 'react'
import type { LinhaBD, CliFor, ContaPlano, Resultado, Campo } from './types'

export interface EstadoApp {
  nomeArquivo: string
  bd: LinhaBD[]
  cliFor: CliFor[]
  planoContas: ContaPlano[]
  resultado: Resultado
  executadoEm: string
}

export interface Decisao {
  linha: number
  campo: Campo
  valor: string
}

type Ouvinte = () => void

let versao = 0
let estado: EstadoApp | null = null
let decisoes: Record<string, Decisao> = {}
const ouvintes = new Set<Ouvinte>()

function notificar(): void {
  versao++
  for (const o of ouvintes) o()
}

function inscrever(o: Ouvinte): () => void {
  ouvintes.add(o)
  return () => {
    ouvintes.delete(o)
  }
}

export function definirEstado(e: EstadoApp | null): void {
  estado = e
  notificar()
}

export function definirDecisao(d: Decisao): void {
  decisoes = { ...decisoes, [`${d.linha}|${d.campo}`]: d }
  notificar()
}

export function removerDecisao(linha: number, campo: Campo): void {
  const proximo = { ...decisoes }
  delete proximo[`${linha}|${campo}`]
  decisoes = proximo
  notificar()
}

export function definirDecisoesEmLote(novas: Decisao[]): void {
  const proximo = { ...decisoes }
  for (const d of novas) proximo[`${d.linha}|${d.campo}`] = d
  decisoes = proximo
  notificar()
}

export function limparTudo(): void {
  estado = null
  decisoes = {}
  notificar()
}

// Hook único: estado + decisões, com re-render a cada alteração.
export function useApp(): { estado: EstadoApp | null; decisoes: Record<string, Decisao> } {
  useSyncExternalStore(
    inscrever,
    () => versao,
    () => 0,
  )
  return { estado, decisoes }
}
