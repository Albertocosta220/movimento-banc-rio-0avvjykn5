// Página inicial: importação da planilha, abertura do último banco e a
// conferência ANTES de aplicar.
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
  limparTudo,
  carregarDecisoes,
  carregarLiberadas,
} from '@/lib/engine'
import { lerPlanilha } from '@/lib/engine/importar'
import { resumoTratamento } from '@/lib/engine/aplicar'
import { sincronizar, contarLancamentos, ultimaSincronizacao } from '@/lib/engine/db-bridge'
import type { ResumoSync } from '@/lib/engine/db-bridge'
import type { LinhaBD, CliFor, ContaPlano } from '@/lib/engine'
import {
  compararImportacao,
  aplicarImportacao,
  type ComparacaoImportacao,
  type DecisaoImportacao,
} from '@/lib/engine/compararImportacao'
import ConferenciaImportacao from '@/components/ConferenciaImportacao'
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

  // ======================================================================
  // CONFERÊNCIA ANTES DE APLICAR
  // ======================================================================
  //
  // PEDIDO DO ALBERTO (23/11):
  //   "Se eu tiver uma planilha com todo movimento bancário, com os mesmos campos e
  //    históricos, você consegue analisar e ver se tem lançamentos faltando ou a mais no
  //    arquivo de origem, e no sistema se está igual ou diferente, e listar na hora da
  //    importação para analisar se integra ou substitui ou não?"
  //
  // A comparação existia, mas APLICAVA na hora: ele só via o resumo depois. Agora a
  // importação PARA na conferência e espera a decisão — nada é gravado antes do clique.
  const [comparacao, setComparacao] = useState<ComparacaoImportacao | null>(null)
  const [bdPendente, setBdPendente] = useState<LinhaBD[] | null>(null)
  const [arquivoPendente, setArquivoPendente] = useState<string>('')
  const [apelidoPendente, setApelidoPendente] = useState<string | null>(null)
  const [metaPendente, setMetaPendente] = useState<{
    cliFor: CliFor[]
    planoContas: ContaPlano[]
    nomeArquivo: string
    ignoradosTeste: number
    ignoradosOutraEmpresa: number
  } | null>(null)
  const [aplicandoDecisao, setAplicandoDecisao] = useState(false)

  const [noBanco, setNoBanco] = useState<number | null>(null)
  const [ultima, setUltima] = useState<{ lote: string; quando: string } | null>(null)
  const [recuperadas, setRecuperadas] = useState<{ recuperadas: number; orfas: number } | null>(
    null,
  )
  const [noBancoDecisoes, setNoBancoDecisoes] = useState<number | null>(null)
  const [gravadasAntes, setGravadasAntes] = useState(0)
  const [incluirTeste, setIncluirTeste] = useState(false)
  const [apelido, setApelido] = useState<string | null>(() => lerApelidoSalvo())
  const [ignoradosEmpresa, setIgnoradosEmpresa] = useState(0)
  const [backup, setBackup] = useState<{
    quando: string
    decisoes: number
    liberadas: number
  } | null>(null)
  const [restaurado, setRestaurado] = useState<string | null>(null)
  const [protegidos, setProtegidos] = useState<DivergenciaProtegida[]>([])
  const [camposBlindados, setCamposBlindados] = useState(0)
  const [mostrarConflito, setMostrarConflito] = useState(false)
  const [aplicandoConflito, setAplicandoConflito] = useState(false)
  const [alteracoesImportacao, setAlteracoesImportacao] = useState<number | null>(null)
  const [snapshot, setSnapshot] = useState<{
    existe: boolean
    total: number
    apelido?: string
    executadoEm?: string
    nomeArquivo?: string
  } | null>(null)
  const [abrindo, setAbrindo] = useState(false)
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
      setSnapshot(await resumoSnapshot())
    })()
  }, [])

  // ABRIR O ÚLTIMO BANCO (sem importar planilha nova).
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

  // ======================================================================
  // FASE 1 DA IMPORTAÇÃO — LER E COMPARAR (sem gravar)
  // ======================================================================
  async function importar(file: File) {
    setOcupado(true)
    setErro(null)
    setSync(null)
    setComparacao(null)

    const doNome = apelidoDoNomeArquivo(file.name)
    if (doNome && doNome !== apelido) {
      setApelido(doNome)
      gravarApelido(doNome)
      toast.info(`Apelido detectado pelo nome do arquivo: ${doNome}`)
    }
    const apelidoUsado = doNome ?? apelido

    try {
      setEtapa('Fazendo cópia automática dos seus dados…')
      await salvarBackup(file.name, true)

      const lido = await lerPlanilha(file, setEtapa, { incluirTeste, apelido: apelidoUsado })
      const { cliFor, planoContas, nomeArquivo, ignoradosTeste, ignoradosOutraEmpresa } = lido
      setIgnoradosEmpresa(ignoradosOutraEmpresa)

      setEtapa('Protegendo as alterações que você fez no sistema…')
      const protecao = await protegerAlteracoesDoSistema(lido.bd, apelidoUsado)
      setProtegidos(protecao.protegidos)
      setCamposBlindados(protecao.camposBlindados)
      setMostrarConflito(protecao.protegidos.length > 0)
      const bd = protecao.bd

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

      // ------------------------------------------------------------------
      // PARA AQUI E PEDE A DECISÃO.
      //
      // Tudo o que grava roda em `finalizarImportacao`, chamado pelos botões da
      // conferência. Aqui só se compara — o banco não é tocado.
      // ------------------------------------------------------------------
      setEtapa('Comparando com o banco, sem gravar nada…')
      await new Promise((r) => setTimeout(r, 30))
      const conferencia = await compararImportacao(bd, file.name)
      setComparacao(conferencia)
      setBdPendente(bd)
      setArquivoPendente(file.name)
      setApelidoPendente(apelidoUsado ?? null)
      setMetaPendente({
        cliFor,
        planoContas,
        nomeArquivo,
        ignoradosTeste,
        ignoradosOutraEmpresa,
      })
      setEtapa('')
      setOcupado(false)
      return
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ler a planilha.')
    } finally {
      setOcupado(false)
    }
  }

  // ======================================================================
  // FASE 2 — APLICAR CONFORME A DECISÃO
  // ======================================================================
  //
  //   integrar   → grava novos e alterados; PRESERVA o que só existe no sistema
  //   substituir → grava tudo e marca como excluído o que sumiu do arquivo
  //   nao        → não toca em nada
  async function finalizarImportacao(decisao: DecisaoImportacao): Promise<void> {
    if (!bdPendente || !metaPendente) return

    if (decisao === 'nao') {
      setComparacao(null)
      setBdPendente(null)
      setMetaPendente(null)
      setArquivoPendente('')
      toast.info('Importação cancelada — o sistema continua exatamente como estava.')
      return
    }

    setAplicandoDecisao(true)
    setOcupado(true)
    try {
      const bd = bdPendente
      const { cliFor, planoContas, nomeArquivo, ignoradosTeste, ignoradosOutraEmpresa } =
        metaPendente
      const apelidoUsado = apelidoPendente

      setEtapa('Aplicando a comparação no banco…')
      const aplicado = await aplicarImportacao(comparacao!, bd, decisao)
      const resultadoSync = await sincronizar(bd, false)
      setSync(resultadoSync)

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

      setEtapa('Recuperando as decisões já tomadas…')
      const rec = await carregarDecisoes(novoEstado)
      const lib = await carregarLiberadas(novoEstado)
      setRecuperadas({
        recuperadas: rec.recuperadas + lib.recuperadas,
        orfas: rec.orfas + lib.orfas,
      })
      setGravadasAntes(lib.recuperadas)
      setNoBanco(await contarLancamentos())

      await salvarSnapshot(novoEstado)
      setSnapshot(await resumoSnapshot())

      setEtapa('Gravando na sua conta (sincroniza entre aparelhos)…')
      const datas = novoEstado.bd
        .map((l) => l.dt)
        .filter((d): d is string => typeof d === 'string' && d.length >= 4)
        .sort()
      const exercicio = Number((datas[Math.floor(datas.length / 2)] ?? '2026').slice(0, 4)) || 2026
      const remoto = await gravarEstadoRemoto(novoEstado, exercicio, apelidoUsado ?? null)
      if (remoto.ok) {
        toast.success(
          `Gravado na sua conta — abra em qualquer aparelho com o mesmo e-mail (${Math.round(
            (remoto.bytes ?? 0) / 1024,
          ).toLocaleString('pt-BR')} KB)`,
        )
      } else {
        toast.warning(
          `Importação salva neste computador, mas NÃO sincronizou: ${
            remoto.erro ?? 'sem login'
          }. Use “Sincronizar” para tentar de novo.`,
          { duration: 9000 },
        )
      }

      await salvarBackup(nomeArquivo, true)

      const novaRevisao = await marcarRevisao()
      setEtapa(`Atualizando todo o sistema… (revisão ${novaRevisao})`)

      const partes: string[] = []
      if (aplicado.inseridos > 0) partes.push(`${aplicado.inseridos} novos`)
      if (aplicado.alterados > 0) partes.push(`${aplicado.alterados} alterados`)
      if (aplicado.excluidos > 0) partes.push(`${aplicado.excluidos} excluídos`)
      toast.success(
        decisao === 'substituir'
          ? `Substituído: ${partes.join(' · ') || 'nada mudou'}`
          : `Integrado: ${partes.join(' · ') || 'nada mudou'}${
              comparacao && comparacao.faltando.length > 0
                ? ` — ${comparacao.faltando.length} preservados do sistema`
                : ''
            }`,
        { duration: 8000 },
      )

      setComparacao(null)
      setBdPendente(null)
      setMetaPendente(null)
      setArquivoPendente('')
      setEtapa('')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao aplicar a importação.')
    } finally {
      setAplicandoDecisao(false)
      setOcupado(false)
    }
  }

  function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) void importar(f)
    e.target.value = ''
  }

  const r = estado ? resumoTratamento(estado, decisoes, liberados) : null

  return (
    <div className="w-full px-2 py-2">
      {/* CONFERÊNCIA DA IMPORTAÇÃO — quando existe, é o que ele precisa ver primeiro. */}
      {comparacao && (
        <div className="mb-3">
          <ConferenciaImportacao
            comparacao={comparacao}
            arquivo={arquivoPendente}
            ocupado={aplicandoDecisao}
            aoDecidir={(d) => void finalizarImportacao(d)}
          />
        </div>
      )}

      {/* Entrada da planilha */}
      <Card className="mb-3">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-[13px]">
            <FileSpreadsheet className="h-4 w-4" /> Importar planilha
          </CardTitle>
          <CardDescription className="text-[11px]">
            A planilha é lida no seu navegador. Antes de gravar qualquer coisa, o sistema compara
            com o que já está na base e mostra o que é novo, o que falta e o que mudou.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 pt-0">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm,.xls"
            onChange={aoEscolher}
            className="hidden"
          />
          <Button
            size="sm"
            className="h-8 text-[11px]"
            disabled={ocupado}
            onClick={() => inputRef.current?.click()}
          >
            {ocupado ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="mr-1 h-3.5 w-3.5" />
            )}
            {ocupado ? 'trabalhando…' : 'Escolher a planilha'}
          </Button>

          <label className="flex cursor-pointer items-center gap-1 text-[10.5px] text-slate-700">
            <input
              type="checkbox"
              checked={incluirTeste}
              onChange={(e) => setIncluirTeste(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            incluir lançamentos de teste
          </label>

          {snapshot?.existe && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              disabled={abrindo || ocupado}
              onClick={() => void abrirUltimoBanco()}
            >
              <Database className="mr-1 h-3.5 w-3.5" />
              Abrir o último banco ({snapshot.total.toLocaleString('pt-BR')})
            </Button>
          )}

          {etapa && (
            <span className="flex items-center gap-1 text-[10.5px] text-slate-700">
              <Loader2 className="h-3 w-3 animate-spin" /> {etapa}
            </span>
          )}
        </CardContent>
      </Card>

      {erro && (
        <Card className="mb-3 border-rose-300 bg-rose-50">
          <CardContent className="flex items-start gap-1.5 py-2 text-[11px] text-rose-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{erro}</span>
          </CardContent>
        </Card>
      )}

      {/* Situação do trabalho */}
      {r && (
        <Card className="mb-3">
          <CardContent className="flex flex-wrap items-center gap-2 py-2 text-[11px]">
            <Badge variant="secondary" className="bg-slate-100 text-slate-800">
              Lançamentos: {r.total.toLocaleString('pt-BR')}
            </Badge>
            <Badge variant="secondary" className="bg-emerald-100 text-emerald-800">
              Completos: {r.resolvidas.toLocaleString('pt-BR')}
            </Badge>
            <Badge variant="secondary" className="bg-amber-100 text-amber-900">
              Pendentes: {r.pendentes.toLocaleString('pt-BR')}
            </Badge>
            {r.camposPendentes > 0 && (
              <Badge variant="secondary" className="bg-purple-100 text-purple-800">
                Campos a preencher: {r.camposPendentes.toLocaleString('pt-BR')}
              </Badge>
            )}
          </CardContent>
        </Card>
      )}

      {/* Atalhos para as telas de trabalho */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="py-2">
            <p className="text-[11px] font-semibold text-slate-800">Pendentes</p>
            <p className="text-[10px] text-slate-600">Preencher os campos que faltam</p>
            <Button asChild size="sm" variant="outline" className="mt-1 h-7 text-[10.5px]">
              <Link to="/pendentes">
                Abrir <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-2">
            <p className="text-[11px] font-semibold text-slate-800">Ajustes Pendentes</p>
            <p className="text-[10px] text-slate-600">Lançamentos com um lado só</p>
            <Button asChild size="sm" variant="outline" className="mt-1 h-7 text-[10.5px]">
              <Link to="/ajustes">
                Abrir <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-2">
            <p className="text-[11px] font-semibold text-slate-800">Razão Contábil</p>
            <p className="text-[10px] text-slate-600">Consulta por conta e histórico</p>
            <Button asChild size="sm" variant="outline" className="mt-1 h-7 text-[10.5px]">
              <Link to="/razao">
                Abrir <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-2">
            <p className="text-[11px] font-semibold text-slate-800">Balancete e DRE</p>
            <p className="text-[10px] text-slate-600">Conferência e demonstração</p>
            <Button asChild size="sm" variant="outline" className="mt-1 h-7 text-[10.5px]">
              <Link to="/balancete">
                Abrir <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Confirmação de conflito sistema × planilha */}
      {mostrarConflito && protegidos.length > 0 && (
        <div className="mt-3">
          <ConfirmarConflito
            divergencias={protegidos}
            ocupado={aplicandoConflito}
            aoConfirmar={(manterSistema) => {
              setAplicandoConflito(true)
              void (async () => {
                try {
                  await aplicarEscolhasNoBanco(
                    lerAlteracoes().map((a) => ({
                      ...a,
                      escolha: manterSistema ? 'sistema' : 'planilha',
                    })),
                  )
                  definirEscolhaTodos(lerAlteracoes(), manterSistema ? 'sistema' : 'planilha')
                  await marcarRevisao()
                  toast.success(
                    manterSistema ? 'Mantido o valor do sistema' : 'Aceito o da planilha',
                  )
                  setMostrarConflito(false)
                } finally {
                  setAplicandoConflito(false)
                }
              })()
            }}
          />
        </div>
      )}

      {/* Resumo da última comparação */}
      {sync && (
        <Card className="mt-3">
          <CardContent className="py-2 text-[10.5px] text-slate-700">
            <p className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              <span className="flex items-center gap-1">
                <PlusCircle className="h-3 w-3" /> {sync.inseridos.length} inseridos
              </span>
              <span className="flex items-center gap-1">
                <PencilLine className="h-3 w-3" /> {sync.alterados.length} alterados
              </span>
              <span className="flex items-center gap-1">
                <Trash2 className="h-3 w-3" /> {sync.excluidos.length} excluídos
              </span>
              <span>
                Banco: {sync.totalBancoAntes.toLocaleString('pt-BR')} →{' '}
                {sync.totalBancoDepois.toLocaleString('pt-BR')}
              </span>
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
