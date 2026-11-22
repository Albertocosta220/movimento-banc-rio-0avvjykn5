// ============================================================================
// CONFIRMAÇÃO DE CONFLITO NA IMPORTAÇÃO
// ============================================================================
//
// A REGRA DO ALBERTO, na palavra dele:
//   "lógica é: base é o que vem da planilha, se tiver alteração no sistema regrava o
//    banco de dados; quando importar novamente qualquer alteração, peça confirmação
//    quando a planilha for diferente do sistema; e se alteramos no sistema, quando vier
//    a base avise 'alterado pelo sistema' — mantenha ou sobreponha, ou mantenha do
//    sistema. Sempre assim, nada mais que isso."
//
// O QUE ESTE PAINEL FAZ
//   Aparece assim que a importação termina e existe divergência entre o que veio na
//   planilha e o que foi decidido no sistema. Ele mostra os dois valores lado a lado e
//   deixa o Alberto resolver de uma vez, em três saídas:
//
//     MANTER DO SISTEMA  → nada muda (é o padrão: o sistema é a decisão mais recente)
//     SOBREPOR PLANILHA  → aplica na hora o valor que veio na planilha
//     VER UMA A UMA       → abre a tela já existente "Alterados na importação"
//
// POR QUE O PADRÃO É "MANTER DO SISTEMA"
//   Se ele fechar o painel sem escolher, nada é perdido nem alterado. A escolha
//   contrária é que muda dado — então ela precisa ser um clique consciente.
import type { DivergenciaProtegida } from '@/lib/engine/conflito'

interface Props {
  divergencias: DivergenciaProtegida[]
  arquivo: string
  ocupado: boolean
  onManterSistema: () => void
  onSobreporPlanilha: () => void
  onVerUmaAUma: () => void
}

function texto(v: string | null): string {
  if (v === null || v === undefined || String(v).trim() === '') return '(vazio na planilha)'
  return String(v)
}

export default function ConfirmarConflito({
  divergencias,
  arquivo,
  ocupado,
  onManterSistema,
  onSobreporPlanilha,
  onVerUmaAUma,
}: Props) {
  if (divergencias.length === 0) return null

  const amostra = divergencias.slice(0, 12)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-slate-900/45 p-3">
      <div className="w-full max-w-4xl rounded-xl border border-amber-300 bg-white shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white">
            !
          </span>
          <div className="min-w-0">
            <h2 className="text-[13px] font-bold leading-tight text-amber-900">
              {divergencias.length.toLocaleString('pt-BR')} campo(s) com valor diferente entre a
              planilha e o sistema
            </h2>
            <p className="mt-0.5 text-[10.5px] leading-snug text-amber-800">
              Arquivo: <strong>{arquivo}</strong>. Estes campos você alterou no sistema e a planilha
              trouxe outro valor. Nada foi perdido — escolha abaixo o que vale.
            </p>
          </div>
        </div>

        {/* Lista dos dois valores lado a lado */}
        <div className="max-h-[46vh] overflow-auto">
          <table className="tabela-sistema w-full text-[10.5px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="text-left">Linha</th>
                <th className="text-left">Seq</th>
                <th className="text-left">Campo</th>
                <th className="text-left">Alterado no sistema</th>
                <th className="text-left">Valor na planilha</th>
              </tr>
            </thead>
            <tbody>
              {amostra.map((d) => (
                <tr key={`${d.seq}|${d.campo}`}>
                  <td className="font-mono text-[9.5px] text-slate-500">{d.linha}</td>
                  <td className="font-mono text-[9.5px] text-slate-600">{d.seq}</td>
                  <td className="text-slate-700">{d.campo}</td>
                  <td className="text-emerald-800">
                    <strong>{texto(d.valorSistema)}</strong>
                  </td>
                  <td className="text-amber-800">{texto(d.valorPlanilha)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {divergencias.length > amostra.length && (
          <p className="border-t border-slate-200 px-3 py-1 text-[10px] text-slate-500">
            Mostrando os 12 primeiros de {divergencias.length.toLocaleString('pt-BR')} — a lista
            completa fica em “Alterados na importação”.
          </p>
        )}

        {/* Ações */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={onManterSistema}
            disabled={ocupado}
            className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-900 disabled:opacity-50"
          >
            Manter do sistema (recomendado)
          </button>
          <button
            type="button"
            onClick={onSobreporPlanilha}
            disabled={ocupado}
            className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
          >
            Sobrepor com a planilha
          </button>
          <button
            type="button"
            onClick={onVerUmaAUma}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 transition hover:bg-slate-100"
          >
            Ver uma a uma
          </button>
          <span className="ml-auto text-[9.5px] text-slate-500">
            {ocupado ? 'aplicando…' : 'fechar sem escolher mantém o sistema'}
          </span>
        </div>
      </div>
    </div>
  )
}
