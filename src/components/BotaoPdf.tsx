// BOTÃO DE PDF com escolha de orientação.
//
// Um único controle por tela: escolhe Vertical (retrato) ou Horizontal (paisagem) e
// manda imprimir/salvar em PDF. Fica fora da impressão (classe no-print), então o
// papel sai sem tarja nenhuma de interface.
import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { lerOrientacao, gravarOrientacao, imprimirRelatorio, type Orientacao } from '@/lib/imprimir'

interface Props {
  // Nome do arquivo do PDF (sem extensão). Também vira o título impresso.
  titulo: string
  // Orientação inicial; sem ela, vale a última usada.
  orientacao?: Orientacao
}

export default function BotaoPdf({ titulo, orientacao }: Props) {
  const [o, setO] = useState<Orientacao>(orientacao ?? lerOrientacao())

  function trocar(nova: Orientacao): void {
    setO(nova)
    gravarOrientacao(nova)
  }

  return (
    <span className="no-print flex items-center gap-1">
      <span className="flex overflow-hidden rounded border border-slate-300">
        <button
          type="button"
          onClick={() => trocar('retrato')}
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
          className={`px-1.5 py-0.5 text-[10px] transition ${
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
        title="Abrir a impressão — escolha 'Salvar como PDF' no destino"
      >
        <FileDown className="h-3 w-3" /> PDF
      </button>
    </span>
  )
}
