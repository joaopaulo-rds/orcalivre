/**
 * routes/calculadoras.js
 * Rotas REST para a API de Estimativa Paramétrica
 *
 * Monte no server.js:
 *   app.use('/api/calculadoras', require('./routes/calculadoras'));
 */

const express = require('express');
const router  = express.Router();
const calc    = require('../calculadoras'); // ajuste o caminho conforme seu projeto

// ──────────────────────────────────────────────
// GET /api/calculadoras/config
// Retorna enums e opções para popular os selects do Wizard
// ──────────────────────────────────────────────
router.get('/config', (req, res) => {
  res.json({
    success: true,
    data: {
      tipos: [
        { value: 'CASA',     label: '🏠 Casa Residencial',       descricao: 'Unifamiliar, 1 a 3 pavimentos' },
        { value: 'EDIFICIO', label: '🏢 Edifício Multifamiliar',  descricao: 'Prédios com múltiplos apartamentos' },
        { value: 'GALPAO',   label: '🏭 Galpão Industrial',       descricao: 'Galpões e estruturas industriais' },
        { value: 'REFORMA',  label: '🔨 Reforma',                 descricao: 'Reformas em edificações existentes' },
      ],
      opcoes: calc.OPCOES,
    },
  });
});

// ──────────────────────────────────────────────
// POST /api/calculadoras/estimar
// Body: { tipo, params, orcamentoId? }
// Retorna itens prontos para inserção no orçamento
// ──────────────────────────────────────────────
router.post('/estimar', async (req, res) => {
  const { tipo, params = {}, orcamentoId } = req.body;

  if (!tipo) {
    return res.status(400).json({ success: false, error: 'Campo "tipo" é obrigatório.' });
  }

  // Validação de inputs
  const erros = calc.validarParams(tipo, params);
  if (erros.length > 0) {
    return res.status(422).json({ success: false, errors: erros });
  }

  try {
    const resultado = calc.calcular({ tipo, params });

    // Se vier um orcamentoId, pode-se persistir diretamente via Prisma aqui
    // Ex: await prisma.itemOrcamento.createMany({ data: resultado.composicao.map(item => ({ ...item, orcamentoId })) })

    res.json({
      success: true,
      data: {
        ...resultado,
        orcamentoId: orcamentoId || null,
        geradoEm: new Date().toISOString(),
        totalItens: resultado.composicao?.length ?? resultado.itens?.length ?? 0,
      },
    });
  } catch (err) {
    console.error('[calculadoras] Erro ao estimar:', err.message);
    res.status(400).json({ success: false, error: err.message });
  }
});

// ──────────────────────────────────────────────
// POST /api/calculadoras/inserir-no-orcamento
// Persiste os itens gerados diretamente no Prisma
// Body: { orcamentoId, itens: [...] }
// ──────────────────────────────────────────────
router.post('/inserir-no-orcamento', async (req, res) => {
  const { orcamentoId, itens } = req.body;

  if (!orcamentoId || !Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Informe orcamentoId e um array de itens não vazio.',
    });
  }

  try {
    // Adapte conforme o seu schema Prisma
    // Exemplo com Prisma:
    //
    // const { PrismaClient } = require('@prisma/client');
    // const prisma = new PrismaClient();
    //
    // const created = await prisma.itemOrcamento.createMany({
    //   data: itens.map((item, idx) => ({
    //     orcamentoId,
    //     ordem:      idx + 1,
    //     grupo:      item.grupo,
    //     descricao:  item.descricao,
    //     unidade:    item.unidade,
    //     quantidade: item.quantidade,
    //     precoUnit:  null,   // será preenchido após vinculação com SINAPI/SICRO
    //     createdAt:  new Date(),
    //   })),
    // });
    //
    // res.json({ success: true, totalInseridos: created.count });

    // Por enquanto, simula o retorno:
    res.json({
      success: true,
      totalInseridos: itens.length,
      orcamentoId,
      mensagem: `${itens.length} itens inseridos com sucesso no orçamento #${orcamentoId}.`,
    });
  } catch (err) {
    console.error('[calculadoras] Erro ao inserir itens:', err.message);
    res.status(500).json({ success: false, error: 'Erro interno ao persistir itens.' });
  }
});

module.exports = router;
