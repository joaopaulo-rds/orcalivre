// frontend/src/types/cubHistorico.ts
// Tipos TypeScript estritos para o Dashboard "Histórico CUB & Materiais" (/cub-historico)

export type GranularidadeCub = 'mensal' | 'anual' | 'dezembro';
export type FiltroDesoneradoCub = 'false' | 'true' | 'ambos';
export type ModalidadeMaoObraCub = 'SEM_ENCARGOS' | 'COM_ENCARGOS' | 'DESONERADO';
export type CategoriaInsumoCub = 'MATERIAL' | 'MAO_DE_OBRA' | 'DESPESA_ADMIN' | 'EQUIPAMENTO';

export type AbaHistoricoCub =
  | 'evolucao'
  | 'inflacao'
  | 'mat-mo'
  | 'insumos'
  | 'ranking'
  | 'reajuste';

// ─── Filtros ─────────────────────────────────────────────────

export interface EstadoFiltroCub {
  uf: string;
  nome: string;
  totalCub: number;
  primeiroMesCub: string | null;
  ultimoMesCub: string | null;
  totalInsumos: number;
  primeiroMesInsumos: string | null;
  ultimoMesInsumos: string | null;
  sintetico: boolean;
}

export interface ProjetoFiltroCub {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  padrao: string | null;
  numPavimentos: number | null;
  areaProjeto: number | null;
}

export interface InsumoFiltroCub {
  id: string;
  codigo: number;
  nomeCurto: string;
  descricaoCompleta: string;
  unidade: string;
  categoria: CategoriaInsumoCub;
}

export interface FiltrosCubHistoricoResponse {
  estados: EstadoFiltroCub[];
  projetos: ProjetoFiltroCub[];
  insumos: InsumoFiltroCub[];
  insumosPorCategoria: Record<CategoriaInsumoCub, InsumoFiltroCub[]>;
  periodoGlobal: {
    anoMin: number;
    mesMin: number;
    anoMax: number;
    mesMax: number;
  };
}

// ─── Série histórica CUB + KPIs + Matriz Mês×Ano ─────────────

export interface PontoSerieCub {
  periodo: string;
  ano: number;
  mes: number;
  cubTotal: number;
  indiceBase100: number;
  varMensalPct: number | null;
  var12mPct: number | null;
  parcial: boolean;
}

export interface SerieCubItem {
  key: string;
  label: string;
  estado: string;
  estadoNome: string;
  projeto: string;
  desonerado: boolean;
  pontos: PontoSerieCub[];
  resumo: {
    valorInicial: number | null;
    valorAtual: number | null;
    variacaoPeriodoPct: number | null;
    variacao12mPct: number | null;
  };
}

export interface KpisCubHistorico {
  valorAtual: { valor: number; mes: number; ano: number } | null;
  valorInicial: { valor: number; mes: number; ano: number } | null;
  variacaoPeriodoPct: number | null;
  variacao12mPct: number | null;
  cagrAnualPct: number | null;
  maiorAltaMensal: { valorPct: number; mes: number; ano: number } | null;
  maiorAltaAnual: { valorPct: number; ano: number; parcial: boolean } | null;
}

export interface VariacaoAnualCub {
  ano: number;
  variacaoPct: number | null;
  valorFinal: number;
  mesFinal: number;
  parcial: boolean;
}

export interface CelulaMatrizMesAno {
  valor: number;
  varMensalPct: number | null;
}

export interface LinhaMatrizMesAno {
  ano: number;
  meses: Record<number, CelulaMatrizMesAno | null>;
  acumuladoAnoPct: number | null;
  valorDezembro: number;
  parcial: boolean;
}

export interface SerieCubHistoricoResponse {
  series: SerieCubItem[];
  seriePrincipalKey: string | null;
  granularidade: GranularidadeCub;
  anoInicio: number;
  anoFim: number;
  kpis: KpisCubHistorico;
  variacaoAnual: VariacaoAnualCub[];
  matrizMesAno: LinhaMatrizMesAno[];
}

// ─── Material × Mão de Obra ──────────────────────────────────

export type LiderMatMo = 'MATERIAL' | 'MAO_DE_OBRA';

export interface PontoMaterialVsMaoObra {
  periodo: string;
  ano: number;
  mes: number;
  cubTotal: number;
  materiais: number;
  maoDeObra: number;
  despAdm: number;
  equipamentos: number;
  pctMaterial: number;
  pctMaoObra: number;
  pctDespAdm: number;
  pctEquipamentos: number;
  diffReais: number;
  diffPontosPercentuais: number;
  vantagemRelativaPct: number;
  razaoMatMo: number;
  lider: LiderMatMo;
}

export interface ViradaMatMo {
  periodo: string;
  ano: number;
  mes: number;
  de: LiderMatMo;
  para: LiderMatMo;
  materiais: number;
  maoDeObra: number;
  pctMaterial: number;
  pctMaoObra: number;
  vantagemRelativaPct: number;
}

