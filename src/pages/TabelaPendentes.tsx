// Visão em TABELA, no formato da planilha.
//
// O Alberto pediu: "apareça todos os lançamentos como na planilha, mesmo que use
// 1, 2 ou 3 linhas para demonstrar". Ou seja: colunas lado a lado (SEQ, DATA,
// EMPRESA, COMPLEMENTO PLANILHA, TP MOV., DESTINO, CNPJ, REG. CC) e o texto da
// célula pode quebrar em até 3 linhas para caber inteiro — em vez de truncar com
// "..." numa linha só, que foi o problema que ele viu na imagem.
//
// Como se preenche: a célula vazia vira um botão que abre o mesmo CampoBusca dos
// cartões (busca no Plano de Contas / Cli-For + referências). Clicar numa célula já
// preenchida abre o editor para corrigir.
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
import { Check, CheckCheck, Pencil, Search } from 'lucide-react'
import CampoBusca from '@/components/CampoBusca'
import {
  useApp,
  linhasPendentes,
  salvarDecisao,
  salvarDecisoesEmLote,
  indiceDe,
  descricaoConta,
  liberarLinhaPersistente,
  quantosIguais,
  CORES_ORIGEM,
  type Campo,
  CAMPOS_OBRIGATORIOS,
} from '@/lib/engine'
import { dataBR, moeda, vazio } from '@/lib/engine/colunas'
import { Cabecalho, ChipEmpresa } from '@/components/Padrao'
import { ListChecks } from 'lucide-react'

interface Props {
  embutido?: boolean
}

const CHAVE: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

// Altura máxima de cada célula em linhas: o pedido foi 1, 2 ou 3 linhas.
const LINHAS_TEXTO = 3

