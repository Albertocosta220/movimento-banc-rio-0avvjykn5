// EMPRESAS POR APELIDO
//
// O sistema usa UM banco de dados para várias empresas. O campo C da BD ("Empresa")
// traz o apelido, mas ele vem escrito de formas diferentes na planilha:
//
//   VB                     → VB
//   ALL                    → ALL
//   RECICLE                 → ALENA
//   Alena / ALENA           → ALENA
//   RECICLE COMERCIO E ...  → ALENA
//
// Regra do Alberto: "Alena ou Recicle são a mesma empresa, que deve ser tratada
// como Alena". Então ALENA é o apelido, e RECICLE é o nome que aparece na planilha.
//
// Por que isso importa: ao trabalhar num apelido, o sistema carrega SOMENTE os
// lançamentos daquela empresa, e o campo Empresa é regravado com o apelido. Assim os
// balancetes, o DRE, a razão e o dashboard de cada empresa ficam separados, e no fim
// o arquivo sai com o apelido no nome.

export interface EmpresaConfig {
  apelido: string
  nome: string
  // formas que aparecem no campo Empresa da planilha e pertencem a este apelido
  aceita: string[]
}

// A ordem importa: a primeira empresa cujo `aceita` casar é a dona do lançamento.
export const EMPRESAS: EmpresaConfig[] = [
  {
    apelido: 'VB',
    nome: 'VB Comércio de Metais',
    aceita: ['VB', 'V B', 'VB COMERCIO', 'VB COMÉRCIO'],
  },
  {
    apelido: 'ALENA',
    nome: 'Alena (Recicle)',
    // A mesma empresa aparece como RECICLE na planilha e como Alena em outros lugares.
    aceita: ['ALENA', 'RECICLE', 'RECICLE COMERCIO', 'RECICLE COMÉRCIO', 'RECICLE INDUSTRIA'],
  },
  {
    apelido: 'ALL',
    nome: 'All',
    aceita: ['ALL', 'A L L'],
  },
]

// Normaliza texto: maiúsculas, sem acento, sem pontuação, espaços simples.
export function normApelido(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Texto do campo Empresa -> apelido. Devolve em MAIÚSCULAS.
// Quando não reconhece, devolve o próprio texto normalizado (nunca inventa empresa).
export function apelidoDe(emp: string | null | undefined): string {
  const n = normApelido(emp)
  if (n === '') return ''
  for (const e of EMPRESAS) {
    for (const forma of e.aceita) {
      const f = normApelido(forma)
      if (n === f || n.startsWith(f)) return e.apelido
    }
  }
  return n
}

// Um lançamento pertence ao apelido?
export function pertenceAoApelido(emp: string | null | undefined, apelido: string | null): boolean {
  if (!apelido) return true // sem apelido escolhido, tudo é carregado
  const alvo = normApelido(apelido)
  const doLancamento = apelidoDe(emp)
  if (doLancamento === alvo) return true
  // aceita quando o apelido aparece como início do que está escrito
  return doLancamento.startsWith(alvo) || alvo.startsWith(doLancamento)
}

// Lista de apelidos conhecidos, para o seletor da tela.
export function apelidosDisponiveis(): Array<{ apelido: string; nome: string }> {
  return EMPRESAS.map((e) => ({ apelido: e.apelido, nome: e.nome }))
}

// Descobre os apelidos que realmente existem nos lançamentos importados.
export function apelidosNoEstado(emps: Array<string | null | undefined>): string[] {
  const s = new Set<string>()
  for (const e of emps) {
    const a = apelidoDe(e)
    if (a) s.add(a)
  }
  return [...s].sort()
}

const CHAVE = 'movimento-empresa-apelido'

export function lerApelidoSalvo(): string | null {
  try {
    return localStorage.getItem(CHAVE) || null
  } catch {
    return null
  }
}

export function gravarApelido(a: string | null): void {
  try {
    if (a) localStorage.setItem(CHAVE, a)
    else localStorage.removeItem(CHAVE)
  } catch {
    /* ignora */
  }
}

// Nome de arquivo com o apelido na frente. Ex.: VB_lancamentos-phoenix.xlsx
export function nomeComApelido(apelido: string | null, nome: string): string {
  if (!apelido) return nome
  return `${normApelido(apelido).replace(/\s+/g, '-')}_${nome}`
}

// APELIDO A PARTIR DO NOME DO ARQUIVO.
//
// O Alberto explicou: o nome do arquivo já diz de qual empresa é o lote — o arquivo
// dele sempre traz "VBMETAIS", então o apelido do lote é VB. Assim ninguém precisa
// escolher à mão: ao selecionar a planilha, o sistema deduz o apelido pelo nome.
//
// Comparação sem acento, sem espaço e sem separador, para casar tanto
// "VBMETAIS" quanto "VB_METAIS" ou "vb-metais".
export function apelidoDoNomeArquivo(nomeArquivo: string): string | null {
  const chave = String(nomeArquivo ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

  // Formas por empresa, já sem separador.
  const FORMAS: Array<{ apelido: string; padroes: string[] }> = [
    { apelido: 'VB', padroes: ['VBMETAIS', 'VBCOMERCIO', 'VB'] },
    { apelido: 'ALENA', padroes: ['ALENA', 'RECICLE'] },
    { apelido: 'ALL', padroes: ['ALL'] },
  ]

  for (const { apelido, padroes } of FORMAS) {
    for (const p of padroes) {
      if (chave.includes(p)) return apelido
    }
  }
  return null
}
