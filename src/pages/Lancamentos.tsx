// Tela de lançamentos: mostra o status de cada lançamento da BD, os pendentes,
// e no fim gera a exportação para a contabilidade e para a planilha.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { ArrowLeft, Download, FileCode2, FileText, History, Search } from 'lucide-react'
import { useApp, bdResolvida } from '@/lib/engine'
import { gerarVBA, gerarDados, montarAplicacoes, baixar } from '@/lib/engine/exportar'

function moeda(v: number | null | undefined): string {
  if (v === null || v === undefined) return '0,00'
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function dataBR(iso: string | null | undefined): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

type Filtro = 'pendentes' | 'completos' | 'todos'

export default function Lancamentos() {
  const { estado, decisoes } = useApp()
  const [filtro, setFiltro] = useState<Filtro>('pendentes')
  const [busca, setBusca] = useState('')
  const [limite, setLimite] = useState(100)

  const linhas = useMemo(() => (estado ? bdResolvida(estado, decisoes) : []), [estado, decisoes])

  const visiveis = useMemo(() => {
    let out = linhas
    if (filtro === 'pendentes') out = out.filter((l) => l.pendentes.length > 0)
    else if (filtro === 'completos') out = out.filter((l) => l.pendentes.length === 0)
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      out = out.filter((l) =>
        `${l.t ?? ''} ${l.emp ?? ''} ${l.m ?? ''} ${l.linha}`.toLowerCase().includes(q),
      )
    }
    return out
  }, [linhas, filtro, busca])

  if (!estado) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-slate-600">Importe a planilha primeiro.</p>
        <Button asChild className="mt-4">
          <Link to="/">Voltar</Link>
        </Button>
      </div>
    )
  }

  const totalPend = linhas.filter((l) => l.pendentes.length > 0).length
  const totalConf = linhas.length - totalPend
  const somaConferencia = linhas.reduce((a, l) => a + (l.ac ?? 0), 0)

  // Exportação para a contabilidade: Seq 0001..., data dd/mm/aaaa, Partida, Contra,
  // Conferência em R$, Hist fixo 9996, Histórico Completo em texto.
  function exportarContabilidade() {
    const cab = [
      'Seq',
      'Data',
      'Partida',
      'Contra',
      'Conferencia',
      'Hist',
      'Historico Completo',
      'Linha BD',
    ]
    const corpo = visiveis.map((l, i) => [
      String(i + 1).padStart(4, '0'),
      dataBR(l.dt),
      l.ad ?? '',
      l.ae ?? '',
      moeda(l.ac).replace(/\./g, '').replace(',', '.'),
      '9996',
      `"${(l.af ?? '').replace(/"/g, '""')}"`,
      l.linha,
    ])
    const csv = [cab.join(';'), ...corpo.map((r) => r.join(';'))].join('\r\n')
    baixar('lancamentos_contabilidade.csv', `\ufeff${csv}`, 'text/csv')
    toast.success(`${visiveis.length} lançamentos exportados`)
  }

  function exportarPlanilha() {
    const apps = montarAplicacoes(estado!, decisoes, true)
    if (apps.length === 0) {
      toast.info('Nada para aplicar na planilha.')
      return
    }
    baixar('AplicarBD.bas', gerarVBA(apps), 'text/plain')
    setTimeout(() => baixar('movimento_dados.txt', gerarDados(apps), 'text/plain'), 400)
    toast.success(`${apps.length} valores para aplicar na planilha`)
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-5">
        <Link
          to="/"
          className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Início
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Lançamentos</h1>
        <p className="text-sm text-slate-600">
          {totalPend.toLocaleString('pt-BR')} pendentes · {totalConf.toLocaleString('pt-BR')}{' '}
          completos · soma da conferência R$ {moeda(somaConferencia)}
        </p>
      </div>

      <Card className="mb-4">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4" /> Exportar
          </CardTitle>
          <CardDescription>
            A exportação para a contabilidade usa a lista filtrada abaixo. A macro aplica as
            decisões na sua planilha original, sem tocar em nenhuma fórmula.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={exportarContabilidade}>
            <FileText className="mr-2 h-4 w-4" /> Planilha da contabilidade (CSV)
          </Button>
          <Button variant="outline" onClick={exportarPlanilha}>
            <FileCode2 className="mr-2 h-4 w-4" /> Aplicar na planilha (macro)
          </Button>
          <Button asChild variant="ghost">
            <Link to="/historico">
              <History className="mr-2 h-4 w-4" /> Histórico
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por complemento, empresa, destino ou linha"
              className="pl-8"
            />
          </div>
          <div className="min-w-[160px]">
            <Select value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pendentes">Só pendentes</SelectItem>
                <SelectItem value="completos">Só completos</SelectItem>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="pb-2 text-sm text-slate-500">
            {visiveis.length.toLocaleString('pt-BR')} linhas
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-2 py-2">Seq</th>
                <th className="px-2 py-2">Data</th>
                <th className="px-2 py-2">Empresa</th>
                <th className="px-2 py-2">Complemento planilha</th>
                <th className="px-2 py-2">TP Mov.</th>
                <th className="px-2 py-2">Destino</th>
                <th className="px-2 py-2">CNPJ/CPF</th>
                <th className="px-2 py-2">Reg.</th>
                <th className="px-2 py-2 text-right">Conferência</th>
                <th className="px-2 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.slice(0, limite).map((l) => (
                <tr key={l.linha} className="border-b border-slate-100">
                  <td className="px-2 py-1 font-mono text-xs">{l.seq}</td>
                  <td className="whitespace-nowrap px-2 py-1">{dataBR(l.dt)}</td>
                  <td className="px-2 py-1">{l.emp}</td>
                  <td className="max-w-[280px] truncate px-2 py-1" title={l.t ?? ''}>
                    {l.t}
                  </td>
                  <td className="max-w-[150px] truncate px-2 py-1">{l.l}</td>
                  <td className="max-w-[150px] truncate px-2 py-1">{l.m}</td>
                  <td className="whitespace-nowrap px-2 py-1">{l.n}</td>
                  <td className="px-2 py-1">{l.o}</td>
                  <td className="px-2 py-1 text-right font-mono">{moeda(l.ac)}</td>
                  <td className="px-2 py-1">
                    {l.pendentes.length === 0 ? (
                      <span className="text-green-700">Completo</span>
                    ) : (
                      <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                        Falta {l.pendentes.length}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {visiveis.length > limite && (
        <div className="mt-4 text-center">
          <Button variant="outline" onClick={() => setLimite((n) => n + 200)}>
            Mostrar mais ({(visiveis.length - limite).toLocaleString('pt-BR')} restantes)
          </Button>
        </div>
      )}
    </div>
  )
}
