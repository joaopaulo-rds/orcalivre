// routes/sinapi.js — Gestão de versões e estatísticas SINAPI
const express = require('express')
const prisma  = require('../lib/prisma')
const { autenticar } = require('./auth')

const router = express.Router()

// Lista das 27 UFs disponíveis
const UFS = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA',
  'MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN',
  'RO','RR','RS','SC','SE','SP','TO'
]

// ─── GET /api/sinapi/versoes ──────────────────────────────────────────────────
// Retorna histórico de todas as versões importadas
router.get('/versoes', async (req, res) => {
  try {
    const versoes = await prisma.sinapiAtualizacao.findMany({
      where:   { estado: 'NACIONAL' },
      orderBy: { executadoEm: 'desc' },
    })
    res.json(versoes)
  } catch (err) {
    console.error('[sinapi GET /versoes]', err)
    res.status(500).json({ error: 'Erro ao buscar versões SINAPI' })
  }
})

// ─── GET /api/sinapi/versao/ativa ─────────────────────────────────────────────
// Retorna a versão atualmente ativa
router.get('/versao/ativa', async (req, res) => {
  try {
    const versao = await prisma.sinapiAtualizacao.findFirst({
      where:   { ativa: true, estado: 'NACIONAL' },
      orderBy: { executadoEm: 'desc' },
    })
    if (!versao) return res.status(404).json({ error: 'Nenhuma versão SINAPI ativa' })
    res.json(versao)
  } catch (err) {
    console.error('[sinapi GET /versao/ativa]', err)
    res.status(500).json({ error: 'Erro ao buscar versão ativa' })
  }
})

// ─── GET /api/sinapi/estados ──────────────────────────────────────────────────
// Retorna lista das 27 UFs disponíveis
router.get('/estados', async (req, res) => {
  res.json(UFS)
})

// ─── GET /api/sinapi/stats ────────────────────────────────────────────────────
// Retorna estatísticas da versão ativa
router.get('/stats', async (req, res) => {
  try {
    const versao = await prisma.sinapiAtualizacao.findFirst({
      where:   { ativa: true, estado: 'NACIONAL' },
      orderBy: { executadoEm: 'desc' },
    })

    const [totalInsumos, totalComposicoes, totalPrecos, totalAnalitico] = await Promise.all([
      prisma.insumo.count({ where: { ativo: true } }),
      prisma.composicao.count({ where: { ativo: true } }),
      prisma.insumoPreco.count(),
      prisma.composicaoInsumo.count(),
    ])

    res.json({
      versao: versao
        ? { mes: versao.mesReferencia, ano: versao.anoReferencia, dataImportacao: versao.executadoEm }
        : null,
      totalInsumos,
      totalComposicoes,
      totalItens: totalInsumos + totalComposicoes,
      totalPrecos,
      totalAnalitico,
    })
  } catch (err) {
    console.error('[sinapi GET /stats]', err)
    res.status(500).json({ error: 'Erro ao buscar estatísticas SINAPI' })
  }
})

// ─── PUT /api/sinapi/versoes/:id/ativar ───────────────────────────────────────
// Ativa uma versão específica e desativa as demais
router.put('/versoes/:id/ativar', autenticar, async (req, res) => {
  if (!req.empresa.isAdmin) return res.status(403).json({ error: 'Acesso restrito a administradores' })
  try {
    const { id } = req.params

    const versao = await prisma.sinapiAtualizacao.findUnique({ where: { id } })
    if (!versao) return res.status(404).json({ error: 'Versão não encontrada' })

    const ops = [
      prisma.sinapiAtualizacao.updateMany({
        where: { estado: 'NACIONAL' },
        data:  { ativa: false },
      }),
      prisma.sinapiAtualizacao.update({
        where: { id },
        data:  { ativa: true },
      }),
    ]

    if (versao.mesReferencia && versao.anoReferencia) {
      ops.push(
        prisma.composicao.updateMany({
          where: { NOT: { mesReferencia: versao.mesReferencia, anoReferencia: versao.anoReferencia } },
          data:  { ativo: false },
        }),
        prisma.composicao.updateMany({
          where: { mesReferencia: versao.mesReferencia, anoReferencia: versao.anoReferencia },
          data:  { ativo: true },
        })
      )
    }

    const resultados = await prisma.$transaction(ops)
    const versaoAtivada = resultados[1]

    res.json({ message: 'Versão ativada com sucesso', versao: versaoAtivada })
  } catch (err) {
    console.error('[sinapi PUT /versoes/:id/ativar]', err)
    res.status(500).json({ error: 'Erro ao ativar versão' })
  }
})

module.exports = router
