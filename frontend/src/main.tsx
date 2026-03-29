// src/main.tsx
import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Layout
import AppShell          from './components/AppShell';
// Páginas
import PaginaClientes    from './pages/Clientes';
import OrcamentosPage    from './pages/OrcamentosPage';
import OrcamentoPage     from './pages/OrcamentoPage';
import NovoOrcamentoPage from './pages/NovoOrcamentoPage';
import CalculadoraWizard   from './components/CalculadoraWizard';
import CalculadoraCubPage  from './pages/CalculadoraCubPage';
import SinapiPage        from './pages/Sinapi';
import RelatoriosPage    from './pages/Relatorios';
import CronogramaPage    from './pages/Cronograma';
import DashboardPage     from './pages/Dashboard';
import AdminCubPage        from './pages/AdminCub';
import AdminConvitesPage  from './pages/AdminConvitesPage';
import LoginPage           from './pages/LoginPage';
import CadastroPage      from './pages/CadastroPage';
import MinhaContaPage       from './pages/MinhaContaPage';
import AdminSinapiImport   from './pages/AdminSinapiImport';
import { estaLogado, obterToken } from './lib/auth';

// ─── React Query: configuração global ─────────────────────
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Tenta novamente 1x em caso de erro de rede
      retry: 1,
      // Dados considerados frescos por 30s
      staleTime: 30_000,
      // Refetch quando a janela recupera foco
      refetchOnWindowFocus: true,
    },
    mutations: {
      // Não faz retry automático em mutations para evitar duplo-POST
      retry: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/orcamentos" replace />} />

          {/* Rotas públicas — sem autenticação */}
          <Route path="/login"    element={<LoginPage />} />
          <Route path="/cadastro" element={<CadastroPage />} />

          {/* /orcamentos/:id tem layout próprio — protegida, NÃO usa AppShell */}
          <Route element={<RotaProtegida />}>
            <Route path="/orcamentos/:id" element={<OrcamentoPage />} />
          </Route>

          {/* Todas as outras rotas protegidas usam AppShell (sidebar unificada) */}
          <Route element={<RotaProtegida />}>
            <Route element={<AppShellLayout />}>
              <Route path="/orcamentos"         element={<OrcamentosPage />} />
              <Route path="/orcamentos/novo"    element={<NovoOrcamentoPage />} />
              <Route path="/clientes"           element={<PaginaClientes />} />
              <Route path="/calculadora"        element={<CalculadoraCubPage />} />
              <Route path="/calculadora/legacy" element={<CalculadoraPage />} />
              <Route path="/dashboard"          element={<DashboardPage />} />
              <Route path="/cronograma"         element={<CronogramaPage />} />
              <Route path="/sinapi"             element={<SinapiPage />} />
              <Route path="/relatorios"         element={<RelatoriosPage />} />
              <Route path="/minha-conta"        element={<MinhaContaPage />} />
              <Route element={<RotaAdmin />}>
                <Route path="/admin/cub"           element={<AdminCubPage />} />
                <Route path="/admin/convites"      element={<AdminConvitesPage />} />
                <Route path="/admin/sinapi-import" element={<AdminSinapiImport />} />
              </Route>
              <Route path="*"                   element={<PlaceholderPage title="404 — Página não encontrada" icon="🔍" />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>

    </QueryClientProvider>
  </React.StrictMode>
);

// ─── Rota protegida — redireciona para /login se não autenticado ───
function RotaProtegida() {
  if (!estaLogado()) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

// ─── Rota admin — redireciona para /orcamentos se não for admin ───
function RotaAdmin() {
  try {
    const token = obterToken();
    if (!token) return <Navigate to="/orcamentos" replace />;
    const payload = JSON.parse(atob(token.split('.')[1])) as { isAdmin?: boolean };
    if (payload.isAdmin) return <Outlet />;
  } catch { /* token malformado */ }
  return <Navigate to="/orcamentos" replace />;
}

// ─── Layout wrapper para rotas com AppShell ───────────────
function AppShellLayout() {
  return <AppShell><Outlet /></AppShell>;
}

// ─── Página da Calculadora Paramétrica ────────────────────
// Aceita ?orcamentoId=<uuid> para parear e salvar itens automaticamente.
function CalculadoraPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const orcamentoId = searchParams.get('orcamentoId') ?? undefined;

  const handleClose = () =>
    navigate(orcamentoId ? `/orcamentos/${orcamentoId}` : '/orcamentos');

  return (
    <>
      {/* Fundo escuro visível durante a animação de entrada */}
      <div style={{ minHeight: '100vh', background: '#0a0816' }} />
      <CalculadoraWizard
        orcamentoId={orcamentoId}
        onClose={handleClose}
      />
    </>
  );
}

// ─── Página placeholder para rotas futuras ────────────────
// Renderizada dentro do AppShell: usa flex:1 em vez de height:100vh.
function PlaceholderPage({ title, icon, hint }: { title: string; icon: string; hint?: string }) {
  const nav = useNavigate();
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flex: 1, minHeight: '100%', background: '#f8fafc',
      fontFamily: "'DM Sans', sans-serif",
    }}>
      <div style={{ textAlign: 'center', maxWidth: 380 }}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>{icon}</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>{title}</div>
        {hint && <div style={{ fontSize: 14, color: '#64748b', marginBottom: 24 }}>{hint}</div>}
        <button
          onClick={() => nav('/orcamentos')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '10px 20px', background: '#5b21b6', color: 'white',
            borderRadius: 10, fontSize: 14, fontWeight: 600,
            border: 'none', cursor: 'pointer', fontFamily: 'inherit',
          }}>
          Ver Orçamentos →
        </button>
      </div>
    </div>
  );
}
