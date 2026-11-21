// Banco de dados local (IndexedDB).
//
// Por que IndexedDB e não o backend do Skip: são 21.959 lançamentos bancários.
// Aqui eles ficam no navegador do dono — não saem da máquina, não pagam latência
// de rede e continuam disponíveis entre sessões. O banco guarda o retrato de cada
// lançamento (chave = seq) e o histórico de tudo que mudou.
import type { LancamentoGravado, Evento } from './sincronizar'

const BANCO = 'movimento-bancario'
const VERSAO = 4
const LOJA_LANC = 'lancamentos'
const LOJA_HIST = 'historico'
const LOJA_META = 'meta'
const LOJA_DEC = 'decisoes'
const LOJA_LIB = 'liberados'
// Lançamentos excluídos pelo Alberto na tela de correção. Ficam marcados (não
// apagados) para o histórico continuar coerente e a exclusão não "voltar" numa
// reimportação.
const LOJA_EXC = 'excluidos'

// Decisão manual presa à chave natural (seq), para sobreviver a recarregar a página
// e a uma nova importação em que a linha mude de posição.
export interface DecisaoGravada {
  chave: string // SEQ:<seq>|<campo>
  seq: string
  campo: string
  valor: string
  quando: string
}

export interface RegistroHistorico {
  id?: number
  lote: string
  quando: string
  chave: string
  tipo: 'inserido' | 'alterado' | 'excluido'
  campo: string
  valorAnterior: string | null
  valorNovo: string | null
  linhaAntiga: number | null
  linhaNova: number | null
}

let promessa: Promise<IDBDatabase> | null = null
let ultimoErro: string | null = null

export function erroDoBanco(): string | null {
  return ultimoErro
}

function abrir(): Promise<IDBDatabase> {
  if (promessa) return promessa
  promessa = new Promise((resolve, reject) => {
    const req = indexedDB.open(BANCO, VERSAO)

    // Se outra aba estiver com o banco aberto numa versão antiga, o navegador
    // BLOQUEIA a atualização e nunca chama onsuccess — toda gravação morria em
    // silêncio. Aqui a gente detecta e recusa com mensagem clara.
    req.onblocked = () => {
      ultimoErro =
        'O banco está aberto em outra aba do navegador. Feche as outras abas deste sistema e recarregue.'
      promessa = null
      reject(new Error(ultimoErro))
    }

    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(LOJA_LANC)) {
        const s = db.createObjectStore(LOJA_LANC, { keyPath: 'chave' })
        s.createIndex('linha', 'linha')
        s.createIndex('data', 'data')
        s.createIndex('empresa', 'empresa')
      }
      if (!db.objectStoreNames.contains(LOJA_HIST)) {
        const s = db.createObjectStore(LOJA_HIST, { keyPath: 'id', autoIncrement: true })
        s.createIndex('lote', 'lote')
        s.createIndex('chave', 'chave')
        s.createIndex('tipo', 'tipo')
        s.createIndex('quando', 'quando')
      }
      if (!db.objectStoreNames.contains(LOJA_META)) {
        db.createObjectStore(LOJA_META, { keyPath: 'chave' })
      }
      if (!db.objectStoreNames.contains(LOJA_DEC)) {
        const s = db.createObjectStore(LOJA_DEC, { keyPath: 'chave' })
        s.createIndex('seq', 'seq')
      }
      // Linhas liberadas ("gravar do jeito que está"). Ficam no banco porque, sem
      // isto, uma nova importação da planilha apagava o que o Alberto já tinha gravado.
      if (!db.objectStoreNames.contains(LOJA_LIB)) {
        db.createObjectStore(LOJA_LIB, { keyPath: 'seq' })
      }
      if (!db.objectStoreNames.contains(LOJA_EXC)) {
        const s = db.createObjectStore(LOJA_EXC, { keyPath: 'seq' })
        s.createIndex('quando', 'quando')
      }
    }
    req.onsuccess = () => {
      const db = req.result
      // Se outra aba pedir uma versão nova, fecha para não bloquear.
      db.onversionchange = () => db.close()
      resolve(db)
    }
    req.onerror = () => {
      ultimoErro = req.error?.message ?? 'Falha ao abrir o banco local'
      promessa = null
      reject(req.error ?? new Error(ultimoErro))
    }
  })
  return promessa
}

