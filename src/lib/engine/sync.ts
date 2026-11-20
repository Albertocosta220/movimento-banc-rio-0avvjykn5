// Orquestra a importação incremental: compara a planilha com o banco, grava apenas
// o que é novo ou mudou, e registra tudo no histórico.
import type { LinhaBD } from './types'
import { paraGravado, comparar, type LancamentoGravado, type ResultadoSync } from './sincronizar'
import {
  todosLancamentos,
  gravarLancamentos,
  marcarExcluidos,
  gravarEventos,
  gravarMeta,
  lerMeta,
} from './db'

export interface ResumoSync extends ResultadoSync {
  lote: string
  totalPlanilha: number
  totalBancoAntes: number
  totalBancoDepois: number
  primeiraImportacao: boolean
}

function novoLote(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// Compara e grava. `aplicar` controla se as mudanças vão para o banco ou se é só prévia.
export async function sincronizar(bd: LinhaBD[], aplicar = true): Promise<ResumoSync> {
  const noBanco = (await todosLancamentos()).filter((l) => !l.excluido)
  const daPlanilha = bd.map(paraGravado)

  const diff = comparar(noBanco, daPlanilha)
  const lote = novoLote()
  const primeira = noBanco.length === 0

  if (aplicar) {
    // 1) histórico primeiro: se algo falhar depois, o registro do que se pretendia já fica
    await gravarEventos(lote, diff.eventos)

    // 2) novos e alterados
    const paraGravar: LancamentoGravado[] = [
      ...diff.inseridos,
      ...diff.alterados.map((a) => a.depois),
    ]
    await gravarLancamentos(paraGravar)

    // 3) excluídos ficam marcados, não somem
    await marcarExcluidos(diff.excluidos.map((l) => l.chave))

    await gravarMeta('ultimaSync', {
      lote,
      quando: new Date().toISOString(),
      inseridos: diff.inseridos.length,
      alterados: diff.alterados.length,
      excluidos: diff.excluidos.length,
    })
  }

  const totalBancoDepois = aplicar
    ? noBanco.length + diff.inseridos.length - diff.excluidos.length
    : noBanco.length

  return {
    ...diff,
    lote,
    totalPlanilha: daPlanilha.length,
    totalBancoAntes: noBanco.length,
    totalBancoDepois,
    primeiraImportacao: primeira,
  }
}

export async function ultimaSincronizacao(): Promise<{
  lote: string
  quando: string
  inseridos: number
  alterados: number
  excluidos: number
} | null> {
  return lerMeta('ultimaSync')
}
