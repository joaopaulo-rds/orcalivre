'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa17-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;

const prisma = require('../lib/prisma');
const app = require('../server');

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, { method = 'GET', urlPath, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = payload
      ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
      : {};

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
          try { json = JSON.parse(raw); } catch { /* não JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

let server;
let empresaId;
let orcamentoId;
let capId;
let itemSinapiId;
let itemGoinfraId;
let itemPropriaId;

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
  // Garante criação da empresa local via middleware desktop
  await requestApp(server, { urlPath: '/api/auth/me' });
  const empresa = await prisma.empresa.findFirstOrThrow();
  empresaId = empresa.id;

  // ── Semeia SINAPI: 2 versões (07/2026 inativa, 08/2026 ativa) ──────────────
  // Colisão deliberada de códigos: composição '020135' e insumo '1334' existem nas duas bases!
  await prisma.sinapiAtualizacao.create({
    data: {
      estado: 'BR',
      dataReferencia: new Date('2026-07-01T00:00:00.000Z'),
      mesReferencia: 7,
      anoReferencia: 2026,
      ativa: false,
      status: 'SUCESSO',
    },
  });
  await prisma.sinapiAtualizacao.create({
    data: {
      estado: 'BR',
      dataReferencia: new Date('2026-08-01T00:00:00.000Z'),
      mesReferencia: 8,
      anoReferencia: 2026,
      ativa: true,
      status: 'SUCESSO',
    },
  });

  const insSinMat = await prisma.insumo.create({
    data: { codigo: '1334', descricao: 'CIMENTO SINAPI 50KG', unidade: 'SC', fonte: 'SINAPI', ativo: true },
  });
  await prisma.insumoPreco.create({
    data: { insumoId: insSinMat.id, uf: 'GO', desonerado: false, precoUnitario: 35.0 },
  });

  const insSinMo = await prisma.insumo.create({
    data: { codigo: '9991', descricao: 'PEDREIRO SINAPI HORISTA', unidade: 'H', fonte: 'SINAPI', ativo: true },
  });
  await prisma.insumoPreco.create({
    data: { insumoId: insSinMo.id, uf: 'GO', desonerado: false, precoUnitario: 25.0 },
  });

  // Composição SINAPI '020135' ativa (08/2026): 1 SC cimento (35) + 2 H pedreiro (50) = 85.00
  const compSinapi = await prisma.composicao.create({
    data: {
      codigoSinapi: '020135',
      descricao: 'SERVICO SINAPI COLISAO 020135',
      unidade: 'M2',
      mesReferencia: 8,
      anoReferencia: 2026,
      ativo: true,
    },
  });
  await prisma.composicaoPreco.create({
    data: { composicaoId: compSinapi.id, uf: 'GO', desonerado: false, precoUnitario: 120.0 },
  });
  await prisma.composicaoInsumo.createMany({
    data: [
      {
        composicaoId: compSinapi.id,
        itemTipo: 'INSUMO',
        itemCodigo: '1334',
        itemDescricao: 'CIMENTO SINAPI 50KG',
        unidade: 'SC',
        coeficiente: 1.0,
      },
      {
        composicaoId: compSinapi.id,
        itemTipo: 'INSUMO',
        itemCodigo: '9991',
        itemDescricao: 'PEDREIRO SINAPI HORISTA',
        unidade: 'H',
        coeficiente: 2.0,
      },
    ],
  });

  // ── Semeia GOINFRA: 2 versões (07/2026 inativa, 08/2026 ativa) ─────────────
  await prisma.goinfraAtualizacao.create({
    data: {
      mesReferencia: 7,
      anoReferencia: 2026,
      tabelaSemDeson: 'T347',
      tabelaComDeson: 'T346',
      dataBase: new Date('2026-07-01T00:00:00.000Z'),
      totalInsumos: 2,
      totalComposicoes: 1,
      ativa: false,
      status: 'SUCESSO',
    },
  });
  await prisma.goinfraAtualizacao.create({
    data: {
      mesReferencia: 8,
      anoReferencia: 2026,
      tabelaSemDeson: 'T349',
      tabelaComDeson: 'T348',
      dataBase: new Date('2026-08-01T00:00:00.000Z'),
      totalInsumos: 2,
      totalComposicoes: 1,
      ativa: true,
      status: 'SUCESSO',
    },
  });

  await prisma.goinfraInsumo.createMany({
    data: [
      {
        codigo: '1334',
        descricao: 'AREIA GOINFRA LAVADA',
        unidade: 'm3',
        tipo: 'MATERIAL',
        grupo: '01 - MATERIAL BÁSICO',
        precoNaoDesonerado: 90.0,
        precoDesonerado: 90.0,
        mesReferencia: 8,
        anoReferencia: 2026,
        ativo: true,
      },
      {
        codigo: '0004',
        descricao: 'PEDREIRO GOINFRA',
        unidade: 'h',
        tipo: 'MAO_DE_OBRA',
        grupo: 'MÃO DE OBRA',
        salarioBase: 12.26,
        encargosNaoDeson: 151.38,
        encargosDeson: 136.38,
        precoNaoDesonerado: 30.0,
        precoDesonerado: 28.0,
        mesReferencia: 8,
        anoReferencia: 2026,
        ativo: true,
      },
    ],
  });

  // Composição GOINFRA '020135' ativa (08/2026): 0.5 m3 areia (45) + 1.5 H pedreiro (45) = 90.00
  const compGoinfra = await prisma.goinfraComposicao.create({
    data: {
      codigo: '020135',
      descricao: 'SERVICO GOINFRA COLISAO 020135',
      unidade: 'm2',
      grupo: 'SERVIÇOS PRELIMINARES',
      materialNaoDeson: 45.0,
      maoObraNaoDeson: 45.0,
      precoNaoDesonerado: 200.0,
      materialDeson: 45.0,
      maoObraDeson: 42.0,
      precoDesonerado: 190.0,
      mesReferencia: 8,
      anoReferencia: 2026,
      ativo: true,
    },
  });
  await prisma.goinfraComposicaoItem.createMany({
    data: [
      {
        composicaoId: compGoinfra.id,
        itemTipo: 'MAO_DE_OBRA',
        itemCodigo: '0004',
        itemDescricao: 'PEDREIRO GOINFRA',
        unidade: 'h',
        coeficiente: 1.5,
        salarioBase: 12.26,
        encargosNaoDeson: 151.38,
        encargosDeson: 136.38,
        precoUnitarioNaoDeson: 30.0,
        precoUnitarioDeson: 28.0,
        ordem: 0,
      },
      {
        composicaoId: compGoinfra.id,
        itemTipo: 'MATERIAL',
        itemCodigo: '1334',
        itemDescricao: 'AREIA GOINFRA LAVADA',
        unidade: 'm3',
        coeficiente: 0.5,
        precoUnitarioNaoDeson: 90.0,
        precoUnitarioDeson: 90.0,
        ordem: 1,
      },
    ],
  });

  // ── Semeia Base Própria BP-0001 ────────────────────────────────────────────
  await prisma.contadorBasePropria.create({
    data: { empresaId, contador: 1 },
  });
  await prisma.basePropiaComposicao.create({
    data: {
      empresaId,
      codigo: 'BP-0001',
      descricao: 'SERVICO PROPRIO TESTE',
      unidade: 'UN',
      precoUnitario: 100.0,
      insumos: {
        create: [
          {
            codigo: 'MAT-P1',
            tipo: 'MATERIAL',
            descricao: 'TIJOLO PROPRIO',
            unidade: 'UN',
            coeficiente: 2.0,
            precoUnitario: 20.0, // 40.00
          },
          {
            codigo: 'MO-P1',
            tipo: 'MAO_DE_OBRA',
            descricao: 'SERVENTE PROPRIO',
            unidade: 'H',
            coeficiente: 3.0,
            precoUnitario: 20.0, // 60.00
          },
        ],
      },
    },
  });
}, 30000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.disconnectPrisma();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 17 — Orçamento Multi-Base (SINAPI + GOINFRA + Base Própria)', () => {
  test('cria orçamento misto com colisão de código e grava mesReferenceGoinfra/anoReferenceGoinfra', async () => {
    const respOrc = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: { nome: 'Obra Mista GO', tipoObra: 'CASA', estado: 'GO', desonerado: false, bdiPercentual: 0 },
    });
    expect(respOrc.status).toBe(201);
    orcamentoId = respOrc.json.id;

    // Força versão anterior no orçamento para simular atualização disponível
    await prisma.orcamento.update({
      where: { id: orcamentoId },
      data: { mesReferenceSinapi: 7, anoReferenceSinapi: 2026 },
    });

    const respCap = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/itens`,
      body: { nivel: 1, codigo: '01', descricao: 'SERVIÇOS MISTOS' },
    });
    expect(respCap.status).toBe(201);
    capId = respCap.json.id;

    // Item SINAPI com código '020135' (preço antigo R$ 100 × 10 = R$ 1000)
    const rSin = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: '020135',
        baseOrigem: 'SINAPI',
        descricao: 'SERVICO SINAPI COLISAO 020135',
        unidade: 'M2',
        quantidade: 10,
        precoUnitario: 100,
      },
    });
    expect(rSin.status).toBe(201);
    expect(rSin.json.baseOrigem).toBe('SINAPI');
    itemSinapiId = rSin.json.id;

    // Item GOINFRA com O MESMO código '020135' (preço antigo R$ 150 × 20 = R$ 3000)
    const rGo = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: '020135',
        baseOrigem: 'GOINFRA',
        descricao: 'SERVICO GOINFRA COLISAO 020135',
        unidade: 'm2',
        quantidade: 20,
        precoUnitario: 150,
      },
    });
    expect(rGo.status).toBe(201);
    expect(rGo.json.baseOrigem).toBe('GOINFRA');
    expect(rGo.json.codigo).toBe('020135');
    itemGoinfraId = rGo.json.id;

    // Item Base Própria BP-0001 (R$ 100 × 5 = R$ 500)
    const rBp = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/itens`,
      body: {
        nivel: 3,
        parentId: capId,
        codigo: 'BP-0001',
        baseOrigem: 'PROPRIA',
        descricao: 'SERVICO PROPRIO TESTE',
        unidade: 'UN',
        quantidade: 5,
        precoUnitario: 100,
      },
    });
    expect(rBp.status).toBe(201);
    expect(rBp.json.baseOrigem).toBe('PROPRIA');
    itemPropriaId = rBp.json.id;

    // Confirma que mesReferenceGoinfra/anoReferenceGoinfra foram preenchidos automaticamente
    const orcDb = await prisma.orcamento.findUnique({ where: { id: orcamentoId } });
    expect(orcDb.mesReferenceGoinfra).toBe(8);
    expect(orcDb.anoReferenceGoinfra).toBe(2026);
  });

  test('atualizar-precos-sinapi altera APENAS SINAPI; atualizar-precos-goinfra altera APENAS GOINFRA', async () => {
    // Preview SINAPI
    const prevSin = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/atualizar-precos-sinapi`,
      body: {},
    });
    expect(prevSin.status).toBe(200);
    expect(prevSin.json.itens).toHaveLength(1);
    expect(prevSin.json.itens[0].id).toBe(itemSinapiId);
    expect(prevSin.json.totalAtual).toBe(1000); // 10 × 100
    expect(prevSin.json.totalNovo).toBe(1200);  // 10 × 120

    // Confirma SINAPI
    const confSin = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/atualizar-precos-sinapi`,
      body: { confirmar: true },
    });
    expect(confSin.status).toBe(200);
    expect(confSin.json.itensAtualizados).toBe(1);

    // Verifica que GOINFRA (150) e PROPRIA (100) NÃO foram alterados
    const [itSinA, itGoA, itBpA] = await Promise.all([
      prisma.orcamentoItem.findUnique({ where: { id: itemSinapiId } }),
      prisma.orcamentoItem.findUnique({ where: { id: itemGoinfraId } }),
      prisma.orcamentoItem.findUnique({ where: { id: itemPropriaId } }),
    ]);
    expect(Number(itSinA.precoUnitario)).toBe(120);
    expect(Number(itGoA.precoUnitario)).toBe(150);
    expect(Number(itBpA.precoUnitario)).toBe(100);

    // Preview GOINFRA
    const prevGo = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/atualizar-precos-goinfra`,
      body: {},
    });
    expect(prevGo.status).toBe(200);
    expect(prevGo.json.itens).toHaveLength(1);
    expect(prevGo.json.itens[0].id).toBe(itemGoinfraId);
    expect(prevGo.json.itens[0].codigoGoinfra).toBe('020135');
    expect(prevGo.json.totalAtual).toBe(3000); // 20 × 150
    expect(prevGo.json.totalNovo).toBe(4000);  // 20 × 200

    // Confirma GOINFRA
    const confGo = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/atualizar-precos-goinfra`,
      body: { confirmar: true },
    });
    expect(confGo.status).toBe(200);
    expect(confGo.json.itensAtualizados).toBe(1);

    const [itSinB, itGoB, itBpB] = await Promise.all([
      prisma.orcamentoItem.findUnique({ where: { id: itemSinapiId } }),
      prisma.orcamentoItem.findUnique({ where: { id: itemGoinfraId } }),
      prisma.orcamentoItem.findUnique({ where: { id: itemPropriaId } }),
    ]);
    expect(Number(itSinB.precoUnitario)).toBe(120);
    expect(Number(itGoB.precoUnitario)).toBe(200);
    expect(Number(itBpB.precoUnitario)).toBe(100);
  });

  test('duplicação preserva baseOrigem e edição de SINAPI + GOINFRA gera BP-0002 e BP-0003 sem colisão', async () => {
    const respDup = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcamentoId}/duplicar`,
    });
    expect(respDup.status).toBe(201);
    const dupId = respDup.json.id;
    expect(respDup.json.mesReferenceGoinfra).toBe(8);
    expect(respDup.json.anoReferenceGoinfra).toBe(2026);

    const itensDup = await prisma.orcamentoItem.findMany({ where: { orcamentoId: dupId, nivel: 3 } });
    const dupSin = itensDup.find((i) => i.baseOrigem === 'SINAPI');
    const dupGo = itensDup.find((i) => i.baseOrigem === 'GOINFRA');
    const dupBp = itensDup.find((i) => i.baseOrigem === 'PROPRIA');
    expect(dupSin).toBeTruthy();
    expect(dupGo).toBeTruthy();
    expect(dupBp).toBeTruthy();

    // Converte item SINAPI do duplicado para Base Própria
    const bpSin = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/base-propria',
      body: { descricao: 'SINAPI EDITADO', unidade: 'M2', precoUnitario: 125 },
    });
    expect(bpSin.status).toBe(201);
    expect(bpSin.json.codigo).toBe('BP-0002');
    const updSin = await requestApp(server, {
      method: 'PUT',
      urlPath: `/api/orcamentos/${dupId}/itens/${dupSin.id}`,
      body: { codigo: bpSin.json.codigo, baseOrigem: 'PROPRIA', precoUnitario: 125 },
    });
    expect(updSin.status).toBe(200);
    expect(updSin.json.baseOrigem).toBe('PROPRIA');

    // Converte item GOINFRA do duplicado para Base Própria
    const bpGo = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/base-propria',
      body: { descricao: 'GOINFRA EDITADO', unidade: 'm2', precoUnitario: 205 },
    });
    expect(bpGo.status).toBe(201);
    expect(bpGo.json.codigo).toBe('BP-0003');
    const updGo = await requestApp(server, {
      method: 'PUT',
      urlPath: `/api/orcamentos/${dupId}/itens/${dupGo.id}`,
      body: { codigo: bpGo.json.codigo, baseOrigem: 'PROPRIA', precoUnitario: 205 },
    });
    expect(updGo.status).toBe(200);
    expect(updGo.json.baseOrigem).toBe('PROPRIA');
  });

  test('Dashboard unificado separa códigos colidentes por baseOrigem e fecha 100% do total', async () => {
    const resp = await requestApp(server, { urlPath: `/api/dashboard/${orcamentoId}` });
    expect(resp.status).toBe(200);

    // Total sem BDI: SINAPI (10×120=1200) + GOINFRA (20×200=4000) + PROPRIA (5×100=500) = 5700
    expect(resp.json.financeiro.valorSemBdi).toBe(5700);
    expect(resp.json.orcamento.usaSinapi).toBe(true);
    expect(resp.json.orcamento.usaGoinfra).toBe(true);

    // Material × MO fecha 100% com valorSemBdi
    const mmo = resp.json.materialVsMaoDeObra[0];
    const somaMmo = mmo.totalMaterial + mmo.totalMaoDeObra + mmo.totalEquipamento + mmo.totalNaoClassificado;
    expect(Math.abs(somaMmo - 5700)).toBeLessThan(0.05);

    // Curva ABC dos Materiais contém código '1334' de SINAPI E '1334' de GOINFRA separados
    const matSin = resp.json.curvaMateriais.itens.find((i) => i.codigo === '1334' && i.baseOrigem === 'SINAPI');
    const matGo = resp.json.curvaMateriais.itens.find((i) => i.codigo === '1334' && i.baseOrigem === 'GOINFRA');
    const matBp = resp.json.curvaMateriais.itens.find((i) => i.baseOrigem === 'PROPRIA');
    expect(matSin).toBeTruthy();
    expect(matGo).toBeTruthy();
    expect(matBp).toBeTruthy();
    expect(matSin.descricao).toContain('SINAPI');
    expect(matGo.descricao).toContain('GOINFRA');
    expect(Math.abs(resp.json.curvaMateriais.resumo.totalValor - mmo.totalMaterial)).toBeLessThan(0.05);

    // Composições abertas possuem hierarquia e baseOrigem para os 3 itens
    const abertas = resp.json.composicoesAbertas[0].itens;
    expect(abertas).toHaveLength(3);
    expect(abertas.find((i) => i.baseOrigem === 'SINAPI').hierarquia).toHaveLength(2);
    expect(abertas.find((i) => i.baseOrigem === 'GOINFRA').hierarquia).toHaveLength(2);
    expect(abertas.find((i) => i.baseOrigem === 'PROPRIA').hierarquia).toHaveLength(2);
  });

  test('Cronograma automático extrai horas MO reais de SINAPI + GOINFRA(B) + Base Própria e Curva S fecha 100%', async () => {
    const respGer = await requestApp(server, {
      method: 'POST',
      urlPath: `/api/cronograma/gerar/${orcamentoId}`,
      body: { dataInicio: '2027-01-04', jornadaHoras: 8 },
    });
    expect(respGer.status).toBe(200);

    const filhas = respGer.json.tarefas.filter((t) => t.nivel === 2);
    expect(filhas).toHaveLength(3);

    const tSin = filhas.find((t) => t.nome.includes('SINAPI'));
    const tGo = filhas.find((t) => t.nome.includes('GOINFRA'));
    const tBp = filhas.find((t) => t.nome.includes('PROPRIO'));

    expect(tSin.horasTotaisMO).toBeCloseTo(20, 4); // 2.0 H × 10
    expect(tGo.horasTotaisMO).toBeCloseTo(30, 4);  // 1.5 H × 20
    expect(tBp.horasTotaisMO).toBeCloseTo(15, 4);  // 3.0 H × 5

    const respCurva = await requestApp(server, {
      urlPath: `/api/cronograma/${orcamentoId}/curva-s`,
    });
    expect(respCurva.status).toBe(200);
    expect(respCurva.json.totalOrcamento).toBe(5700);
    const ultimaSemana = respCurva.json.semanas[respCurva.json.semanas.length - 1];
    expect(ultimaSemana.pctPlanejado).toBeCloseTo(100, 0);
  });

  test('Boletim de Medição expõe baseOrigem por item e referência GOINFRA', async () => {
    const respMed = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/medicoes',
      body: {
        orcamentoId,
        descricao: '1ª Medição Multi-Base',
        dataInicio: '2027-01-01',
        dataFim: '2027-01-31',
      },
    });
    expect(respMed.status).toBe(201);

    const respDet = await requestApp(server, {
      urlPath: `/api/medicoes/${respMed.json.id}`,
    });
    expect(respDet.status).toBe(200);
    expect(respDet.json.orcamento.mesReferenceGoinfra).toBe(8);
    expect(respDet.json.orcamento.anoReferenceGoinfra).toBe(2026);
    const basesMed = respDet.json.capitulos[0].itens.map((i) => i.baseOrigem).sort();
    expect(basesMed).toEqual(['GOINFRA', 'PROPRIA', 'SINAPI']);
  });
});
