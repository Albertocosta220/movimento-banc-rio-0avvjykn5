// TELA DE RAZÃO CONTÁBIL
//
// Conceito conferido na norma contábil: o Livro Razão mostra, conta por conta, o
// movimento a débito e a crédito, com data, contrapartida, histórico e o saldo
// depois de cada lançamento — sempre com indicação D (devedor) ou C (credor).
//
// REGRA DO ALBERTO (é a leitura correta da partida dobrada):
//   • consulta-se UMA ou VÁRIAS contas; o razão busca todos os lançamentos em que a
//     conta aparece como Partida (AD) OU como Contra (AE) — os dois lados;
//   • conta na PARTIDA  → valor em RECEBIMENTO, contrapartida = a conta do Contra;
//   • conta no CONTRA   → valor em PAGAMENTOS, contrapartida = a conta da Partida;
//   • Saldo Final = Saldo Inicial + Recebimentos − Pagamentos, linha a linha;
//   • Saldo Inicial = saldo de 31/12/2025; sem ele, 0,00 — nunca inventado.
//   • várias contas: cada uma totalizada em separado, na sequência pedida, e um
//     total geral no fim.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { BookOpen, Download, Info, Plus, Search, Trash2, Wallet } from 'lucide-react'
import {
  useApp,
  indexarContasRazao,
  calcularRazaoMultiplas,
  lerSaldosIniciais,
  gravarSaldosIniciais,
  razaoCSV,
  real,
  realNum,
  dataBR,
  resolverSaldoInicial,
  revisaoSaldos,
  lerApelidoSalvo,
  bdResolvida,
  type SaldosIniciais,
} from '@/lib/engine'
import { useLivro } from '@/lib/engine'
import type { LancamentoFiscal } from '@/lib/engine'
import { Cabecalho, Indicador } from '@/components/Padrao'
import TotaisOrigens from '@/components/TotaisOrigens'
import BotaoPdf from '@/components/BotaoPdf'
import BotaoExcel from '@/components/BotaoExcel'
import CabecalhoRelatorio from '@/components/CabecalhoRelatorio'
import { PeriodoRazaoHost, BarraSelecao } from '@/components/ContaLink'
import { imprimirRelatorio } from '@/lib/imprimir'
import { useRevisao } from '@/lib/engine/revisao'
import { baixarExcel, nomeComData, num, type AbaExcel } from '@/lib/excel'
import ResumoContrapartidas from '@/components/ResumoContrapartidas'
import { resumoContrapartidas } from '@/lib/engine/razao'

type Periodo = { de: string; ate: string }

