// routes/sinapiImport.js — Importação SINAPI via upload XLSX com SSE
const express = require('express')
const multer  = require('multer')
const path    = require('path')
const fs      = require('fs')
const XLSX    = require('xlsx')
const prisma  = require('../lib/prisma')
const jwt     = require('jsonwebtoken')

const router = express.Router()

// ─── Pasta temporária para uploads ───────────────────────────────────────────
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'temp')
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    cb(null, `sinapi_${Date.now()}.xlsx`)
  },
})
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (!file.originalname.match(/\.(xlsx|xls)$/i)) {
      return cb(new Error('Apenas arquivos XLSX são aceitos'))
    }
    cb(null, true)
  },
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB
})

// ─── Helpers ─────────────────────────────────────────────────────────────────
const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']
const BATCH_SIZE = 500

function toFloat(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null
  const num = parseFloat(String(val).replace(',', '.'))
  return isNaN(num) ? null : num
}

function lerAbas(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba]
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`)
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })
}

function lerAbasComposicao(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba]
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`)
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1')
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: 1 })
    const cell = ws[cellRef]
    if (cell && cell.f) {
      const match = cell.f.match(/,(\d+)\)$/)
      if (match) rows[r][1] = parseInt(match[1], 10)
    }
  }
  return rows
}

// Envia evento SSE
function enviar(res, evento, dados) {
  res.write(`event: ${evento}\n`)
  res.write(`data: ${JSON.stringify(dados)}\n\n`)
}

// ─── Funções de importação (mesma lógica do importarSinapi.js) ────────────────

async function importarInsumos(workbook, mes, ano, progresso) {
  const insumoIdMap = {}
  const configs = [
    { aba: 'ISD', desonerado: false },
    { aba: 'ICD', desonerado: true  },
    { aba: 'ISE', desonerado: null  },
  ]

  for (let ci = 0; ci < configs.length; ci++) {
    const cfg  = configs[ci]
    const rows = lerAbas(workbook, cfg.aba)
    const dados = rows.slice(10).filter(r => r[0] !== null && r[1] !== null)

    for (let i = 0; i < dados.length; i += BATCH_SIZE) {
      const lote = dados.slice(i, i + BATCH_SIZE)
      for (const row of lote) {
        const classificacao = row[0] ? String(row[0]).trim() : null
        const codigoSinapi  = String(row[1]).trim()
        const descricao     = row[2] ? String(row[2]).trim() : ''
        const unidade       = row[3] ? String(row[3]).trim() : ''
        const origemPreco   = row[4] ? String(row[4]).trim() : null

        let insumoId = insumoIdMap[codigoSinapi]
        if (!insumoId) {
          const insumo = await prisma.insumo.upsert({
            where: { codigo: codigoSinapi },
            update: { descricao, unidade, classificacao, origemPreco, mesReferencia: mes, anoReferencia: ano, ativo: true, fonte: 'SINAPI' },
            create: { codigo: codigoSinapi, descricao, unidade, classificacao, origemPreco, mesReferencia: mes, anoReferencia: ano, ativo: true, fonte: 'SINAPI' },
          })
          insumoIdMap[codigoSinapi] = insumo.id
          insumoId = insumo.id
        }

        for (let j = 0; j < UFS.length; j++) {
          const uf    = UFS[j]
          const preco = toFloat(row[5 + j])
          if (preco === null) continue
          await prisma.insumoPreco.upsert({
            where:  { insumoId_uf_desonerado: { insumoId, uf, desonerado: cfg.desonerado ?? false } },
            update: { precoUnitario: preco },
            create: { insumoId, uf, desonerado: cfg.desonerado ?? false, precoUnitario: preco },
          })
        }
      }

      // Progresso: cada aba = ~10% do total (0-30%)
      const pct = Math.round(((ci * dados.length + Math.min(i + BATCH_SIZE, dados.length)) / (3 * dados.length)) * 30)
      progresso(pct, `[${cfg.aba}] ${Math.min(i + BATCH_SIZE, dados.length)}/${dados.length} insumos...`)
    }
  }

  return Object.keys(insumoIdMap).length
}

