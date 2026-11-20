// Tela de trabalho: uma linha da BD por cartão, mostrando TODOS os campos da linha
// (as 33 colunas), com destaque no que falta preencher. Nos campos vazios há busca
// de verdade — Plano de Contas para o Registro cc, Cli-For para CNPJ e Destino —
// e referências que explicam de onde o valor pode vir.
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
import {
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Search,
  Wand2,
} from 'lucide-react'
import CampoBusca from '@/components/CampoBusca'
import {
  useApp,
  linhasPendentes,
  salvarDecisao,
  salvarDecisoesEmLote,
  indiceDe,
  descricaoConta,
  type Campo,
  CAMPOS,
  COLUNA,
} from '@/lib/engine'
import { COLUNAS_BD, exibir, vazio, moeda, dataBR } from '@/lib/engine/colunas'

const ROTULO: Record<Campo, string> = {
  'TP Movimentos': 'TP Movimentos',
  Destino: 'Destino',
  'CNPJ/CPF': 'CNPJ/CPF',
  'Registro cc': 'Registro cc',
}

function LinhaDaTabela({
  rotulo,
  letra,
  valor,
  destaque,
  vazia,
}: {
  rotulo: string
  letra: string
  valor: string
  destaque?: boolean
  vazia?: boolean
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
        <span className="font-mono text-slate-300">{letra}</span>
        {rotulo}
      </dt>
      <dd
        className={`truncate text-sm ${
          vazia ? 'text-amber-700' : destaque ? 'font-semibold text-slate-900' : 'text-slate-700'
        }`}
        title={valor}
      >
        {valor}
      </dd>
    </div>
  )
}

