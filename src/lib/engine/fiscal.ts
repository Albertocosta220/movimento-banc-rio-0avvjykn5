// ARQUIVO FISCAL PERSISTENTE + APURAÇÃO (Faturamento e Impostos)
//
// Base de dados própria (IndexedDB separado), para não mexer no banco do movimento
// bancário. Guarda os documentos da escrita fiscal por EXERCÍCIO (ano-calendário):
// aqui trabalhamos com o exercício 2026 fechado.
//
// Conceitos usados, e o que NÃO é inventado:
//  • FATURAMENTO = soma das notas de SAÍDA com CFOP de venda (5x01…5x06, 6x01…6x06,
//    7501). Remessas, transferências e devoluções ficam de fora — aparecem em
//    "outras saídas", para você ver a diferença.
//  • IMPOSTOS = soma das colunas de imposto que o arquivo trouxer (ICMS, PIS,
//    COFINS, ISS, IPI). Se o arquivo não trouxer imposto destacado, o sistema mostra
//    0,00 e diz que o arquivo não tem a informação — nunca estima alíquota.
//  • Exercício = ano-calendário. Todo cálculo é fechado dentro de um ano.

const BANCO = 'movimento-fiscal'
const VERSAO = 1
const LOJA = 'documentos'

export const ANO_EXERCICIO = 2026

export interface Impostos {
  icms: number
  pis: number
  cofins: number
  iss: number
  ipi: number
  irpj: number
  csll: number
}

export interface DocumentoSalvo {
  chave: string // lote|exercício|número do lançamento → identidade do documento
  exercicio: number
  // Lote de origem: Fiscal, Depreciação, Impostos, Folha de Pagamento…
  lote?: string
  // Hash do conteúdo: muda quando o documento muda NO ARQUIVO.
  hash?: string
  // ISO de quando ele foi alterado NO SISTEMA (pela tela). Se existir, o arquivo
  // não sobrepõe sem autorização — é o "alerta de sobreposição".
  editadoNoSistema?: string | null
  // Campos comparáveis, para a conferência dizer o que mudou.
  campos?: Record<string, unknown>
  data: string | null
  numero: string | null
  cfop: string | null
  participante: string | null
  valor: number
  saida: boolean // true = saída (venda), false = entrada (compra)
  impostos: Impostos
  baseCalculo: number
  especie: string | null
  serie: string | null
  arquivoOrigem: string
  quando: string
  // Contas resolvidas no momento da importação. Gravadas no documento para o livro
  // poder ser reconstruído ao reabrir o sistema, sem depender da tela.
  debito?: string | null
  credito?: string | null
  // TEXTO do lançamento, gravado junto.
  //
  // Por que isto é necessário: o histórico padrão é o código fixo 9996 (definição do
  // Alberto), e o texto descritivo vai no Complemento. Sem gravar esses dois no
  // documento, o razão mostrava só "9996" — sem saber do que se tratava. Agora o
  // razão exibe: "9996 — Custo com Compra de Comb.Lubrificantes ... NFe Nro 404395 de
  // POSTO RIO NEGRO".
  historico?: string | null
  complemento?: string | null
}

// ---------- persistência ----------

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(BANCO, VERSAO)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(LOJA)) {
        const s = db.createObjectStore(LOJA, { keyPath: 'chave' })
        s.createIndex('exercicio', 'exercicio')
        s.createIndex('data', 'data')
        s.createIndex('cfop', 'cfop')
      }
    }
    req.onblocked = () =>
      reject(
        new Error('O arquivo fiscal está aberto em outra aba. Feche as outras abas e recarregue.'),
      )
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir o banco fiscal'))
  })
}

export async function salvarDocumentos(docs: DocumentoSalvo[]): Promise<number> {
  if (docs.length === 0) return 0
  const db = await abrir()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LOJA], 'readwrite')
    const loja = tx.objectStore(LOJA)
    for (const d of docs) loja.put(d)
    const trabalho = new Promise<number>((ok) => {
      let n = 0
      loja.count().onsuccess = (e) => {
        n = (e.target as IDBRequest<number>).result
        ok(n)
      }
    })
    tx.oncomplete = () => {
      void trabalho.then(resolve)
      db.close()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('Falha ao gravar os documentos fiscais'))
    }
  })
}

export async function carregarDocumentos(exercicio?: number): Promise<DocumentoSalvo[]> {
  const db = await abrir()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LOJA], 'readonly')
    const loja = tx.objectStore(LOJA)
    const pedido =
      exercicio !== undefined ? loja.index('exercicio').getAll(exercicio) : loja.getAll()
    const req = pedido as IDBRequest<DocumentoSalvo[]>
    req.onsuccess = () => {
      db.close()
      resolve(req.result ?? [])
    }
    req.onerror = () => {
      db.close()
      reject(req.error ?? new Error('Falha ao ler os documentos fiscais'))
    }
  })
}