function transacao<T>(
  lojas: string[],
  modo: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(lojas, modo)
        // Guarda a promessa do trabalho e só resolve no oncomplete, depois dela.
        // Resolver no oncomplete sem esperar aqui perderia o resultado (corrida
        // entre o microtask do .then e o evento de complete).
        const trabalho = Promise.resolve(fn(tx))
        trabalho.catch(() => {
          /* o erro real vem do tx.onerror/onabort */
        })
        tx.oncomplete = () => {
          trabalho.then(resolve, reject)
        }
        tx.onerror = () => reject(tx.error ?? new Error('Falha na transação'))
        tx.onabort = () => reject(tx.error ?? new Error('Transação abortada'))
      }),
  )
}

function pedido<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// ---------- lançamentos ----------

export async function todosLancamentos(): Promise<LancamentoGravado[]> {
  return transacao([LOJA_LANC], 'readonly', (tx) =>
    pedido(tx.objectStore(LOJA_LANC).getAll() as IDBRequest<LancamentoGravado[]>),
  )
}

export async function contarLancamentos(): Promise<number> {
  return transacao([LOJA_LANC], 'readonly', (tx) => pedido(tx.objectStore(LOJA_LANC).count()))
}

export async function gravarLancamentos(lancamentos: LancamentoGravado[]): Promise<void> {
  if (lancamentos.length === 0) return
  await transacao([LOJA_LANC], 'readwrite', (tx) => {
    const store = tx.objectStore(LOJA_LANC)
    for (const l of lancamentos) store.put(l)
  })
}

export async function excluirLancamentos(chaves: string[]): Promise<void> {
  if (chaves.length === 0) return
  await transacao([LOJA_LANC], 'readwrite', (tx) => {
    const store = tx.objectStore(LOJA_LANC)
    for (const c of chaves) store.delete(c)
  })
}

// Marca como excluído sem apagar, para o histórico continuar coerente.
export async function marcarExcluidos(chaves: string[]): Promise<void> {
  if (chaves.length === 0) return
  await transacao([LOJA_LANC], 'readwrite', (tx) => {
    const store = tx.objectStore(LOJA_LANC)
    for (const c of chaves) {
      const req = store.get(c) as IDBRequest<LancamentoGravado | undefined>
      req.onsuccess = () => {
        const atual = req.result
        if (atual) store.put({ ...atual, excluido: true, hash: `${atual.hash}-x` })
      }
    }
  })
}

// ---------- histórico ----------

export async function gravarEventos(lote: string, eventos: Evento[]): Promise<void> {
  if (eventos.length === 0) return
  const quando = new Date().toISOString()
  await transacao([LOJA_HIST], 'readwrite', (tx) => {
    const store = tx.objectStore(LOJA_HIST)
    for (const e of eventos) {
      const reg: RegistroHistorico = {
        lote,
        quando,
        chave: e.chave,
        tipo: e.tipo,
        campo: e.campo,
        valorAnterior: e.valorAnterior,
        valorNovo: e.valorNovo,
        linhaAntiga: e.linhaAntiga ?? null,
        linhaNova: e.linhaNova ?? null,
      }
      store.add(reg)
    }
  })
}

export async function historicoPorLote(lote: string): Promise<RegistroHistorico[]> {
  return transacao([LOJA_HIST], 'readonly', (tx) =>
    pedido(tx.objectStore(LOJA_HIST).index('lote').getAll(lote) as IDBRequest<RegistroHistorico[]>),
  )
}

export async function historicoRecente(limite = 500): Promise<RegistroHistorico[]> {
  return transacao(
    [LOJA_HIST],
    'readonly',
    (tx) =>
      new Promise<RegistroHistorico[]>((resolve, reject) => {
        const out: RegistroHistorico[] = []
        const req = tx.objectStore(LOJA_HIST).index('quando').openCursor(null, 'prev')
        req.onsuccess = () => {
          const cur = req.result
          if (!cur || out.length >= limite) {
            resolve(out)
            return
          }
          out.push(cur.value as RegistroHistorico)
          cur.continue()
        }
        req.onerror = () => reject(req.error)
      }),
  )
}

export async function contarHistorico(): Promise<number> {
  return transacao([LOJA_HIST], 'readonly', (tx) => pedido(tx.objectStore(LOJA_HIST).count()))
}

