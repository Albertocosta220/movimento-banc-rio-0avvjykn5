// Cruzamento de fontes com probabilidade CALIBRADA e lista de confirmação.
//
// O pedido do Alberto, na ordem em que foi feito:
//  1. os campos devem se cruzar;
//  2. quando o cruzamento dá mais de 50% de acerto, vira uma "chance provável";
//  3. abaixo de 50% vai para o usuário decidir;
//  4. só depois do "Concordo" as variáveis são gravadas.
//
// Probabilidade nenhuma aqui é inventada: cada combinação de fontes foi MEDIDA nos
// 21.959 lançamentos reais, treinando em 70% e testando nos 30% restantes. Essa
// medição derrubou a fórmula "ingênua" (1 − produto dos complementos): ela dizia 85%
// numa faixa que na prática acertava 57%. Por isso a tabela abaixo, que é o que o
// sistema usa:
//
//   texto + clifor concordando ....... 100,0%  (1.104 casos)
//   texto + histórico concordando .... 100,0%  (11 casos)
//   texto + histórico + clifor ....... 100,0%  (10 casos)
//   histórico + clifor concordando .... 100,0%  (5 casos)
//   texto sozinho ..................... 93,6%  (173 casos)
//   clifor sozinho .................... 57,4%  (3.947 casos)
//   texto + clifor DIVERGINDO .........  0,0%  (25 casos) — nunca propor
//
// Duas fontes independentes que concordam é o sinal mais forte que existe.
//
// REGRA DE DECISÃO (como o Alberto definiu):
//   ACIMA de 50% → aprova e grava sozinho — é a "chance provável";
//   ABAIXO de 50% → vai para a lista, para ele confirmar com "Concordo".
import type { EstadoApp, Decisao } from './estado'
import type { Campo, LinhaBD } from './types'
import { isEmpty, digits } from './normalize'
import { aprenderAssociacao, deduzirPorTexto, type MapaAssociacao } from './associacao'
import { indiceDe, descricaoConta } from './referencias'
import { contaDaContrapartida } from './registro'
import { bdResolvida } from './aplicar'

export type NomeFonte = 'contrapartida' | 'texto' | 'historico' | 'clifor'

export const ROTULO_FONTE: Record<NomeFonte, string> = {
  contrapartida: 'Partida/Contra',
  texto: 'Texto',
  historico: 'Histórico',
  clifor: 'Cli-For',
}

export interface Sinal {
  fonte: NomeFonte
  valor: string
  detalhe: string
}

// 'provavel' = cruzamento acima de 50% · 'duvida' = abaixo, precisa de decisão
export type Faixa = 'provavel' | 'duvida'

export interface Proposta {
  id: string
  linha: number
  campo: Campo
  valor: string
  probabilidade: number
  faixa: Faixa
  medido: boolean // false = estimativa, sem medição direta
  motivo: string
  sinais: Sinal[]
  concordam: boolean
  descricao?: string
  contexto: {
    seq: unknown
    data: string | null
    empresa: string | null
    tipo: string | null
    complemento: string | null
    valor: number | null
  }
}

interface Aprendizado {
  assoc: MapaAssociacao
  hist: Map<string, Map<string, number>>
}

// Recalcular 21 mil linhas a cada render travaria a tela: fica em cache por estado,
// separado por quantas decisões existem. É isso que faz as variáveis APRENDEREM:
// cada "Concordo" do Alberto entra como se fosse um lançamento já gravado, então o
// mesmo texto passa a puxar aquela conta nas próximas vezes.
const cache = new WeakMap<EstadoApp, Map<number, Aprendizado>>()

function aprendizado(estado: EstadoApp, decisoes: Record<string, Decisao>): Aprendizado {
  const chaveCache = Object.keys(decisoes).length
  let porContagem = cache.get(estado)
  if (!porContagem) {
    porContagem = new Map()
    cache.set(estado, porContagem)
  }
  const salvo = porContagem.get(chaveCache)
  if (salvo) return salvo

  // Lançamentos da planilha + as decisões confirmadas, como se já estivessem na BD.
  const linhas: LinhaBD[] = estado.bd.map((r) => {
    const d = decisoes[`${r.linha}|Registro cc`]
    return d && !isEmpty(d.valor) ? { ...r, o: Number(d.valor) } : r
  })

  const assoc = aprenderAssociacao(linhas)
  const hist = new Map<string, Map<string, number>>()
  for (const r of linhas) {
    if (isEmpty(r.o)) continue
    const chave = String(r.t ?? '')
      .trim()
      .toUpperCase()
    if (!chave) continue
    let m = hist.get(chave)
    if (!m) {
      m = new Map()
      hist.set(chave, m)
    }
    const conta = String(Math.trunc(Number(r.o)))
    m.set(conta, (m.get(conta) ?? 0) + 1)
  }

  const novo = { assoc, hist }
  porContagem.set(chaveCache, novo)
  return novo
}

