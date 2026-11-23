// ============================================================================
// EXPORTAÇÃO POR ORIGEM · DATA · CONTA
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "criar uma aba exportação gerar a exportação do movimento Bancário por origem,
//    data, por conta no formato xlsx, ou formato csv separado"
//
// COMO A TELA FUNCIONA
//   1. ele escolhe o RECORTE (origem, data, conta, ou tudo junto)
//   2. escolhe o PERÍODO
//   3. vê exatamente quantos grupos vão sair e o que há em cada um
//   4. baixa em XLSX (um arquivo, uma aba por grupo) ou CSV (um arquivo por grupo)
//
// POR QUE O CSV SAI EM VÁRIOS ARQUIVOS
//   Ele pediu "csv separado". Um CSV tem UMA tabela; então "separado" só pode significar
//   um arquivo por grupo. O navegador baixa vários em sequência — o Chrome pede
//   permissão uma vez, e é o comportamento esperado para esse tipo de exportação.
//
// POR QUE O XLSX SAI EM UM SÓ
//   Aqui "separado" vira "uma aba por grupo", que é o que se espera de planilha. Um
//   arquivo, várias abas — e ele alterna entre elas.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
  CalendarRange,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  ListTree,
  Table2,
} from 'lucide-react'
import { Cabecalho } from '@/components/Padrao'
import { useApp, useLivro, filtrarPeriodo, periodoDoBanco } from '@/lib/engine'
import {
  agrupar,
  linhasDeExportacao,
  mapaDescricaoContas,
  csvDoGrupo,
  xlsxDosGrupos,
  resumir,
  type Recorte,
  type Grupo,
} from '@/lib/engine/exportarRecortes'

function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const RECORTES: Array<{ id: Recorte; rotulo: string; desc: string; icone: typeof Layers }> = [
  {
    id: 'origem',
    rotulo: 'Por origem',
    desc: 'Um grupo por lote: Financeiro, Fiscal, Depreciação, Folha…',
    icone: Layers,
  },
  {
    id: 'data',
    rotulo: 'Por data',
    desc: 'Um grupo por mês — ou por ano, à sua escolha',
    icone: CalendarRange,
  },
  {
    id: 'conta',
    rotulo: 'Por conta',
    desc: 'Um grupo por conta contábil, com a descrição',
    icone: ListTree,
  },
  {
    id: 'tudo',
    rotulo: 'Tudo junto',
    desc: 'Um arquivo só, sem separar',
    icone: Table2,
  },
]

