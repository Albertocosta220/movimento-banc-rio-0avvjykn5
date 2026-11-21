// ESCRITA FISCAL → CONTÁBIL (leiaute Contmatic Phoenix)
//
// Fluxo em três passos:
//   1. IMPORTAR o arquivo da escrita fiscal (XLSX, XLS, CSV ou TXT). O sistema
//      reconhece as colunas (data, número, CFOP, participante, valor) e mostra o
//      que encontrou — inclusive as colunas que não reconheceu.
//   2. LIGAR cada CFOP às contas de DÉBITO e CRÉDITO, com o histórico padrão. A
//      ligação fica guardada e vale para as próximas importações.
//   3. GERAR o arquivo no leiaute contábil do Phoenix, com as colunas que ele
//      documenta: Data · Conta Debito · Conta Credito · Valor · Historico ·
//      Complemento. Sai em XLSX (o Phoenix importa direto) ou TXT com "|".
//
// Por que a ligação por CFOP: a conta de cada nota depende da natureza da operação
// (CFOP) e da política contábil da empresa. O sistema não adivinha isso — ele mostra
// os CFOPs que existem no arquivo e deixa você decidir uma vez.
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  ListTree,
  Plus,
  Save,
  Search,
  Upload,
} from 'lucide-react'
import { useApp } from '@/lib/engine'
import {
  lerEscritaFiscal,
  montarLancamentos,
  lerRegrasCfop,
  gravarRegrasCfop,
  CFOP_CONHECIDOS,
  gerarXlsxPhoenix,
  gerarTxtPhoenix,
  type ArquivoFiscal,
  type RegraCfop,
  type RegraTributo,
} from '@/lib/engine/escritaFiscal'
import { Cabecalho, Indicador } from '@/components/Padrao'
import {
  baixarBlob,
  salvarDocumentos,
  ANO_EXERCICIO,
  ehSaida,
  lerCatalogoLotes,
  lerLoteAtivo,
  gravarLoteAtivo,
  gravarLote,
  seloDeLote,
  nomeComLote,
  loteDoNomeArquivo,
  marcarFiscalAlterado,
  carregarDocumentos,
  conferirLote,
  hashDeCampos,
  removerDocumentos,
  resumoConferencia,
  type LoteConfig,
  type ConferenciaLote,
} from '@/lib/engine'

function dataBR(iso: string | null): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return d && m && a ? `${d}/${m}/${a}` : iso
}

function moeda(v: number, decimais = 2): string {
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}

