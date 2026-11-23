import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
  gravarEstadoRemoto as gravarRemoto,
  limparTudo,
  carregarDecisoes,
  carregarLiberadas,
} from '@/lib/engine'
import { lerPlanilha } from '@/lib/engine/importar'
import { resumoTratamento } from '@/lib/engine/aplicar'
import { sincronizar, contarLancamentos, ultimaSincronizacao } from '@/lib/engine/db-bridge'
import type { ResumoSync } from '@/lib/engine/db-bridge'
import { contarDecisoes } from '@/lib/engine/db'
import { marcarRevisao } from '@/lib/engine/revisao'
import { registrarDaImportacao } from '@/lib/engine/alteracoes'
import { lerAlteracoes, definirEscolhaTodos, aplicarEscolhasNoBanco } from '@/lib/engine/alteracoes'
import {
  lerEstadoRemoto,
  temLogin,
  gravarEstadoRemoto,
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
import ConfirmarConflito from '@/components/ConfirmarConflito'
import {
  ShieldCheck,
  Download,
  FileCode2,
  FileText,
  LayoutDashboard,
  ListChecks,
  Settings2,
} from 'lucide-react'
import { toast } from 'sonner'
import Pendentes from './Pendentes'
import AberturaOrbe from '@/components/AberturaOrbe'
import { montarAplicacoes, gerarVBA, gerarDados, baixar, gerarCSV } from '@/lib/engine/exportar'

export default function Index() {
  const navegar = useNavigate()
  const { estado, decisoes, liberados } = useApp()

  // ======================================================================
  // ABRIR AUTOMATICAMENTE O ESTADO QUE ESTÁ NA CONTA
  // ======================================================================
  //
  // Antes, toda visita começava vazia: ele tinha de reimportar a planilha para ver
  // qualquer coisa. Com o estado no servidor, o sistema abre já no último retrato
  // gravado — e o botão "Importar" passa a ser para trocar de base, não para trabalhar.
  //
  // Regras:
  //   • só tenta quando NÃO há planilha na sessão (não sobrescreve o que ele acabou de
  //     importar);
  //   • não faz nada sem login;
  //   • silencioso: se não há nada gravado, a abertura normal aparece como sempre.
  const [abrindoConta, setAbrindoConta] = useState(false)
  const [semBaseNaConta, setSemBaseNaConta] = useState(false)
  useEffect(() => {
    let vivo = true
    if (estado) return
    if (!temLogin()) return
    setAbrindoConta(true)
    void (async () => {
      try {
        const remoto = await lerEstadoRemoto(2026)
        if (!vivo) return
        if (!remoto || !remoto.estado) {
          setSemBaseNaConta(true)
          return
        }
        definirEstado(remoto.estado)
        setEtapa('')
        toast.success(
          `Base aberta da sua conta · ${remoto.total_linhas.toLocaleString('pt-BR')} lançamentos` +
            (remoto.apelido ? ` de ${remoto.apelido}` : ''),
        )
      } finally {
        if (vivo) setAbrindoConta(false)
      }
    })()
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
  // Painel de confirmação: aparece ao fim da importação quando a planilha divergiu do
  // que foi decidido no sistema. É a peça que faltava da regra dele:
  //   "peça confirmação quando a planilha for diferente do sistema".
  const [mostrarConflito, setMostrarConflito] = useState(false)
  const [aplicandoConflito, setAplicandoConflito] = useState(false)
  // Quantas divergências sistema × planilha foram registradas nesta importação.
  const [alteracoesImportacao, setAlteracoesImportacao] = useState<number | null>(null)
  // Pergunta de abertura: importar planilha nova ou abrir o último banco?
  const [snapshot, setSnapshot] = useState<{
    existe: boolean
    total: number
    apelido?: string
    executadoEm?: string
    nomeArquivo?: string
  } | null>(null)
  const [abrindo, setAbrindo] = useState(false)
  // Modelo da tela de abertura: 1 = bolhas 4D · 2 = Orbe (escuro com laranja).
  const [modelo, setModelo] = useState<'bolhas' | 'orbe'>(() => {
    try {
      const salvo = localStorage.getItem('movimento-modelo-abertura')
      return salvo === 'bolhas' ? 'bolhas' : 'orbe'
    } catch {
      return 'orbe'
    }
  })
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
      // CÓPIA AUTOMÁTICA (1/2) — antes de tocar em qualquer coisa.
      // Se a leitura falhar no meio, o que ele já tinha decidido continua salvo.
      setEtapa('Fazendo cópia automática dos seus dados…')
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
      // Painel de confirmação: só aparece se HOUVE divergência real (o sistema tem um
      // valor e a planilha trouxe outro). Sem divergência, importar é silencioso.
      setMostrarConflito(protecao.protegidos.length > 0)
      const bd = protecao.bd

      // COMPARAÇÃO COM O ARQUIVO ANTERIOR → tela de lançamentos alterados.
      //
      // Tudo o que divergiu entre o SISTEMA e a PLANILHA é registrado com os DOIS
      // valores. Nada é perdido: na tela "Alterados na importação" ele escolhe, linha
      // por linha, se fica o valor do sistema ou o da planilha — e pode voltar atrás.
      const quantasAlteracoes = registrarDaImportacao(
        protecao.protegidos.map((p) => ({
          seq: p.seq,
          linha: p.linha,
          campo: p.campo,
          valorSistema: p.valorSistema,
          valorPlanilha: p.valorPlanilha,
          quandoSistema: p.quandoSistema,
        })),
        file.name,
      )
      setAlteracoesImportacao(quantasAlteracoes)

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

      // ------------------------------------------------------------------
      // GRAVA NO SERVIDOR — é isto que acaba com "cada acesso mostra diferente".
      //
      // O estado local (snapshot) continua sendo a cópia rápida do computador; esta
      // gravação é a que acompanha o USUÁRIO. Depois dela, abrir pelo preview, pela
      // produção, pelo app Skip ou por outro computador mostra os mesmos números —
      // porque o dado está na conta, não na gaveta do navegador.
      //
      // Falha aqui NÃO interrompe a importação: o trabalho local já está salvo. A tela
      // apenas avisa que a sincronização não foi feita, e ele pode repetir no botão.
      // ------------------------------------------------------------------
      setEtapa('Gravando na sua conta (sincroniza entre aparelhos)…')
      // O EXERCÍCIO vem do MEDIANO das datas da própria base, não de uma variável
      // inexistente. Eu tinha escrito `linhas[0]` — que não existe neste escopo — e o
      // erro era engolido pelo try/catch da função, então a gravação remota nunca
      // acontecia e nada avisava. Corrigido: deduz do estado que acabou de ser montado.
      const datas = novoEstado.bd
        .map((l) => l.dt)
        .filter((d): d is string => typeof d === 'string' && d.length >= 4)
        .sort()
      const exercicio = Number((datas[Math.floor(datas.length / 2)] ?? '2026').slice(0, 4)) || 2026
      const remoto = await gravarEstadoRemoto(novoEstado, exercicio, apelidoUsado ?? null)
      if (remoto.ok) {
        toast.success(
          `Gravado na sua conta — abra em qualquer aparelho com o mesmo e-mail (${Math.round((remoto.bytes ?? 0) / 1024).toLocaleString('pt-BR')} KB)`,
        )
      } else {
        toast.warning(
          `Importação salva neste computador, mas NÃO sincronizou: ${remoto.erro ?? 'sem login'}. Use “Sincronizar” para tentar de novo.`,
          { duration: 9000 },
        )
      }
      // CÓPIA AUTOMÁTICA (2/2) — depois de gravar, com o estado novo.
      // Fica uma cópia com as decisões já reconciliadas com a planilha importada.
      await salvarBackup(file.name, true)

      // ATUALIZA TODO O SISTEMA.
      // Este número muda a chave de cache de todas as telas de cálculo (Dashboard,
      // Balancete, DRE, Razão, Balanço, Origem). Sem ele, uma importação nova podia
      // devolver o resultado antigo — foi por isso que o mês 10 não apareceu.
      const novaRevisao = await marcarRevisao()
      setEtapa(`Atualizando todo o sistema… (revisão ${novaRevisao})`)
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
    // ---------- MODELO 2: Orbe (escuro com acento laranja) ----------
    if (modelo === 'orbe') {
      return (
        <AberturaOrbe
          snapshot={snapshot}
          ocupado={ocupado}
          abrindo={abrindo}
          etapa={etapa}
          erro={erro}
          noBanco={noBanco}
          apelido={apelido}
          apelidos={apelidosDisponiveis()}
          incluirTeste={incluirTeste}
          onApelido={(a) => {
            setApelido(a)
            gravarApelido(a)
          }}
          onIncluirTeste={setIncluirTeste}
          onImportar={() => inputRef.current?.click()}
          onAbrirBanco={() => void abrirUltimoBanco()}
          onEscolherArquivo={aoEscolher}
          onModelo={() => {
            setModelo('bolhas')
            try {
              localStorage.setItem('movimento-modelo-abertura', 'bolhas')
            } catch {
              /* ignora */
            }
          }}
        />
      )
    }

    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#020617_0%,#0b1120_38%,#1e1b4b_72%,#020617_100%)] px-4 py-10">
        {/* ---- CAMADA DE BOLHAS 4D ---- */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* orbes de luz: o fundo respira, sem competir com o conteúdo */}
          <span
            className="bolha"
            style={{
              width: 420,
              height: 420,
              top: '-12%',
              left: '-10%',
              background:
                'radial-gradient(circle at 32% 28%, rgba(129,140,248,0.85), rgba(67,56,202,0.35) 55%, transparent 72%)',
              animationDelay: '0s',
            }}
          />
          <span
            className="bolha"
            style={{
              width: 340,
              height: 340,
              top: '4%',
              right: '-12%',
              background:
                'radial-gradient(circle at 40% 30%, rgba(196,181,253,0.8), rgba(109,40,217,0.3) 58%, transparent 74%)',
              animationDelay: '-6s',
            }}
          />
          <span
            className="bolha"
            style={{
              width: 300,
              height: 300,
              bottom: '-14%',
              left: '8%',
              background:
                'radial-gradient(circle at 35% 30%, rgba(56,189,248,0.75), rgba(14,116,144,0.28) 58%, transparent 74%)',
              animationDelay: '-11s',
            }}
          />
          <span
            className="bolha"
            style={{
              width: 230,
              height: 230,
              bottom: '12%',
              right: '6%',
              background:
                'radial-gradient(circle at 38% 32%, rgba(52,211,153,0.7), rgba(6,95,70,0.25) 58%, transparent 74%)',
              animationDelay: '-3s',
            }}
          />

          {/* esferas com brilho especular: é o que dá a leitura de volume real */}
          <span
            className="bolha bolha-brilho"
            style={{
              width: 68,
              height: 68,
              top: '16%',
              left: '16%',
              filter: 'none',
              background:
                'radial-gradient(circle at 30% 24%, rgba(255,255,255,0.98) 0%, rgba(165,180,252,0.95) 26%, rgba(79,70,229,0.92) 58%, rgba(30,27,75,0.98) 100%)',
              boxShadow: '0 26px 48px -16px rgba(2,6,23,0.9), 0 1px 0 rgba(255,255,255,0.5) inset',
              animationDelay: '-2s',
            }}
          />
          <span
            className="bolha bolha-brilho"
            style={{
              width: 40,
              height: 40,
              bottom: '26%',
              left: '30%',
              filter: 'none',
              background:
                'radial-gradient(circle at 32% 26%, rgba(255,255,255,0.98) 0%, rgba(196,181,253,0.95) 30%, rgba(124,58,237,0.9) 62%, rgba(46,16,101,0.98) 100%)',
              boxShadow:
                '0 18px 32px -12px rgba(2,6,23,0.85), 0 1px 0 rgba(255,255,255,0.45) inset',
              animationDelay: '-9s',
            }}
          />
          <span
            className="bolha bolha-brilho"
            style={{
              width: 26,
              height: 26,
              top: '34%',
              right: '22%',
              filter: 'none',
              background:
                'radial-gradient(circle at 34% 28%, rgba(255,255,255,0.98) 0%, rgba(125,211,252,0.95) 32%, rgba(2,132,199,0.9) 64%, rgba(8,47,73,0.98) 100%)',
              boxShadow: '0 12px 24px -8px rgba(2,6,23,0.8)',
              animationDelay: '-5s',
            }}
          />

          {/* vinheta: escurece a borda e joga o olho para o centro */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(2,6,23,0.88)_100%)]" />
          {/* trama fina: tira o aspecto "chapado" do gradiente */}
          <div className="absolute inset-0 opacity-[0.14] [background-image:linear-gradient(rgba(148,163,184,0.35)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.35)_1px,transparent_1px)] [background-size:56px_56px]" />
        </div>

        <div className="subir relative w-full max-w-xl">
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-400 via-indigo-500 to-violet-700 text-[15px] font-black tracking-tight text-white ring-1 ring-white/30 shadow-[0_20px_44px_-14px_rgba(99,102,241,0.95),0_1px_0_rgba(255,255,255,0.45)_inset]">
              MB
            </div>
            <h1 className="bg-gradient-to-b from-white via-white to-indigo-200 bg-clip-text text-[30px] font-black leading-tight tracking-[-0.03em] text-transparent">
              Movimento Bancário
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-[13px] font-light leading-relaxed text-slate-400">
              Conciliação, apuração e escrituração das suas empresas — num só lugar.
            </p>
            <button
              type="button"
              onClick={() => {
                setModelo('orbe')
                try {
                  localStorage.setItem('movimento-modelo-abertura', 'orbe')
                } catch {
                  /* ignora */
                }
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10px] font-medium text-slate-300 backdrop-blur-sm transition hover:border-white/30 hover:text-white"
            >
              <Settings2 className="h-3 w-3" /> ver modelo 2
            </button>
          </div>

          {/* PERGUNTA DE ABERTURA: importar planilha nova ou continuar do último banco? */}
          {snapshot?.existe && (
            <div className="vidro-escuro mb-3 rounded-2xl p-4 ring-1 ring-white/10">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-300 to-emerald-600 shadow-[0_8px_18px_-6px_rgba(16,185,129,0.9)]">
                  <Database className="h-3.5 w-3.5 text-emerald-950" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold tracking-tight text-white">
                    Importar uma nova atualização da planilha?
                  </p>
                  <p className="mt-0.5 text-[11.5px] font-light leading-relaxed text-slate-400">
                    Banco guardado com{' '}
                    <strong className="font-semibold text-slate-200">
                      {snapshot.total.toLocaleString('pt-BR')} lançamentos
                    </strong>
                    {snapshot.apelido ? (
                      <>
                        {' '}
                        de{' '}
                        <span className="rounded bg-indigo-500/20 px-1 font-semibold text-indigo-200">
                          {snapshot.apelido}
                        </span>
                      </>
                    ) : null}{' '}
                    · {quandoLegivel(snapshot.executadoEm)}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={ocupado || abrindo}
                  className="botao-volume inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold text-white disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Sim, importar planilha nova
                </button>
                <button
                  type="button"
                  onClick={() => void abrirUltimoBanco()}
                  disabled={ocupado || abrindo}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-[12px] font-semibold text-slate-100 backdrop-blur-sm transition hover:border-white/30 hover:bg-white/[0.12] disabled:opacity-50"
                >
                  {abrindo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  Não, abrir o último banco
                </button>
              </div>
              <p className="mt-2 text-[10.5px] font-light leading-snug text-slate-500">
                Abrindo o último banco, todas as abas ficam disponíveis como se a planilha já
                tivesse sido atualizada — inclusive as decisões que você tomou.
              </p>
            </div>
          )}

          <div className="vidro rounded-3xl p-4">
            {/* Área de importação */}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={ocupado}
              className="group relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed border-slate-300/90 bg-white/60 px-5 py-9 transition hover:border-indigo-400 hover:bg-white/85 disabled:opacity-60"
            >
              <span className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-gradient-to-br from-indigo-200/70 to-violet-300/40 blur-xl" />
              <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-indigo-400 via-indigo-500 to-violet-600 shadow-[0_14px_28px_-10px_rgba(79,70,229,0.9),0_1px_0_rgba(255,255,255,0.5)_inset] transition group-hover:scale-105">
                {ocupado ? (
                  <Loader2 className="h-5 w-5 animate-spin text-white" />
                ) : (
                  <Upload className="h-5 w-5 text-white" />
                )}
              </span>
              <span className="relative text-[13.5px] font-semibold tracking-tight text-slate-800">
                {ocupado ? 'Processando…' : 'Escolher a planilha'}
              </span>
              <span className="relative text-[11px] font-light text-slate-500">
                .xlsm ou .xlsx · lida no seu navegador, o arquivo não sai do seu computador
              </span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsm,.xlsx"
              onChange={aoEscolher}
              className="hidden"
            />

            {/* EMPRESA (apelido) */}
            <div className="mt-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-500">
                  Empresa
                </p>
                <p className="truncate text-[9.5px] font-light text-slate-400">
                  um banco · empresas separadas por apelido
                </p>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setApelido(null)
                    gravarApelido(null)
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    apelido === null
                      ? 'bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-[0_8px_18px_-8px_rgba(15,23,42,0.9)]'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300'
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
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      apelido === e.apelido
                        ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-[0_8px_20px_-8px_rgba(79,70,229,0.95)]'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300'
                    }`}
                  >
                    {e.apelido}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[9.5px] font-light leading-snug text-slate-500">
                O apelido também é lido do nome do arquivo — VBMETAIS entra como VB, RECICLE como
                ALENA.
              </p>
            </div>

            {/* Lançamentos de teste */}
            <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-2xl border border-slate-200/70 bg-white/50 p-2.5">
              <input
                type="checkbox"
                checked={incluirTeste}
                onChange={(e) => setIncluirTeste(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-indigo-600"
              />
              <span className="text-[10.5px] font-light leading-snug text-slate-600">
                <strong className="font-semibold text-slate-800">
                  Incluir lançamentos de teste
                </strong>{' '}
                — Seq 99.000 em diante. Desmarcado, só a base real é processada.
              </span>
            </label>

            {etapa && (
              <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11.5px] text-slate-600">
                <Loader2 className="h-3 w-3 animate-spin text-indigo-500" />
                {etapa}
              </p>
            )}
            {erro && (
              <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50/90 p-2.5 text-center text-[11.5px] font-medium text-rose-700">
                {erro}
              </p>
            )}

            {/* Rodapé de estado do banco */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-[10.5px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    noBanco === 0
                      ? 'bg-slate-300'
                      : 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.15)]'
                  }`}
                />
                {noBanco === null
                  ? 'Consultando o banco…'
                  : noBanco === 0
                    ? 'Banco vazio'
                    : `${noBanco.toLocaleString('pt-BR')} lançamentos no banco`}
              </span>
              {ultima && (
                <Link
                  to="/historico"
                  className="font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 transition hover:text-slate-900"
                >
                  última {new Date(ultima.quando).toLocaleDateString('pt-BR')}
                </Link>
              )}
            </div>
          </div>

          {avisoSync && <div className="mt-3 [&_.bg-white]:bg-white/85">{avisoSync}</div>}
        </div>
      </div>
    )
  }

  const r = estado.resultado
  const resumo = resumoTratamento(estado, decisoes, liberados)
  const somaConferencia = estado.bd.reduce((a, l) => a + (typeof l.ac === 'number' ? l.ac : 0), 0)

  // LARGURA TOTAL e densidade compacta.
  // Antes: max-w-3xl (768px) centralizado com py-12 (48px em cima e embaixo). Na foto
  // isso dava uma coluna estreita com muito vazio em volta e três cartões empilhados.
  // Agora: largura total, padding mínimo e os cartões em GRADE nos monitores largos.
  return (
    <div className="w-full px-2 py-2">
      {/* CONFIRMAÇÃO DE CONFLITO — a peça que faltava da regra dele:
          "peça confirmação quando a planilha for diferente do sistema". */}
      {mostrarConflito && protegidos.length > 0 && (
        <ConfirmarConflito
          divergencias={protegidos}
          arquivo={estado.nomeArquivo}
          ocupado={aplicandoConflito}
          onManterSistema={() => {
            // Nada a fazer no banco: a decisão do sistema já é a que vale. Só fecha.
            setMostrarConflito(false)
            toast.success('Mantido o valor do sistema em todos os campos divergentes')
          }}
          onSobreporPlanilha={() => {
            void (async () => {
              setAplicandoConflito(true)
              try {
                // Marca todos como "vale a planilha" e aplica: apaga a decisão do
                // sistema naquele campo, e o valor que passa a valer é o da planilha.
                const lista = definirEscolhaTodos(lerAlteracoes(), 'planilha')
                const r = await aplicarEscolhasNoBanco(lista)
                marcarRevisao()
                setMostrarConflito(false)
                toast.success(`${r.planilha} campo(s) passaram a valer com o valor da planilha`)
              } finally {
                setAplicandoConflito(false)
              }
            })()
          }}
          onVerUmaAUma={() => {
            setMostrarConflito(false)
            navegar('/alteracoes')
          }}
        />
      )}

      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-base font-bold leading-tight text-slate-900">Movimento Bancário</h1>
          <p className="flex items-center gap-1 truncate text-[11px] text-slate-600">
            <FileSpreadsheet className="h-3 w-3 shrink-0" /> {estado.nomeArquivo}
          </p>
        </div>
        {/* EMPRESA (apelido) NA TELA PRINCIPAL — depois que a planilha já está carregada.
            Antes o seletor existia SÓ na tela de abertura; assim que a planilha carregava
            ele desaparecia, e não havia como trocar de empresa sem "Trocar planilha" e
            importar de novo. Agora ele fica aqui, ao lado dos botões. */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
            Empresa
          </span>
          <button
            type="button"
            onClick={() => {
              setApelido(null)
              gravarApelido(null)
            }}
            className={`rounded px-1.5 py-0.5 text-[10px] transition ${
              apelido === null
                ? 'bg-slate-800 font-semibold text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300'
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
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                apelido === e.apelido
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300'
              }`}
            >
              {e.apelido}
            </button>
          ))}
          <Button asChild variant="ghost" size="sm" className="h-7 text-[11px]">
            <Link to="/historico">Histórico</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[11px]"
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
        <CardHeader className="pb-1">
          <CardDescription className="flex items-center gap-1.5 text-[11px] text-green-800">
            <CheckCircle2 className="h-3.5 w-3.5" /> Rotinas 1, 2 e 3 executadas
          </CardDescription>
          <CardTitle className="text-2xl leading-none">
            {resumo.pendentes.toLocaleString('pt-BR')}
            <span className="ml-1.5 text-[12px] font-normal text-slate-600">
              {resumo.pendentes === 1
                ? 'lançamento precisa de você'
                : 'lançamentos precisam de você'}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <p className="text-[11px] leading-snug text-slate-600">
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

      {/* GRADE DE CARTÕES: em monitor largo, os dois cartões ficam LADO A LADO em
          vez de empilhados. Era o maior desperdício de tela na versão anterior. */}
      <div className="grid gap-2 lg:grid-cols-2">
        {/* Lançamentos e exportação — consolidado na tela principal */}
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-1.5 text-[13px]">
              <LayoutDashboard className="h-3.5 w-3.5" /> Lançamentos e exportação
            </CardTitle>
            <CardDescription className="text-[10.5px] leading-snug">
              {r.resumo.deduzidos.toLocaleString('pt-BR')} valores deduzidos pelas rotinas ·{' '}
              {resumo.pendentes.toLocaleString('pt-BR')} lançamentos ainda esperando · soma da
              conferência R$ {somaConferencia.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            <Button asChild size="sm" className="h-7 text-[11px]">
              <Link to="/lancamentos">
                <ListChecks className="mr-1 h-3.5 w-3.5" /> Ver todos os lançamentos
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => {
                const apps = montarAplicacoes(estado!, decisoes, true)
                if (apps.length === 0) {
                  toast.info('Nada para aplicar na planilha.')
                  return
                }
                baixar('AplicarBD.bas', gerarVBA(apps), 'text/plain')
                setTimeout(() => baixar('movimento_dados.txt', gerarDados(apps), 'text/plain'), 400)
                // Deixa claro o que vai e o que não vai — o Registro cc fica na planilha,
                // porque é ele que alimenta R → Partida/Contra.
                toast.success(
                  `${apps.length} valores para aplicar (TP Movimentos, Destino e CNPJ). O Registro cc não é gravado: fica com a fórmula da planilha.`,
                  { duration: 6000 },
                )
              }}
            >
              <FileCode2 className="mr-1 h-3.5 w-3.5" /> Aplicar na planilha (macro)
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => {
                const apps = montarAplicacoes(estado!, decisoes, true)
                baixar('valores_gravados.csv', gerarCSV(apps), 'text/csv')
                toast.success(`${apps.length} registros no CSV de conferência`)
              }}
            >
              <FileText className="mr-1 h-3.5 w-3.5" /> CSV dos valores gravados
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-7 text-[11px]">
              <Link to="/revisao">
                <Download className="mr-1 h-3.5 w-3.5" /> Revisar o que foi gravado
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* Backup automático */}
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-1.5 text-[13px]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" /> Backup automático
            </CardTitle>
            <CardDescription className="text-[10.5px] leading-snug">
              {backup
                ? `Último backup: ${new Date(backup.quando).toLocaleString('pt-BR')} · ${backup.decisoes} decisões e ${backup.liberadas} linhas gravadas salvas`
                : 'Nenhum backup ainda — ele é feito a cada gravação e antes de cada importação.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => {
                void (async () => {
                  const b = await salvarBackup(estado!.nomeArquivo, true)
                  setBackup(infoBackup())
                  toast.success(
                    b ? 'Backup salvo agora' : 'Backup feito, mas não coube no navegador',
                  )
                })()
              }}
            >
              Fazer backup agora
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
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
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => backupRef.current?.click()}
            >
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
      </div>

      {restaurado && (
        <p className="mt-1.5 rounded-md bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-900">
          {restaurado}
        </p>
      )}

      {/* Botões grandes (h-20 = 80px de altura cada) eram o maior desperdício vertical
          desta tela. Agora são duas ações compactas na mesma linha do cabeçalho de
          pendentes, com altura de 28px. */}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button asChild size="sm" className="h-7 text-[11px]">
          <Link to="/lancamentos">
            Lançamentos e exportação <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
          <Link to="/historico">Histórico de alterações</Link>
        </Button>
      </div>

      {/* A entrada principal já abre na lista de pendentes: é onde o trabalho acontece. */}
      <div className="mt-2 border-t pt-2">
        <Pendentes embutido />
      </div>

      {erro && (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {erro}
        </p>
      )}
    </div>
  )
}
