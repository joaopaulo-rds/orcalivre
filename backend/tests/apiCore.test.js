'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Configura banco SQLite temporário e pasta estática fictícia ANTES de carregar o server
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-core-test-'));
const tmpDbPath = path.join(tmpDir, 'test-core.db');
const tmpFrontendDir = path.join(tmpDir, 'frontend-dist');
fs.mkdirSync(tmpFrontendDir, { recursive: true });
fs.writeFileSync(
  path.join(tmpFrontendDir, 'index.html'),
  '<!DOCTYPE html><html><head><title>OrçaLivre SPA</title></head><body><div id="root"></div></body></html>',
  'utf8'
);

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.CUB_DATA_DIR = path.join(tmpDir, 'dados-cub');
process.env.UPLOAD_TEMP_DIR = path.join(tmpDir, 'uploads-temp');
process.env.SERVE_FRONTEND_DIR = tmpFrontendDir;

const prisma = require('../lib/prisma');
const app = require('../server');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload =
      body === null || Buffer.isBuffer(body) || typeof body === 'string'
        ? body
        : JSON.stringify(body);
    const reqHeaders = { ...headers };
    if (payload !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload !== null && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: reqHeaders,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          const raw = buffer.toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // resposta binária ou HTML
          }
          resolve({ status: res.statusCode, headers: res.headers, raw, buffer, json });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

