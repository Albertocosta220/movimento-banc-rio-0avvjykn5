// Aplica as deduções e as decisões sobre as linhas da BD, e diz o que continua pendente.
//
// REGRA DO ALBERTO: gravar TODOS os valores deduzidos, cada um com uma cor diferente
// conforme a origem/probabilidade, para ele avaliar depois e alterar o que estiver
// errado. Então aqui entram as três rotinas e também as sugestões de menor confiança:
// nada fica de fora só por ser incerto — fica marcado.
import { CAMPOS, CAMPOS_OBRIGATORIOS, type Campo, type LinhaBD } from './types'
import { getField, setField } from './keys'
import type { EstadoApp, Decisao } from './estado'

export type Origem =
  | 'contrapartida' // Partida/Contra do lançamento — 99,7%
  | 'texto' // palavras do Complemento planilha — 93,6%
  | 'clifor' // CNPJ no Cli-For — 57,4%
  | 'historico' // mesmo texto já gravado
  | 'rotina1' // mesmo Complemento planilha (voto dominante)
  | 'rotina2' // razão social / CNPJ
  | 'manual' // o Alberto escolheu ou confirmou

export const CORES_ORIGEM: Record<Origem, { rotulo: string; classe: string; ponto: string }> = {
  contrapartida: {
    rotulo: 'Partida/Contra',
    classe: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    ponto: 'bg-emerald-500',
  },
  texto: {
    rotulo: 'Texto',
    classe: 'bg-lime-50 text-lime-900 border-lime-200',
    ponto: 'bg-lime-500',
  },
  clifor: {
    rotulo: 'Cli-For',
    classe: 'bg-sky-50 text-sky-900 border-sky-200',
    ponto: 'bg-sky-500',
  },
  historico: {
    rotulo: 'Histórico',
    classe: 'bg-teal-50 text-teal-900 border-teal-200',
    ponto: 'bg-teal-500',
  },
  rotina1: {
    rotulo: 'Complemento',
    classe: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    ponto: 'bg-indigo-500',
  },
  rotina2: {
    rotulo: 'Razão social',
    classe: 'bg-violet-50 text-violet-900 border-violet-200',
    ponto: 'bg-violet-500',
  },
  manual: {
    rotulo: 'Você',
    classe: 'bg-amber-50 text-amber-900 border-amber-300',
    ponto: 'bg-amber-500',
  },
}

export interface ValorAplicado {
  valor: unknown
  origem: Origem
  probabilidade: number
  motivo: string
}

// Traduz a "via" das rotinas para uma origem de cor.
function origemDaVia(via: string): Origem {
  if (via.startsWith('contrapartida')) return 'contrapartida'
  if (via.startsWith('texto-aprendido')) return 'texto'
  if (via.startsWith('rotina1')) return 'rotina1'
  if (via.includes('cnpj') || via.includes('conta-17-18') || via.includes('conta')) return 'clifor'
  if (via.includes('razao-social')) return 'rotina2'
  return 'rotina1'
}

function probabilidadeDaVia(via: string, certeza?: number): number {
  if (typeof certeza === 'number' && certeza > 0) return certeza
  if (via.startsWith('contrapartida')) return 0.997
  if (via.startsWith('texto-aprendido')) return 0.936
  if (via.startsWith('rotina1')) return 0.85
  return 0.8
}

// Mapa "linha|campo" -> valor que será gravado. A decisão manual vence sempre.
export function mapaAplicacoes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): Map<string, ValorAplicado> {
  const out = new Map<string, ValorAplicado>()

  const colocar = (
    linha: number,
    campo: Campo,
    valor: unknown,
    origem: Origem,
    prob: number,
    motivo: string,
  ) => {
    if (valor === null || valor === undefined || String(valor).trim() === '') return
    out.set(`${linha}|${campo}`, { valor, origem, probabilidade: prob, motivo })
  }

  // 1. Contrapartida e texto (vêm juntas na rotina 1 do motor)
  for (const s of estado.resultado.rotina1) {
    if (s.status !== 'deduzido') continue
    colocar(
      s.linha,
      s.campo,
      s.valor,
      origemDaVia(s.via),
      probabilidadeDaVia(s.via, s.certeza),
      s.via,
    )
  }

  // 2. Razão social / CNPJ
  for (const s of estado.resultado.rotina2) {
    colocar(s.linha, s.campo, s.valor, 'rotina2', probabilidadeDaVia(s.via, s.certeza), s.via)
  }

  // 3. Sugestões de menor confiança: gravadas mesmo assim, marcadas pela cor.
  for (const p of estado.resultado.rotina3) {
    if (p.sugestao === null || p.sugestao === undefined) continue
    const prob = p.confianca === 'Alta' ? 0.9 : p.confianca === 'Média' ? 0.65 : 0.45
    const chave = `${p.linha}|${p.campo}`
    if (out.has(chave)) continue // não sobrescreve dedução mais forte
    colocar(p.linha, p.campo, p.sugestao, origemDaVia(p.origem), prob, p.origem)
  }

  // 4. Decisão do Alberto: manda em tudo.
  for (const d of Object.values(decisoes)) {
    if (!d.valor || d.valor.trim() === '') continue
    out.set(`${d.linha}|${d.campo}`, {
      valor: d.valor,
      origem: 'manual',
      probabilidade: 1,
      motivo: 'confirmado por você',
    })
  }

  return out
}

