// src/pages/NovoOrcamentoPage.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { orcamentosApi, clientesApi } from '../lib/api';

const ESTADOS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO',
  'MA','MT','MS','MG','PA','PB','PR','PE','PI',
  'RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

const baseInput: React.CSSProperties = {
  width: '100%',
  background: 'rgba(139,92,246,0.06)',
  border: '1px solid rgba(139,92,246,0.2)',
  borderRadius: 10,
  color: '#f3f4f6',
  padding: '12px 14px',
  fontSize: 14,
  outline: 'none',
  transition: 'border-color 0.2s, box-shadow 0.2s',
  fontFamily: 'inherit',
  boxSizing: 'border-box' as const,
};

const focusedExtra: React.CSSProperties = {
  borderColor: 'rgba(139,92,246,0.7)',
  boxShadow: '0 0 0 3px rgba(139,92,246,0.1)',
};

const selectExtra: React.CSSProperties = {
  appearance: 'none' as const,
  cursor: 'pointer',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%238b5cf6' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 14px center',
  paddingRight: 40,
};

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label style={{
      display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 700,
      letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8,
    }}>
      {children}
      {required && <span style={{ color: '#f87171', marginLeft: 4 }}>*</span>}
    </label>
  );
}

function SectionDivider({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0' }}>
      <div style={{ flex: 1, height: 1, background: 'linear-gradient(to right, rgba(139,92,246,0.3), transparent)' }} />
      <span style={{ color: '#8b5cf6', fontSize: 10, fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
        {children}
      </span>
      <div style={{ flex: 1, height: 1, background: 'linear-gradient(to left, rgba(139,92,246,0.3), transparent)' }} />
    </div>
  );
}

export default function NovoOrcamentoPage() {
  const navigate = useNavigate();

  const [nome, setNome]             = useState('');
  const [clienteId, setClienteId]   = useState('');
  const [estado, setEstado]         = useState('GO');
  const [desonerado, setDesonerado] = useState(false);
  const [tipoPCI, setTipoPCI]       = useState(true);
  const [focused, setFocused]       = useState<string | null>(null);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const { data: clientesData } = useQuery({
    queryKey: ['clientes', 'dropdown'],
    queryFn:  () => clientesApi.listar(),
    staleTime: 60_000,
  });
  const clientes = clientesData?.data ?? [];

  const inputStyle = (id: string): React.CSSProperties => ({
    ...baseInput,
    ...(focused === id ? focusedExtra : {}),
  });

  const selectStyle = (id: string): React.CSSProperties => ({
    ...inputStyle(id),
    ...selectExtra,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const orc = await orcamentosApi.criar({
        nome: nome.trim(),
        tipoObra: 'NAO_DEFINIDO',
        clienteId: clienteId || null,
        estado: estado || null,
        desonerado,
        tipoPCI,
      } as Parameters<typeof orcamentosApi.criar>[0] & { tipoPCI?: boolean });
      navigate(`/orcamentos/${orc.id}`);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Erro ao criar orçamento.');
      setLoading(false);
    }
  };

  const canSubmit = nome.trim().length > 0 && !loading;

  return (
    <div style={{
      minHeight: '100vh', background: '#080312',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24, fontFamily: "'DM Sans', 'Inter', system-ui, sans-serif",
      position: 'relative', overflow: 'hidden',
    }}>
      <div style={{
        position: 'fixed', inset: 0, pointerEvents: 'none',
        backgroundImage: 'linear-gradient(rgba(124,58,237,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(124,58,237,0.04) 1px,transparent 1px)',
        backgroundSize: '40px 40px',
      }} />
      <div style={{
        position: 'fixed', top: -180, left: '50%', transform: 'translateX(-50%)',
        width: 700, height: 400,
        background: 'radial-gradient(ellipse, rgba(91,33,182,0.14) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 26 }}
        style={{ width: '100%', maxWidth: 520, position: 'relative', zIndex: 1 }}
      >
        <button
          onClick={() => navigate('/orcamentos')}
          style={{
            background: 'none', border: 'none', color: '#6b7280', fontSize: 13,
            cursor: 'pointer', marginBottom: 20, padding: '4px 0',
            display: 'inline-flex', alignItems: 'center', gap: 6,
            transition: 'color 0.15s', fontFamily: 'inherit',
          }}
          onMouseEnter={e => (e.currentTarget.style.color = '#a78bfa')}
          onMouseLeave={e => (e.currentTarget.style.color = '#6b7280')}
        >
          ← Voltar para Orçamentos
        </button>

        <div style={{
          background: 'linear-gradient(160deg, #0f0a1a 0%, #0d0d18 100%)',
          border: '1px solid rgba(139,92,246,0.2)', borderRadius: 20, overflow: 'hidden',
          boxShadow: '0 24px 80px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}>
          <div style={{
            padding: '24px 28px 20px',
            background: 'linear-gradient(180deg, rgba(139,92,246,0.08) 0%, transparent 100%)',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div style={{
                width: 40, height: 40,
                background: 'linear-gradient(135deg, rgba(139,92,246,0.3), rgba(79,70,229,0.2))',
                border: '1px solid rgba(139,92,246,0.3)', borderRadius: 12,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20,
              }}>🏗</div>
              <div>
                <div style={{ color: '#6b7280', fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 3 }}>
                  NOVO ORÇAMENTO
                </div>
                <h1 style={{ color: '#f3f4f6', fontSize: 20, fontWeight: 700, margin: 0, letterSpacing: -0.3 }}>
                  Criar Orçamento
                </h1>
              </div>
            </div>
            <p style={{ color: '#6b7280', fontSize: 13, margin: 0, lineHeight: 1.5 }}>
              Preencha os dados básicos. O orçamento será aberto imediatamente após a criação.
            </p>
          </div>

          <form onSubmit={handleSubmit} style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>

            <SectionDivider>Identificação</SectionDivider>

            <div>
              <FieldLabel required>Nome do Orçamento</FieldLabel>
              <input
                type="text" value={nome} onChange={e => setNome(e.target.value)}
                placeholder="Ex: Casa Residencial — João Silva"
                required autoFocus
                style={inputStyle('nome')}
                onFocus={() => setFocused('nome')}
                onBlur={() => setFocused(null)}
              />
            </div>

            <div>
              <FieldLabel>Cliente</FieldLabel>
              <select
                value={clienteId} onChange={e => setClienteId(e.target.value)}
                style={selectStyle('cliente')}
                onFocus={() => setFocused('cliente')}
                onBlur={() => setFocused(null)}
              >
                <option value="" style={{ background: '#1a1025' }}>— Sem cliente —</option>
                {clientes.map(c => (
                  <option key={c.id} value={c.id} style={{ background: '#1a1025' }}>{c.nome}</option>
                ))}
              </select>
              {clientes.length === 0 && (
                <div style={{ color: '#4b5563', fontSize: 11, marginTop: 5 }}>
                  Nenhum cliente cadastrado.{' '}
                  <button type="button" onClick={() => navigate('/clientes')}
                    style={{ background: 'none', border: 'none', color: '#8b5cf6', cursor: 'pointer', fontSize: 11, padding: 0, fontFamily: 'inherit' }}>
                    Cadastrar cliente →
                  </button>
                </div>
              )}
            </div>

            <SectionDivider>Tipo de Orçamento</SectionDivider>

            {/* Tipo PCI ou Livre */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                { value: true, label: 'PCI Caixa', desc: '20 capítulos fixos da Caixa', icon: '🏦' },
                { value: false, label: 'Livre', desc: 'Capítulos personalizados', icon: '📋' },
              ].map(opt => (
                <div
                  key={String(opt.value)}
                  onClick={() => setTipoPCI(opt.value)}
                  style={{
                    padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                    border: `1.5px solid ${tipoPCI === opt.value ? 'rgba(139,92,246,0.6)' : 'rgba(255,255,255,0.08)'}`,
                    background: tipoPCI === opt.value ? 'rgba(139,92,246,0.12)' : 'rgba(255,255,255,0.02)',
                    transition: 'all 0.2s',
                  }}
                >
                  <div style={{ fontSize: 20, marginBottom: 6 }}>{opt.icon}</div>
                  <div style={{ color: tipoPCI === opt.value ? '#c4b5fd' : '#9ca3af', fontSize: 13, fontWeight: 600 }}>
                    {opt.label}
                  </div>
                  <div style={{ color: '#4b5563', fontSize: 11, marginTop: 3 }}>{opt.desc}</div>
                </div>
              ))}
            </div>

            {tipoPCI && (
              <div style={{
                background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.15)',
                borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#7c6fa0', lineHeight: 1.5,
              }}>
                ℹ Os 20 capítulos da planilha PCI da Caixa serão criados automaticamente no orçamento.
              </div>
            )}

            <SectionDivider>Localização e Preços</SectionDivider>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <FieldLabel>Estado (UF)</FieldLabel>
                <select
                  value={estado} onChange={e => setEstado(e.target.value)}
                  style={selectStyle('estado')}
                  onFocus={() => setFocused('estado')}
                  onBlur={() => setFocused(null)}
                >
                  {ESTADOS.map(uf => (
                    <option key={uf} value={uf} style={{ background: '#1a1025' }}>{uf}</option>
                  ))}
                </select>
              </div>

              <div>
                <FieldLabel>Tabela SINAPI</FieldLabel>
                <div
                  role="checkbox" aria-checked={desonerado} tabIndex={0}
                  onClick={() => setDesonerado(v => !v)}
                  onKeyDown={e => e.key === ' ' && setDesonerado(v => !v)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '12px 14px', height: 46,
                    background: desonerado ? 'rgba(139,92,246,0.12)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${desonerado ? 'rgba(139,92,246,0.45)' : 'rgba(255,255,255,0.08)'}`,
                    borderRadius: 10, cursor: 'pointer', transition: 'all 0.2s',
                    userSelect: 'none', outline: 'none',
                  }}
                >
                  <span style={{ color: desonerado ? '#c4b5fd' : '#9ca3af', fontSize: 13, fontWeight: 500 }}>
                    {desonerado ? 'Com desoneração' : 'Sem desoneração'}
                  </span>
                  <div style={{
                    width: 36, height: 20, borderRadius: 10, flexShrink: 0,
                    background: desonerado ? '#7c3aed' : 'rgba(255,255,255,0.1)',
                    position: 'relative', transition: 'background 0.2s',
                  }}>
                    <div style={{
                      position: 'absolute', top: 3,
                      left: desonerado ? 19 : 3,
                      width: 14, height: 14, borderRadius: '50%',
                      background: desonerado ? '#fff' : '#6b7280',
                      transition: 'left 0.2s',
                      boxShadow: desonerado ? '0 0 6px rgba(139,92,246,0.8)' : 'none',
                    }} />
                  </div>
                </div>
                <div style={{ color: '#4b5563', fontSize: 10, marginTop: 5 }}>
                  {desonerado ? 'INSS sobre faturamento' : 'INSS sobre folha de pagamento'}
                </div>
              </div>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  style={{
                    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                    borderRadius: 10, padding: '10px 14px', color: '#f87171', fontSize: 13,
                  }}
                >
                  ⚠ {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="submit" disabled={!canSubmit}
              whileHover={canSubmit ? { scale: 1.02, boxShadow: '0 8px 30px rgba(139,92,246,0.4)' } : {}}
              whileTap={canSubmit ? { scale: 0.98 } : {}}
              style={{
                width: '100%', padding: '14px', marginTop: 4,
                background: !canSubmit ? 'rgba(139,92,246,0.15)' : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                border: 'none', borderRadius: 12,
                color: !canSubmit ? 'rgba(255,255,255,0.35)' : '#fff',
                fontSize: 15, fontWeight: 700, letterSpacing: '0.03em',
                cursor: !canSubmit ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                boxShadow: canSubmit ? '0 4px 20px rgba(124,58,237,0.3)' : 'none',
                transition: 'background 0.2s, color 0.2s, box-shadow 0.2s',
                fontFamily: 'inherit',
              }}
            >
              {loading ? (
                <>
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                    style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.25)', borderTopColor: 'white' }}
                  />
                  Criando orçamento…
                </>
              ) : (
                <>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path d="M9 2v14M2 9h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
                  </svg>
                  Criar Orçamento
                </>
              )}
            </motion.button>

            <p style={{ color: '#374151', fontSize: 12, textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
              Salvo automaticamente como <strong style={{ color: '#4b5563' }}>Rascunho</strong>.
            </p>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
