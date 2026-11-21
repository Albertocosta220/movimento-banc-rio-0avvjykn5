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
  // Lançamentos de teste (Seq >= 99.000) deixados fora da importação.
  ignoradosTeste?: number
  // Empresa (apelido) que está carregada: VB, ALENA ou ALL. Um banco, uma empresa
  // por vez — assim balancete, DRE, razão e dashboard ficam separados por empresa.
  apelido?: string
  // Quantos lançamentos ficaram fora por serem de outra empresa.
  ignoradosOutraEmpresa?: number
  // Lote de origem: Financeiro, Fiscal, Folha de Pagamento, Impostos…
  lote?: string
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
// Linhas que o Alberto mandou "gravar como estão": ficam resolvidas mesmo com
// TP/Destino/CNPJ vazios. O Registro cc, porém, é exigido antes de liberar.
let liberados: Record<number, true> = {}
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
  liberados = {}
  notificar()
}

// "Gravar do jeito que está": a linha sai da lista de pendentes mesmo faltando campo.
export function liberarLinha(linha: number): void {
  liberados = { ...liberados, [linha]: true }
  notificar()
}

export function bloquearLinha(linha: number): void {
  const proximo = { ...liberados }
  delete proximo[linha]
  liberados = proximo
  notificar()
}

export function estaLiberada(linha: number): boolean {
  return liberados[linha] === true
}

export function definirlLiberados(novas: Record<number, true>): void {
  liberados = { ...liberados, ...novas }
  notificar()
}

// Hook único: estado + decisões + linhas liberadas.
export function useApp(): {
  estado: EstadoApp | null
  decisoes: Record<string, Decisao>
  liberados: Record<number, true>
} {
  useSyncExternalStore(
    inscrever,
    () => versao,
    () => 0,
  )
  return { estado, decisoes, liberados }
}
