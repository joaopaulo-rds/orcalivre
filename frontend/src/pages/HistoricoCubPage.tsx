// frontend/src/pages/HistoricoCubPage.tsx
// Página principal do Dashboard Interativo "Histórico CUB & Materiais" (/cub-historico)

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cubApi, cubHistoricoApi } from '../lib/api';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import type { SincronizacaoCubProgresso } from '../types/cub';
import type {
  AbaHistoricoCub,
  FiltroDesoneradoCub,
  GranularidadeCub,
  ModalidadeMaoObraCub,
  ReajusteCubResponse,
} from '../types/cubHistorico';
import AbaEvolucaoCub from '../components/cub-historico/AbaEvolucaoCub';
import AbaInflacaoMatriz from '../components/cub-historico/AbaInflacaoMatriz';
import AbaMaterialVsMaoObra from '../components/cub-historico/AbaMaterialVsMaoObra';
import AbaInsumosCub from '../components/cub-historico/AbaInsumosCub';
import AbaRankingEstadual from '../components/cub-historico/AbaRankingEstadual';
import AbaReajusteCub from '../components/cub-historico/AbaReajusteCub';
import {
  MESES_CURTOS,
  fmtBRL,
  fmtMesAno,
  fmtPct,
} from '../components/cub-historico/cubHistoricoUtils';
import {
  exportarEvolucaoExcel,
  exportarInflacaoMatrizExcel,
  exportarInsumosExcel,
  exportarMaterialVsMoExcel,
  exportarRankingEstadualExcel,
  exportarReajusteExcel,
} from '../components/cub-historico/cubHistoricoExcel';
import { exportarPdfPagina, montarNomePdfHistoricoCub } from '../lib/pdfPrint';

const ABAS: Array<{ id: AbaHistoricoCub; label: string }> = [
  { id: 'evolucao', label: 'Evolução Histórica' },
  { id: 'inflacao', label: 'Inflação & Mês×Ano' },
  { id: 'mat-mo', label: 'Material × Mão de Obra' },
  { id: 'insumos', label: 'Materiais & Insumos (29)' },
  { id: 'ranking', label: 'Ranking Estadual' },
  { id: 'reajuste', label: 'Reajuste pelo CUB' },
];

const PRINT_CSS = `
  .hcub-print-header { display: none; }
  @media print {
    .sidebar, .topbar, .hcub-filtros, .hcub-banner, .hcub-tabs, .no-print { display: none !important; }
    html, html.dark, body, html.dark body,
    .app, .main, .hcub-root {
      width: 100% !important;
      max-width: none !important;
      height: auto !important;
      overflow: visible !important;
      display: block !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #0f172a !important;
      box-shadow: none !important;
      border: none !important;
    }
    .hcub-print-header {
      display: block !important;
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 8px;
      margin-bottom: 10px;
      background: #ffffff !important;
      color: #0f172a !important;
    }
    .hcub-print-meta-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 6px !important;
      margin-top: 8px !important;
    }
    .hcub-print-meta-card {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 4px !important;
      padding: 4px 7px !important;
    }
    .hcub-print-meta-label {
      font-size: 6.5pt !important;
      font-weight: 700 !important;
      text-transform: uppercase !important;
      letter-spacing: 0.05em !important;
      color: #64748b !important;
    }
    .hcub-print-meta-val {
      font-size: 8pt !important;
      font-weight: 700 !important;
      color: #0f172a !important;
    }
    .hcub-container {
      width: 100% !important;
      max-width: none !important;
      padding: 0 !important;
      margin: 0 !important;
      background: #ffffff !important;
    }
    .hcub-kpis-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 6px !important;
    }
    .hcub-kpis-grid > div {
      padding: 8px 10px !important;
    }
    .hcub-kpis-grid .text-2xl {
      font-size: 13pt !important;
      line-height: 1.2 !important;
    }
    .hcub-container .rounded-xl,
    .hcub-container .rounded-2xl {
      background: #ffffff !important;
      background-color: #ffffff !important;
      border: 1px solid #cbd5e1 !important;
      box-shadow: none !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .hcub-container table,
    .hcub-container th,
    .hcub-container td {
      border-color: #cbd5e1 !important;
    }
    .hcub-container thead tr {
      background: #f1f5f9 !important;
    }
    .hcub-matriz-wrap {
      overflow: visible !important;
    }
    .hcub-scroll-print-open {
      max-height: none !important;
      overflow: visible !important;
    }
    .hcub-matriz-table {
      table-layout: fixed !important;
      width: 100% !important;
      font-size: 6.4pt !important;
    }
    .hcub-matriz-table th,
    .hcub-matriz-table td {
      min-width: 0 !important;
      padding: 3px 1.5px !important;
      position: static !important;
      white-space: nowrap !important;
      overflow: hidden !important;
    }
    .hcub-matriz-table thead th {
      font-size: 6pt !important;
      color: #0f172a !important;
    }
    .recharts-tooltip-wrapper {
      display: none !important;
      visibility: hidden !important;
    }
  }
`;

