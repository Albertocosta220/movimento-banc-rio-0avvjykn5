// Tela principal de trabalho: só os lançamentos que ainda têm campo vazio.
// Cada linha mostra os campos pendentes com lista suspensa; ao escolher, a linha
// é atualizada na hora e sai da lista quando não falta mais nada.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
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
import { ArrowLeft, CheckCheck, Search, Wand2 } from 'lucide-react'
import {
  useApp,
  listasPorCampo,
  linhasPendentes,
  salvarDecisao,
  salvarDecisoesEmLote,
  type Campo,
  CAMPOS,
} from '@/lib/engine'

const ROTULO: Record<Campo, string> = {
  'TP Movimentos': 'TP Movimentos',
  Destino: 'Destino',
  'CNPJ/CPF': 'CNPJ/CPF',
  'Registro cc': 'Registro cc',
}

export default function Pendentes({ embutido = false }: { embutido?: boolean } = {}) {
  const { estado, decisoes } = useApp()
  const [busca, setBusca] = useState('')
  const [soCampo, setSoCampo] = useState<string>('todos')
  const [limite, setLimite] = useState(50)

  const listas = useMemo(
    () => (estado ? listasPorCampo(estado.bd) : ({} as Record<Campo, string[]>)),
    [estado],
  )

  const pendentes = useMemo(() => {
    if (!estado) return []
    let linhas = linhasPendentes(estado, decisoes)
    if (soCampo !== 'todos') {
      linhas = linhas.filter((l) => l.pendentes.includes(soCampo as Campo))
    }
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      linhas = linhas.filter(
        (l) =>
          `${l.t ?? ''} ${l.emp ?? ''} ${l.linha}`.toLowerCase().includes(q) ||
          l.pendentes.some((c) =>
            String(
              l[
                c === 'TP Movimentos' ? 'l' : c === 'Destino' ? 'm' : c === 'CNPJ/CPF' ? 'n' : 'o'
              ] ?? '',
            )
              .toLowerCase()
              .includes(q),
          ),
      )
    }
    return linhas
  }, [estado, decisoes, busca, soCampo])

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

  // Sugestões das rotinas 1 e 2 que ainda não foram aceitas, por linha+campo
  const sugestoes = new Map<string, { valor: unknown; confianca: string; origem: string }>()
  for (const p of estado.resultado.rotina3) {
    if (p.sugestao === null || p.sugestao === undefined) continue
    sugestoes.set(`${p.linha}|${p.campo}`, {
      valor: p.sugestao,
      confianca: p.confianca,
      origem: p.origem,
    })
  }

  function aceitarTodas() {
    if (!estado) return
    const novas = []
    for (const l of pendentes) {
      for (const campo of l.pendentes) {
        const s = sugestoes.get(`${l.linha}|${campo}`)
        if (!s || s.confianca === 'Baixa') continue
        novas.push({ linha: l.linha, campo, valor: String(s.valor) })
      }
    }
    if (novas.length === 0) {
      toast.info('Nenhuma sugestão de confiança alta ou média nesta lista.')
      return
    }
    void salvarDecisoesEmLote(estado!, novas)
    toast.success(`${novas.length} campos preenchidos com a sugestão`)
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          {!embutido && (
            <Link
              to="/"
              className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" /> Início
            </Link>
          )}
          <h1
            className={
              embutido
                ? 'text-xl font-bold text-slate-900'
                : 'mt-2 text-2xl font-bold text-slate-900'
            }
          >
            {embutido ? 'Lançamentos pendentes' : 'Tratar pendentes'}
          </h1>
          <p className="text-sm text-slate-600">
            {pendentes.length.toLocaleString('pt-BR')} lançamentos com campo vazio. Escolha um valor
            e a linha sai da lista.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={aceitarTodas}>
            <Wand2 className="mr-2 h-4 w-4" /> Aceitar sugestões
          </Button>
          <Button asChild>
            <Link to="/lancamentos">
              <CheckCheck className="mr-2 h-4 w-4" /> Ver lançamentos
            </Link>
          </Button>
        </div>
      </div>

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar no Complemento planilha, empresa ou linha"
              className="pl-8"
            />
          </div>
          <div className="min-w-[180px]">
            <Select value={soCampo} onValueChange={setSoCampo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os campos</SelectItem>
                {CAMPOS.map((c) => (
                  <SelectItem key={c} value={c}>
                    Falta {ROTULO[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {pendentes.slice(0, limite).map((l) => (
          <Card key={l.linha}>
            <CardContent className="space-y-3 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge variant="outline">Linha {l.linha}</Badge>
                <span>{l.dt ? l.dt.split('-').reverse().join('/') : '—'}</span>
                <span>·</span>
                <span>{l.emp ?? '—'}</span>
                <span>·</span>
                <span>{l.tipo ?? '—'}</span>
                {l.pendentes.length > 1 && (
                  <Badge variant="secondary">{l.pendentes.length} campos vazios</Badge>
                )}
              </div>
              <p className="text-sm text-slate-900">{l.t || '(sem Complemento planilha)'}</p>

              <div className="grid gap-2 sm:grid-cols-2">
                {l.pendentes.map((campo) => {
                  const s = sugestoes.get(`${l.linha}|${campo}`)
                  const lista = listas[campo] ?? []
                  return (
                    <div key={campo} className="flex items-center gap-2">
                      <span className="w-28 shrink-0 text-xs font-medium text-slate-500">
                        {ROTULO[campo]}
                      </span>
                      <Select
                        onValueChange={(v) =>
                          void salvarDecisao(estado!, { linha: l.linha, campo, valor: v })
                        }
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder={s ? `★ ${String(s.valor)}` : 'Escolher'} />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          {s && (
                            <SelectItem value={String(s.valor)}>
                              ★ {String(s.valor)} — sugestão {s.confianca.toLowerCase()}
                            </SelectItem>
                          )}
                          {lista.slice(0, 400).map((v) => (
                            <SelectItem key={v} value={v}>
                              {v}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {pendentes.length > limite && (
        <div className="mt-4 text-center">
          <Button variant="outline" onClick={() => setLimite((n) => n + 100)}>
            Mostrar mais ({(pendentes.length - limite).toLocaleString('pt-BR')} restantes)
          </Button>
        </div>
      )}
      {pendentes.length === 0 && (
        <Card className="border-green-200 bg-green-50">
          <CardContent className="py-10 text-center">
            <CheckCheck className="mx-auto mb-2 h-8 w-8 text-green-700" />
            <p className="font-medium text-green-900">Nada pendente neste filtro.</p>
            <p className="mt-1 text-sm text-green-800">
              Vá para os lançamentos para gerar a exportação da contabilidade.
            </p>
            <Button asChild className="mt-4" variant="outline">
              <Link to="/lancamentos">Ver lançamentos</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
