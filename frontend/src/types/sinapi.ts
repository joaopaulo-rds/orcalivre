// types/sinapi.ts — Tipos TypeScript para a base SINAPI

export type ModalidadeDesonerado = 'SEM' | 'COM' | 'ISE'

export interface InsumoPreco {
  uf: string
  desonerado: boolean
  precoUnitario: string | null
}

export interface Insumo {
  id: string
  codigo: string
  descricao: string
  unidade: string | null
  fonte: string
  classificacao: string | null
  origemPreco: string | null
  mesReferencia: number | null
  anoReferencia: number | null
  ativo: boolean
  // Campo achatado retornado pela API quando uf é informada
  precoUnitario: string | null
  uf?: string
  // Fallback SP
  precoFallbackSP?: string | null
  usouFallbackSP?: boolean
}

export interface ComposicaoInsumo {
  id: string
  composicaoId: string
  itemCodigo: string
  itemTipo: 'INSUMO' | 'COMPOSICAO'
  itemDescricao: string
  unidade: string
  coeficiente: string
  // Preço unitário do insumo/sub-composição na UF solicitada (enriquecido pelo backend quando uf é informada)
  precoUnitario?: string | null
  usouFallbackSP?: boolean
}

export interface ComposicaoPreco {
  uf: string
  desonerado: boolean
  precoUnitario: string | null
  pctAtribuidoSp?: number | null
}

export interface Composicao {
  id: string
  codigoSinapi: string
  descricao: string
  unidade: string
  classificacao: string | null
  mesReferencia: number
  anoReferencia: number
  ativo: boolean
  // Campo achatado retornado pela API quando uf é informada
  precoUnitario: string | null
  precoTotal?: number | null
  pctAtribuidoSp?: number | null
  uf?: string
  // Fallback SP
  precoFallbackSP?: string | null
  usouFallbackSP?: boolean
  // Relacionamentos (incluídos no detalhe)
  precos?: ComposicaoPreco[]
  itens?: ComposicaoInsumo[]
}

export interface ComparativoUfEstado {
  uf: string
  preco: number | null
  pctAtribuidoSp: number | null
  desvioVsReferenciaPct: number | null
  desvioVsMediaPct: number | null
  ehReferencia: boolean
  ehMenor: boolean
  ehMaior: boolean
}

export interface ComparativoUfSinapi {
  tipo: 'composicoes' | 'insumos'
  codigo: string
  descricao: string
  unidade: string
  classificacao: string | null
  desonerado: boolean
  ufReferencia: string
  precoReferencia: number | null
  resumo: {
    totalUfsComPreco: number
    menor: { uf: string; preco: number } | null
    maior: { uf: string; preco: number } | null
    mediaNacional: number | null
    amplitudePercentual: number | null
  }
  estados: ComparativoUfEstado[]
}

export interface VersaoSinapi {
  id: string
  estado: string
  mesReferencia: number | null
  anoReferencia: number | null
  ativa: boolean
  totalInsumos: number | null
  totalComposicoes: number | null
  status: string
  observacoes: string | null
  executadoEm: string
}

export interface StatsSinapi {
  versao: {
    mes: number
    ano: number
    dataImportacao: string
  } | null
  totalInsumos: number
  totalComposicoes: number
  totalItens: number
  totalPrecos: number
  totalAnalitico: number
}

export interface ImportarPacoteSinapiResultado {
  mes: number
  ano: number
  totalInsumos: number
  totalComposicoes: number
  totalPrecos: number
  totalAnalitico: number
  duracaoMs: number
}

export interface ReleaseSinapiItem {
  nome: string
  tag: string
  mes: number
  ano: number
  tamanhoBytes: number
  downloadUrl: string
  jaImportada: boolean
  publicadaEm: string | null
}

export interface ReleasesSinapiResponse {
  releases: ReleaseSinapiItem[]
  versaoInstalada: {
    id: string
    mes: number | null
    ano: number | null
    executadoEm: string
  } | null
}

export interface PaginaMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface RespostaPaginada<T> {
  data: T[]
  meta: PaginaMeta
}

export const UFS_BRASIL = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA',
  'MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN',
  'RO','RR','RS','SC','SE','SP','TO'
] as const

export const NOMES_UFS: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá',
  BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo',
  GO: 'Goiás', MA: 'Maranhão', MG: 'Minas Gerais', MS: 'Mato Grosso do Sul',
  MT: 'Mato Grosso', PA: 'Pará', PB: 'Paraíba', PE: 'Pernambuco',
  PI: 'Piauí', PR: 'Paraná', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
  RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul', SC: 'Santa Catarina',
  SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins',
}
