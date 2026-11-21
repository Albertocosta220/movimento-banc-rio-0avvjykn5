// BALANCETE DE VERIFICAÇÃO e DRE
//
// O que esta tela faz, conforme o pedido do Alberto:
//  - três modos: PERÍODO (data a data), MENSAL (janeiro a dezembro, uma coluna por
//    mês) e ANUAL (o ano inteiro em uma linha);
//  - somas pela HIERARQUIA do plano de contas: conta sintética (código terminando em
//    .00000) recebe a soma das analíticas. A reduzida de uma sintética é desprezada;
//  - saldo inicial opcional: se ele informar, o sistema soma; se não informar, o
//    balancete traz só o movimento do período e diz isso com todas as letras;
//  - busca pela REDUZIDA (ou pelo código, ou pelo nome);
//  - conferência clássica: débito total = crédito total;
//  - DRE com as contas 3.x (Resultado), na ordem do plano;
//  - exportação em CSV do que está na tela.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import {
  AlertTriangle,
  Calculator,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Search,
  Wallet,
} from 'lucide-react'
import {
  useApp,
  calcularBalancete,
  calcularBalanceteMensal,
  calcularDre,
  conferenciaBalancete,
  filtraBalancete,
  lerSaldoInicial,
  gravarSaldoInicial,
  balanceteCSV,
  dreCSV,
  MESES_ABREV,
  type SaldoInicial,
} from '@/lib/engine'
import { Cabecalho, Indicador } from '@/components/Padrao'

type Modo = 'periodo' | 'mensal' | 'anual'
type Aba = 'balancete' | 'dre'

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function compacto(v: number): string {
  const a = Math.abs(v)
  if (a >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)} bi`
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} mi`
  if (a >= 1_000) return `${(v / 1_000).toFixed(0)} mil`
  return v.toFixed(0)
}

const COR_CLASSE: Record<string, string> = {
  Ativo: 'bg-indigo-50 text-indigo-700',
  Passivo: 'bg-amber-50 text-amber-700',
  Resultado: 'bg-emerald-50 text-emerald-700',
  Outro: 'bg-slate-50 text-slate-600',
}

