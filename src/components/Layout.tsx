/* Layout com menu lateral — telas AGRUPADAS POR TIPO, como o Alberto pediu:
     MOVIMENTO   (importar, pendentes, lançamento, revisão)
     CONTÁBIL    (balancete, DRE, razão)
     ANÁLISE     (dashboard)
     SAÍDA       (exportar, histórico)
   Cada grupo tem título próprio; cada item, sua cor. Em tela pequena o menu vira
   faixa no topo, para não roubar largura dos campos. */
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useMemo } from 'react'
import { useApp, resumoTratamento } from '@/lib/engine'
import SeletorTema from '@/components/SeletorTema'
import MarcaAfc from '@/components/MarcaAfc'
import CarregarEstado from '@/components/CarregarEstado'
import { PeriodoRazaoHost, BarraSelecao } from '@/components/ContaLink'
import { SystemThemeManager } from '@/lib/themeManager'
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Calculator,
  CheckCheck,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  HelpCircle,
  History,
  Landmark,
  LayoutGrid,
  Layers,
  ListChecks,
  ListTree,
  Table2,
  Upload,
  Wallet,
  Wrench,
} from 'lucide-react'

type Cor =
  | 'indigo'
  | 'esmeralda'
  | 'ambar'
  | 'azul'
  | 'violeta'
  | 'verde'
  | 'cinza'
  | 'rosa'
  | 'laranja'

interface Item {
  para: string
  rotulo: string
  icone: typeof Upload
  fim?: boolean
  cor: Cor
}

interface Grupo {
  titulo: string
  itens: Item[]
}

// Todos os itens ativos usam o MESMO acento — é o que dá unidade ao sistema. A cor
// vem da SKIN (variável --sk-acento-texto), não de um laranja fixo: assim trocar de
// skin muda o menu inteiro de uma vez, sem tocar nesta tabela.
const ATIVO: Record<Cor, string> = {
  indigo: 'orbe-nav-ativo sk-texto font-medium',
  esmeralda: 'orbe-nav-ativo sk-texto font-medium',
  ambar: 'orbe-nav-ativo sk-texto font-medium',
  azul: 'orbe-nav-ativo sk-texto font-medium',
  violeta: 'orbe-nav-ativo sk-texto font-medium',
  verde: 'orbe-nav-ativo sk-texto font-medium',
  cinza: 'orbe-nav-ativo sk-texto font-medium',
  rosa: 'orbe-nav-ativo sk-texto font-medium',
  laranja: 'orbe-nav-ativo sk-texto font-medium',
}

