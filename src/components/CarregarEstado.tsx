// ============================================================================
// CARREGAR O ESTADO DA CONTA — em qualquer tela, não só na de importar
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "quero que sempre peça para login, e que pule esta tela e vá direto no sistema, e
//    se precisar importar nós clicamos em importar, mas pule sempre esta tela"
//
// O PROBLEMA QUE ISTO RESOLVE
//   O carregamento do estado da conta estava dentro da tela de Importar (`Index`). Quem
//   entrava e ia direto para Pendentes, Razão ou Exportar encontrava "a planilha não
//   está carregada" — mesmo tendo tudo gravado na conta. A tela de importar virava
//   obrigatória por acidente, e não por necessidade.
//
//   Aqui o carregamento passa a ser do SISTEMA, montado uma vez no Layout: qualquer tela
//   abre com os dados, e a tela de Importar deixa de ser um pedágio.
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useApp, definirEstado, lerEstadoRemoto, temLogin } from '@/lib/engine'

// Marca que já tentamos carregar nesta sessão do navegador. Evita repetir a consulta a
// cada troca de tela. Em sessionStorage: uma aba nova tenta de novo.
const MARCA = 'movimento-estado-carregado'

export default function CarregarEstado() {
  const { estado } = useApp()
  const tentou = useRef(false)

  useEffect(() => {
    if (tentou.current) return
    if (estado) return
    if (!temLogin()) return

    try {
      if (sessionStorage.getItem(MARCA) === '1') return
    } catch {
      /* sem sessionStorage: segue e tenta */
    }

    tentou.current = true
    void (async () => {
      try {
        const remoto = await lerEstadoRemoto(2026)
        if (!remoto || !remoto.estado) {
          // Sem base na conta: não é erro. Ele importa quando quiser.
          try {
            sessionStorage.setItem(MARCA, '1')
          } catch {
            /* ignora */
          }
          return
        }
        definirEstado(remoto.estado)
        try {
          sessionStorage.setItem(MARCA, '1')
        } catch {
          /* ignora */
        }
        toast.success(
          `Base da sua conta carregada · ${remoto.total_linhas.toLocaleString('pt-BR')} lançamentos${
            remoto.apelido ? ` de ${remoto.apelido}` : ''
          }`,
          { duration: 5000 },
        )
      } catch {
        // Servidor fora do ar: segue com o que houver.
      }
    })()
  }, [estado])

  return null
}
