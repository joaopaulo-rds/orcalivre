// src/components/goinfra/ModalBuscarGoinfra.tsx
// Modal para buscar e adicionar serviços/insumos GOINFRA no orçamento (multi-base)
import { useState, useEffect, useCallback } from 'react';
import { api, goinfraApi } from '../../lib/api';
import type { GoinfraComposicao, GoinfraInsumo, GoinfraGrupos } from '../../types/goinfra';
import ModalDetalhamentoGoinfra from './ModalDetalhamentoGoinfra';

type TipoBusca = 'composicoes' | 'insumos';
type FiltroTipoInsumo = 'TODOS' | 'MATERIAL' | 'MAO_DE_OBRA';

function fmtBRL(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export interface ModalBuscarGoinfraProps {
  open: boolean;
  onClose: () => void;
  orcamentoId: string;
  uf: string;
  desonerado: boolean;
  capitulos: Array<{ id: string; descricao: string; codigo: string | null }>;
  capituloInicialId?: string;
  onAdicionado: (msg: string) => void;
}

export default function ModalBuscarGoinfra({
  open,
  onClose,
  orcamentoId,
  uf,
  desonerado,
  capitulos,
  capituloInicialId,
  onAdicionado,
}: ModalBuscarGoinfraProps) {
  const [tipoBusca, setTipoBusca] = useState<TipoBusca>('composicoes');
  const [filtroTipoInsumo, setFiltroTipoInsumo] = useState<FiltroTipoInsumo>('TODOS');
  const [grupo, setGrupo] = useState('');
  const [grupos, setGrupos] = useState<GoinfraGrupos>({ composicoes: [], insumos: [] });
  const [busca, setBusca] = useState('');
  const [naoContem, setNaoContem] = useState('');
  const [page, setPage] = useState(1);
  const [composicoes, setComposicoes] = useState<GoinfraComposicao[]>([]);
  const [insumos, setInsumos] = useState<GoinfraInsumo[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [buscaFeita, setBuscaFeita] = useState(false);
  const [capituloSelecionado, setCapituloSelecionado] = useState('');
  const [adicionando, setAdicionando] = useState<string | null>(null);
  const [codigoDetalhe, setCodigoDetalhe] = useState<string | null>(null);
  const LIMIT = 20;

  useEffect(() => {
    if (open) {
      if (capituloInicialId) {
        setCapituloSelecionado(capituloInicialId);
      } else if (capitulos.length > 0 && !capituloSelecionado) {
        setCapituloSelecionado(capitulos[0].id);
      }
      goinfraApi.buscarGrupos().then(setGrupos).catch(() => null);
    } else {
      setBusca('');
      setNaoContem('');
      setGrupo('');
      setComposicoes([]);
      setInsumos([]);
      setBuscaFeita(false);
      setPage(1);
      setCodigoDetalhe(null);
    }
  }, [open, capituloInicialId]);

  const executarBusca = useCallback(async (pagina = 1) => {
    if (!busca.trim() && !grupo) return;
    setCarregando(true);
    setBuscaFeita(true);
    try {
      if (tipoBusca === 'composicoes') {
        const resp = await goinfraApi.buscarComposicoes({
          busca: busca.trim() || undefined,
          naoContem: naoContem.trim() || undefined,
          grupo: grupo || undefined,
          desonerado,
          page: pagina,
          limit: LIMIT,
        });
        setComposicoes(resp.data);
        setInsumos([]);
        setTotal(resp.meta.total);
        setTotalPages(resp.meta.totalPages);
      } else {
        const resp = await goinfraApi.buscarInsumos({
          busca: busca.trim() || undefined,
          naoContem: naoContem.trim() || undefined,
          tipo: filtroTipoInsumo,
          grupo: grupo || undefined,
          desonerado,
          page: pagina,
          limit: LIMIT,
        });
        setInsumos(resp.data);
        setComposicoes([]);
        setTotal(resp.meta.total);
        setTotalPages(resp.meta.totalPages);
      }
      setPage(pagina);
    } catch {
      setComposicoes([]);
      setInsumos([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      setCarregando(false);
    }
  }, [busca, naoContem, grupo, tipoBusca, filtroTipoInsumo, desonerado]);

  async function handleAdicionar(item: {
    id: string;
    codigo: string;
    descricao: string;
    unidade: string;
    precoUnitario: number | null;
  }) {
    if (!capituloSelecionado) return;
    setAdicionando(item.id);
    try {
      const preco = item.precoUnitario != null ? Number(item.precoUnitario) : 0;
      await api.post(`/orcamentos/${orcamentoId}/itens`, {
        nivel: 3,
        parentId: capituloSelecionado,
        descricao: item.descricao,
        unidade: item.unidade,
        quantidade: 1,
        precoUnitario: preco,
        codigo: String(item.codigo).trim(),
        baseOrigem: 'GOINFRA',
      });
      onAdicionado(`"${item.descricao.substring(0, 40)}..." adicionado (GOINFRA)`);
    } catch {
      onAdicionado('Erro ao adicionar item GOINFRA');
    } finally {
      setAdicionando(null);
    }
  }

  function handleTrocarAba(nova: TipoBusca) {
    if (nova === tipoBusca) return;
    setTipoBusca(nova);
    setGrupo('');
    setComposicoes([]);
    setInsumos([]);
    setTotal(0);
    setTotalPages(0);
    setPage(1);
    setBuscaFeita(false);
  }

  if (!open) return null;

  const listaGrupos = tipoBusca === 'composicoes' ? grupos.composicoes : grupos.insumos;
  const foraDeGoias = Boolean(uf && uf.trim().toUpperCase() !== 'GO');
  const qtdExibida = tipoBusca === 'composicoes' ? composicoes.length : insumos.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col"
        onClick={e => e.stopPropagation()}
        style={{ width: '82vw', height: '76vh', maxWidth: 1220 }}
      >
        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between rounded-t-xl flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-sm font-bold">
              GO
            </div>
            <div>
              <h2 className="font-bold text-sm">Adicionar Item GOINFRA (Obras Civis)</h2>
              <p className="text-white/80 text-xs mt-0.5">
                Goiás (GO) · {desonerado ? 'Com desoneração' : 'Sem desoneração'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white transition-colors text-lg leading-none cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Aviso discreto quando UF ≠ GO */}
        {foraDeGoias && (
          <div className="px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2 flex-shrink-0">
            <span>ℹ</span>
            <span>
              A tabela GOINFRA utiliza preços referenciais do Estado de Goiás (GO). Este orçamento está configurado para <strong>{uf.toUpperCase()}</strong>.
            </span>
          </div>
        )}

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

        {/* Filtros + Busca */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-700 space-y-2.5 flex-shrink-0">
          <div className="flex flex-wrap gap-2.5 items-center">
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => handleTrocarAba('composicoes')}
                className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tipoBusca === 'composicoes'
                    ? 'bg-[#0588A6] text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                Composições
              </button>
              <button
                type="button"
                onClick={() => handleTrocarAba('insumos')}
                className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tipoBusca === 'insumos'
                    ? 'bg-[#0588A6] text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                Insumos
              </button>
            </div>

            {tipoBusca === 'insumos' && (
              <select
                value={filtroTipoInsumo}
                onChange={e => setFiltroTipoInsumo(e.target.value as FiltroTipoInsumo)}
                className="border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="TODOS">Todos os tipos</option>
                <option value="MATERIAL">Materiais</option>
                <option value="MAO_DE_OBRA">Mão de Obra</option>
              </select>
            )}

            <select
              value={grupo}
              onChange={e => setGrupo(e.target.value)}
              className="flex-1 min-w-[200px] border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">Todos os grupos GOINFRA</option>
              {listaGrupos.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div className="flex gap-3 items-center">
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder={
                tipoBusca === 'composicoes'
                  ? 'Buscar serviço GOINFRA (ex: alvenaria, concreto, demolição, 020135...)'
                  : 'Buscar insumo GOINFRA (ex: cimento, areia, pedreiro...)'
              }
              className="flex-1 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              autoFocus={open}
            />
            <input
              type="text"
              value={naoContem}
              onChange={e => setNaoContem(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && executarBusca(1)}
              placeholder="Não contém (ex: metálica...)"
              className="w-48 border border-red-200 dark:border-red-800 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
            />
            <button
              type="button"
              onClick={() => executarBusca(1)}
              disabled={carregando || (!busca.trim() && !grupo)}
              className="px-5 py-2 text-sm font-medium bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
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
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Pesquise na base oficial GOINFRA</p>
              <p className="text-xs mt-1">Digite um termo ou selecione um grupo e clique em Buscar</p>
            </div>
          )}

          {carregando && (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">
              Buscando na base GOINFRA...
            </div>
          )}

          {buscaFeita && !carregando && qtdExibida === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <p className="text-sm">Nenhum registro encontrado na base GOINFRA</p>
              <p className="text-xs mt-1">Tente outros termos ou limpe os filtros</p>
            </div>
          )}

          {!carregando && qtdExibida > 0 && (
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
                    {tipoBusca === 'composicoes' ? (
                      <>
                        <th className="px-4 py-2 font-medium text-right">Material</th>
                        <th className="px-4 py-2 font-medium text-right">Mão de Obra</th>
                        <th className="px-4 py-2 font-medium text-right">Total</th>
                      </>
                    ) : (
                      <>
                        <th className="px-4 py-2 font-medium text-center">Tipo</th>
                        <th className="px-4 py-2 font-medium text-right">R$/Un</th>
                      </>
                    )}
                    <th className="px-4 py-2 font-medium text-center">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {tipoBusca === 'composicoes'
                    ? composicoes.map(comp => (
                        <tr
                          key={comp.id}
                          className="border-b border-slate-100 dark:border-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-800/70 transition-colors"
                        >
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{comp.codigo}</td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200 max-w-md">
                            <span className="line-clamp-2 text-xs">{comp.descricao}</span>
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 text-xs">{comp.unidade}</td>
                          <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300 text-xs font-mono">
                            {fmtBRL(comp.precoMaterial)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300 text-xs font-mono">
                            {fmtBRL(comp.precoMaoObra)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400 text-xs font-mono">
                            {fmtBRL(comp.precoUnitario)}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setCodigoDetalhe(comp.codigo)}
                                className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 rounded-lg transition-colors cursor-pointer"
                                title="Ver detalhamento analítico GOINFRA"
                              >
                                👁
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdicionar({
                                  id: comp.id,
                                  codigo: comp.codigo,
                                  descricao: comp.descricao,
                                  unidade: comp.unidade,
                                  precoUnitario: comp.precoUnitario,
                                })}
                                disabled={!capituloSelecionado || adicionando === comp.id}
                                className="px-3 py-1 text-xs font-semibold bg-[#0588A6] hover:bg-[#025a6e] disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                              >
                                {adicionando === comp.id ? '...' : '+ Adicionar'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    : insumos.map(ins => (
                        <tr
                          key={ins.id}
                          className="border-b border-slate-100 dark:border-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-800/70 transition-colors"
                        >
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{ins.codigo}</td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200 max-w-md">
                            <span className="line-clamp-2 text-xs">{ins.descricao}</span>
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 text-xs">{ins.unidade}</td>
                          <td className="px-4 py-2.5 text-center">
                            <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              ins.tipo === 'MAO_DE_OBRA'
                                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}>
                              {ins.tipo === 'MAO_DE_OBRA' ? 'MO' : 'MAT'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400 text-xs font-mono">
                            {fmtBRL(ins.precoUnitario)}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleAdicionar({
                                id: ins.id,
                                codigo: ins.codigo,
                                descricao: ins.descricao,
                                unidade: ins.unidade,
                                precoUnitario: ins.precoUnitario,
                              })}
                              disabled={!capituloSelecionado || adicionando === ins.id}
                              className="px-3 py-1 text-xs font-semibold bg-[#0588A6] hover:bg-[#025a6e] disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {adicionando === ins.id ? '...' : '+ Adicionar'}
                            </button>
                          </td>
                        </tr>
                      ))
                  }
                </tbody>
              </table>
            </>
          )}
        </div>

        {/* Paginação */}
        {!carregando && totalPages > 1 && (
          <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-center gap-2 flex-shrink-0 rounded-b-xl">
            <button
              type="button"
              onClick={() => executarBusca(page - 1)}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ← Anterior
            </button>
            <span className="text-sm text-slate-500 dark:text-slate-400">{page} / {totalPages}</span>
            <button
              type="button"
              onClick={() => executarBusca(page + 1)}
              disabled={page === totalPages}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Próxima →
            </button>
          </div>
        )}
      </div>

      {codigoDetalhe && (
        <ModalDetalhamentoGoinfra
          codigo={codigoDetalhe}
          desonerado={desonerado}
          onFechar={() => setCodigoDetalhe(null)}
        />
      )}
    </div>
  );
}
