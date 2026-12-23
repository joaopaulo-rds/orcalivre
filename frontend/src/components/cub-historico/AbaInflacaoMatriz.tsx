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
import {
  MESES_CURTOS,
  estiloHeatmapPct,
  estiloHeatmapValor,
  fmtBRL,
  fmtNum,
  fmtPct,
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
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-900 mb-1">
        {item.ano} {item.parcial ? `(até ${MESES_CURTOS[item.mesFinal - 1]})` : ''}
      </div>
      <div className="space-y-0.5 text-slate-600">
        <div>Variação: <strong className="font-mono text-slate-900">{fmtPct(item.variacaoPct, true)}</strong></div>
        <div>Valor final: <strong className="font-mono text-slate-900">{fmtBRL(item.valorFinal)}</strong></div>
      </div>
    </div>
  );
}

export default function AbaInflacaoMatriz({ dados, carregando }: AbaInflacaoMatrizProps) {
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
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Carregando inflação anual e matriz mês × ano…
      </div>
    );
  }

  if (!dados || dados.variacaoAnual.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Nenhum dado disponível para montar a matriz de inflação neste período.
      </div>
    );
  }

  const seriePrincipal = dados.series[0];

  return (
    <div className="space-y-4">
      {/* Gráfico de barras: Variação % anual acumulada */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Variação Acumulada por Ano (%) — {seriePrincipal?.label ?? ''}
            </h3>
            <p className="text-xs text-slate-500">
              Calculado entre dezembro do ano anterior e dezembro do ano (ou último mês disponível nos anos parciais).
            </p>
          </div>
          {anoPico && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
              Pico histórico: {anoPico}
            </span>
          )}
        </div>

        <div style={{ width: '100%', height: 270 }}>
          <ResponsiveContainer>
            <BarChart data={dados.variacaoAnual} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="ano" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: '#64748b' }} width={48} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Tooltip content={<TooltipInflacao />} />
              <Bar dataKey="variacaoPct" name="Variação anual (%)" radius={[4, 4, 0, 0]}>
                {dados.variacaoAnual.map((item) => {
                  const val = item.variacaoPct ?? 0;
                  let cor = '#0588A6';
                  if (val < 0) cor = '#16a34a';
                  else if (item.ano === anoPico) cor = '#d97706';
                  else if (item.parcial) cor = '#6cc4d6';
                  return <Cell key={item.ano} fill={cor} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabela Matriz Mês × Ano (Heatmap) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Tabela Matriz Mês × Ano (Heatmap)</h3>
            <p className="text-xs text-slate-500">
              {modoMatriz === 'pct'
                ? 'Variação percentual em relação ao mês imediatamente anterior.'
                : 'Valor nominal do CUB em R$/m² publicado em cada mês.'}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs no-print">
            <button
              type="button"
              onClick={() => setModoMatriz('pct')}
              className={[
                'px-3 py-1 rounded-md font-semibold transition-colors',
                modoMatriz === 'pct' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              Variação Mensal (%)
            </button>
            <button
              type="button"
              onClick={() => setModoMatriz('valor')}
              className={[
                'px-3 py-1 rounded-md font-semibold transition-colors',
                modoMatriz === 'valor' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              Valor (R$/m²)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead className="bg-slate-50 text-slate-600 uppercase">
              <tr>
                <th className="px-2.5 py-2 text-left font-bold border-b border-slate-200 sticky left-0 bg-slate-50">Ano</th>
                {MESES_CURTOS.map((m) => (
                  <th key={m} className="px-1.5 py-2 text-center font-semibold border-b border-slate-200 min-w-[54px]">{m}</th>
                ))}
                <th className="px-2.5 py-2 text-right font-bold border-b border-slate-200 bg-slate-100">Acum. Ano</th>
                <th className="px-2.5 py-2 text-right font-bold border-b border-slate-200 bg-slate-100">Dez (R$/m²)</th>
              </tr>
            </thead>
            <tbody>
              {[...dados.matrizMesAno].reverse().map((linha) => (
                <tr key={linha.ano} className="border-b border-slate-100">
                  <td className="px-2.5 py-1.5 font-bold text-slate-900 sticky left-0 bg-white border-r border-slate-100">
                    {linha.ano}
                    {linha.parcial && <span className="ml-1 text-[9px] text-slate-400 font-normal">*</span>}
                  </td>
                  {MESES_CURTOS.map((_, idx) => {
                    const cel = linha.meses[idx + 1];
                    const st = modoMatriz === 'pct'
                      ? estiloHeatmapPct(cel?.varMensalPct)
                      : estiloHeatmapValor(cel?.valor, minVal, maxVal);
                    return (
                      <td
                        key={idx}
                        className="px-1 py-1.5 text-center font-mono border-r border-white"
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
                  <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-slate-50 text-slate-900">
                    {fmtPct(linha.acumuladoAnoPct, true)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono font-semibold bg-slate-50 text-slate-800">
                    {fmtBRL(linha.valorDezembro)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>* Ano parcial (sem dados até dezembro).</span>
          {modoMatriz === 'pct' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: '#dcfce7' }} /> Queda</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: '#e8f7fa' }} /> 0–0,4%</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: '#fef3c7' }} /> 0,8–1,5%</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: '#fecaca' }} /> &gt;2,5%</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
