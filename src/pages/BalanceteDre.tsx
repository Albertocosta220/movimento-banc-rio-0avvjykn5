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
//  - opção "sem centavos" para arredondar todos os valores da tela;
//  - VALORES SEMPRE COMPLETOS no padrão brasileiro (R$ 1.726.127,31), nunca "mi"/"mil";
//  - fonte compacta e tabelas largas, para o número inteiro caber sem rolagem lateral;
//  - exportação em CSV do que está na tela.
import { useEffect, useMemo, useState } from 'react'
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
  saldoDe,
  lerApelidoSalvo,
  useLivro,
  resolverSaldoInicial,
  revisaoSaldos,
  type SaldoInicial,
} from '@/lib/engine'
import { Cabecalho, Indicador } from '@/components/Padrao'
import TotaisOrigens from '@/components/TotaisOrigens'
import ComposicaoFechamento from '@/components/ComposicaoFechamento'
import BotaoPdf from '@/components/BotaoPdf'
import BotaoExcel from '@/components/BotaoExcel'
import ContaLink from '@/components/ContaLink'
import { baixarExcel, nomeComData, num, type AbaExcel, type ColunaExcel } from '@/lib/excel'

type Modo = 'periodo' | 'mensal' | 'anual'
type Aba = 'balancete' | 'dre'

function moeda(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}

