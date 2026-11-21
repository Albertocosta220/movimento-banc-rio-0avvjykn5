// TELA DE SALDO INICIAL POR EMPRESA
//
// Pedido: "uma tela de importação do saldo inicial por empresa — VB o seu saldo,
// ALL o seu saldo, ALENA o seu saldo. A partir deste saldo alimenta todo o sistema.
// E quando fechar 31/12/2026 ele gera um saldo para o outro ano como inicial 2027."
//
// O que a tela faz:
//   1. Escolhe EMPRESA (VB / ALL / ALENA) e EXERCÍCIO.
//   2. Importa um arquivo com Conta (reduzida) e Saldo — ou digita à mão.
//   3. Mostra o que está gravado, com total devedor, credor e o líquido.
//   4. FECHAMENTO: apura o saldo final do ano (inicial + movimento de todos os lotes)
//      e grava como saldo inicial do ano seguinte.
import { useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import { CalendarCheck, Download, Info, Plus, Save, Trash2, Upload, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Cabecalho, Indicador } from '@/components/Padrao'
import {
  useApp,
  useLivro,
  apelidosDisponiveis,
  lerApelidoSalvo,
  saldoDe,
  gravarSaldoDe,
  anosComSaldo,
  totalSaldo,
  apurarFechamento,
  jaFechado,
  gravarFechamento,
  lerFechamentos,
  normalizarConta,
  normalizarValor,
  acharColunas,
  baixarBlob,
  filtrarPeriodo,
  filtrarOrigem,
} from '@/lib/engine'

function moeda(v: number, casas = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })
}

