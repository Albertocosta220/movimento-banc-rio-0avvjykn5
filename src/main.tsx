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

// ============================================================================
// MODO CLARO — a chave que estava FALTANDO
// ============================================================================
//
// O main.css tem um bloco inteiro escrito para consertar o contraste no claro:
//
//     html[data-modo='claro'] .tema-orbe .tabela-sistema tfoot td { color: #0f172a }
//     html[data-modo='claro'] .tema-orbe .tabela-sistema td        { color: #1e293b }
//     html[data-modo='claro'] .tema-orbe input                     { background:#fff }
//
// Só que NINGUÉM nunca aplicou `data-modo="claro"` no <html>. O bloco existia, estava
// correto e não valia nada — porque um seletor de atributo só casa quando o atributo
// está lá.
//
// Enquanto isso, o bloco ESCURO do `.tema-orbe` valia sempre:
//     .tema-orbe .tabela-sistema tfoot td { color: #eef1f5 !important }
//     .tema-orbe .tabela-sistema td       { color: #c3c9d3 }
//
// #eef1f5 sobre fundo branco é contraste 1,13:1 — o texto existe e não se lê. Era
// exatamente a linha TOTAL da tabela que o Alberto via apagada.
//
// Aplicar o atributo aqui liga o bloco claro de uma vez, para TODAS as telas, e por
// especificidade ele vence o bloco escuro. É a correção de raiz, não um remendo.
document.documentElement.setAttribute('data-modo', 'claro')

// @skip-protected: Do not remove. Required for React rendering.
createRoot(document.getElementById('root')!).render(<App />)

// Ajustes pós-render (alinhamento de valores, estilo de botões).
// Chamado aqui e novamente a cada troca de tela, porque o React reescreve os nós e
// levaria embora as classes que o gerenciador adiciona.
SystemThemeManager.init('slate')
