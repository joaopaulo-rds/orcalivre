// src/pages/Dashboard.tsx
// ============================================================
// Painel principal: cards de resumo, gráfico de pizza por
// status e lista dos últimos orçamentos.
// Dados via GET /api/orcamentos (sem chamadas extras).
// Gráfico: recharts (já incluso no projeto).
// ============================================================

import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  PieChart, Pie, Cell,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { orcamentosApi } from '../lib/api';
import type { Orcamento, StatusOrcamento } from '../lib/api';

// ─── Constantes de status ───────────────────────────────────

const STATUS_LABEL: Record<StatusOrcamento, string> = {
  RASCUNHO:  'Rascunho',
  APROVADO:  'Aprovado',
  ENVIADO:   'Enviado',
  ARQUIVADO: 'Arquivado',
};

const STATUS_COLOR: Record<StatusOrcamento, string> = {
  RASCUNHO:  '#94a3b8',
  APROVADO:  '#22c55e',
  ENVIADO:   '#6366f1',
  ARQUIVADO: '#f59e0b',
};

const STATUS_BG: Record<StatusOrcamento, string> = {
  RASCUNHO:  '#f1f5f9',
  APROVADO:  '#dcfce7',
  ENVIADO:   '#e0e7ff',
  ARQUIVADO: '#fef3c7',
};

const STATUS_TEXT: Record<StatusOrcamento, string> = {
  RASCUNHO:  '#475569',
  APROVADO:  '#166534',
  ENVIADO:   '#3730a3',
  ARQUIVADO: '#92400e',
};

// ─── Utilitários ────────────────────────────────────────────

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