export default function SaldoInicial() {
  const { estado, decisoes } = useApp()
  const { livro } = useLivro(estado, decisoes)
  const inputRef = useRef<HTMLInputElement>(null)

  const [empresa, setEmpresa] = useState(() => lerApelidoSalvo() ?? 'VB')
  const [ano, setAno] = useState(2026)
  const [saldos, setSaldos] = useState<Record<string, number>>(() =>
    saldoDe(lerApelidoSalvo() ?? 'VB', 2026),
  )
  const [novaConta, setNovaConta] = useState('')
  const [novoValor, setNovoValor] = useState('')
  const [fechando, setFechando] = useState(false)

  const empresas = apelidosDisponiveis()
  const totais = useMemo(() => totalSaldo(saldos), [saldos])
  const anos = anosComSaldo(empresa)
  const fechado = jaFechado(empresa, ano)

  // Movimento do ano DESTA empresa, em todos os lotes.
  const doAno = useMemo(() => {
    const filtrado = filtrarPeriodo(livro.lancamentos, `${ano}-01-01`, `${ano}-12-31`)
    return filtrado.filter((l) => !l.empresa || l.empresa === empresa)
  }, [livro.lancamentos, ano, empresa])

  function trocarEmpresa(e: string): void {
    setEmpresa(e)
    setSaldos(saldoDe(e, ano))
  }

  function trocarAno(a: number): void {
    setAno(a)
    setSaldos(saldoDe(empresa, a))
  }

  function gravar(): void {
    gravarSaldoDe(empresa, ano, saldos)
    toast.success(`Saldo inicial de ${empresa} em ${ano} gravado (${totais.contas} contas)`)
  }

  function adicionar(): void {
    const c = normalizarConta(novaConta)
    if (c === null) {
      toast.error('Informe a conta reduzida (número inteiro, ex.: 463).')
      return
    }
    const v = normalizarValor(novoValor)
    setSaldos((s) => ({ ...s, [String(c)]: v }))
    setNovaConta('')
    setNovoValor('')
  }

  function remover(c: string): void {
    setSaldos((s) => {
      const n = { ...s }
      delete n[c]
      return n
    })
  }

  async function importar(file: File): Promise<void> {
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array', cellDates: false })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        blankrows: false,
        defval: '',
      })
      if (aoa.length < 2) {
        toast.error('O arquivo está vazio.')
        return
      }

      // Cabeçalho: primeira linha com pelo menos 2 células de texto.
      let linhaCab = 0
      for (let i = 0; i < Math.min(aoa.length, 10); i++) {
        const l = aoa[i] ?? []
        if (l.filter((c) => typeof c === 'string' && String(c).trim() !== '').length >= 2) {
          linhaCab = i
          break
        }
      }
      const cab = (aoa[linhaCab] ?? []).map((c) => String(c ?? '').trim())
      const { conta, valor } = acharColunas(cab)

      const lidos: Record<string, number> = {}
      let ignoradas = 0

      for (let i = linhaCab + 1; i < aoa.length; i++) {
        const l = aoa[i] ?? []
        const brutoConta = conta >= 0 ? l[conta] : l[0]
        const brutoValor = valor >= 0 ? l[valor] : l[1]
        const c = normalizarConta(brutoConta)
        if (c === null) {
          ignoradas++
          continue
        }
        lidos[String(c)] = normalizarValor(brutoValor)
      }

      if (Object.keys(lidos).length === 0) {
        toast.error(
          'Não encontrei as colunas de Conta e Saldo. Use as colunas "Conta" (reduzida) e "Saldo".',
        )
        return
      }

      setSaldos(lidos)
      toast.success(
        `${Object.keys(lidos).length} contas lidas${ignoradas ? ` (${ignoradas} linhas sem conta)` : ''}. Clique em Gravar para confirmar.`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui ler o arquivo')
    }
  }

  function exportarModelo(): void {
    const aoa = [
      ['Conta', 'Saldo'],
      ['463', 1234.56],
      ['1043', -890.0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = [{ wch: 14 }, { wch: 18 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'SaldoInicial')
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    baixarBlob(
      `modelo-saldo-inicial-${empresa}-${ano}.xlsx`,
      new Blob([out], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )
    toast.success('Modelo baixado: preencha Conta e Saldo')
  }

  function fechar(): void {
    setFechando(true)
    try {
      const r = apurarFechamento(
        doAno.map((l) => ({ debito: l.debito, credito: l.credito, valor: l.valor })),
        empresa,
        ano,
      )
      if (Object.keys(r.saldoFinal).length === 0) {
        toast.error('Não há saldo nem movimento para fechar neste ano.')
        return
      }
      // Grava como saldo inicial do ano seguinte.
      gravarSaldoDe(empresa, ano + 1, r.saldoFinal)
      gravarFechamento({
        empresa,
        ano,
        quando: new Date().toISOString(),
        contas: r.contas,
        total: Object.values(r.saldoFinal).reduce((a, v) => a + v, 0),
      })
      toast.success(
        `Exercício ${ano} de ${empresa} fechado: ${r.contas} contas transportadas para ${ano + 1}`,
      )
      setAno(ano + 1)
      setSaldos(saldoDe(empresa, ano + 1))
    } finally {
      setFechando(false)
    }
  }

  const lista = Object.entries(saldos)
    .map(([c, v]) => ({ conta: Number(c), saldo: v }))
    .sort((a, b) => a.conta - b.conta)

  const fechamentos = lerFechamentos().filter((f) => f.empresa === empresa)

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Saldo Inicial"
        descricao="Saldo de abertura por empresa e exercício — alimenta balancete, balanço, DRE e razão"
        icone={Wallet}
        cor="ambar"
        acoes={
          <span className="flex gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={exportarModelo}
            >
              <Download className="mr-1 h-3 w-3" /> Modelo
            </Button>
            <Button size="sm" className="h-7 text-[10px]" onClick={gravar}>
              <Save className="mr-1 h-3 w-3" /> Gravar
            </Button>
          </span>
        }
      />

      {/* Empresa e exercício */}
      <Card className="mb-2">
        <CardContent className="flex flex-wrap items-end gap-3 py-2.5">
          <div>
            <Label className="text-[10px] uppercase text-slate-500">Empresa</Label>
            <div className="mt-1 flex gap-1">
              {empresas.map((e) => (
                <button
                  key={e.apelido}
                  type="button"
                  onClick={() => trocarEmpresa(e.apelido)}
                  title={e.nome}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    empresa === e.apelido
                      ? 'bg-gradient-to-br from-orange-500 to-orange-600 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200'
                  }`}
                >
                  {e.apelido}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-[10px] uppercase text-slate-500">Exercício</Label>
            <div className="mt-1 flex items-center gap-1">
              <Input
                value={ano}
                onChange={(e) => trocarAno(Number(e.target.value) || 2026)}
                className="h-7 w-[72px] text-[11px]"
              />
              {anos.length > 0 && (
                <span className="text-[9px] text-slate-400">já gravado: {anos.join(', ')}</span>
              )}
            </div>
          </div>

          <div className="ml-auto flex items-end gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="mr-1 h-3 w-3" /> Importar arquivo
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void importar(f)
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Indicadores */}
      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Contas"
          valor={String(totais.contas)}
          detalhe={`${empresa} em ${ano}`}
          cor="cinza"
        />
        <Indicador
          rotulo="Devedor"
          valor={moeda(totais.devedor)}
          detalhe="saldos positivos"
          cor="indigo"
        />
        <Indicador
          rotulo="Credor"
          valor={moeda(totais.credor)}
          detalhe="saldos negativos"
          cor="violeta"
        />
        <Indicador
          rotulo="Líquido"
          valor={moeda(totais.liquido)}
          detalhe="devedor − credor"
          cor={totais.liquido >= 0 ? 'verde' : 'rosa'}
        />
      </div>

      {/* Aviso do conceito */}
      <Card className="mb-2 border-amber-200 bg-amber-50/60">
        <CardContent className="flex items-start gap-2 py-2 text-[10.5px] text-amber-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            O saldo é lido como <strong>positivo = devedor</strong> e{' '}
            <strong>negativo = credor</strong>, exatamente como aparece no razão. Este saldo é o de{' '}
            <strong>abertura do exercício {ano}</strong>: informou 31/12/{ano - 1}, vale de 01/01/
            {ano}
            em diante. Sem saldo informado, o sistema nunca inventa — começa em 0,00 e diz isso.
          </span>
        </CardContent>
      </Card>

      <div className="grid gap-2 lg:grid-cols-3">
        {/* Lista de contas */}
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Contas com saldo inicial — {empresa} {ano}
            </h2>
            <div className="flex items-center gap-1">
              <Input
                value={novaConta}
                onChange={(e) => setNovaConta(e.target.value)}
                placeholder="conta"
                className="h-6 w-[64px] text-[10px]"
              />
              <Input
                value={novoValor}
                onChange={(e) => setNovoValor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') adicionar()
                }}
                placeholder="saldo"
                className="h-6 w-[96px] text-[10px]"
              />
              <Button size="sm" className="h-6 px-1.5 text-[10px]" onClick={adicionar}>
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </header>

          <div className="max-h-[46vh] overflow-auto">
            <table className="tabela-sistema w-full text-[10.5px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Conta</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-right">Saldo inicial</th>
                  <th className="text-center">Nat.</th>
                  <th className="w-6"> </th>
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[11px] text-slate-500">
                      Nenhum saldo gravado para {empresa} em {ano}. Importe um arquivo ou digite
                      acima.
                    </td>
                  </tr>
                )}
                {lista.map((l) => {
                  const desc = estado?.planoContas.find(
                    (c) => c.reduzida !== null && Math.trunc(c.reduzida) === l.conta,
                  )
                  return (
                    <tr key={l.conta}>
                      <td className="font-mono font-semibold text-slate-800">{l.conta}</td>
                      <td
                        className="max-w-[280px] truncate text-slate-600"
                        title={desc?.descricao ?? ''}
                      >
                        {desc?.descricao ?? '—'}
                      </td>
                      <td
                        className={`whitespace-nowrap text-right font-mono font-semibold ${
                          l.saldo >= 0 ? 'text-slate-900' : 'text-violet-700'
                        }`}
                      >
                        {moeda(l.saldo)}
                      </td>
                      <td className="text-center text-[9px] text-slate-500">
                        {l.saldo >= 0 ? 'D' : 'C'}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => remover(String(l.conta))}
                          className="text-slate-300 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Fechamento */}
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <CalendarCheck className="h-3.5 w-3.5" /> Fechamento do exercício
            </h2>
          </header>
          <div className="space-y-2 p-2.5">
            <p className="text-[10.5px] leading-snug text-slate-600">
              Apura o saldo final de cada conta em <strong>31/12/{ano}</strong> (saldo inicial +
              movimento de todos os lotes) e grava como saldo inicial de <strong>{ano + 1}</strong>.
            </p>

            <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px]">
              <p className="flex justify-between">
                <span className="text-slate-500">Movimento no ano</span>
                <span className="font-mono font-semibold">
                  {doAno.length.toLocaleString('pt-BR')}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-500">Contas com saldo</span>
                <span className="font-mono font-semibold">{totais.contas}</span>
              </p>
            </div>

            {fechado && (
              <p className="rounded bg-emerald-50 px-2 py-1 text-[9.5px] text-emerald-800">
                Exercício {ano} já fechado em {new Date(fechado.quando).toLocaleDateString('pt-BR')}{' '}
                — {fechado.contas} contas transportadas. Fechar de novo substitui o saldo de{' '}
                {ano + 1}.
              </p>
            )}

            <Button
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={fechar}
              disabled={fechando}
            >
              <CalendarCheck className="mr-1 h-3 w-3" />
              Fechar {ano} e abrir {ano + 1}
            </Button>

            <p className="text-[9.5px] leading-snug text-amber-800">
              O fechamento <strong>não encerra as contas de resultado (3.x)</strong> contra o
              patrimônio líquido — transporta o saldo como está. O encerramento do resultado é
              decisão contábil e precisa da conta de lucros/prejuízos indicada por você.
            </p>

            {fechamentos.length > 0 && (
              <div className="border-t border-slate-200 pt-1.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Histórico
                </p>
                <ul className="mt-0.5 space-y-0.5 text-[9.5px] text-slate-600">
                  {fechamentos.map((f) => (
                    <li key={`${f.empresa}-${f.ano}`} className="flex justify-between">
                      <span>{f.ano}</span>
                      <span className="font-mono">{f.contas} contas</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>

      <p className="mt-2 text-center text-[9px] text-slate-400">
        O saldo inicial é gravado por empresa e por ano — VB, ALL e ALENA ficam separados. Importou
        qualquer lote, o fechamento recalcula com o movimento novo.
      </p>
    </div>
  )
}
