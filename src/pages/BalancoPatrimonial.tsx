// BALANÇO PATRIMONIAL — Ativo × Passivo, do movimento do exercício.
//
// Montado sobre o Plano de Contas, pela hierarquia:
//   1.xx  → ATIVO        2.xx → PASSIVO (e Patrimônio Líquido, quando houver)
// As contas sintéticas (.00000) somam as analíticas; a reduzida da sintética é
// desprezada, porque sintética não recebe lançamento.
//
// LIMITE DECLARADO, e é importante: a planilha guarda MOVIMENTO, não saldo de
// abertura. Portanto este balanço é do MOVIMENTO do exercício (débito, crédito e o
// saldo resultante). Para o balanço fechado de 2026 seria preciso o saldo inicial de
// 01/01/2026 — que pode ser informado no Balancete e é reaproveitado aqui.
//
// O resultado do exercício NÃO é calculado aqui: ele depende de encerrar as contas de
// resultado (3.x) contra o Patrimônio Líquido, e isso só faz sentido com o exercício
// completo. Deixo o total do Resultado à vista, para você conferir.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Download, Landmark, Search } from 'lucide-react'
import { toast } from 'sonner'
import {
  useApp,
  calcularBalancete,
  lerSaldoInicial,
  filtraBalancete,
  moedaBR,
  useLivro,
  resolverSaldoInicial,
  revisaoSaldos,
  lerApelidoSalvo,
} from '@/lib/engine'
import { Cabecalho, Indicador } from '@/components/Padrao'
import TotaisOrigens from '@/components/TotaisOrigens'
import BotaoPdf from '@/components/BotaoPdf'
import BotaoExcel from '@/components/BotaoExcel'
import ContaLink from '@/components/ContaLink'
import { baixarExcel, nomeComData, num, type AbaExcel } from '@/lib/excel'

function moeda(v: number, casas: number): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })
}