function formatData(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ─── Componente principal ───────────────────────────────────

export default function DashboardPage() {
  const navigate = useNavigate();

  const { data: result, isLoading, isError } = useQuery({
    queryKey: ['orcamentos-dashboard'],
    queryFn:  () => orcamentosApi.listar(),
    staleTime: 30_000,
  });

  const orcamentos: Orcamento[] = result?.data ?? [];

  // ── Cálculos de resumo ────────────────────────────────────
  const totalOrcamentos  = orcamentos.length;
  const valorTotal       = orcamentos.reduce((s, o) => s + (o.totalComBdi ?? 0), 0);
  const totalAprovados   = orcamentos.filter(o => o.status === 'APROVADO').length;
  const totalRascunhos   = orcamentos.filter(o => o.status === 'RASCUNHO').length;

  // ── Dados do gráfico de pizza ─────────────────────────────
  const pieData = (Object.keys(STATUS_LABEL) as StatusOrcamento[])
    .map(status => ({
      name:  STATUS_LABEL[status],
      value: orcamentos.filter(o => o.status === status).length,
      color: STATUS_COLOR[status],
    }))
    .filter(d => d.value > 0);

  // ── Últimos 5 orçamentos ──────────────────────────────────
  const ultimos5 = [...orcamentos]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  // ── Render ────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Principal</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Dashboard</div>
        </div>
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '24px' }}>

        {/* Skeleton */}
        {isLoading && (
          <div className="skeleton-wrap">
            {/* Cards skeleton */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="skel" style={{ flex: 1, height: 96, borderRadius: 12 }} />
              ))}
            </div>
            {/* Body skeleton */}
            <div style={{ display: 'flex', gap: 16 }}>
              <div className="skel" style={{ flex: 1, height: 300, borderRadius: 12 }} />
              <div className="skel" style={{ flex: 1, height: 300, borderRadius: 12 }} />
            </div>
          </div>
        )}

        {/* Erro */}
        {isError && !isLoading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}>
            <div style={{ textAlign: 'center', color: 'var(--red-600)', fontSize: 14 }}>
              Erro ao carregar os dados. Verifique se o backend está ativo.
            </div>
          </div>
        )}

        {!isLoading && !isError && (
          <>
            {/* ── Cards de resumo ── */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
              <SummaryCard
                label="Total de Orçamentos"
                value={String(totalOrcamentos)}
                icon="◆"
                iconColor="#7c3aed"
              />
              <SummaryCard
                label="Valor Total (com BDI)"
                value={BRL.format(valorTotal)}
                icon="R$"
                iconColor="#0369a1"
                valueSmall
              />
              <SummaryCard
                label="Orçamentos Aprovados"
                value={String(totalAprovados)}
                icon="✓"
                iconColor="#15803d"
              />
              <SummaryCard
                label="Em Rascunho"
                value={String(totalRascunhos)}
                icon="◇"
                iconColor="#94a3b8"
              />
            </div>

            {/* ── Linha inferior: gráfico + lista ── */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>

              {/* Gráfico de pizza */}
              <div style={{
                flex: '1 1 320px',
                background: 'white',
                border: '1px solid var(--slate-200)',
                borderRadius: 12,
                padding: '20px 24px',
                minHeight: 320,
              }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--slate-700)', marginBottom: 16 }}>
                  Distribuição por Status
                </div>

                {pieData.length === 0 ? (
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    minHeight: 240, color: 'var(--slate-400)', fontSize: 13,
                  }}>
                    Nenhum orçamento cadastrado
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={index} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number, name: string) => [`${value} orçamento(s)`, name]}
                      />
                      <Legend
                        formatter={(value) => (
                          <span style={{ fontSize: 12, color: 'var(--slate-600)' }}>{value}</span>
                        )}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Últimos 5 orçamentos */}
              <div style={{
                flex: '1 1 380px',
                background: 'white',
                border: '1px solid var(--slate-200)',
                borderRadius: 12,
                padding: '20px 24px',
                minHeight: 320,
              }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--slate-700)', marginBottom: 16 }}>
                  Últimos Orçamentos
                </div>

                {ultimos5.length === 0 ? (
                  <div style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    justifyContent: 'center', minHeight: 200, gap: 10,
                    color: 'var(--slate-400)',
                  }}>
                    <div style={{ fontSize: 36 }}>◆</div>
                    <div style={{ fontSize: 13 }}>Nenhum orçamento ainda</div>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate('/orcamentos')}
                    >
                      Criar orçamento
                    </button>
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--slate-100)' }}>
                        {['Nome', 'Cliente', 'Data', 'Total', 'Status'].map(col => (
                          <th key={col} style={{
                            padding: '6px 8px',
                            textAlign: 'left',
                            fontSize: 11,
                            fontWeight: 600,
                            color: 'var(--slate-400)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            whiteSpace: 'nowrap',
                          }}>
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ultimos5.map(orc => (
                        <tr
                          key={orc.id}
                          onClick={() => navigate(`/orcamentos/${orc.id}`)}
                          style={{ borderBottom: '1px solid var(--slate-50)', cursor: 'pointer' }}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--slate-50)')}
                          onMouseLeave={e => (e.currentTarget.style.background = '')}
                        >
                          <td style={{ padding: '10px 8px' }}>
                            <div style={{ fontWeight: 600, color: 'var(--slate-800)', fontSize: 13 }}>
                              {orc.nome}
                            </div>
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--slate-500)', fontSize: 12 }}>
                            {orc.cliente?.nome ?? '—'}
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--slate-500)', whiteSpace: 'nowrap', fontSize: 12 }}>
                            {formatData(orc.createdAt)}
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--slate-700)', whiteSpace: 'nowrap', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                            {orc.totalComBdi != null ? BRL.format(orc.totalComBdi) : '—'}
                          </td>
                          <td style={{ padding: '10px 8px' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: 20,
                              fontSize: 11,
                              fontWeight: 600,
                              background: STATUS_BG[orc.status],
                              color: STATUS_TEXT[orc.status],
                            }}>
                              {STATUS_LABEL[orc.status]}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {orcamentos.length > 5 && (
                  <div style={{ marginTop: 12, textAlign: 'right' }}>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => navigate('/orcamentos')}
                      style={{ fontSize: 12, color: 'var(--purple-600)' }}
                    >
                      Ver todos os {orcamentos.length} orçamentos →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Card de resumo ─────────────────────────────────────────

interface SummaryCardProps {
  label:      string;
  value:      string;
  icon:       string;
  iconColor:  string;
  valueSmall?: boolean;
}

function SummaryCard({ label, value, icon, iconColor, valueSmall }: SummaryCardProps) {
  return (
    <div style={{
      flex: '1 1 160px',
      background: 'white',
      border: '1px solid var(--slate-200)',
      borderRadius: 12,
      padding: '20px 20px',
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: 8,
        background: `${iconColor}18`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 13, fontWeight: 800, color: iconColor,
      }}>
        {icon}
      </div>
      <div style={{
        fontSize: valueSmall ? 18 : 26,
        fontWeight: 800,
        color: 'var(--slate-800)',
        lineHeight: 1.2,
        letterSpacing: '-0.5px',
      }}>
        {value}
      </div>
      <div style={{ fontSize: 12, color: 'var(--slate-500)', fontWeight: 500 }}>
        {label}
      </div>
    </div>
  );
}
