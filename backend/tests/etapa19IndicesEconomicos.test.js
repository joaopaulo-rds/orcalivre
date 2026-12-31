'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa19-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;

const prisma = require('../lib/prisma');
const app = require('../server');
const { aplicarMigracoesSqlite } = require('../lib/sqliteMigrator');
const { seedProjetosPadrao } = require('../src/scripts/seedProjetosPadrao');
const {
  INDICES_CONFIG,
  ORDEM_INDICES,
  gerarJanelasConsultaBcb,
  montarUrlBcbSgs,
  parsearEValidarPayloadBcb,
  calcularSerieEncadeada,
  calcularTendencia,
  calcularMatrizESazonalidade,
  sincronizarIndicesBcb,
  calcularReajusteMonetario,
} = require('../services/indicesEconomicosService');

const { PrismaClient } = require(
  path.resolve(__dirname, '..', 'node_modules', '.prisma', 'client-sqlite')
);

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, { method = 'GET', urlPath, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(raw); } catch { /* noop */ }
          resolve({ status: res.statusCode, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function gerarPayloadMensalBcb(anoIni, anoFim, baseValor) {
  const arr = [];
  for (let ano = anoIni; ano <= anoFim; ano++) {
    for (let mes = 1; mes <= 12; mes++) {
      // Inclui pequena variação determinística e uma deflação pontual em jul
      const delta = mes === 7 ? -0.15 : ((mes % 4) * 0.1 + 0.25);
      const val = Number((baseValor + delta).toFixed(2));
      arr.push({
        data: `01/${String(mes).padStart(2, '0')}/${ano}`,
        valor: String(val),
      });
    }
  }
  return arr;
}

describe('Etapa 19 — Índices Econômicos (unitários)', () => {
  test('catálogo BCB SGS possui códigos oficiais corretos (sem inverter 7456 e 192)', () => {
    expect(ORDEM_INDICES).toEqual(['INCC-M', 'INCC-DI', 'IPCA', 'IGP-M']);
    expect(INDICES_CONFIG['INCC-M'].serieCodigo).toBe(7456);
    expect(INDICES_CONFIG['INCC-DI'].serieCodigo).toBe(192);
    expect(INDICES_CONFIG.IPCA.serieCodigo).toBe(433);
    expect(INDICES_CONFIG['IGP-M'].serieCodigo).toBe(189);
    expect(INDICES_CONFIG['INCC-M'].fonte).toBe('BCB/FGV');
    expect(INDICES_CONFIG.IPCA.fonte).toBe('BCB/IBGE');
  });

  test('gerarJanelasConsultaBcb divide 2008–2026 em janelas de até 10 anos sem lacunas', () => {
    const janelas = gerarJanelasConsultaBcb(2008, new Date('2026-12-31T12:00:00Z'));
    expect(janelas).toHaveLength(2);
    expect(janelas[0]).toEqual({
      dataInicial: '01/01/2008',
      dataFinal: '31/12/2017',
      anoInicio: 2008,
      anoFim: 2017,
    });
    expect(janelas[1]).toEqual({
      dataInicial: '01/01/2018',
      dataFinal: '31/12/2026',
      anoInicio: 2018,
      anoFim: 2026,
    });
    const url = montarUrlBcbSgs(7456, janelas[0].dataInicial, janelas[0].dataFinal);
    expect(url).toContain('bcdata.sgs.7456/dados?formato=json');
  });

  test('parsearEValidarPayloadBcb aceita deflação, ponto/vírgula, deduplica e rejeita payload inválido', () => {
    const validos = parsearEValidarPayloadBcb([
      { data: '01/02/2026', valor: '0,50' },
      { data: '01/01/2026', valor: '-0.12' },
      { data: '01/02/2026', valor: '0.65' }, // sobrescreve fev/2026
    ]);
    expect(validos).toHaveLength(2);
    expect(validos[0].ano).toBe(2026);
    expect(validos[0].mes).toBe(1);
    expect(validos[0].variacaoMensal).toBeCloseTo(-0.12, 4);
    expect(validos[1].mes).toBe(2);
    expect(validos[1].variacaoMensal).toBeCloseTo(0.65, 4);

    expect(() => parsearEValidarPayloadBcb({ erro: 'não array' })).toThrow();
    expect(() => parsearEValidarPayloadBcb([{ data: '2026-01-01', valor: '0.5' }])).toThrow();
    expect(() => parsearEValidarPayloadBcb([{ data: '01/01/2026', valor: 'abc' }])).toThrow();
    expect(() => parsearEValidarPayloadBcb([{ data: '01/01/2026', valor: '150.0' }])).toThrow();
    expect(() => parsearEValidarPayloadBcb([{ data: '01/01/2026', valor: '-80.0' }])).toThrow();
  });

  test('calcularSerieEncadeada calcula Base 100, YTD com reset em janeiro e 12M móvel exato', () => {
    // 14 meses: 2025 inteiro com 1% ao mês, jan/2026 com 2%, fev/2026 com 0%
    const pontos = [];
    for (let m = 1; m <= 12; m++) {
      pontos.push({ ano: 2025, mes: m, variacaoMensal: 1 });
    }
    pontos.push({ ano: 2026, mes: 1, variacaoMensal: 2 });
    pontos.push({ ano: 2026, mes: 2, variacaoMensal: 0 });

    const enc = calcularSerieEncadeada(pontos);
    expect(enc).toHaveLength(14);
    // Primeiros 11 meses sem 12M completo
    for (let i = 0; i < 11; i++) {
      expect(enc[i].variacao12m).toBeNull();
    }
    // Dez/2025: Base 100 = 100 * 1.01^12; YTD == 12M
    const esp12 = (Math.pow(1.01, 12) - 1) * 100;
    expect(enc[11].numeroIndice).toBeCloseTo(100 * Math.pow(1.01, 12), 4);
    expect(enc[11].variacaoYtd).toBeCloseTo(esp12, 3);
    expect(enc[11].variacao12m).toBeCloseTo(esp12, 3);
    // Jan/2026: YTD reseta para 2%; 12M = 1.01^11 * 1.02 - 1
    expect(enc[12].variacaoYtd).toBeCloseTo(2, 4);
    expect(enc[12].variacao12m).toBeCloseTo((Math.pow(1.01, 11) * 1.02 - 1) * 100, 3);
    // Fev/2026: YTD continua 2%; 12M = 1.01^10 * 1.02 - 1
    expect(enc[13].variacaoYtd).toBeCloseTo(2, 4);
    expect(enc[13].variacao12m).toBeCloseTo((Math.pow(1.01, 10) * 1.02 - 1) * 100, 3);
  });

  test('calcularTendencia identifica subindo, desacelerando e estavel', () => {
    expect(
      calcularTendencia([
        { variacaoMensal: 0.4, variacao12m: 4.0 },
        { variacaoMensal: 0.6, variacao12m: 4.2 },
      ]).tendencia
    ).toBe('subindo');

    expect(
      calcularTendencia([
        { variacaoMensal: 0.7, variacao12m: 5.0 },
        { variacaoMensal: 0.3, variacao12m: 4.5 },
      ]).tendencia
    ).toBe('desacelerando');

    expect(
      calcularTendencia([
        { variacaoMensal: 0.5, variacao12m: 4.5 },
        { variacaoMensal: 0.52, variacao12m: 4.52 },
      ]).tendencia
    ).toBe('estavel');
  });

  test('calcularMatrizESazonalidade monta matriz, ano parcial, sazonalidade e recordes', () => {
    const base = [];
    for (let m = 1; m <= 12; m++) {
      base.push({ ano: 2024, mes: m, variacaoMensal: m === 1 ? 1.5 : 0.2 });
    }
    base.push({ ano: 2025, mes: 1, variacaoMensal: 0.9 });
    base.push({ ano: 2025, mes: 2, variacaoMensal: -0.3 });

    const enc = calcularSerieEncadeada(base);
    const mat = calcularMatrizESazonalidade(enc);

    expect(mat.matrizMesAno).toHaveLength(2);
    expect(mat.matrizMesAno[0].parcial).toBe(false);
    expect(mat.matrizMesAno[1].parcial).toBe(true);
    expect(mat.matrizMesAno[1].meses[3]).toBeNull();
    expect(mat.sazonalidade).toHaveLength(12);
    expect(mat.sazonalidade[0].mediaMensalPct).toBeCloseTo(1.2, 2);
    expect(mat.estatisticas.recordeAltaMensal.periodo).toBe('2024-01');
    expect(mat.estatisticas.recordeBaixaMensal.periodo).toBe('2025-02');
    expect(mat.estatisticas.mesMaisInflacionario.mes).toBe(1);
  });
});

describe('Etapa 19 — API REST /api/indices, resiliência BCB e backup/info', () => {
  let server;
  let originalFetch;

  beforeAll(async () => {
    originalFetch = global.fetch;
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
    await seedProjetosPadrao(prisma, { silencioso: true });

    // Popula CUB GO R1-N 2024-2025 para testar sobreposição e spread
    const projR1N = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: 'R1-N' } });
    const cubRows = [];
    for (let ano = 2024; ano <= 2025; ano++) {
      for (let mes = 1; mes <= 12; mes++) {
        const idx = (ano - 2024) * 12 + (mes - 1);
        const total = 2500 + idx * 20;
        cubRows.push({
          estado: 'GO',
          mesReferencia: new Date(Date.UTC(ano, mes - 1, 1)),
          projetoPadraoId: projR1N.id,
          desonerado: false,
          materiais: total * 0.5,
          maoDeObra: total * 0.42,
          despesasAdministrativas: total * 0.06,
          equipamentos: total * 0.02,
          cubTotal: total,
          possuiComposicao: true,
          fonte: 'CBIC',
        });
      }
    }
    await prisma.cubValor.createMany({ data: cubRows });

    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
  }, 30000);

  afterEach(() => {
    global.fetch = originalFetch;
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    if (server) await new Promise((resolve) => server.close(resolve));
    await prisma.disconnectPrisma();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 15000);

  test('sincronizarIndicesBcb faz retentativa após HTTP 503 transitório e persiste os 4 índices', async () => {
    const bases = { 7456: 0.3, 192: 0.25, 433: 0.15, 189: 0.4 };
    let falhouPrimeiraVez = false;
    const urlsChamadas = [];

    const mockFetch = async (url) => {
      urlsChamadas.push(url);
      if (!falhouPrimeiraVez && url.includes('bcdata.sgs.7456')) {
        falhouPrimeiraVez = true;
        return { ok: false, status: 503, json: async () => ({}) };
      }
      const match = url.match(/bcdata\.sgs\.(\d+)\//);
      const cod = Number(match[1]);
      const payload = gerarPayloadMensalBcb(2024, 2025, bases[cod] ?? 0.2);
      return { ok: true, status: 200, json: async () => payload };
    };

    const res = await sincronizarIndicesBcb({
      anoInicio: 2024,
      dataReferenciaFim: new Date('2025-12-31T12:00:00Z'),
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
      delayEntreChamadasMs: 0,
    });

    expect(falhouPrimeiraVez).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.sincronizados).toBe(4);
    expect(res.totalRegistrosSalvos).toBe(4 * 24);
    expect(urlsChamadas.some((u) => u.includes('bcdata.sgs.7456'))).toBe(true);
    expect(urlsChamadas.some((u) => u.includes('bcdata.sgs.192'))).toBe(true);
    expect(urlsChamadas.some((u) => u.includes('bcdata.sgs.433'))).toBe(true);
    expect(urlsChamadas.some((u) => u.includes('bcdata.sgs.189'))).toBe(true);
  });

  test('POST /api/indices/sincronizar com falha offline retorna 503 e preserva dados existentes', async () => {
    const antes = await prisma.indiceEconomico.count();
    expect(antes).toBe(96);

    global.fetch = async () => {
      const err = new Error('fetch failed');
      err.code = 'ENOTFOUND';
      throw err;
    };

    const resp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/indices/sincronizar',
      body: { anoInicio: 2024 },
    });
    expect(resp.status).toBe(503);
    expect(resp.json.ok).toBe(false);
    expect(resp.json.offline).toBe(true);
    expect(resp.json.mensagem).toMatch(/mantidos intactos/i);

    const depois = await prisma.indiceEconomico.count();
    expect(depois).toBe(antes);
  }, 20000);

  test('sincronizarIndicesBcb rejeita payload corrompido sem apagar dados locais', async () => {
    const antesInccM = await prisma.indiceEconomico.count({ where: { sigla: 'INCC-M' } });
    expect(antesInccM).toBe(24);

    const res = await sincronizarIndicesBcb({
      siglas: ['INCC-M'],
      anoInicio: 2024,
      dataReferenciaFim: new Date('2025-12-31T12:00:00Z'),
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => [{ data: '01/01/2024', valor: 'CORROMPIDO' }],
      }),
      sleepImpl: async () => {},
      delayEntreChamadasMs: 0,
    });

    expect(res.ok).toBe(false);
    expect(res.erros).toHaveLength(1);
    const depoisInccM = await prisma.indiceEconomico.count({ where: { sigla: 'INCC-M' } });
    expect(depoisInccM).toBe(antesInccM);
  });

  test('GET /status, /resumo, /serie (com CUB e spreads) e /matriz retornam estrutura esperada', async () => {
    const status = await requestApp(server, { urlPath: '/api/indices/status' });
    expect(status.status).toBe(200);
    expect(status.json.possuiDados).toBe(true);
    expect(status.json.totalRegistros).toBe(96);
    expect(status.json.indices).toHaveLength(4);

    const resumo = await requestApp(server, { urlPath: '/api/indices/resumo' });
    expect(resumo.status).toBe(200);
    expect(resumo.json.possuiDados).toBe(true);
    const inccM = resumo.json.indices.find((i) => i.sigla === 'INCC-M');
    expect(inccM.serieCodigo).toBe(7456);
    expect(inccM.ultimoPeriodo).toBe('2025-12');
    expect(inccM.variacao12m).not.toBeNull();
    expect(['subindo', 'desacelerando', 'estavel']).toContain(inccM.tendencia);

    const serie = await requestApp(server, {
      urlPath: '/api/indices/serie?siglas=INCC-M,IPCA&anoInicio=2024&anoFim=2025&cubEstado=GO&cubProjeto=R1-N',
    });
    expect(serie.status).toBe(200);
    expect(serie.json.series).toHaveLength(2);
    expect(serie.json.series[0].pontos[0].indiceBase100Periodo).toBeCloseTo(100, 2);
    expect(serie.json.cub).not.toBeNull();
    expect(serie.json.cub.estado).toBe('GO');
    expect(serie.json.spreads).toHaveLength(2);
    expect(serie.json.spreads[0].spreadPp).not.toBeNull();

    const matriz = await requestApp(server, { urlPath: '/api/indices/matriz?sigla=INCC-DI' });
    expect(matriz.status).toBe(200);
    expect(matriz.json.sigla).toBe('INCC-DI');
    expect(matriz.json.serieCodigo).toBe(192);
    expect(matriz.json.matrizMesAno).toHaveLength(2);
    expect(matriz.json.sazonalidade).toHaveLength(12);

    const matrizInv = await requestApp(server, { urlPath: '/api/indices/matriz?sigla=INEXISTENTE' });
    expect(matrizInv.status).toBe(400);
  });

  test('POST /api/indices/reajuste funciona com valor livre, orcamentoId, erro 400 e isolamento multi-tenant', async () => {
    const livre = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/indices/reajuste',
      body: {
        valorOriginal: 100000,
        mesInicio: 1,
        anoInicio: 2024,
        mesFim: 12,
        anoFim: 2025,
      },
    });
    expect(livre.status).toBe(200);
    expect(livre.json.valorOriginal).toBe(100000);
    expect(livre.json.mesesDecorridos).toBe(23);
    expect(livre.json.resultados).toHaveLength(4);
    expect(livre.json.resultados.every((r) => r.disponivel)).toBe(true);
    expect(livre.json.memoriaCalculo).toContain('MEMÓRIA DE CÁLCULO');

    // Confere exatidão do fator contra o banco
    const iniDb = await prisma.indiceEconomico.findFirst({
      where: { sigla: 'INCC-M', mesReferencia: new Date(Date.UTC(2024, 0, 1)) },
    });
    const fimDb = await prisma.indiceEconomico.findFirst({
      where: { sigla: 'INCC-M', mesReferencia: new Date(Date.UTC(2025, 11, 1)) },
    });
    const resInccM = livre.json.resultados.find((r) => r.sigla === 'INCC-M');
    const fatorEsp = Number(fimDb.numeroIndice) / Number(iniDb.numeroIndice);
    expect(resInccM.valorCorrigido).toBeCloseTo(100000 * fatorEsp, 2);

    // Período invertido → 400
    const invertido = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/indices/reajuste',
      body: { valorOriginal: 100000, mesInicio: 6, anoInicio: 2025, mesFim: 1, anoFim: 2024 },
    });
    expect(invertido.status).toBe(400);

    // Orçamento da empresa local + orçamento de outra empresa (isolamento multi-tenant)
    const empLocal = await prisma.empresa.findFirst({ where: { email: 'local@orcalivre.app' } });
    const empOutra = await prisma.empresa.create({
      data: { nome: 'Outra Empresa', email: 'outra-e19@test.local', passwordHash: 'hash' },
    });
    const cli = await prisma.cliente.create({
      data: { nome: 'Cliente Reajuste', empresaId: empLocal.id },
    });
    const orcLocal = await prisma.orcamento.create({
      data: {
        nome: 'Casa Teste Reajuste',
        clienteId: cli.id,
        empresaId: empLocal.id,
        totalSemBdi: 200000,
        totalComBdi: 240000,
        mesReferenceSinapi: 6,
        anoReferenceSinapi: 2024,
      },
    });
    const orcOutra = await prisma.orcamento.create({
      data: {
        nome: 'Obra Outra Empresa',
        empresaId: empOutra.id,
        totalComBdi: 500000,
        mesReferenceSinapi: 6,
        anoReferenceSinapi: 2024,
      },
    });

    const viaOrc = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/indices/reajuste',
      body: { orcamentoId: orcLocal.id },
    });
    expect(viaOrc.status).toBe(200);
    expect(viaOrc.json.valorOriginal).toBe(240000);
    expect(viaOrc.json.periodoInicio).toBe('2024-06');
    expect(viaOrc.json.periodoFim).toBe('2025-12');
    expect(viaOrc.json.orcamento.nome).toBe('Casa Teste Reajuste');
    expect(viaOrc.json.memoriaCalculo).toContain('Cliente Reajuste');

    // Outra empresa não pode ser acessada
    await expect(
      calcularReajusteMonetario({ orcamentoId: orcOutra.id, empresaId: empLocal.id })
    ).rejects.toMatchObject({ status: 404 });
  });

  test('GET /api/backup/info inclui contagens.indicesEconomicos exato', async () => {
    const resp = await requestApp(server, { urlPath: '/api/backup/info' });
    expect(resp.status).toBe(200);
    expect(resp.json.contagens.indicesEconomicos).toBe(96);
  });
});

