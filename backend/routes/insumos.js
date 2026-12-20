// routes/insumos.js — Busca na base SINAPI/TCPO
const express = require('express')
const { param, validationResult } = require('express-validator')
const prisma = require('../lib/prisma')
const config = require('../lib/config')
const { buscarIdsPaginados } = require('../lib/busca')

const router = express.Router()

// ─── GET /api/insumos ─────────────────────────────────────────────────────────
// Parâmetros: busca, uf, desonerado, fonte, page, limit
// Retorna lista paginada com preço para o estado selecionado
router.get('/', async (req, res) => {
  try {
    const { busca, uf, desonerado, fonte, naoContem, page = 1, limit = 40 } = req.query

    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 40)
    const skip = (pageNum - 1) * limitNum
    const ufUpper = uf ? String(uf).toUpperCase() : null

    if (fonte && !config.FONTES_INSUMO.includes(String(fonte))) {
      return res.status(400).json({ error: `Fonte inválida. Use: ${config.FONTES_INSUMO.join(', ')}` })
    }

    const usaBuscaTexto = Boolean(
      (busca && String(busca).trim()) ||
      (naoContem && String(naoContem).trim())
    )

    const includePrecos = ufUpper
      ? {
          precos: {
            where: {
              uf: ufUpper,
              ...(desonerado !== undefined && {
                desonerado: desonerado === 'true',
              }),
              precoUnitario: { not: null },
            },
            select: { uf: true, desonerado: true, precoUnitario: true },
            take: 1,
          },
        }
      : false

    let insumos
    let total

    if (usaBuscaTexto) {
      const ativoSql = config.isSqlite() ? 'i."ativo" = 1' : 'i."ativo" = true'
      const whereExtraSql = [ativoSql]
      const paramsExtras = []

      if (fonte) {
        whereExtraSql.push(`i."fonte" = {{P${paramsExtras.length}}}`)
        paramsExtras.push(String(fonte))
      }
      if (ufUpper) {
        whereExtraSql.push(
          'EXISTS (SELECT 1 FROM "insumo_precos" ip WHERE ip."insumoId" = i."id" AND ip."precoUnitario" IS NOT NULL)'
        )
      }

      const resultadoIds = await buscarIdsPaginados({
        prisma,
        tabela: 'insumos',
        alias: 'i',
        colunasBusca: ['codigo', 'descricao'],
        colunaNaoContem: 'descricao',
        busca: busca || null,
        naoContem: naoContem || null,
        whereExtraSql,
        paramsExtras,
        orderBySql: 'i."codigo" ASC',
        page: pageNum,
        limit: limitNum,
      })

      total = resultadoIds.total
      insumos = resultadoIds.ids.length > 0
        ? await prisma.insumo.findMany({
            where: { id: { in: resultadoIds.ids } },
            orderBy: { codigo: 'asc' },
            include: includePrecos,
          })
        : []
    } else {
      const where = {
        ativo: true,
        ...(fonte && { fonte: String(fonte) }),
      }
      const whereComPreco = ufUpper ? {
        ...where,
        precos: {
          some: {
            precoUnitario: { not: null },
          },
        },
      } : where

      ;[insumos, total] = await Promise.all([
        prisma.insumo.findMany({
          where: whereComPreco,
          skip,
          take: limitNum,
          orderBy: { codigo: 'asc' },
          include: includePrecos,
        }),
        prisma.insumo.count({ where: whereComPreco }),
      ])
    }

    // Buscar preços SP em lote para insumos sem preço na UF solicitada
    let precosSPMap = {}
    if (ufUpper && ufUpper !== 'SP') {
      const semPreco = insumos.filter(i => !i.precos || i.precos.length === 0)
      if (semPreco.length > 0) {
        const idsSemPreco = semPreco.map(i => i.id)
        const precosSP = await prisma.insumoPreco.findMany({
          where: {
            insumoId: { in: idsSemPreco },
            uf: 'SP',
            ...(desonerado !== undefined && { desonerado: desonerado === 'true' }),
            precoUnitario: { not: null },
          },
          select: { insumoId: true, precoUnitario: true },
        })
        precosSPMap = Object.fromEntries(precosSP.map(p => [p.insumoId, p.precoUnitario]))
      }
    }

    // Achatar preços para facilitar o uso no frontend — com fallback para SP
    const data = insumos.map(insumo => {
      if (!ufUpper || !insumo.precos) return insumo
      const { precos, ...resto } = insumo
      const precoUF = precos[0]?.precoUnitario ?? null
      if (precoUF !== null) {
        return { ...resto, precoUnitario: precoUF, uf: ufUpper, usouFallbackSP: false }
      }
      const precoSP = precosSPMap[insumo.id] ?? null
      return {
        ...resto,
        precoUnitario: precoSP,
        precoFallbackSP: precoSP,
        uf: ufUpper,
        usouFallbackSP: precoSP !== null,
      }
    })

    res.json({
      data,
      meta: {
        total,
        page:       pageNum,
        limit:      limitNum,
        totalPages: Math.ceil(total / limitNum),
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
