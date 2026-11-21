// TELA DE LANÇAMENTOS — um lançamento por vez, compacto e completo.
//
// Ajustes pedidos pelo Alberto (v0.0.31):
//  - Partida (AD) e Contra (AE) entre o Registro cc (O) e a Conferência (AC);
//  - TP Movimentos (L) entre o Complemento planilha (T) e o Destino (M);
//  - tela expandida e campos compactos, para caber TUDO sem rolar;
//  - a lista de 100 (50 antes / 50 depois) mais compacta, para sobrar espaço;
//  - cada campo é demonstrável individualmente (rótulo + letra + valor).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Save, Search, Trash2, Undo2 } from 'lucide-react'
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
} from '@/lib/engine'
import { gravarExcluido, restaurarExcluido, todasExcluidas } from '@/lib/engine/db'
import { dataBR, moeda, vazio } from '@/lib/engine/colunas'

type ChaveLinha =
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'b'
  | 'd'
  | 'e'
  | 'g'
  | 'i'
  | 'j'
  | 'k'
  | 'p'
  | 'q'
  | 'pc'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'ag'

interface DefCampo {
  letra: string
  rotulo: string
  chave: ChaveLinha | 'seq' | 'emp' | 'tipo' | 'dt' | 'ad' | 'ae' | 'ac' | 'z' | 'aa' | 'ab' | 'af'
  campo?: Campo // quando editável pelo app
  tipo?: 'moeda' | 'data'
}

// ORDEM DOS CAMPOS — o que o Alberto pediu explicitamente:
//   • TP Movimentos ENTRE o Complemento planilha e o Destino;
//   • Partida e Contra ENTRE o Registro cc e a Conferência.
const LINHA_1: DefCampo[] = [
  { letra: 'A', rotulo: 'Seq', chave: 'seq' },
  { letra: 'B', rotulo: 'Contas Principal', chave: 'b' },
  { letra: 'C', rotulo: 'Empresa', chave: 'emp' },
  { letra: 'D', rotulo: 'Conc', chave: 'd' },
  { letra: 'E', rotulo: 'Status', chave: 'e' },
  { letra: 'F', rotulo: 'Tipo', chave: 'tipo' },
  { letra: 'G', rotulo: 'Mês', chave: 'g' },
  { letra: 'H', rotulo: 'Data', chave: 'dt', tipo: 'data' },
  { letra: 'I', rotulo: 'Dia da semana', chave: 'i' },
  { letra: 'J', rotulo: 'Contas bancárias', chave: 'j' },
  { letra: 'K', rotulo: 'Conta corrente', chave: 'k' },
]

const LINHA_2: DefCampo[] = [
  { letra: 'T', rotulo: 'Complemento planilha', chave: 't' },
  { letra: 'L', rotulo: 'TP Movimentos', chave: 'l', campo: 'TP Movimentos' },
  { letra: 'M', rotulo: 'Destino', chave: 'm', campo: 'Destino' },
  { letra: 'N', rotulo: 'CNPJ/CPF', chave: 'n', campo: 'CNPJ/CPF' },
  { letra: 'O', rotulo: 'Registro cc', chave: 'o', campo: 'Registro cc' },
  { letra: 'AD', rotulo: 'Partida', chave: 'ad' },
  { letra: 'AE', rotulo: 'Contra', chave: 'ae' },
  { letra: 'AC', rotulo: 'Conferência', chave: 'ac', tipo: 'moeda' },
]

const LINHA_3: DefCampo[] = [
  { letra: 'P', rotulo: 'DOC', chave: 'p' },
  { letra: 'Q', rotulo: 'Complemento', chave: 'q' },
  { letra: 'R', rotulo: 'Plano Contas', chave: 'pc' },
  { letra: 'S', rotulo: 'Histórico', chave: 's' },
  { letra: 'U', rotulo: 'Pagto/Recto', chave: 'u' },
  { letra: 'V', rotulo: 'Complementar', chave: 'v' },
  { letra: 'W', rotulo: 'Contrato', chave: 'w' },
  { letra: 'X', rotulo: 'FIDC', chave: 'x' },
]