export default function Pendentes({ embutido = false }: { embutido?: boolean } = {}) {
  const { estado, decisoes } = useApp()
  const [busca, setBusca] = useState('')
  const [soCampo, setSoCampo] = useState<string>('todos')
  const [limite, setLimite] = useState(30)
  const [aberta, setAberta] = useState<Set<number>>(new Set())

  const pendentes = useMemo(() => {
    if (!estado) return []
    let linhas = linhasPendentes(estado, decisoes)
    if (soCampo !== 'todos') linhas = linhas.filter((l) => l.pendentes.includes(soCampo as Campo))
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      linhas = linhas.filter((l) =>
        `${l.t ?? ''} ${l.emp ?? ''} ${l.n ?? ''} ${l.m ?? ''} ${l.linha}`
          .toLowerCase()
          .includes(q),
      )
    }
    return linhas
  }, [estado, decisoes, busca, soCampo])

  const indice = useMemo(() => (estado ? indiceDe(estado) : null), [estado])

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

  // Sugestões das rotinas 1 e 2 ainda não aceitas, por linha+campo
  const sugestoes = new Map<string, { valor: unknown; confianca: string; origem: string }>()
  for (const p of estado.resultado.rotina3) {
    if (p.sugestao === null || p.sugestao === undefined) continue
    sugestoes.set(`${p.linha}|${p.campo}`, {
      valor: p.sugestao,
      confianca: p.confianca,
      origem: p.origem,
    })
  }

  function aceitarTodas(): void {
    const novas: Array<{ linha: number; campo: Campo; valor: string }> = []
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

  function alternar(linha: number): void {
    setAberta((s) => {
      const n = new Set(s)
      if (n.has(linha)) n.delete(linha)
      else n.add(linha)
      return n
    })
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
            {pendentes.length.toLocaleString('pt-BR')} lançamentos com campo vazio. Cada cartão
            mostra a linha inteira; toque em ⚲ num campo vazio para buscar no Plano de Contas ou no
            Cli-For.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={aceitarTodas}>
            <Wand2 className="mr-2 h-4 w-4" /> Aceitar sugestões
          </Button>
          <Button asChild>
            <Link to="/lancamentos">
              <CheckCheck className="mr-2 h-4 w-4" /> Lançamentos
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
              placeholder="Buscar no Complemento planilha, empresa, CNPJ ou Destino"
              className="pl-8"
            />
          </div>
          <div className="min-w-[190px]">
            <Select value={soCampo} onValueChange={setSoCampo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os campos</SelectItem>
                {CAMPOS.map((c) => (
                  <SelectItem key={c} value={c}>
                    Falta {ROTULO[c]} ({COLUNA[c]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {pendentes.slice(0, limite).map((l) => {
          const expandida = aberta.has(l.linha)
          return (
            <Card key={l.linha} className="overflow-hidden">
              <CardContent className="space-y-3 py-3">
                {/* Cabeçalho: identificação rápida do lançamento */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge variant="outline">Linha {l.linha}</Badge>
                  {l.seq !== null && l.seq !== undefined && (
                    <Badge variant="outline" className="font-mono">
                      Seq {l.seq}
                    </Badge>
                  )}
                  <span>{dataBR(l.dt)}</span>
                  <span>·</span>
                  <span>{l.emp ?? '—'}</span>
                  <span>·</span>
                  <span>{l.tipo ?? '—'}</span>
                  {!vazio(l.ac) && (
                    <>
                      <span>·</span>
                      <span className="font-mono">R$ {moeda(l.ac)}</span>
                    </>
                  )}
                  <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                    falta {l.pendentes.length} de 4
                  </Badge>
                </div>

                {/* Os campos que pedimos consulta, sempre visíveis e editáveis */}
                <div className="grid gap-2 sm:grid-cols-2">
                  {CAMPOS.map((campo) => {
                    const valorAtual =
                      l[
                        campo === 'TP Movimentos'
                          ? 'l'
                          : campo === 'Destino'
                            ? 'm'
                            : campo === 'CNPJ/CPF'
                              ? 'n'
                              : 'o'
                      ]
                    const falta = l.pendentes.includes(campo)
                    const decorrido = descricaoConta(
                      indice!,
                      campo === 'Registro cc' ? valorAtual : null,
                    )
                    return (
                      <div key={campo} className="min-w-0">
                        <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          <span className="font-mono text-slate-300">{COLUNA[campo]}</span>
                          {ROTULO[campo]}
                        </span>
                        {falta ? (
                          <CampoBusca
                            estado={estado}
                            linha={l}
                            campo={campo}
                            aoEscolher={(v) =>
                              void salvarDecisao(estado, { linha: l.linha, campo, valor: v })
                            }
                          />
                        ) : (
                          <div className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2">
                            <span className="truncate text-sm font-medium text-slate-800">
                              {String(valorAtual ?? '—')}
                            </span>
                            {decorrido && (
                              <span className="truncate text-xs text-slate-500">· {decorrido}</span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* O Complemento planilha é a chave de tudo: fica sempre à vista */}
                <div className="rounded-md bg-slate-50 px-2 py-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    T · Complemento planilha
                  </span>
                  <p className="text-sm text-slate-900">{l.t || '(vazio)'}</p>
                </div>

                <button
                  type="button"
                  onClick={() => alternar(l.linha)}
                  className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  {expandida ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  {expandida ? 'Ocultar' : 'Ver'} todos os campos da linha
                </button>

                {expandida && (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 sm:grid-cols-3 lg:grid-cols-4">
                    {COLUNAS_BD.filter(
                      (c) => !['l', 'm', 'n', 'o', 't'].includes(c.campo as string),
                    ).map((col) => (
                      <LinhaDaTabela
                        key={col.letra}
                        rotulo={col.rotulo}
                        letra={col.letra}
                        valor={exibir(col, l)}
                        vazia={vazio(l[col.campo])}
                        destaque={col.campo === 'pc' || col.campo === 'af'}
                      />
                    ))}
                  </dl>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {pendentes.length > limite && (
        <div className="mt-4 text-center">
          <Button variant="outline" onClick={() => setLimite((n) => n + 50)}>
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
              <Link to="/lancamentos">
                Ver lançamentos <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
