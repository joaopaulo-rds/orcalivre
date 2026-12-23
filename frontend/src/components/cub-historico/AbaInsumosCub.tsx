// frontend/src/components/cub-historico/AbaInsumosCub.tsx
// Aba 4 — Materiais & Insumos (29 itens do Lote Básico ABNT NBR 12721:2006)

import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import type {
  CategoriaInsumoCub,
  EstadoFiltroCub,
  InsumoFiltroCub,
  InsumoRankingEstadualResponse,
  InsumosSerieResponse,
  ItemRankingEstadualInsumo,
  ItemRankingInflacaoInsumo,
  ModalidadeMaoObraCub,
} from '../../types/cubHistorico';
import {
  CORES_SERIES,
  LABELS_CATEGORIA_INSUMO,
  LABELS_MODALIDADE_MO,
  MESES_CURTOS,
  estiloHeatmapPct,
  estiloHeatmapValor,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  getChartTheme,
  type RechartsTooltipProps,
} from './cubHistoricoUtils';
import { useTheme } from '../../lib/theme';

interface AbaInsumosCubProps {
  insumosCatalogo: InsumoFiltroCub[];
  estadosDisponiveis: EstadoFiltroCub[];
  dados: InsumosSerieResponse | undefined;
  carregando: boolean;
  rankingEstadual: InsumoRankingEstadualResponse | undefined;
  carregandoRanking: boolean;
  modoComparacao: 'estados' | 'insumos';
  onChangeModoComparacao: (m: 'estados' | 'insumos') => void;
  insumosSelecionados: number[];
  onChangeInsumosSelecionados: (cods: number[]) => void;
  modalidadeMO: ModalidadeMaoObraCub;
  onChangeModalidadeMO: (m: ModalidadeMaoObraCub) => void;
  rankAno: number;
  rankMes: number;
  anoMin: number;
  anoMax: number;
  onChangeRankPeriodo: (ano: number, mes: number) => void;
}

type LinhaGrafico = Record<string, string | number | null>;
type ColunaOrdenacao = 'codigo' | 'nomeCurto' | 'precoInicial' | 'precoFinal' | 'variacaoPct' | 'cagrAnualPct';

function TooltipInsumos({ active, label, payload, modoEscala }: RechartsTooltipProps<LinhaGrafico> & { modoEscala: 'brl' | 'base100' }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-800 dark:text-slate-100 mb-1">{fmtPeriodoCurto(String(label ?? ''))}</div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = typeof entry.value === 'number' ? entry.value : Number(entry.value);
          return (
            <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: entry.color || '#0588A6' }} />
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

function TooltipRank29({ active, payload }: RechartsTooltipProps<ItemRankingInflacaoInsumo>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">{item.nomeCurto} ({item.unidade})</div>
      <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
        <div>Inicial ({fmtPeriodoCurto(item.periodoInicial)}): <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtBRL(item.precoInicial)}</strong></div>
        <div>Final ({fmtPeriodoCurto(item.periodoFinal)}): <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtBRL(item.precoFinal)}</strong></div>
        <div>Variação Total: <strong className="font-mono text-brand-700 dark:text-brand-300">{fmtPct(item.variacaoPct, true)}</strong></div>
        <div>CAGR: <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtPct(item.cagrAnualPct, true)} a.a.</strong></div>
      </div>
    </div>
  );
}

function TooltipRankUf({ active, payload }: RechartsTooltipProps<ItemRankingEstadualInsumo>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">{item.posicao}º — {item.estado} ({item.estadoNome})</div>
      <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
        <div>Preço mediano: <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtBRL(item.precoMediano)}</strong></div>
        <div>vs Média Brasil: <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtPct(item.diffMediaBrasilPct, true)}</strong></div>
        <div>Variação 12m: <strong className="font-mono text-slate-900 dark:text-slate-100">{fmtPct(item.variacao12mPct, true)}</strong></div>
      </div>
    </div>
  );
}

