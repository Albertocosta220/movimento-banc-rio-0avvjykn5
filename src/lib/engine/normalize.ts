// Normalização de texto — base de todas as rotinas.
// Portado do protótipo testado (skip-movimento/src/normalize.js).

export const STOP = new Set(
  `DE DA DO DAS DOS E EM A O AS OS PARA COM LTDA ME EIRELI SA CIA NFS NF NFE
PARC PARCELA PIX DOC DOCS DESP BH VIX REPASSE TED TRANSF TRANSFERENCIA PGTO PAGTO RECEB RECEBIMENTO
NFSE BOLETO COMPRA VENDA MES SP MG ES RJ BR BRASIL FILIAL MATRIZ CENTRO OESTE`
    .split(/\s+/)
    .filter(Boolean),
)

export function norm(s: unknown): string {
  if (s === null || s === undefined) return ''
  return String(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

export function digits(s: unknown): string {
  return String(s ?? '').replace(/\D/g, '')
}

export function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
}

export function tokens(s: unknown, minLen = 3): string[] {
  const t = norm(s).replace(/[^A-Z0-9 ]/g, ' ')
  return t.split(' ').filter((w) => w && !STOP.has(w) && w.length >= minLen && !/^\d+$/.test(w))
}