describe('SQLite Auto-Migrator (v1.4.0 -> v1.5.0 — Índices Econômicos)', () => {
  let legDir;
  let legClient;

  beforeAll(async () => {
    legDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-v140-v150-test-'));
    const legDb = path.join(legDir, 'v140-legacy.db');
    legClient = new PrismaClient({
      datasources: { db: { url: `file:${legDb.replace(/\\/g, '/')}` } },
    });

    await legClient.$executeRawUnsafe(`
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
        "mesReferenceGoinfra" INTEGER,
        "anoReferenceGoinfra" INTEGER,
        "bdiDetalhesJson" TEXT,
        "validadeDias" INTEGER DEFAULT 30,
        "condicoesPagamento" TEXT,
        "prazoExecucao" TEXT,
        "empresaId" TEXT,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await legClient.$executeRawUnsafe(`
      CREATE TABLE "goinfra_atualizacoes" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "mesReferencia" INTEGER NOT NULL,
        "anoReferencia" INTEGER NOT NULL,
        "tabelaSemDeson" TEXT,
        "tabelaComDeson" TEXT,
        "dataBase" DATETIME NOT NULL,
        "totalInsumos" INTEGER NOT NULL DEFAULT 0,
        "totalComposicoes" INTEGER NOT NULL DEFAULT 0,
        "ativa" BOOLEAN NOT NULL DEFAULT false,
        "status" TEXT NOT NULL,
        "observacoes" TEXT,
        "executadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await legClient.$executeRawUnsafe(`
      INSERT INTO "orcamentos" ("id", "nome", "mesReferenceSinapi", "anoReferenceSinapi", "mesReferenceGoinfra", "anoReferenceGoinfra")
      VALUES ('orc-v140', 'Obra v1.4.0', 11, 2026, 8, 2026);
    `);

    await legClient.$executeRawUnsafe(`
      INSERT INTO "goinfra_atualizacoes" ("id", "mesReferencia", "anoReferencia", "tabelaSemDeson", "dataBase", "status", "ativa")
      VALUES ('go-v140', 8, 2026, 'T349', '2026-08-01T00:00:00.000Z', 'SUCESSO', 1);
    `);
  });

  afterAll(async () => {
    if (legClient) await legClient.$disconnect();
    if (legDir) fs.rmSync(legDir, { recursive: true, force: true });
  });

  test('cria tabela indices_economicos, preserva dados v1.4.0 e é idempotente', async () => {
    const primeira = await aplicarMigracoesSqlite(legClient);
    expect(primeira.tabelasCriadas).toContain('indices_economicos');

    // Confirma leitura dos dados legados v1.4.0
    const orc = await legClient.orcamento.findUnique({ where: { id: 'orc-v140' } });
    expect(orc.nome).toBe('Obra v1.4.0');
    expect(orc.mesReferenceGoinfra).toBe(8);

    const go = await legClient.goinfraAtualizacao.findUnique({ where: { id: 'go-v140' } });
    expect(go.tabelaSemDeson).toBe('T349');

    // Confirma escrita e leitura via Prisma Client na nova tabela
    const criado = await legClient.indiceEconomico.create({
      data: {
        sigla: 'INCC-M',
        serieCodigo: 7456,
        mesReferencia: new Date(Date.UTC(2026, 7, 1)),
        variacaoMensal: 0.54,
        numeroIndice: 100.54,
        variacaoYtd: 4.12,
        variacao12m: 6.08,
        fonte: 'BCB/FGV',
      },
    });
    expect(criado.sigla).toBe('INCC-M');
    const lido = await legClient.indiceEconomico.findFirst({ where: { sigla: 'INCC-M' } });
    expect(Number(lido.variacaoMensal)).toBeCloseTo(0.54, 4);

    // Segunda execução é 100% idempotente
    const segunda = await aplicarMigracoesSqlite(legClient);
    expect(segunda.adicionadas).toHaveLength(0);
    expect(segunda.tabelasCriadas).toHaveLength(0);
  });
});