export default function EscritaFiscal() {
  const { estado } = useApp()
  const inputRef = useRef<HTMLInputElement>(null)

  const [arquivo, setArquivo] = useState<ArquivoFiscal | null>(null)
  const [lendo, setLendo] = useState(false)
  const [regras, setRegras] = useState<Record<string, RegraCfop>>(() => lerRegrasCfop())
  const [cfopEditando, setCfopEditando] = useState<string | null>(null)
  const [debito, setDebito] = useState('')
  const [credito, setCredito] = useState('')
  const [historico, setHistorico] = useState('')
  // Tributos que geram linha própria (ex.: PIS 1,65% em contas próprias).
  const [tributos, setTributos] = useState<RegraTributo[]>([])
  const [novoTrib, setNovoTrib] = useState<RegraTributo>({
    tributo: 'PIS',
    aliquota: 1.65,
    debito: '',
    credito: '',
  })
  const [busca, setBusca] = useState('')
  const [mostrarSemRegra, setMostrarSemRegra] = useState(true)
  // Exercício = ano-calendário. Tudo é fechado dentro de um ano (2026 aqui).
  const [exercicio, setExercicio] = useState(ANO_EXERCICIO)
  const [gravados, setGravados] = useState<number | null>(null)
  const [salvando, setSalvando] = useState(false)
  // LOTE desta importação. O desta tela é sempre "Fiscal"; o movimento bancário
  // montado antes é "Financeiro". Os demais vêm do catálogo.
  const [lote, setLote] = useState(() => lerLoteAtivo())
  const [catalogo, setCatalogo] = useState(() => lerCatalogoLotes())
  const [novoLote, setNovoLote] = useState('')
  const [novoLoteDesc, setNovoLoteDesc] = useState('')
  const [mostrarNovoLote, setMostrarNovoLote] = useState(false)
  // Conferência da importação: novos, alterados, removidos e conflitos.
  const [conferencia, setConferencia] = useState<ConferenciaLote | null>(null)
  // Autorização explícita para sobrepor o que foi alterado no sistema.
  const [confirmadoSobrepor, setConfirmadoSobrepor] = useState(false)

  const montado = useMemo(() => {
    if (!arquivo) return null
    return montarLancamentos(arquivo.documentos, regras)
  }, [arquivo, regras])

  // CFOPs encontrados no arquivo, com quantidade e valor.
  const cfops = useMemo(() => {
    if (!arquivo) return []
    const m = new Map<string, { cfop: string; n: number; valor: number }>()
    for (const d of arquivo.documentos) {
      const k = d.cfop ?? '(sem CFOP)'
      const o = m.get(k) ?? { cfop: k, n: 0, valor: 0 }
      o.n++
      o.valor += d.valor
      m.set(k, o)
    }
    return [...m.values()].sort((a, b) => b.valor - a.valor)
  }, [arquivo])

  async function importar(file: File): Promise<void> {
    setLendo(true)
    try {
      const lido = await lerEscritaFiscal(file)

      // LOTE PELO NOME DO ARQUIVO.
      //
      // "VBMETAIS_2026_Deprecia_o.Lctos.xlsx" → Depreciação
      // "VBMETAIS_2026_Lctos.xlsx"            → Fiscal
      //
      // Isto é proteção, não conveniência: gravar a depreciação no lote Fiscal faria
      // a conferência achar que 13.853 documentos do Fiscal sumiram, e removidos são
      // apagados de verdade. O lote certo evita o acidente.
      const detectado = loteDoNomeArquivo(file.name)
      if (detectado && detectado !== lote) {
        setCatalogo((atual) => {
          // Se o lote ainda não existe no catálogo, cria na hora.
          if (atual.some((l) => l.nome === detectado)) return atual
          return gravarLote({
            nome: detectado,
            descricao: 'lote reconhecido pelo nome do arquivo',
            selo: 'bg-slate-100 text-slate-700 border-slate-300',
          })
        })
        setLote(detectado)
        gravarLoteAtivo(detectado)
        toast.info(`Lote detectado pelo nome do arquivo: ${detectado}`)
      }

      setArquivo(lido)
      toast.success(
        `${lido.documentos.length} documentos lidos${lido.descartadas ? ` (${lido.descartadas} linhas sem valor descartadas)` : ''}`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui ler o arquivo')
    } finally {
      setLendo(false)
    }
  }

  function editarCfop(cfop: string): void {
    const r = regras[cfop]
    setCfopEditando(cfop)
    setDebito(r?.debito ?? '')
    setCredito(r?.credito ?? '')
    setHistorico(r?.historico ?? CFOP_CONHECIDOS[cfop] ?? '')
    setTributos(r?.tributos ?? [])
  }

  function salvarCfop(): void {
    if (cfopEditando === null) return
    if (!debito.trim() || !credito.trim()) {
      toast.error('Informe a conta de débito e a de crédito.')
      return
    }
    const novo: Record<string, RegraCfop> = {
      ...regras,
      [cfopEditando]: {
        cfop: cfopEditando,
        descricao: CFOP_CONHECIDOS[cfopEditando] ?? '',
        debito: debito.trim(),
        credito: credito.trim(),
        historico: historico.trim() || CFOP_CONHECIDOS[cfopEditando] || '',
        tributos,
      },
    }
    setRegras(novo)
    gravarRegrasCfop(novo)
    setCfopEditando(null)
    toast.success(`CFOP ${cfopEditando} ligado às contas`)
  }

  function removerRegra(cfop: string): void {
    const novo = { ...regras }
    delete novo[cfop]
    setRegras(novo)
    gravarRegrasCfop(novo)
    toast.success(`Regra do CFOP ${cfop} removida`)
  }

  // Grava os documentos fiscais no banco próprio, fechados pelo exercício (ano).
  // É isso que alimenta Faturamento e Impostos no Dashboard e no DRE.
  async function gravarNoBanco(): Promise<void> {
    if (!arquivo) return
    setSalvando(true)
    try {
      // Contas resolvidas por linha do arquivo. É o que permite RECONSTRUIR o livro
      // fiscal ao reabrir o sistema, sem depender da tela nem da planilha.
      const contasPorLinha = new Map<
        number,
        { debito: string; credito: string; historico: string; complemento: string }
      >()
      for (const l of montado.lancamentos) {
        if (l.problema) continue
        if (!contasPorLinha.has(l.linhaFiscal)) {
          contasPorLinha.set(l.linhaFiscal, {
            debito: l.debito,
            credito: l.credito,
            // O TEXTO também precisa ser gravado: o histórico é o código fixo 9996 e
            // a descrição vive no Complemento. Sem gravar os dois, o razão mostrava
            // só "9996" e não se sabia do que se tratava.
            historico: l.historico,
            complemento: l.complemento,
          })
        }
      }

      const docs = arquivo.documentos.map((d) => ({
        // Identidade presa ao LOTE + EXERCÍCIO + número: é o que permite
        // "localizar do arquivo origem" e reconhecer o mesmo documento.
        chave: `${lote}|${exercicio}|${
          d.numero ?? `${d.data ?? ''}#${d.cfop ?? ''}#${d.valor.toFixed(2)}`
        }`,
        exercicio,
        data: d.data,
        numero: d.numero,
        cfop: d.cfop,
        participante: d.participante,
        valor: d.valor,
        saida: ehSaida(d.cfop),
        impostos: {
          icms: d.icms,
          pis: d.pis,
          cofins: d.cofins,
          iss: d.iss,
          ipi: d.ipi,
          irpj: d.irpj,
          csll: d.csll,
        },
        baseCalculo: d.baseCalculo,
        especie: d.especie,
        serie: d.serie,
        arquivoOrigem: arquivo.nomeArquivo,
        quando: new Date().toISOString(),
        lote,
        // As contas ficam GRAVADAS no documento. Sem isto, o livro fiscal não
        // conseguiria ser reconstruído ao reabrir — e os saldos voltariam a zero.
        debito: contasPorLinha.get(d.linha)?.debito ?? null,
        credito: contasPorLinha.get(d.linha)?.credito ?? null,
        // Histórico (o 9996 fixo) e o texto descritivo, gravados no documento.
        historico: contasPorLinha.get(d.linha)?.historico ?? null,
        complemento: contasPorLinha.get(d.linha)?.complemento ?? null,
        // Campos comparáveis + hash: é assim que a conferência sabe o que mudou
        // no arquivo desde a última importação.
        campos: {
          data: d.data,
          numero: d.numero,
          cfop: d.cfop,
          participante: d.participante,
          valor: d.valor.toFixed(2),
          debito: contasPorLinha.get(d.linha)?.debito ?? '',
          credito: contasPorLinha.get(d.linha)?.credito ?? '',
          complemento: d.complemento ?? '',
        },
      }))
      const docsComHash = docs.map((d) => ({ ...d, hash: hashDeCampos(d.campos ?? {}) }))

      // CONFERÊNCIA POR ORIGEM: compara com o que já existe NESTE lote. Se houver
      // documento alterado no sistema, não sobrepõe sem a autorização dele.
      const existentes = (await carregarDocumentos(exercicio)).filter(
        (x) => (x.lote || 'Fiscal') === lote,
      )
      const conf = conferirLote(
        lote,
        docsComHash.map((d) => ({
          chave: d.chave,
          hash: d.hash ?? '',
          rotulo: d.numero ?? d.chave,
          valor: d.valor,
          data: d.data,
          campos: d.campos,
        })),
        existentes.map((d) => ({
          chave: d.chave,
          hash: d.hash ?? '',
          rotulo: d.numero ?? d.chave,
          valor: d.valor,
          data: d.data,
          editadoNoSistema: d.editadoNoSistema ?? null,
          campos: d.campos,
        })),
      )
      setConferencia(conf)

      if (conf.precisaDecisao && !confirmadoSobrepor) {
        toast.warning(
          `${conf.conflitos.length} documentos foram alterados no sistema. Confirme se posso sobrepor.`,
        )
        return
      }

      // Remove do banco os documentos que não estão mais no arquivo (origem única:
      // só mexe no lote que está sendo importado).
      // TRAVA DE SEGURANÇA CONTRA REMOÇÃO EM MASSA.
      //
      // O lote separa as origens. Se um arquivo for gravado no lote errado — por
      // exemplo a depreciação (420 linhas) no lote Fiscal (13.853) — a conferência
      // concluiria que 13.853 documentos foram removidos e os apagaria de verdade.
      //
      // Regra: remover é permitido, mas quando passa de um quarto do lote e de 20
      // documentos, NADA é apagado sem a autorização explícita dele.
      const remover = conf.removidos
        .filter((r) => !conf.conflitos.some((c) => c.chave === r.chave))
        .map((r) => r.chave)

      const limiteSeguro = Math.max(20, Math.floor(conf.totalBanco * 0.25))
      const remocaoSuspeita = remover.length > limiteSeguro

      if (remocaoSuspeita && !confirmadoSobrepor) {
        setConferencia(conf)
        toast.error(
          `Bloqueado: o arquivo não traz ${remover.length} documentos deste lote. ` +
            `Isso costuma significar lote errado — confira o LOTE antes de continuar.`,
        )
        return
      }

      if (remover.length > 0) await removerDocumentos(remover)

      const total = await salvarDocumentos(docsComHash)
      setGravados(total)
      setConfirmadoSobrepor(false)

      // SINAL DE RECÁLCULO: avisa que houve importação nova. Todas as telas que
      // leem o livro (balancete, DRE, razão, balanço, dashboard) se atualizam
      // sozinhas a partir daqui — inclusive as abertas em outra aba.
      const valorGravado = docs.reduce((a, d) => a + d.valor, 0)
      await marcarFiscalAlterado(total, docs.length, valorGravado)
      toast.success(
        `${docs.length} documentos gravados no lote "${lote}" (total no banco: ${total})`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui gravar no banco')
    } finally {
      setSalvando(false)
    }
  }

  function baixarXlsx(): void {
    if (!montado) return
    const validos = montado.lancamentos.filter((l) => !l.problema)
    if (validos.length === 0) {
      toast.error('Nenhum lançamento pronto: ligue os CFOPs às contas primeiro.')
      return
    }
    // Apelido na frente e lote no meio: VB_Fiscal_lancamentos-phoenix.xlsx
    baixarBlob(
      nomeComLote(estado?.apelido ?? null, lote, 'lancamentos-phoenix.xlsx'),
      gerarXlsxPhoenix(validos),
    )
    toast.success(`${validos.length} lançamentos no leiaute do Phoenix`)
  }

  function baixarTxt(): void {
    if (!montado) return
    const validos = montado.lancamentos.filter((l) => !l.problema)
    if (validos.length === 0) {
      toast.error('Nenhum lançamento pronto: ligue os CFOPs às contas primeiro.')
      return
    }
    const txt = gerarTxtPhoenix(validos)
    baixarBlob(
      nomeComLote(estado?.apelido ?? null, lote, 'lancamentos-phoenix.txt'),
      new Blob([txt], { type: 'text/plain;charset=utf-8' }),
    )
    toast.success(`${validos.length} lançamentos em TXT delimitado`)
  }

  const prontos = montado?.lancamentos.filter((l) => !l.problema).length ?? 0
  const comProblema = montado ? montado.lancamentos.length - prontos : 0
  const valorTotal = montado?.lancamentos.reduce((a, l) => a + l.valor, 0) ?? 0

  const cfopsFiltrados = cfops.filter(
    (c) =>
      !busca.trim() ||
      c.cfop.includes(busca.trim()) ||
      (CFOP_CONHECIDOS[c.cfop] ?? '').toLowerCase().includes(busca.trim().toLowerCase()),
  )

  return (
    <div className="w-full px-2 py-2">
      <Cabecalho
        titulo="Escrita Fiscal → Contábil"
        descricao="Importa a escrita fiscal e gera os lançamentos no leiaute contábil do Contmatic Phoenix"
        icone={FileUp}
        cor="laranja"
        acoes={
          montado && (
            <span className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={baixarXlsx}>
                <FileSpreadsheet className="mr-1 h-3 w-3" /> Baixar XLSX (Phoenix)
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={baixarTxt}>
                <Download className="mr-1 h-3 w-3" /> Baixar TXT
              </Button>
            </span>
          )
        }
      />

      {/* Passo 1 — importar */}
      <Card className="mb-2">
        <CardContent className="flex flex-wrap items-center gap-2 py-2">
          <Button
            size="sm"
            className="h-8 text-[11px]"
            onClick={() => inputRef.current?.click()}
            disabled={lendo}
          >
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            {lendo ? 'Lendo…' : 'Escolher o arquivo da escrita fiscal'}
          </Button>
          <span className="text-[10px] text-slate-500">
            XLSX · XLS · CSV · TXT — reconhece data, número, CFOP, participante, valor e os impostos
            (ICMS, PIS, COFINS, ISS, IPI)
          </span>

          {/* LOTE: cada importação entra no banco marcada pela origem. */}
          <div className="flex items-end gap-1">
            <div>
              <Label className="text-[10px] uppercase text-slate-500">Lote</Label>
              <select
                value={lote}
                onChange={(e) => {
                  setLote(e.target.value)
                  gravarLoteAtivo(e.target.value)
                }}
                className="h-7 rounded border border-slate-300 px-1 text-[11px]"
              >
                {catalogo.map((l) => (
                  <option key={l.nome} value={l.nome}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[10px]"
              title="Criar um lote novo"
              onClick={() => setMostrarNovoLote((s) => !s)}
            >
              <Plus className="h-3 w-3" />
            </Button>
          </div>

          {/* Exercício = ano-calendário. Toda apuração é fechada dentro do ano. */}
          <div className="flex items-center gap-1">
            <Label className="text-[10px] uppercase text-slate-500">Exercício</Label>
            <Input
              value={exercicio}
              onChange={(e) => setExercicio(Number(e.target.value) || ANO_EXERCICIO)}
              className="h-7 w-[70px] text-[11px]"
            />
            <span className="text-[9px] text-slate-400">ano-calendário</span>
          </div>

          {gravados !== null && (
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-800">
              {gravados.toLocaleString('pt-BR')} documentos no banco
            </span>
          )}
          <span className={`rounded border px-1.5 py-0.5 text-[10px] ${seloDeLote(lote)}`}>
            lote: {lote}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-1.5 text-[10px]"
            onClick={() => setMostrarNovoLote((s) => !s)}
            title="Criar um lote novo"
          >
            <Plus className="h-3 w-3" />
          </Button>
          {mostrarNovoLote && (
            <span className="flex flex-wrap items-end gap-1.5 rounded border border-slate-300 bg-slate-50 p-1.5">
              <Input
                value={novoLote}
                onChange={(e) => setNovoLote(e.target.value)}
                placeholder="Nome do lote (ex.: Seguros)"
                className="h-7 w-[150px] text-[11px]"
              />
              <Input
                value={novoLoteDesc}
                onChange={(e) => setNovoLoteDesc(e.target.value)}
                placeholder="Para que serve"
                className="h-7 w-[200px] text-[11px]"
              />
              <Button
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => {
                  const nome = novoLote.trim()
                  if (!nome) {
                    toast.error('Dê um nome ao lote.')
                    return
                  }
                  const criado: LoteConfig = {
                    nome,
                    descricao: novoLoteDesc.trim() || 'lote criado por você',
                    selo: 'bg-slate-100 text-slate-700 border-slate-300',
                  }
                  setCatalogo(gravarLote(criado))
                  setLote(nome)
                  gravarLoteAtivo(nome)
                  setNovoLote('')
                  setNovoLoteDesc('')
                  setMostrarNovoLote(false)
                  toast.success(`Lote "${nome}" criado`)
                }}
              >
                Criar
              </Button>
            </span>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.txt,.ods"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void importar(f)
            }}
          />
          {arquivo && (
            <span className="ml-auto flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-800">
              <CheckCircle2 className="h-3 w-3" />
              {arquivo.nomeArquivo} · {arquivo.documentos.length} documentos
            </span>
          )}
        </CardContent>
      </Card>

      {!arquivo && (
        <Card>
          <CardContent className="space-y-2 py-8 text-center">
            <FileUp className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-600">Importe a escrita fiscal para começar.</p>
            <p className="mx-auto max-w-2xl text-[11px] text-slate-500">
              O arquivo precisa ter, ao menos, uma coluna de <strong>Valor</strong>. Se tiver{' '}
              <strong>Data</strong>, <strong>CFOP</strong>, <strong>Número</strong> e{' '}
              <strong>Participante</strong>, o sistema usa para montar o histórico e o complemento
              de cada lançamento.
            </p>
          </CardContent>
        </Card>
      )}

      {arquivo && montado && (
        <>
          {/* Indicadores */}
          <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            <Indicador
              rotulo="Documentos"
              valor={arquivo.documentos.length.toLocaleString('pt-BR')}
              detalhe="linhas com valor"
              cor="laranja"
            />
            <Indicador
              rotulo="Valor total"
              valor={moeda(valorTotal)}
              detalhe="soma dos documentos"
              cor="azul"
            />
            <Indicador
              rotulo="Lançamentos prontos"
              valor={prontos.toLocaleString('pt-BR')}
              detalhe="com conta de débito e crédito"
              cor="verde"
            />
            <Indicador
              rotulo="Pendentes de regra"
              valor={comProblema.toLocaleString('pt-BR')}
              detalhe="CFOP sem conta ligada"
              cor={comProblema > 0 ? 'ambar' : 'verde'}
            />
          </div>

          {/* Avisos do que não foi reconhecido */}
          {(arquivo.naoReconhecidas.length > 0 || arquivo.descartadas > 0) && (
            <Card className="mb-2 border-amber-200 bg-amber-50/60">
              <CardContent className="py-1.5 text-[10px] text-amber-900">
                <p className="flex items-start gap-1">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>
                    {arquivo.descartadas > 0 && (
                      <>
                        <strong>{arquivo.descartadas}</strong> linhas sem valor foram
                        descartadas.{' '}
                      </>
                    )}
                    {arquivo.naoReconhecidas.length > 0 && (
                      <>
                        Colunas não usadas: <strong>{arquivo.naoReconhecidas.join(', ')}</strong>.
                        Elas não entram no lançamento contábil.
                      </>
                    )}
                  </span>
                </p>
              </CardContent>
            </Card>
          )}

          {/* Passo 2 — ligar CFOP */}
          <section className="mb-2 rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2 py-1.5">
              <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <ListTree className="h-3.5 w-3.5" /> Passo 2 — ligar cada CFOP às contas
              </h2>
              <div className="relative">
                <Search className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-400" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="filtrar CFOP"
                  className="h-6 w-[150px] pl-5 text-[10px]"
                />
              </div>
            </header>

            <div className="overflow-x-auto">
              <table className="tabela-sistema w-full min-w-[860px] text-[10px]">
                <thead>
                  <tr>
                    <th className="text-left">CFOP</th>
                    <th className="text-left">Natureza</th>
                    <th className="text-right">Docs</th>
                    <th className="text-right">Valor</th>
                    <th className="text-left">Débito</th>
                    <th className="text-left">Crédito</th>
                    <th className="text-left">Histórico</th>
                    <th className="text-center"> </th>
                  </tr>
                </thead>
                <tbody>
                  {cfopsFiltrados.map((c) => {
                    const r = regras[c.cfop]
                    const ligado = Boolean(r?.debito && r?.credito)
                    return (
                      <tr key={c.cfop} className={ligado ? '' : 'bg-amber-50/50'}>
                        <td className="font-mono font-semibold text-slate-900">{c.cfop}</td>
                        <td
                          className="max-w-[240px] truncate text-slate-600"
                          title={CFOP_CONHECIDOS[c.cfop] ?? ''}
                        >
                          {CFOP_CONHECIDOS[c.cfop] ?? '—'}
                        </td>
                        <td className="text-right font-mono">{c.n.toLocaleString('pt-BR')}</td>
                        <td className="whitespace-nowrap text-right font-mono">{moeda(c.valor)}</td>
                        <td className="font-mono text-[10px]">
                          {r?.debito ? (
                            <span className="rounded bg-indigo-50 px-1 text-indigo-800">
                              {r.debito}
                            </span>
                          ) : (
                            <span className="text-amber-700">—</span>
                          )}
                        </td>
                        <td className="font-mono text-[10px]">
                          {r?.credito ? (
                            <span className="rounded bg-violet-50 px-1 text-violet-800">
                              {r.credito}
                            </span>
                          ) : (
                            <span className="text-amber-700">—</span>
                          )}
                        </td>
                        <td
                          className="max-w-[220px] truncate text-slate-600"
                          title={r?.historico ?? ''}
                        >
                          {r?.historico ?? '—'}
                        </td>
                        <td className="whitespace-nowrap text-center">
                          <button
                            type="button"
                            onClick={() => editarCfop(c.cfop)}
                            className="text-[10px] font-medium text-blue-700 underline hover:text-blue-900"
                          >
                            {ligado ? 'alterar' : 'ligar contas'}
                          </button>
                          {ligado && (
                            <button
                              type="button"
                              onClick={() => removerRegra(c.cfop)}
                              className="ml-2 text-[10px] text-slate-400 underline hover:text-rose-600"
                            >
                              remover
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Editor do CFOP */}
            {cfopEditando !== null && (
              <div className="border-t border-slate-200 bg-slate-50 p-2">
                <p className="mb-1.5 text-[11px] font-semibold text-slate-800">
                  CFOP {cfopEditando}
                  {CFOP_CONHECIDOS[cfopEditando] && (
                    <span className="ml-1.5 font-normal text-slate-500">
                      — {CFOP_CONHECIDOS[cfopEditando]}
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <Label className="text-[10px] uppercase text-slate-500">Conta débito</Label>
                    <Input
                      value={debito}
                      onChange={(e) => setDebito(e.target.value)}
                      placeholder="ex.: 3500"
                      className="h-7 w-[110px] text-[11px]"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-slate-500">Conta crédito</Label>
                    <Input
                      value={credito}
                      onChange={(e) => setCredito(e.target.value)}
                      placeholder="ex.: 2050"
                      className="h-7 w-[110px] text-[11px]"
                    />
                  </div>
                  <div className="min-w-[240px] flex-1">
                    <Label className="text-[10px] uppercase text-slate-500">Histórico padrão</Label>
                    <Input
                      value={historico}
                      onChange={(e) => setHistorico(e.target.value)}
                      placeholder={CFOP_CONHECIDOS[cfopEditando] ?? 'Histórico do lançamento'}
                      className="h-7 text-[11px]"
                    />
                  </div>
                  <Button size="sm" className="h-7 text-[10px]" onClick={salvarCfop}>
                    <Save className="mr-1 h-3 w-3" /> Gravar regra
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[10px]"
                    onClick={() => setCfopEditando(null)}
                  >
                    Cancelar
                  </Button>
                </div>
                {estado && (
                  <p className="mt-1 text-[9px] text-slate-500">
                    Dica: as contas são as <strong>reduzidas</strong> do seu Plano de Contas —
                    exatamente como no Contmatic.
                  </p>
                )}

                {/* TRIBUTOS: cada um vira uma linha própria no arquivo gerado.
                    É assim no seu padrão: a nota 404395 gera a linha do custo (1.370,82)
                    e a linha do PIS (22,62 = 1,65%). */}
                <div className="mt-2 rounded border border-slate-300 bg-white p-1.5">
                  <p className="text-[10px] font-semibold text-slate-700">
                    Tributos que geram linha própria nesta nota
                  </p>
                  <p className="text-[9px] text-slate-500">
                    A nota sai com o valor cheio e mais uma linha por tributo, calculada pela
                    alíquota. Deixe vazio se a nota gera só o lançamento principal.
                  </p>

                  {tributos.length > 0 && (
                    <table className="mt-1 w-full text-[10px]">
                      <thead>
                        <tr className="text-left text-slate-500">
                          <th>Tributo</th>
                          <th>Alíquota</th>
                          <th>Débito</th>
                          <th>Crédito</th>
                          <th> </th>
                        </tr>
                      </thead>
                      <tbody>
                        {tributos.map((t, i) => (
                          <tr key={`${t.tributo}-${i}`}>
                            <td className="font-semibold">{t.tributo}</td>
                            <td className="font-mono">{t.aliquota.toFixed(2)}%</td>
                            <td className="font-mono">{t.debito}</td>
                            <td className="font-mono">{t.credito}</td>
                            <td>
                              <button
                                type="button"
                                onClick={() => setTributos((s) => s.filter((_, j) => j !== i))}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                remover
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  <p className="mt-1 rounded bg-emerald-50 px-1.5 py-1 text-[9px] text-emerald-900">
                    <strong>Não é necessário preencher</strong> na integração normal: os impostos
                    (PIS 1,65%, COFINS 7,60%) já foram tratados no fiscal. Aqui só se o arquivo
                    fiscal vier <em>sem</em> os impostos destacados.
                  </p>
                  <div className="mt-1 flex flex-wrap items-end gap-1.5">
                    <div>
                      <Label className="text-[9px] uppercase text-slate-500">Tributo</Label>
                      <select
                        value={novoTrib.tributo}
                        onChange={(e) =>
                          setNovoTrib((t) => ({
                            ...t,
                            tributo: e.target.value as RegraTributo['tributo'],
                          }))
                        }
                        className="h-7 rounded border border-slate-300 px-1 text-[11px]"
                      >
                        <option value="PIS">PIS</option>
                        <option value="COFINS">COFINS</option>
                        <option value="ICMS">ICMS</option>
                        <option value="IPI">IPI</option>
                        <option value="ISS">ISS</option>
                      </select>
                    </div>
                    <div>
                      <Label className="text-[9px] uppercase text-slate-500">Alíquota %</Label>
                      <Input
                        value={String(novoTrib.aliquota)}
                        onChange={(e) =>
                          setNovoTrib((t) => ({ ...t, aliquota: Number(e.target.value) || 0 }))
                        }
                        className="h-7 w-[70px] text-[11px]"
                      />
                    </div>
                    <div>
                      <Label className="text-[9px] uppercase text-slate-500">Débito</Label>
                      <Input
                        value={novoTrib.debito}
                        onChange={(e) => setNovoTrib((t) => ({ ...t, debito: e.target.value }))}
                        placeholder="42"
                        className="h-7 w-[70px] text-[11px]"
                      />
                    </div>
                    <div>
                      <Label className="text-[9px] uppercase text-slate-500">Crédito</Label>
                      <Input
                        value={novoTrib.credito}
                        onChange={(e) => setNovoTrib((t) => ({ ...t, credito: e.target.value }))}
                        placeholder="269"
                        className="h-7 w-[70px] text-[11px]"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px]"
                      onClick={() => {
                        if (!novoTrib.debito || !novoTrib.credito) {
                          toast.error('Informe as contas de débito e crédito do tributo.')
                          return
                        }
                        setTributos((s) => [...s, { ...novoTrib }])
                      }}
                    >
                      <Plus className="mr-1 h-3 w-3" /> Adicionar
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Passo 3 — prévia e geração */}
          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-2 py-1.5">
              <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <ArrowRight className="h-3.5 w-3.5" /> Passo 3 — conferir e gerar o arquivo do
                Phoenix
              </h2>
              <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-600">
                <input
                  type="checkbox"
                  checked={mostrarSemRegra}
                  onChange={(e) => setMostrarSemRegra(e.target.checked)}
                  className="h-3 w-3"
                />
                mostrar pendentes
              </label>
            </header>

            <div className="max-h-[46vh] overflow-auto">
              <table className="tabela-sistema w-full min-w-[900px] text-[10px]">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className="text-left">Data</th>
                    <th className="text-left">Débito</th>
                    <th className="text-left">Crédito</th>
                    <th className="text-right">Valor</th>
                    <th className="text-left">Histórico</th>
                    <th className="text-left">Complemento</th>
                    <th className="text-center">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {montado.lancamentos
                    .filter((l) => mostrarSemRegra || !l.problema)
                    .slice(0, 400)
                    .map((l, i) => (
                      <tr
                        key={`${l.linhaFiscal}-${i}`}
                        className={l.problema ? 'bg-amber-50/60' : ''}
                      >
                        <td className="whitespace-nowrap">{dataBR(l.data)}</td>
                        <td className="font-mono">{l.debito || '—'}</td>
                        <td className="font-mono">{l.credito || '—'}</td>
                        <td className="whitespace-nowrap text-right font-mono font-semibold">
                          {moeda(l.valor)}
                        </td>
                        <td className="max-w-[240px] truncate" title={l.historico}>
                          {l.historico || '—'}
                        </td>
                        <td className="max-w-[240px] truncate text-slate-600" title={l.complemento}>
                          {l.complemento || '—'}
                        </td>
                        <td className="whitespace-nowrap text-center">
                          {l.problema ? (
                            <span
                              className="rounded bg-amber-100 px-1 text-[9px] text-amber-800"
                              title={l.problema}
                            >
                              pendente
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-100 px-1 text-[9px] text-emerald-800">
                              pronto
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {montado.lancamentos.length > 400 && (
              <p className="border-t border-slate-200 px-2 py-1 text-[9px] text-slate-500">
                Mostrando os 400 primeiros de {montado.lancamentos.length.toLocaleString('pt-BR')}.
                O arquivo gerado leva todos.
              </p>
            )}
            <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-2 py-1.5">
              <Button
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => void gravarNoBanco()}
                disabled={salvando}
              >
                <Save className="mr-1 h-3 w-3" />
                {salvando ? 'Gravando…' : `Gravar no banco (exercício ${exercicio})`}
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={baixarXlsx}>
                <FileSpreadsheet className="mr-1 h-3 w-3" /> XLSX do Phoenix ({prontos})
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={baixarTxt}>
                <Download className="mr-1 h-3 w-3" /> TXT delimitado
              </Button>
              <p className="text-[9px] text-slate-500">
                Leiaute: Data · Conta Debito · Conta Credito · Valor · Historico · Complemento
              </p>
            </footer>

            {/* CONFERÊNCIA DA IMPORTAÇÃO POR ORIGEM */}
            {conferencia && (
              <div className="border-t border-slate-200 bg-slate-50 px-2.5 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Conferência do lote {conferencia.lote} — {resumoConferencia(conferencia)}
                </p>

                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                    {conferencia.novos.length} novos
                  </span>
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-800">
                    {conferencia.alterados.length} alterados no arquivo
                  </span>
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-800">
                    {conferencia.removidos.length} removidos
                  </span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-semibold text-slate-700">
                    {conferencia.iguais} iguais
                  </span>
                  {conferencia.conflitos.length > 0 && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
                      <AlertTriangle className="mr-1 inline h-2.5 w-2.5" />
                      {conferencia.conflitos.length} alterados NO SISTEMA
                    </span>
                  )}
                </div>

                {/* ALERTA DE SOBREPOSIÇÃO */}
                {conferencia.conflitos.length > 0 && (
                  <div className="mt-1.5 rounded border border-amber-300 bg-amber-50 p-2">
                    <p className="text-[10.5px] font-semibold text-amber-900">
                      {conferencia.conflitos.length} documento(s) desta origem foram alterados no
                      sistema e também mudaram no arquivo.
                    </p>
                    <p className="text-[9.5px] text-amber-800">
                      Posso sobrepor com o do arquivo, ou mantenho o que você ajustou?
                    </p>
                    <ul className="mt-1 max-h-[80px] overflow-auto text-[9.5px] text-amber-900">
                      {conferencia.conflitos.slice(0, 12).map((c) => (
                        <li key={c.chave} className="truncate">
                          <strong>{c.rotulo}</strong> · arquivo {c.valor.toFixed(2)} · sistema{' '}
                          {(c.valorAntigo ?? 0).toFixed(2)}
                          {c.camposMudados?.length ? ` · ${c.camposMudados.join(', ')}` : ''}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        className="h-6 bg-amber-600 text-[10px] text-white hover:bg-amber-700"
                        onClick={() => {
                          setConfirmadoSobrepor(true)
                          void gravarNoBanco()
                        }}
                      >
                        Sobrepõe com o arquivo
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[10px]"
                        onClick={() => {
                          setConferencia(null)
                          setConfirmadoSobrepor(false)
                          toast.info('Mantive os valores do sistema. Nada foi sobreposto.')
                        }}
                      >
                        Mantém os do sistema
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <p className="mt-1.5 text-center text-[9px] text-slate-400">
            A ligação CFOP → contas fica guardada no navegador e é reaproveitada nas próximas
            importações. O arquivo gerado leva apenas os lançamentos com débito e crédito definidos.
          </p>
        </>
      )}

      {!estado && (
        <p className="mt-2 text-center text-[10px] text-slate-500">
          A planilha do movimento bancário não está carregada — isso não impede usar esta aba,
          porque os documentos vêm do arquivo que você importa aqui.{' '}
          <Link to="/" className="underline">
            Importar a planilha
          </Link>
        </p>
      )}
    </div>
  )
}
