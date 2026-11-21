// PAINEL DE TOTALIZAÇÃO POR ORIGEM
//
// Mostra, para cada origem já importada, quantos lançamentos existem e quanto de
// recebimento e de pagamento entrou no banco. É a conferência que o Alberto pediu:
// "desta forma sei se já foi gravado algo no banco e assim sei se o saldo do balanço,
// DRE e outros lançamentos estão corretos".
//
// Recebimento = débito · Pagamento = crédito (mesma convenção do razão).
import { ArrowDownLeft, ArrowUpRight, Layers } from 'lucide-react'
import { useApp, useLivro, usarTotaisPorOrigem, origensCSV, baixarBlob } from '@/lib/engine'
import { Download } from 'lucide-react'

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

interface Props {
  // Título opcional, para a tela dizer a que se refere.
  titulo?: string
  // Limita o painel a estas origens (vazio = todas).
  origens?: string[]
}

export default function TotaisOrigens({ titulo = 'Totalização por origem', origens }: Props) {
  const { estado, decisoes } = useApp()
  const { livro, carregando } = useLivro(estado, decisoes)
  const t = usarTotaisPorOrigem(livro.lancamentos, origens)

  if (t.origens.length === 0) {
    return (
      <div className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-500">
        Nenhuma origem importada ainda. Importe o movimento bancário ou a escrita fiscal — os totais
        aparecem aqui.
      </div>
    )
  }

  return (
    <section className="mb-2 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
          <Layers className="h-3.5 w-3.5" /> {titulo}
        </h2>
        <div className="flex items-center gap-2">
          {carregando && <span className="text-[9px] text-slate-400">carregando…</span>}
          <span
            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
              t.total.fecha ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
            }`}
          >
            {t.total.fecha ? 'recebimentos = pagamentos' : `diferença ${moeda(t.total.diferenca)}`}
          </span>
          <button
            type="button"
            onClick={() =>
              baixarBlob(
                'totais-por-origem.csv',
                new Blob([origensCSV(t)], { type: 'text/csv;charset=utf-8' }),
              )
            }
            className="flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-[9.5px] text-slate-600 hover:bg-slate-100"
          >
            <Download className="h-2.5 w-2.5" /> CSV
          </button>
        </div>
      </header>

      <div className="overflow-x-auto">
        <table className="tabela-sistema w-full min-w-[640px] text-[10px]">
          <thead>
            <tr>
              <th className="text-left">Origem</th>
              <th className="text-right">Lançamentos</th>
              <th className="text-right">Recebimentos</th>
              <th className="text-right">Pagamentos</th>
              <th className="text-right">Líquido</th>
              <th className="text-center">Período</th>
            </tr>
          </thead>
          <tbody>
            {t.origens.map((o) => (
              <tr key={o.origem}>
                <td className="whitespace-nowrap font-semibold text-slate-800">{o.origem}</td>
                <td className="text-right font-mono text-slate-600">
                  {o.lancamentos.toLocaleString('pt-BR')}
                </td>
                <td className="whitespace-nowrap text-right font-mono text-emerald-700">
                  <ArrowDownLeft className="mr-0.5 inline h-2.5 w-2.5" />
                  {moeda(o.debito)}
                </td>
                <td className="whitespace-nowrap text-right font-mono text-rose-700">
                  <ArrowUpRight className="mr-0.5 inline h-2.5 w-2.5" />
                  {moeda(o.credito)}
                </td>
                <td
                  className={`whitespace-nowrap text-right font-mono font-semibold ${
                    Math.abs(o.liquido) < 0.005 ? 'text-slate-400' : 'text-slate-900'
                  }`}
                >
                  {moeda(o.liquido)}
                </td>
                <td className="whitespace-nowrap text-center text-[9px] text-slate-500">
                  {o.de && o.ate
                    ? `${o.de.slice(8, 10)}/${o.de.slice(5, 7)} – ${o.ate.slice(8, 10)}/${o.ate.slice(5, 7)}`
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-100 font-bold">
            <tr>
              <td className="px-2 py-1 text-[10px] uppercase text-slate-700">Total</td>
              <td className="px-2 py-1 text-right font-mono">
                {t.total.lancamentos.toLocaleString('pt-BR')}
              </td>
              <td className="px-2 py-1 text-right font-mono">{moeda(t.total.debito)}</td>
              <td className="px-2 py-1 text-right font-mono">{moeda(t.total.credito)}</td>
              <td className="px-2 py-1 text-right font-mono">{moeda(t.total.liquido)}</td>
              <td className="px-2 py-1 text-center text-[9px] text-slate-500">
                {t.origens.length} origem(ns)
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
