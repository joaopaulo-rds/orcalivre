// lib/prisma.js — Singleton dual do cliente Prisma (SQLite + PostgreSQL) com retry e reconnect
'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { aplicarMigracoesSqlite } = require('./sqliteMigrator');

function carregarPrismaClientClass() {
  if (config.isSqlite()) {
    const caminhoSqlite = path.resolve(__dirname, '..', 'node_modules', '.prisma', 'client-sqlite');
    try {
      return require(caminhoSqlite).PrismaClient;
    } catch (err) {
      console.warn(
        '[prisma] Client SQLite dedicado não encontrado em .prisma/client-sqlite; ' +
        'rode "npm run prisma:generate:sqlite". Tentando fallback @prisma/client...',
        err.code || err.message
      );
    }
  }
  return require('@prisma/client').PrismaClient;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Códigos de erro Prisma e mensagens que justificam nova tentativa
const ERROS_RETENTAVEIS = new Set(['P2024', 'P1008']); // pool timeout / operations timed out
function ehRetentavel(err) {
  const msg = err?.message || '';
  return (
    ERROS_RETENTAVEIS.has(err?.code) ||
    msg.includes('ECONNRESET') ||
    msg.includes('Connection pool timeout') ||
    msg.includes('SQLITE_BUSY') ||
    msg.includes('database is locked')
  );
}

function criarInstancia() {
  config.configurarAmbienteBanco();
  const PrismaClient = carregarPrismaClientClass();
  const baseClient = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

  // Extensão de query: retenta em caso de falha transitória de conexão / lock SQLite
  const BACKOFF_MS = [150, 300, 600, 1000];
  const extendedClient = baseClient.$extends({
    query: {
      async $allOperations({ operation, model, args, query }) {
        const MAX_TENTATIVAS = 5;
        for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
          try {
            return await query(args);
          } catch (err) {
            if (ehRetentavel(err) && tentativa < MAX_TENTATIVAS) {
              const espera = BACKOFF_MS[Math.min(tentativa - 1, BACKOFF_MS.length - 1)];
              console.warn(
                `[prisma] ${model ?? '?'}.${operation} → tentativa ${tentativa}/${MAX_TENTATIVAS} falhou ` +
                `(${err.code ?? err.message?.slice(0, 60)}). Retentando em ${espera}ms...`
              );
              await sleep(espera);
              continue;
            }
            throw err;
          }
        }
      },
    },
  });

  return { baseClient, extendedClient };
}

let state = global.__orcalivrePrismaState;
if (!state) {
  state = criarInstancia();
  if (process.env.NODE_ENV !== 'production') {
    global.__orcalivrePrismaState = state;
  }
}

async function aplicarPragmasSqlite(baseClient) {
  if (!config.isSqlite()) return;
  try {
    await baseClient.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await baseClient.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
    await baseClient.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
    await baseClient.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
  } catch (err) {
    console.warn('[prisma] Aviso ao aplicar PRAGMAs SQLite:', err.message);
  }
}

async function garantirSchemaSqlite(baseClient) {
  if (!config.isSqlite()) return;
  try {
    const tabelas = await baseClient.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='empresas';"
    );
    if (Array.isArray(tabelas) && tabelas.length > 0) {
      return;
    }

    const sqlPath = path.resolve(__dirname, '..', 'prisma', 'schema.sqlite.sql');
    if (!fs.existsSync(sqlPath)) {
      console.warn('[prisma] schema.sqlite.sql não encontrado em', sqlPath);
      return;
    }

    const conteudo = fs.readFileSync(sqlPath, 'utf8');
    const statements = conteudo
      .split(';')
      .map((bloco) =>
        bloco
          .split(/\r?\n/)
          .filter((linha) => !linha.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter((stmt) => stmt.length > 0);

    await baseClient.$queryRawUnsafe('PRAGMA foreign_keys = OFF;');
    try {
      await baseClient.$transaction(
        async (tx) => {
          for (const stmt of statements) {
            await tx.$executeRawUnsafe(stmt);
          }
        },
        { timeout: 30000 }
      );
      console.log(`[prisma] Schema SQLite inicializado automaticamente (${statements.length} statements).`);
    } finally {
      await baseClient.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
    }
  } catch (err) {
    console.warn('[prisma] Aviso ao verificar/inicializar schema SQLite:', err.message);
  }
}

async function inicializarBanco() {
  await aplicarPragmasSqlite(state.baseClient);
  await garantirSchemaSqlite(state.baseClient);
  if (config.isSqlite()) {
    await aplicarMigracoesSqlite(state.baseClient);
  }
}

async function disconnectPrisma() {
  if (state?.baseClient) {
    await state.baseClient.$disconnect();
  }
}

async function reconnectPrisma() {
  state = criarInstancia();
  if (process.env.NODE_ENV !== 'production') {
    global.__orcalivrePrismaState = state;
  }
  await aplicarPragmasSqlite(state.baseClient);
  return proxy;
}

const helpers = {
  inicializarBanco,
  aplicarPragmasSqlite: () => (config.isSqlite() ? aplicarPragmasSqlite(state.baseClient) : Promise.resolve()),
  aplicarMigracoesSqlite: () => (config.isSqlite() ? aplicarMigracoesSqlite(state.baseClient) : Promise.resolve({ adicionadas: [] })),
  disconnectPrisma,
  reconnectPrisma,
  getBaseClient: () => state.baseClient,
};

const proxy = new Proxy(helpers, {
  get(target, prop, receiver) {
    if (prop in target) {
      return target[prop];
    }
    const client = state.extendedClient;
    const value = client[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});

module.exports = proxy;
