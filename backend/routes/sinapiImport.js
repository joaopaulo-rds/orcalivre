// routes/sinapiImport.js — Importação SINAPI via pacote ObrasMais (.json/.json.gz) e XLSX Caixa (SSE)
'use strict'
const express = require('express')
const multer  = require('multer')
const path    = require('path')
const fs      = require('fs')
const XLSX    = require('xlsx')
const prisma  = require('../lib/prisma')
const config  = require('../lib/config')
const { autenticar, exigirAdmin } = require('./auth')
const { descompactarEParsearJson, validarPacoteSinapi } = require('../lib/pacoteSchema')
const {
  isImportacaoSinapiEmAndamento,
  converterWorkbookSinapiParaPacote,
  importarPacoteSinapi,
} = require('../lib/sinapiPacoteImporter')

const router = express.Router()

// ─── Pasta temporária para uploads ───────────────────────────────────────────
const UPLOAD_DIR = config.resolverUploadTempDir()
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const uploadXlsx = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, _file, cb) => cb(null, `sinapi_${Date.now()}.xlsx`),
  }),
  fileFilter: (_req, file, cb) => {
    if (!/\.(xlsx|xls)$/i.test(file.originalname)) {
      return cb(new Error('Apenas arquivos XLSX são aceitos'))
    }
    cb(null, true)
  },
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
})

const uploadPacote = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = file.originalname.toLowerCase().endsWith('.gz') ? '.json.gz' : '.json'
      cb(null, `sinapi_pkg_${Date.now()}${ext}`)
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!/\.(json|gz)$/i.test(file.originalname)) {
      return cb(new Error('Apenas pacotes .json ou .json.gz são aceitos'))
    }
    cb(null, true)
  },
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
})

function limparArquivo(caminho) {
  if (caminho && fs.existsSync(caminho)) {
    try { fs.unlinkSync(caminho) } catch { /* ignora erro de limpeza */ }
  }
}

function enviarSSE(res, evento, dados) {
  res.write(`event: ${evento}\n`)
  res.write(`data: ${JSON.stringify(dados)}\n\n`)
}

function inferirEtapa(percentual) {
  if (percentual < 35) return 'insumos'
  if (percentual < 75) return 'composicoes'
  return 'analitico'
}

// ─── POST /api/sinapi/importar-pacote ────────────────────────────────────────
// Importação rápida em lote de pacote aberto obrasmais-sinapi v1 (.json.gz ou .json)
// Suporta multipart (campo "arquivo") ou body JSON direto.
// Se Accept incluir text/event-stream ou ?stream=true, envia progresso via SSE.
router.post(
  '/importar-pacote',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    if (req.is('multipart/form-data')) {
      uploadPacote.single('arquivo')(req, res, (err) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'Erro no upload do pacote SINAPI' })
        }
        next()
      })
    } else {
      next()
    }
  },
  async (req, res) => {
    const caminhoArquivo = req.file?.path
    const querStream =
      Boolean(req.headers.accept && req.headers.accept.includes('text/event-stream')) ||
      req.query.stream === 'true'

    if (isImportacaoSinapiEmAndamento()) {
      limparArquivo(caminhoArquivo)
      return res.status(409).json({
        error: 'Já existe uma importação SINAPI em andamento. Aguarde a conclusão.',
      })
    }

    let pacoteBruto
    try {
      if (caminhoArquivo) {
        const buffer = fs.readFileSync(caminhoArquivo)
        pacoteBruto = descompactarEParsearJson(buffer)
      } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        pacoteBruto = req.body
      } else {
        return res.status(400).json({
          error: 'Envie um pacote (.json.gz ou .json) no campo "arquivo" ou no corpo JSON.',
        })
      }
    } catch (err) {
      limparArquivo(caminhoArquivo)
      return res.status(400).json({ error: err.message || 'Não foi possível ler o pacote SINAPI' })
    }

    const validacao = validarPacoteSinapi(pacoteBruto)
    if (!validacao.valido) {
      limparArquivo(caminhoArquivo)
      return res.status(400).json({
        error: `Pacote SINAPI inválido: ${validacao.erros.slice(0, 5).join('; ')}`,
        erros: validacao.erros,
      })
    }

    if (querStream) {
      res.setHeader('Content-Type', 'text/event-stream')
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Connection', 'keep-alive')
      res.flushHeaders()
    }

    const onProgress = querStream
      ? (percentual, mensagem) => {
          enviarSSE(res, 'progresso', { etapa: inferirEtapa(percentual), percentual, mensagem })
        }
      : undefined

    try {
      const resultado = await importarPacoteSinapi(prisma, validacao.pacoteNormalizado, {
        onProgress,
      })
      limparArquivo(caminhoArquivo)

      if (querStream) {
        enviarSSE(res, 'concluido', resultado)
        res.end()
      } else {
        res.status(200).json(resultado)
      }
    } catch (err) {
      console.error('[sinapiImport /importar-pacote]', err)
      limparArquivo(caminhoArquivo)
      if (querStream) {
        enviarSSE(res, 'erro', { mensagem: err.message || 'Erro interno durante a importação' })
        res.end()
      } else {
        res.status(err.status || 500).json({
          error: err.message || 'Erro interno durante a importação',
        })
      }
    }
  }
)

// ─── POST /api/sinapi/importar ────────────────────────────────────────────────
// Fluxo avançado: importa planilha XLSX oficial da Caixa via bulk upsert (SSE)
router.post('/importar', autenticar, exigirAdmin, uploadXlsx.single('arquivo'), async (req, res) => {
  const caminhoArquivo = req.file?.path

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  const onProgress = (percentual, mensagem) => {
    enviarSSE(res, 'progresso', { etapa: inferirEtapa(percentual), percentual, mensagem })
  }

  try {
    if (isImportacaoSinapiEmAndamento()) {
      throw new Error('Já existe uma importação SINAPI em andamento. Aguarde a conclusão.')
    }
    if (!caminhoArquivo) throw new Error('Nenhum arquivo enviado')

    const mes = parseInt(req.body.mes, 10)
    const ano = parseInt(req.body.ano, 10)
    if (!mes || !ano || mes < 1 || mes > 12 || ano < 2020) {
      throw new Error('Mês (1-12) e ano (≥ 2020) são obrigatórios')
    }

    enviarSSE(res, 'progresso', { etapa: 'insumos', percentual: 0, mensagem: 'Carregando arquivo Excel...' })
    const workbook = XLSX.readFile(caminhoArquivo)

    enviarSSE(res, 'progresso', { etapa: 'insumos', percentual: 2, mensagem: 'Extraindo abas ISD, ICD, CSD, CCD e Analítico...' })
    const pacote = converterWorkbookSinapiParaPacote(workbook, mes, ano)

    const resultado = await importarPacoteSinapi(prisma, pacote, {
      onProgress,
      origemObservacao: `Importado via planilha XLSX em ${new Date().toLocaleString('pt-BR')}. Analítico: ${pacote.composicoes.reduce((a, c) => a + c.itens.length, 0).toLocaleString('pt-BR')} itens.`,
    })

    limparArquivo(caminhoArquivo)
    enviarSSE(res, 'concluido', resultado)
    res.end()
  } catch (err) {
    console.error('[sinapiImport /importar]', err)
    limparArquivo(caminhoArquivo)
    enviarSSE(res, 'erro', { mensagem: err.message || 'Erro interno durante a importação' })
    res.end()
  }
})

module.exports = router
