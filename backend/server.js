// src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

// Rotas e configuração dual
const config              = require('./lib/config');
const prisma              = require('./lib/prisma');
const { seedProjetosPadrao } = require('./src/scripts/seedProjetosPadrao');
const authRouter          = require('./routes/auth');
const clientesRouter      = require('./routes/clientes');
const insumosRouter       = require('./routes/insumos');
const orcamentosRouter    = require('./routes/orcamentos');
const cronogramaRouter    = require('./routes/cronograma');
const bdiRouter           = require('./routes/bdi');
const cubRouter           = require('./routes/cub');
const composicoesRouter   = require('./routes/composicoes');
const sinapiRouter        = require('./routes/sinapi');
const sinapiImportRouter  = require('./routes/sinapiImport');
const dashboardRouter     = require('./routes/dashboard');
const basePropiaRouter    = require('./routes/basePropria');
const backupRouter        = require('./routes/backup');

const app = express();
const PORT = process.env.PORT || 3001;

// ─── Middlewares ───────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    // Sem origin = curl / health checks / mesmo servidor → permitir
    if (!origin) return callback(null, true);
    // Qualquer localhost em qualquer porta → permitir em desenvolvimento
    if (/^http:\/\/localhost(:\d+)?$/.test(origin)) return callback(null, true);
    // FRONTEND_URL explícito (produção)
    if (process.env.FRONTEND_URL && origin === process.env.FRONTEND_URL) return callback(null, true);
    console.warn(`[CORS] origem bloqueada: ${origin}`);
    callback(new Error(`CORS: origem não permitida: ${origin}`));
  },
  credentials: true,
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Health Check ──────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

// ─── Configuração Pública do App (desktop | server) ───────
app.get('/api/config', async (req, res) => {
  try {
    const desktop = config.isDesktopMode();
    const empresa = desktop ? await authRouter.garantirEmpresaLocal() : null;
    res.json({
      appMode: config.getAppMode(),
      dbProvider: config.getDbProvider(),
      authEnabled: !desktop,
      backupEnabled: desktop && config.isSqlite(),
      empresa: empresa
        ? { id: empresa.id, nome: empresa.nome, email: empresa.email, isAdmin: true }
        : null,
    });
  } catch (err) {
    console.error('[config GET /api/config]', err);
    res.status(500).json({ error: 'Erro ao carregar configurações do aplicativo' });
  }
});

// ─── Rotas da API ──────────────────────────────────────────
app.use('/api/auth',         authRouter);
app.use('/api/clientes',     clientesRouter);
app.use('/api/insumos',      insumosRouter);
app.use('/api/orcamentos',   orcamentosRouter);
app.use('/api/cronograma',   cronogramaRouter);
app.use('/api/bdi',          bdiRouter);
app.use('/api/cub',          cubRouter);
app.use('/api/composicoes',  composicoesRouter);
app.use('/api/sinapi',       sinapiRouter);
app.use('/api/sinapi',       sinapiImportRouter);
app.use('/api/dashboard',    dashboardRouter);
app.use('/api/base-propria', basePropiaRouter);
app.use('/api/backup',       backupRouter);

// ─── Erro 404 ──────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Rota não encontrada' });
});

// ─── Error Handler Global ──────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERRO]', err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Erro interno do servidor',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ─── Start ─────────────────────────────────────────────────
async function iniciarServidor() {
  if (config.isSqlite()) {
    await prisma.inicializarBanco();
    if (config.isDesktopMode()) {
      await authRouter.garantirEmpresaLocal();
      const totalProjetosCub = await prisma.cubProjetoPadrao.count();
      if (totalProjetosCub === 0) {
        const total = await seedProjetosPadrao(prisma, { silencioso: true });
        console.log(`[seed] ${total} projetos-padrão ABNT NBR 12721 inseridos no banco local.`);
      }
    }
  }

  const labelBanco = config.isSqlite()
    ? `SQLite (${config.resolverSqliteDbPath()})`
    : 'PostgreSQL via Prisma';

  app.listen(PORT, () => {
    console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}`);
    console.log(`⚙️  Modo: ${config.getAppMode().toUpperCase()} | Ambiente: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🗄️  Banco: ${labelBanco}\n`);
  });
}

if (require.main === module) {
  iniciarServidor().catch((err) => {
    console.error('[FATAL] Falha ao iniciar servidor:', err);
    process.exit(1);
  });
}

module.exports = app;
