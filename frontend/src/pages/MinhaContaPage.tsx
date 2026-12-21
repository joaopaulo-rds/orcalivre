import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { obterToken, salvarToken, decodificarJwt } from '../lib/auth';
import { useAppConfig } from '../lib/appConfig';

function carregarDadosIniciais() {
  const payload = decodificarJwt(obterToken());
  return { nome: payload?.nome ?? '', email: payload?.email ?? '' };
}

export default function MinhaContaPage() {
  const navigate = useNavigate();
  const { config, recarregarConfig } = useAppConfig();
  const inicial = carregarDadosIniciais();

  // ── Seção 1: dados da conta ──
  const [nome, setNome]   = useState(config.authEnabled ? inicial.nome : (config.empresa?.nome ?? ''));
  const [email, setEmail] = useState(config.authEnabled ? inicial.email : (config.empresa?.email ?? ''));
  const [salvando, setSalvando]     = useState(false);
  const [msgDados, setMsgDados]     = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    if (!config.authEnabled && config.empresa) {
      setNome(config.empresa.nome);
      setEmail(config.empresa.email);
    }
  }, [config.authEnabled, config.empresa]);

  // ── Seção 2: alterar senha ──
  const [senhaAtual, setSenhaAtual]         = useState('');
  const [novaSenha, setNovaSenha]           = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [alterando, setAlterando]           = useState(false);
  const [msgSenha, setMsgSenha]             = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [verAtual, setVerAtual]             = useState(false);
  const [verNova, setVerNova]               = useState(false);
  const [verConfirmar, setVerConfirmar]     = useState(false);

  async function handleSalvarDados(e: React.FormEvent) {
    e.preventDefault();
    setMsgDados(null);
    setSalvando(true);
    try {
      const res = await api.put<{ token: string | null; empresa: { nome: string; email: string } }>(
        '/auth/me',
        { nome, email },
      );
      if (res.data.token) {
        salvarToken(res.data.token);
        window.dispatchEvent(new Event('token-atualizado'));
      }
      await recarregarConfig();
      setMsgDados({ tipo: 'ok', texto: 'Dados atualizados com sucesso!' });
    } catch (err: unknown) {
      const msg = (err as Error).message ?? 'Erro ao salvar dados';
      setMsgDados({ tipo: 'erro', texto: msg });
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlterarSenha(e: React.FormEvent) {
    e.preventDefault();
    setMsgSenha(null);

    if (novaSenha.length < 6) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha deve ter no mínimo 6 caracteres' });
      return;
    }
    if (novaSenha === senhaAtual) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha deve ser diferente da senha atual.' });
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha e a confirmação não coincidem' });
      return;
    }

    setAlterando(true);
    try {
      await api.put('/auth/senha', { senhaAtual, novaSenha });
      setMsgSenha({ tipo: 'ok', texto: 'Senha alterada com sucesso!' });
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
    } catch (err: unknown) {
      const msg = (err as Error).message ?? 'Erro ao alterar senha';
      setMsgSenha({ tipo: 'erro', texto: msg });
    } finally {
      setAlterando(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      {/* ── Topbar padrão ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>OrçaLivre</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Minha Conta</div>
        </div>
        <div className="topbar-actions">
          <span style={{ fontSize: 12, color: '#64748b' }}>Dados e configurações</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 560, width: '100%' }}>
        <p style={{ fontSize: 13, color: '#64748b', marginBottom: 20 }}>
          Gerencie os dados {config.authEnabled ? 'e a senha ' : ''}da sua conta.
        </p>

      {/* ── Seção 1: Dados da conta ── */}
      <div style={{
        background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
        padding: '24px', marginBottom: 20, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
      }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>
          Dados da conta
        </h2>

        <form onSubmit={handleSalvarDados} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={labelStyle}>Nome da empresa</label>
            <input
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value)}
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          <div>
            <label style={labelStyle}>E-mail</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          {msgDados && <MsgFeedback msg={msgDados} />}

          <div>
            <button type="submit" disabled={salvando} style={btnPrimaryStyle(salvando)}>
              {salvando ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>

      {/* ── Seção 2: Alterar senha (apenas modo servidor) ou atalho de Backup (desktop) ── */}
      {config.authEnabled ? (
        <div style={{
          background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
          padding: '24px', boxShadow: '0 1px 4px rgba(0,0,0,.04)',
        }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>
            Alterar senha
          </h2>

          <form onSubmit={handleAlterarSenha} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={labelStyle}>Senha atual</label>
              <SenhaInput
                value={senhaAtual} onChange={setSenhaAtual}
                placeholder="••••••••"
                ver={verAtual} onToggle={() => setVerAtual(v => !v)}
              />
            </div>

            <div>
              <label style={labelStyle}>Nova senha</label>
              <SenhaInput
                value={novaSenha} onChange={setNovaSenha}
                placeholder="Mínimo 6 caracteres"
                ver={verNova} onToggle={() => setVerNova(v => !v)}
              />
            </div>

            <div>
              <label style={labelStyle}>Confirmar nova senha</label>
              <SenhaInput
                value={confirmarSenha} onChange={setConfirmarSenha}
                placeholder="Repita a nova senha"
                ver={verConfirmar} onToggle={() => setVerConfirmar(v => !v)}
              />
            </div>

            {msgSenha && <MsgFeedback msg={msgSenha} />}

            <div>
              <button type="submit" disabled={alterando} style={btnPrimaryStyle(alterando)}>
                {alterando ? 'Alterando…' : 'Alterar senha'}
              </button>
            </div>
          </form>
        </div>
      ) : config.backupEnabled ? (
        <div style={{
          background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
          padding: '24px', boxShadow: '0 1px 4px rgba(0,0,0,.04)',
        }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
            Modo Desktop Local
          </h2>
          <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.5, marginBottom: 16 }}>
            Seus dados ficam armazenados exclusivamente neste computador. Não há necessidade de senha neste modo.
          </p>
          <button
            type="button"
            onClick={() => navigate('/backup')}
            style={btnPrimaryStyle(false)}
          >
            💾 Gerenciar Backup Local
          </button>
        </div>
      ) : null}

      </div>
    </div>
  );
}

// ── Subcomponente de input de senha com toggle ─────────────
function SenhaInput({ value, onChange, placeholder, ver, onToggle }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ver: boolean;
  onToggle: () => void;
}) {
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={ver ? 'text' : 'password'}
        value={value}
        onChange={e => onChange(e.target.value)}
        required
        placeholder={placeholder}
        style={{ ...inputStyle, paddingRight: 38 }}
        onFocus={e => (e.target.style.borderColor = '#0588A6')}
        onBlur={e => (e.target.style.borderColor = '#d1d5db')}
      />
      <button
        type="button"
        onClick={onToggle}
        tabIndex={-1}
        title={ver ? 'Ocultar senha' : 'Mostrar senha'}
        style={{
          position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
          background: 'none', border: 'none', cursor: 'pointer',
          fontSize: 15, color: '#9ca3af', padding: '2px 4px', lineHeight: 1,
        }}
        onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.color = '#4b5563')}
        onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.color = '#9ca3af')}
      >
        {ver ? '⊙' : '⊘'}
      </button>
    </div>
  );
}

