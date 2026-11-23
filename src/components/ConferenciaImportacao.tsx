// ============================================================================
// TELA: CONFERÊNCIA DA IMPORTAÇÃO — decidir antes de aplicar
// ============================================================================
//
// A pergunta dele, literal:
//   "consegue analisar e ver se tem lançamentos faltando ou a mais no arquivo de origem,
//    e no sistema se está igual ou diferente, e listar na hora da importação para
//    analisar se integra ou substitui ou não?"
//
// Esta tela é a resposta: três colunas de números no topo, três listas no corpo e três
// botões no fim — INTEGRAR, SUBSTITUIR, NÃO IMPORTAR. Nada é gravado antes do clique.
//
// POR QUE A TELA DIZ O TAMANHO EM REAIS, E NÃO SÓ A QUANTIDADE
//   "37 lançamentos faltando" não diz se o buraco é de R$ 300 ou de R$ 3 milhões. Ele
//   decide olhando o valor: uma diferença de R$ 300 pode esperar, uma de R$ 3 milhões
//   não. Por isso cada grupo mostra linhas E soma.
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, FileMinus, FilePlus, Minus, X } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { moedaBR, dataBR } from '@/lib/engine'
import type { ComparacaoImportacao, DecisaoImportacao, LinhaComparada } from '@/lib/engine'

type Grupo = 'novos' | 'faltando' | 'alterados'

interface Props {
  comparacao: ComparacaoImportacao
  // Nome do arquivo, para o título
  arquivo: string
  ocupado?: boolean
  aoDecidir: (decisao: DecisaoImportacao) => void
}

const CORES: Record<Grupo, { selo: string; titulo: string }> = {
  novos: { selo: 'bg-sky-100 text-sky-900', titulo: 'text-sky-900' },
  faltando: { selo: 'bg-rose-100 text-rose-900', titulo: 'text-rose-900' },
  alterados: { selo: 'bg-amber-100 text-amber-900', titulo: 'text-amber-900' },
}

