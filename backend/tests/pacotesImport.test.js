'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const http = require('http');
const { execFileSync } = require('child_process');

// Configura banco SQLite temporário isolado ANTES de carregar lib/config e lib/prisma
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa3-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.SINAPI_SKIP_MIN_VOLUME = '1';

const prisma = require('../lib/prisma');
const app = require('../server');
const {
  SINAPI_FORMAT,
  CUB_FORMAT,
  validarPacoteCub,
} = require('../lib/pacoteSchema');
const { importarPacoteSinapi } = require('../lib/sinapiPacoteImporter');

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // resposta não-JSON (ex.: SSE)
          }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) {
      req.write(body);
    }
    req.end();
  });
}

function criarMultipartBuffer(fieldName, filename, contentType, fileBuffer) {
  const boundary = `----OrcaLivreBoundary${Date.now()}`;
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([head, fileBuffer, tail]),
  };
}

function criarPacoteSinapiExemplo(mes, ano, precoBase = 100) {
  return {
    format: SINAPI_FORMAT,
    schemaVersion: 1,
    referencia: { mes, ano },
    insumos: [
      {
        codigo: '00000370',
        descricao: 'AREIA MEDIA LAVADA',
        unidade: 'M3',
        classificacao: 'MATERIAL',
        origemPreco: 'CR',
        precos: {
          naoDesonerado: { SP: precoBase, GO: precoBase + 10 },
          desonerado: { SP: precoBase, GO: precoBase + 10 },
        },
      },
      {
        codigo: '00006111',
        descricao: 'SERVENTE COM ENCARGOS',
        unidade: 'H',
        classificacao: 'MAO DE OBRA',
        origemPreco: 'C',
        precos: {
          naoDesonerado: { SP: 22.5, GO: 19.5 },
          desonerado: { SP: 18.5, GO: 16.0 },
        },
      },
    ],
    composicoes: [
      {
        codigoSinapi: '104658',
        descricao: 'ALVENARIA DE VEDACAO',
        unidade: 'M2',
        classificacao: 'SEDI',
        precos: {
          naoDesonerado: { SP: 85.4, GO: 79.9 },
          desonerado: { SP: 75.1, GO: 70.3 },
        },
        itens: [
          {
            itemCodigo: '00000370',
            itemTipo: 'INSUMO',
            itemDescricao: 'AREIA MEDIA LAVADA',
            unidade: 'M3',
            coeficiente: 0.05,
          },
          {
            itemCodigo: '00006111',
            itemTipo: 'INSUMO',
            itemDescricao: 'SERVENTE COM ENCARGOS',
            unidade: 'H',
            coeficiente: 0.5,
          },
        ],
      },
    ],
  };
}

let server;

