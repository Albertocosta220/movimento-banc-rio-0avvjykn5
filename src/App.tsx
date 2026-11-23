import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import Erro from './components/Erro'
import Index from './pages/Index'
import Pendentes from './pages/Pendentes'
import Lancamentos from './pages/Lancamentos'
import Historico from './pages/Historico'
import Revisao from './pages/Revisao'
import TabelaPendentes from './pages/TabelaPendentes'
import LancamentoUnico from './pages/LancamentoUnico'
import Exportar from './pages/Exportar'
import ExportarRecortes from './pages/ExportarRecortes'
import ExportarPhoenix from './pages/ExportarPhoenix'
import Dashboard from './pages/Dashboard'
import BalanceteDre from './pages/BalanceteDre'
import Razao from './pages/Razao'
import EscritaFiscal from './pages/EscritaFiscal'
import BalancoPatrimonial from './pages/BalancoPatrimonial'
import SaldoInicial from './pages/SaldoInicial'
import OrigemMovimentacao from './pages/OrigemMovimentacao'
import PlanoContas from './pages/PlanoContas'
import Alteracoes from './pages/Alteracoes'
import Ajustes from './pages/Ajustes'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import Layout from './components/Layout'
import Portao from './components/Portao'

// ONLY IMPORT AND RENDER WORKING PAGES, NEVER ADD PLACEHOLDER COMPONENTS OR PAGES IN THIS FILE
// AVOID REMOVING ANY CONTEXT PROVIDERS FROM THIS FILE (e.g. TooltipProvider, Toaster, Sonner)

const App = () => (
  <BrowserRouter>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <Erro>
        <Routes>
          {/* LOGIN fica FORA do portão e do Layout: precisa abrir sem sessão. */}
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <Portao>
                <Layout />
              </Portao>
            }
          >
            {/* A RAIZ NÃO É MAIS A TELA DE IMPORTAR.
                Pedido do Alberto (23/11): "peça sempre o login e direto movimento,
                pule esta tela... se precisar importar nós clicamos em importar".
                Então "/" leva ao Dashboard, e a tela de importar vive em /importar — é o
                menu que leva até ela, quando ele quiser. */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/importar" element={<Index />} />
            <Route path="/pendentes" element={<TabelaPendentes />} />
            <Route path="/cartoes" element={<Pendentes />} />
            <Route path="/lancamentos" element={<Lancamentos />} />
            <Route path="/lancamento" element={<LancamentoUnico />} />
            <Route path="/exportar" element={<Exportar />} />
            <Route path="/exportar-recortes" element={<ExportarRecortes />} />
            <Route path="/contmatic" element={<ExportarPhoenix />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/balancete" element={<BalanceteDre />} />
            <Route path="/balanco" element={<BalancoPatrimonial />} />
            <Route path="/saldo-inicial" element={<SaldoInicial />} />
            <Route path="/origem-movimentacao" element={<OrigemMovimentacao />} />
            <Route path="/plano-contas" element={<PlanoContas />} />
            <Route path="/alteracoes" element={<Alteracoes />} />
            <Route path="/ajustes" element={<Ajustes />} />
            <Route path="/dre" element={<BalanceteDre />} />
            <Route path="/razao" element={<Razao />} />
            <Route path="/escrita-fiscal" element={<EscritaFiscal />} />
            <Route path="/historico" element={<Historico />} />
            <Route path="/revisao" element={<Revisao />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Erro>
    </TooltipProvider>
  </BrowserRouter>
)

export default App
