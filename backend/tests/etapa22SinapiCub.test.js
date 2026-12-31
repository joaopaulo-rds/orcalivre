'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa22-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.SINAPI_SKIP_MIN_VOLUME = '1';

const prisma = require('../lib/prisma');
const app = require('../server');
const { SINAPI_FORMAT, UFS } = require('../lib/pacoteSchema');
const { aplicarMigracoesSqlite } = require('../lib/sqliteMigrator');
const { importarPacoteSinapi, exportarPacoteSinapi } = require('../lib/sinapiPacoteImporter');

const BACKEND_DIR = path.resolve(__dirname, '..');
const { PrismaClient } = require(
  path.join(BACKEND_DIR, 'node_modules', '.prisma', 'client-sqlite')
);

function requestJson(server, urlPath) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method: 'GET',
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch { /* ignore */ }
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function criarPacote27Ufs({ mes = 11, ano = 2026, comPctAs = true } = {}) {
  const insNd = {};
  const insDs = {};
  const compNd = {};
  const compDs = {};
  const pctNd = {};
  const pctDs = {};

  UFS.forEach((uf, idx) => {
    insNd[uf] = Math.round((30 + idx * 1.5) * 100) / 100;
    insDs[uf] = Math.round((27 + idx * 1.2) * 100) / 100;
    compNd[uf] = Math.round((100 + idx * 3) * 100) / 100;
    compDs[uf] = Math.round((88 + idx * 2.5) * 100) / 100;
    if (comPctAs) {
      pctNd[uf] = uf === 'SP' ? 0 : uf === 'GO' ? 35.12 : 5;
      pctDs[uf] = uf === 'SP' ? 0 : uf === 'GO' ? 38.5 : 4;
    }
  });

  const comp = {
    codigoSinapi: '104658',
    descricao: 'ALVENARIA DE VEDACAO',
    unidade: 'M2',
    classificacao: 'SEDI',
    precos: { naoDesonerado: compNd, desonerado: compDs },
    itens: [
      {
        itemCodigo: '00001379',
        itemTipo: 'INSUMO',
        itemDescricao: 'CIMENTO PORTLAND',
        unidade: 'KG',
        coeficiente: 2.5,
      },
    ],
  };

  if (comPctAs) {
    comp.pctAtribuidoSp = { naoDesonerado: pctNd, desonerado: pctDs };
  }

  return {
    format: SINAPI_FORMAT,
    schemaVersion: 1,
    referencia: { mes, ano },
    insumos: [
      {
        codigo: '00001379',
        descricao: 'CIMENTO PORTLAND',
        unidade: 'KG',
        classificacao: 'MATERIAL',
        origemPreco: 'CR',
        precos: { naoDesonerado: insNd, desonerado: insDs },
      },
    ],
    composicoes: [comp],
  };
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
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.disconnectPrisma();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 22 — %AS, Comparativo 27 UFs e Auto-Migração SQLite', () => {
  test('auto-migração SQLite adiciona composicao_precos.pctAtribuidoSp de forma idempotente', async () => {
    const legacyDbPath = path.join(tmpDir, 'legacy-comp-precos.db');
    const legacyClient = new PrismaClient({
      datasources: { db: { url: `file:${legacyDbPath.replace(/\\/g, '/')}` } },
    });

    try {
      await legacyClient.$executeRawUnsafe(`
        CREATE TABLE "composicao_precos" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "composicaoId" TEXT NOT NULL,
          "uf" TEXT NOT NULL,
          "desonerado" BOOLEAN NOT NULL,
          "precoUnitario" DECIMAL
        );
      `);
      await legacyClient.$executeRawUnsafe(`
        INSERT INTO "composicao_precos" ("id", "composicaoId", "uf", "desonerado", "precoUnitario")
        VALUES ('cp-1', 'c-1', 'GO', 0, 123.45);
      `);

      const primeira = await aplicarMigracoesSqlite(legacyClient);
      expect(primeira.adicionadas).toContain('composicao_precos.pctAtribuidoSp');

      const reg = await legacyClient.composicaoPreco.findUnique({ where: { id: 'cp-1' } });
      expect(Number(reg.precoUnitario)).toBeCloseTo(123.45, 2);
      expect(reg.pctAtribuidoSp).toBeNull();

      const segunda = await aplicarMigracoesSqlite(legacyClient);
      expect(segunda.adicionadas.length).toBe(0);
    } finally {
      await legacyClient.$disconnect();
    }
  });

  test('importa/exporta pacote SINAPI com %AS e expõe em busca e detalhe', async () => {
    await importarPacoteSinapi(prisma, criarPacote27Ufs({ mes: 11, ano: 2026, comPctAs: true }), {
      validarSaltoVsBanco: false,
    });

    const buscaRes = await requestJson(server, '/api/composicoes?busca=104658&uf=GO&desonerado=false');
    expect(buscaRes.status).toBe(200);
    expect(buscaRes.json.data[0].pctAtribuidoSp).toBeCloseTo(35.12, 2);

    const detRes = await requestJson(server, '/api/composicoes/104658?uf=GO&desonerado=false');
    expect(detRes.status).toBe(200);
    expect(detRes.json.pctAtribuidoSp).toBeCloseTo(35.12, 2);

    const versao = await prisma.sinapiAtualizacao.findFirst({ where: { ativa: true, estado: 'NACIONAL' } });
    const exp = await exportarPacoteSinapi(prisma, versao.id);
    const compExp = exp.pacote.composicoes.find((c) => c.codigoSinapi === '104658');
    expect(compExp.pctAtribuidoSp.naoDesonerado.GO).toBeCloseTo(35.12, 2);
    expect(compExp.pctAtribuidoSp.desonerado.GO).toBeCloseTo(38.5, 2);
  });

  test('GET /api/composicoes/:codigo/comparativo-uf retorna 27 UFs ordenadas e estatísticas corretas', async () => {
    const res = await requestJson(server, '/api/composicoes/104658/comparativo-uf?uf=GO&desonerado=false');
    expect(res.status).toBe(200);
    expect(res.json.tipo).toBe('composicoes');
    expect(res.json.ufReferencia).toBe('GO');
    expect(res.json.estados.length).toBe(27);
    expect(res.json.resumo.totalUfsComPreco).toBe(27);
    expect(res.json.resumo.menor).toEqual({ uf: 'AC', preco: 100 });
    expect(res.json.resumo.maior).toEqual({ uf: 'TO', preco: 178 });
    expect(res.json.resumo.mediaNacional).toBeCloseTo(139, 2);
    expect(res.json.resumo.amplitudePercentual).toBeCloseTo(78, 2);

    // Ordenação crescente por preço
    for (let i = 1; i < res.json.estados.length; i++) {
      expect(res.json.estados[i].preco).toBeGreaterThanOrEqual(res.json.estados[i - 1].preco);
    }

    const go = res.json.estados.find((e) => e.uf === 'GO');
    expect(go.ehReferencia).toBe(true);
    expect(go.pctAtribuidoSp).toBeCloseTo(35.12, 2);
    expect(go.desvioVsReferenciaPct).toBe(0);

    const notFound = await requestJson(server, '/api/composicoes/999999999/comparativo-uf');
    expect(notFound.status).toBe(404);
  });

  test('GET /api/insumos/:codigo/comparativo-uf retorna 27 UFs e 404 quando ausente', async () => {
    const res = await requestJson(server, '/api/insumos/00001379/comparativo-uf?uf=SP&desonerado=true');
    expect(res.status).toBe(200);
    expect(res.json.tipo).toBe('insumos');
    expect(res.json.ufReferencia).toBe('SP');
    expect(res.json.estados.length).toBe(27);
    expect(res.json.resumo.menor.uf).toBe('AC');
    expect(res.json.resumo.maior.uf).toBe('TO');
    expect(res.json.resumo.totalUfsComPreco).toBe(27);

    const sp = res.json.estados.find((e) => e.uf === 'SP');
    expect(sp.ehReferencia).toBe(true);

    const notFound = await requestJson(server, '/api/insumos/999999999/comparativo-uf');
    expect(notFound.status).toBe(404);
  });

  test('mantém retrocompatibilidade ao importar pacote SINAPI antigo sem %AS', async () => {
    await importarPacoteSinapi(prisma, criarPacote27Ufs({ mes: 11, ano: 2026, comPctAs: false }), {
      validarSaltoVsBanco: false,
    });

    const detRes = await requestJson(server, '/api/composicoes/104658?uf=GO&desonerado=false');
    expect(detRes.status).toBe(200);
    expect(detRes.json.pctAtribuidoSp).toBeNull();
  });
});
