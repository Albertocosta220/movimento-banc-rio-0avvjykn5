// IMPRESSÃO / PDF DOS RELATÓRIOS — ORIENTAÇÃO REAL
//
// Pedido do Alberto: "montar relatório em PDF para todos os relatórios — Razão,
// Balancete, DRE — com opção Vertical ou Horizontal, impressão limpa sem tarjas,
// cores fortes, apenas relatório texto padrão." Depois: "a impressão tem que sair na
// horizontal e compactar, porque não está cabendo nem metade da página". E então:
// "o ajuste da tela na visualização horizontal e vertical também não está funcionando
// — corrigir e testar antes".
//
// POR QUE O BOTÃO NÃO FUNCIONAVA
// Havia uma regra `@page { size: A4 landscape }` fixa no main.css. Ela vencia a regra
// injetada em tempo de execução, então Vertical e Horizontal davam no mesmo. A regra
// fixa foi removida do CSS: agora `@page` existe SÓ aqui, e é reescrita a cada troca.
//
// COMO FUNCIONA AGORA
//   1. a orientação escolhida é aplicada IMEDIATAMENTE (não só ao clicar em PDF):
//      assim um Ctrl+P direto do navegador também sai no formato certo;
//   2. a regra @page é reescrita com o mesmo elemento <style>, sem acumular lixo;
//   3. o valor fica gravado e vale para todas as telas de relatório.

export type Orientacao = 'retrato' | 'paisagem'

const ID_ESTILO = 'estilo-impressao-relatorio'
const CHAVE_ORIENTACAO = 'movimento-impressao-orientacao'

// Assinantes: a tela avisa quando a orientação muda, para os botões refletirem.
type Ouvinte = (o: Orientacao) => void
const ouvintes = new Set<Ouvinte>()

// O padrão é HORIZONTAL: é o formato dos relatórios contábeis, com muitas colunas.
export function lerOrientacao(): Orientacao {
  try {
    return localStorage.getItem(CHAVE_ORIENTACAO) === 'retrato' ? 'retrato' : 'paisagem'
  } catch {
    return 'paisagem'
  }
}

function avisar(o: Orientacao): void {
  for (const f of ouvintes) f(o)
}

export function gravarOrientacao(o: Orientacao): void {
  try {
    localStorage.setItem(CHAVE_ORIENTACAO, o)
  } catch {
    /* ignora */
  }
  avisar(o)
}

// Observa a mudança de orientação. Devolve a função para cancelar.
export function observarOrientacao(f: Ouvinte): () => void {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}

// Escreve (ou reescreve) a regra @page. Chamado ao trocar a orientação e antes de
// imprimir — nunca acumula regras, sempre substitui o conteúdo do mesmo <style>.
export function aplicarPagina(orientacao: Orientacao): void {
  let el = document.getElementById(ID_ESTILO) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = ID_ESTILO
    // Vai no fim do head para vencer qualquer regra de folha de estilo do bundle.
    document.head.appendChild(el)
  }
  const size = orientacao === 'paisagem' ? 'A4 landscape' : 'A4 portrait'
  // Margem mínima: cada milímetro economizado é uma coluna a mais no papel.
  // As duas formas abaixo são necessárias: `size` cobre o tamanho, e as margens
  // separadas evitam que o navegador aplique a margem padrão de 1 polegada.
  el.textContent =
    `@page { size: ${size}; margin: 5mm 5mm 5mm 5mm; }` +
    `@media print { html, body { margin: 0 !important; padding: 0 !important; } }`
}

// Fixa a orientação escolhida no documento atual (na abertura da tela).
export function sincronizarOrientacao(): Orientacao {
  const o = lerOrientacao()
  aplicarPagina(o)
  return o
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
  // Reaplica ANTES de imprimir: é isso que garante que a folha saia na orientação
  // escolhida, mesmo que outra tela tenha mexido no estilo.
  aplicarPagina(o)

  const tituloOriginal = document.title
  document.title = tituloComData(titulo)
  document.documentElement.classList.add('imprimindo-relatorio')

  // ESCONDE SELOS FLUTUANTES (o "Criado com o Skip").
  //
  // O skip.js injeta um selo fixo no canto. No papel ele caía por cima da tabela e
  // tapava valores. O CSS já cobre os seletores conhecidos, mas o script pode mudar
  // a marcação entre versões — então aqui a proteção é por POSIÇÃO: qualquer elemento
  // fixo/sticky que esteja fora do nosso conteúdo recebe display:none durante a
  // impressão, e é restaurado no style original ao terminar.
  const escondidos: Array<{ el: HTMLElement; display: string }> = []
  const conteudo = document.querySelector('main') ?? document.body

  const varrer = (raiz: Element) => {
    for (const el of Array.from(raiz.querySelectorAll<HTMLElement>('*'))) {
      if (!(el instanceof HTMLElement)) continue
      if (conteudo.contains(el)) continue
      const cs = window.getComputedStyle(el)
      const flutuante = cs.position === 'fixed' || cs.position === 'sticky'
      if (!flutuante) continue
      // Só o que aparece na tela: selo oculto não precisa ser mexido.
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      escondidos.push({ el, display: el.style.display })
      el.style.setProperty('display', 'none', 'important')
    }
  }

  varrer(document.body)

  let restaurado = false
  const restaurar = () => {
    if (restaurado) return
    restaurado = true
    for (const { el, display } of escondidos) el.style.display = display
    escondidos.length = 0
    document.title = tituloOriginal
    document.documentElement.classList.remove('imprimindo-relatorio')
    window.removeEventListener('afterprint', restaurar)
  }
  window.addEventListener('afterprint', restaurar)

  // Espera dois quadros: o primeiro aplica o @page, o segundo garante que o layout
  // de impressão já foi recalculado. Sem isso o Chrome às vezes usa a regra antiga.
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      window.print()
      window.setTimeout(restaurar, 2000)
    })
  })
}
