// src/pages/Relatorios.tsx
// ============================================================
// Página de relatórios — lista orçamentos com filtros e
// exportação individual para PDF via @react-pdf/renderer.
// Renderizada dentro do AppShell (sidebar inclusa via main.tsx).
// ============================================================

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pdf } from '@react-pdf/renderer';
import { useNavigate } from 'react-router-dom';
import { orcamentosApi } from '../lib/api';
import type { Orcamento, StatusOrcamento } from '../lib/api';
import OrcamentoPDF from '../components/OrcamentoPDF';

// ─── Helpers ───────────────────────────────────────────────

function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

const STATUS_LABEL: Record<StatusOrcamento, string> = {
  RASCUNHO:  'Rascunho',
  APROVADO:  'Aprovado',
  ENVIADO:   'Enviado',
  ARQUIVADO: 'Arquivado',
};

const STATUS_STYLE: Record<StatusOrcamento, React.CSSProperties> = {
  RASCUNHO:  { background: 'var(--amber-100)', color: 'var(--amber-600)' },
  APROVADO:  { background: 'var(--green-100)',  color: 'var(--green-600)'  },
  ENVIADO:   { background: 'var(--blue-100)',   color: 'var(--blue-600)'   },
  ARQUIVADO: { background: 'var(--slate-100)',  color: 'var(--slate-500)'  },
};

// ─── Componente principal ───────────────────────────────────

