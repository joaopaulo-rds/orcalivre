import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { salvarToken } from '../lib/auth';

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
        background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4c1d95 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'DM Sans', 'Inter', sans-serif",
      }}>
        <div style={{
          background: '#fff', borderRadius: 20, padding: '48px 40px',
          maxWidth: 400, textAlign: 'center',
          boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
        }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔗</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e1b4b', marginBottom: 8 }}>
            Link inválido
          </div>
          <div style={{ fontSize: 14, color: '#6b7280' }}>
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
    border: '1.5px solid #d1d5db',
    borderRadius: 10,
    fontSize: 15,
    color: '#111827',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4c1d95 100%)',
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
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 56, height: 56, background: '#5b21b6', borderRadius: 14,
            fontSize: 28, marginBottom: 14,
          }}>
            🏗
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#1e1b4b', letterSpacing: -0.5 }}>
            ObrasMais
          </div>
          <div style={{ fontSize: 14, color: '#6b7280', marginTop: 4 }}>
            Criar sua conta
          </div>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
              Nome da empresa
            </label>
            <input
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value)}
              placeholder="Ex: Construtora Silva"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#7c3aed')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
              Senha
            </label>
            <input
              type="password"
              value={senha}
              onChange={e => setSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#7c3aed')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
              Confirmar senha
            </label>
            <input
              type="password"
              value={confirmar}
              onChange={e => setConfirmar(e.target.value)}
              placeholder="Repita a senha"
              required
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#7c3aed')}
              onBlur={e => (e.target.style.borderColor = '#d1d5db')}
            />
          </div>

          {/* Mensagem de erro */}
          {erro && (
            <div style={{
              background: '#fef2f2',
              border: '1px solid #fca5a5',
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 18,
              fontSize: 13,
              color: '#dc2626',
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
              background: carregando ? '#a78bfa' : '#5b21b6',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontSize: 15,
              fontWeight: 700,
              cursor: carregando ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit',
            }}
            onMouseEnter={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#4c1d95'; }}
            onMouseLeave={e => { if (!carregando) (e.target as HTMLButtonElement).style.background = '#5b21b6'; }}
          >
            {carregando ? 'Criando conta…' : 'Criar conta'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 13, color: '#6b7280' }}>
          Já tem conta?{' '}
          <a href="/login" style={{ color: '#7c3aed', fontWeight: 600, textDecoration: 'none' }}>
            Entrar
          </a>
        </div>
      </div>
    </div>
  );
}
