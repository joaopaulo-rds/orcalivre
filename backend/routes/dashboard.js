// routes/dashboard.js — Dados consolidados de um orçamento
const express = require('express');
const { param, validationResult } = require('express-validator');
const { autenticar } = require('./auth');
const { obterDashboardOrcamento } = require('../services/analiseOrcamentoService');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─── GET /api/dashboard/:orcamentoId ─────────────────────────────────────────
router.get('/:orcamentoId', autenticar, [param('orcamentoId').isUUID()], validate, async (req, res) => {
  try {
    const dash = await obterDashboardOrcamento(req.empresa.empresaId, req.params.orcamentoId);
    const { _metaCapitulos: _ignored, ...payload } = dash;
    res.json(payload);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[dashboard GET /:orcamentoId]', err);
    res.status(500).json({ error: 'Erro ao gerar dados do dashboard' });
  }
});

module.exports = router;
