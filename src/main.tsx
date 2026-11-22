/* Main entry point for the application - renders the root React component */
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './main.css'
import './cabecalho-relatorio.css'
import { aplicarModoInicial } from './lib/skins'

// SKIN ANTES DA PRIMEIRA PINTURA.
// Aplicar a skin aqui (e não dentro de um componente) evita o "pisca": o navegador
// já pinta a primeira tela com a cor certa, sem mostrar a padrão e trocar depois.
// Também fixa data-modo='claro' — todas as skins são claras.
aplicarModoInicial()

// @skip-protected: Do not remove. Required for React rendering.
createRoot(document.getElementById('root')!).render(<App />)
