// frontend/src/components/indices/AbaReajusteIndices.tsx
// Aba 4 — Calculadora de Reajuste de Orçamentos & Contratos (INCC-M, INCC-DI, IPCA, IGP-M)

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { indicesApi, orcamentosApi, type Orcamento } from '../../lib/api';
import type { ReajusteIndicesResponse } from '../../types/indicesEconomicos';
import { useTheme } from '../../lib/theme';
import {
  MESES_LONGOS,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  getCorIndice,
} from './indicesUtils';

interface AbaReajusteIndicesProps {
  ultimoAno: number;
  ultimoMes: number;
  anoMin: number;
  resultadoAtual: ReajusteIndicesResponse | null;
  onResultado: (r: ReajusteIndicesResponse | null) => void;
  onExportarExcel: () => void;
  onImprimirPdf: () => void;
}

function parseValorBr(raw: string): number {
  const limpo = raw.trim().replace(/[^\d.,]/g, '');
  if (!limpo) return 0;
  const norm = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
}

function formatarValorInput(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function extrairCompetenciaOrcamento(orc: Orcamento): { mes: number; ano: number; origem: string } {
  if (orc.mesReferenceSinapi && orc.anoReferenceSinapi) {
    return {
      mes: orc.mesReferenceSinapi,
      ano: orc.anoReferenceSinapi,
      origem: `Referência SINAPI ${String(orc.mesReferenceSinapi).padStart(2, '0')}/${orc.anoReferenceSinapi}`,
    };
  }
  if (orc.mesReferenceGoinfra && orc.anoReferenceGoinfra) {
    return {
      mes: orc.mesReferenceGoinfra,
      ano: orc.anoReferenceGoinfra,
      origem: `Referência GOINFRA ${String(orc.mesReferenceGoinfra).padStart(2, '0')}/${orc.anoReferenceGoinfra}`,
    };
  }
  const dt = new Date(orc.createdAt);
  const mes = Number.isNaN(dt.getTime()) ? 1 : dt.getUTCMonth() + 1;
  const ano = Number.isNaN(dt.getTime()) ? new Date().getUTCFullYear() : dt.getUTCFullYear();
  return {
    mes,
    ano,
    origem: `Data de criação ${String(mes).padStart(2, '0')}/${ano}`,
  };
}

export default function AbaReajusteIndices({
  ultimoAno,
  ultimoMes,
  anoMin,
  resultadoAtual,
  onResultado,
  onExportarExcel,
  onImprimirPdf,
}: AbaReajusteIndicesProps) {
  const { isDark } = useTheme();
  const [modoOrigem, setModoOrigem] = useState<'livre' | 'orcamento'>('livre');
  const [orcamentoIdSel, setOrcamentoIdSel] = useState<string>('');
  const [notaCompetencia, setNotaCompetencia] = useState<string | null>(null);

  const [valorStr, setValorStr] = useState('250000,00');
  const [mesInicio, setMesInicio] = useState(1);
  const [anoInicio, setAnoInicio] = useState(Math.max(anoMin, ultimoAno - 3));
  const [mesFim, setMesFim] = useState(ultimoMes);
  const [anoFim, setAnoFim] = useState(ultimoAno);

  const [calculando, setCalculando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    setMesFim(ultimoMes);
    setAnoFim(ultimoAno);
  }, [ultimoMes, ultimoAno]);

  const { data: listaOrcs, isLoading: carregandoOrcs } = useQuery({
    queryKey: ['orcamentos-para-reajuste'],
    queryFn: () => orcamentosApi.listar(),
    enabled: modoOrigem === 'orcamento',
    staleTime: 60_000,
  });

  const anosOpcoes: number[] = [];
  for (let a = Math.max(ultimoAno, new Date().getUTCFullYear()); a >= anoMin; a--) {
    anosOpcoes.push(a);
  }

  function handleSelecionarOrcamento(id: string) {
    setOrcamentoIdSel(id);
    setErro(null);
    if (!id) {
      setNotaCompetencia(null);
      return;
    }
    const orc = (listaOrcs?.data ?? []).find((o) => o.id === id);
    if (!orc) return;
    const total = Number(orc.totalComBdi ?? orc.totalSemBdi ?? 0);
    if (total > 0) setValorStr(formatarValorInput(total));
    const comp = extrairCompetenciaOrcamento(orc);
    setMesInicio(comp.mes);
    setAnoInicio(Math.max(anoMin, comp.ano));
    setNotaCompetencia(`Competência preenchida automaticamente (${comp.origem}).`);
  }

  async function handleCalcular(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (modoOrigem === 'orcamento' && !orcamentoIdSel) {
      setErro('Selecione um orçamento salvo para calcular o reajuste.');
      return;
    }

    const vo = parseValorBr(valorStr);
    if (vo <= 0) {
      setErro('Informe um valor original válido maior que zero.');
      return;
    }

    setCalculando(true);
    try {
      const res = await indicesApi.calcularReajuste({
        valorOriginal: vo,
        ...(modoOrigem === 'orcamento' ? { orcamentoId: orcamentoIdSel } : {}),
        mesInicio,
        anoInicio,
        mesFim,
        anoFim,
      });
      onResultado(res);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao calcular reajuste.');
      onResultado(null);
    } finally {
      setCalculando(false);
    }
  }

  async function handleCopiarMemoria() {
    if (!resultadoAtual?.memoriaCalculo) return;
    try {
      await navigator.clipboard.writeText(resultadoAtual.memoriaCalculo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      /* noop */
    }
  }

  return (
    <div className="space-y-4">
      {/* Formulário */}
      <form
        onSubmit={handleCalcular}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-4 no-print"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Calculadora de Reajuste — Orçamentos &amp; Contratos
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Compare o valor atualizado lado a lado pelos 4 índices oficiais: INCC-M, INCC-DI, IPCA e IGP-M.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setModoOrigem('livre');
                setNotaCompetencia(null);
              }}
              className={[
                'px-3 py-1.5 rounded-md font-semibold transition-colors',
                modoOrigem === 'livre'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              Valor Livre
            </button>
            <button
              type="button"
              onClick={() => setModoOrigem('orcamento')}
              className={[
                'px-3 py-1.5 rounded-md font-semibold transition-colors',
                modoOrigem === 'orcamento'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              Puxar de um Orçamento Salvo
            </button>
          </div>
        </div>

        {modoOrigem === 'orcamento' && (
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Selecionar Orçamento
            </label>
            <select
              value={orcamentoIdSel}
              onChange={(e) => handleSelecionarOrcamento(e.target.value)}
              disabled={carregandoOrcs}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--input-text)] focus:border-brand-600 focus:outline-none"
            >
              <option value="">
                {carregandoOrcs ? 'Carregando orçamentos…' : '— Escolha um orçamento —'}
              </option>
              {(listaOrcs?.data ?? []).map((orc) => {
                const total = Number(orc.totalComBdi ?? orc.totalSemBdi ?? 0);
                const cli = orc.cliente?.nome ? ` (${orc.cliente.nome})` : '';
                const num = orc.numeroOrcamento ? `${orc.numeroOrcamento} — ` : '';
                return (
                  <option key={orc.id} value={orc.id}>
                    {`${num}${orc.nome}${cli} · ${fmtBRL(total)}`}
                  </option>
                );
              })}
            </select>
            {notaCompetencia && (
              <p className="text-[11px] text-[var(--text-brand)] mt-1">{notaCompetencia}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Valor Original (R$)
            </label>
            <input
              type="text"
              value={valorStr}
              onChange={(e) => setValorStr(e.target.value)}
              placeholder="250000,00"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm font-mono font-semibold text-[var(--input-text)] focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Competência Inicial
            </label>
            <div className="flex gap-1.5">
              <select
                value={mesInicio}
                onChange={(e) => setMesInicio(Number(e.target.value))}
                className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs text-[var(--input-text)]"
              >
                {MESES_LONGOS.map((m, i) => (
                  <option key={m} value={i + 1}>{m.slice(0, 3)}</option>
                ))}
              </select>
              <select
                value={anoInicio}
                onChange={(e) => setAnoInicio(Number(e.target.value))}
                className="w-20 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs font-mono text-[var(--input-text)]"
              >
                {anosOpcoes.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Competência Final
            </label>
            <div className="flex gap-1.5">
              <select
                value={mesFim}
                onChange={(e) => setMesFim(Number(e.target.value))}
                className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs text-[var(--input-text)]"
              >
                {MESES_LONGOS.map((m, i) => (
                  <option key={m} value={i + 1}>{m.slice(0, 3)}</option>
                ))}
              </select>
              <select
                value={anoFim}
                onChange={(e) => setAnoFim(Number(e.target.value))}
                className="w-20 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-2 text-xs font-mono text-[var(--input-text)]"
              >
                {anosOpcoes.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={calculando}
              className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
            >
              {calculando ? 'Calculando…' : 'Calcular Reajuste'}
            </button>
          </div>
        </div>

        {erro && (
          <div className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-3 py-2 text-xs font-medium text-[var(--red-text)]">
            {erro}
          </div>
        )}
      </form>

      {/* Painel de Resultados */}
      {!resultadoAtual ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-10 text-center text-[var(--text-muted)] shadow-sm">
          <div className="text-sm font-bold text-[var(--text-secondary)] mb-1">Aguardando cálculo</div>
          <p className="text-xs max-w-md mx-auto">
            Informe um valor livre ou selecione um orçamento salvo, escolha as competências inicial e final e clique em{' '}
            <strong>Calcular Reajuste</strong> para comparar os 4 índices lado a lado.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Resumo + Ações */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Comparativo de Reajuste · {fmtPeriodoCurto(resultadoAtual.periodoInicio)} a{' '}
                {fmtPeriodoCurto(resultadoAtual.periodoFim)} ({resultadoAtual.mesesDecorridos}{' '}
                {resultadoAtual.mesesDecorridos === 1 ? 'mês' : 'meses'})
              </div>
              <div className="text-base font-bold text-[var(--text-primary)]">
                Valor Original: <span className="font-mono">{fmtBRL(resultadoAtual.valorOriginal)}</span>
              </div>
              {resultadoAtual.orcamento && (
                <div className="text-xs text-[var(--text-muted)]">
                  Orçamento:{' '}
                  <strong className="text-[var(--text-secondary)]">
                    {resultadoAtual.orcamento.numeroOrcamento
                      ? `${resultadoAtual.orcamento.numeroOrcamento} — `
                      : ''}
                    {resultadoAtual.orcamento.nome}
                  </strong>
                  {resultadoAtual.orcamento.clienteNome
                    ? ` · Cliente: ${resultadoAtual.orcamento.clienteNome}`
                    : ''}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                onClick={handleCopiarMemoria}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                {copiado ? '✓ Copiado!' : 'Copiar Memória de Cálculo'}
              </button>
              <button
                type="button"
                onClick={onExportarExcel}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Exportar Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={onImprimirPdf}
                className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Imprimir / PDF
              </button>
            </div>
          </div>

          {/* 4 Cards Lado a Lado */}
          <div className="ind-reajuste-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {resultadoAtual.resultados.map((r) => {
              const cor = getCorIndice(r.sigla, isDark);
              return (
                <div
                  key={r.sigla}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm flex flex-col gap-1.5"
                  style={{ borderTopWidth: 3, borderTopColor: cor }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[var(--text-primary)]">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ background: cor }}
                      />
                      {r.sigla}
                    </span>
                    <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
                      SGS {r.serieCodigo}
                    </span>
                  </div>

                  {!r.disponivel ? (
                    <div className="mt-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--text-muted)]">
                      {r.motivo}
                    </div>
                  ) : (
                    <>
                      <div className="mt-1">
                        <div className="text-[10.5px] uppercase tracking-wide font-semibold text-[var(--text-muted)]">
                          Valor Corrigido
                        </div>
                        <div className="text-xl font-extrabold font-mono text-[var(--text-primary)] mt-0.5">
                          {fmtBRL(r.valorCorrigido)}
                        </div>
                      </div>
                      <div className="space-y-0.5 text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)]">
                        <div className="flex justify-between">
                          <span className="text-[var(--text-muted)]">Variação</span>
                          <strong className="font-mono text-[var(--text-brand-strong)]">
                            {fmtPct(r.variacaoPct, true)}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text-muted)]">Diferença</span>
                          <strong className="font-mono text-[var(--text-primary)]">
                            {r.diferencaReais >= 0 ? '+' : ''}
                            {fmtBRL(r.diferencaReais)}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text-muted)]">Fator</span>
                          <span className="font-mono">{fmtNum(r.fator, 6)}</span>
                        </div>
                        {r.cagrAnualPct !== null && (
                          <div className="flex justify-between">
                            <span className="text-[var(--text-muted)]">CAGR anual</span>
                            <span className="font-mono">{fmtPct(r.cagrAnualPct, true)}</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Tabela Comparativa Detalhada */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden shadow-sm">
            <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Detalhamento Matemático por Índice
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Índice</th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Fonte / SGS</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Índice Início</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Índice Fim</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Fator</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Var. %</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Diferença (R$)</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Valor Corrigido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {resultadoAtual.resultados.map((r) => (
                    <tr key={r.sigla} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-3.5 py-2.5 font-bold text-[var(--text-primary)] whitespace-nowrap">
                        {r.sigla}
                      </td>
                      <td className="px-3.5 py-2.5 text-[var(--text-muted)] whitespace-nowrap">
                        {r.fonte} · {r.serieCodigo}
                      </td>
                      {!r.disponivel ? (
                        <td colSpan={6} className="px-3.5 py-2.5 text-[var(--text-muted)] italic">
                          {r.motivo}
                        </td>
                      ) : (
                        <>
                          <td className="px-3.5 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                            {fmtNum(r.indiceInicio, 6)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                            {fmtNum(r.indiceFim, 6)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                            {fmtNum(r.fator, 6)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-[var(--text-brand-strong)]">
                            {fmtPct(r.variacaoPct, true)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                            {r.diferencaReais >= 0 ? '+' : ''}
                            {fmtBRL(r.diferencaReais)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[var(--text-primary)]">
                            {fmtBRL(r.valorCorrigido)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Memória de Cálculo */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)] mb-2">
              Memória de Cálculo Oficial
            </div>
            <pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-primary)] leading-relaxed">
              {resultadoAtual.memoriaCalculo}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