beforeAll(async () => {
  // Cria o schema SQLite no arquivo temporário isolado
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

describe('Importação desacoplada SINAPI (pacotes v1)', () => {
  test('importa pacote SINAPI em lote, é idempotente e troca versão ativa', async () => {
    const pkgJan = criarPacoteSinapiExemplo(1, 2026, 100);
    const res1 = await importarPacoteSinapi(prisma, pkgJan);

    expect(res1.mes).toBe(1);
    expect(res1.ano).toBe(2026);
    expect(res1.totalInsumos).toBe(2);
    expect(res1.totalComposicoes).toBe(1);
    expect(res1.totalAnalitico).toBe(2);
    expect(res1.totalPrecos).toBe(12); // (2*4) insumos + (1*4) comp

    // Reimportação idempotente com preço atualizado
    const pkgJanAtualizado = criarPacoteSinapiExemplo(1, 2026, 120);
    await importarPacoteSinapi(prisma, pkgJanAtualizado);

    expect(await prisma.insumo.count()).toBe(2);
    expect(await prisma.insumoPreco.count()).toBe(8);
    expect(await prisma.composicao.count()).toBe(1);
    expect(await prisma.composicaoInsumo.count()).toBe(2);

    const areia = await prisma.insumo.findUnique({
      where: { codigo: '00000370' },
      include: { precos: { where: { uf: 'SP', desonerado: false } } },
    });
    expect(Number(areia.precos[0].precoUnitario)).toBe(120);

    // Importa nova versão (02/2026) → deve se tornar a única ativa
    const pkgFev = criarPacoteSinapiExemplo(2, 2026, 130);
    await importarPacoteSinapi(prisma, pkgFev);

    const ativas = await prisma.sinapiAtualizacao.findMany({ where: { ativa: true } });
    expect(ativas).toHaveLength(1);
    expect(ativas[0].mesReferencia).toBe(2);
    expect(ativas[0].anoReferencia).toBe(2026);

    const compJan = await prisma.composicao.findUnique({
      where: { codigoSinapi_mesReferencia_anoReferencia: { codigoSinapi: '104658', mesReferencia: 1, anoReferencia: 2026 } },
    });
    const compFev = await prisma.composicao.findUnique({
      where: { codigoSinapi_mesReferencia_anoReferencia: { codigoSinapi: '104658', mesReferencia: 2, anoReferencia: 2026 } },
    });
    expect(compJan.ativo).toBe(false);
    expect(compFev.ativo).toBe(true);
    // Analítico da versão antiga deve ser preservado
    expect(await prisma.composicaoInsumo.count({ where: { composicaoId: compJan.id } })).toBe(2);
    expect(await prisma.composicaoInsumo.count({ where: { composicaoId: compFev.id } })).toBe(2);

    // Lock de concorrência impede duas importações simultâneas
    const [p1, p2] = await Promise.allSettled([
      importarPacoteSinapi(prisma, criarPacoteSinapiExemplo(3, 2026, 140)),
      importarPacoteSinapi(prisma, criarPacoteSinapiExemplo(4, 2026, 150)),
    ]);
    const rejeicoes = [p1, p2].filter((r) => r.status === 'rejected');
    expect(rejeicoes).toHaveLength(1);
    expect(rejeicoes[0].reason.status).toBe(409);
  });

  test('POST /api/sinapi/importar-pacote aceita JSON direto e upload .json.gz', async () => {
    const pkgJson = criarPacoteSinapiExemplo(5, 2026, 160);
    const bodyJson = Buffer.from(JSON.stringify(pkgJson), 'utf8');
    const respJson = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar-pacote',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyJson.length,
      },
      body: bodyJson,
    });
    expect(respJson.status).toBe(200);
    expect(respJson.json.mes).toBe(5);
    expect(respJson.json.totalInsumos).toBe(2);

    const pkgGz = zlib.gzipSync(Buffer.from(JSON.stringify(criarPacoteSinapiExemplo(6, 2026, 170)), 'utf8'));
    const mp = criarMultipartBuffer('arquivo', 'sinapi-2026-06.json.gz', 'application/gzip', pkgGz);
    const respGz = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar-pacote',
      headers: {
        'Content-Type': mp.contentType,
        'Content-Length': mp.body.length,
      },
      body: mp.body,
    });
    expect(respGz.status).toBe(200);
    expect(respGz.json.mes).toBe(6);
    expect(respGz.json.totalComposicoes).toBe(1);

    // Ativar versão 05/2026 via PUT /api/sinapi/versoes/:id/ativar
    const v5 = await prisma.sinapiAtualizacao.findFirst({ where: { mesReferencia: 5, anoReferencia: 2026 } });
    const respAtivar = await requestApp(server, {
      method: 'PUT',
      urlPath: `/api/sinapi/versoes/${v5.id}/ativar`,
    });
    expect(respAtivar.status).toBe(200);
    const comp5 = await prisma.composicao.findUnique({
      where: { codigoSinapi_mesReferencia_anoReferencia: { codigoSinapi: '104658', mesReferencia: 5, anoReferencia: 2026 } },
    });
    const comp6 = await prisma.composicao.findUnique({
      where: { codigoSinapi_mesReferencia_anoReferencia: { codigoSinapi: '104658', mesReferencia: 6, anoReferencia: 2026 } },
    });
    expect(comp5.ativo).toBe(true);
    expect(comp6.ativo).toBe(false);
  });
});

