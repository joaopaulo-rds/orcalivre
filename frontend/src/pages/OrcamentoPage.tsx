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
  KEYS,
} from '../hooks/useOrcamento';
import { useQueryClient } from '@tanstack/react-query';
import type { OrcamentoItemNode } from '../lib/api';
import { api, sinapiApi, orcamentosApi } from '../lib/api';
import type { AtualizacaoPrecosSinapiPreview } from '../lib/api';
import type { Composicao } from '../types/sinapi';
import { NOMES_UFS } from '../types/sinapi';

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
  onAdicionado,
}: {
  open: boolean;
  onClose: () => void;
  orcamentoId: string;
  uf: string;
  desonerado: boolean;
  capitulos: Array<{ id: string; descricao: string; codigo: string | null }>;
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

  // Selecionar primeiro capítulo por padrão quando modal abre
  useEffect(() => {
    if (open && capitulos.length > 0 && !capituloSelecionado) {
      setCapituloSelecionado(capitulos[0].id);
    }
  }, [open, capitulos]);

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
      <div className="relative bg-white rounded-xl shadow-2xl flex flex-col"
        style={{ width: '80vw', height: '70vh', maxWidth: 1200 }}>

        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-violet-500 rounded-lg flex items-center justify-center text-sm">⊕</div>
            <div>
              <h2 className="font-bold text-sm">Adicionar Composição SINAPI</h2>
              <p className="text-slate-400 text-xs mt-0.5">{NOMES_UFS[uf] ?? uf} · {desonerado ? 'Com desoneração' : 'Sem desoneração'}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>

        {/* Seletor de capítulo */}
        <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">
              Adicionar ao capítulo:
            </label>
            <select
              value={capituloSelecionado}
              onChange={e => setCapituloSelecionado(e.target.value)}
              className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white"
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
        <div className="px-6 py-3 border-b border-slate-200 flex-shrink-0">
          <div className="flex gap-3 items-center">
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder="Buscar composição (ex: alvenaria, concreto, fundação...)"
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              autoFocus={open}
            />
            <input
              type="text"
              value={naoContem}
              onChange={e => setNaoContem(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder="Não contém (ex: telefônica...)"
              className="w-48 border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
            />
            <button
              onClick={() => executarBusca(1)}
              disabled={carregando || !busca.trim()}
              className="px-5 py-2 text-sm font-medium bg-violet-600 hover:bg-violet-700 disabled:bg-violet-300 text-white rounded-lg transition-colors whitespace-nowrap"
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
              <p className="text-sm font-medium text-slate-500">Pesquise na base SINAPI</p>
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
                  <strong className="text-slate-600">{total.toLocaleString('pt-BR')}</strong> resultados
                  {total > LIMIT && ` — página ${page} de ${totalPages}`}
                </p>
              </div>
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="text-left text-xs text-slate-400 uppercase bg-slate-50 border-b border-slate-200">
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
                      <tr key={comp.id} className="border-b border-slate-100 hover:bg-violet-50 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{comp.codigoSinapi}</td>
                        <td className="px-4 py-2.5 text-slate-700 max-w-xs">
                          <span className="line-clamp-2 text-xs">{comp.descricao}</span>
                        </td>
                        <td className="px-4 py-2.5 text-center text-slate-500 text-xs">{comp.unidade}</td>
                        <td className="px-4 py-2.5 text-right font-medium text-emerald-700 text-xs">{preco}</td>
                        <td className="px-4 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => setVerDetalhe({ codigo: comp.codigoSinapi, descricao: comp.descricao })}
                              className="px-2 py-1 text-xs border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 rounded-lg transition-colors"
                              title="Ver detalhamento analítico"
                            >
                              👁
                            </button>
                            <button
                              onClick={() => handleAdicionar(comp)}
                              disabled={!capituloSelecionado || adicionando === comp.id}
                              className="px-3 py-1 text-xs font-semibold bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg transition-colors whitespace-nowrap"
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
          <div className="border-t border-slate-200 bg-white px-6 py-3 flex items-center justify-center gap-2 flex-shrink-0 rounded-b-xl">
            <button
              onClick={() => executarBusca(page - 1)}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 transition-colors"
            >← Anterior</button>
            <span className="text-sm text-slate-500">{page} / {totalPages}</span>
            <button
              onClick={() => executarBusca(page + 1)}
              disabled={page === totalPages}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 transition-colors"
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
      <div className="relative bg-white rounded-xl shadow-2xl flex flex-col"
        style={{ width: '80vw', height: '70vh', maxWidth: 1100 }}>

        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-slate-600 rounded-lg flex items-center justify-center text-sm">👁</div>
            <div>
              <h2 className="font-bold text-sm">Detalhamento Analítico</h2>
              <p className="text-slate-400 text-xs mt-0.5 line-clamp-1">{descricao}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>

        {/* Info da composição */}
        {composicao && !carregando && (
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-6 text-sm flex-shrink-0">
            <span className="text-slate-500">Código: <strong className="text-slate-700 font-mono">{codigoSinapi}</strong></span>
            <span className="text-slate-500">Unidade: <strong className="text-slate-700">{composicao.unidade}</strong></span>
            <span className="text-slate-500">Estado: <strong className="text-slate-700">{uf}</strong></span>
            <span className="text-slate-500">
              Custo total:{' '}
              <strong className="text-emerald-700">
                {composicao.precoTotal
                  ? `R$ ${Number(composicao.precoTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                  : '—'}
              </strong>
              {composicao.usouFallbackSP && (
                <span className="ml-1 px-1.5 py-0.5 rounded text-xs bg-amber-100 text-amber-700 border border-amber-200">ref. SP</span>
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
                <tr className="text-left text-xs text-slate-400 uppercase bg-slate-50 border-b border-slate-200">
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
                  <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium ${
                        item.itemTipo === 'INSUMO' ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'
                      }`}>
                        {item.itemTipo === 'INSUMO' ? 'Insumo' : 'Composição'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{item.itemCodigo}</td>
                    <td className="px-4 py-2.5 text-slate-700 text-xs">{item.itemDescricao}</td>
                    <td className="px-4 py-2.5 text-center text-slate-500 text-xs">{item.unidade}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 text-xs">
                      {Number(item.coeficiente).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs">
                      {precosItens[item.itemCodigo] !== undefined ? (
                        precosItens[item.itemCodigo].preco ? (
                          <span className="text-slate-500 font-medium">
                            R$ {Number(precosItens[item.itemCodigo].preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        ) : <span className="text-slate-300">—</span>
                      ) : <span className="text-slate-300 text-xs">...</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs" style={{ minWidth: 110 }}>
                      {precosItens[item.itemCodigo]?.preco && item.coeficiente ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className={precosItens[item.itemCodigo].fallback ? 'text-amber-600 font-medium whitespace-nowrap' : 'text-emerald-700 font-medium whitespace-nowrap'}>
                            R$ {(Number(precosItens[item.itemCodigo].preco) * Number(item.coeficiente)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          {precosItens[item.itemCodigo].fallback && (
                            <span style={{ whiteSpace: 'nowrap', padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 600, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
                              ref. SP
                            </span>
                          )}
                        </div>
                      ) : <span className="text-slate-300">—</span>}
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
        <div className="p-4 border-t border-slate-200 flex justify-end flex-shrink-0 rounded-b-xl">
          <button onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium">
            Fechar
          </button>
        </div>
      </div>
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
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        <div className="bg-red-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-red-500 rounded-lg flex items-center justify-center text-sm">✕</div>
            <h2 className="font-bold text-sm">Confirmar exclusão</h2>
          </div>
          <button onClick={onClose} className="text-red-300 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-600">Tem certeza que deseja excluir este item do orçamento?</p>
          <div className="bg-slate-50 rounded-lg px-4 py-3">
            <p className="text-xs text-slate-400 mb-1 font-semibold uppercase tracking-wide">Item</p>
            <p className="text-sm text-slate-700 font-medium line-clamp-2">{itemDesc}</p>
          </div>
          <p className="text-xs text-slate-400">Esta ação não pode ser desfeita.</p>
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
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
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-amber-500 rounded-lg flex items-center justify-center text-sm">↔</div>
            <h2 className="font-bold text-sm">Mover para outro capítulo</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-lg leading-none">✕</button>
        </div>
        <div className="p-6 space-y-4">
          <div className="bg-slate-50 rounded-lg px-4 py-3">
            <p className="text-xs text-slate-400 mb-1 font-semibold uppercase tracking-wide">Item</p>
            <p className="text-sm text-slate-700 font-medium line-clamp-2">{itemDesc}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Mover para o capítulo
            </label>
            <select
              value={capituloDestino}
              onChange={e => setCapituloDestino(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white"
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
              className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">
              Cancelar
            </button>
            <button type="button"
              onClick={() => { if (capituloDestino) { onMover(capituloDestino); onClose(); } }}
              disabled={!capituloDestino}
              className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors">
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

// ─── Modal de atualização de preços SINAPI ────────────────
const NOMES_MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function ModalAtualizacaoSinapi({
  open,
  onClose,
  preview,
  onConfirmar,
  confirmando,
}: {
  open: boolean;
  onClose: () => void;
  preview: AtualizacaoPrecosSinapiPreview;
  onConfirmar: () => void;
  confirmando: boolean;
}) {
  if (!open) return null;

  const nomeMes = (m: number | null) => m ? (NOMES_MESES[m - 1] ?? String(m)) : '—';
  const fmtR = (v: number) => `R$ ${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={!confirmando ? onClose : undefined} />
      <div className="relative bg-white rounded-xl shadow-2xl flex flex-col"
        style={{ width: '80vw', maxWidth: 900, maxHeight: '80vh' }}>

        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center text-sm"
              style={{ background: '#2563eb' }}>🔄</div>
            <div>
              <h2 className="font-bold text-sm">Atualizar preços SINAPI</h2>
              <p className="text-slate-400 text-xs mt-0.5">
                {nomeMes(preview.versaoAtual.mes)}/{preview.versaoAtual.ano ?? '—'} → {nomeMes(preview.versaoNova.mes)}/{preview.versaoNova.ano ?? '—'}
              </p>
            </div>
          </div>
          {!confirmando && (
            <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-lg leading-none">✕</button>
          )}
        </div>

        {/* Cards de resumo */}
        <div style={{ display: 'flex', gap: 12, padding: '14px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
          {[
            { label: 'Itens a atualizar', value: String(preview.itens.length), color: '#1e293b' },
            { label: 'Total atual',       value: fmtR(preview.totalAtual),      color: '#64748b' },
            { label: 'Total novo',        value: fmtR(preview.totalNovo),       color: '#1e293b' },
            {
              label: 'Diferença',
              value: `${preview.diferencaTotal >= 0 ? '+' : '-'}${fmtR(preview.diferencaTotal)}`,
              color: preview.diferencaTotal >= 0 ? '#15803d' : '#dc2626',
            },
          ].map(card => (
            <div key={card.label} style={{
              flex: 1, background: 'white', borderRadius: 8,
              padding: '8px 12px', border: '1px solid #e2e8f0',
            }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.4 }}>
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
              <p>Nenhum item com código SINAPI para atualizar.</p>
            </div>
          ) : (
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  {['Código', 'Descrição', 'Preço atual', 'Novo preço', 'Diferença'].map(h => (
                    <th key={h} style={{
                      padding: '8px 14px', textAlign: h === 'Descrição' ? 'left' : 'right',
                      fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase',
                      ...(h === 'Código' && { textAlign: 'left' }),
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.itens.map(item => (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 14px', fontFamily: 'monospace', fontSize: 11, color: '#64748b' }}>
                      {item.codigoSinapi}
                    </td>
                    <td style={{ padding: '9px 14px', color: '#334155', maxWidth: 280 }}>
                      <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as React.CSSProperties}>
                        {item.descricao}
                      </span>
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right', color: '#64748b' }}>
                      {fmtR(item.precoAtual)}
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 600, color: '#1e293b' }}>
                      {fmtR(item.precoNovo)}
                    </td>
                    <td style={{ padding: '9px 14px', textAlign: 'right' }}>
                      <span style={{ fontWeight: 600, color: item.diferenca >= 0 ? '#15803d' : '#dc2626' }}>
                        {item.diferenca >= 0 ? '+' : '-'}{fmtR(item.diferenca)}
                      </span>
                      <span style={{ display: 'block', fontSize: 10, color: item.percentualMudanca >= 0 ? '#15803d' : '#dc2626' }}>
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
        <div style={{ padding: '12px 24px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 10, justifyContent: 'flex-end', flexShrink: 0 }}>
          <button
            disabled={confirmando}
            onClick={onClose}
            style={{
              padding: '9px 20px', borderRadius: 8, border: '1px solid #e2e8f0',
              background: 'white', color: '#64748b', fontSize: 14, fontWeight: 600,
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
              background: confirmando || preview.itens.length === 0 ? '#a78bfa' : '#7c3aed',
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
  const queryClient   = useQueryClient();

  // ─── UI state ─────────────────────────────────────────────
  const [collapsed, setCollapsed]   = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sinapiOpen, setSinapiOpen] = useState(false);
  const [modalBasePropriaOpen, setModalBasePropriaOpen] = useState(false);
  const [versaoSinapi, setVersaoSinapi] = useState<{ mes: number; ano: number } | null>(null);
  const [bdiEdit, setBdiEdit]       = useState(false);
  const [toasts, setToasts]         = useState<ToastItem[]>([]);
  const toastRef   = useRef(0);
  // ─── Estado de edição inline da descrição ─────────────────
  const [editRowId, setEditRowId]   = useState<string | null>(null);
  const [editValue, setEditValue]   = useState('');
  const [moverItem, setMoverItem]   = useState<{ id: string; descricao: string } | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState<{ id: string; descricao: string } | null>(null);
  const [verDetalhamento, setVerDetalhamento] = useState<{ codigo: string; descricao: string } | null>(null);
  // Ref para cancelar o onBlur quando Escape é pressionado
  const editCancelledRef            = useRef(false);

  // ─── Atualização de preços SINAPI ─────────────────────────
  const [modalAtualizacaoOpen, setModalAtualizacaoOpen]     = useState(false);
  const [previewAtualizacao, setPreviewAtualizacao]         = useState<AtualizacaoPrecosSinapiPreview | null>(null);
  const [carregandoPreview, setCarregandoPreview]           = useState(false);
  const [confirmandoAtualizacao, setConfirmandoAtualizacao] = useState(false);

  const toast = useCallback((msg: string, type: ToastItem['type'] = 'success') => {
    const id = ++toastRef.current;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3500);
  }, []);

  // Busca a versão SINAPI ativa ao montar a página
  useEffect(() => {
    sinapiApi.versaoAtiva()
      .then(v => {
        if (v.mesReferencia && v.anoReferencia) {
          setVersaoSinapi({ mes: v.mesReferencia, ano: v.anoReferencia });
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
      { bdiPercentual: novosBdi },
      {
        onSuccess: () => toast(`BDI atualizado para ${novosBdi.toFixed(2)}%`),
        onError: (e: any) => toast(e.message, 'error'),
      }
    );
  }, [atualizarOrc, toast]);

  const handleMoverItem = useCallback(async (itemId: string, novoCapituloId: string) => {
    try {
      const resp = await fetch(`/api/orcamentos/${orcamentoId}/itens/${itemId}/mover`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novoCapituloId }),
      });
      if (!resp.ok) throw new Error('Erro ao mover item');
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

  // ─── Handlers de atualização de preços SINAPI ─────────────
  const handleAbrirAtualizacao = useCallback(async () => {
    setCarregandoPreview(true);
    try {
      const data = await orcamentosApi.previewAtualizacaoSinapi(orcamentoId);
      setPreviewAtualizacao(data);
      setModalAtualizacaoOpen(true);
    } catch {
      toast('Erro ao carregar preview de preços SINAPI', 'error');
    } finally {
      setCarregandoPreview(false);
    }
  }, [orcamentoId, toast]);

  const handleConfirmarAtualizacao = useCallback(async () => {
    setConfirmandoAtualizacao(true);
    try {
      const result = await orcamentosApi.confirmarAtualizacaoSinapi(orcamentoId);
      toast(`${result.itensAtualizados} item(ns) atualizado(s) com preços SINAPI`);
      setModalAtualizacaoOpen(false);
      setPreviewAtualizacao(null);
      queryClient.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      queryClient.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
    } catch {
      toast('Erro ao aplicar atualização de preços', 'error');
    } finally {
      setConfirmandoAtualizacao(false);
    }
  }, [orcamentoId, queryClient, toast]);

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

  // Verifica se existe versão SINAPI mais nova que a do orçamento
  const versaoOrcamento = orc?.mesReferenceSinapi && orc?.anoReferenceSinapi
    ? { mes: Number(orc.mesReferenceSinapi), ano: Number(orc.anoReferenceSinapi) }
    : null;
  const temVersaoMaisNova = versaoSinapi && versaoOrcamento && (
    versaoSinapi.ano > versaoOrcamento.ano ||
    (versaoSinapi.ano === versaoOrcamento.ano && versaoSinapi.mes > versaoOrcamento.mes)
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
            </div>
            <div className="topbar-actions">
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setModalBasePropriaOpen(true)}
              >
                + Base Própria
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => setSinapiOpen(true)}>
                ⊕ Base SINAPI
              </button>
            </div>
          </div>

          {/* Barra do Cliente */}
          <div style={{
            background: 'white',
            borderBottom: '1px solid var(--slate-200)',
            padding: '6px 24px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexShrink: 0,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--slate-400)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                Nº Orça.
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, color: '#7c3aed', whiteSpace: 'nowrap' }}>
                {orc?.numeroOrcamento ?? '—'}
              </span>
            </div>
            <span style={{ color: 'var(--slate-200)', fontSize: 16 }}>|</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--slate-400)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                Cliente
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--slate-800)' }}>
                {orc?.cliente?.nome ?? '— Sem cliente —'}
              </span>
            </div>
            {orc?.enderecoObra && (
              <>
                <span style={{ color: 'var(--slate-200)', fontSize: 16 }}>|</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--slate-400)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                    Endereço da Obra
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--slate-600)' }}>
                    {orc.enderecoObra}
                  </span>
                </div>
              </>
            )}
            {orc?.areaM2 && (
              <>
                <span style={{ color: 'var(--slate-200)', fontSize: 16 }}>|</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--slate-400)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
                    Área
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--slate-700)' }}>
                    {Number(orc.areaM2).toLocaleString('pt-BR')} m²
                  </span>
                </div>
              </>
            )}
            {orc && (
              <>
                <span style={{ color: 'var(--slate-200)', fontSize: 16, marginLeft: 'auto' }}>|</span>
                <span style={{ fontSize: 11, color: 'var(--slate-400)', whiteSpace: 'nowrap' }}>
                  Criado: <strong style={{ color: 'var(--slate-600)' }}>
                    {new Date(orc.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </strong>
                </span>
                <span style={{ color: 'var(--slate-300)', fontSize: 11 }}>·</span>
                <span style={{ fontSize: 11, color: 'var(--slate-400)', whiteSpace: 'nowrap' }}>
                  Mod.: <strong style={{ color: 'var(--slate-600)' }}>
                    {new Date(orc.updatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </strong>
                </span>
              </>
            )}
          </div>

          {/* Info bar */}
          <div className="infobar">
            {/* Bloco 1: SINAPI + Estado */}
            <div className="infobar-block">
              <div className="infobar-label">Referência SINAPI</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--slate-800)', whiteSpace: 'nowrap' }}>
                {versaoSinapi ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}` : '—'}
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

            {/* Bloco 4: Total com BDI */}
            <div className="infobar-block">
              <div className="infobar-label">Total com BDI</div>
              <div className="infobar-value highlight">{fmtMoeda(totalComBdi)}</div>
              <div className="infobar-sub" style={{ color: 'var(--purple-500)', fontWeight: 600 }}>
                + {fmtMoeda(totalComBdi - totalAtual)} de BDI
              </div>
            </div>

            {/* Bloco 5: Custo por m² */}
            {orc?.areaM2 && Number(orc.areaM2) > 0 && (
              <div className="infobar-block">
                <div className="infobar-label">Custo / m²</div>
                <div className="infobar-value" style={{ color: 'var(--slate-700)' }}>
                  {fmtMoeda(totalComBdi / Number(orc.areaM2))}
                </div>
                <div className="infobar-sub">
                  {Number(orc.areaM2).toLocaleString('pt-BR')} m² · com BDI
                </div>
              </div>
            )}

            {/* Botão de atualização SINAPI — só aparece se existe versão mais nova */}
            {temVersaoMaisNova && (
              <button
                onClick={handleAbrirAtualizacao}
                disabled={carregandoPreview}
                style={{
                  marginLeft: 'auto',
                  alignSelf: 'center',
                  flexShrink: 0,
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: '1.5px solid #bfdbfe',
                  background: carregandoPreview ? '#eff6ff' : '#eff6ff',
                  color: '#1d4ed8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: carregandoPreview ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'background 0.15s',
                  fontFamily: "'DM Sans', sans-serif",
                }}
                onMouseEnter={e => { if (!carregandoPreview) (e.target as HTMLButtonElement).style.background = '#dbeafe'; }}
                onMouseLeave={e => { (e.target as HTMLButtonElement).style.background = '#eff6ff'; }}
              >
                {carregandoPreview ? '⏳ Carregando...' : '🔄 Atualizar preços SINAPI'}
              </button>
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
                    <th style={{ width: 48 }}></th>
                    <th style={{ width: 48 }}></th>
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
                              <span className="codigo-chip" style={{ fontSize: 14, fontWeight: 700, color: 'var(--purple-700)' }}>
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
                              const codigo = row.codigo ?? '';
                              const editado = codigo.startsWith('E');
                              const fonte = row.insumo?.fonte ?? 'SINAPI';
                              if (editado) return <span className="base-badge base-editado">Editado</span>;
                              if (fonte === 'SINAPI') return <span className="base-badge base-sinapi">SINAPI</span>;
                              if (fonte === 'TCPO') return <span className="base-badge base-tcpo">TCPO</span>;
                              return <span className="base-badge base-manual">Manual</span>;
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
                              <EditCell value={row.precoUnitario} prefix="R$ " onSave={v => handleEditItem(row.id, 'precoUnitario', v)} />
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

                        {/* Ver detalhamento */}
                        <td>
                          <div className="td-inner" style={{ justifyContent: 'center' }}>
                            {row.nivel === 3 && row.codigo && (
                              <button
                                className="action-btn-olho"
                                title="Ver detalhamento analítico"
                                onClick={e => { e.stopPropagation(); setVerDetalhamento({ codigo: row.codigo!, descricao: row.descricao }); }}
                              >
                                👁
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Ações / Percentual */}
                        <td>
                          <div className="td-inner" style={{ justifyContent: 'center' }}>
                            {row.nivel === 1 && totalAtual > 0 ? (
                              <div style={{
                                display: 'flex', flexDirection: 'column', alignItems: 'center',
                                background: 'var(--purple-100)', borderRadius: 8,
                                padding: '4px 8px', minWidth: 52, maxWidth: 64,
                                margin: '0 8px 0 0',
                              }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--purple-700)', whiteSpace: 'nowrap' }}>
                                  {pct.toFixed(1)}%
                                </span>
                                <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--purple-400)', letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                                  do total
                                </span>
                              </div>
                            ) : row.nivel === 3 ? (
                              <MenuAcoes
                                onEditar={() => toast('Funcionalidade de edição em breve', 'info')}
                                onMover={() => setMoverItem({ id: row.id, descricao: row.descricao })}
                                onExcluir={() => setConfirmarExclusao({ id: row.id, descricao: row.descricao })}
                              />
                            ) : null}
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
      </div>

      {/* Modal SINAPI */}
      <SinapiModal
        open={sinapiOpen}
        onClose={() => setSinapiOpen(false)}
        orcamentoId={orcamentoId}
        uf={orc?.estado ?? 'SP'}
        desonerado={orc?.desonerado ?? false}
        capitulos={capitulosPCI}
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
      <ConfirmarExclusaoModal
        open={confirmarExclusao !== null}
        onClose={() => setConfirmarExclusao(null)}
        itemDesc={confirmarExclusao?.descricao ?? ''}
        onConfirmar={() => {
          if (confirmarExclusao) handleExcluirItem(confirmarExclusao.id);
        }}
      />

      {/* Modal de atualização de preços SINAPI */}
      {previewAtualizacao && (
        <ModalAtualizacaoSinapi
          open={modalAtualizacaoOpen}
          onClose={() => { setModalAtualizacaoOpen(false); setPreviewAtualizacao(null); }}
          preview={previewAtualizacao}
          onConfirmar={handleConfirmarAtualizacao}
          confirmando={confirmandoAtualizacao}
        />
      )}

      {modalBasePropriaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setModalBasePropriaOpen(false)} />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-violet-500 rounded-lg flex items-center justify-center text-sm">📦</div>
                <h2 className="font-bold text-sm">Base Própria</h2>
              </div>
              <button onClick={() => setModalBasePropriaOpen(false)} className="text-slate-400 hover:text-white transition-colors text-lg leading-none">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-center text-5xl py-4">🚧</div>
              <h3 className="text-center text-lg font-bold text-slate-800">Funcionalidade em desenvolvimento</h3>
              <p className="text-center text-sm text-slate-500 leading-relaxed">
                A <strong>Base Própria</strong> permitirá que você crie e gerencie um banco de composições personalizadas com preços e serviços da sua realidade regional — funcionando igual à Base SINAPI, mas com seus próprios dados.
              </p>
              <p className="text-center text-xs text-slate-400">Esta funcionalidade estará disponível em breve.</p>
              <button
                onClick={() => setModalBasePropriaOpen(false)}
                className="w-full px-4 py-2.5 text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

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
    --sidebar-w:180px; --panel-w:380px;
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

  /* Infobar */
  .infobar { background:white; border-bottom:1px solid var(--slate-200); padding:8px 24px; display:flex; align-items:center; flex-shrink:0; }
  .infobar-block { flex:1; display:flex; flex-direction:column; gap:2px; padding:0 16px; border-right:1px solid var(--slate-200); }
  .infobar-block:first-child { padding-left:0; }
  .infobar-block:last-child  { border-right:none; }
  .infobar-label { font-size:9px; font-weight:600; color:var(--slate-400); text-transform:uppercase; letter-spacing:.5px; }
  .infobar-value { font-size:15px; font-weight:700; color:var(--slate-900); font-family:'DM Mono',monospace; cursor:default; white-space:nowrap; }
  .infobar-value.highlight { color:var(--purple-600); }
  .infobar-sub   { font-size:10px; color:var(--slate-500); }
  .bdi-edit-wrap { display:flex; align-items:center; gap:6px; }
  .bdi-input { font-family:'DM Mono',monospace; font-size:15px; font-weight:700; color:var(--purple-600); border:none; width:56px; border-bottom:2px solid var(--purple-400); outline:none; background:transparent; }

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
  .action-btn-menu { padding:4px 8px; border-radius:6px; border:none; background:var(--purple-600); cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:13px; color:white; transition:all .1s; font-family:'DM Sans',sans-serif; opacity:0; }
  tr:hover .action-btn-menu { opacity:1; }
  .action-btn-menu:hover { background:var(--purple-700); }
  .menu-acoes-dropdown { position:absolute; right:0; top:calc(100% + 4px); background:white; border:1px solid var(--slate-200); border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.12); z-index:100; min-width:160px; padding:4px; }
  .menu-acoes-item { width:100%; display:flex; align-items:center; gap:8px; padding:8px 12px; border:none; background:transparent; cursor:pointer; font-size:13px; color:var(--slate-700); border-radius:7px; transition:background .1s; font-family:'DM Sans',sans-serif; text-align:left; }
  .menu-acoes-item:hover { background:var(--slate-100); }
  .menu-acoes-item.danger { color:var(--red-600); }
  .menu-acoes-item.danger:hover { background:#fee2e2; }
  .menu-acoes-icon { font-size:12px; width:16px; text-align:center; flex-shrink:0; }
  .menu-acoes-divider { height:1px; background:var(--slate-200); margin:4px 0; }
  .base-badge { display:inline-flex; align-items:center; padding:2px 7px; border-radius:4px; font-size:10px; font-weight:700; letter-spacing:.3px; text-transform:uppercase; flex-shrink:0; }
  .base-sinapi { background:#dcfce7; color:#166534; }
  .base-editado { background:#fef3c7; color:#92400e; }
  .base-tcpo { background:#dbeafe; color:#1e40af; }
  .base-manual { background:#f1f5f9; color:#475569; }
  .action-btn-olho { padding:4px 8px; border-radius:6px; border:1px solid var(--slate-200); background:var(--slate-50); cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:13px; color:var(--slate-500); transition:all .1s; font-family:'DM Sans',sans-serif; }
  tr:hover .action-btn-olho { opacity:1; }
  .action-btn-olho:hover { background:var(--slate-100); color:var(--slate-600); }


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
