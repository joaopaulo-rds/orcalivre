// frontend/src/components/indices/AbaComparativoCub.tsx
// Aba 2 — Comparativo com o CUB Estadual (Sobreposição CUB vs INCC-M, INCC-DI, IPCA, IGP-M + Spreads)

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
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
import type { EstadoFiltroCub, ProjetoFiltroCub } from '../../types/cubHistorico';
import type {
  PeriodoAtalhoIndice,
  SerieIndicesResponse,
  SiglaIndice,
} from '../../types/indicesEconomicos';
import { useTheme } from '../../lib/theme';
import {
  ATALHOS_PERIODO,
  NOMES_UFS,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  fmtPp,
  getChartTheme,
  getCorIndice,
  type RechartsTooltipProps,
} from './indicesUtils';

interface AbaComparativoCubProps {
  estadosDisponiveis: EstadoFiltroCub[];
  projetosDisponiveis: ProjetoFiltroCub[];
  cubEstado: string;
  onChangeCubEstado: (uf: string) => void;
  cubProjeto: string;
  onChangeCubProjeto: (proj: string) => void;
  cubDesonerado: boolean;
  onChangeCubDesonerado: (d: boolean) => void;
  periodo: PeriodoAtalhoIndice;
  onChangePeriodo: (p: PeriodoAtalhoIndice) => void;
  modoGrafico: 'base100' | '12m';
  onChangeModoGrafico: (m: 'base100' | '12m') => void;
  serie: SerieIndicesResponse | undefined;
  carregando: boolean;
}

type LinhaGrafico = Record<string, string | number | null>;