const GRUPOS: Grupo[] = [
  {
    titulo: 'Movimento',
    itens: [
      { para: '/importar', rotulo: 'Importar', icone: Upload, cor: 'cinza' },
      { para: '/pendentes', rotulo: 'Pendentes (tabela)', icone: ListChecks, cor: 'ambar' },
      { para: '/cartoes', rotulo: 'Pendentes (cartões)', icone: LayoutGrid, cor: 'ambar' },
      { para: '/lancamento', rotulo: 'Lançamento', icone: FileText, cor: 'indigo' },
      { para: '/revisao', rotulo: 'Revisão', icone: CheckCheck, cor: 'violeta' },
      {
        para: '/alteracoes',
        rotulo: 'Alterados na importação',
        icone: ArrowLeftRight,
        cor: 'ambar',
      },
    ],
  },
  {
    titulo: 'Contábil',
    itens: [
      {
        para: '/origem-movimentacao',
        rotulo: 'Origem de Movimentação',
        icone: Layers,
        cor: 'laranja',
      },
      { para: '/plano-contas', rotulo: 'Plano de Contas', icone: ListTree, cor: 'azul' },
      { para: '/saldo-inicial', rotulo: 'Saldo Inicial', icone: Wallet, cor: 'laranja' },
      { para: '/ajustes', rotulo: 'Ajustes Pendentes', icone: Wrench, cor: 'ambar' },
      { para: '/balancete', rotulo: 'Balancete', icone: FileSpreadsheet, cor: 'verde' },
      { para: '/balanco', rotulo: 'Balanço Patrimonial', icone: Landmark, cor: 'indigo' },
      { para: '/dre', rotulo: 'DRE', icone: Calculator, cor: 'esmeralda' },
      { para: '/razao', rotulo: 'Razão Contábil', icone: BookOpen, cor: 'azul' },
    ],
  },
  {
    titulo: 'Análise',
    itens: [{ para: '/dashboard', rotulo: 'Dashboard', icone: BarChart3, cor: 'indigo' }],
  },
  {
    titulo: 'Saída',
    itens: [
      { para: '/escrita-fiscal', rotulo: 'Escrita Fiscal', icone: FileUp, cor: 'laranja' },
      { para: '/exportar', rotulo: 'Exportar', icone: Download, cor: 'azul' },
      {
        para: '/exportar-recortes',
        rotulo: 'Exportar por origem · data · conta',
        icone: Table2,
        cor: 'azul',
      },
      {
        para: '/contmatic',
        rotulo: 'Contmatic Phoenix',
        icone: FileCode2,
        cor: 'verde',
      },
      { para: '/historico', rotulo: 'Histórico', icone: History, cor: 'verde' },
    ],
  },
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

  // REAPLICA OS AJUSTES DO TEMA A CADA TROCA DE TELA.
  //
  // O React reescreve os nós de tabela ao navegar, e com eles iriam embora as classes
  // que o gerenciador adiciona (alinhamento de valor, estilo de botão). Este efeito
  // roda de novo a cada mudança de rota, então o resultado se mantém em TODAS as
  // telas e abas — que é o que o Alberto pediu.
  useEffect(() => {
    const t = window.setTimeout(() => SystemThemeManager.reaplicar(), 120)
    return () => window.clearTimeout(t)
  }, [local.pathname])

  // Na RAIZ, sem planilha carregada, a tela de abertura ocupa tudo: ela tem o
  // próprio layout (sidebar e cabeçalho). Sem isto apareceriam dois menus lado a
  // lado. Nas demais rotas o menu continua, porque a Escrita Fiscal funciona sem
  // a planilha do movimento bancário.
  if (!aberto && local.pathname === '/') {
    return (
      <div className="min-h-screen">
        <Outlet />
      </div>
    )
  }

  return (
    <div className="tema-orbe flex min-h-screen flex-col lg:flex-row">
      {/* CARREGA O ESTADO DA CONTA EM QUALQUER TELA.
          Pedido: "pule esta tela e vá direto no sistema" — sem isto, quem entrava e ia
          direto para Pendentes/Razão/Exportar via "a planilha não está carregada", mesmo
          com tudo gravado na conta. A tela de importar deixa de ser pedágio. */}
      <CarregarEstado />
      {/* SIDEBAR: recebe .sidebar (exigido pelo tema) além das classes da tela. */}
      {/* LARGURA DO MENU: min 208px, crescendo até o rótulo mais longo.
          Antes era `w-52` fixo e o texto vazava por cima do conteúdo. A regra agora
          está em src/menu-lateral.css, que também impede o vazamento. */}
      <aside className="sidebar order-first shrink-0 border-b lg:border-b-0 lg:border-r">
        {/* Identidade */}
        <div className="flex items-center gap-2 border-b px-2 py-1.5">
          <span className="orbe-acento flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white">
            MB
          </span>
          <div className="min-w-0">
            {/* SEM truncate: aqui o texto pode quebrar em duas linhas, mas não pode
                sair cortado com "…" — era o que aparecia na imagem. */}
            <p className="marca-titulo font-semibold tracking-tight text-white">
              Movimento Bancário
            </p>
            <p className="marca-sub text-slate-500">
              {aberto ? 'planilha carregada' : 'sem planilha'}
            </p>
          </div>
        </div>

        {/* Grupos de menu */}
        <nav className="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:gap-0 lg:overflow-visible">
          {GRUPOS.map((g) => (
            <div key={g.titulo} className="lg:mb-1.5">
              {/* TÍTULO DE GRUPO: .section-title é o gancho que os três temas usam
  para dar o estilo (tamanho, caixa alta, espaçamento e cor apagada). */}
              <p className="section-title hidden px-2.5 pb-1 pt-2 text-[8.5px] font-bold uppercase tracking-[0.12em] lg:block">
                {g.titulo}
              </p>
              <div className="flex gap-1 lg:flex-col">
                {g.itens.map((item) => {
                  const Icone = item.icone
                  const ativo = item.fim
                    ? local.pathname === item.para
                    : local.pathname === item.para
                  const contador = item.para === '/pendentes' ? pendentes : 0
                  const desabilitado = !aberto && !item.fim

                  return (
                    // Usamos <Link>, e NÃO <NavLink>, de propósito.
                    //
                    // O NavLink do React Router adiciona a classe "active" sozinho
                    // quando o endereço casa com a rota atual. Nos itens desabilitados
                    // o endereço é "#", que resolve para a rota atual — então TODOS
                    // ficavam marcados como ativos. Com <Link> quem decide o .active é
                    // a comparação abaixo, e só o item da tela aberta recebe.
                    <Link
                      key={item.para}
                      to={desabilitado ? '#' : item.para}
                      onClick={(e) => {
                        if (desabilitado) e.preventDefault()
                      }}
                      className={[
                        // .menu-item em todos os itens; .active só no atual — são os dois
                        // ganchos que os temas usam para hover e estado ativo.
                        'menu-item flex items-center gap-2 rounded-lg px-2.5 py-[7px] text-[12.5px] transition',
                        ativo ? `active ${ATIVO[item.cor]}` : '',
                        desabilitado ? 'cursor-not-allowed opacity-35' : '',
                      ].join(' ')}
                    >
                      <Icone className="h-3.5 w-3.5 shrink-0" />
                      {/* SEM whitespace-nowrap: o rótulo quebra em duas linhas quando
                          não couber, em vez de vazar para fora da faixa escura. */}
                      <span className="min-w-0 flex-1">{item.rotulo}</span>
                      {contador > 0 && (
                        <span className="sk-selo ml-auto rounded px-1.5 text-[10px] font-bold">
                          {contador.toLocaleString('pt-BR')}
                        </span>
                      )}
                      {ativo && <span className="sk-ponto h-1.5 w-1.5 shrink-0 rounded-full" />}
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Situação */}
        {aberto && resumo && (
          <div className="mx-2 mt-2 hidden rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5 lg:block">
            <p className="text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-600">
              Situação
            </p>
            <ul className="mt-1.5 space-y-1 text-[11px]">
              <li className="flex items-baseline justify-between">
                <span className="text-slate-400">Lançamentos</span>
                <span className="font-mono font-semibold text-slate-100">
                  {resumo.total.toLocaleString('pt-BR')}
                </span>
              </li>
              <li className="flex items-baseline justify-between">
                <span className="text-slate-400">Completos</span>
                <span className="font-mono font-semibold text-emerald-400">
                  {resumo.resolvidas.toLocaleString('pt-BR')}
                </span>
              </li>
              <li className="flex items-baseline justify-between">
                <span className="text-slate-400">Pendentes</span>
                <span className="sk-texto font-mono font-semibold">
                  {resumo.pendentes.toLocaleString('pt-BR')}
                </span>
              </li>
              {resumo.liberadas > 0 && (
                <li className="flex items-baseline justify-between">
                  <span className="text-slate-400">Gravados</span>
                  <span className="font-mono font-semibold text-violet-300">
                    {resumo.liberadas.toLocaleString('pt-BR')}
                  </span>
                </li>
              )}
            </ul>
          </div>
        )}

        {!aberto && (
          <p className="hidden px-3 pb-3 text-[10px] leading-snug text-slate-500 lg:block">
            <HelpCircle className="mr-1 inline h-3 w-3" />
            Importe a planilha para liberar as telas.
          </p>
        )}

        {/* TEMA: no rodapé do menu, para não competir com a navegação. */}
        <SeletorTema />

        {/* MARCA — AFC Flow Soluções Digitais.
            Pedido do Alberto (23/11). Fica no rodapé do menu: visível o tempo todo sem
            disputar espaço com a navegação. O texto vai inteiro (quebra em duas linhas
            se precisar) porque meia marca não é marca. */}
        <div className="mt-auto border-t border-white/[0.07] px-2.5 py-1.5">
          <MarcaAfc variante="menu" />
          <p className="mt-0.5 text-[7.5px] leading-tight text-slate-600">
            Marca registrada · todos os direitos reservados
          </p>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <Outlet />
      </main>

      {/* MODAL DE PERÍODO + BARRA DE SELEÇÃO, montados UMA vez para o sistema todo.
          Ficam no Layout (e não em cada tela) porque qualquer reduzida clicada — no
          Balancete, no DRE, no Balanço, no Plano de Contas ou no próprio Razão — precisa
          abrir o mesmo fluxo: perguntar o período e depois mostrar o razão em PDF.
          Montar por tela deixaria telas sem o modal, e o clique não faria nada. */}
      <BarraSelecao />
      <PeriodoRazaoHost />
    </div>
  )
}
