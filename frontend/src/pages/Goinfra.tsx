// pages/Goinfra.tsx — Tela de consulta à Base Oficial GOINFRA (Obras Civis — GO)
import { useState, useEffect, useCallback } from 'react';
import { goinfraApi } from '../lib/api';
import BannerOnboardingGoinfra from '../components/BannerOnboardingGoinfra';
import ModalDetalhamentoGoinfra from '../components/goinfra/ModalDetalhamentoGoinfra';
import type {
  GoinfraComposicao,
  GoinfraInsumo,
  GoinfraGrupos,
  StatsGoinfra,
} from '../types/goinfra';

type TipoBusca = 'composicoes' | 'insumos';
type FiltroTipoInsumo = 'TODOS' | 'MATERIAL' | 'MAO_DE_OBRA';

function fmtBRL(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

// ─── Componente principal ─────────────────────────────────────────────────────
export default function Goinfra() {
  const [tipoBusca, setTipoBusca] = useState<TipoBusca>('composicoes');
  const [filtroTipoInsumo, setFiltroTipoInsumo] = useState<FiltroTipoInsumo>('TODOS');
  const [grupo, setGrupo] = useState('');
  const [busca, setBusca] = useState('');
  const [naoContem, setNaoContem] = useState('');
  const [desonerado, setDesonerado] = useState(false);
  const [page, setPage] = useState(1);

  const [composicoes, setComposicoes] = useState<GoinfraComposicao[]>([]);
  const [insumos, setInsumos] = useState<GoinfraInsumo[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [buscaFeita, setBuscaFeita] = useState(false);

  const [stats, setStats] = useState<StatsGoinfra | null>(null);
  const [grupos, setGrupos] = useState<GoinfraGrupos>({ composicoes: [], insumos: [] });
  const [codigoDetalhe, setCodigoDetalhe] = useState<string | null>(null);

  const LIMIT = 40;

  useEffect(() => {
    goinfraApi.stats().then(setStats).catch(() => null);
    goinfraApi.buscarGrupos().then(setGrupos).catch(() => null);
  }, []);

  const executarBusca = useCallback(async (pagina = 1) => {
    setCarregando(true);
    setBuscaFeita(true);
    try {
      if (tipoBusca === 'composicoes') {
        const resp = await goinfraApi.buscarComposicoes({
          busca: busca || undefined,
          naoContem: naoContem || undefined,
          grupo: grupo || undefined,
          desonerado,
          page: pagina,
          limit: LIMIT,
        });
        setComposicoes(resp.data);
        setTotal(resp.meta.total);
        setTotalPages(resp.meta.totalPages);
      } else {
        const resp = await goinfraApi.buscarInsumos({
          busca: busca || undefined,
          naoContem: naoContem || undefined,
          tipo: filtroTipoInsumo,
          grupo: grupo || undefined,
          desonerado,
          page: pagina,
          limit: LIMIT,
        });
        setInsumos(resp.data);
        setTotal(resp.meta.total);
        setTotalPages(resp.meta.totalPages);
      }
    } catch {
      setComposicoes([]);
      setInsumos([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      setCarregando(false);
    }
  }, [busca, naoContem, grupo, desonerado, tipoBusca, filtroTipoInsumo]);

  useEffect(() => {
    if (buscaFeita) executarBusca(page);
  }, [page]);

  function handleBuscar() {
    setPage(1);
    executarBusca(1);
  }

  function handleTrocarAba(novaAba: TipoBusca) {
    if (novaAba === tipoBusca) return;
    setTipoBusca(novaAba);
    setGrupo('');
    setPage(1);
    setComposicoes([]);
    setInsumos([]);
    setTotal(0);
    setTotalPages(0);
    setBuscaFeita(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleBuscar();
  }

  const listaGrupos = tipoBusca === 'composicoes' ? grupos.composicoes : grupos.insumos;
  const labelTabelas = stats?.versao
    ? [stats.versao.tabelaSemDeson, stats.versao.tabelaComDeson].filter(Boolean).join('/')
    : '';
  const totalResultadosVisiveis = tipoBusca === 'composicoes' ? composicoes.length : insumos.length;

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950">
      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Dados</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Base GOINFRA</div>
          {stats?.versao && (
            <span className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full whitespace-nowrap">
              Ref. {String(stats.versao.mes).padStart(2, '0')}/{stats.versao.ano}
              {labelTabelas ? ` (${labelTabelas})` : ''} ·{' '}
              {stats.totalInsumos.toLocaleString('pt-BR')} ins. ·{' '}
              {stats.totalComposicoes.toLocaleString('pt-BR')} comp.
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <div className="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1 flex items-center gap-2 whitespace-nowrap">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Goiás (GO)</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400">
              {desonerado ? 'Com desoneração' : 'Sem desoneração'}
            </span>
          </div>
        </div>
      </div>

      {/* Banner de onboarding se base vazia */}
      <div className="px-6 pt-3 bg-slate-50 dark:bg-slate-950">
        <BannerOnboardingGoinfra />
      </div>

      {/* Filtros — 2 linhas */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 px-6 py-4 space-y-3">
        {/* Linha 1: Abas + Tipo Insumo + Grupo + Modalidade */}
        <div className="flex flex-wrap gap-3 items-center">
          <div>
            <label className="block text-xs text-slate-400 mb-1">&nbsp;</label>
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => handleTrocarAba('composicoes')}
                className={`px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  tipoBusca === 'composicoes'
                    ? 'bg-[#0588A6] text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Composições
              </button>
              <button
                type="button"
                onClick={() => handleTrocarAba('insumos')}
                className={`px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  tipoBusca === 'insumos'
                    ? 'bg-[#0588A6] text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Insumos
              </button>
            </div>
          </div>

          {tipoBusca === 'insumos' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tipo</label>
              <select
                value={filtroTipoInsumo}
                onChange={e => setFiltroTipoInsumo(e.target.value as FiltroTipoInsumo)}
                className="min-w-[140px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="TODOS">Todos</option>
                <option value="MATERIAL">Materiais</option>
                <option value="MAO_DE_OBRA">Mão de Obra</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">Grupo GOINFRA</label>
            <select
              value={grupo}
              onChange={e => setGrupo(e.target.value)}
              className="min-w-[200px] max-w-[320px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="">Todos os grupos</option>
              {listaGrupos.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Modalidade</label>
            <select
              value={desonerado ? 'com' : 'sem'}
              onChange={e => setDesonerado(e.target.value === 'com')}
              className="min-w-[165px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="sem">Sem desoneração</option>
              <option value="com">Com desoneração</option>
            </select>
          </div>
        </div>

        {/* Linha 2: Busca + Não contém + Botão */}
        <div className="flex gap-3 items-center">
          <input
            type="text"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              tipoBusca === 'composicoes'
                ? 'Buscar composição GOINFRA (ex: alvenaria, concreto, revestimento...)'
                : 'Buscar insumo GOINFRA (ex: cimento, areia, pedreiro...)'
            }
            className="flex-1 px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
          />
          <input
            type="text"
            value={naoContem}
            onChange={e => setNaoContem(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Não contém (ex: demolição, metálica...)"
            className="flex-1 px-3 py-2 text-sm border border-red-200 dark:border-red-800/70 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
          />
          <button
            type="button"
            onClick={handleBuscar}
            disabled={carregando}
            className="px-6 py-2 text-sm font-medium bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {carregando ? 'Buscando...' : 'Buscar'}
          </button>
        </div>
      </div>

      {/* Área de resultados */}
      <div className="flex-1 overflow-auto">
        {!buscaFeita && !carregando && (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <svg className="w-12 h-12 mb-3 text-slate-200 dark:text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Pesquise na Base GOINFRA (Obras Civis)</p>
            <p className="text-xs mt-1 text-slate-400">Digite um termo ou selecione um grupo e clique em Buscar</p>
            <div className="mt-4 flex gap-2 flex-wrap justify-center">
              {['alvenaria', 'concreto', 'revestimento', 'demolição', 'elétrica'].map((sugestao) => (
                <button
                  key={sugestao}
                  type="button"
                  onClick={() => setBusca(sugestao)}
                  className="px-3 py-1 text-xs rounded-full border border-cyan-200 dark:border-cyan-800/70 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 transition-colors cursor-pointer"
                >
                  {sugestao}
                </button>
              ))}
            </div>
          </div>
        )}

        {carregando && (
          <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
            Buscando na Base GOINFRA...
          </div>
        )}

        {buscaFeita && !carregando && totalResultadosVisiveis === 0 && (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <p className="text-sm">Nenhum resultado encontrado</p>
            <p className="text-xs mt-1">Tente outros termos de busca ou limpe o filtro de grupo</p>
          </div>
        )}

        {!carregando && totalResultadosVisiveis > 0 && (
          <>
            <div className="flex items-center justify-between px-6 pt-4 pb-2">
              <p className="text-xs text-slate-400">
                <strong className="text-slate-600 dark:text-slate-200">{total.toLocaleString('pt-BR')}</strong> resultados encontrados
                {total > LIMIT && ` — exibindo página ${page} de ${totalPages}`}
              </p>
              <p className="text-xs text-slate-400">
                Valores de referência para Goiás (GO) · {desonerado ? 'Com desoneração' : 'Sem desoneração'}
              </p>
            </div>

            <div className="mx-6 mb-4 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
              {tipoBusca === 'composicoes' ? (
                <table className="w-full min-w-[780px] text-sm" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
                  <thead>
                    <tr className="text-left text-xs text-slate-400 uppercase">
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Código</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Descrição</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-center">Und</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-right">Material</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-right">Mão de Obra</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {composicoes.map((comp) => (
                      <tr
                        key={comp.id}
                        onClick={() => setCodigoDetalhe(comp.codigo)}
                        className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-cyan-50 dark:hover:bg-slate-800/70 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{comp.codigo}</td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200 max-w-md">
                          <span className="line-clamp-2">{comp.descricao}</span>
                          <span className="text-xs text-cyan-600 dark:text-cyan-400 mt-0.5 block font-medium">
                            {comp.grupo ? `${comp.grupo} · ` : ''}Clique para ver detalhamento analítico →
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500 dark:text-slate-400 whitespace-nowrap">{comp.unidade}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {fmtBRL(comp.precoMaterial)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {fmtBRL(comp.precoMaoObra)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {fmtBRL(comp.precoUnitario)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[740px] text-sm" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
                  <thead>
                    <tr className="text-left text-xs text-slate-400 uppercase">
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Código</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Tipo</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Descrição</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-center">Und</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Grupo</th>
                      <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-right">R$/Un</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insumos.map((ins) => (
                      <tr
                        key={ins.id}
                        className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{ins.codigo}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                            ins.tipo === 'MAO_DE_OBRA'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300'
                          }`}>
                            {ins.tipo === 'MAO_DE_OBRA' ? 'Mão de Obra' : 'Material'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200 max-w-md">
                          <span className="line-clamp-2">{ins.descricao}</span>
                          {ins.tipo === 'MAO_DE_OBRA' && ins.encargos !== null && (
                            <span className="text-xs text-slate-400 mt-0.5 block">
                              Salário Base: {fmtBRL(ins.salarioBase)} · Encargos: {fmtPct(ins.encargos)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500 dark:text-slate-400 whitespace-nowrap">{ins.unidade}</td>
                        <td className="px-4 py-3 text-xs text-slate-400">{ins.grupo ?? '—'}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {fmtBRL(ins.precoUnitario)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>

      {/* Paginação sticky no rodapé */}
      {!carregando && totalPages > 1 && (
        <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            ← Anterior
          </button>
          <span className="text-sm text-slate-500 dark:text-slate-400">{page} / {totalPages}</span>
          <button
            type="button"
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Próxima →
          </button>
        </div>
      )}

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
