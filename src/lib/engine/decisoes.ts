// Decisões manuais que sobrevivem a recarregar a página e a uma nova importação.
//
// A decisão é gravada pela chave natural (SEQ:<seq> + campo), nunca pela linha:
// se a planilha for reordenada, a decisão continua valendo no mesmo lançamento.
import type { EstadoApp, Decisao } from './estado'
import { definirDecisao, definirDecisoesEmLote, removerDecisao } from './estado'
import { chaveDe } from './sincronizar'
import {
  todasDecisoes,
  gravarDecisao,
  gravarDecisoes,
  apagarDecisao,
  type DecisaoGravada,
} from './db'
import type { Campo } from './types'

// seq (texto) -> linha atual na planilha importada
function mapaSeq(estado: EstadoApp): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of estado.bd) {
    const chave = chaveDe(r)
    if (chave.startsWith('SEQ:')) m.set(chave.slice(4), r.linha)
  }
  return m
}

function chaveDecisao(seq: string, campo: Campo): string {
  return `SEQ:${seq}|${campo}`
}

// Traz do banco as decisões já tomadas e aplica nas linhas da planilha atual.
// Devolve quantas foram recuperadas e quantas ficaram órfãs (lançamento sumiu).
export async function carregarDecisoes(estado: EstadoApp): Promise<{
  recuperadas: number
  orfas: number
}> {
  const gravadas = await todasDecisoes()
  if (gravadas.length === 0) return { recuperadas: 0, orfas: 0 }

  const seqParaLinha = mapaSeq(estado)
  const aplicaveis: Decisao[] = []
  let orfas = 0

  for (const g of gravadas) {
    const linha = seqParaLinha.get(g.seq)
    if (linha === undefined) {
      orfas++
      continue
    }
    aplicaveis.push({ linha, campo: g.campo as Campo, valor: g.valor })
  }

  if (aplicaveis.length > 0) definirDecisoesEmLote(aplicaveis)
  return { recuperadas: aplicaveis.length, orfas }
}

// Grava uma decisão no estado (tela) e no banco (persistência).
export async function salvarDecisao(estado: EstadoApp, d: Decisao): Promise<void> {
  definirDecisao(d)
  const linha = estado.bd.find((r) => r.linha === d.linha)
  const chave = linha ? chaveDe(linha) : `CMP:linha-${d.linha}`
  const seq = chave.startsWith('SEQ:') ? chave.slice(4) : String(d.linha)
  await gravarDecisao({
    chave: chaveDecisao(seq, d.campo),
    seq,
    campo: d.campo,
    valor: d.valor,
    quando: new Date().toISOString(),
  })
}

// Grava um lote (botão "aceitar sugestões") no estado e no banco.
export async function salvarDecisoesEmLote(estado: EstadoApp, ds: Decisao[]): Promise<void> {
  if (ds.length === 0) return
  definirDecisoesEmLote(ds)
  const quando = new Date().toISOString()
  const porLinha = new Map(estado.bd.map((r) => [r.linha, r]))
  const gravadas: DecisaoGravada[] = []
  for (const d of ds) {
    const linha = porLinha.get(d.linha)
    const chave = linha ? chaveDe(linha) : `CMP:linha-${d.linha}`
    const seq = chave.startsWith('SEQ:') ? chave.slice(4) : String(d.linha)
    gravadas.push({
      chave: chaveDecisao(seq, d.campo),
      seq,
      campo: d.campo,
      valor: d.valor,
      quando,
    })
  }
  await gravarDecisoes(gravadas)
}

// Desfazer: remove do estado e do banco.
export async function desfazerDecisao(
  estado: EstadoApp,
  linha: number,
  campo: Campo,
): Promise<void> {
  removerDecisao(linha, campo)
  const r = estado.bd.find((x) => x.linha === linha)
  const chave = r ? chaveDe(r) : `CMP:linha-${linha}`
  const seq = chave.startsWith('SEQ:') ? chave.slice(4) : String(linha)
  await apagarDecisao(chaveDecisao(seq, campo))
}
