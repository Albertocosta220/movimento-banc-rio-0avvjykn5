// Pipeline: roda as três rotinas em sequência e devolve o resultado.
import { buildBases, getField, normVal } from './keys'
import { rotina1, rotina2, rotina3 } from './routines'
import { derivarRegistro, contaDaContrapartida, validarRegistro } from './registro'
import {
  derivarPorTexto,
  aprenderAssociacao,
  deduzirPorTexto,
  palavras,
  CONFIG_ASSOCIACAO,
} from './associacao'
import { indexarContas, contasNoTexto, tokenizar } from './textoConta'
import { CAMPOS, type Campo, type CliFor, type LinhaBD, type Resultado } from './types'

export * from './types'
export { norm, digits, isEmpty, tokens } from './normalize'
export { pick, normVal, getField, setField } from './keys'
export { rotina1, rotina2, rotina3, matchRazaoSocial, buildNameIndex } from './routines'
export {
  useApp,
  definirEstado,
  definirDecisao,
  removerDecisao,
  definirDecisoesEmLote,
  limparTudo,
  liberarLinha,
  bloquearLinha,
  estaLiberada,
} from './estado'
export type { EstadoApp, Decisao } from './estado'
export {
  bdResolvida,
  linhasPendentes,
  mapaAplicacoes,
  resumoTratamento,
  CORES_ORIGEM,
} from './aplicar'
export type { LinhaResolvida, ValorAplicado, Origem } from './aplicar'
export {
  carregarDecisoes,
  carregarLiberadas,
  liberarLinhaPersistente,
  bloquearLinhaPersistente,
  salvarDecisao,
  salvarDecisoesEmLote,
  desfazerDecisao,
} from './decisoes'
export {
  salvarBackup,
  lerBackup,
  infoBackup,
  baixarBackup,
  restaurarBackup,
  recuperarDoBackupLocal,
  limparBackup,
  lerBackupDeTexto,
} from './backup'
export type { Backup } from './backup'
export {
  exportarBancoXlsx,
  lancamentosContabeis,
  contabilCSV,
  contabilXlsx,
  baixarBlob,
  periodoDoBanco,
} from './exportarBanco'
export type { LinhaContabil, Periodo, OpcoesXlsx } from './exportarBanco'
export {
  LOTES_PADRAO,
  lerCatalogoLotes,
  gravarLote,
  removerLoteDoCatalogo,
  lerLoteAtivo,
  gravarLoteAtivo,
  seloDeLote,
  loteCurto,
  nomeComLote,
  loteDoNomeArquivo,
} from './lotes'
export type { LoteConfig } from './lotes'
export {
  lerSaldos,
  gravarSaldos,
  saldoDe,
  gravarSaldoDe,
  anosComSaldo,
  apagarAno,
  converterCodigosParaReduzida,
  empresasComSaldo,
  totalSaldo,
  apurarFechamento,
  lerFechamentos,
  gravarFechamento,
  jaFechado,
  removerFechamento,
  normalizarConta,
  normalizarValor,
  acharColunas,
  ehSintetica,
  paraReduzidas,
  paraReduzidasChave,
  descricaoDaConta,
  chaveDeSaldo,
  partesDaChave,
  revisaoSaldos,
  marcarSaldosAlterados,
  resumoSaldos,
  empresasComSaldoGravado,
  resolverSaldoInicial,
} from './saldosIniciais'
export type { SaldosPorEmpresa, FechamentoRegistrado, LinhaSaldo } from './saldosIniciais'
export { salvarSnapshot, lerSnapshot, resumoSnapshot, quandoLegivel } from './snapshot'
export type { Snapshot } from './snapshot'
export { protegerAlteracoesDoSistema, resumoProtecao } from './conflito'
export type { ProtecaoResultado, DivergenciaProtegida } from './conflito'
export {
  livroDoFinanceiro,
  livroDoLote,
  livroDoFiscal,
  juntarLivro,
  filtrarPeriodo,
  filtrarOrigem,
  somarLivro,
  conferirLivro,
  assinaturaLivro,
  serieMensal,
} from './livro'
export type { LancamentoLivro, LivroUnificado, SaldoConta, OrigemLote } from './livro'
export { useLivro, marcarFiscalAlterado, lerAssinaturaFiscal, somarDoLivro } from './useLivro'
export type { AssinaturaFiscal, ResultadoLivro } from './useLivro'
export { revisao, marcarRevisao, useRevisao, sincronizarRevisao } from './revisao'
export { resumoContrapartidas } from './razao'
export type { ResumoContrapartida, ResumoContrapartidas } from './razao'
export {
  lerAlteracoes,
  gravarAlteracoes,
  registrarDaImportacao,
  definirEscolha,
  definirEscolhaTodos,
  limparAlteracoes,
  valorVigente,
  aplicarEscolhasNoBanco,
} from './alteracoes'
export type { Alteracao } from './alteracoes'
export {
  linhasPhoenix,
  phoenixCSV,
  phoenixXlsx,
  conferirPhoenix,
  HIST_PADRAO,
  CABECALHO_PHOENIX,
} from './phoenix'
export type { LinhaPhoenix, ConferenciaPhoenix } from './phoenix'
export {
  mapaDescricaoContas,
  linhasDeExportacao,
  agrupar,
  chaveSegura,
  csvDoGrupo,
  xlsxDosGrupos,
  resumir as resumirExportacao,
} from './exportarRecortes'
export type { Recorte, Grupo, LinhaExportacao, ResumoExportacao } from './exportarRecortes'
export {
  VERSAO_ESTADO,
  temLogin,
  gravarEstadoRemoto,
  lerEstadoRemoto,
  listarEstadosRemotos,
  apagarEstadoRemoto,
} from './estadoRemoto'
export type { EstadoRemoto } from './estadoRemoto'
export {
  CONTA_AJUSTE_PADRAO,
  NOME_CONTA_AJUSTE,
  lerContaAjuste,
  gravarContaAjuste,
  aprenderPropostas,
  lancamentosIncompletos,
  lerAjustes,
  gravarAjustes,
  aplicarAjuste,
  aplicarVarios,
  desfazerAjuste,
  ignorarLinha,
  limparAjustes,
  resumoAjustes,
  lancamentosDeAjuste,
  livroDeAjustes,
  descreverFalta,
} from './ajustes'
export type {
  LancamentoIncompleto,
  AjusteAplicado,
  EstadoAjustes,
  ResumoAjustes,
  LancamentoAjuste,
  MapaPropostas,
} from './ajustes'
export { useTotaisPorOrigem, totaisPorOrigem, resumoOrigem, origensCSV } from './totaisOrigem'
export type { TotalOrigem, TotaisPorOrigem } from './totaisOrigem'
export { conferirLote, resumoConferencia, hashDocumento } from './diffLote'
export type { ConferenciaLote, DiferencaLote, TipoDiferenca, DocumentoComparavel } from './diffLote'
export {
  EMPRESAS,
  apelidoDe,
  pertenceAoApelido,
  apelidosDisponiveis,
  apelidosNoEstado,
  normApelido,
  lerApelidoSalvo,
  gravarApelido,
  nomeComApelido,
  apelidoDoNomeArquivo,
} from './empresa'
export type { EmpresaConfig } from './empresa'
export {
  apurar,
  salvarDocumentos,
  carregarDocumentos,
  contarPorExercicio,
  limparExercicio,
  ehSaida,
  CFOP_VENDA,
  ANO_EXERCICIO,
  moedaBR,
  chaveDocumento,
  montarDocumentoSalvo,
  hashDeCampos,
  removerDocumentos,
} from './fiscal'
export type { DocumentoSalvo, Apuracao, MesApurado, Impostos } from './fiscal'
export {
  calcularRazao,
  calcularRazaoMultiplas,
  indexarContas as indexarContasRazao,
  lerSaldosIniciais,
  gravarSaldosIniciais,
  razaoCSV,
  real,
  realNum,
} from './razao'
export type {
  RazaoConta,
  LinhaRazao,
  SaldosIniciais,
  PeriodoRazao,
  ContaRef,
  LancamentoFiscal,
} from './razao'
export {
  montarArvore,
  mapaReduzida,
  eSintetica,
  somarMovimento,
  calcularBalancete,
  conferenciaBalancete,
  calcularDre,
  calcularBalanceteMensal,
  filtraBalancete,
  lerSaldoInicial,
  gravarSaldoInicial,
  balanceteCSV,
  dreCSV,
  MESES_ABREV,
  ultimaAbertura,
} from './contabil'
export type {
  ContaArvore,
  LinhaBalancete,
  LinhaBalanceteMensal,
  LinhaDre,
  SaldoInicial,
  ColunaMes,
} from './contabil'
// `saldosIniciais` já é reexportado acima, com resolverSaldoInicial, resumoSaldos,
// empresasComSaldoGravado, revisaoSaldos e marcarSaldosAlterados. Repetir aqui quebrava
// o build com "Duplicated export". Só o TIPO que faltava entra nesta linha.
export type { SaldoResolvido } from './saldosIniciais'
export {
  rotinaEncerramento,
  saldoParaProximoAno,
  resumoEncerramento,
  CONTA_RESULTADO_EXERCICIO,
} from './encerramento'
export type { PartidaEncerramento, ResultadoEncerramento, ContaDestino } from './encerramento'
export {
  indiceDe,
  descricaoConta,
  contaFormatada,
  formatarTextoPlano,
  buscarPlanoContas,
  buscarCliFor,
  candidatosPara,
  conferirEscolha,
  valoresUsados,
} from './referencias'
export type { Candidato, IndiceReferencia } from './referencias'
export { COLUNAS_BD, moeda, dataBR, vazio, exibir } from './colunas'
export type { Coluna } from './colunas'

