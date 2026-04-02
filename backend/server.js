// src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

// Rotas
const authRouter          = require('./routes/auth');
const clientesRouter      = require('./routes/clientes');
const insumosRouter       = require('./routes/insumos');
const orcamentosRouter    = require('./routes/orcamentos');
const cronogramaRouter    = require('./routes/cronograma');
const bdiRouter           = require('./routes/bdi');
const calculadorasRouter  = require('./routes/calculadoras');
const matchingRouter      = require('./routes/matching');
const cubRouter           = require('./routes/cub');
const composicoesRouter   = require('./routes/composicoes');
const sinapiRouter        = require('./routes/sinapi');
const sinapiImportRouter  = require('./routes/sinapiImport');
const dashboardRouter     = require('./routes/dashboard');
const basePropiaRouter    = require('./routes/basePropria');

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

// ─── Rotas da API ──────────────────────────────────────────
app.use('/api/auth',         authRouter);
app.use('/api/clientes',     clientesRouter);
app.use('/api/insumos',      insumosRouter);
app.use('/api/orcamentos',   orcamentosRouter);
app.use('/api/cronograma',   cronogramaRouter);
app.use('/api/bdi',          bdiRouter);
app.use('/api/calculadoras', calculadorasRouter);
app.use('/api/matching',     matchingRouter);
app.use('/api/cub',          cubRouter);
app.use('/api/composicoes',  composicoesRouter);
app.use('/api/sinapi',       sinapiRouter);
app.use('/api/sinapi',       sinapiImportRouter);
app.use('/api/dashboard',    dashboardRouter);
app.use('/api/base-propria', basePropiaRouter);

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
app.listen(PORT, () => {
  console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}`);
  console.log(`📦 Ambiente: ${process.env.NODE_ENV}`);
  console.log(`🗄️  Banco: PostgreSQL via Prisma\n`);
});

module.exports = app;
