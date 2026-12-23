import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { salvarToken } from '../lib/auth';
import OrcaLivreLogo from '../components/OrcaLivreLogo';

export default function CadastroPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [nome, setNome]         = useState('');
  const [senha, setSenha]       = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro]         = useState('');
  const [carregando, setCarregando] = useState(false);

  // Token ausente — link inválido
  if (!token) {
    return (
      <div style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #012b36 0%, #025a6e 50%, #013a47 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'DM Sans', 'Inter', sans-serif",
      }}>
        <div style={{
          background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 20, padding: '48px 40px',
          maxWidth: 400, textAlign: 'center',
          boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
        }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔗</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-brand-strong)', marginBottom: 8 }}>
            Link inválido
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            Este link de convite é inválido ou está incompleto. Solicite um novo convite ao administrador.
          </div>
        </div>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    if (senha !== confirmar) {
      setErro('As senhas não coincidem');
      return;
    }
    if (senha.length < 6) {
      setErro('A senha deve ter pelo menos 6 caracteres');
      return;
    }

    setCarregando(true);
    try {
      const res = await api.post('/auth/cadastro', { token, nome, senha });
      salvarToken(res.data.token);
      navigate('/orcamentos', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? 'Erro ao criar conta';
      setErro(msg);
    } finally {
      setCarregando(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '11px 14px',
    border: '1.5px solid var(--input-border)',
    background: 'var(--input-bg)',
    borderRadius: 10,
    fontSize: 15,
    color: 'var(--input-text)',
    outline: 'none',
    boxSizing: 'border-box',
  };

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
            Criar sua conta
          </div>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Nome da empresa
            </label>
            <input
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value)}
              placeholder="Ex: Construtora Silva"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = 'var(--input-border)')}
            />
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Senha
            </label>
            <input
              type="password"
              value={senha}
              onChange={e => setSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = 'var(--input-border)')}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Confirmar senha
            </label>
            <input
              type="password"
              value={confirmar}
              onChange={e => setConfirmar(e.target.value)}
              placeholder="Repita a senha"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#0588A6')}
              onBlur={e => (e.target.style.borderColor = 'var(--input-border)')}
            />
          </div>

          {/* Mensagem de erro */}
          {erro && (
            <div style={{
              background: 'var(--red-bg)',
              border: '1px solid var(--red-border)',
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 18,
              fontSize: 13,
              color: 'var(--red-text)',
            }}>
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
              fontFamily: 'inherit',
            }}
            onMouseEnter={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#013a47'; }}
            onMouseLeave={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#025a6e'; }}
          >
            {carregando ? 'Criando conta…' : 'Criar conta'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 13, color: 'var(--text-muted)' }}>
          Já tem conta?{' '}
          <a href="/login" style={{ color: 'var(--text-brand)', fontWeight: 600, textDecoration: 'none' }}>
            Entrar
          </a>
        </div>
      </div>
    </div>
  );
}