// Valores sempre completos, no padrão brasileiro. `decimais = 0` arredonda.
// Não abrevia em mil/mi: o Alberto precisa ler o número inteiro.
function compacto(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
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
  // Saldo inicial: vem da tela Saldo Inicial, por empresa e exercício. É o que
  // "alimenta todo o sistema" — sem ele o balancete mostra só movimento.
  const [saldoInicial, setSaldoInicial] = useState<SaldoInicial>(() => {
    // RESOLVEDOR ÚNICO: junta as três gavetas de saldo inicial (tela de Saldo Inicial,
    // razão e o legado do balancete) com a precedência certa.
    //
    // Antes esta tela fazia a escolha sozinha, e o Razão lia outra chave — por isso o
    // saldo aparecia aqui e não aparecia lá. Agora as três telas chamam a MESMA função.
    return resolverSaldoInicial(lerApelidoSalvo(), Number(ano)).saldos
  })

  // Relê o saldo quando ele mudar em qualquer lugar (tela de Saldo Inicial, fechamento,
  // outra aba, botão do Dashboard).
  const [revSaldo, setRevSaldo] = useState(() => revisaoSaldos())
  useEffect(() => {
    const reler = () => setRevSaldo(revisaoSaldos())
    window.addEventListener('saldos-mudaram', reler)
    window.addEventListener('storage', reler)
    const t = window.setInterval(() => {
      const n = revisaoSaldos()
      setRevSaldo((a) => (n !== a ? n : a))
    }, 2000)
    return () => {
      window.removeEventListener('saldos-mudaram', reler)
      window.removeEventListener('storage', reler)
      window.clearInterval(t)
    }
  }, [])

  useEffect(() => {
    setSaldoInicial(resolverSaldoInicial(lerApelidoSalvo(), Number(ano)).saldos)
  }, [revSaldo, ano])
  const [mostrarSaldo, setMostrarSaldo] = useState(false)
  const [novaReduzida, setNovaReduzida] = useState('')
  const [novoSaldo, setNovoSaldo] = useState('')
  // Opção pedida pelo Alberto: mostrar os valores arredondados, sem centavos.
  const [semDecimais, setSemDecimais] = useState(false)
  const casas = semDecimais ? 0 : 2

  // Período efetivo conforme o modo escolhido.
  const periodo = useMemo(() => {
    if (modo === 'periodo') return { de, ate }
    if (modo === 'anual') return { de: `${ano}-01-01`, ate: `${ano}-12-31` }
    // mensal: o ano todo, mas a tela mostra coluna por mês
    return { de: `${ano}-01-01`, ate: `${ano}-12-31` }
  }, [modo, de, ate, ano])

  // LIVRO ÚNICO: todos os lotes (Financeiro + Fiscal + Depreciação + …).
  // É isto que faz o balancete mudar quando se importa qualquer arquivo.
  const { livro } = useLivro(estado, decisoes)

  const balancete = useMemo(() => {
    if (!estado) return null
    if (modo === 'mensal') return null
    // O SALDO INICIAL vira o 6º argumento: é o que faz a abertura aparecer na coluna
    // própria de cada conta, sem se misturar com o movimento do período.
    return calcularBalancete(
      estado,
      decisoes,
      periodo,
      !soSinteticas,
      livro.lancamentos,
      saldoInicial,
    )
  }, [estado, decisoes, periodo, soSinteticas, modo, livro.lancamentos, saldoInicial])

  const mensal = useMemo(() => {
    if (!estado || modo !== 'mensal') return null
    return calcularBalanceteMensal(
      estado,
      decisoes,
      Number(ano),
      saldoInicial,
      !soSinteticas,
      livro.lancamentos,
    )
  }, [estado, decisoes, ano, saldoInicial, soSinteticas, modo, livro.lancamentos])

  const dre = useMemo(() => {
    if (!estado) return null
    return calcularDre(estado, decisoes, periodo, livro.lancamentos)
  }, [estado, decisoes, periodo, livro.lancamentos])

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

  // EXCEL: exporta a aba que está na tela, já com o filtro de busca aplicado.
  // Balancete, Balancete Mensal e DRE saem no mesmo padrão (título, cabeçalho,
  // número como número, total em negrito).
  function exportarExcel(): void {
    const abas: AbaExcel[] = []
    const periodoTexto =
      modo === 'mensal' ? `Exercício ${ano}` : `${periodo.de || 'início'} a ${periodo.ate || 'fim'}`

    if (aba === 'dre' && dre) {
      abas.push({
        nome: 'DRE',
        titulo: 'DRE — Demonstração do Resultado',
        subtitulo: `${periodoTexto}${busca ? ` · filtro "${busca}"` : ''}`,
        // ORDEM IGUAL À DA TELA: Código, REDUZIDA, Descrição — a reduzida vem logo
        // depois do código, como ele pediu ("inserir as contas reduzidas depois do
        // código"). A linha de total acompanha a mesma ordem das colunas.
        colunas: [
          { titulo: 'Código', largura: 18 },
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Descrição', largura: 46 },
          { titulo: 'Valor', largura: 18, tipo: 'moeda' },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
        ],
        linhas: linhasDre.map((l) => [
          l.codigo,
          l.reduzida ?? null,
          l.descricao,
          num(l.valor),
          l.movimentos ?? null,
        ]),
        total: ['', '', 'TOTAL', num(dre.total.credito - dre.total.debito), dre.lancamentos],
      })
    } else if (modo === 'mensal' && mensal) {
      const colunas: ColunaExcel[] = [
        { titulo: 'Código', largura: 18 },
        { titulo: 'Descrição', largura: 40 },
        { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
        ...MESES_ABREV.map((m) => ({ titulo: m, largura: 13, tipo: 'moeda' as const })),
        { titulo: 'Total', largura: 16, tipo: 'moeda' as const },
      ]
      abas.push({
        nome: 'Balancete Mensal',
        titulo: 'Balancete Mensal',
        subtitulo: `Exercício ${ano}${busca ? ` · filtro "${busca}"` : ''}`,
        colunas,
        linhas: linhasMensal.map((l) => [
          l.codigo,
          l.descricao,
          l.reduzida ?? null,
          ...l.meses.map((m) => num(m.saldo)),
          num(l.totalSaldo),
        ]),
        total: [
          '',
          'TOTAL',
          '',
          ...mensal.totaisMes.map((m) => num(m.credito - m.debito)),
          num(mensal.totaisMes.reduce((a, m) => a + (m.credito - m.debito), 0)),
        ],
      })
    } else if (balancete) {
      abas.push({
        nome: 'Balancete',
        titulo: 'Balancete de Verificação',
        subtitulo: `${periodoTexto}${busca ? ` · filtro "${busca}"` : ''}`,
        colunas: [
          { titulo: 'Código', largura: 18 },
          { titulo: 'Descrição', largura: 48 },
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Tipo', largura: 10 },
          { titulo: 'Classe', largura: 12 },
          { titulo: 'Débito', largura: 18, tipo: 'moeda' },
          { titulo: 'Crédito', largura: 18, tipo: 'moeda' },
          { titulo: 'Saldo (C−D)', largura: 18, tipo: 'moeda' },
          { titulo: 'Movimentos', largura: 12, tipo: 'inteiro' },
        ],
        linhas: linhasBalancete.map((l) => [
          l.codigo,
          l.descricao,
          l.reduzida ?? null,
          l.sintetica ? 'Sintética' : 'Analítica',
          l.classe,
          num(l.debito),
          num(l.credito),
          num(l.saldo),
          l.movimentos,
        ]),
        total: [
          '',
          'TOTAL',
          '',
          '',
          '',
          num(balancete.total.debito),
          num(balancete.total.credito),
          num(balancete.total.credito - balancete.total.debito),
          balancete.lancamentos,
        ],
      })
    }

    if (abas.length === 0) {
      toast.error('Não há dados para exportar nesta aba.')
      return
    }

    // Leva também a DRE junto do Balancete, para ele ter os dois num arquivo só.
    if (aba !== 'dre' && dre) {
      abas.push({
        nome: 'DRE',
        titulo: 'DRE — Demonstração do Resultado',
        subtitulo: periodoTexto,
        colunas: [
          { titulo: 'Código', largura: 18 },
          { titulo: 'Descrição', largura: 46 },
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Valor', largura: 18, tipo: 'moeda' },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
        ],
        linhas: dre.linhas.map((l) => [
          l.codigo,
          l.descricao,
          l.reduzida ?? null,
          num(l.valor),
          l.movimentos ?? null,
        ]),
        total: ['', 'TOTAL', '', num(dre.total.credito - dre.total.debito), dre.lancamentos],
      })
    }

    baixarExcel(
      abas,
      nomeComData(modo === 'mensal' ? `Balancete Mensal ${ano}` : 'Balancete e DRE'),
    )
    toast.success(`${abas.length} aba(s) exportada(s) em Excel`)
  }

  return (
    <div className="w-full px-2 py-2">
      <Cabecalho
        titulo={modo === 'mensal' ? 'Balancete Mensal' : 'Balancete de Verificação e DRE'}
        descricao="Somas pela hierarquia do plano de contas · sintética recebe a soma das analíticas · busca pela reduzida"
        icone={Calculator}
        cor="verde"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo={modo === 'mensal' ? 'Balancete Mensal' : 'Balancete'} />
            <BotaoExcel aoGerar={exportarExcel} />
          </span>
        }
      />

      {/* Controles: modo, período, busca */}
      <Card className="mb-2">
        <CardContent className="flex flex-wrap items-end gap-2 pt-2 pb-2">
          <div>
            <Label className="text-[10px] uppercase text-slate-500">Modo</Label>
            <Select value={modo} onValueChange={(v) => setModo(v as Modo)}>
              <SelectTrigger className="h-7 w-[140px] text-[11px]">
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
                  className="h-7 w-[135px] text-[11px]"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-500">Até</Label>
                <Input
                  type="date"
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                  className="h-7 w-[135px] text-[11px]"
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
                className="h-7 w-[80px] text-[11px]"
              />
            </div>
          )}

          <div className="min-w-[170px] flex-1">
            <Label className="text-[10px] uppercase text-slate-500">
              Buscar (reduzida, código ou nome)
            </Label>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="ex.: 419 ou REFEIÇÃO"
                className="h-7 pl-6 text-[11px]"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[10px] text-slate-600">
            <input
              type="checkbox"
              checked={soSinteticas}
              onChange={(e) => setSoSinteticas(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            só analíticas
          </label>

          {/* Arredondamento: tira os centavos de todos os valores da tela */}
          <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[10px] text-slate-600">
            <input
              type="checkbox"
              checked={semDecimais}
              onChange={(e) => setSemDecimais(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            sem centavos (arredondar)
          </label>

          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[10px]"
            onClick={() => setMostrarSaldo((s) => !s)}
          >
            <Wallet className="mr-1 h-3 w-3" />
            Saldo inicial{temSaldoInicial ? ` (${Object.keys(saldoInicial).length})` : ''}
          </Button>
        </CardContent>
      </Card>

      {/* Saldo inicial */}
      {mostrarSaldo && (
        <Card className="mb-2 border-amber-200 bg-amber-50/50">
          <CardContent className="space-y-2 py-2">
            <p className="flex items-start gap-1.5 text-[10px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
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
                  className="h-7 w-[80px] text-[11px]"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-amber-800">Saldo inicial</Label>
                <Input
                  value={novoSaldo}
                  onChange={(e) => setNovoSaldo(e.target.value)}
                  placeholder="1000,00 ou -1000,00"
                  className="h-7 w-[140px] text-[11px]"
                />
              </div>
              <Button size="sm" className="h-7 text-[10px]" onClick={salvarSaldoInicial}>
                Gravar saldo
              </Button>
              {temSaldoInicial && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[10px]"
                  onClick={limparSaldos}
                >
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
                    {v.toLocaleString('pt-BR', {
                      minimumFractionDigits: casas,
                      maximumFractionDigits: casas,
                    })}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Indicadores */}
      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Débito total"
          valor={moeda(
            balancete?.total.debito ?? mensal?.totaisMes.reduce((a, m) => a + m.debito, 0) ?? 0,
            casas,
          )}
          detalhe="Partida (AD)"
          cor="indigo"
        />
        <Indicador
          rotulo="Crédito total"
          valor={moeda(
            balancete?.total.credito ?? mensal?.totaisMes.reduce((a, m) => a + m.credito, 0) ?? 0,
            casas,
          )}
          detalhe="Contra (AE)"
          cor="azul"
        />
        <Indicador
          rotulo="Lançamentos"
          valor={(balancete?.lancamentos ?? mensal?.lancamentos ?? 0).toLocaleString('pt-BR')}
          detalhe={modo === 'periodo' ? `${de || 'início'} a ${ate || 'fim'}` : `ano ${ano}`}
          cor="violeta"
        />
        <div
          className={`rounded-lg border px-2 py-1.5 shadow-sm ${
            conf?.igual === false
              ? 'border-rose-200 bg-rose-50'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <p className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-wide text-slate-600">
            {conf?.igual === false ? (
              <AlertTriangle className="h-3 w-3 text-rose-600" />
            ) : (
              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            )}
            Conferência
          </p>
          <p
            className={`text-[12px] font-bold ${
              conf?.igual === false ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {conf === null
              ? '—'
              : conf.igual
                ? 'Débito = Crédito'
                : `Diferença ${moeda(conf.diferenca, casas)}`}
          </p>
          <p className="text-[9px] text-slate-500">
            {temSaldoInicial ? 'com saldo inicial' : 'somente movimento do período'}
          </p>
        </div>
      </div>

      {/* Abas Balancete / DRE */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setAba('balancete')}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] ${
            aba === 'balancete' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-slate-700'
          }`}
        >
          <FileSpreadsheet className="h-3 w-3" /> Balancete de Verificação
        </button>
        <button
          type="button"
          onClick={() => setAba('dre')}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] ${
            aba === 'dre' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-slate-700'
          }`}
        >
          <CalendarDays className="h-3 w-3" /> DRE
        </button>
        <span className="ml-auto flex gap-1.5">
          {aba === 'balancete' && modo !== 'mensal' && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-[10px]"
              onClick={baixarBalancete}
            >
              <Download className="mr-1 h-3 w-3" /> Baixar balancete (CSV)
            </Button>
          )}
          {aba === 'dre' && (
            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={baixarDre}>
              <Download className="mr-1 h-3 w-3" /> Baixar DRE (CSV)
            </Button>
          )}
        </span>
      </div>

      {/* ---------------- BALANCETE ---------------- */}
      {aba === 'balancete' && modo !== 'mensal' && balancete && (
        <Card className="overflow-hidden">
          <div className="max-h-[68vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[1080px] text-[10px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Código</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-right">Reduzida</th>
                  <th className="text-left">Classe</th>
                  {/* SALDO INICIAL em coluna própria, e a conta que ele pediu:
                      Saldo Inicial + Débitos − Créditos = Saldo Final.
                      O sinal é o do razão: positivo = devedor. */}
                  <th className="text-right">Saldo Inicial</th>
                  <th className="text-right">Débito</th>
                  <th className="text-right">Crédito</th>
                  <th className="text-right">Saldo Final</th>
                  <th className="text-center">Nat.</th>
                </tr>
              </thead>
              <tbody>
                {linhasBalancete.map((l) => (
                  <tr key={l.codigo} className={l.sintetica ? 'bg-slate-50 font-semibold' : ''}>
                    <td
                      className="whitespace-nowrap font-mono text-[9px] text-slate-500"
                      style={{ paddingLeft: `${4 + (l.nivel - 1) * 7}px` }}
                    >
                      {l.codigo}
                    </td>
                    <td className="max-w-[300px] truncate" title={l.descricao}>
                      {l.descricao}
                      {l.sintetica && (
                        <span className="ml-1 rounded bg-slate-200 px-1 text-[8px] text-slate-600">
                          sintética
                        </span>
                      )}
                    </td>
                    <td className="text-right font-mono text-slate-600">
                      {/* CLIQUE NA REDUZIDA → RAZÃO já filtrado no exercício.
                          Conta sintética não abre razão (ela soma as filhas). */}
                      <ContaLink reduzida={l.reduzida} sintetica={l.sintetica} de={de} ate={ate} />
                    </td>
                    <td>
                      <span
                        className={`rounded px-1 text-[8px] font-semibold ${COR_CLASSE[l.classe]}`}
                      >
                        {l.classe}
                      </span>
                    </td>
                    {/* SALDO INICIAL — no sinal do razão (positivo = devedor), que é
                        como o valor foi informado na tela de Saldo Inicial. */}
                    <td className="whitespace-nowrap text-right font-mono text-slate-500">
                      {l.saldoInicial === 0 ? '—' : moeda(-l.saldoInicial, casas)}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono">
                      {l.debito === 0 ? '—' : moeda(l.debito, casas)}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono">
                      {l.credito === 0 ? '—' : moeda(l.credito, casas)}
                    </td>
                    {/* SALDO FINAL = Saldo Inicial + Débitos − Créditos. É a conta
                        básica que ele pediu, já calculada em calcularBalancete(). */}
                    <td
                      className={`whitespace-nowrap text-right font-mono font-semibold ${
                        l.saldoFinal < 0
                          ? 'text-indigo-700'
                          : l.saldoFinal > 0
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {l.saldoFinal === 0 ? '—' : moeda(-l.saldoFinal, casas)}
                    </td>
                    <td className="text-center text-[9px] text-slate-500">
                      {l.natureza === 'Devedora' ? 'D' : l.natureza === 'Credora' ? 'C' : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td colSpan={4} className="px-2 py-1 text-[10px] uppercase text-slate-700">
                    Total do período
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    {moeda(balancete.total.debito, casas)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    {moeda(balancete.total.credito, casas)}
                  </td>
                  <td
                    className={`whitespace-nowrap px-2 py-1 text-right font-mono ${
                      Math.abs(conf?.diferenca ?? 0) < 0.005 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {moeda(balancete.total.credito - balancete.total.debito, casas)}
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
          <div className="max-h-[68vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[1500px] text-[9px]">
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
                    <td className="max-w-[230px] truncate" title={`${l.codigo} ${l.descricao}`}>
                      <span className="font-mono text-[8px] text-slate-400">
                        <ContaLink
                          reduzida={l.reduzida}
                          sintetica={l.sintetica}
                          de={`${ano}-01-01`}
                          ate={`${ano}-12-31`}
                        >
                          {l.reduzida ?? ''}
                        </ContaLink>
                      </span>{' '}
                      {l.descricao}
                    </td>
                    {l.meses.map((m) => (
                      <td
                        key={m.mes}
                        className={`whitespace-nowrap text-right font-mono ${
                          m.saldo < 0
                            ? 'text-indigo-700'
                            : m.saldo > 0
                              ? 'text-amber-700'
                              : 'text-slate-300'
                        }`}
                        title={`D ${moeda(m.debito, casas)} · C ${moeda(m.credito, casas)}`}
                      >
                        {m.saldo === 0 ? '—' : compacto(m.saldo, casas)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap text-right font-mono font-bold">
                      {compacto(l.totalSaldo, casas)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td className="px-2 py-1 text-[10px] uppercase text-slate-700">Total</td>
                  {mensal.totaisMes.map((t, i) => (
                    <td
                      key={i}
                      className="whitespace-nowrap px-1 py-1 text-right font-mono text-[9px]"
                    >
                      {compacto(t.credito - t.debito, casas)}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-1 py-1 text-right font-mono text-[9px]">
                    {compacto(
                      mensal.totaisMes.reduce((a, t) => a + (t.credito - t.debito), 0),
                      casas,
                    )}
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
          <div className="max-h-[68vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[900px] text-[10px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Código</th>
                  {/* REDUZIDA DEPOIS DO CÓDIGO — pedido do Alberto:
                      "inserir as contas reduzidas depois do código, e que quando o
                       usuário clicar abre o razão da conta na tela, como feitos no
                       balanço patrimonial."
                      Mesmo comportamento do Balanço e do Balancete: a reduzida é
                      clicável e abre o Razão da conta já filtrado no período. */}
                  <th className="text-right">Reduzida</th>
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
                      className="whitespace-nowrap font-mono text-[9px] text-slate-500"
                      style={{ paddingLeft: `${4 + (l.nivel - 1) * 7}px` }}
                    >
                      {l.codigo}
                    </td>
                    {/* CLIQUE NA REDUZIDA → RAZÃO. Conta sintética não abre razão,
                        porque ela é a soma das filhas e não recebe lançamento. */}
                    <td className="whitespace-nowrap text-right font-mono text-slate-600">
                      <ContaLink
                        reduzida={l.reduzida ?? null}
                        sintetica={l.sintetica}
                        de={de}
                        ate={ate}
                      />
                    </td>
                    <td className="max-w-[420px] truncate" title={l.descricao}>
                      {l.descricao}
                    </td>
                    <td
                      className={`whitespace-nowrap text-right font-mono font-semibold ${
                        l.valor < 0
                          ? 'text-rose-700'
                          : l.valor > 0
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {l.valor === 0 ? '—' : moeda(l.valor, casas)}
                    </td>
                    <td className="text-right font-mono text-[9px] text-slate-500">
                      {l.movimentos || ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ================= COMPOSIÇÃO DE FECHAMENTO =================
              Pedido do Alberto: "no final faça a composição do total do Ativo em
              31/12/2026, na linha de baixo total do Passivo, na linha de baixo
              (Ativo − Passivo) Resultado, e aí pegue o Resultado final da conta de
              Resultado e totalize, e faça na linha de baixo
              (Ativo − Passivo) − (Resultado do DRE) tem que ser igual a zero."

              POR QUE ESSA CONTA FECHA (partida dobrada):
                Ativo + Despesas = Passivo + Receitas
                ⇒ Ativo − Passivo = Receitas − Despesas = Resultado
              Ou seja: a diferença entre o que a empresa TEM (Ativo) e o que ela DEVE
              (Passivo) é exatamente o resultado do exercício. Se não der zero na última
              linha, há lançamento sem os dois lados — e aí o número aponta o problema,
              em vez de escondê-lo.

              SINAL: uso as MAGNITUDES. `saldoFinal` é credor-positivo, então o Ativo
              (devedor) chega negativo e é exibido pelo seu valor absoluto. Assim as
              quatro linhas ficam legíveis para quem confere no papel. */}
          <ComposicaoFechamento balancete={balancete} dre={dre} casas={casas} dataFecho={ate} />
        </Card>
      )}

      <p className="mt-1.5 text-center text-[9px] text-slate-400">
        Somas pela hierarquia do plano: conta sintética (código .00000) recebe a soma das
        analíticas. Reduzida de conta sintética é desprezada, porque sintética não recebe
        lançamento. No DRE o saldo de abertura não entra: resultado é fluxo do exercício.
      </p>
    </div>
  )
}
