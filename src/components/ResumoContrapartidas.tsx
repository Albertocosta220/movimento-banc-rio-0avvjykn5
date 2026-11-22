// RESUMO DE CONTRAPARTIDAS — fechamento do Razão
//
// PEDIDO DO ALBERTO
//   "No final da página quero que seja totalizada a contrapartida de todos os
//    lançamentos, se tiver 50 contas diferentes faça sempre o resumo pelo período do
//    relatório. Total das contrapartidas tem que bater com o total da partida, então
//    totalize as contas reduzidas da contrapartida, a descrição da contrapartida, a
//    soma a débito e soma a crédito, que o saldo inicial + débitos − créditos = saldo
//    final."
//
// O QUE ESTE BLOCO ENTREGA
//   Uma tabela por contrapartida, no fim do razão, com: reduzida · descrição ·
//   lançamentos · débito · crédito · saldo final. E, embaixo, o total — que é
//   confrontado com os totais do razão para provar que fecha.
//
// A CONFERÊNCIA É O PONTO CENTRAL
//   Ele foi explícito: "total das contrapartidas tem que bater com o total da partida".
//   Então o bloco não só soma: ele COMPARA e mostra se bate. Se não bater, aparece em
//   vermelho com a diferença — em vez de um total bonito que pode estar errado.
//   • créditos das contrapartidas  =  RECEBIMENTOS do razão
//   • débitos das contrapartidas   =  PAGAMENTOS do razão
//   (é a lógica da partida dobrada: quando a conta consultada recebe, a contrapartida
//    entrega; por isso os lados se invertem, e por isso os totais têm que casar)
import type { RazaoConta, ResumoContrapartidas } from '@/lib/engine/razao'
import { realNum } from '@/lib/engine/razao'

interface Props {
  resumo: ResumoContrapartidas
  // Contas do razão, para exibir o período e o total de lançamentos.
  contas: RazaoConta[]
  periodo: { de: string; ate: string }
}

function dataBR(iso: string): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

export default function ResumoContrapartidas({ resumo, contas, periodo }: Props) {
  if (resumo.contas.length === 0) return null

  const c = resumo.conferencia
  const totalLancamentos = resumo.contas.reduce((a, x) => a + x.lancamentos, 0)
  const varias = resumo.contas.length > 1

  return (
    <section className="mt-3 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-700">
          Resumo das contrapartidas
          <span className="rounded bg-slate-200 px-1 py-0 font-mono text-[10px] font-semibold text-slate-700">
            {resumo.contas.length} {resumo.contas.length === 1 ? 'conta' : 'contas'}
          </span>
        </h2>
        <span className="text-[10px] text-slate-500">
          Período {dataBR(periodo.de)} a {dataBR(periodo.ate)} · {totalLancamentos} lançamentos
        </span>
      </header>

      <div className="max-h-[52vh] overflow-auto">
        <table className="tabela-sistema w-full min-w-[760px] text-[10px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="text-right">Reduzida</th>
              <th className="text-left">Descrição da contrapartida</th>
              <th className="text-right">Lanç.</th>
              <th className="text-right">Débito</th>
              <th className="text-right">Crédito</th>
              <th className="text-right">Saldo inicial</th>
              <th className="text-right">Saldo final</th>
            </tr>
          </thead>
          <tbody>
            {resumo.contas.map((r) => (
              <tr key={r.reduzida}>
                <td className="valor-nowrap whitespace-nowrap text-right font-mono font-semibold text-slate-800">
                  {r.reduzida === 0 ? '—' : r.reduzida}
                </td>
                <td className="whitespace-normal break-words">{r.descricao}</td>
                <td className="valor-nowrap whitespace-nowrap text-right font-mono text-slate-500">
                  {r.lancamentos}
                </td>
                <td className="valor-nowrap whitespace-nowrap text-right font-mono text-indigo-700">
                  {r.debito ? realNum(r.debito) : ''}
                </td>
                <td className="valor-nowrap whitespace-nowrap text-right font-mono text-violet-700">
                  {r.credito ? realNum(r.credito) : ''}
                </td>
                <td className="valor-nowrap whitespace-nowrap text-right font-mono text-slate-400">
                  {/* Saldo de abertura da contrapartida não é carregado pelo razão de
                      outra conta: fica 0,00, dito com clareza, em vez de inventado. */}
                  0,00
                </td>
                <td
                  className={`valor-nowrap whitespace-nowrap text-right font-mono font-semibold ${
                    r.saldoFinal < 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {realNum(r.saldoFinal)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-100 font-bold">
            <tr>
              <td colSpan={2} className="text-[10px] uppercase text-slate-700">
                Total das contrapartidas
                {varias ? ` (${resumo.contas.length} contas)` : ''}
              </td>
              <td className="valor-nowrap text-right font-mono">{totalLancamentos}</td>
              <td className="valor-nowrap text-right font-mono text-indigo-800">
                {realNum(resumo.totalDebito)}
              </td>
              <td className="valor-nowrap text-right font-mono text-violet-800">
                {realNum(resumo.totalCredito)}
              </td>
              <td className="valor-nowrap text-right font-mono text-slate-500">0,00</td>
              <td
                className={`valor-nowrap text-right font-mono ${
                  resumo.totalSaldoFinal < 0 ? 'text-rose-800' : 'text-slate-900'
                }`}
              >
                {realNum(resumo.totalSaldoFinal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* CONFERÊNCIA — a prova de que fecha. */}
      <div className="border-t border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
          Conferência · saldo inicial + débitos − créditos = saldo final
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px]">
          <span className={c.debitoBate ? 'text-emerald-700' : 'text-rose-700'}>
            {c.debitoBate ? '✓' : '✗'} Débitos {realNum(c.debitoConfere)} = Pagamentos{' '}
            {realNum(c.pagamentosConta)}
          </span>
          <span className={c.creditoBate ? 'text-emerald-700' : 'text-rose-700'}>
            {c.creditoBate ? '✓' : '✗'} Créditos {realNum(c.creditoConfere)} = Recebimentos{' '}
            {realNum(c.recebimentosConta)}
          </span>
          <span className={c.saldoBate ? 'text-emerald-700' : 'text-slate-600'}>
            {c.saldoBate ? '✓' : '·'} Saldo das contrapartidas {realNum(c.saldoFinalContrapartidas)}{' '}
            (inverso do movimento da conta)
          </span>
        </div>
        {(!c.debitoBate || !c.creditoBate) && (
          <p className="mt-1 rounded bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
            <strong>Não fechou.</strong> A diferença indica lançamento sem os dois lados (partida ou
            contra vazia). Diferença em débito: {realNum(c.debitoConfere - c.pagamentosConta)} · em
            crédito: {realNum(c.creditoConfere - c.recebimentosConta)}.
          </p>
        )}
      </div>
    </section>
  )
}
