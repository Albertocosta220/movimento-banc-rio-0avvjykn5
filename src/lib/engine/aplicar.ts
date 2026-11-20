// Aplica as deduções e as decisões sobre as linhas da BD, e diz o que continua pendente.
import { CAMPOS, type Campo, type LinhaBD } from './types'
import { getField, setField } from './keys'
import type { EstadoApp, Decisao } from './estado'

export type Origem = 'rotina1' | 'rotina2' | 'manual' | 'banco'

export interface ValorAplicado {
  valor: unknown
  origem: Origem
}

// Mapa "linha|campo" -> valor que será gravado (manual vence a automática).
export function mapaAplicacoes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): Map<string, ValorAplicado> {
  const out = new Map<string, ValorAplicado>()
  for (const s of estado.resultado.rotina1) {
    if (s.status !== 'deduzido') continue
    if (s.valor === null || s.valor === undefined || String(s.valor).trim() === '') continue
    out.set(`${s.linha}|${s.campo}`, { valor: s.valor, origem: 'rotina1' })
  }
  for (const s of estado.resultado.rotina2) {
    if (s.valor === null || s.valor === undefined || String(s.valor).trim() === '') continue
    out.set(`${s.linha}|${s.campo}`, { valor: s.valor, origem: 'rotina2' })
  }
  for (const d of Object.values(decisoes)) {
    if (!d.valor || d.valor.trim() === '') continue
    out.set(`${d.linha}|${d.campo}`, { valor: d.valor, origem: 'manual' })
  }
  return out
}

export interface LinhaResolvida extends LinhaBD {
  origemPorCampo: Partial<Record<Campo, Origem>>
  pendentes: Campo[]
}

// Devolve as linhas com os valores já aplicados e a lista do que ainda falta em cada uma.
export function bdResolvida(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): LinhaResolvida[] {
  const apps = mapaAplicacoes(estado, decisoes)
  return estado.bd.map((original) => {
    const linha: LinhaResolvida = { ...original, origemPorCampo: {}, pendentes: [] }
    for (const campo of CAMPOS) {
      const atual = getField(linha, campo)
      const vazio = atual === null || atual === undefined || String(atual).trim() === ''
      if (!vazio) {
        linha.origemPorCampo[campo] = 'banco'
        continue
      }
      const aplicado = apps.get(`${original.linha}|${campo}`)
      if (aplicado) {
        const v =
          campo === 'Registro cc' && Number.isFinite(Number(aplicado.valor))
            ? Number(aplicado.valor)
            : String(aplicado.valor)
        setField(linha, campo, v)
        linha.origemPorCampo[campo] = aplicado.origem
      } else {
        linha.pendentes.push(campo)
      }
    }
    return linha
  })
}

// Só as linhas que ainda têm campo faltando.
export function linhasPendentes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): LinhaResolvida[] {
  return bdResolvida(estado, decisoes).filter((l) => l.pendentes.length > 0)
}

// Contagem para os cartões da tela inicial.
export function resumoTratamento(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
): { total: number; resolvidas: number; pendentes: number; camposPendentes: number } {
  const linhas = bdResolvida(estado, decisoes)
  let pendentes = 0
  let campos = 0
  for (const l of linhas) {
    if (l.pendentes.length > 0) {
      pendentes++
      campos += l.pendentes.length
    }
  }
  return {
    total: linhas.length,
    resolvidas: linhas.length - pendentes,
    pendentes,
    camposPendentes: campos,
  }
}
