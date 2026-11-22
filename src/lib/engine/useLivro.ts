// RE-CÁLCULO AUTOMÁTICO — uma única fonte para todas as telas com cálculo.
//
// O QUE O ALBERTO PEDIU
// "sempre que importar qualquer arquivo ou abrir o sistema, o banco de dados e todas
// as informações do dashboard, balancete, DRE, razão, todos os arquivos que têm
// cálculo pelos lançamentos precisam estar atualizando".
//
// E DEPOIS: "de ser gravado separadamente concordo, mas ele precisa atualizar quando
// vier de outras origens, por isso pedi pra criar o movimento pela origem".
//
// COMO FICA
//   • cada ORIGEM é gravada separada (Financeiro, Fiscal, Depreciação, Folha,
//     Impostos, Ativo Imobilizado…) — cada documento guarda o seu lote;
//   • TODAS somam no mesmo livro;
//   • um único hook, useLivro(), monta esse livro. Ele depende de:
//       estado        → muda quando se importa o movimento bancário
//       decisoes      → muda quando você decide algo
//       assinatura    → muda quando se grava qualquer lote (inclusive Depreciação)
//   • quando qualquer fonte muda, o livro é remontado e TODAS as telas que usam
//     useLivro() recalculam sozinhas — sem botão de "atualizar".
import { useEffect, useMemo, useState } from 'react'
import type { Decisao, EstadoApp } from './estado'
import { bdResolvida } from './aplicar'
import {
  livroDoFinanceiro,
  livroDoLote,
  juntarLivro,
  filtrarPeriodo,
  somarLivro,
  type LivroUnificado,
  type LancamentoLivro,
} from './livro'
import { carregarDocumentos, apurar, type Apuracao, type DocumentoSalvo } from './fiscal'
import { lerRegrasCfop, montarLancamentos, type DocumentoFiscal } from './escritaFiscal'
import { mapaReduzida } from './contabil'
import { livroDeAjustes } from './ajustes'
import { gravarMeta, lerMeta } from './db'

const CHAVE_ASSINATURA = 'fiscalAssinatura'

export interface AssinaturaFiscal {
  documentos: number
  lancamentos: number
  valor: number
  quando: string
}

// Grava a assinatura depois de salvar documentos de QUALQUER lote. É o sinal de
// "houve importação nova" que faz todas as telas recalcularem.
export async function marcarFiscalAlterado(
  total: number,
  lancamentos = 0,
  valor = 0,
): Promise<void> {
  const a: AssinaturaFiscal = {
    documentos: total,
    lancamentos,
    valor,
    quando: new Date().toISOString(),
  }
  await gravarMeta(CHAVE_ASSINATURA, a)
}

export async function lerAssinaturaFiscal(): Promise<AssinaturaFiscal | null> {
  return lerMeta<AssinaturaFiscal>(CHAVE_ASSINATURA)
}

// Mapa código do plano -> reduzida, para aceitar as duas formas de conta.
function mapaCodigo(reduzidaParaCodigo: Map<number, string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const [red, codigo] of reduzidaParaCodigo) out.set(codigo, red)
  return out
}

// Converte o documento salvo no formato que montarLancamentos espera.
function paraDocumentoFiscal(d: DocumentoSalvo): DocumentoFiscal {
  return {
    linha: 0,
    data: d.data,
    numero: d.numero,
    cfop: d.cfop,
    participante: d.participante,
    valor: d.valor,
    serie: d.serie,
    especie: d.especie,
    // ESTAS TRÊS LINHAS ERAM null E ESSA ERA A CAUSA de o Fiscal/Depreciação não
    // somarem no balancete nem no DRE: o documento é gravado COM as contas, mas ao
    // reconstruir o livro elas eram descartadas, o motor caía no ramo de CFOP e,
    // sem regra ligada, o documento ficava fora. Agora as contas gravadas voltam.
    debito: d.debito ?? null,
    credito: d.credito ?? null,
    // Documento gravado ANTES desta correção não tem `historico`/`complemento` na
    // raiz — mas tem dentro de `campos`, que é o retrato usada na conferência. Ler
    // de lá faz o razão mostrar o texto completo SEM precisar reimportar o arquivo.
    historico: d.historico ?? (d.campos?.historico as string | undefined) ?? null,
    complemento:
      d.complemento ??
      (d.campos?.complemento as string | undefined) ??
      (d.campos?.descricao as string | undefined) ??
      null,
    numeroLancamento: null,
    icms: d.impostos.icms,
    pis: d.impostos.pis,
    cofins: d.impostos.cofins,
    iss: d.impostos.iss,
    ipi: d.impostos.ipi,
    irpj: d.impostos.irpj,
    csll: d.impostos.csll,
    baseCalculo: d.baseCalculo,
    extras: {},
  }
}

export interface ResultadoLivro {
  livro: LivroUnificado
  financeiro: LancamentoLivro[]
  // Todos os lançamentos que NÃO são do extrato, por origem.
  outros: LancamentoLivro[]
  apuracao: Apuracao | null
  fiscalSemConta: number
  carregando: boolean
  // Quantos documentos existem em cada lote, para a tela mostrar.
  porLote: Array<{ lote: string; documentos: number }>
}

