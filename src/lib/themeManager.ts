// GERENCIADOR DE TEMAS — equivalente ao theme-manager.js pedido
//
// PEDIDO ORIGINAL
//   "Salve os 3 arquivos CSS na pasta de estilos do projeto e conecte o
//    theme-manager.js no HTML principal, iniciando com Modern Slate
//    (SystemThemeManager.init("slate"))"
//
// POR QUE ELE VIVE AQUI (e não em um .js solto no index.html)
//   O sistema é React com Vite. Um script solto no index.html roda em
//   DOMContentLoaded e depois NUNCA MAIS: quando o React troca de tela, re-renderiza a
//   tabela ou abre o Razão, os ajustes que o script aplicou (alinhamento de valor,
//   classe de botão) somem, porque o React reescreve aqueles nós.
//   Aqui as três funções continuam existindo com o MESMO NOME e o MESMO efeito, mas
//   são chamadas também depois de cada render — por isso o resultado permanece.
//
// O CONTRATO É O MESMO DA VERSÃO ENVIADA
//   SystemThemeManager.init("slate")     → carrega o tema e aplica os ajustes
//   SystemThemeManager.themes            → slate | nordic | midnight
//   SystemThemeManager.loadTheme(chave)  → troca o tema ativo
//   SystemThemeManager.formatTables()    → alinha valores à direita
//   SystemThemeManager.classifyButtons() → btn-primary / btn-secondary
//
// COMO O TEMA É APLICADO
//   Os três CSS estão em src/styles/ e são carregados sempre (uma vez), cada um
//   escopado em html[data-tema='...']. Trocar de tema é trocar UM ATRIBUTO no <html>:
//   instantâneo, sem recarregar e sem baixar outro arquivo. O index.html não precisa
//   de <link> porque o Vite injeta os CSS do bundle.

export type ChaveTema = 'slate' | 'nordic' | 'midnight'

export interface DefinicaoTema {
  nome: string
  arquivo: string
  // Descrição curta, para o seletor na tela.
  descricao: string
  // Amostra: fundo e acento, para o cartão do seletor.
  amostra: [string, string]
  // Cor do texto da amostra do menu (para o cartão não ficar ilegível).
  menuEscuro: boolean
}

const CHAVE_STORAGE = 'app-theme'

export const TEMAS: Record<ChaveTema, DefinicaoTema> = {
  slate: {
    nome: 'Modern Slate',
    arquivo: 'theme-modern-slate.css',
    descricao: 'Menu escuro + fundo suave, para uso prolongado',
    amostra: ['#0F172A', '#2563EB'],
    menuEscuro: true,
  },
  nordic: {
    nome: 'Nordic Daylight',
    arquivo: 'theme-nordic-daylight.css',
    descricao: 'Claro minimalista e arejado, destaque em verde petróleo',
    amostra: ['#F3F4F6', '#0D9488'],
    menuEscuro: false,
  },
  midnight: {
    nome: 'Midnight Comfort',
    arquivo: 'theme-midnight-comfort.css',
    descricao: 'Grafite suave, sem preto absoluto — ambiente com pouca luz',
    amostra: ['#1E293B', '#38BDF8'],
    menuEscuro: true,
  },
}

export function lerTema(): ChaveTema {
  try {
    const salvo = localStorage.getItem(CHAVE_STORAGE)
    if (salvo === 'slate' || salvo === 'nordic' || salvo === 'midnight') return salvo
  } catch {
    /* ignora */
  }
  return 'slate'
}

// Aplica o tema no <html> sem gravar (usado na abertura, antes da primeira pintura).
function aplicarAtributo(chave: ChaveTema): void {
  document.documentElement.setAttribute('data-tema', chave)
}

// Ações principais que recebem o estilo de botão cheio.
const ACOES_PRIMARIAS = [
  'importar',
  'aplicar',
  'salvar',
  'fazer backup',
  'aceitar',
  'confirmar',
  'abrir o razão',
  'abrir o razao',
  'gravar',
]

