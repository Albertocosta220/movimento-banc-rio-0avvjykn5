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
import { useEffect, useMemo, useState } from 'react'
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
  Receipt,
  RefreshCw,
  Search,
  Users,
  Wallet,
} from 'lucide-react'
import {
  useApp,
  carregarDocumentos,
  apurar,
  ANO_EXERCICIO,
  moedaBR,
  resumoSaldos,
  marcarSaldosAlterados,
  type Apuracao,
} from '@/lib/engine'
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
import TotaisOrigens from '@/components/TotaisOrigens'
import { baixarExcel, nomeComData, num } from '@/lib/excel'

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

type Aba = 'geral' | 'tp' | 'registro' | 'plano' | 'clifor' | 'fiscal'

export default function Dashboard() {
  const { estado, decisoes } = useApp()
  const [aba, setAba] = useState<Aba>('geral')
  const [busca, setBusca] = useState('')
  const [mesFiltro, setMesFiltro] = useState<number | null>(null)
  const [fiscal, setFiscal] = useState<Apuracao | null>(null)
  // Saldos iniciais gravados (por empresa e exercício) — mostrados na faixa do topo
  // para ele saber, sem sair da tela, se o saldo de abertura está carregado.
  const [saldosGravados, setSaldosGravados] = useState(() => resumoSaldos())
  const [atualizandoSaldo, setAtualizandoSaldo] = useState(false)

  // Apuração fiscal: vem do banco fiscal (exercício fechado por ano).
  useEffect(() => {
    void (async () => {
      try {
        const docs = await carregarDocumentos(ANO_EXERCICIO)
        setFiscal(apurar(docs, ANO_EXERCICIO))
      } catch {
        setFiscal(apurar([], ANO_EXERCICIO))
      }
    })()
  }, [])

  const dados = useMemo(
    () => (estado ? calcularDashboard(estado, decisoes) : null),
    [estado, decisoes],
  )

  // Mantém a faixa de saldos em dia: se o saldo mudar em qualquer lugar do sistema
  // (inclusive outra aba), o resumo aqui se atualiza sozinho.
  useEffect(() => {
    const reler = () => setSaldosGravados(resumoSaldos())
    window.addEventListener('saldos-mudaram', reler)
    window.addEventListener('storage', reler)
    return () => {
      window.removeEventListener('saldos-mudaram', reler)
      window.removeEventListener('storage', reler)
    }
  }, [])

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

  // EXCEL DO MÊS (ou do ano inteiro).
  //
  // Pedido: "atualizar o dashboard todos os meses, colunas e informações".
  // Sai uma linha por mês com TODAS as colunas da tela, mais o total — e, quando há
  // um mês selecionado, só aquele mês. Assim ele pode fechar o mês e mandar a planilha
  // para a contabilidade sem recortar nada.
  function exportarMes(d: typeof dados, mes: number | null): void {
    if (!d) return
    const idx = mes === null ? MESES.map((_, i) => i) : [mes]
    const linhas = idx
      .filter((i) => d.mesesComDados.includes(i))
      .map((i) => {
        const cl = d.classePorMes[i]
        return [
          MESES[i],
          d.lancamentosPorMes[i],
          num(d.recebimentosPorMes[i]),
          num(d.pagamentosPorMes[i]),
          num(d.saldoPorMes[i]),
          num(d.valorPorMes[i]),
          // Ativo e Passivo em débito/crédito, como na tela.
          num(cl.Ativo.d),
          num(cl.Ativo.c),
          num(cl.Passivo.d),
          num(cl.Passivo.c),
          num(cl.Resultado.c - cl.Resultado.d),
          // Primeira empresa da lista (VB, por ordem alfabética) — a coluna existe para
          // ele comparar a empresa principal mês a mês sem abrir outra tela.
          d.empresas.length > 0 ? num(d.empresaPorMes[i][d.empresas[0]] ?? 0) : 0,
        ]
      })

    const soma = (pos: number) => linhas.reduce((a, l) => a + (Number(l[pos]) || 0), 0)

    baixarExcel(
      [
        {
          nome: mes === null ? 'Meses' : `Mes ${MESES_CURTO[mes]}`,
          titulo: 'Dashboard mensal do movimento bancário',
          subtitulo:
            mes === null
              ? `Exercício ${ANO_EXERCICIO} · ${linhas.length} meses com movimento`
              : `${MESES[mes]} de ${ANO_EXERCICIO}`,
          colunas: [
            { titulo: 'Mês', largura: 16 },
            { titulo: 'Lançamentos', largura: 12, tipo: 'inteiro' },
            { titulo: 'Recebimentos', largura: 18, tipo: 'moeda' },
            { titulo: 'Pagamentos', largura: 18, tipo: 'moeda' },
            { titulo: 'Saldo (R−P)', largura: 18, tipo: 'moeda' },
            { titulo: 'Movimentado', largura: 18, tipo: 'moeda' },
            { titulo: 'Ativo Débito', largura: 18, tipo: 'moeda' },
            { titulo: 'Ativo Crédito', largura: 18, tipo: 'moeda' },
            { titulo: 'Passivo Débito', largura: 18, tipo: 'moeda' },
            { titulo: 'Passivo Crédito', largura: 18, tipo: 'moeda' },
            { titulo: 'Resultado', largura: 18, tipo: 'moeda' },
            { titulo: d.empresas[0] ?? 'Empresa', largura: 18, tipo: 'moeda' },
          ],
          linhas,
          total: [
            'TOTAL',
            soma(1),
            soma(2),
            soma(3),
            soma(4),
            soma(5),
            soma(6),
            soma(7),
            soma(8),
            soma(9),
            soma(10),
            soma(11),
          ],
        },
      ],
      nomeComData(
        mes === null
          ? `Dashboard mensal ${ANO_EXERCICIO}`
          : `Dashboard ${MESES[mes]} ${ANO_EXERCICIO}`,
      ),
    )
    toast.success(
      mes === null ? 'Dashboard anual exportado' : `Dashboard de ${MESES[mes]} exportado`,
    )
  }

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
    { id: 'fiscal', rotulo: 'Faturamento e Impostos', icone: Receipt },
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

      {/* ATUALIZAR SALDOS — pedido do Alberto.
          Recarrega o Saldo Inicial (todas as empresas e exercícios), força o recálculo
          de todo o sistema e mostra o que existe gravado. Serve para depois de
          importar uma planilha nova, fechar um exercício ou abrir o sistema noutro
          navegador: um clique e os saldos voltam a aparecer nos relatórios. */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1.5">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[10.5px] text-amber-900">
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          <strong>Saldo inicial:</strong>
          {saldosGravados.length === 0 ? (
            <span className="text-amber-800">nenhum saldo gravado ainda</span>
          ) : (
            <span className="text-amber-900">
              {saldosGravados
                .map(
                  (s) =>
                    `${s.empresa} ${s.ano}: ${s.contas} contas · líquido ${moedaCompacta(s.liquido)}`,
                )
                .join('  ·  ')}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            void (async () => {
              // Marca a revisão: outras telas (Balancete, Balanço, Razão) relêem.
              marcarSaldosAlterados()
              setSaldosGravados(resumoSaldos())
              setAtualizandoSaldo(true)
              await new Promise((r) => setTimeout(r, 350))
              setAtualizandoSaldo(false)
              const r = resumoSaldos()
              if (r.length === 0) {
                toast.info('Nenhum saldo inicial gravado. Importe em Contábil → Saldo Inicial.')
              } else {
                const contas = r.reduce((a, s) => a + s.contas, 0)
                toast.success(
                  `Saldos atualizados — ${r.length} conjunto(s), ${contas} contas. Balancete, Balanço, DRE e Razão recalculados.`,
                )
              }
            })()
          }}
          className="no-print flex shrink-0 items-center gap-1 rounded-md bg-amber-600 px-2 py-1 text-[10.5px] font-semibold text-white transition hover:bg-amber-700"
        >
          <RefreshCw className={`h-3 w-3 ${atualizandoSaldo ? 'animate-spin' : ''}`} />
          {atualizandoSaldo ? 'Atualizando…' : 'Atualizar saldos'}
        </button>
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

          {/* SELETOR DE MÊS — clique para filtrar todo o painel. */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setMesFiltro(null)}
              className={`rounded-md px-2 py-1 text-[11px] transition ${
                mesFiltro === null
                  ? 'bg-slate-800 font-semibold text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              Ano inteiro
            </button>
            {MESES_CURTO.map((m, i) => {
              const tem = dados.mesesComDados.includes(i)
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMesFiltro(mesFiltro === i ? null : i)}
                  disabled={!tem}
                  className={`rounded-md px-2 py-1 text-[11px] transition ${
                    mesFiltro === i
                      ? 'bg-indigo-600 font-semibold text-white'
                      : tem
                        ? 'bg-white text-slate-600 hover:bg-slate-100'
                        : 'cursor-not-allowed bg-slate-50 text-slate-300'
                  }`}
                  title={
                    tem ? `${m}: ${moedaCompacta(dados.valorPorMes[i])}` : `${m}: sem movimento`
                  }
                >
                  {m}
                </button>
              )
            })}
          </div>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Movimento mês a mês
                {mesFiltro !== null && (
                  <span className="ml-1.5 rounded bg-indigo-100 px-1 font-mono text-[10px] text-indigo-800">
                    {MESES[mesFiltro]}
                  </span>
                )}
              </h2>
              <span className="flex items-center gap-2">
                <span className="text-[10px] text-slate-500">
                  {mesFiltro === null ? 'todos os meses com movimento' : 'mês selecionado'}
                </span>
                <button
                  type="button"
                  onClick={() => exportarMes(dados, mesFiltro === null ? null : mesFiltro)}
                  className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 transition hover:bg-slate-100 no-print"
                >
                  Excel
                </button>
              </span>
            </header>
            <div className="overflow-x-auto p-2.5">
              <table className="tabela-sistema w-full min-w-[900px] text-[11px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-slate-500">
                    <th>Mês</th>
                    <th className="text-right">Lanç.</th>
                    <th className="text-right">Recebimentos</th>
                    <th className="text-right">Pagamentos</th>
                    <th className="text-right">Saldo (R − P)</th>
                    <th className="text-right">Movimentado</th>
                    <th className="w-[16%]"> </th>
                    <th className="text-right">Ativo D / C</th>
                    <th className="text-right">Passivo D / C</th>
                    <th className="text-right">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {MESES.map((nomeMes, i) => {
                    const tem = dados.mesesComDados.includes(i)
                    const v = dados.valorPorMes[i]
                    const cl = dados.classePorMes[i]
                    const res = cl.Resultado.c - cl.Resultado.d
                    const ativo = i === mesFiltro
                    // Com um mês selecionado, os outros saem do corpo — é o filtro.
                    if (mesFiltro !== null && !ativo) return null
                    return (
                      <tr
                        key={nomeMes}
                        data-ativo={ativo ? 'true' : 'false'}
                        onClick={() => setMesFiltro(ativo ? null : i)}
                        className={`cursor-pointer ${tem ? '' : 'opacity-40'}`}
                      >
                        <td className="valor-nowrap whitespace-nowrap font-medium text-slate-800">
                          {nomeMes}
                        </td>
                        <td className="valor-nowrap text-right font-mono text-slate-600">
                          {tem ? dados.lancamentosPorMes[i].toLocaleString('pt-BR') : '—'}
                        </td>
                        <td className="valor-nowrap text-right font-mono text-emerald-700">
                          {tem ? moedaCompacta(dados.recebimentosPorMes[i]) : '—'}
                        </td>
                        <td className="valor-nowrap text-right font-mono text-violet-700">
                          {tem ? moedaCompacta(dados.pagamentosPorMes[i]) : '—'}
                        </td>
                        <td
                          className={`valor-nowrap text-right font-mono font-semibold ${
                            dados.saldoPorMes[i] < 0 ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {tem ? moedaCompacta(dados.saldoPorMes[i]) : '—'}
                        </td>
                        <td className="valor-nowrap text-right font-mono text-slate-900">
                          {tem ? moedaCompacta(v) : '—'}
                        </td>
                        <td className="pr-2">
                          <Barra valor={v} max={maxMes} cor="bg-indigo-400" />
                        </td>
                        <td className="valor-nowrap text-right font-mono text-[10px] text-slate-600">
                          {tem
                            ? `${moedaCompacta(cl.Ativo.d)} / ${moedaCompacta(cl.Ativo.c)}`
                            : '—'}
                        </td>
                        <td className="valor-nowrap text-right font-mono text-[10px] text-slate-600">
                          {tem
                            ? `${moedaCompacta(cl.Passivo.d)} / ${moedaCompacta(cl.Passivo.c)}`
                            : '—'}
                        </td>
                        <td
                          className={`valor-nowrap text-right font-mono text-[10px] ${
                            res < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {tem ? moedaCompacta(res) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="font-bold">
                  <tr>
                    <td>TOTAL</td>
                    <td className="text-right font-mono">
                      {dados.lancamentosPorMes.reduce((a, b) => a + b, 0).toLocaleString('pt-BR')}
                    </td>
                    <td className="text-right font-mono text-emerald-800">
                      {moedaCompacta(dados.recebimentosPorMes.reduce((a, b) => a + b, 0))}
                    </td>
                    <td className="text-right font-mono text-violet-800">
                      {moedaCompacta(dados.pagamentosPorMes.reduce((a, b) => a + b, 0))}
                    </td>
                    <td className="text-right font-mono">
                      {moedaCompacta(dados.saldoPorMes.reduce((a, b) => a + b, 0))}
                    </td>
                    <td className="text-right font-mono">
                      {moedaCompacta(dados.valorPorMes.reduce((a, b) => a + b, 0))}
                    </td>
                    <td />
                    <td colSpan={3} className="text-right text-[10px] text-slate-500">
                      exercício 2026
                    </td>
                  </tr>
                </tfoot>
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

      {/* ---------------- FATURAMENTO E IMPOSTOS ---------------- */}
      {aba === 'fiscal' && (
        <div className="space-y-3">
          {!fiscal || fiscal.documentos === 0 ? (
            <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-center">
              <Receipt className="mx-auto h-7 w-7 text-amber-400" />
              <p className="mt-2 text-sm font-medium text-amber-900">
                Nenhum documento fiscal no exercício {ANO_EXERCICIO}.
              </p>
              <p className="mt-1 text-[11px] text-amber-800">
                Importe a escrita fiscal na aba <strong>Escrita Fiscal</strong> e use “Gravar no
                banco”. Faturamento e impostos passam a aparecer aqui.
              </p>
              <Button asChild size="sm" className="mt-3 h-7">
                <Link to="/escrita-fiscal">Ir para Escrita Fiscal</Link>
              </Button>
            </section>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Indicador
                  rotulo="Faturamento"
                  valor={moedaBR(fiscal.totais.faturamento)}
                  detalhe="notas de venda (CFOP de saída)"
                  cor="esmeralda"
                />
                <Indicador
                  rotulo="Impostos"
                  valor={moedaBR(fiscal.totais.totalImpostos)}
                  detalhe={
                    fiscal.temImpostoDestacado
                      ? 'ICMS + PIS + COFINS + ISS + IPI'
                      : 'arquivo sem imposto destacado'
                  }
                  cor="rosa"
                />
                <Indicador
                  rotulo="Compras"
                  valor={moedaBR(fiscal.totais.compras)}
                  detalhe="notas de entrada"
                  cor="indigo"
                />
                <Indicador
                  rotulo="Documentos"
                  valor={fiscal.documentos.toLocaleString('pt-BR')}
                  detalhe={`exercício ${fiscal.exercicio}`}
                  cor="azul"
                />
              </div>

              <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
                <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Faturamento e impostos mês a mês — {fiscal.exercicio}
                  </h2>
                </header>
                <div className="overflow-x-auto p-2">
                  <table className="tabela-sistema w-full min-w-[860px] text-[10px]">
                    <thead>
                      <tr>
                        <th className="text-left">Mês</th>
                        <th className="text-right">Faturamento</th>
                        <th className="text-right">Outras saídas</th>
                        <th className="text-right">Compras</th>
                        <th className="text-right">Impostos</th>
                        <th className="text-right">Docs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fiscal.meses.map((m, i) => (
                        <tr key={i} className={m.documentos === 0 ? 'opacity-40' : ''}>
                          <td className="py-0.5 font-medium text-slate-800">
                            {
                              [
                                'Janeiro',
                                'Fevereiro',
                                'Março',
                                'Abril',
                                'Maio',
                                'Junho',
                                'Julho',
                                'Agosto',
                                'Setembro',
                                'Outubro',
                                'Novembro',
                                'Dezembro',
                              ][i]
                            }
                          </td>
                          <td className="whitespace-nowrap py-0.5 text-right font-mono text-emerald-700">
                            {m.faturamento === 0 ? '—' : moedaBR(m.faturamento)}
                          </td>
                          <td className="whitespace-nowrap py-0.5 text-right font-mono text-slate-600">
                            {m.outrasSaidas === 0 ? '—' : moedaBR(m.outrasSaidas)}
                          </td>
                          <td className="whitespace-nowrap py-0.5 text-right font-mono text-indigo-700">
                            {m.compras === 0 ? '—' : moedaBR(m.compras)}
                          </td>
                          <td className="whitespace-nowrap py-0.5 text-right font-mono text-rose-700">
                            {m.totalImpostos === 0 ? '—' : moedaBR(m.totalImpostos)}
                          </td>
                          <td className="py-0.5 text-right font-mono text-slate-500">
                            {m.documentos || ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold">
                      <tr>
                        <td className="px-1 py-1 text-[10px] uppercase text-slate-700">Total</td>
                        <td className="whitespace-nowrap px-1 py-1 text-right font-mono text-emerald-800">
                          {moedaBR(fiscal.totais.faturamento)}
                        </td>
                        <td className="whitespace-nowrap px-1 py-1 text-right font-mono">
                          {moedaBR(fiscal.totais.outrasSaidas)}
                        </td>
                        <td className="whitespace-nowrap px-1 py-1 text-right font-mono text-indigo-800">
                          {moedaBR(fiscal.totais.compras)}
                        </td>
                        <td className="whitespace-nowrap px-1 py-1 text-right font-mono text-rose-800">
                          {moedaBR(fiscal.totais.totalImpostos)}
                        </td>
                        <td className="px-1 py-1 text-right font-mono">
                          {fiscal.documentos.toLocaleString('pt-BR')}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              <section className="grid gap-2 lg:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
                  <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                    <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Impostos por tributo
                    </h2>
                  </header>
                  <ul className="p-2 text-[11px]">
                    {(
                      [
                        ['ICMS', fiscal.porImposto.icms],
                        ['PIS', fiscal.porImposto.pis],
                        ['COFINS', fiscal.porImposto.cofins],
                        ['ISS', fiscal.porImposto.iss],
                        ['IPI', fiscal.porImposto.ipi],
                        ['IRPJ', fiscal.porImposto.irpj],
                        ['CSLL', fiscal.porImposto.csll],
                      ] as Array<[string, number]>
                    ).map(([nome, v]) => (
                      <li
                        key={nome}
                        className="flex justify-between border-b border-slate-100 py-0.5 last:border-0"
                      >
                        <span className="text-slate-600">{nome}</span>
                        <span className="font-mono font-semibold text-slate-900">{moedaBR(v)}</span>
                      </li>
                    ))}
                  </ul>
                  {!fiscal.temImpostoDestacado && (
                    <p className="border-t border-amber-200 bg-amber-50 px-2 py-1 text-[9px] text-amber-800">
                      O arquivo importado não trouxe colunas de imposto. O sistema não estima
                      alíquota — se o arquivo tiver ICMS/PIS/COFINS, eles passam a somar aqui.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
                  <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                    <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      CFOPs do exercício
                    </h2>
                  </header>
                  <div className="max-h-[240px] overflow-auto">
                    <table className="tabela-sistema w-full text-[10px]">
                      <thead className="sticky top-0">
                        <tr>
                          <th className="text-left">CFOP</th>
                          <th className="text-left">Tipo</th>
                          <th className="text-right">Docs</th>
                          <th className="text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fiscal.porCfop.slice(0, 40).map((c) => (
                          <tr key={c.cfop}>
                            <td className="font-mono font-semibold">{c.cfop}</td>
                            <td>
                              <span
                                className={`rounded px-1 text-[9px] font-semibold ${
                                  c.venda
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : c.saida
                                      ? 'bg-slate-100 text-slate-600'
                                      : 'bg-indigo-50 text-indigo-700'
                                }`}
                              >
                                {c.venda ? 'venda' : c.saida ? 'outra saída' : 'entrada'}
                              </span>
                            </td>
                            <td className="text-right font-mono">{c.n}</td>
                            <td className="whitespace-nowrap text-right font-mono">
                              {moedaBR(c.valor)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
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
