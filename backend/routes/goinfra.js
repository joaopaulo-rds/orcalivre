'use strict';
// routes/goinfra.js — Consulta, importação e exportação da Base Oficial GOINFRA (Obras Civis)
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { autenticar, exigirAdmin } = require('./auth');
const { descompactarEParsearJson, validarPacoteGoinfra } = require('../lib/pacoteSchema');
const {
  isImportacaoGoinfraEmAndamento,
  importarPacoteGoinfra,
  exportarPacoteGoinfra,
} = require('../lib/goinfraPacoteImporter');
const {
  inspecionarArquivoGoinfra,
  converterArquivosGoinfraParaPacote,
} = require('../lib/goinfraXlsConverter');
const {
  validarUrlDownloadGithub,
  buscarReleasesGithub,
  extrairAssetsGoinfra,
  baixarArquivoGithub,
} = require('../lib/githubReleases');
const {
  listarVersoesGoinfra,
  obterVersaoAtivaGoinfra,
  obterStatsGoinfra,
  listarGruposGoinfra,
  buscarComposicoesGoinfra,
  detalharComposicaoGoinfra,
  buscarInsumosGoinfra,
  ativarVersaoGoinfra,
} = require('../services/goinfraService');

const router = express.Router();

const UPLOAD_DIR = config.resolverUploadTempDir();
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const uploadPacote = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = String(file.originalname || '').toLowerCase().endsWith('.gz') ? '.json.gz' : '.json';
      cb(null, `goinfra_pkg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!/\.(json|gz)$/i.test(file.originalname)) {
      return cb(new Error('Apenas pacotes .json ou .json.gz são aceitos'));
    }
    cb(null, true);
  },
  limits: { fileSize: 50 * 1024 * 1024 },
});

const uploadXls = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const lower = String(file.originalname || '').toLowerCase();
      const ext = lower.endsWith('.xlsx') ? '.xlsx' : '.xls';
      cb(null, `goinfra_xls_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!/\.(xls|xlsx)$/i.test(file.originalname)) {
      return cb(new Error('Apenas planilhas .xls ou .xlsx da GOINFRA são aceitas'));
    }
    cb(null, true);
  },
  limits: { fileSize: 60 * 1024 * 1024, files: 12 },
});

function limparArquivos(caminhos) {
  for (const c of caminhos) {
    if (c && fs.existsSync(c)) {
      try { fs.unlinkSync(c); } catch { /* ignora erro de limpeza */ }
    }
  }
}

function enviarSSE(res, evento, dados) {
  res.write(`event: ${evento}\n`);
  res.write(`data: ${JSON.stringify(dados)}\n\n`);
}

function inferirEtapa(percentual, etapaExplicita) {
  if (etapaExplicita) return etapaExplicita;
  if (percentual < 30) return 'insumos';
  if (percentual < 60) return 'composicoes';
  return 'analitico';
}

// ═══════════════════════════════════════════════════════════
// CONSULTA (autenticada — mesmo padrão desktop/server)
// ═══════════════════════════════════════════════════════════

router.get('/versoes', autenticar, async (_req, res) => {
  try {
    const versoes = await listarVersoesGoinfra();
    res.json(versoes);
  } catch (err) {
    console.error('[goinfra GET /versoes]', err);
    res.status(500).json({ error: 'Erro ao buscar versões GOINFRA' });
  }
});

router.get('/versao/ativa', autenticar, async (_req, res) => {
  try {
    const versao = await obterVersaoAtivaGoinfra();
    if (!versao) return res.json({ ativa: null });
    res.json(versao);
  } catch (err) {
    console.error('[goinfra GET /versao/ativa]', err);
    res.status(500).json({ error: 'Erro ao buscar versão ativa GOINFRA' });
  }
});

router.get('/stats', autenticar, async (_req, res) => {
  try {
    const stats = await obterStatsGoinfra();
    res.json(stats);
  } catch (err) {
    console.error('[goinfra GET /stats]', err);
    res.status(500).json({ error: 'Erro ao buscar estatísticas GOINFRA' });
  }
});

router.get('/grupos', autenticar, async (_req, res) => {
  try {
    const grupos = await listarGruposGoinfra();
    res.json(grupos);
  } catch (err) {
    console.error('[goinfra GET /grupos]', err);
    res.status(500).json({ error: 'Erro ao buscar grupos GOINFRA' });
  }
});

