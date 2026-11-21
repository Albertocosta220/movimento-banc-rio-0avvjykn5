// TELA DE LANÇAMENTOS — um lançamento por vez, no formato da planilha.
//
// O que o Alberto pediu:
//  - as 33 colunas da BD (A..AG) dispostas como na planilha, em 3 faixas de
//    cabeçalho (dados bancários · dados da nota · plano de contas · contabilização);
//  - botões de voltar e próximo, e "Nro do Lançamento" para ir direto a um número;
//  - todos os campos editáveis, com opções de ALTERAR, GRAVAR e EXCLUIR, sempre
//    atualizando o banco;
//  - abaixo, uma lista de 100 lançamentos: 50 antes e 50 depois do atual, para
//    enxergar o contexto sem sair da tela.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Database,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react'
import CampoBusca from '@/components/CampoBusca'
import {
  useApp,
  bdResolvida,
  salvarDecisao,
  indiceDe,
  contaFormatada,
  descricaoConta,
  desfazerDecisao,
  salvarBackup,
  CORES_ORIGEM,
  type Campo,
  CAMPOS,
} from '@/lib/engine'
import { gravarExcluido, restaurarExcluido, todasExcluidas } from '@/lib/engine/db'
import { dataBR, moeda, vazio } from '@/lib/engine/colunas'

// Campos que o Alberto edita e que vão para a planilha.
const EDITAVEIS: Array<{ campo: Campo; letra: string; chave: 'l' | 'm' | 'n' | 'o' }> = [
  { campo: 'TP Movimentos', letra: 'L', chave: 'l' },
  { campo: 'Destino', letra: 'M', chave: 'm' },
  { campo: 'CNPJ/CPF', letra: 'N', chave: 'n' },
  { campo: 'Registro cc', letra: 'O', chave: 'o' },
]

// Faixas do cabeçalho, como na planilha (linha 30 da BD).
const FAIXAS = [
  {
    titulo: 'DADOS BANCÁRIOS',
    colunas: [
      'Seq',
      'Contas Principal',
      'Empresa',
      'Conc',
      'Status',
      'Tipo',
      'Mês',
      'Data',
      'Dia',
      'Contas Bancárias',
      'Conta Corrente',
    ],
  },
  { titulo: 'DADOS DA NOTA FISCAL', colunas: ['TP Mov.', 'Destino', 'CNPJ/CPF', 'Registro cc'] },
  {
    titulo: 'PLANO DE CONTAS',
    colunas: [
      'DOC',
      'Complemento',
      'Plano Contas',
      'Histórico',
      'Complemento planilha',
      'Pagto/Recto',
    ],
  },
  {
    titulo: 'CONTABILIZAÇÃO',
    colunas: ['Recebimento', 'Pagamentos', 'Vl. Fiscal', 'Conferência', 'Partida', 'Contra'],
  },
]

const JANELA = 50 // 50 antes + o atual + 50 depois

