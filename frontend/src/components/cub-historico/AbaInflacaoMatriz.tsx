// frontend/src/components/cub-historico/AbaInflacaoMatriz.tsx
// Aba 2 — Inflação Anual (Barras) & Tabela Matriz Mês × Ano (Heatmap)

import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import type { SerieCubHistoricoResponse, VariacaoAnualCub } from '../../types/cubHistorico';
import { useTheme } from '../../lib/theme';
import {
  MESES_CURTOS,
  estiloHeatmapPct,
  estiloHeatmapValor,
  fmtBRL,
  fmtNum,
  fmtPct,
  getChartTheme,
  type RechartsTooltipProps,
} from './cubHistoricoUtils';

interface AbaInflacaoMatrizProps {
  dados: SerieCubHistoricoResponse | undefined;
  carregando: boolean;
}

function TooltipInflacao({ active, payload }: RechartsTooltipProps<VariacaoAnualCub>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-[var(--text-primary)] mb-1">
        {item.ano} {item.parcial ? `(até ${MESES_CURTOS[item.mesFinal - 1]})` : ''}
      </div>
      <div className="space-y-0.5 text-[var(--text-secondary)]">
        <div>Variação: <strong className="font-mono text-[var(--text-primary)]">{fmtPct(item.variacaoPct, true)}</strong></div>
        <div>Valor final: <strong className="font-mono text-[var(--text-primary)]">{fmtBRL(item.valorFinal)}</strong></div>
      </div>
    </div>
  );
}

