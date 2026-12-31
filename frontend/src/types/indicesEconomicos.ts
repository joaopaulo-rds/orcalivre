// frontend/src/types/indicesEconomicos.ts
// Tipos TypeScript para o Dashboard de Índices Econômicos (INCC-M, INCC-DI, IPCA, IGP-M)

export type SiglaIndice = 'INCC-M' | 'INCC-DI' | 'IPCA' | 'IGP-M';

export type AbaIndicesEconomicos = 'panorama' | 'comparativo-cub' | 'matriz' | 'reajuste';

export type PeriodoAtalhoIndice = '2A' | '5A' | '10A' | 'DESDE_2008';

export type TendenciaIndice = 'subindo' | 'desacelerando' | 'estavel';

export interface StatusIndiceItem {
  sigla: SiglaIndice;
  nome: string;
  descricao: string;
  serieCodigo: number;
  fonte: string;
  totalMeses: number;
  primeiroPeriodo: string | null;
  ultimoPeriodo: string | null;
  ultimaVariacaoMensal: number | null;
  ultimaVariacao12m: number | null;
  atualizadoEm: string | null;
}

export interface StatusIndicesResponse {
  possuiDados: boolean;
  totalRegistros: number;
  ultimaSincronizacao: string | null;
  indices: StatusIndiceItem[];
}

export interface SincronizarIndiceResultado {
  sigla: SiglaIndice;
  serieCodigo: number;
  fonte: string;
  ok: boolean;
  totalMeses?: number;
  primeiroPeriodo?: string;
  ultimoPeriodo?: string;
  offline?: boolean;
  erro?: string;
}

export interface SincronizarIndiceErro {
  sigla: SiglaIndice;
  serieCodigo: number;
  offline: boolean;
  erro: string;
}

export interface SincronizarIndicesResponse {
  ok: boolean;
  offline: boolean;
  parcial: boolean;
  sincronizados: number;
  totalRegistrosSalvos: number;
  mensagem: string;
  erros: SincronizarIndiceErro[];
  resultados: SincronizarIndiceResultado[];
  status: StatusIndicesResponse;
}

export interface ResumoIndiceItem {
  sigla: SiglaIndice;
  nome: string;
  descricao: string;
  serieCodigo: number;
  fonte: string;
  totalMeses: number;
  ultimoPeriodo: string | null;
  ultimoMes?: number;
  ultimoAno?: number;
  variacaoMensal: number | null;
  variacaoYtd: number | null;
  variacao12m: number | null;
  numeroIndice: number | null;
  tendencia: TendenciaIndice;
  deltaMensalPp: number | null;
  delta12mPp: number | null;
}

export interface ResumoIndicesResponse {
  possuiDados: boolean;
  ultimaSincronizacao: string | null;
  indices: ResumoIndiceItem[];
}

export interface PontoSerieIndice {
  periodo: string;
  ano: number;
  mes: number;
  variacaoMensal: number;
  variacaoYtd: number;
  variacao12m: number | null;
  numeroIndice: number;
  indiceBase100Periodo: number;
}

export interface SerieIndiceItem {
  sigla: SiglaIndice;
  nome: string;
  serieCodigo: number;
  fonte: string;
  pontos: PontoSerieIndice[];
  resumo: {
    primeiroPeriodo: string | null;
    ultimoPeriodo: string | null;
    acumuladoPeriodoPct: number | null;
    ultimaVariacaoMensal: number | null;
    ultimaVariacao12m: number | null;
  };
}

export interface PontoCubSobreposicao {
  periodo: string;
  ano: number;
  mes: number;
  cubTotal: number;
  varMensalPct: number | null;
  var12mPct: number | null;
  indiceBase100Periodo: number;
}

export interface CubSobreposicao {
  estado: string;
  estadoNome: string;
  projeto: string;
  projetoNome: string;
  desonerado: boolean;
  pontos: PontoCubSobreposicao[];
  resumo: {
    primeiroPeriodo: string | null;
    ultimoPeriodo: string | null;
    valorInicial: number | null;
    valorAtual: number | null;
    acumuladoPeriodoPct: number | null;
    ultimaVariacao12m: number | null;
  };
}

