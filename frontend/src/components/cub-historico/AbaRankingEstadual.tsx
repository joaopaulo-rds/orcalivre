// frontend/src/components/cub-historico/AbaRankingEstadual.tsx
// Aba 5 — Ranking Estadual do CUB com Slider Temporal (2008 → atual)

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
import type { ItemRankingEstadualCub, RankingEstadualCubResponse } from '../../types/cubHistorico';
import {
  MESES_CURTOS,
  MESES_LONGOS,
  fmtBRL,
  fmtPct,
  type RechartsTooltipProps,
} from './cubHistoricoUtils';

interface AbaRankingEstadualProps {
  dados: RankingEstadualCubResponse | undefined;
  carregando: boolean;
  ano: number;
  mes: number;
  anoMin: number;
  anoMax: number;
  mesMax: number;
  estadosDestacados: string[];
  onChangePeriodo: (ano: number, mes: number) => void;
  onIrMaisRecente: () => void;
}

function TooltipRanking({ active, payload }: RechartsTooltipProps<ItemRankingEstadualCub>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-bold text-slate-900 mb-1">
        {item.posicao}º — {item.estado} ({item.estadoNome})
      </div>
      <div className="space-y-0.5 text-slate-600">
        <div>CUB Total: <strong className="font-mono text-slate-900">{fmtBRL(item.cubTotal)}/m²</strong></div>
        <div>vs Média Brasil: <strong className="font-mono text-slate-900">{fmtPct(item.diffMediaBrasilPct, true)}</strong></div>
        <div>Variação 12m: <strong className="font-mono text-slate-900">{fmtPct(item.variacao12mPct, true)}</strong></div>
        {item.possuiComposicao && (
          <div className="pt-1 border-t border-slate-100 text-[11px]">
            Mat {fmtBRL(item.materiais)} · MO {fmtBRL(item.maoDeObra)}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AbaRankingEstadual({
  dados,
  carregando,
  ano,
  mes,
  anoMin,
  anoMax,
  mesMax,
  estadosDestacados,
  onChangePeriodo,
  onIrMaisRecente,
}: AbaRankingEstadualProps) {
  return (
    <div className="space-y-4">
      {/* Controle Temporal */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Ranking Estadual — {MESES_LONGOS[mes - 1]}/{ano}
              {dados ? ` · Projeto ${dados.projeto}` : ''}
            </h3>
            <p className="text-xs text-slate-500">
              {dados?.mediaBrasil
                ? `Média Brasil (${dados.mediaBrasilOficial ? 'oficial CBIC' : 'média das UFs'}): ${fmtBRL(dados.mediaBrasil)}/m² · ${dados.totalEstados} estados.`
                : 'Arraste o controle temporal para observar a evolução do ranking entre os estados.'}
            </p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <select
              value={mes}
              onChange={(e) => onChangePeriodo(ano, Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {MESES_CURTOS.map((m, idx) => (
                <option key={m} value={idx + 1}>{m}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={onIrMaisRecente}
              className="rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
            >
              Mais recente ({MESES_CURTOS[mesMax - 1]}/{anoMax})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 no-print">
          <span className="font-mono text-xs font-semibold text-slate-500">{anoMin}</span>
          <input
            type="range"
            min={anoMin}
            max={Math.max(anoMin, anoMax)}
            value={ano}
            onChange={(e) => onChangePeriodo(Number(e.target.value), mes)}
            className="flex-1 accent-brand-600 cursor-pointer"
          />
          <span className="font-mono text-xs font-bold text-brand-700 w-10 text-right">{ano}</span>
          <span className="font-mono text-xs font-semibold text-slate-500">{anoMax}</span>
        </div>
      </div>

      {/* Gráfico de Barras Horizontais */}
      {carregando && !dados ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Carregando ranking estadual…
        </div>
      ) : !dados || dados.ranking.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Nenhum estado possui registro CUB para {MESES_LONGOS[mes - 1]}/{ano}.
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div style={{ width: '100%', height: Math.max(280, dados.ranking.length * 28) }}>
              <ResponsiveContainer>
                <BarChart data={dados.ranking} layout="vertical" margin={{ top: 14, right: 32, left: 6, bottom: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tickFormatter={(v: number) => `R$ ${Math.round(v)}`} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="estado" width={40} tick={{ fontSize: 11.5, fontWeight: 700, fill: '#0f172a' }} />
                  {dados.mediaBrasil && (
                    <ReferenceLine
                      x={dados.mediaBrasil}
                      stroke="#0f172a"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      label={{
                        value: `Média BR: ${fmtBRL(dados.mediaBrasil)}`,
                        position: 'top',
                        fill: '#0f172a',
                        fontSize: 10.5,
                      }}
                    />
                  )}
                  <Tooltip content={<TooltipRanking />} />
                  <Bar dataKey="cubTotal" radius={[0, 4, 4, 0]}>
                    {dados.ranking.map((r) => {
                      const destaque = estadosDestacados.includes(r.estado);
                      const acimaBr = dados.mediaBrasil ? r.cubTotal >= dados.mediaBrasil : false;
                      const cor = destaque ? '#d97706' : acimaBr ? '#0588A6' : '#6cc4d6';
                      return <Cell key={r.estado} fill={cor} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: '#d97706' }} /> Estado(s) selecionado(s)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: '#0588A6' }} /> Acima da Média Brasil</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: '#6cc4d6' }} /> Abaixo da Média Brasil</span>
            </div>
          </div>

          {/* Tabela Completa */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5 text-center font-semibold">Pos.</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Estado</th>
                    <th className="px-4 py-2.5 text-right font-semibold">CUB (R$/m²)</th>
                    <th className="px-4 py-2.5 text-right font-semibold">vs Média Brasil</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Var. 12m</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Materiais</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Mão de Obra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dados.ranking.map((r) => {
                    const destaque = estadosDestacados.includes(r.estado);
                    return (
                      <tr key={r.estado} className={destaque ? 'bg-amber-50/70 font-semibold' : 'hover:bg-slate-50'}>
                        <td className="px-4 py-2.5 text-center font-mono text-xs text-slate-500">{r.posicao}º</td>
                        <td className="px-4 py-2.5 text-slate-900">
                          <span className="font-bold mr-2">{r.estado}</span>
                          <span className="text-xs text-slate-500">{r.estadoNome}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">{fmtBRL(r.cubTotal)}</td>
                        <td
                          className="px-4 py-2.5 text-right font-mono text-xs font-semibold"
                          style={{ color: (r.diffMediaBrasilPct ?? 0) >= 0 ? '#025a6e' : '#15803d' }}
                        >
                          {fmtPct(r.diffMediaBrasilPct, true)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">{fmtPct(r.variacao12mPct, true)}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600">{r.possuiComposicao ? fmtBRL(r.materiais) : '—'}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600">{r.possuiComposicao ? fmtBRL(r.maoDeObra) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