// Expressão de valor monetário no padrão brasileiro: 1.234,56 ou R$ 1.234,56
const VALOR_BR = /^(R\$\s*)?-?\d{1,3}(\.\d{3})*(,\d{2})?$/

/**
 * Gerenciador de temas e formatação de tabelas compactas.
 * Mesmo nome e mesma API do arquivo enviado pelo Alberto.
 */
export const SystemThemeManager = {
  temas: TEMAS,
  // Compatibilidade com o nome usado no arquivo original.
  themes: {
    slate: 'theme-modern-slate.css',
    nordic: 'theme-nordic-daylight.css',
    midnight: 'theme-midnight-comfort.css',
  } as Record<string, string>,

  temaAtual(): ChaveTema {
    return (document.documentElement.getAttribute('data-tema') as ChaveTema) ?? lerTema()
  },

  init(themeKey: ChaveTema = 'slate') {
    this.loadTheme(themeKey)
    this.formatTables()
    this.classifyButtons()
  },

  // Troca o tema. Como os três CSS estão sempre carregados e escopados, aqui é só
  // trocar o atributo — o "dynamic-theme-css" do arquivo original não é necessário.
  loadTheme(themeKey: ChaveTema) {
    const chave: ChaveTema = TEMAS[themeKey] ? themeKey : 'slate'
    aplicarAtributo(chave)
    try {
      localStorage.setItem(CHAVE_STORAGE, chave)
    } catch {
      /* ignora */
    }
    // Avisa os componentes (o seletor na tela) que o tema mudou.
    window.dispatchEvent(new CustomEvent('tema-mudou', { detail: chave }))
  },

  /**
   * Alinhamento financeiro: todo valor monetário à direita e em peso médio.
   *
   * Feito por classe (`.valor`) e não por style inline, porque o React re-renderiza a
   * tabela e apagaria o style. O CSS dos três temas cuida da aparência.
   */
  formatTables() {
    if (typeof document === 'undefined') return
    document.querySelectorAll('table').forEach((table) => {
      table.querySelectorAll<HTMLTableCellElement>('td').forEach((td) => {
        if (td.classList.contains('valor')) return
        const txt = (td.textContent ?? '').trim()
        if (!txt) return
        // Só marca se o conteúdo FOR um valor (evita alinhar texto que contém número).
        if (txt.startsWith('R$') || VALOR_BR.test(txt)) {
          td.classList.add('valor')
        }
      })
    })
  },

  /**
   * Classifica botões em principal/secundário pelo rótulo.
   *
   * Cuidados que o arquivo original não tinha e que aqui são necessários:
   *   • não mexe em botão de menu (já tem .menu-item);
   *   • não mexe em botão sem texto (os de ícone, como fechar e setas);
   *   • não mexe em botão dentro de tabela (os de escolha "Sistema/Planilha").
   */
  classifyButtons() {
    if (typeof document === 'undefined') return
    document.querySelectorAll('button').forEach((btn) => {
      if (btn.classList.contains('menu-item')) return
      if (btn.classList.contains('btn-primary') || btn.classList.contains('btn-secondary')) return
      if (btn.closest('table')) return
      const label = (btn.textContent ?? '').toLowerCase().trim()
      if (label.length === 0) return
      const primario = ACOES_PRIMARIAS.some((w) => label.includes(w))
      btn.classList.add(primario ? 'btn-primary' : 'btn-secondary')
    })
  },

  // Chamado depois de cada render de tela: reaplica os ajustes que o React apagou.
  reaplicar() {
    this.formatTables()
    this.classifyButtons()
  },
}

// Deixa disponível no console, como no arquivo original (`window.SystemThemeManager`),
// para o caso de ele querer trocar o tema digitando no console.
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).SystemThemeManager = SystemThemeManager
}

// Aplicação antes da primeira pintura: sem isto o navegador desenha o tema padrão e
// troca em seguida, o que pisca na tela.
export function aplicarTemaInicial(): ChaveTema {
  const chave = lerTema()
  aplicarAtributo(chave)
  return chave
}
