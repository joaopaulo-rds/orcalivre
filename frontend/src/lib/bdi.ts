// src/lib/bdi.ts
// Utilitários e constantes oficiais de BDI (Acórdão TCU 2622/2013)
// e notas padrão de proposta comercial.

export type PerfilBdiKey =
  | 'construcao_edificios'
  | 'reforma'
  | 'fornecimento_materiais'
  | 'goinfra_obras_civis'
  | 'personalizado';

export interface BdiDetalhesTcu {
  perfil: PerfilBdiKey;
  ac: number;
  s: number;
  r: number;
  g: number;
  df: number;
  l: number;
  pis: number;
  cofins: number;
  iss: number;
  cprb: boolean | number;
  tributos: number;
  bdi?: number;
  formula?: string;
}

export interface FaixaTcu {
  min: number;
  medio: number;
  max: number;
}

export interface PerfilBdiPreset {
  key: Exclude<PerfilBdiKey, 'personalizado'>;
  label: string;
  descricao: string;
  ac: number;
  s: number;
  g: number;
  r: number;
  df: number;
  l: number;
  pis: number;
  cofins: number;
  iss: number;
  faixas: {
    ac: FaixaTcu;
    sg: FaixaTcu;
    r: FaixaTcu;
    df: FaixaTcu;
    l: FaixaTcu;
    bdi: FaixaTcu;
  };
}

export const PERFIS_BDI_TCU: Record<Exclude<PerfilBdiKey, 'personalizado'>, PerfilBdiPreset> = {
  construcao_edificios: {
    key: 'construcao_edificios',
    label: 'Construção de Edifícios',
    descricao: 'Padrão TCU para edificações residenciais, comerciais e públicas.',
    ac: 4.0,
    s: 0.4,
    g: 0.4,
    r: 1.27,
    df: 1.23,
    l: 7.4,
    pis: 0.65,
    cofins: 3.0,
    iss: 3.0,
    faixas: {
      ac: { min: 3.0, medio: 4.0, max: 5.5 },
      sg: { min: 0.8, medio: 0.8, max: 1.0 },
      r: { min: 0.97, medio: 1.27, max: 1.27 },
      df: { min: 0.59, medio: 1.23, max: 1.39 },
      l: { min: 6.16, medio: 7.4, max: 8.96 },
      bdi: { min: 20.34, medio: 22.12, max: 25.0 },
    },
  },
  reforma: {
    key: 'reforma',
    label: 'Reforma / Obra Pequena',
    descricao: 'Referência reduzida para reformas e obras de menor porte.',
    ac: 3.0,
    s: 0.4,
    g: 0.4,
    r: 0.97,
    df: 0.59,
    l: 6.16,
    pis: 0.65,
    cofins: 3.0,
    iss: 2.0,
    faixas: {
      ac: { min: 3.0, medio: 3.0, max: 5.5 },
      sg: { min: 0.8, medio: 0.8, max: 1.0 },
      r: { min: 0.97, medio: 0.97, max: 1.27 },
      df: { min: 0.59, medio: 0.59, max: 1.39 },
      l: { min: 6.16, medio: 6.16, max: 8.96 },
      bdi: { min: 18.0, medio: 20.34, max: 25.0 },
    },
  },
  fornecimento_materiais: {
    key: 'fornecimento_materiais',
    label: 'Fornecimento de Materiais',
    descricao: 'BDI diferenciado TCU para materiais e equipamentos relevantes.',
    ac: 3.45,
    s: 0.24,
    g: 0.24,
    r: 0.85,
    df: 0.85,
    l: 5.11,
    pis: 0.65,
    cofins: 3.0,
    iss: 0.0,
    faixas: {
      ac: { min: 1.5, medio: 3.45, max: 4.49 },
      sg: { min: 0.3, medio: 0.48, max: 0.82 },
      r: { min: 0.56, medio: 0.85, max: 0.89 },
      df: { min: 0.85, medio: 0.85, max: 1.11 },
      l: { min: 3.5, medio: 5.11, max: 6.22 },
      bdi: { min: 11.1, medio: 14.02, max: 16.8 },
    },
  },
  goinfra_obras_civis: {
    key: 'goinfra_obras_civis',
    label: 'GOINFRA (Obras Civis)',
    descricao: 'Referência GOINFRA (Goiás) para Obras Civis (Acórdão TCU 2622/2013; marque CPRB 4,50% quando Com Desoneração).',
    ac: 4.0,
    s: 0.4,
    g: 0.4,
    r: 0.97,
    df: 1.23,
    l: 7.4,
    pis: 0.65,
    cofins: 3.0,
    iss: 2.5,
    faixas: {
      ac: { min: 3.0, medio: 4.0, max: 5.5 },
      sg: { min: 0.8, medio: 0.8, max: 1.0 },
      r: { min: 0.97, medio: 0.97, max: 1.27 },
      df: { min: 0.59, medio: 1.23, max: 1.39 },
      l: { min: 6.16, medio: 7.4, max: 8.96 },
      bdi: { min: 20.34, medio: 22.53, max: 25.0 },
    },
  },
};

export const FAIXAS_TCU = PERFIS_BDI_TCU.construcao_edificios.faixas;

