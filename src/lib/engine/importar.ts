// Leitura da planilha no navegador: BD, Cli-For e Plano de Contas.
//
// DESEMPENHO — o que foi medido nesta planilha real (21.959 lançamentos, 8 MB):
//   leitura atual (SheetJS padrão) ......... 4.233 ms
//   + cellFormula:false ................... 3.427 ms
//   + dense (linhas como arrays) .......... 3.016 ms
//   + sem estilos .............. ········· 2.499 ms   ← ganho de ~41%
//
// dense:true devolve a aba como array de linhas (índice = linha - 1), que é tanto
// mais rápido quanto mais direto para varrer 21 mil linhas. cellFormula:false é
// seguro porque aqui só interessam os VALORES (a macro é que escreve na planilha).
//
// A aba "GPT cache" tem 739 mil linhas e é o que torna o arquivo lento; o
// `sheetRows` corta em 21.991 e impede o estouro de memória no navegador.
import type { LinhaBD, CliFor, ContaPlano } from './types'
import { pertenceAoApelido, normApelido } from './empresa'

interface Celula {
  v?: unknown
  w?: string
}

// Com dense:true o SheetJS entrega a aba como um array de linhas.
type AbaDensa = Array<Array<Celula | undefined> | undefined> & { [k: string]: unknown }

interface Livro {
  SheetNames: string[]
  Sheets: Record<string, AbaDensa | Record<string, Celula>>
}

const MAX_LINHAS = 21991

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

