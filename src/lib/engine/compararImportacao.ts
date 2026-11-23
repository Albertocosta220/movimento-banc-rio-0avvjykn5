// ============================================================================
// COMPARAÇÃO DA IMPORTAÇÃO — decidir ANTES de aplicar
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "Se eu tiver uma planilha com todo movimento bancário, com os mesmos campos e
//    históricos, você consegue analisar e ver se tem lançamentos faltando ou a mais no
//    arquivo de origem, e no sistema se está igual ou diferente, e listar na hora da
//    importação para analisar se integra ou substitui ou não?"
//
// A MÁQUINA JÁ EXISTIA, MAS FALTAVA A MESA DE DECISÃO
//   `sincronizar.ts` já produzia exatamente o diff: inseridos (estão na planilha e não
//   no sistema), excluídos (estão no sistema e não na planilha), alterados campo a
//   campo e inalterados. O problema: a importação APLICAVA o resultado na hora, e ele
//   só via o resumo DEPOIS. Não havia a pergunta "integra ou substitui ou não?".
//
// O QUE ESTE MÓDULO FAZ
//   Roda a comparação em modo PRÉVIA (sem gravar nada), guarda o plano e devolve um
//   retrato completo para a tela. A aplicação só acontece quando ele escolhe:
//
//     • INTEGRAR  → aplica o que veio de novo e o que mudou na planilha, e mantém o
//                   que só existe no sistema (nada é apagado);
//     • SUBSTITUIR → aplica tudo e ainda marca como excluído o que sumiu da planilha;
//     • NÃO IMPORTAR → nada é tocado; o trabalho atual continua exatamente como está.
//
// POR QUE EM TRÊS E NÃO EM DOIS
//   "Integrar" e "substituir" só diferem num caso: lançamento que existe no sistema e
//   não existe na planilha nova. Integrar preserva (o caso comum: a planilha nova é um
//   recorte do período, então o resto não pode sumir). Substituir apaga. Separar os dois
//   evita que uma planilha parcial apague meses de trabalho — foi o erro que já
//   aconteceu antes, quando a reimportação apagou decisões dele.
import type { LinhaBD } from './types'
import { paraGravado, comparar, type LancamentoGravado } from './sincronizar'
import {
  todosLancamentos,
  gravarLancamentos,
  marcarExcluidos,
  gravarEventos,
  gravarMeta,
} from './db'

// ---------------------------------------------------------------------------
// O RETRATO
// ---------------------------------------------------------------------------

export interface LinhaComparada {
  chave: string
  seq: string
  linhaArquivo: number | null
  linhaSistema: number | null
  data: string | null
  empresa: string | null
  complemento: string | null
  historico: string | null
  valor: number | null
  // O que muda nesta linha (só para 'alterado')
  campos: Array<{ campo: string; antes: string | null; depois: string | null }>
}

export interface ComparacaoImportacao {
  arquivo: string
  quando: string
  // Contagens gerais
  totalArquivo: number
  totalSistema: number
  iguais: number
  // Os três grupos que importam
  novos: LinhaComparada[] // na planilha, não no sistema
  faltando: LinhaComparada[] // no sistema, não na planilha
  alterados: LinhaComparada[] // nos dois, com diferença
  // Somatórios, para ele ver o tamanho do buraco
  somaNovos: number
  somaFaltando: number
  somaAlterados: number
  // Período de cada lado, para ele entender o recorte
  periodoArquivo: { de: string | null; ate: string | null }
  periodoAnterior: { de: string | null; ate: string | null }
}

const ROTULO: Record<string, string> = {
  linha: 'Linha',
  data: 'Data',
  empresa: 'Empresa',
  tipo: 'Tipo',
  complemento: 'Complemento planilha',
  tp_movimentos: 'TP Movimentos',
  destino: 'Destino',
  cnpj_cpf: 'CNPJ/CPF',
  registro_cc: 'Registro cc',
  partida: 'Partida',
  contra: 'Contra',
  conferencia: 'Conferência',
  historico: 'Histórico Completo',
}

function daGravado(g: LancamentoGravado, linhaArquivo: number | null): LinhaComparada {
  return {
    chave: g.chave,
    seq: g.chave.startsWith('SEQ:') ? g.chave.slice(4) : g.chave,
    linhaArquivo,
    linhaSistema: g.chave.startsWith('SEQ:') ? null : g.linha,
    data: g.data,
    empresa: g.empresa,
    complemento: g.complemento,
    historico: g.historico,
    valor: g.conferencia,
    campos: [],
  }
}

function deLista(g: LancamentoGravado): LinhaComparada {
  return {
    chave: g.chave,
    seq: g.chave.startsWith('SEQ:') ? g.chave.slice(4) : g.chave,
    linhaArquivo: null,
    linhaSistema: g.linha,
    data: g.data,
    empresa: g.empresa,
    complemento: g.complemento,
    historico: g.historico,
    valor: g.conferencia,
    campos: [],
  }
}

function periodo(datas: Array<string | null>): { de: string | null; ate: string | null } {
  const validas = datas.filter((d): d is string => typeof d === 'string' && d.length >= 10).sort()
  if (validas.length === 0) return { de: null, ate: null }
  return { de: validas[0], ate: validas[validas.length - 1] }
}

