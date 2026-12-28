'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Banco SQLite isolado para testes da Etapa 3
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa3-test-'));
const tmpDbPath = path.join(tmpDir, 'test-etapa3.db');

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.CUB_DATA_DIR = path.join(tmpDir, 'dados-cub');
process.env.UPLOAD_TEMP_DIR = path.join(tmpDir, 'uploads-temp');
delete process.env.SERVE_FRONTEND_DIR;

const prisma = require('../lib/prisma');
const app = require('../server');
const bdiRouter = require('../routes/bdi');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body === null ? null : JSON.stringify(body);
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
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // vazio ou não-JSON
          }
          resolve({ status: res.statusCode, raw, json });
        });
      },
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

describe('Etapa 3 — Editor de Orçamento Pro (BDI TCU, Observações, Reordenação, Status)', () => {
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

  test('Fórmula oficial TCU (Acórdão 2622/2013) calcula com e sem CPRB 4,5%', async () => {
    const baseParams = {
      ac: 4.0,
      s: 0.4,
      g: 0.4,
      r: 1.27,
      df: 1.23,
      l: 7.4,
      pis: 0.65,
      cofins: 3.0,
      iss: 3.0,
      cprb: 0,
    };

    const esperadoSemCprb =
      (((1 + (4 + 0.4 + 0.4 + 1.27) / 100) * (1 + 1.23 / 100) * (1 + 7.4 / 100)) /
        (1 - 6.65 / 100) -
        1) *
      100;
    const esperadoComCprb =
      (((1 + (4 + 0.4 + 0.4 + 1.27) / 100) * (1 + 1.23 / 100) * (1 + 7.4 / 100)) /
        (1 - 11.15 / 100) -
        1) *
      100;

    // Teste unitário da função pura
    expect(bdiRouter.calcularBDI(baseParams)).toBeCloseTo(esperadoSemCprb, 4);
    expect(bdiRouter.calcularBDI({ ...baseParams, cprb: 4.5 })).toBeCloseTo(esperadoComCprb, 4);
    expect(() => bdiRouter.calcularBDI({ ...baseParams, iss: 97 })).toThrow();

    // Teste endpoint POST /api/bdi/calcular
    const resSem = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/bdi/calcular',
      body: baseParams,
    });
    expect(resSem.status).toBe(200);
    expect(resSem.json.bdi).toBeCloseTo(esperadoSemCprb, 4);
    expect(resSem.json.detalhamento.tributos).toBeCloseTo(6.65, 4);

    const resCom = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/bdi/calcular',
      body: { ...baseParams, cprb: 4.5 },
    });
    expect(resCom.status).toBe(200);
    expect(resCom.json.bdi).toBeCloseTo(esperadoComCprb, 4);
    expect(resCom.json.detalhamento.tributos).toBeCloseTo(11.15, 4);
    expect(resCom.json.bdi).toBeGreaterThan(resSem.json.bdi);

    // Teste endpoint GET /api/bdi/referencias
    const refs = await requestApp(instancia.server, {
      urlPath: '/api/bdi/referencias',
    });
    expect(refs.status).toBe(200);
    expect(refs.json).toHaveProperty('construcao_edificios');
    expect(refs.json).toHaveProperty('reforma');
    expect(refs.json).toHaveProperty('fornecimento_materiais');
    expect(refs.json).toHaveProperty('goinfra_obras_civis');
    expect(refs.json.goinfra_obras_civis.bdi).toBeCloseTo(22.53, 1);
    expect(refs.json.goinfra_obras_civis.bdiComCprb).toBeCloseTo(28.70, 1);
    expect(refs.json.construcao_edificios.bdi).toBeCloseTo(esperadoSemCprb, 4);
    expect(refs.json.construcao_edificios.bdiComCprb).toBeCloseTo(esperadoComCprb, 4);

    // Rejeição de entrada inválida
    const invalido = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/bdi/calcular',
      body: { ...baseParams, pis: 90, cofins: 15 },
    });
    expect(invalido.status).toBe(400);
  });

  test('BDI detalhado persiste e é limpo automaticamente ao editar BDI manualmente', async () => {
    const orcRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: {
        nome: 'Obra Teste BDI TCU',
        estado: 'GO',
        desonerado: true,
        validadeDias: 45,
        condicoesPagamento: '30% entrada + medições',
        prazoExecucao: '6 meses',
        observacoes: 'Linha 1\nLinha 2',
      },
    });
    expect(orcRes.status).toBe(201);
    const orcId = orcRes.json.id;
    expect(orcRes.json.validadeDias).toBe(45);
    expect(orcRes.json.condicoesPagamento).toBe('30% entrada + medições');
    expect(orcRes.json.prazoExecucao).toBe('6 meses');
    expect(orcRes.json.observacoes).toBe('Linha 1\nLinha 2');

    const detalhesJson = JSON.stringify({
      perfil: 'construcao_edificios',
      ac: 4,
      s: 0.4,
      g: 0.4,
      r: 1.27,
      df: 1.23,
      l: 7.4,
      pis: 0.65,
      cofins: 3,
      iss: 3,
      cprb: 4.5,
      tributos: 11.15,
    });

    // Aplica BDI TCU detalhado
    const putTcu = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/orcamentos/${orcId}`,
      body: { bdiPercentual: 29.79, bdiDetalhesJson: detalhesJson },
    });
    expect(putTcu.status).toBe(200);
    expect(Number(putTcu.json.bdiPercentual)).toBeCloseTo(29.79, 2);
    expect(putTcu.json.bdiDetalhesJson).toBe(detalhesJson);

    // Duplica orçamento e verifica cópia dos novos campos
    const dupRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/duplicar`,
    });
    expect(dupRes.status).toBe(201);
    expect(dupRes.json.bdiDetalhesJson).toBe(detalhesJson);
    expect(dupRes.json.validadeDias).toBe(45);
    expect(dupRes.json.condicoesPagamento).toBe('30% entrada + medições');
    expect(dupRes.json.prazoExecucao).toBe('6 meses');
    expect(dupRes.json.observacoes).toBe('Linha 1\nLinha 2');

    // Edita BDI manualmente sem enviar bdiDetalhesJson -> deve limpar detalhamento
    const putManual = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/orcamentos/${orcId}`,
      body: { bdiPercentual: 18.5 },
    });
    expect(putManual.status).toBe(200);
    expect(Number(putManual.json.bdiPercentual)).toBeCloseTo(18.5, 2);
    expect(putManual.json.bdiDetalhesJson).toBeNull();

    // JSON inválido é rejeitado com HTTP 400
    const putInvalido = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/orcamentos/${orcId}`,
      body: { bdiDetalhesJson: '{nao-eh-json' },
    });
    expect(putInvalido.status).toBe(400);

    await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${dupRes.json.id}` });
    await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${orcId}` });
  });

  test('Reordenação de capítulos (nível 1) e itens (nível 3) + proteção IDOR', async () => {
    const orcA = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: { nome: 'Obra Reordenação A' },
    });
    const orcB = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: { nome: 'Obra Reordenação B' },
    });
    const idA = orcA.json.id;
    const idB = orcB.json.id;

    const cap1 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens`,
      body: { nivel: 1, codigo: '01', descricao: '01 - FUNDAÇÃO' },
    })).json;
    const cap2 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens`,
      body: { nivel: 1, codigo: '02', descricao: '02 - ESTRUTURA' },
    })).json;

    const item1 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens`,
      body: { nivel: 3, parentId: cap1.id, codigo: '96555', descricao: 'Serviço 1', unidade: 'M3', quantidade: 2, precoUnitario: 100 },
    })).json;
    const item2 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens`,
      body: { nivel: 3, parentId: cap1.id, codigo: '94964', descricao: 'Serviço 2', unidade: 'M3', quantidade: 3, precoUnitario: 200 },
    })).json;

    // 1. Inverte ordem dos capítulos -> códigos e prefixos devem renumerar
    const reordCaps = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens/reordenar`,
      body: { itens: [{ id: cap2.id, ordem: 0 }, { id: cap1.id, ordem: 1 }] },
    });
    expect(reordCaps.status).toBe(200);

    // 2. Inverte ordem dos itens -> preserva códigos SINAPI
    const reordItens = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idA}/itens/reordenar`,
      body: { itens: [{ id: item2.id, ordem: 0 }, { id: item1.id, ordem: 1 }] },
    });
    expect(reordItens.status).toBe(200);

    const detalhe = (await requestApp(instancia.server, { urlPath: `/api/orcamentos/${idA}` })).json;
    expect(detalhe.arvore[0].id).toBe(cap2.id);
    expect(detalhe.arvore[0].codigo).toBe('01');
    expect(detalhe.arvore[0].descricao).toBe('01 - ESTRUTURA');
    expect(detalhe.arvore[1].id).toBe(cap1.id);
    expect(detalhe.arvore[1].codigo).toBe('02');
    expect(detalhe.arvore[1].descricao).toBe('02 - FUNDAÇÃO');

    const filhosCap1 = detalhe.arvore[1].filhos[0].filhos;
    expect(filhosCap1[0].id).toBe(item2.id);
    expect(filhosCap1[0].codigo).toBe('94964');
    expect(filhosCap1[1].id).toBe(item1.id);
    expect(filhosCap1[1].codigo).toBe('96555');

    // 3. Bloqueio IDOR: tentar reordenar item de A usando endpoint de B -> 403
    const idor = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${idB}/itens/reordenar`,
      body: { itens: [{ id: item1.id, ordem: 0 }] },
    });
    expect(idor.status).toBe(403);

    await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${idA}` });
    await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${idB}` });
  });

  test('Whitelist dos 5 status, filtro ?status=... e contadoresStatus', async () => {
    const o1 = (await requestApp(instancia.server, { method: 'POST', urlPath: '/api/orcamentos', body: { nome: 'Status Rascunho' } })).json;
    const o2 = (await requestApp(instancia.server, { method: 'POST', urlPath: '/api/orcamentos', body: { nome: 'Status Enviado' } })).json;
    const o3 = (await requestApp(instancia.server, { method: 'POST', urlPath: '/api/orcamentos', body: { nome: 'Status Aprovado' } })).json;
    const o4 = (await requestApp(instancia.server, { method: 'POST', urlPath: '/api/orcamentos', body: { nome: 'Status Em Obra' } })).json;
    const o5 = (await requestApp(instancia.server, { method: 'POST', urlPath: '/api/orcamentos', body: { nome: 'Status Recusado' } })).json;

    expect((await requestApp(instancia.server, { method: 'PUT', urlPath: `/api/orcamentos/${o2.id}`, body: { status: 'ENVIADO' } })).status).toBe(200);
    expect((await requestApp(instancia.server, { method: 'PUT', urlPath: `/api/orcamentos/${o3.id}`, body: { status: 'APROVADO' } })).status).toBe(200);
    expect((await requestApp(instancia.server, { method: 'PUT', urlPath: `/api/orcamentos/${o4.id}`, body: { status: 'EM_OBRA' } })).status).toBe(200);
    expect((await requestApp(instancia.server, { method: 'PUT', urlPath: `/api/orcamentos/${o5.id}`, body: { status: 'RECUSADO' } })).status).toBe(200);

    // Status antigo/inválido rejeitado com 400
    expect((await requestApp(instancia.server, { method: 'PUT', urlPath: `/api/orcamentos/${o1.id}`, body: { status: 'ARQUIVADO' } })).status).toBe(400);
    expect((await requestApp(instancia.server, { urlPath: '/api/orcamentos?status=INVALIDO' })).status).toBe(400);

    const listaFiltrada = await requestApp(instancia.server, { urlPath: '/api/orcamentos?status=EM_OBRA' });
    expect(listaFiltrada.status).toBe(200);
    expect(listaFiltrada.json.data.length).toBe(1);
    expect(listaFiltrada.json.data[0].id).toBe(o4.id);
    expect(listaFiltrada.json.contadoresStatus).toEqual({
      TODOS: 5,
      RASCUNHO: 1,
      ENVIADO: 1,
      APROVADO: 1,
      EM_OBRA: 1,
      RECUSADO: 1,
    });

    for (const o of [o1, o2, o3, o4, o5]) {
      await requestApp(instancia.server, { method: 'DELETE', urlPath: `/api/orcamentos/${o.id}` });
    }
  });
});
