// Componentes de padrão visual — usados por TODAS as telas.
//
// Antes cada tela desenhava seu próprio cabeçalho, com tamanhos e espaços
// diferentes. Aqui existe um só padrão: título, subtítulo, ícone, ações e o
// "chip" da empresa. Mudar o visual do sistema passa a ser mudar este arquivo.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, type LucideIcon } from 'lucide-react'
import { corEmpresa, corTipo, etiqueta } from '@/lib/tema'

interface CabecalhoProps {
  titulo: string
  descricao?: string
  icone?: LucideIcon
  voltarPara?: string
  acoes?: ReactNode
  // Barra colorida à esquerda, para identificar a tela de relance.
  cor?:
    | 'indigo'
    | 'esmeralda'
    | 'ambar'
    | 'azul'
    | 'violeta'
    | 'verde'
    | 'rosa'
    | 'laranja'
    | 'cinza'
}

const BARRA: Record<string, string> = {
  indigo: 'bg-indigo-500',
  esmeralda: 'bg-emerald-500',
  ambar: 'bg-amber-500',
  azul: 'bg-sky-500',
  violeta: 'bg-violet-500',
  verde: 'bg-green-500',
  rosa: 'bg-rose-500',
  laranja: 'bg-orange-500',
  cinza: 'bg-slate-400',
}

export function Cabecalho({
  titulo,
  descricao,
  icone: Icone,
  voltarPara,
  acoes,
  cor = 'indigo',
}: CabecalhoProps) {
  return (
    // CABEÇALHO COMPACTO: faixa fina em vez de bloco alto.
    // Antes: mb-3 + pb-2 + h-8 de barra + text-lg + mt-0.5 na descrição ≈ 60px.
    // Agora ≈ 38px, devolvendo ~22px no topo de TODAS as telas.
    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 pb-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className={`h-5 w-[3px] shrink-0 rounded-full ${BARRA[cor]}`} />
        <div className="min-w-0">
          {voltarPara && (
            <Link
              to={voltarPara}
              className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-2.5 w-2.5" /> Voltar
            </Link>
          )}
          <h1 className="flex items-center gap-1 text-[14px] font-bold leading-tight tracking-tight text-slate-900">
            {Icone && <Icone className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
            <span className="truncate">{titulo}</span>
          </h1>
          {descricao && (
            <p className="truncate text-[10.5px] leading-tight text-slate-600">{descricao}</p>
          )}
        </div>
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-1">{acoes}</div>}
    </div>
  )
}

// Chip da empresa, com a cor fixa daquela empresa em todo o sistema.
export function ChipEmpresa({ emp }: { emp: string | null | undefined }) {
  if (!emp || String(emp).trim() === '') {
    return <span className="text-[10px] text-slate-400">—</span>
  }
  const c = corEmpresa(emp)
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1 py-0 text-[10px] font-semibold ${etiqueta(c)}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${c.solida}`} />
      {String(emp).toUpperCase()}
    </span>
  )
}

// Chip do tipo (ENTRADA / SAÍDA), também com cor fixa.
export function ChipTipo({ tipo }: { tipo: string | null | undefined }) {
  if (!tipo || String(tipo).trim() === '') {
    return <span className="text-[10px] text-slate-400">—</span>
  }
  const c = corTipo(tipo)
  const t = String(tipo).trim().toUpperCase()
  return (
    <span className={`rounded border px-1 py-0 text-[10px] font-semibold ${etiqueta(c)}`}>
      {t === 'SAIDA' ? 'SAÍDA' : t}
    </span>
  )
}

// Cartão padrão do sistema: borda, sombra discreta e cabeçalho opcional.
export function Painel({
  titulo,
  icone: Icone,
  acoes,
  children,
  className = '',
}: {
  titulo?: string
  icone?: LucideIcon
  acoes?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`card panel overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {titulo && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
          <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
            {Icone && <Icone className="h-3.5 w-3.5" />}
            {titulo}
          </h2>
          {acoes && <div className="flex items-center gap-1.5">{acoes}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

// Indicador numérico grande, com a cor semântica.
export function Indicador({
  rotulo,
  valor,
  cor = 'cinza',
  detalhe,
}: {
  rotulo: string
  valor: string | number
  cor?:
    | 'indigo'
    | 'esmeralda'
    | 'ambar'
    | 'azul'
    | 'violeta'
    | 'verde'
    | 'rosa'
    | 'laranja'
    | 'cinza'
  detalhe?: string
}) {
  const barras: Record<string, string> = BARRA
  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white px-2.5 py-2 shadow-sm">
      <span className={`absolute inset-y-0 left-0 w-1 ${barras[cor]}`} />
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{rotulo}</p>
      <p className="text-xl font-bold leading-tight text-slate-900">{valor}</p>
      {detalhe && <p className="text-[10px] text-slate-500">{detalhe}</p>}
    </div>
  )
}