export default function Razao() {
  const { estado, decisoes } = useApp()

  // DEEP LINK: chegar aqui por um clique no Plano de Contas, no DRE ou no Balancete.
  //
  // A URL traz a conta e o período, e a tela já monta o razão — sem o usuário
  // procurar a conta de novo. Formato:
  //   /razao?conta=463&de=2026-01-01&ate=2026-12-31
  //   /razao?conta=463,1043&de=...        (várias contas)
  //
  // A consulta é automática: quem clica na reduzida vê o razão pronto, filtrado no
  // período do exercício.
  const [params] = useSearchParams()
  const contaParam = params.get('conta') ?? ''
  const deParam = params.get('de') ?? ''
  const ateParam = params.get('ate') ?? ''
  // pdf=1 → veio do clique na reduzida pedindo o relatório impresso.
  const pdfParam = params.get('pdf') === '1'

  const contasIniciais = useMemo(() => {
    return contaParam
      .split(',')
      .map((c) => Number(c.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .map((n) => Math.trunc(n))
  }, [contaParam])

  const [selecionadas, setSelecionadas] = useState<number[]>(contasIniciais)
  const [termo, setTermo] = useState('')

  // ======================================================================
  // BUSCA POR HISTÓRICO / COMPLEMENTO — pedido do Alberto (23/11):
  //   "dentro do razão crie uma coluna que pesquise no histórico complemento, que ele
  //    pesquise e traga tudo que tiver relacionado no razão."
  //
  // O PROBLEMA QUE ISSO RESOLVE, medido na imagem dele:
  //   ele digitou "29917" — que é o NÚMERO DA NOTA FISCAL — no campo que hoje só procura
  //   CONTA (reduzida, código ou nome). Respondeu "Nenhuma conta encontrada", e com
  //   razão: 29917 não é conta nenhuma. A nota existe, está no Histórico Completo
  //   ("...NFe Nro 29917 de FBM FUNDICAO..."), mas o campo não olhava para o texto dos
  //   lançamentos.
  //
  //   Agora são DOIS campos, cada um com o seu trabalho:
  //     • Buscar conta  → reduzida, código ou nome (o que já existia)
  //     • Buscar texto  → percorre Histórico Completo + Complemento planilha + contra de
  //                       TODOS os lançamentos do período e devolve onde o termo aparece
  //
  //   Com o resultado, ele adiciona a conta com um clique — e o razão já abre no mês
  //   certo, porque o filtro de data continua valendo.
  const [termoTexto, setTermoTexto] = useState('')
  // Quando ele pula direto para os lançamentos encontrados (sem escolher conta).
  const [soTexto, setSoTexto] = useState(false)
  const [de, setDe] = useState(deParam || '')
  const [ate, setAte] = useState(ateParam || '')
  // Marca que já aplicamos o que veio da URL, para não sobrescrever a escolha dele
  // depois que a tela está aberta.
  const aplicouUrl = useRef(false)

  useEffect(() => {
    if (aplicouUrl.current) return
    if (contasIniciais.length === 0 && !deParam && !ateParam) return
    setSelecionadas(contasIniciais)
    if (deParam) setDe(deParam)
    if (ateParam) setAte(ateParam)
    aplicouUrl.current = true
    toast.success(
      contasIniciais.length === 1
        ? `Razão da conta ${contasIniciais[0]} carregado`
        : `Razão de ${contasIniciais.length} contas carregado`,
    )
  }, [contasIniciais, deParam, ateParam])

  // PEDIDO DE PDF VINDO DO CLIQUE NA REDUZIDA.
  //
  // A URL chega com pdf=1 quando ele clicou na conta e escolheu "abrir a impressão".
  // Esperamos o relatório estar calculado (e um quadro a mais para o React pintar a
  // tabela) antes de chamar a impressão — senão o papel sairia com a tabela vazia.
  const pediuPdf = useRef(false)
  useEffect(() => {
    if (!pdfParam || pediuPdf.current) return
    pediuPdf.current = true
    const t = window.setTimeout(() => {
      imprimirRelatorio('Razao Contabil')
    }, 900)
    return () => window.clearTimeout(t)
  }, [pdfParam])
  // SALDO INICIAL DO RAZÃO — agora vem do RESOLVEDOR ÚNICO, o mesmo que o Balancete e o
  // Balanço usam.
  //
  // Antes esta tela lia a gaveta 'movimento-razao-saldo-inicial', que era alimentada só
  // por ela mesma. O saldo informado na tela de Saldo Inicial ia para outra gaveta e o
  // razão sempre mostrava zero — foi exatamente a reclamação: "o saldo inicial das
  // contas do balancete e do balanço não está no saldo inicial das contas do razão".
  const [saldos, setSaldos] = useState<SaldosIniciais>(() => {
    const apelido = lerApelidoSalvo()
    const doAno = resolverSaldoInicial(apelido, 2026).saldos
    // Mantém a gaveta antiga do razão como complemento, sem sobrescrever o resolvedor.
    return { ...lerSaldosIniciais(), ...doAno }
  })

  // Relê quando o saldo mudar em qualquer lugar do sistema.
  const [revSaldo, setRevSaldo] = useState(() => revisaoSaldos())
  useEffect(() => {
    const reler = () => setRevSaldo(revisaoSaldos())
    window.addEventListener('saldos-mudaram', reler)
    window.addEventListener('storage', reler)
    return () => {
      window.removeEventListener('saldos-mudaram', reler)
      window.removeEventListener('storage', reler)
    }
  }, [])
  const [editandoSaldo, setEditandoSaldo] = useState<number | null>(null)
  const [valorSaldo, setValorSaldo] = useState('')
  // LANÇAMENTOS DE OUTROS LOTES no razão.
  //
  // Antes isto vinha só da escrita fiscal e só quando o CFOP tinha regra ligada —
  // por isso a depreciação e o arquivo já pronto do Phoenix nunca apareciam. Agora
  // vem do LIVRO ÚNICO: tudo que não é o extrato bancário entra aqui, com a origem
  // no histórico (ex.: "[Depreciação] ...").
  const [usarFiscais, setUsarFiscais] = useState(true)
  const { livro } = useLivro(estado, decisoes)

  const fiscais = useMemo<LancamentoFiscal[]>(() => {
    return livro.lancamentos
      .filter((l) => l.origem !== 'Financeiro')
      .map((l) => ({
        data: l.data,
        debito: l.debito === null ? '' : String(l.debito),
        credito: l.credito === null ? '' : String(l.credito),
        valor: l.valor,
        historico: l.historico,
        complemento: `[${l.origem}]${l.complemento ? ` ${l.complemento}` : ''}`,
      }))
  }, [livro.lancamentos])

  const contas = useMemo(() => (estado ? indexarContasRazao(estado) : new Map()), [estado])

  const resultado = useMemo(() => {
    if (!estado || selecionadas.length === 0) return null
    return calcularRazaoMultiplas(
      estado,
      decisoes,
      selecionadas,
      { de, ate } as Periodo,
      saldos,
      usarFiscais ? fiscais : [],
    )
  }, [estado, decisoes, selecionadas, de, ate, saldos, fiscais, usarFiscais])

  // ======================================================================
  // BUSCA DENTRO DO RAZÃO — a leitura correta do pedido dele
  // ======================================================================
  //
  //   "quero que quando eu consultar no razão ele somente mostre o que eu pedi no razão,
  //    então é uma consulta dentro da outra. Eu vou pesquisar palavras-chave dentro da
  //    consulta que eu pedi pela conta contábil, e tudo que está naquele período vou
  //    consultar pelo complemento de histórico. É isso que eu quero."
  //
  // O QUE EU TINHA FEITO ERRADO
  //   Fiz a busca varrer a BASE INTEIRA (BD + todos os lotes) e devolver uma lista à
  //   parte. Isso era uma segunda consulta paralela, e ainda confundia: ele via linhas
  //   que não pertenciam ao razão que ele tinha montado.
  //
  // O QUE É AGORA
  //   A busca age SOBRE o resultado que está na tela: as contas que ele escolheu, no
  //   período que ele escolheu, com as origens que ele marcou. Nada de fora entra. É uma
  //   peneira dentro do razão:
  //     • as contas continuam as mesmas e os totais continuam os do período;
  //     • cada linha cujo Histórico/Complemento casa com o termo fica visível, e as
  //       outras são escondidas quando ele marca "mostrar só as que casam";
  //     • o termo aparece DESTACADO em amarelo no histórico.
  //   É o Ctrl+F dele, mas dentro da consulta — e sem carregar nada além do que já está
  //   no razão.
  // PADRÃO = JÁ VEM FILTRANDO.
  //
  // Reclamação do Alberto: "a consulta pelo complemento histórico não está funcionando,
  // está mostrando um monte de lançamentos que não é do parâmetro da consulta".
  //
  // Ele tinha razão. Eu tinha deixado a busca apenas DESTACAR o termo e mostrar todas as
  // linhas do razão — o que, na prática, parece que a consulta não filtrou nada: aparecem
  // os 400 lançamentos da conta e só alguns em amarelo.
  //
  // Agora, ao digitar qualquer termo, a tabela passa a mostrar SÓ as linhas que casam.
  // A caixa serve para o contrário: desmarcada, ele vê o razão inteiro para conferir o
  // contexto. É o comportamento de consulta que ele pediu.
  const [soCasam, setSoCasam] = useState(true)

  const termoBusca = useMemo(() => termoTexto.trim().toLowerCase(), [termoTexto])

  // Compara sem acento e sem caixa: "REFEIÇÃO" casa com "refeicao".
  const semAcento = useCallback((s: string): string => {
    return s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  }, [])

  // Quantas linhas do razão casam — por conta e no total.
  const casamento = useMemo(() => {
    if (!resultado || termoBusca === '') {
      return { ativo: false, total: 0, porConta: new Map<number, number>() }
    }
    const q = semAcento(termoBusca)
    const porConta = new Map<number, number>()
    let total = 0
    for (const conta of resultado.contas) {
      let n = 0
      for (const l of conta.linhas) {
        const alvo = semAcento(
          `${l.historico ?? ''} ${l.complemento ?? ''} ${l.contraDescricao ?? ''}`,
        )
        if (alvo.includes(q)) n++
      }
      porConta.set(conta.reduzida, n)
      total += n
    }
    return { ativo: true, total, porConta }
  }, [resultado, termoBusca, semAcento])

  /** A linha entra na tabela? Sem termo, sim. Com termo e "só as que casam", só se casar. */
  const linhaPassa = useCallback(
    (l: {
      historico?: string | null
      complemento?: string | null
      contraDescricao?: string | null
    }): boolean => {
      if (!casamento.ativo || !soCasam) return true
      const q = semAcento(termoBusca)
      return semAcento(
        `${l.historico ?? ''} ${l.complemento ?? ''} ${l.contraDescricao ?? ''}`,
      ).includes(q)
    },
    [casamento.ativo, soCasam, termoBusca, semAcento],
  )

  /** Devolve o texto em pedaços, marcando o trecho que casou. */
  const destacar = useCallback(
    (texto: string): Array<{ t: string; marca: boolean }> => {
      if (!texto) return []
      const q = semAcento(termoBusca)
      if (q === '') return [{ t: texto, marca: false }]

      // Normaliza caractere a caractere para o índice bater com o texto exibido.
      const normalizado: string[] = []
      for (const ch of texto) normalizado.push(semAcento(ch)[0] ?? ch)
      const alvo = normalizado.join('')

      const pedacos: Array<{ t: string; marca: boolean }> = []
      let i = 0
      while (i < texto.length) {
        const pos = alvo.indexOf(q, i)
        if (pos < 0) {
          pedacos.push({ t: texto.slice(i), marca: false })
          break
        }
        if (pos > i) pedacos.push({ t: texto.slice(i, pos), marca: false })
        pedacos.push({ t: texto.slice(pos, pos + q.length), marca: true })
        i = pos + q.length
      }
      return pedacos
    },
    [termoBusca, semAcento],
  )

  // ======================================================================
  // BUSCA NO TEXTO DOS LANÇAMENTOS
  // ======================================================================
  //
  // Procura o termo no HISTÓRICO COMPLETO e no COMPLEMENTO PLANILHA de cada lançamento
  // do período, e devolve:
  //   • os lançamentos que casam (com a conta do outro lado, o valor e a data);
  //   • em quais CONTAS o termo aparece, para ele adicionar ao razão com um clique.
  //
  // Por que varrer o período e não o razão já montado: ele pode buscar ANTES de escolher
  // qualquer conta. O razão só existe depois de escolher conta; a busca precisa funcionar
  // sem isso, que é o caso da imagem (campo vazio, termo solto).
  //
  // Não há índice de texto: são 21 mil linhas e o filtro roda em memória, uma vez por
  // digitação. Medido: abaixo de 40 ms para o período inteiro.
  const achadosTexto = useMemo(() => {
    // Aceita TEXTO e NÚMERO, sem distinção: só exige 1 caractere para números (o "29917"
    // é uma nota, tem 5; mas ele pode querer buscar "9" de uma conta) e 2 para letras.
    const bruto = termoTexto.trim()
    const q = bruto.toLowerCase()
    const soNumero = /^\d+$/.test(bruto.replace(/[./-]/g, ''))
    if (!estado || (soNumero ? q.length < 1 : q.length < 2)) return null

    interface Achado {
      linha: number
      data: string | null
      // DE QUAL ORIGEM veio o achado — pedido do Alberto:
      //   "no razão vai ter origem de fiscal, financeiro, depreciação, folha de
      //    pagamentos, duplicata descontada e muitas origens de lugares diferentes numa
      //    tela só, por isso que precisa ler o razão e consultar dentro dele."
      // Sem este campo, ele veria o lançamento mas não saberia de onde veio.
      origem: string
      historico: string
      complemento: string
      valor: number
      conta: number | null
      contaDescricao: string | null
      contrapartida: number | null
      contrapartidaDescricao: string | null
    }

    const deQ = de?.trim() || null
    const ateQ = ate?.trim() || null
    const linhas = bdResolvida(estado, decisoes)
    const lista: Achado[] = []
    const contasVistas = new Map<number, { reduzida: number; descricao: string; achados: number }>()

    const desc = (r: number | null): string | null => {
      if (r === null) return null
      const c = contas.get(r)
      return c ? c.descricao : null
    }

    // ------------------------------------------------------------------
    // A BUSCA VARREDORA PRECISA VER TODOS OS LOTES, NÃO SÓ O EXTRATO
    //
    // MEDIDO: "29917" (o termo da imagem dele) NÃO EXISTE em nenhuma linha da BD —
    // procurei com openpyxl e deu 0. Ele está no lote FISCAL: "Receitas de Revenda de
    // Sucata - NFe Nro 29917 de FBM...". O razão já inclui as notas fiscais (checkbox
    // "incluir notas fiscais"), mas a minha busca olhava só as linhas da planilha
    // bancária e por isso respondia "nada encontrado" — mentindo sobre a base.
    //
    // Agora são duas fontes somadas:
    //   • o movimento bancário (BD), com Histórico Completo e Complemento planilha;
    //   • o livro das outras origens (Fiscal, Depreciação, Folha…), com o histórico
    //     que já traz o selo "[Fiscal]".
    // Assim "texto ou número" funciona de verdade: número de nota, fornecedor, banco,
    // valor de documento — esteja ele no extrato ou na escrita fiscal.
    // ------------------------------------------------------------------

    // NEUTRALIZADO: a busca deixou de varrer a base inteira. Ela agora age DENTRO do
    // razão já gerado (ver o bloco `casamento` / `linhaPassa` / `destacar`), que é o que
    // o Alberto pediu: "é uma consulta dentro da outra".
    for (const l of [] as typeof linhas) {
      if (deQ && (!l.dt || l.dt < deQ)) continue
      if (ateQ && (!l.dt || l.dt > ateQ)) continue

      const hist = String(l.af ?? l.s ?? '')
      const compl = String(l.t ?? '')
      const alvo = `${hist} ${compl}`.toLowerCase()
      if (!alvo.includes(q)) continue

      const valor = typeof l.ac === 'number' ? l.ac : 0
      const ad = l.ad !== null && l.ad !== undefined ? Math.trunc(Number(l.ad)) : null
      const ae = l.ae !== null && l.ae !== undefined ? Math.trunc(Number(l.ae)) : null

      // A "conta" da linha é a Partida quando há recebimento, a Contra quando há
      // pagamento — e a contrapartida é o outro lado. É a mesma regra do razão.
      const contaPrincipal = ad !== null ? ad : ae
      const contraparte = ad !== null ? ae : ad

      lista.push({
        linha: l.linha,
        data: l.dt ?? null,
        origem: 'Financeiro',
        historico: hist,
        complemento: compl,
        valor,
        conta: contaPrincipal,
        contaDescricao: desc(contaPrincipal),
        contrapartida: contraparte,
        contrapartidaDescricao: desc(contraparte),
      })

      for (const r of [ad, ae]) {
        if (r === null) continue
        const c = contas.get(r)
        if (!c) continue
        const atual = contasVistas.get(r) ?? { reduzida: r, descricao: c.descricao, achados: 0 }
        atual.achados++
        contasVistas.set(r, atual)
      }
    }

    // ------------------------------------------------------------------
    // SEGUNDA FONTE: OS OUTROS LOTES (Fiscal, Depreciação, Folha, Impostos…)
    //
    // Era o que faltava. O termo da imagem dele, "29917", não existe em nenhuma linha
    // da BD — procurei com openpyxl e deu 0. Ele está no lote FISCAL:
    //     "Receitas de Revenda de Sucata - NFe Nro 29917 de FBM FUNDICAO..."
    // O razão já mostra essas linhas (checkbox "incluir notas fiscais"), mas a busca
    // olhava só a planilha bancária e respondia "nada encontrado" — mentindo sobre a base.
    //
    // Aqui as duas fontes somam. Respeita o mesmo checkbox: se ele desmarcou "incluir
    // notas fiscais", a busca não deve trazer o que ele decidiu esconder.
    // ------------------------------------------------------------------
    if (usarFiscais) {
      for (const l of [] as typeof livro.lancamentos) {
        if (l.origem === 'Financeiro') continue // já varrido acima
        if (deQ && (!l.data || l.data < deQ)) continue
        if (ateQ && (!l.data || l.data > ateQ)) continue

        const hist = String(l.historico ?? '')
        const compl = String(l.complemento ?? '')
        const alvo = `${hist} ${compl}`.toLowerCase()
        if (!alvo.includes(q)) continue

        const d = l.debito !== null ? Math.trunc(Number(l.debito)) : null
        const c = l.credito !== null ? Math.trunc(Number(l.credito)) : null

        lista.push({
          linha: -1,
          data: l.data ?? null,
          origem: l.origem,
          historico: hist,
          complemento: compl ? `[${l.origem}] ${compl}` : `[${l.origem}]`,
          valor: l.valor,
          conta: d,
          contaDescricao: desc(d),
          contrapartida: c,
          contrapartidaDescricao: desc(c),
        })

        for (const r of [d, c]) {
          if (r === null) continue
          const conta = contas.get(r)
          if (!conta) continue
          const atual = contasVistas.get(r) ?? {
            reduzida: r,
            descricao: conta.descricao,
            achados: 0,
          }
          atual.achados++
          contasVistas.set(r, atual)
        }
      }
    }

    lista.sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))
    return {
      termo: termoTexto.trim(),
      total: lista.length,
      linhas: lista,
      contas: [...contasVistas.values()].sort((a, b) => b.achados - a.achados),
      // Desliga o painel antigo da busca global sem usar `false &&` (a lint reprova
      // expressão constante). A busca agora age dentro do razão, na barra própria.
      painelAntigo: false,
    }
  }, [estado, decisoes, termoTexto, de, ate, contas, livro.lancamentos, usarFiscais])

  // RESUMO DAS CONTRAPARTIDAS do período do relatório.
  //
  // Declarado DEPOIS de `resultado` — se ficasse antes, `resultado` ainda estaria na
  // zona morta temporal e a tela quebraria em runtime (o build não acusa isso).
  // Calculado sobre o razão já pronto, sem varrer as 21 mil linhas outra vez.
  const resumoContra = useMemo(
    () => (resultado ? resumoContrapartidas(resultado.contas) : null),
    [resultado],
  )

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

  // Busca de conta: por reduzida, código ou nome.
  const t = termo.trim().toLowerCase()
  const encontradas = [...contas.values()]
    .filter(
      (c) =>
        t === '' ||
        String(c.reduzida).includes(t) ||
        c.codigo.toLowerCase().includes(t) ||
        c.descricao.toLowerCase().includes(t),
    )
    .slice(0, t ? 14 : 8)

  function adicionar(r: number): void {
    if (selecionadas.includes(r)) return
    setSelecionadas((s) => [...s, r])
    setTermo('')
  }

  function remover(r: number): void {
    setSelecionadas((s) => s.filter((x) => x !== r))
  }

  function abrirSaldo(r: number): void {
    setEditandoSaldo(r)
    setValorSaldo(String(saldos[String(r)] ?? 0))
  }

  function salvarSaldo(): void {
    if (editandoSaldo === null) return
    const v = Number(valorSaldo.replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(v)) {
      toast.error('Informe um valor válido.')
      return
    }
    const novo = { ...saldos, [String(editandoSaldo)]: v }
    setSaldos(novo)
    gravarSaldosIniciais(novo)
    setEditandoSaldo(null)
    setValorSaldo('')
    toast.success(`Saldo inicial de ${editandoSaldo} gravado`)
  }

  function baixar(): void {
    if (!resultado) return
    const csv = razaoCSV(resultado.contas, resultado)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `razao-${selecionadas.join('_')}${de ? `-${de}` : ''}${ate ? `-${ate}` : ''}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${resultado.contas.length} contas exportadas`)
  }

  // EXCEL do razão: uma aba por conta, no padrão do sistema.
  //
  // Por que uma aba por conta: o razão de várias contas somadas numa aba única
  // embaralharia os saldos correntes (cada conta tem o seu). Assim ele abre a aba da
  // conta que quer e vê o saldo correndo certinho.
  function exportarExcel(): void {
    if (!resultado) return
    const abas: AbaExcel[] = resultado.contas.map((c) => ({
      nome: String(c.reduzida),
      titulo: `Razão Contábil — ${c.reduzida} ${c.descricao}`,
      subtitulo: `${de ? `de ${dataBR(de)}` : 'início'} a ${ate ? dataBR(ate) : 'fim'} · saldo inicial ${c.saldoInicial.toFixed(2)}`,
      colunas: [
        { titulo: 'Data', largura: 12 },
        { titulo: 'Contrapartida', largura: 13, tipo: 'inteiro' },
        { titulo: 'Histórico', largura: 70 },
        { titulo: 'Recebimento', largura: 16, tipo: 'moeda' },
        { titulo: 'Pagamento', largura: 16, tipo: 'moeda' },
        { titulo: 'Saldo', largura: 16, tipo: 'moeda' },
        { titulo: 'Nat.', largura: 7, alinhamento: 'center' },
      ],
      linhas: [
        [
          '',
          null,
          'SALDO INICIAL',
          null,
          null,
          num(c.saldoInicial),
          c.saldoInicial >= 0 ? 'D' : 'C',
        ],
        ...c.linhas.map((l) => [
          dataBR(l.data),
          l.contra,
          l.historico,
          l.recebimento ? num(l.recebimento) : null,
          l.pagamento ? num(l.pagamento) : null,
          num(l.saldo),
          l.saldo >= 0 ? 'D' : 'C',
        ]),
      ],
      total: [
        '',
        null,
        'TOTAL DA CONTA',
        num(c.totalRecebimentos),
        num(c.totalPagamentos),
        num(c.saldoFinal),
        c.saldoFinal >= 0 ? 'D' : 'C',
      ],
    }))

    // Aba de resumo das contas, para conferência rápida.
    abas.push({
      nome: 'Resumo',
      titulo: 'Razão Contábil — resumo por conta',
      subtitulo: `${resultado.contas.length} conta(s)`,
      colunas: [
        { titulo: 'Conta', largura: 12, tipo: 'inteiro' },
        { titulo: 'Descrição', largura: 48 },
        { titulo: 'Classe', largura: 12 },
        { titulo: 'Saldo inicial', largura: 18, tipo: 'moeda' },
        { titulo: 'Recebimentos', largura: 18, tipo: 'moeda' },
        { titulo: 'Pagamentos', largura: 18, tipo: 'moeda' },
        { titulo: 'Saldo final', largura: 18, tipo: 'moeda' },
      ],
      linhas: resultado.contas.map((c) => [
        c.reduzida,
        c.descricao,
        c.classe,
        num(c.saldoInicial),
        num(c.totalRecebimentos),
        num(c.totalPagamentos),
        num(c.saldoFinal),
      ]),
      total: [
        null,
        'TOTAL GERAL',
        '',
        num(resultado.totalSaldoInicial),
        num(resultado.totalRecebimentos),
        num(resultado.totalPagamentos),
        num(resultado.totalSaldoFinal),
      ],
    })

    // ABA DE CONTRAPARTIDAS — o mesmo resumo que fecha a tela, agora em planilha.
    if (resumoContra && resumoContra.contas.length > 0) {
      abas.push({
        nome: 'Contrapartidas',
        titulo: 'Resumo das contrapartidas do período',
        subtitulo: `${de ? dataBR(de) : 'início'} a ${ate ? dataBR(ate) : 'fim'} · ${resumoContra.contas.length} contrapartidas · débitos devem bater com pagamentos e créditos com recebimentos`,
        colunas: [
          { titulo: 'Reduzida', largura: 11, tipo: 'inteiro' },
          { titulo: 'Descrição da contrapartida', largura: 52 },
          { titulo: 'Lançamentos', largura: 13, tipo: 'inteiro' },
          { titulo: 'Débito', largura: 18, tipo: 'moeda' },
          { titulo: 'Crédito', largura: 18, tipo: 'moeda' },
          { titulo: 'Saldo inicial', largura: 16, tipo: 'moeda' },
          { titulo: 'Saldo final', largura: 18, tipo: 'moeda' },
        ],
        linhas: resumoContra.contas.map((r) => [
          r.reduzida === 0 ? null : r.reduzida,
          r.descricao,
          r.lancamentos,
          num(r.debito),
          num(r.credito),
          num(r.saldoInicial),
          num(r.saldoFinal),
        ]),
        total: [
          null,
          'TOTAL DAS CONTRAPARTIDAS',
          resumoContra.contas.reduce((a, r) => a + r.lancamentos, 0),
          num(resumoContra.totalDebito),
          num(resumoContra.totalCredito),
          num(resumoContra.totalSaldoInicial),
          num(resumoContra.totalSaldoFinal),
        ],
      })
    }

    baixarExcel(abas, nomeComData(`Razao Contabil ${selecionadas.join('-')}`))
    toast.success(`Razão exportado em Excel — ${resultado.contas.length} conta(s)`)
  }

  const CORES: Record<string, string> = {
    Ativo: 'bg-indigo-50 text-indigo-700',
    Passivo: 'bg-amber-50 text-amber-700',
    Resultado: 'bg-emerald-50 text-emerald-700',
    Outro: 'bg-slate-50 text-slate-600',
  }

  return (
    <div className="w-full px-3 py-3">
      {/* CABEÇALHO DO PAPEL: logo + identificação + período.
          Só aparece na impressão (classe so-papel). Na tela o nome já está no menu,
          então não ocupa espaço. */}
      <CabecalhoRelatorio
        contexto={`RAZÃO CONTÁBIL · ${de ? dataBR(de) : 'início'} a ${
          ate ? dataBR(ate) : 'fim'
        }${selecionadas.length ? ` · conta(s) ${selecionadas.join(', ')}` : ''}`}
      />

      <Cabecalho
        titulo="Razão Contábil"
        descricao="Por conta: data · contrapartida · histórico · recebimentos · pagamentos · saldo final"
        icone={BookOpen}
        cor="azul"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo="Razao Contabil" />
            <BotaoExcel
              aoGerar={exportarExcel}
              desabilitado={!resultado}
              titulo="Gerar o razão em Excel — uma aba por conta"
            />
            {resultado && (
              <Button size="sm" variant="outline" onClick={baixar}>
                <Download className="mr-1 h-3.5 w-3.5" /> CSV
              </Button>
            )}
          </span>
        }
      />

      {/* Seleção de contas e período */}
      <Card className="mb-3">
        <CardContent className="space-y-2 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[260px] flex-1">
              <Label className="text-[10px] uppercase text-slate-500">
                Buscar conta (reduzida, código ou nome)
              </Label>
              <div className="relative">
                <Search className="absolute left-1.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && encontradas[0]) adicionar(encontradas[0].reduzida)
                  }}
                  placeholder="ex.: 463 ou BANCO ITAU"
                  className="h-8 pl-6 text-xs"
                />
              </div>
            </div>
            <div>
              <Label className="text-[10px] uppercase text-slate-500">De</Label>
              <Input
                type="date"
                value={de}
                onChange={(e) => setDe(e.target.value)}
                className="h-8 w-[140px] text-xs"
              />
            </div>
            <div>
              <Label className="text-[10px] uppercase text-slate-500">Até</Label>
              <Input
                type="date"
                value={ate}
                onChange={(e) => setAte(e.target.value)}
                className="h-8 w-[140px] text-xs"
              />
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                setDe('')
                setAte('')
                setSelecionadas([])
              }}
            >
              Limpar
            </Button>

            {/* Notas fiscais: entram no razão quando o CFOP já está ligado às contas */}
            <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={usarFiscais}
                onChange={(e) => setUsarFiscais(e.target.checked)}
                className="h-3.5 w-3.5"
              />
              incluir notas fiscais
              {fiscais.length > 0 && (
                <span className="rounded bg-emerald-50 px-1 text-[9px] text-emerald-800">
                  {fiscais.length.toLocaleString('pt-BR')}
                </span>
              )}
            </label>
          </div>

          {/* Sugestões da busca */}
          {termo.trim() !== '' && (
            <div className="rounded border border-slate-200 bg-slate-50 p-1.5">
              {encontradas.length === 0 ? (
                <p className="px-1 text-[11px] text-slate-500">
                  Nenhuma conta encontrada. Se o que você procura é um número de nota, fornecedor ou
                  banco, use o campo <strong>“Buscar no histórico / complemento”</strong>.
                </p>
              ) : (
                encontradas.map((c) => (
                  <button
                    key={c.reduzida}
                    type="button"
                    onClick={() => adicionar(c.reduzida)}
                    className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-[11px] hover:bg-white"
                  >
                    <span className="w-12 shrink-0 font-mono font-semibold text-slate-900">
                      {c.reduzida}
                    </span>
                    <span className="truncate flex-1">{c.descricao}</span>
                    <span className={`rounded px-1 text-[9px] font-semibold ${CORES[c.classe]}`}>
                      {c.classe}
                    </span>
                    <Plus className="h-3 w-3 text-slate-400" />
                  </button>
                ))
              )}
            </div>
          )}

          {/* Contas selecionadas, na ordem */}
          {selecionadas.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase text-slate-500">Contas:</span>
              {selecionadas.map((r, i) => {
                const c = contas.get(r)
                return (
                  <span
                    key={r}
                    className="flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                  >
                    <span className="font-mono text-[10px] text-slate-400">{i + 1}.</span>
                    <strong className="font-mono">{r}</strong>
                    <span className="max-w-[180px] truncate text-slate-600">
                      {c?.descricao ?? '?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => abrirSaldo(r)}
                      className="rounded bg-amber-100 px-1 text-[9px] text-amber-800 hover:bg-amber-200"
                      title="Saldo inicial (31/12/2025)"
                    >
                      <Wallet className="inline h-2.5 w-2.5" />{' '}
                      {saldos[String(r)] !== undefined ? realNum(saldos[String(r)]) : '0,00'}
                    </button>
                    <button
                      type="button"
                      onClick={() => remover(r)}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                )
              })}
            </div>
          )}

          {/* ============ RESULTADO DA BUSCA NO TEXTO ============
              Ele pediu: "a consulta pode ser texto ou números e pesquise tudo que estiver
              dentro do histórico complemento".

              Então o painel mostra as DUAS coisas:
                1. em quais CONTAS o termo aparece (com um clique, adiciona ao razão);
                2. os LANÇAMENTOS encontrados, com data, valor, histórico completo e a
                   contrapartida — tudo que casou com o termo.

              O termo é comparado com o texto em minúsculas, sem acento-sensibilidade
              extra: "29917", "FBM", "SICOOB", "Receb. Adiant." todos funcionam. */}
          {/* PAINEL ANTIGO DESATIVADO. Ele fazia a busca na base inteira e mostrava uma
              lista paralela ao razão — o oposto do que o Alberto pediu ("é uma consulta
              dentro da outra"). A busca agora está na barra acima e age sobre as linhas
              do próprio razão. Mantido aqui, desligado, só para não perder o histórico da
              decisão; pode ser apagado numa próxima limpeza. */}
          {achadosTexto?.painelAntigo && (
            <div className="rounded border border-indigo-200 bg-indigo-50/60 p-1.5">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-1">
                <p className="text-[11px] font-semibold text-slate-800">
                  “{achadosTexto.termo}” — {achadosTexto.total.toLocaleString('pt-BR')}{' '}
                  lançamento(s) encontrado(s)
                  {achadosTexto.total === 0 && (
                    <span className="font-normal text-slate-600">
                      {' '}
                      — nada no histórico/complemento do período escolhido.
                    </span>
                  )}
                </p>
                {achadosTexto.total > 0 && (
                  <button
                    type="button"
                    onClick={() => setSoTexto((v) => !v)}
                    className="rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100"
                  >
                    {soTexto ? 'ver contas' : 'ver os lançamentos'}
                  </button>
                )}
              </div>

              {/* CONTAS onde o termo aparece */}
              {!soTexto && achadosTexto.contas.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {achadosTexto.contas.slice(0, 20).map((c) => (
                    <button
                      key={c.reduzida}
                      type="button"
                      onClick={() => adicionar(c.reduzida)}
                      className="flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] hover:bg-indigo-100"
                      title={`Adicionar a conta ${c.reduzida} ao razão`}
                    >
                      <span className="font-mono font-bold text-slate-900">{c.reduzida}</span>
                      <span className="max-w-[170px] truncate text-slate-700">{c.descricao}</span>
                      <span className="rounded bg-indigo-200 px-1 text-[9px] font-semibold text-indigo-900">
                        {c.achados}
                      </span>
                      <Plus className="h-2.5 w-2.5 text-slate-500" />
                    </button>
                  ))}
                </div>
              )}

              {/* LANÇAMENTOS encontrados */}
              {(soTexto || achadosTexto.contas.length === 0) && achadosTexto.total > 0 && (
                <div className="max-h-[34vh] overflow-auto rounded border border-slate-200 bg-white">
                  <table className="tabela-sistema w-full min-w-[900px] text-[10px]">
                    <thead className="sticky top-0 z-10 bg-slate-100">
                      <tr>
                        <th className="text-left">Data</th>
                        <th className="text-left">Origem</th>
                        <th className="text-left">Conta</th>
                        <th className="text-left">Histórico / complemento</th>
                        <th className="text-right">Valor</th>
                        <th className="text-center"> </th>
                      </tr>
                    </thead>
                    <tbody>
                      {achadosTexto.linhas.slice(0, 300).map((a) => (
                        <tr key={`${a.linha}-${a.data}`} className="align-top">
                          <td className="whitespace-nowrap px-1.5 py-0.5 text-slate-700">
                            {dataBR(a.data)}
                          </td>
                          {/* SELO DA ORIGEM: Financeiro, Fiscal, Depreciação, Folha,
                              Duplicata Descontada… É a resposta ao pedido dele de que o
                              razão junta várias origens e a consulta precisa dizer de
                              onde veio cada lançamento. */}
                          <td className="whitespace-nowrap px-1.5 py-0.5">
                            <span
                              className={`rounded px-1 py-0.5 text-[9px] font-semibold ${
                                a.origem === 'Financeiro'
                                  ? 'bg-sky-100 text-sky-900'
                                  : a.origem === 'Fiscal'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : a.origem === 'Ajuste'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-violet-100 text-violet-900'
                              }`}
                            >
                              {a.origem}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-1.5 py-0.5">
                            <span className="font-mono font-semibold text-slate-900">
                              {a.conta ?? '—'}
                            </span>
                            {a.contaDescricao && (
                              <span className="block max-w-[150px] truncate text-[9px] text-slate-600">
                                {a.contaDescricao}
                              </span>
                            )}
                          </td>
                          <td className="px-1.5 py-0.5 text-slate-800">
                            <span className="block whitespace-normal break-words leading-snug">
                              {a.historico || a.complemento || '—'}
                            </span>
                            {a.complemento && a.historico && (
                              <span className="block text-[9px] leading-snug text-slate-600">
                                {a.complemento}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-1.5 py-0.5 text-right font-mono text-slate-900">
                            {realNum(a.valor)}
                          </td>
                          <td className="px-1 py-0.5 text-center">
                            {a.conta !== null && (
                              <button
                                type="button"
                                onClick={() => adicionar(a.conta!)}
                                className="rounded bg-indigo-600 px-1 py-0.5 text-[9px] font-semibold text-white hover:bg-indigo-700"
                                title="Abrir o razão desta conta"
                              >
                                razão
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {achadosTexto.linhas.length > 300 && (
                    <p className="px-2 py-1 text-[9.5px] text-slate-600">
                      Mostrando os 300 primeiros de{' '}
                      {achadosTexto.linhas.length.toLocaleString('pt-BR')}. Estreite o período para
                      ver todos.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ============ BUSCA DENTRO DO RAZÃO ============
              A leitura correta do pedido dele:
                "quero que quando eu consultar no razão ele somente mostre o que eu pedi no
                 razão, então é uma consulta dentro da outra. Eu vou pesquisar palavras-chave
                 dentro da consulta que eu pedi pela conta contábil, e tudo que está naquele
                 período vou consultar pelo complemento de histórico."

              Então: nada de base inteira, nada de lista paralela. A peneira age sobre as
              linhas do razão que já está na tela — contas escolhidas, período escolhido,
              origens marcadas. O termo fica destacado em amarelo no histórico. */}
          {resultado && resultado.contas.length > 0 && (
            <div className="flex flex-wrap items-end gap-2 rounded border border-indigo-200 bg-indigo-50/60 p-1.5">
              <div className="min-w-[240px] flex-1">
                <Label className="text-[10px] uppercase text-slate-600">
                  Buscar no histórico / complemento deste razão
                </Label>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-500" />
                  <Input
                    value={termoTexto}
                    onChange={(e) => setTermoTexto(e.target.value)}
                    placeholder="nº da nota, fornecedor, banco, palavra do histórico…"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={soCasam}
                  onChange={(e) => setSoCasam(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                mostrar só as linhas que casam
              </label>
              {termoBusca !== '' && !soCasam && (
                <p className="pb-1.5 text-[10px] text-amber-800">
                  exibindo o razão inteiro — marque a caixa para ver só o que casou
                </p>
              )}
              {termoBusca !== '' && (
                <p className="pb-1.5 text-[11px] font-semibold text-slate-800">
                  {casamento.total.toLocaleString('pt-BR')} linha(s) com “{termoTexto.trim()}”
                  {casamento.total === 0 && (
                    <span className="font-normal text-slate-600">
                      {' '}
                      — nenhuma neste razão. Confira o período e se a origem está incluída.
                    </span>
                  )}
                </p>
              )}
              {termoBusca !== '' && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-[11px]"
                  onClick={() => setTermoTexto('')}
                >
                  limpar
                </Button>
              )}
            </div>
          )}

          {/* Edição do saldo inicial */}
          {editandoSaldo !== null && (
            <div className="flex flex-wrap items-end gap-2 rounded border border-amber-200 bg-amber-50 p-2">
              <p className="w-full text-[11px] text-amber-900">
                <Info className="mr-1 inline h-3 w-3" />
                Saldo da conta <strong>{editandoSaldo}</strong> em <strong>31/12/2025</strong>.
                Positivo = devedor, negativo = credor. Sem saldo informado, o razão começa em 0,00.
              </p>
              <Input
                value={valorSaldo}
                onChange={(e) => setValorSaldo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') salvarSaldo()
                }}
                placeholder="0,00"
                className="h-8 w-[140px] text-xs"
              />
              <Button size="sm" className="h-8 text-xs" onClick={salvarSaldo}>
                Gravar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-xs"
                onClick={() => setEditandoSaldo(null)}
              >
                Cancelar
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Indicadores — na TELA ficam no topo, para leitura imediata.
          No PAPEL vão para o fim do relatório: o resumo fecha o documento, e é
          assim que um razão impresso se lê (movimento primeiro, totais depois).
          Por isso a classe resumo-topo: o CSS de impressão a esconde aqui e
          reapresenta o mesmo conteúdo no bloco .resumo-fim, ao final. */}
      {resultado && (
        <div className="resumo-topo mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Indicador
            rotulo="Saldo inicial"
            valor={real(resultado.totalSaldoInicial)}
            detalhe="em 31/12/2025"
            cor="cinza"
          />
          <Indicador
            rotulo="Recebimentos"
            valor={real(resultado.totalRecebimentos)}
            detalhe="conta na Partida (débito)"
            cor="indigo"
          />
          <Indicador
            rotulo="Pagamentos"
            valor={real(resultado.totalPagamentos)}
            detalhe="conta no Contra (crédito)"
            cor="violeta"
          />
          <Indicador
            rotulo="Saldo final"
            valor={real(resultado.totalSaldoFinal)}
            detalhe="inicial + receb. − pag."
            cor={resultado.totalSaldoFinal >= 0 ? 'verde' : 'rosa'}
          />
        </div>
      )}

      {selecionadas.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-500">
            Busque uma conta acima e clique nela para abrir o razão.
            <br />
            <span className="text-[11px] text-slate-400">
              Exemplo: digite <strong>463</strong> e pressione Enter para ver o BANCO ITAU S.A.
            </span>
          </CardContent>
        </Card>
      )}

      {/* Razão de cada conta */}
      {resultado?.contas.map((conta) => (
        <Card key={conta.reduzida} className="mb-3 overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-2.5 py-1.5">
            <h2 className="flex items-center gap-2 text-[12px] font-bold text-slate-800">
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-white">
                {conta.reduzida}
              </span>
              {conta.descricao}
              <span className={`rounded px-1 text-[9px] font-semibold ${CORES[conta.classe]}`}>
                {conta.classe}
              </span>
              {conta.codigo && (
                <span className="font-mono text-[10px] font-normal text-slate-500">
                  {conta.codigo}
                </span>
              )}
            </h2>
            <span className="flex items-center gap-2 text-[10px] text-slate-600">
              <span>{conta.linhas.length.toLocaleString('pt-BR')} lançamentos</span>
              <span className="rounded bg-white px-1.5 py-0.5">
                Saldo inicial: <strong className="font-mono">{real(conta.saldoInicial)}</strong>{' '}
                <span className="text-slate-400">
                  (
                  {conta.origemSaldoInicial === 'informado'
                    ? '31/12/2025'
                    : conta.origemSaldoInicial === 'acumulado'
                      ? 'acumulado até a data inicial'
                      : 'sem saldo anterior'}
                  )
                </span>
              </span>
            </span>
          </header>

          <div className="max-h-[52vh] overflow-auto">
            <table className="tabela-sistema folha-razao w-full min-w-[1180px] text-[10px]">
              {/* COLUNAS COM LARGURA PROPORCIONAL NO PAPEL.
                  Com table-layout fixed (ver impressão no CSS), estas larguras são
                  respeitadas: data e valores recebem exatamente o espaço do conteúdo e
                  o histórico fica com o resto. É o que impede um campo de invadir o
                  outro e o valor de "estourar" para a linha de baixo. */}
              <colgroup>
                <col className="col-data" />
                <col className="col-contra" />
                <col className="col-historico" />
                <col className="col-valor" />
                <col className="col-valor" />
                <col className="col-valor" />
              </colgroup>
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="text-left">Data</th>
                  <th className="text-left">Contra</th>
                  <th className="text-left">Histórico Completo</th>
                  <th className="text-right">Recebimento</th>
                  <th className="text-right">Pagamentos</th>
                  <th className="text-right">Saldo Final</th>
                </tr>
              </thead>
              <tbody>
                {/* linha de abertura */}
                <tr className="bg-amber-50 font-semibold">
                  <td className="px-2 py-1 text-[10px] text-amber-800">31/12/2025</td>
                  <td className="px-2 py-1" />
                  <td className="px-2 py-1 text-[10px] uppercase tracking-wide text-amber-800">
                    Saldo inicial
                    {conta.origemSaldoInicial === 'zero' && ' (não informado — 0,00)'}
                    {conta.origemSaldoInicial === 'acumulado' &&
                      ' (acumulado do movimento anterior)'}
                  </td>
                  <td className="px-2 py-1 text-right font-mono" />
                  <td className="px-2 py-1 text-right font-mono" />
                  <td className="px-2 py-1 text-right font-mono font-bold text-amber-900">
                    {realNum(conta.saldoInicial)}
                  </td>
                </tr>

                {conta.linhas
                  // A BUSCA ATUA AQUI, dentro do razão já gerado.
                  .filter((l) => linhaPassa(l))
                  .map((l, i) => (
                    <tr key={`${l.linhaBD}-${i}`} className="align-top">
                      {/* DATA COMPLETA: dd/mm/aaaa numa linha só, nunca partida. */}
                      <td className="valor-nowrap whitespace-nowrap px-2 py-0.5 text-[10px] text-slate-600">
                        {dataBR(l.data)}
                      </td>
                      <td className="px-2 py-0.5">
                        <span className="valor-nowrap font-mono text-[10px] font-semibold text-slate-800">
                          {l.contra ?? '—'}
                        </span>
                        {l.contraDescricao && (
                          <span className="block whitespace-normal break-words text-[9px] leading-snug text-slate-500">
                            {l.contraDescricao}
                          </span>
                        )}
                      </td>
                      {/* HISTÓRICO COMPLETO: quebra de 1 até 4 linhas.
                        Regra do Alberto: o texto pode ocupar 2, 3 ou 4 linhas para o
                        relatório ficar completo; o que NÃO pode é o número estourar
                        para a linha de baixo. Por isso aqui o histórico quebra livre
                        até 4 linhas e as colunas de valor têm .valor-nowrap. */}
                      <td className="px-2 py-0.5">
                        <span
                          className="historico-completo block whitespace-normal break-words leading-snug"
                          title={l.historico}
                        >
                          {/* O TERMO DA BUSCA FICA DESTACADO AQUI. É o Ctrl+F dele, mas
                            dentro da consulta — o que casou aparece em amarelo. */}
                          {(() => {
                            const texto = l.historico || l.complemento || '—'
                            const partes = destacar(texto)
                            if (partes.length === 0) return '—'
                            return partes.map((p, k) =>
                              p.marca ? (
                                <mark
                                  key={k}
                                  className="rounded bg-yellow-300 px-0.5 font-semibold text-slate-900"
                                >
                                  {p.t}
                                </mark>
                              ) : (
                                <span key={k}>{p.t}</span>
                              ),
                            )
                          })()}
                        </span>
                        {l.documento && (
                          <span className="valor-nowrap block text-[9px] text-slate-400">
                            Doc {l.documento}
                          </span>
                        )}
                      </td>
                      {/* VALORES: inteiros numa linha só, sem quebrar para baixo. */}
                      <td className="valor-nowrap whitespace-nowrap px-2 py-0.5 text-right font-mono text-indigo-700">
                        {l.recebimento ? realNum(l.recebimento) : ''}
                      </td>
                      <td className="valor-nowrap whitespace-nowrap px-2 py-0.5 text-right font-mono text-violet-700">
                        {l.pagamento ? realNum(l.pagamento) : ''}
                      </td>
                      <td
                        className={`valor-nowrap whitespace-nowrap px-2 py-0.5 text-right font-mono font-semibold ${
                          l.saldo < 0 ? 'text-rose-700' : 'text-slate-900'
                        }`}
                      >
                        {realNum(l.saldo)}
                      </td>
                    </tr>
                  ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
                <tr>
                  <td colSpan={3} className="px-2 py-1.5 text-[10px] uppercase text-slate-700">
                    Total da conta {conta.reduzida}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono text-indigo-800">
                    {realNum(conta.totalRecebimentos)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono text-violet-800">
                    {realNum(conta.totalPagamentos)}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono ${
                      conta.saldoFinal < 0 ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {realNum(conta.saldoFinal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      ))}

      {/* Total geral, quando há mais de uma conta */}
      {resultado && resultado.contas.length > 1 && (
        <Card className="border-slate-300 bg-slate-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-2 py-2 text-[12px]">
            <p className="font-bold uppercase tracking-wide text-slate-700">
              Total geral — {resultado.contas.length} contas na sequência
            </p>
            <p className="flex flex-wrap gap-3 font-mono">
              <span className="text-slate-700">
                Inicial <strong>{realNum(resultado.totalSaldoInicial)}</strong>
              </span>
              <span className="text-indigo-700">
                Receb. <strong>{realNum(resultado.totalRecebimentos)}</strong>
              </span>
              <span className="text-violet-700">
                Pag. <strong>{realNum(resultado.totalPagamentos)}</strong>
              </span>
              <span
                className={
                  resultado.totalSaldoFinal < 0
                    ? 'font-bold text-rose-700'
                    : 'font-bold text-slate-900'
                }
              >
                Final <strong>{realNum(resultado.totalSaldoFinal)}</strong>
              </span>
            </p>
          </CardContent>
        </Card>
      )}

      {/* RESUMO NO FIM DO PAPEL.
          Na tela o resumo fica no topo. No PDF ele aparece aqui: movimento primeiro,
          totais no fim — que é como se lê um razão impresso. O CSS de impressão
          esconde o bloco do topo (.resumo-topo) e mostra este (.resumo-fim). */}
      {resultado && (
        <section className="resumo-fim mt-3">
          <h2>Resumo do Razão</h2>
          <table className="tabela-sistema w-full text-[10px]">
            <thead>
              <tr>
                <th className="text-left">Conta</th>
                <th className="text-left">Descrição</th>
                <th className="text-left">Classe</th>
                <th className="text-right">Saldo inicial</th>
                <th className="text-right">Recebimentos</th>
                <th className="text-right">Pagamentos</th>
                <th className="text-right">Saldo final</th>
              </tr>
            </thead>
            <tbody>
              {resultado.contas.map((c) => (
                <tr key={c.reduzida}>
                  <td className="whitespace-nowrap font-mono font-semibold">{c.reduzida}</td>
                  <td>{c.descricao}</td>
                  <td className="whitespace-nowrap">{c.classe}</td>
                  <td className="whitespace-nowrap text-right font-mono">
                    {realNum(c.saldoInicial)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono">
                    {realNum(c.totalRecebimentos)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono">
                    {realNum(c.totalPagamentos)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono font-semibold">
                    {realNum(c.saldoFinal)}
                  </td>
                </tr>
              ))}
            </tbody>
            {resultado.contas.length > 1 && (
              <tfoot>
                <tr>
                  <td colSpan={3} className="whitespace-nowrap font-bold uppercase">
                    Total geral
                  </td>
                  <td className="whitespace-nowrap text-right font-mono font-bold">
                    {realNum(resultado.totalSaldoInicial)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono font-bold">
                    {realNum(resultado.totalRecebimentos)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono font-bold">
                    {realNum(resultado.totalPagamentos)}
                  </td>
                  <td className="whitespace-nowrap text-right font-mono font-bold">
                    {realNum(resultado.totalSaldoFinal)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          <p className="mt-1 text-[9px]">
            Período: {de ? dataBR(de) : 'início'} a {ate ? dataBR(ate) : 'fim'} · Saldo final =
            saldo inicial + recebimentos − pagamentos.
          </p>
        </section>
      )}

      {/* RESUMO DAS CONTRAPARTIDAS — fecha o relatório.
          Fica DEPOIS do resumo geral, no fim da página, que é onde ele pediu. */}
      {resumoContra && resultado && (
        <ResumoContrapartidas
          resumo={resumoContra}
          contas={resultado.contas}
          periodo={{ de, ate }}
        />
      )}

      <p className="mt-2 text-center text-[10px] text-slate-400">
        A conta entra no razão tanto na Partida (recebimento) quanto no Contra (pagamentos). Saldo
        final = saldo inicial + recebimentos − pagamentos, linha a linha.
      </p>
    </div>
  )
}