export async function contarPorExercicio(): Promise<Record<number, number>> {
  const db = await abrir()
  return new Promise((resolve) => {
    const tx = db.transaction([LOJA], 'readonly')
    const req = tx.objectStore(LOJA).getAll() as IDBRequest<DocumentoSalvo[]>
    req.onsuccess = () => {
      const out: Record<number, number> = {}
      for (const d of req.result ?? []) out[d.exercicio] = (out[d.exercicio] ?? 0) + 1
      db.close()
      resolve(out)
    }
    req.onerror = () => {
      db.close()
      resolve({})
    }
  })
}

// Identidade do documento = LOTE + EXERCÍCIO + número do lançamento. É o que
// permite "localizar do arquivo origem": o mesmo documento no mesmo lote é o mesmo
// registro, mesmo que mude de linha.
export function chaveDocumento(
  lote: string,
  exercicio: number,
  d: { numero: string | null; cfop: string | null; data: string | null; valor: number },
): string {
  const ident = d.numero || `${d.data ?? ''}#${d.cfop ?? ''}#${d.valor.toFixed(2)}`
  return `${lote}|${exercicio}|${ident}`
}

// Monta o documento que vai ao banco, já com hash e os campos comparáveis.
export function montarDocumentoSalvo(
  d: {
    data: string | null
    numero: string | null
    cfop: string | null
    participante: string | null
    valor: number
    serie: string | null
    especie: string | null
    baseCalculo: number
    icms: number
    pis: number
    cofins: number
    iss: number
    ipi: number
    irpj: number
    csll: number
    debito?: string | null
    credito?: string | null
    complemento?: string | null
    historico?: string | null
  },
  lote: string,
  exercicio: number,
  arquivoOrigem: string,
): DocumentoSalvo {
  const campos = {
    data: d.data,
    numero: d.numero,
    cfop: d.cfop,
    participante: d.participante,
    valor: d.valor.toFixed(2),
    debito: d.debito ?? '',
    credito: d.credito ?? '',
    complemento: d.complemento ?? '',
    historico: d.historico ?? '',
    icms: d.icms.toFixed(2),
    pis: d.pis.toFixed(2),
    cofins: d.cofins.toFixed(2),
  }
  return {
    chave: chaveDocumento(lote, exercicio, d),
    exercicio,
    lote,
    data: d.data,
    numero: d.numero,
    cfop: d.cfop,
    participante: d.participante,
    valor: d.valor,
    saida: ehSaida(d.cfop),
    impostos: {
      icms: d.icms,
      pis: d.pis,
      cofins: d.cofins,
      iss: d.iss,
      ipi: d.ipi,
      irpj: d.irpj,
      csll: d.csll,
    },
    baseCalculo: d.baseCalculo,
    especie: d.especie,
    serie: d.serie,
    arquivoOrigem,
    quando: new Date().toISOString(),
    campos,
    hash: hashDeCampos(campos),
  }
}

// Hash do conteúdo (FNV-1a): muda quando o documento muda NO ARQUIVO.
export function hashDeCampos(campos: Record<string, unknown>): string {
  const s = Object.keys(campos)
    .sort()
    .map((k) => `${k}=${campos[k] === null || campos[k] === undefined ? '' : String(campos[k])}`)
    .join('\u0001')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// Remove documentos (fisicamente) — usado quando o arquivo não traz mais o item.
export async function removerDocumentos(chaves: string[]): Promise<void> {
  if (chaves.length === 0) return
  const db = await abrir()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([LOJA], 'readwrite')
    const loja = tx.objectStore(LOJA)
    for (const c of chaves) loja.delete(c)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('Falha ao remover documentos'))
    }
  })
}

export async function limparExercicio(exercicio: number): Promise<number> {
  const docs = await carregarDocumentos(exercicio)
  const db = await abrir()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([LOJA], 'readwrite')
    const loja = tx.objectStore(LOJA)
    for (const d of docs) loja.delete(d.chave)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('Falha ao limpar o exercício'))
    }
  })
  return docs.length
}

// ---------- CFOPs de venda ----------