describe('OrçaLivre API Core (SQLite / modo desktop + SPA)', () => {
  let instancia;

  beforeAll(async () => {
    instancia = await app.iniciarServidor({ port: 0, host: '127.0.0.1' });
  }, 30000);

  afterAll(async () => {
    if (instancia?.close) {
      await instancia.close();
    } else {
      await prisma.disconnectPrisma();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('GET /health e GET /api/config retornam status ok e modo desktop', async () => {
    const health = await requestApp(instancia.server, { urlPath: '/health' });
    expect(health.status).toBe(200);
    expect(health.json.status).toBe('ok');

    const cfg = await requestApp(instancia.server, { urlPath: '/api/config' });
    expect(cfg.status).toBe(200);
    expect(cfg.json.appMode).toBe('desktop');
    expect(cfg.json.dbProvider).toBe('sqlite');
    expect(cfg.json.authEnabled).toBe(false);
    expect(cfg.json.backupEnabled).toBe(true);
    expect(cfg.json.empresa).toBeTruthy();
    expect(cfg.json.empresa.id).toBeTruthy();
  });

  test('POST /api/bdi/calcular calcula BDI pela fórmula TCU e valida entradas', async () => {
    const res = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/bdi/calcular',
      body: {
        ac: 3.5,
        s: 0.86,
        r: 0.97,
        g: 0,
        df: 1.23,
        l: 7.4,
      },
    });
    expect(res.status).toBe(200);
    expect(typeof res.json.bdi).toBe('number');
    expect(res.json.bdi).toBeGreaterThan(10);
    expect(res.json.bdi).toBeLessThan(35);

    const invalido = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/bdi/calcular',
      body: { ac: -5, s: 0, r: 0, g: 0, df: 0, l: 0 },
    });
    expect(invalido.status).toBe(400);
  });

  test('Fluxo completo de Clientes, Orçamentos, Duplicação e Base Própria', async () => {
    // 1. Cria cliente
    const clienteRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/clientes',
      body: {
        nome: 'Construtora Horizonte Teste',
        tipoObra: 'CASA',
        email: 'contato@horizonte.local',
      },
    });
    expect(clienteRes.status).toBe(201);
    const clienteId = clienteRes.json.id;

    // 2. Busca multi-palavra e atualização
    const listaRes = await requestApp(instancia.server, {
      urlPath: '/api/clientes?busca=horizonte+teste',
    });
    expect(listaRes.status).toBe(200);
    expect(listaRes.json.data.some((c) => c.id === clienteId)).toBe(true);

    const putCliente = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/clientes/${clienteId}`,
      body: { nome: 'Construtora Horizonte Editada' },
    });
    expect(putCliente.status).toBe(200);
    expect(putCliente.json.nome).toBe('Construtora Horizonte Editada');

    // 3. Cria orçamento
    const orcRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: {
        nome: 'Casa Padrão Teste',
        clienteId,
        tipoObra: 'CASA',
        estado: 'SP',
        desonerado: false,
        bdiPercentual: 20,
        areaM2: 100,
      },
    });
    expect(orcRes.status).toBe(201);
    const orcId = orcRes.json.id;
    expect(orcRes.json.numeroOrcamento).toMatch(/^\d{4}-\d{4}$/);

    // 4. Bloqueio de exclusão de cliente com orçamento vinculado (HTTP 409)
    const delBloq = await requestApp(instancia.server, {
      method: 'DELETE',
      urlPath: `/api/clientes/${clienteId}`,
    });
    expect(delBloq.status).toBe(409);

    // 5. Cria capítulo nível 1 e item nível 3 (auto-cria grupo nível 2)
    const capRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/itens`,
      body: {
        nivel: 1,
        codigo: '01',
        descricao: 'FUNDAÇÃO',
      },
    });
    expect(capRes.status).toBe(201);
    const capId = capRes.json.id;

    const itemRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: '99999',
        descricao: 'Concreto FCK 25 MPa',
        unidade: 'M3',
        quantidade: 10,
        precoUnitario: 500,
      },
    });
    expect(itemRes.status).toBe(201);

    const detalheRes = await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${orcId}`,
    });
    expect(detalheRes.status).toBe(200);
    expect(Number(detalheRes.json.totalSemBdi)).toBeCloseTo(5000, 2);
    expect(Number(detalheRes.json.totalComBdi)).toBeCloseTo(6000, 2);
    expect(detalheRes.json.arvore.length).toBe(1);
    expect(detalheRes.json.arvore[0].filhos.length).toBe(1); // grupo nível 2
    expect(detalheRes.json.arvore[0].filhos[0].filhos.length).toBe(1); // item nível 3

    // 6. Duplicação de orçamento preservando hierarquia com novo número sequencial
    const dupRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/duplicar`,
    });
    expect(dupRes.status).toBe(201);
    const dupId = dupRes.json.id;
    expect(dupId).not.toBe(orcId);
    expect(dupRes.json.numeroOrcamento).not.toBe(orcRes.json.numeroOrcamento);
    expect(Number(dupRes.json.totalComBdi)).toBeCloseTo(6000, 2);

    // 7. Base Própria (código BP-XXXX)
    const bpRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/base-propria',
      body: {
        descricao: 'Alvenaria bloco estrutural própria',
        unidade: 'M2',
        precoUnitario: 50,
        insumos: [
          {
            codigo: 'INS-01',
            descricao: 'Bloco estrutural',
            unidade: 'UN',
            coeficiente: 12.5,
            precoUnitario: 4,
            tipo: 'MATERIAL',
          },
        ],
      },
    });
    expect(bpRes.status).toBe(201);
    expect(bpRes.json.codigo).toMatch(/^BP-\d{4}$/);
    expect(Number(bpRes.json.precoUnitario)).toBeCloseTo(50, 2);
    expect(bpRes.json.insumos.length).toBe(1);

    const bpDel = await requestApp(instancia.server, {
      method: 'DELETE',
      urlPath: `/api/base-propria/${bpRes.json.id}`,
    });
    expect(bpDel.status).toBe(200);

    // 8. Limpa orçamentos e exclui cliente
    expect([200, 204]).toContain((await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${dupId}` })).status);
    expect([200, 204]).toContain((await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${orcId}` })).status);
    expect([200, 204]).toContain((await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/clientes/${clienteId}` })).status);
  });

  test('Backup local retorna info e snapshot SQLite válido', async () => {
    const info = await requestApp(instancia.server, { urlPath: '/api/backup/info' });
    expect(info.status).toBe(200);
    expect(info.json.tamanhoBytes).toBeGreaterThan(0);
    expect(info.json.contagens).toHaveProperty('orcamentos');
    expect(info.json.contagens).toHaveProperty('clientes');

    const dump = await requestApp(instancia.server, { urlPath: '/api/backup/exportar' });
    expect(dump.status).toBe(200);
    const magic = dump.buffer.subarray(0, 16).toString('utf8');
    expect(magic).toBe('SQLite format 3\0');
  });

  test('GET /api/sinapi/versao/ativa e /api/insumos/versao/ativa retornam 200 sem erro quando vazio', async () => {
    const sinapiVersao = await requestApp(instancia.server, { urlPath: '/api/sinapi/versao/ativa' });
    expect(sinapiVersao.status).toBe(200);
    expect(sinapiVersao.json).toEqual({ ativa: null });

    const insumosVersao = await requestApp(instancia.server, { urlPath: '/api/insumos/versao/ativa' });
    expect(insumosVersao.status).toBe(200);
    expect(insumosVersao.json).toEqual({ ativa: null });
  });

  test('GET/PUT /api/auth/me gerencia perfil profissional, logoBase64 e validações', async () => {
    const png1x1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // 1. Atualiza perfil completo
    const putOk = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        documento: '12.345.678/0001-90',
        conselhoTipo: 'CREA',
        conselhoNumero: 'GO 12345/D',
        responsavelTecnico: 'João Silva',
        telefone: '(62) 99999-9999',
        emailComercial: 'contato@silvaengenharia.com.br',
        cidadeUf: 'Goiânia - GO',
        endereco: 'Av. Brasil, 1000',
        logoBase64: png1x1,
      },
    });
    expect(putOk.status).toBe(200);
    expect(putOk.json.empresa.nome).toBe('Silva Engenharia Ltda');
    expect(putOk.json.empresa.tipoDocumento).toBe('CNPJ');
    expect(putOk.json.empresa.conselhoTipo).toBe('CREA');
    expect(putOk.json.empresa.logoBase64).toBe(png1x1);

    // 2. GET /api/auth/me devolve todos os campos persistidos
    const getRes = await requestApp(instancia.server, { urlPath: '/api/auth/me' });
    expect(getRes.status).toBe(200);
    expect(getRes.json.documento).toBe('12.345.678/0001-90');
    expect(getRes.json.conselhoNumero).toBe('GO 12345/D');
    expect(getRes.json.emailComercial).toBe('contato@silvaengenharia.com.br');
    expect(getRes.json.logoBase64).toBe(png1x1);

    // 3. Sanitiza email interno local@orcalivre.app para null
    const putEmailInterno = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        emailComercial: 'local@orcalivre.app',
      },
    });
    expect(putEmailInterno.status).toBe(200);
    expect(putEmailInterno.json.empresa.emailComercial).toBeNull();

    // 4. Rejeita logo SVG inválida
    const putSvg = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        logoBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      },
    });
    expect(putSvg.status).toBe(400);

    // 5. Rejeita conselho inválido
    const putConselho = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        conselhoTipo: 'OAB',
      },
    });
    expect(putConselho.status).toBe(400);

    // 6. Rejeita logo > 600 KB
    const grandeBase64 = 'data:image/png;base64,' + 'A'.repeat(900 * 1024);
    const putGrande = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        logoBase64: grandeBase64,
      },
    });
    expect(putGrande.status).toBe(400);

    // 7. Remove logo com null
    const putClear = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: '/api/auth/me',
      body: {
        nome: 'Silva Engenharia Ltda',
        logoBase64: null,
      },
    });
    expect(putClear.status).toBe(200);
    expect(putClear.json.empresa.logoBase64).toBeNull();
  });

  test('SPA estático serve index.html em rotas de tela e mantém 404 JSON em /api/*', async () => {
    const spa = await requestApp(instancia.server, { urlPath: '/orcamentos' });
    expect(spa.status).toBe(200);
    expect(spa.raw).toContain('OrçaLivre SPA');

    const api404 = await requestApp(instancia.server, { urlPath: '/api/rota-que-nao-existe' });
    expect(api404.status).toBe(404);
    expect(api404.json).toHaveProperty('error');
  });
});
