// Tela de trabalho: uma linha da BD por cartão, com TODOS os campos pedidos juntos.
//
// O Alberto pediu os campos lado a lado, na ordem da planilha, para decidir olhando
// tudo de uma vez:
//   L  TP Movimentos        (preenche)
//   M  Destino              (preenche)
//   N  CNPJ/CPF             (preenche — OPCIONAL)
//   O  Registro cc          (preenche)
//   R  Plano Contas         (consulta)
//   S  Histórico            (consulta)
//   T  Complemento planilha (consulta — a chave de tudo)
//   U  Pagto/Recto          (consulta)
//
// CNPJ/CPF NÃO conta como pendência (regra do Alberto): existem pagamentos e
// recebimentos que são despesa ou receita, sem fornecedor nem cliente; nesses casos
// a contabilização é determinada só pela conta do Registro cc, digitada à mão.
// Ele fica visível e preenchível, mas nunca é cobrado.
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
  Pencil,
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
  contaFormatada,
  descricaoConta,
  liberarLinhaPersistente,
  bloquearLinhaPersistente,
  quantosIguais,
  CORES_ORIGEM,
  type Campo,
  CAMPOS_OBRIGATORIOS,
} from '@/lib/engine'
import { COLUNAS_BD, exibir, vazio, moeda, dataBR } from '@/lib/engine/colunas'

type ChaveLinha = 'l' | 'm' | 'n' | 'o' | 'pc' | 's' | 'u' | 't'

interface DefCampo {
  letra: string
  rotulo: string
  chave: ChaveLinha
  // 'preenche' = campo que o Alberto edita · 'consulta' = só leitura, para decidir
  tipo: 'preenche' | 'consulta'
  campo?: Campo
  opcional?: boolean
  // true = esta coluna mostra só a conta reduzida (419), sem o texto do plano
  reduzida?: boolean
}

// A ordem segue a planilha (L, M, N, O, R, S, T, U), para o olho acompanhar a BD.
const CAMPOS_TELA: DefCampo[] = [
  { letra: 'L', rotulo: 'TP Movimentos', chave: 'l', tipo: 'preenche', campo: 'TP Movimentos' },
  { letra: 'M', rotulo: 'Destino', chave: 'm', tipo: 'preenche', campo: 'Destino' },
  {
    letra: 'N',
    rotulo: 'CNPJ/CPF',
    chave: 'n',
    tipo: 'preenche',
    campo: 'CNPJ/CPF',
    opcional: true,
  },
  { letra: 'O', rotulo: 'Registro cc', chave: 'o', tipo: 'preenche', campo: 'Registro cc' },
  // Coluna só de leitura, antes do Plano Contas: mostra a conta reduzida (419) e
  // deixa o R mostrar apenas o texto ("CC- REFEIÇÃO"), como na planilha.
  // É ajuda visual para preencher — não grava nada e não toca em fórmula nenhuma.
  { letra: '', rotulo: 'Conta reduzida', chave: 'o', tipo: 'consulta', reduzida: true },
  { letra: 'R', rotulo: 'Plano Contas', chave: 'pc', tipo: 'consulta' },
  { letra: 'S', rotulo: 'Histórico', chave: 's', tipo: 'consulta' },
  { letra: 'T', rotulo: 'Complemento planilha', chave: 't', tipo: 'consulta' },
  { letra: 'U', rotulo: 'Pagto/Recto', chave: 'u', tipo: 'consulta' },
]

