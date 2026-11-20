// Rede de segurança: se uma tela quebrar, mostra o erro em vez de ficar em branco.
// O Alberto viu uma página branca no /historico — sem isto, qualquer exceção em
// qualquer componente apaga a tela inteira sem dizer o motivo.
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { AlertTriangle } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  erro: Error | null
}

export default class Erro extends Component<Props, State> {
  state: State = { erro: null }

  static getDerivedStateFromError(erro: Error): State {
    return { erro }
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    console.error('Tela quebrou:', erro, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.erro) return this.props.children
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-lg border border-red-200 bg-red-50 p-6">
          <p className="flex items-center gap-2 text-lg font-semibold text-red-900">
            <AlertTriangle className="h-5 w-5" /> Esta tela não pôde ser exibida
          </p>
          <p className="mt-2 text-sm text-red-800">
            O restante do sistema continua funcionando. Recarregue para tentar de novo.
          </p>
          <pre className="mt-3 max-h-40 overflow-auto rounded bg-white/70 p-2 text-xs text-red-900">
            {this.state.erro.message}
          </pre>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => window.location.reload()}>Recarregar</Button>
            <Button
              variant="outline"
              onClick={() => {
                window.location.href = '/'
              }}
            >
              Ir para o início
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