export default function RelatoriosPage() {
  const navigate = useNavigate();

  // ── Filtros ──────────────────────────────────────────────
  const [filtroStatus, setFiltroStatus] = useState<StatusOrcamento | ''>('');
  const [dataInicio, setDataInicio]     = useState('');
  const [dataFim, setDataFim]           = useState('');

  // ── PDF ──────────────────────────────────────────────────
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [erroPdfId, setErroPdfId]       = useState<string | null>(null);

  // ── Busca ────────────────────────────────────────────────
  const { data, isLoading, isError } = useQuery({
    queryKey: ['orcamentos-relatorios', filtroStatus],
    queryFn:  () => orcamentosApi.listar(filtroStatus ? { status: filtroStatus } : undefined),
    staleTime: 30_000,
  });

  // Filtragem client-side por data
  const orcamentos: Orcamento[] = (data?.data ?? []).filter(orc => {
    const criado = orc.createdAt.slice(0, 10); // YYYY-MM-DD
    if (dataInicio && criado < dataInicio) return false;
    if (dataFim   && criado > dataFim)    return false;
    return true;
  });

  // Totais consolidados
  const totalConsolidado = orcamentos.reduce(
    (acc, orc) => acc + (orc.totalComBdi ?? orc.totalSemBdi ?? 0),
    0,
  );

  // ── Download PDF ─────────────────────────────────────────
  const handleDownloadPdf = async (orc: Orcamento) => {
    setLoadingPdfId(orc.id);
    setErroPdfId(null);
    try {
      const detail  = await orcamentosApi.buscarPorId(orc.id);
      const arvore  = detail.arvore ?? [];
      const totalAtual   = detail.totalSemBdi ?? 0;
      const bdi          = Number(detail.bdiPercentual ?? 0);
      const totalComBdi  = detail.totalComBdi ?? totalAtual * (1 + bdi / 100);

      const blob = await pdf(
        <OrcamentoPDF
          orc={detail}
          arvore={arvore}
          totalAtual={totalAtual}
          bdi={bdi}
          totalComBdi={totalComBdi}
        />
      ).toBlob();

      const url = URL.createObjectURL(blob);
      const a   = document.createElement('a');
      a.href     = url;
      a.download = `orcamento_${detail.nome.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErroPdfId(orc.id);
    } finally {
      setLoadingPdfId(null);
    }
  };

  const limparFiltros = () => {
    setFiltroStatus('');
    setDataInicio('');
    setDataFim('');
  };

  const temFiltro = !!(filtroStatus || dataInicio || dataFim);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Relatórios</div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--slate-500)' }}>
          {!isLoading && `${orcamentos.length} orçamento${orcamentos.length !== 1 ? 's' : ''}`}
        </div>
      </div>

      {/* ── Filtros ── */}
      <div style={{
        background: 'white',
        borderBottom: '1px solid var(--slate-200)',
        padding: '14px 24px',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        flexWrap: 'wrap',
        flexShrink: 0,
      }}>
        {/* Status */}
        <select
          value={filtroStatus}
          onChange={e => setFiltroStatus(e.target.value as StatusOrcamento | '')}
          style={selectStyle}
        >
          <option value="">Todos os status</option>
          <option value="RASCUNHO">Rascunho</option>
          <option value="APROVADO">Aprovado</option>
          <option value="ENVIADO">Enviado</option>
          <option value="ARQUIVADO">Arquivado</option>
        </select>

        {/* Data início */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>De</span>
          <input
            type="date"
            value={dataInicio}
            onChange={e => setDataInicio(e.target.value)}
            style={inputDateStyle}
          />
        </div>

        {/* Data fim */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>Até</span>
          <input
            type="date"
            value={dataFim}
            onChange={e => setDataFim(e.target.value)}
            style={inputDateStyle}
          />
        </div>

        {temFiltro && (
          <button className="btn btn-ghost btn-sm" onClick={limparFiltros}>
            ✕ Limpar
          </button>
        )}
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 24px' }}>

        {/* Loading skeleton */}
        {isLoading && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 100 }} />
                <div className="skel" style={{ width: 70 }} />
                <div className="skel" style={{ width: 90 }} />
                <div className="skel" style={{ width: 64 }} />
                <div className="skel" style={{ width: 56 }} />
              </div>
            ))}
          </div>
        )}

        {/* Erro */}
        {isError && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--red-600)', fontSize: 14 }}>
            Erro ao carregar orçamentos. Verifique se o servidor está rodando.
          </div>
        )}

        {/* Sem resultados */}
        {!isLoading && !isError && orcamentos.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 12 }}>
            <div style={{ fontSize: 40 }}>◻</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--slate-600)' }}>
              {temFiltro ? 'Nenhum orçamento encontrado com esses filtros' : 'Nenhum orçamento cadastrado'}
            </div>
            {!temFiltro && (
              <button className="btn btn-primary btn-sm" onClick={() => navigate('/orcamentos')}>
                Ver Orçamentos →
              </button>
            )}
          </div>
        )}

        {/* Tabela */}
        {!isLoading && !isError && orcamentos.length > 0 && (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--slate-50)', borderBottom: '1px solid var(--slate-200)' }}>
                  {[
                    { label: 'Nome do Orçamento', align: 'left'  },
                    { label: 'Cliente',            align: 'left'  },
                    { label: 'Data',               align: 'left'  },
                    { label: 'Total com BDI',      align: 'right' },
                    { label: 'Status',             align: 'left'  },
                    { label: '',                   align: 'right' },
                  ].map((col, i) => (
                    <th
                      key={i}
                      style={{
                        padding: '10px 12px',
                        textAlign: col.align as 'left' | 'right',
                        fontWeight: 600, fontSize: 11,
                        color: 'var(--slate-500)',
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orcamentos.map(orc => (
                  <tr
                    key={orc.id}
                    style={{ borderBottom: '1px solid var(--slate-100)', transition: 'background .1s' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--slate-50)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}
                  >
                    {/* Nome */}
                    <td style={{ padding: '11px 12px' }}>
                      <button
                        onClick={() => navigate(`/orcamentos/${orc.id}`)}
                        style={{
                          background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                          color: 'var(--purple-600)', fontWeight: 600, fontSize: 13,
                          fontFamily: 'inherit', textAlign: 'left',
                        }}
                      >
                        {orc.nome}
                      </button>
                    </td>

                    {/* Cliente */}
                    <td style={{ padding: '11px 12px', color: 'var(--slate-600)' }}>
                      {orc.cliente?.nome ?? <span style={{ color: 'var(--slate-400)' }}>—</span>}
                    </td>

                    {/* Data */}
                    <td style={{ padding: '11px 12px', color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>
                      {fmtData(orc.createdAt)}
                    </td>

                    {/* Total */}
                    <td style={{
                      padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap',
                      fontFamily: "'DM Mono', monospace", fontWeight: 600,
                      color: (orc.totalComBdi ?? orc.totalSemBdi) ? 'var(--slate-800)' : 'var(--slate-400)',
                    }}>
                      {fmtBRL(orc.totalComBdi ?? orc.totalSemBdi)}
                    </td>

                    {/* Status */}
                    <td style={{ padding: '11px 12px' }}>
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '3px 10px', borderRadius: 20,
                        fontSize: 11, fontWeight: 600,
                        ...STATUS_STYLE[orc.status],
                      }}>
                        <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor', flexShrink: 0 }} />
                        {STATUS_LABEL[orc.status]}
                      </span>
                    </td>

                    {/* Ação PDF */}
                    <td style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {erroPdfId === orc.id && (
                        <span style={{ fontSize: 11, color: 'var(--red-600)', marginRight: 8 }}>Erro</span>
                      )}
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={loadingPdfId === orc.id}
                        onClick={() => handleDownloadPdf(orc)}
                        title="Exportar PDF"
                      >
                        {loadingPdfId === orc.id ? '⏳' : '⇓ PDF'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Rodapé com totais consolidados */}
            <div style={{
              marginTop: 16,
              padding: '14px 16px',
              background: 'var(--slate-50)',
              borderRadius: 10,
              border: '1px solid var(--slate-200)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div style={{ fontSize: 13, color: 'var(--slate-600)' }}>
                <strong style={{ color: 'var(--slate-900)' }}>{orcamentos.length}</strong>{' '}
                orçamento{orcamentos.length !== 1 ? 's' : ''}
                {temFiltro && ' (filtrados)'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ fontSize: 12, color: 'var(--slate-500)' }}>Total consolidado (com BDI)</span>
                <span style={{
                  fontSize: 16, fontWeight: 700, color: 'var(--purple-600)',
                  fontFamily: "'DM Mono', monospace",
                }}>
                  {fmtBRL(totalConsolidado)}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Estilos compartilhados ─────────────────────────────────

const selectStyle: React.CSSProperties = {
  padding: '8px 32px 8px 12px',
  border: '1.5px solid var(--slate-200)',
  borderRadius: 8,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--slate-700)',
  background: 'white',
  outline: 'none',
  cursor: 'pointer',
  appearance: 'none',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 10px center',
  minWidth: 160,
};

const inputDateStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1.5px solid var(--slate-200)',
  borderRadius: 8,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--slate-700)',
  background: 'white',
  outline: 'none',
};
