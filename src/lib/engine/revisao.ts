// REVISÃO DOS DADOS — o sinal que faz TODO o sistema recalcular
//
// PEDIDO
//   "toda vez que o sistema atualizar: 1) faça uma cópia automaticamente; 2) atualize
//    após a importação todos os registros, sistemas, relatórios, para que tudo que foi
//    atualizado seja demonstrado e visualizado em todo o sistema."
//
// O PROBLEMA QUE ISTO RESOLVE
//   Ele atualizou a planilha com os lançamentos do mês 10 e os saldos não apareceram
//   no Dashboard. Não era falta de dado: era CACHE. Cada tela guarda o resultado do
//   cálculo para não reprocessar 21 mil linhas a cada tecla. O cache guardava pela
//   contagem de decisões — e uma importação que não muda essa contagem devolvia o
//   resultado velho, com o mês 10 de fora.
//
// COMO FUNCIONA
//   • Toda importação ou gravação importante chama marcarRevisao(), que grava um
//     número novo em localStorage e no meta do banco.
//   • Os cálculos (Dashboard, Balancete, DRE, Razão) usam esse número como parte da
//     chave do cache. Número novo = cache novo = recálculo.
//   • useRevisao() é um hook que observa mudanças (inclusive de outra aba) e força a
//     tela a recalcular sozinha, sem botão de "atualizar".
import { useEffect, useState } from 'react'
import { gravarMeta, lerMeta } from './db'

const CHAVE_LOCAL = 'movimento-revisao'
const CHAVE_META = 'revisao'

// Lido no carregamento do módulo: quem calcula cache usa este valor.
let revisaoAtual = (() => {
  try {
    return Number(localStorage.getItem(CHAVE_LOCAL) ?? '0') || 0
  } catch {
    return 0
  }
})()

export function revisao(): number {
  return revisaoAtual
}

// Marca que os dados mudaram. Devolve o novo número.
export async function marcarRevisao(): Promise<number> {
  revisaoAtual = Date.now()
  try {
    localStorage.setItem(CHAVE_LOCAL, String(revisaoAtual))
  } catch {
    /* ignora */
  }
  try {
    await gravarMeta(CHAVE_META, revisaoAtual)
  } catch {
    /* ignora: o localStorage já garante o recálculo nesta aba */
  }
  // Avisa as outras abas pelo evento nativo de storage e as desta aba pelo custom.
  window.dispatchEvent(new CustomEvent('revisao-mudou', { detail: revisaoAtual }))
  return revisaoAtual
}

// Hook: devolve o número da revisão e atualiza quando ela muda.
export function useRevisao(): number {
  const [n, setN] = useState(revisaoAtual)

  useEffect(() => {
    // Mudança na MESMA aba.
    const aoMudar = (e: Event) => {
      const v = (e as CustomEvent<number>).detail
      if (typeof v === 'number') setN(v)
    }
    // Mudança em OUTRA aba (o evento storage só dispara entre abas).
    const aoStorage = (e: StorageEvent) => {
      if (e.key !== CHAVE_LOCAL) return
      const v = Number(e.newValue ?? '0') || 0
      revisaoAtual = v
      setN(v)
    }
    window.addEventListener('revisao-mudou', aoMudar)
    window.addEventListener('storage', aoStorage)

    // Sondagem leve: uma importação pode acontecer na tela ao lado.
    const t = window.setInterval(() => {
      try {
        const v = Number(localStorage.getItem(CHAVE_LOCAL) ?? '0') || 0
        if (v !== revisaoAtual) {
          revisaoAtual = v
          setN(v)
        }
      } catch {
        /* ignora */
      }
    }, 3000)

    return () => {
      window.removeEventListener('revisao-mudou', aoMudar)
      window.removeEventListener('storage', aoStorage)
      window.clearInterval(t)
    }
  }, [])

  return n
}

// Lê do banco a revisão gravada (usado na abertura, para pegar o que outra sessão fez).
export async function sincronizarRevisao(): Promise<number> {
  try {
    const doBanco = await lerMeta<number>(CHAVE_META)
    const local = Number(localStorage.getItem(CHAVE_LOCAL) ?? '0') || 0
    const n = Math.max(Number(doBanco ?? 0) || 0, local)
    if (n !== revisaoAtual) {
      revisaoAtual = n
      try {
        localStorage.setItem(CHAVE_LOCAL, String(n))
      } catch {
        /* ignora */
      }
    }
    return n
  } catch {
    return revisaoAtual
  }
}
