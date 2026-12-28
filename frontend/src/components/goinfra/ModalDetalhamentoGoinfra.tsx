// src/components/goinfra/ModalDetalhamentoGoinfra.tsx
// Modal analítico reutilizável da Base Oficial GOINFRA (Obras Civis — GO)
import { useState, useEffect } from 'react';
import { goinfraApi } from '../../lib/api';
import type { GoinfraComposicaoDetalhe } from '../../types/goinfra';

function fmtBRL(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtCoef(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

function fmtPct(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export interface ModalDetalhamentoGoinfraProps {
  codigo: string;
  desonerado: boolean;
  onFechar: () => void;
}

export default function ModalDetalhamentoGoinfra({
  codigo,
  desonerado,
  onFechar,
}: ModalDetalhamentoGoinfraProps) {
  const [composicao, setComposicao] = useState<GoinfraComposicaoDetalhe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        setCarregando(true);
        setErro(null);
        const data = await goinfraApi.detalheComposicao(codigo, desonerado);
        if (ativo) setComposicao(data);
      } catch {
        if (ativo) setErro('Erro ao carregar detalhamento analítico da composição GOINFRA.');
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    carregar();
    return () => { ativo = false; };
  }, [codigo, desonerado]);

  const somaB = composicao
    ? (composicao.totalMaoObra ?? composicao.itensMaoDeObra.reduce((a, i) => a + (i.subtotal ?? 0), 0))
    : 0;
  const somaC = composicao
    ? (composicao.totalMaterial ?? composicao.itensMateriais.reduce((a, i) => a + (i.subtotal ?? 0), 0))
    : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm px-6 py-4" onClick={onFechar}>
      <div
        className="bg-white dark:bg-slate-900 border border-transparent dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-6xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div
          className="flex items-start justify-between px-6 py-4 text-white flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="min-w-0 pr-6">
            <p className="text-xs font-mono text-white/80 mb-1">
              GOINFRA · COMPOSIÇÃO {codigo}
            </p>
            <h2 className="text-base font-semibold text-white leading-snug">
              {composicao?.descricao ?? 'Carregando...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="text-white/80 hover:text-white text-2xl font-bold leading-none mt-0.5 cursor-pointer"
          >
            ×
          </button>
        </div>

        {carregando && (
          <div className="flex-1 flex items-center justify-center p-10 text-slate-400 text-sm">
            Carregando detalhamento analítico...
          </div>
        )}
        {erro && (
          <div className="flex-1 flex items-center justify-center p-10 text-red-500 text-sm">
            {erro}
          </div>
        )}

        {composicao && !carregando && !erro && (
          <>
            {/* Barra resumo */}
            <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="text-slate-500 dark:text-slate-400">
                Unidade: <strong className="text-slate-700 dark:text-slate-200">{composicao.unidade}</strong>
              </span>
              {composicao.grupo && (
                <span className="text-slate-500 dark:text-slate-400">
                  Grupo: <strong className="text-slate-700 dark:text-slate-200">{composicao.grupo}</strong>
                </span>
              )}
              <span className="text-slate-500 dark:text-slate-400">
                Modalidade:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Material: <strong className="text-slate-700 dark:text-slate-200">{fmtBRL(composicao.totalMaterial)}</strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Mão de Obra: <strong className="text-slate-700 dark:text-slate-200">{fmtBRL(composicao.totalMaoObra)}</strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Custo total:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400 text-base">
                  {fmtBRL(composicao.precoTotal)}
                </strong>
              </span>
            </div>

            <div className="flex-1 overflow-auto p-5 space-y-6">
              {/* Seção (B) Mão de Obra */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                  (B) Mão de Obra ({composicao.itensMaoDeObra.length})
                </h3>
                {composicao.itensMaoDeObra.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2.5 px-3 font-semibold">Código</th>
                          <th className="py-2.5 px-3 font-semibold">Função</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Salário Base</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Encargos %</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Sal/Hora</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Consumo (h)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {composicao.itensMaoDeObra.map((item) => (
                          <tr
                            key={item.id}
                            className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-2 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">{item.itemCodigo}</td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{item.itemDescricao}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtBRL(item.salarioBase)}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtPct(item.encargos)}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtBRL(item.precoUnitario)}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtCoef(item.coeficiente)}</td>
                            <td className="py-2 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400">{fmtBRL(item.subtotal)}</td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 dark:bg-slate-800/80 font-semibold">
                          <td colSpan={6} className="py-2 px-3 text-right text-xs uppercase text-slate-600 dark:text-slate-300">
                            (B) Total Mão de Obra
                          </td>
                          <td className="py-2 px-3 text-right text-slate-900 dark:text-slate-100">
                            {fmtBRL(somaB)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-2">Sem itens de mão de obra nesta composição.</p>
                )}
              </div>

              {/* Seção (C) Materiais */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                  (C) Materiais ({composicao.itensMateriais.length})
                </h3>
                {composicao.itensMateriais.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2.5 px-3 font-semibold">Código</th>
                          <th className="py-2.5 px-3 font-semibold">Descrição</th>
                          <th className="py-2.5 px-3 font-semibold text-center">Und</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Preço Unit.</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Consumo</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {composicao.itensMateriais.map((item) => (
                          <tr
                            key={item.id}
                            className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-2 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">{item.itemCodigo}</td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{item.itemDescricao}</td>
                            <td className="py-2 px-3 text-center text-slate-500 dark:text-slate-400">{item.unidade}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtBRL(item.precoUnitario)}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtCoef(item.coeficiente)}</td>
                            <td className="py-2 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400">{fmtBRL(item.subtotal)}</td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 dark:bg-slate-800/80 font-semibold">
                          <td colSpan={5} className="py-2 px-3 text-right text-xs uppercase text-slate-600 dark:text-slate-300">
                            (C) Total Materiais
                          </td>
                          <td className="py-2 px-3 text-right text-slate-900 dark:text-slate-100">
                            {fmtBRL(somaC)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-2">Sem materiais nesta composição.</p>
                )}
              </div>

              {composicao.itensOutros.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                    Outros Itens ({composicao.itensOutros.length})
                  </h3>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
                    <table className="w-full min-w-[600px] text-sm">
                      <tbody>
                        {composicao.itensOutros.map((item) => (
                          <tr key={item.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                            <td className="py-2 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">{item.itemCodigo}</td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{item.itemDescricao}</td>
                            <td className="py-2 px-3 text-center text-slate-500 dark:text-slate-400">{item.unidade}</td>
                            <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 dark:text-slate-300">{fmtCoef(item.coeficiente)}</td>
                            <td className="py-2 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400">{fmtBRL(item.subtotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end">
          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2 text-sm rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
