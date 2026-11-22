// ============================================================================
// COMPOSIÇÃO DE FECHAMENTO — o fechamento de conferência no pé do DRE
// ============================================================================
//
// O QUE O ALBERTO PEDIU (2026-11-22)
//   "No DRE quero que no final faça a composição do total do Ativo em 31/12/2026, na
//    linha de baixo total do Passivo, na linha de baixo (Ativo − Passivo) Resultado, e
//    aí pegue o Resultado final da conta de Resultado e totalize, e faça na linha de
//    baixo (Ativo − Passivo) − (Resultado do DRE) tem que ser igual a zero. Pode fazer
//    este teste e se está zerando."
//
// POR QUE ESSA CONTA TEM QUE FECHAR — a lógica contábil, não um ajuste
//   A equação da partida dobrada é:
//       Ativo + Despesas = Passivo + Receitas
//   Passando as despesas para a direita:
//       Ativo − Passivo = Receitas − Despesas
//   E "Receitas − Despesas" é exatamente o Resultado do exercício, que é o que o DRE
//   totaliza. Logo:
//       (Ativo − Passivo) − Resultado do DRE = 0
//
//   Se der diferente de zero, NÃO é erro de arredondamento: significa que há lançamento
//   com um lado só (partida sem contra, ou conta fora do plano). É por isso que esta
//   linha vale a pena existir — ela aponta o problema em vez de escondê-lo.
//
// SINAL — por que uso magnitude
//   `saldoFinal` das linhas do balancete é CREDOR-POSITIVO (credito − debito). Então o
//   Ativo, que é devedor, chega negativo. Exibir "Ativo −R$ 138.786.472,61" e "Passivo
//   +R$ 138.786.472,61" seria correto e ilegível. Aqui mostro cada lado pelo seu valor
//   absoluto (a magnitude), que é como se confere num balanço impresso, e a diferença
//   A − P aparece com o sinal que tiver.
import type { LinhaBalancete, LinhaDre } from '@/lib/engine/contabil'

interface Props {
  balancete: { linhas: LinhaBalancete[] } | null
  dre: { linhas: LinhaDre[] } | null
  casas: number
  // Data de fechamento (a data "até" do relatório), mostrada no título.
  dataFecho: string
}

function n(v: number, casas: number): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })
}

export default function ComposicaoFechamento({ balancete, dre, casas, dataFecho }: Props) {
  if (!balancete || !dre) return null

  // Só as ANALÍTICAS: a sintética é soma das filhas, incluí-la duplicaria o valor.
  const analiticas = balancete.linhas.filter((l) => !l.sintetica)

  // ATIVO (1.x) e PASSIVO (2.x), pelo saldo FINAL (abertura + movimento do período).
  //
  // Uso `saldoFinal`, não `saldo`: o pedido é o total "em 31/12/2026", que é o saldo
  // acumulado com a abertura dentro. Com o saldo do período apenas, a conferência não
  // fecharia sempre que houvesse saldo inicial — e a abertura é justamente o que ele
  // acabou de pedir para incluir.
  const ativoCredor = analiticas
    .filter((l) => l.codigo.startsWith('1.'))
    .reduce((a, l) => a + l.saldoFinal, 0)
  const passivoCredor = analiticas
    .filter((l) => l.codigo.startsWith('2.'))
    .reduce((a, l) => a + l.saldoFinal, 0)

  // Magnitudes: ativo e passivo exibidos em positivo.
  const ativo = -ativoCredor
  const passivo = -passivoCredor

  // (Ativo − Passivo) = Resultado. Em magnitude: −(ativoCredor) − (−passivoCredor).
  const ativoMenosPassivo = passivoCredor - ativoCredor

  // Resultado do DRE: soma dos saldos das contas 3.x, credor-positivo.
  // Uso `l.valor` das linhas ANALÍTICAS do DRE para não somar duas vezes.
  const resultadoDre = dre.linhas
    .filter((l) => !l.sintetica && l.codigo.startsWith('3.'))
    .reduce((a, l) => a + l.valor, 0)

  const diferenca = ativoMenosPassivo - resultadoDre
  const fecha = Math.abs(diferenca) < 0.01

  // Sem nenhum movimento e sem abertura, não há o que compor.
  if (ativo === 0 && passivo === 0 && resultadoDre === 0) return null

  return (
    <div className="border-t-2 border-slate-300 bg-slate-50 px-2.5 py-1.5">
      <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
        Composição de fechamento ·{' '}
        {dataFecho ? dataFecho.split('-').reverse().join('/') : 'fim do período'}
      </p>

      <table className="w-full text-[10.5px]">
        <tbody>
          <tr>
            <td className="w-[42%] text-slate-700">Total do Ativo</td>
            <td className="text-right font-mono font-semibold text-indigo-800">
              {n(ativo, casas)}
            </td>
          </tr>
          <tr>
            <td className="text-slate-700">Total do Passivo (inclui Patrimônio Líquido)</td>
            <td className="text-right font-mono font-semibold text-amber-800">
              {n(passivo, casas)}
            </td>
          </tr>
          <tr className="border-t border-slate-300">
            <td className="font-semibold text-slate-800">Ativo − Passivo</td>
            <td className="text-right font-mono font-bold text-slate-900">
              {n(ativoMenosPassivo, casas)}
            </td>
          </tr>
          <tr>
            <td className="text-slate-700">Resultado do DRE (contas 3.x)</td>
            <td className="text-right font-mono font-semibold text-emerald-800">
              {n(resultadoDre, casas)}
            </td>
          </tr>
          <tr className="border-t-2 border-slate-400">
            <td className="font-bold uppercase text-slate-800">
              (Ativo − Passivo) − Resultado do DRE
            </td>
            <td
              className={`text-right font-mono text-[12px] font-bold ${
                fecha ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {fecha ? '0,00 ✓' : n(diferenca, casas)}
            </td>
          </tr>
        </tbody>
      </table>

      <p
        className={`mt-1 text-[9.5px] leading-snug ${fecha ? 'text-emerald-700' : 'text-rose-700'}`}
      >
        {fecha ? (
          <>
            ✓ Fecha em zero. A diferença entre o Ativo e o Passivo é exatamente o resultado do
            exercício — é a partida dobrada conferida.
          </>
        ) : (
          <>
            ✗ Não fecha: diferença de <strong>{n(diferenca, casas)}</strong>. Isso indica lançamento
            com um lado só (Partida sem Contra, ou conta que não existe no plano) — não é
            arredondamento. Confira as contas com saldo e sem contrapartida antes de fechar o
            exercício.
          </>
        )}
      </p>
    </div>
  )
}
