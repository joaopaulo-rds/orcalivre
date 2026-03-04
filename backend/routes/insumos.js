// routes/insumos.js — Busca na base SINAPI/TCPO
const express = require('express');
const { param, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');

const router = express.Router();

// ─── GET /api/insumos — Busca com filtros e paginação ─────
router.get('/', async (req, res) => {
  try {
    const { busca, estado, fonte, page = 1, limit = 40 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const where = {
      ...(busca && {
        OR: [
          { codigo:    { contains: busca, mode: 'insensitive' } },
          { descricao: { contains: busca, mode: 'insensitive' } },
        ],
      }),
      ...(estado && { estado }),
      ...(fonte  && { fonte }),
    };

    const [data, total] = await Promise.all([
      prisma.insumo.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { codigo: 'asc' },
      }),
      prisma.insumo.count({ where }),
    ]);

    res.json({
      data,
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {
    console.error('[insumos]', err);
    res.status(500).json({ error: 'Erro ao buscar insumos' });
  }
});

// ─── GET /api/insumos/:id ──────────────────────────────────
router.get('/:id', [param('id').isUUID()], async (req, res) => {
  try {
    const errs = validationResult(req);
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() });

    const insumo = await prisma.insumo.findUnique({ where: { id: req.params.id } });
    if (!insumo) return res.status(404).json({ error: 'Insumo não encontrado' });
    res.json(insumo);
  } catch { res.status(500).json({ error: 'Erro ao buscar insumo' }); }
});

module.exports = router;
