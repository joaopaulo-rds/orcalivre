// src/routes/bdi.js
// Cálculo de BDI (Benefícios e Despesas Indiretas)
// Fórmula oficial Acórdão TCU 2622/2013:
//   BDI = [((1 + AC + S + R + G) * (1 + DF) * (1 + L)) / (1 - I) - 1] * 100
const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');

const router = express.Router();

function normalizarNumero(val, nome) {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${nome} deve ser um número >= 0`);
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

// ─── Função pura de cálculo BDI (Acórdão TCU 2622/2013) ─────
function calcularBDI(params) {
  const { ac, s, r, g, df, l, tributos } = resolverComponentesBDI(params);
  const denominador = 1 - tributos / 100;

  if (denominador <= 0) {
    throw new Error('Tributos (I) devem ser menores que 100%');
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
};

// ─── POST /api/bdi/calcular ────────────────────────────────
router.post('/calcular', autenticar, [
  body('ac').isFloat({ min: 0, max: 50 }).withMessage('Administração Central inválida'),
  body('s').isFloat({ min: 0, max: 20 }).withMessage('Seguro inválido'),
  body('r').isFloat({ min: 0, max: 20 }).withMessage('Risco inválido'),
  body('g').isFloat({ min: 0, max: 20 }).withMessage('Garantia inválida'),
  body('df').isFloat({ min: 0, max: 30 }).withMessage('Despesas Financeiras inválidas'),
  body('l').isFloat({ min: 0, max: 50 }).withMessage('Lucro inválido'),
  body('pis').optional().isFloat({ min: 0, max: 99 }).withMessage('PIS inválido'),
  body('cofins').optional().isFloat({ min: 0, max: 99 }).withMessage('COFINS inválido'),
  body('iss').optional().isFloat({ min: 0, max: 99 }).withMessage('ISS inválido'),
  body('cprb').optional().isFloat({ min: 0, max: 99 }).withMessage('CPRB inválido'),
  body('tributos').optional().isFloat({ min: 0, max: 99 }).withMessage('Tributos (I) inválidos'),
  body('i').optional().isFloat({ min: 0, max: 99 }).withMessage('Tributos (I) inválidos'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const det = resolverComponentesBDI(req.body);
    const bdi = calcularBDI(det);
    const formula = `[(1 + ${det.ac}% + ${det.s}% + ${det.r}% + ${det.g}%) × (1 + ${det.df}%) × (1 + ${det.l}%) / (1 - ${det.tributos}%) - 1] × 100`;

    res.json({
      bdi,
      detalhamento: det,
      formula,
      resultado: `${bdi.toFixed(2)}%`,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── GET /api/bdi/referencias ─────────────────────────────
router.get('/referencias', autenticar, (req, res) => {
  const resultado = {};
  for (const [chave, params] of Object.entries(REFERENCIAS_TCU)) {
    const tributos = parseFloat((params.pis + params.cofins + params.iss + params.cprb).toFixed(4));
    resultado[chave] = {
      ...params,
      tributos,
      bdi: calcularBDI(params),
      bdiComCprb: calcularBDI({ ...params, cprb: 4.5 }),
    };
  }
  res.json(resultado);
});

// ─── POST /api/bdi/salvar ─────────────────────────────────
router.post('/salvar', autenticar, async (req, res) => {
  try {
    const { nome, ac, s, r, g, df, l, pis, cofins, iss, cprb, tributos, i } = req.body;
    const bdiCalculado = calcularBDI({ ac, s, r, g, df, l, pis, cofins, iss, cprb, tributos, i });

    const config = await prisma.configBDI.create({
      data: {
        nome,
        administracaoCentral: ac,
        seguroRisco: parseFloat(s) + parseFloat(r),
        garantia: g,
        despesasFinanceiras: df,
        lucro: l,
        bdiCalculado,
      },
    });

    res.status(201).json(config);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao salvar configuração de BDI' });
  }
});

router.calcularBDI = calcularBDI;
router.REFERENCIAS_TCU = REFERENCIAS_TCU;

module.exports = router;
