// src/pages/OrcamentoPage.tsx
// ============================================================
// Tela de Orçamento — Integrada com Backend via React Query
// ============================================================

import { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PDFDownloadLink } from '@react-pdf/renderer';
import OrcamentoPDF from '../components/OrcamentoPDF';
import {
  useOrcamento,
  useAtualizarOrcamento,
  useEditarItem,
  useAdicionarItem,
  useExcluirItem,
  useVincularInsumo,
  useRenumerar,
  useInsumos,
} from '../hooks/useOrcamento';
import type { OrcamentoItem, OrcamentoItemNode, Insumo } from '../lib/api';

// ═══════════════════════════════════════════════════════════
// UTILITÁRIOS
// ═══════════════════════════════════════════════════════════
const fmt = (v: number | null | undefined) =>
  v == null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtMoeda = (v: number | null | undefined) => v == null ? '—' : `R$ ${fmt(v)}`;

function calcCapituloTotal(cap: OrcamentoItemNode): number {
  return (cap.filhos ?? []).reduce(
    (s, g) => s + (g.filhos ?? []).reduce((si, i) => si + Number(i.total ?? 0), 0),
    0
  );
}

function flattenTree(nodes: OrcamentoItemNode[], depth = 0): Array<OrcamentoItemNode & { depth: number }> {
  const result: Array<OrcamentoItemNode & { depth: number }> = [];
  for (const node of nodes) {
    result.push({ ...node, depth });
    if (node.filhos?.length) result.push(...flattenTree(node.filhos, depth + 1));
  }
  return result;
}