export function useLivro(
  estado: EstadoApp | null,
  decisoes: Record<string, Decisao>,
): ResultadoLivro {
  const [outros, setOutros] = useState<LancamentoLivro[]>([])
  const [semConta, setSemConta] = useState(0)
  const [assinatura, setAssinatura] = useState<string>('')
  const [carregando, setCarregando] = useState(true)
  const [apuracao, setApuracao] = useState<Apuracao | null>(null)
  const [porLote, setPorLote] = useState<Array<{ lote: string; documentos: number }>>([])

  // 1) Observa a assinatura: ao abrir e a cada mudança, recarrega.
  useEffect(() => {
    let vivo = true
    const ler = async () => {
      const a = await lerAssinaturaFiscal()
      if (!vivo) return
      setAssinatura((atual) => (atual === (a?.quando ?? '') ? atual : (a?.quando ?? '')))
    }
    void ler()
    // Sondagem leve: o lote pode ser gravado em outra tela ou em outra aba.
    const t = window.setInterval(() => void ler(), 3000)
    return () => {
      vivo = false
      window.clearInterval(t)
    }
  }, [])

  // 2) Monta o livro das OUTRAS ORIGENS, agrupado por lote.
  useEffect(() => {
    let vivo = true
    void (async () => {
      setCarregando(true)
      try {
        const docs = await carregarDocumentos()
        if (!vivo) return

        const regras = lerRegrasCfop()
        const mapa = estado ? mapaCodigo(mapaReduzida(estado)) : new Map<string, number>()

        // Agrupa por lote: Fiscal, Depreciação, Folha, Impostos…
        const grupos = new Map<string, DocumentoSalvo[]>()
        for (const d of docs) {
          const lote = d.lote || 'Fiscal'
          const arr = grupos.get(lote) ?? []
          arr.push(d)
          grupos.set(lote, arr)
        }

        const lances: LancamentoLivro[] = []
        let totalSemConta = 0
        const resumo: Array<{ lote: string; documentos: number }> = []

        for (const [lote, lista] of grupos) {
          resumo.push({ lote, documentos: lista.length })
          const montado = montarLancamentos(lista.map(paraDocumentoFiscal), regras)
          const { livro: parte, semConta: s } = livroDoLote(
            montado.lancamentos.map((l) => ({
              data: l.data,
              debito: l.debito,
              credito: l.credito,
              valor: l.valor,
              historico: l.historico,
              complemento: l.complemento,
            })),
            lote,
            mapa,
          )
          lances.push(...parte)
          totalSemConta += s
        }

        if (!vivo) return
        setOutros(lances)
        setSemConta(totalSemConta)
        setPorLote(resumo.sort((a, b) => b.documentos - a.documentos))
        setApuracao(apurar(docs))
      } catch {
        if (vivo) {
          setOutros([])
          setSemConta(0)
          setPorLote([])
          setApuracao(apurar([]))
        }
      } finally {
        if (vivo) setCarregando(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [assinatura, estado])

  // 3) Livro do movimento bancário: recalcula quando a planilha ou as decisões mudam.
  const financeiro = useMemo(() => {
    if (!estado) return []
    return livroDoFinanceiro(bdResolvida(estado, decisoes))
  }, [estado, decisoes])

  // 3-b) AJUSTES DO EXERCÍCIO ANTERIOR.
  //
  // Sem isto a aba de ajustes não teria efeito nenhum nos relatórios: o Balancete, o
  // Balanço e o DRE leem o LIVRO, e o ajuste precisa estar nele para a igualdade
  // Ativo + Passivo + Resultado = 0 se cumprir.
  //
  // Observa dois sinais para recalcular na hora:
  //   • o evento 'ajustes-mudaram' (mesma aba)
  //   • o 'storage' (outra aba do navegador)
  // e uma sondagem leve, caso a gravação venha de um componente já desmontado.
  const [revAjustes, setRevAjustes] = useState(0)
  useEffect(() => {
    const reler = () => setRevAjustes((r) => r + 1)
    window.addEventListener('ajustes-mudaram', reler)
    window.addEventListener('storage', reler)
    const t = window.setInterval(() => {
      try {
        const bruto = localStorage.getItem('movimento-ajustes') ?? ''
        setRevAjustes((atual) => (atual === 0 && bruto === '' ? atual : atual))
      } catch {
        /* ignora */
      }
    }, 4000)
    return () => {
      window.removeEventListener('ajustes-mudaram', reler)
      window.removeEventListener('storage', reler)
      window.clearInterval(t)
    }
  }, [])

  const ajustesLivro = useMemo(() => {
    if (!estado) return []
    return livroDeAjustes(estado.bd)
    // revAjustes entra de propósito: força o recálculo quando um ajuste é aplicado.
  }, [estado, revAjustes])

  // 4) O livro único: tudo junto.
  const livro = useMemo(
    () =>
      juntarLivro([
        { origem: 'Financeiro', livro: financeiro },
        { origem: 'Documentos', livro: outros, semConta },
        // Os ajustes entram com origem própria ('Ajuste'), para a tela poder somar
        // separado e mostrar quanto do zero é ajuste a liquidar no ano.
        { origem: 'Ajuste', livro: ajustesLivro },
      ]),
    [financeiro, outros, semConta, ajustesLivro],
  )

  return { livro, financeiro, outros, apuracao, fiscalSemConta: semConta, carregando, porLote }
}

// Atalho: livro filtrado por período, já somado por conta reduzida.
export function somarDoLivro(livro: LivroUnificado, de?: string | null, ate?: string | null) {
  const filtrado = filtrarPeriodo(livro.lancamentos, de, ate)
  return { filtrado, ...somarLivro(filtrado) }
}
