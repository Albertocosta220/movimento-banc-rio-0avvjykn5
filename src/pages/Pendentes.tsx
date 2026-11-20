// Tela de trabalho: uma linha da BD por cartão.
//
// Mostra SEMPRE À VISTA os campos que o Alberto pediu, na ordem em que ele usa:
//   L  TP Movimentos        (preenche)
//   M  Destino              (preenche)
//   N  CNPJ/CPF             (preenche — OPCIONAL: despesa/receita pode não ter)
//   O  Registro cc          (preenche)
//   R  Plano Contas         (consulta — é o que explica a conta)
//   S  Histórico            (consulta — histórico do banco)
//   T  Complemento planilha (consulta — a chave de tudo)
//   U  Pagto/Recto          (consulta)
//
// CNPJ/CPF NÃO entra na contagem de pendências (regra do Alberto): pagamentos e
// recebimentos que são despesa ou receita não têm fornecedor nem cliente, e a
// contabilização é determinada pela conta do Registro cc, digitada à mão.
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
  CORES_ORIGEM,
  type Campo,
  CAMPOS_OBRIGATORIOS,
  OPCIONAIS,
} from '@/lib/engine'
import { COLUNAS_BD, exibir, vazio, moeda, dataBR } from '@/lib/engine/colunas'

const ROTULO: Record<Campo, string> = {
  'TP Movimentos': 'TP Movimentos',
  Destino: 'Destino',
  'CNPJ/CPF': 'CNPJ/CPF',
  'Registro cc': 'Registro cc',
}

const LETRA: Record<Campo, string> = {
  'TP Movimentos': 'L',
  Destino: 'M',
  'CNPJ/CPF': 'N',
  'Registro cc': 'O',
}

const CHAVE: Record<Campo, 'l' | 'm' | 'n' | 'o'> = {
  'TP Movimentos': 'l',
  Destino: 'm',
  'CNPJ/CPF': 'n',
  'Registro cc': 'o',
}

// Campos de consulta que ficam sempre à vista, com a letra da planilha.
const CONSULTA: Array<{ letra: string; rotulo: string; campo: 'pc' | 's' | 'u' | 't' }> = [
  { letra: 'R', rotulo: 'Plano Contas', campo: 'pc' },
  { letra: 'S', rotulo: 'Histórico', campo: 's' },
  { letra: 'U', rotulo: 'Pagto/Recto', campo: 'u' },
  { letra: 'T', rotulo: 'Complemento planilha', campo: 't' },
]

export default function Pendentes({ embutido = false }: { embutido?: boolean } = {}) {
  const { estado, decisoes } = useApp()
  const [busca, setBusca] = useState('')
  const [soCampo, setSoCampo] = useState<string>('todos')
  const [limite, setLimite] = useState(25)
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

  // Um cartão de campo: editável quando está vazio, colorido quando veio do sistema.
  function CampoTela({ l, campo }: { l: (typeof pendentes)[number]; campo: Campo }) {
    const valorAtual = l[CHAVE[campo]]
    const faltaObrigatorio = l.pendentes.includes(campo)
    const vazioAgora = vazio(valorAtual)
    const origem = l.origemPorCampo[campo]
    const desc = campo === 'Registro cc' && indice ? descricaoConta(indice, valorAtual) : null
    const opcional = OPCIONAIS.includes(campo)

    return (
      <div className="min-w-0">
        <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
          <span className="font-mono text-slate-300">{LETRA[campo]}</span>
          {ROTULO[campo]}
          {opcional && <span className="normal-case text-slate-400">(opcional)</span>}
          {origem && (
            <span
              className={`ml-1 rounded px-1 text-[9px] ${CORES_ORIGEM[origem].classe}`}
              title={l.motivoPorCampo[campo] ?? ''}
            >
              {CORES_ORIGEM[origem].rotulo}
            </span>
          )}
        </span>

        {faltaObrigatorio || (vazioAgora && !opcional) ? (
          <CampoBusca
            estado={estado!}
            linha={l}
            campo={campo}
            aoEscolher={(v) => void salvarDecisao(estado!, { linha: l.linha, campo, valor: v })}
          />
        ) : vazioAgora && opcional ? (
          // Vazio e opcional: mostra o campo de busca discreto, sem cobrar.
          <CampoBusca
            estado={estado!}
            linha={l}
            campo={campo}
            aoEscolher={(v) => void salvarDecisao(estado!, { linha: l.linha, campo, valor: v })}
          />
        ) : (
          <div
            className={`flex h-9 items-center gap-1.5 rounded-md border px-2 ${
              origem ? CORES_ORIGEM[origem].classe : 'border-slate-200 bg-slate-50'
            }`}
          >
            <span className="truncate text-sm font-medium text-slate-800">
              {String(valorAtual ?? '')}
            </span>
            {desc && <span className="truncate text-xs opacity-70">· {desc}</span>}
            <button
              type="button"
              onClick={() => void salvarDecisao(estado!, { linha: l.linha, campo, valor: '' })}
              className="ml-auto shrink-0 text-[10px] opacity-0 hover:opacity-100"
              title="Limpar"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    )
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
            {pendentes.length.toLocaleString('pt-BR')} lançamentos esperando. O CNPJ/CPF é opcional:
            despesas e receitas podem não ter fornecedor nem cliente — nesses casos quem manda é o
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
                    Falta {ROTULO[c]} ({LETRA[c]})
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
                {/* Cabeçalho */}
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

                {/* Campos que se preenchem */}
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['TP Movimentos', 'Destino', 'CNPJ/CPF', 'Registro cc'] as Campo[]).map(
                    (campo) => (
                      <CampoTela key={campo} l={l} campo={campo} />
                    ),
                  )}
                </div>

                {/* Campos de consulta, sempre à vista */}
                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Para consultar e decidir
                  </p>
                  <dl className="grid gap-x-3 gap-y-1.5 sm:grid-cols-2">
                    {CONSULTA.map((c) => {
                      const v = l[c.campo]
                      const texto = vazio(v) ? '—' : String(v)
                      return (
                        <div key={c.letra} className="min-w-0">
                          <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            <span className="font-mono text-slate-300">{c.letra}</span>
                            {c.rotulo}
                          </dt>
                          <dd
                            className={`truncate text-sm ${
                              vazio(v) ? 'text-slate-400' : 'text-slate-800'
                            }`}
                            title={texto}
                          >
                            {texto}
                          </dd>
                        </div>
                      )
                    })}
                  </dl>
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
                  {expandida ? 'Ocultar' : 'Ver'} todos os campos da linha (33 colunas)
                </button>

                {expandida && (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 sm:grid-cols-3 lg:grid-cols-4">
                    {COLUNAS_BD.filter(
                      (c) => !['l', 'm', 'n', 'o'].includes(c.campo as string),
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