export default function ConferenciaImportacao({ comparacao, arquivo, ocupado, aoDecidir }: Props) {
  const [grupo, setGrupo] = useState<Grupo | null>(null)
  const [busca, setBusca] = useState('')
  const [verTodos, setVerTodos] = useState(false)

  const c = comparacao
  const identico = c.novos.length === 0 && c.alterados.length === 0 && c.faltando.length === 0

  const lista = useMemo<LinhaComparada[]>(() => {
    if (!grupo) return []
    let l = c[grupo]
    if (busca.trim() !== '') {
      const q = busca.trim().toLowerCase()
      l = l.filter(
        (x) =>
          (x.complemento ?? '').toLowerCase().includes(q) ||
          (x.historico ?? '').toLowerCase().includes(q) ||
          x.seq.includes(q),
      )
    }
    return l
  }, [grupo, c, busca])

  const mostradas = verTodos ? lista : lista.slice(0, 150)

  function Selo({ n, rotulo, grupo: g }: { n: number; rotulo: string; grupo: Grupo }) {
    return (
      <button
        type="button"
        onClick={() => {
          setGrupo(g)
          setBusca('')
          setVerTodos(false)
        }}
        disabled={n === 0}
        className={`flex flex-col items-start rounded border px-2 py-1 text-left transition ${
          n === 0
            ? 'cursor-default border-slate-200 bg-slate-50 opacity-60'
            : grupo === g
              ? 'border-slate-500 bg-white ring-1 ring-slate-400'
              : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <span className="text-[9px] font-bold uppercase tracking-wide text-slate-600">
          {rotulo}
        </span>
        <span className="font-mono text-[15px] font-bold text-slate-900">
          {n.toLocaleString('pt-BR')}
        </span>
      </button>
    )
  }

  // Lista vazia em tudo: o arquivo é idêntico ao sistema. Não há o que decidir além de
  // seguir (e seguir aqui não reescreve nada de errado — o diff é zero).
  if (identico) {
    return (
      <Card className="border-emerald-300 bg-emerald-50">
        <CardContent className="py-3">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-emerald-900">
            <Check className="h-4 w-4" />
            O arquivo é idêntico ao que já está no sistema
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-700">
            {c.totalArquivo.toLocaleString('pt-BR')} lançamentos, todos iguais — nada foi alterado,
            nada falta. Não há nada a integrar nem a substituir.
          </p>
          <Button
            size="sm"
            className="mt-2 h-7 bg-emerald-700 text-[11px] text-white hover:bg-emerald-800"
            onClick={() => aoDecidir('integrar')}
            disabled={ocupado}
          >
            Seguir com a importação
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-indigo-300 bg-indigo-50/50">
      <CardContent className="py-2.5">
        {/* CABEÇALHO: o que foi comparado */}
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
          <p className="text-[12px] font-bold text-slate-900">
            Conferência da importação — {arquivo}
          </p>
          <p className="text-[10px] text-slate-600">
            arquivo: {c.totalArquivo.toLocaleString('pt-BR')} lançamentos
            {c.periodoArquivo.de && (
              <>
                {' '}
                ({dataBR(c.periodoArquivo.de)} a {dataBR(c.periodoArquivo.ate)})
              </>
            )}{' '}
            · sistema: {c.totalSistema.toLocaleString('pt-BR')} lançamentos
            {c.periodoAnterior.de && (
              <>
                {' '}
                ({dataBR(c.periodoAnterior.de)} a {dataBR(c.periodoAnterior.ate)})
              </>
            )}
          </p>
        </div>

        {/* OS TRÊS NÚMEROS */}
        <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col rounded border border-sky-300 bg-white px-2 py-1">
            <Selo n={c.novos.length} rotulo="Novos no arquivo" grupo="novos" />
            <span className="mt-0.5 font-mono text-[10px] text-slate-700">
              {moedaBR(c.somaNovos)}
            </span>
            <span className="text-[9px] leading-tight text-slate-500">
              estão na planilha e não no sistema
            </span>
          </div>

          <div className="flex flex-col rounded border border-rose-300 bg-white px-2 py-1">
            <Selo n={c.faltando.length} rotulo="Só no sistema" grupo="faltando" />
            <span className="mt-0.5 font-mono text-[10px] text-slate-700">
              {moedaBR(c.somaFaltando)}
            </span>
            <span className="text-[9px] leading-tight text-slate-500">
              estão no sistema e não no arquivo
            </span>
          </div>

          <div className="flex flex-col rounded border border-amber-300 bg-white px-2 py-1">
            <Selo n={c.alterados.length} rotulo="Diferentes" grupo="alterados" />
            <span className="mt-0.5 font-mono text-[10px] text-slate-700">
              {moedaBR(c.somaAlterados)}
            </span>
            <span className="text-[9px] leading-tight text-slate-500">
              o mesmo lançamento com algum campo diferente
            </span>
          </div>

          <div className="flex flex-col rounded border border-emerald-300 bg-white px-2 py-1">
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-600">
              Iguais
            </span>
            <span className="font-mono text-[15px] font-bold text-emerald-800">
              {c.iguais.toLocaleString('pt-BR')}
            </span>
            <span className="text-[9px] leading-tight text-slate-500">nada a fazer nestes</span>
          </div>
        </div>

        {/* ALERTA QUANDO O ARQUIVO É UM RECORTE — o caso mais perigoso */}
        {c.faltando.length > 0 && (
          <p className="mb-2 flex items-start gap-1.5 rounded border border-rose-300 bg-rose-50 px-2 py-1.5 text-[10.5px] leading-snug text-rose-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>{c.faltando.length.toLocaleString('pt-BR')} lançamentos</strong> existem no
              sistema e não vêm neste arquivo ({moedaBR(c.somaFaltando)}). Se a planilha é só um
              recorte do período, escolha <strong>Integrar</strong> — eles serão mantidos.{' '}
              <strong>Substituir</strong> marcaria esses {c.faltando.length.toLocaleString('pt-BR')}{' '}
              como excluídos.
            </span>
          </p>
        )}

        {/* A LISTA DO GRUPO ESCOLHIDO */}
        {grupo && (
          <div className="rounded border border-slate-300 bg-white">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-1.5 py-1">
              <span className={`text-[10px] font-bold uppercase ${CORES[grupo].titulo}`}>
                {grupo === 'novos'
                  ? 'Novos no arquivo'
                  : grupo === 'faltando'
                    ? 'Só no sistema'
                    : 'Diferentes'}
              </span>
              <span className="text-[9.5px] text-slate-600">
                {lista.length.toLocaleString('pt-BR')} lançamento(s)
              </span>
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="filtrar por seq, complemento, histórico…"
                className="ml-auto h-6 w-[210px] text-[10px]"
              />
              <button
                type="button"
                onClick={() => setGrupo(null)}
                className="rounded border border-slate-300 px-1 py-0.5 text-[9px] text-slate-600 hover:bg-slate-50"
              >
                fechar
              </button>
            </div>

            <div className="max-h-[38vh] overflow-auto">
              <table className="tabela-sistema w-full min-w-[980px] text-[10px]">
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr>
                    <th className="text-left">Seq</th>
                    <th className="text-left">Data</th>
                    <th className="text-left">Empresa</th>
                    <th className="text-left">Complemento / histórico</th>
                    <th className="text-right">Valor</th>
                    {grupo === 'alterados' && <th className="text-left">O que mudou</th>}
                  </tr>
                </thead>
                <tbody>
                  {mostradas.map((l) => (
                    <tr key={l.chave} className="align-top">
                      <td className="whitespace-nowrap px-1.5 py-0.5 font-mono text-slate-700">
                        {l.seq}
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-0.5 text-slate-700">
                        {dataBR(l.data)}
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-0.5 text-slate-700">
                        {l.empresa ?? '—'}
                      </td>
                      <td className="px-1.5 py-0.5 text-slate-800">
                        <span className="block whitespace-normal break-words leading-snug">
                          {l.complemento || l.historico || '—'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-0.5 text-right font-mono font-semibold text-slate-900">
                        {l.valor === null ? '—' : moedaBR(l.valor)}
                      </td>
                      {grupo === 'alterados' && (
                        <td className="px-1.5 py-0.5">
                          {l.campos.length === 0 ? (
                            <span className="text-[9px] text-slate-500">—</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {l.campos.slice(0, 5).map((cp) => (
                                <li key={cp.campo} className="text-[9px] leading-snug">
                                  <span className="font-semibold text-slate-800">{cp.campo}:</span>{' '}
                                  <span className="text-rose-800 line-through">
                                    {cp.antes ?? '(vazio)'}
                                  </span>{' '}
                                  <ArrowRight className="inline h-2 w-2 text-slate-500" />{' '}
                                  <span className="font-semibold text-emerald-800">
                                    {cp.depois ?? '(vazio)'}
                                  </span>
                                </li>
                              ))}
                              {l.campos.length > 5 && (
                                <li className="text-[9px] text-slate-500">
                                  +{l.campos.length - 5} campo(s)
                                </li>
                              )}
                            </ul>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {lista.length === 0 && (
                <p className="px-2 py-3 text-center text-[10.5px] text-slate-600">
                  Nenhum lançamento neste filtro.
                </p>
              )}
              {lista.length > mostradas.length && (
                <div className="border-t border-slate-200 px-2 py-1 text-center">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-[10px]"
                    onClick={() => setVerTodos(true)}
                  >
                    mostrar os {lista.length.toLocaleString('pt-BR')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* AS TRÊS DECISÕES */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-300 pt-2">
          <Button
            size="sm"
            className="h-7 bg-emerald-700 text-[11px] font-semibold text-white hover:bg-emerald-800"
            disabled={ocupado}
            onClick={() => aoDecidir('integrar')}
            title="Grava o que é novo e o que mudou; mantém o que só existe no sistema"
          >
            <FilePlus className="mr-1 h-3.5 w-3.5" />
            Integrar ({c.novos.length + c.alterados.length})
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="h-7 border-rose-400 text-[11px] font-semibold text-rose-800 hover:bg-rose-50"
            disabled={ocupado}
            onClick={() => {
              if (
                c.faltando.length > 0 &&
                !window.confirm(
                  `Substituir vai marcar ${c.faltando.length.toLocaleString('pt-BR')} lançamentos como excluídos ` +
                    `(${moedaBR(c.somaFaltando)}), porque eles não estão neste arquivo.\n\n` +
                    'Eles não somem do histórico — ficam marcados e podem ser restaurados. Confirmar?',
                )
              ) {
                return
              }
              aoDecidir('substituir')
            }}
            title="Grava tudo e marca como excluído o que não está no arquivo"
          >
            <FileMinus className="mr-1 h-3.5 w-3.5" />
            Substituir
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-[11px]"
            disabled={ocupado}
            onClick={() => aoDecidir('nao')}
            title="Não importa: o que está no sistema continua exatamente como está"
          >
            <X className="mr-1 h-3.5 w-3.5" />
            Não importar
          </Button>

          <span className="ml-auto flex items-center gap-1 text-[9.5px] text-slate-600">
            <Minus className="h-3 w-3" />
            nada é gravado antes de você escolher
          </span>
        </div>

        <p className="mt-1.5 flex items-start gap-1 text-[9px] leading-snug text-slate-600">
          <Badge variant="outline" className="h-4 shrink-0 px-1 text-[8px]">
            regra
          </Badge>
          <span>
            <strong>Integrar</strong> é o normal: a planilha nova costuma ser um recorte do período,
            então o resto do sistema não pode sumir. <strong>Substituir</strong> só quando o arquivo
            é a base completa e você quer que ele mande — inclusive apagando o que sumiu.
          </span>
        </p>
      </CardContent>
    </Card>
  )
}
