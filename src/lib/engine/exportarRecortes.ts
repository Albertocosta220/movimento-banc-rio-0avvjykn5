// ============================================================================
// EXPORTAÇÃO DO MOVIMENTO BANCÁRIO POR ORIGEM, DATA E CONTA
// ============================================================================
//
// PEDIDO DO ALBERTO (23/11):
//   "criar uma aba exportação gerar a exportação do movimento Bancário por origem,
//    data, por conta no formato xlsx, ou formato csv separado"
//
// O QUE SIGNIFICA "SEPARADO"
//   Ele pediu três recortes diferentes do mesmo movimento, e quer poder levar cada um
//   em arquivo próprio. Então esta exportação oferece três FORMAS de separar:
//
//     1. POR ORIGEM   → um arquivo por lote: Financeiro, Fiscal, Depreciação, Folha…
//                       (o dinheiro do extrato e a nota fiscal nunca se misturam)
//     2. POR DATA     → um arquivo por mês (ou por ano, à escolha) — janeiro.xlsx,
//                       fevereiro.xlsx… é o recorte que a contabilidade pede
//     3. POR CONTA    → um arquivo por conta contábil — o razão de cada conta em separado
//
//   E o quarto modo: TUDO NUM ARQUIVO SÓ, com uma aba por grupo. Serve para quem vai
//   abrir e conferir, não para quem vai importar em sistema.
//
// POR QUE PARTIR DE `LancamentoLivro` E NÃO DA PLANILHA
//   O livro já é o resultado do trabalho dele: contas resolvidas pelas decisões,
//   origens unificadas, valores conferidos. Exportar da planilha traria de volta os
//   `#N/A` e os campos vazios. Aqui sai o que o sistema sabe, não o que veio cru.
//
// ORDEM DAS COLUNAS — pensada para quem vai ler
//   Data · Empresa · Origem · Conta (reduzida) · Descrição da conta · Débito · Crédito ·
//   Valor · Histórico · Complemento · Contrapartida · Descrição da contrapartida
//
//   A descrição da conta vai junto da reduzida de propósito: quem recebe o arquivo não
//   tem o plano de contas na cabeça e "463" sozinho não diz nada.
import type { LancamentoLivro } from './livro'
import type { ContaPlano } from './types'

// ---------------------------------------------------------------------------
// TABELA DE APOIO: reduzida -> descrição
// ---------------------------------------------------------------------------

export function mapaDescricaoContas(plano: ContaPlano[]): Map<number, string> {
  const m = new Map<number, string>()
  for (const c of plano) {
    const r = c.reduzida
    if (r === null || r === undefined || !Number.isFinite(r) || r <= 0) continue
    const desc = (c.descricao ?? '').trim()
    if (!desc) continue
    const i = Math.trunc(r)
    // O primeiro ganha: no plano há reduzidas repetidas, e a primeira é a que o
    // sistema usa nas telas. Manter a mesma escolha evita divergência entre a tela e
    // o arquivo exportado.
    if (!m.has(i)) m.set(i, desc)
  }
  return m
}

// ---------------------------------------------------------------------------
// LINHA EXPORTADA
// ---------------------------------------------------------------------------

export interface LinhaExportacao {
  data: string // dd/mm/aaaa
  empresa: string
  origem: string
  conta: number | null
  contaDescricao: string
  debito: number | null
  credito: number | null
  valor: number
  historico: string
  complemento: string
  contrapartida: number | null
  contrapartidaDescricao: string
  linhaOrigem: number
}

function dataBR(iso: string | null): string {
  if (!iso || iso.length < 10) return ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

/**
 * Converte o livro em linhas de exportação, já com a descrição das contas.
 *
 * Uma linha do livro tem DOIS lados (débito e crédito). Aqui ela continua uma linha,
 * com as duas contas nas colunas — é como o contador lê a partida dobrada, e é o
 * formato que ele já usa na aba contábil.
 */
export function linhasDeExportacao(
  livro: LancamentoLivro[],
  descricoes: Map<number, string>,
): LinhaExportacao[] {
  return livro.map((l) => ({
    data: dataBR(l.data),
    empresa: l.empresa ?? '',
    origem: l.origem,
    conta: l.debito,
    contaDescricao: l.debito !== null ? (descricoes.get(l.debito) ?? '') : '',
    debito: l.debito,
    credito: l.credito,
    valor: l.valor,
    historico: l.historico ?? '',
    complemento: l.complemento ?? '',
    contrapartida: l.credito,
    contrapartidaDescricao: l.credito !== null ? (descricoes.get(l.credito) ?? '') : '',
    linhaOrigem: l.linha,
  }))
}

// ---------------------------------------------------------------------------
// AGRUPAMENTOS
// ---------------------------------------------------------------------------

export type Recorte = 'origem' | 'data' | 'conta' | 'tudo'

export interface Grupo {
  // Chave estável (nome do arquivo/aba)
  chave: string
  // Rótulo legível
  rotulo: string
  linhas: LinhaExportacao[]
  total: number
  lancamentos: number
}

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** Deixa a chave segura para nome de arquivo: sem acento, sem espaço, sem símbolo. */
export function chaveSegura(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'sem-nome'
  )
}

