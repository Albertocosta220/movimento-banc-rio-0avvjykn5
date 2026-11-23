/* Main entry point for the application - renders the root React component */
import { createRoot } from 'react-dom/client'
import App from './App.tsx'

// ORDEM DE CARREGAMENTO IMPORTA.
// main.css primeiro (estrutura e impressão), depois os três temas. Como cada tema é
// escopado em html[data-tema='...'] e vem depois, ele vence as regras antigas sem eu
// precisar apagar uma por uma.
import './main.css'
import './cabecalho-relatorio.css'
import './styles/theme-modern-slate.css'
import './styles/theme-nordic-daylight.css'
import './styles/theme-midnight-comfort.css'

// DENSIDADE POR ÚLTIMO: é a camada que aperta espaçamento, e precisa vencer os temas.
// As regras de espaçamento usam !important, então a ordem aqui só garante prioridade
// em caso de empate.
import './densidade.css'
import './menu-lateral.css'

// PALETA PRIMÁRIA — POR ÚLTIMO, e tem de ser por último.
// Ela corrige contraste de FONTE (fundo branco com texto cinza-claro, que sumia na
// tela). Vem depois dos temas e da densidade porque usa !important e precisa vencer as
// duas camadas. Só pinta TEXTO: não repinta fundo nenhum, então não quebra layout.
import './paleta.css'

import { aplicarTemaInicial, SystemThemeManager } from './lib/themeManager'

// TEMA ANTES DA PRIMEIRA PINTURA.
// Aplicar o atributo aqui (e não dentro de um componente) evita o "pisca": o navegador
// já pinta a primeira tela com o tema certo.
aplicarTemaInicial()

// NÃO ATIVAR `data-modo` AQUI — tentativa revertida.
//
// Eu tentei ligar o bloco `html[data-modo='claro']` do main.css de uma vez, achando que
// consertaria o contraste. Deu o contrário: aquele bloco reescreve fundo de cartão,
// borda, tabela e formulário em massa, e o resultado foi a tela INTEIRA branca com
// textos apagados — pior do que antes. Ligar 400 regras de uma vez, sem medir cada
// uma, foi erro meu.
//
// A correção passou a ser pontual: um arquivo só (src/fontes.css), apontando os
// elementos que de fato estão ilegíveis, medidos no DOM. Ver esse arquivo.

// @skip-protected: Do not remove. Required for React rendering.
createRoot(document.getElementById('root')!).render(<App />)

// Ajustes pós-render (alinhamento de valores, estilo de botões).
// Chamado aqui e novamente a cada troca de tela, porque o React reescreve os nós e
// levaria embora as classes que o gerenciador adiciona.
SystemThemeManager.init('slate')