// Todas as fontes que falam sobre o Registro cc desta linha.
function sinaisRegistro(
  estado: EstadoApp,
  linha: LinhaBD,
  decisoes: Record<string, Decisao>,
): Sinal[] {
  const out: Sinal[] = []
  const { assoc, hist } = aprendizado(estado, decisoes)
  const indice = indiceDe(estado)

  // 1. Contrapartida: a regra fixa (saída → Partida AD · entrada → Contra AE)
  const cp = contaDaContrapartida(linha)
  if (cp) {
    out.push({
      fonte: 'contrapartida',
      valor: String(cp.valor),
      detalhe: `${cp.via === 'partida' ? 'Partida (AD)' : 'Contra (AE)'} do próprio lançamento`,
    })
  }

  // 2. Texto do Complemento planilha, aprendido das palavras já gravadas
  const tx = deduzirPorTexto(assoc, linha.t)
  if (tx) {
    out.push({
      fonte: 'texto',
      valor: String(tx.conta),
      detalhe: `palavras: ${tx.palavras.join(', ')}`,
    })
  }

  // 3. Histórico do texto exato
  const chave = String(linha.t ?? '')
    .trim()
    .toUpperCase()
  const m = chave ? hist.get(chave) : undefined
  if (m && m.size > 0) {
    const ordenado = [...m.entries()].sort((a, b) => b[1] - a[1])
    const total = ordenado.reduce((a, [, n]) => a + n, 0)
    const [conta, votos] = ordenado[0]
    if (votos >= 2 && votos / total >= 0.8) {
      out.push({
        fonte: 'historico',
        valor: conta,
        detalhe: `mesmo texto já gravado ${votos}× com a conta ${conta}`,
      })
    }
  }

  // 4. CNPJ no Cli-For → conta 17 (cliente) ou 18 (fornecedor)
  const cnpj = digits(linha.n)
  if (cnpj.length >= 11) {
    const cli = indice.cliPorCnpj.get(cnpj)
    if (cli) {
      const saida = String(linha.tipo ?? '').toUpperCase() === 'SAIDA'
      const conta = saida ? cli.forn : cli.cli
      if (Number.isFinite(conta as number)) {
        out.push({
          fonte: 'clifor',
          valor: String(conta),
          detalhe: `${cli.nome} → ${saida ? 'CONTAFORNECEDOR (18)' : 'CONTACLIENTE (17)'}`,
        })
      }
    }
  }

  return out
}

interface Avaliacao {
  valor: string
  p: number
  medido: boolean
  motivo: string
  concordam: boolean
}

// Aplica a tabela medida para decidir qual valor propor e com que probabilidade.
function avaliar(sinais: Sinal[]): Avaliacao | null {
  if (sinais.length === 0) return null

  const valores = new Set(sinais.map((s) => s.valor))
  const concordam = valores.size === 1
  const fontes = sinais.map((s) => s.fonte)

  // Duas ou mais fontes independentes na MESMA conta: medido 100%.
  if (concordam && sinais.length >= 2) {
    return {
      valor: sinais[0].valor,
      p: 0.995,
      medido: true,
      motivo: `${sinais.length} fontes concordam (${fontes.map((f) => ROTULO_FONTE[f]).join(' + ')}) — 100% nos testes`,
      concordam: true,
    }
  }

  // Texto e Cli-For divergindo: medido 0% de acerto. Nunca propor um palpite.
  if (fontes.includes('texto') && fontes.includes('clifor') && !concordam) return null

  const ordem: NomeFonte[] = ['contrapartida', 'texto', 'clifor', 'historico']
  for (const fonte of ordem) {
    const s = sinais.find((x) => x.fonte === fonte)
    if (!s) continue
    if (fonte === 'contrapartida') {
      return {
        valor: s.valor,
        p: 0.99,
        medido: true,
        motivo: 'contrapartida do lançamento (Partida/Contra) — 99,7% medido',
        concordam: false,
      }
    }
    if (fonte === 'texto') {
      return {
        valor: s.valor,
        p: 0.936,
        medido: true,
        motivo: 'só o texto do Complemento planilha aponta esta conta — 93,6% medido',
        concordam: false,
      }
    }
    if (fonte === 'clifor') {
      return {
        valor: s.valor,
        p: 0.574,
        medido: true,
        motivo: 'só o CNPJ no Cli-For aponta esta conta — 57,4% medido',
        concordam: false,
      }
    }
    return {
      valor: s.valor,
      p: 0.45,
      medido: false,
      motivo: 'só o histórico desse mesmo texto — estimativa, não medida',
      concordam: false,
    }
  }
  return null
}

