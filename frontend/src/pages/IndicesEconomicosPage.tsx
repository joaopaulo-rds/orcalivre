// frontend/src/pages/IndicesEconomicosPage.tsx
// Dashboard Interativo "Índices Econômicos" (/indices): INCC-M, INCC-DI, IPCA e IGP-M (BCB SGS)

import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cubHistoricoApi, indicesApi } from '../lib/api';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import type {
  AbaIndicesEconomicos,
  PeriodoAtalhoIndice,
  ReajusteIndicesResponse,
  SiglaIndice,
} from '../types/indicesEconomicos';
import AbaPanoramaIndices from '../components/indices/AbaPanoramaIndices';
import AbaComparativoCub from '../components/indices/AbaComparativoCub';
import AbaMatrizSazonalidade from '../components/indices/AbaMatrizSazonalidade';
import AbaReajusteIndices from '../components/indices/AbaReajusteIndices';
import {
  ORDEM_SIGLAS,
  fmtDataSync,
} from '../components/indices/indicesUtils';
import {
  exportarComparativoCubExcel,
  exportarMatrizIndiceExcel,
  exportarPanoramaIndicesExcel,
  exportarReajusteIndicesExcel,
} from '../components/indices/indicesExcel';
import { exportarPdfPagina, montarNomePdfIndicesEconomicos } from '../lib/pdfPrint';

const ABAS: Array<{ id: AbaIndicesEconomicos; label: string }> = [
  { id: 'panorama', label: 'Panorama & Evolução' },
  { id: 'comparativo-cub', label: 'Comparativo com CUB' },
  { id: 'matriz', label: 'Matriz Mês×Ano & Sazonalidade' },
  { id: 'reajuste', label: 'Calculadora de Reajuste' },
];

const PRINT_CSS = `
  .ind-print-header { display: none; }
  @media print {
    .sidebar, .topbar, .ind-banner, .ind-tabs, .no-print { display: none !important; }
    html, html.dark, body, html.dark body,
    .app, .main, .ind-root {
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
    .ind-print-header {
      display: block !important;
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 8px;
      margin-bottom: 10px;
      background: #ffffff !important;
      color: #0f172a !important;
    }
    .ind-print-meta-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 6px !important;
      margin-top: 8px !important;
    }
    .ind-print-meta-card {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 4px !important;
      padding: 4px 7px !important;
    }
    .ind-print-meta-label {
      font-size: 6.5pt !important;
      font-weight: 700 !important;
      text-transform: uppercase !important;
      letter-spacing: 0.05em !important;
      color: #64748b !important;
    }
    .ind-print-meta-val {
      font-size: 8pt !important;
      font-weight: 700 !important;
      color: #0f172a !important;
    }
    .ind-container {
      width: 100% !important;
      max-width: none !important;
      padding: 0 !important;
      margin: 0 !important;
      background: #ffffff !important;
    }
    .ind-kpis-grid,
    .ind-reajuste-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 6px !important;
    }
    .ind-kpis-grid > div,
    .ind-reajuste-grid > div {
      padding: 8px 10px !important;
    }
    .ind-kpis-grid .text-2xl {
      font-size: 13pt !important;
      line-height: 1.2 !important;
    }
    .ind-reajuste-grid .text-xl {
      font-size: 11.5pt !important;
      line-height: 1.2 !important;
    }
    .ind-container .rounded-xl,
    .ind-container .rounded-2xl {
      background: #ffffff !important;
      background-color: #ffffff !important;
      border: 1px solid #cbd5e1 !important;
      box-shadow: none !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .ind-container table,
    .ind-container th,
    .ind-container td {
      border-color: #cbd5e1 !important;
    }
    .ind-container thead tr {
      background: #f1f5f9 !important;
    }
    .ind-matriz-wrap {
      overflow: visible !important;
    }
    .ind-matriz-table {
      table-layout: fixed !important;
      width: 100% !important;
      font-size: 6.8pt !important;
    }
    .ind-matriz-table th,
    .ind-matriz-table td {
      min-width: 0 !important;
      padding: 3px 1.5px !important;
      position: static !important;
      white-space: nowrap !important;
      overflow: hidden !important;
    }
    .ind-matriz-table thead th {
      font-size: 6.2pt !important;
      color: #0f172a !important;
    }
    .recharts-tooltip-wrapper {
      display: none !important;
      visibility: hidden !important;
    }
  }
`;