export default function AbaInsumosCub({
  insumosCatalogo,
  dados,
  carregando,
  rankingEstadual,
  carregandoRanking,
  modoComparacao,
  onChangeModoComparacao,
  insumosSelecionados,
  onChangeInsumosSelecionados,
  modalidadeMO,
  onChangeModalidadeMO,
  rankAno,
  rankMes,
  anoMin,
  anoMax,
  onChangeRankPeriodo,
}: AbaInsumosCubProps) {
  const { isDark } = useTheme();
  const ct = getChartTheme(isDark);
  const [categoriaFiltro, setCategoriaFiltro] = useState<'TODAS' | CategoriaInsumoCub>('TODAS');
  const [modoEscala, setModoEscala] = useState<'brl' | 'base100'>('brl');
  const [modoMatriz, setModoMatriz] = useState<'valor' | 'pct'>('pct');
  const [sortCol, setSortCol] = useState<ColunaOrdenacao>('variacaoPct');
  const [sortAsc, setSortAsc] = useState(false);

  const escalaEfetiva: 'brl' | 'base100' = modoComparacao === 'insumos' && insumosSelecionados.length > 1
    ? 'base100'
    : modoEscala;

  const insumosFiltrados = useMemo(() => {
    if (categoriaFiltro === 'TODAS') return insumosCatalogo;
    return insumosCatalogo.filter((i) => i.categoria === categoriaFiltro);
  }, [insumosCatalogo, categoriaFiltro]);

  const chartData = useMemo<LinhaGrafico[]>(() => {
    if (!dados || dados.series.length === 0) return [];
    const periodos = new Set<string>();
    const mapas = new Map<string, Map<string, number>>();
    for (const s of dados.series) {
      const mp = new Map<string, number>();
      for (const p of s.pontos) {
        periodos.add(p.periodo);
        mp.set(p.periodo, escalaEfetiva === 'brl' ? p.precoMediano : p.indiceBase100);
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
  }, [dados, escalaEfetiva]);

  const rankingOrdenado = useMemo(() => {
    const lista = [...(dados?.rankingInflacao29 ?? [])];
    lista.sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const na = typeof va === 'number' ? va : -Infinity;
      const nb = typeof vb === 'number' ? vb : -Infinity;
      return sortAsc ? na - nb : nb - na;
    });
    return lista;
  }, [dados, sortCol, sortAsc]);

  const top12Barras = useMemo(
    () => [...(dados?.rankingInflacao29 ?? [])].slice(0, 12),
    [dados],
  );

  const { minMat, maxMat } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const l of dados?.matrizPrincipal ?? []) {
      for (let m = 1; m <= 12; m++) {
        const c = l.meses[m];
        if (c && c.valor > 0) {
          if (c.valor < min) min = c.valor;
          if (c.valor > max) max = c.valor;
        }
      }
    }
    return { minMat: Number.isFinite(min) ? min : 0, maxMat: Number.isFinite(max) ? max : 0 };
  }, [dados]);

  const temMaoObraSel = insumosSelecionados.some((c) => c >= 26 && c <= 28);
  const insumoPrincipal = insumosCatalogo.find((i) => i.codigo === insumosSelecionados[0]);

  function toggleInsumo(cod: number) {
    if (modoComparacao === 'estados') {
      onChangeInsumosSelecionados([cod]);
      return;
    }
    if (insumosSelecionados.includes(cod)) {
      if (insumosSelecionados.length > 1) {
        onChangeInsumosSelecionados(insumosSelecionados.filter((c) => c !== cod));
      }
    } else if (insumosSelecionados.length < 5) {
      onChangeInsumosSelecionados([...insumosSelecionados, cod]);
    }
  }

  function handleSort(col: ColunaOrdenacao) {
    if (sortCol === col) setSortAsc((prev) => !prev);
    else {
      setSortCol(col);
      setSortAsc(col === 'codigo' || col === 'nomeCurto');
    }
  }

  const anosOpcoes: number[] = [];
  for (let a = anoMax; a >= anoMin; a--) anosOpcoes.push(a);

  return (
    <div className="space-y-4">
      {/* Filtros internos de Insumos */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'TODAS', label: 'Todos (29)' },
              { id: 'MATERIAL', label: 'Materiais (25)' },
              { id: 'MAO_DE_OBRA', label: 'Mão de Obra (2)' },
              { id: 'DESPESA_ADMIN', label: 'Desp. Adm. (1)' },
              { id: 'EQUIPAMENTO', label: 'Equipamento (1)' },
            ] as const).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaFiltro(cat.id)}
                className={[
                  'px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors',
                  categoriaFiltro === cat.id
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300',
                ].join(' ')}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                onChangeModoComparacao('estados');
                onChangeInsumosSelecionados([insumosSelecionados[0] ?? 4]);
              }}
              className={[
                'px-2.5 py-1 rounded-md font-semibold transition-colors',
                modoComparacao === 'estados' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300',
              ].join(' ')}
            >
              1 Insumo × Estados (R$)
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeModoComparacao('insumos');
                if (insumosSelecionados.length < 2) {
                  onChangeInsumosSelecionados([4, 2, 5, 26]);
                }
              }}
              className={[
                'px-2.5 py-1 rounded-md font-semibold transition-colors',
                modoComparacao === 'insumos' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300',
              ].join(' ')}
            >
              Comparar Insumos (Base 100)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {modoComparacao === 'estados' ? (
            <div className="flex-1 min-w-[240px]">
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1 uppercase">Insumo selecionado</label>
              <select
                value={insumosSelecionados[0] ?? 4}
                onChange={(e) => onChangeInsumosSelecionados([Number(e.target.value)])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-brand-600 focus:outline-none"
              >
                {insumosFiltrados.map((i) => (
                  <option key={i.codigo} value={i.codigo}>
                    {String(i.codigo).padStart(2, '0')} — {i.nomeCurto} ({i.unidade})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex-1 min-w-[240px]">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                  Selecione até 5 insumos ({insumosSelecionados.length}/5)
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeInsumosSelecionados([4, 2, 5, 26])}
                    className="text-[11px] font-semibold text-brand-700 dark:text-brand-300 hover:underline"
                  >
                    Cimento+Aço+Areia+Pedreiro
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeInsumosSelecionados([2, 3, 4, 7, 20])}
                    className="text-[11px] font-semibold text-brand-700 dark:text-brand-300 hover:underline"
                  >
                    Estrutura+Elétrica
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto py-0.5">
                {insumosFiltrados.map((i) => {
                  const ativo = insumosSelecionados.includes(i.codigo);
                  return (
                    <button
                      key={i.codigo}
                      type="button"
                      onClick={() => toggleInsumo(i.codigo)}
                      className={[
                        'px-2 py-0.5 rounded-md text-xs border transition-colors',
                        ativo
                          ? 'bg-brand-50 dark:bg-cyan-950/50 border-brand-500 text-brand-800 dark:text-brand-300 font-semibold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300',
                      ].join(' ')}
                    >
                      {i.codigo}. {i.nomeCurto}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="min-w-[230px]">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1 uppercase">
              Modalidade Mão de Obra {!temMaoObraSel && '(ranking)'}
            </label>
            <select
              value={modalidadeMO}
              onChange={(e) => onChangeModalidadeMO(e.target.value as ModalidadeMaoObraCub)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-brand-600 focus:outline-none"
            >
              {(Object.keys(LABELS_MODALIDADE_MO) as ModalidadeMaoObraCub[]).map((m) => (
                <option key={m} value={m}>{LABELS_MODALIDADE_MO[m]}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Gráfico de Evolução de Preço */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {modoComparacao === 'insumos'
                ? 'Comparativo de Insumos (Índice Base 100)'
                : `Evolução de Preço: ${insumoPrincipal?.nomeCurto ?? 'Insumo'} (${insumoPrincipal?.unidade ?? ''})`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {escalaEfetiva === 'base100'
                ? 'Todos os itens partem de 100 no primeiro mês selecionado para comparar a alta percentual.'
                : 'Preços medianos/médios oficiais publicados no Lote Básico ABNT NBR 12721 (Cimento sempre 50 kg).'}
            </p>
          </div>
          {modoComparacao === 'estados' && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs no-print">
              <button
                type="button"
                onClick={() => setModoEscala('brl')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold',
                  modoEscala === 'brl' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300',
                ].join(' ')}
              >
                R$
              </button>
              <button
                type="button"
                onClick={() => setModoEscala('base100')}
                className={[
                  'px-2.5 py-1 rounded-md font-semibold',
                  modoEscala === 'base100' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300',
                ].join(' ')}
              >
                Base 100
              </button>
            </div>
          )}
        </div>

        {carregando && !dados ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Carregando preços históricos dos insumos…</div>
        ) : chartData.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Sem histórico de preços para esta seleção.</div>
        ) : (
          <div style={{ width: '100%', height: 310 }}>
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                <XAxis dataKey="periodo" tickFormatter={(v: string) => fmtPeriodoEixo(v)} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} minTickGap={28} />
                <YAxis
                  tickFormatter={(v: number) => (escalaEfetiva === 'brl' ? `R$ ${fmtNum(v, v < 20 ? 1 : 0)}` : String(Math.round(v)))}
                  tick={{ fontSize: 11, fill: ct.axis }}
                  stroke={ct.axisLine}
                  width={68}
                  domain={['auto', 'auto']}
                />
                <Tooltip content={<TooltipInsumos modoEscala={escalaEfetiva} />} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.text }} />
                {dados?.series.map((s, idx) => (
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
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Ranking de Inflação dos 29 Insumos */}
      {dados && dados.rankingInflacao29.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">Top 12 Maiores Altas ({dados.estadoPrincipal})</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Variação percentual acumulada no período {dados.anoInicio}–{dados.anoFim}.</p>
            <div style={{ width: '100%', height: 340 }}>
              <ResponsiveContainer>
                <BarChart data={top12Barras} layout="vertical" margin={{ top: 4, right: 20, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} horizontal={false} />
                  <XAxis type="number" tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 10, fill: ct.axis }} stroke={ct.axisLine} />
                  <YAxis
                    type="category"
                    dataKey="nomeCurto"
                    width={138}
                    tick={{ fontSize: 10.5, fill: ct.text }}
                    stroke={ct.axisLine}
                  />
                  <Tooltip content={<TooltipRank29 />} cursor={{ fill: ct.cursorFill }} />
                  <Bar dataKey="variacaoPct" radius={[0, 4, 4, 0]}>
                    {top12Barras.map((item, idx) => (
                      <Cell key={item.codigo} fill={idx < 3 ? '#d97706' : '#0588A6'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Ranking Completo de Inflação dos 29 Insumos ({dados.estadoPrincipal})</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Clique no cabeçalho para ordenar ou em uma linha para inspecionar o insumo.</p>
            </div>
            <div className="overflow-auto max-h-[370px]">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left cursor-pointer" onClick={() => handleSort('codigo')}>#</th>
                    <th className="px-3 py-2 text-left cursor-pointer" onClick={() => handleSort('nomeCurto')}>Insumo</th>
                    <th className="px-2 py-2 text-center">Unid.</th>
                    <th className="px-3 py-2 text-right cursor-pointer" onClick={() => handleSort('precoInicial')}>Inicial</th>
                    <th className="px-3 py-2 text-right cursor-pointer" onClick={() => handleSort('precoFinal')}>Final</th>
                    <th className="px-3 py-2 text-right cursor-pointer" onClick={() => handleSort('variacaoPct')}>Var. Total</th>
                    <th className="px-3 py-2 text-right cursor-pointer" onClick={() => handleSort('cagrAnualPct')}>CAGR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rankingOrdenado.map((item) => {
                    const sel = insumosSelecionados.includes(item.codigo);
                    return (
                      <tr
                        key={item.codigo}
                        onClick={() => toggleInsumo(item.codigo)}
                        className={[
                          'cursor-pointer transition-colors',
                          sel ? 'bg-brand-50 dark:bg-cyan-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
                        ].join(' ')}
                      >
                        <td className="px-3 py-2 font-mono text-slate-400">{String(item.codigo).padStart(2, '0')}</td>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {item.nomeCurto}
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            {LABELS_CATEGORIA_INSUMO[item.categoria]}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 dark:text-slate-400">{item.unidade}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-slate-400">{fmtBRL(item.precoInicial)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">{fmtBRL(item.precoFinal)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-brand-700 dark:text-brand-300">{fmtPct(item.variacaoPct, true)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-slate-400">{fmtPct(item.cagrAnualPct, true)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Matriz Mês × Ano do insumo principal */}
      {dados && dados.matrizPrincipal.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Matriz Mês × Ano — {dados.series[0]?.insumoNome} ({dados.estadoPrincipal})
              </h3>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs no-print">
              <button
                type="button"
                onClick={() => setModoMatriz('pct')}
                className={['px-2.5 py-1 rounded-md font-semibold', modoMatriz === 'pct' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'].join(' ')}
              >
                Var. Mensal (%)
              </button>
              <button
                type="button"
                onClick={() => setModoMatriz('valor')}
                className={['px-2.5 py-1 rounded-md font-semibold', modoMatriz === 'valor' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'].join(' ')}
              >
                Preço (R$)
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">
                <tr>
                  <th className="px-2.5 py-2 text-left font-bold border-b border-slate-200 dark:border-slate-700">Ano</th>
                  {MESES_CURTOS.map((m) => (
                    <th key={m} className="px-1.5 py-2 text-center font-semibold border-b border-slate-200 dark:border-slate-700 min-w-[52px]">{m}</th>
                  ))}
                  <th className="px-2.5 py-2 text-right font-bold border-b border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">Acum. Ano</th>
                </tr>
              </thead>
              <tbody>
                {[...dados.matrizPrincipal].reverse().map((linha) => (
                  <tr key={linha.ano} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="px-2.5 py-1.5 font-bold text-slate-900 dark:text-slate-100">{linha.ano}</td>
                    {MESES_CURTOS.map((_, idx) => {
                      const cel = linha.meses[idx + 1];
                      const st = modoMatriz === 'pct'
                        ? estiloHeatmapPct(cel?.varMensalPct, isDark)
                        : estiloHeatmapValor(cel?.valor, minMat, maxMat, isDark);
                      return (
                        <td
                          key={idx}
                          className="px-1 py-1.5 text-center font-mono border-r border-white dark:border-slate-900"
                          style={{ backgroundColor: st.bg, color: st.fg }}
                        >
                          {!cel
                            ? '—'
                            : modoMatriz === 'pct'
                              ? (cel.varMensalPct !== null ? `${cel.varMensalPct > 0 ? '+' : ''}${fmtNum(cel.varMensalPct, 1)}%` : '—')
                              : fmtNum(cel.valor, 2)}
                        </td>
                      );
                    })}
                    <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100">
                      {fmtPct(linha.acumuladoAnoPct, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ranking Estadual do Insumo */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Ranking Estadual: {insumoPrincipal?.nomeCurto ?? 'Insumo'} ({insumoPrincipal?.unidade ?? ''})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Comparativo do preço mediano entre estados
              {rankingEstadual?.mediaBrasil ? ` · Média Brasil: ${fmtBRL(rankingEstadual.mediaBrasil)}` : ''}.
            </p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <select
              value={rankMes}
              onChange={(e) => onChangeRankPeriodo(rankAno, Number(e.target.value))}
              className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {MESES_CURTOS.map((m, idx) => (
                <option key={m} value={idx + 1}>{m}</option>
              ))}
            </select>
            <select
              value={rankAno}
              onChange={(e) => onChangeRankPeriodo(Number(e.target.value), rankMes)}
              className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {anosOpcoes.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>

        {carregandoRanking && !rankingEstadual ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Carregando ranking estadual…</div>
        ) : !rankingEstadual || rankingEstadual.ranking.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum preço encontrado para {MESES_CURTOS[rankMes - 1]}/{rankAno}.
          </div>
        ) : (
          <div style={{ width: '100%', height: Math.max(240, rankingEstadual.ranking.length * 26) }}>
            <ResponsiveContainer>
              <BarChart data={rankingEstadual.ranking} layout="vertical" margin={{ top: 6, right: 28, left: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} horizontal={false} />
                <XAxis type="number" tickFormatter={(v: number) => `R$ ${fmtNum(v, v < 20 ? 1 : 0)}`} tick={{ fontSize: 11, fill: ct.axis }} stroke={ct.axisLine} />
                <YAxis type="category" dataKey="estado" width={40} tick={{ fontSize: 11.5, fontWeight: 700, fill: isDark ? '#f1f5f9' : '#0f172a' }} stroke={ct.axisLine} />
                {rankingEstadual.mediaBrasil && (
                  <ReferenceLine
                    x={rankingEstadual.mediaBrasil}
                    stroke={isDark ? '#e2e8f0' : '#0f172a'}
                    strokeDasharray="4 3"
                    label={{ value: 'Média BR', position: 'top', fill: isDark ? '#e2e8f0' : '#0f172a', fontSize: 10 }}
                  />
                )}
                <Tooltip content={<TooltipRankUf />} cursor={{ fill: ct.cursorFill }} />
                <Bar dataKey="precoMediano" radius={[0, 4, 4, 0]}>
                  {rankingEstadual.ranking.map((r) => (
                    <Cell
                      key={r.estado}
                      fill={
                        rankingEstadual.mediaBrasil && r.precoMediano > rankingEstadual.mediaBrasil
                          ? '#0588A6'
                          : '#36adc6'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
