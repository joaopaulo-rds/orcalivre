'use strict';
// routes/backup.js — Backup e restauração do banco local SQLite (apenas modo desktop)
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../lib/config');
const prisma = require('../lib/prisma');
const { limparCacheEmpresaLocal, garantirEmpresaLocal } = require('./auth');

const router = express.Router();

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'utf8');
let restaurandoEmAndamento = false;

const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.db';
      cb(null, `orcalivre-restore-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.db', '.sqlite', '.sqlite3'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Apenas arquivos de banco SQLite (.db, .sqlite, .sqlite3) são aceitos'));
    }
  },
});

function somenteDesktop(_req, res, next) {
  if (!config.isDesktopMode() || !config.isSqlite()) {
    return res.status(403).json({
      error: 'Backup local disponível apenas no modo desktop (SQLite).',
    });
  }
  next();
}

router.use(somenteDesktop);

function removerSeExistir(caminho) {
  if (caminho && fs.existsSync(caminho)) {
    try {
      fs.unlinkSync(caminho);
    } catch {
      // ignora erro de limpeza de arquivo temporário
    }
  }
}

function validarMagicSqlite(caminho) {
  const stat = fs.statSync(caminho);
  if (stat.size < 100) return false;
  const fd = fs.openSync(caminho, 'r');
  try {
    const header = Buffer.alloc(16);
    const bytesLidos = fs.readSync(fd, header, 0, 16, 0);
    if (bytesLidos < 16) return false;
    return header.equals(SQLITE_MAGIC);
  } finally {
    fs.closeSync(fd);
  }
}

async function gerarSnapshot(destino) {
  const dbPath = config.resolverSqliteDbPath();
  removerSeExistir(destino);
  const destinoSql = destino.replace(/\\/g, '/').replace(/'/g, "''");
  try {
    await prisma.$executeRawUnsafe(`VACUUM INTO '${destinoSql}'`);
  } catch (err) {
    console.warn('[backup] VACUUM INTO indisponível, usando checkpoint + copy:', err.message);
    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // segue para copy
    }
    fs.copyFileSync(dbPath, destino);
  }
}

async function coletarContagens() {
  const [clientes, orcamentos, basePropria, sinapiComposicoes, sinapiInsumos, cubValores] =
    await Promise.all([
      prisma.cliente.count(),
      prisma.orcamento.count(),
      prisma.basePropiaComposicao.count(),
      prisma.composicao.count(),
      prisma.insumo.count(),
      prisma.cubValor.count(),
    ]);
  return {
    clientes,
    orcamentos,
    basePropria,
    sinapiComposicoes,
    sinapiInsumos,
    cubValores,
  };
}

function formatarTimestampArquivo(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}`;
}

// ─── GET /api/backup/info ────────────────────────────────────
router.get('/info', async (_req, res) => {
  try {
    const dbPath = config.resolverSqliteDbPath();
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'Arquivo do banco local não encontrado' });
    }
    const stat = fs.statSync(dbPath);
    const contagens = await coletarContagens();

    res.json({
      arquivo: path.basename(dbPath),
      tamanhoBytes: stat.size,
      ultimaModificacao: stat.mtime.toISOString(),
      contagens,
    });
  } catch (err) {
    console.error('[backup GET /info]', err);
    res.status(500).json({ error: 'Erro ao obter informações do banco local' });
  }
});

// ─── GET /api/backup/exportar ────────────────────────────────
router.get('/exportar', async (_req, res) => {
  if (restaurandoEmAndamento) {
    return res.status(409).json({ error: 'Restauração em andamento. Aguarde alguns segundos.' });
  }

  const tempPath = path.join(os.tmpdir(), `orcalivre-snapshot-${Date.now()}.db`);
  try {
    await gerarSnapshot(tempPath);
    const nomeDownload = `orcalivre-backup-${formatarTimestampArquivo(new Date())}.db`;

    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeDownload}"`);

    res.download(tempPath, nomeDownload, (err) => {
      removerSeExistir(tempPath);
      if (err && !res.headersSent) {
        console.error('[backup GET /exportar download]', err);
        res.status(500).json({ error: 'Erro ao enviar arquivo de backup' });
      }
    });
  } catch (err) {
    removerSeExistir(tempPath);
    console.error('[backup GET /exportar]', err);
    res.status(500).json({ error: 'Erro ao gerar backup do banco local' });
  }
});

