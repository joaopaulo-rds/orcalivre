'use strict';
// lib/config.js — Resolução de modo (APP_MODE) e configuração de banco dual (SQLite / PostgreSQL)
const fs = require('fs');
const os = require('os');
const path = require('path');

// ─── Enums validados em runtime (compatibilidade SQLite + PostgreSQL) ────────
const TIPOS_OBRA = ['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO'];
const STATUS_ORCAMENTO = ['RASCUNHO', 'ENVIADO', 'APROVADO', 'EM_OBRA', 'RECUSADO'];
const STATUS_MEDICAO = ['ABERTA', 'FECHADA'];
const FONTES_INSUMO = ['SINAPI', 'TCPO', 'MANUAL', 'COMPOSICAO'];
const BASES_ORIGEM = ['SINAPI', 'GOINFRA', 'PROPRIA', 'MANUAL', 'TCPO'];
const TIPOS_ENCARGO = ['HORISTA', 'MENSALISTA', 'CONTRATADO'];

function getAppMode() {
  const explicit = process.env.APP_MODE;
  if (explicit && explicit.trim() !== '') {
    return explicit.trim().toLowerCase() === 'desktop' ? 'desktop' : 'server';
  }
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  return dbUrl.startsWith('file:') ? 'desktop' : 'server';
}

function isDesktopMode() {
  return getAppMode() === 'desktop';
}

function isSqlite() {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  return isDesktopMode() || dbUrl.startsWith('file:');
}

function getDbProvider() {
  return isSqlite() ? 'sqlite' : 'postgresql';
}

/**
 * Resolve o caminho absoluto do arquivo SQLite local.
 * Prioridade: SQLITE_DB_PATH -> DATABASE_URL (file:...) -> backend/data/orcalivre.db
 */
function resolverSqliteDbPath() {
  if (process.env.SQLITE_DB_PATH && process.env.SQLITE_DB_PATH.trim() !== '') {
    return path.resolve(process.env.SQLITE_DB_PATH.trim());
  }

  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl.startsWith('file:')) {
    const semPrefixo = dbUrl.slice('file:'.length).split('?')[0];
    if (path.isAbsolute(semPrefixo) || /^[a-zA-Z]:[\\/]/.test(semPrefixo)) {
      return path.resolve(semPrefixo);
    }
    // Convenção do Prisma: caminhos relativos em file:... partem de backend/prisma/
    return path.resolve(__dirname, '..', 'prisma', semPrefixo);
  }

  return path.resolve(__dirname, '..', 'data', 'orcalivre.db');
}

/**
 * Garante que o diretório do SQLite existe e normaliza DATABASE_URL
 * para caminho absoluto (file:...), evitando divergência entre Prisma e backup.
 */
function configurarAmbienteBanco() {
  if (!isSqlite()) return null;

  const dbPath = resolverSqliteDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const urlNormalizada = `file:${dbPath.replace(/\\/g, '/')}`;
  process.env.DATABASE_URL = urlNormalizada;
  return { dbPath, databaseUrl: urlNormalizada };
}

function getBatchSize() {
  return isSqlite() ? 100 : 500;
}

/**
 * Resolve o diretório gravável para armazenamento de PDFs do CUB.
 */
function resolverCubDataDir() {
  if (process.env.CUB_DATA_DIR && process.env.CUB_DATA_DIR.trim() !== '') {
    return path.resolve(process.env.CUB_DATA_DIR.trim());
  }
  return path.resolve(__dirname, '..', 'dados-cub');
}

/**
 * Resolve o diretório temporário para uploads (evita escrita na pasta de recursos).
 */
function resolverUploadTempDir() {
  if (process.env.UPLOAD_TEMP_DIR && process.env.UPLOAD_TEMP_DIR.trim() !== '') {
    return path.resolve(process.env.UPLOAD_TEMP_DIR.trim());
  }
  return path.join(os.tmpdir(), 'orcalivre-uploads');
}

/**
 * Resolve o caminho do arquivo-sinal usado pelo MCP Server para notificar
 * o backend Desktop sobre escritas externas no SQLite (Live Sync via SSE).
 */
function resolverMcpSyncPath() {
  if (process.env.ORCALIVRE_SYNC_SIGNAL_PATH && process.env.ORCALIVRE_SYNC_SIGNAL_PATH.trim() !== '') {
    return path.resolve(process.env.ORCALIVRE_SYNC_SIGNAL_PATH.trim());
  }
  if (isSqlite()) {
    return path.join(path.dirname(resolverSqliteDbPath()), '.mcp-sync.json');
  }
  return null;
}

// Executa ao carregar o módulo para garantir DATABASE_URL antes do PrismaClient
configurarAmbienteBanco();

module.exports = {
  TIPOS_OBRA,
  STATUS_ORCAMENTO,
  STATUS_MEDICAO,
  FONTES_INSUMO,
  BASES_ORIGEM,
  TIPOS_ENCARGO,
  getAppMode,
  isDesktopMode,
  isSqlite,
  getDbProvider,
  resolverSqliteDbPath,
  resolverCubDataDir,
  resolverUploadTempDir,
  resolverMcpSyncPath,
  configurarAmbienteBanco,
  getBatchSize,
};
