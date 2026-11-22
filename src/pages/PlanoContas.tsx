// PLANO DE CONTAS — consulta com clique que abre o Razão
//
// Pedido: "em qualquer conta reduzida do plano de contas e DRE ao clicar leve para o
// razão contábil já filtrado o período 01/01/2026 a 31/12/2026 e a conta seja a que
// foi clicada na reduzida, e já vai pro razão consulta e gerar o relatório, de forma
// automática".
//
// Esta tela é a lista completa do plano. A REDUZIDA é link: um clique leva ao razão
// já consultado e filtrado no exercício. Conta sintética (.00000) não abre razão —
// ela não recebe lançamento, é a soma das filhas.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListTree, Search } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Cabecalho, Indicador } from '@/components/Padrao'
import ContaLink from '@/components/ContaLink'
import BotaoPdf from '@/components/BotaoPdf'
import BotaoExcel from '@/components/BotaoExcel'
import CabecalhoRelatorio from '@/components/CabecalhoRelatorio'
import { PeriodoRazaoHost, BarraSelecao } from '@/components/ContaLink'
import { baixarExcel, nomeComData, num, type AbaExcel } from '@/lib/excel'
import { useApp, useLivro, useTotaisPorOrigem, somarDoLivro, baixarBlob } from '@/lib/engine'

const ANO = 2026

function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function ehSintetica(codigo: string): boolean {
  return String(codigo ?? '')
    .trim()
    .endsWith('.00000')
}

