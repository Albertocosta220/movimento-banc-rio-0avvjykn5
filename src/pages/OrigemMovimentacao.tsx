// TELA: ORIGEM DE MOVIMENTAÇÃO
//
// Pedido do Alberto: "estas telas manter como Origem de Movimentação, deixe ele no
// menu lateral com opção de impressão PDF".
//
// O que é esta tela: o retrato de TUDO que já foi gravado no banco, separado por
// origem (lote). Para cada origem ela mostra:
//   • quantos lançamentos entraram;
//   • quanto de RECEBIMENTO (débito);
//   • quanto de PAGAMENTO (crédito);
//   • o líquido, que fecha em zero quando débito = crédito;
//   • o período coberto.
//
// Serve para responder à pergunta que importa: "já gravei esta origem? e o saldo do
// balanço e do DRE está sustentado por esses números?"
import { useMemo } from 'react'
import { Layers, RefreshCw } from 'lucide-react'
import { Cabecalho, Indicador } from '@/components/Padrao'
import BotaoPdf from '@/components/BotaoPdf'
import BotaoExcel from '@/components/BotaoExcel'
import { Button } from '@/components/ui/button'
import { baixarExcel, nomeComData, num, type AbaExcel } from '@/lib/excel'
import {
  useApp,
  useLivro,
  useTotaisPorOrigem,
  origensCSV,
  baixarBlob,
  conferirLivro,
} from '@/lib/engine'

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function compacto(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2).replace('.', ',')} bi`
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace('.', ',')} mi`
  if (abs >= 1_000) return `${(v / 1_000).toFixed(1).replace('.', ',')} mil`
  return moeda(v)
}

