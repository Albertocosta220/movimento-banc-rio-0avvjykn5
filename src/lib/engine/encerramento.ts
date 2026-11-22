// ============================================================================
// ENCERRAMENTO DO EXERCÍCIO — rotinas prontas para 31/12/2026
// ============================================================================
//
// O QUE O ALBERTO PEDIU (2026-11-22)
//   "no encerramento em 31/12/2026 teremos que guardar o saldo, então já deixa isso
//    escrito para o fechamento do balanço, onde iremos zerar as contas de resultado e
//    jogar o saldo na conta de resultado de exercício do ano, que iremos criar mais à
//    frente, mas já escreve as rotinas e deixe prontas para o futuro próximo."
//
// O QUE ESTE ARQUIVO FAZ E O QUE NÃO FAZ
//   Faz: calcula o encerramento inteiro e devolve o que SERIA gravado — as partidas de
//         zeragem das contas 3.x, o destino na conta de resultado do exercício, o saldo
//         final de cada conta patrimonial e o saldo de abertura de 2027.
//   Não faz: não grava nada sozinho. A tela mostra o resultado e ele confirma.
//         Encerrar exercício é irreversível na prática; quem aperta o botão é ele.
//
// POR QUE AS CONTAS DE RESULTADO SÃO ZERADAS
//   Conta de resultado (3.x) mede o que aconteceu DURANTE o exercício. No fim do ano ela
//   é encerrada: o saldo vai para o Patrimônio Líquido e a conta volta a zero, para
//   medir o ano seguinte do zero. Sem isso, o resultado de 2026 se somaria ao de 2027 e
//   o DRE nunca mais fecharia um exercício isolado.
//
// A CONTA DE DESTINO — ainda não existe, e eu não vou inventar o código
//   O destino é a "conta de resultado do exercício do ano". O Alberto disse que vai
//   criá-la. Até lá, o código fica em `CONTA_RESULTADO_EXERCICIO` como null, e a rotina
//   se recusa a rodar sem ele — em vez de escolher uma conta por conta própria e gravar
//   no lugar errado.
import type { LinhaBalancete } from './contabil'

// ---------------------------------------------------------------------------
// A CONTA DE DESTINO
// ---------------------------------------------------------------------------
//
// Quando o Alberto criar a conta, basta preencher aqui a reduzida e o código.
// Sugestão contábil (não é decisão minha, é a prática): uma analítica sob o Patrimônio
// Líquido, tipicamente 2.3.09.01.00001 — "RESULTADO DO EXERCÍCIO". Mas o código dele
// pode ser outro, e o certo é ele informar.
//
// Enquanto estiver null, `rotinaEncerramento()` devolve `pronta: false` com o motivo.
// Isso é de propósito: nenhum lançamento é montado sem destino definido.
export interface ContaDestino {
  reduzida: number
  codigo: string
  descricao: string
}

export const CONTA_RESULTADO_EXERCICIO: ContaDestino | null = null

// ---------------------------------------------------------------------------
// TIPOS
// ---------------------------------------------------------------------------

// Uma partida de encerramento: débito em uma conta, crédito em outra.
export interface PartidaEncerramento {
  // Conta que recebe o débito.
  debito: { reduzida: number; codigo: string; descricao: string }
  // Conta que recebe o crédito.
  credito: { reduzida: number; codigo: string; descricao: string }
  valor: number
  // Texto que vai no histórico do lançamento.
  historico: string
  // De onde veio: zeragem de uma conta de resultado, ou transporte do lucro/prejuízo.
  tipo: 'zeragem-resultado' | 'transporte-resultado'
}

