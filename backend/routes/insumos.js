// routes/insumos.js — Busca na base SINAPI/TCPO
const express = require('express')
const prisma = require('../lib/prisma')
const { buscarInsumos, compararPrecosPorUfInsumo } = require('../services/sinapiService')

const router = express.Router()

// ─── GET /api/insumos ─────────────────────────────────────────────────────────
// Parâmetros: busca, uf, desonerado, fonte, page, limit
// Retorna lista paginada com preço para o estado selecionado
router.get('/', async (req, res) => {
  try {
    const resultado = await buscarInsumos(req.query)
    res.json(resultado)
  } catch (err) {
    console.error('[insumos GET /]', err)
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar insumos' })
  }
})

// ─── GET /api/insumos/versao/ativa ────────────────────────────────────────────
// Retorna a versão SINAPI atualmente ativa
router.get('/versao/ativa', async (req, res) => {
  try {
    const versao = await prisma.sinapiAtualizacao.findFirst({
      where:   { ativa: true },
      orderBy: { executadoEm: 'desc' },
    })
    if (!versao) return res.json({ ativa: null })
    res.json(versao)
  } catch (err) {
    console.error('[insumos GET /versao/ativa]', err)
    res.status(500).json({ error: 'Erro ao buscar versão ativa' })
  }
})

// ─── GET /api/insumos/por-codigo/:codigo ─────────────────────────────────────
// Busca insumo por código EXATO com preço para a UF informada
router.get('/por-codigo/:codigo', async (req, res) => {
  try {
    const { codigo } = req.params
    const { uf, desonerado } = req.query

    const insumo = await prisma.insumo.findFirst({
      where: { codigo: String(codigo), ativo: true },
      include: uf ? {
        precos: {
          where: {
            uf: String(uf).toUpperCase(),
            ...(desonerado !== undefined && {
              desonerado: desonerado === 'true',
            }),
          },
          select: { uf: true, desonerado: true, precoUnitario: true },
        },
      } : false,
    })

    if (!insumo) return res.status(404).json({ error: 'Insumo não encontrado' })

    const { precos, ...resto } = insumo
    const precoUnitario = precos?.[0]?.precoUnitario ?? null

    res.json({ ...resto, precoUnitario, uf: uf ? String(uf).toUpperCase() : null })
  } catch (err) {
    console.error('[insumos GET /por-codigo/:codigo]', err)
    res.status(500).json({ error: 'Erro ao buscar insumo por código' })
  }
})

// ─── GET /api/insumos/:codigo/comparativo-uf ──────────────────────────────────
// Comparativo rápido de preços entre as 27 UFs para um insumo SINAPI
router.get('/:codigo/comparativo-uf', async (req, res) => {
  try {
    const comparativo = await compararPrecosPorUfInsumo(req.params.codigo, req.query)
    if (!comparativo) return res.status(404).json({ error: 'Insumo não encontrado' })
    res.json(comparativo)
  } catch (err) {
    console.error('[insumos GET /:codigo/comparativo-uf]', err)
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao comparar preços por estado' })
  }
})

// ─── GET /api/insumos/:codigo ─────────────────────────────────────────────────
// Retorna insumo completo com todos os preços por UF
router.get('/:codigo', async (req, res) => {
  try {
    const { codigo } = req.params
    const insumo = await prisma.insumo.findFirst({
      where:   { codigo, ativo: true },
      include: { precos: { orderBy: [{ uf: 'asc' }, { desonerado: 'asc' }] } },
    })
    if (!insumo) return res.status(404).json({ error: 'Insumo não encontrado' })
    res.json(insumo)
  } catch (err) {
    console.error('[insumos GET /:codigo]', err)
    res.status(500).json({ error: 'Erro ao buscar insumo' })
  }
})

module.exports = router
