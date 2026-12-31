// src/components/AppShell.tsx
// ============================================================
// Layout principal do app: sidebar + área de conteúdo.
// Envolve todas as rotas autenticadas exceto /orcamentos/:id,
// que tem seu próprio layout completo.
// ============================================================

import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { removerToken, obterToken, decodificarJwt } from '../lib/auth';
import { useAppConfig } from '../lib/appConfig';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { useMcpLiveSync } from '../hooks/useMcpLiveSync';
import { useTheme } from '../lib/theme';
import { Moon, Sun } from 'lucide-react';
import OrcaLivreLogo from './OrcaLivreLogo';

// ─── Itens de navegação ────────────────────────────────────

const NAV_FERRAMENTAS = [
  { path: '/calculadora', label: 'Orç. Paramétrico' },
  { path: '/orcamentos',  label: 'Orçamentos'       },
  { path: '/cronograma',  label: 'Cronograma'       },
  { path: '/medicoes',    label: 'Medições'         },
  { path: '/relatorios',  label: 'Relatórios'       },
  { path: '/dashboard',   label: 'Dashboard'        },
];

const NAV_DADOS = [
  { path: '/clientes',      label: 'Clientes'           },
  { path: '/sinapi',        label: 'Base SINAPI'        },
  { path: '/goinfra',       label: 'Base GOINFRA'       },
  { path: '/base-propria',  label: 'Base Própria'       },
  { path: '/cub-historico', label: 'Histórico CUB'      },
  { path: '/indices',       label: 'Índices Econômicos' },
];

const NAV_ADMIN = [
  { path: '/admin/cub',            label: 'Admin CUB'        },
  { path: '/admin/convites',       label: 'Convites'         },
  { path: '/admin/sinapi-import',  label: 'Importar SINAPI'  },
  { path: '/admin/goinfra-import', label: 'Importar GOINFRA' },
];

function isActive(pathname: string, path: string): boolean {
  // Correspondência exata ou sub-rota (ex: /orcamentos/novo → ativo em /orcamentos)
  return pathname === path || pathname.startsWith(path + '/');
}

// ─── Componente ────────────────────────────────────────────

interface EmpresaLogada {
  nome: string;
  email: string;
  isAdmin: boolean;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { config } = useAppConfig();
  const { atualizacao } = useAppUpdate();
  const { toastSync } = useMcpLiveSync();
  const { isDark, toggleLightDark } = useTheme();
  const [empresa, setEmpresa] = useState<EmpresaLogada | null>(null);

  useEffect(() => {
    if (!config.authEnabled) {
      if (config.empresa) {
        setEmpresa({
          nome: config.empresa.nome,
          email: config.empresa.email,
          isAdmin: true,
        });
      }
      return;
    }

    function decodificarToken() {
      const payload = decodificarJwt(obterToken());
      if (!payload) return;
      setEmpresa({
        nome:    payload.nome    ?? '',
        email:   payload.email   ?? '',
        isAdmin: payload.isAdmin ?? false,
      });
    }

    decodificarToken();
    window.addEventListener('token-atualizado', decodificarToken);
    return () => window.removeEventListener('token-atualizado', decodificarToken);
  }, [config.authEnabled, config.empresa]);

  const itensAdmin = [
    ...NAV_ADMIN.filter(item => config.authEnabled || item.path !== '/admin/convites'),
    ...(config.backupEnabled ? [{ path: '/backup', label: 'Backup Local' }] : []),
  ];

  const handleLogout = () => {
    removerToken();
    navigate('/login');
  };

