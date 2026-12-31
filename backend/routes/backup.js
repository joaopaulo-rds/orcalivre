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
const RE_AUTO_BACKUP_NOME = /^orcalivre-auto-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}(?:-\d{2})?\.db$/;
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
  const [
    clientes,
    orcamentos,
    basePropria,
    sinapiComposicoes,
    sinapiInsumos,
    composicoesGoinfra,
    insumosGoinfra,
    cubValores,
    indicesEconomicos,
  ] = await Promise.all([
    prisma.cliente.count(),
    prisma.orcamento.count(),
    prisma.basePropiaComposicao.count(),
    prisma.composicao.count(),
    prisma.insumo.count(),
    prisma.goinfraComposicao.count(),
    prisma.goinfraInsumo.count(),
    prisma.cubValor.count(),
    prisma.indiceEconomico.count(),
  ]);
  return {
    clientes,
    orcamentos,
    basePropria,
    sinapiComposicoes,
    sinapiInsumos,
    composicoesGoinfra,
    insumosGoinfra,
    cubValores,
    indicesEconomicos,
  };
}

function formatarTimestampArquivo(date, incluirSegundos = false) {
  const pad = (n) => String(n).padStart(2, '0');
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}`;
  return incluirSegundos ? `${base}-${pad(date.getSeconds())}` : base;
}

function lerConfigAutoBackupDesktop() {
  const dbDir = path.dirname(config.resolverSqliteDbPath());
  const defaultDir = path.join(dbDir, 'backups-auto');
  const settingsPath =
    process.env.DESKTOP_SETTINGS_PATH && process.env.DESKTOP_SETTINGS_PATH.trim() !== ''
      ? path.resolve(process.env.DESKTOP_SETTINGS_PATH.trim())
      : path.join(dbDir, 'desktop-settings.json');

  const defaults = {
    autoBackupEnabled: true,
    autoBackupRetention: 5,
    autoBackupDir: defaultDir,
  };

  if (!fs.existsSync(settingsPath)) return defaults;

  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (!raw || typeof raw !== 'object') return defaults;

    const autoBackupEnabled =
      typeof raw.autoBackupEnabled === 'boolean' ? raw.autoBackupEnabled : true;
    const ret = Number(raw.autoBackupRetention);
    const autoBackupRetention =
      Number.isInteger(ret) && ret >= 1 && ret <= 50 ? ret : defaults.autoBackupRetention;
    const autoBackupDir =
      typeof raw.autoBackupDir === 'string' && raw.autoBackupDir.trim() && !raw.autoBackupDir.includes('\0')
        ? path.resolve(raw.autoBackupDir.trim())
        : defaults.autoBackupDir;

    return { autoBackupEnabled, autoBackupRetention, autoBackupDir };
  } catch {
    return defaults;
  }
}

function obterMtimeMaisRecenteBanco(dbPath) {
  let maxMtime = 0;
  for (const candidate of [dbPath, `${dbPath}-wal`]) {
    try {
      if (fs.existsSync(candidate)) {
        const m = fs.statSync(candidate).mtimeMs;
        if (m > maxMtime) maxMtime = m;
      }
    } catch {
      // ignora erro de leitura
    }
  }
  return maxMtime;
}

function listarArquivosAutoBackup(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return [];
  }

  const arquivos = [];
  for (const nome of entries) {
    if (!RE_AUTO_BACKUP_NOME.test(nome)) continue;
    const caminho = path.join(dir, nome);
    try {
      const stat = fs.statSync(caminho);
      if (!stat.isFile()) continue;
      arquivos.push({
        nome,
        caminho,
        tamanhoBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        criadaEm: stat.mtime.toISOString(),
      });
    } catch {
      // ignora entrada inacessível
    }
  }

  arquivos.sort((a, b) => {
    if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
    return b.nome.localeCompare(a.nome);
  });

  return arquivos;
}

async function restaurarDeArquivo(sourcePath, { removerOrigem = false, mensagemSucesso = 'Backup restaurado com sucesso!' } = {}) {
  if (restaurandoEmAndamento) {
    if (removerOrigem) removerSeExistir(sourcePath);
    return { status: 409, body: { error: 'Já existe uma restauração em andamento.' } };
  }

  restaurandoEmAndamento = true;
  const dbPath = config.resolverSqliteDbPath();
  const bakPath = `${dbPath}.pre-restore.bak`;

  try {
    // 1. Valida magic bytes do arquivo SQLite
    if (!validarMagicSqlite(sourcePath)) {
      if (removerOrigem) removerSeExistir(sourcePath);
      return {
        status: 400,
        body: { error: 'O arquivo enviado não é um banco SQLite válido.' },
      };
    }

    // 2. Cria cópia de segurança do banco atual antes de substituir
    if (fs.existsSync(dbPath)) {
      await gerarSnapshot(bakPath);
    }

    // 3. Desconecta Prisma, remove WAL/SHM residuais e substitui o arquivo principal
    await prisma.disconnectPrisma();
    removerSeExistir(`${dbPath}-wal`);
    removerSeExistir(`${dbPath}-shm`);
    fs.copyFileSync(sourcePath, dbPath);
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
      if (removerOrigem) removerSeExistir(sourcePath);
      return {
        status: 400,
        body: { error: 'O arquivo enviado não é um banco válido do OrçaLivre. O banco anterior foi mantido.' },
      };
    }

    const contagens = await coletarContagens();
    if (removerOrigem) removerSeExistir(sourcePath);

    return {
      status: 200,
      body: {
        ok: true,
        mensagem: mensagemSucesso,
        contagens,
      },
    };
  } catch (err) {
    console.error('[backup restaurarDeArquivo]', err);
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
    if (removerOrigem) removerSeExistir(sourcePath);
    return {
      status: 500,
      body: { error: 'Erro ao restaurar backup. O banco anterior foi preservado.' },
    };
  } finally {
    restaurandoEmAndamento = false;
  }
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

// ─── POST /api/backup/executar-automatico ────────────────────
router.post('/executar-automatico', async (req, res) => {
  if (restaurandoEmAndamento) {
    return res.status(409).json({ error: 'Restauração em andamento. Aguarde alguns segundos.' });
  }

  const settings = lerConfigAutoBackupDesktop();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const forcar = Boolean(body.forcar);

  let destinoDir = settings.autoBackupDir;
  if (body.destinoDir !== undefined && body.destinoDir !== null && String(body.destinoDir).trim() !== '') {
    const rawDir = String(body.destinoDir).trim();
    if (rawDir.includes('\0')) {
      return res.status(400).json({ error: 'Pasta de destino inválida.' });
    }
    destinoDir = path.resolve(rawDir);
  }

  let retencao = settings.autoBackupRetention;
  if (body.retencao !== undefined && body.retencao !== null) {
    const parsedRet = Number(body.retencao);
    if (!Number.isInteger(parsedRet) || parsedRet < 1 || parsedRet > 50) {
      return res.status(400).json({ error: 'Retenção inválida (esperado inteiro entre 1 e 50).' });
    }
    retencao = parsedRet;
  }

  const dbPath = config.resolverSqliteDbPath();
  if (!fs.existsSync(dbPath)) {
    return res.status(404).json({ error: 'Arquivo do banco local não encontrado.' });
  }

  let tmpPath = null;
  try {
    fs.mkdirSync(destinoDir, { recursive: true });
    const existentes = listarArquivosAutoBackup(destinoDir);

    if (!forcar && existentes.length > 0) {
      const mtimeBanco = obterMtimeMaisRecenteBanco(dbPath);
      if (existentes[0].mtimeMs >= mtimeBanco) {
        return res.json({
          ok: true,
          executado: false,
          motivo: 'sem_alteracoes',
          ultimoBackup: existentes[0].nome,
          totalMantidos: existentes.length,
        });
      }
    }

    const agora = new Date();
    let arquivo = `orcalivre-auto-${formatarTimestampArquivo(agora, false)}.db`;
    let finalPath = path.join(destinoDir, arquivo);
    if (fs.existsSync(finalPath)) {
      arquivo = `orcalivre-auto-${formatarTimestampArquivo(agora, true)}.db`;
      finalPath = path.join(destinoDir, arquivo);
    }

    tmpPath = path.join(destinoDir, `.tmp-${process.pid}-${Date.now()}-${arquivo}`);
    await gerarSnapshot(tmpPath);

    if (!validarMagicSqlite(tmpPath)) {
      removerSeExistir(tmpPath);
      return res.status(500).json({ error: 'Snapshot automático gerado é inválido.' });
    }

    fs.renameSync(tmpPath, finalPath);
    tmpPath = null;

    const stat = fs.statSync(finalPath);
    const todos = listarArquivosAutoBackup(destinoDir);
    const removidos = [];
    for (let i = retencao; i < todos.length; i++) {
      try {
        fs.unlinkSync(todos[i].caminho);
        removidos.push(todos[i].nome);
      } catch {
        // ignora erro de remoção na rotação
      }
    }

    const mantidos = listarArquivosAutoBackup(destinoDir);

    return res.json({
      ok: true,
      executado: true,
      arquivo,
      caminho: finalPath,
      tamanhoBytes: stat.size,
      removidos,
      totalMantidos: mantidos.length,
    });
  } catch (err) {
    removerSeExistir(tmpPath);
    console.error('[backup POST /executar-automatico]', err);
    return res.status(500).json({ error: 'Erro ao executar backup automático.' });
  }
});

// ─── POST /api/backup/restaurar-automatico ───────────────────
router.post('/restaurar-automatico', async (req, res) => {
  const nomeArquivo = req.body?.nomeArquivo;
  if (typeof nomeArquivo !== 'string' || !RE_AUTO_BACKUP_NOME.test(nomeArquivo)) {
    return res.status(400).json({ error: 'Nome de arquivo de backup automático inválido.' });
  }

  const { autoBackupDir } = lerConfigAutoBackupDesktop();
  const dirResolvido = path.resolve(autoBackupDir);
  const targetPath = path.resolve(dirResolvido, nomeArquivo);

  if (path.dirname(targetPath) !== dirResolvido) {
    return res.status(400).json({ error: 'Caminho de backup inválido.' });
  }
  if (!fs.existsSync(targetPath)) {
    return res.status(404).json({ error: 'Arquivo de backup automático não encontrado.' });
  }

  const resultado = await restaurarDeArquivo(targetPath, {
    removerOrigem: false,
    mensagemSucesso: 'Backup automático restaurado com sucesso!',
  });
  return res.status(resultado.status).json(resultado.body);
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

  const resultado = await restaurarDeArquivo(uploadPath, {
    removerOrigem: true,
    mensagemSucesso: 'Backup restaurado com sucesso!',
  });
  return res.status(resultado.status).json(resultado.body);
});

module.exports = router;