function dataBR(iso: string | null): string {
  if (!iso) return ''
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

export default function OrigemMovimentacao() {
  const { estado, decisoes } = useApp()
  const { livro, carregando, porLote } = useLivro(estado, decisoes)
  const t = useTotaisPorOrigem(livro.lancamentos)
  const conferencia = useMemo(() => conferirLivro(livro.lancamentos), [livro.lancamentos])

  // EXCEL: uma aba com a tabela por origem e uma com os documentos por lote.
  function exportarExcel(): void {
    const abas: AbaExcel[] = [
      {
        nome: 'Origens',
        titulo: 'Origem de Movimentação',
        subtitulo: `${t.origens.length} origem(ns) · recebimentos = débito · pagamentos = crédito`,
        colunas: [
          { titulo: 'Origem', largura: 34 },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
          { titulo: 'Recebimentos', largura: 18, tipo: 'moeda' },
          { titulo: 'Pagamentos', largura: 18, tipo: 'moeda' },
          { titulo: 'Líquido', largura: 16, tipo: 'moeda' },
          { titulo: 'Período', largura: 24 },
          { titulo: 'Fecha', largura: 8, alinhamento: 'center' },
        ],
        linhas: t.origens.map((o) => [
          o.origem,
          o.lancamentos,
          num(o.debito),
          num(o.credito),
          num(o.liquido),
          o.de && o.ate ? `${dataBR(o.de)} a ${dataBR(o.ate)}` : '',
          o.fecha ? 'sim' : 'não',
        ]),
        total: [
          'TOTAL',
          t.total.lancamentos,
          num(t.total.debito),
          num(t.total.credito),
          num(t.total.liquido),
          '',
          '',
        ],
      },
    ]

    if (porLote.length > 0) {
      abas.push({
        nome: 'Docs por lote',
        titulo: 'Documentos gravados por lote',
        subtitulo: 'Compara o que entrou com o que gerou lançamento',
        colunas: [
          { titulo: 'Lote', largura: 34 },
          { titulo: 'Documentos', largura: 14, tipo: 'inteiro' },
          { titulo: 'Geraram lançamento', largura: 20, tipo: 'inteiro' },
          { titulo: 'Sem conta', largura: 14, tipo: 'inteiro' },
        ],
        linhas: porLote.map((l) => {
          const gerou = t.origens.find((o) => o.origem === l.lote)?.lancamentos ?? 0
          return [l.lote, l.documentos, gerou, l.documentos - gerou]
        }),
      })
    }

    baixarExcel(abas, nomeComData('Origem de Movimentacao'))
  }

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Origem de Movimentação"
        descricao="Tudo o que já está gravado no banco, separado por origem — recebimentos, pagamentos e líquido"
        icone={Layers}
        cor="laranja"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo="Origem de Movimentacao" />
            <BotaoExcel aoGerar={exportarExcel} desabilitado={t.origens.length === 0} />
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={() =>
                baixarBlob(
                  'origem-de-movimentacao.csv',
                  new Blob([origensCSV(t)], { type: 'text/csv;charset=utf-8' }),
                )
              }
            >
              CSV
            </Button>
          </span>
        }
      />

      {/* Indicadores gerais */}
      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Origens no banco"
          valor={String(t.origens.length)}
          detalhe={t.origens.map((o) => o.origem).join(' · ') || 'nenhuma ainda'}
          cor="cinza"
        />
        <Indicador
          rotulo="Lançamentos"
          valor={t.total.lancamentos.toLocaleString('pt-BR')}
          detalhe="somando todas as origens"
          cor="indigo"
        />
        <Indicador
          rotulo="Recebimentos"
          valor={compacto(t.total.debito)}
          detalhe={`R$ ${moeda(t.total.debito)}`}
          cor="verde"
        />
        <Indicador
          rotulo="Pagamentos"
          valor={compacto(t.total.credito)}
          detalhe={`R$ ${moeda(t.total.credito)}`}
          cor="rosa"
        />
      </div>

      {/* Conferência do livro */}
      <div
        className={`mb-2 rounded-lg border px-2.5 py-1.5 text-[10.5px] ${
          conferencia.fecha
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : 'border-amber-300 bg-amber-50 text-amber-900'
        }`}
      >
        {conferencia.fecha ? (
          <>
            <strong>Livro fecha:</strong> débito {moeda(conferencia.debito)} = crédito{' '}
            {moeda(conferencia.credito)}. Partida dobrada conferida em todos os lançamentos.
          </>
        ) : (
          <>
            <strong>Atenção:</strong> débito {moeda(conferencia.debito)} e crédito{' '}
            {moeda(conferencia.credito)} diferem em {moeda(conferencia.diferenca)}. Confira as
            origens abaixo.
          </>
        )}
      </div>

      {/* Tabela por origem */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
          <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
            <Layers className="h-3.5 w-3.5" /> Origem de Movimentação
          </h2>
          <span className="flex items-center gap-2 text-[9.5px] text-slate-500">
            {carregando && (
              <span className="flex items-center gap-1">
                <RefreshCw className="h-2.5 w-2.5 animate-spin" /> carregando
              </span>
            )}
            recib. = débito · pag. = crédito
          </span>
        </header>

        <div className="overflow-x-auto">
          <table className="tabela-sistema w-full min-w-[720px] text-[10.5px]">
            <thead>
              <tr>
                <th className="text-left">Origem</th>
                <th className="text-right">Lançamentos</th>
                <th className="text-right">Recebimentos</th>
                <th className="text-right">Pagamentos</th>
                <th className="text-right">Líquido</th>
                <th className="text-center">Período</th>
                <th className="text-center">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {t.origens.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[11px] text-slate-500">
                    Nenhuma origem importada ainda. Importe o movimento bancário, a escrita fiscal
                    ou a depreciação — os totais aparecem aqui.
                  </td>
                </tr>
              )}
              {t.origens.map((o) => (
                <tr key={o.origem}>
                  <td className="whitespace-nowrap font-semibold text-slate-800">{o.origem}</td>
                  <td className="text-right font-mono text-slate-600">
                    {o.lancamentos.toLocaleString('pt-BR')}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono text-emerald-700">
                    {moeda(o.debito)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono text-rose-700">
                    {moeda(o.credito)}
                  </td>
                  <td
                    className={`whitespace-nowrap text-right font-mono font-semibold ${
                      Math.abs(o.liquido) < 0.005 ? 'text-slate-400' : 'text-slate-900'
                    }`}
                  >
                    {moeda(o.liquido)}
                  </td>
                  <td className="whitespace-nowrap text-center text-[9.5px] text-slate-500">
                    {o.de && o.ate ? `${dataBR(o.de)} – ${dataBR(o.ate)}` : '—'}
                  </td>
                  <td className="text-center text-[10px]">
                    {o.fecha ? (
                      <span className="text-emerald-700">sim</span>
                    ) : (
                      <span className="text-amber-700">não</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {t.origens.length > 0 && (
              <tfoot className="bg-slate-100 font-bold">
                <tr>
                  <td className="px-2 py-1 text-[10px] uppercase text-slate-700">Total</td>
                  <td className="px-2 py-1 text-right font-mono">
                    {t.total.lancamentos.toLocaleString('pt-BR')}
                  </td>
                  <td className="px-2 py-1 text-right font-mono">{moeda(t.total.debito)}</td>
                  <td className="px-2 py-1 text-right font-mono">{moeda(t.total.credito)}</td>
                  <td className="px-2 py-1 text-right font-mono">{moeda(t.total.liquido)}</td>
                  <td colSpan={2} className="px-2 py-1 text-center text-[9px] text-slate-500">
                    {t.origens.length} origem(ns)
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Documentos por lote gravado (inclui os que não geram lançamento) */}
      {porLote.length > 0 && (
        <section className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Documentos gravados por lote
            </h2>
          </header>
          <div className="overflow-x-auto">
            <table className="tabela-sistema w-full min-w-[380px] text-[10.5px]">
              <thead>
                <tr>
                  <th className="text-left">Lote</th>
                  <th className="text-right">Documentos</th>
                  <th className="text-right">Geraram lançamento</th>
                </tr>
              </thead>
              <tbody>
                {porLote.map((l) => {
                  const gerou = t.origens.find((o) => o.origem === l.lote)?.lancamentos ?? 0
                  return (
                    <tr key={l.lote}>
                      <td className="font-semibold text-slate-800">{l.lote}</td>
                      <td className="text-right font-mono">
                        {l.documentos.toLocaleString('pt-BR')}
                      </td>
                      <td className="text-right font-mono">
                        {gerou.toLocaleString('pt-BR')}
                        {gerou < l.documentos && (
                          <span className="ml-1 text-[9px] text-amber-700">
                            ({l.documentos - gerou} sem conta)
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="mt-2 text-center text-[9px] text-slate-400">
        Cada origem é gravada separada no banco, mas todas somam no mesmo livro — é dele que saem o
        Balancete, o DRE, o Razão e o Balanço. Documento sem conta ligada fica fora do cálculo e
        aparece como "sem conta" acima.
      </p>
    </div>
  )
}