export default function HistoricoCubPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { empresa } = useEmpresaPerfil();

  const [abaAtiva, setAbaAtiva] = useState<AbaHistoricoCub>('evolucao');
  const [estadosSel, setEstadosSel] = useState<string[]>([]);
  const [projetosSel, setProjetosSel] = useState<string[]>(['R1-N']);
  const [modoMultiProjeto, setModoMultiProjeto] = useState(false);
  const [desoneradoFiltro, setDesoneradoFiltro] = useState<FiltroDesoneradoCub>('false');
  const [granularidade, setGranularidade] = useState<GranularidadeCub>('mensal');
  const [modoEscalaEvol, setModoEscalaEvol] = useState<'brl' | 'base100'>('brl');
  const [anoInicio, setAnoInicio] = useState<number>(2008);
  const [anoFim, setAnoFim] = useState<number>(new Date().getUTCFullYear());
  const [filtrosInicializados, setFiltrosInicializados] = useState(false);

  // Estado específico da aba Insumos
  const [modoCompInsumos, setModoCompInsumos] = useState<'estados' | 'insumos'>('estados');
  const [insumosSel, setInsumosSel] = useState<number[]>([4]); // Cimento 50kg
  const [modalidadeMO, setModalidadeMO] = useState<ModalidadeMaoObraCub>('SEM_ENCARGOS');
  const [rankInsumoAno, setRankInsumoAno] = useState<number>(new Date().getUTCFullYear());
  const [rankInsumoMes, setRankInsumoMes] = useState<number>(new Date().getUTCMonth() + 1);

  // Estado específico da aba Ranking Estadual
  const [rankAno, setRankAno] = useState<number>(new Date().getUTCFullYear());
  const [rankMes, setRankMes] = useState<number>(new Date().getUTCMonth() + 1);

  // Estado da aba Reajuste
  const [reajusteResultado, setReajusteResultado] = useState<ReajusteCubResponse | null>(null);

  // Dropdown de multi-select de estados
  const [menuEstadosAberto, setMenuEstadosAberto] = useState(false);

  // Sincronização 1-clique com GitHub
  const [sincronizando, setSincronizando] = useState(false);
  const [progressoSync, setProgressoSync] = useState<SincronizacaoCubProgresso | null>(null);
  const [erroSync, setErroSync] = useState<string | null>(null);

  // ── Queries de bootstrap ──
  const { data: statusBase, refetch: refetchStatus } = useQuery({
    queryKey: ['cub-status-base-historica'],
    queryFn: () => cubApi.statusBaseHistorica(false),
    staleTime: 60_000,
  });

  const { data: filtros, isLoading: carregandoFiltros } = useQuery({
    queryKey: ['cub-historico-filtros'],
    queryFn: cubHistoricoApi.getFiltros,
    staleTime: 60_000,
  });

  // Inicializa filtros com o primeiro estado/período disponível no banco
  useEffect(() => {
    if (!filtros || filtrosInicializados) return;
    if (filtros.estados.length > 0) {
      const go = filtros.estados.find((e) => e.uf === 'GO');
      const primeiraReal = filtros.estados.find((e) => e.uf !== 'BR');
      setEstadosSel([go?.uf ?? primeiraReal?.uf ?? filtros.estados[0].uf]);
    }
    const { anoMin, anoMax, mesMax } = filtros.periodoGlobal;
    setAnoInicio(anoMin);
    setAnoFim(anoMax);
    setRankAno(anoMax);
    setRankMes(mesMax);
    setRankInsumoAno(anoMax);
    setRankInsumoMes(mesMax);
    setFiltrosInicializados(true);
  }, [filtros, filtrosInicializados]);

  const temDadosLocais = (filtros?.estados.length ?? 0) > 0 && (statusBase?.local.totalCub ?? 1) > 0;
  const estadoPrincipal = estadosSel[0] ?? 'GO';
  const projetoPrincipal = projetosSel[0] ?? 'R1-N';
  const desoneradoBool = desoneradoFiltro === 'true';

  // ── Query principal (Série CUB + KPIs + Matriz Mês×Ano) ──
  const { data: serieDados, isFetching: carregandoSerie } = useQuery({
    queryKey: ['cub-historico-serie', estadosSel, projetosSel, desoneradoFiltro, anoInicio, anoFim, granularidade],
    queryFn: () =>
      cubHistoricoApi.getSerie({
        estados: estadosSel,
        projetos: projetosSel,
        desonerado: desoneradoFiltro,
        anoInicio,
        anoFim,
        granularidade,
      }),
    enabled: filtrosInicializados && estadosSel.length > 0 && temDadosLocais,
    staleTime: 60_000,
  });

  // ── Query Aba 3 (Material × Mão de Obra) ──
  const { data: matMoDados, isFetching: carregandoMatMo } = useQuery({
    queryKey: ['cub-historico-mat-mo', estadoPrincipal, projetoPrincipal, desoneradoBool, anoInicio, anoFim],
    queryFn: () =>
      cubHistoricoApi.getMaterialVsMaoObra({
        estado: estadoPrincipal,
        projeto: projetoPrincipal,
        desonerado: desoneradoBool,
        anoInicio,
        anoFim,
      }),
    enabled: filtrosInicializados && temDadosLocais && abaAtiva === 'mat-mo',
    staleTime: 60_000,
  });

  // ── Query Aba 4 (Insumos) ──
  const { data: insumosDados, isFetching: carregandoInsumos } = useQuery({
    queryKey: ['cub-historico-insumos-serie', insumosSel, estadosSel, modalidadeMO, anoInicio, anoFim],
    queryFn: () =>
      cubHistoricoApi.getInsumosSerie({
        insumos: insumosSel,
        estados: estadosSel,
        modalidade: modalidadeMO,
        anoInicio,
        anoFim,
      }),
    enabled: filtrosInicializados && temDadosLocais && abaAtiva === 'insumos',
    staleTime: 60_000,
  });

  const { data: rankingInsumoDados, isFetching: carregandoRankInsumo } = useQuery({
    queryKey: ['cub-historico-insumos-ranking', insumosSel[0] ?? 4, rankInsumoAno, rankInsumoMes, modalidadeMO],
    queryFn: () =>
      cubHistoricoApi.getInsumosRankingEstadual({
        insumoCodigo: insumosSel[0] ?? 4,
        ano: rankInsumoAno,
        mes: rankInsumoMes,
        modalidade: modalidadeMO,
      }),
    enabled: filtrosInicializados && temDadosLocais && abaAtiva === 'insumos',
    staleTime: 60_000,
  });

  // ── Query Aba 5 (Ranking Estadual CUB) ──
  const { data: rankingCubDados, isFetching: carregandoRankCub } = useQuery({
    queryKey: ['cub-historico-ranking', rankAno, rankMes, projetoPrincipal, desoneradoBool],
    queryFn: () =>
      cubHistoricoApi.getRanking({
        ano: rankAno,
        mes: rankMes,
        projeto: projetoPrincipal,
        desonerado: desoneradoBool,
      }),
    enabled: filtrosInicializados && temDadosLocais && abaAtiva === 'ranking',
    staleTime: 60_000,
  });

  const anosOpcoes = useMemo(() => {
    const min = filtros?.periodoGlobal.anoMin ?? 2008;
    const max = filtros?.periodoGlobal.anoMax ?? new Date().getUTCFullYear();
    const arr: number[] = [];
    for (let a = max; a >= min; a--) arr.push(a);
    return arr;
  }, [filtros]);

  const anoMin = filtros?.periodoGlobal.anoMin ?? 2008;
  const anoMax = filtros?.periodoGlobal.anoMax ?? new Date().getUTCFullYear();
  const mesMax = filtros?.periodoGlobal.mesMax ?? new Date().getUTCMonth() + 1;

  function aplicarAtalhoPeriodo(tipo: '12m' | '5a' | '10a' | 'tudo') {
    if (tipo === 'tudo') {
      setAnoInicio(anoMin);
      setAnoFim(anoMax);
    } else if (tipo === '12m') {
      setAnoInicio(Math.max(anoMin, anoMax - 1));
      setAnoFim(anoMax);
    } else if (tipo === '5a') {
      setAnoInicio(Math.max(anoMin, anoMax - 5));
      setAnoFim(anoMax);
    } else {
      setAnoInicio(Math.max(anoMin, anoMax - 10));
      setAnoFim(anoMax);
    }
  }

  function toggleEstado(uf: string) {
    setEstadosSel((prev) => {
      if (prev.includes(uf)) {
        return prev.length > 1 ? prev.filter((x) => x !== uf) : prev;
      }
      if (prev.length >= 5) return prev;
      return [...prev, uf];
    });
  }

  function toggleProjeto(codigo: string) {
    if (!modoMultiProjeto) {
      setProjetosSel([codigo]);
      return;
    }
    setProjetosSel((prev) => {
      if (prev.includes(codigo)) {
        return prev.length > 1 ? prev.filter((x) => x !== codigo) : prev;
      }
      if (prev.length >= 4) return prev;
      return [...prev, codigo];
    });
  }

  async function handleSincronizar() {
    setErroSync(null);
    setSincronizando(true);
    setProgressoSync({ etapa: 'inicio', percentual: 2, mensagem: 'Iniciando sincronização...' });
    try {
      await cubApi.sincronizarBaseHistorica({
        modo: 'auto',
        onProgress: (p) => setProgressoSync(p),
      });
      setFiltrosInicializados(false);
      await refetchStatus();
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-filtros'] });
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-serie'] });
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-mat-mo'] });
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-insumos-serie'] });
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-insumos-ranking'] });
      await queryClient.invalidateQueries({ queryKey: ['cub-historico-ranking'] });
    } catch (err) {
      setErroSync(err instanceof Error ? err.message : 'Não foi possível sincronizar a base histórica.');
    } finally {
      setSincronizando(false);
      setTimeout(() => setProgressoSync(null), 1500);
    }
  }

  function handleExportarExcel() {
    if (abaAtiva === 'evolucao' && serieDados) {
      exportarEvolucaoExcel(serieDados, modoEscalaEvol, empresa);
    } else if (abaAtiva === 'inflacao' && serieDados) {
      exportarInflacaoMatrizExcel(serieDados, empresa);
    } else if (abaAtiva === 'mat-mo' && matMoDados) {
      exportarMaterialVsMoExcel(matMoDados, empresa);
    } else if (abaAtiva === 'insumos' && insumosDados) {
      exportarInsumosExcel(insumosDados, rankingInsumoDados, empresa);
    } else if (abaAtiva === 'ranking' && rankingCubDados) {
      exportarRankingEstadualExcel(rankingCubDados, empresa);
    } else if (abaAtiva === 'reajuste' && reajusteResultado) {
      exportarReajusteExcel(reajusteResultado, empresa);
    }
  }

  const podeExportarExcel =
    (abaAtiva === 'evolucao' && Boolean(serieDados?.series.length)) ||
    (abaAtiva === 'inflacao' && Boolean(serieDados?.variacaoAnual.length)) ||
    (abaAtiva === 'mat-mo' && Boolean(matMoDados?.serie.length)) ||
    (abaAtiva === 'insumos' && Boolean(insumosDados?.series.length)) ||
    (abaAtiva === 'ranking' && Boolean(rankingCubDados?.ranking.length)) ||
    (abaAtiva === 'reajuste' && Boolean(reajusteResultado));

  const kpis = serieDados?.kpis;
  const abaLabel = ABAS.find((a) => a.id === abaAtiva)?.label ?? '';

  function handleImprimirPdf() {
    void exportarPdfPagina({
      nomeArquivo: montarNomePdfHistoricoCub(estadoPrincipal, abaAtiva),
      formato: 'A4',
      orientacao: 'portrait',
    });
  }

  return (
    <div className="hcub-root flex flex-col flex-1 min-h-full bg-[var(--bg-app)]">
      <style>{PRINT_CSS}</style>

      {/* Topbar padrão OrçaLivre */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Dados</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Histórico CUB &amp; Materiais</div>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!podeExportarExcel}
            onClick={handleExportarExcel}
          >
            Exportar Excel (.xlsx)
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleImprimirPdf}
          >
            Imprimir / PDF
          </button>
        </div>
      </header>

      <div className="hcub-container w-full max-w-7xl mx-auto px-6 py-5 space-y-4">
        {/* Cabeçalho clean white-label exclusivo de impressão */}
        <div className="hcub-print-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {empresa?.logoBase64 && (
              <img
                src={empresa.logoBase64}
                alt={empresa.nome}
                style={{ maxHeight: 40, maxWidth: 140, width: 'auto', height: 'auto', objectFit: 'contain' }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', lineHeight: 1.25 }}>
                {empresa?.nome || 'Histórico CUB & Materiais'}
              </div>
              {(() => {
                const partes = [
                  empresa?.documento ? `${empresa.tipoDocumento || 'Doc.'} ${empresa.documento}` : null,
                  empresa?.conselhoTipo && empresa?.conselhoNumero ? `${empresa.conselhoTipo} ${empresa.conselhoNumero}` : null,
                  empresa?.telefone || null,
                ].filter(Boolean);
                return partes.length > 0 ? (
                  <div style={{ fontSize: 9.5, color: '#475569', marginTop: 1 }}>{partes.join(' · ')}</div>
                ) : null;
              })()}
            </div>
          </div>
          <div style={{ marginTop: 8, borderTop: '1px solid #e2e8f0', paddingTop: 7 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Histórico CUB &amp; Materiais — {abaLabel}
            </div>
            <div style={{ fontSize: 9.5, color: '#64748b', marginTop: 1 }}>
              Série oficial ABNT NBR 12721 (CBIC/Sinduscon) · Emitido em {new Date().toLocaleDateString('pt-BR')}
            </div>
          </div>
          <div className="hcub-print-meta-grid">
            <div className="hcub-print-meta-card">
              <div className="hcub-print-meta-label">Estado(s)</div>
              <div className="hcub-print-meta-val">{estadosSel.join(', ') || '—'}</div>
            </div>
            <div className="hcub-print-meta-card">
              <div className="hcub-print-meta-label">Projeto-Padrão</div>
              <div className="hcub-print-meta-val">{projetosSel.join(', ') || '—'}</div>
            </div>
            <div className="hcub-print-meta-card">
              <div className="hcub-print-meta-label">Modalidade</div>
              <div className="hcub-print-meta-val">
                {desoneradoFiltro === 'ambos' ? 'Ambas' : desoneradoBool ? 'Desonerado' : 'Sem desoneração'}
              </div>
            </div>
            <div className="hcub-print-meta-card">
              <div className="hcub-print-meta-label">Período</div>
              <div className="hcub-print-meta-val">{anoInicio} – {anoFim}</div>
            </div>
          </div>
        </div>

        {/* Banner de atualização incremental */}
        {temDadosLocais && statusBase?.haAtualizacaoDisponivel && (
          <div className="hcub-banner rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--info-text)]">
            <span>
              <strong>Novos dados do CUB disponíveis</strong> (até{' '}
              <strong>{statusBase.remoto.ultimoMesGlobal}</strong>). Atualize em poucos segundos sem perder dados locais.
            </span>
            <button
              type="button"
              disabled={sincronizando}
              onClick={handleSincronizar}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {sincronizando ? `Atualizando (${progressoSync?.percentual ?? 0}%)…` : 'Atualizar agora'}
            </button>
          </div>
        )}

        {/* Progresso SSE de sincronização */}
        {progressoSync && (
          <div className="hcub-banner rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="font-medium">{progressoSync.mensagem}</span>
              <span className="font-mono font-bold text-[var(--text-brand-strong)]">{progressoSync.percentual}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-brand-600 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(2, progressoSync.percentual))}%` }}
              />
            </div>
          </div>
        )}

        {erroSync && (
          <div className="hcub-banner rounded-xl border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-2.5 text-xs font-medium text-[var(--red-text)]">
            {erroSync}
          </div>
        )}

        {/* Onboarding quando não há base histórica local */}
        {!carregandoFiltros && !temDadosLocais ? (
          <div className="rounded-2xl border border-[var(--info-border)] bg-[var(--bg-surface)] p-8 shadow-sm text-center max-w-2xl mx-auto my-8 space-y-4">
            <div
              className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-xl shadow-md"
              style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
            >
              CUB
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Base Histórica CUB &amp; Materiais ainda não baixada</h2>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Baixe mais de 18 anos de dados oficiais (2008–Atual) com composição Material × Mão de Obra e os 29 insumos do Lote Básico ABNT NBR 12721 (~4 MB) em 1 clique.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={sincronizando}
                onClick={handleSincronizar}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50 shadow-sm"
              >
                {sincronizando ? 'Baixando base histórica…' : 'Baixar Histórico CUB & Materiais (2008–Atual)'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/cub')}
                className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Ir para Admin CUB
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Barra de Filtros Globais */}
            <div className="hcub-filtros rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                {/* Multi-select de Estados */}
                <div className="md:col-span-3 relative">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
                    Estados (até 5)
                  </label>
                  <button
                    type="button"
                    onClick={() => setMenuEstadosAberto((v) => !v)}
                    className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-left text-sm font-semibold text-[var(--input-text)] flex items-center justify-between hover:border-brand-500"
                  >
                    <span className="truncate">{estadosSel.join(', ') || 'Selecionar UF'}</span>
                    <span className="text-xs text-[var(--text-muted)] ml-2">▾</span>
                  </button>
                  {menuEstadosAberto && filtros && (
                    <div className="absolute z-30 mt-1 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-xl p-2 max-h-64 overflow-y-auto">
                      <div className="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-[var(--border-color)] text-[11px]">
                        <span className="font-semibold text-[var(--text-muted)]">{estadosSel.length}/5 selecionado(s)</span>
                        <button
                          type="button"
                          onClick={() => setMenuEstadosAberto(false)}
                          className="font-bold text-[var(--text-brand-strong)] hover:underline"
                        >
                          Concluir
                        </button>
                      </div>
                      {filtros.estados.map((e) => {
                        const checked = estadosSel.includes(e.uf);
                        return (
                          <button
                            key={e.uf}
                            type="button"
                            onClick={() => toggleEstado(e.uf)}
                            className={[
                              'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors',
                              checked ? 'bg-[var(--bg-brand-soft)] text-[var(--text-brand-strong)] font-semibold' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]',
                            ].join(' ')}
                          >
                            <span>{e.uf} — {e.nome}</span>
                            {checked && <span className="text-[var(--text-brand-strong)] font-bold">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Projeto-Padrão */}
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Projeto-Padrão ABNT
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setModoMultiProjeto((v) => !v);
                        if (modoMultiProjeto && projetosSel.length > 1) {
                          setProjetosSel([projetosSel[0]]);
                        }
                      }}
                      className="text-[10px] font-semibold text-[var(--text-brand-strong)] hover:underline"
                    >
                      {modoMultiProjeto ? 'Único' : 'Comparar'}
                    </button>
                  </div>
                  {!modoMultiProjeto ? (
                    <select
                      value={projetoPrincipal}
                      onChange={(e) => toggleProjeto(e.target.value)}
                      className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--input-text)] focus:border-brand-600 focus:outline-none"
                    >
                      {(filtros?.projetos ?? []).map((p) => (
                        <option key={p.codigo} value={p.codigo}>
                          {p.codigo} — {p.nome}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex flex-wrap gap-1 max-h-[42px] overflow-y-auto rounded-lg border border-[var(--input-border)] p-1 bg-[var(--bg-subtle)]">
                      {(filtros?.projetos ?? []).map((p) => {
                        const sel = projetosSel.includes(p.codigo);
                        return (
                          <button
                            key={p.codigo}
                            type="button"
                            onClick={() => toggleProjeto(p.codigo)}
                            className={[
                              'px-1.5 py-0.5 rounded text-[10.5px] font-semibold',
                              sel ? 'bg-brand-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-strong)]',
                            ].join(' ')}
                          >
                            {p.codigo}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Modalidade */}
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
                    Modalidade
                  </label>
                  <div className="inline-flex w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-[11.5px]">
                    {([
                      { id: 'false', label: 'Sem Des.' },
                      { id: 'true', label: 'Deson.' },
                      { id: 'ambos', label: 'Ambas' },
                    ] as const).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDesoneradoFiltro(m.id)}
                        className={[
                          'flex-1 py-1.5 rounded-md font-semibold transition-colors',
                          desoneradoFiltro === m.id ? 'bg-brand-600 text-white shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Período */}
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Período</label>
                    <div className="flex gap-1">
                      {([
                        { id: '12m', label: '12m' },
                        { id: '5a', label: '5a' },
                        { id: '10a', label: '10a' },
                        { id: 'tudo', label: 'Tudo' },
                      ] as const).map((at) => (
                        <button
                          key={at.id}
                          type="button"
                          onClick={() => aplicarAtalhoPeriodo(at.id)}
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-brand-soft)] hover:text-[var(--text-brand-strong)]"
                        >
                          {at.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={anoInicio}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAnoInicio(v);
                        if (v > anoFim) setAnoFim(v);
                      }}
                      className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs font-mono font-semibold text-[var(--input-text)]"
                    >
                      {anosOpcoes.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                    <span className="text-[var(--text-muted)] text-xs">até</span>
                    <select
                      value={anoFim}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAnoFim(v);
                        if (v < anoInicio) setAnoInicio(v);
                      }}
                      className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs font-mono font-semibold text-[var(--input-text)]"
                    >
                      {anosOpcoes.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Cards KPI Dinâmicos */}
            <div className="hcub-kpis-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  CUB Atual ({estadoPrincipal} · {projetoPrincipal})
                </div>
                <div className="text-2xl font-extrabold font-mono text-[var(--text-brand-strong)] mt-1">
                  {fmtBRL(kpis?.valorAtual?.valor)}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  Ref.: {fmtMesAno(kpis?.valorAtual?.ano, kpis?.valorAtual?.mes)}
                  {desoneradoBool ? ' · Desonerado' : ' · Sem desoneração'}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Variação no Período
                </div>
                <div className="text-2xl font-extrabold font-mono text-[var(--text-primary)] mt-1">
                  {fmtPct(kpis?.variacaoPeriodoPct, true)}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  Últimos 12m: <strong className="font-mono text-[var(--text-secondary)]">{fmtPct(kpis?.variacao12mPct, true)}</strong>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Crescimento Médio Anual (CAGR)
                </div>
                <div className="text-2xl font-extrabold font-mono text-[var(--text-primary)] mt-1">
                  {kpis?.cagrAnualPct !== null && kpis?.cagrAnualPct !== undefined
                    ? `${fmtPct(kpis.cagrAnualPct, true)}`
                    : '—'}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  Taxa anual composta ({anoInicio}–{anoFim})
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Maior Alta no Período
                </div>
                <div className="text-2xl font-extrabold font-mono text-[var(--amber-text)] mt-1">
                  {kpis?.maiorAltaAnual ? fmtPct(kpis.maiorAltaAnual.valorPct, true) : '—'}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  {kpis?.maiorAltaAnual ? `Ano ${kpis.maiorAltaAnual.ano}` : '—'}
                  {kpis?.maiorAltaMensal
                    ? ` · Mês: ${fmtPct(kpis.maiorAltaMensal.valorPct, true)} (${MESES_CURTOS[kpis.maiorAltaMensal.mes - 1]}/${String(kpis.maiorAltaMensal.ano).slice(-2)})`
                    : ''}
                </div>
              </div>
            </div>

            {/* Navegação das 6 Abas */}
            <div className="hcub-tabs flex flex-wrap gap-1.5 border-b border-[var(--border-color)] pb-0">
              {ABAS.map((aba) => {
                const ativa = abaAtiva === aba.id;
                return (
                  <button
                    key={aba.id}
                    type="button"
                    onClick={() => setAbaAtiva(aba.id)}
                    className={[
                      'px-4 py-2.5 text-xs font-bold border-b-2 transition-colors -mb-px whitespace-nowrap',
                      ativa
                        ? 'border-brand-600 text-[var(--text-brand-strong)] bg-[var(--bg-surface)] rounded-t-lg'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    {aba.label}
                  </button>
                );
              })}
            </div>

            {/* Conteúdo da Aba Ativa */}
            {abaAtiva === 'evolucao' && (
              <AbaEvolucaoCub
                dados={serieDados}
                carregando={carregandoSerie}
                granularidade={granularidade}
                onChangeGranularidade={setGranularidade}
                modoEscala={modoEscalaEvol}
                onChangeModoEscala={setModoEscalaEvol}
              />
            )}

            {abaAtiva === 'inflacao' && (
              <AbaInflacaoMatriz dados={serieDados} carregando={carregandoSerie} />
            )}

            {abaAtiva === 'mat-mo' && (
              <AbaMaterialVsMaoObra dados={matMoDados} carregando={carregandoMatMo} />
            )}

            {abaAtiva === 'insumos' && (
              <AbaInsumosCub
                insumosCatalogo={filtros?.insumos ?? []}
                estadosDisponiveis={filtros?.estados ?? []}
                dados={insumosDados}
                carregando={carregandoInsumos}
                rankingEstadual={rankingInsumoDados}
                carregandoRanking={carregandoRankInsumo}
                modoComparacao={modoCompInsumos}
                onChangeModoComparacao={setModoCompInsumos}
                insumosSelecionados={insumosSel}
                onChangeInsumosSelecionados={setInsumosSel}
                modalidadeMO={modalidadeMO}
                onChangeModalidadeMO={setModalidadeMO}
                rankAno={rankInsumoAno}
                rankMes={rankInsumoMes}
                anoMin={anoMin}
                anoMax={anoMax}
                onChangeRankPeriodo={(a, m) => {
                  setRankInsumoAno(a);
                  setRankInsumoMes(m);
                }}
              />
            )}

            {abaAtiva === 'ranking' && (
              <AbaRankingEstadual
                dados={rankingCubDados}
                carregando={carregandoRankCub}
                ano={rankAno}
                mes={rankMes}
                anoMin={anoMin}
                anoMax={anoMax}
                mesMax={mesMax}
                estadosDestacados={estadosSel}
                onChangePeriodo={(a, m) => {
                  setRankAno(a);
                  setRankMes(m);
                }}
                onIrMaisRecente={() => {
                  setRankAno(anoMax);
                  setRankMes(mesMax);
                }}
              />
            )}

            {abaAtiva === 'reajuste' && (
              <AbaReajusteCub
                estados={filtros?.estados ?? []}
                projetos={filtros?.projetos ?? []}
                estadoPadrao={estadoPrincipal}
                projetoPadrao={projetoPrincipal}
                desoneradoPadrao={desoneradoBool}
                anoMin={anoMin}
                anoMax={anoMax}
                mesMax={mesMax}
                resultadoAtual={reajusteResultado}
                onResultado={setReajusteResultado}
                onImprimirPdf={handleImprimirPdf}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
