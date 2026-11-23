// ============================================================================
// TELA: AJUSTES PENDENTES
// ============================================================================
//
// A pergunta do Alberto: "se não bate é porque tem lançamentos faltando
// contrapartida" — certa, e esta tela é a resposta prática.
//
// O QUE ELA MOSTRA
//   Todos os lançamentos do movimento que têm um lado só (Partida sem Contra, Contra
//   sem Partida, ou nenhum dos dois). Cada um com o valor e a conta de ajuste, para
//   ele liquidar durante o ano.
//
// O QUE ELA FAZ
//   Aplica o ajuste — a contrapartida que falta vai para a conta de ajuste do
//   exercício anterior. Com isso:
//     • Ativo + Passivo + Resultado passa a fechar em zero;
//     • o valor do ajuste fica VISÍVEL e datado, não escondido;
//     • dá para desfazer linha por linha.
//
// O QUE ELA NÃO FAZ (e está dito na tela)
//   Não grava nada na planilha. O ajuste vive no sistema, marcado como ajuste, e a
//   composição de fechamento mostra quanto do zero veio de ajuste.
import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { AlertTriangle, CheckCheck, RefreshCw, Search, Trash2, Wrench } from 'lucide-react'
import { Cabecalho, Indicador } from '@/components/Padrao'
import {
  useApp,
  useLivro,
  bdResolvida,
  lerApelidoSalvo,
  moedaBR,
  lancamentosIncompletos,
  resumoAjustes,
  aplicarAjuste,
  aplicarVarios,
  desfazerAjuste,
  ignorarLinha,
  limparAjustes,
  lerAjustes,
  lerContaAjuste,
  gravarContaAjuste,
  fixarContaAjuste2539,
  NOME_CONTA_AJUSTE,
  descreverFalta,
  type LancamentoIncompleto,
} from '@/lib/engine'

type Filtro = 'todos' | 'pendentes' | 'ajustados' | 'fortes' | 'sem-base'

