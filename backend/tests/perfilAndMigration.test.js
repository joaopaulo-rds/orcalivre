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

describe('SQLite Auto-Migrator (v1.1.0 -> v1.2.0)', () => {
  let tmpDir;
  let dbPath;
  let client;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-v110-v120-test-'));
    dbPath = path.join(tmpDir, 'v110-legacy.db');
    client = new PrismaClient({
      datasources: { db: { url: `file:${dbPath.replace(/\\/g, '/')}` } },
    });

    // Schema v1.1.0: empresas e orcamentos já com colunas v1.1.0; cub_valores SEM possuiComposicao;
    // SEM tabelas medicoes, medicao_itens, cub_insumos e cub_insumo_precos.
    await client.$executeRawUnsafe(`
      CREATE TABLE "empresas" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "nome" TEXT NOT NULL,
        "email" TEXT NOT NULL UNIQUE,
        "passwordHash" TEXT NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true,
        "isAdmin" BOOLEAN NOT NULL DEFAULT false,
        "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "documento" TEXT,
        "tipoDocumento" TEXT,
        "conselhoTipo" TEXT,
        "conselhoNumero" TEXT,
        "responsavelTecnico" TEXT,
        "telefone" TEXT,
        "emailComercial" TEXT,
        "cidadeUf" TEXT,
        "endereco" TEXT,
        "logoBase64" TEXT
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
        "empresaId" TEXT,
        "bdiDetalhesJson" TEXT,
        "validadeDias" INTEGER DEFAULT 30,
        "condicoesPagamento" TEXT,
        "prazoExecucao" TEXT
      );
    `);

    await client.$executeRawUnsafe(`
      CREATE TABLE "orcamento_itens" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "orcamentoId" TEXT NOT NULL,
        "descricao" TEXT NOT NULL
      );
    `);

    await client.$executeRawUnsafe(`
      CREATE TABLE "cub_valores" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "estado" TEXT NOT NULL,
        "mesReferencia" DATETIME NOT NULL,
        "projetoPadraoId" TEXT NOT NULL,
        "desonerado" BOOLEAN NOT NULL,
        "materiais" DECIMAL NOT NULL,
        "maoDeObra" DECIMAL NOT NULL,
        "despesasAdministrativas" DECIMAL NOT NULL,
        "equipamentos" DECIMAL NOT NULL,
        "cubTotal" DECIMAL NOT NULL,
        "fonte" TEXT NOT NULL DEFAULT 'CBIC',
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "empresas" ("id", "nome", "email", "passwordHash", "ativo", "isAdmin")
      VALUES ('emp-v110', 'Construtora v1.1.0', 'v110@orcalivre.app', 'hash-v110', 1, 1);
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "orcamentos" ("id", "nome", "tipoObra", "estado", "desonerado", "status", "numeroOrcamento", "empresaId")
      VALUES ('orc-v110', 'Residência v1.1.0', 'CASA', 'GO', 0, 'APROVADO', '2026-0110', 'emp-v110');
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "cub_valores" (
        "id", "estado", "mesReferencia", "projetoPadraoId", "desonerado",
        "materiais", "maoDeObra", "despesasAdministrativas", "equipamentos", "cubTotal", "fonte"
      )
      VALUES (
        'cub-v110', 'GO', '2026-01-01T00:00:00.000Z', 'proj-r8n', 0,
        1100.00, 1200.00, 90.00, 10.00, 2400.00, 'CBIC'
      );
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

  test('cria tabelas v1.2.0, adiciona cub_valores.possuiComposicao, preserva dados e é idempotente', async () => {
    const primeira = await aplicarMigracoesSqlite(client);
    expect(primeira.adicionadas).toContain('cub_valores.possuiComposicao');
    expect(primeira.tabelasCriadas).toEqual(
      expect.arrayContaining(['medicoes', 'medicao_itens', 'cub_insumos', 'cub_insumo_precos'])
    );

    const colsCub = await client.$queryRawUnsafe('PRAGMA table_info("cub_valores");');
    const nomesCub = new Set(colsCub.map((r) => String(r.name)));
    expect(nomesCub.has('possuiComposicao')).toBe(true);

    const emp = await client.empresa.findUnique({ where: { id: 'emp-v110' } });
    expect(emp).not.toBeNull();
    expect(emp.nome).toBe('Construtora v1.1.0');

    const orc = await client.orcamento.findUnique({ where: { id: 'orc-v110' } });
    expect(orc).not.toBeNull();
    expect(orc.nome).toBe('Residência v1.1.0');
    expect(orc.numeroOrcamento).toBe('2026-0110');

    const cub = await client.cubValor.findUnique({ where: { id: 'cub-v110' } });
    expect(cub).not.toBeNull();
    expect(Number(cub.cubTotal)).toBeCloseTo(2400, 2);
    expect(cub.possuiComposicao).toBe(true);

    // Segunda execução: 100% idempotente
    const segunda = await aplicarMigracoesSqlite(client);
    expect(segunda.adicionadas.length).toBe(0);
    expect(segunda.tabelasCriadas.length).toBe(0);
  });
});

describe('SQLite Auto-Migrator (v1.3.x -> v1.4.0 — Base GOINFRA)', () => {
  let tmpDir;
  let dbPath;
  let client;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-v13x-v140-test-'));
    dbPath = path.join(tmpDir, 'v132-legacy.db');
    client = new PrismaClient({
      datasources: { db: { url: `file:${dbPath.replace(/\\/g, '/')}` } },
    });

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
        "bdiDetalhesJson" TEXT,
        "validadeDias" INTEGER DEFAULT 30,
        "condicoesPagamento" TEXT,
        "prazoExecucao" TEXT,
        "empresaId" TEXT,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.$executeRawUnsafe(`
      CREATE TABLE "orcamento_itens" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "orcamentoId" TEXT NOT NULL,
        "parentId" TEXT,
        "nivel" INTEGER NOT NULL DEFAULT 3,
        "ordem" INTEGER NOT NULL DEFAULT 0,
        "codigo" TEXT,
        "descricao" TEXT NOT NULL,
        "unidade" TEXT,
        "quantidade" DECIMAL,
        "precoUnitario" DECIMAL,
        "total" DECIMAL,
        "insumoId" TEXT,
        "confiancaMatch" TEXT,
        "scoreMatch" DECIMAL,
        "pareadoAuto" BOOLEAN NOT NULL DEFAULT false,
        "origemWizard" BOOLEAN NOT NULL DEFAULT false,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "orcamentos" ("id", "nome", "mesReferenceSinapi", "anoReferenceSinapi")
      VALUES ('orc-v132', 'Obra v1.3.2', 11, 2026);
    `);

    await client.$executeRawUnsafe(`
      INSERT INTO "orcamento_itens" ("id", "orcamentoId", "codigo", "descricao")
      VALUES ('item-v132', 'orc-v132', '104658', 'Alvenaria SINAPI');
    `);
  });

  afterAll(async () => {
    if (client) await client.$disconnect();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('cria 4 tabelas goinfra_*, adiciona colunas multi-base, preserva dados e é idempotente', async () => {
    const primeira = await aplicarMigracoesSqlite(client);
    expect(primeira.adicionadas).toEqual(
      expect.arrayContaining([
        'orcamentos.mesReferenceGoinfra',
        'orcamentos.anoReferenceGoinfra',
        'orcamento_itens.baseOrigem',
      ])
    );
    expect(primeira.tabelasCriadas).toEqual(
      expect.arrayContaining([
        'goinfra_atualizacoes',
        'goinfra_insumos',
        'goinfra_composicoes',
        'goinfra_composicao_itens',
      ])
    );

    const orc = await client.orcamento.findUnique({ where: { id: 'orc-v132' } });
    expect(orc.nome).toBe('Obra v1.3.2');
    expect(orc.mesReferenceSinapi).toBe(11);
    expect(orc.mesReferenceGoinfra).toBeNull();
    expect(orc.anoReferenceGoinfra).toBeNull();

    const item = await client.orcamentoItem.findUnique({ where: { id: 'item-v132' } });
    expect(item.codigo).toBe('104658');
    expect(item.baseOrigem).toBeNull();

    // Segunda execução: 100% idempotente
    const segunda = await aplicarMigracoesSqlite(client);
    expect(segunda.adicionadas.length).toBe(0);
    expect(segunda.tabelasCriadas.length).toBe(0);
  });
});
