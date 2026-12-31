// pages/Sinapi.tsx — Tela de consulta à base SINAPI
import { useState, useEffect, useCallback } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from 'recharts'
import { sinapiApi } from '../lib/api'
import { useTheme } from '../lib/theme'
import BannerOnboardingSinapi from '../components/BannerOnboardingSinapi'
import type {
  Insumo,
  Composicao,
  ComparativoUfSinapi,
  ComparativoUfEstado,
  StatsSinapi,
} from '../types/sinapi'
import { UFS_BRASIL, NOMES_UFS } from '../types/sinapi'

// ─── Tipos locais ─────────────────────────────────────────────────────────────
type TipoBusca = 'composicoes' | 'insumos'
type AbaDetalhe = 'analitico' | 'comparativo'

interface ItemTabela {
  id: string
  codigo: string
  descricao: string
  unidade: string
  classificacao: string | null
  precoUnitario: string | null
  precoFallbackSP?: string | null
  pctAtribuidoSp?: number | null
  usouFallbackSP?: boolean
  tipo: TipoBusca
  codigoOriginal?: string
}

function formatarPct(val: number, comSinal = false): string {
  const abs = Math.abs(val)
  const num = Number.isInteger(abs)
    ? abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
    : abs.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  if (comSinal) {
    if (val > 0) return `+${num}%`
    if (val < 0) return `-${num}%`
  }
  return `${num}%`
}

