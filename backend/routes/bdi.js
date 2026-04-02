// src/routes/bdi.js
// Cálculo de BDI (Benefícios e Despesas Indiretas)
// Fórmula ABNT NBR 12721 / TCU: BDI = [(1+AC+S+R+G) / (1-DF-L)] - 1
const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');

const router = express.Router();

// ─── Função pura de cálculo BDI ───────────────────────────
function calcularBDI({ ac, s, r, g, df, l }) {
  const numerador = 1 + ac / 100 + s / 100 + r / 100 + g / 100;
  const denominador = 1 - df / 100 - l / 100;

  if (denominador <= 0) {
    throw new Error('DF + L não podem ser >= 100%');
  }

  const bdi = (numerador / denominador - 1) * 100;
  return parseFloat(bdi.toFixed(4));
}

// Valores de referência TCU para obras públicas
const REFERENCIAS_TCU = {
  obras_normais: {
    ac: 3.5,   // Administração Central
    s: 0.86,   // Seguro
    r: 0.97,   // Risco
    g: 0,      // Garantia
    df: 1.23,  // Despesas Financeiras
    l: 7.4,    // Lucro
  },
  fornecimento_equipamentos: {
    ac: 2.0,
    s: 0.5,
    r: 0.5,
    g: 0,
    df: 1.2,
    l: 5.0,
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
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const params = req.body;
    const bdi = calcularBDI(params);

    res.json({
      bdi,
      detalhamento: {
        administracaoCentral: params.ac,
        seguro: params.s,
        risco: params.r,
        garantia: params.g,
        despesasFinanceiras: params.df,
        lucro: params.l,
      },
      formula: `[(1 + ${params.ac}% + ${params.s}% + ${params.r}% + ${params.g}%) / (1 - ${params.df}% - ${params.l}%)] - 1`,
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
    resultado[chave] = {
      ...params,
      bdi: calcularBDI(params),
    };
  }
  res.json(resultado);
});

// ─── POST /api/bdi/salvar ─────────────────────────────────
router.post('/salvar', autenticar, async (req, res) => {
  try {
    const { nome, ac, s, r, g, df, l } = req.body;
    const bdiCalculado = calcularBDI({ ac, s, r, g, df, l });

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

module.exports = router;