export default function BalancoPatrimonial() {
  const { estado, decisoes } = useApp()
  const [de, setDe] = useState('2026-01-01')
  const [ate, setAte] = useState('2026-12-31')
  const [busca, setBusca] = useState('')
  const [semDecimais, setSemDecimais] = useState(false)
  const casas = semDecimais ? 0 : 2

  // RESOLVEDOR ÚNICO — o mesmo que o Balancete e o Razão usam. Antes o Balanço lia só
  // a gaveta legada, então o saldo informado na tela de Saldo Inicial não aparecia aqui.
  const [revSaldo, setRevSaldo] = useState(() => revisaoSaldos())
  const saldos = useMemo(
    () => resolverSaldoInicial(lerApelidoSalvo(), Number(de.slice(0, 4))).saldos,
    [de, revSaldo],
  )

  useEffect(() => {
    const reler = () => setRevSaldo(revisaoSaldos())
    window.addEventListener('saldos-mudaram', reler)
    window.addEventListener('storage', reler)
    return () => {
      window.removeEventListener('saldos-mudaram', reler)
      window.removeEventListener('storage', reler)
    }
  }, [])

  // LIVRO ÚNICO: o balanço soma todos os lotes, não só o extrato bancário.
  const { livro } = useLivro(estado, decisoes)

  const balancete = useMemo(() => {
    if (!estado) return null
    // O SALDO INICIAL entra como 6º argumento: sem ele o Balanço mostrava só o
    // movimento do período e a abertura do Ativo/Passivo desaparecia.
    return calcularBalancete(estado, decisoes, { de, ate }, true, livro.lancamentos, saldos)
  }, [estado, decisoes, de, ate, livro.lancamentos, saldos])

  if (!estado || !balancete) {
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

  const ativo = filtraBalancete(
    balancete.linhas.filter((l) => l.classe === 'Ativo'),
    busca,
  )
  const passivo = filtraBalancete(
    balancete.linhas.filter((l) => l.classe === 'Passivo'),
    busca,
  )
  const resultado = balancete.linhas.filter((l) => l.classe === 'Resultado')

  const totalAtivo = balancete.linhas
    .filter((l) => l.codigo === '1.0.00.00.00000')
    .reduce((a, l) => a + l.saldo, 0)
  const totalPassivo = balancete.linhas
    .filter((l) => l.codigo === '2.0.00.00.00000')
    .reduce((a, l) => a + l.saldo, 0)
  const totalResultado = resultado
    .filter((l) => l.codigo === '3.0.00.00.00000')
    .reduce((a, l) => a + l.saldo, 0)

  function exportar(): void {
    const cab = ['Grupo', 'Código', 'Descrição', 'Reduzida', 'Débito', 'Crédito', 'Saldo (C-D)']
    const linha = (grupo: string, l: (typeof ativo)[number]) => [
      grupo,
      l.codigo,
      `"${l.descricao.replace(/"/g, '""')}"`,
      l.reduzida === null ? '' : String(l.reduzida),
      l.debito.toFixed(2).replace('.', ','),
      l.credito.toFixed(2).replace('.', ','),
      l.saldo.toFixed(2).replace('.', ','),
    ]
    const corpo = [
      ...ativo.map((l) => linha('ATIVO', l)),
      ...passivo.map((l) => linha('PASSIVO', l)),
      ...resultado.map((l) => linha('RESULTADO', l)),
    ]
    const csv = ['\ufeff' + cab.join(';'), ...corpo.map((l) => l.join(';'))].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `balanco-patrimonial-${de}_${ate}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${corpo.length} contas exportadas`)
  }

  // EXCEL do balanço: uma aba para o Ativo e outra para o Passivo, mais o resumo.
  // O Ativo e o Passivo vão em abas separadas porque cada um tem o seu total — juntos
  // numa aba só o total geral confundiria a leitura.
  function exportarExcel(): void {
    const colunas = [
      { titulo: 'Código', largura: 20 },
      { titulo: 'Descrição', largura: 52 },
      { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' as const },
      { titulo: 'Débito', largura: 18, tipo: 'moeda' as const },
      { titulo: 'Crédito', largura: 18, tipo: 'moeda' as const },
      { titulo: 'Saldo (C−D)', largura: 18, tipo: 'moeda' as const },
    ]
    const linhaDe = (l: (typeof ativo)[number]) => [
      l.codigo,
      l.descricao,
      l.reduzida ?? null,
      num(l.debito),
      num(l.credito),
      num(l.saldo),
    ]
    const soma = (lista: typeof ativo) => ({
      debito: lista.reduce((a, l) => a + l.debito, 0),
      credito: lista.reduce((a, l) => a + l.credito, 0),
      saldo: lista.reduce((a, l) => a + l.saldo, 0),
    })
    const sAtivo = soma(ativo)
    const sPassivo = soma(passivo)
    const sResultado = soma(resultado)

    const abas: AbaExcel[] = [
      {
        nome: 'Ativo',
        titulo: 'Balanço Patrimonial — ATIVO',
        subtitulo: `${de} a ${ate}${busca ? ` · filtro "${busca}"` : ''}`,
        colunas,
        linhas: ativo.map(linhaDe),
        total: [
          '',
          'TOTAL DO ATIVO',
          '',
          num(sAtivo.debito),
          num(sAtivo.credito),
          num(sAtivo.saldo),
        ],
      },
      {
        nome: 'Passivo',
        titulo: 'Balanço Patrimonial — PASSIVO',
        subtitulo: `${de} a ${ate}${busca ? ` · filtro "${busca}"` : ''}`,
        colunas,
        linhas: passivo.map(linhaDe),
        total: [
          '',
          'TOTAL DO PASSIVO',
          '',
          num(sPassivo.debito),
          num(sPassivo.credito),
          num(sPassivo.saldo),
        ],
      },
      {
        nome: 'Resultado',
        titulo: 'Balanço Patrimonial — RESULTADO (contas 3.x)',
        subtitulo: 'Não encerradas contra o Patrimônio Líquido',
        colunas,
        linhas: resultado.map(linhaDe),
        total: [
          '',
          'TOTAL DO RESULTADO',
          '',
          num(sResultado.debito),
          num(sResultado.credito),
          num(sResultado.saldo),
        ],
      },
      {
        nome: 'Resumo',
        titulo: 'Balanço Patrimonial — conferência',
        subtitulo: `${de} a ${ate}`,
        colunas: [
          { titulo: 'Grupo', largura: 20 },
          { titulo: 'Débito', largura: 20, tipo: 'moeda' },
          { titulo: 'Crédito', largura: 20, tipo: 'moeda' },
          { titulo: 'Saldo (C−D)', largura: 20, tipo: 'moeda' },
        ],
        linhas: [
          ['ATIVO (1.x)', num(sAtivo.debito), num(sAtivo.credito), num(sAtivo.saldo)],
          ['PASSIVO (2.x)', num(sPassivo.debito), num(sPassivo.credito), num(sPassivo.saldo)],
          [
            'RESULTADO (3.x)',
            num(sResultado.debito),
            num(sResultado.credito),
            num(sResultado.saldo),
          ],
        ],
        total: [
          'ATIVO + PASSIVO',
          num(sAtivo.debito + sPassivo.debito),
          num(sAtivo.credito + sPassivo.credito),
          num(sAtivo.saldo + sPassivo.saldo),
        ],
      },
    ]

    baixarExcel(abas, nomeComData(`Balanco Patrimonial ${de} a ${ate}`))
    toast.success('Balanço exportado em Excel — Ativo, Passivo, Resultado e Resumo')
  }

  function Tabela({ dados, titulo, cor }: { dados: typeof ativo; titulo: string; cor: string }) {
    const max = Math.max(...dados.map((l) => Math.abs(l.saldo)), 1)
    return (
      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            {titulo}
          </h2>
          <span className="text-[10px] text-slate-500">{dados.length} contas</span>
        </header>
        <div className="max-h-[52vh] overflow-auto">
          <table className="tabela-sistema w-full min-w-[560px] text-[10px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="text-left">Código</th>
                <th className="text-left">Descrição</th>
                <th className="text-right">Red.</th>
                <th className="text-right">Saldo (C−D)</th>
                <th className="w-[22%]"> </th>
              </tr>
            </thead>
            <tbody>
              {dados.map((l) => (
                <tr key={l.codigo} className={l.sintetica ? 'bg-slate-50 font-semibold' : ''}>
                  <td
                    className="whitespace-nowrap font-mono text-[9px] text-slate-500"
                    style={{ paddingLeft: `${4 + (l.nivel - 1) * 7}px` }}
                  >
                    {l.codigo}
                  </td>
                  <td className="max-w-[280px] truncate" title={l.descricao}>
                    {l.descricao}
                  </td>
                  <td className="text-right font-mono text-slate-500">
                    {/* Clique na reduzida → abre o Razão, perguntando o período. */}
                    <ContaLink
                      reduzida={l.reduzida}
                      sintetica={l.sintetica}
                      descricao={l.descricao}
                    />
                  </td>
                  <td
                    className={`whitespace-nowrap text-right font-mono ${
                      l.saldo < 0
                        ? 'text-indigo-700'
                        : l.saldo > 0
                          ? 'text-amber-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {l.saldo === 0 ? '—' : moeda(l.saldo, casas)}
                  </td>
                  <td className="pr-2">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${cor}`}
                        style={{
                          width: `${Math.max(1, Math.round((Math.abs(l.saldo) / max) * 100))}%`,
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )
  }

  return (
    <div className="w-full px-2 py-2">
      <Cabecalho
        titulo="Balanço Patrimonial"
        descricao={`Movimento do exercício ${de.slice(0, 4)} · Ativo e Passivo somados pela hierarquia do plano`}
        icone={Landmark}
        cor="indigo"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo="Balanco Patrimonial" />
            <BotaoExcel aoGerar={exportarExcel} />
            <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={exportar}>
              <Download className="mr-1 h-3 w-3" /> CSV
            </Button>
          </span>
        }
      />

      <Card className="mb-2">
        <CardContent className="flex flex-wrap items-end gap-2 py-2">
          <div>
            <Label className="text-[10px] uppercase text-slate-500">De</Label>
            <Input
              type="date"
              value={de}
              onChange={(e) => setDe(e.target.value)}
              className="h-7 w-[130px] text-[11px]"
            />
          </div>
          <div>
            <Label className="text-[10px] uppercase text-slate-500">Até</Label>
            <Input
              type="date"
              value={ate}
              onChange={(e) => setAte(e.target.value)}
              className="h-7 w-[130px] text-[11px]"
            />
          </div>
          <div className="min-w-[160px] flex-1">
            <Label className="text-[10px] uppercase text-slate-500">Buscar conta</Label>
            <div className="relative">
              <Search className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="reduzida, código ou nome"
                className="h-7 pl-5 text-[11px]"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[10px] text-slate-600">
            <input
              type="checkbox"
              checked={semDecimais}
              onChange={(e) => setSemDecimais(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            sem centavos
          </label>
          {Object.keys(saldos).length > 0 && (
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] text-amber-800">
              {Object.keys(saldos).length} saldos iniciais gravados (informados no Balancete)
            </span>
          )}
        </CardContent>
      </Card>

      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Ativo"
          valor={moeda(totalAtivo, casas)}
          detalhe="saldo credor − devedor"
          cor="indigo"
        />
        <Indicador
          rotulo="Passivo"
          valor={moeda(totalPassivo, casas)}
          detalhe="inclui patrimônio líquido"
          cor="ambar"
        />
        <Indicador
          rotulo="Resultado do exercício"
          valor={moeda(totalResultado, casas)}
          detalhe="contas 3.x (não encerradas)"
          cor="esmeralda"
        />
        <Indicador
          rotulo="Conferência"
          valor={Math.abs(totalAtivo + totalPassivo) < 0.005 ? 'Fecha' : 'Não fecha'}
          detalhe={`Ativo + Passivo = ${moeda(totalAtivo + totalPassivo, casas)}`}
          cor={Math.abs(totalAtivo + totalPassivo) < 0.005 ? 'verde' : 'rosa'}
        />
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        <Tabela dados={ativo} titulo="ATIVO (1.x)" cor="bg-indigo-500" />
        <Tabela dados={passivo} titulo="PASSIVO (2.x)" cor="bg-amber-500" />
      </div>

      <p className="mt-2 text-center text-[9px] text-slate-400">
        O balanço é do movimento do período. Para o balanço fechado do exercício, informe o saldo
        inicial de 01/01 em Balancete → Saldo inicial. O resultado do exercício só entra no
        Patrimônio Líquido depois do encerramento das contas 3.x.
      </p>
    </div>
  )
}
