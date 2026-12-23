'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa9-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;

const prisma = require('../lib/prisma');
const app = require('../server');
const { aplicarMigracoesSqlite } = require('../lib/sqliteMigrator');
const { seedCubInsumos } = require('../src/scripts/seedCubInsumos');
const { importarTabelasCub, importarPacoteCubInsumos } = require('../lib/cubPacoteImporter');
const { importarPacoteSinapi } = require('../lib/sinapiPacoteImporter');
const {
  DADOS_CUB_DOWNLOAD_PREFIX,
  validarUrlDadosCubGithub,
} = require('../lib/githubReleases');
const { CUB_FORMAT, CUB_INSUMOS_FORMAT, SINAPI_FORMAT } = require('../lib/pacoteSchema');

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      { hostname: '127.0.0.1', port: addr.port, path: urlPath, method, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(raw); } catch { /* noop */ }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

let server;

beforeAll(async () => {
  const prismaCli = path.join(BACKEND_DIR, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(
    process.execPath,
    [prismaCli, 'db', 'push', '--schema=prisma/schema.sqlite.prisma', '--skip-generate', '--accept-data-loss'],
    {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
      stdio: 'pipe',
    }
  );
  await prisma.inicializarBanco();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
}, 30000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.disconnectPrisma();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 9 — Schema Dual, Auto-Migração e Seed dos 29 Insumos', () => {
  test('sqliteMigrator é idempotente e adiciona coluna/índices/tabelas em banco legado', async () => {
    // Simula execução repetida no banco atual
    const r1 = await aplicarMigracoesSqlite(prisma);
    expect(Array.isArray(r1.adicionadas)).toBe(true);
    expect(Array.isArray(r1.tabelasCriadas)).toBe(true);

    // Simula um banco SQLite legado mínimo sem possuiComposicao nem tabelas cub_insumos/cub_insumo_precos
    const legacyDb = path.join(tmpDir, 'legacy.db');
    const { PrismaClient } = require('../node_modules/.prisma/client-sqlite');
    const legacyClient = new PrismaClient({
      datasources: { db: { url: `file:${legacyDb.replace(/\\/g, '/')}` } },
    });
    await legacyClient.$executeRawUnsafe(`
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
        "updatedAt" DATETIME NOT NULL
      );
    `);

    const mig = await aplicarMigracoesSqlite(legacyClient);
    expect(mig.adicionadas).toContain('cub_valores.possuiComposicao');
    expect(mig.tabelasCriadas).toContain('cub_insumos');
    expect(mig.tabelasCriadas).toContain('cub_insumo_precos');

    // Segunda passagem é 100% idempotente
    const mig2 = await aplicarMigracoesSqlite(legacyClient);
    expect(mig2.adicionadas).toHaveLength(0);
    expect(mig2.tabelasCriadas).toHaveLength(0);
    await legacyClient.$disconnect();
  });

  test('seedCubInsumos popula exatamente os 29 insumos ABNT com cimento em "50 kg"', async () => {
    const total = await seedCubInsumos(prisma, { silencioso: true });
    expect(total).toBe(29);
    const cimento = await prisma.cubInsumo.findUnique({ where: { codigo: 4 } });
    expect(cimento.unidade).toBe('50 kg');
    expect(cimento.categoria).toBe('MATERIAL');
    const pedreiro = await prisma.cubInsumo.findUnique({ where: { codigo: 26 } });
    expect(pedreiro.categoria).toBe('MAO_DE_OBRA');
    const eng = await prisma.cubInsumo.findUnique({ where: { codigo: 28 } });
    expect(eng.categoria).toBe('DESPESA_ADMIN');
    const bet = await prisma.cubInsumo.findUnique({ where: { codigo: 29 } });
    expect(bet.categoria).toBe('EQUIPAMENTO');
  });
});

