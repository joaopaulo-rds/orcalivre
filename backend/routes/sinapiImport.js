// routes/sinapiImport.js — Importação e exportação SINAPI (GitHub Releases, pacote .json.gz e .zip/.xlsx Caixa)
'use strict'
const express = require('express')
const multer  = require('multer')
const path    = require('path')
const fs      = require('fs')
const zlib    = require('zlib')
const crypto  = require('crypto')
const XLSX    = require('xlsx')
const prisma  = require('../lib/prisma')
const config  = require('../lib/config')
const { autenticar, exigirAdmin } = require('./auth')
const { descompactarEParsearJson, validarPacoteSinapi } = require('../lib/pacoteSchema')
const {
  isImportacaoSinapiEmAndamento,
  converterWorkbookSinapiParaPacote,
  importarPacoteSinapi,
  exportarPacoteSinapi,
} = require('../lib/sinapiPacoteImporter')
const {
  validarUrlDownloadGithub,
  buscarReleasesGithub,
  extrairAssetsSinapi,
  baixarArquivoGithub,
} = require('../lib/githubReleases')
const {
  extrairXlsxDeZipSinapi,
  inferirMesAnoDeNomeArquivo,
} = require('../lib/sinapiZipExtractor')

const router = express.Router()

// ─── Pasta temporária para uploads ───────────────────────────────────────────
const UPLOAD_DIR = config.resolverUploadTempDir()
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const uploadCaixa = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const lower = String(file.originalname || '').toLowerCase()
      const ext = lower.endsWith('.zip') ? '.zip' : lower.endsWith('.xls') ? '.xls' : '.xlsx'
      cb(null, `sinapi_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`)
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!/\.(xlsx|xls|zip)$/i.test(file.originalname)) {
      return cb(new Error('Apenas arquivos .zip, .xlsx ou .xls da Caixa são aceitos'))
    }
    cb(null, true)
  },
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
})

const uploadPacote = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = file.originalname.toLowerCase().endsWith('.gz') ? '.json.gz' : '.json'
      cb(null, `sinapi_pkg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`)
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

// ─── GET /api/sinapi/releases-disponiveis ────────────────────────────────────
// Consulta as Releases públicas do GitHub e cruza com versões já importadas localmente.
router.get('/releases-disponiveis', autenticar, async (req, res) => {
  try {
    const forcarAtualizacao = req.query.refresh === 'true'
    const [releasesBrutas, versoesDb] = await Promise.all([
      buscarReleasesGithub({ forcarAtualizacao }),
      prisma.sinapiAtualizacao.findMany({
        where: { estado: 'NACIONAL', status: 'SUCESSO' },
        orderBy: { executadoEm: 'desc' },
      }),
    ])

    const importadasSet = new Set(
      versoesDb
        .filter((v) => v.mesReferencia && v.anoReferencia)
        .map((v) => `${v.anoReferencia}-${String(v.mesReferencia).padStart(2, '0')}`)
    )

    const ativa = versoesDb.find((v) => v.ativa) || null
    const assets = extrairAssetsSinapi(releasesBrutas).map((asset) => {
      const chave = `${asset.ano}-${String(asset.mes).padStart(2, '0')}`
      return {
        ...asset,
        jaImportada: importadasSet.has(chave),
      }
    })

    res.json({
      releases: assets,
      versaoInstalada: ativa
        ? {
            id: ativa.id,
            mes: ativa.mesReferencia,
            ano: ativa.anoReferencia,
            executadoEm: ativa.executadoEm,
          }
        : null,
    })
  } catch (err) {
    console.error('[sinapiImport GET /releases-disponiveis]', err.message)
    res.status(err.status || 503).json({
      error: err.message || 'Não foi possível consultar as Releases do GitHub.',
      offline: Boolean(err.offline),
      releases: [],
    })
  }
})

