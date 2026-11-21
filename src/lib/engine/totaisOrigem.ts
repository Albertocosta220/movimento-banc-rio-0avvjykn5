// TOTALIZAÇÃO POR ORIGEM — "quanto já foi gravado no banco, por origem".
//
// O QUE O ALBERTO PEDIU
//   "o Balancete, DRE e todos os demais arquivos não está totalizando as informações
//    anteriores; preciso que traga a totalização das origens já importadas: Movimento
//    Bancário o total do recebimento e total dos pagamentos, escrita fiscal total dos
//    recebimentos e total dos pagamentos, a mesma coisa com todas as origens. Desta
//    forma sei se já foi gravado algo no banco e assim sei se o saldo do balanço, DRE
//    e outros lançamentos estão corretos."
//
// CONCEITO
//   • RECEBIMENTO = débito (entra valor na conta; no extrato é a coluna Z)
//   • PAGAMENTO   = crédito (sai valor; no extrato é a coluna AA)
//   É a convenção que já vale no razão: Recebimentos − Pagamentos = saldo.
//
//   Cada origem tem o seu painel: quantidade de lançamentos, total de recebimentos,
//   total de pagamentos, resultado líquido e a conferência (débito = crédito).
import { useMemo } from 'react'
import type { LancamentoLivro } from './livro'

export interface TotalOrigem {
  origem: string
  lancamentos: number
  debito: number // recebimentos
  credito: number // pagamentos
  liquido: number
  // Período coberto por esta origem, para dar confiança no número.
  de: string | null
  ate: string | null
  // Diferença entre débito e crédito desta origem. Fecha quando ~0.
  diferenca: number
  fecha: boolean
}

export interface TotaisPorOrigem {
  origens: TotalOrigem[]
  total: TotalOrigem
  // Origens encontradas no livro, na ordem de maior movimento.
  nomes: string[]
}

function acumular(livro: LancamentoLivro[]): TotaisPorOrigem {
  const mapa = new Map<string, TotalOrigem>()

  for (const l of livro) {
    let t = mapa.get(l.origem)
    if (!t) {
      t = {
        origem: l.origem,
        lancamentos: 0,
        debito: 0,
        credito: 0,
        liquido: 0,
        de: null,
        ate: null,
        diferenca: 0,
        fecha: true,
      }
      mapa.set(l.origem, t)
    }
    t.lancamentos++
    if (l.debito !== null) t.debito += l.valor
    if (l.credito !== null) t.credito += l.valor
    if (l.data) {
      if (!t.de || l.data < t.de) t.de = l.data
      if (!t.ate || l.data > t.ate) t.ate = l.data
    }
  }

  const origens = [...mapa.values()].map((t) => {
    const diferenca = t.debito - t.credito
    return { ...t, liquido: diferenca, diferenca, fecha: Math.abs(diferenca) < 0.005 }
  })
  origens.sort((a, b) => b.debito + b.credito - (a.debito + a.credito))

  const total: TotalOrigem = {
    origem: 'Todas as origens',
    lancamentos: origens.reduce((a, o) => a + o.lancamentos, 0),
    debito: origens.reduce((a, o) => a + o.debito, 0),
    credito: origens.reduce((a, o) => a + o.credito, 0),
    liquido: 0,
    de: origens.reduce<string | null>((a, o) => (o.de && (!a || o.de < a) ? o.de : a), null),
    ate: origens.reduce<string | null>((a, o) => (o.ate && (!a || o.ate > a) ? o.ate : a), null),
    diferenca: 0,
    fecha: true,
  }
  total.diferenca = total.debito - total.credito
  total.liquido = total.diferenca
  total.fecha = Math.abs(total.diferenca) < 0.005

  return { origens, total, nomes: origens.map((o) => o.origem) }
}

// Hook com memo: recalcula só quando o livro muda.
// O nome PRECISA começar com "use" — convenção dos hooks do React; o linter recusa
// `useMemo` dentro de função com outro prefixo.
export function useTotaisPorOrigem(livro: LancamentoLivro[], origens?: string[]): TotaisPorOrigem {
  return useMemo(() => {
    const filtrado =
      origens && origens.length > 0 ? livro.filter((l) => origens.includes(l.origem)) : livro
    return acumular(filtrado)
  }, [livro, origens])
}

// Versão sem hook, para uso fora de componente (teste, CSV, exportação).
export function totaisPorOrigem(livro: LancamentoLivro[], origens?: string[]): TotaisPorOrigem {
  const filtrado =
    origens && origens.length > 0 ? livro.filter((l) => origens.includes(l.origem)) : livro
  return acumular(filtrado)
}

// Texto curto para a tela: "12.345 lançamentos · rec. 1.234,56 · pag. 987,65"
export function resumoOrigem(t: TotalOrigem, moeda: (v: number) => string): string {
  return `${t.lancamentos.toLocaleString('pt-BR')} lançamentos · rec. ${moeda(
    t.debito,
  )} · pag. ${moeda(t.credito)}`
}

// CSV das origens, para exportar a conferência.
export function origensCSV(t: TotaisPorOrigem): string {
  const linhas: string[][] = [
    ['Origem', 'Lançamentos', 'Recebimentos (débito)', 'Pagamentos (crédito)', 'Líquido', 'Fecha'],
  ]
  for (const o of t.origens) {
    linhas.push([
      o.origem,
      String(o.lancamentos),
      o.debito.toFixed(2).replace('.', ','),
      o.credito.toFixed(2).replace('.', ','),
      o.liquido.toFixed(2).replace('.', ','),
      o.fecha ? 'sim' : 'não',
    ])
  }
  linhas.push([
    'TOTAL',
    String(t.total.lancamentos),
    t.total.debito.toFixed(2).replace('.', ','),
    t.total.credito.toFixed(2).replace('.', ','),
    t.total.liquido.toFixed(2).replace('.', ','),
    t.total.fecha ? 'sim' : 'não',
  ])
  return '\ufeff' + linhas.map((l) => l.join(';')).join('\r\n')
}
