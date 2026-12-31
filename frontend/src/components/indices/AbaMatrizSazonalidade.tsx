// frontend/src/components/indices/AbaMatrizSazonalidade.tsx
// Aba 3 — Matriz Mês × Ano (Heatmap) & Gráfico de Sazonalidade Mensal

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
import type {
  ItemSazonalidadeIndice,
  MatrizIndiceResponse,
  SiglaIndice,
} from '../../types/indicesEconomicos';
import { useTheme } from '../../lib/theme';
import {
  MESES_CURTOS,
  ORDEM_SIGLAS,
  estiloHeatmapPct,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  getChartTheme,
  getCorIndice,
  type RechartsTooltipProps,
} from './indicesUtils';

interface AbaMatrizSazonalidadeProps {
  sigla: SiglaIndice;
  onChangeSigla: (s: SiglaIndice) => void;
  anoInicio: number | undefined;
  anoFim: number | undefined;
  onChangeAnoInicio: (ano: number | undefined) => void;
  onChangeAnoFim: (ano: number | undefined) => void;
  anosDisponiveis: number[];
  dados: MatrizIndiceResponse | undefined;
  carregando: boolean;
}

function TooltipSazonalidade({ active, payload }: RechartsTooltipProps<ItemSazonalidadeIndice>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 shadow-lg text-xs space-y-0.5">
      <div className="font-bold text-[var(--text-primary)] mb-1">
        {item.mesLabel} ({item.qtdAnos} {item.qtdAnos === 1 ? 'ano' : 'anos'})
      </div>
      <div className="text-[var(--text-secondary)]">
        Média: <strong className="font-mono text-[var(--text-primary)]">{fmtPct(item.mediaMensalPct, true)}</strong>
      </div>
      <div className="text-[var(--text-secondary)]">
        Mediana: <strong className="font-mono text-[var(--text-primary)]">{fmtPct(item.medianaMensalPct, true)}</strong>
      </div>
      <div className="text-[var(--text-secondary)]">
        Mín / Máx:{' '}
        <strong className="font-mono text-[var(--text-primary)]">
          {fmtPct(item.minMensalPct, true)} / {fmtPct(item.maxMensalPct, true)}
        </strong>
      </div>
    </div>
  );
}