export function processar(bd: LinhaBD[], cliFor: CliFor[]): Resultado {
  const bases = buildBases(bd, cliFor)

  // 0) Contrapartida: o Registro cc é a Partida (saída) ou a Contra (entrada).
  //    Medido nos 21.959 lançamentos: 99,7% de acerto. Vem primeiro porque é a
  //    regra mais precisa que existe para esse campo.
  const rContra = derivarRegistro(bd, new Set())
  const resolvido = new Set(rContra.map((x) => `${x.linha}|${x.campo}`))

  // 0-b) Texto do Complemento planilha: a conta aprendida pelas palavras já usadas.
  //      Cobre o caso "não tem o nome, tem MANUTENÇÃO DE MÁQUINAS": o sistema olha
  //      todos os lançamentos gravados e vê para qual conta aquelas palavras levam.
  //      Medido em hold-out: 97,3% de precisão, 21,4% de cobertura.
  const rTexto = derivarPorTexto(bd, resolvido)
  for (const x of rTexto) resolvido.add(`${x.linha}|${x.campo}`)

  const r1 = rotina1(bd, bases).filter((x) => {
    const chave = `${x.linha}|${x.campo}`
    if (x.status === 'deduzido' && resolvido.has(chave)) return false
    return true
  })
  for (const x of r1) {
    if (x.status === 'deduzido') resolvido.add(`${x.linha}|${x.campo}`)
  }

  const r2 = rotina2(bd, bases, resolvido)
  for (const x of r2) resolvido.add(`${x.linha}|${x.campo}`)

  const r3 = rotina3(bd, bases, resolvido)

  const porCampo = CAMPOS.reduce(
    (acc, c) => {
      acc[c] = r3.filter((x) => x.campo === c).length
      return acc
    },
    {} as Record<Campo, number>,
  )

  return {
    // A regra da contrapartida entra junto com a rotina 1: é uma dedução segura,
    // então o valor já sai aplicado na tela e na exportação.
    rotina1: [...rContra, ...rTexto, ...r1],
    rotina2: r2,
    rotina3: r3,
    resumo: {
      total: bd.length,
      deduzidos:
        rContra.length +
        rTexto.length +
        r1.filter((x) => x.status === 'deduzido').length +
        r2.length,
      conflitos: r1.filter((x) => x.status === 'conflito').length,
      pendentes: r3.length,
      porCampo,
    },
  }
}

