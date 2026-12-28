'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Banco SQLite isolado para testes da Etapa 8 (Boletim de Medição)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa8-test-'));
const tmpDbPath = path.join(tmpDir, 'test-etapa8.db');

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.CUB_DATA_DIR = path.join(tmpDir, 'dados-cub');
process.env.UPLOAD_TEMP_DIR = path.join(tmpDir, 'uploads-temp');
delete process.env.SERVE_FRONTEND_DIR;

const prisma = require('../lib/prisma');
const { aplicarMigracoesSqlite, MIGRACOES_TABELAS_SQLITE } = require('../lib/sqliteMigrator');
const { PrismaClient } = require(
  path.resolve(__dirname, '..', 'node_modules', '.prisma', 'client-sqlite')
);
const app = require('../server');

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
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

describe('Etapa 8 — Módulo Boletim de Medição de Obra (v1.2.0)', () => {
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

  test('Auto-migração SQLite cria tabelas medicoes e medicao_itens em banco legado e é idempotente', async () => {
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-legacy-v110-'));
    const legacyDb = path.join(legacyDir, 'v110.db');
    const legacyClient = new PrismaClient({
      datasources: { db: { url: `file:${legacyDb.replace(/\\/g, '/')}` } },
    });

    try {
      await legacyClient.$executeRawUnsafe(`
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
      await legacyClient.$executeRawUnsafe(`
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
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "empresaId" TEXT
        );
      `);
      await legacyClient.$executeRawUnsafe(`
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
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "confiancaMatch" TEXT,
          "scoreMatch" DECIMAL,
          "pareadoAuto" BOOLEAN NOT NULL DEFAULT false,
          "origemWizard" BOOLEAN NOT NULL DEFAULT false
        );
      `);

      const r1 = await aplicarMigracoesSqlite(legacyClient);
      expect(r1.adicionadas).toEqual(
        expect.arrayContaining([
          'orcamentos.mesReferenceGoinfra',
          'orcamentos.anoReferenceGoinfra',
          'orcamento_itens.baseOrigem',
        ])
      );
      expect(r1.tabelasCriadas).toEqual(
        expect.arrayContaining(MIGRACOES_TABELAS_SQLITE.map((t) => t.nome))
      );

      // Idempotência na 2ª execução
      const r2 = await aplicarMigracoesSqlite(legacyClient);
      expect(r2.adicionadas).toHaveLength(0);
      expect(r2.tabelasCriadas).toHaveLength(0);
    } finally {
      await legacyClient.$disconnect();
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
  });

  test('Ciclo completo: criar, bloquear dupla aberta, IDOR, aditivo, fechar+cronograma, acumular e excluir', async () => {
    // 1. Cria orçamento principal com BDI 20%
    const orcRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: {
        nome: 'Obra Residencial Medições',
        tipoObra: 'CASA',
        estado: 'GO',
        desonerado: false,
        bdiPercentual: 20,
      },
    });
    expect(orcRes.status).toBe(201);
    const orcId = orcRes.json.id;

    // Cria capítulo e 2 itens nível 3
    const capRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/itens`,
      body: { nivel: 1, descricao: 'FUNDAÇÃO' },
    });
    expect(capRes.status).toBe(201);
    const capId = capRes.json.id;

    const item1Res = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: '93358',
        descricao: 'Escavação manual de vala',
        unidade: 'm3',
        quantidade: 100,
        precoUnitario: 10, // Sem BDI = 1000, com BDI 20% = 1200
      },
    });
    expect(item1Res.status).toBe(201);
    const item1Id = item1Res.json.id;

    const item2Res = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: '94965',
        descricao: 'Concreto magro',
        unidade: 'm3',
        quantidade: 50,
        precoUnitario: 20, // Sem BDI = 1000, com BDI 20% = 1200
      },
    });
    expect(item2Res.status).toBe(201);
    const item2Id = item2Res.json.id;

    // Cria um segundo orçamento para validar proteção IDOR
    const orcOutroRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: { nome: 'Outro Orçamento', tipoObra: 'CASA', estado: 'GO' },
    });
    expect(orcOutroRes.status).toBe(201);
    const itemOutroRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOutroRes.json.id}/itens`,
      body: { nivel: 1, descricao: 'CAP OUTRO' },
    });
    const itemOutroN3 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOutroRes.json.id}/itens`,
      body: {
        nivel: 3,
        parentId: itemOutroRes.json.id,
        descricao: 'Item estranho',
        unidade: 'un',
        quantidade: 10,
        precoUnitario: 5,
      },
    });
    const itemOutroId = itemOutroN3.json.id;

    // Cria cronograma vinculado ao orçamento principal (1 capítulo + 2 tarefas)
    const cronoCap = await prisma.cronogramaTarefa.create({
      data: {
        orcamentoId: orcId,
        nivel: 1,
        ordem: 0,
        nome: 'FUNDAÇÃO',
        duracaoDias: 10,
        percentConcluido: 0,
      },
    });
    const cronoT1 = await prisma.cronogramaTarefa.create({
      data: {
        orcamentoId: orcId,
        nivel: 2,
        parentId: cronoCap.id,
        ordem: 0,
        nome: 'Escavação manual de vala',
        codigoSinapi: '93358',
        duracaoDias: 4,
        percentConcluido: 0,
      },
    });
    const cronoT2 = await prisma.cronogramaTarefa.create({
      data: {
        orcamentoId: orcId,
        nivel: 2,
        parentId: cronoCap.id,
        ordem: 1,
        nome: 'Concreto magro',
        codigoSinapi: '94965',
        duracaoDias: 6,
        percentConcluido: 0,
      },
    });

    // 2. Cria 1ª medição (ABERTA)
    const m1Res = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/medicoes',
      body: {
        orcamentoId: orcId,
        descricao: '1ª Medição — Início Fundação',
        dataInicio: '2026-12-01',
        dataFim: '2026-12-15',
      },
    });
    expect(m1Res.status).toBe(201);
    expect(m1Res.json.numero).toBe(1);
    expect(m1Res.json.status).toBe('ABERTA');
    const m1Id = m1Res.json.id;

    // 3. Bloqueia criar 2ª medição enquanto a 1ª está aberta (HTTP 409)
    const mDupRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/medicoes',
      body: {
        orcamentoId: orcId,
        dataInicio: '2026-12-16',
        dataFim: '2026-12-30',
      },
    });
    expect(mDupRes.status).toBe(409);

    // 4. Proteção contra IDOR: item de outro orçamento ou item nível 1 -> 400
    const idorOutro = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m1Id}/itens`,
      body: { itens: [{ orcamentoItemId: itemOutroId, quantidadeMedida: 5 }] },
    });
    expect(idorOutro.status).toBe(400);

    const idorNivel1 = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m1Id}/itens`,
      body: { itens: [{ orcamentoItemId: capId, quantidadeMedida: 1 }] },
    });
    expect(idorNivel1.status).toBe(400);

    // 5. Bloqueia excesso acima de 100% sem permitirAditivo
    const excedeRes = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m1Id}/itens`,
      body: { itens: [{ orcamentoItemId: item1Id, quantidadeMedida: 110 }] },
    });
    expect(excedeRes.status).toBe(400);
    expect(excedeRes.json.code).toBe('EXCEDE_ORCADO');

    // 6. Lança itens: item1 por quantidade (40 de 100 = 40% = 480 c/ BDI) e item2 por percentual (50% = 25 de 50 = 600 c/ BDI)
    const salvarM1 = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m1Id}/itens`,
      body: {
        itens: [
          { orcamentoItemId: item1Id, quantidadeMedida: 40 },
          { orcamentoItemId: item2Id, percentualMedido: 50 },
        ],
      },
    });
    expect(salvarM1.status).toBe(200);
    expect(salvarM1.json.resumo.valorTotalOrcado).toBeCloseTo(2400, 2);
    expect(salvarM1.json.resumo.medidoAtualSemBdi).toBeCloseTo(900, 2);
    expect(salvarM1.json.resumo.medidoAtualValor).toBeCloseTo(1080, 2);
    expect(salvarM1.json.resumo.saldoValor).toBeCloseTo(1320, 2);
    expect(salvarM1.json.resumo.medidoAtualPct).toBeCloseTo(45, 2);

    // 7. Fecha a 1ª medição sincronizando cronograma
    const fecharM1 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/medicoes/${m1Id}/fechar`,
      body: { sincronizarCronograma: true },
    });
    expect(fecharM1.status).toBe(200);
    expect(fecharM1.json.medicao.status).toBe('FECHADA');
    expect(fecharM1.json.cronogramaSincronizado.tarefasAtualizadas).toBe(2);
    expect(fecharM1.json.cronogramaSincronizado.capitulosAtualizados).toBe(1);

    // Verifica % no cronograma: T1=40% (peso 4), T2=50% (peso 6) -> Cap = (4*40 + 6*50)/10 = 46%
    const [t1Db, t2Db, capDb] = await Promise.all([
      prisma.cronogramaTarefa.findUnique({ where: { id: cronoT1.id } }),
      prisma.cronogramaTarefa.findUnique({ where: { id: cronoT2.id } }),
      prisma.cronogramaTarefa.findUnique({ where: { id: cronoCap.id } }),
    ]);
    expect(t1Db.percentConcluido).toBeCloseTo(40, 2);
    expect(t2Db.percentConcluido).toBeCloseTo(50, 2);
    expect(capDb.percentConcluido).toBeCloseTo(46, 2);

    // Bloqueia edição e exclusão de medição fechada
    const editFechada = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m1Id}/itens`,
      body: { itens: [{ orcamentoItemId: item1Id, quantidadeMedida: 50 }] },
    });
    expect(editFechada.status).toBe(400);

    const delFechada = await requestApp(instancia.server, {
      method: 'DELETE',
      urlPath: `/api/medicoes/${m1Id}`,
    });
    expect(delFechada.status).toBe(400);

    // 8. Cria 2ª medição e valida herança de acumuladoAnterior + permitirAditivo
    const m2Res = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/medicoes',
      body: {
        orcamentoId: orcId,
        dataInicio: '2026-12-16',
        dataFim: '2026-12-31',
      },
    });
    expect(m2Res.status).toBe(201);
    expect(m2Res.json.numero).toBe(2);
    const m2Id = m2Res.json.id;

    // Permite aditivo (+10 unidades além dos 100 em item1)
    const salvarM2 = await requestApp(instancia.server, {
      method: 'PUT',
      urlPath: `/api/medicoes/${m2Id}/itens`,
      body: {
        permitirAditivo: true,
        itens: [{ orcamentoItemId: item1Id, quantidadeMedida: 70 }], // 40 ant + 70 atual = 110 (110%)
      },
    });
    expect(salvarM2.status).toBe(200);
    expect(salvarM2.json.possuiAditivo).toBe(true);
    expect(salvarM2.json.resumo.acumuladoAnteriorValor).toBeCloseTo(1080, 2);
    const item1NaM2 = salvarM2.json.capitulos[0].itens.find((i) => i.orcamentoItemId === item1Id);
    expect(item1NaM2.acumuladoAnteriorQtd).toBeCloseTo(40, 4);
    expect(item1NaM2.acumuladoTotalPct).toBeCloseTo(110, 2);
    expect(item1NaM2.excedeOrcado).toBe(true);

    // 9. Listagem do orçamento reflete acumulado corretamente
    const listaRes = await requestApp(instancia.server, {
      urlPath: `/api/medicoes/orcamento/${orcId}`,
    });
    expect(listaRes.status).toBe(200);
    expect(listaRes.json.medicoes).toHaveLength(2);
    expect(listaRes.json.resumo.temMedicaoAberta).toBe(true);
    expect(listaRes.json.resumo.totalMedidoFechado).toBeCloseTo(1080, 2);
    expect(listaRes.json.resumo.proximoNumero).toBe(3);

    // 10. Exclui a 2ª medição aberta com sucesso
    const delM2 = await requestApp(instancia.server, {
      method: 'DELETE',
      urlPath: `/api/medicoes/${m2Id}`,
    });
    expect(delM2.status).toBe(200);
    expect(delM2.json.ok).toBe(true);

    const listaPosDel = await requestApp(instancia.server, {
      urlPath: `/api/medicoes/orcamento/${orcId}`,
    });
    expect(listaPosDel.json.medicoes).toHaveLength(1);
    expect(listaPosDel.json.resumo.temMedicaoAberta).toBe(false);
    expect(listaPosDel.json.resumo.proximoNumero).toBe(2);
  });
});