// Apenas os CFOP de VENDA (faturamento). O resto é remessa/transferência/devolução
// e não compõe receita — por isso fica separado em "outras saídas".
export const CFOP_VENDA = new Set([
  '5101',
  '5102',
  '5103',
  '5104',
  '5105',
  '5106',
  '5109',
  '5110',
  '5111',
  '5112',
  '5113',
  '5114',
  '5115',
  '5116',
  '5117',
  '5118',
  '5119',
  '5120',
  '5122',
  '5123',
  '5124',
  '5125',
  '5251',
  '5252',
  '5253',
  '5254',
  '5255',
  '5256',
  '5257',
  '5258',
  '5401',
  '5402',
  '5403',
  '5405',
  '5651',
  '5652',
  '5653',
  '5654',
  '5655',
  '5656',
  '5932',
  '5933',
  '5934',
  '6101',
  '6102',
  '6103',
  '6104',
  '6105',
  '6106',
  '6107',
  '6108',
  '6109',
  '6110',
  '6119',
  '6120',
  '6122',
  '6123',
  '6124',
  '6125',
  '6251',
  '6252',
  '6253',
  '6254',
  '6255',
  '6256',
  '6257',
  '6258',
  '6401',
  '6402',
  '6403',
  '6404',
  '6651',
  '6652',
  '6653',
  '6654',
  '6655',
  '6656',
  '6657',
  '7101',
  '7102',
  '7105',
  '7106',
  '7127',
  '7129',
  '7201',
  '7202',
  '7205',
  '7206',
  '7210',
  '7211',
  '7501',
])

// Um CFOP é de saída quando começa com 5, 6 ou 7.
export function ehSaida(cfop: string | null): boolean {
  if (!cfop) return false
  const d = cfop.charAt(0)
  return d === '5' || d === '6' || d === '7'
}

// ---------- apuração ----------

export interface MesApurado {
  mes: number // 0..11
  faturamento: number
  outrasSaidas: number
  compras: number
  impostos: Impostos
  totalImpostos: number
  documentos: number
}

export interface Apuracao {
  exercicio: number
  meses: MesApurado[]
  totais: MesApurado
  porCfop: Array<{ cfop: string; n: number; valor: number; saida: boolean; venda: boolean }>
  temImpostoDestacado: boolean
  porImposto: Impostos
  documentos: number
}

const VAZIO = (): Impostos => ({
  icms: 0,
  pis: 0,
  cofins: 0,
  iss: 0,
  ipi: 0,
  irpj: 0,
  csll: 0,
})

function somarImpostos(a: Impostos, b: Impostos): void {
  a.icms += b.icms
  a.pis += b.pis
  a.cofins += b.cofins
  a.iss += b.iss
  a.ipi += b.ipi
  a.irpj += b.irpj
  a.csll += b.csll
}

function totalDeImpostos(i: Impostos): number {
  return i.icms + i.pis + i.cofins + i.iss + i.ipi + i.irpj + i.csll
}

function mesVazio(mes: number): MesApurado {
  return {
    mes,
    faturamento: 0,
    outrasSaidas: 0,
    compras: 0,
    impostos: VAZIO(),
    totalImpostos: 0,
    documentos: 0,
  }
}

export function apurar(docs: DocumentoSalvo[], exercicio = ANO_EXERCICIO): Apuracao {
  const meses: MesApurado[] = Array.from({ length: 12 }, (_, i) => mesVazio(i))
  const totais = mesVazio(-1)
  const cfopMap = new Map<string, { n: number; valor: number; saida: boolean; venda: boolean }>()
  const porImposto = VAZIO()
  let temImpostoDestacado = false
  let n = 0

  for (const d of docs) {
    if (d.exercicio !== exercicio) continue
    n++
    const mi = d.data ? Number(d.data.slice(5, 7)) - 1 : -1
    const alvo = mi >= 0 && mi < 12 ? meses[mi] : null
    const cfop = d.cfop ?? '(sem CFOP)'
    const venda = CFOP_VENDA.has(cfop)
    const saida = d.saida

    if (alvo) {
      alvo.documentos++
      if (saida) {
        if (venda) alvo.faturamento += d.valor
        else alvo.outrasSaidas += d.valor
      } else {
        alvo.compras += d.valor
      }
      somarImpostos(alvo.impostos, d.impostos)
      alvo.totalImpostos = totalDeImpostos(alvo.impostos)
    }

    totais.documentos++
    if (saida) {
      if (venda) totais.faturamento += d.valor
      else totais.outrasSaidas += d.valor
    } else {
      totais.compras += d.valor
    }
    somarImpostos(totais.impostos, d.impostos)
    totais.totalImpostos = totalDeImpostos(totais.impostos)
    somarImpostos(porImposto, d.impostos)
    if (totalDeImpostos(d.impostos) > 0) temImpostoDestacado = true

    const c = cfopMap.get(cfop) ?? { n: 0, valor: 0, saida, venda }
    c.n++
    c.valor += d.valor
    cfopMap.set(cfop, c)
  }

  return {
    exercicio,
    meses,
    totais,
    porCfop: [...cfopMap.entries()]
      .map(([cfop, v]) => ({ cfop, ...v }))
      .sort((a, b) => b.valor - a.valor),
    temImpostoDestacado,
    porImposto,
    documentos: n,
  }
}

export function moedaBR(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}
