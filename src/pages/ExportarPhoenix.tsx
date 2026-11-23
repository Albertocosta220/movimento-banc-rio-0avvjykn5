// ============================================================================
// EXPORTAÇÃO CONTMATIC PHOENIX
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "preciso que crie no layout contabilidade contmatic phoenix
//    seq;data;debito;credito;hist;historico completo, o campo hist preencher 9996 o
//    restante com as informações dos lançamentos contábeis, monte e me visualize 10
//    linhas para ver como está"
//
// Esta tela monta o formato e MOSTRA as 10 primeiras linhas na própria página, antes de
// gerar o arquivo. Ele vê exatamente o que vai sair.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { AlertTriangle, Check, Download, FileSpreadsheet, FileText, Hash } from 'lucide-react'
import { Cabecalho } from '@/components/Padrao'
import { useApp, useLivro, filtrarPeriodo, periodoDoBanco } from '@/lib/engine'
import {
  linhasPhoenix,
  phoenixCSV,
  phoenixXlsx,
  conferirPhoenix,
  HIST_PADRAO,
  CABECALHO_PHOENIX,
} from '@/lib/engine/phoenix'

function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export default function ExportarPhoenix() {
  const { estado, decisoes } = useApp()
  const { livro } = useLivro(estado, decisoes)

  const limite = useMemo(
    () => (estado ? periodoDoBanco(estado) : { min: null, max: null }),
    [estado],
  )

  const [de, setDe] = useState('2026-01-01')
  const [ate, setAte] = useState('2026-01-31')
  const [ocupado, setOcupado] = useState(false)

  const linhas = useMemo(() => {
    const filtrado = filtrarPeriodo(livro.lancamentos, de || null, ate || null)
    return linhasPhoenix(filtrado, estado?.planoContas ?? [])
  }, [livro.lancamentos, de, ate, estado])

  const conf = useMemo(() => conferirPhoenix(linhas), [linhas])

  // As 10 primeiras, como saem no arquivo.
  //
  // O `useMemo` precisa vir AQUI, antes do `return` de "base não carregada": hook
  // chamado depois de um return condicional muda a ordem das chamadas entre renders e
  // quebra a tela em runtime (a lint avisou e o build não acusa).
  const dez = useMemo(() => linhas.slice(0, 10), [linhas])

  const textoCsv = useMemo(
    () =>
      [
        CABECALHO_PHOENIX.join(';'),
        ...dez.map(
          (l) =>
            `${l.seq};${l.data};${l.debito ?? ''};${l.credito ?? ''};${l.valor.toFixed(2).replace('.', ',')};${l.hist};${l.historicoCompleto}`,
        ),
      ].join('\n'),
    [dez],
  )

  if (!estado) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-sm text-slate-600">A base ainda não está carregada.</p>
          <Button asChild className="mt-4">
            <Link to="/importar">Importar a planilha</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  function baixar(blob: Blob, nome: string): void {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nome
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  function baixarCsv(): void {
    if (linhas.length === 0) return
    baixar(
      new Blob([phoenixCSV(linhas)], { type: 'text/csv;charset=utf-8' }),
      `contmatic-${de || 'inicio'}_${ate || 'fim'}.csv`,
    )
    toast.success(`${linhas.length.toLocaleString('pt-BR')} lançamentos no layout Contmatic`)
  }

  async function baixarXlsx(): Promise<void> {
    if (linhas.length === 0) return
    setOcupado(true)
    try {
      const blob = await phoenixXlsx(linhas)
      baixar(blob, `contmatic-${de || 'inicio'}_${ate || 'fim'}.xlsx`)
      toast.success(`${linhas.length.toLocaleString('pt-BR')} lançamentos em XLSX`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao gerar o XLSX')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Contmatic Phoenix"
        descricao="Seq · Data · Débito · Crédito · Valor · Hist 9996 · Histórico Completo"
        icone={Hash}
        cor="esmeralda"
      />

      {/* O LAYOUT, DESENHADO */}
      <Card className="mb-3 border-emerald-300 bg-emerald-50/50">
        <CardContent className="py-2">
          <p className="text-[11px] font-semibold text-slate-800">Colunas do arquivo, na ordem:</p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {CABECALHO_PHOENIX.map((c, i) => (
              <span key={c} className="flex items-center gap-1">
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    c === 'Hist'
                      ? 'bg-amber-200 text-amber-900'
                      : c === 'Valor'
                        ? 'bg-indigo-100 text-indigo-900'
                        : 'bg-white text-slate-800'
                  }`}
                >
                  {c}
                </span>
                {i < CABECALHO_PHOENIX.length - 1 && (
                  <span className="text-[10px] text-slate-400">;</span>
                )}
              </span>
            ))}
          </div>
          <p className="mt-1.5 text-[9.5px] leading-snug text-slate-600">
            <strong>Hist</strong> sai sempre <strong>{HIST_PADRAO}</strong> (o histórico padrão que
            você definiu). O <strong>Valor</strong> entra porque a Contmatic precisa do montante
            para importar — é a posição do layout oficial dela. O texto do lançamento vai inteiro no{' '}
            <strong>Histórico Completo</strong>.
          </p>
        </CardContent>
      </Card>

      {/* PERÍODO */}
      <Card className="mb-3">
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px]">Período</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2 pt-0">
          <div>
            <Label className="text-[10px] uppercase text-slate-500">De</Label>
            <Input
              type="date"
              value={de}
              min={limite.min ?? undefined}
              max={limite.max ?? undefined}
              onChange={(e) => setDe(e.target.value)}
              className="h-8 w-[140px] text-xs"
            />
          </div>
          <div>
            <Label className="text-[10px] uppercase text-slate-500">Até</Label>
            <Input
              type="date"
              value={ate}
              min={limite.min ?? undefined}
              max={limite.max ?? undefined}
              onChange={(e) => setAte(e.target.value)}
              className="h-8 w-[140px] text-xs"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-[11px]"
            onClick={() => {
              setDe('2026-01-01')
              setAte('2026-01-31')
            }}
          >
            Janeiro/2026
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-[11px]"
            onClick={() => {
              setDe(limite.min ?? '')
              setAte(limite.max ?? '')
            }}
          >
            Todo o período
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-[11px]"
            onClick={() => {
              setDe('')
              setAte('')
            }}
          >
            Limpar
          </Button>
          <p className="pb-1.5 text-[10px] text-slate-600">
            Banco: {dataBR(limite.min)} a {dataBR(limite.max)}
          </p>
        </CardContent>
      </Card>

      {/* CONFERÊNCIA E DOWNLOAD */}
      <Card className="mb-3">
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px]">
            {conf.total.toLocaleString('pt-BR')} lançamento(s) · R$ {moeda(conf.valorTotal)}
          </CardTitle>
          <CardDescription className="text-[10.5px]">
            A tela mostra as <strong>10 primeiras</strong> exatamente como vão para o arquivo.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`text-[10px] ${conf.fecha ? 'border-emerald-400 text-emerald-800' : 'border-rose-400 text-rose-800'}`}
            >
              {conf.fecha ? (
                <>
                  <Check className="mr-1 h-3 w-3" /> débito = crédito
                </>
              ) : (
                <>
                  <AlertTriangle className="mr-1 h-3 w-3" /> débito ≠ crédito
                </>
              )}
            </Badge>
            {conf.semDebito > 0 && (
              <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-900">
                {conf.semDebito} sem débito
              </Badge>
            )}
            {conf.semCredito > 0 && (
              <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-900">
                {conf.semCredito} sem crédito
              </Badge>
            )}
            {conf.semData > 0 && (
              <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-900">
                {conf.semData} sem data
              </Badge>
            )}
            {conf.semHistorico > 0 && (
              <Badge variant="outline" className="border-amber-400 text-[10px] text-amber-900">
                {conf.semHistorico} sem histórico
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="h-8 bg-emerald-700 text-[11px] text-white hover:bg-emerald-800"
              onClick={baixarCsv}
              disabled={linhas.length === 0}
            >
              <FileText className="mr-1 h-3.5 w-3.5" />
              Baixar CSV Contmatic
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              onClick={() => void baixarXlsx()}
              disabled={linhas.length === 0 || ocupado}
            >
              <FileSpreadsheet className="mr-1 h-3.5 w-3.5" />
              {ocupado ? 'gerando…' : 'Baixar XLSX'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-[11px]"
              onClick={() => {
                void navigator.clipboard?.writeText(textoCsv)
                toast.success('10 linhas copiadas — cole onde quiser')
              }}
            >
              <Download className="mr-1 h-3.5 w-3.5" />
              Copiar as 10
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* AS 10 LINHAS */}
      {dez.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px]">
              Visualização — 10 primeiras linhas de {conf.total.toLocaleString('pt-BR')}
            </CardTitle>
            <CardDescription className="text-[10px]">
              Exatamente como saem no arquivo. Os nomes das contas aparecem embaixo do número só
              para você conferir; no arquivo vão apenas os números.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="tabela-sistema w-full min-w-[1080px] text-[10px]">
              <colgroup>
                <col className="w-[62px]" />
                <col className="w-[86px]" />
                <col className="w-[220px]" />
                <col className="w-[220px]" />
                <col className="w-[112px]" />
                <col className="w-[54px]" />
                <col />
              </colgroup>
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-1.5 py-1 text-left">Seq</th>
                  <th className="px-1.5 py-1 text-left">Data</th>
                  <th className="px-1.5 py-1 text-left">Débito</th>
                  <th className="px-1.5 py-1 text-left">Crédito</th>
                  <th className="px-1.5 py-1 text-right">Valor</th>
                  <th className="px-1.5 py-1 text-center">Hist</th>
                  <th className="px-1.5 py-1 text-left">Histórico Completo</th>
                </tr>
              </thead>
              <tbody>
                {dez.map((l) => (
                  <tr key={l.seq} className="border-t border-slate-200 align-top">
                    <td className="whitespace-nowrap px-1.5 py-1 font-mono font-semibold text-slate-900">
                      {l.seq}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 font-mono text-slate-800">
                      {l.data}
                    </td>
                    <td className="px-1.5 py-1">
                      <span className="font-mono font-semibold text-indigo-800">
                        {l.debito ?? '—'}
                      </span>
                      {l.debitoDescricao && (
                        <span className="block whitespace-normal break-words text-[9px] leading-snug text-slate-500">
                          {l.debitoDescricao}
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-1">
                      <span className="font-mono font-semibold text-violet-800">
                        {l.credito ?? '—'}
                      </span>
                      {l.creditoDescricao && (
                        <span className="block whitespace-normal break-words text-[9px] leading-snug text-slate-500">
                          {l.creditoDescricao}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1 text-right font-mono font-semibold text-slate-900">
                      {moeda(l.valor)}
                    </td>
                    <td className="px-1.5 py-1 text-center font-mono font-semibold text-amber-800">
                      {l.hist}
                    </td>
                    <td className="px-1.5 py-1">
                      <span className="block whitespace-normal break-words leading-snug text-slate-800">
                        {l.historicoCompleto || '—'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="py-3 text-[11px] text-amber-900">
            Nenhum lançamento no período. Lançamento sem Débito e Crédito não entra no layout
            contábil — confira se as contas estão preenchidas.
          </CardContent>
        </Card>
      )}

      {/* O CSV CRU */}
      {dez.length > 0 && (
        <Card className="mt-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px]">O texto do arquivo (CSV separado por ;)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <pre className="max-h-[260px] overflow-auto bg-slate-900 p-2 text-[9.5px] leading-relaxed text-slate-100">
              {textoCsv}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
