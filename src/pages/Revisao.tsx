// Tela de revisão: tudo o que o sistema gravou, com cor por origem, para avaliar e
// corrigir — e embaixo as dúvidas (abaixo de 50%) esperando o "Concordo".
//
// É a tela que fecha o ciclo pedido:
//  1. os campos se cruzam e o que passa de 50% é gravado como chance provável;
//  2. o que fica abaixo de 50% vira dúvida e aparece aqui para decidir;
//  3. tudo que foi gravado aparece com cor diferente por origem, para avaliar depois;
//  4. qualquer valor pode ser alterado com um clique.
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
import { ArrowLeft, Check, CheckCheck, HelpCircle, Pencil, Search, ThumbsUp, X } from 'lucide-react'
import CampoBusca from '@/components/CampoBusca'
import {
  useApp,
  bdResolvida,
  resumoTratamento,
  salvarDecisao,
  salvarDecisoesEmLote,
  propostasParaConfirmar,
  indiceDe,
  descricaoConta,
  CORES_ORIGEM,
  CAMPOS,
  COLUNA,
  type Campo,
  type Origem,
} from '@/lib/engine'
import { dataBR, moeda } from '@/lib/engine/colunas'

const VALOR_DO_CAMPO: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

type Aba = 'gravados' | 'duvidas'