const LINHA_4: DefCampo[] = [
  { letra: 'Y', rotulo: 'Bx Título', chave: 'y' },
  { letra: 'Z', rotulo: 'Recebimento', chave: 'z', tipo: 'moeda' },
  { letra: 'AA', rotulo: 'Pagamentos', chave: 'aa', tipo: 'moeda' },
  { letra: 'AB', rotulo: 'Valor fiscal', chave: 'ab', tipo: 'moeda' },
  { letra: 'AG', rotulo: 'Origem bancária', chave: 'ag' },
]

const JANELA = 50

export default function LancamentoUnico() {
  const { estado, decisoes, liberados } = useApp()
  const [posicao, setPosicao] = useState(0)
  const [busca, setBusca] = useState('')
  const [numero, setNumero] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [excluidos, setExcluidos] = useState<Set<string>>(new Set())
  const topo = useRef<HTMLDivElement>(null)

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

  // 50 antes e 50 depois do lançamento atual.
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

  // Valor já formatado para exibição, conforme o tipo do campo.
  function valorDe(def: DefCampo): string {
    if (def.chave === 'seq') return vazio(atual!.seq) ? '—' : String(atual!.seq)
    if (def.chave === 'emp') return vazio(atual!.emp) ? '—' : String(atual!.emp)
    if (def.chave === 'tipo') return vazio(atual!.tipo) ? '—' : String(atual!.tipo)
    if (def.chave === 'dt') return atual!.dt ? dataBR(atual!.dt) : '—'
    if (def.campo === 'Registro cc') {
      return vazio(atual!.o) ? '—' : (contaFormatada(indice!, atual!.o) ?? String(atual!.o))
    }
    const v = (atual as unknown as Record<string, unknown>)[def.chave]
    if (vazio(v)) return '—'
    if (def.tipo === 'moeda') return moeda(Number(v))
    return String(v)
  }

  // Célula compacta: rótulo de 9px + valor de 12px. Tudo cabe sem rolar.
  function Celula({ def }: { def: DefCampo }) {
    const chaveEdit = def.campo ? `${atual!.linha}|${def.campo}` : ''
    const aberto = def.campo ? editando === chaveEdit : false
    const origem = def.campo ? atual!.origemPorCampo[def.campo] : undefined
    const desc = def.campo === 'Registro cc' && indice ? descricaoConta(indice, atual!.o) : null
    const valor = valorDe(def)

    return (
      <div className="min-w-0 border-b border-r border-slate-200 px-1.5 py-1">
        <div className="flex items-center gap-1">
          <span className="font-mono text-[9px] text-slate-300">{def.letra}</span>
          <span className="truncate text-[9px] font-medium uppercase tracking-wide text-slate-400">
            {def.rotulo}
          </span>
          {origem && (
            <span
              className={`ml-auto shrink-0 rounded px-1 text-[8px] ${CORES_ORIGEM[origem].classe}`}
              title={l_motivo(def.campo)}
            >
              {CORES_ORIGEM[origem].rotulo}
            </span>
          )}
        </div>

        {aberto && def.campo ? (
          <div className="mt-0.5">
            <CampoBusca
              estado={estado!}
              linha={atual!}
              campo={def.campo}
              aoEscolher={(v) => gravar(def.campo!, v)}
            />
            <button
              type="button"
              onClick={() => setEditando(null)}
              className="text-[9px] text-slate-500 underline"
            >
              cancelar
            </button>
          </div>
        ) : (
          <>
            <div
              className={`truncate text-[12px] leading-tight ${
                valor === '—' ? 'text-slate-300' : 'font-medium text-slate-900'
              }`}
              title={valor}
            >
              {valor}
            </div>
            {desc && <div className="truncate text-[9px] text-slate-400">{desc}</div>}
            {def.campo && (
              <div className="flex gap-1.5 leading-none">
                <button
                  type="button"
                  onClick={() => setEditando(chaveEdit)}
                  className="text-[9px] text-blue-700 underline hover:text-blue-900"
                >
                  alterar
                </button>
                {origem && (
                  <button
                    type="button"
                    onClick={() => desfazer(def.campo!)}
                    className="text-[9px] text-slate-400 underline hover:text-slate-600"
                  >
                    desfazer
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  function l_motivo(c: Campo | undefined): string {
    if (!c) return ''
    return atual!.motivoPorCampo[c] ?? ''
  }

  function Faixa({ titulo, campos }: { titulo: string; campos: DefCampo[] }) {
    return (
      <div className="border-b border-slate-200">
        <div className="bg-slate-100 px-2 py-0.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
            {titulo}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {campos.map((d) => (
            <Celula key={d.letra} def={d} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-2 py-2" ref={topo}>
      {/* Barra superior compacta: navegação, busca e ações */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Badge className="bg-slate-900 text-white">
          Seq {valorDe({ letra: 'A', rotulo: 'Seq', chave: 'seq' })}
        </Badge>
        <Badge variant="outline" className="text-[10px]">
          {atual.emp ?? '—'} · {atual.tipo ?? '—'}
        </Badge>
        <span className="text-[11px] text-slate-600">{dataBR(atual.dt)}</span>
        <span className="font-mono text-[11px] text-slate-700">R$ {moeda(atual.ac)}</span>

        {atual.pendentes.length > 0 ? (
          <Badge className="bg-amber-100 text-[10px] text-amber-800">
            falta: {atual.pendentes.join(', ')}
          </Badge>
        ) : (
          <Badge className="bg-green-100 text-[10px] text-green-800">completo</Badge>
        )}
        {estaExcluido && <Badge className="bg-red-100 text-[10px] text-red-800">excluído</Badge>}

        <span className="ml-auto flex items-center gap-1">
          <span className="text-[10px] text-slate-500">
            {(posicao + 1).toLocaleString('pt-BR')}/{filtradas.length.toLocaleString('pt-BR')}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-1.5"
            onClick={() => ir(-1)}
            disabled={posicao === 0}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-1.5"
            onClick={() => ir(1)}
            disabled={posicao >= filtradas.length - 1}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          <Input
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') irParaNumero()
            }}
            placeholder="nro"
            className="h-7 w-[72px] text-[11px]"
          />
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-1.5 text-[11px]"
            onClick={irParaNumero}
          >
            ir
          </Button>
          <div className="relative">
            <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setPosicao(0)
              }}
              placeholder="filtrar"
              className="h-7 w-[180px] pl-6 text-[11px]"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-1.5 text-[11px]"
            onClick={() => {
              void salvarBackup(estado.nomeArquivo, true)
              toast.success('Alterações salvas no banco')
            }}
          >
            <Save className="mr-1 h-3 w-3" /> Gravar
          </Button>
          {estaExcluido ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-1.5 text-[11px]"
              onClick={restaurar}
            >
              <Undo2 className="mr-1 h-3 w-3" /> Restaurar
            </Button>
          ) : (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-1.5 text-[11px]"
              onClick={excluir}
            >
              <Trash2 className="mr-1 h-3 w-3" /> Excluir
            </Button>
          )}
        </span>
      </div>

      {/* Todos os campos, compactos, em faixas */}
      <Card className="mb-2 overflow-hidden">
        <div className="rounded border-slate-200">
          <Faixa titulo="Dados bancários" campos={LINHA_1} />
          <Faixa titulo="Nota fiscal · contas · contabilização" campos={LINHA_2} />
          <Faixa titulo="Plano de contas" campos={LINHA_3} />
          <Faixa titulo="Valores" campos={LINHA_4} />
          {/* Histórico completo: texto longo em faixa inteira */}
          <div className="px-2 py-1">
            <div className="flex items-center gap-1">
              <span className="font-mono text-[9px] text-slate-300">AF</span>
              <span className="text-[9px] font-medium uppercase tracking-wide text-slate-400">
                Histórico completo
              </span>
            </div>
            <p className="whitespace-normal break-words text-[12px] leading-snug text-slate-800">
              {vazio(atual.af) ? '—' : atual.af}
            </p>
          </div>
        </div>
      </Card>

      {/* Lista compacta: 50 antes e 50 depois */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b bg-slate-50 px-2 py-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
            Lançamentos ao redor — 50 antes e 50 depois
          </span>
          <span className="text-[9px] text-slate-500">clique numa linha para abrir</span>
        </div>
        <div className="max-h-[46vh] overflow-y-auto">
          <table className="tabela-sistema w-full table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-[52px]" />
              <col className="w-[64px]" />
              <col className="w-[58px]" />
              <col />
              <col className="w-[14%]" />
              <col className="w-[56px]" />
              <col className="w-[58px]" />
              <col className="w-[58px]" />
              <col className="w-[86px]" />
              <col className="w-[30px]" />
            </colgroup>
            <thead className="sticky top-0 text-[9px] uppercase">
              <tr>
                <th className="px-1.5 py-0.5 font-semibold">Seq</th>
                <th className="px-1.5 py-0.5 font-semibold">Data</th>
                <th className="px-1.5 py-0.5 font-semibold">Emp.</th>
                <th className="px-1.5 py-0.5 font-semibold">Complemento planilha</th>
                <th className="px-1.5 py-0.5 font-semibold">Destino</th>
                <th className="px-1.5 py-0.5 font-semibold">Reg. cc</th>
                {/* Partida e Contra ANTES da Conferência, como na faixa de cima */}
                <th className="px-1.5 py-0.5 font-semibold" title="Partida (AD)">
                  Partida
                </th>
                <th className="px-1.5 py-0.5 font-semibold" title="Contra (AE)">
                  Contra
                </th>
                <th className="px-1.5 py-0.5 text-right font-semibold">Conferência</th>
                <th className="px-1 py-0.5 font-semibold"> </th>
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
                    className={`cursor-pointer border-b border-slate-100 hover:bg-blue-50/70 ${
                      selecionado ? 'bg-blue-100/80 font-semibold' : ''
                    } ${ex ? 'line-through opacity-50' : ''}`}
                  >
                    <td className="truncate px-1.5 py-[1px] font-mono text-[10px]">
                      {l.seq ?? l.linha}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-[1px] text-[10px]">
                      {dataBR(l.dt)}
                    </td>
                    <td className="truncate px-1.5 py-[1px] text-[10px]">{l.emp ?? '—'}</td>
                    <td className="truncate px-1.5 py-[1px] text-[10px]" title={l.t ?? ''}>
                      {l.t || '—'}
                    </td>
                    <td className="truncate px-1.5 py-[1px] text-[10px]" title={l.m ?? ''}>
                      {l.m || '—'}
                    </td>
                    <td className="truncate px-1.5 py-[1px] font-mono text-[10px]">
                      {vazio(l.o) ? '—' : l.o}
                    </td>
                    {/* Partida (AD) e Contra (AE), antes da Conferência */}
                    <td className="truncate px-1.5 py-[1px] font-mono text-[10px] text-slate-700">
                      {vazio(l.ad) ? '—' : l.ad}
                    </td>
                    <td className="truncate px-1.5 py-[1px] font-mono text-[10px] text-slate-700">
                      {vazio(l.ae) ? '—' : l.ae}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-[1px] text-right font-mono text-[10px]">
                      {moeda(l.ac)}
                    </td>
                    <td className="px-1 py-[1px] text-center">
                      {l.pendentes.length > 0 ? (
                        <span className="rounded bg-amber-100 px-1 text-[9px] text-amber-800">
                          {l.pendentes.length}
                        </span>
                      ) : (
                        <span className="text-[9px] text-green-700">ok</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
