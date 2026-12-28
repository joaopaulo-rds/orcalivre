'use strict';
// services/bdiService.js — Cálculo oficial de BDI (Acórdão TCU 2622/2013)
// Fórmula: BDI = [((1 + AC + S + R + G) * (1 + DF) * (1 + L)) / (1 - I) - 1] * 100
const { criarErro } = require('./domainError');

function normalizarNumero(val, nome) {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    throw criarErro(400, `${nome} deve ser um número >= 0`);
  }
  return n;
}

function resolverComponentesBDI(params = {}) {
  const ac = normalizarNumero(params.ac, 'AC');
  const s  = normalizarNumero(params.s,  'S');
  const r  = normalizarNumero(params.r,  'R');
  const g  = normalizarNumero(params.g,  'G');
  const df = normalizarNumero(params.df, 'DF');
  const l  = normalizarNumero(params.l,  'L');

  const temComponentesTributos =
    params.pis !== undefined ||
    params.cofins !== undefined ||
    params.iss !== undefined ||
    params.cprb !== undefined;

  const pis    = temComponentesTributos ? normalizarNumero(params.pis,    'PIS')    : 0;
  const cofins = temComponentesTributos ? normalizarNumero(params.cofins, 'COFINS') : 0;
  const iss    = temComponentesTributos ? normalizarNumero(params.iss,    'ISS')    : 0;
  const cprb   = temComponentesTributos ? normalizarNumero(params.cprb,   'CPRB')   : 0;

  let tributos = 0;
  if (temComponentesTributos) {
    tributos = pis + cofins + iss + cprb;
  } else if (params.tributos !== undefined && params.tributos !== null && params.tributos !== '') {
    tributos = normalizarNumero(params.tributos, 'Tributos (I)');
  } else if (params.i !== undefined && params.i !== null && params.i !== '') {
    tributos = normalizarNumero(params.i, 'Tributos (I)');
  }

  return {
    ac,
    s,
    r,
    g,
    df,
    l,
    pis,
    cofins,
    iss,
    cprb,
    tributos: parseFloat(tributos.toFixed(4)),
  };
}

function calcularBDI(params) {
  const { ac, s, r, g, df, l, tributos } = resolverComponentesBDI(params);
  const denominador = 1 - tributos / 100;

  if (denominador <= 0) {
    throw criarErro(400, 'Tributos (I) devem ser menores que 100%');
  }

  const fatorIndiretas = 1 + (ac + s + r + g) / 100;
  const fatorFinanceiro = 1 + df / 100;
  const fatorLucro = 1 + l / 100;

  const bdi = ((fatorIndiretas * fatorFinanceiro * fatorLucro) / denominador - 1) * 100;
  return parseFloat(bdi.toFixed(4));
}

// Perfis e faixas de referência — Acórdão TCU 2622/2013
const REFERENCIAS_TCU = {
  construcao_edificios: {
    label: 'Construção de Edifícios',
    descricao: 'Padrão TCU para obras de edificações residenciais, comerciais e públicas.',
    ac: 4.0,
    s: 0.4,
    g: 0.4,
    r: 1.27,
    df: 1.23,
    l: 7.4,
    pis: 0.65,
    cofins: 3.0,
    iss: 3.0,
    cprb: 0,
    faixas: {
      ac:  { min: 3.0,  medio: 4.0,  max: 5.5 },
      sg:  { min: 0.8,  medio: 0.8,  max: 1.0 },
      r:   { min: 0.97, medio: 1.27, max: 1.27 },
      df:  { min: 0.59, medio: 1.23, max: 1.39 },
      l:   { min: 6.16, medio: 7.4,  max: 8.96 },
      bdi: { min: 20.34, medio: 22.12, max: 25.0 },
    },
  },
  reforma: {
    label: 'Reforma / Obra Pequena',
    descricao: 'Referência reduzida para reformas, manutenções e obras de menor porte.',
    ac: 3.0,
    s: 0.4,
    g: 0.4,
    r: 0.97,
    df: 0.59,
    l: 6.16,
    pis: 0.65,
    cofins: 3.0,
    iss: 2.0,
    cprb: 0,
    faixas: {
      ac:  { min: 3.0,  medio: 3.0,  max: 5.5 },
      sg:  { min: 0.8,  medio: 0.8,  max: 1.0 },
      r:   { min: 0.97, medio: 0.97, max: 1.27 },
      df:  { min: 0.59, medio: 0.59, max: 1.39 },
      l:   { min: 6.16, medio: 6.16, max: 8.96 },
      bdi: { min: 18.0, medio: 20.34, max: 25.0 },
    },
  },
  fornecimento_materiais: {
    label: 'Fornecimento de Materiais/Equipamentos',
    descricao: 'BDI diferenciado TCU para fornecimento de materiais e equipamentos relevantes.',
    ac: 3.45,
    s: 0.24,
    g: 0.24,
    r: 0.85,
    df: 0.85,
    l: 5.11,
    pis: 0.65,
    cofins: 3.0,
    iss: 0.0,
    cprb: 0,
    faixas: {
      ac:  { min: 1.5,  medio: 3.45, max: 4.49 },
      sg:  { min: 0.3,  medio: 0.48, max: 0.82 },
      r:   { min: 0.56, medio: 0.85, max: 0.89 },
      df:  { min: 0.85, medio: 0.85, max: 1.11 },
      l:   { min: 3.5,  medio: 5.11, max: 6.22 },
      bdi: { min: 11.1, medio: 14.02, max: 16.8 },
    },
  },
  goinfra_obras_civis: {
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
    cprb: 0,
    faixas: {
      ac:  { min: 3.0,  medio: 4.0,  max: 5.5 },
      sg:  { min: 0.8,  medio: 0.8,  max: 1.0 },
      r:   { min: 0.97, medio: 0.97, max: 1.27 },
      df:  { min: 0.59, medio: 1.23, max: 1.39 },
      l:   { min: 6.16, medio: 7.4,  max: 8.96 },
      bdi: { min: 20.34, medio: 22.53, max: 25.0 },
    },
  },
};