export interface SpreadCubIndice {
  sigla: SiglaIndice;
  nome: string;
  periodoInicio: string | null;
  periodoFim: string | null;
  cubAcumuladoPct: number | null;
  indiceAcumuladoPct: number | null;
  spreadPp: number | null;
}

export interface SerieIndicesResponse {
  anoInicio: number;
  anoFim: number;
  periodo: PeriodoAtalhoIndice | string | null;
  series: SerieIndiceItem[];
  cub: CubSobreposicao | null;
  spreads: SpreadCubIndice[];
}

export interface CelulaMatrizIndice {
  variacaoMensal: number;
  numeroIndice: number;
}

export interface LinhaMatrizIndice {
  ano: number;
  meses: Record<number, CelulaMatrizIndice | null>;
  acumuladoAnoPct: number;
  parcial: boolean;
  qtdMeses: number;
}

export interface ItemSazonalidadeIndice {
  mes: number;
  mesLabel: string;
  mediaMensalPct: number | null;
  medianaMensalPct: number | null;
  minMensalPct: number | null;
  maxMensalPct: number | null;
  qtdAnos: number;
}

export interface EstatisticasMatrizIndice {
  mediaMensalPct: number | null;
  mediaAnualPct: number | null;
  acumuladoPeriodoPct: number | null;
  recordeAltaMensal: { ano: number; mes: number; periodo: string; variacaoPct: number } | null;
  recordeBaixaMensal: { ano: number; mes: number; periodo: string; variacaoPct: number } | null;
  recordeAltaAnual: { ano: number; variacaoPct: number; parcial: boolean } | null;
  recordeBaixaAnual: { ano: number; variacaoPct: number; parcial: boolean } | null;
  mesMaisInflacionario: { mes: number; mesLabel: string; mediaMensalPct: number } | null;
  mesMenosInflacionario: { mes: number; mesLabel: string; mediaMensalPct: number } | null;
}

export interface MatrizIndiceResponse {
  sigla: SiglaIndice;
  nome: string;
  descricao: string;
  serieCodigo: number;
  fonte: string;
  totalMeses: number;
  matrizMesAno: LinhaMatrizIndice[];
  sazonalidade: ItemSazonalidadeIndice[];
  estatisticas: EstatisticasMatrizIndice;
}

export interface ReajusteIndicesPayload {
  valorOriginal?: number;
  orcamentoId?: string;
  mesInicio?: number;
  anoInicio?: number;
  mesFim?: number;
  anoFim?: number;
  siglas?: SiglaIndice[];
}

export interface ResultadoReajusteIndiceDisponivel {
  sigla: SiglaIndice;
  nome: string;
  serieCodigo: number;
  fonte: string;
  disponivel: true;
  valorOriginal: number;
  valorCorrigido: number;
  diferencaReais: number;
  variacaoPct: number;
  fator: number;
  cagrAnualPct: number | null;
  indiceInicio: number;
  indiceFim: number;
  periodoInicio: string;
  periodoFim: string;
  mesesDecorridos: number;
  formula: string;
}

export interface ResultadoReajusteIndiceIndisponivel {
  sigla: SiglaIndice;
  nome: string;
  serieCodigo: number;
  fonte: string;
  disponivel: false;
  motivo: string;
}

export type ResultadoReajusteIndice =
  | ResultadoReajusteIndiceDisponivel
  | ResultadoReajusteIndiceIndisponivel;

export interface ReajusteIndicesResponse {
  valorOriginal: number;
  periodoInicio: string;
  periodoFim: string;
  mesInicio: number;
  anoInicio: number;
  mesFim: number;
  anoFim: number;
  mesesDecorridos: number;
  orcamento: {
    id: string;
    nome: string;
    numeroOrcamento: string | null;
    clienteNome: string | null;
  } | null;
  resultados: ResultadoReajusteIndice[];
  memoriaCalculo: string;
}
