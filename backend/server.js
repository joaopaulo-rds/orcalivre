// src/server.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

// Rotas e configuração dual
const { version: APP_VERSION } = require('./package.json');
const config              = require('./lib/config');
const prisma              = require('./lib/prisma');
const mcpSyncWatcher      = require('./lib/mcpSyncWatcher');
const { buscarUltimaReleaseApp } = require('./lib/githubReleases');
const { seedProjetosPadrao } = require('./src/scripts/seedProjetosPadrao');
const { seedCubInsumos }     = require('./src/scripts/seedCubInsumos');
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
const goinfraRouter       = require('./routes/goinfra');
const dashboardRouter     = require('./routes/dashboard');
const basePropiaRouter    = require('./routes/basePropria');
const backupRouter        = require('./routes/backup');
const medicoesRouter          = require('./routes/medicoes');
const cubHistoricoRouter      = require('./routes/cubHistorico');
const indicesEconomicosRouter = require('./routes/indicesEconomicos');

const app = express();
const frontendDistDir = process.env.SERVE_FRONTEND_DIR
  ? path.resolve(process.env.SERVE_FRONTEND_DIR)
  : null;
const servirFrontend = Boolean(
  frontendDistDir &&
  fs.existsSync(path.join(frontendDistDir, 'index.html'))
);

// ─── Middlewares ───────────────────────────────────────────
app.use(
  servirFrontend
    ? helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false })
    : helmet()
);
app.use(cors({
  origin: (origin, callback) => {
    // Sem origin = curl / health checks / mesmo servidor → permitir
    if (!origin) return callback(null, true);
    // Qualquer localhost ou 127.0.0.1 em qualquer porta → permitir em desenvolvimento/desktop
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    // FRONTEND_URL explícito (produção)
    if (process.env.FRONTEND_URL && origin === process.env.FRONTEND_URL) return callback(null, true);
    console.warn(`[CORS] origem bloqueada: ${origin}`);
    callback(new Error(`CORS: origem não permitida: ${origin}`));
  },
  credentials: true,
  exposedHeaders: ['Content-Disposition'],
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Health Check ──────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: APP_VERSION,
  });
});

// ─── Configuração Pública do App (desktop | server) ───────
app.get('/api/config', async (req, res) => {
  try {
    const desktop = config.isDesktopMode();
    const empresa = desktop ? await authRouter.garantirEmpresaLocal() : null;
    res.json({
      version: APP_VERSION,
      appMode: config.getAppMode(),
      dbProvider: config.getDbProvider(),
      authEnabled: !desktop,
      backupEnabled: desktop && config.isSqlite(),
      mcpSyncEnabled: desktop && config.isSqlite(),
      empresa: empresa
        ? { id: empresa.id, nome: empresa.nome, email: empresa.email, isAdmin: true }
        : null,
    });
  } catch (err) {
    console.error('[config GET /api/config]', err);
    res.status(500).json({ error: 'Erro ao carregar configurações do aplicativo' });
  }
});

// ─── Live Sync MCP → Frontend (SSE, modo Desktop/SQLite) ──
app.get('/api/config/eventos-sync', (req, res) => {
  if (!config.isDesktopMode() || !config.isSqlite()) {
    return res.status(204).end();
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  mcpSyncWatcher.adicionarClienteSse(res);
});

// ─── Verificação silenciosa de nova versão (GitHub Releases) ─
app.get('/api/config/atualizacao', async (req, res) => {
  const forcar = req.query.forcar === '1' || req.query.forcar === 'true';
  const versaoAtual =
    typeof req.query.versaoAtual === 'string' && req.query.versaoAtual.trim() !== ''
      ? req.query.versaoAtual.trim()
      : APP_VERSION;

  const info = await buscarUltimaReleaseApp({
    versaoAtual,
    forcarAtualizacao: forcar,
  });
  return res.status(200).json(info);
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
app.use('/api/goinfra',      goinfraRouter);
app.use('/api/dashboard',    dashboardRouter);
app.use('/api/base-propria', basePropiaRouter);
app.use('/api/backup',       backupRouter);
app.use('/api/medicoes',     medicoesRouter);
app.use('/api/cub-historico', cubHistoricoRouter);
app.use('/api/indices',       indicesEconomicosRouter);

// ─── Frontend estático (modo Electron / embarcado) ─────────
if (servirFrontend) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/api') return next();
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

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
async function iniciarServidor(opcoes = {}) {
  if (config.isSqlite()) {
    await prisma.inicializarBanco();
  }

  if (config.isDesktopMode()) {
    await authRouter.garantirEmpresaLocal();
  }

  // Garante os 19 projetos-padrão ABNT NBR 12721 no primeiro arranque (SQLite ou PostgreSQL)
  const totalProjetosCub = await prisma.cubProjetoPadrao.count();
  if (totalProjetosCub === 0) {
    const total = await seedProjetosPadrao(prisma, { silencioso: true });
    console.log(`[seed] ${total} projetos-padrão ABNT NBR 12721 inseridos no banco.`);
  }

  // Garante os 29 insumos do Lote Básico CUB no primeiro arranque (SQLite ou PostgreSQL)
  const totalCubInsumos = await prisma.cubInsumo.count();
  if (totalCubInsumos === 0) {
    const total = await seedCubInsumos(prisma, { silencioso: true });
    console.log(`[seed] ${total} insumos do Lote Básico CUB inseridos no banco.`);
  }

  const labelBanco = config.isSqlite()
    ? `SQLite (${config.resolverSqliteDbPath()})`
    : 'PostgreSQL via Prisma';

  const portDesejada = opcoes.port !== undefined
    ? Number(opcoes.port)
    : (process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 3001);
  const host = opcoes.host
    ?? process.env.HOST
    ?? (config.isDesktopMode() ? '127.0.0.1' : '0.0.0.0');

  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(portDesejada, host, () => resolve(srv));
    srv.on('error', reject);
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : portDesejada;

  console.log(`\n🚀 Servidor rodando em http://${host}:${port}`);
  console.log(`⚙️  Modo: ${config.getAppMode().toUpperCase()} | Ambiente: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🗄️  Banco: ${labelBanco}`);
  if (servirFrontend) {
    console.log(`🖥️  Frontend estático: ${frontendDistDir}`);
  }
  console.log('');

  let fechando = false;
  async function close() {
    if (fechando) return;
    fechando = true;
    mcpSyncWatcher.encerrarWatcher();
    await new Promise((resolve) => server.close(() => resolve()));
    await prisma.disconnectPrisma().catch(() => null);
  }

  return { server, port, host, close };
}

if (require.main === module) {
  iniciarServidor()
    .then(({ port, close }) => {
      // Sinaliza porta livre escolhida pelo SO (usado pelo processo pai Electron)
      process.stdout.write(`ORCALIVRE_READY_PORT=${port}\n`);
      if (typeof process.send === 'function') {
        process.send({ type: 'ready', port });
      }

      const encerrar = async (sinal) => {
        console.log(`[server] Recebido ${sinal}, encerrando com segurança...`);
        try {
          await close();
        } finally {
          process.exit(0);
        }
      };
      process.once('SIGINT', () => encerrar('SIGINT'));
      process.once('SIGTERM', () => encerrar('SIGTERM'));
    })
    .catch((err) => {
      console.error('[FATAL] Falha ao iniciar servidor:', err);
      process.exit(1);
    });
}

app.iniciarServidor = iniciarServidor;
module.exports = app;