export { derivarRegistro, contaDaContrapartida, validarRegistro, temPlanoContas } from './registro'
export type { Contrapartida, ValidacaoConta } from './registro'
export {
  derivarPorTexto,
  aprenderAssociacao,
  deduzirPorTexto,
  palavras,
  CONFIG_ASSOCIACAO,
} from './associacao'
export type { DeducaoTexto, MapaAssociacao } from './associacao'
export { gruposPendentes, quantosIguais, chaveGrupo } from './iguais'
export type { Grupo } from './iguais'
export { SEQ_TESTE_MINIMO } from './importar'
export type { OpcoesLeitura } from './importar'
export { indexarContas, contasNoTexto, tokenizar } from './textoConta'
export type { CasamentoTexto, IndiceTexto, ContaComTokens } from './textoConta'
export {
  propostasParaConfirmar,
  aprovacoesAutomaticas,
  duvidasParaUsuario,
  ROTULO_FONTE,
} from './confirmar'
export type { Proposta, Sinal, NomeFonte, Faixa } from './confirmar'

// Listas para os campos: valores já usados na BD, do mais frequente ao menos.
export function listasPorCampo(bd: LinhaBD[]): Record<Campo, string[]> {
  const contagem = {} as Record<Campo, Map<string, number>>
  const original = new Map<string, unknown>()
  for (const c of CAMPOS) contagem[c] = new Map()

  for (const r of bd) {
    for (const campo of CAMPOS) {
      const valor = getField(r, campo)
      if (valor === null || valor === undefined || String(valor).trim() === '') continue
      const chave = normVal(campo, valor)
      if (!chave) continue
      const mapa = contagem[campo]
      mapa.set(chave, (mapa.get(chave) ?? 0) + 1)
      if (!original.has(`${campo}|${chave}`)) original.set(`${campo}|${chave}`, valor)
    }
  }

  const out = {} as Record<Campo, string[]>
  for (const campo of CAMPOS) {
    out[campo] = [...contagem[campo].entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => String(original.get(`${campo}|${k}`) ?? k))
  }
  return out
}