async function importarComposicoes(workbook, mes, ano, progresso) {
  const composicaoIdMap = {}
  const configs = [
    { aba: 'CSD', desonerado: false },
    { aba: 'CCD', desonerado: true  },
    { aba: 'CSE', desonerado: null  },
  ]

  for (let ci = 0; ci < configs.length; ci++) {
    const cfg   = configs[ci]
    const rows  = lerAbasComposicao(workbook, cfg.aba)
    const dados = rows.slice(10).filter(r => r[0] !== null && r[1] !== null && r[1] !== 0)

    for (let i = 0; i < dados.length; i += BATCH_SIZE) {
      const lote = dados.slice(i, i + BATCH_SIZE)
      for (const row of lote) {
        const grupo        = row[0] ? String(row[0]).trim() : null
        const codigoSinapi = String(row[1]).trim()
        const descricao    = row[2] ? String(row[2]).trim() : ''
        const unidade      = row[3] ? String(row[3]).trim() : ''

        let composicaoId = composicaoIdMap[codigoSinapi]
        if (!composicaoId) {
          const comp = await prisma.composicao.upsert({
            where:  { codigoSinapi_mesReferencia_anoReferencia: { codigoSinapi, mesReferencia: mes, anoReferencia: ano } },
            update: { descricao, unidade, classificacao: grupo, ativo: true },
            create: { codigoSinapi, descricao, unidade, classificacao: grupo, mesReferencia: mes, anoReferencia: ano, ativo: true },
          })
          composicaoIdMap[codigoSinapi] = comp.id
          composicaoId = comp.id
        }

        for (let j = 0; j < UFS.length; j++) {
          const uf    = UFS[j]
          const preco = toFloat(row[4 + (j * 2)])
          if (preco === null || preco === 0) continue
          await prisma.composicaoPreco.upsert({
            where:  { composicaoId_uf_desonerado: { composicaoId, uf, desonerado: cfg.desonerado ?? false } },
            update: { precoUnitario: preco },
            create: { composicaoId, uf, desonerado: cfg.desonerado ?? false, precoUnitario: preco },
          })
        }
      }

      // Progresso: 30-70%
      const pct = 30 + Math.round(((ci * dados.length + Math.min(i + BATCH_SIZE, dados.length)) / (3 * dados.length)) * 40)
      progresso(pct, `[${cfg.aba}] ${Math.min(i + BATCH_SIZE, dados.length)}/${dados.length} composições...`)
    }
  }

  return Object.keys(composicaoIdMap).length
}

async function importarAnalitico(workbook, progresso) {
  const rows  = lerAbas(workbook, 'Analítico')
  const dados = rows.slice(10).filter(r => r[0] !== null)

  const todasComposicoes = await prisma.composicao.findMany({ select: { id: true, codigoSinapi: true } })
  const composicaoIdMap  = {}
  todasComposicoes.forEach(c => { composicaoIdMap[c.codigoSinapi] = c.id })

  await prisma.composicaoInsumo.deleteMany({})

  let composicaoAtualId = null
  let itensInseridos    = 0
  const buffer          = []

  for (let i = 0; i < dados.length; i++) {
    const row          = dados[i]
    const codigoComp   = row[1] !== null ? String(row[1]).trim() : null
    const tipoItem     = row[2] ? String(row[2]).trim() : null
    const codigoItem   = row[3] !== null ? String(row[3]).trim() : null
    const descricao    = row[4] ? String(row[4]).trim() : ''
    const unidade      = row[5] ? String(row[5]).trim() : ''
    const coeficiente  = toFloat(row[6])

    if (!tipoItem && codigoComp) {
      composicaoAtualId = composicaoIdMap[codigoComp] || null
      continue
    }

    if (tipoItem && codigoItem && coeficiente !== null && composicaoAtualId) {
      buffer.push({ composicaoId: composicaoAtualId, itemCodigo: codigoItem, itemTipo: tipoItem, itemDescricao: descricao, unidade, coeficiente })
      if (buffer.length >= BATCH_SIZE) {
        await prisma.composicaoInsumo.createMany({ data: buffer, skipDuplicates: true })
        itensInseridos += buffer.length
        buffer.length = 0
      }
    }

    if (i % 5000 === 0) {
      const pct = 70 + Math.round((i / dados.length) * 30)
      progresso(pct, `Analítico: ${itensInseridos} itens inseridos...`)
    }
  }

  if (buffer.length > 0) {
    await prisma.composicaoInsumo.createMany({ data: buffer, skipDuplicates: true })
    itensInseridos += buffer.length
  }

  return itensInseridos
}

