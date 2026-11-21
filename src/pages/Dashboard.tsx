// DASHBOARD — análise do movimento bancário.
//
// Painéis, na ordem pedida pelo Alberto:
//   1. Situação do banco (completo x pendente) e evolução mês a mês;
//   2. Ativo × Passivo × Resultado (débito/crédito por mês, janeiro a dezembro);
//   3. TP Movimentos → qual Partida e qual Contra cada tipo usa;
//   4. Registro cc → conta, valor e a contrapartida que costuma acompanhar;
//   5. Plano de Contas → totalização de Partida e Contra por conta;
//   6. Cli-For → quem mais movimenta, com débito e crédito;
//   7. Empresas (VB / RECICLE / ALL) mês a mês.
//
// Nada é estimado: tudo sai dos lançamentos reais já importados.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  Landmark,
  ListTree,
  Search,
  Users,
} from 'lucide-react'
import { useApp } from '@/lib/engine'
import {
  calcularDashboard,
  MESES,
  MESES_CURTO,
  moedaCompacta,
  moedaCompleta,
  rotuloConta,
  type Classe,
} from '@/lib/engine/dashboard'
import { Cabecalho, Indicador } from '@/components/Padrao'

const COR_CLASSE: Record<Classe, { barra: string; texto: string; bg: string }> = {
  Ativo: { barra: 'bg-indigo-500', texto: 'text-indigo-700', bg: 'bg-indigo-50' },
  Passivo: { barra: 'bg-amber-500', texto: 'text-amber-700', bg: 'bg-amber-50' },
  Resultado: { barra: 'bg-emerald-500', texto: 'text-emerald-700', bg: 'bg-emerald-50' },
  Outro: { barra: 'bg-slate-400', texto: 'text-slate-600', bg: 'bg-slate-50' },
}

