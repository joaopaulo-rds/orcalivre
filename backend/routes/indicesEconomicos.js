'use strict';
// routes/indicesEconomicos.js — Endpoints REST de Índices Econômicos (INCC-M, INCC-DI, IPCA, IGP-M)
const express = require('express');
const { autenticar } = require('./auth');
const {
  sincronizarIndicesBcb,
  obterStatusIndices,
  obterResumoIndices,
  obterSerieHistorica,
  obterMatrizIndice,
  calcularReajusteMonetario,
} = require('../services/indicesEconomicosService');

const router = express.Router();
router.use(autenticar);

function responderErro(res, err, contexto) {
  if (err && typeof err.status === 'number') {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }
  console.error(`[indices] ${contexto}:`, err);
  return res.status(500).json({ error: `Erro interno em ${contexto}` });
}

// ─── GET /api/indices/status ─────────────────────────────────
router.get('/status', async (_req, res) => {
  try {
    const status = await obterStatusIndices();
    res.json(status);
  } catch (err) {
    responderErro(res, err, 'status');
  }
});

// ─── POST /api/indices/sincronizar ───────────────────────────
router.post('/sincronizar', async (req, res) => {
  try {
    const { siglas, anoInicio } = req.body || {};
    const resultado = await sincronizarIndicesBcb({
      siglas,
      anoInicio,
    });
    const httpStatus = resultado.ok ? 200 : 503;
    res.status(httpStatus).json(resultado);
  } catch (err) {
    responderErro(res, err, 'sincronizar');
  }
});

// ─── GET /api/indices/resumo ─────────────────────────────────
router.get('/resumo', async (_req, res) => {
  try {
    const resumo = await obterResumoIndices();
    res.json(resumo);
  } catch (err) {
    responderErro(res, err, 'resumo');
  }
});

// ─── GET /api/indices/serie ──────────────────────────────────
router.get('/serie', async (req, res) => {
  try {
    const dados = await obterSerieHistorica({
      siglas: req.query.siglas || req.query.sigla,
      anoInicio: req.query.anoInicio,
      anoFim: req.query.anoFim,
      periodo: req.query.periodo,
      incluirCub: req.query.incluirCub,
      cubEstado: req.query.cubEstado || req.query.estado,
      cubProjeto: req.query.cubProjeto || req.query.projeto,
      cubDesonerado: req.query.cubDesonerado ?? req.query.desonerado,
    });
    res.json(dados);
  } catch (err) {
    responderErro(res, err, 'serie');
  }
});

// ─── GET /api/indices/matriz ─────────────────────────────────
router.get('/matriz', async (req, res) => {
  try {
    const dados = await obterMatrizIndice({
      sigla: req.query.sigla || 'INCC-M',
      anoInicio: req.query.anoInicio,
      anoFim: req.query.anoFim,
    });
    res.json(dados);
  } catch (err) {
    responderErro(res, err, 'matriz');
  }
});

// ─── POST /api/indices/reajuste ──────────────────────────────
router.post('/reajuste', async (req, res) => {
  try {
    const dados = await calcularReajusteMonetario({
      ...(req.body || {}),
      empresaId: req.empresaId,
    });
    res.json(dados);
  } catch (err) {
    responderErro(res, err, 'reajuste');
  }
});

module.exports = router;
