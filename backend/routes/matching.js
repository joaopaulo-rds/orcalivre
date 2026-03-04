/**
 * routes/matching.js
 * Rotas REST para o Serviço de Matching de Preços + Persistência via Prisma
 *
 * Monte no server.js:
 *   app.use('/api/matching', require('./routes/matching'));
 *
 * Endpoints:
 *   POST /api/matching/parear          → pareia lote de itens
 *   POST /api/matching/busca-livre     → busca textual para re-pareamento manual
 *   POST /api/matching/pareiar-manual  → confirma um pareamento manual
 *   POST /api/matching/salvar-orcamento → salva itens pareados no banco (Prisma)
 *   GET  /api/matching/stats/:orcamentoId → estatísticas de pareamento de um orçamento
 */

'use strict';

const express = require('express');
const router  = express.Router();
const match   = require('../services/matchingPrecos');

// ── Lazy-load Prisma para não quebrar o módulo se não estiver configurado ──
let prisma;
function getPrisma() {
  if (!prisma) {
    const { PrismaClient } = require('@prisma/client');
    prisma = new PrismaClient();
  }
  return prisma;
}

// ─────────────────────────────────────────────────────────────
// HELPER: busca insumos do banco com cache de 10 minutos
// Em produção, troque por Redis. Em dev, esse Map é suficiente.
// ─────────────────────────────────────────────────────────────
let _insumoCache = null;
let _insumoCacheTs = 0;
const INSUMO_CACHE_TTL = 10 * 60 * 1000; // 10 min

async function getInsumos() {
  if (_insumoCache && Date.now() - _insumoCacheTs < INSUMO_CACHE_TTL) {
    return _insumoCache;
  }
  const db = getPrisma();
  // Ajuste os campos conforme o seu schema Prisma:
  // model Insumo { id Int, codigo String?, descricao String, unidade String?, precoUnitario Float?, fonte String?, mes String?, estado String? }
  _insumoCache = await db.insumo.findMany({
    select: { id: true, codigo: true, descricao: true, unidade: true, precoDesonerado: true, fonte: true, estado: true },
  });
  // Normaliza precoDesonerado → precoUnitario (formato esperado pelo serviço de matching)
  _insumoCache = _insumoCache.map(ins => ({
    ...ins,
    precoUnitario: ins.precoDesonerado ? parseFloat(ins.precoDesonerado.toString()) : null,
  }));
  _insumoCacheTs = Date.now();
  console.log(`[matching] Cache de insumos carregado: ${_insumoCache.length} registros.`);
  return _insumoCache;
}

// Força invalidação do cache (chame após importar SINAPI)
function invalidarCacheInsumos() {
  _insumoCache = null;
  match.cache.clear();
}

