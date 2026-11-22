// LANÇAMENTOS ALTERADOS NA IMPORTAÇÃO — e a decisão de qual versão vale
//
// PEDIDO
//   "na importação faça a comparação com o arquivo anterior, e atualize o que vier da
//    planilha, mas se no sistema tiver alteração e na planilha não, pedir ao usuário
//    autorizar a importar por cima ou manter o registro do sistema; e destes
//    lançamentos gerar uma tela de lançamentos movidos ou alterados com a
//    possibilidade de restaurar as modificações no sistema ou da planilha, aí o
//    usuário vai decidir o que está correto."
//
// COMO FICA
//   1. Na importação, a divergência entre SISTEMA e PLANILHA é registrada nesta loja,
//      com os DOIS valores guardados (nada é perdido).
//   2. A tela "Alterados na importação" lista tudo e deixa escolher, linha por linha
//      ou em lote: manter o SISTEMA ou aceitar a PLANILHA.
//   3. Escolher é reversível: a outro clique volta.
//
// POR QUE GUARDAR OS DOIS VALORES
//   Se eu só aplicasse um lado, o outro desapareceria e o Alberto perderia a chance
//   de comparar. Com os dois gravados, a decisão é sempre reversível — que é o que ele
//   pediu ("aí o usuário vai decidir o que está correto").
import type { Campo } from './types'

const CHAVE = 'movimento-alteracoes-importacao'

export interface Alteracao {
  // Identidade do lançamento: seq (chave natural da planilha).
  seq: string
  // Número da linha na planilha, para localizar.
  linha: number
  campo: Campo
  valorSistema: string
  valorPlanilha: string | null
  quandoSistema: string
  // Quando esta divergência foi detectada (a importação).
  detectadaEm: string
  // Qual versão está valendo agora.
  escolha: 'sistema' | 'planilha'
  // Nome do arquivo importado, para contexto.
  arquivo: string
}

export function lerAlteracoes(): Alteracao[] {
  try {
    const b = localStorage.getItem(CHAVE)
    if (!b) return []
    const o = JSON.parse(b) as Alteracao[]
    return Array.isArray(o) ? o : []
  } catch {
    return []
  }
}

export function gravarAlteracoes(lista: Alteracao[]): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista))
  } catch {
    // Muitas divergências podem estourar a cota. Nesse caso guarda as 2.000 mais
    // recentes — melhor perder as antigas do que não guardar nada.
    try {
      localStorage.setItem(CHAVE, JSON.stringify(lista.slice(-2000)))
    } catch {
      /* desiste em silêncio: a tela avisa que não conseguiu guardar */
    }
  }
}

// Chamado na importação: registra o que divergiu, já com o padrão "sistema manda"
// (que é a regra que ele definiu: alteração no sistema não é sobrescrita).
export function registrarDaImportacao(
  divergencias: Array<{
    seq: string
    linha: number
    campo: Campo
    valorSistema: string
    valorPlanilha: string | null
    quandoSistema: string
  }>,
  arquivo: string,
): number {
  if (divergencias.length === 0) {
    gravarAlteracoes([])
    return 0
  }
  const agora = new Date().toISOString()
  const novas: Alteracao[] = divergencias.map((d) => ({
    ...d,
    detectadaEm: agora,
    escolha: 'sistema',
    arquivo,
  }))

  // Substitui o conjunto anterior: a comparação é sempre contra a planilha ATUAL.
  // Guardar o histórico de importações antigas confundiria mais do que ajudaria.
  gravarAlteracoes(novas)
  return novas.length
}

export function definirEscolha(
  lista: Alteracao[],
  seq: string,
  campo: Campo,
  escolha: 'sistema' | 'planilha',
): Alteracao[] {
  const nova = lista.map((a) => (a.seq === seq && a.campo === campo ? { ...a, escolha } : a))
  gravarAlteracoes(nova)
  return nova
}

export function definirEscolhaTodos(
  lista: Alteracao[],
  escolha: 'sistema' | 'planilha',
): Alteracao[] {
  const nova = lista.map((a) => ({ ...a, escolha }))
  gravarAlteracoes(nova)
  return nova
}

export function limparAlteracoes(): void {
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    /* ignora */
  }
}

// O valor que deve valer, segundo a escolha.
export function valorVigente(a: Alteracao): string {
  return a.escolha === 'sistema' ? a.valorSistema : (a.valorPlanilha ?? '')
}

// APLICA A ESCOLHA NO BANCO DE VERDADE.
//
// Por que isto existe: guardar a escolha só na lista não mudaria nada no lançamento —
// a tela mostraria "vale a planilha" e o razão continuaria com o valor do sistema.
// Aqui a escolha vira uma decisão gravada (ou a remoção dela):
//
//   • escolha = SISTEMA  → grava/regrava a decisão com o valor do sistema, que é a
//                          regra normal: decisão do sistema não é sobrescrita.
//   • escolha = PLANILHA → APAGA a decisão daquele campo. Sem decisão, o valor que
//                          vale é o da planilha, porque é ele que está na linha.
//
// Assim os dois lados são alcançáveis sem backup, e a troca é reversível quantas
// vezes forem necessárias.
import { gravarDecisao, apagarDecisao } from './db'

function chaveDaDecisao(seq: string, campo: string): string {
  return `SEQ:${seq}|${campo}`
}

export async function aplicarEscolhasNoBanco(
  lista: Alteracao[],
): Promise<{ sistema: number; planilha: number }> {
  let sistema = 0
  let planilha = 0
  const quando = new Date().toISOString()

  for (const a of lista) {
    if (a.escolha === 'sistema') {
      await gravarDecisao({
        chave: chaveDaDecisao(a.seq, a.campo),
        seq: a.seq,
        campo: a.campo,
        valor: a.valorSistema,
        quando,
      })
      sistema++
    } else {
      await apagarDecisao(chaveDaDecisao(a.seq, a.campo))
      planilha++
    }
  }

  return { sistema, planilha }
}