/**
 * Agrupa as linhas conforme o recorte escolhido.
 * `porMes` só vale para o recorte de data: mês (padrão) ou ano.
 */
export function agrupar(linhas: LinhaExportacao[], recorte: Recorte, porMes = true): Grupo[] {
  if (recorte === 'tudo') {
    return [
      {
        chave: 'movimento-completo',
        rotulo: 'Movimento completo',
        linhas,
        total: linhas.reduce((a, l) => a + l.valor, 0),
        lancamentos: linhas.length,
      },
    ]
  }

  const mapa = new Map<string, Grupo>()

  for (const l of linhas) {
    let chave: string
    let rotulo: string

    if (recorte === 'origem') {
      chave = `origem-${chaveSegura(l.origem)}`
      rotulo = l.origem
    } else if (recorte === 'conta') {
      // Sem conta não há como agrupar por conta: vai para um grupo próprio, e o
      // usuário vê que existem lançamentos sem classificação.
      if (l.conta === null) {
        chave = 'sem-conta'
        rotulo = 'SEM CONTA'
      } else {
        chave = `conta-${l.conta}`
        rotulo = `${l.conta} - ${l.contaDescricao || 'sem descrição'}`
      }
    } else {
      // data: usa a data ISO do livro, que já vem dd/mm/aaaa na linha exportada.
      const br = l.data // dd/mm/aaaa
      if (br.length < 10) {
        chave = 'sem-data'
        rotulo = 'SEM DATA'
      } else if (porMes) {
        const ano = br.slice(6, 10)
        const mes = Number(br.slice(3, 5))
        chave = `mes-${ano}-${String(mes).padStart(2, '0')}`
        rotulo = `${MESES[mes - 1] ?? '?'} de ${ano}`
      } else {
        const ano = br.slice(6, 10)
        chave = `ano-${ano}`
        rotulo = `Ano ${ano}`
      }
    }

    const g = mapa.get(chave) ?? { chave, rotulo, linhas: [], total: 0, lancamentos: 0 }
    g.linhas.push(l)
    g.total += l.valor
    g.lancamentos++
    mapa.set(chave, g)
  }

  // Ordem: por origem, alfabética; por conta, numérica; por data, cronológica.
  const lista = [...mapa.values()]
  if (recorte === 'conta') {
    lista.sort((a, b) => {
      const na = Number(a.chave.replace('conta-', ''))
      const nb = Number(b.chave.replace('conta-', ''))
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
      if (Number.isFinite(na)) return -1
      if (Number.isFinite(nb)) return 1
      return a.chave.localeCompare(b.chave)
    })
  } else {
    lista.sort((a, b) => a.chave.localeCompare(b.chave))
  }
  return lista
}

// ---------------------------------------------------------------------------
// CSV — um texto por grupo
// ---------------------------------------------------------------------------

const CABECALHO = [
  'Data',
  'Empresa',
  'Origem',
  'Conta',
  'Descrição da conta',
  'Débito',
  'Crédito',
  'Valor',
  'Histórico',
  'Complemento',
  'Contrapartida',
  'Descrição da contrapartida',
]

function numeroBR(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return ''
  return v.toFixed(2).replace('.', ',')
}

