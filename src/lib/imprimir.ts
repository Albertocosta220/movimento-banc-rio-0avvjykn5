// IMPRESSÃO / PDF DOS RELATÓRIOS
//
// Pedido do Alberto: "montar relatório em PDF para todos os relatórios — Razão,
// Balancete, DRE — com opção Vertical ou Horizontal, impressão limpa sem tarjas,
// cores fortes, apenas relatório texto padrão."
//
// COMO FUNCIONA
//   • A impressão usa o próprio navegador (Ctrl+P → Salvar como PDF). É o caminho que
//     dá texto vetorial, selecionável e pesquisável, e não uma imagem do relatório.
//   • A ORIENTAÇÃO é aplicada injetando uma regra @page antes de imprimir:
//       retrato  → @page { size: A4 portrait }
//       paisagem → @page { size: A4 landscape }
//     O balancete e o razão têm muitas colunas, então a paisagem é o padrão deles.
//   • O NOME DO ARQUIVO sai do título: o navegador usa document.title como nome
//     sugerido do PDF. Trocamos o título só durante a impressão e restauramos depois.
//   • O visual limpo (fundo branco, texto preto, sem tarjas, sem sombras, sem cor)
//     está no CSS, em @media print — assim vale para TODAS as telas de relatório sem
//     precisar mexer em cada uma.
//
// O que NÃO é feito aqui: não geramos o PDF no servidor nem no navegador por
// biblioteca. Imprimir pelo navegador é mais fiel ao que está na tela, mantém o texto
// selecionável e não depende de fonte embutida.

export type Orientacao = 'retrato' | 'paisagem'

const ID_ESTILO = 'estilo-impressao-relatorio'

// Escolha guardada entre sessões: quem imprime o razão em paisagem não quer
// reescolher a cada vez.
const CHAVE_ORIENTACAO = 'movimento-impressao-orientacao'

export function lerOrientacao(): Orientacao {
  try {
    return localStorage.getItem(CHAVE_ORIENTACAO) === 'retrato' ? 'retrato' : 'paisagem'
  } catch {
    return 'paisagem'
  }
}

export function gravarOrientacao(o: Orientacao): void {
  try {
    localStorage.setItem(CHAVE_ORIENTACAO, o)
  } catch {
    /* ignora */
  }
}

// Injeta (ou atualiza) a regra @page com a orientação escolhida.
function aplicarPagina(orientacao: Orientacao): void {
  let el = document.getElementById(ID_ESTILO) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = ID_ESTILO
    document.head.appendChild(el)
  }
  const tamanho = orientacao === 'paisagem' ? 'A4 landscape' : 'A4 portrait'
  el.textContent = `@page { size: ${tamanho}; margin: 10mm 8mm; }`
}

// Nome do arquivo: o navegador usa document.title ao salvar em PDF.
function tituloComData(titulo: string): string {
  const d = new Date()
  const data = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
  return `${titulo} ${data}`
}

// Imprime a tela atual como relatório.
export function imprimirRelatorio(titulo: string, orientacao?: Orientacao): void {
  const o = orientacao ?? lerOrientacao()
  gravarOrientacao(o)
  aplicarPagina(o)

  const tituloOriginal = document.title
  document.title = tituloComData(titulo)

  // Marca o documento: o CSS de impressão usa esta classe para saber que é
  // impressão de relatório (e não uma impressão qualquer).
  document.documentElement.classList.add('imprimindo-relatorio')

  const restaurar = () => {
    document.title = tituloOriginal
    document.documentElement.classList.remove('imprimindo-relatorio')
    window.removeEventListener('afterprint', restaurar)
  }
  window.addEventListener('afterprint', restaurar)

  // Um quadro de espera para o navegador aplicar o @page e o CSS antes de abrir.
  window.setTimeout(() => {
    window.print()
    // Se o navegador não disparar afterprint (acontece em alguns casos), restaura
    // pelo tempo: não deixa o título do sistema alterado.
    window.setTimeout(restaurar, 1500)
  }, 60)
}