// ── Subcomponente de feedback ──────────────────────────────
function MsgFeedback({ msg }: { msg: { tipo: 'ok' | 'erro'; texto: string } }) {
  const ok = msg.tipo === 'ok';
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '10px 14px', borderRadius: 8, fontSize: 13,
      background: ok ? '#f0fdf4' : '#fef2f2',
      border: `1px solid ${ok ? '#bbf7d0' : '#fca5a5'}`,
      color: ok ? '#15803d' : '#dc2626',
    }}>
      <span>{ok ? '✓' : '⚠'}</span>
      {msg.texto}
    </div>
  );
}

// ── Estilos reutilizáveis ──────────────────────────────────
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: '#374151', marginBottom: 6,
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px',
  border: '1.5px solid #d1d5db', borderRadius: 9,
  fontSize: 14, color: '#111827', outline: 'none',
  boxSizing: 'border-box', transition: 'border-color 0.15s',
  fontFamily: "'DM Sans', sans-serif",
};

function btnPrimaryStyle(disabled: boolean): React.CSSProperties {
  return {
    padding: '10px 20px', background: disabled ? '#36adc6' : '#025a6e',
    color: 'white', border: 'none', borderRadius: 9,
    fontSize: 13, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'background 0.15s', fontFamily: "'DM Sans', sans-serif",
  };
}