router.get('/composicoes', autenticar, async (req, res) => {
  try {
    const resultado = await buscarComposicoesGoinfra(req.query);
    res.json(resultado);
  } catch (err) {
    console.error('[goinfra GET /composicoes]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar composições GOINFRA' });
  }
});

router.get('/composicoes/:codigo', autenticar, async (req, res) => {
  try {
    const comp = await detalharComposicaoGoinfra(req.params.codigo, req.query);
    if (!comp) return res.status(404).json({ error: 'Composição GOINFRA não encontrada' });
    res.json(comp);
  } catch (err) {
    console.error('[goinfra GET /composicoes/:codigo]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar composição GOINFRA' });
  }
});

router.get('/insumos', autenticar, async (req, res) => {
  try {
    const resultado = await buscarInsumosGoinfra(req.query);
    res.json(resultado);
  } catch (err) {
    console.error('[goinfra GET /insumos]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Erro ao buscar insumos GOINFRA' });
  }
});

// ═══════════════════════════════════════════════════════════
// ADMINISTRAÇÃO & IMPORTAÇÃO (Zero-PowerShell)
// ═══════════════════════════════════════════════════════════

router.get('/releases-disponiveis', autenticar, async (req, res) => {
  try {
    const forcarAtualizacao = req.query.refresh === 'true';
    const [releasesBrutas, versoesDb] = await Promise.all([
      buscarReleasesGithub({ forcarAtualizacao }),
      prisma.goinfraAtualizacao.findMany({
        where: { status: 'SUCESSO' },
        orderBy: { executadoEm: 'desc' },
      }),
    ]);

    const importadasSet = new Set(
      versoesDb.map((v) => `${v.anoReferencia}-${String(v.mesReferencia).padStart(2, '0')}`)
    );
    const ativa = versoesDb.find((v) => v.ativa) || null;
    const assets = extrairAssetsGoinfra(releasesBrutas).map((asset) => {
      const chave = `${asset.ano}-${String(asset.mes).padStart(2, '0')}`;
      return {
        ...asset,
        jaImportada: importadasSet.has(chave),
      };
    });

    res.json({
      releases: assets,
      versaoInstalada: ativa
        ? {
            id: ativa.id,
            mes: ativa.mesReferencia,
            ano: ativa.anoReferencia,
            tabelaSemDeson: ativa.tabelaSemDeson,
            tabelaComDeson: ativa.tabelaComDeson,
            executadoEm: ativa.executadoEm,
          }
        : null,
    });
  } catch (err) {
    console.error('[goinfra GET /releases-disponiveis]', err.message);
    res.status(err.status || 503).json({
      error: err.message || 'Não foi possível consultar as Releases do GitHub.',
      offline: Boolean(err.offline),
      releases: [],
    });
  }
});

