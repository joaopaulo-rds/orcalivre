// frontend/src/components/cub-historico/AbaReajusteCub.tsx
// Aba 6 — Calculadora de Reajuste de Obra pelo CUB (Memória de Cálculo)

import { useState } from 'react';
import { cubHistoricoApi } from '../../lib/api';
import type {
  EstadoFiltroCub,
  ProjetoFiltroCub,
  ReajusteCubResponse,
} from '../../types/cubHistorico';
import { MESES_LONGOS, fmtBRL, fmtNum, fmtPct } from './cubHistoricoUtils';

interface AbaReajusteCubProps {
  estados: EstadoFiltroCub[];
  projetos: ProjetoFiltroCub[];
  estadoPadrao: string;
  projetoPadrao: string;
  desoneradoPadrao: boolean;
  anoMin: number;
  anoMax: number;
  mesMax: number;
  onResultado: (res: ReajusteCubResponse | null) => void;
  resultadoAtual: ReajusteCubResponse | null;
}

export default function AbaReajusteCub({
  estados,
  projetos,
  estadoPadrao,
  projetoPadrao,
  desoneradoPadrao,
  anoMin,
  anoMax,
  mesMax,
  onResultado,
  resultadoAtual,
}: AbaReajusteCubProps) {
  const [valorStr, setValorStr] = useState('250000,00');
  const [estado, setEstado] = useState(estadoPadrao || 'GO');
  const [projeto, setProjeto] = useState(projetoPadrao || 'R1-N');
  const [desonerado, setDesonerado] = useState(desoneradoPadrao);
  const [mesOrigem, setMesOrigem] = useState(1);
  const [anoOrigem, setAnoOrigem] = useState(Math.max(anoMin, anoMax - 5));
  const [mesDestino, setMesDestino] = useState(mesMax);
  const [anoDestino, setAnoDestino] = useState(anoMax);

  const [calculando, setCalculando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const anosOpcoes: number[] = [];
  for (let a = anoMax; a >= anoMin; a--) anosOpcoes.push(a);

  function parseValor(raw: string): number {
    const limpo = raw.trim().replace(/[^\d.,]/g, '');
    if (!limpo) return 0;
    const norm = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
    const n = Number(norm);
    return Number.isFinite(n) ? n : 0;
  }

  async function handleCalcular(e: React.FormEvent) {
    e.preventDefault();
    const valorOriginal = parseValor(valorStr);
    if (valorOriginal <= 0) {
      setErro('Informe um valor original válido maior que zero.');
      return;
    }
    setErro(null);
    setCalculando(true);
    try {
      const res = await cubHistoricoApi.calcularReajuste({
        valorOriginal,
        estado,
        projeto,
        desonerado,
        mesOrigem,
        anoOrigem,
        mesDestino,
        anoDestino,
      });
      onResultado(res);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao calcular reajuste pelo CUB.');
      onResultado(null);
    } finally {
      setCalculando(false);
    }
  }

  async function handleCopiarMemoria() {
    if (!resultadoAtual) return;
    const texto = [
      'MEMÓRIA DE CÁLCULO — REAJUSTE PELO CUB',
      `Estado: ${resultadoAtual.estado} (${resultadoAtual.estadoNome})`,
      `Projeto-Padrão: ${resultadoAtual.projeto} — ${resultadoAtual.projetoNome}`,
      `Modalidade: ${resultadoAtual.desonerado ? 'Com desoneração' : 'Sem desoneração'}`,
      `Valor Original: ${fmtBRL(resultadoAtual.valorOriginal)}`,
      `CUB Origem (${MESES_LONGOS[resultadoAtual.origem.mes - 1]}/${resultadoAtual.origem.ano}): ${fmtBRL(resultadoAtual.origem.cubTotal)}/m²`,
      `CUB Destino (${MESES_LONGOS[resultadoAtual.destino.mes - 1]}/${resultadoAtual.destino.ano}): ${fmtBRL(resultadoAtual.destino.cubTotal)}/m²`,
      `Fator Multiplicador: ${fmtNum(resultadoAtual.fator, 6)}`,
      `Variação Acumulada: ${fmtPct(resultadoAtual.variacaoPct, true)} (${resultadoAtual.mesesDecorridos} meses)`,
      `Valor Corrigido: ${fmtBRL(resultadoAtual.valorCorrigido)}`,
      `Fórmula: ${resultadoAtual.formula}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      /* noop */
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Formulário */}
      <form
        onSubmit={handleCalcular}
        className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 no-print"
      >
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Atualização / Reajuste pelo CUB</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Descubra quanto custaria hoje uma obra orçada em outra data.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Valor Original da Obra (R$)</label>
          <input
            type="text"
            value={valorStr}
            onChange={(e) => setValorStr(e.target.value)}
            placeholder="250000,00"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 focus:border-brand-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Estado (UF)</label>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {estados.map((uf) => (
                <option key={uf.uf} value={uf.uf}>{uf.uf} — {uf.nome}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Projeto-Padrão</label>
            <select
              value={projeto}
              onChange={(e) => setProjeto(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {projetos.map((p) => (
                <option key={p.codigo} value={p.codigo}>{p.codigo} — {p.nome}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Modalidade</label>
          <div className="inline-flex w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDesonerado(false)}
              className={[
                'flex-1 py-1.5 rounded-md font-semibold transition-colors',
                !desonerado ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300',
              ].join(' ')}
            >
              Sem Desoneração
            </button>
            <button
              type="button"
              onClick={() => setDesonerado(true)}
              className={[
                'flex-1 py-1.5 rounded-md font-semibold transition-colors',
                desonerado ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300',
              ].join(' ')}
            >
              Com Desoneração
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Data de Origem</label>
            <div className="flex gap-1.5">
              <select
                value={mesOrigem}
                onChange={(e) => setMesOrigem(Number(e.target.value))}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {MESES_LONGOS.map((m, idx) => (
                  <option key={m} value={idx + 1}>{m.slice(0, 3)}</option>
                ))}
              </select>
              <select
                value={anoOrigem}
                onChange={(e) => setAnoOrigem(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {anosOpcoes.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Data de Destino</label>
            <div className="flex gap-1.5">
              <select
                value={mesDestino}
                onChange={(e) => setMesDestino(Number(e.target.value))}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {MESES_LONGOS.map((m, idx) => (
                  <option key={m} value={idx + 1}>{m.slice(0, 3)}</option>
                ))}
              </select>
              <select
                value={anoDestino}
                onChange={(e) => setAnoDestino(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {anosOpcoes.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
        </div>

        {erro && (
          <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            {erro}
          </div>
        )}

        <button
          type="submit"
          disabled={calculando}
          className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
        >
          {calculando ? 'Calculando…' : 'Calcular Reajuste'}
        </button>
      </form>

      {/* Resultado e Memória de Cálculo */}
      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-sm">
        {!resultadoAtual ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">Aguardando cálculo</div>
            <p className="text-xs max-w-sm">
              Preencha o valor original, estado, projeto-padrão e as datas de origem e destino e clique em <strong>Calcular Reajuste</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Valor Corrigido pelo CUB</div>
                <div className="text-3xl font-extrabold text-brand-700 dark:text-brand-300 font-mono mt-1">
                  {fmtBRL(resultadoAtual.valorCorrigido)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Original: {fmtBRL(resultadoAtual.valorOriginal)} · Diferença: <strong className="text-slate-800 dark:text-slate-100">{resultadoAtual.diferencaReais >= 0 ? '+' : ''}{fmtBRL(resultadoAtual.diferencaReais)}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={handleCopiarMemoria}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  {copiado ? '✓ Copiado!' : 'Copiar memória'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Imprimir / PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Variação</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtPct(resultadoAtual.variacaoPct, true)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Fator</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtNum(resultadoAtual.fator, 6)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Prazo</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {resultadoAtual.mesesDecorridos} m
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">CAGR anual</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {resultadoAtual.cagrAnualPct !== null ? fmtPct(resultadoAtual.cagrAnualPct, true) : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4 space-y-2 text-xs">
              <div className="font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">Memória de Cálculo Oficial</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
                <div>
                  <strong>CUB Origem ({MESES_LONGOS[resultadoAtual.origem.mes - 1]}/{resultadoAtual.origem.ano}):</strong>{' '}
                  <span className="font-mono">{fmtBRL(resultadoAtual.origem.cubTotal)}/m²</span>
                </div>
                <div>
                  <strong>CUB Destino ({MESES_LONGOS[resultadoAtual.destino.mes - 1]}/{resultadoAtual.destino.ano}):</strong>{' '}
                  <span className="font-mono">{fmtBRL(resultadoAtual.destino.cubTotal)}/m²</span>
                </div>
                <div>
                  <strong>Estado / Projeto:</strong> {resultadoAtual.estado} · {resultadoAtual.projeto}
                </div>
                <div>
                  <strong>Modalidade:</strong> {resultadoAtual.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-slate-100 text-xs">
                {resultadoAtual.formula}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
