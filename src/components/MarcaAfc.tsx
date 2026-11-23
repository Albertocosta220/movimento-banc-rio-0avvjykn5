// ============================================================================
// MARCA — AFC Flow Soluções Digitais
// ============================================================================
//
// Pedido do Alberto (23/11): "colocar marca registrada por AFC Flow Soluções Digitais
// no sistema".
//
// ONDE APARECE (e por quê em cada lugar)
//   • RODAPÉ DO MENU   → fica visível enquanto ele trabalha, sem disputar espaço com a
//                        navegação. É o lugar discreto e permanente.
//   • TELA DE LOGIN    → é a porta de entrada; é onde a marca pertence de direito.
//   • PÉ DE PÁGINA DA IMPRESSÃO → todo relatório que sai em PDF leva a marca. É o que
//                        passa de mão em mão, e é o que dá crédito ao sistema.
//
// O TEXTO VAI SEMPRE INTEIRO. Nada de "AFC" sozinho nem truncamento com "…": o pedido
// foi a marca registrada, e meia marca não é marca. Por isso ele quebra em duas linhas
// quando o espaço é estreito (`leading-tight` + `whitespace-normal`).
interface Props {
  /** 'menu' = rodapé do menu lateral (fundo escuro). 'claro' = fundo branco. */
  variante?: 'menu' | 'claro'
  /** Compacto esconde o "Soluções Digitais" — usado só onde o espaço é mínimo. */
  compacto?: boolean
}

export default function MarcaAfc({ variante = 'claro', compacto = false }: Props) {
  const escuro = variante === 'menu'

  return (
    <div
      className={`marca-afc flex items-center gap-1.5 ${
        escuro ? 'text-slate-400' : 'text-slate-600'
      }`}
      title="AFC Flow Soluções Digitais"
    >
      {/* Símbolo: monograma AFC num losango, desenhado em CSS/SVG para não depender de
          arquivo de imagem (funciona na impressão e não quebra se o arquivo faltar). */}
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none">
        <path
          d="M12 1.8 22.2 12 12 22.2 1.8 12 12 1.8Z"
          stroke={escuro ? '#93c5fd' : '#1d4ed8'}
          strokeWidth="1.4"
          fill={escuro ? 'rgba(37,99,235,0.18)' : 'rgba(29,78,216,0.08)'}
        />
        <text
          x="12"
          y="15.6"
          textAnchor="middle"
          fontSize="7.4"
          fontWeight="700"
          fill={escuro ? '#bfdbfe' : '#1d4ed8'}
          fontFamily="Inter, system-ui, sans-serif"
        >
          AFC
        </text>
      </svg>

      <span className="min-w-0 leading-tight">
        <span
          className={`block whitespace-normal break-words text-[9px] font-semibold uppercase tracking-wide ${
            escuro ? 'text-slate-300' : 'text-slate-800'
          }`}
        >
          AFC Flow
        </span>
        {!compacto && (
          <span
            className={`block whitespace-normal break-words text-[8px] ${
              escuro ? 'text-slate-500' : 'text-slate-600'
            }`}
          >
            Soluções Digitais
          </span>
        )}
      </span>
    </div>
  )
}
