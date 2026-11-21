// Tela de exportação.
//
// Dois produtos, como o Alberto pediu:
//
//  1. BANCO INTEIRO em .xlsx — "da mesma forma que ele foi importado", com as 33
//     colunas na mesma ordem da planilha, mais Cli-For, Plano de Contas e as decisões.
//     Serve para guardar e conferir coluna a coluna contra o original.
//
//  2. LANÇAMENTOS CONTÁBEIS por período de data — para a contabilidade, no formato
//     Seq · Data · Partida · Contra · Conferência · Hist 9996 · Histórico Completo.
//     TODOS os lançamentos do banco estão liberados: não há trava por estar
//     incompleto; o que faltar sai vazio para o contador ver.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { CalendarRange, Database, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react'
import {
  useApp,
  exportarBancoXlsx,
  lancamentosContabeis,
  contabilCSV,
  contabilXlsx,
  baixarBlob,
  periodoDoBanco,
} from '@/lib/engine'

function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

export default function Exportar() {
  const { estado, decisoes } = useApp()
  const limite = useMemo(
    () => (estado ? periodoDoBanco(estado) : { min: null, max: null }),
    [estado],
  )

  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [marcarOrigem, setMarcarOrigem] = useState(true)
  const [ocupado, setOcupado] = useState<string | null>(null)

  const previsao = useMemo(() => {
    if (!estado) return []
    return lancamentosContabeis(estado, decisoes, { de, ate })
  }, [estado, decisoes, de, ate])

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

  async function baixarBanco(): Promise<void> {
    setOcupado('banco')
    try {
      const blob = await exportarBancoXlsx(estado!, decisoes, { marcarOrigem })
      const nome = `banco-${estado!.nomeArquivo.replace(/\.[^.]+$/, '')}-${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`
      baixarBlob(nome, blob)
      toast.success('Banco exportado em .xlsx')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao exportar o banco')
    } finally {
      setOcupado(null)
    }
  }

  async function baixarContabilXlsx(): Promise<void> {
    setOcupado('contxlsx')
    try {
      const blob = await contabilXlsx(previsao)
      baixarBlob(`contabil-${de || 'inicio'}_${ate || 'fim'}.xlsx`, blob)
      toast.success(`${previsao.length} lançamentos contábeis exportados`)
    } finally {
      setOcupado(null)
    }
  }

  function baixarContabilCSV(): void {
    const csv = contabilCSV(previsao)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    baixarBlob(`contabil-${de || 'inicio'}_${ate || 'fim'}.csv`, blob)
    toast.success(`${previsao.length} lançamentos contábeis exportados em CSV`)
  }

  const semPartida = previsao.filter((l) => l.partida === null).length
  const semContra = previsao.filter((l) => l.contra === null).length

  return (
    <div className="w-full px-3 py-6">
      <div className="mb-4">
        <h1 className="text-xl font-bold text-slate-900">Exportar</h1>
        <p className="text-xs text-slate-600">
          Banco completo em planilha e lançamentos contábeis por período.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* ---------------- banco inteiro ---------------- */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4" /> Banco de dados completo (.xlsx)
            </CardTitle>
            <CardDescription>
              Igual ao que foi importado: uma aba BD com as 33 colunas na mesma ordem da planilha,
              mais Cli-For, Plano de Contas e as suas decisões. Para guardar e conferir coluna a
              coluna.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs text-slate-600">
              <Badge variant="outline">
                {estado.bd.length.toLocaleString('pt-BR')} lançamentos
              </Badge>
              <Badge variant="outline">
                {estado.cliFor.length.toLocaleString('pt-BR')} no Cli-For
              </Badge>
              <Badge variant="outline">
                {estado.planoContas.length.toLocaleString('pt-BR')} contas
              </Badge>
              <Badge variant="outline">
                {Object.keys(decisoes).length.toLocaleString('pt-BR')} decisões suas
              </Badge>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
              <input
                type="checkbox"
                checked={marcarOrigem}
                onChange={(e) => setMarcarOrigem(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span className="text-slate-600">
                Incluir coluna <strong>“Origem do preenchimento”</strong> — mostra quais campos
                vieram do app (Partida/Contra, texto, Cli-For…) e quais já estavam na planilha.
              </span>
            </label>

            <Button onClick={() => void baixarBanco()} disabled={ocupado !== null}>
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {ocupado === 'banco' ? 'Montando…' : 'Baixar banco completo (.xlsx)'}
            </Button>
          </CardContent>
        </Card>

        {/* ---------------- contábil por período ---------------- */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarRange className="h-4 w-4" /> Lançamentos contábeis por período
            </CardTitle>
            <CardDescription>
              Formato da contabilidade: Seq · Data · Partida · Contra · Conferência · Hist 9996 ·
              Histórico Completo. Todos os lançamentos do banco estão liberados — o que faltar sai
              vazio, sem trava.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label htmlFor="de" className="text-[11px] text-slate-500">
                  De
                </Label>
                <Input
                  id="de"
                  type="date"
                  value={de}
                  min={limite.min ?? undefined}
                  max={limite.max ?? undefined}
                  onChange={(e) => setDe(e.target.value)}
                  className="h-9 w-[150px]"
                />
              </div>
              <div>
                <Label htmlFor="ate" className="text-[11px] text-slate-500">
                  Até
                </Label>
                <Input
                  id="ate"
                  type="date"
                  value={ate}
                  min={limite.min ?? undefined}
                  max={limite.max ?? undefined}
                  onChange={(e) => setAte(e.target.value)}
                  className="h-9 w-[150px]"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => {
                  setDe(limite.min ?? '')
                  setAte(limite.max ?? '')
                }}
              >
                Todo o período
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  setDe('')
                  setAte('')
                }}
              >
                Limpar
              </Button>
            </div>

            <p className="text-xs text-slate-500">
              Período do banco: {dataBR(limite.min)} a {dataBR(limite.max)}
            </p>

            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <p className="text-sm font-semibold text-slate-900">
                {previsao.length.toLocaleString('pt-BR')} lançamentos
                {de || ate ? ' no período' : ' (todos)'}
              </p>
              {(semPartida > 0 || semContra > 0) && (
                <p className="mt-1 text-[11px] text-amber-800">
                  {semPartida > 0 && `${semPartida} sem Partida`}
                  {semPartida > 0 && semContra > 0 && ' · '}
                  {semContra > 0 && `${semContra} sem Contra`} — vão sair vazios, sem travar a
                  exportação.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={baixarContabilCSV} disabled={previsao.length === 0}>
                <FileText className="mr-2 h-4 w-4" /> CSV da contabilidade
              </Button>
              <Button
                variant="outline"
                onClick={() => void baixarContabilXlsx()}
                disabled={previsao.length === 0 || ocupado !== null}
              >
                <Table2 className="mr-2 h-4 w-4" />
                {ocupado === 'contxlsx' ? 'Montando…' : 'XLSX da contabilidade'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Prévia dos primeiros lançamentos contábeis */}
      <Card className="mt-3">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4" /> Prévia ({Math.min(previsao.length, 20)} primeiros)
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] table-fixed text-left text-xs">
            <colgroup>
              <col className="w-[62px]" />
              <col className="w-[90px]" />
              <col className="w-[80px]" />
              <col className="w-[80px]" />
              <col className="w-[110px]" />
              <col className="w-[60px]" />
              <col />
            </colgroup>
            <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
              <tr>
                <th className="px-2 py-1.5 font-semibold">Seq</th>
                <th className="px-2 py-1.5 font-semibold">Data</th>
                <th className="px-2 py-1.5 font-semibold">Partida</th>
                <th className="px-2 py-1.5 font-semibold">Contra</th>
                <th className="px-2 py-1.5 text-right font-semibold">Conferência</th>
                <th className="px-2 py-1.5 font-semibold">Hist</th>
                <th className="px-2 py-1.5 font-semibold">Histórico Completo</th>
              </tr>
            </thead>
            <tbody>
              {previsao.slice(0, 20).map((l) => (
                <tr key={l.linhaBD} className="border-b border-slate-100 align-top">
                  <td className="px-2 py-1 font-mono">{l.seq}</td>
                  <td className="whitespace-nowrap px-2 py-1">{dataBR(l.data)}</td>
                  <td className="px-2 py-1 font-mono">{l.partida ?? '—'}</td>
                  <td className="px-2 py-1 font-mono">{l.contra ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    {l.conferencia === null
                      ? '—'
                      : l.conferencia.toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                  </td>
                  <td className="px-2 py-1">{l.hist}</td>
                  <td className="px-2 py-1">
                    <div
                      className="whitespace-normal break-words leading-snug"
                      style={{
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                      title={l.historicoCompleto}
                    >
                      {l.historicoCompleto || '—'}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  )
}
