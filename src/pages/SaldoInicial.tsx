// TELA DE SALDO INICIAL POR EMPRESA — PELA CONTA ANALÍTICA
//
// Pedido: "uma tela de importação do saldo inicial por empresa — VB o seu saldo,
// ALL o seu saldo, ALENA o seu saldo. A partir deste saldo alimenta todo o sistema.
// E quando fechar 31/12/2026 ele gera um saldo para o outro ano como inicial 2027."
// Depois: "TERÁ QUE FAZER PELA ANALÍTICA E INCLUIR NO SALDO."
//
// COMO O ARQUIVO DO ALBERTO VEM (conferido no "RELATORIO DE SALDOS", 695 linhas)
//   A | Conta Contábil      ex.: 1.1.01.02.00002
//   B | Descrição           ex.: BANCO ITAU S.A
//   C | Saldo Inicial       ex.: 64669.67   (negativo = credor)
//
//   • Vêm as SINTÉTICAS (terminam em .00000) e as ANALÍTICAS (.00001, .00002…).
//     Somar as duas duplicaria tudo — o arquivo fecha em 0,00 justamente porque
//     soma sintética + analítica.
//   • ENTÃO: só as ANALÍTICAS entram. A sintética é a soma das filhas, e o sistema
//     já faz essa soma pela hierarquia do plano.
//   • A chave gravada é o CÓDIGO contábil; ao gravar, ele é convertido para a
//     REDUZIDA (que é como o plano indexa os lançamentos). Sem correspondência, o
//     código é mantido — o valor nunca é perdido em silêncio.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import {
  CalendarCheck,
  Download,
  Info,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react'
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
  gravarApelido,
  saldoDe,
  gravarSaldoDe,
  anosComSaldo,
  apagarAno,
  converterCodigosParaReduzida,
  totalSaldo,
  apurarFechamento,
  jaFechado,
  gravarFechamento,
  lerFechamentos,
  removerFechamento,
  marcarSaldosAlterados,
  normalizarConta,
  normalizarValor,
  acharColunas,
  ehSintetica,
  paraReduzidasChave,
  descricaoDaConta,
  chaveDeSaldo,
  partesDaChave,
  baixarBlob,
  filtrarPeriodo,
  revisaoSaldos,
  resumoSaldos,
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
  // REVISÃO DOS SALDOS: quando algo grava saldo (esta tela, o fechamento, outra aba,
  // ou o botão do Dashboard), o número muda e a tela relê. Era o que faltava para o
  // saldo não "sumir": antes ela lia uma vez só, na abertura.
  const [revisao, setRevisao] = useState(() => revisaoSaldos())
  useEffect(() => {
    const reler = () => setRevisao(revisaoSaldos())
    window.addEventListener('saldos-mudaram', reler)
    window.addEventListener('storage', reler)
    const t = window.setInterval(() => {
      const n = revisaoSaldos()
      setRevisao((atual) => (n !== atual ? n : atual))
    }, 2000)
    return () => {
      window.removeEventListener('saldos-mudaram', reler)
      window.removeEventListener('storage', reler)
      window.clearInterval(t)
    }
  }, [])

  // RELÊ O SALDO QUANDO A REVISÃO MUDA.
  //
  // É esta linha que conserta o "o saldo inicial sumiu": qualquer gravação — daqui ou
  // de outra aba, do fechamento ou do botão do Dashboard — faz a tela buscar de novo
  // do armazenamento, em vez de continuar mostrando o que leu na abertura.
  useEffect(() => {
    setSaldos(saldoDe(empresa, ano))
  }, [revisao, empresa, ano])
  const [novaConta, setNovaConta] = useState('')
  const [novoValor, setNovoValor] = useState('')
  const [fechando, setFechando] = useState(false)
  // Botão "Atualizar saldo": enquanto relê e converte.
  const [atualizando, setAtualizando] = useState(false)

  // ---------------------------------------------------------------------
  // ESTADO DA GRAVAÇÃO — o que faltava para ele saber se salvou
  // ---------------------------------------------------------------------
  // Reclamação dele: "precisa uma mensagem, um botão para confirmar que gravou os
  // saldos no banco de dados; o sistema não está mostrando se gravou, ele permite
  // apenas importar mas não tem onde salvar."
  //
  // O defeito era este: ao importar o arquivo, o saldo ia só para a TELA
  // (`setSaldos`). Nada era gravado. E nada avisava que faltava gravar — a tela
  // mostrava os valores como se já estivessem salvos. Quem importasse e saísse
  // perdia tudo, achando que tinha gravado.
  //
  // Agora há três estados explícitos, cada um com a sua faixa na tela:
  //   'inicial'  → nada importado nesta sessão
  //   'pendente' → importado, mas AINDA NÃO GRAVADO (faixa âmbar + botão grande)
  //   'gravado'  → gravado no banco, com hora e quantidade (faixa verde)
  const [gravacao, setGravacao] = useState<{
    estado: 'inicial' | 'pendente' | 'gravado'
    quando?: string
    contas?: number
    liquido?: number
  }>({ estado: 'inicial' })
  // Quantas sintéticas foram descartadas na última leitura (relatório honesto).
  const [descartadas, setDescartadas] = useState(0)
  // Confirmação antes de gravar: o sistema só grava com a concordância dele, e diz
  // se o saldo fecha em 0,00 ou se há diferença a assumir.
  const [confirmando, setConfirmando] = useState<{
    liquido: number
    contas: number
    devedor: number
    credor: number
  } | null>(null)

  const empresas = apelidosDisponiveis()
  const plano = estado?.planoContas ?? []
  const totais = useMemo(() => totalSaldo(saldos), [saldos])
  const anos = anosComSaldo(empresa)
  const fechado = jaFechado(empresa, ano)

  // Movimento do ano desta empresa — todos os lotes que têm empresa marcada.
  const doAno = useMemo(() => {
    const doPeriodo = filtrarPeriodo(livro.lancamentos, `${ano}-01-01`, `${ano}-12-31`)
    return doPeriodo.filter((l) => !l.empresa || l.empresa === empresa)
  }, [livro.lancamentos, ano, empresa])

  function trocarEmpresa(e: string): void {
    setEmpresa(e)
    gravarApelido(e)
    setSaldos(saldoDe(e, ano))
  }

  function trocarAno(a: number): void {
    setAno(a)
    setSaldos(saldoDe(empresa, a))
  }

  // Pede a concordância ANTES de gravar. Se o saldo fecha em 0,00, confirma que está
  // correto; se sobrou diferença, ele decide se finaliza o encerramento com ela.
  function pedirConfirmacao(): void {
    const convertido = paraReduzidasChave(saldos, plano)
    const t = totalSaldo(convertido)
    if (t.contas === 0) {
      toast.error('Não há saldo para gravar.')
      return
    }
    setConfirmando({
      liquido: t.liquido,
      contas: t.contas,
      devedor: t.devedor,
      credor: t.credor,
    })
  }

  function confirmarGravacao(): void {
    const convertido = paraReduzidasChave(saldos, plano)
    gravarSaldoDe(empresa, ano, convertido)
    setSaldos(convertido)
    const t = totalSaldo(convertido)
    setConfirmando(null)
    // Confirmação na tela, com hora: é a prova de que gravou, e não só leu.
    setGravacao({
      estado: 'gravado',
      quando: new Date().toISOString(),
      contas: t.contas,
      liquido: t.liquido,
    })
    // Avisa o sistema inteiro: Balancete, Balanço, DRE e Razão releem este saldo.
    marcarSaldosAlterados()
    toast.success(
      `✓ GRAVADO no banco — ${empresa} ${ano} · ${t.contas} contas · líquido ${moeda(t.liquido)}`,
      { duration: 6000 },
    )
  }

  function adicionar(): void {
    const c = normalizarConta(novaConta)
    if (c === null) {
      toast.error('Informe a conta: código (1.1.01.02.00002) ou reduzida (463).')
      return
    }
    if (ehSintetica(c)) {
      toast.error('Esta é uma conta sintética — ela soma as filhas. Informe uma analítica.')
      return
    }
    setSaldos((s) => ({ ...s, [c]: normalizarValor(novoValor) }))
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

      // 1ª passada: descobre quais códigos se REPETEM (154 fornecedores usam
      // "2.1.01.01"). Para esses, a chave precisa levar a descrição — senão um
      // fornecedor sobrescreve o outro e o passivo não fecha com o ativo.
      const contagem = new Map<string, number>()
      for (let i = linhaCab + 1; i < aoa.length; i++) {
        const l = aoa[i] ?? []
        const c = normalizarConta(conta >= 0 ? l[conta] : l[0])
        if (c === null || ehSintetica(c)) continue
        contagem.set(c, (contagem.get(c) ?? 0) + 1)
      }

      const lidos: Record<string, number> = {}
      let sinteticas = 0
      let ignoradas = 0

      for (let i = linhaCab + 1; i < aoa.length; i++) {
        const l = aoa[i] ?? []
        const c = normalizarConta(conta >= 0 ? l[conta] : l[0])
        if (c === null) {
          ignoradas++
          continue
        }
        // SÓ a sintética (.00000) é descartada: ela é a soma das filhas.
        if (ehSintetica(c)) {
          sinteticas++
          continue
        }
        const descricao = String(l[1] ?? '')
        const repetido = (contagem.get(c) ?? 0) > 1
        const chave = chaveDeSaldo(c, descricao, repetido)
        lidos[chave] = normalizarValor(valor >= 0 ? l[valor] : l[2])
      }

      if (Object.keys(lidos).length === 0) {
        toast.error(
          'Não encontrei contas analíticas. O arquivo precisa de "Conta Contábil" e "Saldo Inicial".',
        )
        return
      }

      setSaldos(lidos)
      setDescartadas(sinteticas)
      // A LEITURA NÃO GRAVA. Marca como PENDENTE, para a tela pedir o clique em
      // "Gravar no saldo" — antes ela mostrava os valores como se já estivessem salvos.
      setGravacao({ estado: 'pendente' })
      const t = totalSaldo(lidos)
      const fornecedores = Object.keys(lidos).filter((k) => k.includes('#')).length
      toast.warning(
        `${Object.keys(lidos).length} contas lidas` +
          `${fornecedores ? ` (${fornecedores} fornecedores com o mesmo código)` : ''}` +
          ` · líquido ${moeda(t.liquido)} — AINDA NÃO GRAVADO. Clique em “Gravar no saldo”.`,
        { duration: 8000 },
      )

      // O total tem de fechar em zero (Ativo = Passivo). Se não fechar, avisa.
      if (Math.abs(t.liquido) > 0.02) {
        toast.warning(
          `Atenção: o líquido deu ${moeda(t.liquido)} em vez de 0,00 — confira se o arquivo é do mesmo exercício.`,
        )
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui ler o arquivo')
    }
  }

  function exportarModelo(): void {
    const aoa = [
      ['Conta Contábil', 'Descrição', 'Saldo Inicial'],
      ['1.1.01.01.00001', 'CAIXA ADM', 839229.59],
      ['1.1.01.02.00002', 'BANCO ITAU S.A', 64669.67],
      ['2.1.01.01.00001', 'FORNECEDORES', -125000.0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = [{ wch: 20 }, { wch: 34 }, { wch: 18 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'SaldoInicial')
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    baixarBlob(
      `modelo-saldo-inicial-${empresa}-${ano}.xlsx`,
      new Blob([out], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )
    toast.success('Modelo baixado — use apenas contas analíticas')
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
      gravarSaldoDe(empresa, ano + 1, r.saldoFinal)
      gravarFechamento({
        empresa,
        ano,
        quando: new Date().toISOString(),
        contas: r.contas,
        total: Object.values(r.saldoFinal).reduce((a, v) => a + v, 0),
      })
      toast.success(
        `Exercício ${ano} de ${empresa} fechado — ${r.contas} contas transportadas para ${ano + 1}`,
      )
      setAno(ano + 1)
      setSaldos(saldoDe(empresa, ano + 1))
    } finally {
      setFechando(false)
    }
  }

  // Lista ordenada: código contábil primeiro, depois reduzida.
  const lista = Object.entries(saldos)
    .map(([c, v]) => ({ chave: c, saldo: v }))
    .sort((a, b) => {
      const na = a.chave.includes('.')
      const nb = b.chave.includes('.')
      if (na !== nb) return na ? -1 : 1
      return a.chave.localeCompare(b.chave, 'pt-BR', { numeric: true })
    })

  // HISTÓRICO: o que tem SALDO gravado por ano (fonte: a própria loja de saldos) e o
  // que tem registro de fechamento. Antes a lista vinha só dos fechamentos, então um
  // ano criado em cascata por clique repetido aparecia como se fosse legítimo.
  const anosGravados = anosComSaldo(empresa)
  const fechamentos = lerFechamentos().filter((f) => f.empresa === empresa)
  const semPlano = plano.length === 0

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Saldo Inicial por Conta Analítica"
        descricao="Abertura por empresa e exercício — alimenta balancete, balanço, DRE e razão"
        icone={Wallet}
        cor="ambar"
        acoes={
          <span className="flex gap-1.5">
            {/* IMPORTAR SALDO ANTERIOR — pedido do Alberto:
                "insere aí um ícone importar saldo anterior para importar a planilha do
                 saldo inicial se precisar iniciar do zero."

                Por que um botão a mais, se já existe "Importar arquivo" embaixo: aquele
                fica no rodapé do cartão de abertura, depois da tabela de contas, e quando
                o saldo já está gravado a pessoa não o encontra. Este fica no CABEÇALHO,
                onde está a ação de começar — é o caminho para zerar e recomeçar.

                Diferença de comportamento, para não haver dúvida:
                  • Saldo anterior (aqui)  → LÊ o arquivo e SUBSTITUI o exercício aberto.
                  • Importar arquivo (embaixo) → o mesmo, mas junto ao seletor de empresa
                    e exercício, para quem está trabalhando a lista.
                Os dois chamam a mesma rotina de leitura; só o lugar muda. */}
            <Button
              size="sm"
              variant="outline"
              className="h-7 border-amber-300 text-[10px] text-amber-800 hover:bg-amber-50"
              onClick={() => {
                const ok = window.confirm(
                  `Importar o saldo inicial anterior para ${empresa} / ${ano}?\n\n` +
                    'Escolha o arquivo de saldos (RELATORIO DE SALDOS, com Conta Contábil, ' +
                    'Descrição e Saldo Inicial).\n\n' +
                    'O que está gravado neste exercício será SUBSTITUÍDO pelo conteúdo do ' +
                    'arquivo. Os outros exercícios e as outras empresas NÃO são afetados.',
                )
                if (ok) inputRef.current?.click()
              }}
              title="Importar a planilha do saldo inicial (contas e valores) para começar do zero neste exercício"
            >
              <Upload className="mr-1 h-3 w-3" /> Saldo anterior
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={exportarModelo}
            >
              <Download className="mr-1 h-3 w-3" /> Modelo
            </Button>
            {/* ATUALIZAR SALDO — pedido do Alberto:
                "coloca um botão atualizar saldo, para que o sistema entenda e atualize
                 sempre… para que se ocorrer de apagar um lote atualize com o botão e
                 volte os saldos."

                O que ele faz, e por que é diferente de "Gravar no saldo":
                  • GRAVAR NO SALDO  → grava o que está na tela (é o que o usuário vê).
                  • ATUALIZAR SALDO  → relê do armazenamento, converte os códigos
                    contábeis em reduzidas usando o Plano de Contas carregado, regrava e
                    reaplica a revisão — de modo que Balancete, Balanço e Razão passem a
                    ver o saldo na hora.

                É o botão que conserta o caso comum: o saldo foi importado SEM a planilha
                do movimento, ficou gravado por código (1.1.01.02.00002) e nada casava com
                os lançamentos, porque eles usam a reduzida (463). Depois de importar o
                movimento, um clique aqui traduz tudo e os saldos voltam a aparecer.
                Também serve depois de apagar um lote: relê e reposiciona. */}
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={() => {
                void (async () => {
                  setAtualizando(true)
                  try {
                    // 1) Traduz código -> reduzida com o Plano de Contas carregado.
                    const conv = converterCodigosParaReduzida(empresa, ano, plano)
                    // 2) Relê do armazenamento (fonte de verdade) e põe na tela.
                    const atual = saldoDe(empresa, ano)
                    setSaldos(atual)
                    // 3) Avisa o sistema inteiro para recalcular.
                    marcarSaldosAlterados()

                    const t = totalSaldo(atual)
                    if (t.contas === 0) {
                      toast.info(
                        `Nenhum saldo gravado para ${empresa} em ${ano}. Importe o arquivo de saldos.`,
                      )
                      return
                    }
                    const partes = [`${t.contas} contas com saldo`]
                    if (conv.convertidas > 0) {
                      partes.push(`${conv.convertidas} convertidas de código para reduzida`)
                    }
                    if (conv.semCorrespondencia > 0) {
                      partes.push(
                        `${conv.semCorrespondencia} sem correspondência no plano (mantidas pelo código)`,
                      )
                    }
                    if (semPlano) {
                      partes.push(
                        'planilha não carregada: o código não pôde ser traduzido — importe o movimento e clique de novo',
                      )
                    }
                    toast.success(`Saldo atualizado — ${partes.join(' · ')}`)
                  } finally {
                    setAtualizando(false)
                  }
                })()
              }}
              disabled={atualizando}
              title="Relê o saldo gravado, converte código contábil em reduzida e recalcula o sistema inteiro"
            >
              <RefreshCw className={`mr-1 h-3 w-3 ${atualizando ? 'animate-spin' : ''}`} />
              {atualizando ? 'Atualizando…' : 'Atualizar saldo'}
            </Button>
            <Button size="sm" className="h-7 text-[10px]" onClick={pedirConfirmacao}>
              <Save className="mr-1 h-3 w-3" /> Gravar no saldo
            </Button>
          </span>
        }
      />

      {/* ================= FAIXA DE ESTADO DA GRAVAÇÃO =================
          Era isto que não existia: a tela permitia importar e não dizia se gravou.
          Agora, ao terminar de ler o arquivo, aparece em âmbar "AINDA NÃO GRAVADO"
          com um botão grande; depois de gravar, vira verde "GRAVADO no banco" com a
          hora e o número de contas. */}
      {gravacao.estado === 'pendente' && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-amber-400 bg-amber-50 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[13px] font-bold text-white">
              !
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold leading-tight text-amber-900">
                Saldo importado, mas AINDA NÃO GRAVADO no banco
              </p>
              <p className="text-[10px] leading-snug text-amber-800">
                Os {totais.contas} valores estão só na tela. Se você sair agora, eles se perdem.
                Clique em <strong>Gravar no saldo</strong> para confirmar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={pedirConfirmacao}
            className="flex shrink-0 items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition hover:bg-amber-700"
          >
            <Save className="h-3.5 w-3.5" /> Gravar no saldo
          </button>
        </div>
      )}

      {gravacao.estado === 'gravado' && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5">
          <p className="flex min-w-0 items-center gap-1.5 text-[10.5px] leading-snug text-emerald-900">
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
              ✓
            </span>
            <span>
              <strong>Gravado no banco</strong> — {empresa} / {ano} · {gravacao.contas ?? 0} contas
              · líquido {moeda(gravacao.liquido ?? 0)}
              {gravacao.quando ? (
                <span className="text-emerald-700">
                  {' '}
                  · {new Date(gravacao.quando).toLocaleString('pt-BR')}
                </span>
              ) : null}
            </span>
          </p>
          <button
            type="button"
            onClick={pedirConfirmacao}
            className="shrink-0 rounded border border-emerald-400 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            gravar de novo
          </button>
        </div>
      )}

      {/* CONFIRMAÇÃO ANTES DE GRAVAR.
          Se o líquido é 0,00, confirma que o saldo está correto. Se sobrou
          diferença, ele decide se finaliza o encerramento com ela. */}
      {confirmando && (
        <Card
          className={`mb-2 ${
            Math.abs(confirmando.liquido) < 0.02
              ? 'border-emerald-300 bg-emerald-50/70'
              : 'border-amber-300 bg-amber-50/80'
          }`}
        >
          <CardContent className="py-2.5">
            <p className="text-[11.5px] font-bold text-slate-800">
              {Math.abs(confirmando.liquido) < 0.02
                ? `Saldo correto: recebimentos = pagamentos (líquido 0,00)`
                : `Atenção: sobrou uma diferença de ${moeda(confirmando.liquido)}`}
            </p>
            <p className="mt-0.5 text-[10px] leading-snug text-slate-600">
              {confirmando.contas} contas · devedor {moeda(confirmando.devedor)} · credor{' '}
              {moeda(confirmando.credor)} · empresa <strong>{empresa}</strong>, exercício{' '}
              <strong>{ano}</strong>.
              {Math.abs(confirmando.liquido) < 0.02
                ? ' Confirma que este saldo está correto e que posso gravar no banco?'
                : ' Deseja finalizar o encerramento com esta diferença, ou voltar e corrigir?'}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Button size="sm" className="h-7 text-[10px]" onClick={confirmarGravacao}>
                <Save className="mr-1 h-3 w-3" />
                {Math.abs(confirmando.liquido) < 0.02
                  ? 'Sim, gravar no banco'
                  : 'Finalizar com a diferença'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[10px]"
                onClick={() => setConfirmando(null)}
              >
                Não, voltar e corrigir
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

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
                      ? 'orbe-acento text-white'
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
                <span className="text-[9px] text-slate-400">gravado: {anos.join(', ')}</span>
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

      <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          rotulo="Contas analíticas"
          valor={String(lista.length)}
          detalhe={`${totais.contas} com saldo ≠ 0 · ${empresa} ${ano}`}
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
          cor={Math.abs(totais.liquido) < 0.005 ? 'verde' : 'rosa'}
        />
      </div>

      <Card className="mb-2 border-amber-200 bg-amber-50/60">
        <CardContent className="flex items-start gap-2 py-2 text-[10.5px] text-amber-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Lido <strong>somente pelas contas analíticas</strong> (as que recebem lançamento). As
            sintéticas, que terminam em <code>.00000</code>, são ignoradas — elas são a soma das
            filhas, e o sistema já faz essa soma pela hierarquia do plano.
            {descartadas > 0 && ` Nesta última leitura: ${descartadas} sintéticas ignoradas.`}
          </span>
        </CardContent>
      </Card>

      {semPlano && (
        <Card className="mb-2 border-rose-200 bg-rose-50/70">
          <CardContent className="py-2 text-[10.5px] text-rose-800">
            A planilha do movimento não está carregada, então eu não consigo converter o código
            contábil para a reduzida. O saldo será gravado pelo código e convertido quando você
            importar a planilha e gravar de novo.
          </CardContent>
        </Card>
      )}

      <div className="grid gap-2 lg:grid-cols-3">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Saldo por conta analítica — {empresa} {ano}
            </h2>
            <div className="flex items-center gap-1">
              <Input
                value={novaConta}
                onChange={(e) => setNovaConta(e.target.value)}
                placeholder="1.1.01.02.00002"
                className="h-6 w-[130px] text-[10px]"
              />
              <Input
                value={novoValor}
                onChange={(e) => setNovoValor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') adicionar()
                }}
                placeholder="saldo"
                className="h-6 w-[92px] text-[10px]"
              />
              <Button size="sm" className="h-6 px-1.5 text-[10px]" onClick={adicionar}>
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </header>

          <div className="max-h-[52vh] overflow-auto">
            <table className="tabela-sistema w-full min-w-[620px] text-[10px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Conta contábil</th>
                  <th className="text-right">Reduzida</th>
                  <th className="text-left">Descrição</th>
                  <th className="text-right">Saldo inicial</th>
                  <th className="text-center">Nat.</th>
                  <th className="w-6"> </th>
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[11px] text-slate-500">
                      Nenhum saldo para {empresa} em {ano}. Importe o arquivo ou digite acima.
                    </td>
                  </tr>
                )}
                {lista.map((l) => {
                  const { codigo } = partesDaChave(l.chave)
                  const cod = codigo.includes('.') ? codigo : null
                  const reduzida = cod
                    ? (plano.find((c) => String(c.conta ?? '').trim() === cod)?.reduzida ?? null)
                    : Number(codigo)
                  const desc = descricaoDaConta(l.chave, plano)
                  return (
                    <tr key={l.chave}>
                      <td className="whitespace-nowrap font-mono text-[9px] text-slate-600">
                        {cod ?? '—'}
                      </td>
                      <td className="text-right font-mono font-semibold text-slate-800">
                        {reduzida ?? '—'}
                      </td>
                      <td className="max-w-[260px] truncate" title={desc ?? ''}>
                        {desc ?? '—'}
                      </td>{' '}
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
                          onClick={() => remover(l.chave)}
                          className="text-slate-300 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td colSpan={3} className="px-2 py-1 text-[10px] uppercase text-slate-700">
                    {totais.contas} contas
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    {moeda(totais.liquido)}
                  </td>
                  <td colSpan={2} className="px-2 text-[9px] text-slate-500">
                    líquido
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <CalendarCheck className="h-3.5 w-3.5" /> Fechamento do exercício
            </h2>
          </header>
          <div className="space-y-2 p-2.5">
            <p className="text-[10.5px] leading-snug text-slate-600">
              Apura o saldo final de cada conta em <strong>31/12/{ano}</strong> (inicial + movimento
              de todos os lotes) e grava como inicial de <strong>{ano + 1}</strong>.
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
                {ano} já fechado em {new Date(fechado.quando).toLocaleDateString('pt-BR')} —{' '}
                {fechado.contas} contas transportadas. Fechar de novo substitui {ano + 1}.
              </p>
            )}

            <Button
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={fechar}
              disabled={fechando}
            >
              <CalendarCheck className="mr-1 h-3 w-3" /> Fechar {ano} e abrir {ano + 1}
            </Button>

            <p className="text-[9.5px] leading-snug text-amber-800">
              O fechamento <strong>não encerra as contas de resultado (3.x)</strong> contra o
              patrimônio líquido — transporta o saldo como está. O encerramento é decisão contábil e
              precisa da conta de lucros/prejuízos indicada por você.
            </p>

            {anosGravados.length > 0 && (
              <div className="border-t border-slate-200 pt-1.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Exercícios com saldo gravado — {empresa}
                </p>
                <ul className="mt-0.5 space-y-0.5 text-[9.5px] text-slate-600">
                  {anosGravados.map((a) => {
                    const contas = Object.keys(saldoDe(empresa, a)).length
                    const fech = fechamentos.find((f) => f.ano === a)
                    return (
                      <li key={a} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => trocarAno(a)}
                            className={`font-mono text-[10px] ${
                              a === ano
                                ? 'font-bold text-indigo-700 underline'
                                : 'text-slate-700 hover:underline'
                            }`}
                            title={`Abrir o exercício ${a}`}
                          >
                            {a}
                          </button>
                          <span className="text-slate-500">
                            {contas} contas
                            {fech ? ' · fechado' : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const ok = window.confirm(
                              `Apagar o saldo de ${empresa} em ${a}?\n\n${contas} contas serão removidas do exercício ${a}.` +
                                (fech
                                  ? '\nO registro de fechamento deste ano também será apagado.'
                                  : '') +
                                '\n\nOs outros exercícios NÃO são afetados. Esta ação não volta atrás.',
                            )
                            if (!ok) return
                            const apagadas = apagarAno(empresa, a)
                            removerFechamento(empresa, a)
                            marcarSaldosAlterados()
                            toast.success(`${a} apagado — ${apagadas} contas removidas`)
                            // Se apagou o ano que estava aberto, volta para o mais antigo
                            // que ainda existe (ou 2026, se não sobrou nenhum).
                            const restantes = anosComSaldo(empresa)
                            if (a === ano) trocarAno(restantes[0] ?? 2026)
                          }}
                          className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700 transition hover:bg-rose-100"
                          title={`Apagar o saldo de ${a}`}
                        >
                          <Trash2 className="mr-0.5 inline h-2.5 w-2.5" />
                          apagar
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-1 text-[9px] leading-snug text-slate-500">
                  Apagar um exercício não mexe nos outros. Use quando um fechamento foi feito mais
                  de uma vez e criou anos em cascata.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <p className="mt-2 text-center text-[9px] text-slate-400">
        Gravado por empresa e por ano — VB, ALL e ALENA separados. Importou qualquer lote, o
        fechamento recalcula com o movimento novo.
      </p>
    </div>
  )
}
