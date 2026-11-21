import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  PlusCircle,
  PencilLine,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  processar,
  useApp,
  definirEstado,
  limparTudo,
  carregarDecisoes,
  carregarLiberadas,
} from '@/lib/engine'
import { lerPlanilha } from '@/lib/engine/importar'
import { resumoTratamento } from '@/lib/engine/aplicar'
import { sincronizar, contarLancamentos, ultimaSincronizacao } from '@/lib/engine/db-bridge'
import type { ResumoSync } from '@/lib/engine/db-bridge'
import { contarDecisoes } from '@/lib/engine/db'
import {
  salvarBackup,
  infoBackup,
  baixarBackup,
  lerBackup,
  restaurarBackup,
  recuperarDoBackupLocal,
  lerBackupDeTexto,
  apelidosDisponiveis,
  lerApelidoSalvo,
  gravarApelido,
  apelidoDoNomeArquivo,
  protegerAlteracoesDoSistema,
  salvarSnapshot,
  resumoSnapshot,
  lerSnapshot,
  quandoLegivel,
} from '@/lib/engine'
import type { DivergenciaProtegida } from '@/lib/engine'
import {
  ShieldCheck,
  Download,
  FileCode2,
  FileText,
  LayoutDashboard,
  ListChecks,
} from 'lucide-react'
import { toast } from 'sonner'
import Pendentes from './Pendentes'
import { montarAplicacoes, gerarVBA, gerarDados, baixar, gerarCSV } from '@/lib/engine/exportar'

