// Histórico de tudo que entrou, mudou ou saiu do banco, por lote de importação.
import { useEffect, useState } from 'react'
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
import { ArrowLeft, Search } from 'lucide-react'
import {
  historicoRecente,
  contarLancamentos,
  contarHistorico,
  ultimaSincronizacao,
} from '@/lib/engine/db-bridge'
import type { RegistroHistorico } from '@/lib/engine/db'

const COR: Record<string, string> = {
  inserido: 'bg-green-100 text-green-800',
  alterado: 'bg-amber-100 text-amber-800',
  excluido: 'bg-red-100 text-red-800',
}

export default function Historico() {
  const [eventos, setEventos] = useState<RegistroHistorico[]>([])
  const [filtro, setFiltro] = useState('todos')
  const [busca, setBusca] = useState('')
  const [totais, setTotais] = useState({ lancamentos: 0, eventos: 0 })
  const [ultima, setUltima] = useState<Awaited<ReturnType<typeof ultimaSincronizacao>>>(null)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let vivo = true
    void (async () => {
      const [ev, lanc, hist, ult] = await Promise.all([
        historicoRecente(1000),
        contarLancamentos(),
        contarHistorico(),
        ultimaSincronizacao(),
      ])
      if (!vivo) return
      setEventos(ev)
      setTotais({ lancamentos: lanc, eventos: hist })
      setUltima(ult)
      setCarregando(false)
    })()
    return () => {
      vivo = false
    }
  }, [])

  const visiveis = eventos.filter((e) => {
    if (filtro !== 'todos' && e.tipo !== filtro) return false
    if (!busca.trim()) return true
    const q = busca.toLowerCase()
    return `${e.chave} ${e.campo} ${e.valorAnterior ?? ''} ${e.valorNovo ?? ''} ${e.lote}`
      .toLowerCase()
      .includes(q)
  })

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <Link to="/" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Início
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Histórico de alterações</h1>
      <p className="text-sm text-slate-600">
        Tudo que foi inserido, alterado ou excluído nas importações, guardado no seu navegador.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Lançamentos no banco</CardDescription>
            <CardTitle className="text-2xl">{totais.lancamentos.toLocaleString('pt-BR')}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Eventos registrados</CardDescription>
            <CardTitle className="text-2xl">{totais.eventos.toLocaleString('pt-BR')}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Última importação</CardDescription>
            <CardTitle className="text-base">
              {ultima
                ? `${ultima.inseridos} novos · ${ultima.alterados} alterados · ${ultima.excluidos} excluídos`
                : 'nenhuma ainda'}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="mt-4 mb-4">
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por chave, campo, valor ou lote"
              className="pl-8"
            />
          </div>
          <div className="min-w-[160px]">
            <Select value={filtro} onValueChange={setFiltro}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Tudo</SelectItem>
                <SelectItem value="inserido">Inseridos</SelectItem>
                <SelectItem value="alterado">Alterados</SelectItem>
                <SelectItem value="excluido">Excluídos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {carregando ? (
        <p className="py-10 text-center text-sm text-slate-500">Carregando o histórico…</p>
      ) : visiveis.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-500">
            Nenhum evento ainda. Importe uma planilha para começar o histórico.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-2 py-2">Quando</th>
                  <th className="px-2 py-2">Lote</th>
                  <th className="px-2 py-2">Tipo</th>
                  <th className="px-2 py-2">Chave</th>
                  <th className="px-2 py-2">Campo</th>
                  <th className="px-2 py-2">Antes</th>
                  <th className="px-2 py-2">Depois</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100">
                    <td className="whitespace-nowrap px-2 py-1 text-xs text-slate-500">
                      {new Date(e.quando).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-2 py-1 font-mono text-xs">{e.lote}</td>
                    <td className="px-2 py-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${COR[e.tipo] ?? ''}`}
                      >
                        {e.tipo}
                      </span>
                    </td>
                    <td className="px-2 py-1 font-mono text-xs">{e.chave}</td>
                    <td className="px-2 py-1">{e.campo}</td>
                    <td
                      className="max-w-[180px] truncate px-2 py-1 text-slate-500"
                      title={e.valorAnterior ?? ''}
                    >
                      {e.valorAnterior ?? '—'}
                    </td>
                    <td className="max-w-[180px] truncate px-2 py-1" title={e.valorNovo ?? ''}>
                      {e.valorNovo ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
      {visiveis.length > 0 && (
        <p className="mt-3 text-center text-xs text-slate-400">
          Mostrando os {visiveis.length.toLocaleString('pt-BR')} eventos mais recentes.
        </p>
      )}
    </div>
  )
}