export function getCprbPercentual(cprb: boolean | number | undefined): number {
  if (typeof cprb === 'number' && Number.isFinite(cprb) && cprb >= 0) return cprb;
  return cprb ? 4.5 : 0;
}

export function calcularBdiTcu(params: {
  ac: number;
  s: number;
  r: number;
  g: number;
  df: number;
  l: number;
  pis?: number;
  cofins?: number;
  iss?: number;
  cprb?: boolean | number;
  tributos?: number;
}): { bdi: number; tributos: number; erro: string | null } {
  const ac = Number(params.ac) || 0;
  const s = Number(params.s) || 0;
  const r = Number(params.r) || 0;
  const g = Number(params.g) || 0;
  const df = Number(params.df) || 0;
  const l = Number(params.l) || 0;
  const pis = Number(params.pis) || 0;
  const cofins = Number(params.cofins) || 0;
  const iss = Number(params.iss) || 0;
  const cprbVal = getCprbPercentual(params.cprb);

  const temComponentes =
    params.pis !== undefined ||
    params.cofins !== undefined ||
    params.iss !== undefined ||
    params.cprb !== undefined;
  const tributos = temComponentes
    ? parseFloat((pis + cofins + iss + cprbVal).toFixed(4))
    : parseFloat((Number(params.tributos) || 0).toFixed(4));

  const denominador = 1 - tributos / 100;
  if (denominador <= 0) {
    return { bdi: 0, tributos, erro: 'A soma dos tributos (I) deve ser menor que 100%.' };
  }

  const numerador = (1 + (ac + s + r + g) / 100) * (1 + df / 100) * (1 + l / 100);
  const bdi = (numerador / denominador - 1) * 100;
  return { bdi: parseFloat(bdi.toFixed(4)), tributos, erro: null };
}

export function formatarPctBr(valor: number, casas = 2): string {
  return `${Number(valor || 0).toFixed(casas).replace('.', ',')}%`;
}

export function formatarFormulaBdiTcu(params: {
  ac: number;
  s: number;
  r: number;
  g: number;
  df: number;
  l: number;
  tributos: number;
}): string {
  const p = (v: number) => Number(v || 0).toFixed(2).replace('.', ',');
  return `[(1 + ${p(params.ac)}% + ${p(params.s)}% + ${p(params.r)}% + ${p(params.g)}%) × (1 + ${p(params.df)}%) × (1 + ${p(params.l)}%) / (1 - ${p(params.tributos)}%) - 1] × 100`;
}

export function parseBdiDetalhes(json: string | null | undefined): BdiDetalhesTcu | null {
  if (!json || typeof json !== 'string') return null;
  try {
    const raw = JSON.parse(json) as Partial<BdiDetalhesTcu>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (
      raw.ac === undefined ||
      raw.df === undefined ||
      raw.l === undefined
    ) {
      return null;
    }
    const pis = Number(raw.pis ?? 0);
    const cofins = Number(raw.cofins ?? 0);
    const iss = Number(raw.iss ?? 0);
    const cprbVal = getCprbPercentual(raw.cprb);
    const tributos =
      raw.tributos !== undefined && Number.isFinite(Number(raw.tributos))
        ? Number(raw.tributos)
        : parseFloat((pis + cofins + iss + cprbVal).toFixed(4));

    return {
      perfil: (raw.perfil as PerfilBdiKey) || 'personalizado',
      ac: Number(raw.ac ?? 0),
      s: Number(raw.s ?? 0),
      r: Number(raw.r ?? 0),
      g: Number(raw.g ?? 0),
      df: Number(raw.df ?? 0),
      l: Number(raw.l ?? 0),
      pis,
      cofins,
      iss,
      cprb: cprbVal,
      tributos,
      bdi: raw.bdi !== undefined ? Number(raw.bdi) : undefined,
      formula: typeof raw.formula === 'string' ? raw.formula : undefined,
    };
  } catch {
    return null;
  }
}

export function gerarObservacoesPadrao(params: {
  estado?: string | null;
  desonerado?: boolean;
  bdiPercentual?: number | null;
  sinapiStr?: string | null;
}): string {
  const refBase = params.sinapiStr && params.sinapiStr !== '—' ? params.sinapiStr : 'vigente';
  const uf = params.estado || 'BR';
  const modalidade = params.desonerado ? 'Com desoneração' : 'Sem desoneração';
  const bdiStr = Number(params.bdiPercentual ?? 0).toFixed(2).replace('.', ',');
  const linhaBase = refBase.includes('GOINFRA')
    ? `Orçamento elaborado com base em ${refBase} (${uf}), modalidade ${modalidade}.`
    : `Orçamento elaborado com base na tabela SINAPI ${refBase} (${uf}), modalidade ${modalidade}.`;

  return [
    linhaBase,
    `BDI de ${bdiStr}% calculado conforme metodologia TCU (Acórdão 2622/2013).`,
    'Preços sujeitos a reajuste conforme variação do INCC.',
    'Quantitativos baseados em projeto fornecido pelo cliente.',
    'Não inclui custos de projeto, regularização ou licenças.',
  ].join('\n');
}