export default function AbaMatrizSazonalidade({
  sigla,
  onChangeSigla,
  anoInicio,
  anoFim,
  onChangeAnoInicio,
  onChangeAnoFim,
  anosDisponiveis,
  dados,
  carregando,
}: AbaMatrizSazonalidadeProps) {
  const { isDark, isPrinting } = useTheme();
  const ct = getChartTheme(isDark);
  const corIndice = getCorIndice(sigla, isDark);
  const est = dados?.estatisticas;
  const mesMaisAlto = est?.mesMaisInflacionario?.mes ?? null;

  return (
    <div className="space-y-4">
      {/* Seletor de Índice e Intervalo */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {ORDEM_SIGLAS.map((s) => {
            const ativo = s === sigla;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onChangeSigla(s)}
                className={[
                  'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors',
                  ativo
                    ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: ativo ? '#ffffff' : getCorIndice(s, isDark) }}
                />
                {s}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-[var(--text-muted)]">Anos:</span>
          <select
            value={anoInicio ?? ''}
            onChange={(e) => onChangeAnoInicio(e.target.value ? Number(e.target.value) : undefined)}
            className="rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-mono text-[var(--input-text)]"
          >
            <option value="">Todos</option>
            {anosDisponiveis.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <span className="text-[var(--text-muted)]">até</span>
          <select
            value={anoFim ?? ''}
            onChange={(e) => onChangeAnoFim(e.target.value ? Number(e.target.value) : undefined)}
            className="rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-mono text-[var(--input-text)]"
          >
            <option value="">Atual</option>
            {anosDisponiveis.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Cards Estatísticos */}
      <div className="ind-kpis-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Média Mensal ({sigla})
          </div>
          <div className="text-2xl font-extrabold font-mono text-[var(--text-brand-strong)] mt-1">
            {fmtPct(est?.mediaMensalPct, true)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            Média anual:{' '}
            <strong className="font-mono text-[var(--text-secondary)]">
              {fmtPct(est?.mediaAnualPct, true)}
            </strong>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Acumulado no Período
          </div>
          <div className="text-2xl font-extrabold font-mono text-[var(--text-primary)] mt-1">
            {fmtPct(est?.acumuladoPeriodoPct, true)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            {dados?.totalMeses ?? 0} meses na base local
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Recordes Mensais
          </div>
          <div className="text-2xl font-extrabold font-mono text-[var(--amber-text)] mt-1">
            {fmtPct(est?.recordeAltaMensal?.variacaoPct, true)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            Alta: {fmtPeriodoCurto(est?.recordeAltaMensal?.periodo)}
            {est?.recordeBaixaMensal
              ? ` · Baixa: ${fmtPct(est.recordeBaixaMensal.variacaoPct, true)} (${fmtPeriodoCurto(est.recordeBaixaMensal.periodo)})`
              : ''}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Sazonalidade Histórica
          </div>
          <div className="text-2xl font-extrabold font-mono text-[var(--text-primary)] mt-1">
            {est?.mesMaisInflacionario
              ? `${est.mesMaisInflacionario.mesLabel} (${fmtPct(est.mesMaisInflacionario.mediaMensalPct, true)})`
              : '—'}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            Menor média:{' '}
            <strong className="font-mono text-[var(--green-text)]">
              {est?.mesMenosInflacionario
                ? `${est.mesMenosInflacionario.mesLabel} (${fmtPct(est.mesMenosInflacionario.mediaMensalPct, true)})`
                : '—'}
            </strong>
          </div>
        </div>
      </div>

      {carregando && !dados ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Carregando matriz mês × ano e sazonalidade…
        </div>
      ) : !dados || dados.matrizMesAno.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Nenhum dado disponível para {sigla} neste intervalo.
        </div>
      ) : (
        <>
          {/* Tabela Calorimétrica Mês × Ano */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Matriz Calorimétrica Mês × Ano — {dados.nome}
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Variação percentual mensal (%) e acumulado composto em cada ano. Fonte: {dados.fonte} (SGS {dados.serieCodigo}).
                </p>
              </div>
            </div>

            <div className="overflow-x-auto ind-matriz-wrap">
              <table className="w-full text-[11px] border-collapse ind-matriz-table">
                <colgroup>
                  <col style={{ width: '6%' }} />
                  {MESES_CURTOS.map((m) => (
                    <col key={`col-${m}`} style={{ width: '7%' }} />
                  ))}
                  <col style={{ width: '10%' }} />
                </colgroup>
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] uppercase">
                  <tr>
                    <th className="px-2.5 py-2 text-left font-bold border-b border-[var(--border-color)] sticky left-0 bg-[var(--bg-subtle)]">
                      Ano
                    </th>
                    {MESES_CURTOS.map((m) => (
                      <th key={m} className="px-1.5 py-2 text-center font-semibold border-b border-[var(--border-color)]">
                        {m}
                      </th>
                    ))}
                    <th className="px-2.5 py-2 text-right font-bold border-b border-[var(--border-color)] bg-[var(--bg-elevated)]">
                      Acum. Ano
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...dados.matrizMesAno].reverse().map((linha) => (
                    <tr key={linha.ano} className="border-b border-[var(--border-subtle)]">
                      <td className="px-2.5 py-1.5 font-bold text-[var(--text-primary)] sticky left-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]">
                        {linha.ano}
                        {linha.parcial && (
                          <span className="ml-0.5 text-[9px] text-[var(--text-muted)] font-normal">*</span>
                        )}
                      </td>
                      {MESES_CURTOS.map((mLabel, idx) => {
                        const cel = linha.meses[idx + 1];
                        const st = estiloHeatmapPct(cel?.variacaoMensal, isDark);
                        return (
                          <td
                            key={mLabel}
                            className="px-1 py-1.5 text-center font-mono border-r border-[var(--bg-surface)]"
                            style={{ backgroundColor: st.bg, color: st.fg }}
                            title={
                              cel
                                ? `${mLabel}/${linha.ano}: ${fmtPct(cel.variacaoMensal, true)} (Nº Índice: ${fmtNum(cel.numeroIndice, 4)})`
                                : 'Sem registro'
                            }
                          >
                            {!cel
                              ? '—'
                              : `${cel.variacaoMensal > 0 ? '+' : ''}${fmtNum(cel.variacaoMensal, 2)}%`}
                          </td>
                        );
                      })}
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                        {fmtPct(linha.acumuladoAnoPct, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span>* Ano parcial (menos de 12 meses publicados).</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(22,163,74,0.35)' : '#dcfce7' }} />
                  Queda
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(5,136,166,0.28)' : '#e8f7fa' }} />
                  0–0,4%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(217,119,6,0.32)' : '#fef3c7' }} />
                  0,8–1,5%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded" style={{ background: isDark ? 'rgba(220,38,38,0.38)' : '#fecaca' }} />
                  &gt;2,5%
                </span>
              </div>
            </div>
          </div>

          {/* Gráfico de Sazonalidade */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Sazonalidade Histórica — Média Mensal de {sigla} (%)
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Comportamento médio de cada mês do ano no período selecionado. Meses em âmbar representam o pico sazonal.
                </p>
              </div>
            </div>

            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={dados.sazonalidade} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="mesLabel" tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} />
                  <YAxis
                    tickFormatter={(v: number) => `${v.toFixed(2)}%`}
                    tick={{ fontSize: 11, fill: ct.axis }}
                    stroke={ct.axisLine}
                    width={54}
                  />
                  <ReferenceLine y={0} stroke={ct.refLine} />
                  <Tooltip content={<TooltipSazonalidade />} cursor={{ fill: ct.cursorFill }} />
                  <Bar
                    dataKey="mediaMensalPct"
                    name="Média mensal (%)"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!isPrinting}
                  >
                    {dados.sazonalidade.map((item) => {
                      const val = item.mediaMensalPct ?? 0;
                      let cor = corIndice;
                      if (val < 0) cor = '#16a34a';
                      else if (item.mes === mesMaisAlto) cor = isDark ? '#f59e0b' : '#d97706';
                      return <Cell key={item.mes} fill={cor} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
