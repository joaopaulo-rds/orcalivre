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
import OrcaLivreLogo from './OrcaLivreLogo';

// ─── Itens de navegação ────────────────────────────────────

const NAV_PRINCIPAL = [
  { path: '/dashboard',  label: 'Dashboard'  },
  { path: '/orcamentos', label: 'Orçamentos' },
  { path: '/clientes',   label: 'Clientes'   },
  { path: '/cronograma', label: 'Cronograma' },
  { path: '/medicoes',   label: 'Medições'   },
];

const NAV_FERRAMENTAS = [
  { path: '/calculadora',   label: 'Orç. Paramétrico' },
  { path: '/cub-historico', label: 'Histórico CUB'    },
  { path: '/sinapi',        label: 'Base SINAPI'      },
  { path: '/base-propria',  label: 'Base Própria'     },
  { path: '/relatorios',    label: 'Relatórios'       },
];

const NAV_ADMIN = [
  { path: '/admin/cub',           label: 'Admin CUB'       },
  { path: '/admin/convites',      label: 'Convites'        },
  { path: '/admin/sinapi-import', label: 'Importar SINAPI' },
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
            <div className="sidebar-section">Principal</div>
            {NAV_PRINCIPAL.map(item => (
              <button
                key={item.path}
                className={`sidebar-item ${isActive(pathname, item.path) ? 'active' : ''}`}
                onClick={() => navigate(item.path)}
              >
                <div className="sidebar-dot" />
                <span className="sidebar-item-label">{item.label}</span>
              </button>
            ))}

            <div className="sidebar-section" style={{ marginTop: 8 }}>Ferramentas</div>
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
    </>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS compartilhado (sidebar + layout + UI base)
// Idêntico ao CSS do OrcamentoPage para consistência visual.
// ═══════════════════════════════════════════════════════════
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --brand-900:#013a47; --brand-800:#025a6e; --brand-700:#037a96;
    --brand-600:#0588A6; --brand-500:#0598b8; --brand-400:#36adc6;
    --brand-300:#6cc4d6; --brand-200:#a3dce8; --brand-100:#d0eef4; --brand-50:#e8f7fa;
    --slate-900:#0f172a;  --slate-800:#1e293b; --slate-700:#334155;
    --slate-600:#475569;  --slate-500:#64748b; --slate-400:#94a3b8;
    --slate-300:#cbd5e1;  --slate-200:#e2e8f0; --slate-100:#f1f5f9; --slate-50:#f8fafc;
    --green-600:#16a34a; --green-100:#dcfce7;
    --amber-600:#d97706; --amber-100:#fef3c7;
    --blue-600:#2563eb;  --blue-100:#dbeafe;
    --red-600:#dc2626;
    --sidebar-w:180px;
  }
  body { font-family:'DM Sans',sans-serif; background:var(--slate-100); color:var(--slate-900); }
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
  .sidebar-nav { flex:1; overflow-y:auto; padding:4px 7px; }
  .sidebar-item { display:flex; align-items:center; gap:8px; padding:9px 10px; border-radius:8px; font-size:14px; font-weight:500; letter-spacing:-0.1px; color:rgba(255,255,255,.72); cursor:pointer; transition:all .15s; margin-bottom:2px; background:none; border:none; width:100%; text-align:left; font-family:inherit; white-space:nowrap; }
  .sidebar-item-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
  .sidebar-item:hover { background:rgba(255,255,255,.07); color:white; }
  .sidebar-item.active { background:rgba(54,173,198,.2); color:white; }
  .sidebar-item.active .sidebar-dot { background:var(--brand-400); box-shadow:0 0 8px var(--brand-400); }
  .sidebar-dot { width:5px; height:5px; border-radius:50%; background:rgba(255,255,255,.28); flex-shrink:0; }
  .sidebar-footer { padding:12px 12px 16px; border-top:1px solid rgba(255,255,255,.08); }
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
  .topbar { background:white; border-bottom:1px solid var(--slate-200); padding:0 24px; height:56px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; position:sticky; top:0; z-index:10; }
  .topbar-left { display:flex; align-items:center; gap:12px; min-width:0; }
  .topbar-breadcrumb { font-size:12px; color:var(--slate-500); display:flex; align-items:center; gap:6px; white-space:nowrap; }
  .topbar-breadcrumb span { color:var(--slate-300); }
  .topbar-title { font-size:15px; font-weight:700; color:var(--slate-900); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:300px; }
  .topbar-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }

  /* ── Buttons ─────────────────────────────────────────── */
  .btn { display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; border:none; transition:all .15s; white-space:nowrap; font-family:'DM Sans',sans-serif; }
  .btn:disabled { opacity:.5; cursor:not-allowed; }
  .btn-ghost   { background:transparent; color:var(--slate-600); }
  .btn-ghost:hover:not(:disabled)   { background:var(--slate-100); }
  .btn-outline { background:transparent; color:var(--brand-600); border:1.5px solid var(--brand-200); }
  .btn-outline:hover:not(:disabled) { background:var(--brand-50); }
  .btn-primary { background:var(--brand-600); color:white; box-shadow:0 2px 8px rgba(5,136,166,.3); }
  .btn-primary:hover:not(:disabled) { background:var(--brand-700); }
  .btn-sm { padding:5px 10px; font-size:12px; border-radius:6px; }

  /* ── Status badges ───────────────────────────────────── */
  .status-badge { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:20px; font-size:11px; font-weight:600; }
  .status-rascunho  { background:#f1f5f9; color:#475569; }
  .status-enviado   { background:#e8f7fa; color:#025a6e; }
  .status-aprovado  { background:#dcfce7; color:#15803d; }
  .status-em-obra   { background:#fef3c7; color:#b45309; }
  .status-recusado  { background:#fee2e2; color:#b91c1c; }
  .status-arquivado { background:var(--slate-100); color:var(--slate-500); }
  .status-dot { width:5px; height:5px; border-radius:50%; background:currentColor; }

  /* ── Skeleton ────────────────────────────────────────── */
  .skeleton-wrap { padding:24px; display:flex; flex-direction:column; gap:12px; }
  .skeleton-row  { display:flex; align-items:center; gap:16px; }
  .skel { height:14px; background:linear-gradient(90deg,#f1f5f9 25%,#e2e8f0 50%,#f1f5f9 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:6px; flex-shrink:0; }
  @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }

  /* ── Toast ───────────────────────────────────────────── */
  .toast-container { position:fixed; bottom:24px; right:24px; z-index:100; display:flex; flex-direction:column; gap:8px; }
  .toast { display:flex; align-items:center; gap:10px; padding:10px 16px; border-radius:10px; font-size:13px; font-weight:500; box-shadow:0 4px 20px rgba(0,0,0,.15); animation:slideIn .2s ease; }
  .toast-success { background:#052e16; color:#86efac; border:1px solid #166534; }
  .toast-error   { background:#450a0a; color:#fca5a5; border:1px solid #991b1b; }
  .toast-info    { background:var(--brand-900); color:var(--brand-300); border:1px solid var(--brand-700); }
  .toast-icon    { font-size:15px; }
  @keyframes slideIn { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }

  ::-webkit-scrollbar { width:5px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:var(--slate-300); border-radius:3px; }
  ::-webkit-scrollbar-thumb:hover { background:var(--slate-400); }
`;