export default function Revisao() {
  const { estado, decisoes } = useApp()
  const [aba, setAba] = useState<Aba>('gravados')
  const [soOrigem, setSoOrigem] = useState<string>('todas')
  const [busca, setBusca] = useState('')
  const [limite, setLimite] = useState(40)
  const [editando, setEditando] = useState<string | null>(null)

  const linhas = useMemo(() => (estado ? bdResolvida(estado, decisoes) : []), [estado, decisoes])
  const resumo = useMemo(
    () => (estado ? resumoTratamento(estado, decisoes) : null),
    [estado, decisoes],
  )
  // Uma única passagem: percorrer 21.959 linhas duas vezes travaria a troca de aba.
  const propostas = useMemo(
    () => (estado ? propostasParaConfirmar(estado, decisoes) : []),
    [estado, decisoes],
  )
  const duvidas = useMemo(() => propostas.filter((p) => p.faixa === 'duvida'), [propostas])
  const indice = useMemo(() => (estado ? indiceDe(estado) : null), [estado])

  if (!estado || !resumo) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-slate-600">Importe a planilha primeiro.</p>
        <Button asChild className="mt-4">
          <Link to="/">Voltar</Link>
        </Button>
      </div>
    )
  }

  // Linhas que têm algum valor preenchido pelo sistema (para avaliar).
  const comValores = linhas.filter(
    (l) => Object.keys(l.origemPorCampo).length > 0 && l.pendentes.length < 4,
  )

  const filtradas = comValores.filter((l) => {
    if (soOrigem !== 'todas') {
      const tem = Object.values(l.origemPorCampo).some((o) => o === soOrigem)
      if (!tem) return false
    }
    if (!busca.trim()) return true
    const q = busca.trim().toLowerCase()
    return `${l.t ?? ''} ${l.emp ?? ''} ${l.linha} ${l.n ?? ''}`.toLowerCase().includes(q)
  })

  function aplicarTodasDuvidas() {
    const novas = duvidas.map((d) => ({
      linha: d.linha,
      campo: d.campo,
      valor: d.valor,
    }))
    if (novas.length === 0) {
      toast.info('Nenhuma dúvida na lista.')
      return
    }
    void salvarDecisoesEmLote(estado!, novas)
    toast.success(`${novas.length} dúvidas confirmadas`)
  }

  function confirmar(p: { linha: number; campo: Campo; valor: string }) {
    void salvarDecisao(estado!, p)
    toast.success('Confirmado')
  }

  const legendas = (Object.keys(CORES_ORIGEM) as Origem[]).filter((o) => resumo.porOrigem[o] > 0)

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <Link to="/" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Início
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Revisão dos valores gravados</h1>
      <p className="text-sm text-slate-600">
        Cada valor tem a cor da sua origem. Confira, e clique no lápis para corrigir o que estiver
        errado — a correção vale na exportação e ensina o sistema para as próximas.
      </p>

      {/* Legenda das cores, com a quantidade de cada origem */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Legenda das cores</CardTitle>
          <CardDescription>
            {resumo.total.toLocaleString('pt-BR')} lançamentos ·{' '}
            {resumo.camposPendentes.toLocaleString('pt-BR')} campos ainda vazios
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {legendas.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => {
                setAba('gravados')
                setSoOrigem(soOrigem === o ? 'todas' : o)
              }}
              className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${CORES_ORIGEM[o].classe} ${
                soOrigem === o ? 'ring-2 ring-slate-400' : ''
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${CORES_ORIGEM[o].ponto}`} />
              {CORES_ORIGEM[o].rotulo}
              <span className="font-mono">{resumo.porOrigem[o].toLocaleString('pt-BR')}</span>
            </button>
          ))}
          {soOrigem !== 'todas' && (
            <button
              type="button"
              onClick={() => setSoOrigem('todas')}
              className="rounded border px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              limpar filtro ✕
            </button>
          )}
        </CardContent>
      </Card>

      {/* Abas */}
      <div className="mt-4 flex gap-2">
        <Button
          variant={aba === 'gravados' ? 'default' : 'outline'}
          onClick={() => setAba('gravados')}
        >
          <CheckCheck className="mr-2 h-4 w-4" /> Gravados (
          {comValores.length.toLocaleString('pt-BR')})
        </Button>
        <Button
          variant={aba === 'duvidas' ? 'default' : 'outline'}
          onClick={() => setAba('duvidas')}
        >
          <HelpCircle className="mr-2 h-4 w-4" /> Dúvidas ({duvidas.length.toLocaleString('pt-BR')})
        </Button>
      </div>

      {aba === 'gravados' && (
        <>
          <Card className="mt-4 mb-4">
            <CardContent className="flex flex-wrap items-end gap-3 pt-5">
              <div className="relative min-w-[240px] flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por Complemento planilha, empresa, CNPJ ou linha"
                  className="pl-8"
                />
              </div>
              <p className="pb-2 text-sm text-slate-500">
                {filtradas.length.toLocaleString('pt-BR')} linhas
              </p>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {filtradas.slice(0, limite).map((l) => (
              <Card key={l.linha}>
                <CardContent className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge variant="outline">Linha {l.linha}</Badge>
                    <span>{dataBR(l.dt)}</span>
                    <span>·</span>
                    <span>{l.emp ?? '—'}</span>
                    <span>·</span>
                    <span>{l.tipo ?? '—'}</span>
                    {typeof l.ac === 'number' && (
                      <>
                        <span>·</span>
                        <span className="font-mono">R$ {moeda(l.ac)}</span>
                      </>
                    )}
                    <span className="truncate text-slate-400">{l.t ?? '(sem complemento)'}</span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {CAMPOS.map((campo) => {
                      const chave = `${l.linha}|${campo}`
                      const origem = l.origemPorCampo[campo]
                      const valor = l[VALOR_DO_CAMPO[campo]]
                      const editandoAqui = editando === chave
                      const desc =
                        campo === 'Registro cc' && indice ? descricaoConta(indice, valor) : null

                      if (editandoAqui) {
                        return (
                          <div key={campo} className="min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                                <span className="font-mono text-slate-300">{COLUNA[campo]}</span>{' '}
                                {campo}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditando(null)}
                                className="text-slate-400 hover:text-slate-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <CampoBusca
                              estado={estado}
                              linha={l}
                              campo={campo}
                              aoEscolher={(v) => {
                                void salvarDecisao(estado, { linha: l.linha, campo, valor: v })
                                setEditando(null)
                              }}
                            />
                          </div>
                        )
                      }

                      return (
                        <div key={campo} className="min-w-0">
                          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            <span className="font-mono text-slate-300">{COLUNA[campo]}</span>{' '}
                            {campo}
                          </span>
                          <div
                            className={`flex h-9 items-center gap-1.5 rounded-md border px-2 ${
                              origem ? CORES_ORIGEM[origem].classe : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <span className="truncate text-sm font-medium">
                              {valor === null || valor === undefined || String(valor).trim() === ''
                                ? 'vazio'
                                : String(valor)}
                            </span>
                            {desc && <span className="truncate text-xs opacity-70">· {desc}</span>}
                            <span className="ml-auto flex shrink-0 items-center gap-1">
                              {origem && (
                                <span className="text-[10px] opacity-70">
                                  {CORES_ORIGEM[origem].rotulo}
                                  {l.probabilidadePorCampo[campo] !== undefined &&
                                    ` ${Math.round((l.probabilidadePorCampo[campo] as number) * 100)}%`}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setEditando(chave)}
                                className="rounded p-1 hover:bg-white/60"
                                title="Corrigir este valor"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filtradas.length > limite && (
            <div className="mt-4 text-center">
              <Button variant="outline" onClick={() => setLimite((n) => n + 50)}>
                Mostrar mais ({(filtradas.length - limite).toLocaleString('pt-BR')} restantes)
              </Button>
            </div>
          )}
          {filtradas.length === 0 && (
            <Card>
              <CardContent className="py-10 text-center text-sm text-slate-500">
                Nenhuma linha com valor desta origem.
              </CardContent>
            </Card>
          )}
        </>
      )}

      {aba === 'duvidas' && (
        <>
          <Card className="mt-4 mb-4 border-amber-200 bg-amber-50/60">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-amber-900">
                <HelpCircle className="h-4 w-4" /> Abaixo de 50% — decide você
              </CardTitle>
              <CardDescription className="text-amber-800">
                Estas não foram gravadas por falta de certeza. Ao confirmar, a decisão é gravada e
                passa a valer na exportação e no aprendizado.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button onClick={aplicarTodasDuvidas}>
                <ThumbsUp className="mr-2 h-4 w-4" /> Concordo com todas ({duvidas.length})
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {duvidas.slice(0, limite).map((d) => (
              <Card key={`${d.id}`}>
                <CardContent className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge variant="outline">Linha {d.linha}</Badge>
                    <span>{dataBR(d.contexto.data)}</span>
                    <span>·</span>
                    <span>{d.contexto.empresa ?? '—'}</span>
                    <span>·</span>
                    <span>{d.contexto.tipo ?? '—'}</span>
                    <Badge className="bg-amber-100 text-amber-800">
                      {Math.round(d.probabilidade * 100)}%
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-700">
                    {d.contexto.complemento ?? '(sem complemento)'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 px-2 py-1.5">
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                      {COLUNA[d.campo]} · {d.campo}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{d.valor}</span>
                    {d.descricao && (
                      <span className="truncate text-xs text-slate-600">· {d.descricao}</span>
                    )}
                    <span className="ml-auto flex gap-2">
                      <Button size="sm" onClick={() => confirmar(d)}>
                        <Check className="mr-1 h-3.5 w-3.5" /> Concordo
                      </Button>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">{d.motivo}</p>
                  {d.sinais.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-slate-500">
                      {d.sinais.map((s) => (
                        <li key={s.fonte}>
                          · <strong>{s.fonte}</strong> → {s.valor}: {s.detalhe}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {duvidas.length === 0 && (
            <Card className="border-green-200 bg-green-50">
              <CardContent className="py-10 text-center text-sm text-green-800">
                Nenhuma dúvida pendente.
              </CardContent>
            </Card>
          )}
        </>
      )}

      {propostas.length > 0 && (
        <p className="mt-6 text-center text-xs text-slate-400">
          {propostas.filter((p) => p.faixa === 'provavel').length.toLocaleString('pt-BR')} valores
          gravados por cruzamento acima de 50%
        </p>
      )}
    </div>
  )
}
