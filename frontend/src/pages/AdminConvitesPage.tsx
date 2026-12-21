import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { obterToken } from '../lib/auth';

interface Convite {
  id: string;
  email: string;
  token: string;
  usado: boolean;
  expiresAt: string;
  criadoEm: string;
}

interface Empresa {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  criadoEm: string;
}

interface ConviteGerado {
  conviteId: string;
  email: string;
  token: string;
  link: string;
}

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function statusConvite(c: Convite): { label: string; classes: string } {
  if (c.usado)                              return { label: 'Usado',    classes: 'bg-red-100 text-red-600' };
  if (new Date() > new Date(c.expiresAt))   return { label: 'Expirado', classes: 'bg-red-100 text-red-600' };
  return { label: 'Ativo', classes: 'bg-green-100 text-green-700' };
}

function conviteAtivo(c: Convite): boolean {
  return !c.usado && new Date() <= new Date(c.expiresAt);
}

function authHeaders() {
  return { Authorization: `Bearer ${obterToken()}` };
}

export default function AdminConvitesPage() {
  // ── Form estado ──
  const [email, setEmail]             = useState('');
  const [nomeEmpresa, setNomeEmpresa] = useState('');
  const [carregando, setCarregando]   = useState(false);
  const [erro, setErro]               = useState('');

  // ── Convite gerado ──
  const [conviteGerado, setConviteGerado] = useState<ConviteGerado | null>(null);
  const [copiadoNovo, setCopiadoNovo]     = useState(false);

  // ── Lista convites ──
  const [convites, setConvites]               = useState<Convite[]>([]);
  const [carregandoConvites, setCarregandoConvites] = useState(true);
  const [copiadoId, setCopiadoId]             = useState<string | null>(null);

  // ── Lista empresas ──
  const [empresas, setEmpresas]               = useState<Empresa[]>([]);
  const [carregandoEmpresas, setCarregandoEmpresas] = useState(true);
  const [alterandoId, setAlterandoId]         = useState<string | null>(null);

  useEffect(() => {
    carregarConvites();
    carregarEmpresas();
  }, []);

  async function carregarConvites() {
    setCarregandoConvites(true);
    try {
      const res = await api.get('/auth/convites', { headers: authHeaders() });
      setConvites(res.data);
    } catch { /* silencia */ } finally {
      setCarregandoConvites(false);
    }
  }

  async function carregarEmpresas() {
    setCarregandoEmpresas(true);
    try {
      const res = await api.get('/auth/empresas', { headers: authHeaders() });
      setEmpresas(res.data);
    } catch { /* silencia */ } finally {
      setCarregandoEmpresas(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setConviteGerado(null);
    setCarregando(true);
    try {
      const res = await api.post(
        '/auth/convite/criar',
        { email, nomeEmpresa },
        { headers: authHeaders() }
      );
      const link = `${window.location.origin}/cadastro?token=${res.data.token}`;
      setConviteGerado({ ...res.data, link });
      setEmail('');
      setNomeEmpresa('');
      carregarConvites();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? 'Erro ao gerar convite';
      setErro(msg);
    } finally {
      setCarregando(false);
    }
  }

  async function copiarLinkNovo() {
    if (!conviteGerado) return;
    await navigator.clipboard.writeText(conviteGerado.link);
    setCopiadoNovo(true);
    setTimeout(() => setCopiadoNovo(false), 2500);
  }

  async function copiarLinkConvite(convite: Convite) {
    const link = `${window.location.origin}/cadastro?token=${convite.token}`;
    await navigator.clipboard.writeText(link);
    setCopiadoId(convite.id);
    setTimeout(() => setCopiadoId(null), 2000);
  }

  async function alterarStatus(empresa: Empresa) {
    setAlterandoId(empresa.id);
    try {
      await api.put(
        `/auth/empresas/${empresa.id}/status`,
        { ativo: !empresa.ativo },
        { headers: authHeaders() }
      );
      setEmpresas(prev =>
        prev.map(e => e.id === empresa.id ? { ...e, ativo: !e.ativo } : e)
      );
    } catch { /* silencia */ } finally {
      setAlterandoId(null);
    }
  }

  return (
    <div className="flex flex-col min-h-full" style={{ fontFamily: "'DM Sans', sans-serif" }}>
      {/* ── Topbar padrão ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Administração</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Convites</div>
        </div>
        <div className="topbar-actions">
          <span className="text-xs text-slate-500">Empresas e acessos</span>
        </div>
      </div>

      <div className="p-6 w-full max-w-4xl mx-auto">
        <p className="text-sm text-slate-500 mb-6">
          Gere links de convite e gerencie as empresas cadastradas no sistema.
        </p>

      {/* ── Formulário novo convite ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 mb-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-800 mb-4">Novo convite</h2>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-600 mb-1.5" style={{ fontWeight: 600 }}>
                E-mail da empresa
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="empresa@exemplo.com"
                required
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-800 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1.5" style={{ fontWeight: 600 }}>
                Nome da empresa
              </label>
              <input
                type="text"
                value={nomeEmpresa}
                onChange={e => setNomeEmpresa(e.target.value)}
                placeholder="Ex: Construtora Silva"
                required
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-800 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 transition-all"
              />
            </div>
          </div>

          {erro && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
              <span>⚠</span> {erro}
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={carregando}
              className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: carregando ? '#36adc6' : '#025a6e' }}
              onMouseEnter={e => { if (!carregando) (e.currentTarget.style.background = '#013a47'); }}
              onMouseLeave={e => { if (!carregando) (e.currentTarget.style.background = '#025a6e'); }}
            >
              {carregando ? 'Gerando…' : '⊕ Gerar Convite'}
            </button>
          </div>
        </form>
      </div>

      {/* ── Resultado do convite gerado ── */}
      {conviteGerado && (
        <div className="mb-6 rounded-2xl border border-cyan-300 bg-cyan-50 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-lg">✓</span>
              <span className="text-sm font-semibold text-cyan-800">Convite gerado com sucesso!</span>
            </div>
            <button
              onClick={() => setConviteGerado(null)}
              className="text-cyan-400 hover:text-cyan-600 text-lg leading-none transition-colors"
              title="Fechar"
            >
              ✕
            </button>
          </div>

          <p className="text-xs text-cyan-600 mb-2">
            Envie este link para <strong>{conviteGerado.email}</strong>:
          </p>

          <div className="flex items-center gap-2">
            <div className="flex-1 px-3 py-2 rounded-lg bg-white border border-cyan-200 text-xs text-slate-700 font-mono break-all select-all">
              {conviteGerado.link}
            </div>
            <button
              onClick={copiarLinkNovo}
              className="flex-shrink-0 px-4 py-2 rounded-lg text-xs font-semibold transition-all text-white"
              style={{ background: copiadoNovo ? '#16a34a' : '#025a6e' }}
            >
              {copiadoNovo ? '✓ Copiado!' : 'Copiar link'}
            </button>
          </div>

          <p className="text-xs text-cyan-500 mt-2">O link expira em 7 dias.</p>
        </div>
      )}

      {/* ── Tabela de convites ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-800">Convites gerados</h2>
        </div>

        {carregandoConvites ? (
          <div className="px-6 py-8 text-center text-sm text-slate-400">Carregando…</div>
        ) : convites.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">Nenhum convite gerado ainda.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">E-mail</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Criado em</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Expira em</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Link</th>
              </tr>
            </thead>
            <tbody>
              {convites.map(c => {
                const { label, classes } = statusConvite(c);
                const ativo = conviteAtivo(c);
                const copiouEsse = copiadoId === c.id;
                return (
                  <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3 text-slate-700 font-medium">{c.email}</td>
                    <td className="px-5 py-3 text-slate-500">{formatarData(c.criadoEm)}</td>
                    <td className="px-5 py-3 text-slate-500">{formatarData(c.expiresAt)}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${classes}`}>
                        {label}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {ativo ? (
                        <button
                          onClick={() => copiarLinkConvite(c)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                          style={{
                            background: copiouEsse ? '#dcfce7' : '#d0eef4',
                            color: copiouEsse ? '#16a34a' : '#025a6e',
                          }}
                        >
                          {copiouEsse ? '✓ Copiado!' : '📋 Copiar'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Tabela de empresas cadastradas ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-800">Empresas cadastradas</h2>
        </div>

        {carregandoEmpresas ? (
          <div className="px-6 py-8 text-center text-sm text-slate-400">Carregando…</div>
        ) : empresas.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            Nenhuma empresa cadastrada ainda.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Nome</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">E-mail</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Cadastrado em</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Ação</th>
              </tr>
            </thead>
            <tbody>
              {empresas.map(emp => {
                const alterando = alterandoId === emp.id;
                return (
                  <tr key={emp.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3 text-slate-700 font-medium">{emp.nome}</td>
                    <td className="px-5 py-3 text-slate-500">{emp.email}</td>
                    <td className="px-5 py-3 text-slate-500">{formatarData(emp.criadoEm)}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        emp.ativo ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                      }`}>
                        {emp.ativo ? 'Ativo' : 'Bloqueado'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => alterarStatus(emp)}
                        disabled={alterando}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-50"
                        style={emp.ativo
                          ? { background: '#fef2f2', color: '#dc2626' }
                          : { background: '#f0fdf4', color: '#16a34a' }
                        }
                      >
                        {alterando ? '…' : emp.ativo ? '🚫 Bloquear' : '✓ Reativar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      </div>
    </div>
  );
}