export default function Index() {
  const { estado, decisoes, liberados } = useApp()
  const [etapa, setEtapa] = useState<string>('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [sync, setSync] = useState<ResumoSync | null>(null)
  const [noBanco, setNoBanco] = useState<number | null>(null)
  const [ultima, setUltima] = useState<{ lote: string; quando: string } | null>(null)
  const [recuperadas, setRecuperadas] = useState<{ recuperadas: number; orfas: number } | null>(
    null,
  )
  const [noBancoDecisoes, setNoBancoDecisoes] = useState<number | null>(null)
  const [gravadasAntes, setGravadasAntes] = useState(0)
  const [incluirTeste, setIncluirTeste] = useState(false)
  // Empresa (apelido) escolhida ao abrir: um banco, uma empresa por vez.
  const [apelido, setApelido] = useState<string | null>(() => lerApelidoSalvo())
  const [ignoradosEmpresa, setIgnoradosEmpresa] = useState(0)
  const [backup, setBackup] = useState<{
    quando: string
    decisoes: number
    liberadas: number
  } | null>(null)
  const [restaurado, setRestaurado] = useState<string | null>(null)
  // Conflito planilha × sistema: o que foi protegido na última importação.
  const [protegidos, setProtegidos] = useState<DivergenciaProtegida[]>([])
  const [camposBlindados, setCamposBlindados] = useState(0)
  // Pergunta de abertura: importar planilha nova ou abrir o último banco?
  const [snapshot, setSnapshot] = useState<{
    existe: boolean
    total: number
    apelido?: string
    executadoEm?: string
    nomeArquivo?: string
  } | null>(null)
  const [abrindo, setAbrindo] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const backupRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void (async () => {
      // Se o banco foi limpo mas o snapshot automático sobreviveu, restaura primeiro.
      const rec = await recuperarDoBackupLocal()
      if (rec) {
        setRestaurado(
          `Backup automático restaurado: ${rec.decisoes} decisões e ${rec.liberadas} linhas gravadas`,
        )
      }
      setNoBanco(await contarLancamentos())
      setNoBancoDecisoes(await contarDecisoes())
      setBackup(infoBackup())
      const u = await ultimaSincronizacao()
      setUltima(u ? { lote: u.lote, quando: u.quando } : null)
      // Existe banco guardado para abrir sem reimportar a planilha?
      setSnapshot(await resumoSnapshot())
    })()
  }, [])

  // ABRIR O ÚLTIMO BANCO (sem importar planilha nova).
  //
  // Reconstrói o estado a partir do snapshot: as abas ficam como estavam e as
  // decisões voltam pela chave natural. É a resposta "NÃO" à pergunta da abertura.
  async function abrirUltimoBanco(): Promise<void> {
    setAbrindo(true)
    setErro(null)
    try {
      setEtapa('Abrindo o último banco…')
      const snap = await lerSnapshot()
      if (!snap) {
        toast.error('Não há banco guardado para abrir. Importe a planilha.')
        return
      }

      setEtapa('Rodando as rotinas sobre o banco guardado…')
      await new Promise((r) => setTimeout(r, 30))
      const rotinas = processar(snap.bd, snap.cliFor)

      const novoEstado = {
        nomeArquivo: snap.nomeArquivo,
        bd: snap.bd,
        cliFor: snap.cliFor,
        planoContas: snap.planoContas,
        resultado: rotinas,
        executadoEm: snap.executadoEm,
        ignoradosTeste: snap.ignoradosTeste,
        apelido: snap.apelido,
        ignoradosOutraEmpresa: snap.ignoradosOutraEmpresa,
      }
      definirEstado(novoEstado)

      setEtapa('Recuperando as decisões já tomadas…')
      const rec = await carregarDecisoes(novoEstado)
      const lib = await carregarLiberadas(novoEstado)
      setRecuperadas({
        recuperadas: rec.recuperadas + lib.recuperadas,
        orfas: rec.orfas + lib.orfas,
      })
      setGravadasAntes(lib.recuperadas)
      if (snap.apelido) {
        setApelido(snap.apelido)
        gravarApelido(snap.apelido)
      }
      toast.success(
        `Banco aberto: ${snap.bd.length.toLocaleString('pt-BR')} lançamentos${snap.apelido ? ` de ${snap.apelido}` : ''}`,
      )
      setEtapa('')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não consegui abrir o banco guardado.')
    } finally {
      setAbrindo(false)
    }
  }

  async function importar(file: File) {
    setOcupado(true)
    setErro(null)
    setSync(null)

    // APELIDO PELO NOME DO ARQUIVO: o arquivo do Alberto traz "VBMETAIS", então o
    // lote é VB. Se o nome não identificar a empresa, vale o que estiver escolhido.
    const doNome = apelidoDoNomeArquivo(file.name)
    if (doNome && doNome !== apelido) {
      setApelido(doNome)
      gravarApelido(doNome)
      toast.info(`Apelido detectado pelo nome do arquivo: ${doNome}`)
    }
    const apelidoUsado = doNome ?? apelido

    try {
      // Backup completo ANTES de mexer em qualquer coisa: se a leitura falhar no
      // meio, o que o Alberto já tinha decidido continua salvo.
      setEtapa('Fazendo backup das suas decisões…')
      await salvarBackup(file.name, true)

      const lido = await lerPlanilha(file, setEtapa, { incluirTeste, apelido: apelidoUsado })
      const { cliFor, planoContas, nomeArquivo, ignoradosTeste, ignoradosOutraEmpresa } = lido
      setIgnoradosEmpresa(ignoradosOutraEmpresa)

      // CONFLITO: o que foi alterado NO SISTEMA não é substituído pela planilha.
      // O que mudou só na planilha é atualizado normalmente. O que a planilha mudou
      // num campo que você já tinha decidido fica com o SEU valor, e é relatado.
      setEtapa('Protegendo as alterações que você fez no sistema…')
      const protecao = await protegerAlteracoesDoSistema(lido.bd, apelidoUsado)
      setProtegidos(protecao.protegidos)
      setCamposBlindados(protecao.camposBlindados)
      const bd = protecao.bd

      setEtapa('Comparando com o banco…')
      await new Promise((r) => setTimeout(r, 30))
      const resultado = await sincronizar(bd, true)
      setSync(resultado)

      setEtapa('Rodando as rotinas 1, 2 e 3…')
      await new Promise((r) => setTimeout(r, 30))
      const rotinas = processar(bd, cliFor)

      const novoEstado = {
        nomeArquivo,
        bd,
        cliFor,
        planoContas,
        resultado: rotinas,
        executadoEm: new Date().toISOString(),
        ignoradosTeste,
        apelido: apelidoUsado ?? undefined,
        ignoradosOutraEmpresa,
      }
      definirEstado(novoEstado)

      // Traz de volta as decisões já tomadas, presas pela chave natural (seq).
      setEtapa('Recuperando as decisões já tomadas…')
      const rec = await carregarDecisoes(novoEstado)

      // Traz também as linhas que ele já mandou "gravar do jeito que está".
      // Sem isto, toda nova importação apagava o trabalho anterior.
      const lib = await carregarLiberadas(novoEstado)

      setRecuperadas({
        recuperadas: rec.recuperadas + lib.recuperadas,
        orfas: rec.orfas + lib.orfas,
      })
      setGravadasAntes(lib.recuperadas)
      setNoBanco(await contarLancamentos())

      // Guarda a fotografia do banco: é o que permite abrir depois SEM reimportar
      // a planilha, quando ele responder "não" à pergunta da abertura.
      await salvarSnapshot(novoEstado)
      setSnapshot(await resumoSnapshot())
      if (apelidoUsado) {
        toast.success(
          `Importado para o apelido ${apelidoUsado}${ignoradosOutraEmpresa > 0 ? ` — ${ignoradosOutraEmpresa} lançamentos de outras empresas ficaram fora` : ''}`,
        )
      }
      setEtapa('')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ler a planilha.')
    } finally {
      setOcupado(false)
    }
  }

  function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) void importar(f)
    e.target.value = ''
  }

  // Aviso de sincronização, quando houve diferença
  const avisoSync = sync && (
    <Card className="mt-4">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" /> O que mudou desde a última importação
        </CardTitle>
        <CardDescription>
          {sync.primeiraImportacao
            ? 'Primeira importação: todos os lançamentos foram gravados no banco.'
            : `${sync.inalterados.toLocaleString('pt-BR')} lançamentos já estavam iguais e não foram reimportados.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Badge className="bg-green-100 text-green-800">
          <PlusCircle className="mr-1 h-3 w-3" /> {sync.inseridos.length} inseridos
        </Badge>
        <Badge className="bg-amber-100 text-amber-800">
          <PencilLine className="mr-1 h-3 w-3" /> {sync.alterados.length} alterados
        </Badge>
        <Badge className="bg-red-100 text-red-800">
          <Trash2 className="mr-1 h-3 w-3" /> {sync.excluidos.length} excluídos
        </Badge>
        <Badge variant="outline">
          Banco: {sync.totalBancoAntes.toLocaleString('pt-BR')} →{' '}
          {sync.totalBancoDepois.toLocaleString('pt-BR')}
        </Badge>
        {recuperadas && recuperadas.recuperadas > 0 && (
          <Badge className="bg-purple-100 text-purple-800">
            {recuperadas.recuperadas} decisões suas recuperadas
            {gravadasAntes > 0 ? ` (${gravadasAntes} já gravadas como estavam)` : ''}
            {recuperadas.orfas > 0 ? ` · ${recuperadas.orfas} sem lançamento` : ''}
          </Badge>
        )}
        {/* Conflito planilha × sistema */}
        {camposBlindados > 0 && (
          <Badge className="bg-sky-100 text-sky-800">
            <ShieldCheck className="mr-1 h-3 w-3" />
            {camposBlindados} campos seus preservados
            {protegidos.length > 0 ? ` · ${protegidos.length} com valor diferente na planilha` : ''}
          </Badge>
        )}
        <Button asChild size="sm" variant="ghost">
          <Link to="/historico">
            Ver histórico <ArrowRight className="ml-1 h-3 w-3" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )

  if (!estado) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-16">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white shadow-sm">
            MB
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Movimento Bancário</h1>
          <p className="mt-1 text-sm text-slate-600">
            Importe a planilha. O sistema roda as três rotinas e mostra apenas o que falta tratar.
          </p>
        </div>

        {/* PERGUNTA DE ABERTURA: importar planilha nova ou continuar do último banco? */}
        {snapshot?.existe && (
          <Card className="mb-4 border-indigo-200 bg-indigo-50/50">
            <CardContent className="space-y-2 pt-4">
              <p className="text-sm font-semibold text-indigo-900">
                Deseja importar uma nova atualização da planilha?
              </p>
              <p className="text-[11px] text-indigo-800">
                Já existe um banco guardado com{' '}
                <strong>{snapshot.total.toLocaleString('pt-BR')} lançamentos</strong>
                {snapshot.apelido ? ` de ${snapshot.apelido}` : ''}, de{' '}
                {quandoLegivel(snapshot.executadoEm)}.
                {snapshot.nomeArquivo ? ` Arquivo: ${snapshot.nomeArquivo}.` : ''}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => inputRef.current?.click()}
                  disabled={ocupado || abrindo}
                >
                  <Upload className="mr-1.5 h-3.5 w-3.5" /> Sim, importar planilha nova
                </Button>
                <Button
                  size="sm"
                  onClick={() => void abrirUltimoBanco()}
                  disabled={ocupado || abrindo}
                >
                  {abrindo ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Não, abrir o último banco
                </Button>
              </div>
              <p className="text-[10px] text-indigo-700">
                Abrindo o último banco, todas as abas ficam disponíveis como se a planilha já
                tivesse sido atualizada — inclusive suas decisões.
              </p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="space-y-4 pt-6">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={ocupado}
              className="flex w-full flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-12 transition hover:border-slate-400 hover:bg-slate-100 disabled:opacity-60"
            >
              {ocupado ? (
                <Loader2 className="h-10 w-10 animate-spin text-slate-400" />
              ) : (
                <Upload className="h-10 w-10 text-slate-400" />
              )}
              <span className="text-base font-medium text-slate-800">
                {ocupado ? 'Processando…' : 'Escolher a planilha (.xlsm)'}
              </span>
              <span className="text-sm text-slate-500">
                Lida no seu navegador — o arquivo não sai do seu computador
              </span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsm,.xlsx"
              onChange={aoEscolher}
              className="hidden"
            />

            {/* EMPRESA (apelido): um banco, uma empresa por vez */}
            <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-2.5 text-left">
              <p className="text-[11px] font-semibold text-indigo-900">Empresa (apelido)</p>
              <p className="text-[10px] text-indigo-800">
                O banco é único, mas cada empresa é tratada separada. Ao escolher o apelido, só os
                lançamentos daquela empresa são carregados — e RECICLE entra como ALENA.
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setApelido(null)
                    gravarApelido(null)
                  }}
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    apelido === null
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  Todas
                </button>
                {apelidosDisponiveis().map((e) => (
                  <button
                    key={e.apelido}
                    type="button"
                    onClick={() => {
                      setApelido(e.apelido)
                      gravarApelido(e.apelido)
                    }}
                    title={e.nome}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      apelido === e.apelido
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {e.apelido}
                  </button>
                ))}
              </div>
            </div>

            {/* Filtro dos lançamentos de teste */}
            <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-left">
              <input
                type="checkbox"
                checked={incluirTeste}
                onChange={(e) => setIncluirTeste(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span className="text-xs text-slate-600">
                <strong className="text-slate-800">Incluir lançamentos de teste</strong> — os de Seq
                99.000 em diante. Desmarcado (recomendado), só a base real é processada; a planilha
                não é alterada em nenhum dos casos.
              </span>
            </label>

            {etapa && <p className="text-center text-sm text-slate-500">{etapa}</p>}
            {erro && (
              <p className="rounded-md bg-red-50 p-3 text-center text-sm font-medium text-red-700">
                {erro}
              </p>
            )}

            <div className="flex items-center justify-between border-t pt-4 text-sm text-slate-500">
              <span>
                <Database className="mr-1 inline h-3 w-3" />
                {noBanco === null
                  ? 'Consultando o banco…'
                  : noBanco === 0
                    ? 'Banco vazio'
                    : `${noBanco.toLocaleString('pt-BR')} lançamentos no banco`}
              </span>
              {ultima && (
                <Link to="/historico" className="text-slate-500 underline hover:text-slate-900">
                  última: {new Date(ultima.quando).toLocaleDateString('pt-BR')}
                </Link>
              )}
            </div>
          </CardContent>
        </Card>

        {avisoSync}
      </div>
    )
  }

  const r = estado.resultado
  const resumo = resumoTratamento(estado, decisoes, liberados)
  const somaConferencia = estado.bd.reduce((a, l) => a + (typeof l.ac === 'number' ? l.ac : 0), 0)

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Movimento Bancário</h1>
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
            <FileSpreadsheet className="h-4 w-4" /> {estado.nomeArquivo}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/historico">Histórico</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              limparTudo()
              setSync(null)
              void (async () => {
                setNoBanco(await contarLancamentos())
              })()
            }}
          >
            Trocar planilha
          </Button>
        </div>
      </header>

      <Card className="border-green-200 bg-green-50/50">
        <CardHeader className="pb-3">
          <CardDescription className="flex items-center gap-2 text-green-800">
            <CheckCircle2 className="h-4 w-4" /> Rotinas 1, 2 e 3 executadas
          </CardDescription>
          <CardTitle className="text-4xl">
            {resumo.pendentes.toLocaleString('pt-BR')}
            <span className="ml-2 text-base font-normal text-slate-600">
              {resumo.pendentes === 1
                ? 'lançamento precisa de você'
                : 'lançamentos precisam de você'}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-slate-600">
            {resumo.resolvidas.toLocaleString('pt-BR')} de {resumo.total.toLocaleString('pt-BR')}{' '}
            lançamentos já estão completos. Restam{' '}
            <strong>{resumo.camposPendentes.toLocaleString('pt-BR')}</strong> campos vazios.
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="bg-blue-100 text-blue-800">
              Deduzidos: {r.resumo.deduzidos}
            </Badge>
            <Badge variant="secondary" className="bg-amber-100 text-amber-800">
              Conflitos: {r.resumo.conflitos}
            </Badge>
            <Badge variant="secondary" className="bg-purple-100 text-purple-800">
              Aguardando você: {r.resumo.pendentes}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {avisoSync}

      {/* Lançamentos e exportação — consolidado na tela principal */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <LayoutDashboard className="h-4 w-4" /> Lançamentos e exportação
          </CardTitle>
          <CardDescription>
            {r.resumo.deduzidos.toLocaleString('pt-BR')} valores deduzidos pelas rotinas ·{' '}
            {resumo.pendentes.toLocaleString('pt-BR')} lançamentos ainda esperando · soma da
            conferência R$ {somaConferencia.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/lancamentos">
              <ListChecks className="mr-2 h-4 w-4" /> Ver todos os lançamentos
            </Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const apps = montarAplicacoes(estado!, decisoes, true)
              if (apps.length === 0) {
                toast.info('Nada para aplicar na planilha.')
                return
              }
              baixar('AplicarBD.bas', gerarVBA(apps), 'text/plain')
              setTimeout(() => baixar('movimento_dados.txt', gerarDados(apps), 'text/plain'), 400)
              toast.success(`${apps.length} valores para aplicar na planilha`)
            }}
          >
            <FileCode2 className="mr-2 h-4 w-4" /> Aplicar na planilha (macro)
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const apps = montarAplicacoes(estado!, decisoes, true)
              baixar('valores_gravados.csv', gerarCSV(apps), 'text/csv')
              toast.success(`${apps.length} registros no CSV de conferência`)
            }}
          >
            <FileText className="mr-2 h-4 w-4" /> CSV dos valores gravados
          </Button>
          <Button asChild variant="ghost">
            <Link to="/revisao">
              <Download className="mr-2 h-4 w-4" /> Revisar o que foi gravado
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Backup automático */}
      <Card className="mt-4 border-emerald-200 bg-emerald-50/40">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-emerald-700" /> Backup automático
          </CardTitle>
          <CardDescription>
            {backup
              ? `Último backup: ${new Date(backup.quando).toLocaleString('pt-BR')} · ${backup.decisoes} decisões e ${backup.liberadas} linhas gravadas salvas`
              : 'Nenhum backup ainda — ele é feito a cada gravação e antes de cada importação.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void (async () => {
                const b = await salvarBackup(estado!.nomeArquivo, true)
                setBackup(infoBackup())
                toast.success(b ? 'Backup salvo agora' : 'Backup feito, mas não coube no navegador')
              })()
            }}
          >
            Fazer backup agora
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void (async () => {
                const b = await salvarBackup(estado!.nomeArquivo, true)
                if (!b) {
                  toast.error('Não foi possível montar o backup')
                  return
                }
                baixarBackup(estado!.nomeArquivo, b)
                toast.success('Arquivo de backup baixado')
              })()
            }}
          >
            Baixar backup (.json)
          </Button>
          <Button variant="ghost" size="sm" onClick={() => backupRef.current?.click()}>
            Restaurar de um arquivo
          </Button>
          <input
            ref={backupRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              void (async () => {
                try {
                  const texto = await f.text()
                  const b = lerBackupDeTexto(texto)
                  if (!b) {
                    toast.error('Esse arquivo não é um backup do Movimento Bancário.')
                    return
                  }
                  const r = await restaurarBackup(b)
                  setBackup(infoBackup())
                  toast.success(
                    `Restaurado: ${r.decisoes} decisões e ${r.liberadas} linhas. Reimporte a planilha para aplicar.`,
                  )
                } catch {
                  toast.error('Não foi possível ler o arquivo de backup.')
                }
              })()
            }}
          />
        </CardContent>
      </Card>

      {restaurado && (
        <p className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">{restaurado}</p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button asChild size="lg" className="h-20 text-base">
          <Link to="/lancamentos">
            Lançamentos e exportação <ArrowRight className="ml-2 h-5 w-5" />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-20 text-base">
          <Link to="/historico">Histórico de alterações</Link>
        </Button>
      </div>

      {/* A entrada principal já abre na lista de pendentes: é onde o trabalho acontece. */}
      <div className="mt-10 border-t pt-6">
        <Pendentes embutido />
      </div>

      {erro && (
        <p className="mt-4 flex items-start gap-2 rounded-md bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {erro}
        </p>
      )}
    </div>
  )
}