// ─── POST /api/sinapi/importar-github ────────────────────────────────────────
// Baixa um pacote oficial das Releases do GitHub (anti-SSRF) e importa via SSE.
router.post('/importar-github', autenticar, exigirAdmin, async (req, res) => {
  let downloadUrl
  try {
    downloadUrl = validarUrlDownloadGithub(req.body?.downloadUrl)
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message })
  }

  if (isImportacaoSinapiEmAndamento()) {
    return res.status(409).json({
      error: 'Já existe uma importação SINAPI em andamento. Aguarde a conclusão.',
    })
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  const nomeTemp = `sinapi_gh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.json.gz`
  const caminhoTemp = path.join(UPLOAD_DIR, nomeTemp)

  try {
    enviarSSE(res, 'progresso', {
      etapa: 'baixando',
      percentual: 1,
      mensagem: 'Conectando às Releases oficiais do GitHub...',
    })

    await baixarArquivoGithub(downloadUrl, caminhoTemp, {
      maxBytes: 100 * 1024 * 1024,
      onProgress: ({ bytesBaixados, totalBytes, percentual }) => {
        const pct = Math.min(14, Math.max(1, Math.round((percentual / 100) * 14)))
        const mbBaixados = (bytesBaixados / 1024 / 1024).toFixed(2)
        const msg = totalBytes > 0
          ? `Baixando pacote do GitHub: ${mbBaixados} / ${(totalBytes / 1024 / 1024).toFixed(2)} MB...`
          : `Baixando pacote do GitHub: ${mbBaixados} MB...`
        enviarSSE(res, 'progresso', { etapa: 'baixando', percentual: pct, mensagem: msg })
      },
    })

    enviarSSE(res, 'progresso', {
      etapa: 'validando',
      percentual: 15,
      mensagem: 'Descompactando e validando pacote SINAPI...',
    })

    const buffer = fs.readFileSync(caminhoTemp)
    const pacoteBruto = descompactarEParsearJson(buffer)
    const validacao = validarPacoteSinapi(pacoteBruto)
    if (!validacao.valido) {
      throw new Error(`Pacote SINAPI inválido: ${validacao.erros.slice(0, 5).join('; ')}`)
    }

    const onProgress = (percentual, mensagem) => {
      const pctAjustado = Math.min(99, 18 + Math.round((percentual / 100) * 81))
      enviarSSE(res, 'progresso', {
        etapa: inferirEtapa(percentual),
        percentual: pctAjustado,
        mensagem,
      })
    }

    const resultado = await importarPacoteSinapi(prisma, validacao.pacoteNormalizado, {
      onProgress,
      origemObservacao: `Baixado das Releases oficiais do GitHub em ${new Date().toLocaleString('pt-BR')}.`,
    })

    enviarSSE(res, 'concluido', resultado)
    res.end()
  } catch (err) {
    console.error('[sinapiImport /importar-github]', err)
    enviarSSE(res, 'erro', {
      mensagem: err.message || 'Erro ao baixar ou importar pacote SINAPI do GitHub.',
    })
    res.end()
  } finally {
    limparArquivo(caminhoTemp)
  }
})

// ─── GET /api/sinapi/versoes/:id/exportar-pacote ─────────────────────────────
// Exporta localmente uma versão SINAPI como orcalivre-sinapi-AAAA-MM.json.gz.
router.get('/versoes/:id/exportar-pacote', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { pacote, filename } = await exportarPacoteSinapi(prisma, req.params.id)
    const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(pacote), 'utf8'))

    res.setHeader('Content-Type', 'application/gzip')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', String(gzBuffer.length))
    res.send(gzBuffer)
  } catch (err) {
    console.error('[sinapiImport GET /versoes/:id/exportar-pacote]', err)
    res.status(err.status || 500).json({
      error: err.message || 'Erro ao exportar pacote SINAPI.',
    })
  }
})