// Debounce hook para a busca SINAPI
function useDebounce<T>(value: T, ms: number): T {
  const [deb, setDeb] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDeb(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return deb;
}

// ═══════════════════════════════════════════════════════════
// SUB-COMPONENTES
// ═══════════════════════════════════════════════════════════

// ─── Célula editável inline ────────────────────────────────
function EditCell({
  value, onSave, align = 'right', prefix = '',
}: {
  value: number | null; onSave: (v: number) => void;
  align?: 'left' | 'right'; prefix?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  const start = () => {
    setRaw(value != null ? String(value).replace('.', ',') : '');
    setEditing(true);
    setTimeout(() => ref.current?.select(), 10);
  };

  const commit = () => {
    const n = parseFloat(raw.replace(',', '.'));
    if (!isNaN(n) && n !== value) onSave(n);
    setEditing(false);
  };

  if (editing) return (
    <input
      ref={ref} value={raw}
      onChange={e => setRaw(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
      className="edit-input"
      style={{ textAlign: align, fontFamily: "'DM Mono', monospace" }}
    />
  );

  return (
    <span className="edit-cell" onClick={start} title="Clique para editar"
      style={{ justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
      {prefix}{value != null ? fmt(value) : <span style={{ color: '#94a3b8' }}>—</span>}
    </span>
  );
}

// ─── Painel lateral SINAPI ─────────────────────────────────
function SinapiPanel({
  open, onClose, onAdd, selectedItemId,
}: {
  open: boolean; onClose: () => void;
  onAdd: (insumo: Insumo) => void;
  selectedItemId: string | null;
}) {
  const [busca, setBusca] = useState('');
  const buscaDeb = useDebounce(busca, 350);
  const { data, isFetching } = useInsumos(buscaDeb);
  const insumos = data?.data ?? [];

  // Bug #9: fechar com Escape — overlay NÃO fecha ao clicar (tabela deve permanecer clicável)
  useEffect(() => {
    if (!open) return;
    const handle = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [open, onClose]);

  return (
    <>
      {/* overlay: apenas visual (sem onClick) — pointer-events:none no CSS */}
      <div className={`sinapi-overlay ${open ? 'open' : ''}`} />
      <aside className={`sinapi-panel ${open ? 'open' : ''}`}>
        <div className="sinapi-header">
          <div>
            <div className="sinapi-title">Base SINAPI</div>
            <div className="sinapi-sub">Pesquise e adicione insumos ao orçamento</div>
          </div>
          <button className="sinapi-close" onClick={onClose}>✕</button>
        </div>

        {!selectedItemId && (
          <div className="sinapi-tip">
            ⓘ Selecione uma linha no orçamento antes de adicionar um insumo.
          </div>
        )}

        <div className="sinapi-search-wrap">
          <span className="sinapi-search-icon">⌕</span>
          <input
            className="sinapi-search"
            placeholder="Código ou descrição (mín. 2 caracteres)..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            autoFocus={open}
          />
          {busca && <button className="sinapi-clear" onClick={() => setBusca('')}>✕</button>}
        </div>

        <div className="sinapi-count">
          {isFetching
            ? 'Buscando...'
            : buscaDeb.length < 2
            ? 'Digite para buscar na base de insumos'
            : `${insumos.length} insumos encontrados`
          }
        </div>

        <div className="sinapi-list">
          {isFetching && (
            <div className="sinapi-loading">
              {[...Array(4)].map((_, i) => <div key={i} className="sinapi-skeleton" />)}
            </div>
          )}
          {!isFetching && insumos.map(s => (
            <div key={s.id} className="sinapi-item">
              <div className="sinapi-item-top">
                <span className="sinapi-codigo">{s.codigo}</span>
                <span className="sinapi-fonte">{s.fonte}/{s.estado ?? 'BR'}</span>
              </div>
              <div className="sinapi-item-desc">{s.descricao}</div>
              <div className="sinapi-item-bottom">
                <div>
                  <div className="sinapi-preco">{fmtMoeda(s.precoDesonerado)} <span style={{ fontSize: 10, color: '#94a3b8' }}>desonerado</span></div>
                  {s.precoNaoDesonerado && (
                    <div style={{ fontSize: 11, color: '#64748b' }}>{fmtMoeda(s.precoNaoDesonerado)} / {s.unidade}</div>
                  )}
                </div>
                <button
                  className={`sinapi-add-btn ${!selectedItemId ? 'disabled' : ''}`}
                  onClick={() => selectedItemId && onAdd(s)}
                  title={selectedItemId ? 'Adicionar ao item selecionado' : 'Selecione um item primeiro'}
                  disabled={!selectedItemId}
                >
                  {selectedItemId ? '+ Vincular' : 'Selecione linha'}
                </button>
              </div>
            </div>
          ))}
          {!isFetching && buscaDeb.length >= 2 && insumos.length === 0 && (
            <div className="sinapi-empty">
              <div style={{ fontSize: 24, marginBottom: 8 }}>🔍</div>
              Nenhum insumo encontrado para "{buscaDeb}"
            </div>
          )}
          {!isFetching && buscaDeb.length < 2 && (
            <div className="sinapi-empty">
              <div style={{ fontSize: 32, marginBottom: 8 }}>📋</div>
              Busque por código SINAPI, TCPO ou descrição do serviço
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

// ─── Toast notifications ───────────────────────────────────
type ToastItem = { id: number; msg: string; type: 'success' | 'error' | 'info' };

function Toast({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="toast-container">
      {toasts.map(t => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <span className="toast-icon">{t.type === 'success' ? '✓' : t.type === 'error' ? '✕' : 'ℹ'}</span>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// ─── Skeleton loader ───────────────────────────────────────
function TableSkeleton() {
  return (
    <div className="skeleton-wrap">
      {[...Array(12)].map((_, i) => (
        <div key={i} className="skeleton-row" style={{ opacity: 1 - i * 0.06 }}>
          <div className="skel" style={{ width: 60 }} />
          <div className="skel" style={{ width: `${20 + Math.random() * 40}%` }} />
          <div className="skel" style={{ width: 36 }} />
          <div className="skel" style={{ width: 70, marginLeft: 'auto' }} />
          <div className="skel" style={{ width: 90 }} />
          <div className="skel" style={{ width: 100 }} />
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// PÁGINA PRINCIPAL
// ═══════════════════════════════════════════════════════════
export default function OrcamentoPage() {
  const { id: orcamentoId = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // ─── Queries ──────────────────────────────────────────────
  const { data: orc, isLoading, isError, error } = useOrcamento(orcamentoId);

  // ─── Mutations ────────────────────────────────────────────
  const editarItem    = useEditarItem(orcamentoId);
  const adicionarItem = useAdicionarItem(orcamentoId);
  const excluirItem   = useExcluirItem(orcamentoId);
  const vincularInsumo = useVincularInsumo(orcamentoId);
  const atualizarOrc  = useAtualizarOrcamento(orcamentoId);
  const renumerar     = useRenumerar(orcamentoId);

  // ─── UI state ─────────────────────────────────────────────
  const [collapsed, setCollapsed]   = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sinapiOpen, setSinapiOpen] = useState(false);
  const [bdiEdit, setBdiEdit]       = useState(false);
  const [toasts, setToasts]         = useState<ToastItem[]>([]);
  const toastRef   = useRef(0);
  // ─── Estado de edição inline da descrição ─────────────────
  const [editRowId, setEditRowId]   = useState<string | null>(null);
  const [editValue, setEditValue]   = useState('');
  // Ref para cancelar o onBlur quando Escape é pressionado
  const editCancelledRef            = useRef(false);
  // Ref para abrir edição automática no capítulo recém-criado (Bug #14)
  const pendingEditRef              = useRef<string | null>(null);

  const toast = useCallback((msg: string, type: ToastItem['type'] = 'success') => {
    const id = ++toastRef.current;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3500);
  }, []);

  const toggleCollapse = (id: string) =>
    setCollapsed(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // ─── Handlers ─────────────────────────────────────────────
  const handleEditItem = useCallback((itemId: string, field: 'quantidade' | 'precoUnitario', value: number) => {
    editarItem.mutate(
      { itemId, data: { [field]: value } },
      { onError: (e: any) => toast(e.message, 'error') }
    );
  }, [editarItem, toast]);

  const handleVincularInsumo = useCallback((insumo: Insumo) => {
    if (!selectedId) { toast('Selecione uma linha no orçamento primeiro', 'info'); return; }
    vincularInsumo.mutate(
      { itemId: selectedId, insumo, desonerado: orc?.desonerado ?? true },
      {
        // Toast só dispara após onSuccess do hook atualizar o cache (setQueryData)
        onSuccess: () => toast(`SINAPI ${insumo.codigo} vinculado com sucesso`, 'success'),
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
    // Painel permanece aberto para permitir vincular mais insumos em sequência
  }, [selectedId, vincularInsumo, orc?.desonerado, toast]);

  const handleExcluirItem = useCallback((itemId: string) => {
    excluirItem.mutate(itemId, {
      onSuccess: () => { toast('Item excluído', 'info'); setSelectedId(null); },
      onError: (e: any) => toast(e.message, 'error'),
    });
  }, [excluirItem, toast]);

  const handleBdiChange = useCallback((novosBdi: number) => {
    atualizarOrc.mutate(
      { bdiPercentual: novosBdi },
      {
        onSuccess: () => toast(`BDI atualizado para ${novosBdi.toFixed(2)}%`),
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [atualizarOrc, toast]);

  const handleRenumerar = useCallback(() => {
    renumerar.mutate(undefined, {
      onSuccess: () => toast('Códigos renumerados automaticamente'),
      onError: (e: any) => toast(e.message, 'error'),
    });
  }, [renumerar, toast]);

  const handleAdicionarCapitulo = useCallback(() => {
    adicionarItem.mutate(
      { nivel: 1, descricao: 'NOVO CAPÍTULO' },
      {
        // Guarda o ID para abrir edição automática quando a árvore atualizar (Bug #14)
        onSuccess: (item: OrcamentoItem) => { pendingEditRef.current = item.id; },
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [adicionarItem, toast]);

  // Confirma a edição inline da descrição e salva no backend
  const commitEdit = useCallback((rowId: string, origDesc: string, value: string) => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== origDesc) {
      editarItem.mutate(
        { itemId: rowId, data: { descricao: trimmed } },
        { onError: (e: any) => toast(e.message, 'error') }
      );
    }
    setEditRowId(null);
    setEditValue('');
  }, [editarItem, toast]);

  // ─── Flatten tree com filtro de collapse ──────────────────
  const arvore   = orc?.arvore ?? [];
  const allFlat  = flattenTree(arvore);
  const totalAtual = arvore.reduce((s, c) => s + calcCapituloTotal(c), 0);
  const bdi      = Number(orc?.bdiPercentual ?? 0);
  const totalComBdi = totalAtual * (1 + bdi / 100);

  // Bug #14: quando um novo capítulo é criado, abrir automaticamente em modo de edição
  useEffect(() => {
    if (!pendingEditRef.current) return;
    const found = allFlat.find(r => r.id === pendingEditRef.current);
    if (found) {
      setEditRowId(found.id);
      setEditValue(found.descricao);
      pendingEditRef.current = null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFlat.length]);

  const skipSet = new Set<string>();
  const visibleRows: Array<OrcamentoItemNode & { depth: number }> = [];
  for (const row of allFlat) {
    if (skipSet.has(row.parentId ?? '')) { skipSet.add(row.id); continue; }
    visibleRows.push(row);
    if (collapsed.has(row.id) && row.filhos?.length) skipSet.add(row.id);
  }

  // ─── Loading / Error states ────────────────────────────────
  if (isLoading) return (
    <div className="app">
      <SidebarStatic />
      <div className="main">
        <div className="topbar">
          <div className="topbar-left">
            <div className="skel" style={{ width: 200, height: 18 }} />
          </div>
        </div>
        <div style={{ padding: 24 }}><TableSkeleton /></div>
      </div>
    </div>
  );

  if (isError) return (
    <div className="app">
      <SidebarStatic />
      <div className="main" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', padding: 40 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Erro ao carregar orçamento</div>
          <div style={{ color: '#64748b', marginBottom: 24 }}>{(error as Error)?.message}</div>
          <button className="btn btn-primary" onClick={() => navigate('/orcamentos')}>
            ← Voltar para orçamentos
          </button>
        </div>
      </div>
    </div>
  );

  // ─── Render ────────────────────────────────────────────────
  return (
    <>
      <style>{CSS}</style>

      <div className="app">
        <SidebarStatic activeRoute="orcamentos" />

        <div className="main">
          {/* Topbar */}
          <div className="topbar">
            <div className="topbar-left">
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/orcamentos')} style={{ padding: '4px 8px' }}>←</button>
              <div className="topbar-breadcrumb">
                <span style={{ cursor: 'pointer' }} onClick={() => navigate('/orcamentos')}>Orçamentos</span>
                <span>›</span>
              </div>
              <div className="topbar-title">{orc?.nome}</div>
              <span className={`status-badge status-${orc?.status?.toLowerCase()}`}>
                <span className="status-dot" />
                {orc?.status === 'RASCUNHO' ? 'Rascunho'
                  : orc?.status === 'APROVADO' ? 'Aprovado'
                  : orc?.status === 'ENVIADO' ? 'Enviado' : orc?.status}
              </span>
            </div>
            <div className="topbar-actions">
              <button className="btn btn-ghost btn-sm" onClick={handleRenumerar} disabled={renumerar.isPending}>
                {renumerar.isPending ? '⏳' : '↺'} Renumerar
              </button>
              <PDFDownloadLink
                document={
                  <OrcamentoPDF
                    orc={orc!}
                    arvore={arvore}
                    totalAtual={totalAtual}
                    bdi={bdi}
                    totalComBdi={totalComBdi}
                  />
                }
                fileName={`orcamento_${orc!.nome.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`}
                style={{ textDecoration: 'none' }}
              >
                {({ loading }) => (
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={loading}
                    onClick={!loading ? () => toast('PDF gerado ✓') : undefined}
                  >
                    {loading ? '⏳ Gerando...' : '⇓ PDF'}
                  </button>
                )}
              </PDFDownloadLink>
              <button className="btn btn-outline btn-sm" onClick={() => setSinapiOpen(true)}>
                ⊕ Base SINAPI
              </button>
              <button className="btn btn-ghost btn-sm" onClick={handleAdicionarCapitulo} disabled={adicionarItem.isPending}>
                + Capítulo
              </button>
              {orc?.status === 'APROVADO' ? (
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => atualizarOrc.mutate({ status: 'RASCUNHO' }, { onSuccess: () => toast('Orçamento reaberto como rascunho') })}
                  disabled={atualizarOrc.isPending}
                >
                  ↩ Reabrir
                </button>
              ) : (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => atualizarOrc.mutate({ status: 'APROVADO' }, { onSuccess: () => toast('Orçamento aprovado! ✓') })}
                  disabled={atualizarOrc.isPending}
                >
                  ✓ Aprovar
                </button>
              )}
            </div>
          </div>

          {/* Info bar */}
          <div className="infobar">
            <div className="infobar-block">
              <div className="infobar-label">Cliente</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--slate-800)' }}>
                {orc?.cliente?.nome ?? '— Sem cliente —'}
              </div>
              <div className="infobar-sub">{orc?.estado ?? 'BR'} · {orc?.desonerado ? 'Desonerado' : 'Não desonerado'}</div>
            </div>
            <div className="infobar-block">
              <div className="infobar-label">Total sem BDI</div>
              <div className="infobar-value">{fmtMoeda(totalAtual)}</div>
              <div className="infobar-sub">
                {arvore.length} cap. · {visibleRows.filter(r => r.nivel === 3).length} itens
              </div>
            </div>
            <div className="infobar-block">
              <div className="infobar-label">BDI (%)</div>
              <div className="bdi-edit-wrap">
                {bdiEdit ? (
                  <input
                    className="bdi-input"
                    defaultValue={bdi}
                    autoFocus
                    onBlur={e => { handleBdiChange(parseFloat(e.target.value) || bdi); setBdiEdit(false); }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') { handleBdiChange(parseFloat((e.target as HTMLInputElement).value) || bdi); setBdiEdit(false); }
                      if (e.key === 'Escape') setBdiEdit(false);
                    }}
                  />
                ) : (
                  <div className="infobar-value highlight" onClick={() => setBdiEdit(true)} title="Clique para editar">
                    {bdi.toFixed(2)}%
                  </div>
                )}
                {!bdiEdit && <span style={{ fontSize: 11, color: 'var(--slate-400)', cursor: 'pointer' }} onClick={() => setBdiEdit(true)}>↗ editar</span>}
              </div>
              <div className="infobar-sub">TCU / ABNT NBR 12721</div>
            </div>
            <div className="infobar-block">
              <div className="infobar-label">Total com BDI</div>
              <div className="infobar-value highlight">{fmtMoeda(totalComBdi)}</div>
              <div className="infobar-sub" style={{ color: 'var(--purple-500)', fontWeight: 600 }}>
                + {fmtMoeda(totalComBdi - totalAtual)} de BDI
              </div>
            </div>
          </div>

          {/* Tabela */}
          <div className="table-area">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 80 }}>Código</th>
                    <th>Descrição</th>
                    <th style={{ width: 52 }}>UN</th>
                    <th className="right" style={{ width: 100 }}>Qtd.</th>
                    <th className="right" style={{ width: 120 }}>Preço Unit.</th>
                    <th className="right" style={{ width: 130 }}>Total</th>
                    <th style={{ width: 80 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        <div style={{ padding: '60px 24px', textAlign: 'center', color: '#94a3b8' }}>
                          <div style={{ fontSize: 32, marginBottom: 12 }}>📋</div>
                          <div style={{ fontWeight: 600, marginBottom: 8, color: '#475569' }}>Orçamento vazio</div>
                          <div style={{ fontSize: 13 }}>Adicione capítulos e importe insumos da base SINAPI</div>
                          <button className="btn btn-outline" style={{ marginTop: 16 }} onClick={handleAdicionarCapitulo}>
                            + Adicionar primeiro capítulo
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                  {visibleRows.map((row) => {
                    const capTotal = row.nivel === 1 ? calcCapituloTotal(
                      arvore.find(c => c.id === row.id) as OrcamentoItemNode ?? { filhos: [] } as any
                    ) : 0;
                    const pct = totalAtual > 0 ? (capTotal / totalAtual) * 100 : 0;
                    const isCollapsed = collapsed.has(row.id);
                    const hasChildren = row.nivel < 3;
                    const isSelected = selectedId === row.id;
                    const isEditing = editarItem.isPending && editarItem.variables?.itemId === row.id;

                    return (
                      <tr
                        key={row.id}
                        className={`row-${row.nivel === 1 ? 'capitulo' : row.nivel === 2 ? 'grupo' : 'item'}${isSelected ? ' selected' : ''}${isEditing ? ' saving' : ''}`}
                        onClick={() => setSelectedId(row.id === selectedId ? null : row.id)}
                      >
                        {/* Código */}
                        <td>
                          <div className="td-inner indent-0">
                            <span className="codigo-chip">{row.codigo}</span>
                          </div>
                        </td>

                        {/* Descrição */}
                        <td style={{ width: '100%' }}>
                          <div className={`td-inner indent-${row.depth}`}>
                            {hasChildren ? (
                              <button className="toggle-btn" onClick={e => { e.stopPropagation(); toggleCollapse(row.id); }}>
                                {isCollapsed ? '▶' : '▼'}
                              </button>
                            ) : <div style={{ width: 18 }} />}
                            {editRowId === row.id ? (
                              <input
                                autoFocus
                                className="desc-edit-input"
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                onFocus={e => e.target.select()}
                                onClick={e => e.stopPropagation()}
                                onKeyDown={e => {
                                  e.stopPropagation(); // impede Ctrl+A na página
                                  if (e.key === 'Escape') {
                                    e.preventDefault();
                                    editCancelledRef.current = true;
                                    setEditRowId(null);
                                    setEditValue('');
                                  }
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitEdit(row.id, row.descricao, editValue);
                                  }
                                }}
                                onBlur={() => {
                                  if (editCancelledRef.current) {
                                    editCancelledRef.current = false;
                                    return;
                                  }
                                  commitEdit(row.id, row.descricao, editValue);
                                }}
                              />
                            ) : (
                              <span
                                style={{ flex: 1 }}
                                onDoubleClick={e => {
                                  e.stopPropagation();
                                  setEditRowId(row.id);
                                  setEditValue(row.descricao);
                                }}
                              >
                                {row.descricao}
                              </span>
                            )}
                            {row.insumo && (
                              <span className="sinapi-tag">✓ {row.insumo.fonte}</span>
                            )}
                            {row.nivel === 1 && totalAtual > 0 && (
                              <div className="cap-progress-wrap">
                                <div className="cap-progress-bar-track">
                                  <div className="cap-progress-bar-fill" style={{ width: `${pct}%` }} />
                                </div>
                                <div className="cap-pct">{pct.toFixed(1)}%</div>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* UN */}
                        <td>
                          <div className="td-inner">
                            {row.nivel === 3 && row.unidade && <span className="un-chip">{row.unidade}</span>}
                          </div>
                        </td>

                        {/* Qtd */}
                        <td>
                          <div className="td-inner right">
                            {row.nivel === 3 ? (
                              <EditCell value={row.quantidade} onSave={v => handleEditItem(row.id, 'quantidade', v)} />
                            ) : row.nivel === 1 ? (
                              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                                {(row.filhos ?? []).reduce((a, g) => a + (g.filhos?.length ?? 0), 0)} itens
                              </span>
                            ) : null}
                          </div>
                        </td>

                        {/* Preço Unit. */}
                        <td>
                          <div className="td-inner right">
                            {row.nivel === 3 && (
                              <EditCell value={row.precoUnitario} prefix="R$ " onSave={v => handleEditItem(row.id, 'precoUnitario', v)} />
                            )}
                          </div>
                        </td>

                        {/* Total */}
                        <td>
                          <div className="td-inner right">
                            <span className="total-cell">
                              {row.nivel === 1 ? fmtMoeda(capTotal) : row.nivel === 3 ? fmtMoeda(row.total) : null}
                            </span>
                          </div>
                        </td>

                        {/* Ações */}
                        <td>
                          <div className="td-inner">
                            <div className="row-actions">
                              {row.nivel === 3 && (
                                <button className="action-btn" title="Buscar na SINAPI"
                                  onClick={e => { e.stopPropagation(); setSelectedId(row.id); setSinapiOpen(true); }}>
                                  ⊕
                                </button>
                              )}
                              <button className="action-btn danger" title="Excluir"
                                onClick={e => { e.stopPropagation(); handleExcluirItem(row.id); }}
                                disabled={excluirItem.isPending}>
                                ✕
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer — padding-right cresce quando o painel SINAPI está aberto para não ficar oculto */}
          <div className="table-footer" style={sinapiOpen ? { paddingRight: 'calc(var(--panel-w) + 24px)' } : undefined}>
            <div className="footer-block">
              <div className="footer-label">Total sem BDI</div>
              <div className="footer-value">{fmtMoeda(totalAtual)}</div>
            </div>
            <div className="footer-sep" />
            <div className="footer-block">
              <div className="footer-label">BDI ({bdi.toFixed(2)}%)</div>
              <div className="footer-value">+ {fmtMoeda(totalComBdi - totalAtual)}</div>
            </div>
            <div className="footer-sep" />
            <div className="footer-block">
              <div className="footer-label">Total com BDI</div>
              <div className="footer-value highlight">{fmtMoeda(totalComBdi)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Painel SINAPI */}
      <SinapiPanel
        open={sinapiOpen}
        onClose={() => setSinapiOpen(false)}
        onAdd={handleVincularInsumo}
        selectedItemId={selectedId}
      />

      <Toast toasts={toasts} />
    </>
  );
}

// ─── Sidebar estática (será extraída para layout compartilhado) ──
function SidebarStatic({ activeRoute = '' }: { activeRoute?: string }) {
  const nav = useNavigate();
  const items = [
    { key: 'dashboard',   icon: '◎', label: 'Dashboard'   },
    { key: 'clientes',    icon: '◈', label: 'Clientes',    badge: '' },
    { key: 'orcamentos',  icon: '◆', label: 'Orçamentos'  },
    { key: 'cronograma',  icon: '◉', label: 'Cronograma'  },
  ];
  return (
    <nav className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">🏗</div>
        <div>
          <div className="sidebar-logo-text">ObrasMais</div>
          <div className="sidebar-logo-sub">v1.0 · Fase 1</div>
        </div>
      </div>
      <div className="sidebar-nav">
        <div className="sidebar-section">Principal</div>
        {items.map(item => (
          <div key={item.key} className={`sidebar-item ${activeRoute === item.key ? 'active' : ''}`}
            onClick={() => nav(`/${item.key}`)}>
            <div className="sidebar-dot" />
            <span style={{ fontSize: 12 }}>{item.icon}</span>
            {item.label}
          </div>
        ))}
        <div className="sidebar-section" style={{ marginTop: 8 }}>Ferramentas</div>
        {[
          { icon: '⬡', label: 'Base SINAPI' },
          { icon: '⬢', label: 'Calculadora' },
          { icon: '◻', label: 'Relatórios' },
        ].map(item => (
          <div key={item.label} className="sidebar-item">
            <div className="sidebar-dot" />
            <span style={{ fontSize: 12 }}>{item.icon}</span>
            {item.label}
          </div>
        ))}
      </div>
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="sidebar-avatar">EN</div>
          <div>
            <div className="sidebar-user-name">Eng. Nakamura</div>
            <div className="sidebar-user-role">Engenheiro Civil</div>
          </div>
        </div>
      </div>
    </nav>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS (embutido para portabilidade)
// ═══════════════════════════════════════════════════════════
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --purple-900:#1e0a4e; --purple-800:#2d1569; --purple-700:#3d1f82;
    --purple-600:#5b21b6; --purple-500:#7c3aed; --purple-400:#a78bfa;
    --purple-300:#c4b5fd; --purple-100:#ede9fe; --purple-50:#f5f3ff;
    --slate-900:#0f172a;  --slate-800:#1e293b; --slate-700:#334155;
    --slate-600:#475569;  --slate-500:#64748b; --slate-400:#94a3b8;
    --slate-300:#cbd5e1;  --slate-200:#e2e8f0; --slate-100:#f1f5f9; --slate-50:#f8fafc;
    --green-600:#16a34a; --green-100:#dcfce7;
    --amber-600:#d97706; --amber-100:#fef3c7;
    --red-600:#dc2626;
    --sidebar-w:220px; --panel-w:380px;
  }
  body { font-family:'DM Sans',sans-serif; background:var(--slate-100); color:var(--slate-900); }
  .app { display:flex; height:100vh; overflow:hidden; }

  /* Sidebar */
  .sidebar { width:var(--sidebar-w); background:linear-gradient(170deg,var(--purple-900) 0%,var(--purple-800) 60%,var(--purple-700) 100%); display:flex; flex-direction:column; flex-shrink:0; position:relative; overflow:hidden; }
  .sidebar::after { content:''; position:absolute; inset:0; background:radial-gradient(ellipse at 80% 10%,rgba(167,139,250,.15) 0%,transparent 60%); pointer-events:none; }
  .sidebar-logo { padding:20px 20px 16px; display:flex; align-items:center; gap:10px; border-bottom:1px solid rgba(255,255,255,.08); }
  .sidebar-logo-icon { width:36px; height:36px; background:linear-gradient(135deg,var(--purple-400),var(--purple-600)); border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:18px; flex-shrink:0; box-shadow:0 4px 12px rgba(124,58,237,.4); }
  .sidebar-logo-text { font-size:15px; font-weight:700; color:white; letter-spacing:-.3px; }
  .sidebar-logo-sub  { font-size:10px; color:var(--purple-300); }
  .sidebar-section { padding:16px 12px 8px; font-size:10px; font-weight:600; color:var(--purple-400); letter-spacing:1px; text-transform:uppercase; }
  .sidebar-nav { flex:1; overflow-y:auto; padding:4px 8px; }
  .sidebar-item { display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:8px; font-size:13px; font-weight:500; color:rgba(255,255,255,.65); cursor:pointer; transition:all .15s; margin-bottom:2px; }
  .sidebar-item:hover { background:rgba(255,255,255,.07); color:white; }
  .sidebar-item.active { background:rgba(167,139,250,.2); color:white; }
  .sidebar-item.active .sidebar-dot { background:var(--purple-400); box-shadow:0 0 8px var(--purple-400); }
  .sidebar-dot { width:6px; height:6px; border-radius:50%; background:rgba(255,255,255,.25); flex-shrink:0; }
  .sidebar-footer { padding:12px 12px 16px; border-top:1px solid rgba(255,255,255,.08); }
  .sidebar-user { display:flex; align-items:center; gap:10px; padding:8px; border-radius:8px; cursor:pointer; transition:background .15s; }
  .sidebar-user:hover { background:rgba(255,255,255,.06); }
  .sidebar-avatar { width:32px; height:32px; border-radius:8px; background:linear-gradient(135deg,var(--purple-500),var(--purple-700)); display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; color:white; }
  .sidebar-user-name { font-size:12px; font-weight:600; color:white; }
  .sidebar-user-role { font-size:11px; color:var(--purple-300); }

  /* Main */
  .main { flex:1; display:flex; flex-direction:column; overflow:hidden; min-width:0; }

  /* Topbar */
  .topbar { background:white; border-bottom:1px solid var(--slate-200); padding:0 24px; height:56px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
  .topbar-left { display:flex; align-items:center; gap:12px; min-width:0; }
  .topbar-breadcrumb { font-size:12px; color:var(--slate-500); display:flex; align-items:center; gap:6px; white-space:nowrap; }
  .topbar-breadcrumb span { color:var(--slate-300); }
  .topbar-title { font-size:15px; font-weight:700; color:var(--slate-900); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:300px; }
  .topbar-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }

  /* Buttons */
  .btn { display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; border:none; transition:all .15s; white-space:nowrap; font-family:'DM Sans',sans-serif; }
  .btn:disabled { opacity:.5; cursor:not-allowed; }
  .btn-ghost   { background:transparent; color:var(--slate-600); }
  .btn-ghost:hover:not(:disabled)   { background:var(--slate-100); }
  .btn-outline { background:transparent; color:var(--purple-600); border:1.5px solid var(--purple-200); }
  .btn-outline:hover:not(:disabled) { background:var(--purple-50); }
  .btn-primary { background:var(--purple-600); color:white; box-shadow:0 2px 8px rgba(124,58,237,.3); }
  .btn-primary:hover:not(:disabled) { background:var(--purple-700); }
  .btn-sm { padding:5px 10px; font-size:12px; border-radius:6px; }

  /* Status badges */
  .status-badge { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:20px; font-size:11px; font-weight:600; }
  .status-rascunho { background:var(--amber-100); color:var(--amber-600); }
  .status-aprovado  { background:var(--green-100); color:var(--green-600); }
  .status-dot { width:5px; height:5px; border-radius:50%; background:currentColor; }

  /* Infobar */
  .infobar { background:white; border-bottom:1px solid var(--slate-200); padding:12px 24px; display:flex; align-items:center; flex-shrink:0; }
  .infobar-block { flex:1; display:flex; flex-direction:column; gap:3px; padding:0 20px; border-right:1px solid var(--slate-200); }
  .infobar-block:first-child { padding-left:0; }
  .infobar-block:last-child  { border-right:none; }
  .infobar-label { font-size:10px; font-weight:600; color:var(--slate-500); text-transform:uppercase; letter-spacing:.5px; }
  .infobar-value { font-size:18px; font-weight:700; color:var(--slate-900); font-family:'DM Mono',monospace; cursor:default; }
  .infobar-value.highlight { color:var(--purple-600); }
  .infobar-sub   { font-size:11px; color:var(--slate-500); }
  .bdi-edit-wrap { display:flex; align-items:center; gap:6px; }
  .bdi-input { font-family:'DM Mono',monospace; font-size:18px; font-weight:700; color:var(--purple-600); border:none; width:64px; border-bottom:2px solid var(--purple-400); outline:none; background:transparent; }

  /* Table */
  .table-area { flex:1; overflow:hidden; display:flex; }
  .table-wrap  { flex:1; overflow-y:auto; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  thead { position:sticky; top:0; z-index:10; }
  thead tr { background:var(--slate-900); }
  th { padding:10px 14px; text-align:left; font-size:10px; font-weight:600; color:var(--slate-400); text-transform:uppercase; letter-spacing:.8px; white-space:nowrap; border-bottom:2px solid var(--purple-700); }
  th.right { text-align:right; }
  tr.row-capitulo { background:var(--purple-50); }
  tr.row-capitulo:hover { background:var(--purple-100); }
  tr.row-grupo { background:var(--slate-50); }
  tr.row-grupo:hover { background:var(--slate-100); }
  tr.row-item  { background:white; }
  tr.row-item:hover { background:#fdfcff; }
  tr.selected { outline:1px solid var(--purple-300); }
  tr.saving { opacity:.6; }
  tr { border-bottom:1px solid var(--slate-100); cursor:default; transition:background .1s; }
  tr.row-capitulo { border-bottom:2px solid var(--purple-200); }
  td { padding:0; }
  .td-inner { padding:10px 14px; display:flex; align-items:center; gap:8px; }
  .td-inner.right { justify-content:flex-end; }
  .indent-0 { padding-left:14px; }
  .indent-1 { padding-left:32px; }
  .indent-2 { padding-left:54px; }
  .row-capitulo .td-inner { font-weight:700; color:var(--purple-800); font-size:12px; letter-spacing:.3px; }
  .row-grupo .td-inner    { font-weight:600; color:var(--slate-700); font-size:12px; }
  .row-item .td-inner     { font-weight:400; color:var(--slate-700); }
  .toggle-btn { width:18px; height:18px; flex-shrink:0; display:flex; align-items:center; justify-content:center; background:transparent; border:none; cursor:pointer; color:var(--purple-500); font-size:10px; border-radius:4px; transition:background .1s; }
  .toggle-btn:hover { background:rgba(124,58,237,.1); }
  .codigo-chip { font-family:'DM Mono',monospace; font-size:10px; font-weight:500; color:var(--slate-500); flex-shrink:0; min-width:72px; }
  .row-capitulo .codigo-chip { color:var(--purple-600); font-weight:600; min-width:auto; }
  .sinapi-tag { flex-shrink:0; display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px; background:var(--green-100); color:var(--green-600); }
  .un-chip { flex-shrink:0; font-family:'DM Mono',monospace; font-size:11px; font-weight:500; color:var(--slate-400); background:var(--slate-100); padding:2px 7px; border-radius:4px; min-width:36px; text-align:center; }
  .edit-cell { display:inline-flex; align-items:center; gap:3px; font-family:'DM Mono',monospace; font-size:12px; font-weight:500; color:var(--slate-700); padding:4px 8px; border-radius:6px; min-width:80px; cursor:pointer; transition:background .1s; }
  .edit-cell:hover { background:var(--purple-100); color:var(--purple-700); }
  .edit-input { font-family:'DM Mono',monospace; font-size:12px; font-weight:500; color:var(--purple-700); border:1.5px solid var(--purple-400); border-radius:6px; padding:3px 8px; width:100px; outline:none; background:var(--purple-50); }
  .desc-edit-input { flex:1; font-size:13px; font-weight:600; padding:3px 8px; border:1.5px solid var(--purple-400); border-radius:6px; background:var(--purple-50); color:var(--purple-900); font-family:'DM Sans',sans-serif; outline:none; min-width:0; box-shadow:0 0 0 3px rgba(124,58,237,.12); }
  .total-cell { font-family:'DM Mono',monospace; font-size:12px; font-weight:600; color:var(--slate-800); }
  .row-capitulo .total-cell { color:var(--purple-700); font-size:13px; }
  .cap-progress-wrap { display:flex; flex-direction:column; gap:3px; max-width:100px; }
  .cap-progress-bar-track { height:3px; background:var(--purple-100); border-radius:2px; overflow:hidden; }
  .cap-progress-bar-fill  { height:100%; background:var(--purple-500); border-radius:2px; transition:width .4s; }
  .cap-pct { font-size:10px; color:var(--purple-500); font-weight:600; }
  .row-actions { display:flex; align-items:center; gap:4px; opacity:0; transition:opacity .1s; }
  tr:hover .row-actions { opacity:1; }
  .action-btn { width:24px; height:24px; border-radius:5px; border:none; background:transparent; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:12px; color:var(--slate-400); transition:all .1s; font-family:'DM Sans',sans-serif; }
  .action-btn:hover:not(:disabled) { background:var(--slate-100); color:var(--slate-700); }
  .action-btn.danger:hover:not(:disabled) { background:#fee2e2; color:var(--red-600); }
  .action-btn:disabled { opacity:.4; cursor:not-allowed; }

  /* Footer */
  .table-footer { background:var(--slate-900); border-top:2px solid var(--purple-700); padding:12px 24px; display:flex; align-items:center; justify-content:flex-end; gap:32px; flex-shrink:0; }
  .footer-block { text-align:right; }
  .footer-label { font-size:10px; font-weight:600; color:var(--slate-500); text-transform:uppercase; letter-spacing:.5px; }
  .footer-value { font-family:'DM Mono',monospace; font-size:15px; font-weight:700; color:white; margin-top:2px; }
  .footer-value.highlight { color:var(--purple-400); }
  .footer-sep { width:1px; background:rgba(255,255,255,.08); height:36px; }

  /* SINAPI Panel */
  .sinapi-overlay { position:fixed; inset:0; z-index:40; background:rgba(15,23,42,.4); backdrop-filter:blur(2px); opacity:0; pointer-events:none; transition:opacity .25s; }
  .sinapi-overlay.open { opacity:1; /* pointer-events mantido none — cliques passam para a tabela (Bug #9) */ }
  .sinapi-panel { position:fixed; right:0; top:0; bottom:0; z-index:50; width:var(--panel-w); background:white; box-shadow:-8px 0 40px rgba(15,23,42,.15); display:flex; flex-direction:column; transform:translateX(100%); transition:transform .3s cubic-bezier(.34,1.56,.64,1); }
  .sinapi-panel.open { transform:translateX(0); }
  .sinapi-header { background:var(--purple-800); padding:18px 20px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
  .sinapi-title { font-size:15px; font-weight:700; color:white; }
  .sinapi-sub   { font-size:11px; color:var(--purple-300); margin-top:2px; }
  .sinapi-close { width:30px; height:30px; border-radius:8px; border:none; background:rgba(255,255,255,.1); color:white; cursor:pointer; font-size:14px; display:flex; align-items:center; justify-content:center; transition:background .1s; }
  .sinapi-close:hover { background:rgba(255,255,255,.2); }
  .sinapi-tip { background:#fef3c7; border-bottom:1px solid #fde68a; padding:8px 16px; font-size:12px; color:#92400e; flex-shrink:0; }
  .sinapi-search-wrap { position:relative; padding:12px 16px; border-bottom:1px solid var(--slate-200); flex-shrink:0; }
  .sinapi-search-icon { position:absolute; left:28px; top:50%; transform:translateY(-50%); font-size:16px; color:var(--slate-400); }
  .sinapi-search { width:100%; padding:9px 32px; border:1.5px solid var(--slate-200); border-radius:8px; font-size:13px; outline:none; transition:border-color .15s; font-family:'DM Sans',sans-serif; }
  .sinapi-search:focus { border-color:var(--purple-400); }
  .sinapi-clear { position:absolute; right:28px; top:50%; transform:translateY(-50%); border:none; background:none; cursor:pointer; color:var(--slate-400); font-size:12px; }
  .sinapi-count { padding:6px 16px; font-size:11px; color:var(--slate-500); flex-shrink:0; }
  .sinapi-list  { flex:1; overflow-y:auto; padding:8px 12px; display:flex; flex-direction:column; gap:6px; }
  .sinapi-loading { display:flex; flex-direction:column; gap:8px; padding:4px; }
  .sinapi-skeleton { height:80px; background:linear-gradient(90deg,#f1f5f9 25%,#e2e8f0 50%,#f1f5f9 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:10px; }
  @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
  .sinapi-item { border:1.5px solid var(--slate-200); border-radius:10px; padding:12px 14px; cursor:pointer; transition:all .15s; background:white; }
  .sinapi-item:hover { border-color:var(--purple-300); background:var(--purple-50); box-shadow:0 2px 8px rgba(124,58,237,.1); }
  .sinapi-item-top  { display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; }
  .sinapi-codigo    { font-family:'DM Mono',monospace; font-size:11px; font-weight:600; color:var(--purple-600); background:var(--purple-100); padding:2px 7px; border-radius:4px; }
  .sinapi-fonte     { font-size:10px; font-weight:600; color:var(--slate-400); }
  .sinapi-item-desc { font-size:12px; color:var(--slate-700); line-height:1.4; margin-bottom:10px; }
  .sinapi-item-bottom { display:flex; align-items:center; justify-content:space-between; }
  .sinapi-preco { font-family:'DM Mono',monospace; font-size:13px; font-weight:700; color:var(--slate-800); }
  .sinapi-add-btn { padding:5px 12px; border-radius:7px; border:none; background:var(--purple-600); color:white; font-size:12px; font-weight:600; cursor:pointer; transition:background .15s; font-family:'DM Sans',sans-serif; }
  .sinapi-add-btn:hover:not(.disabled):not(:disabled) { background:var(--purple-700); }
  .sinapi-add-btn.disabled, .sinapi-add-btn:disabled { background:var(--slate-300); cursor:not-allowed; }
  .sinapi-empty { text-align:center; padding:40px 20px; color:var(--slate-400); font-size:13px; }

  /* Skeleton */
  .skeleton-wrap { padding:16px 24px; display:flex; flex-direction:column; gap:12px; }
  .skeleton-row  { display:flex; align-items:center; gap:16px; }
  .skel { height:14px; background:linear-gradient(90deg,#f1f5f9 25%,#e2e8f0 50%,#f1f5f9 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:6px; flex-shrink:0; }

  /* Toast */
  .toast-container { position:fixed; bottom:24px; right:24px; z-index:100; display:flex; flex-direction:column; gap:8px; }
  .toast { display:flex; align-items:center; gap:10px; padding:10px 16px; border-radius:10px; font-size:13px; font-weight:500; box-shadow:0 4px 20px rgba(0,0,0,.15); animation:slideIn .2s ease; }
  .toast-success { background:#052e16; color:#86efac; border:1px solid #166534; }
  .toast-error   { background:#450a0a; color:#fca5a5; border:1px solid #991b1b; }
  .toast-info    { background:var(--purple-900); color:var(--purple-300); border:1px solid var(--purple-700); }
  .toast-icon    { font-size:15px; }
  @keyframes slideIn { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }
  ::-webkit-scrollbar { width:5px; } ::-webkit-scrollbar-track { background:transparent; } ::-webkit-scrollbar-thumb { background:var(--slate-300); border-radius:3px; } ::-webkit-scrollbar-thumb:hover { background:var(--slate-400); }
`;