// ─── POST /api/backup/restaurar ──────────────────────────────
router.post('/restaurar', (req, res, next) => {
  upload.single('arquivo')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Erro no upload do arquivo de backup' });
    }
    next();
  });
}, async (req, res) => {
  const uploadPath = req.file?.path;
  if (!uploadPath) {
    return res.status(400).json({ error: 'Arquivo de backup é obrigatório (campo "arquivo")' });
  }

  if (restaurandoEmAndamento) {
    removerSeExistir(uploadPath);
    return res.status(409).json({ error: 'Já existe uma restauração em andamento.' });
  }

  restaurandoEmAndamento = true;
  const dbPath = config.resolverSqliteDbPath();
  const bakPath = `${dbPath}.pre-restore.bak`;

  try {
    // 1. Valida magic bytes do arquivo SQLite enviado
    if (!validarMagicSqlite(uploadPath)) {
      removerSeExistir(uploadPath);
      return res.status(400).json({
        error: 'O arquivo enviado não é um banco SQLite válido.',
      });
    }

    // 2. Cria cópia de segurança do banco atual antes de substituir
    if (fs.existsSync(dbPath)) {
      await gerarSnapshot(bakPath);
    }

    // 3. Desconecta Prisma, remove WAL/SHM residuais e substitui o arquivo principal
    await prisma.disconnectPrisma();
    removerSeExistir(`${dbPath}-wal`);
    removerSeExistir(`${dbPath}-shm`);
    fs.copyFileSync(uploadPath, dbPath);
    await prisma.reconnectPrisma();
    await prisma.aplicarMigracoesSqlite();

    // 4. Valida estrutura mínima do banco restaurado
    try {
      await Promise.all([
        prisma.empresa.count(),
        prisma.orcamento.count(),
        prisma.cliente.count(),
      ]);
      limparCacheEmpresaLocal();
      await garantirEmpresaLocal();
    } catch (validacaoErr) {
      console.error('[backup] Banco restaurado inválido, executando rollback:', validacaoErr.message);
      await prisma.disconnectPrisma();
      removerSeExistir(`${dbPath}-wal`);
      removerSeExistir(`${dbPath}-shm`);
      if (fs.existsSync(bakPath)) {
        fs.copyFileSync(bakPath, dbPath);
      }
      await prisma.reconnectPrisma();
      limparCacheEmpresaLocal();
      await garantirEmpresaLocal().catch(() => null);
      removerSeExistir(uploadPath);
      return res.status(400).json({
        error: 'O arquivo enviado não é um banco válido do OrçaLivre. O banco anterior foi mantido.',
      });
    }

    const contagens = await coletarContagens();
    removerSeExistir(uploadPath);

    res.json({
      ok: true,
      mensagem: 'Backup restaurado com sucesso!',
      contagens,
    });
  } catch (err) {
    console.error('[backup POST /restaurar]', err);
    // Tenta recuperar conexão e banco anterior se algo falhou no meio
    try {
      await prisma.disconnectPrisma().catch(() => null);
      if (fs.existsSync(bakPath)) {
        removerSeExistir(`${dbPath}-wal`);
        removerSeExistir(`${dbPath}-shm`);
        fs.copyFileSync(bakPath, dbPath);
      }
      await prisma.reconnectPrisma().catch(() => null);
      limparCacheEmpresaLocal();
    } catch {
      // ignora erro secundário de rollback
    }
    removerSeExistir(uploadPath);
    res.status(500).json({ error: 'Erro ao restaurar backup. O banco anterior foi preservado.' });
  } finally {
    restaurandoEmAndamento = false;
  }
});

module.exports = router;