// ─── POST /api/sinapi/importar-pacote ────────────────────────────────────────
// Importação rápida em lote de pacote aberto orcalivre-sinapi v1 (.json.gz ou .json)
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
// Fluxo avançado: importa planilha .zip ou .xlsx oficial da Caixa via bulk upsert (SSE)
router.post(
  '/importar',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    uploadCaixa.single('arquivo')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Erro no upload do arquivo SINAPI' })
      }
      next()
    })
  },
  async (req, res) => {
    const caminhoArquivo = req.file?.path
    const nomeOriginal = req.file?.originalname || ''
    let caminhoXlsxExtraido = null

    if (isImportacaoSinapiEmAndamento()) {
      limparArquivo(caminhoArquivo)
      return res.status(409).json({
        error: 'Já existe uma importação SINAPI em andamento. Aguarde a conclusão.',
      })
    }

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders()

    const onProgress = (percentual, mensagem) => {
      enviarSSE(res, 'progresso', { etapa: inferirEtapa(percentual), percentual, mensagem })
    }

    try {
      if (!caminhoArquivo) throw new Error('Nenhum arquivo enviado')

      let caminhoPlanilha = caminhoArquivo
      let mes = parseInt(req.body.mes, 10)
      let ano = parseInt(req.body.ano, 10)

      if (nomeOriginal.toLowerCase().endsWith('.zip') || caminhoArquivo.toLowerCase().endsWith('.zip')) {
        enviarSSE(res, 'progresso', {
          etapa: 'extraindo',
          percentual: 1,
          mensagem: 'Extraindo planilha SINAPI do arquivo ZIP...',
        })
        const extraido = extrairXlsxDeZipSinapi(caminhoArquivo, UPLOAD_DIR, {
          nomeOriginalZip: nomeOriginal,
        })
        caminhoXlsxExtraido = extraido.xlsxPath
        caminhoPlanilha = extraido.xlsxPath
        if (!Number.isInteger(mes) || mes < 1 || mes > 12) mes = extraido.mesInferido
        if (!Number.isInteger(ano) || ano < 2020) ano = extraido.anoInferido
      } else {
        const inferido = inferirMesAnoDeNomeArquivo(nomeOriginal)
        if (!Number.isInteger(mes) || mes < 1 || mes > 12) mes = inferido.mes
        if (!Number.isInteger(ano) || ano < 2020) ano = inferido.ano
      }

      if (!mes || !ano || mes < 1 || mes > 12 || ano < 2020) {
        throw new Error('Mês (1-12) e ano (≥ 2020) são obrigatórios')
      }

      enviarSSE(res, 'progresso', { etapa: 'insumos', percentual: 2, mensagem: 'Carregando arquivo Excel...' })
      const workbook = XLSX.readFile(caminhoPlanilha)

      enviarSSE(res, 'progresso', { etapa: 'insumos', percentual: 4, mensagem: 'Extraindo abas ISD, ICD, CSD, CCD e Analítico...' })
      let pacote
      try {
        pacote = converterWorkbookSinapiParaPacote(workbook, mes, ano)
      } catch (errLayout) {
        throw new Error(
          `Não foi possível ler o layout da planilha da Caixa (${errLayout.message}). Se a Caixa mudou o formato das abas, use o botão "Baixar SINAPI mais recente".`
        )
      }

      const tipoOrigem = caminhoXlsxExtraido ? 'ZIP/XLSX Caixa' : 'planilha XLSX Caixa'
      const resultado = await importarPacoteSinapi(prisma, pacote, {
        onProgress,
        origemObservacao: `Importado via ${tipoOrigem} em ${new Date().toLocaleString('pt-BR')}. Analítico: ${pacote.composicoes.reduce((a, c) => a + c.itens.length, 0).toLocaleString('pt-BR')} itens.`,
      })

      enviarSSE(res, 'concluido', resultado)
      res.end()
    } catch (err) {
      console.error('[sinapiImport /importar]', err)
      enviarSSE(res, 'erro', { mensagem: err.message || 'Erro interno durante a importação' })
      res.end()
    } finally {
      limparArquivo(caminhoArquivo)
      limparArquivo(caminhoXlsxExtraido)
    }
  }
)

module.exports = router
