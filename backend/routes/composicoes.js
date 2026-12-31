// routes/composicoes.js — Busca de composições SINAPI
const express = require('express');
const {
  buscarComposicoes,
  listarGruposComposicoes,
  detalharComposicao,
  compararPrecosPorUfComposicao,
} = require('../services/sinapiService');

const router = express.Router();

// ─── GET /api/composicoes ─────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const resultado = await buscarComposicoes(req.query);
    res.json(resultado);
  } catch (err) {
    console.error('[composicoes GET /]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar composições' });
  }
});

// ─── GET /api/composicoes/grupos ──────────────────────────────────────────────
router.get('/grupos', async (req, res) => {
  try {
    const grupos = await listarGruposComposicoes();
    res.json(grupos);
  } catch (err) {
    console.error('[composicoes GET /grupos]', err);
    res.status(500).json({ error: 'Erro ao buscar grupos' });
  }
});

// ─── GET /api/composicoes/:codigo/comparativo-uf ──────────────────────────────
router.get('/:codigo/comparativo-uf', async (req, res) => {
  try {
    const comparativo = await compararPrecosPorUfComposicao(req.params.codigo, req.query);
    if (!comparativo) {
      return res.status(404).json({ error: 'Composição não encontrada' });
    }
    res.json(comparativo);
  } catch (err) {
    console.error('[composicoes GET /:codigo/comparativo-uf]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao comparar preços por estado' });
  }
});

// ─── GET /api/composicoes/:codigo ─────────────────────────────────────────────
router.get('/:codigo', async (req, res) => {
  try {
    const composicao = await detalharComposicao(req.params.codigo, req.query);
    if (!composicao) {
      return res.status(404).json({ error: 'Composição não encontrada' });
    }
    res.json(composicao);
  } catch (err) {
    console.error('[composicoes GET /:codigo]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar composição' });
  }
});

module.exports = router;