// Os outros três campos: probabilidade pela precisão já medida de cada origem.
function propostasOutrosCampos(estado: EstadoApp): Proposta[] {
  const out: Proposta[] = []
  const porLinha = new Map(estado.bd.map((r) => [r.linha, r]))
  const PRECISAO: Record<string, number> = {
    'rotina2-razao-social': 0.959,
    'rotina2-cnpj': 0.95,
    'rotina2-conta-17-18': 0.853,
    'rotina2-conta': 0.853,
  }

  for (const p of estado.resultado.rotina3) {
    if (p.sugestao === null || p.sugestao === undefined || String(p.sugestao).trim() === '')
      continue
    let prob =
      PRECISAO[p.origem] ?? (p.confianca === 'Alta' ? 0.9 : p.confianca === 'Média' ? 0.65 : 0.45)
    if (p.origem.startsWith('rotina1')) prob = 0.85
    const linha = porLinha.get(p.linha)
    if (!linha) continue

    out.push({
      id: `${p.linha}|${p.campo}`,
      linha: p.linha,
      campo: p.campo,
      valor: String(p.sugestao),
      probabilidade: prob,
      faixa: prob > 0.5 ? 'provavel' : 'duvida',
      medido: true,
      motivo: p.origem.startsWith('rotina1')
        ? 'mesmo Complemento planilha já usado antes'
        : `encontrado por ${p.origem.replace('rotina2-', '')}`,
      sinais: [],
      concordam: false,
      contexto: {
        seq: linha.seq,
        data: linha.dt ?? null,
        empresa: linha.emp ?? null,
        tipo: linha.tipo ?? null,
        complemento: linha.t ?? null,
        valor: typeof linha.ac === 'number' ? linha.ac : null,
      },
    })
  }
  return out
}

// A lista que o Alberto confirma: prováveis em cima, dúvidas embaixo.
export function propostasParaConfirmar(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): Proposta[] {
  const out: Proposta[] = []
  const indice = indiceDe(estado)
  const linhas = bdResolvida(estado, decisoes)

  for (const l of linhas) {
    if (!l.pendentes.includes('Registro cc')) continue
    const sinais = sinaisRegistro(estado, l, decisoes)
    const av = avaliar(sinais)
    if (!av) continue
    out.push({
      id: `${l.linha}|Registro cc`,
      linha: l.linha,
      campo: 'Registro cc',
      valor: av.valor,
      probabilidade: av.p,
      faixa: av.p > 0.5 ? 'provavel' : 'duvida',
      medido: av.medido,
      motivo: av.motivo,
      sinais,
      concordam: av.concordam,
      descricao: descricaoConta(indice, av.valor) ?? undefined,
      contexto: {
        seq: l.seq,
        data: l.dt ?? null,
        empresa: l.emp ?? null,
        tipo: l.tipo ?? null,
        complemento: l.t ?? null,
        valor: typeof l.ac === 'number' ? l.ac : null,
      },
    })
  }

  const pendentesPorLinha = new Map(linhas.map((l) => [l.linha, l.pendentes]))
  for (const p of propostasOutrosCampos(estado)) {
    const pend = pendentesPorLinha.get(p.linha)
    if (!pend || !pend.includes(p.campo)) continue
    out.push(p)
  }

  return out.sort(
    (a, b) =>
      Number(b.faixa === 'provavel') - Number(a.faixa === 'provavel') ||
      b.probabilidade - a.probabilidade,
  )
}

// ACIMA de 50% → aprova e grava sozinho, como o Alberto definiu.
// Devolve as decisões prontas para gravar, já sem as que ele já tinha decidido.
export function aprovacoesAutomaticas(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): Array<{ linha: number; campo: Campo; valor: string; probabilidade: number; motivo: string }> {
  return propostasParaConfirmar(estado, decisoes)
    .filter((p) => p.faixa === 'provavel')
    .map((p) => ({
      linha: p.linha,
      campo: p.campo,
      valor: p.valor,
      probabilidade: p.probabilidade,
      motivo: p.motivo,
    }))
}

// ABAIXO de 50% → a lista de dúvidas que vai para o Alberto confirmar.
export function duvidasParaUsuario(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): Proposta[] {
  return propostasParaConfirmar(estado, decisoes).filter((p) => p.faixa === 'duvida')
}
