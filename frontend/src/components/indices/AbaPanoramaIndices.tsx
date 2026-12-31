// frontend/src/components/indices/AbaPanoramaIndices.tsx
// Aba 1 — Panorama & Evolução (4 KPIs + Gráfico Base 100 / 12M + Tabela Resumo)

import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import type {
  PeriodoAtalhoIndice,
  ResumoIndicesResponse,
  SerieIndicesResponse,
  SiglaIndice,
} from '../../types/indicesEconomicos';
import { useTheme } from '../../lib/theme';
import {
  ATALHOS_PERIODO,
  ORDEM_SIGLAS,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  getChartTheme,
  getCorIndice,
  infoTendencia,
  type RechartsTooltipProps,
} from './indicesUtils';

interface AbaPanoramaIndicesProps {
  resumo: ResumoIndicesResponse | undefined;
  serie: SerieIndicesResponse | undefined;
  carregando: boolean;
  modoGrafico: 'base100' | '12m';
  onChangeModoGrafico: (m: 'base100' | '12m') => void;
  periodo: PeriodoAtalhoIndice;
  onChangePeriodo: (p: PeriodoAtalhoIndice) => void;
  siglasVisiveis: SiglaIndice[];
  onToggleSigla: (s: SiglaIndice) => void;
}

type LinhaGrafico = Record<string, string | number | null>;