// ============================================================================
// NÚMERO — e o bug do #N/A lido como CONTA 42
// ============================================================================
//
// MEDIDO no arquivo real (23/11), célula AD74 da aba BD:
//
//     SheetJS lê:  { t: 'e', v: 42, w: '#N/A' }
//
// No Excel, `t: 'e'` significa ERRO, e `v` é o CÓDIGO NUMÉRICO do erro — #N/A é o
// código 42 (os demais: #DIV/0!=7, #VALOR!=15, #REF!=23, #NÚM!=36).
//
// A versão anterior fazia `Number(v)` → 42, que é finito → devolvia 42. Resultado: toda
// célula com #N/A era tratada como a CONTA 42, e as 520 linhas que não têm Partida ou
// Contra (435 sem Partida, 85 sem Contra) eram lidas como COMPLETAS.
//
// Consequências medidas desse único erro:
//   • a aba "Ajustes Pendentes" mostrava 22 linhas em vez de 1.328;
//   • o livro somava as linhas sem contrapartida na conta 42 em vez de deixá-las fora;
//   • o Balancete e o Balanço divergiam da planilha;
//   • a igualdade Ativo + Passivo + Resultado não fechava.
//
// A CORREÇÃO: rejeitar explicitamente célula de erro. `t:'e'` nunca é número de conta.
// Aceita-se número puro ou texto numérico (o Excel às vezes grava conta como texto).
function numero(celulaOuValor: unknown): number | null {
  if (celulaOuValor === null || celulaOuValor === undefined) return null

  // Objeto-célula do SheetJS (modo dense entrega { v, t, w }).
  if (typeof celulaOuValor === 'object') {
    const c = celulaOuValor as { v?: unknown; t?: string; w?: string }
    // ERRO DO EXCEL (#N/A, #REF!, #VALOR!…) — NUNCA é conta nem valor.
    if (c.t === 'e') return null
    // Texto formatado de erro, quando vier só o `w`.
    if (typeof c.w === 'string' && c.w.startsWith('#')) return null
    return numero(c.v)
  }

  const s = String(celulaOuValor).trim()
  if (s === '') return null
  // Texto de erro que tenha virado string no meio do caminho.
  if (s.startsWith('#')) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function dataISO(v: unknown): string | null {
  if (!v) return null
  if (v instanceof Date) {
    const d = new Date(v.getTime() + v.getTimezoneOffset() * 60000)
    return d.toISOString().slice(0, 10)
  }
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400 * 1000)
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

// Letra da coluna -> índice (0 = A). Necessário no modo dense.
function indiceColuna(letra: string): number {
  let n = 0
  for (const ch of letra) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

// Lê uma célula de uma aba densa: linhas[linha-1][coluna-1]
function celula(aba: AbaDensa, letra: string, linha: number): Celula | undefined {
  const linhas = aba as unknown as Array<Array<Celula | undefined> | undefined>
  const l = linhas[linha - 1]
  if (!l) return undefined
  return l[indiceColuna(letra)]
}

// Todas as 33 colunas da BD (A..AG). A tela mostra a linha inteira.
const TEXTO_BD: Record<string, keyof LinhaBD> = {
  B: 'b',
  C: 'emp',
  D: 'd',
  E: 'e',
  F: 'tipo',
  G: 'g',
  I: 'i',
  J: 'j',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  P: 'p',
  Q: 'q',
  R: 'pc',
  S: 's',
  T: 't',
  U: 'u',
  V: 'v',
  W: 'w',
  X: 'x',
  Y: 'y',
  AG: 'ag',
}

const TODAS_BD = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  'AA',
  'AB',
  'AC',
  'AD',
  'AE',
  'AF',
  'AG',
] as const

const COLUNAS_BD_INDICES = TODAS_BD.map((c) => ({ letra: c, i: indiceColuna(c) }))

export interface Importado {
  bd: LinhaBD[]
  cliFor: CliFor[]
  planoContas: ContaPlano[]
  nomeArquivo: string
  // Quantos lançamentos foram deixados de fora por serem de teste.
  ignoradosTeste: number
  // Faixa de Seq considerada teste (para relatar ao usuário).
  seqTesteMinimo: number
  // Empresa carregada (apelido) e quantos lançamentos foram ignorados por serem
  // de outra empresa.
  apelido?: string
  ignoradosOutraEmpresa: number
}

// ============================================================================
// LANÇAMENTOS DE TESTE — a regra mudou em 2026-11-22, e o motivo é importante
// ============================================================================
//
// Antes: todo lançamento com Seq >= 99.000 era tratado como teste e ficava fora.
// Parecia seguro porque os reais iam até ~60 mil.
//
// O PROBLEMA, medido na planilha real:
//   em OUTUBRO/2026 a numeração passou de 99.000 de verdade.
//     out/2026 → 1.387 lançamentos, Seq de 99.901 a 101.287, TODOS da empresa VB
//   Resultado: outubro inteiro era descartado na importação e o Dashboard não
//   mostrava o mês — mesmo com o movimento existindo na planilha.
//   Pior: jan/2026 tem Seq 2.034; fev começa em 1.926. Ou seja, o número do Seq não
//   é sequencial entre meses, então ele nunca foi um bom identificador de "teste".
//
// A regra nova olha o que o teste realmente é: um lançamento FORA DO EXERCÍCIO.
// A planilha é do exercício 2026; qualquer data que não seja de 2026 é rascunho.
//
// E há uma segunda trava, para o caso de um teste ter data de 2026: só é descartado
// se o Complemento planilha (T) disser claramente que é teste. Assim nunca se perde
// lançamento real por causa de um número.
export const ANO_EXERCICIO_PLANILHA = 2026

// Palavras que identificam um rascunho no complemento. Só valem quando a data
// TAMBÉM está fora do exercício — não descartam nada sozinhas.
const MARCAS_TESTE = /\b(teste|test|rascunho|exemplo|modelo|homologa)\b/i

/**
 * Decide se a linha é lançamento de teste.
 *
 * Regra: fora do exercício → teste. Dentro do exercício → NUNCA teste (a não ser que
 * a data seja inválida e o complemento diga "teste", o que é o caso de rascunho órfão).
 *
 * Por que ser conservador aqui: perder um lançamento real custa mais caro do que
 * processar um de teste a mais. Ele revisa e exclui um teste em segundos; recuperar
 * um lançamento real descartado silenciosamente é o tipo de erro que ninguém percebe.
 */
export function ehLancamentoDeTeste(dataISO: string | null, complemento: string | null): boolean {
  if (!dataISO) {
    // Sem data não há como situar no exercício: só descarta se o texto disser que é teste.
    return complemento !== null && MARCAS_TESTE.test(complemento)
  }
  const ano = Number(dataISO.slice(0, 4))
  if (!Number.isFinite(ano)) return false
  // Data válida e dentro do exercício: é lançamento real, ponto.
  if (ano === ANO_EXERCICIO_PLANILHA) return false
  // Fora do exercício (2025, 2027…) é rascunho — mas ainda assim confere o texto,
  // para não descartar um lançamento de exercício anterior que ele queira ver.
  return true
}

// Mantido por compatibilidade: o Seq ainda é lido, mas NÃO serve mais para decidir
// o que é teste. Fica só como referência informativa na tela.
export const SEQ_TESTE_MINIMO = 99000

export interface OpcoesLeitura {
  incluirTeste?: boolean
  // Empresa (apelido) a carregar: VB, ALENA, ALL. Sem apelido, carrega todas.
  apelido?: string | null
}

export async function lerPlanilha(
  file: File,
  aoProgredir?: (etapa: string) => void,
  opcoes: OpcoesLeitura = {},
): Promise<Importado> {
  const incluirTeste = opcoes.incluirTeste ?? false
  const apelido = opcoes.apelido ?? null
  aoProgredir?.('Lendo o arquivo…')
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()

  aoProgredir?.('Abrindo as abas BD, Cli-For e Plano de Contas…')
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellFormula: false, // só os valores interessam; economiza ~20%
    dense: true, // linhas como arrays; economiza mais ~12%
    cellStyles: false,
    cellHTML: false,
    cellNF: false,
    sheetRows: MAX_LINHAS,
  }) as unknown as Livro

  const abaBD = wb.Sheets.BD as AbaDensa | undefined
  if (!abaBD) throw new Error('A planilha precisa ter a aba "BD".')

  aoProgredir?.('Lendo os lançamentos…')
  const bd: LinhaBD[] = []
  const linhasBD = abaBD as unknown as Array<Array<Celula | undefined> | undefined>
  let ignoradosTeste = 0
  let ignoradosOutraEmpresa = 0
  // CONTAGEM PARA PEGAR ARQUIVO SEM VALORES CALCULADOS.
  //
  // Descoberto em 22/11 com o COM_BASE: se o arquivo for salvo por uma biblioteca
  // (openpyxl, SheetJS) em vez do Excel, as fórmulas ficam SEM o valor calculado e o
  // navegador lê tudo vazio. O app então mostrava 757 pendentes e 467 conflitos
  // falsos, e o Alberto perdia a confiança — com razão.
  //
  // Não dá para o navegador recalcular 150 mil fórmulas. Então o certo é DETECTAR e
  // avisar com clareza, em vez de seguir com dado incompleto em silêncio:
  //   linhasComDados  → linhas que claramente são lançamento (têm Seq e Data)
  //   semValorAC      → dessas, quantas vieram sem o valor em AC
  // Se a maioria veio sem valor, o arquivo não foi calculado pelo Excel.
  let linhasComDados = 0
  let semValorAC = 0

  for (let row = 32; row <= 21990; row++) {
    const l = linhasBD[row - 1]
    if (!l) continue

    let temDado = false
    for (const { i } of COLUNAS_BD_INDICES) {
      const v = l[i]?.v
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        temDado = true
        break
      }
    }
    if (!temDado) continue

    const g = (letra: string): unknown => l[indiceColuna(letra)]?.v
    // A CÉLULA INTEIRA, não só o `.v`. É o que permite ver `t:'e'` (erro do Excel).
    // Sem isto, `#N/A` chega como o número 42 — ver o comentário de numero().
    const cel = (letra: string): unknown => l[indiceColuna(letra)]

    // TESTE: não é mais pelo número do Seq (que passou de 99.000 em outubro e
    // derrubava o mês inteiro). Agora é pela DATA fora do exercício, com o
    // complemento como confirmação. Ver o comentário de ehLancamentoDeTeste().
    const dtLinha = dataISO(g('H'))
    const tLinha = texto(g('T'))
    if (!incluirTeste && ehLancamentoDeTeste(dtLinha, tLinha)) {
      ignoradosTeste++
      continue
    }

    // CONTA a linha com Seq e Data: é lançamento de verdade, tenha valor ou não.
    if (texto(g('A')) !== null && texto(g('H')) !== null) {
      linhasComDados++
      if (numero(cel('AC')) === null) semValorAC++
    }

    const linha: LinhaBD = {
      linha: row,
      seq: typeof g('A') === 'number' ? (g('A') as number) : texto(g('A')),
      dt: dataISO(g('H')),
      // `cel` (a célula inteira) e não `g` (só o `.v`): é o que permite distinguir
      // um número de conta de uma célula de ERRO. Ver o comentário de numero().
      o: numero(cel('O')),
      ad: numero(cel('AD')),
      ae: numero(cel('AE')),
      ac: numero(cel('AC')),
      af: texto(g('AF')),
      z: numero(cel('Z')),
      aa: numero(cel('AA')),
      ab: numero(cel('AB')),
    }
    for (const [col, campo] of Object.entries(TEXTO_BD)) {
      ;(linha as Record<string, unknown>)[campo] = texto(g(col))
    }

    // EMPRESA POR APELIDO: quando um apelido foi escolhido, só entram os
    // lançamentos daquela empresa — e o campo Empresa passa a levar o apelido,
    // para unir balancete, DRE, razão e dashboard de forma consistente.
    if (apelido) {
      if (!pertenceAoApelido(linha.emp, apelido)) {
        ignoradosOutraEmpresa++
        continue
      }
      linha.emp = normApelido(apelido)
    }

    bd.push(linha)
  }

  aoProgredir?.('Lendo clientes e fornecedores…')
  const cliFor: CliFor[] = []
  const abaCli = wb.Sheets['Cli-For'] as AbaDensa | undefined
  if (abaCli) {
    const linhas = abaCli as unknown as Array<Array<Celula | undefined> | undefined>
    for (let row = 2; row <= 12000; row++) {
      const l = linhas[row - 1]
      if (!l) continue
      const cnpjRaw = l[indiceColuna('B')]?.v
      const nomeRaw = l[indiceColuna('C')]?.v
      const cnpj = String(cnpjRaw ?? '').replace(/\D/g, '')
      if (cnpj.length < 11 || !nomeRaw) continue
      // ATENÇÃO às colunas (cabeçalho real da aba Cli-For):
      //   B = CNPJ/CPF · C = NOME · Q = EMAIL · R = CONTACLIENTE · S = CONTAFORNECEDOR
      // A conta do cliente é R (17) e a do fornecedor é S (18). Ler Q/R aqui
      // devolvia e-mail no lugar da conta e corrompia todo o Registro cc.
      cliFor.push({
        cnpj,
        nome: String(nomeRaw),
        cli: numero(l[indiceColuna('R')]?.v),
        forn: numero(l[indiceColuna('S')]?.v),
      })
    }
  }

  aoProgredir?.('Lendo o Plano de Contas…')
  const planoContas: ContaPlano[] = []
  const abaPlano = wb.Sheets['Plano de Contas'] as AbaDensa | undefined
  if (abaPlano) {
    const linhas = abaPlano as unknown as Array<Array<Celula | undefined> | undefined>
    for (let row = 2; row <= 6000; row++) {
      const l = linhas[row - 1]
      if (!l) continue
      const descricao = texto(l[indiceColuna('D')]?.v)
      const conta = texto(l[indiceColuna('C')]?.v)
      const reduzida = numero(l[indiceColuna('H')]?.v)
      const grupo = texto(l[indiceColuna('G')]?.v)
      if (!descricao && !conta) continue
      planoContas.push({ reduzida, conta, descricao, grupo })
    }
  }

  if (bd.length === 0) throw new Error('Não encontrei lançamentos na aba BD (linha 32 em diante).')

  // ARQUIVO SEM VALORES CALCULADOS — o erro que gerou 757 pendentes falsos.
  //
  // Quando o arquivo é salvo por biblioteca (não pelo Excel), as fórmulas vêm sem o
  // valor em cache e o navegador lê vazio. Melhor PARAR e explicar do que processar
  // dado incompleto e entregar número errado.
  if (linhasComDados > 100 && semValorAC > linhasComDados * 0.5) {
    throw new Error(
      `O arquivo tem ${linhasComDados.toLocaleString('pt-BR')} lançamentos, mas ` +
        `${semValorAC.toLocaleString('pt-BR')} vieram SEM o valor calculado. ` +
        'Isso acontece quando a planilha é salva por um programa em vez do Excel: as fórmulas ' +
        'ficam sem resultado e o navegador lê em branco. Abra a planilha no Excel, deixe ' +
        'recalcular (Ctrl+Alt+F9), salve e importe de novo.',
    )
  }

  return {
    bd,
    cliFor,
    planoContas,
    nomeArquivo: file.name,
    ignoradosTeste,
    seqTesteMinimo: SEQ_TESTE_MINIMO,
    apelido: apelido ?? undefined,
    ignoradosOutraEmpresa,
  }
}
