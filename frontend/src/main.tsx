// src/main.tsx
import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Layout
import AppShell          from './components/AppShell';
// Páginas
import PaginaClientes    from './pages/Clientes';
import OrcamentosPage    from './pages/OrcamentosPage';
import OrcamentoPage     from './pages/OrcamentoPage';
import NovoOrcamentoPage from './pages/NovoOrcamentoPage';
import CalculadoraCubPage  from './pages/CalculadoraCubPage';
import HistoricoCubPage    from './pages/HistoricoCubPage';
import IndicesEconomicosPage from './pages/IndicesEconomicosPage';
import SinapiPage        from './pages/Sinapi';
import GoinfraPage       from './pages/Goinfra';
import RelatoriosPage    from './pages/Relatorios';
import CronogramaPage    from './pages/Cronograma';
import MedicoesPage      from './pages/MedicoesPage';
import DashboardPage     from './pages/Dashboard';
import AdminCubPage        from './pages/AdminCub';
import AdminConvitesPage  from './pages/AdminConvitesPage';
import LoginPage           from './pages/LoginPage';
import CadastroPage      from './pages/CadastroPage';
import MinhaContaPage       from './pages/MinhaContaPage';
import AdminSinapiImport   from './pages/AdminSinapiImport';
import AdminGoinfraImport  from './pages/AdminGoinfraImport';
import BasePropria         from './pages/BasePropria';
import BackupPage          from './pages/BackupPage';
import { AppConfigProvider, useAppConfig } from './lib/appConfig';
import { ThemeProvider } from './lib/theme';
import { estaLogado, obterToken, decodificarJwt } from './lib/auth';
import { instalarGuardCtrlP } from './lib/pdfPrint';

instalarGuardCtrlP();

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
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AppConfigProvider>
          <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/orcamentos" replace />} />

            {/* Rotas exclusivas do modo servidor (login / cadastro) */}
            <Route element={<RotaSomenteServidor />}>
              <Route path="/login"    element={<LoginPage />} />
              <Route path="/cadastro" element={<CadastroPage />} />
            </Route>

            {/* Todas as rotas protegidas usam AppShell (sidebar unificada) */}
            <Route element={<RotaProtegida />}>
              <Route element={<AppShellLayout />}>
                <Route path="/orcamentos/:id"     element={<OrcamentoPage />} />
                <Route path="/orcamentos"         element={<OrcamentosPage />} />
                <Route path="/orcamentos/novo"    element={<NovoOrcamentoPage />} />
                <Route path="/clientes"           element={<PaginaClientes />} />
                <Route path="/calculadora"        element={<CalculadoraCubPage />} />
                <Route path="/cub-historico"      element={<HistoricoCubPage />} />
                <Route path="/indices"            element={<IndicesEconomicosPage />} />
                <Route path="/dashboard"          element={<DashboardPage />} />
                <Route path="/cronograma"         element={<CronogramaPage />} />
                <Route path="/medicoes"           element={<MedicoesPage />} />
                <Route path="/sinapi"             element={<SinapiPage />} />
                <Route path="/goinfra"            element={<GoinfraPage />} />
                <Route path="/relatorios"         element={<RelatoriosPage />} />
                <Route path="/base-propria"       element={<BasePropria />} />
                <Route path="/minha-conta"        element={<MinhaContaPage />} />
                <Route element={<RotaBackup />}>
                  <Route path="/backup"           element={<BackupPage />} />
                </Route>
                <Route element={<RotaAdmin />}>
                  <Route path="/admin/cub"            element={<AdminCubPage />} />
                  <Route path="/admin/sinapi-import"  element={<AdminSinapiImport />} />
                  <Route path="/admin/goinfra-import" element={<AdminGoinfraImport />} />
                  <Route element={<RotaSomenteServidor />}>
                    <Route path="/admin/convites"    element={<AdminConvitesPage />} />
                  </Route>
                </Route>
                <Route path="*"                   element={<PlaceholderPage title="404 — Página não encontrada" icon="🔍" />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </AppConfigProvider>
    </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>
);

// ─── Rota exclusiva do modo servidor ──────────────────────
function RotaSomenteServidor() {
  const { config } = useAppConfig();
  if (!config.authEnabled) {
    return <Navigate to="/orcamentos" replace />;
  }
  return <Outlet />;
}

// ─── Rota de backup (apenas desktop SQLite) ────────────────
function RotaBackup() {
  const { config } = useAppConfig();
  if (!config.backupEnabled) {
    return <Navigate to="/orcamentos" replace />;
  }
  return <Outlet />;
}

// ─── Rota protegida — redireciona para /login se não autenticado ───
function RotaProtegida() {
  const { config } = useAppConfig();
  if (!config.authEnabled) return <Outlet />;
  if (!estaLogado()) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

// ─── Rota admin — redireciona para /orcamentos se não for admin ───
function RotaAdmin() {
  const { config } = useAppConfig();
  if (!config.authEnabled) return <Outlet />;
  const payload = decodificarJwt(obterToken());
  if (payload?.isAdmin) return <Outlet />;
  return <Navigate to="/orcamentos" replace />;
}

// ─── Layout wrapper para rotas com AppShell ───────────────
function AppShellLayout() {
  return <AppShell><Outlet /></AppShell>;
}

// ─── Página placeholder para rotas futuras ────────────────
// Renderizada dentro do AppShell: usa flex:1 em vez de height:100vh.
function PlaceholderPage({ title, icon, hint }: { title: string; icon: string; hint?: string }) {
  const nav = useNavigate();
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flex: 1, minHeight: '100%', background: 'var(--bg-app)',
      fontFamily: "'DM Sans', sans-serif",
    }}>
      <div style={{ textAlign: 'center', maxWidth: 380 }}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>{icon}</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8 }}>{title}</div>
        {hint && <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 24 }}>{hint}</div>}
        <button
          onClick={() => nav('/orcamentos')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '10px 20px', background: '#025a6e', color: 'white',
            borderRadius: 10, fontSize: 14, fontWeight: 600,
            border: 'none', cursor: 'pointer', fontFamily: 'inherit',
          }}>
          Ver Orçamentos →
        </button>
      </div>
    </div>
  );
}
