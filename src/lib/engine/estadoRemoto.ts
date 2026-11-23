// ============================================================================
// ESTADO NO SERVIDOR — o fim do "cada acesso mostra um número"
// ============================================================================
//
// POR QUE ESTE ARQUIVO EXISTE
//   Antes, tudo vivia no navegador (localStorage + IndexedDB). O navegador separa os
//   dados por ORIGEM, então:
//       produção   → gaveta A
//       preview    → gaveta B
//       app Skip   → gaveta C
//       outro PC   → gaveta D
//   Cada uma com um estado diferente. Foi exatamente o que ele viu: "porque quando
//   acesso pelo aplicativo Skip tá diferente de quando acesso pelo link aqui?".
//
//   Aqui o estado passa a viver no servidor, amarrado ao USUÁRIO LOGADO. Um login, um
//   estado — em qualquer aparelho, qualquer endereço.
//
// O QUE É GRAVADO
//   Um registro por (usuário, exercício, apelido) na coleção `estado_sistema`. O
//   conteúdo é o retrato da base: linhas da BD já tratadas, Cli-For, Plano de Contas,
//   resultado das rotinas, e um resumo. As decisões, saldos e ajustes continuam em
//   coleções/chaves próprias e são aplicados em cima deste retrato.
//
// IMPORTANTE — O QUE NÃO VAI PARA O SERVIDOR
//   Nada do que o Alberto não gravou. O retrato é salvo quando ele importa; a planilha
//   bruta não é enviada byte a byte. O que sobe é o resultado da leitura (as linhas já
//   interpretadas), que é o que o sistema precisa para reabrir o trabalho.
import pb from '@/lib/pocketbase/client'
import type { EstadoApp } from './estado'

const COLECAO = 'estado_sistema'

/** Versão do formato do retrato. Muda quando a forma do estado mudar. */
export const VERSAO_ESTADO = 1

export interface EstadoRemoto {
  id: string
  exercicio: number
  arquivo: string | null
  apelido: string | null
  total_linhas: number
  versao: number
  updated: string
  /** O estado já interpretado. null quando o registro está íntegro mas vazio. */
  estado: EstadoApp | null
}

interface RegistroRemoto {
  id: string
  exercicio: number
  arquivo?: string
  apelido?: string
  total_linhas?: number
  versao?: number
  dados?: string
  updated: string
}

function usuarioLogado(): string | null {
  try {
    if (!pb.authStore.isValid) return null
    return pb.authStore.record?.id ?? null
  } catch {
    return null
  }
}

export function temLogin(): boolean {
  try {
    return pb.authStore.isValid
  } catch {
    return false
  }
}

/**
 * Grava (ou atualiza) o retrato do estado de um exercício para o usuário logado.
 *
 * É "upsert": procura o registro daquele usuário+exercício+apelido; se existe,
 * atualiza; se não, cria. O índice único do banco impede duplicata mesmo em corrida.
 *
 * Devolve `{ ok, id }`. Nunca lança: quem chama decide o que fazer com a falha, e a
 * tela mostra ao usuário. Erro engolido em silêncio é o que gera "achei que tinha
 * gravado".
 */
export async function gravarEstadoRemoto(
  estado: EstadoApp,
  exercicio: number,
  apelido?: string | null,
): Promise<{ ok: boolean; id?: string; erro?: string; bytes?: number }> {
  const userId = usuarioLogado()
  if (!userId) return { ok: false, erro: 'Sem login: entre na sua conta para gravar no servidor.' }
  // Confere o que vem antes de tentar: é melhor recusar aqui, com mensagem clara, do
  // que falhar no meio da gravação por um dado inválido.
  if (!estado || !Array.isArray(estado.bd) || estado.bd.length === 0) {
    return { ok: false, erro: 'Nada a gravar: a base está vazia.' }
  }
  if (!Number.isFinite(exercicio) || exercicio < 2000 || exercicio > 2200) {
    return { ok: false, erro: `Exercício inválido (${exercicio}).` }
  }

  try {
    const dados = JSON.stringify(estado)
    const payload = {
      user_id: userId,
      exercicio,
      arquivo: estado.nomeArquivo ?? '',
      apelido: apelido ?? estado.apelido ?? '',
      total_linhas: estado.bd?.length ?? 0,
      versao: VERSAO_ESTADO,
      dados,
    }

    // Já existe um registro para esta combinação?
    // ESTRATÉGIA "CRIAR PRIMEIRO" — sem depender de consulta prévia.
    //
    // Tentei antes consultar por filtro e depois gravar; a consulta falhava por
    // sintaxe (comparar string vazia de `apelido`) e derrubava tudo em silêncio.
    // Aqui o caminho principal é o mais simples possível: CRIA. Se o índice único
    // recusar porque já existe, aí sim procura e atualiza.
    //
    // Isso também deixa o erro visível: qualquer falha volta com a mensagem do
    // servidor, e a tela mostra ao usuário em vez de fingir que gravou.
    try {
      const criado = await pb.collection(COLECAO).create(payload)
      return { ok: true, id: (criado as RegistroRemoto).id, bytes: dados.length }
    } catch (erroCriar) {
      const msgCriar = erroCriar instanceof Error ? erroCriar.message : String(erroCriar)
      const jaExiste = /unique|already|idx_estado/i.test(msgCriar)
      if (!jaExiste) {
        return { ok: false, erro: `Servidor recusou: ${msgCriar}` }
      }
      // Já existe: procura todos do usuário+exercício e acha o do mesmo apelido.
      const existentes = await pb.collection(COLECAO).getFullList({
        filter: pb.filter('user_id = {:u} && exercicio = {:e}', { u: userId, e: exercicio }),
        fields: 'id,apelido',
      })
      const alvo = (existentes as Array<{ id: string; apelido?: string }>).find(
        (r) => (r.apelido ?? '') === (payload.apelido ?? ''),
      )
      if (!alvo) {
        return { ok: false, erro: 'Existe registro, mas não consegui identificá-lo.' }
      }
      await pb.collection(COLECAO).update(alvo.id, payload)
      return { ok: true, id: alvo.id, bytes: dados.length }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, erro: msg || 'Falha ao gravar no servidor' }
  }
}

