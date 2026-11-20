// Lançamentos iguais: gravar todos de uma vez.
//
// O caso do Alberto: quando ele decide um lançamento, muitas vezes existem outros
// com a MESMA descrição e o MESMO tipo esperando a mesma decisão. Gravar um a um é
// trabalho repetido e sem sentido.
//
// "Iguais" aqui significa a mesma chave de trabalho: mesmo Complemento planilha
// (normalizado), mesma empresa e mesmo tipo (ENTRADA/SAÍDA). O valor de conferência
// NÃO entra na comparação — dois pagamentos do mesmo fornecedor são iguais para
// efeito de classificação, mesmo com valores diferentes.
import { norm } from './normalize'
import type { LinhaBD } from './types'
import type { Campo } from './types'
import { getField } from './keys'
import { isEmpty } from './normalize'

// Chave de agrupamento: complemento + empresa + tipo.
export function chaveGrupo(l: LinhaBD): string {
  return `${norm(l.t)}|${norm(l.emp)}|${norm(l.tipo)}`
}

export interface Grupo {
  chave: string
  complemento: string | null
  empresa: string | null
  tipo: string | null
  linhas: number[]
  total: number
}

// Todos os grupos que têm mais de uma linha pendente no campo indicado.
export function gruposPendentes(
  linhas: LinhaBD[],
  pendentesDoCampo: Set<number>,
  campo: Campo,
): Map<string, Grupo> {
  const out = new Map<string, Grupo>()
  for (const l of linhas) {
    if (!pendentesDoCampo.has(l.linha)) continue
    if (!isEmpty(getField(l, campo))) continue
    const k = chaveGrupo(l)
    let g = out.get(k)
    if (!g) {
      g = {
        chave: k,
        complemento: l.t ?? null,
        empresa: l.emp ?? null,
        tipo: l.tipo ?? null,
        linhas: [],
        total: 0,
      }
      out.set(k, g)
    }
    g.linhas.push(l.linha)
    g.total++
  }
  return out
}

// Quantos OUTROS lançamentos iguais a esta linha estão pendentes no mesmo campo.
export function quantosIguais(
  linhas: LinhaBD[],
  referencia: LinhaBD,
  pendentesDoCampo: Set<number>,
  campo: Campo,
): { iguais: LinhaBD[]; grupo: Grupo | null } {
  const k = chaveGrupo(referencia)
  const iguais: LinhaBD[] = []
  let grupo: Grupo | null = null
  for (const l of linhas) {
    if (l.linha === referencia.linha) continue
    if (chaveGrupo(l) !== k) continue
    if (!pendentesDoCampo.has(l.linha)) continue
    if (!isEmpty(getField(l, campo))) continue
    iguais.push(l)
    if (!grupo) {
      grupo = {
        chave: k,
        complemento: referencia.t ?? null,
        empresa: referencia.emp ?? null,
        tipo: referencia.tipo ?? null,
        linhas: [],
        total: 0,
      }
    }
    grupo.linhas.push(l.linha)
    grupo.total++
  }
  return { iguais, grupo }
}
