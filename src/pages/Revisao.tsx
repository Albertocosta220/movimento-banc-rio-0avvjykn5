import { useEffect, useMemo, useState } from 'react'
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
import { ArrowLeft, ArrowRight, Check, Search, RotateCcw } from 'lucide-react'
import { listasPorCampo, CAMPOS, type Campo, type Pendencia } from '@/lib/engine'
import { lerEstado, lerDecisoes, salvarDecisoes, type Decisao } from '@/lib/engine/estado'

const CONFIANCA: Record<string, string> = {
  Alta: 'bg-green-100 text-green-800',
  Média: 'bg-amber-100 text-amber-800',
  Baixa: 'bg-slate-100 text-slate-700',
}

export default function Revisao() {
  const [decisoes, setDecisoes] = useState<Record<string, Decisao>>({})
  const [filtroCampo, setFiltroCampo] = useState<string>('todos')
  const [busca, setBusca] = useState('')
  const estado = lerEstado()

  useEffect(() => {
    setDecisoes(lerDecisoes())
  }, [])

  function registrar(p: Pendencia, valor: string) {
    const chave = `${p.linha}|${p.campo}`
    const proximo = { ...decisoes, [chave]: { linha: p.linha, campo: p.campo, valor } }
    setDecisoes(proximo)
    salvarDecisoes(proximo)
  }

  function desfazer(p: Pendencia) {
    const chave = `${p.linha}|${p.campo}`
    const proximo = { ...decisoes }
    delete proximo[chave]
    setDecisoes(proximo)
    salvarDecisoes(proximo)
  }

  const listas = useMemo(
    () => (estado ? listasPorCampo(estado.bd) : ({} as Record<Campo, string[]>)),
    [estado],
  )

  const pendentes = useMemo(() => {
    if (!estado) return []
    return estado.resultado.rotina3.filter((p) => {
      if (filtroCampo !== 'todos' && p.campo !== filtroCampo) return false
      if (!busca) return true
      const alvo = `${p.t ?? ''} ${p.sugestao ?? ''} ${p.linha}`.toLowerCase()
      return alvo.includes(busca.toLowerCase())
    })
  }, [estado, filtroCampo, busca])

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

  const total = estado.resultado.rotina3.length
  const feitas = Object.keys(decisoes).length

  function aceitarSugeridas() {
    if (!estado) return
    const proximo = { ...decisoes }
    let n = 0
    for (const p of estado.resultado.rotina3) {
      const chave = `${p.linha}|${p.campo}`
      if (proximo[chave]) continue
      if (p.sugestao === null || p.sugestao === undefined || p.confianca === 'Baixa') continue
      proximo[chave] = { linha: p.linha, campo: p.campo, valor: String(p.sugestao) }
      n++
    }
    setDecisoes(proximo)
    salvarDecisoes(proximo)
    toast.success(`${n} sugestões aceitas`)
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/"
            className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Revisão de pendências</h1>
          <p className="text-sm text-slate-600">
            {feitas} de {total} campos revisados. A sugestão vem das rotinas 1 e 2.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={aceitarSugeridas} variant="outline">
            <Check className="mr-2 h-4 w-4" /> Aceitar confiança alta e média
          </Button>
          <Button asChild>
            <Link to="/exportar">
              Aplicar na planilha <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <div className="min-w-[180px]">
            <label className="mb-1 block text-xs font-medium text-slate-500">Campo</label>
            <Select value={filtroCampo} onValueChange={setFiltroCampo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os campos</SelectItem>
                {CAMPOS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-[240px] flex-1">
            <label className="mb-1 block text-xs font-medium text-slate-500">Buscar</label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Complemento planilha, valor ou linha"
                className="pl-8"
              />
            </div>
          </div>
          <p className="pb-2 text-sm text-slate-500">{pendentes.length} linhas</p>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {pendentes.slice(0, 300).map((p) => {
          const chave = `${p.linha}|${p.campo}`
          const escolhido = decisoes[chave]
          const lista = listas[p.campo] ?? []
          return (
            <Card key={chave} className={escolhido ? 'border-green-300 bg-green-50/40' : ''}>
              <CardContent className="grid gap-3 py-3 md:grid-cols-[auto_1fr_240px_auto]">
                <div className="flex flex-col gap-1 text-xs text-slate-500">
                  <Badge variant="outline">Linha {p.linha}</Badge>
                  <span>{p.dt ?? '—'}</span>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900" title={p.t ?? ''}>
                    {p.t || '(sem Complemento planilha)'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Campo <span className="font-semibold text-slate-700">{p.campo}</span>
                    {p.sugestao !== null && p.sugestao !== undefined && (
                      <>
                        {' · sugestão: '}
                        <span className="font-medium text-blue-700">{String(p.sugestao)}</span>
                      </>
                    )}
                    {p.confianca && (
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${CONFIANCA[p.confianca] ?? ''}`}
                      >
                        {p.confianca}
                      </span>
                    )}
                    <span className="ml-2 text-slate-400">{p.origem}</span>
                  </p>
                </div>
                <Select value={escolhido?.valor ?? ''} onValueChange={(v) => registrar(p, v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolher da lista" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {p.sugestao !== null && p.sugestao !== undefined && (
                      <SelectItem value={String(p.sugestao)}>
                        ★ {String(p.sugestao)} (sugestão)
                      </SelectItem>
                    )}
                    {lista.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => desfazer(p)}
                  disabled={!escolhido}
                  title="Desfazer"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>
      {pendentes.length > 300 && (
        <p className="mt-4 text-center text-sm text-slate-500">
          Mostrando as 300 primeiras. Use o filtro ou a busca para chegar nas demais.
        </p>
      )}
    </div>
  )
}