describe('Importação desacoplada CUB e cadastro manual', () => {
  test('POST /api/cub/importar-pacote importa pacote CUB v1 determinístico', async () => {
    const pacoteCub = {
      format: CUB_FORMAT,
      schemaVersion: 1,
      geradoEm: '2026-01-15T12:00:00.000Z',
      origem: 'Teste Determinístico CI',
      tabelas: [
        {
          estado: 'GO',
          mes: 1,
          ano: 2026,
          desonerado: false,
          fonte: 'CBIC',
          valores: [
            { codigo: 'R1-B', materiais: 1000.0, maoDeObra: 900.0, despesasAdministrativas: 100.0, equipamentos: 20.0 },
            { codigo: 'R1-N', materiais: 1200.0, maoDeObra: 1000.0, despesasAdministrativas: 120.0, equipamentos: 30.0 },
          ],
        },
        {
          estado: 'DF',
          mes: 1,
          ano: 2026,
          desonerado: true,
          fonte: 'CBIC',
          valores: [
            { codigo: 'GI', materiais: 800.0, maoDeObra: 400.0, despesasAdministrativas: 50.0, equipamentos: 20.0 },
            { codigo: 'CAL-8-N', materiais: 1100.0, maoDeObra: 850.0, despesasAdministrativas: 90.0, equipamentos: 25.0 },
          ],
        },
      ],
    };
    expect(pacoteCub.format).toBe(CUB_FORMAT);
    expect(pacoteCub.tabelas).toHaveLength(2);

    const body = Buffer.from(JSON.stringify(pacoteCub), 'utf8');
    const resp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/importar-pacote',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': body.length,
      },
      body,
    });

    expect(resp.status).toBe(200);
    expect(resp.json.totalTabelas).toBe(2);
    expect(resp.json.inseridos).toBe(4);
    expect(resp.json.ignorados).toBe(0);
  });

  test('POST /api/cub/manual cria/atualiza parcialmente e GET /api/cub/exportar-pacote faz round-trip válido', async () => {
    const payloadCreate = {
      estado: 'SC',
      mes: 2,
      ano: 2026,
      desonerado: false,
      valores: [
        {
          codigo: 'R1-B',
          materiais: 1100.5,
          maoDeObra: 950.25,
          despesasAdministrativas: 100.0,
          equipamentos: 25.0,
        },
        {
          codigo: 'GI',
          materiais: 800,
          maoDeObra: 400,
          despesasAdministrativas: 50,
          equipamentos: 20,
        },
      ],
    };

    const bodyCreate = Buffer.from(JSON.stringify(payloadCreate), 'utf8');
    const respCreate = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/manual',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyCreate.length,
      },
      body: bodyCreate,
    });
    expect(respCreate.status).toBe(200);
    expect(respCreate.json.inseridos).toBe(2);
    expect(respCreate.json.atualizados).toBe(0);

    // Edição parcial (apenas R1-B)
    const payloadUpdate = {
      estado: 'SC',
      mes: 2,
      ano: 2026,
      desonerado: false,
      valores: [
        {
          codigo: 'R1-B',
          materiais: 1200.0,
          maoDeObra: 950.25,
          despesasAdministrativas: 100.0,
          equipamentos: 25.0,
        },
      ],
    };
    const bodyUpdate = Buffer.from(JSON.stringify(payloadUpdate), 'utf8');
    const respUpdate = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/manual',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyUpdate.length,
      },
      body: bodyUpdate,
    });
    expect(respUpdate.status).toBe(200);
    expect(respUpdate.json.inseridos).toBe(0);
    expect(respUpdate.json.atualizados).toBe(1);

    // Round-trip de exportação
    const respExport = await requestApp(server, {
      method: 'GET',
      urlPath: '/api/cub/exportar-pacote?estado=SC&mes=2&ano=2026&desonerado=false',
    });
    expect(respExport.status).toBe(200);
    const validacao = validarPacoteCub(respExport.json);
    expect(validacao.valido).toBe(true);
    expect(respExport.json.tabelas).toHaveLength(1);
    const r1b = respExport.json.tabelas[0].valores.find((v) => v.codigo === 'R1-B');
    expect(r1b.cubTotal).toBe(2275.25);
  });
});
