// ============================================================================
// PORTÃO — nada abre sem sessão válida
// ============================================================================
//
// PEDIDO: "sim quero sim login". E o motivo é concreto: com o estado no servidor, o
// link passa a dar acesso ao movimento das três empresas. Sem portão, qualquer um com
// o endereço abriria tudo.
//
// COMO FUNCIONA
//   `authStore.isValid` = existe token E ele não venceu (o PocketBase decodifica o
//   `exp`). É a checagem correta — e não `!!user`, porque o `record` sobrevive ao
//   vencimento do token: usar `!!user` deixaria passar uma sessão expirada e a primeira
//   consulta ao servidor falharia com 401, deixando a tela em branco sem explicação.
//
// AO ABRIR O SISTEMA
//   Se há token, chama `authRefresh()` para confirmar com o servidor que a sessão ainda
//   vale (a conta pode ter sido removida, a senha trocada). Se o servidor recusar,
//   limpa e manda para o login — em vez de mostrar uma tela que não carrega.
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'

// SESSÃO SÓ NESTA ABERTURA — pedido do Alberto (23/11):
//   "quero que sempre peça para login, e que pule esta tela e vá direto no sistema"
//
// Ele quer o login como porta de entrada TODA vez. O PocketBase guarda o token no
// localStorage, que sobrevive a fechar e abrir o navegador — então sem isto ele entrava
// direto e nunca via a tela de entrar.
//
// A marca `sessao-viva` fica em sessionStorage: existe enquanto a aba está aberta e
// desaparece quando ela fecha. Então:
//   • primeira abertura do dia (ou aba nova) → pede login;
//   • recarregar a página no meio do trabalho → NÃO pede de novo (sessionStorage
//     sobrevive ao F5), para não perder o fio da meada.
// Se ele quiser sair, o botão Sair do menu limpa tudo.
const MARCA_SESSAO = 'movimento-sessao-viva'

function garantirsessaoNova(): void {
  try {
    const viva = sessionStorage.getItem(MARCA_SESSAO)
    if (viva === '1') return // já entrou nesta aba: respeita a sessão
    // Aba nova: derruba o token antigo para exigir o login.
    if (pb.authStore.isValid || pb.authStore.token) pb.authStore.clear()
    sessionStorage.setItem(MARCA_SESSAO, '1')
  } catch {
    /* sem sessionStorage, segue o comportamento padrão */
  }
}

export default function Portao({ children }: { children: ReactNode }) {
  const local = useLocation()
  // Roda uma vez, antes da primeira checagem de sessão.
  const [estado, setEstado] = useState<'checando' | 'dentro' | 'fora'>(() => {
    garantirsessaoNova()
    return pb.authStore.isValid ? 'checando' : 'fora'
  })

  useEffect(() => {
    let vivo = true
    if (!pb.authStore.isValid) {
      setEstado('fora')
      return
    }
    // Confirma a sessão com o servidor. Só então libera.
    pb.collection('users')
      .authRefresh()
      .then(() => {
        if (vivo) setEstado('dentro')
      })
      .catch(() => {
        try {
          pb.authStore.clear()
        } catch {
          /* ignora */
        }
        if (vivo) setEstado('fora')
      })
    return () => {
      vivo = false
    }
  }, [])

  if (estado === 'checando') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-[13px] text-slate-700">Verificando a sua sessão…</p>
      </div>
    )
  }

  if (estado === 'fora') {
    // Guarda para onde ele queria ir, e volta para lá depois do login.
    return <Navigate to="/login" replace state={{ de: local.pathname }} />
  }

  return <>{children}</>
}
