// pages/Sinapi.tsx — Tela de consulta à base SINAPI
import { useState, useEffect, useCallback } from 'react'
import { sinapiApi } from '../lib/api'
import type { Insumo, Composicao, StatsSinapi } from '../types/sinapi'
import { UFS_BRASIL, NOMES_UFS } from '../types/sinapi'

// ─── Tipos locais ─────────────────────────────────────────────────────────────
type TipoBusca = 'composicoes' | 'insumos'

interface ItemTabela {
  id: string
  codigo: string
  descricao: string
  unidade: string
  classificacao: string | null
  precoUnitario: string | null
  precoFallbackSP?: string | null
  usouFallbackSP?: boolean
  tipo: TipoBusca
  codigoOriginal?: string
}

// ─── Badge de fallback SP ─────────────────────────────────────────────────────
function BadgeFallbackSP() {
  return (
    <span
      title="Preço não disponível para este estado. Exibindo referência de SP."
      className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200 cursor-help"
    >
      ref. SP
    </span>
  )
}

// ─── Modal de detalhamento analítico ─────────────────────────────────────────
interface ModalDetalheProps {
  codigo: string
  uf: string
  desonerado: boolean
  onFechar: () => void
}

function ModalDetalhe({ codigo, uf, desonerado, onFechar }: ModalDetalheProps) {
  const [composicao, setComposicao] = useState<Composicao | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [precosItens, setPrecosItens] = useState<Record<string, { preco: string | null; fallback: boolean }>>({})
  const [temItensSemPreco, setTemItensSemPreco] = useState(false)

  useEffect(() => {
    async function buscarPrecosItens(itens: NonNullable<Composicao['itens']>, ufBusca: string) {
      if (!itens || itens.length === 0) return
      const mapa: Record<string, { preco: string | null; fallback: boolean }> = {}

      await Promise.all(itens.map(async (item) => {
        try {
          let precoEncontrado: string | null = null
          let usouFallback = false

          if (item.itemTipo === 'INSUMO') {
            // Busca por código EXATO no estado selecionado
            const insumo = await sinapiApi.buscarInsumoPorCodigo(item.itemCodigo, ufBusca, desonerado)
            precoEncontrado = insumo?.precoUnitario ?? null

            // Fallback SP se não tiver preço no estado
            if (!precoEncontrado && ufBusca !== 'SP') {
              const insumoSP = await sinapiApi.buscarInsumoPorCodigo(item.itemCodigo, 'SP', desonerado)
              if (insumoSP?.precoUnitario) {
                precoEncontrado = insumoSP.precoUnitario
                usouFallback = true
              }
            }
          } else {
            // Composição filha — busca por detalhe (já usa código exato na rota)
            try {
              const comp = await sinapiApi.detalheComposicao(item.itemCodigo, ufBusca, desonerado)
              const preco = comp.precoTotal ?? comp.precoUnitario
              precoEncontrado = preco ? String(preco) : null
            } catch { precoEncontrado = null }

            // Fallback SP para composição filha
            if (!precoEncontrado && ufBusca !== 'SP') {
              try {
                const compSP = await sinapiApi.detalheComposicao(item.itemCodigo, 'SP', desonerado)
                const precoSP = compSP.precoTotal ?? compSP.precoUnitario
                if (precoSP) {
                  precoEncontrado = String(precoSP)
                  usouFallback = true
                }
              } catch { /* sem preço nem em SP */ }
            }
          }

          mapa[item.itemCodigo] = { preco: precoEncontrado, fallback: usouFallback }
        } catch {
          mapa[item.itemCodigo] = { preco: null, fallback: false }
        }
      }))

      const algumSemPreco = Object.values(mapa).some(v => v.preco === null)
      setTemItensSemPreco(algumSemPreco)
      setPrecosItens(mapa)
    }

    async function carregar() {
      try {
        setCarregando(true)
        const data = await sinapiApi.detalheComposicao(codigo, uf, desonerado)
        if (!data.precoTotal && uf !== 'SP') {
          const dataSP = await sinapiApi.detalheComposicao(codigo, 'SP', desonerado)
          setComposicao({
            ...data,
            precoTotal: dataSP.precoTotal,
            precoFallbackSP: String(dataSP.precoTotal ?? ''),
            usouFallbackSP: true,
          })
        } else {
          setComposicao(data)
        }
        // Buscar preços no estado selecionado, com fallback SP
        await buscarPrecosItens(data.itens ?? [], uf)
      } catch {
        setErro('Erro ao carregar detalhamento')
      } finally {
        setCarregando(false)
      }
    }
    carregar()
  }, [codigo, uf, desonerado])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-8 py-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[85vh] flex flex-col">
        <div className="flex items-start justify-between p-6 border-b border-slate-200">
          <div>
            <p className="text-xs font-mono text-slate-400 mb-1">COMPOSIÇÃO {codigo}</p>
            <h2 className="text-base font-semibold text-slate-800 leading-snug pr-8">
              {composicao?.descricao ?? 'Carregando...'}
            </h2>
          </div>
          <button onClick={onFechar} className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none mt-1">×</button>
        </div>

        {carregando && (
          <div className="flex-1 flex items-center justify-center p-8 text-slate-400">Carregando detalhamento...</div>
        )}
        {erro && (
          <div className="flex-1 flex items-center justify-center p-8 text-red-500">{erro}</div>
        )}

        {composicao && !carregando && (
          <>
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-6 text-sm">
              <span className="text-slate-500">Unidade: <strong className="text-slate-700">{composicao.unidade}</strong></span>
              <span className="text-slate-500">Estado: <strong className="text-slate-700">{uf}</strong></span>
              <span className="text-slate-500">
                Custo total:{' '}
                <strong className="text-emerald-700 text-base">
                  {composicao.precoTotal
                    ? `R$ ${Number(composicao.precoTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : '—'}
                </strong>
                {composicao.usouFallbackSP && <BadgeFallbackSP />}
              </span>
            </div>

            {temItensSemPreco && (
              <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex items-start gap-3">
                <span className="text-amber-500 text-lg leading-none mt-0.5">⚠️</span>
                <div className="text-sm">
                  <p className="font-medium text-amber-800">
                    Composição com itens sem preço na base SINAPI
                  </p>
                  <p className="text-amber-700 mt-0.5">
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
                    <tr className="text-left text-xs text-slate-400 uppercase border-b border-slate-200">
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
                      <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-2 pr-3">
                          <span className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium ${
                            item.itemTipo === 'INSUMO' ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'
                          }`}>
                            {item.itemTipo === 'INSUMO' ? 'Insumo' : 'Composição'}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-slate-500">{item.itemCodigo}</td>
                        <td className="py-2 pr-3 text-slate-700">{item.itemDescricao}</td>
                        <td className="py-2 pr-3 text-center text-slate-500">{item.unidade}</td>
                        <td className="py-2 pr-3 text-right font-mono text-slate-600">
                          {Number(item.coeficiente).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}
                        </td>
                        <td className="py-2 pr-3 text-right text-sm">
                          {precosItens[item.itemCodigo] !== undefined ? (
                            precosItens[item.itemCodigo].preco ? (
                              <span className="text-slate-500 font-medium">
                                R$ {Number(precosItens[item.itemCodigo].preco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            ) : <span className="text-slate-300">—</span>
                          ) : <span className="text-slate-300 text-xs">...</span>}
                        </td>
                        <td className="py-2 text-right text-sm">
                          {precosItens[item.itemCodigo]?.preco && item.coeficiente ? (
                            <span className={precosItens[item.itemCodigo].fallback ? 'text-amber-600 font-medium' : 'text-emerald-700 font-medium'}>
                              R$ {(Number(precosItens[item.itemCodigo].preco) * Number(item.coeficiente)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              {precosItens[item.itemCodigo].fallback && <BadgeFallbackSP />}
                            </span>
                          ) : <span className="text-slate-300">—</span>}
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

        <div className="p-4 border-t border-slate-200 flex justify-end">
          <button onClick={onFechar} className="px-4 py-2 text-sm rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium">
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
  const [codigoDetalhe, setCodigoDetalhe] = useState<string | null>(null)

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

        const itensComFallback: ItemTabela[] = []
        const indicesSemPreco: number[] = []

        resp.data.forEach((insumo: Insumo, idx: number) => {
          itensComFallback.push({
            id: insumo.id,
            codigo: insumo.codigo,
            descricao: insumo.descricao,
            unidade: insumo.unidade ?? '—',
            classificacao: insumo.classificacao,
            precoUnitario: insumo.precoUnitario,
            precoFallbackSP: null,
            usouFallbackSP: false,
            tipo: 'insumos' as TipoBusca,
          })
          if (insumo.precoUnitario === null) indicesSemPreco.push(idx)
        })

        if (indicesSemPreco.length > 0 && uf !== 'SP') {
          await Promise.all(
            indicesSemPreco.map(async (idx) => {
              const codigo = itensComFallback[idx].codigo
              const respSP = await sinapiApi.buscarInsumos({ busca: codigo, uf: 'SP', desonerado, limit: 40 })
              const match = respSP.data.find(i => i.codigo === codigo)
              if (match?.precoUnitario) {
                itensComFallback[idx].precoFallbackSP = match.precoUnitario
                itensComFallback[idx].usouFallbackSP = true
              }
            })
          )
        }

        setItens([...itensComFallback])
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

        const itensComFallback: ItemTabela[] = []
        const indicesSemPreco: number[] = []

        resp.data.forEach((comp: Composicao, idx: number) => {
          itensComFallback.push({
            id: comp.id,
            codigo: comp.codigoSinapi,
            descricao: comp.descricao,
            unidade: comp.unidade,
            classificacao: comp.classificacao,
            precoUnitario: comp.precoUnitario,
            precoFallbackSP: null,
            usouFallbackSP: false,
            tipo: 'composicoes' as TipoBusca,
            codigoOriginal: comp.codigoSinapi,
          })
          if (comp.precoUnitario === null) indicesSemPreco.push(idx)
        })

        if (indicesSemPreco.length > 0 && uf !== 'SP') {
          await Promise.all(
            indicesSemPreco.map(async (idx) => {
              try {
                const codigo = itensComFallback[idx].codigo
                const dataSP = await sinapiApi.detalheComposicao(codigo, 'SP', desonerado)
                const precoSP = dataSP.precoTotal ?? dataSP.precoUnitario
                if (precoSP) {
                  itensComFallback[idx].precoFallbackSP = String(precoSP)
                  itensComFallback[idx].usouFallbackSP = true
                }
              } catch {
                // composição sem preço em SP — ignora
              }
            })
          )
        }

        setItens([...itensComFallback])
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
    <div className="flex flex-col h-full bg-slate-50">

      {/* Cabeçalho da página */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-800">Base SINAPI</h1>
            {stats?.versao && (
              <p className="text-xs text-slate-400 mt-0.5">
                Referência {stats.versao.mes.toString().padStart(2,'0')}/{stats.versao.ano} ·{' '}
                {stats.totalInsumos.toLocaleString('pt-BR')} insumos ·{' '}
                {stats.totalComposicoes.toLocaleString('pt-BR')} composições
              </p>
            )}
          </div>
          <div className="text-xs text-right bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <span className="font-semibold text-slate-700 block">{NOMES_UFS[uf]}</span>
            <span className="text-slate-500">{desonerado ? 'Com desoneração' : 'Sem desoneração'}</span>
          </div>
        </div>
      </div>

      {/* Filtros — 2 linhas */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 space-y-3">

        {/* Linha 1: Tipo de busca + Estado + Modalidade */}
        <div className="flex flex-wrap gap-3 items-center">
          <div>
            <label className="block text-xs text-slate-400 mb-1">&nbsp;</label>
            <div className="flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              onClick={() => { setTipoBusca('composicoes'); setItens([]); setBuscaFeita(false) }}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                tipoBusca === 'composicoes' ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Composições
            </button>
            <button
              onClick={() => { setTipoBusca('insumos'); setItens([]); setBuscaFeita(false) }}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                tipoBusca === 'insumos' ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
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
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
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
              className="min-w-[160px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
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
            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
          />
          <input
            type="text"
            value={naoContem}
            onChange={e => setNaoContem(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Não contém (ex: telefônica, demolição...)"
            className="flex-1 px-3 py-2 text-sm border border-red-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
          />
          <button
            onClick={handleBuscar}
            disabled={carregando}
            className="px-6 py-2 text-sm font-medium bg-violet-600 hover:bg-violet-700 disabled:bg-violet-300 text-white rounded-lg transition-colors whitespace-nowrap"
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
            <svg className="w-12 h-12 mb-3 text-slate-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <p className="text-sm font-medium text-slate-500">Pesquise na base SINAPI</p>
            <p className="text-xs mt-1 text-slate-400">Digite um termo e clique em Buscar — ou pressione Enter</p>
            <div className="mt-4 flex gap-2 flex-wrap justify-center">
              {['alvenaria','concreto','revestimento','fundação','elétrica'].map(sugestao => (
                <button
                  key={sugestao}
                  onClick={() => setBusca(sugestao)}
                  className="px-3 py-1 text-xs rounded-full border border-violet-200 text-violet-600 hover:bg-violet-50 transition-colors"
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
                <strong className="text-slate-600">{total.toLocaleString('pt-BR')}</strong> resultados encontrados
                {total > LIMIT && ` — exibindo página ${page} de ${totalPages}`}
              </p>
              {itens.some(i => i.usouFallbackSP) && (
                <p className="text-xs text-amber-600 flex items-center gap-1">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-400"></span>
                  Itens com <strong>ref. SP</strong>: preço de referência de São Paulo (sem coleta em {NOMES_UFS[uf]})
                </p>
              )}
            </div>

            {/* Tabela sem padding lateral — ocupa toda a largura */}
            <div className="mx-6 bg-white rounded-lg border border-slate-200">
              <table className="w-full min-w-[700px] text-sm" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
                <thead>
                  <tr className="text-left text-xs text-slate-400 uppercase">
                    <th className="px-4 py-3 font-medium bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">Código</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">Descrição</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0] text-center">Und</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">Classificação</th>
                    <th className="px-4 py-3 font-medium bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0] text-right">R$/Un</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map(item => {
                    const preco = formatarPreco(item)
                    return (
                      <tr
                        key={item.id}
                        onClick={() => tipoBusca === 'composicoes' ? setCodigoDetalhe(item.codigo) : null}
                        className={`border-b border-slate-100 last:border-0 transition-colors ${
                          tipoBusca === 'composicoes' ? 'hover:bg-violet-50 cursor-pointer' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">{item.codigo}</td>
                        <td className="px-4 py-3 text-slate-700 max-w-md">
                          <span className="line-clamp-2">{item.descricao}</span>
                          {tipoBusca === 'composicoes' && (
                            <span className="text-xs text-violet-500 mt-0.5 block font-medium">
                              Clique para ver detalhamento analítico →
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-500">{item.unidade}</td>
                        <td className="px-4 py-3 text-xs text-slate-400">{item.classificacao ?? '—'}</td>
                        <td className="px-4 py-3 text-right font-medium">
                          <span className={preco.fallback ? 'text-amber-600' : 'text-emerald-700'}>
                            {preco.valor}
                          </span>
                          {preco.fallback && <BadgeFallbackSP />}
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
        <div className="border-t border-slate-200 bg-white px-6 py-3 flex items-center justify-center gap-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 transition-colors"
          >
            ← Anterior
          </button>
          <span className="text-sm text-slate-500">{page} / {totalPages}</span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 transition-colors"
          >
            Próxima →
          </button>
        </div>
      )}

      {/* Modal de detalhe */}
      {codigoDetalhe && (
        <ModalDetalhe
          codigo={codigoDetalhe}
          uf={uf}
          desonerado={desonerado}
          onFechar={() => setCodigoDetalhe(null)}
        />
      )}
    </div>
  )
}
