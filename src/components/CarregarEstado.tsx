// ============================================================================
// CARREGAR A BASE EM QUALQUER TELA — sem passar pela tela de importar
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "quero que sempre peça para login, e que pule esta tela e vá direto no sistema, e se
//    precisar importar nós clicamos em importar, mas pule sempre esta tela"
//
// O PROBLEMA QUE ISTO RESOLVE
//   1. O carregamento morava dentro da tela de Importar. Quem ia direto para Pendentes,
//      Razão ou Exportar via "a planilha não está carregada" — com tudo gravado. A tela
//      de importar virava pedágio por acidente.
//   2. Mesmo com o carregamento aqui, RECARREGAR a página perdia a base: o estado vive na
//      memória da aba. Verificado na produção — abri a exportação e estava vazia.
//
// AS DUAS FONTES, EM ORDEM
//   • SERVIDOR  → o retrato gravado na conta (sincroniza entre aparelhos);
//   • LOCAL     → o snapshot do IndexedDB deste computador, o mesmo que o botão "Abrir o
//                 último banco" usa. É o que salva o dia quando o servidor não tem nada,
//                 ou quando a sincronização falhou (que é o caso hoje).
//
// Só depois das duas a tela mostra "sem base" — e aí sim ele importa, quando quiser.
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import {
  useApp,
  definirEstado,
  lerEstadoRemoto,
  temLogin,
  lerSnapshot,
  processar,
  carregarDecisoes,
  carregarLiberadas,
} from '@/lib/engine'

const MARCA = 'movimento-estado-carregado'

export default function CarregarEstado() {
  const { estado } = useApp()
  const tentou = useRef(false)

  useEffect(() => {
    if (tentou.current) return
    if (estado) return

    tentou.current = true
    void (async () => {
      // ---------- 1. SERVIDOR (a conta do usuário) ----------
      if (temLogin()) {
        try {
          const remoto = await lerEstadoRemoto(2026)
          if (remoto && remoto.estado) {
            definirEstado(remoto.estado)
            try {
              sessionStorage.setItem(MARCA, '1')
            } catch {
              /* ignora */
            }
            toast.success(
              `Base da sua conta · ${remoto.total_linhas.toLocaleString('pt-BR')} lançamentos${
                remoto.apelido ? ` de ${remoto.apelido}` : ''
              }`,
              { duration: 4500 },
            )
            return
          }
        } catch {
          // Servidor fora do ar ou sem permissão: tenta o local.
        }
      }

      // ---------- 2. LOCAL (este computador) ----------
      //
      // Mesma reconstrução que o botão "Abrir o último banco" faz: snapshot + rotinas +
      // decisões. Sem isto, recarregar a página apagava a base da tela — foi o que
      // aconteceu no teste da exportação.
      try {
        const snap = await lerSnapshot()
        if (snap && snap.bd.length > 0) {
          const rotinas = processar(snap.bd, snap.cliFor)
          const novoEstado = {
            nomeArquivo: snap.nomeArquivo,
            bd: snap.bd,
            cliFor: snap.cliFor,
            planoContas: snap.planoContas,
            resultado: rotinas,
            executadoEm: snap.executadoEm,
            ignoradosTeste: snap.ignoradosTeste,
            apelido: snap.apelido,
            ignoradosOutraEmpresa: snap.ignoradosOutraEmpresa,
          }
          definirEstado(novoEstado)
          // Recupera as decisões presas pela chave natural (seq).
          await carregarDecisoes(novoEstado)
          await carregarLiberadas(novoEstado)
          try {
            sessionStorage.setItem(MARCA, '1')
          } catch {
            /* ignora */
          }
          toast.success(
            `Base deste computador · ${snap.bd.length.toLocaleString('pt-BR')} lançamentos`,
            { duration: 4500 },
          )
        }
      } catch {
        // Sem snapshot: a tela mostra "importe a planilha" e ele importa quando quiser.
      }
    })()
  }, [estado])

  return null
}