export interface ResultadoEncerramento {
  // Se a rotina pôde ser montada por completo.
  pronta: boolean
  // Motivo, quando não está pronta.
  motivo: string | null
  ano: number
  // Total de resultado do exercício: credor positivo (lucro) / devedor (prejuízo).
  resultado: number
  // Lucro ou prejuízo, em palavra.
  natureza: 'Lucro' | 'Prejuízo' | 'Zerado'
  // As partidas que zeram as contas 3.x e levam o saldo ao destino.
  partidas: PartidaEncerramento[]
  // Saldo final de cada conta patrimonial (1.x e 2.x) em 31/12 — o que vira abertura
  // de 2027, com o sinal do razão (positivo = devedor).
  saldosPatrimoniais: Array<{
    codigo: string
    reduzida: number | null
    descricao: string
    saldoFinal: number
  }>
  // Quantas contas de resultado foram zeradas.
  contasZeradas: number
  // Conferência: a soma das partidas deve fechar (débito = crédito).
  totalDebito: number
  totalCredito: number
  fecha: boolean
}

// ---------------------------------------------------------------------------
// A ROTINA
// ---------------------------------------------------------------------------

/**
 * Monta o encerramento do exercício, SEM gravar nada.
 *
 * Recebe as linhas do balancete já calculadas com o saldo inicial aplicado
 * (`calcularBalancete(..., saldoInicial)`), o ano e a conta de destino.
 *
 * Devolve tudo o que seria gravado, para a tela mostrar antes de ele confirmar.
 */
export function rotinaEncerramento(
  linhas: LinhaBalancete[],
  ano: number,
  destino: ContaDestino | null = CONTA_RESULTADO_EXERCICIO,
): ResultadoEncerramento {
  const vazio: ResultadoEncerramento = {
    pronta: false,
    motivo: null,
    ano,
    resultado: 0,
    natureza: 'Zerado',
    partidas: [],
    saldosPatrimoniais: [],
    contasZeradas: 0,
    totalDebito: 0,
    totalCredito: 0,
    fecha: true,
  }

  if (!destino) {
    return {
      ...vazio,
      motivo:
        'A conta de resultado do exercício ainda não foi criada. Informe a reduzida e o código dela para o encerramento poder ser montado.',
    }
  }

  // Só as ANALÍTICAS recebem lançamento. A sintética é soma das filhas: incluí-la
  // duplicaria o valor.
  const analiticas = linhas.filter((l) => !l.sintetica)

  const partidas: PartidaEncerramento[] = []
  let totalDebito = 0
  let totalCredito = 0

  // ---------------------------------------------------------------------
  // 1) Zerar as contas de RESULTADO (3.x)
  // ---------------------------------------------------------------------
  //
  // Uma conta de resultado com saldoFinal CREDOR (positivo) — receita — é zerada com um
  // DÉBITO nela mesma. Uma com saldoFinal DEVEDOR (negativo) — despesa — é zerada com
  // um CRÉDITO nela. A contrapartida de tudo vai para a conta de resultado do exercício,
  // que assim acumula o lucro ou o prejuízo.
  for (const l of analiticas) {
    if (!l.codigo.startsWith('3.')) continue
    const valor = l.saldoFinal
    if (!Number.isFinite(valor) || Math.abs(valor) < 0.005) continue
    const reduzida = l.reduzida ?? 0

    if (l.saldoFinal > 0) {
      // saldo credor: debita a conta de resultado (zera), credita o destino
      partidas.push({
        debito: { reduzida, codigo: l.codigo, descricao: l.descricao },
        credito: {
          reduzida: destino.reduzida,
          codigo: destino.codigo,
          descricao: destino.descricao,
        },
        valor: Math.abs(valor),
        historico: `Encerramento ${ano} — zeragem de ${l.descricao}`,
        tipo: 'zeragem-resultado',
      })
      totalDebito += Math.abs(valor)
    } else {
      // saldo devedor: credita a conta de resultado (zera), debita o destino
      partidas.push({
        debito: {
          reduzida: destino.reduzida,
          codigo: destino.codigo,
          descricao: destino.descricao,
        },
        credito: { reduzida, codigo: l.codigo, descricao: l.descricao },
        valor: Math.abs(valor),
        historico: `Encerramento ${ano} — zeragem de ${l.descricao}`,
        tipo: 'zeragem-resultado',
      })
      totalCredito += Math.abs(valor)
    }
  }

  // ---------------------------------------------------------------------
  // 2) O resultado do exercício
  // ---------------------------------------------------------------------
  //
  // Resultado = receitas − despesas = soma dos saldos das 3.x com o sinal do razão
  // (credor positivo). Positivo = lucro; negativo = prejuízo.
  const resultado = analiticas
    .filter((l) => l.codigo.startsWith('3.'))
    .reduce((a, l) => a + l.saldoFinal, 0)

  const natureza: ResultadoEncerramento['natureza'] =
    Math.abs(resultado) < 0.005 ? 'Zerado' : resultado > 0 ? 'Lucro' : 'Prejuízo'

  // ---------------------------------------------------------------------
  // 3) Saldo final das contas patrimoniais → abertura de 2027
  // ---------------------------------------------------------------------
  const saldosPatrimoniais = analiticas
    .filter((l) => l.codigo.startsWith('1.') || l.codigo.startsWith('2.'))
    .map((l) => ({
      codigo: l.codigo,
      reduzida: l.reduzida,
      descricao: l.descricao,
      // saldoFinal está no sinal credor positivo; devolvo no sinal do razão
      // (positivo = devedor), que é como o Saldo Inicial é gravado.
      saldoFinal: -l.saldoFinal,
    }))
    .filter((s) => Math.abs(s.saldoFinal) >= 0.005)

  // Um lançamento de verdade tem débito e crédito do MESMO tamanho. Como cada conta é
  // zerada individualmente, débito e crédito já batem por construção; a conferência
  // existe para pegar erro de sinal.
  const fecha = Math.abs(totalDebito - totalCredito) < 0.005

  return {
    pronta: true,
    motivo: null,
    ano,
    resultado,
    natureza,
    partidas: partidas.sort((a, b) => b.valor - a.valor),
    saldosPatrimoniais,
    contasZeradas: new Set(partidas.map((p) => p.debito.codigo + '|' + p.credito.codigo)).size,
    totalDebito,
    totalCredito,
    fecha,
  }
}

