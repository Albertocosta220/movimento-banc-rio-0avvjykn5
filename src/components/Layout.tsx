/* Layout com menu lateral — todas as telas consolidadas à esquerda, com o tema
   visual do sistema: cada item tem sua cor, o item ativo fica destacado e o
   contador de pendentes usa a cor de alerta. Em tela pequena vira faixa no topo. */
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMemo } from 'react'
import { useApp, resumoTratamento } from '@/lib/engine'
import {
  BarChart3,
  Calculator,
  CheckCheck,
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
  // cor do item quando ativo (mesma paleta do sistema)
  cor: 'indigo' | 'esmeralda' | 'ambar' | 'azul' | 'violeta' | 'verde' | 'cinza'
}

const ATIVO: Record<string, string> = {
  indigo: 'bg-indigo-600 text-white shadow-sm',
  esmeralda: 'bg-emerald-600 text-white shadow-sm',
  ambar: 'bg-amber-500 text-amber-950 shadow-sm',
  azul: 'bg-sky-600 text-white shadow-sm',
  violeta: 'bg-violet-600 text-white shadow-sm',
  verde: 'bg-green-600 text-white shadow-sm',
  cinza: 'bg-slate-700 text-white shadow-sm',
}

const ITENS: Item[] = [
  { para: '/', rotulo: 'Importar', icone: Upload, fim: true, cor: 'cinza' },
  { para: '/dashboard', rotulo: 'Dashboard', icone: BarChart3, cor: 'indigo' },
  { para: '/balancete', rotulo: 'Balancete e DRE', icone: Calculator, cor: 'verde' },
  { para: '/pendentes', rotulo: 'Pendentes (tabela)', icone: ListChecks, cor: 'ambar' },
  { para: '/cartoes', rotulo: 'Pendentes (cartões)', icone: LayoutGrid, cor: 'ambar' },
  { para: '/lancamento', rotulo: 'Lançamento', icone: FileText, cor: 'indigo' },
  { para: '/exportar', rotulo: 'Exportar', icone: Download, cor: 'azul' },
  { para: '/revisao', rotulo: 'Revisão', icone: CheckCheck, cor: 'violeta' },
  { para: '/historico', rotulo: 'Histórico', icone: History, cor: 'verde' },
]

export default function Layout() {
  const { estado, decisoes, liberados } = useApp()
  const local = useLocation()

  const resumo = useMemo(() => {
    if (!estado) return null
    return resumoTratamento(estado, decisoes, liberados)
  }, [estado, decisoes, liberados])

  const pendentes = resumo?.pendentes ?? 0
  const aberto = Boolean(estado)

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 lg:flex-row">
      <aside className="shrink-0 border-b border-slate-200 bg-white lg:w-56 lg:border-b-0 lg:border-r">
        {/* Identidade do sistema */}
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 lg:flex-col lg:items-start lg:py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-[11px] font-bold text-white">
              MB
            </span>
            <div>
              <p className="text-[13px] font-bold leading-tight tracking-tight text-slate-900">
                Movimento Bancário
              </p>
              <p className="text-[10px] leading-tight text-slate-500">
                {aberto ? 'planilha carregada' : 'sem planilha'}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:overflow-visible lg:px-2">
          {ITENS.map((item) => {
            const Icone = item.icone
            const ativo = item.fim
              ? local.pathname === item.para
              : local.pathname.startsWith(item.para) &&
                // "/lancamento" não deve acender com "/lancamentos"
                (item.para !== '/lancamento' || local.pathname === '/lancamento')
            const contador = item.para === '/pendentes' ? pendentes : 0
            const desabilitado = !aberto && !item.fim

            return (
              <NavLink
                key={item.para}
                to={desabilitado ? '#' : item.para}
                onClick={(e) => {
                  if (desabilitado) e.preventDefault()
                }}
                className={[
                  'flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition',
                  ativo
                    ? ATIVO[item.cor]
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                  desabilitado ? 'cursor-not-allowed opacity-40' : '',
                ].join(' ')}
              >
                <Icone className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{item.rotulo}</span>
                {contador > 0 && (
                  <span
                    className={`ml-auto rounded px-1.5 text-[10px] font-bold ${
                      ativo ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {contador.toLocaleString('pt-BR')}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Rodapé do menu: situação rápida do banco */}
        {aberto && resumo && (
          <div className="hidden border-t border-slate-200 px-3 py-2 lg:block">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Situação
            </p>
            <ul className="mt-1 space-y-0.5 text-[11px]">
              <li className="flex justify-between text-slate-600">
                <span>Lançamentos</span>
                <span className="font-mono font-semibold text-slate-800">
                  {resumo.total.toLocaleString('pt-BR')}
                </span>
              </li>
              <li className="flex justify-between text-emerald-700">
                <span>Completos</span>
                <span className="font-mono font-semibold">
                  {resumo.resolvidas.toLocaleString('pt-BR')}
                </span>
              </li>
              <li className="flex justify-between text-amber-700">
                <span>Pendentes</span>
                <span className="font-mono font-semibold">
                  {resumo.pendentes.toLocaleString('pt-BR')}
                </span>
              </li>
              {resumo.liberadas > 0 && (
                <li className="flex justify-between text-indigo-700">
                  <span>Gravados</span>
                  <span className="font-mono font-semibold">
                    {resumo.liberadas.toLocaleString('pt-BR')}
                  </span>
                </li>
              )}
            </ul>
          </div>
        )}

        {!aberto && (
          <p className="hidden px-3 pb-3 text-[10px] leading-snug text-slate-400 lg:block">
            <HelpCircle className="mr-1 inline h-3 w-3" />
            Importe a planilha para liberar as telas.
          </p>
        )}
      </aside>

      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}
