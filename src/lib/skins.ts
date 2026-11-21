// SKINS DO SISTEMA — opções CLARAS, limpas e de leitura fácil.
//
// PEDIDO
//   "pesquisar skins modernos na internet, skins que não tenham mudanças como cor
//    escura, onde as fontes se confundem demais; ser com skins de visualização clara,
//    pura, e de fácil visualização, sem muita interferência de cores chamativas
//    demais."
//
// O QUE A PESQUISA DIZ (e eu segui)
//   • Fundo neutro cobre 70 a 80% da interface; a cor de destaque aparece só no que é
//     ação (botão principal, item ativo do menu, link, barra de gráfico).
//   • A base neutra certa é deslocada para o frio (slate/zinc), não para o marrom.
//   • Contraste mínimo 4,5:1 para texto pequeno — é o que faz a fonte não se confundir.
//   • Uma única cor de marca; as cores de status (verde/âmbar/vermelho) nunca fazem o
//     papel da cor de destaque.
//   FONTE: "How to Choose a Color Palette for a SaaS Dashboard" (FreeColorPalettes,
//   15/01/2025) e "Best Admin Dashboard Color Schemes" (AdminLTE), consultados hoje.
//
// ENTÃO: nenhuma skin escura. Todas claras, com a diferença no tom do branco e no
// acento. A estrutura das telas não muda — só as variáveis de cor.
//
// Onde fica cada coisa:
//   skins.ts      → a lista e a escolha gravada
//   main.css      → o bloco html[data-modo='claro'], que é o que pinta de verdade
//   SeletorSkin   → o botão no rodapé do menu

export interface Skin {
  id: string
  nome: string
  // As duas cores da amostra: o fundo e o acento.
  amostra: [string, string]
  // Texto curto do clima da skin.
  descricao: string
}

export const SKINS: Skin[] = [
  {
    id: 'papel',
    nome: 'Papel',
    amostra: ['#ffffff', '#0f172a'],
    descricao: 'Branco puro com texto quase preto — máximo contraste',
  },
  {
    id: 'nevoa',
    nome: 'Névoa',
    amostra: ['#f8fafc', '#2563eb'],
    descricao: 'Cinza-azulado suave com azul de ação',
  },
  {
    id: 'azul',
    nome: 'Azul',
    amostra: ['#f3f7fd', '#1d4ed8'],
    descricao: 'Fundo levemente azulado, azul mais firme nos destaques',
  },
  {
    id: 'areia',
    nome: 'Areia',
    amostra: ['#faf7f2', '#b45309'],
    descricao: 'Branco quente de papel com âmbar discreto',
  },
  {
    id: 'verde',
    nome: 'Verde',
    amostra: ['#f5faf7', '#047857'],
    descricao: 'Fundo esverdeado muito claro com verde sóbrio',
  },
  {
    id: 'grafite',
    nome: 'Grafite',
    amostra: ['#f4f4f5', '#27272a'],
    descricao: 'Cinza neutro, sem cor de marca — o mais discreto',
  },
  {
    id: 'tecno',
    nome: 'Tecno',
    amostra: ['#f7fafc', '#0891b2'],
    descricao: 'Malha técnica de fundo e acento ciano — profundidade 4D discreta',
  },
]

const CHAVE = 'movimento-skin'

export function lerSkin(): string {
  try {
    const s = localStorage.getItem(CHAVE)
    return s && SKINS.some((k) => k.id === s) ? s : 'nevoa'
  } catch {
    return 'nevoa'
  }
}

// Aplica a skin no documento.
//
// data-modo='claro' é o que faz o CSS trocar a paleta inteira: todas as skins são
// claras agora, então o atributo é constante — mas fica explícito porque a estrutura
// está pronta caso um dia se queira uma escura de novo.
export function aplicarSkin(id: string): void {
  const valida = SKINS.some((k) => k.id === id) ? id : 'nevoa'
  const raiz = document.documentElement
  raiz.setAttribute('data-skin', valida)
  raiz.setAttribute('data-modo', 'claro')
  try {
    localStorage.setItem(CHAVE, valida)
  } catch {
    /* ignora */
  }
  window.dispatchEvent(new CustomEvent('skin-mudou', { detail: valida }))
}

// Aplica o modo sem gravar — usado na abertura, antes da primeira pintura.
export function aplicarModoInicial(): string {
  const id = lerSkin()
  const raiz = document.documentElement
  raiz.setAttribute('data-skin', id)
  raiz.setAttribute('data-modo', 'claro')
  return id
}

export function skinAtual(): Skin {
  const id = document.documentElement.getAttribute('data-skin') ?? lerSkin()
  return SKINS.find((k) => k.id === id) ?? SKINS[0]
}