  return (
    <>
      <style>{CSS}</style>

      <div className="app">
        {/* ── Sidebar ── */}
        <nav className="sidebar">
          <div className="sidebar-logo">
            <div className="sidebar-logo-icon">
              <OrcaLivreLogo size={36} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="sidebar-logo-text">OrçaLivre</div>
              <div className="sidebar-logo-sub">
                {`v${__APP_VERSION__} · ${config.authEnabled ? 'Servidor' : 'Desktop'}`}
              </div>
              {atualizacao?.temAtualizacao && atualizacao.versaoMaisRecente && (
                <button
                  type="button"
                  className="sidebar-update-pill"
                  onClick={() => navigate('/minha-conta#atualizacoes')}
                  title={`Nova versão v${atualizacao.versaoMaisRecente} disponível`}
                >
                  {`Nova v${atualizacao.versaoMaisRecente}`}
                </button>
              )}
            </div>
          </div>

          <div className="sidebar-nav">
            <div className="sidebar-section">Ferramentas</div>
            {NAV_FERRAMENTAS.map(item => (
              <button
                key={item.path}
                className={`sidebar-item ${isActive(pathname, item.path) ? 'active' : ''}`}
                onClick={() => navigate(item.path)}
              >
                <div className="sidebar-dot" />
                <span className="sidebar-item-label">{item.label}</span>
              </button>
            ))}

            <div className="sidebar-section" style={{ marginTop: 8 }}>Dados</div>
            {NAV_DADOS.map(item => (
              <button
                key={item.path}
                className={`sidebar-item ${isActive(pathname, item.path) ? 'active' : ''}`}
                onClick={() => navigate(item.path)}
              >
                <div className="sidebar-dot" />
                <span className="sidebar-item-label">{item.label}</span>
              </button>
            ))}

            {(empresa?.isAdmin || !config.authEnabled) && (
              <>
                <div className="sidebar-section" style={{ marginTop: 8 }}>Administração</div>
                {itensAdmin.map(item => (
                  <button
                    key={item.path}
                    className={`sidebar-item ${isActive(pathname, item.path) ? 'active' : ''}`}
                    onClick={() => navigate(item.path)}
                  >
                    <div className="sidebar-dot" />
                    <span className="sidebar-item-label">{item.label}</span>
                  </button>
                ))}
              </>
            )}
          </div>

          <div className="sidebar-footer">
            <button
              type="button"
              className="sidebar-theme-btn"
              onClick={toggleLightDark}
              title="Alternar tema claro/escuro"
              aria-label={isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
            >
              {isDark ? <Sun size={14} strokeWidth={2} /> : <Moon size={14} strokeWidth={2} />}
              <span>{isDark ? 'Modo Claro' : 'Modo Escuro'}</span>
            </button>

            <div
              className="sidebar-user"
              onClick={() => navigate('/minha-conta')}
              style={{ cursor: 'pointer' }}
            >
              <div className="sidebar-avatar">
                {empresa ? empresa.nome.slice(0, 2).toUpperCase() : '…'}
              </div>
              <div>
                <div
                  className="sidebar-user-name"
                  title={empresa?.nome}
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '110px' }}
                >
                  {empresa?.nome ?? '...'}
                </div>
                <div
                  className="sidebar-user-role"
                  title={config.authEnabled ? empresa?.email : 'Modo Desktop · Local'}
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '110px' }}
                >
                  {config.authEnabled ? (empresa?.email ?? '...') : 'Modo Desktop · Local'}
                </div>
              </div>
            </div>
            {config.authEnabled && (
              <button className="sidebar-logout" onClick={handleLogout}>
                <span style={{ fontSize: 13 }}>⇥</span>
                Sair
              </button>
            )}
          </div>
        </nav>

        {/* ── Área principal ── */}
        <div className="main">
          {children}
        </div>
      </div>

      {toastSync && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className="toast toast-info">
            <span className="toast-icon">🤖</span>
            <span>{toastSync}</span>
          </div>
        </div>
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS compartilhado (sidebar + layout + UI base)
// Idêntico ao CSS do OrcamentoPage para consistência visual.
// ═══════════════════════════════════════════════════════════
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family:'DM Sans',sans-serif; background:var(--bg-app); color:var(--text-primary); }
  .app { display:flex; height:100vh; overflow:hidden; }

  /* ── Sidebar ─────────────────────────────────────────── */
  .sidebar { width:var(--sidebar-w); background:linear-gradient(170deg,var(--brand-900) 0%,var(--brand-800) 60%,var(--brand-700) 100%); display:flex; flex-direction:column; flex-shrink:0; position:relative; overflow:hidden; }
  .sidebar::after { content:''; position:absolute; inset:0; background:radial-gradient(ellipse at 80% 10%,rgba(54,173,198,.15) 0%,transparent 60%); pointer-events:none; }
  .sidebar-logo { padding:20px 18px 16px; display:flex; align-items:center; gap:10px; border-bottom:1px solid rgba(255,255,255,.08); }
  .sidebar-logo-icon { width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 4px 12px rgba(2,77,94,.45); }
  .sidebar-logo-text { font-size:15px; font-weight:700; color:white; letter-spacing:-.3px; }
  .sidebar-logo-sub  { font-size:10px; color:var(--brand-300); }
  .sidebar-update-pill { display:inline-flex; align-items:center; gap:4px; margin-top:5px; padding:2px 7px; border-radius:999px; font-size:10px; font-weight:700; color:#d1fae5; background:rgba(16,185,129,.22); border:1px solid rgba(52,211,153,.45); cursor:pointer; font-family:inherit; white-space:nowrap; max-width:104px; overflow:hidden; text-overflow:ellipsis; transition:background .15s, border-color .15s; }
  .sidebar-update-pill:hover { background:rgba(16,185,129,.34); border-color:rgba(110,231,183,.7); }
  .sidebar-section { padding:16px 12px 6px; font-size:10px; font-weight:600; color:var(--brand-400); letter-spacing:1px; text-transform:uppercase; }
  .sidebar-nav { flex:1; overflow-y:auto; padding:4px 6px; }
  .sidebar-item { display:flex; align-items:center; gap:7px; padding:9px 8px; border-radius:8px; font-size:13.2px; font-weight:500; letter-spacing:-0.15px; color:rgba(255,255,255,.72); cursor:pointer; transition:all .15s; margin-bottom:2px; background:none; border:none; width:100%; text-align:left; font-family:inherit; white-space:nowrap; }
  .sidebar-item-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
  .sidebar-item:hover { background:rgba(255,255,255,.07); color:white; }
  .sidebar-item.active { background:rgba(54,173,198,.2); color:white; }
  .sidebar-item.active .sidebar-dot { background:var(--brand-400); box-shadow:0 0 8px var(--brand-400); }
  .sidebar-dot { width:5px; height:5px; border-radius:50%; background:rgba(255,255,255,.28); flex-shrink:0; }
  .sidebar-footer { padding:12px 12px 16px; border-top:1px solid rgba(255,255,255,.08); }
  .sidebar-theme-btn { display:flex; align-items:center; justify-content:center; gap:7px; width:100%; margin-bottom:8px; padding:7px 10px; border-radius:8px; background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.12); color:rgba(255,255,255,.88); font-size:12px; font-weight:600; cursor:pointer; font-family:inherit; white-space:nowrap; transition:background .15s, border-color .15s; }
  .sidebar-theme-btn:hover { background:rgba(255,255,255,.14); border-color:rgba(255,255,255,.22); color:#ffffff; }
  .sidebar-user { display:flex; align-items:center; gap:10px; padding:8px; border-radius:8px; cursor:pointer; transition:background .15s; }
  .sidebar-user:hover { background:rgba(255,255,255,.06); }
  .sidebar-avatar { width:32px; height:32px; border-radius:8px; background:linear-gradient(135deg,var(--brand-500),var(--brand-700)); display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; color:white; }
  .sidebar-user-name { font-size:12px; font-weight:600; color:white; }
  .sidebar-user-role { font-size:11px; color:var(--brand-300); }
  .sidebar-logout { display:flex; align-items:center; gap:8px; width:100%; margin-top:8px; padding:7px 8px; border-radius:8px; font-size:12px; font-weight:500; color:rgba(248,113,113,.7); background:none; border:none; cursor:pointer; transition:all .15s; font-family:'DM Sans',sans-serif; text-align:left; }
  .sidebar-logout:hover { background:rgba(248,113,113,.1); color:rgb(252,165,165); }

  /* ── Main ────────────────────────────────────────────── */
  /* overflow-y:auto permite scroll geral; páginas com scroll interno
     (OrcamentosPage) controlam seu próprio overflow via filhos. */
  .main { flex:1; display:flex; flex-direction:column; overflow-y:auto; min-width:0; }

  /* ── Topbar ──────────────────────────────────────────── */
  .topbar { background:var(--bg-surface); border-bottom:1px solid var(--border-color); padding:0 24px; height:56px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; position:sticky; top:0; z-index:10; }
  .topbar-left { display:flex; align-items:center; gap:12px; min-width:0; }
  .topbar-breadcrumb { font-size:12px; color:var(--text-muted); display:flex; align-items:center; gap:6px; white-space:nowrap; }
  .topbar-breadcrumb span { color:var(--text-muted); }
  .topbar-breadcrumb span:last-child { color:var(--text-faint); }
  .topbar-title { font-size:15px; font-weight:700; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:300px; }
  .topbar-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }

  /* ── Buttons ─────────────────────────────────────────── */
  .btn { display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; border:none; transition:all .15s; white-space:nowrap; font-family:'DM Sans',sans-serif; }
  .btn:disabled { opacity:.5; cursor:not-allowed; }
  .btn-ghost   { background:transparent; color:var(--text-secondary); }
  .btn-ghost:hover:not(:disabled)   { background:var(--bg-hover); }
  .btn-outline { background:transparent; color:var(--text-brand); border:1.5px solid var(--brand-300); }
  .btn-outline:hover:not(:disabled) { background:var(--bg-brand-soft); }
  .btn-primary { background:var(--brand-600); color:white; box-shadow:0 2px 8px rgba(5,136,166,.3); }
  .btn-primary:hover:not(:disabled) { background:var(--brand-700); }
  .btn-sm { padding:5px 10px; font-size:12px; border-radius:6px; }

  /* ── Status badges ───────────────────────────────────── */
  .status-badge { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:20px; font-size:11px; font-weight:600; }
  .status-rascunho  { background:var(--bg-subtle); color:var(--text-secondary); }
  .status-enviado   { background:var(--bg-brand-soft); color:var(--text-brand-strong); }
  .status-aprovado  { background:var(--green-bg); color:var(--green-text); }
  .status-em-obra   { background:var(--amber-bg); color:var(--amber-text); }
  .status-recusado  { background:var(--red-bg); color:var(--red-text); }
  .status-arquivado { background:var(--bg-subtle); color:var(--text-muted); }
  .status-dot { width:5px; height:5px; border-radius:50%; background:currentColor; }

  /* ── Skeleton ────────────────────────────────────────── */
  .skeleton-wrap { padding:24px; display:flex; flex-direction:column; gap:12px; }
  .skeleton-row  { display:flex; align-items:center; gap:16px; }
  .skel { height:14px; background:linear-gradient(90deg,var(--skel-a) 25%,var(--skel-b) 50%,var(--skel-a) 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:6px; flex-shrink:0; }
  @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }

  /* ── Toast ───────────────────────────────────────────── */
  .toast-container { position:fixed; bottom:24px; right:24px; z-index:100; display:flex; flex-direction:column; gap:8px; }
  .toast { display:flex; align-items:center; gap:10px; padding:10px 16px; border-radius:10px; font-size:13px; font-weight:500; box-shadow:0 4px 20px rgba(0,0,0,.15); animation:slideIn .2s ease; }
  .toast-success { background:#052e16; color:#86efac; border:1px solid #166534; }
  .toast-error   { background:#450a0a; color:#fca5a5; border:1px solid #991b1b; }
  .toast-info    { background:var(--brand-900); color:var(--brand-300); border:1px solid var(--brand-700); }
  .toast-icon    { font-size:15px; }
  @keyframes slideIn { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }

  ::-webkit-scrollbar { width:6px; height:6px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:var(--scrollbar-thumb); border-radius:3px; }
  ::-webkit-scrollbar-thumb:hover { background:var(--scrollbar-thumb-hover); }
`;
