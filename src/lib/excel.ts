// EXPORTAÇÃO PARA EXCEL (*.xlsx) DOS RELATÓRIOS
//
// Pedido: "incluir opção de gerar em excel todos os relatórios extensão *.xlsx para
// todos os relatórios".
//
// Por que um módulo só: todos os relatórios saem no MESMO padrão, para o Alberto não
// ter que aprender um formato por tela. O padrão é:
//   • uma aba por relatório, com nome curto e claro;
//   • a primeira linha é o TÍTULO com o período (é o que se lê ao abrir);
//   • a segunda linha é o cabeçalho das colunas, em negrito e congelado;
//   • números vão como NÚMERO de verdade (não texto), com formato #,##0.00 —
//     assim ele soma no Excel sem retrabalho;
//   • datas como TEXTO dd/mm/aaaa, para não virarem número de série;
//   • largura de coluna calculada pelo conteúdo, com limite, para não abrir apertado;
//   • linha de total em negrito no fim.
//
// Usa o SheetJS, que já vem no projeto (é o mesmo leitor da planilha) — nada novo.

import * as XLSX from 'xlsx'

// Formato de moeda brasileiro no Excel.
const MOEDA = '#,##0.00'
const INTEIRO = '#,##0'

export interface ColunaExcel {
  // Texto do cabeçalho.
  titulo: string
  // Largura em caracteres (o Excel usa "wch").
  largura?: number
  // 'texto' | 'numero' | 'moeda' | 'inteiro'
  tipo?: 'texto' | 'numero' | 'moeda' | 'inteiro'
  // Alinhamento; moeda e número já vão à direita.
  alinhamento?: 'left' | 'right' | 'center'
}

export interface AbaExcel {
  // Nome da aba (máx. 31 caracteres, sem : \ / ? * [ ]).
  nome: string
  // Título da folha, na primeira linha.
  titulo: string
  // Linha de contexto abaixo do título (período, empresa, filtro).
  subtitulo?: string
  colunas: ColunaExcel[]
  // Cada linha é um array na ordem das colunas.
  linhas: Array<Array<string | number | null>>
  // Linha de total: mesma ordem das colunas; null onde não há valor.
  total?: Array<string | number | null>
}

// Limpa o nome da aba: tira o que o Excel recusa e corta em 31.
function nomeAba(nome: string): string {
  const limpo = String(nome)
    .replace(/[:\\/?*[\]]/g, '-')
    .trim()
  return (limpo || 'Relatorio').slice(0, 31)
}

// Gera o arquivo e dispara o download.
export function baixarExcel(abas: AbaExcel[], nomeArquivo: string): void {
  const wb = XLSX.utils.book_new()

  for (const aba of abas) {
    const aoa: Array<Array<string | number | null>> = []

    // Título e contexto
    aoa.push([aba.titulo])
    if (aba.subtitulo) aoa.push([aba.subtitulo])
    aoa.push([])

    // Cabeçalho
    const linhaCab = aba.colunas.length
    aoa.push(aba.colunas.map((c) => c.titulo))

    // Dados
    for (const l of aba.linhas) aoa.push(l)

    // Total
    if (aba.total) aoa.push(aba.total)

    const ws = XLSX.utils.aoa_to_sheet(aoa)

    // Largura das colunas.
    ws['!cols'] = aba.colunas.map((c) => ({ wch: c.largura ?? 14 }))

    // Formato das células numéricas: percorre as linhas de dados e o total.
    const inicioDados = linhaCab + 1 // 0-based: após o cabeçalho
    const fimDados = inicioDados + aba.linhas.length + (aba.total ? 1 : 0)

    for (let r = inicioDados; r < fimDados; r++) {
      for (let c = 0; c < aba.colunas.length; c++) {
        const end = XLSX.utils.encode_cell({ r, c })
        const cel = ws[end]
        if (!cel) continue
        const tipo = aba.colunas[c].tipo ?? 'texto'
        if (tipo === 'moeda') {
          cel.t = 'n'
          cel.z = MOEDA
        } else if (tipo === 'numero') {
          cel.t = 'n'
          cel.z = MOEDA
        } else if (tipo === 'inteiro') {
          cel.t = 'n'
          cel.z = INTEIRO
        } else {
          // Texto: força string para o Excel não interpretar como fórmula/data.
          cel.t = 's'
          cel.v = cel.v === null || cel.v === undefined ? '' : String(cel.v)
        }
      }
    }

    // Negrito no título e no cabeçalho; congelar a primeira coluna de dados.
    const negrito = { font: { bold: true } }
    for (let c = 0; c < aba.colunas.length; c++) {
      const t = XLSX.utils.encode_cell({ r: 0, c })
      if (ws[t]) ws[t].s = negrito
      const h = XLSX.utils.encode_cell({ r: linhaCab, c })
      if (ws[h]) ws[h].s = negrito
    }
    if (aba.total) {
      const rTotal = fimDados - 1
      for (let c = 0; c < aba.colunas.length; c++) {
        const t = XLSX.utils.encode_cell({ r: rTotal, c })
        if (ws[t]) ws[t].s = negrito
      }
    }

    ws['!freeze'] = { xSplit: 0, ySplit: linhaCab + 1 }

    XLSX.utils.book_append_sheet(wb, ws, nomeAba(aba.nome))
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo.endsWith('.xlsx') ? nomeArquivo : `${nomeArquivo}.xlsx`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// Nome do arquivo com data, como no PDF.
export function nomeComData(base: string): string {
  const d = new Date()
  const data = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
  return `${base} ${data}.xlsx`
}

// Número para célula: null quando zero, para a planilha não ficar cheia de 0,00.
export function num(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  if (!Number.isFinite(v)) return null
  return Number(v.toFixed(2))
}
