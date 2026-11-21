// MODELO 2 — "Orbe": escuro, acento laranja, sidebar, KPIs e gráfico de barras.
//
// É o segundo modelo de abertura. O primeiro (bolhas 4D) continua disponível: o
// Alberto alterna entre os dois no botão do canto. Nada aqui é decorativo sem
// função — os números saem do banco guardado e, quando não há banco, mostram "—"
// em vez de inventar valor.
import { useRef } from 'react'
import {
  BookOpen,
  CheckCheck,
  FileSpreadsheet,
  Gem,
  History,
  LayoutDashboard,
  Loader2,
  Settings2,
  ShieldCheck,
  Upload,
  Database,
  Wallet,
} from 'lucide-react'

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export interface AberturaOrbeProps {
  snapshot: {
    total: number
    apelido?: string
    executadoEm?: string
    nomeArquivo?: string
    valorTotal?: number
    serieMensal?: number[]
    mesesComMovimento?: number
  } | null
  ocupado: boolean
  abrindo: boolean
  etapa: string
  erro: string | null
  noBanco: number | null
  apelido: string | null
  apelidos: Array<{ apelido: string; nome: string }>
  incluirTeste: boolean
  onApelido: (a: string | null) => void
  onIncluirTeste: (v: boolean) => void
  onImportar: () => void
  onAbrirBanco: () => void
  onEscolherArquivo: (e: React.ChangeEvent<HTMLInputElement>) => void
  onModelo: () => void
}

