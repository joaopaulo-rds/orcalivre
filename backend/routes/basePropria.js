const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');
const { correspondePalavras } = require('../lib/busca');

// Gera código automático no formato BP-NNNN por empresa
async function gerarCodigoBasePropria(empresaId) {
  const contador = await prisma.contadorBasePropria.upsert({
    where: { empresaId },
    update: { contador: { increment: 1 } },
    create: { empresaId, contador: 1 },
  });
  return `BP-${String(contador.contador).padStart(4, '0')}`;
}

// Todas as rotas requerem autenticação
router.use(autenticar);

// GET / — listar composições da empresa com busca e paginação
router.get('/', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const { busca, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 20);
    const skip = (pageNum - 1) * limitNum;

    const where = { empresaId };

    let composicoes;
    let total;

    if (busca && String(busca).trim()) {
      const todas = await prisma.basePropiaComposicao.findMany({
        where,
        orderBy: { criadoEm: 'desc' },
        include: { insumos: { orderBy: { descricao: 'asc' } } },
      });
      const filtradas = todas.filter(c =>
        correspondePalavras([c.descricao, c.codigo], busca)
      );
      total = filtradas.length;
      composicoes = filtradas.slice(skip, skip + limitNum);
    } else {
      [composicoes, total] = await Promise.all([
        prisma.basePropiaComposicao.findMany({
          where,
          skip,
          take: limitNum,
          orderBy: { criadoEm: 'desc' },
          include: { insumos: { orderBy: { descricao: 'asc' } } },
        }),
        prisma.basePropiaComposicao.count({ where }),
      ]);
    }

    res.json({
      composicoes,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao listar base própria', details: err.message });
  }
});

// GET /:id — detalhe de uma composição
router.get('/:id', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const composicao = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
      include: { insumos: { orderBy: { descricao: 'asc' } } },
    });
    if (!composicao) return res.status(404).json({ error: 'Composição não encontrada' });
    res.json(composicao);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar composição', details: err.message });
  }
});

// POST / — criar nova composição
router.post('/', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const { codigo, descricao, unidade, precoUnitario, observacoes, insumos } = req.body;

    if (!descricao || !unidade) {
      return res.status(400).json({ error: 'Descrição e unidade são obrigatórios' });
    }

    const composicao = await prisma.basePropiaComposicao.create({
      data: {
        empresaId,
        codigo: await gerarCodigoBasePropria(empresaId),
        descricao,
        unidade,
        precoUnitario: precoUnitario || 0,
        observacoes: observacoes || null,
        ...(insumos && insumos.length > 0 && {
          insumos: {
            create: insumos.map(ins => ({
              codigo: ins.codigo || null,
              descricao: ins.descricao,
              unidade: ins.unidade,
              coeficiente: ins.coeficiente || 1,
              precoUnitario: ins.precoUnitario || 0,
              tipo: ins.tipo || 'MATERIAL',
            })),
          },
        }),
      },
      include: { insumos: true },
    });

    res.status(201).json(composicao);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao criar composição', details: err.message });
  }
});

// PUT /:id — editar composição
router.put('/:id', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const existing = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!existing) return res.status(404).json({ error: 'Composição não encontrada' });

    const { codigo, descricao, unidade, precoUnitario, observacoes } = req.body;

    const composicao = await prisma.basePropiaComposicao.update({
      where: { id: req.params.id },
      data: {
        ...(codigo !== undefined && { codigo }),
        ...(descricao && { descricao }),
        ...(unidade && { unidade }),
        ...(precoUnitario !== undefined && { precoUnitario }),
        ...(observacoes !== undefined && { observacoes }),
      },
      include: { insumos: { orderBy: { descricao: 'asc' } } },
    });

    res.json(composicao);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao editar composição', details: err.message });
  }
});

// DELETE /:id — excluir composição (cascade nos insumos)
router.delete('/:id', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const existing = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!existing) return res.status(404).json({ error: 'Composição não encontrada' });

    await prisma.basePropiaComposicao.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao excluir composição', details: err.message });
  }
});

// POST /:id/insumos — adicionar insumo a uma composição
router.post('/:id/insumos', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const composicao = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!composicao) return res.status(404).json({ error: 'Composição não encontrada' });

    const { codigo, descricao, unidade, coeficiente, precoUnitario, tipo } = req.body;
    if (!descricao || !unidade) {
      return res.status(400).json({ error: 'Descrição e unidade são obrigatórios' });
    }

    const insumo = await prisma.basePropriaInsumo.create({
      data: {
        composicaoId: req.params.id,
        codigo: codigo || null,
        descricao,
        unidade,
        coeficiente: coeficiente || 1,
        precoUnitario: precoUnitario || 0,
        tipo: tipo || 'MATERIAL',
      },
    });

    res.status(201).json(insumo);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao adicionar insumo', details: err.message });
  }
});

// PUT /:id/insumos/:insumoId — editar insumo
router.put('/:id/insumos/:insumoId', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const composicao = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!composicao) return res.status(404).json({ error: 'Composição não encontrada' });

    const { codigo, descricao, unidade, coeficiente, precoUnitario, tipo } = req.body;

    const insumo = await prisma.basePropriaInsumo.update({
      where: { id: req.params.insumoId },
      data: {
        ...(codigo !== undefined && { codigo }),
        ...(descricao && { descricao }),
        ...(unidade && { unidade }),
        ...(coeficiente !== undefined && { coeficiente }),
        ...(precoUnitario !== undefined && { precoUnitario }),
        ...(tipo && { tipo }),
      },
    });

    res.json(insumo);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao editar insumo', details: err.message });
  }
});

// DELETE /:id/insumos/:insumoId — remover insumo
router.delete('/:id/insumos/:insumoId', async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const composicao = await prisma.basePropiaComposicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!composicao) return res.status(404).json({ error: 'Composição não encontrada' });

    const insumoExistente = await prisma.basePropriaInsumo.findFirst({
      where: { id: req.params.insumoId, composicaoId: req.params.id },
    });
    if (!insumoExistente) return res.status(404).json({ error: 'Insumo não encontrado nesta composição' });

    await prisma.basePropriaInsumo.delete({ where: { id: req.params.insumoId } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao remover insumo', details: err.message });
  }
});

module.exports = router;