// ─── POST /api/sinapi/importar ────────────────────────────────────────────────
router.post('/importar', (req, res, next) => {
  // Verifica admin antes de aceitar o upload
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido' })
  }
  let payload
  try {
    payload = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET)
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado' })
  }
  if (!payload.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito a administradores' })
  }
  next()
}, upload.single('arquivo'), async (req, res) => {
  const caminhoArquivo = req.file?.path

  // Configura SSE
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  const progresso = (percentual, mensagem) => {
    const etapa =
      percentual <= 30 ? 'insumos' :
      percentual <= 70 ? 'composicoes' : 'analitico'
    enviar(res, 'progresso', { etapa, percentual, mensagem })
  }

  const limpar = () => {
    if (caminhoArquivo && fs.existsSync(caminhoArquivo)) {
      try { fs.unlinkSync(caminhoArquivo) } catch { /* ignora */ }
    }
  }

  try {
    if (!caminhoArquivo) throw new Error('Nenhum arquivo enviado')

    const mes = parseInt(req.body.mes)
    const ano = parseInt(req.body.ano)
    if (!mes || !ano || mes < 1 || mes > 12 || ano < 2020) {
      throw new Error('Mês (1-12) e ano (≥ 2020) são obrigatórios')
    }

    enviar(res, 'progresso', { etapa: 'insumos', percentual: 0, mensagem: 'Carregando arquivo Excel...' })

    const workbook = XLSX.readFile(caminhoArquivo)

    // Registrar/atualizar versão no banco
    const versaoExistente = await prisma.sinapiAtualizacao.findFirst({
      where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano }
    })
    if (versaoExistente) {
      await prisma.sinapiAtualizacao.update({ where: { id: versaoExistente.id }, data: { status: 'PROCESSANDO', ativa: false } })
    } else {
      await prisma.sinapiAtualizacao.create({
        data: { estado: 'NACIONAL', dataReferencia: new Date(ano, mes - 1, 1), status: 'PROCESSANDO', mesReferencia: mes, anoReferencia: ano, ativa: false }
      })
    }

    enviar(res, 'progresso', { etapa: 'insumos', percentual: 2, mensagem: 'Importando insumos (ISD, ICD, ISE)...' })
    const totalInsumos = await importarInsumos(workbook, mes, ano, progresso)

    enviar(res, 'progresso', { etapa: 'composicoes', percentual: 30, mensagem: 'Importando composições (CSD, CCD, CSE)...' })
    const totalComposicoes = await importarComposicoes(workbook, mes, ano, progresso)

    enviar(res, 'progresso', { etapa: 'analitico', percentual: 70, mensagem: 'Importando analítico...' })
    const totalAnalitico = await importarAnalitico(workbook, progresso)

    // Desativar versões anteriores e ativar a nova
    await prisma.sinapiAtualizacao.updateMany({
      where: { AND: [{ estado: 'NACIONAL' }, { NOT: { mesReferencia: mes, anoReferencia: ano } }] },
      data: { ativa: false }
    })
    await prisma.sinapiAtualizacao.updateMany({
      where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano },
      data: { status: 'SUCESSO', ativa: true, totalInsumos, totalComposicoes, observacoes: `Importado via interface web em ${new Date().toLocaleString('pt-BR')}. Analítico: ${totalAnalitico} itens.` }
    })

    limpar()
    enviar(res, 'concluido', { totalInsumos, totalComposicoes, totalAnalitico })
    res.end()

  } catch (err) {
    console.error('[sinapiImport]', err)
    limpar()
    try {
      await prisma.sinapiAtualizacao.updateMany({
        where: { estado: 'NACIONAL', status: 'PROCESSANDO' },
        data: { status: 'ERRO', observacoes: String(err.message) }
      })
    } catch { /* ignora */ }
    enviar(res, 'erro', { mensagem: err.message || 'Erro interno durante a importação' })
    res.end()
  }
})

module.exports = router