export default function IndicesEconomicosPage() {
  const queryClient = useQueryClient();
  const { empresa } = useEmpresaPerfil();

  const [abaAtiva, setAbaAtiva] = useState<AbaIndicesEconomicos>('panorama');

  // Aba 1 — Panorama
  const [modoGraficoPan, setModoGraficoPan] = useState<'base100' | '12m'>('base100');
  const [periodoPan, setPeriodoPan] = useState<PeriodoAtalhoIndice>('5A');
  const [siglasVisiveis, setSiglasVisiveis] = useState<SiglaIndice[]>([...ORDEM_SIGLAS]);

  // Aba 2 — Comparativo CUB
  const [cubEstado, setCubEstado] = useState<string>('GO');
  const [cubProjeto, setCubProjeto] = useState<string>('R1-N');
  const [cubDesonerado, setCubDesonerado] = useState<boolean>(false);
  const [periodoCub, setPeriodoCub] = useState<PeriodoAtalhoIndice>('5A');
  const [modoGraficoCub, setModoGraficoCub] = useState<'base100' | '12m'>('base100');

  // Aba 3 — Matriz & Sazonalidade
  const [siglaMatriz, setSiglaMatriz] = useState<SiglaIndice>('INCC-M');
  const [matrizAnoInicio, setMatrizAnoInicio] = useState<number | undefined>(undefined);
  const [matrizAnoFim, setMatrizAnoFim] = useState<number | undefined>(undefined);

  // Aba 4 — Calculadora de Reajuste
  const [reajusteResultado, setReajusteResultado] = useState<ReajusteIndicesResponse | null>(null);

  // Estado de sincronização BCB
  const [sincronizando, setSincronizando] = useState(false);
  const [bannerSync, setBannerSync] = useState<{
    tipo: 'ok' | 'parcial' | 'erro';
    mensagem: string;
  } | null>(null);

  // ── Queries ──
  const { data: status, isLoading: carregandoStatus } = useQuery({
    queryKey: ['indices-status'],
    queryFn: indicesApi.getStatus,
    staleTime: 60_000,
  });

  const temDados = Boolean(status?.possuiDados);

  const { data: resumo } = useQuery({
    queryKey: ['indices-resumo'],
    queryFn: indicesApi.getResumo,
    enabled: temDados,
    staleTime: 60_000,
  });

  const { data: seriePan, isFetching: carregandoSeriePan } = useQuery({
    queryKey: ['indices-serie', 'panorama', periodoPan],
    queryFn: () =>
      indicesApi.getSerie({
        siglas: ORDEM_SIGLAS,
        periodo: periodoPan,
        incluirCub: false,
      }),
    enabled: temDados && abaAtiva === 'panorama',
    staleTime: 60_000,
  });

  const { data: filtrosCub } = useQuery({
    queryKey: ['cub-historico-filtros'],
    queryFn: cubHistoricoApi.getFiltros,
    enabled: temDados && abaAtiva === 'comparativo-cub',
    staleTime: 60_000,
  });

  const { data: serieCub, isFetching: carregandoSerieCub } = useQuery({
    queryKey: ['indices-serie', 'comparativo-cub', periodoCub, cubEstado, cubProjeto, cubDesonerado],
    queryFn: () =>
      indicesApi.getSerie({
        siglas: ORDEM_SIGLAS,
        periodo: periodoCub,
        incluirCub: true,
        cubEstado,
        cubProjeto,
        cubDesonerado,
      }),
    enabled: temDados && abaAtiva === 'comparativo-cub',
    staleTime: 60_000,
  });

  const { data: matrizDados, isFetching: carregandoMatriz } = useQuery({
    queryKey: ['indices-matriz', siglaMatriz, matrizAnoInicio, matrizAnoFim],
    queryFn: () =>
      indicesApi.getMatriz({
        sigla: siglaMatriz,
        anoInicio: matrizAnoInicio,
        anoFim: matrizAnoFim,
      }),
    enabled: temDados && abaAtiva === 'matriz',
    staleTime: 60_000,
  });

  const { anoMin, ultimoAno, ultimoMes } = useMemo(() => {
    const anoAtual = new Date().getUTCFullYear();
    const mesAtual = new Date().getUTCMonth() + 1;
    let min = 2008;
    let maxA = anoAtual;
    let maxM = mesAtual;

    const prims = (status?.indices ?? [])
      .map((i) => i.primeiroPeriodo)
      .filter((p): p is string => Boolean(p))
      .sort();
    if (prims.length > 0) {
      const a = parseInt(prims[0].slice(0, 4), 10);
      if (Number.isFinite(a)) min = a;
    }

    const ults = (status?.indices ?? [])
      .map((i) => i.ultimoPeriodo)
      .filter((p): p is string => Boolean(p))
      .sort();
    if (ults.length > 0) {
      const ult = ults[ults.length - 1];
      const [aStr, mStr] = ult.split('-');
      const a = parseInt(aStr, 10);
      const m = parseInt(mStr, 10);
      if (Number.isFinite(a) && Number.isFinite(m)) {
        maxA = a;
        maxM = m;
      }
    }

    return { anoMin: min, ultimoAno: maxA, ultimoMes: maxM };
  }, [status]);

  const anosDisponiveis = useMemo(() => {
    const arr: number[] = [];
    for (let a = ultimoAno; a >= anoMin; a--) arr.push(a);
    return arr;
  }, [anoMin, ultimoAno]);

  function handleToggleSigla(s: SiglaIndice) {
    setSiglasVisiveis((prev) => {
      if (prev.includes(s)) {
        return prev.length > 1 ? prev.filter((x) => x !== s) : prev;
      }
      return [...prev, s];
    });
  }

  async function handleSincronizar() {
    setSincronizando(true);
    setBannerSync(null);
    try {
      const resp = await indicesApi.sincronizar();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['indices-status'] }),
        queryClient.invalidateQueries({ queryKey: ['indices-resumo'] }),
        queryClient.invalidateQueries({ queryKey: ['indices-serie'] }),
        queryClient.invalidateQueries({ queryKey: ['indices-matriz'] }),
      ]);
      if (!resp.ok) {
        setBannerSync({ tipo: 'erro', mensagem: resp.mensagem });
      } else if (resp.parcial) {
        setBannerSync({ tipo: 'parcial', mensagem: resp.mensagem });
      } else {
        setBannerSync({ tipo: 'ok', mensagem: resp.mensagem });
      }
    } catch (err) {
      setBannerSync({
        tipo: 'erro',
        mensagem:
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar os índices econômicos no Banco Central.',
      });
    } finally {
      setSincronizando(false);
    }
  }

  function handleExportarExcel() {
    if (abaAtiva === 'panorama') {
      exportarPanoramaIndicesExcel(resumo, seriePan, modoGraficoPan, empresa);
    } else if (abaAtiva === 'comparativo-cub' && serieCub) {
      exportarComparativoCubExcel(serieCub, empresa);
    } else if (abaAtiva === 'matriz' && matrizDados) {
      exportarMatrizIndiceExcel(matrizDados, empresa);
    } else if (abaAtiva === 'reajuste' && reajusteResultado) {
      exportarReajusteIndicesExcel(reajusteResultado, empresa);
    }
  }

  const podeExportarExcel =
    (abaAtiva === 'panorama' && temDados && Boolean(resumo?.indices.length || seriePan?.series.length)) ||
    (abaAtiva === 'comparativo-cub' && Boolean(serieCub?.series.length)) ||
    (abaAtiva === 'matriz' && Boolean(matrizDados?.matrizMesAno.length)) ||
    (abaAtiva === 'reajuste' && Boolean(reajusteResultado));

  function handleImprimirPdf() {
    void exportarPdfPagina({
      nomeArquivo: montarNomePdfIndicesEconomicos(abaAtiva),
      formato: 'A4',
      orientacao: 'portrait',
    });
  }

  const abaLabel = ABAS.find((a) => a.id === abaAtiva)?.label ?? '';

  return (
    <div className="ind-root flex flex-col flex-1 min-h-full bg-[var(--bg-app)]">
      <style>{PRINT_CSS}</style>

      {/* Topbar padrão OrçaLivre */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Dados</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Índices Econômicos</div>
          {temDados && status?.ultimaSincronizacao && (
            <span
              className="hidden xl:inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-[var(--bg-brand-soft)] text-[var(--text-brand-strong)] border border-[var(--info-border)] whitespace-nowrap"
              title={`Última sincronização: ${fmtDataSync(status.ultimaSincronizacao)}`}
            >
              Sync: {fmtDataSync(status.ultimaSincronizacao)}
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={sincronizando}
            onClick={handleSincronizar}
            title="Atualizar Índices (Banco Central)"
          >
            {sincronizando ? (
              'Atualizando BCB…'
            ) : (
              <>
                <span className="hidden xl:inline">Atualizar Índices (Banco Central)</span>
                <span className="xl:hidden">Atualizar BCB</span>
              </>
            )}
          </button>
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
            disabled={!temDados}
            onClick={handleImprimirPdf}
          >
            Imprimir / PDF
          </button>
        </div>
      </header>

      <div className="ind-container w-full max-w-7xl mx-auto px-6 py-5 space-y-4">
        {/* Cabeçalho clean white-label exclusivo de impressão */}
        <div className="ind-print-header">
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
                {empresa?.nome || 'Índices Econômicos'}
              </div>
              {(() => {
                const partes = [
                  empresa?.documento ? `${empresa.tipoDocumento || 'Doc.'} ${empresa.documento}` : null,
                  empresa?.conselhoTipo && empresa?.conselhoNumero
                    ? `${empresa.conselhoTipo} ${empresa.conselhoNumero}`
                    : null,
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
              Índices Econômicos — {abaLabel}
            </div>
            <div style={{ fontSize: 9.5, color: '#64748b', marginTop: 1 }}>
              Banco Central do Brasil (SGS — FGV/IBGE) · Emitido em {new Date().toLocaleDateString('pt-BR')}
            </div>
          </div>
          <div className="ind-print-meta-grid">
            <div className="ind-print-meta-card">
              <div className="ind-print-meta-label">Índices</div>
              <div className="ind-print-meta-val">INCC-M · INCC-DI · IPCA · IGP-M</div>
            </div>
            <div className="ind-print-meta-card">
              <div className="ind-print-meta-label">Base Local</div>
              <div className="ind-print-meta-val">{status?.totalRegistros ?? 0} registros</div>
            </div>
            <div className="ind-print-meta-card">
              <div className="ind-print-meta-label">Contexto</div>
              <div className="ind-print-meta-val">
                {abaAtiva === 'comparativo-cub'
                  ? `CUB ${cubEstado} (${cubProjeto})`
                  : abaAtiva === 'matriz'
                    ? siglaMatriz
                    : abaLabel}
              </div>
            </div>
            <div className="ind-print-meta-card">
              <div className="ind-print-meta-label">Última Sync</div>
              <div className="ind-print-meta-val">{fmtDataSync(status?.ultimaSincronizacao)}</div>
            </div>
          </div>
        </div>

        {/* Feedback de sincronização */}
        {bannerSync && (
          <div
            className="ind-banner rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium"
            style={{
              background:
                bannerSync.tipo === 'ok'
                  ? 'var(--green-bg)'
                  : bannerSync.tipo === 'parcial'
                    ? 'var(--amber-bg)'
                    : 'var(--red-bg)',
              borderColor:
                bannerSync.tipo === 'ok'
                  ? 'var(--green-border)'
                  : bannerSync.tipo === 'parcial'
                    ? 'var(--amber-border)'
                    : 'var(--red-border)',
              color:
                bannerSync.tipo === 'ok'
                  ? 'var(--green-text)'
                  : bannerSync.tipo === 'parcial'
                    ? 'var(--amber-text)'
                    : 'var(--red-text)',
            }}
          >
            <span>{bannerSync.mensagem}</span>
            <button
              type="button"
              onClick={() => setBannerSync(null)}
              className="font-bold opacity-80 hover:opacity-100"
              aria-label="Fechar aviso"
            >
              ✕
            </button>
          </div>
        )}

        {/* Onboarding quando base ainda está vazia */}
        {!carregandoStatus && !temDados ? (
          <div className="rounded-2xl border border-[var(--info-border)] bg-[var(--bg-surface)] p-8 shadow-sm text-center max-w-2xl mx-auto my-8 space-y-4">
            <div
              className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-lg shadow-md"
              style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
            >
              BCB
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Índices Econômicos ainda não sincronizados
              </h2>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Baixe gratuitamente em 1 clique as séries oficiais de <strong>INCC-M</strong> (7456),{' '}
                <strong>INCC-DI</strong> (192), <strong>IPCA</strong> (433) e <strong>IGP-M</strong> (189)
                desde 2008 direto da API pública do Banco Central do Brasil (SGS).
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={sincronizando}
                onClick={handleSincronizar}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50 shadow-sm"
              >
                {sincronizando
                  ? 'Baixando índices do Banco Central…'
                  : 'Atualizar Índices (Banco Central)'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Navegação das 4 Abas */}
            <div className="ind-tabs flex flex-wrap gap-1.5 border-b border-[var(--border-color)] pb-0">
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

            {abaAtiva === 'panorama' && (
              <AbaPanoramaIndices
                resumo={resumo}
                serie={seriePan}
                carregando={carregandoSeriePan}
                modoGrafico={modoGraficoPan}
                onChangeModoGrafico={setModoGraficoPan}
                periodo={periodoPan}
                onChangePeriodo={setPeriodoPan}
                siglasVisiveis={siglasVisiveis}
                onToggleSigla={handleToggleSigla}
              />
            )}

            {abaAtiva === 'comparativo-cub' && (
              <AbaComparativoCub
                estadosDisponiveis={filtrosCub?.estados ?? []}
                projetosDisponiveis={filtrosCub?.projetos ?? []}
                cubEstado={cubEstado}
                onChangeCubEstado={setCubEstado}
                cubProjeto={cubProjeto}
                onChangeCubProjeto={setCubProjeto}
                cubDesonerado={cubDesonerado}
                onChangeCubDesonerado={setCubDesonerado}
                periodo={periodoCub}
                onChangePeriodo={setPeriodoCub}
                modoGrafico={modoGraficoCub}
                onChangeModoGrafico={setModoGraficoCub}
                serie={serieCub}
                carregando={carregandoSerieCub}
              />
            )}

            {abaAtiva === 'matriz' && (
              <AbaMatrizSazonalidade
                sigla={siglaMatriz}
                onChangeSigla={setSiglaMatriz}
                anoInicio={matrizAnoInicio}
                anoFim={matrizAnoFim}
                onChangeAnoInicio={setMatrizAnoInicio}
                onChangeAnoFim={setMatrizAnoFim}
                anosDisponiveis={anosDisponiveis}
                dados={matrizDados}
                carregando={carregandoMatriz}
              />
            )}

            {abaAtiva === 'reajuste' && (
              <AbaReajusteIndices
                ultimoAno={ultimoAno}
                ultimoMes={ultimoMes}
                anoMin={anoMin}
                resultadoAtual={reajusteResultado}
                onResultado={setReajusteResultado}
                onExportarExcel={handleExportarExcel}
                onImprimirPdf={handleImprimirPdf}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
