import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArrowLeft, Download } from 'lucide-react'
import { CAMPOS, type Campo } from '@/lib/engine'
import { lerEstado, lerDecisoes } from '@/lib/engine/estado'

const KEY: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

function moeda(v: number | null | undefined): string {
  if (v === null || v === undefined) return '0,00'
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function dataBR(iso: string | null | undefined): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

export default function Lancamentos() {
  const estado = lerEstado()

  const linhas = useMemo(() => {
    if (!estado) return []
    const decisoes = lerDecisoes()
    return estado.bd.map((r, i) => {
      const faltando = CAMPOS.filter((c) => {
        const v = r[KEY[c]]
        const vazio = v === null || v === undefined || String(v).trim() === ''
        return vazio && !decisoes[`${r.linha}|${c}`]
      })
      return {
        seq: String(i + 1).padStart(4, '0'),
        data: dataBR(r.dt),
        partida: r.ad ?? '',
        contra: r.ae ?? '',
        conferencia: moeda(r.ac),
        hist: '9996',
        historico: r.af ?? '',
        situacao: faltando.length === 0 ? 'Completo' : `Pendente (${faltando.length})`,
        pendentes: faltando,
        linha: r.linha,
      }
    })
  }, [estado])

  function exportarCSV() {
    const cabecalho = [
      'Seq',
      'Data',
      'Partida',
      'Contra',
      'Conferencia',
      'Hist',
      'Historico Completo',
      'Situacao',
      'Linha BD',
    ]
    const corpo = linhas.map((l) => [
      l.seq,
      l.data,
      l.partida,
      l.contra,
      l.conferencia.replace(/\./g, '').replace(',', '.'),
      l.hist,
      `"${(l.historico ?? '').replace(/"/g, '""')}"`,
      l.situacao,
      l.linha,
    ])
    const csv = [cabecalho.join(';'), ...corpo.map((r) => r.join(';'))].join('\n')
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'lancamentos_contabeis.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!estado) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-slate-600">Carregue a planilha primeiro.</p>
        <Button asChild className="mt-4">
          <Link to="/">Voltar</Link>
        </Button>
      </div>
    )
  }

  const pendentes = linhas.filter((l) => l.pendentes.length > 0)
  const totalConferencia = estado.bd.reduce((a, r) => a + (r.ac ?? 0), 0)

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Lançamentos contábeis</h1>
          <p className="text-sm text-slate-600">
            Partida e Contra do Plano de Contas · Hist fixo 9996 · Conferência em R$ ·{' '}
            {linhas.length} lançamentos
          </p>
        </div>
        <Button onClick={exportarCSV} variant="outline">
          <Download className="mr-2 h-4 w-4" /> Exportar CSV
        </Button>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Lançamentos</CardDescription>
            <CardTitle className="text-2xl">{linhas.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Soma da conferência</CardDescription>
            <CardTitle className="text-2xl">R$ {moeda(totalConferencia)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Com pendência</CardDescription>
            <CardTitle className="text-2xl">{pendentes.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {pendentes.length > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50/50">
          <CardHeader>
            <CardTitle className="text-base">Pendentes — {pendentes.length} linhas</CardTitle>
            <CardDescription>
              Cada linha abaixo ainda tem campo vazio. Resolva na revisão para ela sair desta lista.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {pendentes.slice(0, 50).map((l) => (
              <div key={l.linha} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="outline">Linha {l.linha}</Badge>
                <span className="text-slate-600">{l.data}</span>
                <span className="text-slate-500">
                  falta:{' '}
                  <span className="font-medium text-amber-800">{l.pendentes.join(', ')}</span>
                </span>
              </div>
            ))}
            {pendentes.length > 50 && (
              <p className="pt-2 text-xs text-slate-500">
                Mostrando 50 de {pendentes.length}. O CSV traz todas.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tabela completa</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-2 py-2">Seq</th>
                <th className="px-2 py-2">Data</th>
                <th className="px-2 py-2">Partida</th>
                <th className="px-2 py-2">Contra</th>
                <th className="px-2 py-2 text-right">Conferência</th>
                <th className="px-2 py-2">Hist</th>
                <th className="px-2 py-2">Histórico Completo</th>
                <th className="px-2 py-2">Situação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.slice(0, 500).map((l) => (
                <tr key={l.linha} className="border-b border-slate-100">
                  <td className="px-2 py-1 font-mono text-xs">{l.seq}</td>
                  <td className="whitespace-nowrap px-2 py-1">{l.data}</td>
                  <td className="px-2 py-1">{l.partida}</td>
                  <td className="px-2 py-1">{l.contra}</td>
                  <td className="px-2 py-1 text-right font-mono">{l.conferencia}</td>
                  <td className="px-2 py-1">{l.hist}</td>
                  <td
                    className="max-w-[420px] truncate px-2 py-1 text-slate-600"
                    title={l.historico}
                  >
                    {l.historico}
                  </td>
                  <td className="px-2 py-1">
                    <span
                      className={
                        l.pendentes.length === 0 ? 'text-green-700' : 'font-medium text-amber-700'
                      }
                    >
                      {l.situacao}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {linhas.length > 500 && (
            <p className="pt-3 text-xs text-slate-500">
              Mostrando 500 de {linhas.length} linhas na tela. O CSV traz todas.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