function formatarFormulaBDI(det) {
  return `[(1 + ${det.ac}% + ${det.s}% + ${det.r}% + ${det.g}%) × (1 + ${det.df}%) × (1 + ${det.l}%) / (1 - ${det.tributos}%) - 1] × 100`;
}

/**
 * Monta o percentual de BDI TCU e o JSON detalhado compatível com o frontend.
 */
function montarBdiTcu(params = {}) {
  const perfilRaw = typeof params.perfil === 'string' && params.perfil.trim()
    ? params.perfil.trim()
    : 'construcao_edificios';

  const base = REFERENCIAS_TCU[perfilRaw] || REFERENCIAS_TCU.construcao_edificios;
  const temCprbExplicito = params.cprb !== undefined && params.cprb !== null;
  const cprbInicial = temCprbExplicito
    ? params.cprb
    : (params.desonerado === true ? 4.5 : base.cprb);

  const merged = {
    ac: params.ac !== undefined ? params.ac : base.ac,
    s: params.s !== undefined ? params.s : base.s,
    r: params.r !== undefined ? params.r : base.r,
    g: params.g !== undefined ? params.g : base.g,
    df: params.df !== undefined ? params.df : base.df,
    l: params.l !== undefined ? params.l : base.l,
    pis: params.pis !== undefined ? params.pis : base.pis,
    cofins: params.cofins !== undefined ? params.cofins : base.cofins,
    iss: params.iss !== undefined ? params.iss : base.iss,
    cprb: cprbInicial,
  };

  if (
    params.pis === undefined &&
    params.cofins === undefined &&
    params.iss === undefined &&
    params.cprb === undefined &&
    params.tributos !== undefined
  ) {
    merged.pis = 0;
    merged.cofins = 0;
    merged.iss = 0;
    merged.cprb = 0;
    merged.tributos = params.tributos;
  }

  const det = resolverComponentesBDI(merged);
  const bdiCalculado = calcularBDI(det);
  const bdiPercentual = Math.round(bdiCalculado * 100) / 100;
  const formula = formatarFormulaBDI(det);
  const perfilFinal = REFERENCIAS_TCU[perfilRaw] ? perfilRaw : 'personalizado';

  const detalhes = {
    perfil: perfilFinal,
    ac: det.ac,
    s: det.s,
    r: det.r,
    g: det.g,
    df: det.df,
    l: det.l,
    pis: det.pis,
    cofins: det.cofins,
    iss: det.iss,
    cprb: det.cprb,
    tributos: det.tributos,
    formula,
  };

  return {
    bdiPercentual,
    bdiExato: bdiCalculado,
    detalhes,
    bdiDetalhesJson: JSON.stringify(detalhes),
    formula,
  };
}

module.exports = {
  normalizarNumero,
  resolverComponentesBDI,
  calcularBDI,
  REFERENCIAS_TCU,
  formatarFormulaBDI,
  montarBdiTcu,
};
