// Referências para preencher um campo vazio.
//
// A ideia: quando falta informação, não mostrar só um "escolha na lista" — mostrar
// de onde o valor pode vir, com o motivo. Para cada campo pendente o sistema procura
// em quatro fontes, na ordem em que o contador confiaria nelas:
//
//   1. Cli-For  — a razão social casa com a coluna T? então o CNPJ e a conta 17/18 saem daí
//   2. Histórico — o mesmo Complemento planilha já foi preenchido antes? com que valor?
//   3. CNPJ     — já lançamos para esse CNPJ? qual TP e qual Destino costumam acompanhar?
//   4. Plano de Contas — a conta escolhida existe? o que ela significa?
//
// Cada candidato leva a força (0..1) e o motivo escrito, para o contador decidir rápido.
import { norm, digits, isEmpty, tokens } from './normalize'
import { buildBases, contaDo, normVal, pick, type Bases } from './keys'
import { buildNameIndex, matchRazaoSocial, type IndiceNomes } from './routines'
import { contaDaContrapartida, validarRegistro } from './registro'
import type { Campo, CliFor, ContaPlano, LinhaBD } from './types'
import type { EstadoApp } from './estado'

export interface Candidato {
  valor: string
  motivo: string
  forca: number // 0..1
  fonte: 'contrapartida' | 'clifor' | 'historico' | 'cnpj' | 'plano' | 'lista'
  extra?: string
}

export interface IndiceReferencia {
  plano: ContaPlano[]
  planoPorReduzida: Map<number, ContaPlano>
  cliFor: CliFor[]
  cliPorCnpj: Map<string, CliFor>
  nomes: IndiceNomes
  bases: Bases
}

const cacheIndice = new WeakMap<EstadoApp, IndiceReferencia>()

// Construído uma vez por importação (21 mil linhas levam ~200 ms; sem cache a tela trava).
export function indiceDe(estado: EstadoApp): IndiceReferencia {
  const existente = cacheIndice.get(estado)
  if (existente) return existente

  const plano = estado.planoContas ?? []
  const planoPorReduzida = new Map<number, ContaPlano>()
  for (const c of plano) {
    if (c.reduzida !== null && Number.isFinite(c.reduzida) && !planoPorReduzida.has(c.reduzida)) {
      planoPorReduzida.set(c.reduzida, c)
    }
  }
  const cliPorCnpj = new Map<string, CliFor>()
  for (const c of estado.cliFor) if (!cliPorCnpj.has(c.cnpj)) cliPorCnpj.set(c.cnpj, c)

  const indice: IndiceReferencia = {
    plano,
    planoPorReduzida,
    cliFor: estado.cliFor,
    cliPorCnpj,
    nomes: buildNameIndex(estado.cliFor),
    bases: buildBases(estado.bd, estado.cliFor),
  }
  cacheIndice.set(estado, indice)
  return indice
}

// Descrição do plano de contas para uma conta reduzida (para explicar o número na tela).
export function descricaoConta(indice: IndiceReferencia, reduzida: unknown): string | null {
  const n = Number(reduzida)
  if (!Number.isFinite(n)) return null
  const c = indice.planoPorReduzida.get(Math.trunc(n))
  if (!c) return null
  return c.descricao ?? c.conta ?? null
}

// Conta no formato que o Alberto lê: "419-CC- REFEIÇÃO".
//
// Na planilha o Plano de Contas tem a reduzida na coluna H (419) e a descrição na D
// ("CC- REFEIÇÃO"); o grupo da coluna G já vem começando pelo prefixo "CC-". Mostrar
// os dois juntos é o que explica por que aquele lançamento não tem CNPJ: 419 é a
// conta de despesa (refeição), não um fornecedor.
export function contaFormatada(indice: IndiceReferencia, reduzida: unknown): string | null {
  const n = Number(reduzida)
  if (!Number.isFinite(n) || n <= 0) return null
  const c = indice.planoPorReduzida.get(Math.trunc(n))
  if (!c) return `${Math.trunc(n)}`
  // O grupo da coluna G é o que aparece na planilha e é o que explica a conta:
  // 419 (reduzida) + "CC- REFEIÇÃO" (grupo) = "419-CC- REFEIÇÃO".
  const grupo = (c.grupo ?? '').trim()
  const descricao = (c.descricao ?? '').trim()
  const rotulo = grupo || descricao
  if (!rotulo) return `${Math.trunc(n)}`
  return `${Math.trunc(n)}-${rotulo}`
}

