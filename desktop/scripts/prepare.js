'use strict';
// desktop/scripts/prepare.js — Prepara frontend/dist + backend limpo + SQLite template em resources-staging/
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const DESKTOP_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(DESKTOP_DIR, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const MCP_DIR = path.join(ROOT_DIR, 'mcp-server');
const STAGING_DIR = path.join(DESKTOP_DIR, 'resources-staging');
const STAGING_BACKEND = path.join(STAGING_DIR, 'backend');
const STAGING_FRONTEND = path.join(STAGING_DIR, 'frontend-dist');
const STAGING_MCP = path.join(STAGING_DIR, 'mcp-server');

function run(cmd, cwd, envExtra = {}) {
  console.log(`\n[prepare] (${path.basename(cwd)}) $ ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...envExtra },
  });
}

function copyPath(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Origem não encontrada: ${src}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log(' OrçaLivre Desktop — Preparação de Recursos para Packaging ');
  console.log('═══════════════════════════════════════════════════════════');

  // 1. Ícones (sempre regenera para garantir assets atualizados)
  run('node scripts/generateIcons.js', DESKTOP_DIR);

  // 2. Build do frontend com API relativa (/api) para rodar na mesma origem 127.0.0.1:<porta>
  run('npm run build', FRONTEND_DIR, { VITE_API_URL: '/api' });

  // 3. Gera schema.sqlite.sql + orcalivre-template.db (com 19 projetos ABNT)
  run('node scripts/prismaDual.js create-template-sqlite', BACKEND_DIR);

  // 4. Recria staging limpo
  if (fs.existsSync(STAGING_DIR)) {
    fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(STAGING_BACKEND, { recursive: true });
  fs.mkdirSync(STAGING_FRONTEND, { recursive: true });
  fs.mkdirSync(STAGING_MCP, { recursive: true });

  // 5. Copia frontend compilado
  copyPath(path.join(FRONTEND_DIR, 'dist'), STAGING_FRONTEND);

  // 6. Copia backend (somente código e prisma necessários em runtime)
  const itensBackend = [
    'server.js',
    'package.json',
    'package-lock.json',
    'lib',
    'routes',
    'services',
    'scripts',
    'src',
    'prisma/schema.prisma',
    'prisma/schema.sqlite.prisma',
    'prisma/schema.sqlite.sql',
    'prisma/orcalivre-template.db',
  ];
  for (const item of itensBackend) {
    copyPath(path.join(BACKEND_DIR, item), path.join(STAGING_BACKEND, item));
  }

  // 7. Instala apenas dependências de produção no staging
  run('npm ci --omit=dev --ignore-scripts', STAGING_BACKEND);

  // 8. Copia o Prisma Client SQLite dedicado APÓS o npm ci (pois npm ci limpa node_modules)
  const sqliteClientSrc = path.join(BACKEND_DIR, 'node_modules', '.prisma', 'client-sqlite');
  const sqliteClientDest = path.join(STAGING_BACKEND, 'node_modules', '.prisma', 'client-sqlite');
  if (!fs.existsSync(path.join(sqliteClientSrc, 'index.js'))) {
    throw new Error(
      `Prisma Client SQLite não encontrado em ${sqliteClientSrc}. Rode "npm run prisma:generate:sqlite" em backend/.`
    );
  }
  copyPath(sqliteClientSrc, sqliteClientDest);

  // Remove caches desnecessários no staging se existirem
  for (const lixo of ['data', 'dados-cub', 'uploads', 'tests']) {
    const p = path.join(STAGING_BACKEND, lixo);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
  }

  // 9. Copia servidor MCP local e instala dependências de produção
  for (const itemMcp of ['index.js', 'package.json', 'package-lock.json', 'lib']) {
    copyPath(path.join(MCP_DIR, itemMcp), path.join(STAGING_MCP, itemMcp));
  }
  run('npm ci --omit=dev --ignore-scripts', STAGING_MCP);

  console.log('\n[prepare] ✅ Staging pronto em:', STAGING_DIR);
}

main();
