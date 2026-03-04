/**
 * MatchingReview.tsx
 * Modal de Revisão do Matching Automático SINAPI
 *
 * Fluxo:
 *   matching → review → saving → done
 *
 * Recebe os EstimativaItem[] do CalculadoraWizard, roda o matching
 * automático, permite re-pareamento manual por item e salva no banco.
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useParearItens, useBuscaLivre, useSalvarMatchingOrcamento } from '../hooks/useMatching';
import type {
  EstimativaItem,
  MatchResultado,
  BuscaLivreResultado,
  ConfiancaMatch,
} from '../lib/api';

// ─── Design tokens (alinhados com ItensOrcamentoTable) ─────

const CORES: Record<ConfiancaMatch, {
  bg: string; border: string; text: string; dot: string; label: string;
}> = {
  ALTA:   { bg: 'rgba(16,185,129,0.10)',  border: 'rgba(16,185,129,0.40)',  text: '#34d399', dot: '#10b981', label: 'Alta'   },
  MEDIA:  { bg: 'rgba(245,158,11,0.10)',  border: 'rgba(245,158,11,0.35)',  text: '#fbbf24', dot: '#f59e0b', label: 'Média'  },
  BAIXA:  { bg: 'rgba(249,115,22,0.10)',  border: 'rgba(249,115,22,0.35)',  text: '#fb923c', dot: '#f97316', label: 'Baixa'  },
  MANUAL: { bg: 'rgba(239,68,68,0.08)',   border: 'rgba(239,68,68,0.30)',   text: '#f87171', dot: '#ef4444', label: 'Manual' },
};

const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

// ─── Phase ──────────────────────────────────────────────────

type Phase = 'matching' | 'review' | 'saving' | 'done' | 'error';

// ─── ConfiancaBadge ─────────────────────────────────────────

function ConfiancaBadge({ confianca, score }: { confianca: ConfiancaMatch; score: number }) {
  const c = CORES[confianca];
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 9px',
      background: c.bg,
      border: `1px solid ${c.border}`,
      borderRadius: 99,
      whiteSpace: 'nowrap',
      flexShrink: 0,
    }}>
      <div style={{ width: 6, height: 6, borderRadius: '50%', background: c.dot }} />
      <span style={{ color: c.text, fontSize: 11, fontWeight: 600 }}>{c.label}</span>
      <span style={{ color: c.text, opacity: 0.65, fontSize: 10, fontFamily: 'monospace' }}>
        {(score * 100).toFixed(0)}%
      </span>
    </div>
  );
}

// ─── InlineSearch ────────────────────────────────────────────

interface InlineSearchProps {
  initialQuery: string;
  onSelect: (r: BuscaLivreResultado) => void;
  onCancel: () => void;
}

function InlineSearch({ initialQuery, onSelect, onCancel }: InlineSearchProps) {
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedQuery(query), 280);
    return () => clearTimeout(timerRef.current);
  }, [query]);

  const { data, isFetching } = useBuscaLivre(debouncedQuery, 8);
  const resultados = data?.data ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      style={{
        background: 'rgba(10,8,20,0.95)',
        border: '1px solid rgba(139,92,246,0.3)',
        borderRadius: '0 0 10px 10px',
        padding: '12px 14px',
        borderTop: 'none',
      }}
    >
      {/* Campo de busca */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input
          autoFocus
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar insumo SINAPI…"
          style={{
            flex: 1,
            background: 'rgba(139,92,246,0.08)',
            border: '1px solid rgba(139,92,246,0.3)',
            borderRadius: 8, color: '#f3f4f6',
            padding: '8px 12px', fontSize: 13, outline: 'none',
          }}
          onFocus={e => (e.target.style.borderColor = 'rgba(139,92,246,0.7)')}
          onBlur={e => (e.target.style.borderColor = 'rgba(139,92,246,0.3)')}
        />
        <button
          onClick={onCancel}
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 8, color: '#6b7280',
            padding: '8px 12px', cursor: 'pointer', fontSize: 12,
          }}
        >
          Cancelar
        </button>
      </div>

      {/* Estados */}
      {isFetching && (
        <div style={{ color: '#6b7280', fontSize: 12, padding: '6px 0', textAlign: 'center' }}>
          Buscando…
        </div>
      )}
      {!isFetching && debouncedQuery.trim().length >= 2 && resultados.length === 0 && (
        <div style={{ color: '#4b5563', fontSize: 12, padding: '6px 0', textAlign: 'center' }}>
          Nenhum resultado para "{debouncedQuery}"
        </div>
      )}

      {/* Resultados */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto' }}>
        {resultados.map(r => {
          const c = CORES[r.confianca];
          return (
            <button
              key={r.id}
              onClick={() => onSelect(r)}
              style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
                padding: '8px 10px',
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.05)',
                borderRadius: 8, cursor: 'pointer', textAlign: 'left',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(139,92,246,0.1)'; e.currentTarget.style.borderColor = 'rgba(139,92,246,0.3)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'; }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>
                  SINAPI {r.codigo ?? '—'}
                </div>
                <div style={{ color: '#e2e8f0', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.descricao}
                </div>
                <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>
                  {r.unidade ?? '—'}{r.precoUnitario ? ` · R$ ${fmt(r.precoUnitario)}` : ''}
                </div>
              </div>
              <span style={{
                color: c.text, fontSize: 10, fontFamily: 'monospace',
                background: c.bg, border: `1px solid ${c.border}`,
                padding: '2px 6px', borderRadius: 99, marginLeft: 8, flexShrink: 0,
              }}>
                {(r.score * 100).toFixed(0)}%
              </span>
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}

// ─── StatsPanel ──────────────────────────────────────────────

function StatsPanel({ resultados }: { resultados: MatchResultado[] }) {
  const total  = resultados.length;
  const alta   = resultados.filter(r => r.confianca === 'ALTA').length;
  const media  = resultados.filter(r => r.confianca === 'MEDIA').length;
  const baixa  = resultados.filter(r => r.confianca === 'BAIXA').length;
  const manual = resultados.filter(r => r.confianca === 'MANUAL').length;
  const valor  = resultados.reduce((s, r) => s + (r.precoTotal ?? 0), 0);
  const pct    = (n: number) => total > 0 ? (n / total) * 100 : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        background: 'linear-gradient(135deg, rgba(139,92,246,0.08), rgba(0,0,0,0))',
        border: '1px solid rgba(139,92,246,0.15)',
        borderRadius: 12, padding: '14px 18px',
        display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center',
      }}
    >
      {/* Barra de progresso */}
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ color: '#9ca3af', fontSize: 11, letterSpacing: '0.08em' }}>PAREAMENTO</span>
          <span style={{ color: '#a78bfa', fontSize: 11, fontFamily: 'monospace' }}>
            {alta + media + baixa}/{total}
          </span>
        </div>
        <div style={{ height: 5, background: 'rgba(255,255,255,0.05)', borderRadius: 99, overflow: 'hidden', display: 'flex' }}>
          {([
            { n: alta,  c: '#10b981' },
            { n: media, c: '#f59e0b' },
            { n: baixa, c: '#f97316' },
          ] as { n: number; c: string }[]).map((seg, i) => (
            <motion.div
              key={i}
              initial={{ width: 0 }}
              animate={{ width: `${pct(seg.n)}%` }}
              transition={{ duration: 0.6, delay: i * 0.1 }}
              style={{ height: '100%', background: seg.c }}
            />
          ))}
        </div>
      </div>

      {/* Legenda */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {([
          ['Alta',   alta,   CORES.ALTA.text],
          ['Média',  media,  CORES.MEDIA.text],
          ['Baixa',  baixa,  CORES.BAIXA.text],
          ['Manual', manual, CORES.MANUAL.text],
        ] as [string, number, string][]).map(([label, count, color]) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
            <span style={{ color: '#9ca3af', fontSize: 11 }}>{label}</span>
            <span style={{ color, fontSize: 12, fontFamily: 'monospace', fontWeight: 600 }}>{count}</span>
          </div>
        ))}
      </div>

      {/* Estimativa */}
      {valor > 0 && (
        <div style={{ textAlign: 'right', marginLeft: 'auto' }}>
          <div style={{ color: '#6b7280', fontSize: 10, letterSpacing: '0.08em', marginBottom: 2 }}>ESTIMATIVA</div>
          <div style={{ color: '#34d399', fontSize: 16, fontFamily: 'monospace', fontWeight: 700 }}>
            R$ {fmt(valor)}
          </div>
        </div>
      )}
    </motion.div>
  );
}

