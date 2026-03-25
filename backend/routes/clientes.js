// routes/clientes.js — CRUD completo de clientes
const express = require('express');
const { body, param, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─── GET /api/clientes — Lista com busca e paginação ──────
router.get('/', autenticar, async (req, res) => {
  try {
    const { busca, tipoObra, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const empresaId = req.empresa.empresaId;

    const where = {
      empresaId,
      ...(busca && (() => {
        const palavras = busca.trim().split(/\s+/).filter(p => p.length > 0);
        if (palavras.length === 1) {
          return {
            OR: [
              { nome:     { contains: palavras[0], mode: 'insensitive' } },
              { email:    { contains: palavras[0], mode: 'insensitive' } },
              { cnpjCpf:  { contains: palavras[0], mode: 'insensitive' } },
            ],
          };
        }
        return {
          AND: palavras.map(palavra => ({
            OR: [
              { nome:    { contains: palavra, mode: 'insensitive' } },
              { email:   { contains: palavra, mode: 'insensitive' } },
              { cnpjCpf: { contains: palavra, mode: 'insensitive' } },
            ],
          })),
        };
      })()),
      ...(tipoObra && { tipoObra }),
    };

    const [data, total] = await Promise.all([
      prisma.cliente.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { orcamentos: true } } },
      }),
      prisma.cliente.count({ where }),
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
    console.error('[clientes]', err);
    res.status(500).json({ error: 'Erro ao listar clientes' });
  }
});

// ─── GET /api/clientes/:id ─────────────────────────────────
router.get('/:id', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const cliente = await prisma.cliente.findFirst({
      where: { id: req.params.id, empresaId: req.empresa.empresaId },
      include: {
        orcamentos: {
          select: { id: true, nome: true, status: true, totalComBdi: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
        _count: { select: { orcamentos: true } },
      },
    });
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado' });
    res.json(cliente);
  } catch { res.status(500).json({ error: 'Erro ao buscar cliente' }); }
});

// ─── POST /api/clientes ────────────────────────────────────
router.post('/', autenticar, [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('email').optional({ checkFalsy: true }).isEmail().withMessage('Email inválido'),
  body('tipoObra').optional().isIn(['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO']),
], validate, async (req, res) => {
  try {
    const { nome, email, telefone, celular, endereco, cnpjCpf, tipoObra } = req.body;
    const cliente = await prisma.cliente.create({
      data: {
        nome,
        email:     email    || null,
        telefone:  telefone || null,
        celular:   celular  || null,
        endereco:  endereco || null,
        cnpjCpf:   cnpjCpf  || null,
        tipoObra:  tipoObra || 'NAO_DEFINIDO',
        empresaId: req.empresa.empresaId,
      },
    });
    res.status(201).json(cliente);
  } catch (err) {
    console.error('[clientes]', err);
    res.status(500).json({ error: 'Erro ao criar cliente' });
  }
});

// ─── PUT /api/clientes/:id ─────────────────────────────────
router.put('/:id', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    // Verifica propriedade antes de atualizar
    const existente = await prisma.cliente.findFirst({
      where: { id: req.params.id, empresaId: req.empresa.empresaId },
    });
    if (!existente) return res.status(404).json({ error: 'Cliente não encontrado' });

    const { nome, email, telefone, celular, endereco, cnpjCpf, tipoObra } = req.body;
    const cliente = await prisma.cliente.update({
      where: { id: req.params.id },
      data: {
        ...(nome     !== undefined && { nome }),
        ...(email    !== undefined && { email:    email    || null }),
        ...(telefone !== undefined && { telefone: telefone || null }),
        ...(celular  !== undefined && { celular:  celular  || null }),
        ...(endereco !== undefined && { endereco: endereco || null }),
        ...(cnpjCpf  !== undefined && { cnpjCpf:  cnpjCpf  || null }),
        ...(tipoObra !== undefined && { tipoObra }),
      },
    });
    res.json(cliente);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Cliente não encontrado' });
    res.status(500).json({ error: 'Erro ao atualizar cliente' });
  }
});

// ─── DELETE /api/clientes/:id ──────────────────────────────
router.delete('/:id', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    // Verifica propriedade antes de excluir
    const existente = await prisma.cliente.findFirst({
      where: { id: req.params.id, empresaId: req.empresa.empresaId },
    });
    if (!existente) return res.status(404).json({ error: 'Cliente não encontrado' });

    const count = await prisma.orcamento.count({ where: { clienteId: req.params.id } });
    if (count > 0) {
      return res.status(409).json({
        error: `Cliente possui ${count} orçamento(s). Exclua os orçamentos primeiro.`,
      });
    }
    await prisma.cliente.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Cliente não encontrado' });
    res.status(500).json({ error: 'Erro ao excluir cliente' });
  }
});

module.exports = router;
