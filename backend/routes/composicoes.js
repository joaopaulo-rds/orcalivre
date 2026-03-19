// routes/composicoes.js — Busca de composições SINAPI
const express = require('express')
const prisma  = require('../lib/prisma')

const router = express.Router()

// ─── GET /api/composicoes ─────────────────────────────────────────────────────
// Parâmetros: busca, uf, desonerado, grupo, page, limit
// Retorna lista paginada com preço para o estado selecionado
router.get('/', async (req, res) => {
  try {
    const { busca, uf, desonerado, grupo, naoContem, page = 1, limit = 40 } = req.query

    const skip = (Number(page) - 1) * Number(limit)

    const palavrasBusca = busca ? busca.trim().split(/\s+/).filter(p => p.length > 0) : [];
    const palavrasNaoContem = naoContem ? naoContem.trim().split(/\s+/).filter(p => p.length > 0) : [];

    const where = {
      ativo: true,
      ...(grupo && { classificacao: { contains: grupo, mode: 'insensitive' } }),
      ...(palavrasBusca.length > 0 && {
        AND: palavrasBusca.map(palavra => ({
          OR: [
            { codigoSinapi: { contains: palavra, mode: 'insensitive' } },
            { descricao:    { contains: palavra, mode: 'insensitive' } },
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

    // Se uf informada, filtrar apenas composições que têm pelo menos um preço
    // (no estado solicitado OU em SP como fallback)
    const whereComPreco = uf ? {
      ...where,
      precos: {
        some: {
          precoUnitario: { not: null },
        }
      }
    } : where

    const [composicoes, total] = await Promise.all([
      prisma.composicao.findMany({
        where: whereComPreco,
        skip,
        take: Number(limit),
        orderBy: { codigoSinapi: 'asc' },
        include: uf
          ? {
              precos: {
                where: {
                  uf: uf.toUpperCase(),
                  ...(desonerado !== undefined && {
                    desonerado: desonerado === 'true',
                  }),
                },
                select: { uf: true, desonerado: true, precoUnitario: true },
              },
            }
          : false,
      }),
      prisma.composicao.count({ where: whereComPreco }),
    ])

    // Achatar preços para facilitar o uso no frontend
    const data = composicoes.map(comp => {
      if (!uf || !comp.precos) return comp
      const { precos, ...resto } = comp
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
    console.error('[composicoes GET /]', err)
    res.status(500).json({ error: 'Erro ao buscar composições' })
  }
})

// ─── GET /api/composicoes/grupos ──────────────────────────────────────────────
// Retorna lista de grupos/classificações únicas (para filtro no frontend)
router.get('/grupos', async (req, res) => {
  try {
    const grupos = await prisma.composicao.findMany({
      where:    { ativo: true, classificacao: { not: null } },
      select:   { classificacao: true },
      distinct: ['classificacao'],
      orderBy:  { classificacao: 'asc' },
    })
    res.json(grupos.map(g => g.classificacao))
  } catch (err) {
    console.error('[composicoes GET /grupos]', err)
    res.status(500).json({ error: 'Erro ao buscar grupos' })
  }
})

// ─── GET /api/composicoes/:codigo ─────────────────────────────────────────────
// Retorna composição completa com preços por UF + detalhamento analítico
router.get('/:codigo', async (req, res) => {
  try {
    const { codigo } = req.params
    const { uf, desonerado } = req.query

    const composicao = await prisma.composicao.findFirst({
      where: { codigoSinapi: codigo, ativo: true },
      include: {
        precos: uf
          ? {
              where: {
                uf: uf.toUpperCase(),
                ...(desonerado !== undefined && {
                  desonerado: desonerado === 'true',
                }),
              },
            }
          : { orderBy: [{ uf: 'asc' }, { desonerado: 'asc' }] },
        itens: {
          orderBy: { itemTipo: 'asc' },
        },
      },
    })

    if (!composicao) {
      return res.status(404).json({ error: 'Composição não encontrada' })
    }

    // Montar preço total para a UF selecionada
    const precoTotal = uf && composicao.precos[0]?.precoUnitario
      ? Number(composicao.precos[0].precoUnitario)
      : null

    // Enriquecer itens analíticos com precoUnitario individual (quando UF informada)
    let itensEnriquecidos = composicao.itens
    if (uf && composicao.itens.length > 0) {
      const codigos = composicao.itens.map(it => it.itemCodigo)
      const desoneradoBool = desonerado !== undefined ? desonerado === 'true' : undefined

      const wherePreco = {
        uf: uf.toUpperCase(),
        ...(desoneradoBool !== undefined && { desonerado: desoneradoBool }),
      }

      // Busca preços de insumos e sub-composições em paralelo
      const [insumosPrecos, subCompPrecos] = await Promise.all([
        prisma.insumo.findMany({
          where: { codigo: { in: codigos }, ativo: true },
          select: {
            codigo: true,
            precos: {
              where: wherePreco,
              select: { precoUnitario: true },
            },
          },
        }),
        prisma.composicao.findMany({
          where: { codigoSinapi: { in: codigos }, ativo: true },
          select: {
            codigoSinapi: true,
            precos: {
              where: wherePreco,
              select: { precoUnitario: true },
            },
          },
        }),
      ])

      const insumoPrecoMap = new Map(
        insumosPrecos.map(ins => [ins.codigo, ins.precos[0]?.precoUnitario ?? null])
      )
      const subCompPrecoMap = new Map(
        subCompPrecos.map(comp => [comp.codigoSinapi, comp.precos[0]?.precoUnitario ?? null])
      )

      itensEnriquecidos = composicao.itens.map(item => ({
        ...item,
        precoUnitario: item.itemTipo === 'INSUMO'
          ? (insumoPrecoMap.get(item.itemCodigo) ?? null)
          : (subCompPrecoMap.get(item.itemCodigo) ?? null),
      }))
    }

    res.json({ ...composicao, itens: itensEnriquecidos, precoTotal })
  } catch (err) {
    console.error('[composicoes GET /:codigo]', err)
    res.status(500).json({ error: 'Erro ao buscar composição' })
  }
})

module.exports = router
