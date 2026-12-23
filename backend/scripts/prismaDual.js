'use strict';
// scripts/prismaDual.js — Gera schema SQLite derivado de schema.prisma e os dois Prisma Clients
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BACKEND_DIR = path.resolve(__dirname, '..');
const PRISMA_DIR = path.join(BACKEND_DIR, 'prisma');
const SCHEMA_PG = path.join(PRISMA_DIR, 'schema.prisma');
const SCHEMA_SQLITE = path.join(PRISMA_DIR, 'schema.sqlite.prisma');
const SCHEMA_SQLITE_SQL = path.join(PRISMA_DIR, 'schema.sqlite.sql');
const TEMPLATE_SQLITE_DB = path.join(PRISMA_DIR, 'orcalivre-template.db');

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

function exportarSqlSqlite() {
  gerarSchemaSqlite();
  console.log('[prismaDual] Exportando DDL SQLite para schema.sqlite.sql...');
  const sql = execSync(
    'npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.sqlite.prisma --script',
    { cwd: BACKEND_DIR, encoding: 'utf8' }
  );
  fs.writeFileSync(SCHEMA_SQLITE_SQL, sql, 'utf8');
  console.log(`[prismaDual] schema.sqlite.sql gerado em ${SCHEMA_SQLITE_SQL}`);
}

function criarTemplateSqlite() {
  gerarSchemaSqlite();
  const clientIndex = path.join(BACKEND_DIR, 'node_modules', '.prisma', 'client-sqlite', 'index.js');
  if (!fs.existsSync(clientIndex) || process.env.PRISMA_FORCE_GENERATE === '1') {
    runPrisma('generate --schema=prisma/schema.sqlite.prisma');
  } else {
    console.log('[prismaDual] client-sqlite já presente; reutilizando (use PRISMA_FORCE_GENERATE=1 para regerar).');
  }
  exportarSqlSqlite();

  for (const sufixo of ['', '-wal', '-shm', '-journal']) {
    const alvo = `${TEMPLATE_SQLITE_DB}${sufixo}`;
    if (fs.existsSync(alvo)) fs.unlinkSync(alvo);
  }

  const dbUrl = `file:${TEMPLATE_SQLITE_DB.replace(/\\/g, '/')}`;
  const env = {
    ...process.env,
    APP_MODE: 'desktop',
    SQLITE_DB_PATH: TEMPLATE_SQLITE_DB,
    DATABASE_URL: dbUrl,
  };

  console.log(`[prismaDual] Criando banco template SQLite em ${TEMPLATE_SQLITE_DB}...`);
  execSync('npx prisma db push --schema=prisma/schema.sqlite.prisma --skip-generate', {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    env,
  });

  console.log('[prismaDual] Populando projetos-padrão ABNT NBR 12721 no template...');
  execSync('node src/scripts/seedProjetosPadrao.js', {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    env,
  });

  console.log('[prismaDual] Populando 29 insumos do Lote Básico CUB no template...');
  execSync('node src/scripts/seedCubInsumos.js', {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    env,
  });

  // Consolida WAL em um único arquivo .db limpo
  execSync(
    'node -e "const p=require(\'./lib/prisma\'); (async()=>{ await p.$queryRawUnsafe(\'PRAGMA wal_checkpoint(TRUNCATE);\'); await p.$queryRawUnsafe(\'PRAGMA journal_mode = DELETE;\'); await p.disconnectPrisma(); })()"',
    { cwd: BACKEND_DIR, stdio: 'inherit', env }
  );

  for (const sufixo of ['-wal', '-shm', '-journal']) {
    const alvo = `${TEMPLATE_SQLITE_DB}${sufixo}`;
    if (fs.existsSync(alvo)) fs.unlinkSync(alvo);
  }

  console.log(`[prismaDual] Template SQLite pronto: ${TEMPLATE_SQLITE_DB}`);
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
    case 'export-sqlite-sql':
      exportarSqlSqlite();
      break;
    case 'create-template-sqlite':
      criarTemplateSqlite();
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
      console.error(`Ação desconhecida: "${acao}". Use: sync | generate-postgres | generate-sqlite | generate-all | export-sqlite-sql | create-template-sqlite | push-sqlite`);
      process.exit(1);
  }
}

main();