// O mesmo, para um texto de Plano Contas (coluna R), quando a reduzida é desconhecida.
export function formatarTextoPlano(texto: string | null | undefined, reduzida?: unknown): string {
  const t = (texto ?? '').trim()
  const n = Number(reduzida)
  if (Number.isFinite(n) && n > 0 && t) return `${Math.trunc(n)}-${t}`
  if (Number.isFinite(n) && n > 0) return `${Math.trunc(n)}`
  return t
}

// ---------------- busca livre ----------------

export function buscarPlanoContas(
  indice: IndiceReferencia,
  termo: string,
  limite = 30,
): ContaPlano[] {
  const t = norm(termo)
  if (!t) return []
  const soDigitos = digits(termo)
  const palavras = t.split(' ').filter(Boolean)
  const out: Array<{ c: ContaPlano; score: number }> = []

  for (const c of indice.plano) {
    let score = 0
    // número da conta reduzida ou da conta contábil bate exato
    if (soDigitos && String(c.reduzida ?? '') === soDigitos) score += 1000
    if (
      soDigitos &&
      norm(c.conta ?? '')
        .replace(/\D/g, '')
        .includes(soDigitos)
    )
      score += 400
    const alvo = norm(`${c.descricao ?? ''} ${c.conta ?? ''} ${c.grupo ?? ''}`)
    if (!alvo) continue
    if (palavras.length > 0 && palavras.every((p) => alvo.includes(p))) score += 200
    for (const p of palavras) if (alvo.includes(p)) score += 20
    if (score <= 0) continue
    out.push({ c, score })
  }
  out.sort((a, b) => b.score - a.score)
  return out.slice(0, limite).map((x) => x.c)
}

export function buscarCliFor(indice: IndiceReferencia, termo: string, limite = 30): CliFor[] {
  const t = norm(termo)
  const soDigitos = digits(termo)
  if (!t && !soDigitos) return []
  const palavras = t.split(' ').filter((p) => p.length >= 2)
  const out: Array<{ c: CliFor; score: number }> = []

  for (const c of indice.cliFor) {
    let score = 0
    if (soDigitos.length >= 3 && c.cnpj.includes(soDigitos))
      score += soDigitos.length >= 11 ? 1000 : 300
    const alvo = norm(c.nome)
    if (palavras.length > 0 && palavras.every((p) => alvo.includes(p))) score += 200
    for (const p of palavras) if (alvo.includes(p)) score += 25
    if (score <= 0) continue
    out.push({ c, score })
  }
  out.sort((a, b) => b.score - a.score)
  return out.slice(0, limite).map((x) => x.c)
}

// ---------------- candidatos por campo ----------------

function votosDe(
  bases: Bases,
  t: string | null | undefined,
  emp: string | null | undefined,
  tipo: string | null | undefined,
  campo: Campo,
): { valor: string; votos: number; conflito: boolean } | null {
  const nt = norm(t)
  if (!nt) return null
  // Primeiro a chave forte (Complemento + Empresa + Tipo), depois só o Complemento.
  for (const porCampo of [bases.keyA.get(`${nt}|${norm(emp)}|${norm(tipo)}`), bases.keyB.get(nt)]) {
    const mapa = porCampo?.get(campo)
    const r = pick(mapa)
    if (r.value) return { valor: r.value, votos: r.votes, conflito: r.conflict }
  }
  return null
}

