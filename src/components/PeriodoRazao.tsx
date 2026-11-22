// PEDIR O PERÍODO AO ABRIR O RAZÃO
//
// Pedido: "quero que todas as contas reduzidas do Balanço, DRE, Razão... quando
// clicadas abra o razão das contas selecionadas e peça ao clicar o período, e exiba
// sempre em PDF formatado".
//
// Então: o clique na reduzida NÃO navega direto. Ele abre este modal, que pergunta
// DE e ATÉ (já preenchido com o exercício inteiro, que é o uso normal), e só depois
// leva ao Razão — já com o período escolhido e já pedindo a impressão.
//
// Por que perguntar antes: o período muda completamente o saldo. Abrir direto no
// exercício inteiro quando ele queria um mês daria um número errado na mão dele.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarRange, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export const EXERCICIO = 2026

export interface PedidoRazao {
  contas: number[]
  // Nome da conta, para o título do modal.
  descricao?: string
}

interface Props {
  pedido: PedidoRazao | null
  aoFechar: () => void
}

// Atalhos de período: os quatro que ele mais usa.
const ATALHOS: Array<{ rotulo: string; de: string; ate: string }> = [
  { rotulo: 'Exercício inteiro', de: `${EXERCICIO}-01-01`, ate: `${EXERCICIO}-12-31` },
  { rotulo: '1º semestre', de: `${EXERCICIO}-01-01`, ate: `${EXERCICIO}-06-30` },
  { rotulo: '2º semestre', de: `${EXERCICIO}-07-01`, ate: `${EXERCICIO}-12-31` },
  { rotulo: '1º trimestre', de: `${EXERCICIO}-01-01`, ate: `${EXERCICIO}-03-31` },
]

export default function PeriodoRazao({ pedido, aoFechar }: Props) {
  const navegar = useNavigate()
  const [de, setDe] = useState(`${EXERCICIO}-01-01`)
  const [ate, setAte] = useState(`${EXERCICIO}-12-31`)
  const [imprimir, setImprimir] = useState(true)

  // A cada abertura, volta ao exercício inteiro: é o mais comum.
  useEffect(() => {
    if (!pedido) return
    setDe(`${EXERCICIO}-01-01`)
    setAte(`${EXERCICIO}-12-31`)
    setImprimir(true)
  }, [pedido])

  // Esc fecha, como se espera de um diálogo.
  useEffect(() => {
    if (!pedido) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [pedido, aoFechar])

  if (!pedido) return null

  function abrir(): void {
    const q = new URLSearchParams()
    q.set('conta', pedido!.contas.join(','))
    q.set('de', de)
    q.set('ate', ate)
    // pdf=1 faz o Razão abrir a impressão sozinho quando o relatório estiver pronto.
    if (imprimir) q.set('pdf', '1')
    aoFechar()
    navegar(`/razao?${q.toString()}`)
  }

  const varias = pedido.contas.length > 1

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onClick={aoFechar}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-[420px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <CalendarRange className="h-4 w-4 text-slate-500" />
          <h2 className="text-[13px] font-bold text-slate-800">Período do Razão</h2>
        </header>

        <div className="space-y-3 p-3">
          {/* Quais contas vão abrir */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
              {varias ? `${pedido.contas.length} contas selecionadas` : 'Conta selecionada'}
            </p>
            <p className="mt-0.5 font-mono text-[12px] font-semibold text-slate-800">
              {pedido.contas.join(', ')}
            </p>
            {pedido.descricao && (
              <p className="truncate text-[10px] text-slate-600" title={pedido.descricao}>
                {pedido.descricao}
              </p>
            )}
          </div>

          {/* Datas */}
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label className="text-[10px] uppercase text-slate-500">De</Label>
              <Input
                type="date"
                value={de}
                onChange={(e) => setDe(e.target.value)}
                className="h-8 text-[12px]"
              />
            </div>
            <div className="flex-1">
              <Label className="text-[10px] uppercase text-slate-500">Até</Label>
              <Input
                type="date"
                value={ate}
                onChange={(e) => setAte(e.target.value)}
                className="h-8 text-[12px]"
              />
            </div>
          </div>

          {/* Atalhos */}
          <div className="flex flex-wrap gap-1">
            {ATALHOS.map((a) => {
              const ativo = de === a.de && ate === a.ate
              return (
                <button
                  key={a.rotulo}
                  type="button"
                  onClick={() => {
                    setDe(a.de)
                    setAte(a.ate)
                  }}
                  className={`rounded-full border px-2 py-[3px] text-[10px] transition ${
                    ativo
                      ? 'border-slate-800 bg-slate-800 font-semibold text-white'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {a.rotulo}
                </button>
              )
            })}
          </div>

          {/* Abrir já imprimindo */}
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={imprimir}
              onChange={(e) => setImprimir(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5"
            />
            <span className="text-[10.5px] leading-snug text-slate-600">
              <strong className="text-slate-800">Abrir a impressão (PDF) em seguida</strong>
              <br />
              O razão abre já formatado para papel: A4 horizontal, cabeçalho com o logo, colunas
              travadas e resumo no fim.
            </span>
          </label>

          {de && ate && de > ate && (
            <p className="rounded bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
              A data inicial é posterior à final. Corrija antes de abrir.
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            className="h-7 text-[11px]"
            onClick={abrir}
            disabled={!de || !ate || de > ate}
          >
            <Printer className="mr-1 h-3 w-3" />
            Abrir o razão
          </Button>
        </footer>
      </div>
    </div>
  )
}
