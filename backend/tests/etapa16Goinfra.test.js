'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const http = require('http');
const XLSX = require('xlsx');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa16-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.GOINFRA_SKIP_MIN_VOLUME = '1';

const prisma = require('../lib/prisma');
const app = require('../server');
const { GOINFRA_FORMAT } = require('../lib/pacoteSchema');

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
          const buf = Buffer.concat(chunks);
          const raw = buf.toString('utf8');
          let json = null;
          try { json = JSON.parse(raw); } catch { /* não JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, raw, buf, json });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function criarMultipartBuffer(parts) {
  const boundary = `----OrcaLivreGoinfra${Date.now()}`;
  const buffers = [];
  for (const p of parts) {
    buffers.push(
      Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${p.fieldName}"; filename="${p.filename}"\r\n` +
        `Content-Type: ${p.contentType}\r\n\r\n`,
        'utf8'
      )
    );
    buffers.push(p.buffer);
    buffers.push(Buffer.from('\r\n', 'utf8'));
  }
  buffers.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(buffers),
  };
}

function criarPacoteGoinfraExemplo(mes, ano, fator = 1) {
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    format: GOINFRA_FORMAT,
    schemaVersion: 1,
    referencia: {
      mes,
      ano,
      tabelaSemDeson: 'T349',
      tabelaComDeson: 'T348',
      uf: 'GO',
    },
    insumos: [
      {
        codigo: '0110',
        descricao: 'AREIA MÉDIA LAVADA',
        unidade: 'm3',
        tipo: 'MATERIAL',
        grupo: '01 - MATERIAL BÁSICO',
        salarioBase: null,
        encargosNaoDeson: null,
        encargosDeson: null,
        precoNaoDesonerado: r2(150 * fator),
        precoDesonerado: r2(150 * fator),
      },
      {
        codigo: '0004',
        descricao: 'PEDREIRO',
        unidade: 'h',
        tipo: 'MAO_DE_OBRA',
        grupo: 'MÃO DE OBRA',
        salarioBase: 12.26,
        encargosNaoDeson: 151.38,
        encargosDeson: 136.38,
        precoNaoDesonerado: r2(30.81 * fator),
        precoDesonerado: r2(28.98 * fator),
      },
    ],
    composicoes: [
      {
        codigo: '020135',
        descricao: 'DEMOLIÇÃO MANUAL DE ESTRUTURA METÁLICA',
        unidade: 'm2',
        grupo: 'SERVIÇOS PRELIMINARES',
        materialNaoDeson: r2(10 * fator),
        maoObraNaoDeson: r2(30.81 * fator),
        precoNaoDesonerado: r2(40.81 * fator),
        materialDeson: r2(10 * fator),
        maoObraDeson: r2(28.98 * fator),
        precoDesonerado: r2(38.98 * fator),
        itens: [
          {
            itemTipo: 'MAO_DE_OBRA',
            itemCodigo: '0004',
            itemDescricao: 'PEDREIRO',
            unidade: 'h',
            coeficiente: 1.0,
            salarioBase: 12.26,
            encargosNaoDeson: 151.38,
            encargosDeson: 136.38,
            precoUnitarioNaoDeson: r2(30.81 * fator),
            precoUnitarioDeson: r2(28.98 * fator),
            ordem: 0,
          },
          {
            itemTipo: 'MATERIAL',
            itemCodigo: '0110',
            itemDescricao: 'AREIA MÉDIA LAVADA',
            unidade: 'm3',
            coeficiente: 0.06667,
            salarioBase: null,
            encargosNaoDeson: null,
            encargosDeson: null,
            precoUnitarioNaoDeson: r2(150 * fator),
            precoUnitarioDeson: r2(150 * fator),
            ordem: 1,
          },
        ],
      },
      {
        codigo: '090100',
        descricao: 'ALVENARIA DE VEDAÇÃO BLOCO CERÂMICO',
        unidade: 'm2',
        grupo: 'ALVENARIAS E DIVISÓRIAS',
        materialNaoDeson: r2(50 * fator),
        maoObraNaoDeson: r2(20 * fator),
        precoNaoDesonerado: r2(70 * fator),
        materialDeson: r2(50 * fator),
        maoObraDeson: r2(18 * fator),
        precoDesonerado: r2(68 * fator),
        itens: [],
      },
    ],
  };
}

function criarXlsBuffer(rows) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Relatório');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xls' });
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

describe('Etapa 16 — Base Oficial GOINFRA (Backend API + Isolamento SINAPI)', () => {
  test('GET /api/goinfra/versao/ativa retorna 200 { ativa: null } quando vazia', async () => {
    const resp = await requestApp(server, { urlPath: '/api/goinfra/versao/ativa' });
    expect(resp.status).toBe(200);
    expect(resp.json).toEqual({ ativa: null });
  });

  test('mantém isolamento total das tabelas SINAPI durante importação GOINFRA', async () => {
    // Semeia 1 insumo e 1 composição SINAPI antes de importar GOINFRA
    await prisma.insumo.create({
      data: { codigo: '0110', descricao: 'INSUMO SINAPI PRESERVADO', unidade: 'UN', fonte: 'SINAPI', ativo: true },
    });
    await prisma.composicao.create({
      data: { codigoSinapi: '020135', descricao: 'COMP SINAPI PRESERVADA', unidade: 'UN', mesReferencia: 1, anoReferencia: 2026, ativo: true },
    });

    const pkgGz = zlib.gzipSync(Buffer.from(JSON.stringify(criarPacoteGoinfraExemplo(8, 2026, 1)), 'utf8'));
    const mp = criarMultipartBuffer([
      { fieldName: 'arquivo', filename: 'orcalivre-goinfra-2026-08.json.gz', contentType: 'application/gzip', buffer: pkgGz },
    ]);
    const respImp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/goinfra/importar-pacote',
      headers: { 'Content-Type': mp.contentType, 'Content-Length': mp.body.length },
      body: mp.body,
    });
    expect(respImp.status).toBe(200);
    expect(respImp.json.totalInsumos).toBe(2);
    expect(respImp.json.totalComposicoes).toBe(2);
    expect(respImp.json.totalAnalitico).toBe(2);

    // Verifica que SINAPI continua intacto
    const insSinapi = await prisma.insumo.findUnique({ where: { codigo: '0110' } });
    expect(insSinapi.descricao).toBe('INSUMO SINAPI PRESERVADO');
    const compSinapi = await prisma.composicao.findFirst({ where: { codigoSinapi: '020135' } });
    expect(compSinapi.descricao).toBe('COMP SINAPI PRESERVADA');
  });

  test('consultas: busca multi-palavra sem acentos, naoContem, grupo, tipo, detalhe e stats', async () => {
    const respBusca = await requestApp(server, {
      urlPath: '/api/goinfra/composicoes?busca=alvenaria+vedacao&desonerado=true',
    });
    expect(respBusca.status).toBe(200);
    expect(respBusca.json.data).toHaveLength(1);
    expect(respBusca.json.data[0].codigo).toBe('090100');
    expect(respBusca.json.data[0].precoUnitario).toBe(68);

    const respNao = await requestApp(server, {
      urlPath: '/api/goinfra/composicoes?naoContem=demolicao',
    });
    expect(respNao.status).toBe(200);
    expect(respNao.json.data.map((c) => c.codigo)).toEqual(['090100']);

    const respGrupo = await requestApp(server, {
      urlPath: `/api/goinfra/composicoes?grupo=${encodeURIComponent('SERVIÇOS PRELIMINARES')}`,
    });
    expect(respGrupo.status).toBe(200);
    expect(respGrupo.json.data.map((c) => c.codigo)).toEqual(['020135']);

    const respDet = await requestApp(server, {
      urlPath: '/api/goinfra/composicoes/020135?desonerado=false',
    });
    expect(respDet.status).toBe(200);
    expect(respDet.json.precoTotal).toBe(40.81);
    expect(respDet.json.itensMaoDeObra).toHaveLength(1);
    expect(respDet.json.itensMaoDeObra[0].itemCodigo).toBe('0004');
    expect(respDet.json.itensMateriais).toHaveLength(1);
    expect(respDet.json.itensMateriais[0].itemCodigo).toBe('0110');

    const respIns = await requestApp(server, {
      urlPath: '/api/goinfra/insumos?tipo=MAO_DE_OBRA&desonerado=true',
    });
    expect(respIns.status).toBe(200);
    expect(respIns.json.data).toHaveLength(1);
    expect(respIns.json.data[0].precoUnitario).toBe(28.98);

    const respGrupos = await requestApp(server, { urlPath: '/api/goinfra/grupos' });
    expect(respGrupos.status).toBe(200);
    expect(respGrupos.json.composicoes).toContain('SERVIÇOS PRELIMINARES');
    expect(respGrupos.json.insumos).toContain('01 - MATERIAL BÁSICO');

    const respStats = await requestApp(server, { urlPath: '/api/goinfra/stats' });
    expect(respStats.status).toBe(200);
    expect(respStats.json.totalComposicoes).toBe(2);
    expect(respStats.json.totalInsumos).toBe(2);
    expect(respStats.json.totalMateriais).toBe(1);
    expect(respStats.json.totalMaoDeObra).toBe(1);
  });

  test('Trava 5 (Banco) bloqueia salto mediano > 30% em nova competência (HTTP 422)', async () => {
    const pkgSalto = Buffer.from(JSON.stringify(criarPacoteGoinfraExemplo(9, 2026, 2.0)), 'utf8');
    const resp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/goinfra/importar-pacote',
      headers: { 'Content-Type': 'application/json', 'Content-Length': pkgSalto.length },
      body: pkgSalto,
    });
    expect(resp.status).toBe(422);
    expect(resp.json.error).toMatch(/Salto anômalo/i);
  });

  test('ativar versão, exportar pacote .json.gz (round-trip) e backup/info com contagens GOINFRA', async () => {
    const pkgSet = Buffer.from(JSON.stringify(criarPacoteGoinfraExemplo(9, 2026, 1.05)), 'utf8');
    const respSet = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/goinfra/importar-pacote',
      headers: { 'Content-Type': 'application/json', 'Content-Length': pkgSet.length },
      body: pkgSet,
    });
    expect(respSet.status).toBe(200);

    const versoes = await requestApp(server, { urlPath: '/api/goinfra/versoes' });
    expect(versoes.status).toBe(200);
    const vAgo = versoes.json.find((v) => v.mesReferencia === 8 && v.anoReferencia === 2026);
    expect(vAgo).toBeTruthy();

    const respAtivar = await requestApp(server, {
      method: 'PUT',
      urlPath: `/api/goinfra/versoes/${vAgo.id}/ativar`,
    });
    expect(respAtivar.status).toBe(200);

    const respExp = await requestApp(server, {
      urlPath: `/api/goinfra/versoes/${vAgo.id}/exportar-pacote`,
    });
    expect(respExp.status).toBe(200);
    expect(respExp.headers['content-disposition']).toContain('orcalivre-goinfra-2026-08.json.gz');
    const parsedExp = JSON.parse(zlib.gunzipSync(respExp.buf).toString('utf8'));
    expect(parsedExp.format).toBe(GOINFRA_FORMAT);
    expect(parsedExp.composicoes).toHaveLength(2);

    const respBackup = await requestApp(server, { urlPath: '/api/backup/info' });
    expect(respBackup.status).toBe(200);
    expect(respBackup.json.contagens.composicoesGoinfra).toBe(4); // 2 de 08/2026 + 2 de 09/2026
    expect(respBackup.json.contagens.insumosGoinfra).toBe(4);
  });

  test('POST /api/goinfra/inspecionar-xls detecta metadados de arquivos .xls e POST /api/goinfra/importar-xls importa via SSE', async () => {
    const xlsSin = criarXlsBuffer([
      ['GOINFRA - Agência Goiana de Infraestrutura e Transportes'],
      [],
      ['Custo Referencial de Serviços'],
      [],
      ['Tabela de Preços:', 'TABELA DE CUSTOS DE OBRAS CIVIS - T349 - OUTUBRO/2026 - SEM DESONERAÇÃO', 'Data Base: 01/10/2026'],
      [],
      ['Código Auxiliar', 'Serviço', 'Unidade', 'Material', 'Mão-de-obra', 'Total'],
      ['164', 'SERVIÇOS PRELIMINARES', null, null, null, null],
      ['020135', 'DEMOLIÇÃO MANUAL DE ESTRUTURA METÁLICA', 'm2', 10.5, 31.2, 41.7],
    ]);

    const mpInsp = criarMultipartBuffer([
      { fieldName: 'arquivos', filename: 'Custo.xls', contentType: 'application/vnd.ms-excel', buffer: xlsSin },
    ]);
    const respInsp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/goinfra/inspecionar-xls',
      headers: { 'Content-Type': mpInsp.contentType, 'Content-Length': mpInsp.body.length },
      body: mpInsp.body,
    });
    expect(respInsp.status).toBe(200);
    expect(respInsp.json.prontoParaImportar).toBe(true);
    expect(respInsp.json.referencia).toEqual({ mes: 10, ano: 2026 });
    expect(respInsp.json.semDeson.tabelaCodigo).toBe('T349');
    expect(respInsp.json.semDeson.sintetico).toBe(true);

    const mpImp = criarMultipartBuffer([
      { fieldName: 'arquivos', filename: 'Custo.xls', contentType: 'application/vnd.ms-excel', buffer: xlsSin },
    ]);
    const respImp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/goinfra/importar-xls',
      headers: { 'Content-Type': mpImp.contentType, 'Content-Length': mpImp.body.length },
      body: mpImp.body,
    });
    expect(respImp.status).toBe(200);
    expect(respImp.raw).toContain('event: concluido');
    expect(respImp.raw).toContain('"mes":10');
  });
});