// Barra horizontal proporcional — leve, sem biblioteca de gráfico.
function Barra({ valor, max, cor }: { valor: number; max: number; cor: string }) {
  const pct = max > 0 ? Math.max(1, Math.round((Math.abs(valor) / max) * 100)) : 0
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

type Aba = 'geral' | 'tp' | 'registro' | 'plano' | 'clifor'

export default function Dashboard() {
  const { estado, decisoes } = useApp()
  const [aba, setAba] = useState<Aba>('geral')
  const [busca, setBusca] = useState('')
  const [mesFiltro, setMesFiltro] = useState<number | null>(null)

  const dados = useMemo(
    () => (estado ? calcularDashboard(estado, decisoes) : null),
    [estado, decisoes],
  )

  if (!estado || !dados) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-sm text-slate-600">
            A planilha ainda não está carregada nesta sessão.
          </p>
          <Button asChild className="mt-4">
            <Link to="/">Importar a planilha</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  const filtro = busca.trim().toLowerCase()
  const casa = (t: string) => !filtro || t.toLowerCase().includes(filtro)

  const maxMes = Math.max(...dados.valorPorMes, 1)
  const maxClasse = Math.max(
    ...(['Ativo', 'Passivo', 'Resultado'] as Classe[]).flatMap((c) => [
      dados.porClasse[c].debitos,
      dados.porClasse[c].creditos,
    ]),
    1,
  )

  function exportarCSV(): void {
    const cab = [
      'Conta',
      'Descrição',
      'Classe',
      'Lançamentos',
      'Débito (Partida)',
      'Crédito (Contra)',
      'Saldo (C - D)',
      'Valor movimentado',
    ]
    const corpo = dados!.plano.map((p) => [
      p.reduzida,
      `"${(p.info?.descricao ?? '').replace(/"/g, '""')}"`,
      p.info?.classe ?? 'Outro',
      p.n,
      p.debito.toFixed(2).replace('.', ','),
      p.credito.toFixed(2).replace('.', ','),
      (p.credito - p.debito).toFixed(2).replace('.', ','),
      p.valor.toFixed(2).replace('.', ','),
    ])
    const csv = ['\ufeff' + cab.join(';'), ...corpo.map((l) => l.join(';'))].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'dashboard-plano-de-contas.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${dados!.plano.length} contas exportadas`)
  }

  const ABAS: Array<{ id: Aba; rotulo: string; icone: typeof BarChart3 }> = [
    { id: 'geral', rotulo: 'Visão geral', icone: BarChart3 },
    { id: 'tp', rotulo: 'TP Movimentos', icone: ArrowLeftRight },
    { id: 'registro', rotulo: 'Registro cc', icone: Landmark },
    { id: 'plano', rotulo: 'Plano de Contas', icone: ListTree },
    { id: 'clifor', rotulo: 'Cli-For', icone: Users },
  ]

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Dashboard"
        descricao={`${dados.total.toLocaleString('pt-BR')} lançamentos · ${moedaCompacta(dados.totalValor)} movimentados · base real, sem lançamentos de teste`}
        icone={BarChart3}
        cor="indigo"
        acoes={
          <Button size="sm" variant="outline" onClick={exportarCSV}>
            Baixar plano de contas (CSV)
          </Button>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Lançamentos"
          valor={dados.total.toLocaleString('pt-BR')}
          detalhe={`${dados.situacao.completa.toLocaleString('pt-BR')} completos`}
          cor="indigo"
        />
        <Indicador
          rotulo="Valor movimentado"
          valor={moedaCompacta(dados.totalValor)}
          detalhe={`R$ ${moedaCompleta(dados.totalValor)}`}
          cor="azul"
        />
        <Indicador
          rotulo="Pendentes"
          valor={dados.situacao.pendente.toLocaleString('pt-BR')}
          detalhe="campos a preencher"
          cor="ambar"
        />
        <Indicador
          rotulo="Contas usadas"
          valor={dados.plano.length.toLocaleString('pt-BR')}
          detalhe={`de ${dados.contas.size.toLocaleString('pt-BR')} no plano`}
          cor="violeta"
        />
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {ABAS.map(({ id, rotulo, icone: Icone }) => (
          <button
            key={id}
            type="button"
            onClick={() => setAba(id)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] transition ${
              aba === id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Icone className="h-3.5 w-3.5" />
            {rotulo}
          </button>
        ))}
      </div>

      {aba === 'geral' && (
        <div className="space-y-3">
          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Ativo × Passivo × Resultado
              </h2>
              <span className="text-[10px] text-slate-500">
                débito (Partida) e crédito (Contra)
              </span>
            </header>
            <div className="grid gap-2 p-2.5 sm:grid-cols-3">
              {(['Ativo', 'Passivo', 'Resultado'] as Classe[]).map((c) => {
                const v = dados.porClasse[c]
                const cor = COR_CLASSE[c]
                return (
                  <div key={c} className={`rounded-md border border-slate-200 p-2 ${cor.bg}`}>
                    <p className={`text-[11px] font-bold uppercase tracking-wide ${cor.texto}`}>
                      {c}
                    </p>
                    <dl className="mt-1 space-y-1 text-[11px]">
                      <div>
                        <dt className="flex justify-between text-slate-600">
                          <span>Débito (Partida)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {moedaCompacta(v.debitos)}
                          </span>
                        </dt>
                        <Barra valor={v.debitos} max={maxClasse} cor={cor.barra} />
                      </div>
                      <div>
                        <dt className="flex justify-between text-slate-600">
                          <span>Crédito (Contra)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {moedaCompacta(v.creditos)}
                          </span>
                        </dt>
                        <Barra valor={v.creditos} max={maxClasse} cor={cor.barra} />
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-1">
                        <span className="text-slate-600">Saldo (C − D)</span>
                        <span
                          className={`font-mono font-bold ${
                            v.creditos - v.debitos >= 0 ? 'text-slate-900' : 'text-rose-700'
                          }`}
                        >
                          {moedaCompacta(v.creditos - v.debitos)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>Movimentos</span>
                        <span className="font-mono">{v.n.toLocaleString('pt-BR')}</span>
                      </div>
                    </dl>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Movimento mês a mês
              </h2>
              <span className="text-[10px] text-slate-500">clique num mês para destacar</span>
            </header>
            <div className="overflow-x-auto p-2.5">
              <table className="w-full min-w-[820px] text-[11px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-slate-500">
                    <th className="py-1">Mês</th>
                    <th className="py-1">Valor</th>
                    <th className="w-[34%] py-1"> </th>
                    <th className="py-1 text-right">Ativo (D/C)</th>
                    <th className="py-1 text-right">Passivo (D/C)</th>
                    <th className="py-1 text-right">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {MESES.map((nomeMes, i) => {
                    const tem = dados.mesesComDados.includes(i)
                    const v = dados.valorPorMes[i]
                    const cl = dados.classePorMes[i]
                    const res = cl.Resultado.c - cl.Resultado.d
                    const ativo = i === mesFiltro
                    return (
                      <tr
                        key={nomeMes}
                        data-ativo={ativo ? 'true' : 'false'}
                        onClick={() => setMesFiltro(ativo ? null : i)}
                        className={`cursor-pointer border-t border-slate-100 ${tem ? '' : 'opacity-40'}`}
                      >
                        <td className="py-1 font-medium text-slate-800">{nomeMes}</td>
                        <td className="py-1 font-mono text-slate-900">
                          {tem ? moedaCompacta(v) : '—'}
                        </td>
                        <td className="py-1 pr-2">
                          <Barra valor={v} max={maxMes} cor="bg-indigo-400" />
                        </td>
                        <td className="py-1 text-right font-mono text-[10px] text-slate-600">
                          {tem
                            ? `${moedaCompacta(cl.Ativo.d)} / ${moedaCompacta(cl.Ativo.c)}`
                            : '—'}
                        </td>
                        <td className="py-1 text-right font-mono text-[10px] text-slate-600">
                          {tem
                            ? `${moedaCompacta(cl.Passivo.d)} / ${moedaCompacta(cl.Passivo.c)}`
                            : '—'}
                        </td>
                        <td
                          className={`py-1 text-right font-mono text-[10px] ${
                            res < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {tem ? moedaCompacta(res) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
              <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <Building2 className="h-3.5 w-3.5" /> Empresas
              </h2>
            </header>
            <div className="grid gap-2 p-2.5 sm:grid-cols-3">
              {dados.empresas.map((emp) => {
                const total = dados.empresaPorMes.reduce((a, m) => a + (m[emp] ?? 0), 0)
                const cores: Record<string, string> = {
                  VB: 'bg-indigo-500',
                  RECICLE: 'bg-emerald-500',
                  ALL: 'bg-amber-500',
                }
                const maxEmp = Math.max(...dados.empresaPorMes.map((x) => x[emp] ?? 0), 1)
                return (
                  <div key={emp} className="rounded-md border border-slate-200 p-2">
                    <p className="text-[11px] font-bold text-slate-700">{emp}</p>
                    <p className="font-mono text-sm font-bold text-slate-900">
                      {moedaCompacta(total)}
                    </p>
                    <div className="mt-1 flex h-8 items-end gap-[2px]">
                      {dados.empresaPorMes.map((m, i) => {
                        const v = m[emp] ?? 0
                        const h = Math.round((v / maxEmp) * 100)
                        return (
                          <div
                            key={i}
                            className="flex h-full flex-1 items-end rounded-sm bg-slate-100"
                            title={`${MESES_CURTO[i]}: ${moedaCompacta(v)}`}
                          >
                            <div
                              className={`w-full rounded-sm ${cores[emp] ?? 'bg-slate-400'}`}
                              style={{ height: `${Math.max(h, 2)}%` }}
                            />
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                      <span>Jan</span>
                      <span>Dez</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Campos a preencher
              </h2>
            </header>
            <div className="grid gap-2 p-2.5 sm:grid-cols-4">
              {Object.entries(dados.situacao.camposVazios).map(([campo, n]) => (
                <div key={campo} className="rounded-md border border-amber-200 bg-amber-50 p-2">
                  <p className="text-[10px] uppercase tracking-wide text-amber-700">{campo}</p>
                  <p className="font-mono text-lg font-bold text-amber-900">
                    {n.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[10px] text-amber-700">vazios</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {aba === 'tp' && (
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              TP Movimentos → Partida e Contra
            </h2>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="filtrar tipo"
                className="h-7 w-[180px] pl-6 text-[11px]"
              />
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="tabela-sistema w-full min-w-[860px] text-[11px]">
              <thead>
                <tr>
                  <th className="text-left">TP Movimentos</th>
                  <th className="text-right">Lançamentos</th>
                  <th className="text-right">Valor</th>
                  <th className="text-left">Partida mais usada</th>
                  <th className="text-left">Contra mais usada</th>
                </tr>
              </thead>
              <tbody>
                {dados.tp
                  .filter((t) => casa(t.nome))
                  .slice(0, 60)
                  .map((t) => (
                    <tr key={t.nome}>
                      <td className="font-medium text-slate-800">{t.nome}</td>
                      <td className="text-right font-mono">{t.n.toLocaleString('pt-BR')}</td>
                      <td className="text-right font-mono">{moedaCompacta(t.valor)}</td>
                      <td>
                        {t.partidas.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          t.partidas.map((p) => (
                            <span key={p.reduzida} className="mr-1 inline-flex items-center gap-1">
                              <span className="rounded bg-indigo-50 px-1 font-mono text-[10px] text-indigo-800">
                                {p.reduzida}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {rotuloConta(dados.contas.get(p.reduzida) ?? null, p.reduzida)}
                              </span>
                              <span className="font-mono text-[9px] text-slate-400">({p.n})</span>
                            </span>
                          ))
                        )}
                      </td>
                      <td>
                        {t.contras.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          t.contras.map((p) => (
                            <span key={p.reduzida} className="mr-1 inline-flex items-center gap-1">
                              <span className="rounded bg-violet-50 px-1 font-mono text-[10px] text-violet-800">
                                {p.reduzida}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {rotuloConta(dados.contas.get(p.reduzida) ?? null, p.reduzida)}
                              </span>
                              <span className="font-mono text-[9px] text-slate-400">({p.n})</span>
                            </span>
                          ))
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {aba === 'registro' && (
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Registro cc → conta, valor e contrapartida
            </h2>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="filtrar conta ou nome"
                className="h-7 w-[200px] pl-6 text-[11px]"
              />
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="tabela-sistema w-full min-w-[820px] text-[11px]">
              <thead>
                <tr>
                  <th className="text-left">Conta</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-left">Classe</th>
                  <th className="text-right">Lançamentos</th>
                  <th className="text-right">Valor</th>
                  <th className="text-left">Contrapartida</th>
                </tr>
              </thead>
              <tbody>
                {dados.registro
                  .filter((r) => casa(String(r.reduzida)) || casa(r.info?.descricao ?? ''))
                  .slice(0, 80)
                  .map((r) => {
                    const cls = r.info?.classe ?? 'Outro'
                    const cor = COR_CLASSE[cls]
                    return (
                      <tr key={r.reduzida}>
                        <td className="font-mono font-semibold text-slate-900">{r.reduzida}</td>
                        <td className="max-w-[260px] truncate" title={r.info?.descricao ?? ''}>
                          {r.info?.descricao ?? '—'}
                        </td>
                        <td>
                          <span
                            className={`rounded px-1 text-[10px] font-semibold ${cor.bg} ${cor.texto}`}
                          >
                            {cls}
                          </span>
                        </td>
                        <td className="text-right font-mono">{r.n.toLocaleString('pt-BR')}</td>
                        <td className="text-right font-mono font-semibold">
                          {moedaCompacta(r.valor)}
                        </td>
                        <td>
                          {r.pares.map((p) => (
                            <span
                              key={p.reduzida}
                              className="mr-1.5 inline-flex items-center gap-1"
                            >
                              <span className="rounded bg-slate-100 px-1 font-mono text-[10px]">
                                {p.reduzida}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {rotuloConta(dados.contas.get(p.reduzida) ?? null, p.reduzida)}
                              </span>
                              <span className="font-mono text-[9px] text-slate-400">({p.n})</span>
                            </span>
                          ))}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {aba === 'plano' && (
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Plano de Contas → totalização de Partida e Contra
            </h2>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="filtrar conta"
                className="h-7 w-[200px] pl-6 text-[11px]"
              />
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="tabela-sistema w-full min-w-[900px] text-[11px]">
              <thead>
                <tr>
                  <th className="text-left">Conta</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-left">Classe</th>
                  <th className="text-right">Débito (Partida)</th>
                  <th className="text-right">Crédito (Contra)</th>
                  <th className="text-right">Saldo (C − D)</th>
                  <th className="text-right">Movimentos</th>
                </tr>
              </thead>
              <tbody>
                {dados.plano
                  .filter((p) => casa(String(p.reduzida)) || casa(p.info?.descricao ?? ''))
                  .slice(0, 120)
                  .map((p) => {
                    const cls = p.info?.classe ?? 'Outro'
                    const cor = COR_CLASSE[cls]
                    const saldo = p.credito - p.debito
                    return (
                      <tr key={p.reduzida}>
                        <td className="font-mono font-semibold text-slate-900">{p.reduzida}</td>
                        <td className="max-w-[240px] truncate" title={p.info?.descricao ?? ''}>
                          {p.info?.descricao ?? '—'}
                        </td>
                        <td>
                          <span
                            className={`rounded px-1 text-[10px] font-semibold ${cor.bg} ${cor.texto}`}
                          >
                            {cls}
                          </span>
                        </td>
                        <td className="text-right font-mono">{moedaCompacta(p.debito)}</td>
                        <td className="text-right font-mono">{moedaCompacta(p.credito)}</td>
                        <td
                          className={`text-right font-mono font-semibold ${
                            saldo >= 0 ? 'text-slate-800' : 'text-rose-700'
                          }`}
                        >
                          {moedaCompacta(saldo)}
                        </td>
                        <td className="text-right font-mono">{p.n.toLocaleString('pt-BR')}</td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {aba === 'clifor' && (
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Cli-For → quem mais movimenta
            </h2>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="filtrar nome ou CNPJ"
                className="h-7 w-[200px] pl-6 text-[11px]"
              />
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="tabela-sistema w-full min-w-[820px] text-[11px]">
              <thead>
                <tr>
                  <th className="text-left">Nome</th>
                  <th className="text-left">CNPJ/CPF</th>
                  <th className="text-right">Lançamentos</th>
                  <th className="text-right">Valor</th>
                  <th className="text-right">Pagamentos</th>
                  <th className="text-right">Recebimentos</th>
                </tr>
              </thead>
              <tbody>
                {dados.clifor
                  .filter((c) => casa(c.nome) || casa(c.cnpj))
                  .slice(0, 120)
                  .map((c) => (
                    <tr key={c.cnpj}>
                      <td
                        className="max-w-[260px] truncate font-medium text-slate-800"
                        title={c.nome}
                      >
                        {c.nome}
                      </td>
                      <td className="font-mono text-[10px] text-slate-500">{c.cnpj}</td>
                      <td className="text-right font-mono">{c.n.toLocaleString('pt-BR')}</td>
                      <td className="text-right font-mono font-semibold">
                        {moedaCompacta(c.valor)}
                      </td>
                      <td className="text-right font-mono text-violet-700">
                        {c.debito > 0 ? moedaCompacta(c.debito) : '—'}
                      </td>
                      <td className="text-right font-mono text-sky-700">
                        {c.credito > 0 ? moedaCompacta(c.credito) : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