export default function Ajustes() {
  const { estado, decisoes, liberados } = useApp()
  const { livro } = useLivro(estado, decisoes)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('pendentes')
  const [contaAjuste, setContaAjuste] = useState(() => lerContaAjuste())
  const [novaConta, setNovaConta] = useState(String(lerContaAjuste()))
  // Revisão para a tela reagir a aplicar/desfazer
  const [rev, setRev] = useState(0)

  useEffect(() => {
    const reler = () => setRev((r) => r + 1)
    window.addEventListener('ajustes-mudaram', reler)
    window.addEventListener('storage', reler)
    return () => {
      window.removeEventListener('ajustes-mudaram', reler)
      window.removeEventListener('storage', reler)
    }
  }, [])

  const linhas = useMemo(
    () => (estado ? bdResolvida(estado, decisoes, liberados) : []),
    [estado, decisoes, liberados],
  )

  const itens = useMemo(
    () => (linhas.length > 0 ? lancamentosIncompletos(linhas, contaAjuste) : []),
    [linhas, contaAjuste],
  )

  const resumo = useMemo(() => resumoAjustes(itens), [itens, rev])
  const ajustes = useMemo(() => lerAjustes(), [rev])

  const lista = useMemo(() => {
    let l = itens
    if (filtro === 'pendentes')
      l = l.filter((i) => !ajustes.aplicados[i.seq] && !ajustes.ignorados[i.seq])
    if (filtro === 'ajustados') l = l.filter((i) => ajustes.aplicados[i.seq])
    if (filtro === 'fortes') l = l.filter((i) => i.confianca >= 80)
    if (filtro === 'sem-base') l = l.filter((i) => i.proposta === null)
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      l = l.filter(
        (i) =>
          i.complemento.toLowerCase().includes(q) ||
          i.seq.includes(q) ||
          String(i.contaPreenchida ?? '').includes(q) ||
          i.empresa.toLowerCase().includes(q),
      )
    }
    return l
  }, [itens, filtro, busca, ajustes])

  function aplicarUm(item: LancamentoIncompleto) {
    aplicarAjuste(item, contaAjuste)
    setRev((r) => r + 1)
    toast.success(`Ajuste aplicado — Seq ${item.seq} · ${moedaBR(item.valor)}`)
  }

  function aplicarFortes() {
    const fortes = itens.filter(
      (i) => !ajustes.aplicados[i.seq] && !ajustes.ignorados[i.seq] && i.confianca >= 80,
    )
    if (fortes.length === 0) {
      toast.info('Nenhuma linha com confiança ≥80% para aplicar em lote.')
      return
    }
    aplicarVarios(fortes, contaAjuste)
    setRev((r) => r + 1)
    toast.success(`${fortes.length} ajustes aplicados na conta ${contaAjuste}`)
  }

  if (!estado) {
    return (
      <div className="p-4">
        <Card>
          <CardContent className="py-8 text-center text-[12px] text-slate-700">
            Importe a planilha do movimento para ver os ajustes pendentes.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="w-full px-2 py-2">
      <Cabecalho
        titulo="Ajustes Pendentes"
        descricao={`Lançamentos com um lado só — a contrapartida vai para ${NOME_CONTA_AJUSTE}`}
        icone={Wrench}
        cor="ambar"
        acoes={
          <span className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1 text-[10px] text-slate-700">
              Conta de ajuste
              <Input
                value={novaConta}
                onChange={(e) => setNovaConta(e.target.value.replace(/\D/g, ''))}
                onBlur={() => {
                  const n = Number(novaConta)
                  if (Number.isFinite(n) && n > 0) {
                    gravarContaAjuste(n)
                    setContaAjuste(Math.trunc(n))
                    setRev((r) => r + 1)
                  } else {
                    setNovaConta(String(contaAjuste))
                  }
                }}
                className="h-7 w-[70px] text-[11px]"
              />
            </label>
            <Button size="sm" className="h-7 text-[10px]" onClick={aplicarFortes}>
              <CheckCheck className="mr-1 h-3 w-3" /> Ajustar todos ≥80%
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={() => {
                if (!window.confirm('Desfazer TODOS os ajustes aplicados?')) return
                limparAjustes()
                setRev((r) => r + 1)
                toast.success('Ajustes desfeitos')
              }}
            >
              <RefreshCw className="mr-1 h-3 w-3" /> Desfazer tudo
            </Button>
          </span>
        }
      />

      {/* INDICADORES */}
      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Falta de contrapartida"
          valor={String(resumo.totalLinhas)}
          detalhe={moedaBR(resumo.totalValor)}
          cor="ambar"
        />
        <Indicador
          rotulo="Ajustadas"
          valor={String(resumo.ajustadas)}
          detalhe={moedaBR(resumo.ajustadasValor)}
          cor="verde"
        />
        <Indicador
          rotulo="A ajustar"
          valor={String(resumo.pendentes)}
          detalhe={moedaBR(resumo.pendentesValor)}
          cor="rosa"
        />
        <Indicador
          rotulo="Não ajustar"
          valor={String(resumo.ignoradas)}
          detalhe={moedaBR(resumo.ignoradasValor)}
          cor="cinza"
        />
      </div>

      {/* EXPLICAÇÃO — a regra contábil, curta */}
      <Card className="mb-2 border-amber-200 bg-amber-50/60">
        <CardContent className="py-2 text-[10.5px] leading-snug text-slate-800">
          <strong>Por que isso fecha o DRE:</strong> quando falta a contrapartida, o lançamento
          entra na soma com um lado só e a igualdade{' '}
          <strong>Ativo + Passivo + Resultado = 0</strong> não se cumpre. O ajuste lança o lado que
          falta contra a conta{' '}
          <strong>
            {contaAjuste} — {NOME_CONTA_AJUSTE}
          </strong>
          . Nada é apagado: o ajuste fica registrado, com data, e pode ser desfeito linha por linha.
          A composição de fechamento mostra quanto do zero veio de ajuste.
        </CardContent>
      </Card>

      {/* FILTROS */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        {(
          [
            ['pendentes', 'A ajustar'],
            ['fortes', 'Confiança ≥80%'],
            ['sem-base', 'Sem base'],
            ['ajustados', 'Ajustados'],
            ['todos', 'Todos'],
          ] as Array<[Filtro, string]>
        ).map(([k, r]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFiltro(k)}
            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
              filtro === k
                ? 'bg-amber-600 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:ring-slate-400'
            }`}
          >
            {r}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <Search className="h-3 w-3 text-slate-600" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="complemento, seq, conta…"
            className="h-6 w-[190px] text-[10.5px]"
          />
        </div>
      </div>

      {/* TABELA */}
      <Card className="overflow-hidden">
        <div className="max-h-[62vh] overflow-auto">
          <table className="tabela-sistema w-full min-w-[1180px] text-[10px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="text-left">Seq</th>
                <th className="text-left">Data</th>
                <th className="text-left">Empresa</th>
                <th className="text-left">Complemento planilha</th>
                <th className="text-right">Valor</th>
                <th className="text-left">O que falta</th>
                <th className="text-right">Conta existente</th>
                <th className="text-right">Proposta</th>
                <th className="text-right">Conf.</th>
                <th className="text-center">Situação</th>
                <th className="text-center">Ajuste</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((i) => {
                const aplicado = ajustes.aplicados[i.seq]
                const ignorado = ajustes.ignorados[i.seq]
                return (
                  <tr
                    key={i.seq}
                    className={aplicado ? 'bg-emerald-50/60' : ignorado ? 'bg-slate-100/70' : ''}
                  >
                    <td className="whitespace-nowrap font-mono text-[9.5px] text-slate-600">
                      {i.seq}
                    </td>
                    <td className="whitespace-nowrap text-[9.5px] text-slate-700">
                      {i.data ? i.data.split('-').reverse().join('/') : '—'}
                    </td>
                    <td className="text-[9.5px] text-slate-700">{i.empresa}</td>
                    <td className="max-w-[300px] text-slate-800" title={i.complemento}>
                      {i.complemento || '—'}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono font-semibold text-slate-900">
                      {moedaBR(i.valor)}
                    </td>
                    <td className="whitespace-nowrap text-[9.5px] text-amber-800">
                      {descreverFalta(i.falta)}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono text-slate-700">
                      {i.contaPreenchida ?? '—'}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono text-indigo-800">
                      {i.proposta ?? '—'}
                    </td>
                    <td
                      className={`whitespace-nowrap text-right font-mono ${
                        i.confianca >= 80
                          ? 'text-emerald-800'
                          : i.confianca >= 50
                            ? 'text-amber-800'
                            : 'text-slate-500'
                      }`}
                    >
                      {i.proposta ? `${i.confianca}%` : '—'}
                    </td>
                    <td className="whitespace-nowrap text-center text-[9px]">
                      {aplicado ? (
                        <span className="rounded bg-emerald-100 px-1 font-semibold text-emerald-800">
                          ajustado
                        </span>
                      ) : ignorado ? (
                        <span className="rounded bg-slate-200 px-1 text-slate-700">
                          não ajustar
                        </span>
                      ) : (
                        <span className="rounded bg-amber-100 px-1 font-semibold text-amber-800">
                          pendente
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-center">
                      {aplicado ? (
                        <button
                          type="button"
                          onClick={() => {
                            desfazerAjuste(i.seq)
                            setRev((r) => r + 1)
                            toast.success(`Ajuste desfeito — Seq ${i.seq}`)
                          }}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          desfazer
                        </button>
                      ) : (
                        <span className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => aplicarUm(i)}
                            disabled={i.contaPreenchida === null}
                            title={
                              i.contaPreenchida === null
                                ? 'Sem nenhum dos dois lados: precisa de decisão sua na base'
                                : `Lançar a contrapartida na conta ${contaAjuste}`
                            }
                            className="rounded bg-amber-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
                          >
                            ajustar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              ignorarLinha(i.seq)
                              setRev((r) => r + 1)
                            }}
                            title="Não vou ajustar esta linha"
                            className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[9px] text-slate-600 hover:bg-slate-100"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {lista.length === 0 && (
          <p className="px-3 py-4 text-center text-[11px] text-slate-700">
            Nenhum lançamento neste filtro.
          </p>
        )}
      </Card>

      {/* POR CONTA DE AJUSTE */}
      {resumo.porConta.length > 0 && (
        <Card className="mt-2">
          <CardContent className="py-2">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-600">
              Ajustes aplicados, por conta
            </p>
            <table className="w-full text-[10.5px]">
              <tbody>
                {resumo.porConta.map((c) => (
                  <tr key={c.conta}>
                    <td className="font-mono text-slate-800">{c.conta}</td>
                    <td className="text-slate-700">{c.linhas} lançamentos</td>
                    <td className="text-right font-mono font-semibold text-slate-900">
                      {moedaBR(c.valor)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-slate-300">
                  <td colSpan={2} className="font-bold uppercase text-slate-800">
                    Total ajustado
                  </td>
                  <td className="text-right font-mono font-bold text-emerald-800">
                    {moedaBR(resumo.ajustadasValor)}
                  </td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <p className="mt-1.5 flex items-start gap-1 text-[9.5px] leading-snug text-slate-600">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
        <span>
          O ajuste <strong>não altera a planilha</strong> e não apaga o lançamento original. Ele
          registra no sistema a contrapartida que falta, para o fechamento conferir. Lançamentos
          “sem os dois lados” precisam de decisão sua na base — o sistema não escolhe conta no lugar
          de ninguém. Lote ativo: {lerApelidoSalvo() ?? 'todas'}.
        </span>
      </p>
    </div>
  )
}
