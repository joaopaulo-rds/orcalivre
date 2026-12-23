// frontend/src/components/cub-historico/AbaEvolucaoCub.tsx
// Aba 1 — Evolução Histórica do CUB (Linhas/Área, Mensal/Média Anual/Dezembro, R$/m² ou Base 100)

import { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { GranularidadeCub, SerieCubHistoricoResponse } from '../../types/cubHistorico';
import { useTheme } from '../../lib/theme';
import {
  CORES_SERIES,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  getChartTheme,
  type RechartsTooltipProps,
} from './cubHistoricoUtils';

interface AbaEvolucaoCubProps {
  dados: SerieCubHistoricoResponse | undefined;
  carregando: boolean;
  granularidade: GranularidadeCub;
  onChangeGranularidade: (g: GranularidadeCub) => void;
  modoEscala: 'brl' | 'base100';
  onChangeModoEscala: (m: 'brl' | 'base100') => void;
}

type LinhaGrafico = Record<string, string | number | null>;

function TooltipEvolucao({ active, label, payload, modoEscala }: RechartsTooltipProps<LinhaGrafico> & { modoEscala: 'brl' | 'base100' }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-800 dark:text-slate-100 mb-1.5">{fmtPeriodoCurto(String(label ?? ''))}</div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = typeof entry.value === 'number' ? entry.value : Number(entry.value);
          return (
            <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: entry.color || '#0588A6' }} />
                {entry.name}
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {modoEscala === 'brl' ? fmtBRL(val) : `${fmtNum(val)} pts`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AbaEvolucaoCub({
  dados,
  carregando,
  granularidade,
  onChangeGranularidade,
  modoEscala,
  onChangeModoEscala,
}: AbaEvolucaoCubProps) {
  const { isDark } = useTheme();
  const ct = getChartTheme(isDark);
  const chartData = useMemo<LinhaGrafico[]>(() => {
    if (!dados || dados.series.length === 0) return [];
    const periodos = new Set<string>();
    const mapas = new Map<string, Map<string, number>>();
    for (const s of dados.series) {
      const mp = new Map<string, number>();
      for (const p of s.pontos) {
        periodos.add(p.periodo);
        mp.set(p.periodo, modoEscala === 'brl' ? p.cubTotal : p.indiceBase100);
      }
      mapas.set(s.key, mp);
    }
    return [...periodos].sort().map((per) => {
      const row: LinhaGrafico = { periodo: per };
      for (const s of dados.series) {
        row[s.key] = mapas.get(s.key)?.get(per) ?? null;
      }
      return row;
    });
  }, [dados, modoEscala]);

  if (carregando && !dados) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Carregando série histórica do CUB…
      </div>
    );
  }

  if (!dados || dados.series.length === 0 || chartData.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Nenhum dado CUB encontrado para os filtros selecionados.
      </div>
    );
  }

  const unicaSerie = dados.series.length === 1;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Evolução Histórica do CUB/m²</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {modoEscala === 'brl'
                ? 'Valores nominais em R$/m² conforme publicados pelos Sinduscons/CBIC.'
                : 'Índice Base 100 no primeiro período selecionado para comparar ritmo de crescimento.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
              {([
                { id: 'mensal', label: 'Mensal' },
                { id: 'anual', label: 'Média Anual' },
                { id: 'dezembro', label: 'Dezembro' },
              ] as const).map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onChangeGranularidade(op.id)}
                  className={[
                    'px-2.5 py-1 rounded-md font-semibold transition-colors',
                    granularidade === op.id
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                  ].join(' ')}
                >
                  {op.label}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeModoEscala('brl')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  modoEscala === 'brl' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                ].join(' ')}
              >
                R$/m²
              </button>
              <button
                type="button"
                onClick={() => onChangeModoEscala('base100')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  modoEscala === 'base100' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                ].join(' ')}
              >
                Base 100
              </button>
            </div>
          </div>
        </div>

        <div style={{ width: '100%', height: 340 }}>
          <ResponsiveContainer>
            {unicaSerie ? (
              <AreaChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
                <defs>
                  <linearGradient id="cubEvolGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0588A6" stopOpacity={isDark ? 0.38 : 0.28} />
                    <stop offset="95%" stopColor="#0588A6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis
                  dataKey="periodo"
                  tickFormatter={(v: string) => fmtPeriodoEixo(v)}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  minTickGap={28}
                />
                <YAxis
                  tickFormatter={(v: number) => (modoEscala === 'brl' ? `R$ ${Math.round(v)}` : String(Math.round(v)))}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  width={72}
                  domain={['auto', 'auto']}
                />
                <Tooltip content={<TooltipEvolucao modoEscala={modoEscala} />} />
                <Area
                  type="monotone"
                  dataKey={dados.series[0].key}
                  name={dados.series[0].label}
                  stroke="#0598b8"
                  strokeWidth={2.5}
                  fill="url(#cubEvolGrad)"
                  dot={false}
                  connectNulls
                />
              </AreaChart>
            ) : (
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis
                  dataKey="periodo"
                  tickFormatter={(v: string) => fmtPeriodoEixo(v)}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  minTickGap={28}
                />
                <YAxis
                  tickFormatter={(v: number) => (modoEscala === 'brl' ? `R$ ${Math.round(v)}` : String(Math.round(v)))}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  width={72}
                  domain={['auto', 'auto']}
                />
                <Tooltip content={<TooltipEvolucao modoEscala={modoEscala} />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                {dados.series.map((s, idx) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={CORES_SERIES[idx % CORES_SERIES.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabela resumo comparativa das séries */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Resumo Comparativo das Séries</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Série</th>
                <th className="px-4 py-2.5 text-left font-semibold">Modalidade</th>
                <th className="px-4 py-2.5 text-right font-semibold">Inicial (R$/m²)</th>
                <th className="px-4 py-2.5 text-right font-semibold">Atual (R$/m²)</th>
                <th className="px-4 py-2.5 text-right font-semibold">Var. Período</th>
                <th className="px-4 py-2.5 text-right font-semibold">Últimos 12m</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {dados.series.map((s, idx) => (
                <tr key={s.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ background: CORES_SERIES[idx % CORES_SERIES.length] }}
                      />
                      {s.label}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                    {s.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">{fmtBRL(s.resumo.valorInicial)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-slate-100">{fmtBRL(s.resumo.valorAtual)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-brand-700 dark:text-brand-300">
                    {fmtPct(s.resumo.variacaoPeriodoPct, true)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">
                    {fmtPct(s.resumo.variacao12mPct, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