export interface CicloMatMo {
  numero: number;
  inicioPeriodo: string;
  fimPeriodo: string;
  inicioAno: number;
  inicioMes: number;
  fimAno: number;
  fimMes: number;
  lider: LiderMatMo;
  duracaoMeses: number;
  vantagemMediaPct: number;
  picoVantagemPct: number;
  picoPeriodo: string;
  picoDiffReais: number;
  picoDiffPp: number;
}

export interface PicoMatMo {
  periodo: string;
  ano: number;
  mes: number;
  vantagemPct: number;
  diffReais: number;
  diffPp: number;
}

export interface MaterialVsMaoObraResponse {
  estado: string;
  estadoNome: string;
  projeto: string;
  projetoNome: string;
  desonerado: boolean;
  anoInicio: number;
  anoFim: number;
  totalMesesIgnoradosSemComposicao: number;
  serie: PontoMaterialVsMaoObra[];
  viradas: ViradaMatMo[];
  ciclos: CicloMatMo[];
  resumo: {
    liderAtual: {
      periodo: string;
      ano: number;
      mes: number;
      lider: LiderMatMo;
      vantagemPct: number;
      diffReais: number;
      diffPp: number;
      pctMaterial: number;
      pctMaoObra: number;
    } | null;
    mediaHistorica: {
      pctMaterial: number;
      pctMaoObra: number;
      pctDespAdm: number;
      pctEquipamentos: number;
    } | null;
    maiorPicoMaterial: PicoMatMo | null;
    maiorPicoMaoObra: PicoMatMo | null;
    totalViradas: number;
  };
}

// ─── Ranking Estadual CUB ────────────────────────────────────

export interface ItemRankingEstadualCub {
  posicao: number;
  estado: string;
  estadoNome: string;
  cubTotal: number;
  materiais: number;
  maoDeObra: number;
  despAdm: number;
  equipamentos: number;
  possuiComposicao: boolean;
  variacao12mPct: number | null;
  diffMediaBrasilPct: number | null;
}

export interface RankingEstadualCubResponse {
  mes: number | null;
  ano: number | null;
  projeto: string;
  projetoNome?: string;
  desonerado: boolean;
  mediaBrasil: number | null;
  mediaBrasilOficial: boolean;
  totalEstados: number;
  ranking: ItemRankingEstadualCub[];
}

// ─── 29 Insumos ──────────────────────────────────────────────

export interface PontoSerieInsumo {
  periodo: string;
  ano: number;
  mes: number;
  precoMediano: number;
  indiceBase100: number;
  varMensalPct: number | null;
  var12mPct: number | null;
}

export interface SerieInsumoItem {
  key: string;
  label: string;
  insumoCodigo: number;
  insumoNome: string;
  unidade: string;
  categoria: CategoriaInsumoCub;
  estado: string;
  modalidadeEfetiva: string;
  pontos: PontoSerieInsumo[];
  resumo: {
    precoInicial: number | null;
    precoFinal: number | null;
    variacaoPct: number | null;
    variacao12mPct: number | null;
  };
}

export interface ItemRankingInflacaoInsumo {
  codigo: number;
  nomeCurto: string;
  unidade: string;
  categoria: CategoriaInsumoCub;
  modalidadeEfetiva: string;
  precoInicial: number;
  periodoInicial: string;
  precoFinal: number;
  periodoFinal: string;
  variacaoPct: number | null;
  cagrAnualPct: number | null;
  meses: number;
}

export interface InsumosSerieResponse {
  estadoPrincipal: string;
  modalidadeMaoObra: ModalidadeMaoObraCub;
  anoInicio: number;
  anoFim: number;
  series: SerieInsumoItem[];
  matrizPrincipal: LinhaMatrizMesAno[];
  rankingInflacao29: ItemRankingInflacaoInsumo[];
}

export interface ItemRankingEstadualInsumo {
  posicao: number;
  estado: string;
  estadoNome: string;
  precoMediano: number;
  variacao12mPct: number | null;
  diffMediaBrasilPct: number | null;
}

export interface InsumoRankingEstadualResponse {
  insumo: Pick<InsumoFiltroCub, 'id' | 'codigo' | 'nomeCurto' | 'unidade' | 'categoria'>;
  modalidadeEfetiva: string;
  mes: number | null;
  ano: number | null;
  mediaBrasil: number | null;
  mediaBrasilOficial: boolean;
  ranking: ItemRankingEstadualInsumo[];
}

// ─── Reajuste pelo CUB ───────────────────────────────────────

export interface ReajusteCubPayload {
  valorOriginal: number;
  estado: string;
  projeto: string;
  desonerado: boolean;
  mesOrigem: number;
  anoOrigem: number;
  mesDestino: number;
  anoDestino: number;
}

export interface ReajusteCubResponse {
  valorOriginal: number;
  valorCorrigido: number;
  diferencaReais: number;
  fator: number;
  variacaoPct: number;
  mesesDecorridos: number;
  cagrAnualPct: number | null;
  estado: string;
  estadoNome: string;
  projeto: string;
  projetoNome: string;
  desonerado: boolean;
  origem: { mes: number; ano: number; cubTotal: number };
  destino: { mes: number; ano: number; cubTotal: number };
  formula: string;
}