export default function PlanoContas() {
  const { estado, decisoes } = useApp()
  const { livro } = useLivro(estado, decisoes)
  const [termo, setTermo] = useState('')
  const [soComMovimento, setSoComMovimento] = useState(false)

  // Movimento do exercício por reduzida: mostra na lista quais contas têm saldo.
  const movimento = useMemo(() => {
    const { porReduzida } = somarDoLivro(livro, `${ANO}-01-01`, `${ANO}-12-31`)
    return porReduzida
  }, [livro])

  const contas = useMemo(() => {
    if (!estado) return []
    const plano = estado.planoContas
      .filter((c) => {
        const codigo = String(c.conta ?? '').trim()
        return codigo !== '' && c.reduzida !== null && Number(c.reduzida) > 0
      })
      .map((c) => {
        const codigo = String(c.conta ?? '').trim()
        const red = Math.trunc(Number(c.reduzida))
        const m = movimento.get(red)
        return {
          codigo,
          reduzida: red,
          descricao: String(c.descricao ?? '').trim(),
          sintetica: ehSintetica(codigo),
          debito: m?.debito ?? 0,
          credito: m?.credito ?? 0,
          saldo: (m?.credito ?? 0) - (m?.debito ?? 0),
          movimentos: m?.movimentos ?? 0,
        }
      })
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }))

    return plano
  }, [estado, movimento])

  const filtradas = useMemo(() => {
    const t = termo.trim().toLowerCase()
    return contas.filter((c) => {
      if (soComMovimento && c.movimentos === 0) return false
      if (!t) return true
      return (
        String(c.reduzida) === t ||
        String(c.reduzida).includes(t) ||
        c.codigo.includes(t) ||
        c.descricao.toLowerCase().includes(t)
      )
    })
  }, [contas, termo, soComMovimento])

  const comMovimento = contas.filter((c) => c.movimentos > 0).length
  const analiticas = contas.filter((c) => !c.sintetica).length

  // EXCEL do plano de contas: lista completa com o movimento do exercício.
  function exportarExcel(): void {
    const abas: AbaExcel[] = [
      {
        nome: 'Plano de Contas',
        titulo: 'Plano de Contas',
        subtitulo: `Exercício ${ANO}${termo ? ` · filtro "${termo}"` : ''}${
          soComMovimento ? ' · só contas com movimento' : ''
        }`,
        colunas: [
          { titulo: 'Conta contábil', largura: 22 },
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Descrição', largura: 60 },
          { titulo: 'Tipo', largura: 11 },
          { titulo: 'Débito', largura: 18, tipo: 'moeda' },
          { titulo: 'Crédito', largura: 18, tipo: 'moeda' },
          { titulo: 'Saldo (C−D)', largura: 18, tipo: 'moeda' },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
        ],
        linhas: filtradas.map((c) => [
          c.codigo,
          c.reduzida,
          c.descricao,
          c.sintetica ? 'Sintética' : 'Analítica',
          num(c.debito),
          num(c.credito),
          num(c.saldo),
          c.movimentos,
        ]),
        total: [
          '',
          null,
          'TOTAL',
          '',
          num(filtradas.reduce((a, c) => a + c.debito, 0)),
          num(filtradas.reduce((a, c) => a + c.credito, 0)),
          num(filtradas.reduce((a, c) => a + c.saldo, 0)),
          null,
        ],
      },
    ]

    // Aba só das contas com movimento: é a que ele usa para conferir.
    const comMov = contas.filter((c) => c.movimentos > 0)
    if (comMov.length > 0) {
      abas.push({
        nome: 'Com movimento',
        titulo: `Contas com movimento em ${ANO}`,
        subtitulo: `${comMov.length} contas · clique na reduzida da tela para abrir o razão`,
        colunas: [
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Descrição', largura: 60 },
          { titulo: 'Débito', largura: 18, tipo: 'moeda' },
          { titulo: 'Crédito', largura: 18, tipo: 'moeda' },
          { titulo: 'Saldo (C−D)', largura: 18, tipo: 'moeda' },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
        ],
        linhas: comMov.map((c) => [
          c.reduzida,
          c.descricao,
          num(c.debito),
          num(c.credito),
          num(c.saldo),
          c.movimentos,
        ]),
        total: [
          null,
          'TOTAL',
          num(comMov.reduce((a, c) => a + c.debito, 0)),
          num(comMov.reduce((a, c) => a + c.credito, 0)),
          num(comMov.reduce((a, c) => a + c.saldo, 0)),
          null,
        ],
      })
    }

    baixarExcel(abas, nomeComData(`Plano de Contas ${ANO}`))
    toast.success(`${abas.length} aba(s) exportada(s) em Excel`)
  }

  function exportar(): void {
    const cab = [
      'Conta',
      'Reduzida',
      'Descrição',
      'Tipo',
      'Débito',
      'Crédito',
      'Saldo (C-D)',
      'Lançamentos',
    ]
    const corpo = filtradas.map((c) => [
      c.codigo,
      String(c.reduzida),
      `"${c.descricao.replace(/"/g, '""')}"`,
      c.sintetica ? 'Sintética' : 'Analítica',
      c.debito.toFixed(2).replace('.', ','),
      c.credito.toFixed(2).replace('.', ','),
      c.saldo.toFixed(2).replace('.', ','),
      String(c.movimentos),
    ])
    const csv = ['\ufeff' + cab.join(';'), ...corpo.map((l) => l.join(';'))].join('\r\n')
    baixarBlob(`plano-de-contas-${ANO}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  }

  if (!estado) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-sm text-slate-600">
            A planilha ainda não está carregada nesta sessão.
          </p>
          <Button asChild className="mt-4">
            <Link to="/">Importar a planilha</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Plano de Contas"
        descricao="Clique na reduzida para abrir o Razão já filtrado de 01/01 a 31/12 do exercício"
        icone={ListTree}
        cor="azul"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo="Plano de Contas" />
            <BotaoExcel aoGerar={exportarExcel} />
            <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={exportar}>
              CSV
            </Button>
          </span>
        }
      />

      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Contas no plano"
          valor={contas.length.toLocaleString('pt-BR')}
          detalhe="com reduzida"
          cor="cinza"
        />
        <Indicador
          rotulo="Analíticas"
          valor={analiticas.toLocaleString('pt-BR')}
          detalhe="recebem lançamento"
          cor="indigo"
        />
        <Indicador
          rotulo="Com movimento"
          valor={comMovimento.toLocaleString('pt-BR')}
          detalhe={`exercício ${ANO}`}
          cor="verde"
        />
        <Indicador
          rotulo="Mostrando"
          valor={filtradas.length.toLocaleString('pt-BR')}
          detalhe="após o filtro"
          cor="azul"
        />
      </div>

      <Card className="mb-2">
        <CardContent className="flex flex-wrap items-end gap-2 py-2">
          <div className="min-w-[220px] flex-1">
            <Label className="text-[10px] uppercase text-slate-500">Buscar conta</Label>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-400" />
              <Input
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
                placeholder="reduzida, código ou nome — ex.: 463, BANCO, 1.1.01"
                className="h-7 pl-5 text-[11px]"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[10px] text-slate-600">
            <input
              type="checkbox"
              checked={soComMovimento}
              onChange={(e) => setSoComMovimento(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            só contas com movimento
          </label>
        </CardContent>
      </Card>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="max-h-[70vh] overflow-auto">
          <table className="tabela-sistema w-full min-w-[820px] text-[10px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="text-left">Conta contábil</th>
                <th className="text-right">Reduzida</th>
                <th className="text-left">Descrição</th>
                <th className="text-center">Tipo</th>
                <th className="text-right">Débito</th>
                <th className="text-right">Crédito</th>
                <th className="text-right">Saldo (C−D)</th>
                <th className="text-right">Lanç.</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[11px] text-slate-500">
                    Nenhuma conta encontrada para "{termo}".
                  </td>
                </tr>
              )}
              {filtradas.map((c) => (
                <tr key={`${c.codigo}-${c.reduzida}`} className={c.sintetica ? 'bg-slate-50' : ''}>
                  <td
                    className="whitespace-nowrap font-mono text-[9px] text-slate-500"
                    style={{ paddingLeft: `${4 + (c.codigo.split('.').length - 1) * 6}px` }}
                  >
                    {c.codigo}
                  </td>
                  <td className="text-right font-mono font-semibold text-slate-800">
                    {/* O CLIQUE: leva ao razão já consultado e filtrado no exercício. */}
                    <ContaLink
                      reduzida={c.reduzida}
                      sintetica={c.sintetica}
                      de={`${ANO}-01-01`}
                      ate={`${ANO}-12-31`}
                    />
                  </td>
                  <td className="max-w-[320px] truncate" title={c.descricao}>
                    {c.descricao}
                  </td>
                  <td className="text-center text-[8.5px] text-slate-500">
                    {c.sintetica ? 'sint.' : 'anal.'}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono text-slate-600">
                    {c.debito === 0 ? '—' : moeda(c.debito)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono text-slate-600">
                    {c.credito === 0 ? '—' : moeda(c.credito)}
                  </td>
                  <td
                    className={`whitespace-nowrap text-right font-mono font-semibold ${
                      c.saldo === 0
                        ? 'text-slate-300'
                        : c.saldo > 0
                          ? 'text-slate-900'
                          : 'text-violet-700'
                    }`}
                  >
                    {c.saldo === 0 ? '—' : moeda(c.saldo)}
                  </td>
                  <td className="text-right font-mono text-[9px] text-slate-500">
                    {c.movimentos || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="mt-2 text-center text-[9px] text-slate-400">
        Clique em qualquer reduzida analítica para abrir o Razão daquela conta, já filtrado de
        01/01/{ANO} a 31/12/{ANO}. As sintéticas não abrem razão: elas não recebem lançamento, são a
        soma das filhas.
      </p>
    </div>
  )
}