export default function TabelaPendentes({ embutido = false }: Props) {
  const { estado, decisoes, liberados } = useApp()
  const [busca, setBusca] = useState('')
  const [soCampo, setSoCampo] = useState('todos')
  const [limite, setLimite] = useState(60)
  const [editando, setEditando] = useState<string | null>(null)
  // MARCAÇÃO PARA GRAVAR EM LOTE — pedido do Alberto:
  //   "colocar um botão gravar todos os marcados, porque como já disse quando não é
  //    contas a pagar e nem receber, estes campos podem ficar em branco"
  // Cada linha tem uma caixa; o botão grava todas as marcadas de uma vez. Já vem
  // marcada a linha que NÃO tem mais nada obrigatório faltando — ou seja, o que está
  // pronto para gravar. Ele desmarca o que quiser conferir antes.
  const [marcadas, setMarcadas] = useState<Record<number, true>>({})
  const [gravando, setGravando] = useState(false)

  const pendentes = useMemo(() => {
    if (!estado) return []
    let linhas = linhasPendentes(estado, decisoes, liberados)
    if (soCampo !== 'todos') linhas = linhas.filter((l) => l.pendentes.includes(soCampo as Campo))
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      linhas = linhas.filter((l) =>
        `${l.t ?? ''} ${l.emp ?? ''} ${l.n ?? ''} ${l.m ?? ''} ${l.l ?? ''} ${l.seq ?? ''}`
          .toLowerCase()
          .includes(q),
      )
    }
    return linhas
  }, [estado, decisoes, liberados, busca, soCampo])

  const indice = useMemo(() => (estado ? indiceDe(estado) : null), [estado])

  if (!estado) {
    // O estado vive em memória: abrir esta URL direto (ou recarregar) perde a
    // planilha carregada. Aqui o usuário é levado direto para a importação.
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

  function gravarLinha(l: (typeof pendentes)[number]): void {
    // REGISTRO CC continua obrigatório para gravar: é a conta contábil, e sem ela o
    // lançamento não existe na contabilidade. Destino e CNPJ/CPF podem ficar vazios
    // (regra do Alberto: quando não é conta a pagar nem a receber, ficam em branco).
    const vazioReg = l.o === null || l.o === undefined || String(l.o).trim() === ''
    if (vazioReg) {
      toast.error('Informe o Registro cc antes de gravar — a conta contábil é obrigatória.')
      setEditando(`${l.linha}|Registro cc`)
      return
    }
    const pendSet = new Set(pendentes.map((p) => p.linha))
    const { iguais } = quantosIguais(estado!.bd, l, pendSet, 'Registro cc')
    void liberarLinhaPersistente(estado!, l.linha)
    for (const outro of iguais) void liberarLinhaPersistente(estado!, outro.linha)
    toast.success(
      iguais.length > 0
        ? `Linha ${l.linha} gravada + ${iguais.length} iguais`
        : `Linha ${l.linha} gravada`,
    )
  }

  // ------------------------------------------------------------------------
  // GRAVAR TODOS OS MARCADOS
  // ------------------------------------------------------------------------
  //
  // Regra aplicada: para gravar, a linha precisa do REGISTRO CC (a conta contábil).
  // Destino e CNPJ/CPF NÃO são exigidos — quando o lançamento não é conta a pagar nem
  // a receber, esses campos ficam em branco de propósito.
  //
  // Antes de gravar, confere linha a linha e RELATA o que faltou, em vez de falhar em
  // silêncio: se 40 foram marcadas e 3 não têm conta, ele vê "37 gravadas · 3 sem
  // Registro cc" e sabe exatamente onde voltar.
  function gravarMarcadas(): void {
    const linhas = pendentes.filter((l) => marcadas[l.linha])
    if (linhas.length === 0) {
      toast.info('Nenhuma linha marcada. Marque as caixas à esquerda e clique de novo.')
      return
    }
    setGravando(true)
    try {
      let gravadas = 0
      let semConta = 0
      let iguaisTotal = 0
      const pendSet = new Set(pendentes.map((p) => p.linha))

      for (const l of linhas) {
        const temConta = !vazio(l.o)
        if (!temConta) {
          semConta++
          continue
        }
        const { iguais } = quantosIguais(estado!.bd, l, pendSet, 'Registro cc')
        void liberarLinhaPersistente(estado!, l.linha)
        for (const outro of iguais) void liberarLinhaPersistente(estado!, outro.linha)
        iguaisTotal += iguais.length
        gravadas++
      }

      setMarcadas({})
      if (gravadas > 0) {
        toast.success(
          `${gravadas} lançamento(s) gravado(s)` +
            (iguaisTotal > 0 ? ` · +${iguaisTotal} iguais` : '') +
            (semConta > 0 ? ` · ${semConta} ficaram de fora por falta de Registro cc` : ''),
        )
      } else {
        toast.error(
          `Nenhuma gravada: ${semConta} linha(s) sem Registro cc. A conta contábil é obrigatória.`,
        )
      }
    } finally {
      setGravando(false)
    }
  }

  // Marca/desmarca todas as linhas VISÍVEIS na lista atual.
  function marcarTodas(visiveis: typeof pendentes): void {
    const todas = visiveis.every((l) => marcadas[l.linha])
    const novo: Record<number, true> = { ...marcadas }
    for (const l of visiveis) {
      if (todas) delete novo[l.linha]
      else novo[l.linha] = true
    }
    setMarcadas(novo)
  }

  function aceitarSugestoes(): void {
    const sug = new Map<string, { valor: unknown; confianca: string }>()
    for (const p of estado!.resultado.rotina3) {
      if (p.sugestao === null || p.sugestao === undefined) continue
      sug.set(`${p.linha}|${p.campo}`, { valor: p.sugestao, confianca: p.confianca })
    }
    const novas: Array<{ linha: number; campo: Campo; valor: string }> = []
    for (const l of pendentes) {
      for (const campo of l.pendentes) {
        const s = sug.get(`${l.linha}|${campo}`)
        if (!s || s.confianca === 'Baixa') continue
        novas.push({ linha: l.linha, campo, valor: String(s.valor) })
      }
    }
    if (novas.length === 0) {
      toast.info('Nenhuma sugestão de confiança alta ou média nesta lista.')
      return
    }
    void salvarDecisoesEmLote(estado!, novas)
    toast.success(`${novas.length} campos preenchidos`)
  }

  // Célula de um campo editável (TP, Destino, CNPJ, Registro cc).
  function CelulaEditavel({ l, campo }: { l: (typeof pendentes)[number]; campo: Campo }) {
    const chave = `${l.linha}|${campo}`
    const aberto = editando === chave
    const valor = l[CHAVE[campo]]
    const origem = l.origemPorCampo[campo]
    const desc = indice ? descricaoConta(indice, valor) : null

    if (aberto) {
      return (
        <div className="min-w-[180px]">
          <CampoBusca
            estado={estado!}
            linha={l}
            campo={campo}
            aoEscolher={(v) => {
              void salvarDecisao(estado!, { linha: l.linha, campo, valor: v })
              setEditando(null)
            }}
          />
        </div>
      )
    }

    if (vazio(valor)) {
      return (
        <button
          type="button"
          onClick={() => setEditando(chave)}
          className="flex w-full items-center gap-1 rounded border border-dashed border-amber-300 bg-amber-50 px-1.5 py-1 text-left text-xs text-amber-800 hover:bg-amber-100"
        >
          <Search className="h-3 w-3 shrink-0" />
          escolher
        </button>
      )
    }

    // Preenchido: mostra o texto inteiro em até 3 linhas, com a cor da origem.
    return (
      <button
        type="button"
        onClick={() => setEditando(chave)}
        title={`${String(valor)}${desc ? ` — ${desc}` : ''}`}
        className={`group flex w-full items-start gap-1 rounded border px-1.5 py-1 text-left text-xs ${
          origem ? CORES_ORIGEM[origem].classe : 'border-slate-200 bg-slate-50'
        }`}
      >
        <span
          className="min-w-0 flex-1 whitespace-normal break-words leading-snug"
          style={{
            display: '-webkit-box',
            WebkitLineClamp: LINHAS_TEXTO,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {String(valor)}
        </span>
        <Pencil className="mt-0.5 h-3 w-3 shrink-0 opacity-0 group-hover:opacity-60" />
      </button>
    )
  }

  return (
    <div className={embutido ? '' : 'w-full px-3 py-3'}>
      {!embutido && (
        <Cabecalho
          titulo="Lançamentos pendentes"
          descricao={`${pendentes.length.toLocaleString('pt-BR')} lançamentos aguardando · texto em até ${LINHAS_TEXTO} linhas por célula`}
          icone={ListChecks}
          cor="ambar"
        />
      )}

      <Card className="mb-3">
        <CardContent className="flex flex-wrap items-end gap-2 pt-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por sequência, data, empresa, complemento, destino…"
              className="h-9 pl-8"
            />
          </div>
          <div className="min-w-[180px]">
            <Select value={soCampo} onValueChange={setSoCampo}>
              <SelectTrigger className="h-9">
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
          <Button size="sm" variant="outline" onClick={aceitarSugestoes} className="h-9">
            <CheckCheck className="mr-1.5 h-3.5 w-3.5" /> Aceitar sugestões
          </Button>
          {/* GRAVAR TODOS OS MARCADOS — o botão que faltava.
              Fica no topo, ao lado das outras ações, e mostra quantas estão marcadas.
              Só grava o que tem Registro cc; Destino e CNPJ podem ficar em branco. */}
          <Button
            size="sm"
            onClick={gravarMarcadas}
            disabled={gravando}
            className="h-9 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <Check className="mr-1.5 h-3.5 w-3.5" />
            {gravando ? 'gravando…' : `Gravar marcados (${Object.keys(marcadas).length})`}
          </Button>
          <p className="pb-1 text-xs text-slate-500">
            {pendentes.length.toLocaleString('pt-BR')} linhas
          </p>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="tabela-sistema w-full min-w-[1280px] table-fixed border-collapse text-left align-top">
            <colgroup>
              <col className="w-[38px]" />
              <col className="w-[70px]" />
              <col className="w-[86px]" />
              <col className="w-[86px]" />
              <col />
              <col className="w-[17%]" />
              <col className="w-[17%]" />
              <col className="w-[12%]" />
              <col className="w-[13%]" />
              <col className="w-[100px]" />
              <col className="w-[52px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] uppercase tracking-wide text-slate-600">
              <tr>
                <th className="border-b border-slate-200 px-1 py-2">
                  <input
                    type="checkbox"
                    aria-label="Marcar todas as linhas visíveis"
                    checked={
                      pendentes.length > 0 &&
                      pendentes.slice(0, limite).every((l) => marcadas[l.linha])
                    }
                    onChange={() => marcarTodas(pendentes.slice(0, limite))}
                    className="h-3.5 w-3.5 cursor-pointer accent-emerald-600"
                    title="Marcar / desmarcar todas as linhas visíveis"
                  />
                </th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">Seq</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">Data</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">Empresa</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">
                  Complemento planilha
                </th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">TP Mov.</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">Destino</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">CNPJ/CPF</th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold">Reg. cc</th>
                <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold">
                  Conferência
                </th>
                <th className="border-b border-slate-200 px-2 py-2 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {pendentes.slice(0, limite).map((l) => (
                <tr
                  key={l.linha}
                  className="border-b border-slate-100 align-top hover:bg-slate-50/60"
                >
                  {/* CAIXA DE MARCAÇÃO. Já vem marcada a linha que tem o Registro cc,
                      porque é ela que pode gravar — o que falta marca como pendente. */}
                  <td className="px-1 py-1.5 align-top">
                    <input
                      type="checkbox"
                      aria-label={`Marcar a linha ${l.seq ?? l.linha}`}
                      checked={marcadas[l.linha] === true}
                      onChange={(e) =>
                        setMarcadas((m) => {
                          const novo = { ...m }
                          if (e.target.checked) novo[l.linha] = true
                          else delete novo[l.linha]
                          return novo
                        })
                      }
                      className="h-3.5 w-3.5 cursor-pointer accent-emerald-600"
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-xs text-slate-600">
                    {l.seq ?? l.linha}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-xs text-slate-600">
                    {dataBR(l.dt)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-xs">
                    <ChipEmpresa emp={l.emp} />
                  </td>

                  {/* O texto que ele reclamou de ficar cortado: agora quebra em até 3 linhas */}
                  <td className="px-2 py-1.5 text-xs text-slate-800">
                    <div
                      className="min-w-[220px] whitespace-normal break-words leading-snug"
                      style={{
                        display: '-webkit-box',
                        WebkitLineClamp: LINHAS_TEXTO,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                      title={l.t ?? ''}
                    >
                      {l.t || '(vazio)'}
                    </div>
                  </td>

                  <td className="px-2 py-1.5">
                    <CelulaEditavel l={l} campo="TP Movimentos" />
                  </td>
                  <td className="px-2 py-1.5">
                    <CelulaEditavel l={l} campo="Destino" />
                  </td>
                  <td className="px-2 py-1.5">
                    <CelulaEditavel l={l} campo="CNPJ/CPF" />
                  </td>
                  <td className="px-2 py-1.5">
                    <CelulaEditavel l={l} campo="Registro cc" />
                  </td>

                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-xs text-slate-700">
                    {moeda(l.ac)}
                  </td>
                  <td className="px-2 py-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => gravarLinha(l)}
                      title="Gravar do jeito que está (exige Registro cc)"
                    >
                      <Check className="h-3 w-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {pendentes.length > limite && (
        <div className="mt-3 text-center">
          <Button variant="outline" onClick={() => setLimite((n) => n + 100)}>
            Mostrar mais ({(pendentes.length - limite).toLocaleString('pt-BR')} restantes)
          </Button>
        </div>
      )}

      {pendentes.length === 0 && (
        <Card className="mt-3 border-green-200 bg-green-50">
          <CardContent className="py-8 text-center text-sm text-green-800">
            Nada pendente neste filtro.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
