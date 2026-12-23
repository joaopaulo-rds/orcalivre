'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { aplicarMigracoesSqlite, MIGRACOES_COLUNAS_SQLITE } = require('../lib/sqliteMigrator');

// Carrega o PrismaClient SQLite gerado diretamente (sem afetar o singleton global)
const { PrismaClient } = require(
  path.resolve(__dirname, '..', 'node_modules', '.prisma', 'client-sqlite')
);

describe('SQLite Auto-Migrator (v1.0.0 -> v1.1.0)', () => {
  let tmpDir;
  let dbPath;
  let client;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-migrator-test-'));
    dbPath = path.join(tmpDir, 'v100-legacy.db');
    client = new PrismaClient({
      datasources: { db: { url: `file:${dbPath.replace(/\\/g, '/')}` } },
    });

    // Cria tabelas mínimas exatamente como existiam na v1.0.0 (SEM as 14 novas colunas)
    await client.$executeRawUnsafe(`
      CREATE TABLE "empresas" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "nome" TEXT NOT NULL,
        "email" TEXT NOT NULL UNIQUE,
        "passwordHash" TEXT NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true,
        "isAdmin" BOOLEAN NOT NULL DEFAULT false,
        "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.$executeRawUnsafe(`
      CREATE TABLE "orcamentos" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "clienteId" TEXT,
        "nome" TEXT NOT NULL,
        "tipoObra" TEXT NOT NULL DEFAULT 'NAO_DEFINIDO',
        "estado" TEXT,
        "desonerado" BOOLEAN NOT NULL DEFAULT true,
        "bdiPercentual" DECIMAL,
        "totalSemBdi" DECIMAL,
        "totalComBdi" DECIMAL,
        "status" TEXT NOT NULL DEFAULT 'RASCUNHO',
        "observacoes" TEXT,
        "enderecoObra" TEXT,
        "areaM2" DECIMAL,
        "numeroOrcamento" TEXT UNIQUE,
        "mesReferenceSinapi" INTEGER,
        "anoReferenceSinapi" INTEGER,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "empresaId" TEXT
      );
    `);

    // Insere registros legados v1.0.0
    await client.$executeRawUnsafe(`
      INSERT INTO "empresas" ("id", "nome", "email", "passwordHash", "ativo", "isAdmin")
      VALUES ('emp-v100', 'Construtora Legada', 'legada@orcalivre.app', 'hash-teste', 1, 1);
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "orcamentos" ("id", "nome", "tipoObra", "estado", "desonerado", "status", "numeroOrcamento", "empresaId")
      VALUES ('orc-v100', 'Obra Antiga v1.0.0', 'CASA', 'GO', 0, 'RASCUNHO', '2026-0001', 'emp-v100');
    `);
  });

  afterAll(async () => {
    if (client) {
      await client.$disconnect();
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('adiciona todas as colunas v1.1.0, preserva dados existentes e é idempotente', async () => {
    // 1. Primeira execução: deve adicionar todas as colunas de empresas e orcamentos (e cub_valores se existir)
    const primeira = await aplicarMigracoesSqlite(client);
    const totalEsperado =
      MIGRACOES_COLUNAS_SQLITE.empresas.length +
      MIGRACOES_COLUNAS_SQLITE.orcamentos.length;
    expect(primeira.adicionadas.length).toBe(totalEsperado);

    // 2. Confere todas as colunas das tabelas presentes no banco legado via PRAGMA table_info
    for (const [tabela, colunas] of Object.entries(MIGRACOES_COLUNAS_SQLITE)) {
      const existe = await client.$queryRawUnsafe(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='${tabela}';`
      );
      if (!Array.isArray(existe) || existe.length === 0) continue;
      const info = await client.$queryRawUnsafe(`PRAGMA table_info("${tabela}");`);
      const nomes = new Set(info.map((r) => String(r.name)));
      for (const [coluna] of colunas) {
        expect(nomes.has(coluna)).toBe(true);
      }
    }

    // 3. Dados legados continuam íntegros e consultáveis via Prisma Client v1.1.0
    const emp = await client.empresa.findUnique({ where: { id: 'emp-v100' } });
    expect(emp).not.toBeNull();
    expect(emp.nome).toBe('Construtora Legada');
    expect(emp.documento).toBeNull();
    expect(emp.logoBase64).toBeNull();

    const orc = await client.orcamento.findUnique({ where: { id: 'orc-v100' } });
    expect(orc).not.toBeNull();
    expect(orc.nome).toBe('Obra Antiga v1.0.0');
    expect(orc.numeroOrcamento).toBe('2026-0001');
    expect(orc.bdiDetalhesJson).toBeNull();
    expect(orc.validadeDias).toBe(30);

    // 4. Segunda execução: 100% idempotente (nenhuma coluna nova adicionada)
    const segunda = await aplicarMigracoesSqlite(client);
    expect(segunda.adicionadas.length).toBe(0);
  });
});
