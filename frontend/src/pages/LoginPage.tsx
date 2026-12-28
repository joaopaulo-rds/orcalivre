import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { salvarToken } from '../lib/auth';
import OrcaLivreLogo from '../components/OrcaLivreLogo';

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail]       = useState('');
  const [senha, setSenha]       = useState('');
  const [erro, setErro]         = useState('');
  const [bloqueado, setBloqueado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [verSenha, setVerSenha]     = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setBloqueado(false);
    setCarregando(true);

    try {
      const res = await api.post('/auth/login', { email, senha });
      salvarToken(res.data.token);
      navigate('/orcamentos', { replace: true });
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? 'Erro ao conectar com o servidor';
      if (status === 403) setBloqueado(true);
      setErro(msg);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #012b36 0%, #025a6e 50%, #013a47 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'DM Sans', 'Inter', sans-serif",
      padding: '24px',
    }}>
      <div style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: 20,
        padding: '48px 40px',
        width: '100%',
        maxWidth: 420,
        boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <OrcaLivreLogo
            size={56}
            style={{ margin: '0 auto 14px', boxShadow: '0 8px 20px rgba(2,77,94,0.28)', borderRadius: 14 }}
          />
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-brand-strong)', letterSpacing: -0.5 }}>
            OrçaLivre
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 4 }}>
            Gestão de Orçamentos de Obras
          </div>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              E-mail
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="seu@email.com"
              required
              style={{
                width: '100%',
                padding: '11px 14px',
                border: '1.5px solid var(--input-border)',
                background: 'var(--input-bg)',
                borderRadius: 10,
                fontSize: 15,
                color: 'var(--input-text)',
                outline: 'none',
                boxSizing: 'border-box',
                transition: 'border-color 0.15s',
              }}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = 'var(--input-border)')}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Senha
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={verSenha ? 'text' : 'password'}
                value={senha}
                onChange={e => setSenha(e.target.value)}
                placeholder="••••••••"
                required
                style={{
                  width: '100%',
                  padding: '11px 40px 11px 14px',
                  border: '1.5px solid var(--input-border)',
                  background: 'var(--input-bg)',
                  borderRadius: 10,
                  fontSize: 15,
                  color: 'var(--input-text)',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 0.15s',
                }}
                onFocus={e => (e.target.style.borderColor = '#0588A6')}
                onBlur={e => (e.target.style.borderColor = 'var(--input-border)')}
              />
              <button
                type="button"
                onClick={() => setVerSenha(v => !v)}
                style={{
                  position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 16, color: 'var(--text-faint)', padding: '2px 4px', lineHeight: 1,
                }}
                onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)')}
                onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.color = 'var(--text-faint)')}
                tabIndex={-1}
                title={verSenha ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {verSenha ? '⊙' : '⊘'}
              </button>
            </div>
          </div>

          {/* Mensagem de erro */}
          {erro && (
            <div style={{
              background: bloqueado ? 'var(--amber-bg)' : 'var(--red-bg)',
              border: `1px solid ${bloqueado ? 'var(--amber-border)' : 'var(--red-border)'}`,
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 18,
              fontSize: 13,
              color: bloqueado ? 'var(--amber-text)' : 'var(--red-text)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}>
              <span style={{ flexShrink: 0 }}>{bloqueado ? '🚫' : '⚠'}</span>
              {erro}
            </div>
          )}

          <button
            type="submit"
            disabled={carregando}
            style={{
              width: '100%',
              padding: '13px',
              background: carregando ? '#36adc6' : '#025a6e',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontSize: 15,
              fontWeight: 700,
              cursor: carregando ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s',
              fontFamily: 'inherit',
            }}
            onMouseEnter={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#013a47'; }}
            onMouseLeave={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#025a6e'; }}
          >
            {carregando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 12, color: 'var(--text-faint)' }}>
          Acesso restrito. Solicite um convite ao administrador.
        </div>
      </div>
    </div>
  );
}