/**
 * Lê o retrato de um exercício. Sem apelido definido, prefere o registro mais recente.
 *
 * Devolve `null` quando não há nada gravado — que é diferente de erro. A tela usa
 * isso para oferecer "importar" em vez de mostrar base vazia sem explicação.
 */
export async function lerEstadoRemoto(
  exercicio: number,
  apelido?: string | null,
): Promise<EstadoRemoto | null> {
  const userId = usuarioLogado()
  if (!userId) return null

  try {
    const filtro =
      apelido && apelido.trim() !== ''
        ? pb.filter('user_id = {:u} && exercicio = {:e} && apelido = {:a}', {
            u: userId,
            e: exercicio,
            a: apelido.trim(),
          })
        : pb.filter('user_id = {:u} && exercicio = {:e}', { u: userId, e: exercicio })

    const lista = await pb.collection(COLECAO).getList(1, 1, {
      filter: filtro,
      sort: '-updated',
    })
    if (lista.items.length === 0) return null
    return montar(lista.items[0] as RegistroRemoto)
  } catch {
    return null
  }
}

function montar(r: RegistroRemoto): EstadoRemoto {
  let estado: EstadoApp | null = null
  if (r.dados && r.dados.trim() !== '') {
    try {
      estado = JSON.parse(r.dados) as EstadoApp
    } catch {
      // JSON corrompido: devolve o registro informando, mas sem estado. A tela avisa.
      estado = null
    }
  }
  return {
    id: r.id,
    exercicio: r.exercicio,
    arquivo: r.arquivo ?? null,
    apelido: r.apelido ?? null,
    total_linhas: r.total_linhas ?? 0,
    versao: r.versao ?? 0,
    updated: r.updated,
    estado,
  }
}

/** Lista os retratos gravados (resumo, sem baixar o `dados`). */
export async function listarEstadosRemotos(): Promise<EstadoRemoto[]> {
  const userId = usuarioLogado()
  if (!userId) return []
  try {
    const lista = await pb.collection(COLECAO).getFullList({
      filter: pb.filter('user_id = {:u}', { u: userId }),
      sort: '-updated',
      fields: 'id,exercicio,arquivo,apelido,total_linhas,versao,updated',
    })
    return (lista as RegistroRemoto[]).map((r) => montar({ ...r, dados: undefined }))
  } catch {
    return []
  }
}

/** Apaga o retrato de um exercício (usado ao trocar de base). */
export async function apagarEstadoRemoto(
  exercicio: number,
  apelido?: string | null,
): Promise<boolean> {
  const userId = usuarioLogado()
  if (!userId) return false
  try {
    const filtro =
      apelido && apelido.trim() !== ''
        ? pb.filter('user_id = {:u} && exercicio = {:e} && apelido = {:a}', {
            u: userId,
            e: exercicio,
            a: apelido.trim(),
          })
        : pb.filter('user_id = {:u} && exercicio = {:e}', { u: userId, e: exercicio })
    const lista = await pb.collection(COLECAO).getFullList({
      filter: filtro,
      fields: 'id',
    })
    for (const r of lista as Array<{ id: string }>) {
      await pb.collection(COLECAO).delete(r.id)
    }
    return true
  } catch {
    return false
  }
}
