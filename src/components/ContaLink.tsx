// CONTAS CLICÁVEIS → RAZÃO, COM PERGUNTA DE PERÍODO
//
// Pedido: "quero que todas as contas reduzidas do Balanço, Balanço Patrimonial, DRE,
// Razão, que as contas reduzidas quando clicadas abra o razão das contas
// selecionadas e peça ao clicar o período, e exiba sempre em pdf formatado".
//
// COMO FUNCIONA
//   • A reduzida é um botão-link. O clique NÃO navega direto: abre o modal de período
//     (de/até, já no exercício inteiro) e só depois vai para o Razão.
//   • MÚLTIPLAS CONTAS: as selecionadas vão se acumulando. O alberto marca a
//     reduzida de uma, depois de outra, e abre todas juntas no mesmo período — é o
//     "razão das contas selecionadas" que ele pediu. O contador fica visível.
//   • Conta sintética (.00000) não abre razão: ela não recebe lançamento, é a soma das
//     filhas. Aparece como texto, sem prometer o que não existe.
//
// O estado da seleção é global (um pequeno store, sem dependência), porque os botões
// estão espalhados em telas diferentes e precisam compartilhar a mesma lista.
import { useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import PeriodoRazao, { type PedidoRazao } from '@/components/PeriodoRazao'

// ---------- store mínimo da seleção ----------

type Ouvinte = () => void

const selecionadas = new Set<number>()
const ouvintes = new Set<Ouvinte>()

function avisar(): void {
  for (const f of ouvintes) f()
}

export function alternarSelecao(conta: number): void {
  if (selecionadas.has(conta)) selecionadas.delete(conta)
  else selecionadas.add(conta)
  avisar()
}

export function limparSelecao(): void {
  selecionadas.clear()
  avisar()
}

export function listarSelecionadas(): number[] {
  return [...selecionadas].sort((a, b) => a - b)
}

// Nome começa com "use" porque é um hook do React — o linter exige esse prefixo.
function useSelecao(): number[] {
  const [lista, setLista] = useState<number[]>(() => listarSelecionadas())
  useEffect(() => {
    const ouvir = () => setLista(listarSelecionadas())
    ouvintes.add(ouvir)
    ouvir()
    return () => {
      ouvintes.delete(ouvir)
    }
  }, [])
  return lista
}

// ---------- store do modal ----------

let pedidoAtual: PedidoRazao | null = null
const ouvintesModal = new Set<Ouvinte>()

export function abrirRazao(contas: number | number[], descricao?: string): void {
  const lista = Array.isArray(contas) ? contas : [contas]
  pedidoAtual = { contas: lista, descricao }
  for (const f of ouvintesModal) f()
}

function useModal(): PedidoRazao | null {
  const [p, setP] = useState<PedidoRazao | null>(pedidoAtual)
  useEffect(() => {
    const ouvir = () => setP(pedidoAtual)
    ouvintesModal.add(ouvir)
    return () => {
      ouvintesModal.delete(ouvir)
    }
  }, [])
  return p
}

// ---------- o modal, montado uma vez por tela ----------

export function PeriodoRazaoHost() {
  const pedido = useModal()
  return (
    <PeriodoRazao
      pedido={pedido}
      aoFechar={() => {
        pedidoAtual = null
        for (const f of ouvintesModal) f()
      }}
    />
  )
}

// ---------- barra de seleção ----------

export function BarraSelecao() {
  const lista = useSelecao()
  if (lista.length === 0) return null

  return (
    <div className="no-print sticky bottom-2 z-30 mx-auto mb-2 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-full border border-slate-300 bg-white/95 px-3 py-1.5 shadow-lg backdrop-blur">
      <span className="text-[10.5px] text-slate-600">
        <strong className="text-slate-900">{lista.length}</strong>{' '}
        {lista.length === 1 ? 'conta selecionada' : 'contas selecionadas'}:
        <span className="ml-1 font-mono text-[10px] text-slate-700">{lista.join(', ')}</span>
      </span>
      <button
        type="button"
        onClick={() => abrirRazao(lista)}
        className="rounded-full bg-slate-800 px-2.5 py-1 text-[10.5px] font-semibold text-white transition hover:bg-slate-900"
      >
        Abrir razão
      </button>
      <button
        type="button"
        onClick={limparSelecao}
        className="flex items-center gap-0.5 rounded-full border border-slate-300 px-2 py-1 text-[10px] text-slate-600 transition hover:bg-slate-100"
      >
        <X className="h-2.5 w-2.5" /> Limpar
      </button>
    </div>
  )
}

// ---------- o link da reduzida ----------

interface Props {
  reduzida: number | null | undefined
  children?: React.ReactNode
  sintetica?: boolean
  className?: string
  title?: string
  // Descrição da conta, para o modal mostrar de qual conta se trata.
  descricao?: string
}

export default function ContaLink({
  reduzida,
  children,
  sintetica = false,
  className = '',
  title,
  descricao,
}: Props) {
  const lista = usarSelecao()
  const texto = children ?? (reduzida === null || reduzida === undefined ? '—' : reduzida)

  // Sintética não recebe lançamento: não abre razão.
  if (reduzida === null || reduzida === undefined || !Number.isFinite(reduzida) || sintetica) {
    return <span className={className}>{texto}</span>
  }

  const n = Number(reduzida)
  const marcada = lista.includes(n)

  return (
    <button
      type="button"
      onClick={(e) => {
        // Clique normal abre o razão da conta; com Shift acumula a conta na seleção.
        if (e.shiftKey) {
          alternarSelecao(n)
          return
        }
        abrirRazao(n, descricao)
      }}
      title={
        title ??
        `Abrir o razão da conta ${n} — Shift+clique acumula várias contas para abrir juntas`
      }
      className={`inline-flex items-center gap-0.5 rounded px-0.5 underline-offset-2 transition hover:bg-sky-50 hover:text-sky-700 hover:underline ${
        marcada ? 'bg-sky-100 font-bold text-sky-800' : ''
      } ${className}`}
    >
      {marcada && <Plus className="h-2.5 w-2.5 rotate-45 text-sky-700" />}
      {texto}
    </button>
  )
}
