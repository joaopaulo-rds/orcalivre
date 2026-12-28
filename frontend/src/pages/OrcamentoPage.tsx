// src/pages/OrcamentoPage.tsx
// ============================================================
// Tela de Orçamento — Integrada com Backend via React Query
// ============================================================

import { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useOrcamento,
  useAtualizarOrcamento,
  useEditarItem,
  useAdicionarItem,
  useExcluirItem,
  useReordenarItens,
  KEYS,
} from '../hooks/useOrcamento';
import { useQueryClient } from '@tanstack/react-query';
import type { OrcamentoItemNode, StatusOrcamento } from '../lib/api';
import { api, sinapiApi, goinfraApi, orcamentosApi, basePropiaApi } from '../lib/api';
import type { AtualizacaoPrecosSinapiPreview, AtualizacaoPrecosGoinfraPreview } from '../lib/api';
import { resolverBaseOrigemItem, formatarLabelBase } from '../lib/baseOrigem';
import ModalBuscarGoinfra from '../components/goinfra/ModalBuscarGoinfra';
import ModalDetalhamentoGoinfra from '../components/goinfra/ModalDetalhamentoGoinfra';
import type { Composicao } from '../types/sinapi';
import { NOMES_UFS } from '../types/sinapi';
import { parseBdiDetalhes } from '../lib/bdi';
import StatusOrcamentoBadge from '../components/orcamento/StatusOrcamentoBadge';
import { baixarBlobArquivo, gerarNomeFallbackOrcaLivre } from '../lib/orcamentoArquivo';
import ModalCalculadoraBDI from '../components/orcamento/ModalCalculadoraBDI';
import ModalObservacoesOrcamento, { type ObservacoesOrcamentoPayload } from '../components/orcamento/ModalObservacoesOrcamento';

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
    if (node.filhos?.length) {
      // Grupos (nível 2) não incrementam o depth — itens filhos ficam com indentação de nível 1
      const proximoDepth = node.nivel === 2 ? depth : depth + 1;
      result.push(...flattenTree(node.filhos, proximoDepth));
    }
  }
  return result;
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

