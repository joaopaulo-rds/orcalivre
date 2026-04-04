import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { salvarToken } from '../lib/auth';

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
      background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #013a47 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'DM Sans', 'Inter', sans-serif",
      padding: '24px',
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: 20,
        padding: '48px 40px',
        width: '100%',
        maxWidth: 420,
        boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 56,
            height: 56,
            background: '#025a6e',
            borderRadius: 14,
            fontSize: 28,
            marginBottom: 14,
          }}>
            🏗
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#1e1b4b', letterSpacing: -0.5 }}>
            ObrasMais
          </div>
          <div style={{ fontSize: 14, color: '#6b7280', marginTop: 4 }}>
            Gestão de Orçamentos de Obras
          </div>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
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
                border: '1.5px solid #d1d5db',
                borderRadius: 10,
                fontSize: 15,
                color: '#111827',
                outline: 'none',
                boxSizing: 'border-box',
                transition: 'border-color 0.15s',
              }}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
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
                  border: '1.5px solid #d1d5db',
                  borderRadius: 10,
                  fontSize: 15,
                  color: '#111827',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 0.15s',
                }}
                onFocus={e => (e.target.style.borderColor = '#0588A6')}
                onBlur={e => (e.target.style.borderColor = '#d1d5db')}
              />
              <button
                type="button"
                onClick={() => setVerSenha(v => !v)}
                style={{
                  position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 16, color: '#9ca3af', padding: '2px 4px', lineHeight: 1,
                }}
                onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.color = '#4b5563')}
                onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.color = '#9ca3af')}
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
              background: bloqueado ? '#fff7ed' : '#fef2f2',
              border: `1px solid ${bloqueado ? '#fed7aa' : '#fca5a5'}`,
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 18,
              fontSize: 13,
              color: bloqueado ? '#c2410c' : '#dc2626',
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

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 12, color: '#9ca3af' }}>
          Acesso restrito. Solicite um convite ao administrador.
        </div>
      </div>
    </div>
  );
}