function TooltipPanorama({
  active,
  label,
  payload,
  modoGrafico,
}: RechartsTooltipProps<LinhaGrafico> & { modoGrafico: 'base100' | '12m' }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-[var(--text-primary)] mb-1.5">
        {fmtPeriodoCurto(String(label ?? ''))}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = typeof entry.value === 'number' ? entry.value : Number(entry.value);
          if (!Number.isFinite(val)) return null;
          return (
            <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ background: entry.color || '#0588A6' }}
                />
                {entry.name}
              </span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {modoGrafico === 'base100'
                  ? `${fmtNum(val, 2)} pts (${fmtPct(val - 100, true)})`
                  : fmtPct(val, true)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AbaPanoramaIndices({
  resumo,
  serie,
  carregando,
  modoGrafico,
  onChangeModoGrafico,
  periodo,
  onChangePeriodo,
  siglasVisiveis,
  onToggleSigla,
}: AbaPanoramaIndicesProps) {
  const { isDark, isPrinting } = useTheme();
  const ct = getChartTheme(isDark);

  const seriesVisiveis = useMemo(
    () => (serie?.series ?? []).filter((s) => siglasVisiveis.includes(s.sigla)),
    [serie, siglasVisiveis],
  );

  const chartData = useMemo<LinhaGrafico[]>(() => {
    if (!seriesVisiveis.length) return [];
    const periodosSet = new Set<string>();
    const mapas = new Map<SiglaIndice, Map<string, number | null>>();
    for (const s of seriesVisiveis) {
      const mp = new Map<string, number | null>();
      for (const p of s.pontos) {
        periodosSet.add(p.periodo);
        mp.set(p.periodo, modoGrafico === 'base100' ? p.indiceBase100Periodo : p.variacao12m);
      }
      mapas.set(s.sigla, mp);
    }
    return [...periodosSet].sort().map((per) => {
      const row: LinhaGrafico = { periodo: per };
      for (const s of seriesVisiveis) {
        row[s.sigla] = mapas.get(s.sigla)?.get(per) ?? null;
      }
      return row;
    });
  }, [seriesVisiveis, modoGrafico]);

  const resumoPorSigla = useMemo(() => {
    const mp = new Map<SiglaIndice, NonNullable<ResumoIndicesResponse['indices']>[number]>();
    for (const item of resumo?.indices ?? []) mp.set(item.sigla, item);
    return mp;
  }, [resumo]);

  const seriePorSigla = useMemo(() => {
    const mp = new Map<SiglaIndice, NonNullable<SerieIndicesResponse['series']>[number]>();
    for (const s of serie?.series ?? []) mp.set(s.sigla, s);
    return mp;
  }, [serie]);

  return (
    <div className="space-y-4">
      {/* 4 Cards KPI */}
      <div className="ind-kpis-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(resumo?.indices ?? []).map((ind) => {
          const cor = getCorIndice(ind.sigla, isDark);
          const tend = infoTendencia(ind.tendencia);
          return (
            <div
              key={ind.sigla}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm flex flex-col gap-1.5"
              style={{ borderTopWidth: 3, borderTopColor: cor }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ background: cor }}
                  />
                  <span className="text-sm font-extrabold text-[var(--text-primary)]">{ind.sigla}</span>
                  <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
                    {ind.fonte.replace('BCB/', '')}
                  </span>
                </div>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border whitespace-nowrap"
                  style={{
                    background: tend.bg,
                    color: tend.fg,
                    borderColor: tend.border,
                  }}
                >
                  <span>{tend.seta}</span>
                  <span>{tend.label}</span>
                </span>
              </div>

              <div className="mt-1">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Acumulado 12 meses
                </div>
                <div className="text-2xl font-extrabold font-mono text-[var(--text-primary)] mt-0.5">
                  {fmtPct(ind.variacao12m, true)}
                </div>
              </div>

              <div className="pt-2 mt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span>
                  Mês ({fmtPeriodoCurto(ind.ultimoPeriodo)}):{' '}
                  <strong className="font-mono text-[var(--text-secondary)]">
                    {fmtPct(ind.variacaoMensal, true)}
                  </strong>
                </span>
                <span>
                  Ano:{' '}
                  <strong className="font-mono text-[var(--text-secondary)]">
                    {fmtPct(ind.variacaoYtd, true)}
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Gráfico Principal */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {modoGrafico === 'base100'
                ? 'Evolução Acumulada Comparativa (Base 100)'
                : 'Inflação Acumulada em 12 Meses (%)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {modoGrafico === 'base100'
                ? 'Todos os índices iniciam em 100 no primeiro mês do período selecionado.'
                : 'Variação móvel acumulada nos últimos 12 meses consecutivos.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {/* Alternador de modo */}
            <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeModoGrafico('base100')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  modoGrafico === 'base100'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                Base 100 (Acumulado)
              </button>
              <button
                type="button"
                onClick={() => onChangeModoGrafico('12m')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  modoGrafico === '12m'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                Acumulado 12M (%)
              </button>
            </div>

            {/* Atalhos de período */}
            <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              {ATALHOS_PERIODO.map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onChangePeriodo(op.id)}
                  className={[
                    'px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap',
                    periodo === op.id
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pílulas de séries */}
        <div className="flex flex-wrap items-center gap-2 mb-3 no-print">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mr-1">
            Exibir:
          </span>
          {ORDEM_SIGLAS.map((sigla) => {
            const ativo = siglasVisiveis.includes(sigla);
            const cor = getCorIndice(sigla, isDark);
            return (
              <button
                key={sigla}
                type="button"
                onClick={() => onToggleSigla(sigla)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-colors',
                  ativo
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)] shadow-sm'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-faint)] border-[var(--border-color)] opacity-65',
                ].join(' ')}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ background: ativo ? cor : 'var(--text-faint)' }}
                />
                {sigla}
              </button>
            );
          })}
        </div>

        {carregando && !serie ? (
          <div className="h-[320px] flex items-center justify-center text-sm text-[var(--text-muted)]">
            Carregando série histórica dos índices…
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-[320px] flex items-center justify-center text-sm text-[var(--text-muted)]">
            Nenhum dado disponível para o período selecionado.
          </div>
        ) : (
          <div style={{ width: '100%', height: 340 }}>
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis
                  dataKey="periodo"
                  tickFormatter={(v: string) => fmtPeriodoEixo(v)}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  minTickGap={28}
                />
                <YAxis
                  tickFormatter={(v: number) =>
                    modoGrafico === 'base100' ? String(Math.round(v)) : `${v.toFixed(1)}%`
                  }
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  width={56}
                  domain={['auto', 'auto']}
                />
                <ReferenceLine
                  y={modoGrafico === 'base100' ? 100 : 0}
                  stroke={ct.refLine}
                  strokeDasharray="4 4"
                />
                <Tooltip content={<TooltipPanorama modoGrafico={modoGrafico} />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                {seriesVisiveis.map((s) => (
                  <Line
                    key={s.sigla}
                    type="monotone"
                    dataKey={s.sigla}
                    name={s.sigla}
                    stroke={getCorIndice(s.sigla, isDark)}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                    isAnimationActive={!isPrinting}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Tabela Resumo Comparativa */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Resumo Comparativo dos Índices Oficiais (BCB SGS)
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Índice</th>
                <th className="px-4 py-2.5 text-left font-semibold">Fonte</th>
                <th className="px-4 py-2.5 text-center font-semibold">SGS</th>
                <th className="px-4 py-2.5 text-left font-semibold">Período Coberto</th>
                <th className="px-4 py-2.5 text-right font-semibold">Últ. Mês</th>
                <th className="px-4 py-2.5 text-right font-semibold">Acum. Ano</th>
                <th className="px-4 py-2.5 text-right font-semibold">Últ. 12M</th>
                <th className="px-4 py-2.5 text-right font-semibold">Acum. Período</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {ORDEM_SIGLAS.map((sigla) => {
                const k = resumoPorSigla.get(sigla);
                const s = seriePorSigla.get(sigla);
                if (!k) return null;
                const cor = getCorIndice(sigla, isDark);
                return (
                  <tr key={sigla} className="hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-2.5 font-bold text-[var(--text-primary)] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ background: cor }}
                        />
                        {k.sigla}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-muted)]">{k.fonte}</td>
                    <td className="px-4 py-2.5 text-center font-mono text-xs text-[var(--text-secondary)]">
                      {k.serieCodigo}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {s?.resumo.primeiroPeriodo && s?.resumo.ultimoPeriodo
                        ? `${fmtPeriodoCurto(s.resumo.primeiroPeriodo)} – ${fmtPeriodoCurto(s.resumo.ultimoPeriodo)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                      {fmtPct(k.variacaoMensal, true)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                      {fmtPct(k.variacaoYtd, true)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-[var(--text-primary)]">
                      {fmtPct(k.variacao12m, true)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-[var(--text-brand-strong)]">
                      {fmtPct(s?.resumo.acumuladoPeriodoPct, true)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
