// CONTA CLICÁVEL → RAZÃO
//
// Pedido do Alberto: "quero que em qualquer conta reduzida do plano de contas e DRE
// ao clicar leve para o razão contábil já filtrado o período 01/01/2026 a 31/12/2026
// e a conta seja a que foi clicada na reduzida, e já vai pro razão consulta e gerar
// o relatório, de forma automática".
//
// O que este componente faz: transforma a REDUZIDA em link. Um clique leva para
//
//   /razao?conta=463&de=2026-01-01&ate=2026-12-31
//
// e a tela do razão monta o relatório sozinha, já filtrada no exercício.
//
// Detalhes que importam:
//   • conta sintética (.00000) NÃO abre razão — ela não recebe lançamento, é a soma
//     das filhas. Nesse caso o texto aparece normal, sem link, para não prometer o
//     que não existe.
//   • o período padrão é 01/01 a 31/12 do EXERCÍCIO; quem chama pode passar outro.
//   • o link preserva o visual da coluna (mesma fonte, mesmo alinhamento) e só ganha
//     sublinhado no hover, para não poluir a tabela.

import { Link } from 'react-router-dom'

export const EXERCICIO_PADRAO = 2026

// Monta o endereço do razão para uma ou várias contas.
export function urlRazao(
  contas: number | number[],
  de = `${EXERCICIO_PADRAO}-01-01`,
  ate = `${EXERCICIO_PADRAO}-12-31`,
): string {
  const lista = Array.isArray(contas) ? contas : [contas]
  const q = new URLSearchParams()
  q.set('conta', lista.join(','))
  q.set('de', de)
  q.set('ate', ate)
  return `/razao?${q.toString()}`
}

interface Props {
  // Reduzida da conta. Quando ausente ou inválida, mostra "—" sem link.
  reduzida: number | null | undefined
  // Texto a exibir; sem ele, mostra a própria reduzida.
  children?: React.ReactNode
  // É conta sintética? Sintética não abre razão.
  sintetica?: boolean
  // Período (ISO). Sem ele, o exercício inteiro.
  de?: string
  ate?: string
  // Classes extras para o caso de a tabela precisar de alinhamento específico.
  className?: string
  title?: string
}

export default function ContaLink({
  reduzida,
  children,
  sintetica = false,
  de,
  ate,
  className = '',
  title,
}: Props) {
  const texto = children ?? (reduzida === null || reduzida === undefined ? '—' : reduzida)

  // Sem reduzida ou conta sintética: só texto, nunca link que não leva a nada.
  if (reduzida === null || reduzida === undefined || !Number.isFinite(reduzida) || sintetica) {
    return <span className={className}>{texto}</span>
  }

  return (
    <Link
      to={urlRazao(Number(reduzida), de, ate)}
      title={title ?? `Abrir o razão da conta ${reduzida} no período`}
      className={`underline-offset-2 hover:text-sky-700 hover:underline ${className}`}
    >
      {texto}
    </Link>
  )
}