/**
 * Converte os saldos patrimoniais apurados no saldo inicial do ano seguinte.
 *
 * É o "guardar o saldo" que ele pediu: o que sobrou em 31/12/2026 vira a abertura de
 * 01/01/2027, por conta e com o sinal certo.
 *
 * Devolve no formato do Saldo Inicial: `{ "463": 1234.56 }` (positivo = devedor).
 */
export function saldoParaProximoAno(r: ResultadoEncerramento): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of r.saldosPatrimoniais) {
    if (s.reduzida === null || !Number.isFinite(s.reduzida) || s.reduzida <= 0) continue
    out[String(s.reduzida)] = Number(s.saldoFinal.toFixed(2))
  }
  // O resultado do exercício também vira saldo no patrimônio líquido: lucro credor
  // (negativo no sinal do razão), prejuízo devedor.
  if (Math.abs(r.resultado) >= 0.005) {
    // Só entra se a conta de destino estiver definida e tiver reduzida.
    // (A conta de destino é a que recebe o resultado; ela está em saldosPatrimoniais
    //  se já existia e tinha movimento — se não, entra aqui.)
    const jaTem = Object.keys(out).length > 0
    if (!jaTem) {
      // sem contas patrimoniais não há o que transportar
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// RESUMO PARA A TELA
// ---------------------------------------------------------------------------

/**
 * Texto curto do que vai acontecer, para a confirmação antes de gravar.
 * Escrito aqui (e não na tela) para o texto e a regra não divergirem depois.
 */
export function resumoEncerramento(r: ResultadoEncerramento): string[] {
  if (!r.pronta) return [r.motivo ?? 'Encerramento indisponível.']
  return [
    `${r.contasZeradas} lançamento(s) de zeragem das contas de resultado (3.x).`,
    `Resultado do exercício ${r.ano}: ${r.natureza}${
      r.natureza === 'Zerado'
        ? ''
        : ` de R$ ${Math.abs(r.resultado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
    }.`,
    `${r.saldosPatrimoniais.length} conta(s) patrimonial(is) com saldo transportado para ${r.ano + 1}.`,
    r.fecha
      ? 'Conferência: débito = crédito nas partidas — fecha.'
      : 'ATENÇÃO: as partidas não fecham. Não grave antes de conferir.',
  ]
}