export default function BalanceteDre({ abaInicial }: { abaInicial?: Aba } = {}) {
  const { estado, decisoes } = useApp()
  const [modo, setModo] = useState<Modo>('periodo')
  const [aba, setAba] = useState<Aba>(abaInicial ?? 'balancete')
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [ano, setAno] = useState('2026')
  const [busca, setBusca] = useState('')
  const [soSinteticas, setSoSinteticas] = useState(false)
  const [saldoInicial, setSaldoInicial] = useState<SaldoInicial>(() => lerSaldoInicial())
  const [mostrarSaldo, setMostrarSaldo] = useState(false)
  const [novaReduzida, setNovaReduzida] = useState('')
  const [novoSaldo, setNovoSaldo] = useState('')

  // Período efetivo conforme o modo escolhido.
  const periodo = useMemo(() => {
    if (modo === 'periodo') return { de, ate }
    if (modo === 'anual') return { de: `${ano}-01-01`, ate: `${ano}-12-31` }
    // mensal: o ano todo, mas a tela mostra coluna por mês
    return { de: `${ano}-01-01`, ate: `${ano}-12-31` }
  }, [modo, de, ate, ano])

  const balancete = useMemo(() => {
    if (!estado) return null
    if (modo === 'mensal') return null
    return calcularBalancete(estado, decisoes, periodo, !soSinteticas)
  }, [estado, decisoes, periodo, soSinteticas, modo])

  const mensal = useMemo(() => {
    if (!estado || modo !== 'mensal') return null
    return calcularBalanceteMensal(estado, decisoes, Number(ano), saldoInicial, !soSinteticas)
  }, [estado, decisoes, ano, saldoInicial, soSinteticas, modo])

  const dre = useMemo(() => {
    if (!estado) return null
    return calcularDre(estado, decisoes, periodo)
  }, [estado, decisoes, periodo])

  if (!estado) {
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

  const temSaldoInicial = Object.keys(saldoInicial).length > 0
  const conf = balancete ? conferenciaBalancete(balancete.total) : null

  function salvarSaldoInicial(): void {
    const r = Number(novaReduzida)
    const v = Number(novoSaldo.replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(r) || r <= 0) {
      toast.error('Informe o número da conta reduzida.')
      return
    }
    if (!Number.isFinite(v)) {
      toast.error('Informe o saldo (positivo = devedor, negativo = credor).')
      return
    }
    const novo = { ...saldoInicial, [String(Math.trunc(r))]: v }
    setSaldoInicial(novo)
    gravarSaldoInicial(novo)
    setNovaReduzida('')
    setNovoSaldo('')
    toast.success(`Saldo inicial da conta ${Math.trunc(r)} gravado`)
  }

  function limparSaldos(): void {
    setSaldoInicial({})
    gravarSaldoInicial({})
    toast.success('Saldos iniciais apagados — o balancete volta a mostrar só o movimento')
  }

  function baixarBalancete(): void {
    if (!balancete) return
    const csv = balanceteCSV(balancete.linhas, balancete.total)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `balancete-${periodo.de || 'inicio'}_${periodo.ate || 'fim'}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${balancete.linhas.length} contas exportadas`)
  }

  function baixarDre(): void {
    if (!dre) return
    const csv = dreCSV(dre.linhas)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `dre-${periodo.de || 'inicio'}_${periodo.ate || 'fim'}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${dre.linhas.length} linhas do DRE exportadas`)
  }

  const linhasBalancete = balancete ? filtraBalancete(balancete.linhas, busca) : []
  const linhasMensal = mensal ? filtraBalancete(mensal.linhas, busca) : []
  const linhasDre = dre ? filtraBalancete(dre.linhas, busca) : []

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Balancete de Verificação e DRE"
        descricao="Somas pela hierarquia do plano de contas · sintética recebe a soma das analíticas · busca pela reduzida"
        icone={Calculator}
        cor="verde"
      />

      {/* Controles: modo, período, busca */}
      <Card className="mb-3">
        <CardContent className="flex flex-wrap items-end gap-2 pt-3">
          <div>
            <Label className="text-[10px] uppercase text-slate-500">Modo</Label>
            <Select value={modo} onValueChange={(v) => setModo(v as Modo)}>
              <SelectTrigger className="h-8 w-[150px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="periodo">Por período</SelectItem>
                <SelectItem value="mensal">Mensal (Jan–Dez)</SelectItem>
                <SelectItem value="anual">Anual</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {modo === 'periodo' && (
            <>
              <div>
                <Label className="text-[10px] uppercase text-slate-500">De</Label>
                <Input
                  type="date"
                  value={de}
                  onChange={(e) => setDe(e.target.value)}
                  className="h-8 w-[145px] text-xs"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-500">Até</Label>
                <Input
                  type="date"
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                  className="h-8 w-[145px] text-xs"
                />
              </div>
            </>
          )}

          {(modo === 'mensal' || modo === 'anual') && (
            <div>
              <Label className="text-[10px] uppercase text-slate-500">Ano</Label>
              <Input
                value={ano}
                onChange={(e) => setAno(e.target.value)}
                className="h-8 w-[90px] text-xs"
              />
            </div>
          )}

          <div className="min-w-[180px] flex-1">
            <Label className="text-[10px] uppercase text-slate-500">
              Buscar (reduzida, código ou nome)
            </Label>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="ex.: 419 ou REFEIÇÃO"
                className="h-8 pl-6 text-xs"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={soSinteticas}
              onChange={(e) => setSoSinteticas(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            só analíticas
          </label>

          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => setMostrarSaldo((s) => !s)}
          >
            <Wallet className="mr-1 h-3.5 w-3.5" />
            Saldo inicial{temSaldoInicial ? ` (${Object.keys(saldoInicial).length})` : ''}
          </Button>
        </CardContent>
      </Card>

      {/* Saldo inicial */}
      {mostrarSaldo && (
        <Card className="mb-3 border-amber-200 bg-amber-50/50">
          <CardContent className="space-y-2 pt-3">
            <p className="flex items-start gap-1.5 text-[11px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                A planilha guarda <strong>movimento</strong>, não saldo de abertura. Se você tiver o
                saldo anterior (do encerramento do exercício), informe por conta reduzida:{' '}
                <strong>positivo = devedor</strong>, <strong>negativo = credor</strong>. Sem saldo
                inicial, o balancete soma apenas o período.
              </span>
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label className="text-[10px] uppercase text-amber-800">Reduzida</Label>
                <Input
                  value={novaReduzida}
                  onChange={(e) => setNovaReduzida(e.target.value)}
                  placeholder="419"
                  className="h-8 w-[90px] text-xs"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-amber-800">Saldo inicial</Label>
                <Input
                  value={novoSaldo}
                  onChange={(e) => setNovoSaldo(e.target.value)}
                  placeholder="1000,00 ou -1000,00"
                  className="h-8 w-[150px] text-xs"
                />
              </div>
              <Button size="sm" className="h-8 text-xs" onClick={salvarSaldoInicial}>
                Gravar saldo
              </Button>
              {temSaldoInicial && (
                <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={limparSaldos}>
                  Limpar todos
                </Button>
              )}
            </div>
            {temSaldoInicial && (
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(saldoInicial).map(([red, v]) => (
                  <span
                    key={red}
                    className="rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] text-amber-900"
                  >
                    <strong>{red}</strong>:{' '}
                    {v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Indicadores */}
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Débito total"
          valor={compacto(
            balancete?.total.debito ?? mensal?.totaisMes.reduce((a, m) => a + m.debito, 0) ?? 0,
          )}
          detalhe="Partida (AD)"
          cor="indigo"
        />
        <Indicador
          rotulo="Crédito total"
          valor={compacto(
            balancete?.total.credito ?? mensal?.totaisMes.reduce((a, m) => a + m.credito, 0) ?? 0,
          )}
          detalhe="Contra (AE)"
          cor="azul"
        />
        <Indicador
          rotulo="Lançamentos no período"
          valor={(balancete?.lancamentos ?? mensal?.lancamentos ?? 0).toLocaleString('pt-BR')}
          detalhe={modo === 'periodo' ? `${de || 'início'} a ${ate || 'fim'}` : `ano ${ano}`}
          cor="violeta"
        />
        <div
          className={`rounded-lg border px-2.5 py-2 shadow-sm ${
            conf?.igual === false
              ? 'border-rose-200 bg-rose-50'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-600">
            {conf?.igual === false ? (
              <AlertTriangle className="h-3 w-3 text-rose-600" />
            ) : (
              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            )}
            Conferência
          </p>
          <p
            className={`text-sm font-bold ${
              conf?.igual === false ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {conf === null
              ? '—'
              : conf.igual
                ? 'Débito = Crédito'
                : `Diferença ${moeda(conf.diferenca)}`}
          </p>
          <p className="text-[10px] text-slate-500">
            {temSaldoInicial ? 'com saldo inicial' : 'somente movimento do período'}
          </p>
        </div>
      </div>

      {/* Abas Balancete / DRE */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setAba('balancete')}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] ${
            aba === 'balancete' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-slate-700'
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" /> Balancete de Verificação
        </button>
        <button
          type="button"
          onClick={() => setAba('dre')}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] ${
            aba === 'dre' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-slate-700'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5" /> DRE
        </button>
        <span className="ml-auto flex gap-1.5">
          {aba === 'balancete' && modo !== 'mensal' && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={baixarBalancete}
            >
              <Download className="mr-1 h-3 w-3" /> Baixar balancete (CSV)
            </Button>
          )}
          {aba === 'dre' && (
            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={baixarDre}>
              <Download className="mr-1 h-3 w-3" /> Baixar DRE (CSV)
            </Button>
          )}
        </span>
      </div>

      {/* ---------------- BALANCETE ---------------- */}
      {aba === 'balancete' && modo !== 'mensal' && balancete && (
        <Card className="overflow-hidden">
          <div className="max-h-[62vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[900px] text-[11px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Código</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-right">Reduzida</th>
                  <th className="text-left">Classe</th>
                  <th className="text-right">Débito</th>
                  <th className="text-right">Crédito</th>
                  <th className="text-right">Saldo (C−D)</th>
                  <th className="text-center">Nat.</th>
                </tr>
              </thead>
              <tbody>
                {linhasBalancete.map((l) => (
                  <tr key={l.codigo} className={l.sintetica ? 'bg-slate-50 font-semibold' : ''}>
                    <td
                      className="whitespace-nowrap font-mono text-[10px] text-slate-500"
                      style={{ paddingLeft: `${4 + (l.nivel - 1) * 8}px` }}
                    >
                      {l.codigo}
                    </td>
                    <td className="max-w-[320px] truncate" title={l.descricao}>
                      {l.descricao}
                      {l.sintetica && (
                        <span className="ml-1 rounded bg-slate-200 px-1 text-[9px] text-slate-600">
                          sintética
                        </span>
                      )}
                    </td>
                    <td className="text-right font-mono text-slate-600">
                      {l.reduzida === null ? '—' : l.reduzida}
                    </td>
                    <td>
                      <span
                        className={`rounded px-1 text-[9px] font-semibold ${COR_CLASSE[l.classe]}`}
                      >
                        {l.classe}
                      </span>
                    </td>
                    <td className="text-right font-mono">
                      {l.debito === 0 ? '—' : moeda(l.debito)}
                    </td>
                    <td className="text-right font-mono">
                      {l.credito === 0 ? '—' : moeda(l.credito)}
                    </td>
                    <td
                      className={`text-right font-mono font-semibold ${
                        l.saldo < 0
                          ? 'text-indigo-700'
                          : l.saldo > 0
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {l.saldo === 0 ? '—' : moeda(l.saldo)}
                    </td>
                    <td className="text-center text-[10px] text-slate-500">
                      {l.natureza === 'Devedora' ? 'D' : l.natureza === 'Credora' ? 'C' : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td colSpan={4} className="px-2 py-1.5 text-[11px] uppercase text-slate-700">
                    Total do período
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {moeda(balancete.total.debito)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {moeda(balancete.total.credito)}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono ${
                      Math.abs(conf?.diferenca ?? 0) < 0.005 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {moeda(balancete.total.credito - balancete.total.debito)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {/* ---------------- BALANCETE MENSAL ---------------- */}
      {aba === 'balancete' && modo === 'mensal' && mensal && (
        <Card className="overflow-hidden">
          <div className="max-h-[62vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[1280px] text-[10px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Conta</th>
                  {MESES_ABREV.map((m) => (
                    <th key={m} className="text-right">
                      {m}
                    </th>
                  ))}
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhasMensal.map((l) => (
                  <tr key={l.codigo} className={l.sintetica ? 'bg-slate-50 font-semibold' : ''}>
                    <td className="max-w-[260px] truncate" title={`${l.codigo} ${l.descricao}`}>
                      <span className="font-mono text-[9px] text-slate-400">
                        {l.reduzida ?? ''}
                      </span>{' '}
                      {l.descricao}
                    </td>
                    {l.meses.map((m) => (
                      <td
                        key={m.mes}
                        className={`text-right font-mono ${
                          m.saldo < 0
                            ? 'text-indigo-700'
                            : m.saldo > 0
                              ? 'text-amber-700'
                              : 'text-slate-300'
                        }`}
                        title={`D ${moeda(m.debito)} · C ${moeda(m.credito)}`}
                      >
                        {m.saldo === 0 ? '—' : compacto(m.saldo)}
                      </td>
                    ))}
                    <td className="text-right font-mono font-bold">{compacto(l.totalSaldo)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td className="px-2 py-1.5 text-[10px] uppercase text-slate-700">Total</td>
                  {mensal.totaisMes.map((t, i) => (
                    <td key={i} className="px-1 py-1.5 text-right font-mono text-[10px]">
                      {compacto(t.credito - t.debito)}
                    </td>
                  ))}
                  <td className="px-1 py-1.5 text-right font-mono text-[10px]">
                    {compacto(mensal.totaisMes.reduce((a, t) => a + (t.credito - t.debito), 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {/* ---------------- DRE ---------------- */}
      {aba === 'dre' && dre && (
        <Card className="overflow-hidden">
          <div className="max-h-[62vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[720px] text-[11px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Código</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-right">Valor (C − D)</th>
                  <th className="text-right">Mov.</th>
                </tr>
              </thead>
              <tbody>
                {linhasDre.map((l) => (
                  <tr
                    key={l.codigo}
                    className={l.sintetica ? 'bg-emerald-50/60 font-semibold' : ''}
                  >
                    <td
                      className="whitespace-nowrap font-mono text-[10px] text-slate-500"
                      style={{ paddingLeft: `${4 + (l.nivel - 1) * 8}px` }}
                    >
                      {l.codigo}
                    </td>
                    <td className="max-w-[380px] truncate" title={l.descricao}>
                      {l.descricao}
                    </td>
                    <td
                      className={`text-right font-mono font-semibold ${
                        l.valor < 0
                          ? 'text-rose-700'
                          : l.valor > 0
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {l.valor === 0 ? '—' : moeda(l.valor)}
                    </td>
                    <td className="text-right font-mono text-[10px] text-slate-500">
                      {l.movimentos || ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <p className="mt-2 text-center text-[10px] text-slate-400">
        Somas pela hierarquia do plano: conta sintética (código .00000) recebe a soma das
        analíticas. Reduzida de conta sintética é desprezada, porque sintética não recebe
        lançamento.
      </p>
    </div>
  )
}