function moedaCurta(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1_000_000_000) return `R$ ${(v / 1_000_000_000).toFixed(1).replace('.', ',')} bi`
  if (abs >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace('.', ',')} mi`
  if (abs >= 1_000) return `R$ ${(v / 1_000).toFixed(0).replace('.', ',')} mil`
  return `R$ ${v.toFixed(2).replace('.', ',')}`
}

function numeroCurto(v: number): string {
  return v.toLocaleString('pt-BR')
}

export default function AberturaOrbe(props: AberturaOrbeProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const {
    snapshot,
    ocupado,
    abrindo,
    etapa,
    erro,
    noBanco,
    apelido,
    apelidos,
    incluirTeste,
    onApelido,
    onIncluirTeste,
    onAbrirBanco,
    onEscolherArquivo,
    onModelo,
  } = props

  const serie = snapshot?.serieMensal ?? Array.from({ length: 12 }, () => 0)
  const maxSerie = Math.max(...serie, 1)
  const total = snapshot?.total ?? 0
  const valor = snapshot?.valorTotal ?? 0
  const media = total > 0 ? valor / total : 0
  const temBanco = Boolean(snapshot && snapshot.total > 0)

  const hoje = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  const nav = [
    { rotulo: 'Visão geral', icone: LayoutDashboard, ativo: true, acao: undefined },
    { rotulo: 'Balancete', icone: FileSpreadsheet, ativo: false, acao: undefined },
    { rotulo: 'DRE', icone: BookOpen, ativo: false, acao: undefined },
    { rotulo: 'Revisão', icone: CheckCheck, ativo: false, acao: undefined },
    { rotulo: 'Histórico', icone: History, ativo: false, acao: undefined },
  ] as const

  return (
    <div className="orbe-fundo min-h-screen text-slate-200">
      <div className="flex min-h-screen">
        {/* ---------- SIDEBAR ---------- */}
        <aside className="hidden w-[212px] shrink-0 flex-col border-r border-white/[0.055] px-3 py-5 md:flex">
          <div className="mb-8 flex items-center gap-2 px-1.5">
            <span className="orbe-acento flex h-8 w-8 items-center justify-center rounded-xl">
              <Gem className="h-4 w-4 text-white" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">Orbe</span>
          </div>

          <nav className="space-y-0.5">
            {nav.map((item) => {
              const Icone = item.icone
              return (
                <div
                  key={item.rotulo}
                  className={[
                    'flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[12.5px] transition',
                    item.ativo
                      ? 'orbe-nav-ativo font-medium text-orange-300'
                      : 'cursor-not-allowed text-slate-500',
                  ].join(' ')}
                  title={item.ativo ? '' : 'Disponível depois de abrir o banco'}
                >
                  <Icone className="h-3.5 w-3.5 shrink-0" />
                  {item.rotulo}
                  {item.ativo && (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-orange-400 shadow-[0_0_8px_rgba(249,115,22,0.9)]" />
                  )}
                </div>
              )
            })}
          </nav>

          <div className="mt-auto rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-500">
              Exercício
            </p>
            <p className="mt-0.5 font-mono text-[15px] font-semibold tracking-tight text-white">
              2026
            </p>
            <p className="mt-1 flex items-center gap-1 text-[9.5px] text-slate-500">
              <ShieldCheck className="h-2.5 w-2.5" />
              ano-calendário fechado
            </p>
          </div>
        </aside>

        {/* ---------- CONTEÚDO ---------- */}
        <main className="min-w-0 flex-1 px-4 py-5 md:px-7 md:py-6">
          {/* Cabeçalho */}
          <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10.5px] font-medium uppercase tracking-[0.13em] text-slate-500">
                {hoje}
              </p>
              <h1 className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.025em] text-white">
                Visão geral
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onModelo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-white/20 hover:text-slate-200"
                title="Trocar o modelo da tela de abertura"
              >
                <Settings2 className="h-3 w-3" /> modelo
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={ocupado}
                className="orbe-acento inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {ocupado ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                Importar planilha
              </button>
              {temBanco && (
                <button
                  type="button"
                  onClick={onAbrirBanco}
                  disabled={abrindo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-1.5 text-[11.5px] font-medium text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
                >
                  {abrindo ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Database className="h-3 w-3" />
                  )}
                  Abrir banco
                </button>
              )}
            </div>
          </header>

          <input
            ref={inputRef}
            type="file"
            accept=".xlsm,.xlsx"
            onChange={onEscolherArquivo}
            className="hidden"
          />

          {/* ---------- KPIs ---------- */}
          <section className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {[
              {
                rotulo: 'Valor no banco',
                valor: temBanco ? moedaCurta(valor) : '—',
                nota: temBanco ? 'soma dos lançamentos' : 'importe a planilha',
                destaque: true,
              },
              {
                rotulo: 'Lançamentos',
                valor: temBanco ? numeroCurto(total) : '—',
                nota: snapshot?.apelido ? `empresa ${snapshot.apelido}` : 'todas as empresas',
                destaque: false,
              },
              {
                rotulo: 'Meses com movimento',
                valor: temBanco ? String(snapshot?.mesesComMovimento ?? 0) : '—',
                nota: 'de janeiro a dezembro',
                destaque: false,
              },
              {
                rotulo: 'Média por lançamento',
                valor: temBanco ? moedaCurta(media) : '—',
                nota: 'valor ÷ lançamentos',
                destaque: false,
              },
            ].map((k) => (
              <div key={k.rotulo} className="orbe-card rounded-xl px-3 py-2.5">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                  {k.rotulo}
                </p>
                <p
                  className={`mt-1.5 font-mono text-[19px] font-semibold leading-none tracking-tight ${
                    k.destaque ? 'text-orange-300' : 'text-white'
                  }`}
                >
                  {k.valor}
                </p>
                <p className="mt-1.5 truncate text-[9.5px] text-slate-500">{k.nota}</p>
              </div>
            ))}
          </section>

          {/* ---------- GRÁFICO + ATIVIDADE ---------- */}
          <section className="mb-3 grid gap-2.5 lg:grid-cols-3">
            {/* Receita mensal */}
            <div className="orbe-card rounded-xl p-3.5 lg:col-span-2">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-[12.5px] font-semibold tracking-tight text-white">
                  Movimento mensal
                </h2>
                <span className="text-[9.5px] text-slate-500">2026 · valor por mês</span>
              </div>

              <div className="flex h-[132px] items-end gap-[3px]">
                {serie.map((v, i) => {
                  const altura = maxSerie > 0 ? Math.max(2, Math.round((v / maxSerie) * 100)) : 2
                  const cheio = v > 0 && v === maxSerie
                  return (
                    <div key={i} className="group flex flex-1 flex-col items-center justify-end">
                      <div className="relative w-full">
                        {/* valor no hover: o número exato, não abreviado */}
                        <span className="pointer-events-none absolute -top-5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-1 py-0.5 text-[8.5px] font-medium text-orange-200 opacity-0 transition group-hover:opacity-100">
                          {v > 0 ? moedaCurta(v) : 'sem movimento'}
                        </span>
                        <div
                          className={`w-full rounded-t-[3px] ${
                            v > 0 ? (cheio ? 'orbe-barra' : 'orbe-barra-fraca') : 'orbe-barra-fraca'
                          }`}
                          style={{ height: `${altura}%`, minHeight: 2 }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-1.5 flex gap-[3px] border-t border-white/[0.05] pt-1.5">
                {MESES.map((m) => (
                  <span
                    key={m}
                    className="flex-1 text-center text-[8px] font-medium uppercase tracking-wide text-slate-600"
                  >
                    {m}
                  </span>
                ))}
              </div>

              {!temBanco && (
                <p className="mt-2 rounded-lg bg-white/[0.02] px-2 py-1.5 text-center text-[9.5px] text-slate-500">
                  O gráfico aparece quando houver um banco guardado ou uma planilha importada.
                </p>
              )}
            </div>

            {/* Atividade */}
            <div className="orbe-card rounded-xl p-3.5">
              <h2 className="mb-2.5 text-[12.5px] font-semibold tracking-tight text-white">
                Situação
              </h2>
              <ul className="space-y-2">
                {[
                  {
                    icone: Database,
                    texto: temBanco
                      ? `Banco com ${numeroCurto(total)} lançamentos`
                      : 'Banco vazio',
                    detalhe: temBanco ? snapshot?.nomeArquivo ?? '' : 'nenhuma importação ainda',
                    ok: temBanco,
                  },
                  {
                    icone: Wallet,
                    texto: snapshot?.apelido ? `Empresa ${snapshot.apelido}` : 'Todas as empresas',
                    detalhe: snapshot?.apelido ? 'recorte por apelido' : 'sem recorte',
                    ok: Boolean(snapshot?.apelido),
                  },
                  {
                    icone: History,
                    texto: snapshot?.executadoEm
                      ? `Última atualização ${new Date(snapshot.executadoEm).toLocaleDateString('pt-BR')}`
                      : 'Sem atualização registrada',
                    detalhe: snapshot?.executadoEm ? 'banco guardado' : '—',
                    ok: Boolean(snapshot?.executadoEm),
                  },
                ].map((a, i) => {
                  const Icone = a.icone
                  return (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                          a.ok ? 'bg-orange-400 shadow-[0_0_7px_rgba(249,115,22,0.85)]' : 'bg-slate-700'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 text-[11px] font-medium leading-snug text-slate-200">
                          <Icone className="h-3 w-3 shrink-0 text-slate-500" />
                          <span className="truncate">{a.texto}</span>
                        </p>
                        {a.detalhe && (
                          <p className="truncate text-[9px] text-slate-500">{a.detalhe}</p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </ul>
            </div>
          </section>

          {/* ---------- PREPARAR IMPORTAÇÃO ---------- */}
          <section className="orbe-card rounded-xl p-3.5">
            <h2 className="mb-2 text-[12.5px] font-semibold tracking-tight text-white">
              Preparar importação
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                  Empresa
                </p>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => onApelido(null)}
                    className={`rounded-md px-2 py-1 text-[10.5px] font-medium transition ${
                      apelido === null
                        ? 'bg-white text-slate-900'
                        : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                    }`}
                  >
                    Todas
                  </button>
                  {apelidos.map((e) => (
                    <button
                      key={e.apelido}
                      type="button"
                      onClick={() => onApelido(e.apelido)}
                      title={e.nome}
                      className={`rounded-md px-2 py-1 text-[10.5px] font-semibold transition ${
                        apelido === e.apelido
                          ? 'orbe-acento text-white'
                          : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                      }`}
                    >
                      {e.apelido}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-1.5 pb-1">
                <input
                  type="checkbox"
                  checked={incluirTeste}
                  onChange={(e) => onIncluirTeste(e.target.checked)}
                  className="h-3 w-3 accent-orange-500"
                />
                <span className="text-[10px] text-slate-400">
                  incluir lançamentos de teste
                </span>
              </label>

              <span className="ml-auto flex items-center gap-1.5 pb-1 text-[10px] text-slate-500">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    noBanco === 0 ? 'bg-slate-600' : 'bg-emerald-400'
                  }`}
                />
                {noBanco === null
                  ? 'consultando…'
                  : noBanco === 0
                    ? 'banco vazio'
                    : `${numeroCurto(noBanco)} lançamentos no banco`}
              </span>
            </div>

            <p className="mt-2 text-[9.5px] leading-snug text-slate-500">
              O apelido também é lido do nome do arquivo — VBMETAIS entra como VB, RECICLE como ALENA.
              A planilha é lida no seu navegador e não sai do computador.
            </p>

            {etapa && (
              <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-orange-300">
                <Loader2 className="h-3 w-3 animate-spin" /> {etapa}
              </p>
            )}
            {erro && (
              <p className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1.5 text-[10.5px] text-rose-300">
                {erro}
              </p>
            )}
          </section>
        </main>
      </div>
    </div>
  )
}