// ─── Spinner utilitário ─────────────────────────────────────

function Spinner({ size = 36, color = '#8b5cf6' }: { size?: number; color?: string }) {
  return (
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
      style={{
        width: size, height: size, borderRadius: '50%',
        border: `${size < 24 ? 2 : 3}px solid rgba(255,255,255,0.1)`,
        borderTopColor: color,
      }}
    />
  );
}

// ─── Props ───────────────────────────────────────────────────

export interface MatchingReviewProps {
  /** UUID do orçamento onde os itens serão salvos */
  orcamentoId: string;
  /** Itens gerados pelo CalculadoraWizard */
  itens: EstimativaItem[];
  /** Chamado após salvar com sucesso → fecha/navega */
  onConfirmed: () => void;
  /** Chamado ao clicar em "Voltar" → retorna ao Wizard */
  onBack: () => void;
}

// ─── Main Component ─────────────────────────────────────────

export default function MatchingReview({
  orcamentoId,
  itens,
  onConfirmed,
  onBack,
}: MatchingReviewProps) {
  const [phase, setPhase]                 = useState<Phase>('matching');
  const [errorMsg, setErrorMsg]           = useState<string | null>(null);
  const [resultados, setResultados]       = useState<MatchResultado[]>([]);
  const [buscaAbertaIdx, setBuscaAbertaIdx] = useState<number | null>(null);

  const parear = useParearItens();
  const salvar = useSalvarMatchingOrcamento(orcamentoId);

  // ── Executa matching ───────────────────────────────────────
  const runMatching = () => {
    setPhase('matching');
    setErrorMsg(null);
    setBuscaAbertaIdx(null);
    parear.mutate({ itens }, {
      onSuccess: data => {
        setResultados(data.data.resultados);
        setPhase('review');
      },
      onError: (err: Error) => {
        setErrorMsg(err.message);
        setPhase('error');
      },
    });
  };

  // Roda automaticamente ao montar
  useEffect(() => { runMatching(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Re-pareamento manual (frontend-only) ───────────────────
  // Constrói o MatchResultado localmente para evitar dependência
  // do endpoint /pareiar-manual (que usa Number(uuid) no backend).
  const handleReparear = (idx: number, candidato: BuscaLivreResultado) => {
    setResultados(prev => prev.map((r, i) => {
      if (i !== idx) return r;
      const preco = candidato.precoUnitario;
      const qtd   = r.item.quantidade;
      return {
        ...r,
        pareado:   true,
        confianca: 'ALTA' as ConfiancaMatch,
        score:     1.0,
        insumoSugerido: {
          id:            candidato.id,
          codigo:        candidato.codigo,
          descricao:     candidato.descricao,
          unidade:       candidato.unidade,
          precoUnitario: preco,
          fonte:         candidato.fonte,
          mes:           null,
          estado:        null,
        },
        precoTotal: qtd && preco ? parseFloat((qtd * preco).toFixed(2)) : null,
        candidatos: [],
      };
    }));
    setBuscaAbertaIdx(null);
  };

  // ── Salva no banco ─────────────────────────────────────────
  const handleSalvar = () => {
    setPhase('saving');
    setErrorMsg(null);
    salvar.mutate({ resultados, substituirExistentes: true }, {
      onSuccess: () => setPhase('done'),
      onError: (err: Error) => {
        setErrorMsg(err.message);
        setPhase('review');
      },
    });
  };

  // ── Derived state ──────────────────────────────────────────
  const grupos        = [...new Set(resultados.map(r => r.item.grupo ?? 'SEM GRUPO'))];
  const totalComPreco = resultados.filter(r => r.precoTotal != null).length;
  const isBusy        = phase === 'matching' || phase === 'saving';

  // ── Render ─────────────────────────────────────────────────
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000, padding: 20,
      }}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.92, opacity: 0, y: 20 }}
        transition={{ type: 'spring', stiffness: 340, damping: 30 }}
        style={{
          width: '100%', maxWidth: 760,
          maxHeight: '90vh',
          background: 'linear-gradient(160deg, #0f0a1a 0%, #0d0d18 100%)',
          border: '1px solid rgba(139,92,246,0.2)',
          borderRadius: 20,
          overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
          boxShadow: '0 25px 80px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
      >
        {/* ══ HEADER ════════════════════════════════════════════ */}
        <div style={{
          padding: '20px 24px',
          background: 'linear-gradient(180deg, rgba(139,92,246,0.08) 0%, transparent 100%)',
          borderBottom: '1px solid rgba(255,255,255,0.05)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexShrink: 0,
        }}>
          <div>
            <div style={{ color: '#6b7280', fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 4 }}>
              MATCHING AUTOMÁTICO SINAPI
            </div>
            <h2 style={{ color: '#f3f4f6', fontSize: 18, fontWeight: 700, margin: 0 }}>
              {phase === 'matching' && 'Pareando itens…'}
              {phase === 'review'   && `Revisão — ${resultados.length} itens`}
              {phase === 'saving'   && 'Salvando itens…'}
              {phase === 'done'     && 'Itens adicionados!'}
              {phase === 'error'    && 'Erro no matching'}
            </h2>
          </div>

          {!isBusy && phase !== 'done' && (
            <button
              onClick={onBack}
              style={{
                background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 8, color: '#6b7280', cursor: 'pointer', fontSize: 13,
                padding: '6px 14px', transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.color = '#f3f4f6'; e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = '#6b7280'; e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
            >
              ← Voltar
            </button>
          )}
        </div>

        {/* ══ CONTEÚDO ══════════════════════════════════════════ */}
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* ── Fase: matching ── */}
          {phase === 'matching' && (
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              gap: 20, padding: '40px 0',
            }}>
              <Spinner size={48} />
              <div style={{ textAlign: 'center' }}>
                <div style={{ color: '#e2e8f0', fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
                  Analisando {itens.length} {itens.length === 1 ? 'item' : 'itens'}…
                </div>
                <div style={{ color: '#6b7280', fontSize: 13 }}>
                  Algoritmo Stem-5 + Jaccard + Edit Distance contra base SINAPI
                </div>
              </div>
            </div>
          )}

          {/* ── Fase: error ── */}
          {phase === 'error' && (
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 16,
            }}>
              <div style={{
                background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
                borderRadius: 12, padding: '20px 24px', maxWidth: 400, textAlign: 'center',
              }}>
                <div style={{ color: '#f87171', fontSize: 15, fontWeight: 600, marginBottom: 8 }}>
                  ⚠ Não foi possível parear os itens
                </div>
                <div style={{ color: '#9ca3af', fontSize: 13 }}>{errorMsg}</div>
              </div>
              <button
                onClick={runMatching}
                style={{
                  background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.4)',
                  borderRadius: 8, color: '#a78bfa', cursor: 'pointer',
                  padding: '10px 22px', fontSize: 13, fontWeight: 500,
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(139,92,246,0.25)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(139,92,246,0.15)'; }}
              >
                Tentar novamente
              </button>
            </div>
          )}

          {/* ── Fase: done ── */}
          {phase === 'done' && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              style={{
                flex: 1, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 18,
              }}
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.1 }}
                style={{
                  width: 72, height: 72, borderRadius: '50%',
                  background: 'rgba(52,211,153,0.12)',
                  border: '2px solid rgba(52,211,153,0.5)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 0 40px rgba(52,211,153,0.2)',
                }}
              >
                <svg width="30" height="24" viewBox="0 0 30 24" fill="none">
                  <path d="M2 12l9 9 17-19" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </motion.div>

              <div style={{ textAlign: 'center' }}>
                <div style={{ color: '#34d399', fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
                  {resultados.length} {resultados.length === 1 ? 'item adicionado' : 'itens adicionados'} ao orçamento!
                </div>
                <div style={{ color: '#6b7280', fontSize: 13 }}>
                  {totalComPreco} com preço estimado
                  {resultados.length - totalComPreco > 0 && ` · ${resultados.length - totalComPreco} sem correspondência`}
                </div>
              </div>

              <motion.button
                whileHover={{ scale: 1.03, boxShadow: '0 8px 30px rgba(139,92,246,0.4)' }}
                whileTap={{ scale: 0.97 }}
                onClick={onConfirmed}
                style={{
                  padding: '13px 32px',
                  background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                  border: 'none', borderRadius: 10,
                  color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
                  boxShadow: '0 4px 20px rgba(124,58,237,0.35)',
                }}
              >
                Ver Orçamento →
              </motion.button>
            </motion.div>
          )}

          {/* ── Fases: review + saving ── */}
          {(phase === 'review' || phase === 'saving') && resultados.length > 0 && (
            <>
              <StatsPanel resultados={resultados} />

              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  style={{
                    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                    borderRadius: 8, padding: '10px 14px',
                    color: '#f87171', fontSize: 12,
                  }}
                >
                  ⚠ {errorMsg}
                </motion.div>
              )}

              {/* Lista por grupos */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {grupos.map(grupo => {
                  const itensGrupo = resultados
                    .map((r, idx) => ({ r, idx }))
                    .filter(({ r }) => (r.item.grupo ?? 'SEM GRUPO') === grupo);

                  return (
                    <div key={grupo}>
                      {/* Cabeçalho do grupo */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                        <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.05)' }} />
                        <span style={{
                          color: '#6b7280', fontSize: 10,
                          letterSpacing: '0.12em', textTransform: 'uppercase', whiteSpace: 'nowrap',
                        }}>
                          {grupo}
                        </span>
                        <span style={{
                          color: '#374151', fontSize: 10, fontFamily: 'monospace',
                          background: 'rgba(255,255,255,0.04)',
                          padding: '1px 6px', borderRadius: 99,
                        }}>
                          {itensGrupo.length}
                        </span>
                        <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.05)' }} />
                      </div>

                      {/* Linhas */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {itensGrupo.map(({ r, idx }) => {
                          const cor        = CORES[r.confianca];
                          const buscaAberta = buscaAbertaIdx === idx;

                          return (
                            <motion.div
                              key={idx}
                              layout
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: idx * 0.015 }}
                            >
                              {/* ─ Linha principal ─ */}
                              <div style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr auto auto auto auto',
                                gap: 12, alignItems: 'center',
                                padding: '10px 14px',
                                background: cor.bg,
                                border: `1px solid ${cor.border}`,
                                borderRadius: buscaAberta ? '10px 10px 0 0' : 10,
                                transition: 'border-color 0.2s',
                              }}>
                                {/* Descrição + insumo sugerido */}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ color: '#e2e8f0', fontSize: 13, marginBottom: r.insumoSugerido ? 2 : 0 }}>
                                    {r.item.descricao}
                                  </div>
                                  {r.insumoSugerido ? (
                                    <div style={{
                                      color: '#6b7280', fontSize: 11,
                                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                    }}>
                                      {r.insumoSugerido.codigo} · {r.insumoSugerido.descricao}
                                    </div>
                                  ) : (
                                    <div style={{ color: '#4b5563', fontSize: 11 }}>
                                      Nenhum insumo encontrado — use a busca manual
                                    </div>
                                  )}
                                </div>

                                {/* Qtd / Unidade */}
                                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div style={{ color: '#d1d5db', fontSize: 13, fontFamily: 'monospace' }}>
                                    {r.item.quantidade?.toLocaleString('pt-BR') ?? '—'}
                                  </div>
                                  <div style={{ color: '#6b7280', fontSize: 11 }}>
                                    {r.item.unidade ?? '—'}
                                  </div>
                                </div>

                                {/* Preço unitário */}
                                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>Unit.</div>
                                  <div style={{
                                    fontSize: 13, fontFamily: 'monospace',
                                    color: r.insumoSugerido?.precoUnitario ? '#a78bfa' : '#4b5563',
                                  }}>
                                    {r.insumoSugerido?.precoUnitario
                                      ? `R$ ${fmt(r.insumoSugerido.precoUnitario)}`
                                      : '—'}
                                  </div>
                                </div>

                                {/* Total */}
                                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>Total</div>
                                  <div style={{
                                    fontSize: 13, fontFamily: 'monospace',
                                    color: r.precoTotal ? '#34d399' : '#4b5563',
                                    fontWeight: r.precoTotal ? 600 : 400,
                                  }}>
                                    {r.precoTotal ? `R$ ${fmt(r.precoTotal)}` : '—'}
                                  </div>
                                </div>

                                {/* Badge + botão re-parear */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <ConfiancaBadge confianca={r.confianca} score={r.score} />
                                  {phase === 'review' && (
                                    <motion.button
                                      whileHover={{ scale: 1.1 }}
                                      whileTap={{ scale: 0.9 }}
                                      onClick={() => setBuscaAbertaIdx(buscaAberta ? null : idx)}
                                      title="Buscar insumo manualmente"
                                      style={{
                                        width: 26, height: 26,
                                        background: buscaAberta
                                          ? 'rgba(139,92,246,0.2)'
                                          : 'rgba(255,255,255,0.04)',
                                        border: `1px solid ${buscaAberta
                                          ? 'rgba(139,92,246,0.5)'
                                          : 'rgba(255,255,255,0.07)'}`,
                                        borderRadius: 6, cursor: 'pointer',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        color: buscaAberta ? '#a78bfa' : '#6b7280',
                                        fontSize: 13, transition: 'all 0.15s',
                                        flexShrink: 0,
                                      }}
                                    >
                                      🔍
                                    </motion.button>
                                  )}
                                </div>
                              </div>

                              {/* ─ Busca manual expandida ─ */}
                              <AnimatePresence>
                                {buscaAberta && (
                                  <InlineSearch
                                    initialQuery={r.item.descricao}
                                    onSelect={candidato => handleReparear(idx, candidato)}
                                    onCancel={() => setBuscaAbertaIdx(null)}
                                  />
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* ══ FOOTER ════════════════════════════════════════════ */}
        {(phase === 'review' || phase === 'saving') && (
          <div style={{
            padding: '14px 24px',
            borderTop: '1px solid rgba(255,255,255,0.05)',
            background: 'rgba(0,0,0,0.2)',
            display: 'flex', gap: 12, alignItems: 'center',
            flexShrink: 0,
          }}>
            <span style={{ color: '#6b7280', fontSize: 12, flex: 1 }}>
              {totalComPreco} de {resultados.length} itens com preço estimado
            </span>

            <button
              onClick={onBack}
              disabled={isBusy}
              style={{
                padding: '10px 18px',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10, color: '#9ca3af',
                cursor: isBusy ? 'not-allowed' : 'pointer',
                fontSize: 14, fontWeight: 500,
                opacity: isBusy ? 0.4 : 1,
                transition: 'opacity 0.15s',
              }}
            >
              ← Voltar
            </button>

            <motion.button
              whileHover={phase === 'review' ? { scale: 1.02, boxShadow: '0 8px 30px rgba(139,92,246,0.4)' } : {}}
              whileTap={phase === 'review' ? { scale: 0.97 } : {}}
              onClick={phase === 'review' ? handleSalvar : undefined}
              disabled={isBusy}
              style={{
                padding: '10px 22px',
                background: phase === 'saving'
                  ? 'rgba(139,92,246,0.25)'
                  : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                border: 'none', borderRadius: 10,
                color: '#fff', fontSize: 14, fontWeight: 600,
                cursor: phase === 'saving' ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', gap: 8,
                boxShadow: phase === 'review' ? '0 4px 20px rgba(124,58,237,0.3)' : 'none',
                transition: 'background 0.2s',
              }}
            >
              {phase === 'saving' ? (
                <>
                  <Spinner size={16} color="white" />
                  Salvando…
                </>
              ) : (
                <>
                  <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                    <path d="M2 7.5l4 4 7-8" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Confirmar {resultados.length} itens
                </>
              )}
            </motion.button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