// ─── Modal SINAPI ─────────────────────────────────────────
function SinapiModal({
  open,
  onClose,
  orcamentoId,
  uf,
  desonerado,
  capitulos,
  capituloInicialId,
  onAdicionado,
}: {
  open: boolean;
  onClose: () => void;
  orcamentoId: string;
  uf: string;
  desonerado: boolean;
  capitulos: Array<{ id: string; descricao: string; codigo: string | null }>;
  capituloInicialId?: string;
  onAdicionado: (msg: string) => void;
}) {
  const [busca, setBusca] = useState('');
  const [naoContem, setNaoContem] = useState('');
  const [page, setPage] = useState(1);
  const [composicoes, setComposicoes] = useState<Composicao[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [buscaFeita, setBuscaFeita] = useState(false);
  const [capituloSelecionado, setCapituloSelecionado] = useState('');
  const [adicionando, setAdicionando] = useState<string | null>(null);
  const [verDetalhe, setVerDetalhe] = useState<{ codigo: string; descricao: string } | null>(null);
  const LIMIT = 20;

  // Selecionar capítulo inicial ou primeiro capítulo quando modal abre
  useEffect(() => {
    if (open) {
      if (capituloInicialId) {
        setCapituloSelecionado(capituloInicialId);
      } else if (capitulos.length > 0 && !capituloSelecionado) {
        setCapituloSelecionado(capitulos[0].id);
      }
    }
  }, [open, capitulos, capituloInicialId]);

  // Resetar ao fechar
  useEffect(() => {
    if (!open) {
      setBusca('');
      setNaoContem('');
      setComposicoes([]);
      setBuscaFeita(false);
      setPage(1);
    }
  }, [open]);

  async function executarBusca(pagina = 1) {
    if (!busca.trim()) return;
    setCarregando(true);
    setBuscaFeita(true);
    try {
      const resp = await sinapiApi.buscarComposicoes({
        busca: busca.trim(),
        naoContem: naoContem.trim() || undefined,
        uf,
        desonerado,
        page: pagina,
        limit: LIMIT,
      });
      setComposicoes(resp.data);
      setTotal(resp.meta.total);
      setTotalPages(resp.meta.totalPages);
      setPage(pagina);
    } catch {
      setComposicoes([]);
    } finally {
      setCarregando(false);
    }
  }

  async function handleAdicionar(comp: Composicao) {
    if (!capituloSelecionado) return;
    setAdicionando(comp.id);
    try {
      const preco = comp.precoUnitario ? Number(comp.precoUnitario) : 0;
      await api.post(`/orcamentos/${orcamentoId}/itens`, {
        nivel: 3,
        parentId: capituloSelecionado,
        descricao: comp.descricao,
        unidade: comp.unidade,
        quantidade: 1,
        precoUnitario: preco,
        codigo: comp.codigoSinapi,
        baseOrigem: 'SINAPI',
      });
      onAdicionado(`"${comp.descricao.substring(0, 40)}..." adicionado ao capítulo`);
    } catch {
      onAdicionado('Erro ao adicionar composição');
    } finally {
      setAdicionando(null);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '80vw', height: '70vh', maxWidth: 1200 }}>

        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm">⊕</div>
            <div>
              <h2 className="font-bold text-sm">Adicionar Composição SINAPI</h2>
              <p className="text-white/80 text-xs mt-0.5">{NOMES_UFS[uf] ?? uf} · {desonerado ? 'Com desoneração' : 'Sem desoneração'}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>

        {/* Seletor de capítulo */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex-shrink-0">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide whitespace-nowrap">
              Adicionar ao capítulo:
            </label>
            <select
              value={capituloSelecionado}
              onChange={e => setCapituloSelecionado(e.target.value)}
              className="flex-1 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 bg-white"
            >
              <option value="">— Selecione um capítulo —</option>
              {capitulos.map(cap => (
                <option key={cap.id} value={cap.id}>
                  {cap.codigo ? `${cap.codigo} — ` : ''}{cap.descricao}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Barra de busca */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
          <div className="flex gap-3 items-center">
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder="Buscar composição (ex: alvenaria, concreto, fundação...)"
              className="flex-1 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              autoFocus={open}
            />
            <input
              type="text"
              value={naoContem}
              onChange={e => setNaoContem(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder="Não contém (ex: telefônica...)"
              className="w-48 border border-red-200 dark:border-red-800 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
            />
            <button
              onClick={() => executarBusca(1)}
              disabled={carregando || !busca.trim()}
              className="px-5 py-2 text-sm font-medium bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-300 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              {carregando ? 'Buscando...' : 'Buscar'}
            </button>
          </div>
        </div>

        {/* Resultados */}
        <div className="flex-1 overflow-auto">
          {!buscaFeita && !carregando && (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <div className="text-4xl mb-3">🔍</div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Pesquise na base SINAPI</p>
              <p className="text-xs mt-1">Digite um termo e clique em Buscar ou pressione Enter</p>
            </div>
          )}

          {carregando && (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">
              Buscando composições...
            </div>
          )}

          {buscaFeita && !carregando && composicoes.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <p className="text-sm">Nenhuma composição encontrada</p>
              <p className="text-xs mt-1">Tente outros termos de busca</p>
            </div>
          )}

          {!carregando && composicoes.length > 0 && (
            <>
              <div className="px-6 pt-3 pb-2 flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  <strong className="text-slate-600 dark:text-slate-300">{total.toLocaleString('pt-BR')}</strong> resultados
                  {total > LIMIT && ` — página ${page} de ${totalPages}`}
                </p>
              </div>
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="text-left text-xs text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-4 py-2 font-medium">Código</th>
                    <th className="px-4 py-2 font-medium">Descrição</th>
                    <th className="px-4 py-2 font-medium text-center">Und</th>
                    <th className="px-4 py-2 font-medium text-right">R$/Un</th>
                    <th className="px-4 py-2 font-medium text-center">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {composicoes.map(comp => {
                    const preco = comp.precoUnitario
                      ? `R$ ${Number(comp.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                      : '—';
                    return (
                      <tr key={comp.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-800/70 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{comp.codigoSinapi}</td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200 max-w-xs">
                          <span className="line-clamp-2 text-xs">{comp.descricao}</span>
                        </td>
                        <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 text-xs">{comp.unidade}</td>
                        <td className="px-4 py-2.5 text-right font-medium text-emerald-700 dark:text-emerald-400 text-xs">{preco}</td>
                        <td className="px-4 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => setVerDetalhe({ codigo: comp.codigoSinapi, descricao: comp.descricao })}
                              className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 rounded-lg transition-colors"
                              title="Ver detalhamento analítico"
                            >
                              👁
                            </button>
                            <button
                              onClick={() => handleAdicionar(comp)}
                              disabled={!capituloSelecionado || adicionando === comp.id}
                              className="px-3 py-1 text-xs font-semibold bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg transition-colors whitespace-nowrap"
                            >
                              {adicionando === comp.id ? '...' : '+ Adicionar'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>

        {/* Paginação */}
        {!carregando && totalPages > 1 && (
          <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-center gap-2 flex-shrink-0 rounded-b-xl">
            <button
              onClick={() => executarBusca(page - 1)}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >← Anterior</button>
            <span className="text-sm text-slate-500 dark:text-slate-400">{page} / {totalPages}</span>
            <button
              onClick={() => executarBusca(page + 1)}
              disabled={page === totalPages}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >Próxima →</button>
          </div>
        )}
      </div>
      {verDetalhe && (
        <ModalDetalhamento
          open={verDetalhe !== null}
          onClose={() => setVerDetalhe(null)}
          codigoSinapi={verDetalhe.codigo}
          descricao={verDetalhe.descricao}
          uf={uf}
          desonerado={desonerado}
        />
      )}
    </div>
  );
}

// ─── Modal Base Própria ───────────────────────────────────────
interface ModalBasePropriaProps {
  orcamentoId: string;
  capitulos: Array<{ id: string; codigo?: string; descricao: string }>;
  capituloInicialId?: string;
  onClose: () => void;
  onAdicionado: (msg: string) => void;
}

function ModalBasePropria({ orcamentoId, capitulos, capituloInicialId, onClose, onAdicionado }: ModalBasePropriaProps) {
  const [busca, setBusca] = useState('');
  const [buscaDebounced, setBuscaDebounced] = useState('');
  const [composicoes, setComposicoes] = useState<Array<{
    id: string; codigo: string; descricao: string; unidade: string;
    precoUnitario: number; insumos: Array<{ coeficiente: number; precoUnitario: number }>;
  }>>([]);
  const [carregando, setCarregando] = useState(false);
  const [capituloSelecionado, setCapituloSelecionado] = useState(capituloInicialId || capitulos[0]?.id || '');
  const [adicionando, setAdicionando] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  function calcularTotal(insumos: Array<{ coeficiente: number; precoUnitario: number }>) {
    return insumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0);
  }

  function fmtMoeda(v: number) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaDebounced(busca);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [busca]);

  useEffect(() => {
    buscarComposicoes(1);
  }, [buscaDebounced]);

  async function buscarComposicoes(novaPagina = 1) {
    setCarregando(true);
    try {
      const res = await basePropiaApi.listar({ busca: buscaDebounced, page: novaPagina, limit: 15 });
      setComposicoes(res.composicoes || []);
      setTotalPages(res.totalPages || 1);
      setTotal(res.total || 0);
      setPage(novaPagina);
    } catch {
      setComposicoes([]);
    } finally {
      setCarregando(false);
    }
  }

  async function handleAdicionar(comp: { id: string; codigo: string; descricao: string; unidade: string; insumos: Array<{ coeficiente: number; precoUnitario: number }> }) {
    if (!capituloSelecionado) return;
    setAdicionando(comp.id);
    try {
      const precoUnitario = calcularTotal(comp.insumos);
      await api.post(`/orcamentos/${orcamentoId}/itens`, {
        nivel: 3,
        parentId: capituloSelecionado,
        descricao: comp.descricao,
        unidade: comp.unidade,
        quantidade: 1,
        precoUnitario,
        codigo: comp.codigo,
        baseOrigem: 'PROPRIA',
        fonte: 'PROPRIO',
      });
      onAdicionado(`✓ "${comp.descricao.substring(0, 40)}..." adicionado ao orçamento`);
    } catch {
      // silencioso
    } finally {
      setAdicionando(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '75vw', maxWidth: 1000, height: '75vh' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0', flexShrink: 0 }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>🧱</div>
          <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 15 }}>Base Própria</div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Seletor de capítulo + busca */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', gap: 10, flexShrink: 0 }}>
          <select
            value={capituloSelecionado}
            onChange={e => setCapituloSelecionado(e.target.value)}
            style={{ padding: '7px 10px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, minWidth: 200, background: 'var(--input-bg)', color: 'var(--input-text)' }}
          >
            {capitulos.map(c => (
              <option key={c.id} value={c.id}>
                {c.codigo ? `${c.codigo} — ` : ''}{c.descricao}
              </option>
            ))}
          </select>
          <input
            style={{ flex: 1, padding: '7px 12px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}
            placeholder="Buscar na base própria..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            autoFocus
          />
        </div>

        {/* Total de resultados */}
        {total > 0 && (
          <div style={{ padding: '6px 20px', fontSize: 12, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
            {total} composição{total !== 1 ? 'ões' : ''} encontrada{total !== 1 ? 's' : ''}
          </div>
        )}

        {/* Lista de composições */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {carregando && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)' }}>Carregando...</div>
          )}
          {!carregando && composicoes.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🧱</div>
              {buscaDebounced ? 'Nenhuma composição encontrada' : 'Nenhuma composição cadastrada na Base Própria'}
            </div>
          )}
          {composicoes.map(comp => {
            const precoFinal = calcularTotal(comp.insumos);
            return (
              <div key={comp.id} style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, fontFamily: 'monospace', background: 'var(--bg-brand-soft)', color: 'var(--text-brand)', padding: '2px 7px', borderRadius: 4, fontWeight: 600 }}>
                      {comp.codigo}
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>{comp.descricao}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                    {comp.unidade} · {comp.insumos.length} insumo{comp.insumos.length !== 1 ? 's' : ''}
                  </div>
                </div>
                <div style={{ fontWeight: 700, color: 'var(--green-text)', fontSize: 14, whiteSpace: 'nowrap' }}>
                  {fmtMoeda(precoFinal)}
                </div>
                <button
                  onClick={() => handleAdicionar(comp)}
                  disabled={adicionando === comp.id || !capituloSelecionado}
                  style={{
                    padding: '6px 14px', borderRadius: 8, border: '1px solid #0588A6',
                    background: adicionando === comp.id ? 'var(--bg-brand-soft)' : '#0588A6',
                    color: adicionando === comp.id ? 'var(--text-brand)' : '#fff',
                    fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap'
                  }}
                >
                  {adicionando === comp.id ? '...' : '+ Adicionar'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
            <button onClick={() => buscarComposicoes(page - 1)} disabled={page === 1}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-elevated)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>
              ← Anterior
            </button>
            <span style={{ fontSize: 13, color: 'var(--text-muted)', padding: '5px 12px' }}>{page} / {totalPages}</span>
            <button onClick={() => buscarComposicoes(page + 1)} disabled={page === totalPages}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-elevated)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>
              Próxima →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Modal de detalhamento analítico (somente visualização) ──
function ModalDetalhamento({
  open,
  onClose,
  codigoSinapi,
  descricao,
  uf,
  desonerado,
}: {
  open: boolean;
  onClose: () => void;
  codigoSinapi: string | null;
  descricao: string;
  uf: string;
  desonerado: boolean;
}) {
  const [composicao, setComposicao] = useState<import('../types/sinapi').Composicao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [precosItens, setPrecosItens] = useState<Record<string, { preco: string | null; fallback: boolean }>>({});

  useEffect(() => {
    if (!open || !codigoSinapi) return;
    async function carregar() {
      setCarregando(true);
      setErro(null);
      try {
        const data = await sinapiApi.detalheComposicao(codigoSinapi!, uf, desonerado);
        if (!data.precoTotal && uf !== 'SP') {
          const dataSP = await sinapiApi.detalheComposicao(codigoSinapi!, 'SP', desonerado);
          setComposicao({ ...data, precoTotal: dataSP.precoTotal, usouFallbackSP: true });
        } else {
          setComposicao(data);
        }

        // Buscar preços individuais dos itens filhos
        const itensParaBuscar = data.itens ?? [];
        if (itensParaBuscar.length > 0) {
          const api = sinapiApi;
          const mapa: Record<string, { preco: string | null; fallback: boolean }> = {};
          await Promise.all(itensParaBuscar.map(async (item) => {
            try {
              let precoEncontrado: string | null = null;
              let usouFallback = false;
              const ufBusca = uf;
              if (item.itemTipo === 'INSUMO') {
                const insumo = await api.buscarInsumoPorCodigo(item.itemCodigo, ufBusca, desonerado);
                precoEncontrado = insumo?.precoUnitario ?? null;
                if (!precoEncontrado && ufBusca !== 'SP') {
                  const insumoSP = await api.buscarInsumoPorCodigo(item.itemCodigo, 'SP', desonerado);
                  if (insumoSP?.precoUnitario) { precoEncontrado = insumoSP.precoUnitario; usouFallback = true; }
                }
              } else {
                try {
                  const comp = await api.detalheComposicao(item.itemCodigo, ufBusca, desonerado);
                  const preco = comp.precoTotal ?? comp.precoUnitario;
                  precoEncontrado = preco ? String(preco) : null;
                } catch { precoEncontrado = null; }
                if (!precoEncontrado && ufBusca !== 'SP') {
                  try {
                    const compSP = await api.detalheComposicao(item.itemCodigo, 'SP', desonerado);
                    const precoSP = compSP.precoTotal ?? compSP.precoUnitario;
                    if (precoSP) { precoEncontrado = String(precoSP); usouFallback = true; }
                  } catch { /* sem preço */ }
                }
              }
              mapa[item.itemCodigo] = { preco: precoEncontrado, fallback: usouFallback };
            } catch {
              mapa[item.itemCodigo] = { preco: null, fallback: false };
            }
          }));
          setPrecosItens(mapa);
        }
      } catch {
        setErro('Não foi possível carregar o detalhamento desta composição.');
      } finally {
        setCarregando(false);
      }
    }
    carregar();
  }, [open, codigoSinapi, uf, desonerado]);

  useEffect(() => {
    if (!open) { setComposicao(null); setErro(null); setPrecosItens({}); }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col"
        style={{ width: '80vw', height: '70vh', maxWidth: 1100 }}>

        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm">👁</div>
            <div>
              <h2 className="font-bold text-sm">Detalhamento Analítico</h2>
              <p className="text-white/80 text-xs mt-0.5 line-clamp-1">{descricao}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>

        {/* Info da composição */}
        {composicao && !carregando && (
          <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex items-center gap-6 text-sm flex-shrink-0">
            <span className="text-slate-500 dark:text-slate-400">Código: <strong className="text-slate-700 dark:text-slate-200 font-mono">{codigoSinapi}</strong></span>
            <span className="text-slate-500 dark:text-slate-400">Unidade: <strong className="text-slate-700 dark:text-slate-200">{composicao.unidade}</strong></span>
            <span className="text-slate-500 dark:text-slate-400">Estado: <strong className="text-slate-700 dark:text-slate-200">{uf}</strong></span>
            <span className="text-slate-500 dark:text-slate-400">
              Custo total:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {composicao.precoTotal
                  ? `R$ ${Number(composicao.precoTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                  : '—'}
              </strong>
              {composicao.usouFallbackSP && (
                <span className="ml-1 px-1.5 py-0.5 rounded text-xs bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">ref. SP</span>
              )}
            </span>
          </div>
        )}

        {/* Conteúdo */}
        <div className="flex-1 overflow-auto">
          {carregando && (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">
              Carregando detalhamento...
            </div>
          )}
          {erro && (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">{erro}</div>
          )}
          {composicao && !carregando && composicao.itens && composicao.itens.length > 0 && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xs text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Código</th>
                  <th className="px-4 py-3 font-medium">Descrição</th>
                  <th className="px-4 py-3 font-medium text-center">Und</th>
                  <th className="px-4 py-3 font-medium text-right">Coeficiente</th>
                  <th className="px-4 py-3 font-medium text-right">R$/Un</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {composicao.itens.map(item => (
                  <tr key={item.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium ${
                        item.itemTipo === 'INSUMO' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400' : 'bg-brand-50 dark:bg-cyan-950/50 text-brand-700 dark:text-cyan-300'
                      }`}>
                        {item.itemTipo === 'INSUMO' ? 'Insumo' : 'Composição'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{item.itemCodigo}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200 text-xs">{item.itemDescricao}</td>
                    <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 text-xs">{item.unidade}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300 text-xs">
                      {Number(item.coeficiente).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs">
                      {precosItens[item.itemCodigo] !== undefined ? (
                        precosItens[item.itemCodigo].preco ? (
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            R$ {Number(precosItens[item.itemCodigo].preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        ) : <span className="text-slate-400 dark:text-slate-400">—</span>
                      ) : <span className="text-slate-400 dark:text-slate-400 text-xs">...</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs" style={{ minWidth: 110 }}>
                      {precosItens[item.itemCodigo]?.preco && item.coeficiente ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className={precosItens[item.itemCodigo].fallback ? 'text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap' : 'text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap'}>
                            R$ {(Number(precosItens[item.itemCodigo].preco) * Number(item.coeficiente)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          {precosItens[item.itemCodigo].fallback && (
                            <span style={{ whiteSpace: 'nowrap', padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 600, background: 'var(--amber-bg)', color: 'var(--amber-text)', border: '1px solid var(--amber-border)' }}>
                              ref. SP
                            </span>
                          )}
                        </div>
                      ) : <span className="text-slate-400 dark:text-slate-400">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {composicao && !carregando && (!composicao.itens || composicao.itens.length === 0) && (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">
              Detalhamento analítico não disponível para esta composição.
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end flex-shrink-0 rounded-b-xl">
          <button onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium">
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Menu rápido "+" no capítulo (SINAPI / GOINFRA / Própria) ─
function MenuAdicionarCapitulo({
  onSinapi,
  onGoinfra,
  onPropria,
}: {
  onSinapi: () => void;
  onGoinfra: () => void;
  onPropria: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [aberto]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }} onClick={e => e.stopPropagation()}>
      <button
        type="button"
        className="order-btn"
        onClick={() => setAberto(v => !v)}
        title="Adicionar item neste capítulo"
        style={{ fontWeight: 700, fontSize: 13 }}
      >
        +
      </button>
      {aberto && (
        <div className="menu-acoes-dropdown" style={{ minWidth: 165 }}>
          <button type="button" className="menu-acoes-item" onClick={() => { setAberto(false); onSinapi(); }}>
            <span className="menu-acoes-icon">⊕</span> Base SINAPI
          </button>
          <button type="button" className="menu-acoes-item" onClick={() => { setAberto(false); onGoinfra(); }}>
            <span className="menu-acoes-icon" style={{ fontWeight: 700, fontSize: 10 }}>GO</span> Base GOINFRA
          </button>
          <button type="button" className="menu-acoes-item" onClick={() => { setAberto(false); onPropria(); }}>
            <span className="menu-acoes-icon">🧱</span> Base Própria
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Menu de ações da linha (sanduíche) ───────────────────
function MenuAcoes({
  onEditar,
  onMover,
  onExcluir,
}: {
  onEditar: () => void;
  onMover: () => void;
  onExcluir: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [aberto]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        className="action-btn-menu"
        onClick={e => { e.stopPropagation(); setAberto(v => !v); }}
        title="Ações"
      >
        ☰
      </button>
      {aberto && (
        <div className="menu-acoes-dropdown">
          <button className="menu-acoes-item" onClick={e => { e.stopPropagation(); setAberto(false); onEditar(); }}>
            <span className="menu-acoes-icon">✏</span> Editar
          </button>
          <button className="menu-acoes-item" onClick={e => { e.stopPropagation(); setAberto(false); onMover(); }}>
            <span className="menu-acoes-icon">↔</span> Mover capítulo
          </button>
          <div className="menu-acoes-divider" />
          <button className="menu-acoes-item danger" onClick={e => { e.stopPropagation(); setAberto(false); onExcluir(); }}>
            <span className="menu-acoes-icon">✕</span> Excluir
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Modal de detalhamento Base Própria ───────────────────
interface ModalDetalhamentoBPProps {
  codigo: string;
  descricao: string;
  onClose: () => void;
}

function ModalDetalhamentoBP({ codigo, descricao, onClose }: ModalDetalhamentoBPProps) {
  const [composicao, setComposicao] = useState<{
    codigo: string; descricao: string; unidade: string;
    precoUnitario: number;
    insumos: Array<{ id: string; tipo: string; descricao: string; unidade: string; coeficiente: number; precoUnitario: number }>;
  } | null>(null);
  const [carregando, setCarregando] = useState(true);

  const totalInsumos = composicao
    ? composicao.insumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0)
    : 0;

  useEffect(() => {
    async function carregar() {
      setCarregando(true);
      try {
        const res = await basePropiaApi.listar({ busca: codigo, limit: 5 });
        const comp = res.composicoes?.find((c: { codigo: string }) => c.codigo === codigo);
        if (comp) setComposicao(comp);
      } catch {
        setComposicao(null);
      } finally {
        setCarregando(false);
      }
    }
    carregar();
  }, [codigo]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '75vw', maxWidth: 1100, maxHeight: '80vh' }}>

        {/* Header — igual ao ModalDetalhamento */}
        <div
          className="flex items-center gap-3 px-6 py-4 rounded-t-xl"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm flex-shrink-0">👁</div>
          <div className="flex-1 min-w-0">
            <div className="text-xs text-white/80 font-medium mb-0.5">Detalhamento Analítico</div>
            <div className="text-white text-sm font-semibold leading-snug line-clamp-2">{descricao}</div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white text-xl leading-none ml-2" style={{ background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
        </div>

        {/* Barra de info — igual ao ModalDetalhamento */}
        {composicao && (
          <div className="flex items-center gap-6 px-6 py-2.5 border-b border-slate-100 dark:border-slate-800 text-sm flex-shrink-0">
            <span className="text-slate-500 dark:text-slate-400">Código: <strong className="text-slate-700 dark:text-slate-200">{composicao.codigo}</strong></span>
            <span className="text-slate-500 dark:text-slate-400">Unidade: <strong className="text-slate-700 dark:text-slate-200">{composicao.unidade}</strong></span>
            <span className="text-slate-500 dark:text-slate-400">Custo total: <strong className="text-emerald-600 dark:text-emerald-400">
              R$ {totalInsumos.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong></span>
            <span style={{ fontSize: 11, fontWeight: 700, background: 'var(--green-bg)', color: 'var(--green-text)', padding: '2px 8px', borderRadius: 4 }}>PRÓPRIA</span>
          </div>
        )}

        {/* Conteúdo com scroll */}
        <div className="flex-1 overflow-auto">
          {carregando && (
            <div className="flex items-center justify-center py-16 text-slate-400">Carregando...</div>
          )}
          {!carregando && !composicao && (
            <div className="flex items-center justify-center py-16 text-slate-400">Composição não encontrada</div>
          )}
          {!carregando && composicao && composicao.insumos.length === 0 && (
            <div className="flex items-center justify-center py-16 text-slate-400 italic">Nenhum insumo cadastrado nesta composição</div>
          )}
          {composicao && !carregando && composicao.insumos.length > 0 && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xs text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Descrição</th>
                  <th className="px-4 py-3 font-medium text-center">Und</th>
                  <th className="px-4 py-3 font-medium text-right">Coeficiente</th>
                  <th className="px-4 py-3 font-medium text-right">R$/Un</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {composicao.insumos.map(ins => (
                  <tr key={ins.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium ${
                        ins.tipo === 'MATERIAL' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400' :
                        ins.tipo === 'MAO_DE_OBRA' ? 'bg-brand-50 dark:bg-cyan-950/50 text-brand-700 dark:text-cyan-300' :
                        'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                      }`}>
                        {ins.tipo === 'MATERIAL' ? 'Insumo' : ins.tipo === 'MAO_DE_OBRA' ? 'Composição' : 'Equipamento'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200 text-xs">{ins.descricao}</td>
                    <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 text-xs">{ins.unidade}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300 text-xs">
                      {Number(ins.coeficiente).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">
                        R$ {Number(ins.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-emerald-700 dark:text-emerald-400 font-medium" style={{ minWidth: 110 }}>
                      R$ {(ins.coeficiente * ins.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Rodapé */}
        <div className="flex justify-end px-6 py-3 border-t border-slate-100 dark:border-slate-800 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors" style={{ background: 'none', border: '1px solid var(--border-color)', cursor: 'pointer' }}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal de edição de item ──────────────────────────────
interface ModalEditarItemProps {
  item: OrcamentoItemNode;
  orcamentoId: string;
  uf: string;
  desonerado: boolean;
  onClose: () => void;
  onSalvo: (msg: string) => void;
}

function ModalEditarItem({ item, orcamentoId, uf, desonerado, onClose, onSalvo }: ModalEditarItemProps) {
  const queryClient = useQueryClient();
  const [descricao, setDescricao] = useState(item.descricao || '');
  const [unidade, setUnidade] = useState(item.unidade || '');
  const [quantidade, setQuantidade] = useState(String(item.quantidade || 1));
  const [insumos, setInsumos] = useState<Array<{
    id: string; codigo?: string; descricao: string; unidade: string;
    coeficiente: number; precoUnitario: number; tipo: string; usouFallbackSP?: boolean;
  }>>([]);
  const [carregandoInsumos, setCarregandoInsumos] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [adicionandoInsumo, setAdicionandoInsumo] = useState(false);
  const [novoInsumo, setNovoInsumo] = useState({
    descricao: '', unidade: '', coeficiente: '1', precoUnitario: '', tipo: 'MATERIAL'
  });

  const baseItem = resolverBaseOrigemItem(item);
  const isPropria = baseItem === 'PROPRIA';
  const isGoinfra = baseItem === 'GOINFRA' && !!item.codigo;
  const isSinapi = (baseItem === 'SINAPI' || baseItem === 'TCPO') && !!item.codigo;
  const isOficial = isSinapi || isGoinfra;

  function fmtMoeda(v: number) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  const totalInsumos = insumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0);

  useEffect(() => {
    async function carregarInsumos() {
      setCarregandoInsumos(true);
      try {
        if (isPropria && item.codigo) {
          const res = await basePropiaApi.listar({ busca: item.codigo, limit: 1 });
          const comp = (res.composicoes || [])[0];
          if (comp) setInsumos(comp.insumos || []);
        } else if (isGoinfra && item.codigo) {
          const detalhe = await goinfraApi.detalheComposicao(item.codigo, desonerado);
          setInsumos((detalhe.itens || []).map((it) => ({
            id: `goinfra-${it.itemCodigo}-${it.ordem}`,
            codigo: it.itemCodigo,
            descricao: it.itemDescricao || it.itemCodigo,
            unidade: it.unidade || 'UN',
            coeficiente: Number(it.coeficiente) || 1,
            precoUnitario: Number(it.precoUnitario) || 0,
            tipo: it.itemTipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL',
          })));
        } else if (isSinapi && item.codigo) {
          const detalhe = await sinapiApi.detalheComposicao(item.codigo, uf, desonerado);
          setInsumos((detalhe.itens || []).map((it: {
            itemTipo: string; itemCodigo: string; itemDescricao?: string;
            unidade?: string; coeficiente: string | number; precoUnitario?: string | number | null; usouFallbackSP?: boolean;
          }) => ({
            id: `sinapi-${it.itemCodigo}`,
            codigo: it.itemCodigo,
            descricao: it.itemDescricao || it.itemCodigo,
            unidade: it.unidade || 'UN',
            coeficiente: Number(it.coeficiente) || 1,
            precoUnitario: Number(it.precoUnitario) || 0,
            tipo: it.itemTipo === 'COMPOSICAO' ? 'MAO_DE_OBRA' : 'MATERIAL',
            usouFallbackSP: it.usouFallbackSP ?? false,
          })));
        }
      } catch {
        setInsumos([]);
      } finally {
        setCarregandoInsumos(false);
      }
    }
    carregarInsumos();
  }, []);

  function handleAdicionarInsumo() {
    if (!novoInsumo.descricao.trim() || !novoInsumo.unidade.trim()) return;
    setInsumos(prev => [...prev, {
      id: `temp-${Date.now()}`,
      descricao: novoInsumo.descricao.trim(),
      unidade: novoInsumo.unidade.trim(),
      coeficiente: parseFloat(novoInsumo.coeficiente) || 1,
      precoUnitario: parseFloat(novoInsumo.precoUnitario) || 0,
      tipo: novoInsumo.tipo,
    }]);
    setNovoInsumo({ descricao: '', unidade: '', coeficiente: '1', precoUnitario: '', tipo: 'MATERIAL' });
    setAdicionandoInsumo(false);
  }

  async function handleSalvar() {
    if (!descricao.trim() || !unidade.trim()) {
      setError('Descrição e unidade são obrigatórios');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const precoUnitario = totalInsumos > 0 ? totalInsumos : Number(item.precoUnitario);

      if (isOficial) {
        // Criar nova composição na Base Própria com os insumos editados (zero colisão entre SINAPI e GOINFRA)
        const novaComp = await basePropiaApi.criar({
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          precoUnitario: 0,
          insumos: insumos.map(ins => ({
            codigo: ins.codigo,
            descricao: ins.descricao,
            unidade: ins.unidade,
            coeficiente: ins.coeficiente,
            precoUnitario: ins.precoUnitario,
            tipo: ins.tipo,
          })),
        });
        await api.put(`/orcamentos/${orcamentoId}/itens/${item.id}`, {
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          quantidade: parseFloat(quantidade) || 1,
          precoUnitario,
          codigo: novaComp.codigo,
          baseOrigem: 'PROPRIA',
        });
        queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
        onSalvo(`✓ Item convertido para Base Própria (${novaComp.codigo})`);
      } else if (isPropria) {
        // Buscar composição da Base Própria pelo código
        const resBP = await basePropiaApi.listar({ busca: item.codigo!, limit: 1 });
        const compBP = (resBP.composicoes || [])[0];
        if (compBP) {
          await basePropiaApi.atualizar(compBP.id, {
            descricao: descricao.trim(),
            unidade: unidade.trim(),
          });
          const insumosOriginais: Array<{ id: string; coeficiente: number; precoUnitario: number }> = compBP.insumos || [];
          const idsAtuais = insumos
            .filter(i => !i.id.startsWith('temp-') && !i.id.startsWith('sinapi-') && !i.id.startsWith('goinfra-'))
            .map(i => i.id);
          for (const ins of insumosOriginais) {
            if (!idsAtuais.includes(ins.id)) await basePropiaApi.removerInsumo(compBP.id, ins.id);
          }
          const originaisMap = Object.fromEntries(insumosOriginais.map(i => [i.id, i]));
          for (const ins of insumos.filter(i => !i.id.startsWith('temp-') && !i.id.startsWith('sinapi-') && !i.id.startsWith('goinfra-'))) {
            const original = originaisMap[ins.id];
            if (original && (original.coeficiente !== ins.coeficiente || original.precoUnitario !== ins.precoUnitario)) {
              await basePropiaApi.editarInsumo(compBP.id, ins.id, {
                coeficiente: ins.coeficiente,
                precoUnitario: ins.precoUnitario,
              });
            }
          }
          for (const ins of insumos.filter(i => i.id.startsWith('temp-'))) {
            await basePropiaApi.adicionarInsumo(compBP.id, {
              descricao: ins.descricao,
              unidade: ins.unidade,
              coeficiente: ins.coeficiente,
              precoUnitario: ins.precoUnitario,
              tipo: ins.tipo,
            });
          }
        }
        await api.put(`/orcamentos/${orcamentoId}/itens/${item.id}`, {
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          quantidade: parseFloat(quantidade) || 1,
          precoUnitario,
        });
        queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
        onSalvo('✓ Item atualizado com sucesso');
      } else {
        // Item manual — atualiza apenas o item do orçamento
        await api.put(`/orcamentos/${orcamentoId}/itens/${item.id}`, {
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          quantidade: parseFloat(quantidade) || 1,
          precoUnitario: Number(item.precoUnitario),
        });
        queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
        onSalvo('✓ Item atualizado com sucesso');
      }
      onClose();
    } catch {
      setError('Erro ao salvar. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  const labelStyle: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' };
  const tipoBadge = (tipo: string) => ({
    background: tipo === 'MATERIAL' ? 'var(--blue-bg)' : tipo === 'MAO_DE_OBRA' ? 'var(--green-bg)' : 'var(--amber-bg)',
    color: tipo === 'MATERIAL' ? 'var(--blue-text)' : tipo === 'MAO_DE_OBRA' ? 'var(--green-text)' : 'var(--amber-text)',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '80vw', maxWidth: 1100, height: '80vh' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0', flexShrink: 0 }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>✏️</div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>
              Editar Item {isOficial ? '— será salvo na Base Própria' : isPropria ? `— ${item.codigo}` : ''}
            </div>
            {isOficial && (
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 2 }}>
                Este item {isGoinfra ? 'GOINFRA' : 'SINAPI'} será convertido para a sua Base Própria com um novo código BP
              </div>
            )}
          </div>
          {totalInsumos > 0 && (
            <span style={{ color: '#a7f3d0', fontWeight: 700, fontSize: 16 }}>{fmtMoeda(totalInsumos)}</span>
          )}
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Campos principais */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-color)', flexShrink: 0, display: 'grid', gridTemplateColumns: '1fr 90px 90px', gap: 12 }}>
          <div>
            <label style={labelStyle}>DESCRIÇÃO *</label>
            <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5 text-sm" value={descricao} onChange={e => setDescricao(e.target.value)}
              style={{ marginTop: 4, width: '100%' }} autoFocus />
          </div>
          <div>
            <label style={labelStyle}>UNIDADE</label>
            <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5 text-sm" value={unidade} onChange={e => setUnidade(e.target.value)}
              style={{ marginTop: 4, width: '100%' }} />
          </div>
          <div>
            <label style={labelStyle}>QUANTIDADE</label>
            <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5 text-sm" type="number" value={quantidade} onChange={e => setQuantidade(e.target.value)}
              style={{ marginTop: 4, width: '100%' }} />
          </div>
        </div>

        {/* Tabela de insumos */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0' }}>
            <span style={{ ...labelStyle, fontSize: 11 }}>INSUMOS {insumos.length > 0 && `(${insumos.length})`}</span>
            {!adicionandoInsumo && (
              <button className="btn btn-outline btn-sm" onClick={() => setAdicionandoInsumo(true)}>+ Adicionar</button>
            )}
          </div>

          {carregandoInsumos && (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-faint)' }}>Carregando insumos...</div>
          )}

          {!carregandoInsumos && insumos.length === 0 && !adicionandoInsumo && (
            <div style={{ fontSize: 13, color: 'var(--text-faint)', fontStyle: 'italic', padding: '8px 0' }}>
              Nenhum insumo — clique em "+ Adicionar" para incluir
            </div>
          )}

          {!carregandoInsumos && insumos.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)' }}>
                  {['TIPO', 'DESCRIÇÃO', 'UN', 'COEF.', 'R$/UN', 'TOTAL', ''].map(col => (
                    <th key={col} style={{ padding: '8px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'left', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0, background: 'var(--bg-subtle)' }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {insumos.map(ins => (
                  <tr key={ins.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3, ...tipoBadge(ins.tipo) }}>
                        {ins.tipo === 'MATERIAL' ? 'MAT' : ins.tipo === 'MAO_DE_OBRA' ? 'MO' : 'EQP'}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px', fontSize: 13, color: 'var(--text-secondary)' }}>{ins.descricao}</td>
                    <td style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-muted)' }}>{ins.unidade}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <input type="number" value={ins.coeficiente}
                        onChange={e => setInsumos(prev => prev.map(i => i.id === ins.id ? { ...i, coeficiente: parseFloat(e.target.value) || 0 } : i))}
                        style={{ width: 70, padding: '3px 6px', border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--input-text)', borderRadius: 6, fontSize: 12, textAlign: 'right' }} />
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input type="number" value={ins.precoUnitario}
                          onChange={e => setInsumos(prev => prev.map(i => i.id === ins.id ? { ...i, precoUnitario: parseFloat(e.target.value) || 0 } : i))}
                          style={{ width: 90, padding: '3px 6px', border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--input-text)', borderRadius: 6, fontSize: 12, textAlign: 'right' }} />
                        {ins.usouFallbackSP && (
                          <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--amber-bg)', color: 'var(--amber-text)', padding: '1px 5px', borderRadius: 3 }}>ref. SP</span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600, color: 'var(--green-text)' }}>{fmtMoeda(ins.coeficiente * ins.precoUnitario)}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <button onClick={() => setInsumos(prev => prev.filter(i => i.id !== ins.id))}
                        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 16 }}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {adicionandoInsumo && (
            <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 8, padding: 12, marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 80px 80px 110px', gap: 8, alignItems: 'end' }}>
                <div>
                  <label style={labelStyle}>TIPO</label>
                  <select className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-sm" value={novoInsumo.tipo} onChange={e => setNovoInsumo(p => ({ ...p, tipo: e.target.value }))}
                    style={{ marginTop: 3, width: '100%' }}>
                    <option value="MATERIAL">Material</option>
                    <option value="MAO_DE_OBRA">Mão de Obra</option>
                    <option value="EQUIPAMENTO">Equipamento</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>DESCRIÇÃO *</label>
                  <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-sm" value={novoInsumo.descricao} onChange={e => setNovoInsumo(p => ({ ...p, descricao: e.target.value }))}
                    placeholder="Descrição do insumo" style={{ marginTop: 3, width: '100%' }} autoFocus />
                </div>
                <div>
                  <label style={labelStyle}>UN *</label>
                  <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-sm" value={novoInsumo.unidade} onChange={e => setNovoInsumo(p => ({ ...p, unidade: e.target.value }))}
                    style={{ marginTop: 3, width: '100%' }} />
                </div>
                <div>
                  <label style={labelStyle}>COEF.</label>
                  <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-sm" type="number" value={novoInsumo.coeficiente} onChange={e => setNovoInsumo(p => ({ ...p, coeficiente: e.target.value }))}
                    style={{ marginTop: 3, width: '100%' }} />
                </div>
                <div>
                  <label style={labelStyle}>R$/UN</label>
                  <input className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-sm" type="number" value={novoInsumo.precoUnitario} onChange={e => setNovoInsumo(p => ({ ...p, precoUnitario: e.target.value }))}
                    placeholder="0,00" style={{ marginTop: 3, width: '100%' }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setAdicionandoInsumo(false)}>Cancelar</button>
                <button className="btn btn-primary btn-sm" onClick={handleAdicionarInsumo}
                  disabled={!novoInsumo.descricao.trim() || !novoInsumo.unidade.trim()}>+ Adicionar</button>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Total: <strong style={{ color: 'var(--green-text)', fontSize: 16 }}>{fmtMoeda(totalInsumos)}</strong>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {error && <span style={{ fontSize: 13, color: 'var(--red-text)' }}>{error}</span>}
            <button className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancelar</button>
            <button className="btn btn-primary" onClick={handleSalvar} disabled={loading || !descricao.trim()}>
              {loading ? 'Salvando...' : isOficial ? '✓ Converter para Base Própria' : '✓ Salvar alterações'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal de confirmação de exclusão ─────────────────────
function ConfirmarExclusaoModal({
  open,
  onClose,
  onConfirmar,
  itemDesc,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmar: () => void;
  itemDesc: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        <div className="bg-red-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-red-500 rounded-lg flex items-center justify-center text-sm">✕</div>
            <h2 className="font-bold text-sm">Confirmar exclusão</h2>
          </div>
          <button onClick={onClose} className="text-red-300 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">Tem certeza que deseja excluir este item do orçamento?</p>
          <div className="bg-slate-50 dark:bg-slate-800 rounded-lg px-4 py-3">
            <p className="text-xs text-slate-400 mb-1 font-semibold uppercase tracking-wide">Item</p>
            <p className="text-sm text-slate-700 dark:text-slate-100 font-medium line-clamp-2">{itemDesc}</p>
          </div>
          <p className="text-xs text-slate-400">Esta ação não pode ser desfeita.</p>
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => { onConfirmar(); onClose(); }}
              className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
            >
              Sim, excluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal de mover item entre capítulos ──────────────────
function MoverItemModal({
  open,
  onClose,
  itemDesc,
  capitulos,
  onMover,
}: {
  open: boolean;
  onClose: () => void;
  itemDesc: string;
  capitulos: Array<{ id: string; descricao: string; codigo: string | null }>;
  onMover: (novoCapituloId: string) => void;
}) {
  const [capituloDestino, setCapituloDestino] = useState('');

  useEffect(() => {
    if (!open) setCapituloDestino('');
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div
          className="text-white px-6 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm">↔</div>
            <h2 className="font-bold text-sm">Mover para outro capítulo</h2>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>
        <div className="p-6 space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800 rounded-lg px-4 py-3">
            <p className="text-xs text-slate-400 mb-1 font-semibold uppercase tracking-wide">Item</p>
            <p className="text-sm text-slate-700 dark:text-slate-100 font-medium line-clamp-2">{itemDesc}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Mover para o capítulo
            </label>
            <select
              value={capituloDestino}
              onChange={e => setCapituloDestino(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 bg-white"
            >
              <option value="">— Selecione o capítulo destino —</option>
              {capitulos.map(cap => (
                <option key={cap.id} value={cap.id}>
                  {cap.codigo ? `${cap.codigo} — ` : ''}{cap.descricao}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">
              Cancelar
            </button>
            <button type="button"
              onClick={() => { if (capituloDestino) { onMover(capituloDestino); onClose(); } }}
              disabled={!capituloDestino}
              className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors">
              Mover item
            </button>
          </div>
        </div>
      </div>
    </div>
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

// ─── Modal de atualização de preços (SINAPI ou GOINFRA) ────
const NOMES_MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

type PreviewAtualizacaoGenerico = {
  base: 'SINAPI' | 'GOINFRA';
  versaoAtual: { mes: number | null; ano: number | null };
  versaoNova: { mes: number | null; ano: number | null };
  itens: Array<{
    id: string;
    descricao: string;
    codigo: string;
    quantidade: number | null;
    precoAtual: number;
    precoNovo: number;
    diferenca: number;
    percentualMudanca: number;
  }>;
  totalAtual: number;
  totalNovo: number;
  diferencaTotal: number;
};

function ModalAtualizacaoPrecos({
  open,
  onClose,
  preview,
  onConfirmar,
  confirmando,
}: {
  open: boolean;
  onClose: () => void;
  preview: PreviewAtualizacaoGenerico;
  onConfirmar: () => void;
  confirmando: boolean;
}) {
  if (!open) return null;

  const nomeMes = (m: number | null) => m ? (NOMES_MESES[m - 1] ?? String(m)) : '—';
  const fmtR = (v: number) => `R$ ${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={!confirmando ? onClose : undefined} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col"
        style={{ width: '80vw', maxWidth: 900, maxHeight: '80vh' }}>

        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm">🔄</div>
            <div>
              <h2 className="font-bold text-sm">Atualizar preços {preview.base}</h2>
              <p className="text-white/80 text-xs mt-0.5">
                {nomeMes(preview.versaoAtual.mes)}/{preview.versaoAtual.ano ?? '—'} → {nomeMes(preview.versaoNova.mes)}/{preview.versaoNova.ano ?? '—'}
              </p>
            </div>
          </div>
          {!confirmando && (
            <button onClick={onClose} className="text-white/80 hover:text-white transition-colors text-lg leading-none">✕</button>
          )}
        </div>

        {/* Cards de resumo */}
        <div style={{ display: 'flex', gap: 12, padding: '14px 24px', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          {[
            { label: 'Itens a atualizar', value: String(preview.itens.length), color: 'var(--text-primary)' },
            { label: 'Total atual',       value: fmtR(preview.totalAtual),      color: 'var(--text-muted)' },
            { label: 'Total novo',        value: fmtR(preview.totalNovo),       color: 'var(--text-primary)' },
            {
              label: 'Diferença',
              value: `${preview.diferencaTotal >= 0 ? '+' : '-'}${fmtR(preview.diferencaTotal)}`,
              color: preview.diferencaTotal >= 0 ? 'var(--green-text)' : 'var(--red-text)',
            },
          ].map(card => (
            <div key={card.label} style={{
              flex: 1, background: 'var(--bg-surface)', borderRadius: 8,
              padding: '8px 12px', border: '1px solid var(--border-color)',
            }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {card.label}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: card.color, marginTop: 3 }}>
                {card.value}
              </div>
            </div>
          ))}
        </div>

        {/* Tabela de itens */}
        <div className="flex-1 overflow-auto">
          {preview.itens.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 text-sm">
              <div className="text-3xl mb-2">✓</div>
              <p>Nenhum item com código {preview.base} para atualizar.</p>
            </div>
          ) : (
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
                  {['Código', 'Descrição', 'Preço atual', 'Novo preço', 'Diferença'].map(h => (
                    <th key={h} style={{
                      padding: '8px 14px', textAlign: h === 'Descrição' ? 'left' : 'right',
                      fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase',
                      ...(h === 'Código' && { textAlign: 'left' }),
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.itens.map(item => (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '9px 14px', fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)' }}>
                      {item.codigo}
                    </td>
                    <td style={{ padding: '9px 14px', color: 'var(--text-secondary)', maxWidth: 280 }}>
                      <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as React.CSSProperties}>
                        {item.descricao}
                      </span>
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text-muted)' }}>
                      {fmtR(item.precoAtual)}
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {fmtR(item.precoNovo)}
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right' }}>
                      <span style={{ fontWeight: 600, color: item.diferenca >= 0 ? 'var(--green-text)' : 'var(--red-text)' }}>
                        {item.diferenca >= 0 ? '+' : '-'}{fmtR(item.diferenca)}
                      </span>
                      <span style={{ display: 'block', fontSize: 10, color: item.percentualMudanca >= 0 ? 'var(--green-text)' : 'var(--red-text)' }}>
                        ({item.percentualMudanca >= 0 ? '+' : ''}{item.percentualMudanca.toFixed(1)}%)
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Rodapé */}
        <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', gap: 10, justifyContent: 'flex-end', flexShrink: 0 }}>
          <button
            disabled={confirmando}
            onClick={onClose}
            style={{
              padding: '9px 20px', borderRadius: 8, border: '1px solid var(--border-color)',
              background: 'var(--bg-elevated)', color: 'var(--text-secondary)', fontSize: 14, fontWeight: 600,
              cursor: confirmando ? 'not-allowed' : 'pointer',
            }}
          >
            Cancelar
          </button>
          <button
            disabled={confirmando || preview.itens.length === 0}
            onClick={onConfirmar}
            style={{
              padding: '9px 20px', borderRadius: 8, border: 'none',
              background: confirmando || preview.itens.length === 0 ? '#36adc6' : '#0588A6',
              color: 'white', fontSize: 14, fontWeight: 700,
              cursor: confirmando || preview.itens.length === 0 ? 'not-allowed' : 'pointer',
              fontFamily: "'DM Sans', sans-serif",
            }}
          >
            {confirmando ? '⏳ Atualizando...' : `Confirmar atualização (${preview.itens.length} itens)`}
          </button>
        </div>
      </div>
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
  const atualizarOrc  = useAtualizarOrcamento(orcamentoId);
  const reordenarItens = useReordenarItens(orcamentoId);
  const queryClient   = useQueryClient();

  // ─── UI state ─────────────────────────────────────────────
  const [collapsed, setCollapsed]   = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sinapiOpen, setSinapiOpen] = useState(false);
  const [goinfraOpen, setGoinfraOpen] = useState(false);
  const [modalBasePropriaOpen, setModalBasePropriaOpen] = useState(false);
  const [capituloInicialModal, setCapituloInicialModal] = useState<string | undefined>(undefined);
  const [modalBdiOpen, setModalBdiOpen] = useState(false);
  const [modalObsOpen, setModalObsOpen] = useState(false);
  const [versaoSinapi, setVersaoSinapi] = useState<{ mes: number; ano: number } | null>(null);
  const [versaoGoinfra, setVersaoGoinfra] = useState<{ mes: number; ano: number } | null>(null);
  const [bdiEdit, setBdiEdit]       = useState(false);
  const [toasts, setToasts]         = useState<ToastItem[]>([]);
  const toastRef   = useRef(0);
  // ─── Estado de edição inline da descrição ─────────────────
  const [editRowId, setEditRowId]   = useState<string | null>(null);
  const [editValue, setEditValue]   = useState('');
  const [editandoItem, setEditandoItem] = useState<OrcamentoItemNode | null>(null);
  const [moverItem, setMoverItem]   = useState<{ id: string; descricao: string } | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState<{ id: string; descricao: string } | null>(null);
  const [verDetalhamento, setVerDetalhamento] = useState<{ codigo: string; descricao: string } | null>(null);
  const [verDetalhamentoGoinfra, setVerDetalhamentoGoinfra] = useState<{ codigo: string } | null>(null);
  const [verDetalhamentoBP, setVerDetalhamentoBP] = useState<{ codigo: string; descricao: string } | null>(null);
  // Ref para cancelar o onBlur quando Escape é pressionado
  const editCancelledRef            = useRef(false);

  // ─── Atualização de preços SINAPI / GOINFRA ───────────────
  const [modalAtualizacaoOpen, setModalAtualizacaoOpen]     = useState(false);
  const [previewAtualizacao, setPreviewAtualizacao]         = useState<PreviewAtualizacaoGenerico | null>(null);
  const [carregandoPreview, setCarregandoPreview]           = useState<'SINAPI' | 'GOINFRA' | null>(null);
  const [confirmandoAtualizacao, setConfirmandoAtualizacao] = useState(false);
  const [exportandoArquivo, setExportandoArquivo]           = useState(false);

  const toast = useCallback((msg: string, type: ToastItem['type'] = 'success') => {
    const id = ++toastRef.current;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3500);
  }, []);

  // Busca as versões SINAPI e GOINFRA ativas ao montar a página
  useEffect(() => {
    sinapiApi.versaoAtiva()
      .then(v => {
        if (v && v.mesReferencia && v.anoReferencia) {
          setVersaoSinapi({ mes: v.mesReferencia, ano: v.anoReferencia });
        }
      })
      .catch(() => null);
    goinfraApi.versaoAtiva()
      .then(v => {
        if (v && v.mesReferencia && v.anoReferencia) {
          setVersaoGoinfra({ mes: v.mesReferencia, ano: v.anoReferencia });
        }
      })
      .catch(() => null);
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

  const handleExcluirItem = useCallback((itemId: string) => {
    excluirItem.mutate(itemId, {
      onSuccess: () => { toast('Item excluído', 'info'); setSelectedId(null); },
      onError: (e: any) => toast(e.message, 'error'),
    });
  }, [excluirItem, toast]);

  const handleBdiChange = useCallback((novosBdi: number) => {
    atualizarOrc.mutate(
      { bdiPercentual: novosBdi, bdiDetalhesJson: null },
      {
        onSuccess: () => toast(`BDI atualizado para ${novosBdi.toFixed(2).replace('.', ',')}%`),
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [atualizarOrc, toast]);

  const handleAplicarBdiTcu = useCallback((bdiPercentual: number, bdiDetalhesJson: string) => {
    atualizarOrc.mutate(
      { bdiPercentual, bdiDetalhesJson },
      {
        onSuccess: () => {
          setModalBdiOpen(false);
          toast(`BDI TCU aplicado: ${bdiPercentual.toFixed(2).replace('.', ',')}%`);
        },
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [atualizarOrc, toast]);

  const handleSalvarObservacoes = useCallback((dados: ObservacoesOrcamentoPayload) => {
    atualizarOrc.mutate(dados, {
      onSuccess: () => {
        setModalObsOpen(false);
        toast('Observações e condições salvas');
      },
      onError: (e: any) => toast(e.message, 'error'),
    });
  }, [atualizarOrc, toast]);

  const handleStatusChange = useCallback((novoStatus: StatusOrcamento) => {
    atualizarOrc.mutate(
      { status: novoStatus },
      {
        onSuccess: () => toast('Status do orçamento atualizado'),
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [atualizarOrc, toast]);

  const handleMoverOrdem = useCallback((listaIds: string[], idx: number, dir: -1 | 1) => {
    const destino = idx + dir;
    if (destino < 0 || destino >= listaIds.length) return;
    const novaLista = [...listaIds];
    [novaLista[idx], novaLista[destino]] = [novaLista[destino], novaLista[idx]];
    reordenarItens.mutate(
      novaLista.map((id, ordem) => ({ id, ordem })),
      {
        onError: (e: any) => toast(e.message || 'Erro ao reordenar', 'error'),
      }
    );
  }, [reordenarItens, toast]);

  const handleMoverItem = useCallback(async (itemId: string, novoCapituloId: string) => {
    try {
      await api.put(`/orcamentos/${orcamentoId}/itens/${itemId}/mover`, { novoCapituloId });
      toast('Item movido com sucesso', 'success');
      queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
    } catch {
      toast('Erro ao mover item', 'error');
    }
  }, [orcamentoId, queryClient, toast]);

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

  // ─── Handlers de atualização de preços SINAPI / GOINFRA ───
  const handleAbrirAtualizacaoSinapi = useCallback(async () => {
    setCarregandoPreview('SINAPI');
    try {
      const data: AtualizacaoPrecosSinapiPreview = await orcamentosApi.previewAtualizacaoSinapi(orcamentoId);
      setPreviewAtualizacao({
        base: 'SINAPI',
        versaoAtual: data.versaoAtual,
        versaoNova: data.versaoNova,
        itens: data.itens.map(i => ({ ...i, codigo: i.codigoSinapi })),
        totalAtual: data.totalAtual,
        totalNovo: data.totalNovo,
        diferencaTotal: data.diferencaTotal,
      });
      setModalAtualizacaoOpen(true);
    } catch {
      toast('Erro ao carregar preview de preços SINAPI', 'error');
    } finally {
      setCarregandoPreview(null);
    }
  }, [orcamentoId, toast]);

  const handleAbrirAtualizacaoGoinfra = useCallback(async () => {
    setCarregandoPreview('GOINFRA');
    try {
      const data: AtualizacaoPrecosGoinfraPreview = await orcamentosApi.previewAtualizacaoGoinfra(orcamentoId);
      setPreviewAtualizacao({
        base: 'GOINFRA',
        versaoAtual: data.versaoAtual,
        versaoNova: { mes: data.versaoNova.mes, ano: data.versaoNova.ano },
        itens: data.itens.map(i => ({ ...i, codigo: i.codigoGoinfra })),
        totalAtual: data.totalAtual,
        totalNovo: data.totalNovo,
        diferencaTotal: data.diferencaTotal,
      });
      setModalAtualizacaoOpen(true);
    } catch {
      toast('Erro ao carregar preview de preços GOINFRA', 'error');
    } finally {
      setCarregandoPreview(null);
    }
  }, [orcamentoId, toast]);

  const handleConfirmarAtualizacao = useCallback(async () => {
    if (!previewAtualizacao) return;
    setConfirmandoAtualizacao(true);
    try {
      const base = previewAtualizacao.base;
      const result = base === 'GOINFRA'
        ? await orcamentosApi.confirmarAtualizacaoGoinfra(orcamentoId)
        : await orcamentosApi.confirmarAtualizacaoSinapi(orcamentoId);
      toast(`${result.itensAtualizados} item(ns) atualizado(s) com preços ${base}`);
      setModalAtualizacaoOpen(false);
      setPreviewAtualizacao(null);
      queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
    } catch {
      toast('Erro ao aplicar atualização de preços', 'error');
    } finally {
      setConfirmandoAtualizacao(false);
    }
  }, [orcamentoId, previewAtualizacao, queryClient, toast]);

  const handleExportarArquivo = useCallback(async () => {
    if (!orc || exportandoArquivo) return;
    setExportandoArquivo(true);
    try {
      const { blob, filename } = await orcamentosApi.exportarArquivo(orc.id);
      baixarBlobArquivo(blob, filename || gerarNomeFallbackOrcaLivre(orc.nome, orc.numeroOrcamento));
      toast('Orçamento exportado em .orcalivre');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao exportar orçamento', 'error');
    } finally {
      setExportandoArquivo(false);
    }
  }, [orc, exportandoArquivo, toast]);

  // ─── Flatten tree com filtro de collapse ──────────────────
  const arvore   = orc?.arvore ?? [];
  const capitulosPCI = arvore.filter(n => n.nivel === 1).map(n => ({
    id: n.id,
    descricao: n.descricao,
    codigo: n.codigo ?? null,
  }));
  const allFlat  = flattenTree(arvore);
  const totalAtual = arvore.reduce((s, c) => s + calcCapituloTotal(c), 0);
  const bdi      = Number(orc?.bdiPercentual ?? 0);
  const totalComBdi = totalAtual * (1 + bdi / 100);
  const bdiDetalhesSalvos = parseBdiDetalhes(orc?.bdiDetalhesJson);

  // Mapas de posição para reordenação (↑ / ↓)
  const capituloIds = arvore.map(c => c.id);
  const mapaPosItem = new Map<string, { listaIds: string[]; idx: number }>();
  for (const cap of arvore) {
    const itensCap = (cap.filhos ?? []).flatMap(g =>
      g.nivel === 3 ? [g] : (g.filhos ?? [])
    );
    const ids = itensCap.map(it => it.id);
    ids.forEach((itemId, idx) => {
      mapaPosItem.set(itemId, { listaIds: ids, idx });
    });
  }

  const itensNivel3All = allFlat.filter(r => r.nivel === 3);
  const temItensSinapi = itensNivel3All.some(r => resolverBaseOrigemItem(r) === 'SINAPI');
  const temItensGoinfra = itensNivel3All.some(r => resolverBaseOrigemItem(r) === 'GOINFRA');

  // Verifica se existe versão SINAPI mais nova que a do orçamento
  const versaoOrcamento = orc?.mesReferenceSinapi && orc?.anoReferenceSinapi
    ? { mes: Number(orc.mesReferenceSinapi), ano: Number(orc.anoReferenceSinapi) }
    : null;
  const temVersaoMaisNova = temItensSinapi && versaoSinapi && versaoOrcamento && (
    versaoSinapi.ano > versaoOrcamento.ano ||
    (versaoSinapi.ano === versaoOrcamento.ano && versaoSinapi.mes > versaoOrcamento.mes)
  );

  // Verifica se existe versão GOINFRA mais nova que a do orçamento
  const versaoOrcGoinfra = orc?.mesReferenceGoinfra && orc?.anoReferenceGoinfra
    ? { mes: Number(orc.mesReferenceGoinfra), ano: Number(orc.anoReferenceGoinfra) }
    : null;
  const temVersaoGoinfraMaisNova = temItensGoinfra && versaoGoinfra && (
    !versaoOrcGoinfra ||
    versaoGoinfra.ano > versaoOrcGoinfra.ano ||
    (versaoGoinfra.ano === versaoOrcGoinfra.ano && versaoGoinfra.mes > versaoOrcGoinfra.mes)
  );


  const skipSet = new Set<string>();
  const visibleRows: Array<OrcamentoItemNode & { depth: number }> = [];
  for (const row of allFlat) {
    if (skipSet.has(row.parentId ?? '')) { skipSet.add(row.id); continue; }
    // Ocultar grupos (nível 2) da visualização — existem no banco mas não são exibidos
    if (row.nivel === 2) {
      // Se o capítulo pai estiver colapsado, ocultar os filhos também
      if (collapsed.has(row.parentId ?? '')) {
        skipSet.add(row.id);
      }
      // Não adiciona o grupo ao visibleRows mas propaga o collapse
      if (collapsed.has(row.id) && row.filhos?.length) skipSet.add(row.id);
      continue;
    }
    visibleRows.push(row);
    if (collapsed.has(row.id) && row.filhos?.length) skipSet.add(row.id);
  }

  // ─── Loading / Error states ────────────────────────────────
  if (isLoading) return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%' }}>
      <style>{CSS}</style>
      <div className="topbar">
        <div className="topbar-left">
          <div className="skel" style={{ width: 200, height: 18 }} />
        </div>
      </div>
      <div style={{ padding: 24 }}><TableSkeleton /></div>
    </div>
  );

  if (isError) return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <style>{CSS}</style>
      <div style={{ textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Erro ao carregar orçamento</div>
        <div style={{ color: '#64748b', marginBottom: 24 }}>{(error as Error)?.message}</div>
        <button className="btn btn-primary" onClick={() => navigate('/orcamentos')}>
          ← Voltar para orçamentos
        </button>
      </div>
    </div>
  );

  // ─── Render ────────────────────────────────────────────────
  return (
    <>
      <style>{CSS}</style>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%' }}>
          {/* Topbar */}
          <div className="topbar">
            <div className="topbar-left">
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/orcamentos')} style={{ padding: '4px 8px' }}>←</button>
              <div className="topbar-breadcrumb">
                <span style={{ cursor: 'pointer' }} onClick={() => navigate('/orcamentos')}>Orçamentos</span>
                <span>›</span>
              </div>
              <div className="topbar-title">{orc?.nome}</div>
              {orc?.numeroOrcamento && (
                <span style={{
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'var(--text-brand-strong)',
                  background: 'var(--bg-brand-soft)',
                  border: '1px solid var(--info-border)',
                  padding: '2px 8px',
                  borderRadius: 6,
                  whiteSpace: 'nowrap',
                }}>
                  {orc.numeroOrcamento}
                </span>
              )}
              {orc && (
                <StatusOrcamentoBadge
                  status={orc.status}
                  onChange={handleStatusChange}
                  disabled={atualizarOrc.isPending}
                  size="sm"
                />
              )}
            </div>
            <div className="topbar-actions">
              {orc && (orc.status === 'APROVADO' || orc.status === 'EM_OBRA') && (
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => navigate(`/medicoes?orcamentoId=${orc.id}`)}
                  title="Abrir Boletim de Medição desta obra"
                >
                  Medições
                </button>
              )}
              <button
                className="btn btn-outline btn-sm"
                onClick={handleExportarArquivo}
                disabled={exportandoArquivo || !orc}
                title="Exportar orçamento editável (.orcalivre)"
              >
                {exportandoArquivo ? 'Exportando…' : '↓ Exportar (.orcalivre)'}
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setModalObsOpen(true)}
                title="Observações, validade e condições da proposta"
              >
                ≡ Observações
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => { setCapituloInicialModal(undefined); setModalBasePropriaOpen(true); }}
              >
                + Base Própria
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => { setCapituloInicialModal(undefined); setGoinfraOpen(true); }}
              >
                ⊕ Base GOINFRA
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => { setCapituloInicialModal(undefined); setSinapiOpen(true); }}
              >
                ⊕ Base SINAPI
              </button>
            </div>
          </div>

          {/* Barra do Cliente */}
          <div style={{
            background: 'var(--bg-surface)',
            borderBottom: '1px solid var(--border-color)',
            padding: '6px 24px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexShrink: 0,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                Nº Orça.
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, color: 'var(--text-brand)', whiteSpace: 'nowrap' }}>
                {orc?.numeroOrcamento ?? '—'}
              </span>
            </div>
            <span style={{ color: 'var(--border-color)', fontSize: 16 }}>|</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                Cliente
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                {orc?.cliente?.nome ?? '— Sem cliente —'}
              </span>
            </div>
            {orc?.enderecoObra && (
              <>
                <span style={{ color: 'var(--border-color)', fontSize: 16 }}>|</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                    Endereço da Obra
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    {orc.enderecoObra}
                  </span>
                </div>
              </>
            )}
            {orc?.areaM2 && (
              <>
                <span style={{ color: 'var(--border-color)', fontSize: 16 }}>|</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                    Área
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {Number(orc.areaM2).toLocaleString('pt-BR')} m²
                  </span>
                </div>
              </>
            )}
            {orc && (
              <>
                <span style={{ color: 'var(--border-color)', fontSize: 16, marginLeft: 'auto' }}>|</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  Criado: <strong style={{ color: 'var(--text-secondary)' }}>
                    {new Date(orc.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </strong>
                </span>
                <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>·</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  Mod.: <strong style={{ color: 'var(--text-secondary)' }}>
                    {new Date(orc.updatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </strong>
                </span>
              </>
            )}
          </div>

          {/* Info bar */}
          <div className="infobar">
            {/* Bloco 1: Referências SINAPI / GOINFRA + Estado */}
            <div className="infobar-block">
              <div className="infobar-label">Referência</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                {versaoSinapi ? `SINAPI ${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}` : 'SINAPI —'}
                {(temItensGoinfra || versaoOrcGoinfra) && (
                  <span style={{ color: 'var(--amber-text)', marginLeft: 8 }}>
                    · GOINFRA {versaoOrcGoinfra
                      ? `${String(versaoOrcGoinfra.mes).padStart(2, '0')}/${versaoOrcGoinfra.ano}`
                      : versaoGoinfra
                        ? `${String(versaoGoinfra.mes).padStart(2, '0')}/${versaoGoinfra.ano}`
                        : '—'}
                  </span>
                )}
              </div>
              <div className="infobar-sub">{orc?.estado ?? 'BR'} · {orc?.desonerado ? 'Com desoneração' : 'Sem desoneração'}</div>
            </div>

            {/* Bloco 2: Total sem BDI */}
            <div className="infobar-block">
              <div className="infobar-label">Total sem BDI</div>
              <div className="infobar-value">{fmtMoeda(totalAtual)}</div>
              <div className="infobar-sub">
                {arvore.length} cap. · {visibleRows.filter(r => r.nivel === 3).length} itens
              </div>
            </div>

            {/* Bloco 3: BDI */}
            <div className="infobar-block">
              <div className="infobar-label">BDI (%)</div>
              <div className="bdi-edit-wrap" style={{ flexWrap: 'wrap' }}>
                {bdiEdit ? (
                  <input
                    className="bdi-input"
                    defaultValue={String(bdi).replace('.', ',')}
                    autoFocus
                    onBlur={e => {
                      const v = parseFloat(e.target.value.replace(',', '.'));
                      if (Number.isFinite(v) && v >= 0 && v !== bdi) handleBdiChange(v);
                      setBdiEdit(false);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        const v = parseFloat((e.target as HTMLInputElement).value.replace(',', '.'));
                        if (Number.isFinite(v) && v >= 0 && v !== bdi) handleBdiChange(v);
                        setBdiEdit(false);
                      }
                      if (e.key === 'Escape') setBdiEdit(false);
                    }}
                  />
                ) : (
                  <div
                    className="infobar-value highlight"
                    onClick={() => setBdiEdit(true)}
                    title="Clique para editar manualmente"
                    style={{ cursor: 'pointer' }}
                  >
                    {bdi.toFixed(2).replace('.', ',')}%
                  </div>
                )}
                {!bdiEdit && (
                  <button
                    type="button"
                    onClick={() => setModalBdiOpen(true)}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 5,
                      border: '1px solid var(--info-border)',
                      background: 'var(--bg-brand-soft)',
                      color: 'var(--text-brand-strong)',
                      fontSize: 10.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                    title="Abrir calculadora oficial TCU (Acórdão 2622/2013)"
                  >
                    Calcular TCU
                  </button>
                )}
              </div>
              <div className="infobar-sub">
                {bdiDetalhesSalvos ? 'TCU detalhado (2622/2013)' : 'Manual · clique no valor ou calcule'}
              </div>
            </div>

            {/* Bloco 4: Total com BDI */}
            <div className="infobar-block">
              <div className="infobar-label">Total com BDI</div>
              <div className="infobar-value highlight">{fmtMoeda(totalComBdi)}</div>
              <div className="infobar-sub" style={{ color: 'var(--brand-500)', fontWeight: 600 }}>
                + {fmtMoeda(totalComBdi - totalAtual)} de BDI
              </div>
            </div>

            {/* Bloco 5: Custo por m² */}
            {orc?.areaM2 && Number(orc.areaM2) > 0 && (
              <div className="infobar-block">
                <div className="infobar-label">Custo / m²</div>
                <div className="infobar-value" style={{ color: 'var(--text-primary)' }}>
                  {fmtMoeda(totalComBdi / Number(orc.areaM2))}
                </div>
                <div className="infobar-sub">
                  {Number(orc.areaM2).toLocaleString('pt-BR')} m² · com BDI
                </div>
              </div>
            )}

            {/* Botões de atualização independente (SINAPI / GOINFRA) */}
            {(temVersaoMaisNova || temVersaoGoinfraMaisNova) && (
              <div style={{ marginLeft: 'auto', alignSelf: 'center', display: 'flex', gap: 6, flexShrink: 0 }}>
                {temVersaoMaisNova && (
                  <button
                    onClick={handleAbrirAtualizacaoSinapi}
                    disabled={carregandoPreview !== null}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 8,
                      border: '1.5px solid var(--info-border)',
                      background: 'var(--bg-brand-soft)',
                      color: 'var(--text-brand-strong)',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: carregandoPreview !== null ? 'not-allowed' : 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'background 0.15s',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    {carregandoPreview === 'SINAPI' ? '⏳ Carregando...' : '🔄 Atualizar SINAPI'}
                  </button>
                )}
                {temVersaoGoinfraMaisNova && (
                  <button
                    onClick={handleAbrirAtualizacaoGoinfra}
                    disabled={carregandoPreview !== null}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 8,
                      border: '1.5px solid var(--amber-border)',
                      background: 'var(--amber-bg)',
                      color: 'var(--amber-text)',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: carregandoPreview !== null ? 'not-allowed' : 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'background 0.15s',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    {carregandoPreview === 'GOINFRA' ? '⏳ Carregando...' : '🔄 Atualizar GOINFRA'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Tabela */}
          <div className="table-area">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 80 }}>Código</th>
                    <th style={{ width: 90 }}>Base</th>
                    <th>Descrição</th>
                    <th style={{ width: 52 }}>UN</th>
                    <th className="right" style={{ width: 100 }}>Qtd.</th>
                    <th className="right" style={{ width: 140, whiteSpace: 'nowrap' }}>Preço Unit.</th>
                    <th className="right" style={{ width: 150, whiteSpace: 'nowrap' }}>Total</th>
                    <th style={{ width: 64 }}></th>
                    <th style={{ width: 96 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={9}>
                        <div style={{ padding: '60px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                          <div style={{ fontSize: 32, marginBottom: 12 }}>📋</div>
                          <div style={{ fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>Orçamento vazio</div>
                          <div style={{ fontSize: 13 }}>Adicione capítulos e importe insumos da base SINAPI</div>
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
                            {row.nivel === 1 ? (
                              <span className="codigo-chip" style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-brand-strong)' }}>
                                {row.codigo}
                              </span>
                            ) : (
                              <span className="codigo-chip">{row.codigo}</span>
                            )}
                          </div>
                        </td>

                        {/* Base */}
                        <td>
                          <div className="td-inner">
                            {row.nivel === 3 && (() => {
                              const base = resolverBaseOrigemItem(row);
                              const label = formatarLabelBase(base);
                              const cls =
                                base === 'GOINFRA' ? 'base-goinfra' :
                                base === 'PROPRIA' ? 'base-propria' :
                                base === 'SINAPI' ? 'base-sinapi' :
                                base === 'TCPO' ? 'base-tcpo' :
                                'base-manual';
                              return <span className={`base-badge ${cls}`}>{label}</span>;
                            })()}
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
                                {(row.filhos ?? []).reduce((a, g) => a + (g.filhos?.length ?? 0) + (g.nivel === 3 ? 1 : 0), 0)} itens
                              </span>
                            ) : null}
                          </div>
                        </td>

                        {/* Preço Unit. */}
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div className="td-inner right">
                            {row.nivel === 3 && (
                              <span style={{ fontFamily: 'monospace', fontSize: 13 }}>
                                R$ {Number(row.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Total */}
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div className="td-inner right">
                            <span className="total-cell" style={{ whiteSpace: 'nowrap' }}>
                              {row.nivel === 1 ? fmtMoeda(capTotal) : row.nivel === 3 ? fmtMoeda(row.total) : null}
                            </span>
                          </div>
                        </td>

                        {/* Ver detalhamento / Reordenar capítulo */}
                        <td>
                          <div className="td-inner" style={{ justifyContent: 'center', gap: 2, padding: '8px 6px' }}>
                            {row.nivel === 1 ? (() => {
                              const capIdx = capituloIds.indexOf(row.id);
                              const podeSubir = capIdx > 0 && !reordenarItens.isPending;
                              const podeDescer = capIdx >= 0 && capIdx < capituloIds.length - 1 && !reordenarItens.isPending;
                              return (
                                <div style={{ display: 'flex', gap: 2 }} onClick={e => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    className="order-btn"
                                    disabled={!podeSubir}
                                    title="Mover capítulo para cima"
                                    onClick={() => handleMoverOrdem(capituloIds, capIdx, -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="order-btn"
                                    disabled={!podeDescer}
                                    title="Mover capítulo para baixo"
                                    onClick={() => handleMoverOrdem(capituloIds, capIdx, 1)}
                                  >
                                    ↓
                                  </button>
                                  <MenuAdicionarCapitulo
                                    onSinapi={() => { setCapituloInicialModal(row.id); setSinapiOpen(true); }}
                                    onGoinfra={() => { setCapituloInicialModal(row.id); setGoinfraOpen(true); }}
                                    onPropria={() => { setCapituloInicialModal(row.id); setModalBasePropriaOpen(true); }}
                                  />
                                </div>
                              );
                            })() : row.nivel === 3 && row.codigo ? (
                              <button
                                className="action-btn-olho"
                                title="Ver detalhamento analítico"
                                onClick={e => {
                                  e.stopPropagation();
                                  const base = resolverBaseOrigemItem(row);
                                  if (base === 'PROPRIA') {
                                    setVerDetalhamentoBP({ codigo: row.codigo!, descricao: row.descricao });
                                  } else if (base === 'GOINFRA') {
                                    setVerDetalhamentoGoinfra({ codigo: row.codigo! });
                                  } else {
                                    setVerDetalhamento({ codigo: row.codigo!, descricao: row.descricao });
                                  }
                                }}
                              >
                                👁
                              </button>
                            ) : null}
                          </div>
                        </td>

                        {/* Ações / Reordenar item / Percentual */}
                        <td>
                          <div className="td-inner" style={{ justifyContent: 'center', gap: 4, padding: '8px 6px' }}>
                            {row.nivel === 1 && totalAtual > 0 ? (
                              <div style={{
                                display: 'flex', flexDirection: 'column', alignItems: 'center',
                                background: 'var(--bg-brand-soft)', border: '1px solid var(--info-border)', borderRadius: 8,
                                padding: '4px 8px', minWidth: 52, maxWidth: 64,
                                margin: '0 4px 0 0',
                              }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-brand-strong)', whiteSpace: 'nowrap' }}>
                                  {pct.toFixed(1)}%
                                </span>
                                <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-brand)', letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                                  do total
                                </span>
                              </div>
                            ) : row.nivel === 3 ? (() => {
                              const pos = mapaPosItem.get(row.id);
                              const podeSubir = Boolean(pos && pos.idx > 0 && !reordenarItens.isPending);
                              const podeDescer = Boolean(pos && pos.idx < pos.listaIds.length - 1 && !reordenarItens.isPending);
                              return (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }} onClick={e => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    className="order-btn"
                                    disabled={!podeSubir}
                                    title="Mover item para cima"
                                    onClick={() => pos && handleMoverOrdem(pos.listaIds, pos.idx, -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="order-btn"
                                    disabled={!podeDescer}
                                    title="Mover item para baixo"
                                    onClick={() => pos && handleMoverOrdem(pos.listaIds, pos.idx, 1)}
                                  >
                                    ↓
                                  </button>
                                  <MenuAcoes
                                    onEditar={() => setEditandoItem(row)}
                                    onMover={() => setMoverItem({ id: row.id, descricao: row.descricao })}
                                    onExcluir={() => setConfirmarExclusao({ id: row.id, descricao: row.descricao })}
                                  />
                                </div>
                              );
                            })() : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

        </div>

      {/* Modal SINAPI */}
      <SinapiModal
        open={sinapiOpen}
        onClose={() => { setSinapiOpen(false); setCapituloInicialModal(undefined); }}
        orcamentoId={orcamentoId}
        uf={orc?.estado ?? 'SP'}
        desonerado={orc?.desonerado ?? false}
        capitulos={capitulosPCI}
        capituloInicialId={capituloInicialModal}
        onAdicionado={(msg) => {
          toast(msg, 'success');
          queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
          queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
        }}
      />

      {/* Modal GOINFRA */}
      <ModalBuscarGoinfra
        open={goinfraOpen}
        onClose={() => { setGoinfraOpen(false); setCapituloInicialModal(undefined); }}
        orcamentoId={orcamentoId}
        uf={orc?.estado ?? 'GO'}
        desonerado={orc?.desonerado ?? false}
        capitulos={capitulosPCI}
        capituloInicialId={capituloInicialModal}
        onAdicionado={(msg) => {
          toast(msg, 'success');
          queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
          queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
        }}
      />

      <MoverItemModal
        open={moverItem !== null}
        onClose={() => setMoverItem(null)}
        itemDesc={moverItem?.descricao ?? ''}
        capitulos={capitulosPCI}
        onMover={(novoCapituloId) => handleMoverItem(moverItem!.id, novoCapituloId)}
      />
      <ModalDetalhamento
        open={verDetalhamento !== null}
        onClose={() => setVerDetalhamento(null)}
        codigoSinapi={verDetalhamento?.codigo ?? null}
        descricao={verDetalhamento?.descricao ?? ''}
        uf={orc?.estado ?? 'SP'}
        desonerado={orc?.desonerado ?? false}
      />
      {verDetalhamentoGoinfra && (
        <ModalDetalhamentoGoinfra
          codigo={verDetalhamentoGoinfra.codigo}
          desonerado={orc?.desonerado ?? false}
          onFechar={() => setVerDetalhamentoGoinfra(null)}
        />
      )}
      <ConfirmarExclusaoModal
        open={confirmarExclusao !== null}
        onClose={() => setConfirmarExclusao(null)}
        itemDesc={confirmarExclusao?.descricao ?? ''}
        onConfirmar={() => {
          if (confirmarExclusao) handleExcluirItem(confirmarExclusao.id);
        }}
      />

      {/* Modal de atualização de preços SINAPI / GOINFRA */}
      {previewAtualizacao && (
        <ModalAtualizacaoPrecos
          open={modalAtualizacaoOpen}
          onClose={() => { setModalAtualizacaoOpen(false); setPreviewAtualizacao(null); }}
          preview={previewAtualizacao}
          onConfirmar={handleConfirmarAtualizacao}
          confirmando={confirmandoAtualizacao}
        />
      )}

      {modalBasePropriaOpen && orc && (
        <ModalBasePropria
          orcamentoId={orcamentoId}
          capitulos={allFlat.filter(r => r.nivel === 1).map(r => ({
            id: r.id,
            codigo: r.codigo ?? undefined,
            descricao: r.descricao,
          }))}
          capituloInicialId={capituloInicialModal}
          onClose={() => { setModalBasePropriaOpen(false); setCapituloInicialModal(undefined); }}
          onAdicionado={(msg) => {
            setModalBasePropriaOpen(false);
            setCapituloInicialModal(undefined);
            toast(msg, 'success');
            queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
          }}
        />
      )}

      {verDetalhamentoBP && (
        <ModalDetalhamentoBP
          codigo={verDetalhamentoBP.codigo}
          descricao={verDetalhamentoBP.descricao}
          onClose={() => setVerDetalhamentoBP(null)}
        />
      )}

      {editandoItem && (
        <ModalEditarItem
          item={editandoItem}
          orcamentoId={orcamentoId}
          uf={orc?.estado ?? 'SP'}
          desonerado={orc?.desonerado ?? false}
          onClose={() => setEditandoItem(null)}
          onSalvo={(msg) => {
            setEditandoItem(null);
            toast(msg, 'success');
            queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
          }}
        />
      )}

      {orc && (
        <ModalCalculadoraBDI
          open={modalBdiOpen}
          onClose={() => setModalBdiOpen(false)}
          orcamento={{
            bdiPercentual: bdi,
            bdiDetalhesJson: orc.bdiDetalhesJson,
            desonerado: orc.desonerado,
            totalSemBdi: totalAtual,
          }}
          onAplicar={handleAplicarBdiTcu}
          salvando={atualizarOrc.isPending}
        />
      )}

      {orc && (
        <ModalObservacoesOrcamento
          open={modalObsOpen}
          onClose={() => setModalObsOpen(false)}
          orcamento={orc}
          versaoSinapi={versaoSinapi}
          onSalvar={handleSalvarObservacoes}
          salvando={atualizarOrc.isPending}
        />
      )}

      <Toast toasts={toasts} />
    </>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS (embutido para portabilidade)
// ═══════════════════════════════════════════════════════════
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family:'DM Sans',sans-serif; background:var(--bg-app); color:var(--text-primary); }

  /* Topbar */
  .topbar { background:var(--bg-surface); border-bottom:1px solid var(--border-color); padding:0 24px; height:56px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
  .topbar-left { display:flex; align-items:center; gap:12px; min-width:0; }
  .topbar-breadcrumb { font-size:12px; color:var(--text-muted); display:flex; align-items:center; gap:6px; white-space:nowrap; }
  .topbar-breadcrumb span { color:var(--text-muted); }
  .topbar-breadcrumb span:first-child:hover { color:var(--text-secondary); }
  .topbar-breadcrumb span:last-child { color:var(--text-faint); }
  .topbar-title { font-size:15px; font-weight:700; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:300px; }
  .topbar-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }

  /* Buttons */
  .btn { display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; border:none; transition:all .15s; white-space:nowrap; font-family:'DM Sans',sans-serif; }
  .btn:disabled { opacity:.5; cursor:not-allowed; }
  .btn-ghost   { background:transparent; color:var(--text-secondary); }
  .btn-ghost:hover:not(:disabled)   { background:var(--bg-hover); }
  .btn-outline { background:transparent; color:var(--text-brand); border:1.5px solid var(--brand-300); }
  .btn-outline:hover:not(:disabled) { background:var(--bg-brand-soft); }
  .btn-primary { background:var(--brand-600); color:white; box-shadow:0 2px 8px rgba(5,136,166,.3); }
  .btn-primary:hover:not(:disabled) { background:var(--brand-700); }
  .btn-sm { padding:5px 10px; font-size:12px; border-radius:6px; }

  /* Infobar */
  .infobar { background:var(--bg-surface); border-bottom:1px solid var(--border-color); padding:8px 24px; display:flex; align-items:center; flex-shrink:0; }
  .infobar-block { flex:1; display:flex; flex-direction:column; gap:2px; padding:0 16px; border-right:1px solid var(--border-color); }
  .infobar-block:first-child { padding-left:0; }
  .infobar-block:last-child  { border-right:none; }
  .infobar-label { font-size:9px; font-weight:600; color:var(--text-muted); text-transform:uppercase; letter-spacing:.5px; }
  .infobar-value { font-size:15px; font-weight:700; color:var(--text-primary); font-family:'DM Mono',monospace; cursor:default; white-space:nowrap; }
  .infobar-value.highlight { color:var(--text-brand); }
  .infobar-sub   { font-size:10px; color:var(--text-muted); }
  .bdi-edit-wrap { display:flex; align-items:center; gap:6px; }
  .bdi-input { font-family:'DM Mono',monospace; font-size:15px; font-weight:700; color:var(--text-brand); border:none; width:56px; border-bottom:2px solid var(--brand-400); outline:none; background:transparent; }

  /* Table */
  .table-area { flex:1; overflow:hidden; display:flex; }
  .table-wrap  { flex:1; overflow-y:auto; background:var(--bg-surface); }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  thead { position:sticky; top:0; z-index:10; }
  thead tr { background:var(--table-head-bg); }
  th { padding:10px 14px; text-align:left; font-size:10px; font-weight:600; color:var(--table-head-text); text-transform:uppercase; letter-spacing:.8px; white-space:nowrap; border-bottom:2px solid var(--brand-700); }
  th.right { text-align:right; }
  tr.row-capitulo { background:var(--row-cap-bg); }
  tr.row-capitulo:hover { background:var(--row-cap-hover); }
  tr.row-grupo { background:var(--bg-subtle); }
  tr.row-grupo:hover { background:var(--bg-hover); }
  tr.row-item  { background:var(--bg-surface); }
  tr.row-item:hover { background:var(--bg-hover); }
  tr.selected { outline:1px solid var(--brand-400); }
  tr.saving { opacity:.6; }
  tr { border-bottom:1px solid var(--border-subtle); cursor:default; transition:background .1s; }
  tr.row-capitulo { border-bottom:2px solid var(--row-cap-border); }
  td { padding:0; }
  .td-inner { padding:10px 14px; display:flex; align-items:center; gap:8px; }
  .td-inner.right { justify-content:flex-end; }
  .indent-0 { padding-left:14px; }
  .indent-1 { padding-left:32px; }
  .indent-2 { padding-left:54px; }
  .row-capitulo .td-inner { font-weight:700; color:var(--text-brand-strong); font-size:12px; letter-spacing:.3px; }
  .row-grupo .td-inner    { font-weight:600; color:var(--text-secondary); font-size:12px; }
  .row-item .td-inner     { font-weight:400; color:var(--text-secondary); }
  .toggle-btn { width:18px; height:18px; flex-shrink:0; display:flex; align-items:center; justify-content:center; background:transparent; border:none; cursor:pointer; color:var(--text-brand); font-size:10px; border-radius:4px; transition:background .1s; }
  .toggle-btn:hover { background:rgba(5,136,166,.15); }
  .codigo-chip { font-family:'DM Mono',monospace; font-size:10px; font-weight:500; color:var(--text-muted); flex-shrink:0; min-width:72px; }
  .row-capitulo .codigo-chip { color:var(--text-brand); font-weight:600; min-width:auto; }
  .sinapi-tag { flex-shrink:0; display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px; background:var(--green-bg); color:var(--green-text); }
  .un-chip { flex-shrink:0; font-family:'DM Mono',monospace; font-size:11px; font-weight:500; color:var(--text-muted); background:var(--bg-subtle); padding:2px 7px; border-radius:4px; min-width:36px; text-align:center; }
  .edit-cell { display:inline-flex; align-items:center; gap:3px; font-family:'DM Mono',monospace; font-size:12px; font-weight:500; color:var(--text-secondary); padding:4px 8px; border-radius:6px; min-width:80px; cursor:pointer; transition:background .1s; }
  .edit-cell:hover { background:var(--bg-brand-soft-hover); color:var(--text-brand-strong); }
  .edit-input { font-family:'DM Mono',monospace; font-size:12px; font-weight:500; color:var(--text-brand-strong); border:1.5px solid var(--brand-400); border-radius:6px; padding:3px 8px; width:100px; outline:none; background:var(--bg-brand-soft); }
  .desc-edit-input { flex:1; font-size:13px; font-weight:600; padding:3px 8px; border:1.5px solid var(--brand-400); border-radius:6px; background:var(--input-bg); color:var(--input-text); font-family:'DM Sans',sans-serif; outline:none; min-width:0; box-shadow:0 0 0 3px rgba(5,136,166,.16); }
  .total-cell { font-family:'DM Mono',monospace; font-size:12px; font-weight:600; color:var(--text-primary); }
  .row-capitulo .total-cell { color:var(--text-brand-strong); font-size:13px; }
  .cap-progress-wrap { display:flex; flex-direction:column; gap:3px; max-width:100px; }
  .cap-progress-bar-track { height:3px; background:var(--bg-brand-soft-hover); border-radius:2px; overflow:hidden; }
  .cap-progress-bar-fill  { height:100%; background:var(--brand-500); border-radius:2px; transition:width .4s; }
  .cap-pct { font-size:10px; color:var(--text-brand); font-weight:600; }
  .row-actions { display:flex; align-items:center; gap:4px; opacity:0; transition:opacity .1s; }
  tr:hover .row-actions { opacity:1; }
  .action-btn { width:24px; height:24px; border-radius:5px; border:none; background:transparent; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:12px; color:var(--text-muted); transition:all .1s; font-family:'DM Sans',sans-serif; }
  .action-btn:hover:not(:disabled) { background:var(--bg-hover); color:var(--text-primary); }
  .action-btn.danger:hover:not(:disabled) { background:var(--red-bg); color:var(--red-text); }
  .action-btn:disabled { opacity:.4; cursor:not-allowed; }
  .action-btn-menu { padding:4px 8px; border-radius:6px; border:none; background:var(--brand-600); cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:13px; color:white; transition:all .1s; font-family:'DM Sans',sans-serif; opacity:0; }
  tr:hover .action-btn-menu { opacity:1; }
  .action-btn-menu:hover { background:var(--brand-700); }
  .menu-acoes-dropdown { position:absolute; right:0; top:calc(100% + 4px); background:var(--bg-elevated); border:1px solid var(--border-strong); border-radius:10px; box-shadow:var(--shadow-modal); z-index:100; min-width:160px; padding:4px; }
  .menu-acoes-item { width:100%; display:flex; align-items:center; gap:8px; padding:8px 12px; border:none; background:transparent; cursor:pointer; font-size:13px; color:var(--text-secondary); border-radius:7px; transition:background .1s; font-family:'DM Sans',sans-serif; text-align:left; }
  .menu-acoes-item:hover { background:var(--bg-hover); color:var(--text-primary); }
  .menu-acoes-item.danger { color:var(--red-text); }
  .menu-acoes-item.danger:hover { background:var(--red-bg); }
  .menu-acoes-icon { font-size:12px; width:16px; text-align:center; flex-shrink:0; }
  .menu-acoes-divider { height:1px; background:var(--border-color); margin:4px 0; }
  .base-badge { display:inline-flex; align-items:center; padding:2px 7px; border-radius:4px; font-size:10px; font-weight:700; letter-spacing:.3px; text-transform:uppercase; flex-shrink:0; white-space:nowrap; }
  .base-sinapi { background:var(--bg-brand-soft); color:var(--text-brand-strong); border:1px solid var(--info-border); }
  .base-goinfra { background:var(--amber-bg); color:var(--amber-text); border:1px solid var(--amber-border); }
  .base-propria { background:var(--green-bg); color:var(--green-text); border:1px solid var(--green-border); }
  .base-editado { background:var(--amber-bg); color:var(--amber-text); border:1px solid var(--amber-border); }
  .base-tcpo { background:var(--blue-bg); color:var(--blue-text); border:1px solid var(--info-border); }
  .base-manual { background:var(--bg-subtle); color:var(--text-secondary); border:1px solid var(--border-color); }
  .action-btn-olho { padding:4px 8px; border-radius:6px; border:1px solid var(--border-color); background:var(--bg-subtle); cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:13px; color:var(--text-muted); transition:all .1s; font-family:'DM Sans',sans-serif; }
  tr:hover .action-btn-olho { opacity:1; }
  .action-btn-olho:hover { background:var(--bg-hover); color:var(--text-primary); }
  .order-btn { width:22px; height:22px; border-radius:5px; border:1px solid var(--border-color); background:var(--bg-surface); color:var(--text-muted); font-size:11px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; transition:all .12s; padding:0; line-height:1; }
  .order-btn:hover:not(:disabled) { background:var(--bg-brand-soft); border-color:var(--brand-300); color:var(--text-brand); }
  .order-btn:disabled { opacity:.32; cursor:not-allowed; background:var(--bg-subtle); }


  /* SINAPI Panel */
  .sinapi-overlay { position:fixed; inset:0; z-index:40; background:rgba(2,6,23,.5); backdrop-filter:blur(2px); opacity:0; pointer-events:none; transition:opacity .25s; }
  .sinapi-overlay.open { opacity:1; /* pointer-events mantido none — cliques passam para a tabela (Bug #9) */ }
  .sinapi-panel { position:fixed; right:0; top:0; bottom:0; z-index:50; width:var(--panel-w); background:var(--bg-surface); box-shadow:-8px 0 40px rgba(0,0,0,.35); display:flex; flex-direction:column; transform:translateX(100%); transition:transform .3s cubic-bezier(.34,1.56,.64,1); }
  .sinapi-panel.open { transform:translateX(0); }
  .sinapi-header { background:var(--brand-800); padding:18px 20px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
  .sinapi-title { font-size:15px; font-weight:700; color:white; }
  .sinapi-sub   { font-size:11px; color:var(--brand-300); margin-top:2px; }
  .sinapi-close { width:30px; height:30px; border-radius:8px; border:none; background:rgba(255,255,255,.1); color:white; cursor:pointer; font-size:14px; display:flex; align-items:center; justify-content:center; transition:background .1s; }
  .sinapi-close:hover { background:rgba(255,255,255,.2); }
  .sinapi-tip { background:var(--amber-bg); border-bottom:1px solid var(--amber-border); padding:8px 16px; font-size:12px; color:var(--amber-text); flex-shrink:0; }
  .sinapi-search-wrap { position:relative; padding:12px 16px; border-bottom:1px solid var(--border-color); flex-shrink:0; }
  .sinapi-search-icon { position:absolute; left:28px; top:50%; transform:translateY(-50%); font-size:16px; color:var(--text-faint); }
  .sinapi-search { width:100%; padding:9px 32px; border:1.5px solid var(--input-border); border-radius:8px; font-size:13px; outline:none; background:var(--input-bg); color:var(--input-text); transition:border-color .15s; font-family:'DM Sans',sans-serif; }
  .sinapi-search:focus { border-color:var(--brand-400); }
  .sinapi-clear { position:absolute; right:28px; top:50%; transform:translateY(-50%); border:none; background:none; cursor:pointer; color:var(--text-faint); font-size:12px; }
  .sinapi-count { padding:6px 16px; font-size:11px; color:var(--text-muted); flex-shrink:0; }
  .sinapi-list  { flex:1; overflow-y:auto; padding:8px 12px; display:flex; flex-direction:column; gap:6px; }
  .sinapi-loading { display:flex; flex-direction:column; gap:8px; padding:4px; }
  .sinapi-skeleton { height:80px; background:linear-gradient(90deg,var(--skel-a) 25%,var(--skel-b) 50%,var(--skel-a) 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:10px; }
  @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
  .sinapi-item { border:1.5px solid var(--border-color); border-radius:10px; padding:12px 14px; cursor:pointer; transition:all .15s; background:var(--bg-surface); }
  .sinapi-item:hover { border-color:var(--brand-400); background:var(--bg-brand-soft); box-shadow:0 2px 8px rgba(5,136,166,.12); }
  .sinapi-item-top  { display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; }
  .sinapi-codigo    { font-family:'DM Mono',monospace; font-size:11px; font-weight:600; color:var(--text-brand); background:var(--bg-brand-soft-hover); padding:2px 7px; border-radius:4px; }
  .sinapi-fonte     { font-size:10px; font-weight:600; color:var(--text-faint); }
  .sinapi-item-desc { font-size:12px; color:var(--text-secondary); line-height:1.4; margin-bottom:10px; }
  .sinapi-item-bottom { display:flex; align-items:center; justify-content:space-between; }
  .sinapi-preco { font-family:'DM Mono',monospace; font-size:13px; font-weight:700; color:var(--text-primary); }
  .sinapi-add-btn { padding:5px 12px; border-radius:7px; border:none; background:var(--brand-600); color:white; font-size:12px; font-weight:600; cursor:pointer; transition:background .15s; font-family:'DM Sans',sans-serif; }
  .sinapi-add-btn:hover:not(.disabled):not(:disabled) { background:var(--brand-700); }
  .sinapi-add-btn.disabled, .sinapi-add-btn:disabled { background:var(--border-strong); cursor:not-allowed; }
  .sinapi-empty { text-align:center; padding:40px 20px; color:var(--text-faint); font-size:13px; }

  /* Skeleton */
  .skeleton-wrap { padding:16px 24px; display:flex; flex-direction:column; gap:12px; }
  .skeleton-row  { display:flex; align-items:center; gap:16px; }
  .skel { height:14px; background:linear-gradient(90deg,var(--skel-a) 25%,var(--skel-b) 50%,var(--skel-a) 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:6px; flex-shrink:0; }

  /* Toast */
  .toast-container { position:fixed; bottom:24px; right:24px; z-index:100; display:flex; flex-direction:column; gap:8px; }
  .toast { display:flex; align-items:center; gap:10px; padding:10px 16px; border-radius:10px; font-size:13px; font-weight:500; box-shadow:0 4px 20px rgba(0,0,0,.15); animation:slideIn .2s ease; }
  .toast-success { background:#052e16; color:#86efac; border:1px solid #166534; }
  .toast-error   { background:#450a0a; color:#fca5a5; border:1px solid #991b1b; }
  .toast-info    { background:var(--brand-900); color:var(--brand-300); border:1px solid var(--brand-700); }
  .toast-icon    { font-size:15px; }
  @keyframes slideIn { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }
  ::-webkit-scrollbar { width:6px; height:6px; } ::-webkit-scrollbar-track { background:transparent; } ::-webkit-scrollbar-thumb { background:var(--scrollbar-thumb); border-radius:3px; } ::-webkit-scrollbar-thumb:hover { background:var(--scrollbar-thumb-hover); }
  input[type=number]::-webkit-inner-spin-button,
  input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  input[type=number] { -moz-appearance: textfield; }
`;