router.post('/importar-github', autenticar, exigirAdmin, async (req, res) => {
  let downloadUrl;
  try {
    downloadUrl = validarUrlDownloadGithub(req.body?.downloadUrl);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  if (isImportacaoGoinfraEmAndamento()) {
    return res.status(409).json({
      error: 'Já existe uma importação GOINFRA em andamento. Aguarde a conclusão.',
    });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const caminhoTemp = path.join(UPLOAD_DIR, `goinfra_gh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.json.gz`);

  try {
    enviarSSE(res, 'progresso', {
      etapa: 'baixando',
      percentual: 1,
      mensagem: 'Conectando às Releases oficiais do GitHub...',
    });

    await baixarArquivoGithub(downloadUrl, caminhoTemp, {
      maxBytes: 50 * 1024 * 1024,
      onProgress: ({ bytesBaixados, totalBytes, percentual }) => {
        const pct = Math.min(18, Math.max(1, Math.round((percentual / 100) * 18)));
        const kbBaixados = (bytesBaixados / 1024).toFixed(0);
        const msg = totalBytes > 0
          ? `Baixando pacote GOINFRA: ${kbBaixados} / ${(totalBytes / 1024).toFixed(0)} KB...`
          : `Baixando pacote GOINFRA: ${kbBaixados} KB...`;
        enviarSSE(res, 'progresso', { etapa: 'baixando', percentual: pct, mensagem: msg });
      },
    });

    enviarSSE(res, 'progresso', {
      etapa: 'validando',
      percentual: 20,
      mensagem: 'Descompactando e validando pacote GOINFRA...',
    });

    const buffer = fs.readFileSync(caminhoTemp);
    const pacoteBruto = descompactarEParsearJson(buffer);
    const validacao = validarPacoteGoinfra(pacoteBruto);
    if (!validacao.valido) {
      throw new Error(`Pacote GOINFRA inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
    }

    const onProgress = (percentual, mensagem, etapa) => {
      const pctAjustado = Math.min(99, 22 + Math.round((percentual / 100) * 77));
      enviarSSE(res, 'progresso', {
        etapa: inferirEtapa(percentual, etapa),
        percentual: pctAjustado,
        mensagem,
      });
    };

    const resultado = await importarPacoteGoinfra(prisma, validacao.pacoteNormalizado, {
      onProgress,
      origemObservacao: `Baixado das Releases oficiais do GitHub em ${new Date().toLocaleString('pt-BR')}.`,
    });

    enviarSSE(res, 'concluido', resultado);
    res.end();
  } catch (err) {
    console.error('[goinfra POST /importar-github]', err);
    enviarSSE(res, 'erro', {
      mensagem: err.message || 'Erro ao baixar ou importar pacote GOINFRA do GitHub.',
    });
    res.end();
  } finally {
    limparArquivos([caminhoTemp]);
  }
});

router.post(
  '/importar-pacote',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    if (req.is('multipart/form-data')) {
      uploadPacote.single('arquivo')(req, res, (err) => {
        if (err) return res.status(400).json({ error: err.message || 'Erro no upload do pacote GOINFRA' });
        next();
      });
    } else {
      next();
    }
  },
  async (req, res) => {
    const caminhoArquivo = req.file?.path;
    const querStream =
      Boolean(req.headers.accept && req.headers.accept.includes('text/event-stream')) ||
      req.query.stream === 'true';

    if (isImportacaoGoinfraEmAndamento()) {
      limparArquivos([caminhoArquivo]);
      return res.status(409).json({
        error: 'Já existe uma importação GOINFRA em andamento. Aguarde a conclusão.',
      });
    }

    let pacoteBruto;
    try {
      if (caminhoArquivo) {
        const buffer = fs.readFileSync(caminhoArquivo);
        pacoteBruto = descompactarEParsearJson(buffer);
      } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        pacoteBruto = req.body;
      } else {
        return res.status(400).json({
          error: 'Envie um pacote (.json.gz ou .json) no campo "arquivo" ou no corpo JSON.',
        });
      }
    } catch (err) {
      limparArquivos([caminhoArquivo]);
      return res.status(400).json({ error: err.message || 'Não foi possível ler o pacote GOINFRA' });
    }

    const validacao = validarPacoteGoinfra(pacoteBruto);
    if (!validacao.valido) {
      limparArquivos([caminhoArquivo]);
      return res.status(400).json({
        error: `Pacote GOINFRA inválido: ${validacao.erros.slice(0, 5).join('; ')}`,
        erros: validacao.erros,
      });
    }

    if (querStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();
    }

    const onProgress = querStream
      ? (percentual, mensagem, etapa) => {
          enviarSSE(res, 'progresso', { etapa: inferirEtapa(percentual, etapa), percentual, mensagem });
        }
      : undefined;

    try {
      const resultado = await importarPacoteGoinfra(prisma, validacao.pacoteNormalizado, { onProgress });
      limparArquivos([caminhoArquivo]);

      if (querStream) {
        enviarSSE(res, 'concluido', resultado);
        res.end();
      } else {
        res.status(200).json(resultado);
      }
    } catch (err) {
      console.error('[goinfra POST /importar-pacote]', err);
      limparArquivos([caminhoArquivo]);
      if (querStream) {
        enviarSSE(res, 'erro', { mensagem: err.message || 'Erro interno durante a importação GOINFRA' });
        res.end();
      } else {
        res.status(err.status || 500).json({ error: err.message || 'Erro interno durante a importação GOINFRA' });
      }
    }
  }
);

router.post(
  '/inspecionar-xls',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    uploadXls.array('arquivos', 12)(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message || 'Erro no upload das planilhas GOINFRA' });
      next();
    });
  },
  async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    const caminhos = files.map((f) => f.path);
    try {
      if (files.length === 0) {
        return res.status(400).json({ error: 'Selecione ao menos uma planilha .xls ou .xlsx da GOINFRA.' });
      }

      const inspecionados = files.map((f) => inspecionarArquivoGoinfra(f.path, f.originalname));
      const validos = inspecionados.filter((i) => i.valido);
      const refs = new Set(validos.map((i) => `${i.ano}-${String(i.mes).padStart(2, '0')}`));
      const datasDivergentes = refs.size > 1;

      const montarResumoMod = (desonerado) => {
        const doMod = validos.filter((i) => i.desonerado === desonerado);
        if (doMod.length === 0) return null;
        return {
          tabelaCodigo: doMod.find((i) => i.tabelaCodigo)?.tabelaCodigo ?? null,
          sintetico: doMod.some((i) => i.tipo === 'sintetico'),
          analitico: doMod.some((i) => i.tipo === 'analitico'),
          material: doMod.some((i) => i.tipo === 'material'),
          maoObra: doMod.some((i) => i.tipo === 'mao_obra'),
        };
      };

      const semDeson = montarResumoMod(false);
      const comDeson = montarResumoMod(true);
      const temComps = Boolean(
        (semDeson && (semDeson.sintetico || semDeson.analitico)) ||
        (comDeson && (comDeson.sintetico || comDeson.analitico))
      );

      res.json({
        arquivos: inspecionados,
        datasDivergentes,
        referencia: validos.length > 0 && !datasDivergentes ? { mes: validos[0].mes, ano: validos[0].ano } : null,
        semDeson,
        comDeson,
        prontoParaImportar: validos.length > 0 && inspecionados.every((i) => i.valido) && !datasDivergentes && temComps,
      });
    } catch (err) {
      console.error('[goinfra POST /inspecionar-xls]', err);
      res.status(500).json({ error: err.message || 'Erro ao inspecionar planilhas GOINFRA.' });
    } finally {
      limparArquivos(caminhos);
    }
  }
);

router.post(
  '/importar-xls',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    uploadXls.array('arquivos', 12)(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message || 'Erro no upload das planilhas GOINFRA' });
      next();
    });
  },
  async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    const caminhos = files.map((f) => f.path);

    if (isImportacaoGoinfraEmAndamento()) {
      limparArquivos(caminhos);
      return res.status(409).json({
        error: 'Já existe uma importação GOINFRA em andamento. Aguarde a conclusão.',
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      if (files.length === 0) {
        throw new Error('Nenhuma planilha .xls ou .xlsx enviada.');
      }

      enviarSSE(res, 'progresso', {
        etapa: 'validando',
        percentual: 4,
        mensagem: `Lendo e validando ${files.length} planilha(s) GOINFRA com as 5 travas de integridade...`,
      });

      const entradas = files.map((f) => ({ caminho: f.path, nomeOriginal: f.originalname }));
      const pacote = converterArquivosGoinfraParaPacote(entradas);

      const onProgress = (percentual, mensagem, etapa) => {
        const pctAjustado = Math.min(99, 12 + Math.round((percentual / 100) * 87));
        enviarSSE(res, 'progresso', {
          etapa: inferirEtapa(percentual, etapa),
          percentual: pctAjustado,
          mensagem,
        });
      };

      const tabs = [pacote.referencia.tabelaSemDeson, pacote.referencia.tabelaComDeson].filter(Boolean).join('/');
      const resultado = await importarPacoteGoinfra(prisma, pacote, {
        onProgress,
        origemObservacao: `Importado via upload de ${files.length} planilha(s) GOINFRA (${tabs || 'Obras Civis'}) em ${new Date().toLocaleString('pt-BR')}.`,
      });

      enviarSSE(res, 'concluido', resultado);
      res.end();
    } catch (err) {
      console.error('[goinfra POST /importar-xls]', err);
      enviarSSE(res, 'erro', {
        mensagem: err.message || 'Erro ao processar planilhas GOINFRA.',
      });
      res.end();
    } finally {
      limparArquivos(caminhos);
    }
  }
);

router.get('/versoes/:id/exportar-pacote', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { pacote, filename } = await exportarPacoteGoinfra(prisma, req.params.id);
    const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(pacote), 'utf8'), { level: 9 });

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(gzBuffer.length));
    res.send(gzBuffer);
  } catch (err) {
    console.error('[goinfra GET /versoes/:id/exportar-pacote]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Erro ao exportar pacote GOINFRA.',
    });
  }
});

router.put('/versoes/:id/ativar', autenticar, exigirAdmin, async (req, res) => {
  try {
    const versao = await ativarVersaoGoinfra(req.params.id);
    if (!versao) return res.status(404).json({ error: 'Versão GOINFRA não encontrada' });
    res.json({ message: 'Versão GOINFRA ativada com sucesso', versao });
  } catch (err) {
    console.error('[goinfra PUT /versoes/:id/ativar]', err);
    res.status(500).json({ error: 'Erro ao ativar versão GOINFRA' });
  }
});

module.exports = router;
