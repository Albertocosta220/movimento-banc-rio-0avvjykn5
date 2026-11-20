// Backup automático das decisões.
//
// O problema que isto resolve: as gravações vivem no IndexedDB do navegador. Limpar
// os dados do site, trocar de computador ou usar outro navegador apaga tudo — e
// reimportar a planilha não traz de volta o que o Alberto decidiu.
//
// Estratégia:
//  - a cada gravação (decisão ou linha liberada), um snapshot vai para o
//    localStorage sob a chave `movimento-backup`, no máximo a cada 3 segundos;
//  - a importação de uma planilha faz um backup completo antes de começar;
//  - o arquivo pode ser baixado e reimportado à mão (leva para outro micro).
import {
  todasDecisoes,
  todasLiberadas,
  gravarDecisao,
  gravarDecisoes,
  gravarLiberada,
  type DecisaoGravada,
  type LinhaLiberada,
} from './db'

const CHAVE = 'movimento-backup'
const INTERVALO_MS = 3000

export interface Backup {
  versao: 1
  quando: string
  arquivo: string
  decisoes: DecisaoGravada[]
  liberadas: LinhaLiberada[]
}

let ultimo = 0
let pendente = false

export function lerBackup(): Backup | null {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (!bruto) return null
    const b = JSON.parse(bruto) as Backup
    if (!b || b.versao !== 1 || !Array.isArray(b.decisoes)) return null
    return b
  } catch {
    return null
  }
}

export function infoBackup(): { quando: string; decisoes: number; liberadas: number } | null {
  const b = lerBackup()
  if (!b) return null
  return {
    quando: b.quando,
    decisoes: b.decisoes.length,
    liberadas: b.liberadas.length,
  }
}

// Grava o snapshot no localStorage. No máximo a cada INTERVALO_MS, para não
// escrever a cada tecla.
export async function salvarBackup(arquivo: string, forcar = false): Promise<Backup | null> {
  const agora = Date.now()
  if (!forcar && agora - ultimo < INTERVALO_MS) {
    pendente = true
    return null
  }
  ultimo = agora
  pendente = false

  const b: Backup = {
    versao: 1,
    quando: new Date().toISOString(),
    arquivo,
    decisoes: await todasDecisoes(),
    liberadas: await todasLiberadas(),
  }
  try {
    localStorage.setItem(CHAVE, JSON.stringify(b))
    return b
  } catch {
    // Cota estourada (muitas decisões): não é motivo para quebrar a tela.
    return null
  }
}

export function limparBackup(): void {
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    /* ignora */
  }
}

// Lê um backup vindo de arquivo .json (para restaurar em outro computador).
export function lerBackupDeTexto(texto: string): Backup | null {
  try {
    const b = JSON.parse(texto) as Backup
    if (!b || b.versao !== 1 || !Array.isArray(b.decisoes) || !Array.isArray(b.liberadas)) {
      return null
    }
    return b
  } catch {
    return null
  }
}

// Arquivo .json para baixar e guardar / levar para outro computador.
export function baixarBackup(arquivo: string, b: Backup): void {
  const nome = `movimento-backup-${arquivo.replace(/\.[^.]+$/, '')}-${b.quando.slice(0, 10)}.json`
  const blob = new Blob([JSON.stringify(b, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

// Restaura um backup: grava tudo de volta no IndexedDB.
export async function restaurarBackup(b: Backup): Promise<{ decisoes: number; liberadas: number }> {
  if (b.decisoes.length > 0) await gravarDecisoes(b.decisoes)
  for (const l of b.liberadas) await gravarLiberada(l.seq)
  return { decisoes: b.decisoes.length, liberadas: b.liberadas.length }
}

// Reconstrói o backup do localStorage dentro do IndexedDB (caso o banco tenha sido
// limpo mas o snapshot tenha sobrevivido). Devolve o que restaurou, se restaurou.
export async function recuperarDoBackupLocal(): Promise<{
  decisoes: number
  liberadas: number
} | null> {
  const b = lerBackup()
  if (!b) return null
  if (b.decisoes.length === 0 && b.liberadas.length === 0) return null

  const atuais = await todasDecisoes()
  const liberadasAtuais = await todasLiberadas()
  if (atuais.length >= b.decisoes.length && liberadasAtuais.length >= b.liberadas.length)
    return null

  return restaurarBackup(b)
}
