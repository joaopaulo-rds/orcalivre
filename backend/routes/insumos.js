// routes/insumos.js — Busca na base SINAPI/TCPO
const express = require('express')
const { param, validationResult } = require('express-validator')
const prisma = require('../lib/prisma')

const router = express.Router()

// ─── GET /api/insumos ─────────────────────────────────────────────────────────
// Parâmetros: busca, uf, desonerado, fonte, page, limit
// Retorna lista paginada com preço para o estado selecionado
router.get('/', async (req, res) => {
  try {
    const { busca, uf, desonerado, fonte, naoContem, page = 1, limit = 40 } = req.query

    const skip = (Number(page) - 1) * Number(limit)

    const palavrasBusca = busca ? busca.trim().split(/\s+/).filter(p => p.length > 0) : [];
    const palavrasNaoContem = naoContem ? naoContem.trim().split(/\s+/).filter(p => p.length > 0) : [];

    // Filtro base
    const where = {
      ativo: true,
      ...(fonte && { fonte }),
      ...(palavrasBusca.length > 0 && {
        AND: palavrasBusca.map(palavra => ({
          OR: [
            { codigo:    { contains: palavra, mode: 'insensitive' } },
            { descricao: { contains: palavra, mode: 'insensitive' } },
          ],
        })),
      }),
      ...(palavrasNaoContem.length > 0 && {
        NOT: {
          OR: palavrasNaoContem.map(palavra => ({
            descricao: { contains: palavra, mode: 'insensitive' },
          })),
        },
      }),
    }

    const whereComPreco = uf ? {
      ...where,
      precos: {
        some: {
          precoUnitario: { not: null },
        }
      }
    } : where

    const [insumos, total] = await Promise.all([
      prisma.insumo.findMany({
        where: whereComPreco,
        skip,
        take: Number(limit),
        orderBy: { codigo: 'asc' },
        include: uf
          ? {
              precos: {
                where: {
                  uf: uf.toUpperCase(),
                  ...(desonerado !== undefined && {
                    desonerado: desonerado === 'true',
                  }),
                  precoUnitario: { not: null },
                },
                select: { uf: true, desonerado: true, precoUnitario: true },
              },
            }
          : false,
      }),
      prisma.insumo.count({ where: whereComPreco }),
    ])

    // Achatar preços para facilitar o uso no frontend
    const data = insumos.map(insumo => {
      if (!uf || !insumo.precos) return insumo
      const { precos, ...resto } = insumo
      const precoSelecionado = precos[0]?.precoUnitario ?? null
      return { ...resto, precoUnitario: precoSelecionado, uf: uf.toUpperCase() }
    })

    res.json({
      data,
      meta: {
        total,
        page:       Number(page),
        limit:      Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    })
  } catch (err) {
    console.error('[insumos GET /]', err)
    res.status(500).json({ error: 'Erro ao buscar insumos' })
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
    if (!versao) return res.status(404).json({ error: 'Nenhuma versão SINAPI ativa' })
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