export default function ExportarRecortes() {
  const { estado, decisoes } = useApp()
  // O ERRO QUE DEIXAVA A EXPORTAÇÃO VAZIA: eu chamava `useLivro()` sem argumentos, então
  // o hook recebia `estado = undefined` e o livro do movimento bancário saía `[]`. A tela
  // mostrava "0 grupos · 0 lançamentos" mesmo com 21.959 na base — verificado na
  // produção. O hook precisa do estado e das decisões para montar o livro.
  const { livro } = useLivro(estado, decisoes)

  const limite = useMemo(
    () => (estado ? periodoDoBanco(estado) : { min: null, max: null }),
    [estado],
  )

  const [recorte, setRecorte] = useState<Recorte>('origem')
  const [porMes, setPorMes] = useState(true)
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [ocupado, setOcupado] = useState(false)

  // As descrições das contas, para o arquivo não sair só com número.
  const descricoes = useMemo(
    () => (estado ? mapaDescricaoContas(estado.planoContas) : new Map<number, string>()),
    [estado],
  )

  const linhas = useMemo(() => {
    const filtrado = filtrarPeriodo(livro.lancamentos, de || null, ate || null)
    return linhasDeExportacao(filtrado, descricoes)
  }, [livro.lancamentos, de, ate, descricoes])

  const grupos = useMemo(() => agrupar(linhas, recorte, porMes), [linhas, recorte, porMes])
  const resumo = useMemo(() => resumir(grupos), [grupos])

  if (!estado) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-sm text-slate-600">A planilha ainda não está carregada.</p>
          <Button asChild className="mt-4">
            <Link to="/">Importar a planilha</Link>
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
    // Pequeno atraso: revogar na hora cancela o download em navegadores lentos.
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  function baixarXlsx(): void {
    if (grupos.length === 0) return
    setOcupado(true)
    try {
      const blob = xlsxDosGrupos(grupos, 'movimento')
      baixar(blob, `movimento-${recorte}-${de || 'inicio'}_${ate || 'fim'}.xlsx`)
      toast.success(
        `${grupos.length} aba(s) · ${resumo.lancamentos.toLocaleString('pt-BR')} lançamentos em XLSX`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao gerar o XLSX')
    } finally {
      setOcupado(false)
    }
  }

  async function baixarCsvSeparado(): Promise<void> {
    if (grupos.length === 0) return
    setOcupado(true)
    try {
      // Um arquivo por grupo, em sequência. O intervalo entre eles não é enfeite: os
      // navegadores descartam downloads disparados no mesmo instante.
      for (let i = 0; i < grupos.length; i++) {
        const g = grupos[i]
        const csv = csvDoGrupo(g)
        baixar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `movimento-${g.chave}.csv`)
        await new Promise((r) => setTimeout(r, 260))
      }
      toast.success(
        `${grupos.length} arquivo(s) CSV baixado(s) — ${resumo.lancamentos.toLocaleString('pt-BR')} lançamentos`,
        { duration: 7000 },
      )
    } finally {
      setOcupado(false)
    }
  }

  function baixarCsvUnico(): void {
    if (grupos.length === 0) return
    // Tudo num CSV só, com a coluna Origem separando: para quem quer abrir uma vez
    // e filtrar dentro, em vez de ter 12 arquivos.
    const todas: Grupo = {
      chave: 'tudo',
      rotulo: 'Tudo',
      linhas: grupos.flatMap((g) => g.linhas),
      total: resumo.valor,
      lancamentos: resumo.lancamentos,
    }
    baixar(
      new Blob([csvDoGrupo(todas)], { type: 'text/csv;charset=utf-8' }),
      `movimento-${recorte}-completo.csv`,
    )
    toast.success('CSV único baixado')
  }

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Exportação por origem, data e conta"
        descricao="Escolha o recorte, confira os grupos e baixe em XLSX (uma aba por grupo) ou CSV (um arquivo por grupo)."
        icone={Download}
        cor="indigo"
      />

      {/* ---------- 1. RECORTE ---------- */}
      <Card className="mb-3">
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px]">1. Como separar</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {RECORTES.map((r) => {
              const Icone = r.icone
              const ativo = recorte === r.id
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRecorte(r.id)}
                  className={`flex items-start gap-1.5 rounded border px-2 py-1.5 text-left transition ${
                    ativo
                      ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300'
                      : 'border-slate-300 bg-white hover:border-slate-400'
                  }`}
                >
                  <Icone
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      ativo ? 'text-indigo-700' : 'text-slate-500'
                    }`}
                  />
                  <span className="min-w-0">
                    <span
                      className={`block text-[11px] font-semibold ${
                        ativo ? 'text-indigo-900' : 'text-slate-800'
                      }`}
                    >
                      {r.rotulo}
                    </span>
                    <span className="block text-[9.5px] leading-snug text-slate-600">{r.desc}</span>
                  </span>
                </button>
              )
            })}
          </div>

          {recorte === 'data' && (
            <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={porMes}
                onChange={(e) => setPorMes(e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-600"
              />
              separar por mês (desmarcado, separa por ano)
            </label>
          )}
        </CardContent>
      </Card>

      {/* ---------- 2. PERÍODO ---------- */}
      <Card className="mb-3">
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px]">2. Período</CardTitle>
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
            {de || ate
              ? ` · filtrado: ${de ? dataBR(de) : 'início'} a ${ate ? dataBR(ate) : 'fim'}`
              : ''}
          </p>
        </CardContent>
      </Card>

      {/* ---------- 3. CONFERIR E BAIXAR ---------- */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px]">
            3. Conferir e baixar — {resumo.grupos.toLocaleString('pt-BR')} grupo(s)
          </CardTitle>
          <CardDescription className="text-[10.5px]">
            {resumo.lancamentos.toLocaleString('pt-BR')} lançamentos · R$ {moeda(resumo.valor)}
            {resumo.maior
              ? ` · maior grupo: ${resumo.maior.rotulo} (R$ ${moeda(resumo.maior.valor)})`
              : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {resumo.lancamentos === 0 ? (
            <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
              Nenhum lançamento no período. Se o livro estiver vazio, importe a planilha ou confira
              se as contas estão preenchidas — lançamento sem Partida e Contra não entra no livro.
            </p>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="h-8 bg-indigo-700 text-[11px] text-white hover:bg-indigo-800"
                  disabled={ocupado}
                  onClick={baixarXlsx}
                >
                  <FileSpreadsheet className="mr-1 h-3.5 w-3.5" />
                  XLSX — {resumo.grupos} aba(s) num arquivo
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-[11px]"
                  disabled={ocupado || resumo.grupos === 0}
                  onClick={() => void baixarCsvSeparado()}
                >
                  <FileText className="mr-1 h-3.5 w-3.5" />
                  CSV — {resumo.grupos} arquivo(s) separado(s)
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-[11px]"
                  disabled={ocupado}
                  onClick={baixarCsvUnico}
                >
                  CSV único
                </Button>
                {ocupado && (
                  <span className="self-center text-[10.5px] text-slate-600">gerando…</span>
                )}
              </div>

              {/* Lista de grupos: é a conferência antes de baixar */}
              <div className="overflow-hidden rounded border border-slate-300">
                <table className="tabela-sistema w-full text-[10.5px]">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-2 py-1 text-left">Grupo</th>
                      <th className="px-2 py-1 text-right">Lançamentos</th>
                      <th className="px-2 py-1 text-right">Valor</th>
                      <th className="px-2 py-1 text-left">Arquivo / aba</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupos.map((g) => (
                      <tr key={g.chave} className="border-t border-slate-100">
                        <td className="px-2 py-0.5 text-slate-800">{g.rotulo}</td>
                        <td className="px-2 py-0.5 text-right font-mono text-slate-700">
                          {g.lancamentos.toLocaleString('pt-BR')}
                        </td>
                        <td className="px-2 py-0.5 text-right font-mono font-semibold text-slate-900">
                          {moeda(g.total)}
                        </td>
                        <td className="px-2 py-0.5 font-mono text-[9.5px] text-slate-600">
                          movimento-{g.chave}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold">
                    <tr>
                      <td className="px-2 py-1 text-[10px] uppercase text-slate-700">
                        Total — {grupos.length} grupo(s)
                      </td>
                      <td className="px-2 py-1 text-right font-mono text-slate-900">
                        {resumo.lancamentos.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-2 py-1 text-right font-mono text-slate-900">
                        {moeda(resumo.valor)}
                      </td>
                      <td className="px-2 py-1" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <p className="mt-1.5 text-[9.5px] leading-snug text-slate-600">
                Colunas do arquivo: Data · Empresa · Origem · Conta · Descrição da conta · Débito ·
                Crédito · Valor · Histórico · Complemento · Contrapartida · Descrição da
                contrapartida. A descrição vai junto da conta porque quem recebe o arquivo não tem o
                plano de contas na cabeça.
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Amostra do que vai sair */}
      {linhas.length > 0 && (
        <Card className="mt-3">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-[13px]">
              <Table2 className="h-3.5 w-3.5" />
              Prévia — {Math.min(linhas.length, 12)} primeiro(s) de{' '}
              {linhas.length.toLocaleString('pt-BR')}
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="tabela-sistema w-full min-w-[1000px] text-[10px]">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-1.5 py-1 text-left">Data</th>
                  <th className="px-1.5 py-1 text-left">Origem</th>
                  <th className="px-1.5 py-1 text-left">Conta</th>
                  <th className="px-1.5 py-1 text-left">Descrição</th>
                  <th className="px-1.5 py-1 text-right">Débito</th>
                  <th className="px-1.5 py-1 text-right">Crédito</th>
                  <th className="px-1.5 py-1 text-left">Histórico</th>
                </tr>
              </thead>
              <tbody>
                {linhas.slice(0, 12).map((l, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap px-1.5 py-0.5 text-slate-700">{l.data}</td>
                    <td className="whitespace-nowrap px-1.5 py-0.5">
                      <Badge variant="outline" className="h-4 px-1 text-[8.5px]">
                        {l.origem}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-0.5 font-mono text-slate-900">
                      {l.conta ?? '—'}
                    </td>
                    <td className="px-1.5 py-0.5 text-slate-700">
                      <span className="block max-w-[190px] truncate">
                        {l.contaDescricao || '—'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-0.5 text-right font-mono text-indigo-700">
                      {l.debito === null ? '' : moeda(l.valor)}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-0.5 text-right font-mono text-violet-700">
                      {l.credito === null ? '' : moeda(l.valor)}
                    </td>
                    <td className="px-1.5 py-0.5 text-slate-700">
                      <span className="block max-w-[320px] truncate">{l.historico || '—'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
