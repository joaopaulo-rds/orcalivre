// src/routes/bdi.js
// Cálculo de BDI (Benefícios e Despesas Indiretas)
// Fórmula oficial Acórdão TCU 2622/2013:
//   BDI = [((1 + AC + S + R + G) * (1 + DF) * (1 + L)) / (1 - I) - 1] * 100
const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');
const {
  resolverComponentesBDI,
  calcularBDI,
  REFERENCIAS_TCU,
  formatarFormulaBDI,
} = require('../services/bdiService');

const router = express.Router();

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
    const formula = formatarFormulaBDI(det);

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