export interface LinhaResolvida extends LinhaBD {
  origemPorCampo: Partial<Record<Campo, Origem>>
  probabilidadePorCampo: Partial<Record<Campo, number>>
  motivoPorCampo: Partial<Record<Campo, string>>
  pendentes: Campo[]
  // true quando o Alberto escolheu "gravar do jeito que está"
  liberada?: boolean
}

// Devolve as linhas com os valores já aplicados e a lista do que ainda falta em cada uma.
//
// `liberados` traz as linhas que o Alberto mandou "gravar como estão": elas não
// entram na lista de pendentes, mas continuam com os campos vazios à mostra.
export function bdResolvida(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  liberados: Record<number, true> = {},
): LinhaResolvida[] {
  const apps = mapaAplicacoes(estado, decisoes)
  return estado.bd.map((original) => {
    const linha: LinhaResolvida = {
      ...original,
      origemPorCampo: {},
      probabilidadePorCampo: {},
      motivoPorCampo: {},
      pendentes: [],
    }
    for (const campo of CAMPOS) {
      const atual = getField(linha, campo)
      const vazio = atual === null || atual === undefined || String(atual).trim() === ''
      if (!vazio) continue

      const aplicado = apps.get(`${original.linha}|${campo}`)
      if (aplicado) {
        const v =
          campo === 'Registro cc' && Number.isFinite(Number(aplicado.valor))
            ? Number(aplicado.valor)
            : String(aplicado.valor)
        setField(linha, campo, v)
        linha.origemPorCampo[campo] = aplicado.origem
        linha.probabilidadePorCampo[campo] = aplicado.probabilidade
        linha.motivoPorCampo[campo] = aplicado.motivo
      } else if (CAMPOS_OBRIGATORIOS.includes(campo)) {
        // Só vira pendência o que é obrigatório: CNPJ/CPF fica de fora porque
        // despesas e receitas podem não ter fornecedor nem cliente.
        linha.pendentes.push(campo)
      }
    }

    // Linha liberada ("gravar como está"): deixa de ser pendente, mas o que está
    // vazio continua vazio e visível.
    const liberada = liberados[original.linha] === true
    linha.liberada = liberada
    if (liberada) linha.pendentes = []

    return linha
  })
}

// Só as linhas que ainda têm campo faltando.
export function linhasPendentes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  liberados: Record<number, true> = {},
): LinhaResolvida[] {
  return bdResolvida(estado, decisoes, liberados).filter((l) => l.pendentes.length > 0)
}

// Contagem para os cartões das telas.
export function resumoTratamento(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  liberados: Record<number, true> = {},
): {
  total: number
  resolvidas: number
  pendentes: number
  camposPendentes: number
  porOrigem: Record<Origem, number>
  porCampo: Record<Campo, number>
  cnpjOpcional: number
  liberadas: number
} {
  const linhas = bdResolvida(estado, decisoes, liberados)
  let pendentes = 0
  let campos = 0
  let liberadas = 0
  const porOrigem: Record<Origem, number> = {
    contrapartida: 0,
    texto: 0,
    clifor: 0,
    historico: 0,
    rotina1: 0,
    rotina2: 0,
    manual: 0,
  }
  const porCampo: Record<Campo, number> = {
    'TP Movimentos': 0,
    Destino: 0,
    'CNPJ/CPF': 0,
    'Registro cc': 0,
  }
  let cnpjOpcional = 0

  for (const l of linhas) {
    if (l.liberada) liberadas++
    if (l.pendentes.length > 0) {
      pendentes++
      campos += l.pendentes.length
      for (const c of l.pendentes) porCampo[c]++
    }
    for (const o of Object.values(l.origemPorCampo)) {
      if (o) porOrigem[o]++
    }
  }

  // Quantos lançamentos têm CNPJ vazio e nada mais faltando: contam como resolvidos.
  for (const l of linhas) {
    if (l.pendentes.length === 0 && vazioValor(l.n)) cnpjOpcional++
  }

  return {
    total: linhas.length,
    resolvidas: linhas.length - pendentes,
    pendentes,
    camposPendentes: campos,
    porOrigem,
    porCampo,
    cnpjOpcional,
    liberadas,
  }
}

function vazioValor(v: unknown): boolean {
  return v === null || v === undefined || String(v).trim() === ''
}
