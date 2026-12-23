// frontend/src/components/cub-historico/AbaMaterialVsMaoObra.tsx
// Aba 3 — Relação Material × Mão de Obra (Gráficos Especiais, Detecção de Viradas e Ciclos)

import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import type { MaterialVsMaoObraResponse, PontoMaterialVsMaoObra } from '../../types/cubHistorico';
import { useTheme } from '../../lib/theme';
import {
  COR_MATERIAL,
  COR_MAO_OBRA,
  COR_DESP_ADM,
  COR_EQUIP,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  getChartTheme,
  type RechartsTooltipProps,
} from './cubHistoricoUtils';

interface AbaMaterialVsMaoObraProps {
  dados: MaterialVsMaoObraResponse | undefined;
  carregando: boolean;
}

type ModoGraficoA = 'pct' | 'brl' | 'empilhado';
type MetricaSpread = 'vantagemPct' | 'diffPp' | 'diffReais' | 'razao';

function TooltipMatMoCompleto({ active, payload }: RechartsTooltipProps<PontoMaterialVsMaoObra>) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0].payload;
  if (!p) return null;
  const matLider = p.lider === 'MATERIAL';
  const magVantagem = Math.abs(p.vantagemRelativaPct);
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-3 shadow-xl text-xs min-w-[230px]">
      <div className="font-bold text-slate-900 dark:text-slate-100 mb-1.5 flex items-center justify-between gap-3">
        <span>{fmtPeriodoCurto(p.periodo)}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">CUB {fmtBRL(p.cubTotal)}</span>
      </div>
      <div className="space-y-1 border-b border-slate-100 dark:border-slate-700 pb-2 mb-2">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_MATERIAL }} />
            Material
          </span>
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {fmtBRL(p.materiais)} ({fmtPct(p.pctMaterial)})
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_MAO_OBRA }} />
            Mão de Obra
          </span>
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {fmtBRL(p.maoDeObra)} ({fmtPct(p.pctMaoObra)})
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Desp. Adm. / Equip.</span>
          <span className="font-mono">{fmtPct(p.pctDespAdm)} / {fmtPct(p.pctEquipamentos)}</span>
        </div>
      </div>
      <div className="space-y-0.5 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">Líder no mês:</span>
          <span className="font-bold" style={{ color: matLider ? (isColorSafeMat(matLider)) : COR_MAO_OBRA }}>
            {matLider ? 'Material' : 'Mão de Obra'} (+{fmtNum(magVantagem, 2)}%)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">Diferença (Mat − MO):</span>
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
            {p.diffReais >= 0 ? '+' : ''}{fmtBRL(p.diffReais)} ({p.diffPontosPercentuais >= 0 ? '+' : ''}{fmtNum(p.diffPontosPercentuais, 2)} p.p.)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">Razão (Mat ÷ MO):</span>
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{fmtNum(p.razaoMatMo, 3)}x</span>
        </div>
      </div>
    </div>
  );
}

function isColorSafeMat(mat: boolean) {
  return mat ? COR_MATERIAL : COR_MAO_OBRA;
}

