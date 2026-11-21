// LIVRO ÚNICO — a fonte de verdade de TODOS os relatórios.
//
// O PROBLEMA QUE ISTO RESOLVE
// O movimento bancário (lote Financeiro) e a escrita fiscal (lote Fiscal) moravam em
// lugares diferentes: um no estado da planilha, o outro num banco IndexedDB próprio.
// Os relatórios somavam SÓ o movimento bancário. Resultado: importava-se a escrita
// fiscal ou a depreciação, os documentos apareciam na tela, mas o balancete, o DRE, a
// razão e o dashboard continuavam com os mesmos números — os saldos "não atualizavam".
//
// A REGRA AGORA
// Cada origem é GRAVADA SEPARADA (Financeiro, Fiscal, Depreciação, Folha, Impostos…)
// mas TODAS somam no mesmo livro. Balancete, DRE, razão, balanço e dashboard leem
// esse livro. Importou qualquer arquivo, de qualquer origem, as telas recalculam.
//
// COMO CADA ORIGEM ENTRA
//   Financeiro → Partida (AD) é o débito, Contra (AE) é o crédito, Conferência (AC)
//                é o valor. Lançamento sem as duas contas não entra (não há o que somar).
//   Fiscal / Depreciação / Folha / Impostos / … → as contas vêm do próprio arquivo
//                quando ele já vem pronto do Phoenix (colunas Débito e Crédito). Quando
//                não vêm, saem das regras de CFOP ligadas na tela de Escrita Fiscal.
//                Documento sem conta fica FORA e é contado como pendente — nunca é
//                somado em conta inventada.
import type { LinhaBD } from './types'
import type { LancamentoFiscal } from './razao'

// A origem é o NOME DO LOTE, livre: 'Financeiro', 'Fiscal', 'Depreciação'…
export type OrigemLote = string

export interface LancamentoLivro {
  // De qual lote/origem veio.
  origem: OrigemLote
  // No Financeiro é a linha da BD; nos outros, a linha do arquivo importado.
  linha: number
  seq?: unknown
  // Data ISO (aaaa-mm-dd) — é por ela que o período é filtrado.
  data: string | null
  // Contas no formato REDUZIDA (número), que é como o plano de contas indexa.
  debito: number | null
  credito: number | null
  valor: number
  historico: string
  complemento: string | null
  empresa: string | null
  // Marca lançamentos que vieram de documento importado (não do extrato).
  deNota?: boolean
}

// Converte o que vier para número inteiro de reduzida, com null quando inválido.
function reduzida(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.trunc(n)
}

// ---------- ORIGEM FINANCEIRO (movimento bancário) ----------

// Recebe as linhas da BD já resolvidas (com as decisões aplicadas) e devolve os
// lançamentos contábeis: Partida = débito, Contra = crédito, Conferência = valor.
export function livroDoFinanceiro(linhas: LinhaBD[]): LancamentoLivro[] {
  const out: LancamentoLivro[] = []
  for (const l of linhas) {
    const valor = typeof l.ac === 'number' ? l.ac : 0
    if (!valor) continue
    const d = reduzida(l.ad)
    const c = reduzida(l.ae)
    // Sem as duas contas não há lançamento contábil a somar. A linha continua
    // aparecendo nas telas de tratamento — só não entra no livro.
    if (d === null || c === null) continue
    out.push({
      origem: 'Financeiro',
      linha: l.linha,
      seq: l.seq,
      data: l.dt ?? null,
      debito: d,
      credito: c,
      valor,
      historico: l.af ?? l.s ?? '',
      complemento: l.t ?? null,
      empresa: l.emp ?? null,
    })
  }
  return out
}

// ---------- OUTRAS ORIGENS (fiscal, depreciação, folha, impostos…) ----------

// Recebe os lançamentos já montados (débito/crédito em texto) de QUALQUER origem e
// converte para o livro. A conta pode vir como reduzida ("435") ou como código do
// plano ("1.1.01.02.00002"): os dois casos são tratados.
export function livroDoLote(
  lancamentos: LancamentoFiscal[],
  origem: OrigemLote,
  mapaCodigoParaReduzida?: Map<string, number>,
): { livro: LancamentoLivro[]; semConta: number } {
  const out: LancamentoLivro[] = []
  let semConta = 0

  const paraReduzida = (txt: string): number | null => {
    const s = String(txt ?? '').trim()
    if (!s) return null
    // Já é a reduzida? (número puro, até 6 dígitos)
    if (!s.includes('.')) {
      const direto = reduzida(s)
      if (direto !== null) return direto
      return null
    }
    // É o código do plano? Procura no mapa.
    if (mapaCodigoParaReduzida) {
      const achado = mapaCodigoParaReduzida.get(s)
      if (achado !== undefined) return achado
    }
    return null
  }

  for (const l of lancamentos) {
    const d = paraReduzida(l.debito)
    const c = paraReduzida(l.credito)
    if (d === null || c === null) {
      semConta++
      continue
    }
    out.push({
      origem,
      linha: 0,
      data: l.data,
      debito: d,
      credito: c,
      valor: l.valor,
      historico: l.historico,
      complemento: l.complemento ?? null,
      empresa: null,
      deNota: true,
    })
  }

  return { livro: out, semConta }
}