function TooltipComparativo({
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

const ESTADOS_FALLBACK: Array<{ uf: string; nome: string }> = [
  { uf: 'GO', nome: 'Goiás' },
  { uf: 'SP', nome: 'São Paulo' },
  { uf: 'MG', nome: 'Minas Gerais' },
  { uf: 'RJ', nome: 'Rio de Janeiro' },
  { uf: 'BR', nome: 'Média Brasil' },
];

const PROJETOS_FALLBACK: Array<{ codigo: string; nome: string }> = [
  { codigo: 'R1-N', nome: 'Residência Unifamiliar Normal' },
];

export default function AbaComparativoCub({
  estadosDisponiveis,
  projetosDisponiveis,
  cubEstado,
  onChangeCubEstado,
  cubProjeto,
  onChangeCubProjeto,
  cubDesonerado,
  onChangeCubDesonerado,
  periodo,
  onChangePeriodo,
  modoGrafico,
  onChangeModoGrafico,
  serie,
  carregando,
}: AbaComparativoCubProps) {
  const navigate = useNavigate();
  const { isDark, isPrinting } = useTheme();
  const ct = getChartTheme(isDark);

  const listaEstados = estadosDisponiveis.length > 0 ? estadosDisponiveis : ESTADOS_FALLBACK;
  const listaProjetos = projetosDisponiveis.length > 0 ? projetosDisponiveis : PROJETOS_FALLBACK;
  const temCub = Boolean(serie?.cub && serie.cub.pontos.length > 0);
  const nomeCub = `CUB ${cubEstado} · ${cubProjeto}`;
  const corCub = getCorIndice('CUB', isDark);

  // No modo Base 100, normaliza todos na interseção inicial quando houver CUB
  const chartData = useMemo<LinhaGrafico[]>(() => {
    if (!serie) return [];
    const periodosSet = new Set<string>();
    const cubMap = new Map<string, { b100: number; v12m: number | null; val: number }>();
    for (const p of serie.cub?.pontos ?? []) {
      periodosSet.add(p.periodo);
      cubMap.set(p.periodo, { b100: p.indiceBase100Periodo, v12m: p.var12mPct, val: p.cubTotal });
    }
    const indMaps = new Map<SiglaIndice, Map<string, { b100: number; v12m: number | null; raw: number }>>();
    for (const s of serie.series) {
      const mp = new Map<string, { b100: number; v12m: number | null; raw: number }>();
      for (const p of s.pontos) {
        periodosSet.add(p.periodo);
        mp.set(p.periodo, { b100: p.indiceBase100Periodo, v12m: p.variacao12m, raw: p.numeroIndice });
      }
      indMaps.set(s.sigla, mp);
    }

    const periodos = [...periodosSet].sort();
    // Determina primeiro período comum para rebasing limpo em Base 100
    let periodoBaseComum: string | null = null;
    if (temCub && modoGrafico === 'base100') {
      for (const per of periodos) {
        if (cubMap.has(per) && serie.series.some((s) => indMaps.get(s.sigla)?.has(per))) {
          periodoBaseComum = per;
          break;
        }
      }
    }
    const cubBaseVal = periodoBaseComum ? cubMap.get(periodoBaseComum)?.val ?? null : null;
    const indBaseRaw = new Map<SiglaIndice, number>();
    if (periodoBaseComum) {
      for (const s of serie.series) {
        const pt = indMaps.get(s.sigla)?.get(periodoBaseComum);
        if (pt && pt.raw > 0) indBaseRaw.set(s.sigla, pt.raw);
      }
    }

    return periodos.map((per) => {
      const row: LinhaGrafico = { periodo: per };
      if (temCub) {
        const c = cubMap.get(per);
        if (c) {
          row.CUB =
            modoGrafico === 'base100'
              ? cubBaseVal && cubBaseVal > 0
                ? Number(((c.val / cubBaseVal) * 100).toFixed(2))
                : c.b100
              : c.v12m;
        } else {
          row.CUB = null;
        }
      }
      for (const s of serie.series) {
        const pt = indMaps.get(s.sigla)?.get(per);
        if (!pt) {
          row[s.sigla] = null;
        } else if (modoGrafico === 'base100') {
          const base = indBaseRaw.get(s.sigla);
          row[s.sigla] = base && base > 0 ? Number(((pt.raw / base) * 100).toFixed(2)) : pt.b100;
        } else {
          row[s.sigla] = pt.v12m;
        }
      }
      return row;
    });
  }, [serie, temCub, modoGrafico]);

  return (
    <div className="space-y-4">
      {/* Barra de Filtros */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm no-print">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Estado (CUB)
            </label>
            <select
              value={cubEstado}
              onChange={(e) => onChangeCubEstado(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--input-text)] focus:border-brand-600 focus:outline-none"
            >
              {listaEstados.map((uf) => (
                <option key={uf.uf} value={uf.uf}>
                  {uf.uf} — {uf.nome || NOMES_UFS[uf.uf] || uf.uf}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Projeto-Padrão ABNT
            </label>
            <select
              value={cubProjeto}
              onChange={(e) => onChangeCubProjeto(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--input-text)] focus:border-brand-600 focus:outline-none"
            >
              {listaProjetos.map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.codigo} — {p.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Modalidade CUB
            </label>
            <div className="inline-flex w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeCubDesonerado(false)}
                className={[
                  'flex-1 py-1.5 rounded-md font-semibold transition-colors',
                  !cubDesonerado
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                Sem Deson.
              </button>
              <button
                type="button"
                onClick={() => onChangeCubDesonerado(true)}
                className={[
                  'flex-1 py-1.5 rounded-md font-semibold transition-colors',
                  cubDesonerado
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                Com Deson.
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Período
            </label>
            <div className="inline-flex w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              {ATALHOS_PERIODO.map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onChangePeriodo(op.id)}
                  className={[
                    'flex-1 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap',
                    periodo === op.id
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {op.id === 'DESDE_2008' ? '2008+' : op.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Aviso quando não houver dados CUB locais */}
      {!carregando && serie && !temCub && (
        <div className="rounded-xl border border-[var(--amber-border)] bg-[var(--amber-bg)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--amber-text)]">
          <span>
            <strong>Base CUB indisponível</strong> para{' '}
            <strong>
              {cubEstado} · {cubProjeto} ({cubDesonerado ? 'Com desoneração' : 'Sem desoneração'})
            </strong>{' '}
            neste período. As curvas dos 4 índices econômicos continuam exibidas abaixo.
          </span>
          <button
            type="button"
            onClick={() => navigate('/cub-historico')}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-700 no-print"
          >
            Baixar / Ver Histórico CUB
          </button>
        </div>
      )}

      {/* 4 Cards de Spread */}
      {temCub && serie && serie.spreads.length > 0 && (
        <div className="ind-kpis-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {serie.spreads.map((sp) => {
            const acima = sp.spreadPp !== null && sp.spreadPp > 0;
            const abaixo = sp.spreadPp !== null && sp.spreadPp < 0;
            return (
              <div
                key={sp.sigla}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    CUB {cubEstado} vs {sp.sigla}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ background: getCorIndice(sp.sigla, isDark) }}
                  />
                </div>
                <div
                  className="text-2xl font-extrabold font-mono mt-1.5"
                  style={{
                    color: acima
                      ? 'var(--amber-text)'
                      : abaixo
                        ? 'var(--green-text)'
                        : 'var(--text-primary)',
                  }}
                >
                  {fmtPp(sp.spreadPp, true)}
                </div>
                <div className="text-[11px] font-semibold mt-0.5 text-[var(--text-secondary)]">
                  {sp.spreadPp === null
                    ? 'Sem interseção comum'
                    : acima
                      ? 'CUB acima da inflação'
                      : abaixo
                        ? 'CUB abaixo da inflação'
                        : 'Em linha com o índice'}
                </div>
                <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] space-y-0.5">
                  <div>
                    CUB: <strong className="font-mono text-[var(--text-secondary)]">{fmtPct(sp.cubAcumuladoPct, true)}</strong>
                    {' · '}
                    {sp.sigla}: <strong className="font-mono text-[var(--text-secondary)]">{fmtPct(sp.indiceAcumuladoPct, true)}</strong>
                  </div>
                  {sp.periodoInicio && sp.periodoFim && (
                    <div>
                      {fmtPeriodoCurto(sp.periodoInicio)} – {fmtPeriodoCurto(sp.periodoFim)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Gráfico de Sobreposição */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {nomeCub} × INCC-M, INCC-DI, IPCA e IGP-M
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {temCub && serie?.cub?.resumo
                ? `CUB atual: ${fmtBRL(serie.cub.resumo.valorAtual)}/m² (${fmtPeriodoCurto(serie.cub.resumo.ultimoPeriodo)}) · Comparação em ${modoGrafico === 'base100' ? 'Base 100 acumulada' : 'variação 12 meses (%)'}.`
                : `Comparação em ${modoGrafico === 'base100' ? 'Base 100 acumulada' : 'variação 12 meses (%)'}.`}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs no-print">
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
        </div>

        {carregando && !serie ? (
          <div className="h-[340px] flex items-center justify-center text-sm text-[var(--text-muted)]">
            Carregando comparativo CUB × Índices Econômicos…
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-[340px] flex items-center justify-center text-sm text-[var(--text-muted)]">
            Nenhum dado disponível para o comparativo neste período.
          </div>
        ) : (
          <div style={{ width: '100%', height: 350 }}>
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
                <Tooltip content={<TooltipComparativo modoGrafico={modoGrafico} />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                {temCub && (
                  <Line
                    type="monotone"
                    dataKey="CUB"
                    name={nomeCub}
                    stroke={corCub}
                    strokeWidth={3}
                    dot={false}
                    connectNulls
                    isAnimationActive={!isPrinting}
                  />
                )}
                {(serie?.series ?? []).map((s) => (
                  <Line
                    key={s.sigla}
                    type="monotone"
                    dataKey={s.sigla}
                    name={s.sigla}
                    stroke={getCorIndice(s.sigla, isDark)}
                    strokeWidth={2}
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
    </div>
  );
}