export default function AbaMaterialVsMaoObra({ dados, carregando }: AbaMaterialVsMaoObraProps) {
  const { isDark } = useTheme();
  const ct = getChartTheme(isDark);
  const [modoA, setModoA] = useState<ModoGraficoA>('pct');
  const [metricaSpread, setMetricaSpread] = useState<MetricaSpread>('vantagemPct');

  const spreadConfig = useMemo(() => {
    const serie = dados?.serie ?? [];
    const baseline = metricaSpread === 'razao' ? 1 : 0;
    const key =
      metricaSpread === 'vantagemPct'
        ? 'vantagemRelativaPct'
        : metricaSpread === 'diffPp'
          ? 'diffPontosPercentuais'
          : metricaSpread === 'diffReais'
            ? 'diffReais'
            : 'razaoMatMo';

    const valores = serie.map((s) => s[key]);
    const min = valores.length > 0 ? Math.min(...valores) : baseline;
    const max = valores.length > 0 ? Math.max(...valores) : baseline;

    let offset = 0.5;
    if (max <= baseline) offset = 0;
    else if (min >= baseline) offset = 1;
    else offset = (max - baseline) / (max - min);

    const label =
      metricaSpread === 'vantagemPct'
        ? 'Vantagem Relativa (%)'
        : metricaSpread === 'diffPp'
          ? 'Diferença (p.p.)'
          : metricaSpread === 'diffReais'
            ? 'Diferença (R$/m²)'
            : 'Razão (Material ÷ MO)';

    return { key, baseline, offset, label };
  }, [dados, metricaSpread]);

  if (carregando && !dados) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Calculando relação histórica Material × Mão de Obra…
      </div>
    );
  }

  if (!dados || dados.serie.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Não há registros com abertura das 4 parcelas (Material / Mão de Obra) para {dados?.estado ?? 'este filtro'}.
        {dados?.desonerado && ' Nota: no portal antigo (2013–2015) alguns meses desonerados publicam apenas o CUB total.'}
      </div>
    );
  }

  const { resumo, viradas, ciclos } = dados;
  const liderAtual = resumo.liderAtual;

  return (
    <div className="space-y-4">
      {dados.totalMesesIgnoradosSemComposicao > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-300">
          {dados.totalMesesIgnoradosSemComposicao} {dados.totalMesesIgnoradosSemComposicao === 1 ? 'mês foi omitido' : 'meses foram omitidos'} por não possuírem abertura das 4 parcelas na fonte oficial (somente CUB total).
        </div>
      )}

      {/* 4 Mini-KPIs da Relação */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Líder Atual ({fmtPeriodoCurto(liderAtual?.periodo)})
          </div>
          {liderAtual ? (
            <>
              <div
                className="text-lg font-bold mt-1"
                style={{ color: liderAtual.lider === 'MATERIAL' ? COR_MATERIAL : COR_MAO_OBRA }}
              >
                {liderAtual.lider === 'MATERIAL' ? 'Material' : 'Mão de Obra'} (+{fmtNum(liderAtual.vantagemPct, 1)}%)
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                Mat {fmtPct(liderAtual.pctMaterial)} × MO {fmtPct(liderAtual.pctMaoObra)}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">—</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Média Histórica ({dados.serie.length} meses)
          </div>
          {resumo.mediaHistorica ? (
            <>
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono">
                {fmtNum(resumo.mediaHistorica.pctMaterial, 1)}% × {fmtNum(resumo.mediaHistorica.pctMaoObra, 1)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {resumo.totalViradas} {resumo.totalViradas === 1 ? 'virada detectada' : 'viradas detectadas'} no período
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">—</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Maior Pico: Material &gt; MO
          </div>
          {resumo.maiorPicoMaterial ? (
            <>
              <div className="text-lg font-bold mt-1 font-mono" style={{ color: COR_MATERIAL }}>
                +{fmtNum(resumo.maiorPicoMaterial.vantagemPct, 1)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {fmtPeriodoCurto(resumo.maiorPicoMaterial.periodo)} · +{fmtNum(resumo.maiorPicoMaterial.diffPp, 1)} p.p.
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">Nunca liderou</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Maior Pico: MO &gt; Material
          </div>
          {resumo.maiorPicoMaoObra ? (
            <>
              <div className="text-lg font-bold mt-1 font-mono" style={{ color: COR_MAO_OBRA }}>
                +{fmtNum(resumo.maiorPicoMaoObra.vantagemPct, 1)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {fmtPeriodoCurto(resumo.maiorPicoMaoObra.periodo)} · +{fmtNum(resumo.maiorPicoMaoObra.diffPp, 1)} p.p.
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">Nunca liderou</div>
          )}
        </div>
      </div>

      {/* Gráfico A — Curvas Sobrepostas com Viradas (ou 4 Parcelas Empilhadas) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {modoA === 'empilhado'
                ? 'Composição Completa do CUB (4 Parcelas Empilhadas)'
                : `Material × Mão de Obra com Pontos de Virada — ${dados.estado} (${dados.projeto})`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {modoA === 'empilhado'
                ? 'Distribuição percentual entre Material, Mão de Obra, Despesas Administrativas e Equipamentos.'
                : 'Linhas verticais tracejadas marcam exatamente o mês em que a liderança se inverteu.'}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs no-print">
            {([
              { id: 'pct', label: '% do CUB' },
              { id: 'brl', label: 'R$/m²' },
              { id: 'empilhado', label: '4 Parcelas' },
            ] as const).map((op) => (
              <button
                key={op.id}
                type="button"
                onClick={() => setModoA(op.id)}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  modoA === op.id ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                ].join(' ')}
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ width: '100%', height: 320 }}>
          <ResponsiveContainer>
            {modoA === 'empilhado' ? (
              <AreaChart data={dados.serie} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis dataKey="periodo" tickFormatter={(v: string) => fmtPeriodoEixo(v)} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} minTickGap={28} />
                <YAxis tickFormatter={(v: number) => `${v}%`} domain={[0, 100]} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} width={46} />
                <Tooltip content={<TooltipMatMoCompleto />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                <Area type="monotone" dataKey="pctMaterial" name="Material" stackId="1" stroke={COR_MATERIAL} fill={COR_MATERIAL} fillOpacity={0.8} />
                <Area type="monotone" dataKey="pctMaoObra" name="Mão de Obra" stackId="1" stroke={COR_MAO_OBRA} fill={COR_MAO_OBRA} fillOpacity={0.8} />
                <Area type="monotone" dataKey="pctDespAdm" name="Desp. Adm." stackId="1" stroke={COR_DESP_ADM} fill={COR_DESP_ADM} fillOpacity={0.75} />
                <Area type="monotone" dataKey="pctEquipamentos" name="Equipamentos" stackId="1" stroke={COR_EQUIP} fill={COR_EQUIP} fillOpacity={0.75} />
              </AreaChart>
            ) : (
              <LineChart data={dados.serie} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis dataKey="periodo" tickFormatter={(v: string) => fmtPeriodoEixo(v)} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} minTickGap={28} />
                <YAxis
                  tickFormatter={(v: number) => (modoA === 'pct' ? `${Math.round(v)}%` : `R$ ${Math.round(v)}`)}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  width={modoA === 'pct' ? 46 : 70}
                  domain={['auto', 'auto']}
                />
                <Tooltip content={<TooltipMatMoCompleto />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                {viradas.map((v) => (
                  <ReferenceLine
                    key={v.periodo}
                    x={v.periodo}
                    stroke={ct.text}
                    strokeDasharray="4 3"
                    strokeWidth={1.2}
                    label={{
                      value: `↺ ${fmtPeriodoEixo(v.periodo)}`,
                      position: 'insideTopRight',
                      fill: ct.text,
                      fontSize: 10,
                    }}
                  />
                ))}
                <Line
                  type="monotone"
                  dataKey={modoA === 'pct' ? 'pctMaterial' : 'materiais'}
                  name="Material"
                  stroke={COR_MATERIAL}
                  strokeWidth={2.5}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey={modoA === 'pct' ? 'pctMaoObra' : 'maoDeObra'}
                  name="Mão de Obra"
                  stroke={COR_MAO_OBRA}
                  strokeWidth={2.5}
                  dot={false}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Gráfico B — Predominância / Spread (Área Bicolor na Linha de Equilíbrio) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Predominância / Spread: {spreadConfig.label}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Área <span className="font-semibold" style={{ color: COR_MATERIAL }}>azul-petróleo</span> acima da linha indica <strong>Material maior</strong> · área <span className="font-semibold" style={{ color: COR_MAO_OBRA }}>âmbar</span> abaixo indica <strong>Mão de Obra maior</strong>.
            </p>
          </div>
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs no-print">
            {([
              { id: 'vantagemPct', label: 'Vantagem (%)' },
              { id: 'diffPp', label: 'Dif. (p.p.)' },
              { id: 'diffReais', label: 'Dif. (R$/m²)' },
              { id: 'razao', label: 'Razão (Mat÷MO)' },
            ] as const).map((op) => (
              <button
                key={op.id}
                type="button"
                onClick={() => setMetricaSpread(op.id)}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors',
                  metricaSpread === op.id ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                ].join(' ')}
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ width: '100%', height: 270 }}>
          <ResponsiveContainer>
            <AreaChart data={dados.serie} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <defs>
                <linearGradient id="spreadSplitFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset={spreadConfig.offset} stopColor={COR_MATERIAL} stopOpacity={0.38} />
                  <stop offset={spreadConfig.offset} stopColor={COR_MAO_OBRA} stopOpacity={0.38} />
                </linearGradient>
                <linearGradient id="spreadSplitStroke" x1="0" y1="0" x2="0" y2="1">
                  <stop offset={spreadConfig.offset} stopColor={COR_MATERIAL} stopOpacity={1} />
                  <stop offset={spreadConfig.offset} stopColor={COR_MAO_OBRA} stopOpacity={1} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
              <XAxis dataKey="periodo" tickFormatter={(v: string) => fmtPeriodoEixo(v)} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} minTickGap={28} />
              <YAxis
                tickFormatter={(v: number) =>
                  metricaSpread === 'vantagemPct'
                    ? `${v}%`
                    : metricaSpread === 'diffPp'
                      ? `${v}pp`
                      : metricaSpread === 'diffReais'
                        ? `R$${Math.round(v)}`
                        : `${v.toFixed(2)}x`
                }
                tick={{ fontSize: 11, fill: ct.axis }}
                stroke={ct.axisLine}
                width={60}
              />
              <ReferenceLine y={spreadConfig.baseline} stroke={isDark ? '#cbd5e1' : '#0f172a'} strokeWidth={1.5} strokeDasharray="4 2" />
              <Tooltip content={<TooltipMatMoCompleto />} />
              <Area
                type="monotone"
                dataKey={spreadConfig.key}
                name={spreadConfig.label}
                baseValue={spreadConfig.baseline}
                stroke="url(#spreadSplitStroke)"
                strokeWidth={2}
                fill="url(#spreadSplitFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Pílulas de viradas + Tabela de Ciclos */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Ciclos e Viradas Históricas</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Agrupamento automático dos períodos contínuos em que cada componente liderou o custo.</p>
          </div>
          {viradas.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {viradas.map((v) => (
                <span
                  key={v.periodo}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                >
                  ↺ {fmtPeriodoCurto(v.periodo)}: {v.de === 'MATERIAL' ? 'Mat' : 'MO'} →{' '}
                  <strong style={{ color: v.para === 'MATERIAL' ? COR_MATERIAL : COR_MAO_OBRA }}>
                    {v.para === 'MATERIAL' ? 'Mat' : 'MO'}
                  </strong>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">#</th>
                <th className="px-4 py-2.5 text-left font-semibold">Período (Início → Fim)</th>
                <th className="px-4 py-2.5 text-left font-semibold">Líder</th>
                <th className="px-4 py-2.5 text-right font-semibold">Duração</th>
                <th className="px-4 py-2.5 text-right font-semibold">Vantagem Média</th>
                <th className="px-4 py-2.5 text-right font-semibold">Pico Máximo</th>
                <th className="px-4 py-2.5 text-right font-semibold">Dif. no Pico</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ciclos.map((c) => {
                const mat = c.lider === 'MATERIAL';
                return (
                  <tr key={c.numero} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{c.numero}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {fmtPeriodoCurto(c.inicioPeriodo)} → {fmtPeriodoCurto(c.fimPeriodo)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          background: mat ? 'var(--bg-brand-soft)' : 'var(--amber-bg)',
                          color: mat ? 'var(--text-brand-strong)' : 'var(--amber-text)',
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: mat ? COR_MATERIAL : COR_MAO_OBRA }} />
                        {mat ? 'Material' : 'Mão de Obra'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">
                      {c.duracaoMeses} {c.duracaoMeses === 1 ? 'mês' : 'meses'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                      +{fmtNum(c.vantagemMediaPct, 2)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold" style={{ color: mat ? COR_MATERIAL : COR_MAO_OBRA }}>
                      +{fmtNum(c.picoVantagemPct, 2)}% <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">({fmtPeriodoCurto(c.picoPeriodo)})</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 dark:text-slate-400">
                      {fmtBRL(c.picoDiffReais)} · {fmtNum(c.picoDiffPp, 2)} p.p.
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