function formatarBRL(val: number): string {
  return `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// ─── Badge de fallback SP ─────────────────────────────────────────────────────
function BadgeFallbackSP() {
  return (
    <span
      title="Preço não disponível para este estado. Exibindo referência de SP."
      className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60 cursor-help"
    >
      ref. SP
    </span>
  )
}

// ─── Badge de %AS (Percentual Atribuído de SP) ────────────────────────────────
function BadgePctAtribuidoSp({ pct }: { pct: number }) {
  const labelPct = Number.isInteger(pct)
    ? pct.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
    : pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

  return (
    <span
      title="%AS (Atribuído São Paulo): percentual do custo total desta composição obtido utilizando preços de insumos de SP por indisponibilidade de coleta na UF selecionada (critério oficial Caixa/SINAPI)."
      className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-cyan-50 text-cyan-800 border border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60 cursor-help whitespace-nowrap"
    >
      {labelPct}% atrib. SP
    </span>
  )
}

interface TooltipComparativoProps {
  active?: boolean
  payload?: Array<{ payload: ComparativoUfEstado }>
  ufReferencia: string
}

function TooltipComparativoUf({ active, payload, ufReferencia }: TooltipComparativoProps) {
  if (!active || !payload || payload.length === 0) return null
  const d = payload[0].payload
  if (d.preco === null) return null

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">
        {d.uf} — {NOMES_UFS[d.uf] || d.uf}
        {d.ehReferencia && <span className="ml-1.5 text-cyan-600 dark:text-cyan-400">(Selecionada)</span>}
      </p>
      <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{formatarBRL(d.preco)}</p>
      {d.desvioVsReferenciaPct !== null && !d.ehReferencia && (
        <p className="text-slate-600 dark:text-slate-300 mt-0.5">
          vs. {ufReferencia}: <strong className="font-mono">{formatarPct(d.desvioVsReferenciaPct, true)}</strong>
        </p>
      )}
      {d.desvioVsMediaPct !== null && (
        <p className="text-slate-600 dark:text-slate-300">
          vs. Média: <strong className="font-mono">{formatarPct(d.desvioVsMediaPct, true)}</strong>
        </p>
      )}
      {d.pctAtribuidoSp !== null && d.pctAtribuidoSp > 0 && (
        <p className="text-cyan-700 dark:text-cyan-300 mt-0.5">
          %AS: <strong>{formatarPct(d.pctAtribuidoSp)} atrib. SP</strong>
        </p>
      )}
    </div>
  )
}

// ─── Modal de detalhamento analítico e comparativo entre 27 UFs ───────────────
interface ModalDetalheProps {
  codigo: string
  tipo: TipoBusca
  uf: string
  desonerado: boolean
  onFechar: () => void
}

function ModalDetalhe({ codigo, tipo, uf, desonerado, onFechar }: ModalDetalheProps) {
  const { isDark, isPrinting } = useTheme()
  const ehComposicao = tipo === 'composicoes'
  const [aba, setAba] = useState<AbaDetalhe>(ehComposicao ? 'analitico' : 'comparativo')

  const [composicao, setComposicao] = useState<Composicao | null>(null)
  const [carregando, setCarregando] = useState(ehComposicao)
  const [erro, setErro] = useState<string | null>(null)
  const [precosItens, setPrecosItens] = useState<Record<string, { preco: string | null; fallback: boolean }>>({})
  const [temItensSemPreco, setTemItensSemPreco] = useState(false)

  const [comparativo, setComparativo] = useState<ComparativoUfSinapi | null>(null)
  const [carregandoComp, setCarregandoComp] = useState(false)
  const [erroComp, setErroComp] = useState<string | null>(null)

  useEffect(() => {
    if (!ehComposicao) return
    async function carregar() {
      try {
        setCarregando(true)
        setErro(null)
        const data = await sinapiApi.detalheComposicao(codigo, uf, desonerado)
        setComposicao(data)

        // Preços e flags de fallback SP já vêm enriquecidos em lote pelo backend
        const itens = data.itens ?? []
        const mapa: Record<string, { preco: string | null; fallback: boolean }> = {}
        for (const item of itens) {
          mapa[item.itemCodigo] = {
            preco: item.precoUnitario != null ? String(item.precoUnitario) : null,
            fallback: Boolean(item.usouFallbackSP),
          }
        }
        setTemItensSemPreco(Object.values(mapa).some(v => v.preco === null))
        setPrecosItens(mapa)
      } catch {
        setErro('Erro ao carregar detalhamento')
      } finally {
        setCarregando(false)
      }
    }
    carregar()
  }, [codigo, ehComposicao, uf, desonerado])

  useEffect(() => {
    if (aba !== 'comparativo' || comparativo) return
    async function carregarComparativo() {
      try {
        setCarregandoComp(true)
        setErroComp(null)
        const data = ehComposicao
          ? await sinapiApi.comparativoUfComposicao(codigo, uf, desonerado)
          : await sinapiApi.comparativoUfInsumo(codigo, uf, desonerado)
        setComparativo(data)
      } catch {
        setErroComp('Erro ao carregar comparativo entre estados')
      } finally {
        setCarregandoComp(false)
      }
    }
    carregarComparativo()
  }, [aba, codigo, comparativo, desonerado, ehComposicao, uf])

  const estadosComPreco = (comparativo?.estados ?? []).filter(e => e.preco !== null)
  const exibirColunaPctAs = (comparativo?.estados ?? []).some(e => e.pctAtribuidoSp !== null)
  const tituloModal = ehComposicao
    ? (composicao?.descricao ?? comparativo?.descricao ?? 'Carregando...')
    : (comparativo?.descricao ?? 'Carregando...')
  const unidadeModal = ehComposicao ? (composicao?.unidade ?? comparativo?.unidade) : comparativo?.unidade

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 sm:px-8 py-4">
      <div className="bg-white dark:bg-slate-900 border border-transparent dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-6xl max-h-[88vh] flex flex-col overflow-hidden">
        <div
          className="flex items-start justify-between px-6 py-4 text-white flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div>
            <p className="text-xs font-mono text-white/75 mb-1">
              {ehComposicao ? 'COMPOSIÇÃO' : 'INSUMO'} {codigo} · {desonerado ? 'COM DESONERAÇÃO' : 'SEM DESONERAÇÃO'}
            </p>
            <h2 className="text-base font-semibold text-white leading-snug pr-8">
              {tituloModal}
            </h2>
          </div>
          <button onClick={onFechar} className="text-white/80 hover:text-white text-xl font-bold leading-none mt-1">×</button>
        </div>

        {/* Abas (para composições: Analítico + Comparativo 27 UFs) */}
        {ehComposicao && (
          <div className="flex items-center gap-1 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <button
              type="button"
              onClick={() => setAba('analitico')}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                aba === 'analitico'
                  ? 'border-[#0588A6] text-[#0588A6] dark:text-cyan-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              Detalhamento Analítico
            </button>
            <button
              type="button"
              onClick={() => setAba('comparativo')}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                aba === 'comparativo'
                  ? 'border-[#0588A6] text-[#0588A6] dark:text-cyan-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              Comparativo por Estado (27 UFs)
            </button>
          </div>
        )}

        {/* Faixa de resumo */}
        {((aba === 'analitico' && composicao && !carregando) || (aba === 'comparativo' && comparativo && !carregandoComp)) && (
          <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm flex-shrink-0">
            <span className="text-slate-500 dark:text-slate-400">
              Unidade: <strong className="text-slate-700 dark:text-slate-200">{unidadeModal || '—'}</strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Estado ref.: <strong className="text-slate-700 dark:text-slate-200">{uf} — {NOMES_UFS[uf] || uf}</strong>
            </span>
            {aba === 'analitico' && composicao && (
              <span className="text-slate-500 dark:text-slate-400 inline-flex items-center flex-wrap">
                Custo total:{' '}
                <strong className="ml-1 text-emerald-700 dark:text-emerald-400 text-base">
                  {composicao.precoTotal ? formatarBRL(Number(composicao.precoTotal)) : '—'}
                </strong>
                {composicao.usouFallbackSP && <BadgeFallbackSP />}
                {!composicao.usouFallbackSP && composicao.pctAtribuidoSp != null && composicao.pctAtribuidoSp > 0 && (
                  <BadgePctAtribuidoSp pct={composicao.pctAtribuidoSp} />
                )}
              </span>
            )}
            {aba === 'comparativo' && comparativo && (
              <span className="text-slate-500 dark:text-slate-400">
                Preço em {uf}:{' '}
                <strong className="text-[#0588A6] dark:text-cyan-400 text-base">
                  {comparativo.precoReferencia !== null ? formatarBRL(comparativo.precoReferencia) : 'Não coletado'}
                </strong>
              </span>
            )}
          </div>
        )}

        {/* ── Aba 1: Detalhamento Analítico ── */}
        {aba === 'analitico' && (
          <>
            {carregando && (
              <div className="flex-1 flex items-center justify-center p-8 text-slate-400">Carregando detalhamento...</div>
            )}
            {erro && (
              <div className="flex-1 flex items-center justify-center p-8 text-red-500">{erro}</div>
            )}
            {composicao && !carregando && (
              <>
                {temItensSemPreco && (
                  <div className="px-6 py-3 bg-amber-50 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
                    <span className="text-amber-500 text-lg leading-none mt-0.5">⚠️</span>
                    <div className="text-sm">
                      <p className="font-medium text-amber-800 dark:text-amber-300">
                        Composição com itens sem preço na base SINAPI
                      </p>
                      <p className="text-amber-700 dark:text-amber-200/90 mt-0.5">
                        Um ou mais insumos desta composição não têm preço coletado na base SINAPI (nem para {uf}, nem para SP).
                        O custo total exibido pode estar incompleto. Caso utilize esta composição em um orçamento,
                        os preços faltantes poderão ser inseridos manualmente diretamente no orçamento —
                        sem alterar a base de dados SINAPI.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-auto p-4">
                  {composicao.itens && composicao.itens.length > 0 ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-400 uppercase border-b border-slate-200 dark:border-slate-700">
                          <th className="pb-2 pr-3 font-medium">Tipo</th>
                          <th className="pb-2 pr-3 font-medium">Código</th>
                          <th className="pb-2 pr-3 font-medium">Descrição</th>
                          <th className="pb-2 pr-3 font-medium text-center">Und</th>
                          <th className="pb-2 pr-3 font-medium text-right">Coeficiente</th>
                          <th className="pb-2 pr-3 font-medium text-right">R$/Un</th>
                          <th className="pb-2 font-medium text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {composicao.itens.map(item => (
                          <tr key={item.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="py-2 pr-3">
                              <span className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium ${
                                item.itemTipo === 'INSUMO' ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300'
                              }`}>
                                {item.itemTipo === 'INSUMO' ? 'Insumo' : 'Composição'}
                              </span>
                            </td>
                            <td className="py-2 pr-3 font-mono text-xs text-slate-500 dark:text-slate-400">{item.itemCodigo}</td>
                            <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{item.itemDescricao}</td>
                            <td className="py-2 pr-3 text-center text-slate-500 dark:text-slate-400">{item.unidade}</td>
                            <td className="py-2 pr-3 text-right font-mono text-slate-600 dark:text-slate-300">
                              {Number(item.coeficiente).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                            </td>
                            <td className="py-2 pr-3 text-right text-sm">
                              {precosItens[item.itemCodigo] !== undefined ? (
                                precosItens[item.itemCodigo].preco ? (
                                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                                    {formatarBRL(Number(precosItens[item.itemCodigo].preco))}
                                  </span>
                                ) : <span className="text-slate-400 dark:text-slate-400">—</span>
                              ) : <span className="text-slate-400 dark:text-slate-400 text-xs">...</span>}
                            </td>
                            <td className="py-2 text-right text-sm">
                              {precosItens[item.itemCodigo]?.preco && item.coeficiente ? (
                                <span className={precosItens[item.itemCodigo].fallback ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-emerald-700 dark:text-emerald-400 font-medium'}>
                                  {formatarBRL(Number(precosItens[item.itemCodigo].preco) * Number(item.coeficiente))}
                                  {precosItens[item.itemCodigo].fallback && <BadgeFallbackSP />}
                                </span>
                              ) : <span className="text-slate-400 dark:text-slate-400">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-center text-slate-400 py-8">Detalhamento analítico não disponível.</p>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* ── Aba 2: Comparativo por Estado (27 UFs) ── */}
        {aba === 'comparativo' && (
          <>
            {carregandoComp && (
              <div className="flex-1 flex items-center justify-center p-8 text-slate-400">
                Carregando comparativo entre os 27 estados...
              </div>
            )}
            {erroComp && (
              <div className="flex-1 flex items-center justify-center p-8 text-red-500">{erroComp}</div>
            )}
            {comparativo && !carregandoComp && (
              <div className="flex-1 overflow-auto p-5 space-y-5">
                {/* 3 Cards Resumo */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      Menor Preço
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-emerald-800 dark:text-emerald-300">
                      {comparativo.resumo.menor ? formatarBRL(comparativo.resumo.menor.preco) : '—'}
                    </p>
                    <p className="text-xs text-emerald-700/90 dark:text-emerald-300/80 mt-0.5">
                      {comparativo.resumo.menor
                        ? `${comparativo.resumo.menor.uf} — ${NOMES_UFS[comparativo.resumo.menor.uf] || comparativo.resumo.menor.uf}`
                        : 'Sem preços disponíveis'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Média Nacional
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-800 dark:text-slate-100">
                      {comparativo.resumo.mediaNacional !== null ? formatarBRL(comparativo.resumo.mediaNacional) : '—'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {comparativo.resumo.totalUfsComPreco}/27 UFs
                      {comparativo.resumo.amplitudePercentual !== null
                        ? ` · amplitude +${comparativo.resumo.amplitudePercentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 p-3.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">
                      Maior Preço
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-amber-800 dark:text-amber-300">
                      {comparativo.resumo.maior ? formatarBRL(comparativo.resumo.maior.preco) : '—'}
                    </p>
                    <p className="text-xs text-amber-700/90 dark:text-amber-300/80 mt-0.5">
                      {comparativo.resumo.maior
                        ? `${comparativo.resumo.maior.uf} — ${NOMES_UFS[comparativo.resumo.maior.uf] || comparativo.resumo.maior.uf}`
                        : 'Sem preços disponíveis'}
                    </p>
                  </div>
                </div>

                {/* Gráfico de Barras (Recharts) */}
                {estadosComPreco.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Distribuição de preços por UF (ordenado do menor ao maior)
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#0588A6]" /> UF selecionada ({uf})
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Menor
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Maior
                        </span>
                      </div>
                    </div>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={estadosComPreco} margin={{ top: 8, right: 12, left: 8, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} vertical={false} />
                          <XAxis
                            dataKey="uf"
                            tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }}
                            axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={72}
                            tickFormatter={(v: number) => `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`}
                          />
                          <Tooltip
                            content={<TooltipComparativoUf ufReferencia={comparativo.ufReferencia} />}
                            cursor={{ fill: isDark ? 'rgba(148,163,184,0.1)' : 'rgba(15,23,42,0.05)' }}
                          />
                          {comparativo.resumo.mediaNacional !== null && (
                            <ReferenceLine
                              y={comparativo.resumo.mediaNacional}
                              stroke={isDark ? '#38bdf8' : '#0284c7'}
                              strokeDasharray="4 4"
                              label={{
                                value: `Média`,
                                position: 'insideTopRight',
                                fill: isDark ? '#38bdf8' : '#0284c7',
                                fontSize: 10,
                              }}
                            />
                          )}
                          <Bar dataKey="preco" radius={[4, 4, 0, 0]} isAnimationActive={!isPrinting}>
                            {estadosComPreco.map((entry) => {
                              let fill = isDark ? '#475569' : '#94a3b8'
                              if (entry.ehReferencia) fill = '#0588A6'
                              else if (entry.ehMenor) fill = '#10b981'
                              else if (entry.ehMaior) fill = '#f59e0b'
                              return <Cell key={entry.uf} fill={fill} />
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Tabela ordenada das 27 UFs */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 pl-4 pr-2 font-medium w-10">#</th>
                        <th className="py-2.5 px-3 font-medium">Estado</th>
                        <th className="py-2.5 px-3 font-medium text-right">Preço (R$)</th>
                        <th className="py-2.5 px-3 font-medium text-right">vs. {comparativo.ufReferencia}</th>
                        <th className="py-2.5 px-3 font-medium text-right">vs. Média</th>
                        {exibirColunaPctAs && (
                          <th className="py-2.5 pl-3 pr-4 font-medium text-right" title="%AS (Atribuído São Paulo)">%AS</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {comparativo.estados.map((row, idx) => (
                        <tr
                          key={row.uf}
                          className={`border-b border-slate-100 dark:border-slate-800 last:border-0 ${
                            row.ehReferencia
                              ? 'bg-cyan-50/70 dark:bg-cyan-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2 pl-4 pr-2 font-mono text-xs text-slate-400">
                            {row.preco !== null ? idx + 1 : '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-200">
                            <span className="font-mono font-semibold mr-2">{row.uf}</span>
                            <span className="text-slate-500 dark:text-slate-400">{NOMES_UFS[row.uf] || row.uf}</span>
                            {row.ehReferencia && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[11px] font-medium bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300">
                                Selecionada
                              </span>
                            )}
                            {row.ehMenor && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[11px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                                Menor
                              </span>
                            )}
                            {row.ehMaior && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[11px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                                Maior
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-medium">
                            {row.preco !== null ? (
                              <span className={row.ehReferencia ? 'text-[#0588A6] dark:text-cyan-300 font-bold' : 'text-slate-800 dark:text-slate-100'}>
                                {formatarBRL(row.preco)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-xs">
                            {row.desvioVsReferenciaPct !== null ? (
                              <span className={
                                row.ehReferencia
                                  ? 'text-slate-400'
                                  : row.desvioVsReferenciaPct < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : row.desvioVsReferenciaPct > 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-500'
                              }>
                                {row.ehReferencia ? 'ref.' : formatarPct(row.desvioVsReferenciaPct, true)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-xs">
                            {row.desvioVsMediaPct !== null ? (
                              <span className={
                                row.desvioVsMediaPct < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : row.desvioVsMediaPct > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500'
                              }>
                                {formatarPct(row.desvioVsMediaPct, true)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          {exibirColunaPctAs && (
                            <td className="py-2 pl-3 pr-4 text-right font-mono text-xs">
                              {row.pctAtribuidoSp !== null && row.pctAtribuidoSp > 0 ? (
                                <span className="text-cyan-700 dark:text-cyan-300 font-medium">
                                  {formatarPct(row.pctAtribuidoSp)}
                                </span>
                              ) : (
                                <span className="text-slate-400">{row.pctAtribuidoSp === 0 ? '0%' : '—'}</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end flex-shrink-0">
          <button onClick={onFechar} className="px-4 py-2 text-sm rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium">
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Componente principal ─────────────────────────────────────────────────────
export default function Sinapi() {
  const [tipoBusca, setTipoBusca] = useState<TipoBusca>('composicoes')
  const [busca, setBusca] = useState('')
  const [naoContem, setNaoContem] = useState('')
  const [uf, setUf] = useState('GO')
  const [desonerado, setDesonerado] = useState(false)
  const [page, setPage] = useState(1)
  const [itens, setItens] = useState<ItemTabela[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [carregando, setCarregando] = useState(false)
  const [buscaFeita, setBuscaFeita] = useState(false)
  const [stats, setStats] = useState<StatsSinapi | null>(null)
  const [itemDetalhe, setItemDetalhe] = useState<{ codigo: string; tipo: TipoBusca } | null>(null)

  const LIMIT = 40

  useEffect(() => {
    sinapiApi.stats().then(setStats).catch(() => null)
  }, [])

  const executarBusca = useCallback(async (pagina = 1) => {
    setCarregando(true)
    setBuscaFeita(true)
    try {
      if (tipoBusca === 'insumos') {
        const resp = await sinapiApi.buscarInsumos({
          busca: busca || undefined,
          uf,
          desonerado,
          naoContem: naoContem || undefined,
          page: pagina,
          limit: LIMIT,
        })

        const itensComFallback: ItemTabela[] = resp.data.map((insumo: Insumo) => ({
          id: insumo.id,
          codigo: insumo.codigo,
          descricao: insumo.descricao,
          unidade: insumo.unidade ?? '—',
          classificacao: insumo.classificacao,
          precoUnitario: insumo.precoUnitario,
          precoFallbackSP: insumo.precoFallbackSP ?? null,
          usouFallbackSP: Boolean(insumo.usouFallbackSP),
          tipo: 'insumos' as TipoBusca,
        }))

        setItens(itensComFallback)
        setTotal(resp.meta.total)
        setTotalPages(resp.meta.totalPages)
      } else {
        const resp = await sinapiApi.buscarComposicoes({
          busca: busca || undefined,
          uf,
          desonerado,
          naoContem: naoContem || undefined,
          page: pagina,
          limit: LIMIT,
        })

        const itensComFallback: ItemTabela[] = resp.data.map((comp: Composicao) => ({
          id: comp.id,
          codigo: comp.codigoSinapi,
          descricao: comp.descricao,
          unidade: comp.unidade,
          classificacao: comp.classificacao,
          precoUnitario: comp.precoUnitario,
          precoFallbackSP: comp.precoFallbackSP ?? null,
          pctAtribuidoSp: comp.pctAtribuidoSp ?? null,
          usouFallbackSP: Boolean(comp.usouFallbackSP),
          tipo: 'composicoes' as TipoBusca,
          codigoOriginal: comp.codigoSinapi,
        }))

        setItens(itensComFallback)
        setTotal(resp.meta.total)
        setTotalPages(resp.meta.totalPages)
      }
    } catch {
      setItens([])
    } finally {
      setCarregando(false)
    }
  }, [busca, naoContem, uf, desonerado, tipoBusca])

  useEffect(() => {
    if (buscaFeita) executarBusca(page)
  }, [page])

  function handleBuscar() {
    setPage(1)
    executarBusca(1)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleBuscar()
  }

  function formatarPreco(item: ItemTabela): { valor: string; fallback: boolean } {
    const preco = item.precoUnitario ?? item.precoFallbackSP
    if (!preco) return { valor: '—', fallback: false }
    return {
      valor: `R$ ${Number(preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      fallback: item.usouFallbackSP ?? false,
    }
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950">

      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Dados</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Base SINAPI</div>
          {stats?.versao && (
            <span className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full whitespace-nowrap">
              Ref. {stats.versao.mes.toString().padStart(2,'0')}/{stats.versao.ano} ·{' '}
              {stats.totalInsumos.toLocaleString('pt-BR')} ins. ·{' '}
              {stats.totalComposicoes.toLocaleString('pt-BR')} comp.
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <div className="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1 flex items-center gap-2 whitespace-nowrap">
            <span className="font-semibold text-slate-700 dark:text-slate-200">{NOMES_UFS[uf]}</span>
            <span className="text-slate-400 dark:text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400">{desonerado ? 'Com desoneração' : 'Sem desoneração'}</span>
          </div>
        </div>
      </div>

      {/* Banner de primeiro uso quando ainda não há SINAPI importado */}
      <div className="px-6 pt-3 bg-slate-50 dark:bg-slate-950">
        <BannerOnboardingSinapi />
      </div>

      {/* Filtros — 2 linhas */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 px-6 py-4 space-y-3">

        {/* Linha 1: Tipo de busca + Estado + Modalidade */}
        <div className="flex flex-wrap gap-3 items-center">
          <div>
            <label className="block text-xs text-slate-400 mb-1">&nbsp;</label>
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            <button
              onClick={() => { setTipoBusca('composicoes'); setItens([]); setBuscaFeita(false) }}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                tipoBusca === 'composicoes' ? 'bg-[#0588A6] text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Composições
            </button>
            <button
              onClick={() => { setTipoBusca('insumos'); setItens([]); setBuscaFeita(false) }}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                tipoBusca === 'insumos' ? 'bg-[#0588A6] text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Insumos
            </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Estado</label>
            <select
              value={uf}
              onChange={e => setUf(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              {UFS_BRASIL.map(sigla => (
                <option key={sigla} value={sigla}>{sigla} — {NOMES_UFS[sigla]}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Modalidade</label>
            <select
              value={desonerado ? 'com' : 'sem'}
              onChange={e => setDesonerado(e.target.value === 'com')}
              className="min-w-[160px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="sem">Sem desoneração</option>
              <option value="com">Com desoneração</option>
            </select>
          </div>
        </div>

        {/* Linha 2: Busca + Não contém + Botão */}
        <div className="flex gap-3 items-center">
          <input
            type="text"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={tipoBusca === 'composicoes'
              ? 'Buscar composição (ex: alvenaria, concreto, revestimento...)'
              : 'Buscar insumo (ex: cimento, areia, pedreiro...)'}
            className="flex-1 px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
          />
          <input
            type="text"
            value={naoContem}
            onChange={e => setNaoContem(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Não contém (ex: telefônica, demolição...)"
            className="flex-1 px-3 py-2 text-sm border border-red-200 dark:border-red-800/70 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
          />
          <button
            onClick={handleBuscar}
            disabled={carregando}
            className="px-6 py-2 text-sm font-medium bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
          >
            {carregando ? 'Buscando...' : 'Buscar'}
          </button>
        </div>
      </div>

      {/* Área de resultados — scroll aqui, sem padding vertical */}
      <div className="flex-1 overflow-auto">

        {/* Estado inicial */}
        {!buscaFeita && !carregando && (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <svg className="w-12 h-12 mb-3 text-slate-200 dark:text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Pesquise na base SINAPI</p>
            <p className="text-xs mt-1 text-slate-400">Digite um termo e clique em Buscar — ou pressione Enter</p>
            <div className="mt-4 flex gap-2 flex-wrap justify-center">
              {['alvenaria','concreto','revestimento','fundação','elétrica'].map(sugestao => (
                <button
                  key={sugestao}
                  onClick={() => setBusca(sugestao)}
                  className="px-3 py-1 text-xs rounded-full border border-cyan-200 dark:border-cyan-800/70 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 transition-colors"
                >
                  {sugestao}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Carregando */}
        {carregando && (
          <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
            Buscando na base SINAPI...
          </div>
        )}

        {/* Sem resultados */}
        {buscaFeita && !carregando && itens.length === 0 && (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <p className="text-sm">Nenhum resultado encontrado</p>
            <p className="text-xs mt-1">Tente outros termos de busca</p>
          </div>
        )}

        {/* Tabela de resultados */}
        {!carregando && itens.length > 0 && (
          <>
            {/* Contador — com padding lateral */}
            <div className="flex items-center justify-between px-6 pt-4 pb-2">
              <p className="text-xs text-slate-400">
                <strong className="text-slate-600 dark:text-slate-200">{total.toLocaleString('pt-BR')}</strong> resultados encontrados
                {total > LIMIT && ` — exibindo página ${page} de ${totalPages}`}
              </p>
              {itens.some(i => i.usouFallbackSP) && (
                <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-400"></span>
                  Itens com <strong>ref. SP</strong>: preço de referência de São Paulo (sem coleta em {NOMES_UFS[uf]})
                </p>
              )}
            </div>

            {/* Tabela sem padding lateral — ocupa toda a largura */}
            <div className="mx-6 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[700px] text-sm" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
                <thead>
                  <tr className="text-left text-xs text-slate-400 uppercase">
                    <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Código</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Descrição</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-center">Und</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">Classificação</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 text-right">R$/Un</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map(item => {
                    const preco = formatarPreco(item)
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setItemDetalhe({ codigo: item.codigo, tipo: item.tipo })}
                        className="border-b border-slate-100 dark:border-slate-800 last:border-0 transition-colors hover:bg-cyan-50 dark:hover:bg-slate-800/70 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">{item.codigo}</td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200 max-w-md">
                          <span className="line-clamp-2">{item.descricao}</span>
                          <span className="text-xs text-cyan-500 dark:text-cyan-400 mt-0.5 block font-medium">
                            {tipoBusca === 'composicoes'
                              ? 'Clique para ver detalhamento e comparativo (27 UFs) →'
                              : 'Clique para comparar preços nos 27 estados →'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500 dark:text-slate-400">{item.unidade}</td>
                        <td className="px-4 py-3 text-xs text-slate-400">{item.classificacao ?? '—'}</td>
                        <td className="px-4 py-3 text-right font-medium">
                          <div className="inline-flex items-center justify-end flex-wrap gap-y-1">
                            <span className={preco.fallback ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                              {preco.valor}
                            </span>
                            {preco.fallback && <BadgeFallbackSP />}
                            {!preco.fallback && item.pctAtribuidoSp != null && item.pctAtribuidoSp > 0 && (
                              <BadgePctAtribuidoSp pct={item.pctAtribuidoSp} />
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Paginação sticky no rodapé */}
      {!carregando && totalPages > 1 && (
        <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-center gap-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            ← Anterior
          </button>
          <span className="text-sm text-slate-500 dark:text-slate-400">{page} / {totalPages}</span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Próxima →
          </button>
        </div>
      )}

      {/* Modal de detalhe / comparativo 27 UFs */}
      {itemDetalhe && (
        <ModalDetalhe
          codigo={itemDetalhe.codigo}
          tipo={itemDetalhe.tipo}
          uf={uf}
          desonerado={desonerado}
          onFechar={() => setItemDetalhe(null)}
        />
      )}
    </div>
  )
}
