// ============================================================================
// TELA DE LOGIN
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11): "meus dados fica no computador e sim quero sim login".
//
// Por que o login entra junto com a mudança para o servidor, e não depois: até agora o
// dado vivia no navegador dele, e o pior que acontecia era perder a própria base. Com o
// estado no servidor, o link passa a dar acesso ao movimento das três empresas — sem
// senha, qualquer pessoa com o endereço abriria os R$ 2 bilhões de lançamentos.
//
// O QUE ESTA TELA FAZ
//   • Entrar com e-mail e senha.
//   • Criar conta na primeira vez (o cadastro é público na coleção `users`, que é o
//     padrão do Skip; depois de criar a conta dele, o certo é fechar o cadastro).
//   • Esqueci a senha — envia o e-mail de redefinição.
//
// O QUE ELA NÃO FAZ
//   Não guarda senha em lugar nenhum do código. A sessão fica no `authStore` do
//   PocketBase (token com validade), e a cada abertura a sessão é revalidada.
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertCircle, KeyRound, LogIn, Mail, UserPlus } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import MarcaAfc from '@/components/MarcaAfc'

type Modo = 'entrar' | 'criar' | 'recuperar'

export default function Login() {
  const navegar = useNavigate()
  const local = useLocation()

  // PARA ONDE IR DEPOIS DE ENTRAR — pedido do Alberto (23/11):
  //   "peça sempre o login e direto movimento... pule esta tela e vá direto no sistema"
  //
  // Ele NÃO quer cair na tela de importar. Cai no Dashboard (visão do sistema), e a
  // importação fica lá como um botão, para quando ele precisar.
  // Se ele tentou abrir uma tela específica (Razão, Pendentes) e o login apareceu no
  // caminho, volta para essa tela — que é o comportamento esperado de um portão.
  // O portão manda `de: '/'` quando o endereço pedido era a raiz — e a raiz é a tela de
  // importar, justo a que ele não quer ver. Então a raiz NÃO conta como destino: nesse
  // caso vai para o Dashboard, que é o sistema de verdade.
  const pedido = (local.state as { de?: string } | null)?.de
  const destino = !pedido || pedido === '/' ? '/dashboard' : pedido

  // Marca a sessão como viva nesta aba: o Portão não pede login de novo ao navegar.
  function marcarSessao(): void {
    try {
      sessionStorage.setItem('movimento-sessao-viva', '1')
    } catch {
      /* ignora */
    }
  }
  const [modo, setModo] = useState<Modo>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')
  const [nome, setNome] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function entrar(): Promise<void> {
    setErro(null)
    if (!email.trim() || !senha) {
      setErro('Preencha o e-mail e a senha.')
      return
    }
    setOcupado(true)
    try {
      await pb.collection('users').authWithPassword(email.trim(), senha)
      marcarSessao()
      // DIRETO NO SISTEMA — não passa pela tela de importar.
      toast.success('Entrou — indo para o sistema')
      navegar(destino, { replace: true })
    } catch {
      setErro('E-mail ou senha não conferem. Confira e tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  async function criar(): Promise<void> {
    setErro(null)
    if (!email.trim() || senha.length < 8) {
      setErro('Informe um e-mail e uma senha de pelo menos 8 caracteres.')
      return
    }
    if (senha !== senha2) {
      setErro('As duas senhas não são iguais.')
      return
    }
    setOcupado(true)
    try {
      await pb.collection('users').create({
        email: email.trim(),
        password: senha,
        passwordConfirm: senha2,
        name: nome.trim() || undefined,
      })
      await pb.collection('users').authWithPassword(email.trim(), senha)
      marcarSessao()
      toast.success(
        'Conta criada. Guarde o e-mail e a senha — é com eles que você entra em qualquer aparelho.',
      )
      navegar(destino, { replace: true })
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      setErro(
        msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('already')
          ? 'Já existe uma conta com este e-mail. Use “Entrar”.'
          : 'Não consegui criar a conta. Verifique o e-mail e tente de novo.',
      )
    } finally {
      setOcupado(false)
    }
  }

  async function recuperar(): Promise<void> {
    setErro(null)
    if (!email.trim()) {
      setErro('Informe o e-mail da conta.')
      return
    }
    setOcupado(true)
    try {
      await pb.collection('users').requestPasswordReset(email.trim())
      toast.success('Se este e-mail tem conta, o link de redefinição chegará nele.')
      setModo('entrar')
    } catch {
      setErro('Não consegui enviar agora. Tente de novo em instantes.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-3 py-8">
      <div className="w-full max-w-[420px]">
        {/* Identidade */}
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-[12px] font-bold text-white">
            MB
          </span>
          <div>
            <p className="text-[15px] font-bold leading-tight text-slate-900">Movimento Bancário</p>
            <p className="text-[11px] text-slate-600">VB · ALENA · ALL — exercício 2026</p>
          </div>
        </div>

        <Card className="border-slate-300 bg-white shadow-sm">
          <CardContent className="py-4">
            <h1 className="text-[15px] font-bold text-slate-900">
              {modo === 'entrar'
                ? 'Entrar na sua conta'
                : modo === 'criar'
                  ? 'Criar a sua conta'
                  : 'Recuperar a senha'}
            </h1>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
              {modo === 'entrar'
                ? 'Seus lançamentos, saldos e ajustes ficam na sua conta — os mesmos em qualquer computador.'
                : modo === 'criar'
                  ? 'A conta é o que guarda o seu trabalho. O e-mail e a senha são a chave.'
                  : 'Enviaremos um link para o e-mail da conta.'}
            </p>

            {erro && (
              <p className="mt-2 flex items-start gap-1.5 rounded border border-rose-300 bg-rose-50 px-2 py-1.5 text-[11px] leading-snug text-rose-800">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{erro}</span>
              </p>
            )}

            <div className="mt-3 space-y-2">
              {modo === 'criar' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-600">Nome</Label>
                  <Input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Como você quer ser chamado"
                    className="h-9 text-[13px]"
                  />
                </div>
              )}

              <div>
                <Label className="text-[10px] uppercase text-slate-600">E-mail</Label>
                <div className="relative">
                  <Mail className="absolute left-2 top-2.5 h-4 w-4 text-slate-500" />
                  <Input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && modo === 'entrar') void entrar()
                    }}
                    placeholder="seu@email.com"
                    className="h-9 pl-8 text-[13px]"
                  />
                </div>
              </div>

              {modo !== 'recuperar' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-600">Senha</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-2 top-2.5 h-4 w-4 text-slate-500" />
                    <Input
                      type="password"
                      autoComplete={modo === 'criar' ? 'new-password' : 'current-password'}
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && modo === 'entrar') void entrar()
                      }}
                      placeholder={modo === 'criar' ? 'mínimo 8 caracteres' : 'sua senha'}
                      className="h-9 pl-8 text-[13px]"
                    />
                  </div>
                </div>
              )}

              {modo === 'criar' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-600">Repita a senha</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={senha2}
                    onChange={(e) => setSenha2(e.target.value)}
                    placeholder="a mesma senha"
                    className="h-9 text-[13px]"
                  />
                </div>
              )}

              <Button
                className="h-9 w-full bg-blue-700 text-[13px] font-semibold text-white hover:bg-blue-800"
                disabled={ocupado}
                onClick={() => {
                  if (modo === 'entrar') void entrar()
                  else if (modo === 'criar') void criar()
                  else void recuperar()
                }}
              >
                {modo === 'entrar' ? (
                  <>
                    <LogIn className="mr-1.5 h-4 w-4" />
                    {ocupado ? 'entrando…' : 'Entrar'}
                  </>
                ) : modo === 'criar' ? (
                  <>
                    <UserPlus className="mr-1.5 h-4 w-4" />
                    {ocupado ? 'criando…' : 'Criar conta e entrar'}
                  </>
                ) : (
                  <>{ocupado ? 'enviando…' : 'Enviar link de redefinição'}</>
                )}
              </Button>

              <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-[11px]">
                {modo !== 'criar' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModo('criar')
                      setErro(null)
                    }}
                    className="font-semibold text-blue-800 hover:underline"
                  >
                    Criar uma conta
                  </button>
                )}
                {modo !== 'entrar' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModo('entrar')
                      setErro(null)
                    }}
                    className="font-semibold text-blue-800 hover:underline"
                  >
                    Já tenho conta
                  </button>
                )}
                {modo === 'entrar' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModo('recuperar')
                      setErro(null)
                    }}
                    className="text-slate-600 hover:underline"
                  >
                    Esqueci a senha
                  </button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="mt-3 flex flex-col items-center gap-1 border-t border-slate-300 pt-2">
          <MarcaAfc variante="claro" />
          <p className="text-center text-[7.5px] leading-tight text-slate-500">
            Marca registrada · todos os direitos reservados
          </p>
        </div>

        <p className="mt-2 text-center text-[10px] leading-snug text-slate-600">
          A planilha é lida no seu navegador. O que vai para a sua conta é o resultado do tratamento
          — os lançamentos já interpretados, os saldos e os ajustes.
        </p>
      </div>
    </div>
  )
}
