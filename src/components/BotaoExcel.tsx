// BOTÃO DE EXCEL (*.xlsx) PARA OS RELATÓRIOS
//
// Pedido: "incluir opção de gerar em excel todos os relatórios extensão *.xlsx para
// todos os relatórios".
//
// Componente único, igual em todas as telas: fica ao lado do botão PDF e some na
// impressão (classe no-print), para não sujar o papel.
//
// Quem chama passa a função que monta as abas — cada relatório sabe o que exportar,
// e o formato (título, cabeçalho, número como número, total em negrito) fica todo em
// src/lib/excel.ts, igual para todos.
import { FileSpreadsheet } from 'lucide-react'

interface Props {
  // Monta e baixa o arquivo. Deve chamar baixarExcel().
  aoGerar: () => void
  // Desabilita quando não há o que exportar.
  desabilitado?: boolean
  titulo?: string
}

export default function BotaoExcel({ aoGerar, desabilitado = false, titulo }: Props) {
  return (
    <button
      type="button"
      onClick={aoGerar}
      disabled={desabilitado}
      className="no-print flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
      title={titulo ?? 'Gerar planilha Excel (.xlsx) deste relatório'}
    >
      <FileSpreadsheet className="h-3 w-3" /> Excel
    </button>
  )
}