export default function LancamentoUnico() {
  const { estado, decisoes, liberados } = useApp()
  const [posicao, setPosicao] = useState(0)
  const [busca, setBusca] = useState('')
  const [numero, setNumero] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [excluidos, setExcluidos] = useState<Set<string>>(new Set())
  const topo = useRef<HTMLDivElement>(null)

  // Carrega a lista de excluídos do banco.
  useEffect(() => {
    void (async () => {
      const ex = await todasExcluidas()
      setExcluidos(new Set(ex.map((e) => e.seq)))
    })()
  }, [estado])

  const linhas = useMemo(
    () => (estado ? bdResolvida(estado, decisoes, liberados) : []),
    [estado, decisoes, liberados],
  )

  // Busca por número/seq, empresa, complemento ou CNPJ — e escolhe como início.
  const filtradas = useMemo(() => {
    if (!busca.trim()) return linhas
    const q = busca.trim().toLowerCase()
    return linhas.filter((l) =>
      `${l.seq ?? ''} ${l.linha} ${l.emp ?? ''} ${l.t ?? ''} ${l.n ?? ''} ${l.m ?? ''}`
        .toLowerCase()
        .includes(q),
    )
  }, [linhas, busca])

  const atual = filtradas[posicao]
  const indice = useMemo(() => (estado ? indiceDe(estado) : null), [estado])

  // Janela de 100: 50 antes e 50 depois do lançamento atual.
  const janela = useMemo(() => {
    const inicio = Math.max(0, posicao - JANELA)
    const fim = Math.min(filtradas.length, posicao + JANELA + 1)
    return filtradas.slice(inicio, fim).map((l, i) => ({ l, pos: inicio + i }))
  }, [filtradas, posicao])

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

  if (!atual) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500">
          Nenhum lançamento encontrado para “{busca}”.
        </CardContent>
      </Card>
    )
  }

  const chaveAtual = String(atual.seq ?? atual.linha)
  const estaExcluido = excluidos.has(chaveAtual)

  function ir(delta: number, absoluto?: number): void {
    const alvo = absoluto !== undefined ? absoluto : posicao + delta
    if (alvo < 0 || alvo >= filtradas.length) return
    setPosicao(alvo)
    setEditando(null)
    topo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // "Nro do Lançamento": vai direto para o Seq (ou a linha) indicado.
  function irParaNumero(): void {
    const n = numero.trim()
    if (!n) return
    const achou = filtradas.findIndex((l) => String(l.seq ?? '') === n || String(l.linha) === n)
    if (achou < 0) {
      toast.error(`Não encontrei o lançamento ${n}.`)
      return
    }
    ir(0, achou)
    setNumero('')
  }

  function gravar(campo: Campo, valor: string): void {
    void salvarDecisao(estado!, { linha: atual!.linha, campo, valor })
    setEditando(null)
    toast.success(`${campo} atualizado e salvo no banco`)
  }

  function desfazer(campo: Campo): void {
    void desfazerDecisao(estado!, atual!.linha, campo)
    setEditando(null)
    toast.success(`${campo} voltou ao valor original`)
  }

  function excluir(): void {
    const seq = String(atual!.seq ?? atual!.linha)
    void gravarExcluido(seq, 'excluído na tela de lançamentos')
    setExcluidos((s) => new Set(s).add(seq))
    void salvarBackup(estado!.nomeArquivo, true)
    toast.success(`Lançamento ${seq} excluído (pode restaurar)`)
  }

  function restaurar(): void {
    const seq = String(atual!.seq ?? atual!.linha)
    void restaurarExcluido(seq)
    setExcluidos((s) => {
      const n = new Set(s)
      n.delete(seq)
      return n
    })
    toast.success(`Lançamento ${seq} restaurado`)
  }

  // Uma célula do lançamento: rótulo, letra da coluna e valor.
  function Celula({
    letra,
    rotulo,
    valor,
    campo,
  }: {
    letra: string
    rotulo: string
    valor: string
    campo?: Campo
  }) {
    const chave = campo ? `${atual!.linha}|${campo}` : ''
    const aberto = campo ? editando === chave : false
    const editavel = Boolean(campo)
    const origem = campo ? atual!.origemPorCampo[campo] : undefined
    const desc = campo === 'Registro cc' && indice ? descricaoConta(indice, valor) : null

    return (
      <div className="min-w-0 border-b border-r border-slate-200 p-1.5">
        <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
          <span className="font-mono text-slate-300">{letra}</span>
          <span className="truncate">{rotulo}</span>
          {origem && (
            <span
              className={`ml-auto shrink-0 rounded px-1 text-[9px] ${CORES_ORIGEM[origem].classe}`}
            >
              {CORES_ORIGEM[origem].rotulo}
            </span>
          )}
        </dt>

        {aberto && campo ? (
          <div className="mt-0.5">
            <CampoBusca
              estado={estado!}
              linha={atual!}
              campo={campo}
              aoEscolher={(v) => gravar(campo, v)}
            />
            <button
              type="button"
              onClick={() => setEditando(null)}
              className="mt-1 text-[10px] text-slate-500 underline"
            >
              cancelar
            </button>
          </div>
        ) : (
          <dd
            className={`mt-0.5 text-sm leading-snug ${
              valor === '—' ? 'text-slate-300' : 'text-slate-900'
            }`}
          >
            <span className="whitespace-normal break-words">{valor}</span>
            {desc && campo === 'Registro cc' && (
              <span className="block text-[11px] text-slate-500">{desc}</span>
            )}
            {editavel && (
              <span className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditando(chave)}
                  className="text-[10px] font-medium text-blue-700 underline hover:text-blue-900"
                >
                  alterar
                </button>
                {origem && (
                  <button
                    type="button"
                    onClick={() => desfazer(campo!)}
                    className="text-[10px] text-slate-500 underline hover:text-slate-700"
                  >
                    desfazer
                  </button>
                )}
              </span>
            )}
          </dd>
        )}
      </div>
    )
  }

  const v = (x: unknown): string => (vazio(x) ? '—' : String(x))
  const registroFmt = !vazio(atual.o) ? (contaFormatada(indice!, atual.o) ?? String(atual.o)) : '—'

  return (
    <div className="w-full px-3 py-4" ref={topo}>
      {/* Cabeçalho: identificação, busca e navegação */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Tela de lançamentos</h1>
          <p className="text-xs text-slate-600">
            {filtradas.length.toLocaleString('pt-BR')} lançamentos · posição{' '}
            {(posicao + 1).toLocaleString('pt-BR')} · {estado.nomeArquivo}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setPosicao(0)
              }}
              placeholder="Filtrar (seq, empresa, complemento, CNPJ)"
              className="h-8 w-[240px] pl-7 text-xs"
            />
          </div>

          {/* Nro do lançamento: vai direto */}
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-slate-500">Nro do lançamento</span>
            <Input
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') irParaNumero()
              }}
              placeholder="seq"
              className="h-8 w-[90px] text-xs"
            />
            <Button size="sm" variant="outline" className="h-8 px-2" onClick={irParaNumero}>
              ir
            </Button>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => ir(-1)}
            disabled={posicao === 0}
          >
            <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Voltar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => ir(1)}
            disabled={posicao >= filtradas.length - 1}
          >
            Próximo <ChevronRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Barra de ações do lançamento */}
      <Card className="mb-3">
        <CardContent className="flex flex-wrap items-center gap-2 py-2">
          <Badge className="bg-slate-900 text-white">Seq {v(atual.seq)}</Badge>
          <Badge variant="outline">{v(atual.emp)}</Badge>
          <Badge variant="outline">{v(atual.tipo)}</Badge>
          <span className="text-xs text-slate-600">{dataBR(atual.dt)}</span>
          <span className="text-xs font-mono text-slate-700">R$ {moeda(atual.ac)}</span>

          {atual.pendentes.length > 0 ? (
            <Badge className="bg-amber-100 text-amber-800">
              falta {atual.pendentes.length}: {atual.pendentes.join(', ')}
            </Badge>
          ) : (
            <Badge className="bg-green-100 text-green-800">completo</Badge>
          )}

          {estaExcluido && <Badge className="bg-red-100 text-red-800">excluído</Badge>}

          <span className="ml-auto flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void salvarBackup(estado.nomeArquivo, true)
                toast.success('Alterações salvas no banco')
              }}
            >
              <Save className="mr-1 h-3.5 w-3.5" /> Gravar
            </Button>
            {estaExcluido ? (
              <Button size="sm" variant="outline" onClick={restaurar}>
                <Undo2 className="mr-1 h-3.5 w-3.5" /> Restaurar
              </Button>
            ) : (
              <Button size="sm" variant="destructive" onClick={excluir}>
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Excluir
              </Button>
            )}
          </span>
        </CardContent>
      </Card>

      {/* Os 33 campos, no formato da planilha */}
      {FAIXAS.map((faixa) => (
        <div key={faixa.titulo} className="mb-2">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {faixa.titulo}
          </p>
          <div className="rounded border border-slate-200 bg-white">
            {faixa.titulo === 'DADOS BANCÁRIOS' && (
              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
                <Celula letra="A" rotulo="Seq" valor={v(atual.seq)} />
                <Celula letra="B" rotulo="Contas Principal" valor={v(atual.b)} />
                <Celula letra="C" rotulo="Empresa" valor={v(atual.emp)} />
                <Celula letra="D" rotulo="Conc" valor={v(atual.d)} />
                <Celula letra="E" rotulo="Status" valor={v(atual.e)} />
                <Celula letra="F" rotulo="Tipo" valor={v(atual.tipo)} />
                <Celula letra="G" rotulo="Mês" valor={v(atual.g)} />
                <Celula letra="H" rotulo="Data" valor={dataBR(atual.dt)} />
                <Celula letra="I" rotulo="Dia da semana" valor={v(atual.i)} />
                <Celula letra="J" rotulo="Contas bancárias" valor={v(atual.j)} />
                <Celula letra="K" rotulo="Conta corrente" valor={v(atual.k)} />
              </dl>
            )}

            {faixa.titulo === 'DADOS DA NOTA FISCAL' && (
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <Celula letra="L" rotulo="TP Movimentos" valor={v(atual.l)} campo="TP Movimentos" />
                <Celula letra="M" rotulo="Destino" valor={v(atual.m)} campo="Destino" />
                <Celula letra="N" rotulo="CNPJ/CPF" valor={v(atual.n)} campo="CNPJ/CPF" />
                <Celula letra="O" rotulo="Registro cc" valor={registroFmt} campo="Registro cc" />
              </dl>
            )}

            {faixa.titulo === 'PLANO DE CONTAS' && (
              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
                <Celula letra="P" rotulo="DOC" valor={v(atual.p)} />
                <Celula letra="Q" rotulo="Complemento" valor={v(atual.q)} />
                <Celula letra="R" rotulo="Plano Contas" valor={v(atual.pc)} />
                <Celula letra="S" rotulo="Histórico" valor={v(atual.s)} />
                <Celula letra="T" rotulo="Complemento planilha" valor={v(atual.t)} />
                <Celula letra="U" rotulo="Pagto/Recto" valor={v(atual.u)} />
                <Celula letra="V" rotulo="Complementar" valor={v(atual.v)} />
                <Celula letra="W" rotulo="Contrato" valor={v(atual.w)} />
                <Celula letra="X" rotulo="FIDC" valor={v(atual.x)} />
                <Celula letra="Y" rotulo="Bx Título" valor={v(atual.y)} />
                <Celula letra="AG" rotulo="Origem bancária" valor={v(atual.ag)} />
              </dl>
            )}

            {faixa.titulo === 'CONTABILIZAÇÃO' && (
              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
                <Celula letra="Z" rotulo="Recebimento" valor={moeda(atual.z)} />
                <Celula letra="AA" rotulo="Pagamentos" valor={moeda(atual.aa)} />
                <Celula letra="AB" rotulo="Valor fiscal" valor={moeda(atual.ab)} />
                <Celula letra="AC" rotulo="Conferência" valor={moeda(atual.ac)} />
                <Celula letra="AD" rotulo="Partida" valor={v(atual.ad)} />
                <Celula letra="AE" rotulo="Contra" valor={v(atual.ae)} />
              </dl>
            )}
          </div>
        </div>
      ))}

      {/* Histórico completo: texto longo, faixa própria */}
      <div className="mb-3 rounded border border-slate-200 bg-white p-2">
        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
          <span className="font-mono text-slate-300">AF</span> Histórico completo
        </p>
        <p className="whitespace-normal break-words text-sm text-slate-800">{v(atual.af)}</p>
      </div>

      {/* Lista de 100: 50 antes e 50 depois do atual */}
      <Card>
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-2">
            <p className="text-xs font-semibold text-slate-700">
              Lançamentos ao redor — 50 antes e 50 depois
            </p>
            <p className="text-[11px] text-slate-500">clique numa linha para abrir o lançamento</p>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <colgroup>
                <col className="w-[62px]" />
                <col className="w-[76px]" />
                <col className="w-[70px]" />
                <col />
                <col className="w-[15%]" />
                <col className="w-[13%]" />
                <col className="w-[80px]" />
                <col className="w-[52px]" />
              </colgroup>
              <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase text-slate-600">
                <tr>
                  <th className="px-2 py-1.5 font-semibold">Seq</th>
                  <th className="px-2 py-1.5 font-semibold">Data</th>
                  <th className="px-2 py-1.5 font-semibold">Emp.</th>
                  <th className="px-2 py-1.5 font-semibold">Complemento planilha</th>
                  <th className="px-2 py-1.5 font-semibold">Destino</th>
                  <th className="px-2 py-1.5 font-semibold">Reg. cc</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Conferência</th>
                  <th className="px-2 py-1.5 font-semibold"> </th>
                </tr>
              </thead>
              <tbody>
                {janela.map(({ l, pos }) => {
                  const selecionado = pos === posicao
                  const ex = excluidos.has(String(l.seq ?? l.linha))
                  return (
                    <tr
                      key={`${l.linha}-${l.seq}`}
                      onClick={() => ir(0, pos)}
                      className={`cursor-pointer border-b border-slate-100 align-top hover:bg-blue-50/60 ${
                        selecionado ? 'bg-blue-100/70 font-medium' : ''
                      } ${ex ? 'line-through opacity-60' : ''}`}
                    >
                      <td className="px-2 py-1 font-mono text-[11px]">{l.seq ?? l.linha}</td>
                      <td className="whitespace-nowrap px-2 py-1 text-[11px]">{dataBR(l.dt)}</td>
                      <td className="px-2 py-1 text-[11px]">{l.emp ?? '—'}</td>
                      <td className="px-2 py-1">
                        <div
                          className="whitespace-normal break-words leading-snug"
                          style={{
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                          title={l.t ?? ''}
                        >
                          {l.t || '—'}
                        </div>
                      </td>
                      <td className="px-2 py-1">
                        <div
                          className="whitespace-normal break-words leading-snug"
                          style={{
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {l.m ?? '—'}
                        </div>
                      </td>
                      <td className="px-2 py-1 font-mono text-[11px]">{vazio(l.o) ? '—' : l.o}</td>
                      <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-[11px]">
                        {moeda(l.ac)}
                      </td>
                      <td className="px-2 py-1">
                        {l.pendentes.length > 0 ? (
                          <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800">
                            {l.pendentes.length}
                          </span>
                        ) : (
                          <span className="text-[10px] text-green-700">ok</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="mt-2 text-center text-[11px] text-slate-400">
        Cada alteração é gravada no banco na hora. O botão Gravar faz backup completo das decisões.
      </p>
    </div>
  )
}