// Mantido para compatibilidade com o nome anterior.
export const livroDoFiscal = livroDoLote

// ---------- LIVRO ÚNICO ----------

export interface LivroUnificado {
  lancamentos: LancamentoLivro[]
  // Totais por origem, para a tela mostrar de onde vem cada valor.
  porOrigem: Array<{ origem: OrigemLote; quantidade: number; valor: number }>
  totalGeral: number
  valorGeral: number
  // Documentos que não entraram por falta de conta.
  semConta: number
}

export function juntarLivro(
  partes: Array<{ origem: OrigemLote; livro: LancamentoLivro[]; semConta?: number }>,
): LivroUnificado {
  const lancamentos: LancamentoLivro[] = []
  let semConta = 0

  for (const p of partes) {
    lancamentos.push(...p.livro)
    semConta += p.semConta ?? 0
  }

  // Resume por origem, ordenando do maior valor para o menor.
  const mapa = new Map<OrigemLote, { quantidade: number; valor: number }>()
  for (const l of lancamentos) {
    const a = mapa.get(l.origem) ?? { quantidade: 0, valor: 0 }
    a.quantidade++
    a.valor += l.valor
    mapa.set(l.origem, a)
  }
  const porOrigem = [...mapa.entries()]
    .map(([origem, v]) => ({ origem, ...v }))
    .sort((a, b) => b.valor - a.valor)

  return {
    lancamentos,
    porOrigem,
    totalGeral: lancamentos.length,
    valorGeral: lancamentos.reduce((a, l) => a + l.valor, 0),
    semConta,
  }
}

// Filtra por período (datas ISO, inclusivas). Data nula nunca entra num filtro.
export function filtrarPeriodo(
  livro: LancamentoLivro[],
  de?: string | null,
  ate?: string | null,
): LancamentoLivro[] {
  if (!de && !ate) return livro
  return livro.filter((l) => {
    if (!l.data) return false
    if (de && l.data < de) return false
    if (ate && l.data > ate) return false
    return true
  })
}

// Filtra por origem (uma ou várias). Sem filtro, devolve tudo.
export function filtrarOrigem(livro: LancamentoLivro[], origens?: OrigemLote[]): LancamentoLivro[] {
  if (!origens || origens.length === 0) return livro
  const set = new Set(origens)
  return livro.filter((l) => set.has(l.origem))
}

// Soma por conta reduzida: débito, crédito e nº de lançamentos.
export interface SaldoConta {
  debito: number
  credito: number
  movimentos: number
}

export function somarLivro(livro: LancamentoLivro[]): {
  porReduzida: Map<number, SaldoConta>
  totalDebito: number
  totalCredito: number
  lancamentos: number
} {
  const porReduzida = new Map<number, SaldoConta>()
  let totalDebito = 0
  let totalCredito = 0

  const soma = (r: number, valor: number, lado: 'd' | 'c') => {
    let s = porReduzida.get(r)
    if (!s) {
      s = { debito: 0, credito: 0, movimentos: 0 }
      porReduzida.set(r, s)
    }
    if (lado === 'd') s.debito += valor
    else s.credito += valor
    s.movimentos++
  }

  for (const l of livro) {
    if (l.debito !== null) {
      soma(l.debito, l.valor, 'd')
      totalDebito += l.valor
    }
    if (l.credito !== null) {
      soma(l.credito, l.valor, 'c')
      totalCredito += l.valor
    }
  }

  return { porReduzida, totalDebito, totalCredito, lancamentos: livro.length }
}

// Conferência: o livro fecha quando débito = crédito.
export function conferirLivro(livro: LancamentoLivro[]): {
  debito: number
  credito: number
  diferenca: number
  fecha: boolean
} {
  let debito = 0
  let credito = 0
  for (const l of livro) {
    if (l.debito !== null) debito += l.valor
    if (l.credito !== null) credito += l.valor
  }
  const diferenca = debito - credito
  return { debito, credito, diferenca, fecha: Math.abs(diferenca) < 0.005 }
}

// Assinatura do livro: muda quando algo entra ou sai. Serve para saber que os
// relatórios precisam recalcular.
export function assinaturaLivro(livro: LancamentoLivro[]): string {
  let h = 0x811c9dc5
  const s = `${livro.length}|${livro.reduce((a, l) => a + l.valor, 0).toFixed(2)}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// Movimento mês a mês (0..11) do livro, para o dashboard e o balancete mensal.
export function serieMensal(livro: LancamentoLivro[], ano?: number): number[] {
  const serie = Array.from({ length: 12 }, () => 0)
  for (const l of livro) {
    if (!l.data) continue
    if (ano && Number(l.data.slice(0, 4)) !== ano) continue
    const mi = Number(l.data.slice(5, 7)) - 1
    if (mi < 0 || mi > 11) continue
    serie[mi] += l.valor
  }
  return serie
}
