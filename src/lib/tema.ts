// TEMA DO SISTEMA — uma paleta só, usada por todas as telas.
//
// A ideia: a cor SEMPRE significa a mesma coisa, em qualquer tela. Assim o Alberto
// reconhece o que está vendo sem ler:
//
//   EMPRESA     VB = índigo · RECICLE = esmeralda · ALL = âmbar
//   TIPO        ENTRADA = azul-céu · SAÍDA = violeta
//   STATUS      completo = verde · pendente = âmbar · excluído = rosa · conflito = laranja
//   ORIGEM      (as cores de quem preencheu, em aplicar.ts)
//
// Nada aqui inventa dado: é só apresentação.

export interface Cor {
  /** fundo suave */
  bg: string
  /** texto sobre o fundo suave */
  texto: string
  /** borda suave */
  borda: string
  /** cor sólida (barra, ponto, faixa) */
  solida: string
  /** texto sobre a cor sólida */
  sobre: string
}

export const COR: Record<string, Cor> = {
  indigo: {
    bg: 'bg-indigo-50',
    texto: 'text-indigo-700',
    borda: 'border-indigo-200',
    solida: 'bg-indigo-600',
    sobre: 'text-white',
  },
  esmeralda: {
    bg: 'bg-emerald-50',
    texto: 'text-emerald-700',
    borda: 'border-emerald-200',
    solida: 'bg-emerald-600',
    sobre: 'text-white',
  },
  ambar: {
    bg: 'bg-amber-50',
    texto: 'text-amber-700',
    borda: 'border-amber-200',
    solida: 'bg-amber-500',
    sobre: 'text-amber-950',
  },
  azul: {
    bg: 'bg-sky-50',
    texto: 'text-sky-700',
    borda: 'border-sky-200',
    solida: 'bg-sky-600',
    sobre: 'text-white',
  },
  violeta: {
    bg: 'bg-violet-50',
    texto: 'text-violet-700',
    borda: 'border-violet-200',
    solida: 'bg-violet-600',
    sobre: 'text-white',
  },
  verde: {
    bg: 'bg-green-50',
    texto: 'text-green-700',
    borda: 'border-green-200',
    solida: 'bg-green-600',
    sobre: 'text-white',
  },
  rosa: {
    bg: 'bg-rose-50',
    texto: 'text-rose-700',
    borda: 'border-rose-200',
    solida: 'bg-rose-600',
    sobre: 'text-white',
  },
  laranja: {
    bg: 'bg-orange-50',
    texto: 'text-orange-700',
    borda: 'border-orange-200',
    solida: 'bg-orange-500',
    sobre: 'text-white',
  },
  cinza: {
    bg: 'bg-slate-50',
    texto: 'text-slate-600',
    borda: 'border-slate-200',
    solida: 'bg-slate-400',
    sobre: 'text-white',
  },
}

// Empresa -> cor. Qualquer outra cai no cinza.
export function corEmpresa(emp: string | null | undefined): Cor {
  const e = String(emp ?? '')
    .trim()
    .toUpperCase()
  if (e.startsWith('VB')) return COR.indigo
  if (e.startsWith('RECICLE')) return COR.esmeralda
  if (e.startsWith('ALL')) return COR.ambar
  return COR.cinza
}

// Tipo do lançamento -> cor.
export function corTipo(tipo: string | null | undefined): Cor {
  const t = String(tipo ?? '')
    .trim()
    .toUpperCase()
  if (t === 'ENTRADA') return COR.azul
  if (t === 'SAIDA' || t === 'SAÍDA') return COR.violeta
  return COR.cinza
}

// Situação do lançamento -> cor.
export function corStatus(situacao: 'completo' | 'pendente' | 'excluido' | 'conflito'): Cor {
  switch (situacao) {
    case 'completo':
      return COR.verde
    case 'pendente':
      return COR.ambar
    case 'excluido':
      return COR.rosa
    case 'conflito':
      return COR.laranja
  }
}

// Etiqueta pronta: fundo + texto + borda em uma string só.
export function etiqueta(c: Cor): string {
  return `${c.bg} ${c.texto} ${c.borda} border`
}
