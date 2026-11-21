// BOTÃO DE PDF com escolha de orientação — Vertical ou Horizontal.
//
// Correção principal: a escolha agora tem efeito IMEDIATO e REAL.
//   • antes, havia uma regra @page fixa no CSS que vencia a escolha → os dois botões
//     davam no mesmo resultado (o "não está funcionando" que o Alberto apontou);
//   • agora o componente aplica a regra @page no clique, avisa todas as telas abertas
//     (via observarOrientacao) e o botão reflete o estado atual.
//
// A orientação escolhida também vale para um Ctrl+P direto no navegador, não só para
// o botão PDF — porque a regra é aplicada na abertura da tela.
import { useEffect, useState } from 'react'
import { FileDown } from 'lucide-react'
import {
  lerOrientacao,
  gravarOrientacao,
  aplicarPagina,
  observarOrientacao,
  imprimirRelatorio,
  sincronizarOrientacao,
  type Orientacao,
} from '@/lib/imprimir'

interface Props {
  // Nome do arquivo do PDF (sem extensão). Também vira o título impresso.
  titulo: string
  // Orientação inicial; sem ela, vale a última usada (padrão horizontal).
  orientacao?: Orientacao
}

export default function BotaoPdf({ titulo, orientacao }: Props) {
  const [o, setO] = useState<Orientacao>(orientacao ?? lerOrientacao())

  // Ao abrir a tela: aplica a orientação guardada, para o Ctrl+P do navegador sair
  // no formato certo mesmo sem clicar no botão PDF.
  useEffect(() => {
    const atual = sincronizarOrientacao()
    setO(orientacao ?? atual)
    if (orientacao) aplicarPagina(orientacao)
  }, [orientacao])

  // Se outra tela (ou aba) mudar a orientação, este botão acompanha.
  useEffect(() => {
    return observarOrientacao((nova) => setO(nova))
  }, [])

  function trocar(nova: Orientacao): void {
    setO(nova)
    gravarOrientacao(nova)
    // Aplica na hora: é o que faz o botão ter efeito de verdade.
    aplicarPagina(nova)
  }

  return (
    <span className="no-print flex items-center gap-1">
      <span className="flex overflow-hidden rounded border border-slate-300">
        <button
          type="button"
          onClick={() => trocar('retrato')}
          aria-pressed={o === 'retrato'}
          className={`px-1.5 py-0.5 text-[10px] transition ${
            o === 'retrato'
              ? 'bg-slate-800 font-semibold text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
          title="Vertical (retrato) — A4 em pé"
        >
          Vertical
        </button>
        <button
          type="button"
          onClick={() => trocar('paisagem')}
          aria-pressed={o === 'paisagem'}
          className={`border-l border-slate-300 px-1.5 py-0.5 text-[10px] transition ${
            o === 'paisagem'
              ? 'bg-slate-800 font-semibold text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
          title="Horizontal (paisagem) — A4 deitado, para muitas colunas"
        >
          Horizontal
        </button>
      </span>

      <button
        type="button"
        onClick={() => imprimirRelatorio(titulo, o)}
        className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100"
        title={`Abrir a impressão em A4 ${o === 'paisagem' ? 'horizontal' : 'vertical'} — escolha "Salvar como PDF" no destino`}
      >
        <FileDown className="h-3 w-3" /> PDF
        <span className="text-[8.5px] text-slate-400">{o === 'paisagem' ? 'A4 ↔' : 'A4 ↕'}</span>
      </button>
    </span>
  )
}