export default function Pendentes({ embutido = false }: { embutido?: boolean } = {}) {
  const { estado, decisoes, liberados } = useApp()
  const [busca, setBusca] = useState('')
  const [soCampo, setSoCampo] = useState<string>('todos')
  const [limite, setLimite] = useState(25)
  const [aberta, setAberta] = useState<Set<number>>(new Set())
  const [editando, setEditando] = useState<string | null>(null)

  const pendentes = useMemo(() => {
    if (!estado) return []
    let linhas = linhasPendentes(estado, decisoes, liberados)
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
  }, [estado, decisoes, liberados, busca, soCampo])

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

  function confirmarAutomatico(linha: number, campo: Campo, valor: unknown): void {
    if (valor === null || valor === undefined) return
    void salvarDecisao(estado!, { linha, campo, valor: String(valor) })
    toast.success('Confirmado')
  }

  // "Gravar do jeito que está": libera a linha mesmo sem TP/Destino/CNPJ.
  // O Registro cc é a única exigência — sem a conta não há contabilização.
  //
  // GRAVA TODOS OS IGUAIS DE UMA VEZ: se existem outros lançamentos com o mesmo
  // Complemento planilha + empresa + tipo ainda pendentes, eles são liberados junto.
  // O valor da conferência não conta, porque dois pagamentos do mesmo fornecedor
  // são iguais para efeito de classificação.
  function gravarComoEsta(l: (typeof pendentes)[number]): void {
    const registroVazio = l.o === null || l.o === undefined || String(l.o).trim() === ''
    if (registroVazio) {
      toast.error('Informe o Registro cc antes de gravar: é a conta que contabiliza o lançamento.')
      setEditando(`${l.linha}|Registro cc`)
      return
    }

    const pendentesSet = new Set(pendentes.map((p) => p.linha))
    const { iguais } = quantosIguais(estado!.bd, l, pendentesSet, 'Registro cc')

    // Persiste no banco: sem isto, a próxima importação apagava a gravação.
    void liberarLinhaPersistente(estado!, l.linha)
    for (const outro of iguais) void liberarLinhaPersistente(estado!, outro.linha)

    if (iguais.length > 0) {
      toast.success(
        `Linha ${l.linha} gravada, e mais ${iguais.length} ${iguais.length === 1 ? 'lançamento igual' : 'lançamentos iguais'} de uma vez`,
      )
    } else {
      toast.success(`Linha ${l.linha} gravada como está`)
    }
  }

  return (
    <div className="w-full px-3 py-3">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2">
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
            {pendentes.length.toLocaleString('pt-BR')} lançamentos esperando. Todos os campos da
            linha ficam juntos: os quatro de preenchimento e os quatro de consulta. O CNPJ/CPF é
            opcional — despesa e receita podem não ter fornecedor nem cliente, e aí quem manda é o
            Registro cc.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={aceitarTodas}>
            <Wand2 className="mr-2 h-4 w-4" /> Aceitar sugestões
          </Button>
          <Button asChild>
            <Link to="/revisao">
              <CheckCheck className="mr-2 h-4 w-4" /> Revisar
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
          <div className="min-w-[200px]">
            <Select value={soCampo} onValueChange={setSoCampo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os campos</SelectItem>
                {CAMPOS_OBRIGATORIOS.map((c) => (
                  <SelectItem key={c} value={c}>
                    Falta {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {pendentes.slice(0, limite).map((l) => {
          const expandida = aberta.has(l.linha)
          return (
            <Card key={l.linha} className="overflow-hidden">
              <CardContent className="space-y-3 py-3">
                {/* Cabeçalho: identificação do lançamento */}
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
                    falta {l.pendentes.length} de {CAMPOS_OBRIGATORIOS.length}
                  </Badge>
                </div>

                {/* TODOS os campos juntos, na ordem da planilha.
                    Grid mais largo (4 colunas em tela grande) para o texto dos campos
                    de consulta não ficar espremido. */}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {CAMPOS_TELA.map((def) => {
                    const valor = l[def.chave]
                    const preencher = def.tipo === 'preenche'
                    const campo = def.campo
                    const falta = campo ? l.pendentes.includes(campo) : false
                    const origem = campo ? l.origemPorCampo[campo] : undefined
                    const chaveEdit = campo ? `${l.linha}|${campo}` : ''
                    const desc =
                      campo === 'Registro cc' && indice ? descricaoConta(indice, valor) : null

                    // Cabeçalho do campo
                    const cabecalho = (
                      <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        <span className="font-mono text-slate-300">{def.letra}</span>
                        <span className="truncate">{def.rotulo}</span>
                        {def.opcional && (
                          <span className="shrink-0 normal-case text-[9px] text-slate-400">
                            opcional
                          </span>
                        )}
                        {origem && (
                          <span
                            className={`ml-auto shrink-0 rounded px-1 text-[9px] ${CORES_ORIGEM[origem].classe}`}
                            title={campo ? (l.motivoPorCampo[campo] ?? '') : ''}
                          >
                            {CORES_ORIGEM[origem].rotulo}
                          </span>
                        )}
                        {preencher && valor !== null && valor !== undefined && !falta && (
                          <button
                            type="button"
                            onClick={() => setEditando(chaveEdit)}
                            className="ml-auto shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-800"
                            title="Corrigir este valor"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )

                    // Campo de preenchimento vazio ou em edição: busca de verdade
                    if (preencher && campo) {
                      const vazioAgora = vazio(valor)
                      if (falta || vazioAgora || editando === chaveEdit) {
                        return (
                          <div key={`${def.letra}-${def.rotulo}`} className="min-w-0">
                            {cabecalho}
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
                      // Já preenchido: mostra o valor, colorido pela origem
                      return (
                        <div key={`${def.letra}-${def.rotulo}`} className="min-w-0">
                          {cabecalho}
                          <div
                            className={`flex h-9 items-center gap-1.5 rounded-md border px-2 ${
                              origem ? CORES_ORIGEM[origem].classe : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <span className="truncate text-sm font-medium text-slate-800">
                              {campo === 'Registro cc'
                                ? (contaFormatada(indice!, valor) ?? String(valor ?? ''))
                                : String(valor ?? '')}
                            </span>
                            {desc && campo !== 'Registro cc' && (
                              <span className="truncate text-xs opacity-70">· {desc}</span>
                            )}
                          </div>
                        </div>
                      )
                    }

                    // Campo de consulta: só leitura, sempre visível.
                    //
                    // A coluna "Conta reduzida" mostra SÓ o número (419) e o Plano Contas
                    // mostra SÓ o texto ("CC- REFEIÇÃO"), como na planilha. É ajuda para
                    // preencher: nada disto é gravado e nenhuma fórmula é tocada.
                    const textoConsulta = def.reduzida
                      ? vazio(l.o)
                        ? '—'
                        : String(Math.trunc(Number(l.o)))
                      : def.chave === 'pc'
                        ? vazio(valor)
                          ? '—'
                          : String(valor)
                        : vazio(valor)
                          ? '—'
                          : String(valor)

                    return (
                      <div key={`${def.letra}-${def.rotulo}`} className="min-w-0">
                        {cabecalho}
                        <div
                          className={`rounded-md border px-2 py-1.5 ${
                            def.reduzida
                              ? 'border-emerald-200 bg-emerald-50'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <p
                            className={`line-clamp-2 text-sm ${
                              textoConsulta === '—'
                                ? 'text-slate-400'
                                : def.reduzida
                                  ? 'font-mono font-semibold text-emerald-900'
                                  : 'text-slate-800'
                            }`}
                            title={textoConsulta === '—' ? '' : textoConsulta}
                          >
                            {textoConsulta}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Sugestões do sistema ainda não aceitas, para resolver num clique */}
                {l.pendentes.some((c) => sugestoes.get(`${l.linha}|${c}`)) && (
                  <div className="rounded-md border border-blue-100 bg-blue-50/60 p-2">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                      Sugestão do sistema
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {l.pendentes.map((campo) => {
                        const s = sugestoes.get(`${l.linha}|${campo}`)
                        if (!s) return null
                        return (
                          <button
                            key={campo}
                            type="button"
                            onClick={() => confirmarAutomatico(l.linha, campo, s.valor)}
                            className="flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-1 text-xs hover:bg-blue-50"
                          >
                            <CheckCheck className="h-3 w-3 text-blue-600" />
                            <strong>{campo}:</strong> {String(s.valor)}
                            <span className="text-[10px] text-slate-400">
                              {s.confianca.toLowerCase()}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Ação principal: gravar mesmo faltando TP/Destino/CNPJ.
                    Exige o Registro cc, que é a conta que contabiliza. */}
                <div className="flex flex-wrap items-center gap-2 border-t pt-2">
                  <Button
                    size="sm"
                    onClick={() => gravarComoEsta(l)}
                    disabled={l.pendentes.length === 0}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
                    Gravar do jeito que está
                  </Button>
                  {(() => {
                    if (l.pendentes.length === 0) return null
                    if (l.pendentes.includes('Registro cc')) {
                      return (
                        <span className="text-xs text-slate-500">
                          informe o Registro cc para liberar
                        </span>
                      )
                    }
                    const pendSet = new Set(pendentes.map((p) => p.linha))
                    const { iguais } = quantosIguais(estado.bd, l, pendSet, 'Registro cc')
                    return (
                      <span className="text-xs text-slate-500">
                        vai gravar sem{' '}
                        {l.pendentes.map((c) => c.replace('CNPJ/CPF', 'CNPJ')).join(', ')}
                        {iguais.length > 0 && (
                          <>
                            {' '}
                            ·{' '}
                            <strong className="text-emerald-700">
                              +{iguais.length} {iguais.length === 1 ? 'igual' : 'iguais'} de uma vez
                            </strong>
                          </>
                        )}
                      </span>
                    )
                  })()}
                  <button
                    type="button"
                    onClick={() => alternar(l.linha)}
                    className="ml-auto flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    {expandida ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    {expandida ? 'Ocultar' : 'Ver'} os outros campos (33 colunas)
                  </button>
                </div>

                {expandida && (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 sm:grid-cols-3 lg:grid-cols-4">
                    {COLUNAS_BD.filter(
                      (c) =>
                        !['l', 'm', 'n', 'o'].includes(c.campo as string) &&
                        !['pc', 's', 't', 'u'].includes(c.campo as string),
                    ).map((col) => (
                      <div key={col.letra} className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          <span className="font-mono text-slate-300">{col.letra}</span>
                          {col.rotulo}
                        </dt>
                        <dd
                          className={`truncate text-sm ${
                            vazio(l[col.campo]) ? 'text-slate-400' : 'text-slate-700'
                          }`}
                          title={exibir(col, l)}
                        >
                          {exibir(col, l)}
                        </dd>
                      </div>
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
