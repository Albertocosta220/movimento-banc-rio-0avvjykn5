/* Layout com menu lateral: todas as telas ficam consolidadas numa barra à esquerda.
   - O menu acompanha a tela atual (item destacado) e mostra o contador de pendentes.
   - Em tela pequena vira uma faixa horizontal no topo, para não roubar a largura
     dos campos, que é o que o Alberto precisa ver. */
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMemo } from 'react'
import { useApp, resumoTratamento } from '@/lib/engine'
import {
  CheckCheck,
  Database,
  Download,
  FileText,
  HelpCircle,
  History,
  LayoutGrid,
  ListChecks,
  Upload,
} from 'lucide-react'

interface Item {
  para: string
  rotulo: string
  icone: typeof Upload
  fim?: boolean
}

const ITENS: Item[] = [
  { para: '/', rotulo: 'Importar', icone: Upload, fim: true },
  // Duas formas de tratar a mesma fila: em tabela (formato da planilha) ou em
  // cartões (linha inteira, com as referências à vista).
  { para: '/pendentes', rotulo: 'Pendentes (tabela)', icone: ListChecks },
  { para: '/cartoes', rotulo: 'Pendentes (cartões)', icone: LayoutGrid },
  { para: '/lancamento', rotulo: 'Lançamento', icone: FileText },
  { para: '/lancamentos', rotulo: 'Lançamentos', icone: Database },
  { para: '/exportar', rotulo: 'Exportar', icone: Download },
  { para: '/revisao', rotulo: 'Revisão', icone: CheckCheck },
  { para: '/historico', rotulo: 'Histórico', icone: History },
]

export default function Layout() {
  const { estado, decisoes, liberados } = useApp()
  const local = useLocation()

  const pendentes = useMemo(() => {
    if (!estado) return 0
    return resumoTratamento(estado, decisoes, liberados).pendentes
  }, [estado, decisoes, liberados])

  const aberto = Boolean(estado)

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* Menu lateral (desktop) / faixa superior (mobile) */}
      <aside className="shrink-0 border-b border-slate-200 bg-white lg:w-56 lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-2 px-4 py-3 lg:flex-col lg:items-start lg:py-5">
          <span className="text-sm font-bold tracking-tight text-slate-900">
            Movimento Bancário
          </span>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-4">
          {ITENS.map((item) => {
            const Icone = item.icone
            // O item ativo é o da rota atual; "/" só casa exato.
            const ativo = item.fim
              ? local.pathname === item.para
              : local.pathname.startsWith(item.para)
            const contador = item.para === '/pendentes' ? pendentes : 0
            // Sem planilha importada, só a importação faz sentido.
            const desabilitado = !aberto && !item.fim

            return (
              <NavLink
                key={item.para}
                to={desabilitado ? '#' : item.para}
                onClick={(e) => {
                  if (desabilitado) e.preventDefault()
                }}
                className={[
                  'flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm transition',
                  ativo
                    ? 'bg-slate-900 font-medium text-white'
                    : 'text-slate-700 hover:bg-slate-100',
                  desabilitado ? 'cursor-not-allowed opacity-40' : '',
                ].join(' ')}
              >
                <Icone className="h-4 w-4" />
                <span className="whitespace-nowrap">{item.rotulo}</span>
                {contador > 0 && (
                  <span
                    className={`ml-auto rounded px-1.5 text-[11px] font-semibold ${
                      ativo ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {contador.toLocaleString('pt-BR')}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>

        {!aberto && (
          <p className="hidden px-4 text-xs text-slate-400 lg:block">
            <HelpCircle className="mr-1 inline h-3 w-3" />
            Importe a planilha para liberar as telas.
          </p>
        )}
      </aside>

      {/* Conteúdo */}
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}