/** Escapa um campo para CSV. Usa aspas quando há vírgula, aspas ou quebra de linha. */
function campo(v: string): string {
  const s = String(v ?? '')
  if (s.includes(';') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/**
 * CSV com ponto e vírgula.
 *
 * POR QUE ';' E NÃO ',' — o Excel em português trata a vírgula como separador
 * decimal. Um arquivo separado por vírgula abriria com as colunas todas grudadas.
 * O ';' é o padrão que o Excel brasileiro entende.
 */
export function csvDoGrupo(g: Grupo): string {
  const linhas: string[] = [CABECALHO.join(';')]
  for (const l of g.linhas) {
    linhas.push(
      [
        l.data,
        campo(l.empresa),
        campo(l.origem),
        l.conta === null ? '' : String(l.conta),
        campo(l.contaDescricao),
        numeroBR(l.debito === null ? null : l.valor),
        numeroBR(l.credito === null ? null : l.valor),
        numeroBR(l.valor),
        campo(l.historico),
        campo(l.complemento),
        l.contrapartida === null ? '' : String(l.contrapartida),
        campo(l.contrapartidaDescricao),
      ].join(';'),
    )
  }
  // Linha de total no fim: é o que permite conferir sem somar na mão.
  linhas.push(['', '', '', '', 'TOTAL', '', '', numeroBR(g.total), '', '', '', ''].join(';'))
  // BOM: sem ele o Excel abre com acento quebrado (Ã§, Ã£).
  return `\uFEFF${linhas.join('\r\n')}`
}

// ---------------------------------------------------------------------------
// XLSX — montado sem biblioteca extra, no formato que o SheetJS lê
// ---------------------------------------------------------------------------

/**
 * Monta um .xlsx com uma aba por grupo.
 *
 * Por que escrever o XML à mão: o projeto já usa SheetJS para LER, e ela também
 * escreve — mas gerar 12 abas com estilos por ela sai sem formatação de número e sem
 * largura de coluna. Com o XML controlado aqui, o valor sai como número (soma no Excel)
 * e a data como TEXTO dd/mm/aaaa (o Excel não troca dia por mês, que foi um problema
 * real no arquivo do Phoenix).
 *
 * O arquivo é um ZIP com 4 partes obrigatórias. Nada além disso, nada faltando.
 */
export function xlsxDosGrupos(grupos: Grupo[], tituloArquivo: string): Blob {
  const abas = grupos.map((g) => ({ nome: nomeAba(g), grupo: g }))

  const zip = novoZip()

  // [Content_Types].xml
  zip.add(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${abas
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join(
        '',
      )}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  )

  // _rels/.rels
  zip.add(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )

  // xl/workbook.xml
  zip.add(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${abas
      .map((a, i) => `<sheet name="${escXml(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
  )

  // xl/_rels/workbook.xml.rels
  zip.add(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join(
        '',
      )}<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  )

  // xl/styles.xml — dois estilos: cabeçalho (negrito) e moeda (duas casas).
  zip.add(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  )

  // Uma planilha por grupo.
  abas.forEach((a, i) => {
    zip.add(`xl/worksheets/sheet${i + 1}.xml`, planilhaXml(a.grupo))
  })

  return zip.fechar(tituloArquivo)
}

/** Nome de aba: máximo 31 caracteres, sem : \ / ? * [ ] — regra do Excel. */
function nomeAba(g: Grupo): string {
  let n = g.rotulo
    .replace(/[:\\/?*[\]]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  if (n.length > 31) n = n.slice(0, 31)
  return n || 'Aba'
}

function escXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Letra da coluna para o endereço da célula (A, B, … AH). */
function letraColuna(i: number): string {
  let s = ''
  let n = i
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s
    n = Math.floor(n / 26) - 1
  }
  return s
}

// Larguras por coluna, na ordem do CABECALHO.
const LARGURAS = [11, 9, 14, 8, 34, 14, 14, 14, 62, 46, 12, 30]

function planilhaXml(g: Grupo): string {
  const linhas: string[] = []

  // Cabeçalho (estilo 1 = negrito)
  linhas.push(
    `<row r="1">${CABECALHO.map(
      (c, i) => `<c r="${letraColuna(i)}1" s="1" t="inlineStr"><is><t>${escXml(c)}</t></is></c>`,
    ).join('')}</row>`,
  )

  let r = 2
  for (const l of g.linhas) {
    const cels: string[] = []
    const addTexto = (i: number, v: string) => {
      if (v === '' || v === null || v === undefined) return
      cels.push(
        `<c r="${letraColuna(i)}${r}" t="inlineStr"><is><t>${escXml(String(v))}</t></is></c>`,
      )
    }
    const addNum = (i: number, v: number | null) => {
      if (v === null || !Number.isFinite(v)) return
      cels.push(`<c r="${letraColuna(i)}${r}" s="2"><v>${v.toFixed(2)}</v></c>`)
    }

    addTexto(0, l.data) // data como TEXTO: o Excel não troca dia por mês
    addTexto(1, l.empresa)
    addTexto(2, l.origem)
    if (l.conta !== null) addNum(3, l.conta)
    addTexto(4, l.contaDescricao)
    addNum(5, l.debito === null ? null : l.valor)
    addNum(6, l.credito === null ? null : l.valor)
    addNum(7, l.valor)
    addTexto(8, l.historico)
    addTexto(9, l.complemento)
    if (l.contrapartida !== null) addNum(10, l.contrapartida)
    addTexto(11, l.contrapartidaDescricao)

    linhas.push(`<row r="${r}">${cels.join('')}</row>`)
    r++
  }

  // Total no fim, em negrito.
  linhas.push(
    `<row r="${r}"><c r="E${r}" s="1" t="inlineStr"><is><t>TOTAL</t></is></c><c r="H${r}" s="2"><v>${g.total.toFixed(2)}</v></c></row>`,
  )

  const cols = LARGURAS.map(
    (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
  ).join('')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${linhas.join('')}</sheetData></worksheet>`
}

// ---------------------------------------------------------------------------
// ZIP mínimo — sem biblioteca, porque o único formato que precisamos é "guardar"
// ---------------------------------------------------------------------------

interface EntradaZip {
  nome: string
  dados: Uint8Array
  crc: number
}

class ZipSimples {
  private entradas: EntradaZip[] = []

  add(nome: string, conteudo: string): void {
    const dados = new TextEncoder().encode(conteudo)
    this.entradas.push({ nome, dados, crc: crc32(dados) })
  }

  fechar(mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'): Blob {
    const partes: BlobPart[] = []
    const central: Uint8Array[] = []
    let offset = 0

    for (const e of this.entradas) {
      const nomeBytes = new TextEncoder().encode(e.nome)
      // Cabeçalho local (30 bytes + nome)
      const local = new Uint8Array(30 + nomeBytes.length)
      const dv = new DataView(local.buffer)
      dv.setUint32(0, 0x04034b50, true) // assinatura
      dv.setUint16(4, 20, true) // versão
      dv.setUint16(6, 0x0800, true) // flags: UTF-8
      dv.setUint16(8, 0, true) // método: guardado
      dv.setUint16(10, 0, true) // hora
      dv.setUint16(12, 0, true) // data
      dv.setUint32(14, e.crc, true)
      dv.setUint32(18, e.dados.length, true) // comprimido
      dv.setUint32(22, e.dados.length, true) // original
      dv.setUint16(26, nomeBytes.length, true)
      dv.setUint16(28, 0, true)
      local.set(nomeBytes, 30)

      partes.push(local, e.dados)

      // Entrada da central
      const cen = new Uint8Array(46 + nomeBytes.length)
      const cv = new DataView(cen.buffer)
      cv.setUint32(0, 0x02014b50, true)
      cv.setUint16(4, 20, true) // versão que criou
      cv.setUint16(6, 20, true) // versão necessária
      cv.setUint16(8, 0x0800, true)
      cv.setUint16(10, 0, true)
      cv.setUint16(12, 0, true)
      cv.setUint16(14, 0, true)
      cv.setUint32(16, e.crc, true)
      cv.setUint32(20, e.dados.length, true)
      cv.setUint32(24, e.dados.length, true)
      cv.setUint16(28, nomeBytes.length, true)
      cv.setUint16(30, 0, true)
      cv.setUint16(32, 0, true)
      cv.setUint16(34, 0, true)
      cv.setUint16(36, 0, true)
      cv.setUint32(38, 0, true)
      cv.setUint32(42, offset, true)
      cen.set(nomeBytes, 46)
      central.push(cen)

      offset += local.length + e.dados.length
    }

    // Fim da central
    const tamanhoCentral = central.reduce((a, c) => a + c.length, 0)
    const fim = new Uint8Array(22)
    const fv = new DataView(fim.buffer)
    fv.setUint32(0, 0x06054b50, true)
    fv.setUint16(8, this.entradas.length, true)
    fv.setUint16(10, this.entradas.length, true)
    fv.setUint32(12, tamanhoCentral, true)
    fv.setUint32(16, offset, true)

    return new Blob([...partes, ...central, fim], { type: mime })
  }
}

function novoZip(): ZipSimples {
  return new ZipSimples()
}

/** CRC-32 do ZIP. Sem ele o Excel recusa o arquivo. */
function crc32(dados: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < dados.length; i++) {
    crc ^= dados[i]
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

// ---------------------------------------------------------------------------
// RESUMO PARA A TELA
// ---------------------------------------------------------------------------

export interface ResumoExportacao {
  grupos: number
  lancamentos: number
  valor: number
  maior: { rotulo: string; lancamentos: number; valor: number } | null
}

export function resumir(grupos: Grupo[]): ResumoExportacao {
  const lancamentos = grupos.reduce((a, g) => a + g.lancamentos, 0)
  const valor = grupos.reduce((a, g) => a + g.total, 0)
  // BUG CORRIGIDO: eu ordenava por `b.valor`, mas o campo do Grupo é `total`. O
  // comparador recebia `undefined`, virava NaN, o sort não mexia em nada e a tela
  // anunciava o PRIMEIRO grupo como se fosse o maior — aparecia "maior grupo: 1 -
  // CAIXA ADM (R$ 852,01)" com o BANCO COOPERATIVA ao lado valendo R$ 177 milhões.
  const maior = [...grupos].sort((a, b) => b.total - a.total)[0] ?? null
  return {
    grupos: grupos.length,
    lancamentos,
    valor,
    maior: maior
      ? { rotulo: maior.rotulo, lancamentos: maior.lancamentos, valor: maior.total }
      : null,
  }
}