describe('Etapa 9 — Bulk Import CUB (com BR e possuiComposicao=false) e 29 Insumos', () => {
  test('importarTabelasCub e importarPacoteCubInsumos usam epoch ms compatível com Prisma SQLite e são idempotentes', async () => {
    const tabelasCub = [
      {
        estado: 'BR',
        mes: 1,
        ano: 2014,
        desonerado: true,
        possuiComposicao: false,
        fonte: 'CBIC',
        valores: [
          { codigo: 'R1-N', materiais: 0, maoDeObra: 0, despesasAdministrativas: 0, equipamentos: 0, cubTotal: 1120.5, possuiComposicao: false },
        ],
      },
      {
        estado: 'GO',
        mes: 1,
        ano: 2026,
        desonerado: false,
        possuiComposicao: true,
        fonte: 'CBIC',
        valores: [
          { codigo: 'R1-N', materiais: 1200, maoDeObra: 1000, despesasAdministrativas: 100, equipamentos: 25, cubTotal: 2325, possuiComposicao: true },
        ],
      },
    ];

    const res1 = await importarTabelasCub(prisma, tabelasCub);
    expect(res1.inseridos).toBe(2);
    expect(res1.atualizados).toBe(0);

    // Reimportação idempotente
    const res2 = await importarTabelasCub(prisma, tabelasCub);
    expect(res2.inseridos).toBe(0);
    expect(res2.atualizados).toBe(2);

    // Leitura via Prisma findUnique comprova que DateTime foi gravado em epoch ms corretamente
    const proj = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: 'R1-N' } });
    const lidoBr = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado: 'BR',
          mesReferencia: new Date(Date.UTC(2014, 0, 1)),
          projetoPadraoId: proj.id,
          desonerado: true,
        },
      },
    });
    expect(lidoBr).toBeTruthy();
    expect(lidoBr.possuiComposicao).toBe(false);
    expect(Number(lidoBr.cubTotal)).toBe(1120.5);

    // Bulk import de insumos CUB
    const tabelasIns = [
      {
        estado: 'GO',
        mes: 1,
        ano: 2026,
        fonte: 'CBIC',
        itens: [
          { codigo: 4, modalidade: 'PADRAO', precoMediano: 33.0 },
          { codigo: 26, modalidade: 'SEM_ENCARGOS', precoMediano: 18.5 },
          { codigo: 26, modalidade: 'COM_ENCARGOS', precoMediano: 31.94 },
          { codigo: 26, modalidade: 'DESONERADO', precoMediano: 28.4 },
        ],
      },
    ];
    const rIns1 = await importarPacoteCubInsumos(prisma, tabelasIns);
    expect(rIns1.inseridos).toBe(4);
    const rIns2 = await importarPacoteCubInsumos(prisma, tabelasIns);
    expect(rIns2.inseridos).toBe(0);
    expect(rIns2.atualizados).toBe(4);

    // POST /api/cub/importar-pacote aceita orcalivre-cub-insumos
    const bodyIns = Buffer.from(
      JSON.stringify({
        format: CUB_INSUMOS_FORMAT,
        schemaVersion: 1,
        tabelas: [
          {
            estado: 'DF',
            mes: 1,
            ano: 2026,
            itens: [{ codigo: 4, modalidade: 'PADRAO', precoMediano: 35.5 }],
          },
        ],
      }),
      'utf8'
    );
    const httpIns = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/importar-pacote',
      headers: { 'Content-Type': 'application/json', 'Content-Length': bodyIns.length },
      body: bodyIns,
    });
    expect(httpIns.status).toBe(200);
    expect(httpIns.json.format).toBe(CUB_INSUMOS_FORMAT);
    expect(httpIns.json.inseridos).toBe(1);
    expect(CUB_FORMAT).toBe('orcalivre-cub');
  });
});

describe('Etapa 9 — Trava 4 SINAPI (Salto Anômalo no Banco) + Anti-SSRF dados-cub', () => {
  test('bloqueia nova versão SINAPI com salto mediano > ±30% mantendo a versão anterior ativa', async () => {
    const basePkg = {
      format: SINAPI_FORMAT,
      schemaVersion: 1,
      referencia: { mes: 1, ano: 2026 },
      insumos: [
        { codigo: '00000370', descricao: 'AREIA', unidade: 'M3', precos: { naoDesonerado: { SP: 100 }, desonerado: { SP: 95 } } },
        { codigo: '00006111', descricao: 'SERVENTE', unidade: 'H', precos: { naoDesonerado: { SP: 20 }, desonerado: { SP: 17 } } },
      ],
      composicoes: [],
    };
    await importarPacoteSinapi(prisma, basePkg);

    const saltoPkg = {
      format: SINAPI_FORMAT,
      schemaVersion: 1,
      referencia: { mes: 2, ano: 2026 },
      insumos: [
        { codigo: '00000370', descricao: 'AREIA', unidade: 'M3', precos: { naoDesonerado: { SP: 160 }, desonerado: { SP: 150 } } },
        { codigo: '00006111', descricao: 'SERVENTE', unidade: 'H', precos: { naoDesonerado: { SP: 35 }, desonerado: { SP: 30 } } },
      ],
      composicoes: [],
    };

    await expect(importarPacoteSinapi(prisma, saltoPkg)).rejects.toMatchObject({ status: 422 });

    const ativa = await prisma.sinapiAtualizacao.findFirst({ where: { ativa: true } });
    expect(ativa.mesReferencia).toBe(1);
    expect(ativa.anoReferencia).toBe(2026);
  });

  test('validarUrlDadosCubGithub restringe estritamente à release fixa dados-cub', () => {
    const okUrl = `${DADOS_CUB_DOWNLOAD_PREFIX}cub-manifest.json`;
    expect(validarUrlDadosCubGithub(okUrl)).toBe(okUrl);
    expect(() =>
      validarUrlDadosCubGithub('https://github.com/joaopaulo-rds/orcalivre/releases/download/v1.1.0/orcalivre-sinapi-2026-11.json.gz')
    ).toThrow();
    expect(() => validarUrlDadosCubGithub('https://evil.com/cub-manifest.json')).toThrow();
  });

  test('GET /api/cub/status-base-historica retorna contagens e cobertura local', async () => {
    const resp = await requestApp(server, {
      method: 'GET',
      urlPath: '/api/cub/status-base-historica',
    });
    expect(resp.status).toBe(200);
    expect(resp.json.local.totalCub).toBeGreaterThanOrEqual(2);
    expect(resp.json.local.totalInsumos).toBeGreaterThanOrEqual(5);
    expect(resp.json.local.primeiroMes).toBe('2014-01');
    expect(resp.json.local.ultimoMes).toBe('2026-01');
  });
});