// ---------- meta ----------

export async function lerMeta<T>(chave: string): Promise<T | null> {
  const r = await transacao([LOJA_META], 'readonly', (tx) =>
    pedido(
      tx.objectStore(LOJA_META).get(chave) as IDBRequest<{ chave: string; valor: T } | undefined>,
    ),
  )
  return r ? r.valor : null
}

export async function gravarMeta<T>(chave: string, valor: T): Promise<void> {
  await transacao([LOJA_META], 'readwrite', (tx) => {
    tx.objectStore(LOJA_META).put({ chave, valor })
  })
}

// ---------- decisões manuais ----------

export async function todasDecisoes(): Promise<DecisaoGravada[]> {
  return transacao([LOJA_DEC], 'readonly', (tx) =>
    pedido(tx.objectStore(LOJA_DEC).getAll() as IDBRequest<DecisaoGravada[]>),
  )
}

export async function gravarDecisao(d: DecisaoGravada): Promise<void> {
  await transacao([LOJA_DEC], 'readwrite', (tx) => {
    tx.objectStore(LOJA_DEC).put(d)
  })
}

export async function gravarDecisoes(ds: DecisaoGravada[]): Promise<void> {
  if (ds.length === 0) return
  await transacao([LOJA_DEC], 'readwrite', (tx) => {
    const store = tx.objectStore(LOJA_DEC)
    for (const d of ds) store.put(d)
  })
}

export async function apagarDecisao(chave: string): Promise<void> {
  await transacao([LOJA_DEC], 'readwrite', (tx) => {
    tx.objectStore(LOJA_DEC).delete(chave)
  })
}

export async function contarDecisoes(): Promise<number> {
  return transacao([LOJA_DEC], 'readonly', (tx) => pedido(tx.objectStore(LOJA_DEC).count()))
}

// ---------- linhas liberadas ----------

export interface LinhaLiberada {
  seq: string
  quando: string
}

export async function todasLiberadas(): Promise<LinhaLiberada[]> {
  return transacao([LOJA_LIB], 'readonly', (tx) =>
    pedido(tx.objectStore(LOJA_LIB).getAll() as IDBRequest<LinhaLiberada[]>),
  )
}

export async function gravarLiberada(seq: string): Promise<void> {
  await transacao([LOJA_LIB], 'readwrite', (tx) => {
    tx.objectStore(LOJA_LIB).put({ seq, quando: new Date().toISOString() })
  })
}

export async function apagarLiberada(seq: string): Promise<void> {
  await transacao([LOJA_LIB], 'readwrite', (tx) => {
    tx.objectStore(LOJA_LIB).delete(seq)
  })
}

export async function contarLiberadas(): Promise<number> {
  return transacao([LOJA_LIB], 'readonly', (tx) => pedido(tx.objectStore(LOJA_LIB).count()))
}

// ---------- lançamentos excluídos ----------

export interface LancamentoExcluido {
  seq: string
  quando: string
  motivo?: string
}

export async function todasExcluidas(): Promise<LancamentoExcluido[]> {
  return transacao([LOJA_EXC], 'readonly', (tx) =>
    pedido(tx.objectStore(LOJA_EXC).getAll() as IDBRequest<LancamentoExcluido[]>),
  )
}

export async function gravarExcluido(seq: string, motivo?: string): Promise<void> {
  await transacao([LOJA_EXC], 'readwrite', (tx) => {
    tx.objectStore(LOJA_EXC).put({ seq, quando: new Date().toISOString(), motivo })
  })
}

export async function restaurarExcluido(seq: string): Promise<void> {
  await transacao([LOJA_EXC], 'readwrite', (tx) => {
    tx.objectStore(LOJA_EXC).delete(seq)
  })
}

export async function limparBanco(): Promise<void> {
  await transacao(
    [LOJA_LANC, LOJA_HIST, LOJA_META, LOJA_DEC, LOJA_LIB, LOJA_EXC],
    'readwrite',
    (tx) => {
      tx.objectStore(LOJA_LANC).clear()
      tx.objectStore(LOJA_HIST).clear()
      tx.objectStore(LOJA_META).clear()
      tx.objectStore(LOJA_DEC).clear()
      tx.objectStore(LOJA_LIB).clear()
      tx.objectStore(LOJA_EXC).clear()
    },
  )
}
