// Pipeline: encadeia as três rotinas sem sobreposição e devolve o resumo.
import { buildBases, getField, normVal } from './keys'
import { rotina1, rotina2, rotina3 } from './routines'
import { CAMPOS, type Campo, type CliFor, type LinhaBD, type Resultado } from './types'

export * from './types'
export { norm, digits, isEmpty, tokens } from './normalize'
export { pick, normVal } from './keys'
export { rotina1, rotina2, rotina3, matchRazaoSocial, buildNameIndex } from './routines'
export { lerEstado, salvarEstado, lerDecisoes, salvarDecisoes, limparSessao } from './estado'
export type { EstadoApp, Decisao } from './estado'

export function processar(bd: LinhaBD[], cliFor: CliFor[]): Resultado {
  const bases = buildBases(bd, cliFor)

  const r1 = rotina1(bd, bases)
  const resolvido = new Set(
    r1.filter((x) => x.status === 'deduzido').map((x) => `${x.linha}|${x.campo}`),
  )

  const r2 = rotina2(bd, bases, resolvido)
  for (const x of r2) resolvido.add(`${x.linha}|${x.campo}`)

  const r3 = rotina3(bd, bases, resolvido)

  const porCampo = CAMPOS.reduce(
    (acc, c) => {
      acc[c] = r3.filter((x) => x.campo === c).length
      return acc
    },
    {} as Record<Campo, number>,
  )

  const deduzidos = r1.filter((x) => x.status === 'deduzido').length + r2.length
  const conflitos = r1.filter((x) => x.status === 'conflito').length

  return {
    rotina1: r1,
    rotina2: r2,
    rotina3: r3,
    resumo: {
      total: bd.length,
      deduzidos,
      conflitos,
      pendentes: r3.length,
      porCampo,
    },
  }
}

// Listas para os campos: valores já usados na BD, do mais frequente ao menos frequente.
export function listasPorCampo(bd: LinhaBD[]): Record<Campo, string[]> {
  const contagem = {} as Record<Campo, Map<string, number>>
  const original = new Map<string, unknown>()
  for (const c of CAMPOS) contagem[c] = new Map()

  for (const r of bd) {
    for (const campo of CAMPOS) {
      const valor = getField(r, campo)
      if (valor === null || valor === undefined || String(valor).trim() === '') continue
      const chave = normVal(campo, valor)
      if (!chave) continue
      const mapa = contagem[campo]
      mapa.set(chave, (mapa.get(chave) ?? 0) + 1)
      if (!original.has(`${campo}|${chave}`)) original.set(`${campo}|${chave}`, valor)
    }
  }

  const out = {} as Record<Campo, string[]>
  for (const campo of CAMPOS) {
    out[campo] = [...contagem[campo].entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => String(original.get(`${campo}|${k}`) ?? k))
  }
  return out
}
