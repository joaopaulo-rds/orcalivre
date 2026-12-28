// types/goinfra.ts — Tipos TypeScript para a Base Oficial GOINFRA (Obras Civis)

export type GoinfraTipoInsumo = 'MATERIAL' | 'MAO_DE_OBRA';
export type GoinfraTipoItem = 'MAO_DE_OBRA' | 'MATERIAL' | 'COMPOSICAO';

export interface GoinfraInsumo {
  id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  tipo: GoinfraTipoInsumo;
  grupo: string | null;
  salarioBase: number | null;
  encargos: number | null;
  precoUnitario: number | null;
  desonerado: boolean;
  encargosNaoDeson: number | null;
  encargosDeson: number | null;
  precoNaoDesonerado: number | null;
  precoDesonerado: number | null;
  mesReferencia: number;
  anoReferencia: number;
}

export interface GoinfraComposicao {
  id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  grupo: string | null;
  mesReferencia: number;
  anoReferencia: number;
  desonerado: boolean;
  precoMaterial: number | null;
  precoMaoObra: number | null;
  precoUnitario: number | null;
  materialNaoDeson: number | null;
  maoObraNaoDeson: number | null;
  precoNaoDesonerado: number | null;
  materialDeson: number | null;
  maoObraDeson: number | null;
  precoDesonerado: number | null;
}

export interface GoinfraComposicaoItem {
  id: string;
  composicaoId: string;
  itemTipo: GoinfraTipoItem;
  itemCodigo: string;
  itemDescricao: string;
  unidade: string;
  coeficiente: number;
  salarioBase: number | null;
  encargos: number | null;
  precoUnitario: number | null;
  subtotal: number | null;
  precoUnitarioNaoDeson: number | null;
  precoUnitarioDeson: number | null;
  encargosNaoDeson: number | null;
  encargosDeson: number | null;
  ordem: number;
}

export interface GoinfraComposicaoDetalhe {
  id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  grupo: string | null;
  mesReferencia: number;
  anoReferencia: number;
  desonerado: boolean;
  totalMaterial: number | null;
  totalMaoObra: number | null;
  precoTotal: number | null;
  materialNaoDeson: number | null;
  maoObraNaoDeson: number | null;
  precoNaoDesonerado: number | null;
  materialDeson: number | null;
  maoObraDeson: number | null;
  precoDesonerado: number | null;
  itens: GoinfraComposicaoItem[];
  itensMaoDeObra: GoinfraComposicaoItem[];
  itensMateriais: GoinfraComposicaoItem[];
  itensOutros: GoinfraComposicaoItem[];
}

export interface GoinfraGrupos {
  composicoes: string[];
  insumos: string[];
}

export interface VersaoGoinfra {
  id: string;
  mesReferencia: number;
  anoReferencia: number;
  tabelaSemDeson: string | null;
  tabelaComDeson: string | null;
  dataBase: string;
  totalInsumos: number;
  totalComposicoes: number;
  ativa: boolean;
  status: string;
  observacoes: string | null;
  executadoEm: string;
}

export interface StatsGoinfra {
  versao: {
    id: string;
    mes: number;
    ano: number;
    tabelaSemDeson: string | null;
    tabelaComDeson: string | null;
    dataImportacao: string;
  } | null;
  totalInsumos: number;
  totalMateriais: number;
  totalMaoDeObra: number;
  totalComposicoes: number;
  totalItens: number;
  totalAnalitico: number;
}

export interface ImportarPacoteGoinfraResultado {
  mes: number;
  ano: number;
  tabelaSemDeson: string | null;
  tabelaComDeson: string | null;
  totalInsumos: number;
  totalComposicoes: number;
  totalAnalitico: number;
  duracaoMs: number;
}

export interface ReleaseGoinfraItem {
  nome: string;
  tag: string;
  mes: number;
  ano: number;
  tamanhoBytes: number;
  downloadUrl: string;
  jaImportada: boolean;
  publicadaEm: string | null;
}

export interface ReleasesGoinfraResponse {
  releases: ReleaseGoinfraItem[];
  versaoInstalada: {
    id: string;
    mes: number;
    ano: number;
    tabelaSemDeson: string | null;
    tabelaComDeson: string | null;
    executadoEm: string;
  } | null;
}

export interface InspecaoArquivoGoinfra {
  arquivo: string;
  valido: boolean;
  tipo: 'sintetico' | 'analitico' | 'material' | 'mao_obra' | null;
  tabelaCodigo: string | null;
  desonerado: boolean | null;
  mes: number | null;
  ano: number | null;
  erro: string | null;
}

export interface ResumoModalidadeGoinfra {
  tabelaCodigo: string | null;
  sintetico: boolean;
  analitico: boolean;
  material: boolean;
  maoObra: boolean;
}

export interface InspecaoLoteGoinfraResponse {
  arquivos: InspecaoArquivoGoinfra[];
  datasDivergentes: boolean;
  referencia: { mes: number; ano: number } | null;
  semDeson: ResumoModalidadeGoinfra | null;
  comDeson: ResumoModalidadeGoinfra | null;
  prontoParaImportar: boolean;
}