// Todos os valores que a planilha já usa num campo, do mais frequente ao menos.
export function valoresUsados(bases: Bases, campo: Campo, limite = 60): Candidato[] {
  const contagem = new Map<string, number>()
  const original = new Map<string, unknown>()
  for (const [chave, porCampo] of bases.keyB) {
    void chave
    const mapa = porCampo.get(campo)
    if (!mapa) continue
    for (const [v, n] of mapa) {
      contagem.set(v, (contagem.get(v) ?? 0) + n)
      if (!original.has(v)) original.set(v, bases.orig.get(`${campo}|${v}`) ?? v)
    }
  }
  return [...contagem.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limite)
    .map(([v, n]) => ({
      valor: String(original.get(v) ?? v),
      motivo: `usado ${n} ${n === 1 ? 'vez' : 'vezes'} na planilha`,
      forca: 0.2,
      fonte: 'lista' as const,
    }))
}

export function candidatosPara(estado: EstadoApp, linha: LinhaBD, campo: Campo): Candidato[] {
  const indice = indiceDe(estado)
  const { bases, nomes, cliPorCnpj } = indice
  const out: Candidato[] = []
  const vistos = new Set<string>()

  function add(c: Candidato): void {
    const chave = norm(c.valor)
    if (!chave || vistos.has(chave)) return
    vistos.add(chave)
    out.push(c)
  }

  const cnpjLinha = digits(linha.n)
  const cliDaLinha = cnpjLinha.length >= 11 ? cliPorCnpj.get(cnpjLinha) : undefined
  const match = matchRazaoSocial(linha.t, nomes)

  // --- 0. Contrapartida: a Partida (saída) ou a Contra (entrada) ---
  // Regra do Alberto, medida nos 21.959 lançamentos: 99,7% de acerto.
  // Vem primeiro porque é a referência mais forte que existe para o Registro cc.
  if (campo === 'Registro cc') {
    const cp = contaDaContrapartida(linha)
    if (cp) {
      const desc = descricaoConta(indice, cp.valor)
      if (desc) {
        add({
          valor: String(cp.valor),
          motivo:
            cp.via === 'partida'
              ? `saída: o Registro cc é a Partida (AD) — ${cp.valor}`
              : `entrada: o Registro cc é a Contra (AE) — ${cp.valor}`,
          forca: 0.99,
          fonte: 'contrapartida',
          extra: desc,
        })
      } else {
        add({
          valor: String(cp.valor),
          motivo: `contrapartida (${cp.via === 'partida' ? 'AD' : 'AE'}), mas a conta não está no Plano de Contas`,
          forca: 0.35,
          fonte: 'contrapartida',
        })
      }
    }
  }

  // --- 1. Cli-For pela razão social ---
  if (match) {
    if (campo === 'CNPJ/CPF') {
      add({
        valor: match.cnpj,
        motivo: `razão social na coluna T casa com ${match.nome} no Cli-For`,
        forca: 0.92,
        fonte: 'clifor',
        extra: `conta cliente ${match.cli ?? '—'} · fornecedor ${match.forn ?? '—'}`,
      })
    }
    if (campo === 'Destino') {
      add({
        valor: match.nome,
        motivo: `razão social na coluna T casa com o Cli-For`,
        forca: 0.85,
        fonte: 'clifor',
        extra: match.cnpj,
      })
    }
    if (campo === 'Registro cc') {
      const conta = contaDo(match, linha.tipo)
      if (conta !== null) {
        add({
          valor: String(conta),
          motivo: `${norm(linha.tipo) === 'SAIDA' ? 'saída usa a conta 18 (fornecedor)' : 'entrada usa a conta 17 (cliente)'} de ${match.nome}`,
          forca: 0.9,
          fonte: 'clifor',
          extra: descricaoConta(indice, conta) ?? undefined,
        })
      }
    }
  }

  // --- 2. Pelas contas do próprio CNPJ da linha ---
  if (cliDaLinha) {
    if (campo === 'Registro cc') {
      const conta = contaDo(cliDaLinha, linha.tipo)
      if (conta !== null) {
        add({
          valor: String(conta),
          motivo: `o CNPJ ${cliDaLinha.cnpj} está no Cli-For como ${cliDaLinha.nome}`,
          forca: 0.95,
          fonte: 'clifor',
          extra: descricaoConta(indice, conta) ?? undefined,
        })
      }
    }
    if (campo === 'Destino') {
      add({
        valor: cliDaLinha.nome,
        motivo: `nome do CNPJ ${cliDaLinha.cnpj} no Cli-For`,
        forca: 0.7,
        fonte: 'clifor',
      })
    }
  }

  // --- 3. Histórico do mesmo Complemento planilha ---
  const hist = votosDe(bases, linha.t, linha.emp, linha.tipo, campo)
  if (hist) {
    add({
      valor: String(bases.orig.get(`${campo}|${hist.valor}`) ?? hist.valor),
      motivo: `mesmo Complemento planilha já saiu ${hist.votos}× assim${hist.conflito ? ' (com divergência)' : ''}`,
      forca: hist.conflito ? 0.45 : 0.8,
      fonte: 'historico',
      extra:
        campo === 'Registro cc' ? (descricaoConta(indice, hist.valor) ?? undefined) : undefined,
    })
  }

  // --- 4. Hábito do CNPJ (TP e Destino) ---
  if (campo === 'TP Movimentos' || campo === 'Destino') {
    const mapa =
      campo === 'TP Movimentos' ? bases.tpByCnpj.get(cnpjLinha) : bases.destByCnpj.get(cnpjLinha)
    const r = pick(mapa)
    if (r.value) {
      add({
        valor: String(bases.orig.get(`${campo}|${r.value}`) ?? r.value),
        motivo: `é o que este CNPJ mais usa (${r.votes} de ${[...(mapa?.values() ?? [])].reduce((a, b) => a + b, 0)})`,
        forca: r.conflict ? 0.4 : 0.72,
        fonte: 'cnpj',
      })
    }
  }

  // --- 5. Para Registro cc, contas do plano que casam com o histórico ---
  if (campo === 'Registro cc') {
    const porConta = new Map<string, number>()
    for (const r of estado.bd) {
      if (isEmpty(r.o)) continue
      const chave = String(Math.trunc(Number(r.o)))
      if (!Number.isFinite(Number(chave))) continue
      porConta.set(chave, (porConta.get(chave) ?? 0) + 1)
    }
    for (const [conta, n] of [...porConta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
      add({
        valor: conta,
        motivo: `conta usada ${n}× na planilha`,
        forca: 0.25,
        fonte: 'plano',
        extra: descricaoConta(indice, conta) ?? undefined,
      })
    }
  }

  // --- 6. Resto: valores mais usados no campo ---
  for (const c of valoresUsados(bases, campo, 40)) add(c)

  return out.sort((a, b) => b.forca - a.forca)
}

// Confere a coerência de uma escolha, para avisar antes de gravar.
export function conferirEscolha(
  indice: IndiceReferencia,
  campo: Campo,
  valor: string,
): { ok: boolean; aviso?: string } {
  if (campo === 'Registro cc') {
    // O Registro cc é validado pelo Plano de Contas: precisa existir como reduzida.
    const v = validarRegistro(indice, valor)
    return { ok: v.ok, aviso: v.aviso }
  }
  if (campo === 'CNPJ/CPF') {
    const d = digits(valor)
    if (d.length !== 11 && d.length !== 14)
      return { ok: false, aviso: `CNPJ/CPF com ${d.length} dígitos — o esperado é 11 ou 14.` }
    const c = indice.cliPorCnpj.get(d)
    return c
      ? { ok: true, aviso: `Cli-For: ${c.nome}` }
      : { ok: true, aviso: 'CNPJ não está no Cli-For (só valida o formato).' }
  }
  if (campo === 'Destino') {
    const alvo = norm(valor)
    const achou = indice.cliFor.find((c) => norm(c.nome) === alvo)
    return achou
      ? {
          ok: true,
          aviso: `Cli-For: conta cliente ${achou.cli ?? '—'} · fornecedor ${achou.forn ?? '—'}`,
        }
      : { ok: true, aviso: 'Nome não está no Cli-For (pode ser destino avulso).' }
  }
  return { ok: true }
}

export { normVal }
