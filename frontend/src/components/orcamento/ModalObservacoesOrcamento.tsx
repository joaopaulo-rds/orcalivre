// src/components/orcamento/ModalObservacoesOrcamento.tsx
// Modal para editar observações, validade, condições de pagamento e prazo de execução.

import { useState, useEffect } from 'react';
import { cronogramaApi } from '../../lib/api';
import { gerarObservacoesPadrao } from '../../lib/bdi';

export interface ObservacoesOrcamentoPayload {
  validadeDias: number | null;
  condicoesPagamento: string | null;
  prazoExecucao: string | null;
  observacoes: string | null;
}

interface ModalObservacoesOrcamentoProps {
  open: boolean;
  onClose: () => void;
  orcamento: {
    id: string;
    estado?: string | null;
    desonerado?: boolean;
    bdiPercentual?: number | null;
    observacoes?: string | null;
    validadeDias?: number | null;
    condicoesPagamento?: string | null;
    prazoExecucao?: string | null;
  };
  versaoSinapi?: { mes: number; ano: number } | null;
  onSalvar: (dados: ObservacoesOrcamentoPayload) => void;
  salvando?: boolean;
}

export default function ModalObservacoesOrcamento({
  open,
  onClose,
  orcamento,
  versaoSinapi,
  onSalvar,
  salvando = false,
}: ModalObservacoesOrcamentoProps) {
  const [validadeDias, setValidadeDias] = useState('30');
  const [condicoesPagamento, setCondicoesPagamento] = useState('');
  const [prazoExecucao, setPrazoExecucao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [prazoCronograma, setPrazoCronograma] = useState<string | null>(null);

  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : null;

  const textoPadrao = gerarObservacoesPadrao({
    estado: orcamento.estado,
    desonerado: orcamento.desonerado,
    bdiPercentual: orcamento.bdiPercentual,
    sinapiStr,
  });

  useEffect(() => {
    if (!open) return;
    setValidadeDias(String(orcamento.validadeDias ?? 30));
    setCondicoesPagamento(orcamento.condicoesPagamento ?? '');
    setPrazoExecucao(orcamento.prazoExecucao ?? '');
    setObservacoes(orcamento.observacoes?.trim() ? orcamento.observacoes : textoPadrao);
    setPrazoCronograma(null);

    let cancelado = false;
    cronogramaApi.listar(orcamento.id)
      .then(tarefas => {
        if (cancelado || !Array.isArray(tarefas) || tarefas.length === 0) return;
        const inicios = tarefas
          .map(t => (t.dataInicio ? new Date(t.dataInicio).getTime() : NaN))
          .filter(Number.isFinite);
        const fins = tarefas
          .map(t => (t.dataFim ? new Date(t.dataFim).getTime() : NaN))
          .filter(Number.isFinite);

        let dias = 0;
        if (inicios.length > 0 && fins.length > 0) {
          const minIni = Math.min(...inicios);
          const maxFim = Math.max(...fins);
          dias = Math.max(1, Math.ceil((maxFim - minIni) / (1000 * 60 * 60 * 24)));
        } else {
          dias = tarefas
            .filter(t => t.nivel === 2)
            .reduce((acc, t) => acc + Number(t.duracaoDias ?? 0), 0);
        }

        if (dias > 0) {
          const meses = Math.round((dias / 30) * 10) / 10;
          const labelMeses = meses >= 1 ? ` (aprox. ${meses.toLocaleString('pt-BR')} ${meses === 1 ? 'mês' : 'meses'})` : '';
          setPrazoCronograma(`${dias} dias corridos${labelMeses}`);
        }
      })
      .catch(() => null);

    return () => {
      cancelado = true;
    };
  }, [open, orcamento.id, orcamento.validadeDias, orcamento.condicoesPagamento, orcamento.prazoExecucao, orcamento.observacoes, textoPadrao]);

  function handleSalvar() {
    const valNum = parseInt(validadeDias, 10);
    onSalvar({
      validadeDias: Number.isFinite(valNum) && valNum > 0 ? valNum : 30,
      condicoesPagamento: condicoesPagamento.trim() || null,
      prazoExecucao: prazoExecucao.trim() || null,
      observacoes: observacoes.trim() || null,
    });
  }

  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'var(--overlay-bg)', backdropFilter: 'blur(3px)' }}
      />
      <div
        onClick={e => e.stopPropagation()}
        style={{
          position: 'relative', background: 'var(--bg-surface)', borderRadius: 14,
          border: '1px solid var(--border-color)',
          width: '100%', maxWidth: 600, maxHeight: '90vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          boxShadow: 'var(--shadow-modal)',
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        {/* Cabeçalho gradiente azul-petróleo */}
        <div
          style={{
            background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            color: '#ffffff',
            flexShrink: 0,
          }}
        >
          <div style={{
            width: 34, height: 34, borderRadius: 9,
            background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15,
          }}>
            ≡
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Observações e Condições da Proposta</div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.82)' }}>
              Exibidas nos relatórios entregues ao cliente
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.85)', fontSize: 19, cursor: 'pointer', lineHeight: 1 }}
          >
            ✕
          </button>
        </div>

        {/* Corpo */}
        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Validade da proposta */}
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', marginBottom: 6 }}>
              Validade da Proposta (dias)
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="number"
                min="1"
                max="3650"
                value={validadeDias}
                onChange={e => setValidadeDias(e.target.value)}
                style={{
                  width: 96, border: '1px solid var(--input-border)', borderRadius: 8,
                  padding: '8px 10px', fontSize: 13, fontFamily: "'DM Mono', monospace",
                  color: 'var(--input-text)', background: 'var(--input-bg)',
                }}
              />
              {[15, 30, 60].map(dias => {
                const ativo = Number(validadeDias) === dias;
                return (
                  <button
                    key={dias}
                    type="button"
                    onClick={() => setValidadeDias(String(dias))}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: `1.5px solid ${ativo ? '#0588A6' : 'var(--border-strong)'}`,
                      background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-elevated)',
                      color: ativo ? 'var(--text-brand-strong)' : 'var(--text-secondary)',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    {dias} dias
                  </button>
                );
              })}
            </div>
          </div>

          {/* Condições de pagamento */}
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', marginBottom: 6 }}>
              Condições de Pagamento (opcional)
            </label>
            <input
              type="text"
              value={condicoesPagamento}
              onChange={e => setCondicoesPagamento(e.target.value)}
              placeholder="Ex.: 30% entrada + medições quinzenais"
              style={{
                width: '100%', border: '1px solid var(--input-border)', borderRadius: 8,
                padding: '8px 12px', fontSize: 13, color: 'var(--input-text)', background: 'var(--input-bg)',
              }}
            />
          </div>

          {/* Prazo estimado de execução */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                Prazo Estimado de Execução (opcional)
              </label>
              {prazoCronograma && (
                <button
                  type="button"
                  onClick={() => setPrazoExecucao(prazoCronograma)}
                  style={{
                    background: 'var(--bg-brand-soft)', color: 'var(--text-brand-strong)',
                    border: '1px solid var(--info-border)', borderRadius: 6,
                    padding: '3px 9px', fontSize: 11, fontWeight: 600,
                    cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
                  }}
                >
                  Puxar do cronograma
                </button>
              )}
            </div>
            <input
              type="text"
              value={prazoExecucao}
              onChange={e => setPrazoExecucao(e.target.value)}
              placeholder="Ex.: 6 meses"
              style={{
                width: '100%', border: '1px solid var(--input-border)', borderRadius: 8,
                padding: '8px 12px', fontSize: 13, color: 'var(--input-text)', background: 'var(--input-bg)',
              }}
            />
          </div>

          {/* Observações multilinha */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                Observações / Notas da Proposta (1 tópico por linha)
              </label>
              <button
                type="button"
                onClick={() => setObservacoes(textoPadrao)}
                style={{
                  background: 'transparent', color: 'var(--text-brand)',
                  border: 'none', padding: '2px 4px',
                  fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                Restaurar padrão
              </button>
            </div>
            <textarea
              rows={6}
              value={observacoes}
              onChange={e => setObservacoes(e.target.value)}
              placeholder="Digite um tópico por linha..."
              style={{
                width: '100%', border: '1px solid var(--input-border)', borderRadius: 8,
                padding: '10px 12px', fontSize: 12.5, lineHeight: 1.5,
                color: 'var(--input-text)', background: 'var(--input-bg)',
                resize: 'vertical', fontFamily: "'DM Sans', sans-serif",
              }}
            />
          </div>
        </div>

        {/* Rodapé */}
        <div style={{
          padding: '12px 22px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)',
          display: 'flex', justifyContent: 'flex-end', gap: 10, flexShrink: 0,
        }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={salvando}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSalvar}
            disabled={salvando}
            className="btn btn-primary"
            style={{ background: '#0588A6' }}
          >
            {salvando ? 'Salvando...' : 'Salvar Observações'}
          </button>
        </div>
      </div>
    </div>
  );
}