export default function AbaInflacaoMatriz({ dados, carregando }: AbaInflacaoMatrizProps) {
  const { isDark, isPrinting } = useTheme();
  const ct = getChartTheme(isDark);
  const [modoMatriz, setModoMatriz] = useState<'pct' | 'valor'>('pct');

  const { minVal, maxVal, anoPico } = useMemo(() => {
    if (!dados) return { minVal: 0, maxVal: 0, anoPico: null as number | null };
    let min = Infinity;
    let max = -Infinity;
    for (const linha of dados.matrizMesAno) {
      for (let m = 1; m <= 12; m++) {
        const c = linha.meses[m];
        if (c && c.valor > 0) {
          if (c.valor < min) min = c.valor;
          if (c.valor > max) max = c.valor;
        }
      }
    }
    let pico: number | null = null;
    let picoVal = -Infinity;
    for (const v of dados.variacaoAnual) {
      if (v.variacaoPct !== null && v.variacaoPct > picoVal) {
        picoVal = v.variacaoPct;
        pico = v.ano;
      }
    }
    return {
      minVal: Number.isFinite(min) ? min : 0,
      maxVal: Number.isFinite(max) ? max : 0,
      anoPico: pico,
    };
  }, [dados]);

  if (carregando && !dados) {
    return (
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
        Carregando inflação anual e matriz mês × ano…
      </div>
    );
  }

  if (!dados || dados.variacaoAnual.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
        Nenhum dado disponível para montar a matriz de inflação neste período.
      </div>
    );
  }

  const seriePrincipal = dados.series[0];

  return (
    <div className="space-y-4">
      {/* Gráfico de barras: Variação % anual acumulada */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Variação Acumulada por Ano (%) — {seriePrincipal?.label ?? ''}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Calculado entre dezembro do ano anterior e dezembro do ano (ou último mês disponível nos anos parciais).
            </p>
          </div>
          {anoPico && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber-bg)] border border-[var(--amber-border)] px-3 py-1 text-xs font-semibold text-[var(--amber-text)]">
              Pico histórico: {anoPico}
            </span>
          )}
        </div>

        <div style={{ width: '100%', height: 270 }}>
          <ResponsiveContainer>
            <BarChart data={dados.variacaoAnual} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
              <XAxis dataKey="ano" tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} />
              <YAxis tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} width={48} />
              <ReferenceLine y={0} stroke={ct.refLine} />
              <Tooltip content={<TooltipInflacao />} cursor={{ fill: ct.cursorFill }} />
              <Bar dataKey="variacaoPct" name="Variação anual (%)" radius={[4, 4, 0, 0]} isAnimationActive={!isPrinting}>
                {dados.variacaoAnual.map((item) => {
                  const val = item.variacaoPct ?? 0;
                  let cor = isDark ? '#0598b8' : '#0588A6';
                  if (val < 0) cor = '#16a34a';
                  else if (item.ano === anoPico) cor = isDark ? '#f59e0b' : '#d97706';
                  else if (item.parcial) cor = '#6cc4d6';
                  return <Cell key={item.ano} fill={cor} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabela Matriz Mês × Ano (Heatmap) */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-subtle)]">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Tabela Matriz Mês × Ano (Heatmap)</h3>
            <p className="text-xs text-[var(--text-muted)]">
              {modoMatriz === 'pct'
                ? 'Variação percentual em relação ao mês imediatamente anterior.'
                : 'Valor nominal do CUB em R$/m² publicado em cada mês.'}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs no-print">
            <button
              type="button"
              onClick={() => setModoMatriz('pct')}
              className={[
                'px-3 py-1 rounded-md font-semibold transition-colors',
                modoMatriz === 'pct' ? 'bg-brand-600 text-white shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              Variação Mensal (%)
            </button>
            <button
              type="button"
              onClick={() => setModoMatriz('valor')}
              className={[
                'px-3 py-1 rounded-md font-semibold transition-colors',
                modoMatriz === 'valor' ? 'bg-brand-600 text-white shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              Valor (R$/m²)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto hcub-matriz-wrap">
          <table className="w-full text-[11px] border-collapse hcub-matriz-table">
            <colgroup>
              <col style={{ width: '5.5%' }} />
              {MESES_CURTOS.map((m) => (
                <col key={`col-${m}`} style={{ width: '6.2%' }} />
              ))}
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '10.6%' }} />
            </colgroup>
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] uppercase">
              <tr>
                <th className="px-2.5 py-2 text-left font-bold border-b border-[var(--border-color)] sticky left-0 bg-[var(--bg-subtle)]">Ano</th>
                {MESES_CURTOS.map((m) => (
                  <th key={m} className="px-1.5 py-2 text-center font-semibold border-b border-[var(--border-color)]">{m}</th>
                ))}
                <th className="px-2.5 py-2 text-right font-bold border-b border-[var(--border-color)] bg-[var(--bg-elevated)]">Acum. Ano</th>
                <th className="px-2.5 py-2 text-right font-bold border-b border-[var(--border-color)] bg-[var(--bg-elevated)]">Dez (R$/m²)</th>
              </tr>
            </thead>
            <tbody>
              {[...dados.matrizMesAno].reverse().map((linha) => (
                <tr key={linha.ano} className="border-b border-[var(--border-subtle)]">
                  <td className="px-2.5 py-1.5 font-bold text-[var(--text-primary)] sticky left-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]">
                    {linha.ano}
                    {linha.parcial && <span className="ml-1 text-[9px] text-[var(--text-muted)] font-normal">*</span>}
                  </td>
                  {MESES_CURTOS.map((_, idx) => {
                    const cel = linha.meses[idx + 1];
                    const st = modoMatriz === 'pct'
                      ? estiloHeatmapPct(cel?.varMensalPct, isDark)
                      : estiloHeatmapValor(cel?.valor, minVal, maxVal, isDark);
                    return (
                      <td
                        key={idx}
                        className="px-1 py-1.5 text-center font-mono border-r border-[var(--bg-surface)]"
                        style={{ backgroundColor: st.bg, color: st.fg }}
                        title={cel ? `${MESES_CURTOS[idx]}/${linha.ano}: ${fmtBRL(cel.valor)} (${fmtPct(cel.varMensalPct, true)})` : 'Sem registro'}
                      >
                        {!cel
                          ? '—'
                          : modoMatriz === 'pct'
                            ? (cel.varMensalPct !== null ? `${cel.varMensalPct > 0 ? '+' : ''}${fmtNum(cel.varMensalPct, 2)}%` : '—')
                            : fmtNum(cel.valor, 0)}
                      </td>
                    );
                  })}
                  <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                    {fmtPct(linha.acumuladoAnoPct, true)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono font-semibold bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    {fmtBRL(linha.valorDezembro)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <span>* Ano parcial (sem dados até dezembro).</span>
          {modoMatriz === 'pct' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(22,163,74,0.35)' : '#dcfce7' }} /> Queda</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(5,136,166,0.28)' : '#e8f7fa' }} /> 0–0,4%</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(217,119,6,0.32)' : '#fef3c7' }} /> 0,8–1,5%</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(220,38,38,0.38)' : '#fecaca' }} /> &gt;2,5%</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
