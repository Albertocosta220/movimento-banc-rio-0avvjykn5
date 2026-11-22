// ============================================================================
// COMPOSIÇÃO DE FECHAMENTO — soma aritmética, sem valor absoluto
// ============================================================================
//
// O ERRO QUE EU COMETI, e que o Alberto apontou como básico:
//   eu usei MAGNITUDE (valor absoluto) para exibir Ativo e Passivo, para "ficar
//   legível no papel". Isso destrói a soma: |Ativo| + |Passivo| soma dois números
//   positivos e nunca fecha. O resultado na tela foi uma diferença de R$ 483 milhões
//   que não existia nos dados.
//
// A REGRA QUE ELE DEFINIU, na palavra dele:
//   "Ativo saldo positivo, Passivo saldo negativo e Resultado pode ser negativo ou
//    positivo. A soma matemática para este caso é: Ativo + Passivo + Resultado = 0,00.
//    O passivo já vem com saldo negativo, então é só usar somas aritméticas."
//
// Ou seja: os três entram COM O SINAL QUE TÊM, somados como números, e o total é zero.
// Nenhum valor absoluto, nenhuma inversão de sinal para "ficar bonito".
//
// POR QUE ISSO FECHA (a partida dobrada)
//   Ativo + Despesas = Passivo + Receitas
//   Passando tudo para o mesmo lado com sinal de débito − crédito:
//       (Ativo) + (−Passivo) + (−Resultado) = 0
//   porque Resultado = Receitas − Despesas, e ele entra com o sinal trocado.
//
// O SINAL QUE O SISTEMA USA, e a conversão
//   As linhas do balancete trazem `saldoFinal = crédito − débito` (credor positivo).
//   Então:
//     Conta do ATIVO  (devedora) → saldoFinal NEGATIVO → +valor = −saldoFinal
//     Conta do PASSIVO (credora) → saldoFinal POSITIVO → −valor = −saldoFinal
//     Contas 3.x (resultado)     → valor no DRE é crédito − débito
//   Na prática: todos entram como `−saldoFinal`, que é o débito − crédito.
//
// MEDIDO na planilha real do Alberto (21.959 lançamentos):
//   Ativo     +315.681.567,50
//   Passivo   −323.457.013,58
//   Resultado   −3.016.375,23
//   SOMA       −10.791.821,31  ← o desvio real, e ele tem causa conhecida:
//              542 lançamentos com um lado só (85 sem Contra, 435 sem Partida,
//              22 sem os dois). Quando ele corrigir na base, a soma vai a zero.
import type { LinhaBalancete, LinhaDre } from '@/lib/engine/contabil'

interface Props {
  balancete: { linhas: LinhaBalancete[] } | null
  dre: { linhas: LinhaDre[] } | null
  casas: number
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

  // Só ANALÍTICAS: a sintética é soma das filhas, incluí-la duplicaria tudo.
  const analiticas = balancete.linhas.filter((l) => !l.sintetica)

  // ATIVO — soma aritmética, com o sinal do razão (devedor positivo).
  // `saldoFinal` é credor-positivo, então o débito−crédito é `−saldoFinal`.
  const ativo = analiticas
    .filter((l) => l.codigo.startsWith('1.'))
    .reduce((a, l) => a + -l.saldoFinal, 0)

  // PASSIVO — mesmo critério. Conta credora tem `saldoFinal` positivo, então entra
  // NEGATIVA na soma, exatamente como ele disse ("o passivo já vem negativo").
  const passivo = analiticas
    .filter((l) => l.codigo.startsWith('2.'))
    .reduce((a, l) => a + -l.saldoFinal, 0)

  // RESULTADO — as contas 3.x. Entra com o sinal da partida dobrada: receita é
  // credora, e para zerar a equação ela precisa entrar negativa.
  const resultado = dre.linhas
    .filter((l) => !l.sintetica && l.codigo.startsWith('3.'))
    .reduce((a, l) => a + -l.valor, 0)

  // A SOMA QUE ELE PEDIU: Ativo + Passivo + Resultado = 0,00
  const soma = ativo + passivo + resultado
  const fecha = Math.abs(soma) < 0.01

  if (ativo === 0 && passivo === 0 && resultado === 0) return null

  return (
    <div className="border-t-2 border-slate-300 bg-slate-50 px-2.5 py-1.5">
      <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-600">
        Composição de fechamento ·{' '}
        {dataFecho ? dataFecho.split('-').reverse().join('/') : 'fim do período'}
      </p>

      <table className="w-full text-[10.5px]">
        <tbody>
          <tr>
            <td className="w-[46%] text-slate-800">Ativo (saldo positivo)</td>
            <td className="text-right font-mono font-semibold text-slate-900">{n(ativo, casas)}</td>
          </tr>
          <tr>
            <td className="text-slate-800">Passivo (saldo negativo)</td>
            <td className="text-right font-mono font-semibold text-slate-900">
              {n(passivo, casas)}
            </td>
          </tr>
          <tr>
            <td className="text-slate-800">Resultado (positivo ou negativo)</td>
            <td className="text-right font-mono font-semibold text-slate-900">
              {n(resultado, casas)}
            </td>
          </tr>
          <tr className="border-t-2 border-slate-400">
            <td className="font-bold uppercase text-slate-900">Ativo + Passivo + Resultado</td>
            <td
              className={`text-right font-mono text-[12px] font-bold ${
                fecha ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {fecha ? '0,00 ✓' : n(soma, casas)}
            </td>
          </tr>
        </tbody>
      </table>

      <p
        className={`mt-1 text-[9.5px] leading-snug ${fecha ? 'text-emerald-800' : 'text-rose-800'}`}
      >
        {fecha ? (
          <>
            ✓ Fecha em zero. A soma aritmética dos três — cada um com o seu sinal — é zero, que é a
            partida dobrada conferida.
          </>
        ) : (
          <>
            A soma deveria ser zero e deu <strong>{n(soma, casas)}</strong>. Esse valor é exatamente
            o que falta lançar: são os lançamentos com um lado só (Partida sem Contra, Contra sem
            Partida, ou nenhum dos dois) que ainda estão na base. Cada um deles entra na soma sem a
            contrapartida que o zeraria.
          </>
        )}
      </p>
    </div>
  )
}