// ---------------------------------------------------------------------------
// PRÉVIA — roda a comparação sem gravar NADA
// ---------------------------------------------------------------------------

export async function compararImportacao(
  bd: LinhaBD[],
  arquivo: string,
): Promise<ComparacaoImportacao> {
  const noSistema = (await todosLancamentos()).filter((l) => !l.excluido)
  const doArquivo = bd.map(paraGravado)
  const diff = comparar(noSistema, doArquivo)

  const novos: LinhaComparada[] = diff.inseridos.map((g) => daGravado(g, g.linha))
  const faltando: LinhaComparada[] = diff.excluidos.map(deLista)
  const alterados: LinhaComparada[] = diff.alterados.map(({ antes, depois }) => {
    const base = daGravado(depois, depois.linha)
    base.linhaSistema = antes.linha
    const campos: LinhaComparada['campos'] = []
    for (const campo of Object.keys(ROTULO)) {
      const a = (antes as unknown as Record<string, unknown>)[campo]
      const b = (depois as unknown as Record<string, unknown>)[campo]
      const ta = a === null || a === undefined ? null : String(a)
      const tb = b === null || b === undefined ? null : String(b)
      if (ta !== tb) campos.push({ campo: ROTULO[campo] ?? campo, antes: ta, depois: tb })
    }
    base.campos = campos
    return base
  })

  const soma = (l: LinhaComparada[]) => l.reduce((a, x) => a + Math.abs(x.valor ?? 0), 0)

  return {
    arquivo,
    quando: new Date().toISOString(),
    totalArquivo: doArquivo.length,
    totalSistema: noSistema.length,
    iguais: diff.inalterados,
    novos,
    faltando,
    alterados,
    somaNovos: soma(novos),
    somaFaltando: soma(faltando),
    somaAlterados: soma(alterados),
    periodoArquivo: periodo(doArquivo.map((g) => g.data)),
    periodoAnterior: periodo(noSistema.map((g) => g.data)),
  }
}

// ---------------------------------------------------------------------------
// APLICAÇÃO — só depois da decisão
// ---------------------------------------------------------------------------

export type DecisaoImportacao = 'integrar' | 'substituir' | 'nao'

export interface ResultadoAplicacao {
  decisao: DecisaoImportacao
  inseridos: number
  alterados: number
  excluidos: number
  lote: string
}

/**
 * Aplica o resultado da comparação conforme a decisão dele.
 *
 * `integrar`  → grava novos e alterados. Os "faltando" ficam como estão no sistema.
 * `substituir`→ grava novos e alterados, e ainda marca como excluído o que sumiu.
 * `nao`       → não toca em nada.
 */
export async function aplicarImportacao(
  comparacao: ComparacaoImportacao,
  bd: LinhaBD[],
  decisao: DecisaoImportacao,
): Promise<ResultadoAplicacao> {
  const lote = novoLote()

  if (decisao === 'nao') {
    return { decisao, inseridos: 0, alterados: 0, excluidos: 0, lote }
  }

  const noSistema = (await todosLancamentos()).filter((l) => !l.excluido)
  const doArquivo = bd.map(paraGravado)
  const diff = comparar(noSistema, doArquivo)

  // 1) O histórico primeiro: se algo falhar depois, o registro do que se pretendia já
  //    está gravado e nada fica sem rastro.
  const eventos =
    decisao === 'substituir' ? diff.eventos : diff.eventos.filter((e) => e.tipo !== 'excluido')
  await gravarEventos(lote, eventos)

  // 2) Novos e alterados.
  await gravarLancamentos([...diff.inseridos, ...diff.alterados.map((a) => a.depois)])

  // 3) Excluídos: SÓ quando ele escolhe substituir. Em "integrar" eles são preservados
  //    de propósito — é o que impede uma planilha parcial de apagar meses de trabalho.
  if (decisao === 'substituir') {
    await marcarExcluidos(diff.excluidos.map((l) => l.chave))
  }

  await gravarMeta('ultimaSync', {
    lote,
    quando: new Date().toISOString(),
    inseridos: diff.inseridos.length,
    alterados: diff.alterados.length,
    excluidos: decisao === 'substituir' ? diff.excluidos.length : 0,
    decisao,
  })

  return {
    decisao,
    inseridos: diff.inseridos.length,
    alterados: diff.alterados.length,
    excluidos: decisao === 'substituir' ? diff.excluidos.length : 0,
    lote,
  }
}

function novoLote(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// ---------------------------------------------------------------------------
// TEXTO PARA A TELA
// ---------------------------------------------------------------------------

export function resumoComparacao(c: ComparacaoImportacao): string {
  const partes: string[] = []
  if (c.novos.length > 0) partes.push(`${c.novos.length} novos`)
  if (c.alterados.length > 0) partes.push(`${c.alterados.length} alterados`)
  if (c.faltando.length > 0) partes.push(`${c.faltando.length} só no sistema`)
  if (partes.length === 0) return 'O arquivo é idêntico ao que está no sistema.'
  return `${partes.join(' · ')} · ${c.iguais} iguais`
}