// ─────────────────────────────────────────────────────────────
// POST /api/matching/parear
// Body: { itens: EstimativaItem[], options?: { topN, minScore } }
// ─────────────────────────────────────────────────────────────
router.post('/parear', async (req, res) => {
  const { itens, options = {} } = req.body;

  if (!Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({ success: false, error: 'Array "itens" é obrigatório e não pode ser vazio.' });
  }

  try {
    const insumos = await getInsumos();
    const { resultados, stats } = await match.matchLote(itens, insumos, options);

    res.json({
      success: true,
      data: {
        resultados,
        stats,
        cacheSize: match.cache.size,
        totalInsumos: insumos.length,
      },
    });
  } catch (err) {
    console.error('[matching/parear]', err.message);
    const isDbError = err.message.includes('insumos vazia') || err.message.includes('prisma');
    res.status(isDbError ? 503 : 500).json({
      success: false,
      error: err.message,
      hint: isDbError ? 'Verifique se o SINAPI foi importado para o banco de dados.' : undefined,
    });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/matching/busca-livre
// Body: { query: string, limit?: number }
// ─────────────────────────────────────────────────────────────
router.post('/busca-livre', async (req, res) => {
  const { query, limit = 10 } = req.body;

  if (!query || String(query).trim().length < 2) {
    return res.status(400).json({ success: false, error: 'Campo "query" deve ter pelo menos 2 caracteres.' });
  }

  try {
    const insumos   = await getInsumos();
    const resultados = match.buscaLivre(query, insumos, Math.min(limit, 20));
    res.json({ success: true, data: resultados });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/matching/pareiar-manual
// Body: { item: {...}, insumoId: number }
// ─────────────────────────────────────────────────────────────
router.post('/pareiar-manual', async (req, res) => {
  const { item, insumoId } = req.body;

  if (!item || !insumoId) {
    return res.status(400).json({ success: false, error: '"item" e "insumoId" são obrigatórios.' });
  }

  try {
    const db      = getPrisma();
    const insumo  = await db.insumo.findUnique({ where: { id: Number(insumoId) } });
    if (!insumo) return res.status(404).json({ success: false, error: 'Insumo não encontrado.' });

    const resultado = match.pareiarManual(item, insumo);
    res.json({ success: true, data: resultado });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/matching/salvar-orcamento
// Persiste os itens do wizard + matching no banco via Prisma
//
// Body: {
//   orcamentoId: number,
//   resultados: MatchResultado[],       ← output de /parear
//   substituirExistentes?: boolean,     ← default false
// }
//
// Schema Prisma esperado (ajuste ao seu projeto):
//   model ItemOrcamento {
//     id               Int      @id @default(autoincrement())
//     orcamentoId      Int
//     ordem            Int
//     grupo            String?
//     descricao        String
//     unidade          String?
//     quantidade       Float?
//     precoUnitario    Float?
//     precoTotal       Float?
//     insumoId         Int?
//     confiancaMatch   String?  // ALTA | MEDIA | BAIXA | MANUAL
//     scoreMatch       Float?
//     pareadoAuto      Boolean  @default(false)
//     createdAt        DateTime @default(now())
//     updatedAt        DateTime @updatedAt
//   }
// ─────────────────────────────────────────────────────────────
router.post('/salvar-orcamento', async (req, res) => {
  const { orcamentoId, resultados, substituirExistentes = false } = req.body;

  if (!orcamentoId || !Array.isArray(resultados) || resultados.length === 0) {
    return res.status(400).json({
      success: false,
      error: '"orcamentoId" e "resultados" (array não vazio) são obrigatórios.',
    });
  }

  const db = getPrisma();

  try {
    // Verifica se o orçamento existe
    const orcamento = await db.orcamento.findUnique({ where: { id: Number(orcamentoId) } });
    if (!orcamento) {
      return res.status(404).json({ success: false, error: `Orçamento #${orcamentoId} não encontrado.` });
    }

    // Apaga itens anteriores gerados por wizard (se solicitado)
    if (substituirExistentes) {
      await db.itemOrcamento.deleteMany({
        where: { orcamentoId: Number(orcamentoId), pareadoAuto: true },
      });
    }

    // Mapeia resultados → registros do banco
    const registros = resultados.map((r, idx) => ({
      orcamentoId:   Number(orcamentoId),
      ordem:         idx + 1,
      grupo:         r.item.grupo         ?? null,
      descricao:     r.item.descricao,
      unidade:       r.item.unidade        ?? null,
      quantidade:    r.item.quantidade     ?? null,
      precoUnitario: r.insumoSugerido?.precoUnitario ?? null,
      precoTotal:    r.precoTotal          ?? null,
      insumoId:      r.insumoSugerido?.id  ?? null,
      confiancaMatch:r.confianca,
      scoreMatch:    r.score,
      pareadoAuto:   r.pareado,
    }));

    // Bulk insert — createMany é O(1) trip ao banco
    const created = await db.itemOrcamento.createMany({ data: registros });

    // Atualiza timestamp do orçamento
    await db.orcamento.update({
      where: { id: Number(orcamentoId) },
      data:  { updatedAt: new Date() },
    });

    // Estatísticas para o frontend
    const stats = {
      totalInseridos:  created.count,
      pareados:        registros.filter(r => r.pareadoAuto).length,
      semPareamento:   registros.filter(r => !r.pareadoAuto).length,
      valorEstimado:   registros.reduce((s, r) => s + (r.precoTotal ?? 0), 0),
    };

    res.json({
      success: true,
      message: `${created.count} itens inseridos no orçamento #${orcamentoId}.`,
      data: stats,
    });

  } catch (err) {
    console.error('[matching/salvar-orcamento]', err);
    res.status(500).json({ success: false, error: 'Erro ao persistir itens. ' + err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// GET /api/matching/stats/:orcamentoId
// Resumo de pareamento para exibir no painel
// ─────────────────────────────────────────────────────────────
router.get('/stats/:orcamentoId', async (req, res) => {
  const { orcamentoId } = req.params;
  const db = getPrisma();

  try {
    const itens = await db.itemOrcamento.findMany({
      where:  { orcamentoId: Number(orcamentoId) },
      select: { confiancaMatch: true, scoreMatch: true, pareadoAuto: true, precoTotal: true },
    });

    if (!itens.length) {
      return res.json({ success: true, data: null, message: 'Nenhum item encontrado.' });
    }

    const contar = (c) => itens.filter(i => i.confiancaMatch === c).length;

    res.json({
      success: true,
      data: {
        orcamentoId:        Number(orcamentoId),
        total:              itens.length,
        pareados:           itens.filter(i => i.pareadoAuto).length,
        alta:               contar('ALTA'),
        media:              contar('MEDIA'),
        baixa:              contar('BAIXA'),
        manual:             contar('MANUAL'),
        taxaPareamento:     parseFloat(((itens.filter(i => i.pareadoAuto).length / itens.length) * 100).toFixed(1)),
        valorTotalEstimado: parseFloat(itens.reduce((s, i) => s + (i.precoTotal ?? 0), 0).toFixed(2)),
        scoresMedio:        parseFloat((itens.reduce((s, i) => s + (i.scoreMatch ?? 0), 0) / itens.length).toFixed(4)),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Expõe função de invalidação do cache (útil pós-importação SINAPI)
router.invalidarCache = invalidarCacheInsumos;

module.exports = router;
