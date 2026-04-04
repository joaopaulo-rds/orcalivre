/**
 * ItensOrcamentoTable.tsx
 * Tabela de Itens do Orçamento com marcação visual de auto-pareamento
 *
 * Features:
 *   - Badge de confiança (ALTA/MÉDIA/BAIXA/MANUAL) por item
 *   - Tooltip com detalhes do insumo pareado e score
 *   - Botão de re-pareamento manual (abre busca inline)
 *   - Integra com matchingPrecos via /api/matching/busca-livre
 *   - Animações Framer Motion nos badges
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── TYPES ────────────────────────────────────────────────────────────────────

export type Confianca = 'ALTA' | 'MEDIA' | 'BAIXA' | 'MANUAL';

export interface InsumoSugerido {
  id: number;
  codigo: string | null;
  descricao: string;
  unidade: string | null;
  precoUnitario: number | null;
  fonte: string;
  score: number;
  confianca: Confianca;
}

export interface ItemOrcamento {
  id?: number;
  ordem: number;
  grupo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  precoUnitario: number | null;
  precoTotal: number | null;
  insumoId: number | null;
  confiancaMatch: Confianca | null;
  scoreMatch: number | null;
  pareadoAuto: boolean;
  insumoSugerido?: InsumoSugerido | null;
  candidatos?: InsumoSugerido[];
}

// ─── DESIGN TOKENS — Dark Cockpit ─────────────────────────────────────────────

const CORES_CONFIANCA: Record<Confianca, {
  bg: string; border: string; text: string; dot: string; label: string; glow: string;
}> = {
  ALTA:   { bg: 'rgba(16,185,129,0.10)', border: 'rgba(16,185,129,0.40)', text: '#34d399', dot: '#10b981', label: 'Auto-pareado', glow: '0 0 8px rgba(16,185,129,0.4)' },
  MEDIA:  { bg: 'rgba(245,158,11,0.10)', border: 'rgba(245,158,11,0.35)', text: '#fbbf24', dot: '#f59e0b', label: 'Verificar',    glow: '0 0 8px rgba(245,158,11,0.4)' },
  BAIXA:  { bg: 'rgba(249,115,22,0.10)', border: 'rgba(249,115,22,0.35)', text: '#fb923c', dot: '#f97316', label: 'Incerto',      glow: '0 0 8px rgba(249,115,22,0.4)' },
  MANUAL: { bg: 'rgba(239,68,68,0.08)',  border: 'rgba(239,68,68,0.30)',  text: '#f87171', dot: '#ef4444', label: 'Manual',       glow: '0 0 8px rgba(239,68,68,0.4)'  },
};

// ─── MATCH BADGE ──────────────────────────────────────────────────────────────

interface MatchBadgeProps {
  confianca: Confianca;
  score: number;
  insumoSugerido?: InsumoSugerido | null;
  candidatos?: InsumoSugerido[];
  onRePareiar?: (insumo: InsumoSugerido) => void;
  compact?: boolean;
}

export function MatchBadge({
  confianca, score, insumoSugerido, candidatos = [], onRePareiar, compact = false
}: MatchBadgeProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const c = CORES_CONFIANCA[confianca];

  // Fecha tooltip ao clicar fora
  useEffect(() => {
    if (!tooltipOpen) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setTooltipOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [tooltipOpen]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      {/* ── Badge principal ── */}
      <motion.button
        onClick={() => setTooltipOpen(v => !v)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: compact ? 4 : 6,
          padding: compact ? '2px 7px' : '4px 10px',
          background: c.bg,
          border: `1px solid ${c.border}`,
          borderRadius: 99,
          cursor: 'pointer',
          boxShadow: tooltipOpen ? c.glow : 'none',
          transition: 'box-shadow 0.2s',
          outline: 'none',
        }}
      >
        {/* Dot pulsante para ALTA */}
        <div style={{ position: 'relative', width: compact ? 6 : 7, height: compact ? 6 : 7 }}>
          <div style={{
            width: '100%', height: '100%', borderRadius: '50%',
            background: c.dot,
          }} />
          {confianca === 'ALTA' && (
            <motion.div
              animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                position: 'absolute', inset: 0, borderRadius: '50%',
                background: c.dot, pointerEvents: 'none',
              }}
            />
          )}
        </div>

        {!compact && (
          <span style={{ color: c.text, fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
            {c.label}
          </span>
        )}

        {!compact && (
          <span style={{
            color: c.text, opacity: 0.7, fontSize: 10,
            fontFamily: "'JetBrains Mono', monospace",
          }}>
            {(score * 100).toFixed(0)}%
          </span>
        )}
      </motion.button>

      {/* ── Tooltip / Painel de detalhes ── */}
      <AnimatePresence>
        {tooltipOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            style={{
              position: 'absolute', top: 'calc(100% + 8px)', left: 0,
              zIndex: 500, minWidth: 300, maxWidth: 360,
              background: 'linear-gradient(160deg, #14101f 0%, #0f0d1c 100%)',
              border: `1px solid ${c.border}`,
              borderRadius: 12,
              padding: '14px 16px',
              boxShadow: `0 12px 40px rgba(0,0,0,0.6), ${c.glow}`,
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ color: c.text, fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                Confiança {confianca} — {(score * 100).toFixed(1)}%
              </span>
              <div style={{
                width: 40, height: 4, borderRadius: 2,
                background: `linear-gradient(to right, ${c.dot}, transparent)`,
              }} />
            </div>

            {/* Insumo sugerido */}
            {insumoSugerido ? (
              <div style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 8, padding: '10px 12px', marginBottom: 8,
              }}>
                <div style={{ color: '#9ca3af', fontSize: 10, letterSpacing: '0.08em', marginBottom: 4 }}>
                  SINAPI {insumoSugerido.codigo} · {insumoSugerido.fonte}
                </div>
                <div style={{ color: '#e2e8f0', fontSize: 12, lineHeight: 1.4, marginBottom: 6 }}>
                  {insumoSugerido.descricao}
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <span style={{ color: '#0598b8', fontSize: 11 }}>
                    Unidade: {insumoSugerido.unidade ?? '—'}
                  </span>
                  {insumoSugerido.precoUnitario && (
                    <span style={{
                      color: '#34d399', fontSize: 13, fontWeight: 700,
                      fontFamily: "'JetBrains Mono', monospace",
                    }}>
                      R$ {insumoSugerido.precoUnitario.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div style={{
                background: 'rgba(239,68,68,0.06)',
                border: '1px solid rgba(239,68,68,0.2)',
                borderRadius: 8, padding: '10px 12px', marginBottom: 8,
                color: '#f87171', fontSize: 12,
              }}>
                ⚠ Nenhum insumo encontrado automaticamente.
                Use a busca manual para vincular.
              </div>
            )}

            {/* Candidatos alternativos */}
            {candidatos.length > 1 && (
              <div>
                <div style={{ color: '#6b7280', fontSize: 10, letterSpacing: '0.08em', marginBottom: 6 }}>
                  ALTERNATIVAS SUGERIDAS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {candidatos.slice(1).map(cand => (
                    <button
                      key={cand.id}
                      onClick={() => { onRePareiar?.(cand); setTooltipOpen(false); }}
                      style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '7px 10px',
                        background: 'rgba(255,255,255,0.02)',
                        border: '1px solid rgba(255,255,255,0.05)',
                        borderRadius: 6, cursor: 'pointer',
                        transition: 'background 0.15s',
                        textAlign: 'left',
                      }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'rgba(139,92,246,0.1)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.02)')}
                    >
                      <span style={{ color: '#d1d5db', fontSize: 11 }}>
                        {cand.descricao.substring(0, 45)}{cand.descricao.length > 45 ? '…' : ''}
                      </span>
                      <span style={{
                        color: CORES_CONFIANCA[cand.confianca].text,
                        fontSize: 10, fontFamily: "'JetBrains Mono', monospace",
                        marginLeft: 8, flexShrink: 0,
                      }}>
                        {(cand.score * 100).toFixed(0)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Score bar */}
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#4b5563', fontSize: 10, whiteSpace: 'nowrap' }}>Score</span>
              <div style={{ flex: 1, height: 3, background: 'rgba(255,255,255,0.05)', borderRadius: 99 }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${score * 100}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  style={{ height: '100%', borderRadius: 99, background: `linear-gradient(to right, ${c.dot}, ${c.text})` }}
                />
              </div>
              <span style={{ color: '#4b5563', fontSize: 10, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                {score.toFixed(3)}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── BUSCA MANUAL INLINE ──────────────────────────────────────────────────────

interface BuscaManualProps {
  item: ItemOrcamento;
  onSelecionado: (insumo: InsumoSugerido) => void;
  onCancelar: () => void;
}

function BuscaManualInline({ item, onSelecionado, onCancelar }: BuscaManualProps) {
  const [query, setQuery] = useState(item.descricao);
  const [resultados, setResultados] = useState<InsumoSugerido[]>([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  // Debounce 300ms
  useEffect(() => {
    clearTimeout(timerRef.current);
    if (query.trim().length < 2) { setResultados([]); return; }
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res  = await fetch('/api/matching/busca-livre', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, limit: 8 }),
        });
        const json = await res.json();
        if (json.success) setResultados(json.data);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timerRef.current);
  }, [query]);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      style={{
        background: 'rgba(10,8,20,0.95)',
        border: '1px solid rgba(139,92,246,0.3)',
        borderRadius: 12, padding: '12px 14px',
        margin: '6px 0',
      }}
    >
      {/* Campo de busca */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input
          autoFocus
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar insumo no SINAPI..."
          style={{
            flex: 1,
            background: 'rgba(139,92,246,0.08)',
            border: '1px solid rgba(139,92,246,0.3)',
            borderRadius: 8, color: '#f3f4f6',
            padding: '8px 12px', fontSize: 13, outline: 'none',
          }}
        />
        <button
          onClick={onCancelar}
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 8, color: '#6b7280',
            padding: '8px 12px', cursor: 'pointer', fontSize: 12,
          }}
        >
          Cancelar
        </button>
      </div>

      {/* Resultados */}
      {loading && (
        <div style={{ color: '#6b7280', fontSize: 12, padding: '8px 0', textAlign: 'center' }}>
          Buscando…
        </div>
      )}
      {!loading && resultados.length === 0 && query.trim().length >= 2 && (
        <div style={{ color: '#4b5563', fontSize: 12, padding: '8px 0', textAlign: 'center' }}>
          Nenhum resultado encontrado para "{query}"
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
        {resultados.map(r => {
          const c = CORES_CONFIANCA[r.confianca];
          return (
            <button
              key={r.id}
              onClick={() => onSelecionado(r)}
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
              <div style={{ flex: 1 }}>
                <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>
                  SINAPI {r.codigo}
                </div>
                <div style={{ color: '#e2e8f0', fontSize: 12 }}>{r.descricao}</div>
                <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>
                  {r.unidade} {r.precoUnitario ? `· R$ ${r.precoUnitario.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}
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

// ─── STATS BAR ────────────────────────────────────────────────────────────────

interface MatchStatsBarProps {
  total: number;
  alta: number;
  media: number;
  baixa: number;
  manual: number;
  valorEstimado?: number;
}

export function MatchStatsBar({ total, alta, media, baixa, manual, valorEstimado }: MatchStatsBarProps) {
  const pct = (n: number) => total > 0 ? (n / total) * 100 : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        background: 'linear-gradient(135deg, rgba(139,92,246,0.08), rgba(0,0,0,0))',
        border: '1px solid rgba(139,92,246,0.15)',
        borderRadius: 12, padding: '14px 18px',
        display: 'flex', alignItems: 'center', gap: 20,
        flexWrap: 'wrap',
      }}
    >
      {/* Barra de progresso */}
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ color: '#9ca3af', fontSize: 11, letterSpacing: '0.08em' }}>
            PAREAMENTO AUTOMÁTICO
          </span>
          <span style={{ color: '#36adc6', fontSize: 11, fontFamily: 'monospace' }}>
            {alta + media + baixa}/{total}
          </span>
        </div>
        <div style={{ height: 6, background: 'rgba(255,255,255,0.05)', borderRadius: 99, overflow: 'hidden', display: 'flex' }}>
          {[
            { n: alta,   c: '#10b981' },
            { n: media,  c: '#f59e0b' },
            { n: baixa,  c: '#f97316' },
          ].map((seg, i) => (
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
        {[
          { label: 'Alta', count: alta,   c: CORES_CONFIANCA.ALTA.text  },
          { label: 'Média', count: media, c: CORES_CONFIANCA.MEDIA.text },
          { label: 'Baixa', count: baixa, c: CORES_CONFIANCA.BAIXA.text },
          { label: 'Manual', count: manual, c: CORES_CONFIANCA.MANUAL.text },
        ].map(seg => (
          <div key={seg.label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: seg.c }} />
            <span style={{ color: '#9ca3af', fontSize: 11 }}>{seg.label}</span>
            <span style={{ color: seg.c, fontSize: 12, fontFamily: 'monospace', fontWeight: 600 }}>{seg.count}</span>
          </div>
        ))}
      </div>

      {/* Valor estimado */}
      {valorEstimado != null && valorEstimado > 0 && (
        <div style={{ textAlign: 'right' }}>
          <div style={{ color: '#6b7280', fontSize: 10, letterSpacing: '0.08em', marginBottom: 2 }}>ESTIMATIVA</div>
          <div style={{ color: '#34d399', fontSize: 16, fontFamily: 'monospace', fontWeight: 700 }}>
            R$ {valorEstimado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </div>
        </div>
      )}
    </motion.div>
  );
}

// ─── TABELA PRINCIPAL ─────────────────────────────────────────────────────────

interface ItensOrcamentoTableProps {
  itens: ItemOrcamento[];
  onItensChange?: (itens: ItemOrcamento[]) => void;
  readOnly?: boolean;
}

export default function ItensOrcamentoTable({ itens, onItensChange, readOnly = false }: ItensOrcamentoTableProps) {
  const [buscaAbertaIdx, setBuscaAbertaIdx] = useState<number | null>(null);

  const handleRePareiar = useCallback((itemIdx: number, insumo: InsumoSugerido) => {
    if (!onItensChange) return;
    const novosItens = itens.map((item, i) => {
      if (i !== itemIdx) return item;
      return {
        ...item,
        insumoId:      insumo.id,
        precoUnitario: insumo.precoUnitario,
        precoTotal:    item.quantidade && insumo.precoUnitario
          ? parseFloat((item.quantidade * insumo.precoUnitario).toFixed(2))
          : null,
        confiancaMatch: 'ALTA' as Confianca, // Usuário escolheu → alta confiança
        scoreMatch:     insumo.score,
        pareadoAuto:    false,               // não foi automático
        insumoSugerido: insumo,
      };
    });
    onItensChange(novosItens);
    setBuscaAbertaIdx(null);
  }, [itens, onItensChange]);

  // Agrupa itens por grupo
  const grupos = [...new Set(itens.map(i => i.grupo ?? 'SEM GRUPO'))];

  // Stats globais
  const stats = {
    total:  itens.length,
    alta:   itens.filter(i => i.confiancaMatch === 'ALTA').length,
    media:  itens.filter(i => i.confiancaMatch === 'MEDIA').length,
    baixa:  itens.filter(i => i.confiancaMatch === 'BAIXA').length,
    manual: itens.filter(i => !i.confiancaMatch || i.confiancaMatch === 'MANUAL').length,
    valorEstimado: itens.reduce((s, i) => s + (i.precoTotal ?? 0), 0),
  };

  if (itens.length === 0) return (
    <div style={{ textAlign: 'center', padding: '40px 20px', color: '#4b5563' }}>
      Nenhum item no orçamento ainda.
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Stats de pareamento */}
      {itens.some(i => i.confiancaMatch) && (
        <MatchStatsBar {...stats} />
      )}

      {/* Tabela por grupos */}
      {grupos.map(grupo => {
        const itensGrupo = itens.map((item, idx) => ({ item, idx })).filter(({ item }) => (item.grupo ?? 'SEM GRUPO') === grupo);

        return (
          <div key={grupo}>
            {/* Cabeçalho do grupo */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '8px 0', marginBottom: 4,
            }}>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.05)' }} />
              <span style={{ color: '#6b7280', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                {grupo}
              </span>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.05)' }} />
            </div>

            {/* Linhas */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {itensGrupo.map(({ item, idx }) => {
                const conf = item.confiancaMatch;
                const cor  = conf ? CORES_CONFIANCA[conf] : null;
                const isManual = !conf || conf === 'MANUAL';
                const buscaAberta = buscaAbertaIdx === idx;

                return (
                  <motion.div
                    key={idx}
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.02 }}
                  >
                    {/* Linha principal */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto auto auto auto',
                      gap: 12, alignItems: 'center',
                      padding: '10px 14px',
                      background: cor ? cor.bg : 'rgba(255,255,255,0.02)',
                      border: `1px solid ${cor ? cor.border : 'rgba(255,255,255,0.05)'}`,
                      borderRadius: buscaAberta ? '10px 10px 0 0' : 10,
                      transition: 'background 0.2s, border-color 0.2s',
                    }}>
                      {/* Descrição */}
                      <div>
                        <div style={{ color: '#e2e8f0', fontSize: 13, marginBottom: 2 }}>
                          {item.descricao}
                        </div>
                        {item.insumoSugerido && (
                          <div style={{ color: '#6b7280', fontSize: 11 }}>
                            {item.insumoSugerido.codigo} · {item.insumoSugerido.descricao.substring(0, 50)}
                            {item.insumoSugerido.descricao.length > 50 ? '…' : ''}
                          </div>
                        )}
                      </div>

                      {/* Qtd · Un */}
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ color: '#d1d5db', fontSize: 13, fontFamily: 'monospace' }}>
                          {item.quantidade?.toLocaleString('pt-BR') ?? '—'}
                        </div>
                        <div style={{ color: '#6b7280', fontSize: 11 }}>{item.unidade ?? '—'}</div>
                      </div>

                      {/* Preço unit */}
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>Unit.</div>
                        <div style={{
                          color: item.precoUnitario ? '#36adc6' : '#4b5563',
                          fontSize: 13, fontFamily: 'monospace',
                        }}>
                          {item.precoUnitario
                            ? `R$ ${item.precoUnitario.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                            : '—'
                          }
                        </div>
                      </div>

                      {/* Total */}
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 2 }}>Total</div>
                        <div style={{
                          color: item.precoTotal ? '#34d399' : '#4b5563',
                          fontSize: 13, fontFamily: 'monospace', fontWeight: item.precoTotal ? 600 : 400,
                        }}>
                          {item.precoTotal
                            ? `R$ ${item.precoTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                            : '—'
                          }
                        </div>
                      </div>

                      {/* Badge + ações */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {conf && (
                          <MatchBadge
                            confianca={conf}
                            score={item.scoreMatch ?? 0}
                            insumoSugerido={item.insumoSugerido}
                            candidatos={item.candidatos}
                            onRePareiar={ins => handleRePareiar(idx, ins)}
                          />
                        )}
                        {!readOnly && (
                          <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={() => setBuscaAbertaIdx(buscaAberta ? null : idx)}
                            title="Buscar insumo manualmente"
                            style={{
                              width: 26, height: 26,
                              background: buscaAberta ? 'rgba(139,92,246,0.2)' : 'rgba(255,255,255,0.04)',
                              border: `1px solid ${buscaAberta ? 'rgba(139,92,246,0.5)' : 'rgba(255,255,255,0.07)'}`,
                              borderRadius: 6, cursor: 'pointer',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              color: buscaAberta ? '#36adc6' : '#6b7280',
                              fontSize: 13, transition: 'all 0.15s',
                            }}
                          >
                            🔍
                          </motion.button>
                        )}
                      </div>
                    </div>

                    {/* Busca manual expandida */}
                    <AnimatePresence>
                      {buscaAberta && (
                        <BuscaManualInline
                          item={item}
                          onSelecionado={ins => handleRePareiar(idx, ins)}
                          onCancelar={() => setBuscaAbertaIdx(null)}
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

      {/* Rodapé com total geral */}
      {stats.valorEstimado > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            display: 'flex', justifyContent: 'flex-end', alignItems: 'center',
            padding: '12px 14px',
            borderTop: '1px solid rgba(139,92,246,0.2)',
            gap: 16,
          }}
        >
          <span style={{ color: '#6b7280', fontSize: 12, letterSpacing: '0.08em' }}>
            TOTAL ESTIMADO ({itens.filter(i => i.precoTotal).length}/{itens.length} itens com preço)
          </span>
          <span style={{
            color: '#34d399', fontSize: 20, fontFamily: 'monospace', fontWeight: 800,
            textShadow: '0 0 20px rgba(52,211,153,0.4)',
          }}>
            R$ {stats.valorEstimado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </span>
        </motion.div>
      )}
    </div>
  );
}
