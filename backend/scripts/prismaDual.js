'use strict';
// scripts/prismaDual.js — Gera schema SQLite derivado de schema.prisma e os dois Prisma Clients
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BACKEND_DIR = path.resolve(__dirname, '..');
const PRISMA_DIR = path.join(BACKEND_DIR, 'prisma');
const SCHEMA_PG = path.join(PRISMA_DIR, 'schema.prisma');
const SCHEMA_SQLITE = path.join(PRISMA_DIR, 'schema.sqlite.prisma');

function gerarSchemaSqlite() {
  const original = fs.readFileSync(SCHEMA_PG, 'utf8');

  let sqliteSchema = original;

  // Adiciona output dedicado para coexistir com @prisma/client (PostgreSQL)
  if (/generator\s+client\s*\{[\s\S]*?\}/.test(sqliteSchema)) {
    sqliteSchema = sqliteSchema.replace(
      /generator\s+client\s*\{([\s\S]*?)\}/,
      (match, body) => {
        if (/output\s*=/.test(body)) {
          return match.replace(/output\s*=\s*"[^"]*"/, 'output = "../node_modules/.prisma/client-sqlite"');
        }
        const trimmed = body.trimEnd();
        return `generator client {${trimmed}\n  output   = "../node_modules/.prisma/client-sqlite"\n}`;
      }
    );
  } else {
    throw new Error('Bloco "generator client" não encontrado em schema.prisma');
  }

  // Troca provider para sqlite
  if (/datasource\s+db\s*\{[\s\S]*?provider\s*=\s*"postgresql"[\s\S]*?\}/.test(sqliteSchema)) {
    sqliteSchema = sqliteSchema.replace(
      /(datasource\s+db\s*\{[\s\S]*?)provider\s*=\s*"postgresql"/,
      '$1provider = "sqlite"'
    );
  } else {
    throw new Error('Bloco "datasource db" com provider = "postgresql" não encontrado em schema.prisma');
  }

  const cabecalho = [
    '// ============================================================',
    '// ARQUIVO GERADO AUTOMATICAMENTE por scripts/prismaDual.js',
    '// NÃO edite manualmente — edite prisma/schema.prisma e rode:',
    '//   node scripts/prismaDual.js sync',
    '// ============================================================',
    '',
  ].join('\n');

  fs.writeFileSync(SCHEMA_SQLITE, cabecalho + sqliteSchema, 'utf8');
  console.log(`[prismaDual] schema.sqlite.prisma sincronizado em ${SCHEMA_SQLITE}`);
}

function runPrisma(args) {
  const cmd = `npx prisma ${args}`;
  console.log(`[prismaDual] Executando: ${cmd}`);
  execSync(cmd, { cwd: BACKEND_DIR, stdio: 'inherit' });
}

function main() {
  const acao = (process.argv[2] || 'generate-all').trim().toLowerCase();

  switch (acao) {
    case 'sync':
      gerarSchemaSqlite();
      break;
    case 'generate-postgres':
      runPrisma('generate --schema=prisma/schema.prisma');
      break;
    case 'generate-sqlite':
      gerarSchemaSqlite();
      runPrisma('generate --schema=prisma/schema.sqlite.prisma');
      break;
    case 'generate-all':
      gerarSchemaSqlite();
      runPrisma('generate --schema=prisma/schema.prisma');
      runPrisma('generate --schema=prisma/schema.sqlite.prisma');
      break;
    case 'push-sqlite': {
      gerarSchemaSqlite();
      runPrisma('generate --schema=prisma/schema.sqlite.prisma');
      const config = require('../lib/config');
      const dbPath = config.resolverSqliteDbPath();
      const env = {
        ...process.env,
        APP_MODE: 'desktop',
        DATABASE_URL: `file:${dbPath.replace(/\\/g, '/')}`,
      };
      console.log(`[prismaDual] Aplicando schema em SQLite: ${env.DATABASE_URL}`);
      execSync('npx prisma db push --schema=prisma/schema.sqlite.prisma --skip-generate', {
        cwd: BACKEND_DIR,
        stdio: 'inherit',
        env,
      });
      break;
    }
    default:
      console.error(`Ação desconhecida: "${acao}". Use: sync | generate-postgres | generate-sqlite | generate-all | push-sqlite`);
      process.exit(1);
  }
}

main();
