// routes/cronograma.js — Gestão de Cronograma (Fase 3)
const express = require('express');
const { body, param, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─── GET /api/cronograma/:orcamentoId ──────────────────────
router.get('/:orcamentoId', [param('orcamentoId').isUUID()], validate, async (req, res) => {
  try {
    const tarefas = await prisma.cronogramaTarefa.findMany({
      where: { orcamentoId: req.params.orcamentoId },
      orderBy: { ordem: 'asc' },
    });
    res.json({ data: tarefas });
  } catch { res.status(500).json({ error: 'Erro ao listar cronograma' }); }
});

// ─── POST /api/cronograma ──────────────────────────────────
router.post('/', [
  body('orcamentoId').isUUID(),
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
], validate, async (req, res) => {
  try {
    const { orcamentoId, nome, duracaoDias, predecessoras, inicio, termino, percentualConcluido, ordem } = req.body;
    const tarefa = await prisma.cronogramaTarefa.create({
      data: {
        orcamentoId, nome,
        duracaoDias:          duracaoDias          || null,
        predecessoras:        predecessoras        || null,
        inicio:               inicio               ? new Date(inicio)  : null,
        termino:              termino              ? new Date(termino) : null,
        percentualConcluido:  percentualConcluido  ?? 0,
        ordem:                ordem                ?? 0,
      },
    });
    res.status(201).json(tarefa);
  } catch (err) {
    console.error('[cronograma]', err);
    res.status(500).json({ error: 'Erro ao criar tarefa' });
  }
});

// ─── PUT /api/cronograma/:id ───────────────────────────────
router.put('/:id', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const { nome, duracaoDias, predecessoras, inicio, termino, percentualConcluido, ordem } = req.body;
    const tarefa = await prisma.cronogramaTarefa.update({
      where: { id: req.params.id },
      data: {
        ...(nome                !== undefined && { nome }),
        ...(duracaoDias         !== undefined && { duracaoDias }),
        ...(predecessoras       !== undefined && { predecessoras }),
        ...(inicio              !== undefined && { inicio: inicio ? new Date(inicio) : null }),
        ...(termino             !== undefined && { termino: termino ? new Date(termino) : null }),
        ...(percentualConcluido !== undefined && { percentualConcluido }),
        ...(ordem               !== undefined && { ordem }),
      },
    });
    res.json(tarefa);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Tarefa não encontrada' });
    res.status(500).json({ error: 'Erro ao atualizar tarefa' });
  }
});

// ─── DELETE /api/cronograma/:id ────────────────────────────
router.delete('/:id', [param('id').isUUID()], validate, async (req, res) => {
  try {
    await prisma.cronogramaTarefa.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Tarefa não encontrada' });
    res.status(500).json({ error: 'Erro ao excluir tarefa' });
  }
});

module.exports = router;
