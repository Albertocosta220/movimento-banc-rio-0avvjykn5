// CONFERÊNCIA DE IMPORTAÇÃO POR ORIGEM (lote)
//
// O QUE O ALBERTO PEDIU
//   "sempre pergunta a origem, integramos, ele analisa o arquivo: se tem novos
//    incluir, se foi alterado ele altera e se foi removido ele remove, mas sempre
//    localizando do arquivo origem; e se ele percebe que o arquivo foi alterado no
//    sistema ele dá um alerta, pergunta se pode sobrepor ou não."
//
// COMO FUNCIONA
//   • A IDENTIDADE do documento é presa ao LOTE + EXERCÍCIO + número do lançamento
//     no arquivo. É isso que permite "localizar do arquivo origem": o mesmo
//     documento no mesmo lote é o mesmo registro, ainda que a linha mude de posição.
//   • O CONTEÚDO (data, contas, valor, histórico, complemento) é resumido num hash.
//     Hash diferente = documento alterado no arquivo.
//   • Se o documento tem `editadoNoSistema` mais recente que a última importação,
//     ele é um CONFLITO: a planilha foi alterada, mas o sistema também. Nesse caso
//     NADA é sobreposto sem a autorização dele.
//
// Resultado: novos, alterados, removidos, iguais e conflitos — e a decisão de
// sobrepor fica com ele.

export type TipoDiferenca = 'novo' | 'alterado' | 'removido' | 'igual' | 'conflito'

export interface DocumentoComparavel {
  chave: string
  hash: string
  // ISO de quando o documento foi alterado no sistema (se já foi).
  editadoNoSistema?: string | null
  // Rótulo para a tela: número do documento e valor.
  rotulo?: string
  valor?: number
  data?: string | null
}

export interface DiferencaLote {
  tipo: TipoDiferenca
  chave: string
  rotulo: string
  valor: number
  data: string | null
  // Preenchido no 'alterado' e no 'conflito'
  camposMudados?: string[]
  valorAntigo?: number
}

export interface ConferenciaLote {
  lote: string
  totalArquivo: number
  totalBanco: number
  novos: DiferencaLote[]
  alterados: DiferencaLote[]
  removidos: DiferencaLote[]
  conflitos: DiferencaLote[]
  iguais: number
  // true quando há conflito e ele precisa decidir antes de gravar
  precisaDecisao: boolean
}

// Compara o que veio no arquivo com o que já existe no banco para AQUELE lote.
//
// `editadoNoSistema` no registro do banco significa: alguém mexeu nele pela tela.
// Nesse caso, mesmo que o arquivo tenha mudado, ele vira CONFLITO — não alteração
// silenciosa.
export function conferirLote(
  lote: string,
  doArquivo: Array<DocumentoComparavel & { campos?: Record<string, unknown> }>,
  doBanco: Array<DocumentoComparavel & { campos?: Record<string, unknown> }>,
): ConferenciaLote {
  const mapaBanco = new Map<string, DocumentoComparavel & { campos?: Record<string, unknown> }>()
  for (const b of doBanco) mapaBanco.set(b.chave, b)

  const mapaArquivo = new Map<string, DocumentoComparavel & { campos?: Record<string, unknown> }>()
  for (const a of doArquivo) mapaArquivo.set(a.chave, a)

  const novos: DiferencaLote[] = []
  const alterados: DiferencaLote[] = []
  const conflitos: DiferencaLote[] = []
  let iguais = 0

  for (const [chave, novo] of mapaArquivo) {
    const antigo = mapaBanco.get(chave)

    if (!antigo) {
      novos.push({
        tipo: 'novo',
        chave,
        rotulo: novo.rotulo ?? chave,
        valor: novo.valor ?? 0,
        data: novo.data ?? null,
      })
      continue
    }

    if (antigo.hash === novo.hash) {
      iguais++
      continue
    }

    // Mudou no arquivo. Mudou também no sistema? Então é conflito.
    const camposMudados = compararCampos(antigo.campos, novo.campos)
    const base: DiferencaLote = {
      tipo: 'alterado',
      chave,
      rotulo: novo.rotulo ?? chave,
      valor: novo.valor ?? 0,
      data: novo.data ?? null,
      camposMudados,
      valorAntigo: antigo.valor,
    }

    if (antigo.editadoNoSistema) {
      conflitos.push({ ...base, tipo: 'conflito' })
    } else {
      alterados.push(base)
    }
  }

  // Removidos: estavam no banco e não vieram no arquivo.
  const removidos: DiferencaLote[] = []
  for (const [chave, antigo] of mapaBanco) {
    if (mapaArquivo.has(chave)) continue
    removidos.push({
      tipo: 'removido',
      chave,
      rotulo: antigo.rotulo ?? chave,
      valor: antigo.valor ?? 0,
      data: antigo.data ?? null,
    })
  }

  return {
    lote,
    totalArquivo: mapaArquivo.size,
    totalBanco: mapaBanco.size,
    novos,
    alterados,
    removidos,
    conflitos,
    iguais,
    precisaDecisao: conflitos.length > 0,
  }
}

// Quais campos mudaram entre o registro do banco e o do arquivo.
function compararCampos(
  antes?: Record<string, unknown>,
  depois?: Record<string, unknown>,
): string[] {
  if (!antes || !depois) return []
  const out: string[] = []
  for (const k of Object.keys(depois)) {
    const a = antes[k]
    const b = depois[k]
    const sa = a === null || a === undefined ? '' : String(a)
    const sb = b === null || b === undefined ? '' : String(b)
    if (sa !== sb) out.push(k)
  }
  return out
}

// Resumo de uma linha, para o cabeçalho da conferência.
export function resumoConferencia(c: ConferenciaLote): string {
  const partes: string[] = []
  if (c.novos.length) partes.push(`${c.novos.length} novos`)
  if (c.alterados.length) partes.push(`${c.alterados.length} alterados`)
  if (c.removidos.length) partes.push(`${c.removidos.length} removidos`)
  if (c.conflitos.length) partes.push(`${c.conflitos.length} em conflito`)
  if (partes.length === 0) return `${c.iguais} documentos sem mudança`
  return partes.join(' · ')
}

// Hash estável de um documento (FNV-1a de 32 bits), igual ao usado na BD.
export function hashDocumento(campos: Record<string, unknown>): string {
  const s = Object.keys(campos)
    .sort()
    .map((k) => {
      const v = campos[k]
      return `${k}=${v === null || v === undefined ? '' : String(v)}`
    })
    .join('\u0001')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
