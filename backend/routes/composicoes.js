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
                  ...(desonerado !== undefined && { desonerado: desonerado === 'true' }),
                },
                select: { uf: true, desonerado: true, precoUnitario: true },
                take: 1,
              },
            }
          : false,
      }),
      prisma.composicao.count({ where: whereComPreco }),
    ])

    // Buscar preços SP em lote para composições sem preço na UF solicitada
    let precosSPMap = {}
    if (uf && uf.toUpperCase() !== 'SP') {
      const semPreco = composicoes.filter(c => !c.precos || c.precos.length === 0)
      if (semPreco.length > 0) {
        const codigosSemPreco = semPreco.map(c => c.codigoSinapi)
        const precosSP = await prisma.composicaoPreco.findMany({
          where: {
            codigoSinapi: { in: codigosSemPreco },
            uf: 'SP',
            ...(desonerado !== undefined && { desonerado: desonerado === 'true' }),
            precoUnitario: { not: null },
          },
          select: { codigoSinapi: true, precoUnitario: true },
        })
        precosSPMap = Object.fromEntries(precosSP.map(p => [p.codigoSinapi, p.precoUnitario]))
      }
    }

    // Achatar preços para facilitar o uso no frontend — com fallback para SP
    const data = composicoes.map(comp => {
      if (!uf || !comp.precos) return comp
      const { precos, ...resto } = comp
      const precoUF = precos[0]?.precoUnitario ?? null
      if (precoUF !== null) {
        return { ...resto, precoUnitario: precoUF, uf: uf.toUpperCase(), usouFallbackSP: false }
      }
      const precoSP = precosSPMap[comp.codigoSinapi] ?? null
      return {
        ...resto,
        precoUnitario: precoSP,
        precoFallbackSP: precoSP,
        uf: uf.toUpperCase(),
        usouFallbackSP: precoSP !== null,
      }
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

      // Buscar preços na UF solicitada
      const [insumosPrecos, subCompsPrecos] = await Promise.all([
        prisma.insumo.findMany({
          where: { codigo: { in: codigos }, ativo: true },
          include: {
            precos: {
              where: { uf: uf.toUpperCase(), desonerado: desonerado === 'true' },
              take: 1,
            },
          },
        }),
        prisma.composicao.findMany({
          where: { codigoSinapi: { in: codigos }, ativo: true },
          include: {
            precos: {
              where: { uf: uf.toUpperCase(), desonerado: desonerado === 'true' },
              take: 1,
            },
          },
        }),
      ])

      // Identificar itens sem preço na UF para buscar fallback SP
      const insumosSemPreco = insumosPrecos.filter(i => !i.precos || i.precos.length === 0).map(i => i.codigo)
      const subCompsSemPreco = subCompsPrecos.filter(c => !c.precos || c.precos.length === 0).map(c => c.codigoSinapi)

      // Buscar fallback SP para itens sem preço na UF
      const [insumosSP, subCompsSP] = await Promise.all([
        insumosSemPreco.length > 0 ? prisma.insumo.findMany({
          where: { codigo: { in: insumosSemPreco }, ativo: true },
          include: {
            precos: {
              where: { uf: 'SP', desonerado: desonerado === 'true' },
              take: 1,
            },
          },
        }) : [],
        subCompsSemPreco.length > 0 ? prisma.composicao.findMany({
          where: { codigoSinapi: { in: subCompsSemPreco }, ativo: true },
          include: {
            precos: {
              where: { uf: 'SP', desonerado: desonerado === 'true' },
              take: 1,
            },
          },
        }) : [],
      ])

      // Montar Maps com fallback SP + sets para rastrear quem usou fallback
      const insumoPrecoMap = new Map()
      const insumoFallbackSPSet = new Set()
      for (const ins of insumosPrecos) {
        const preco = ins.precos?.[0]?.precoUnitario ?? null
        insumoPrecoMap.set(ins.codigo, preco)
      }
      for (const ins of insumosSP) {
        if (!insumoPrecoMap.has(ins.codigo) || insumoPrecoMap.get(ins.codigo) === null) {
          insumoPrecoMap.set(ins.codigo, ins.precos?.[0]?.precoUnitario ?? null)
          if (ins.precos?.[0]?.precoUnitario != null) insumoFallbackSPSet.add(ins.codigo)
        }
      }

      const subCompPrecoMap = new Map()
      const subCompFallbackSPSet = new Set()
      for (const comp of subCompsPrecos) {
        const preco = comp.precos?.[0]?.precoUnitario ?? null
        subCompPrecoMap.set(comp.codigoSinapi, preco)
      }
      for (const comp of subCompsSP) {
        if (!subCompPrecoMap.has(comp.codigoSinapi) || subCompPrecoMap.get(comp.codigoSinapi) === null) {
          subCompPrecoMap.set(comp.codigoSinapi, comp.precos?.[0]?.precoUnitario ?? null)
          if (comp.precos?.[0]?.precoUnitario != null) subCompFallbackSPSet.add(comp.codigoSinapi)
        }
      }

      itensEnriquecidos = composicao.itens.map(item => ({
        ...item,
        precoUnitario: item.itemTipo === 'INSUMO'
          ? (insumoPrecoMap.get(item.itemCodigo) ?? null)
          : (subCompPrecoMap.get(item.itemCodigo) ?? null),
        usouFallbackSP: item.itemTipo === 'INSUMO'
          ? insumoFallbackSPSet.has(item.itemCodigo)
          : subCompFallbackSPSet.has(item.itemCodigo),
      }))
    }

    res.json({ ...composicao, itens: itensEnriquecidos, precoTotal })
  } catch (err) {
    console.error('[composicoes GET /:codigo]', err)
    res.status(500).json({ error: 'Erro ao buscar composição' })
  }
})

module.exports = router
