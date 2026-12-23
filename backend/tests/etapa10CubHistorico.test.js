'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa10-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;

const prisma = require('../lib/prisma');
const app = require('../server');
const { seedProjetosPadrao } = require('../src/scripts/seedProjetosPadrao');
const { seedCubInsumos } = require('../src/scripts/seedCubInsumos');
const {
  resolverModalidadeInsumo,
  calcularCagr,
  calcularMaterialVsMaoObra,
  calcularKpisEMatriz,
  calcularReajusteCub,
} = require('../lib/cubHistoricoCalc');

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
  await seedProjetosPadrao(prisma, { silencioso: true });
  await seedCubInsumos(prisma, { silencioso: true });

  const projR1N = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: 'R1-N' } });
  const projR8N = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: 'R8-N' } });
  const insCimento = await prisma.cubInsumo.findUnique({ where: { codigo: 4 } });
  const insAco = await prisma.cubInsumo.findUnique({ where: { codigo: 2 } });
  const insPedreiro = await prisma.cubInsumo.findUnique({ where: { codigo: 26 } });

  // Popula 36 meses (2023–2025) para GO e SP com viradas reais entre Material e MO:
  //   2023 (12m): Material > MO
  //   2024 (12m): MO > Material (virada em 2024-01)
  //   2025 (12m): Material > MO (virada em 2025-01)
  //   Inclui também 1 mês sem composição (desonerado) em GO 2023-06.
  const cubRows = [];
  const insRows = [];
  for (let ano = 2023; ano <= 2025; ano++) {
    for (let mes = 1; mes <= 12; mes++) {
      const idx = (ano - 2023) * 12 + (mes - 1);
      const dt = new Date(Date.UTC(ano, mes - 1, 1));
      const base = 2000 + idx * 15;

      const matGo = ano === 2024 ? base * 0.42 : base * 0.50;
      const moGo = ano === 2024 ? base * 0.50 : base * 0.42;
      const daGo = base * 0.06;
      const eqGo = base * 0.02;

      cubRows.push({
        estado: 'GO',
        mesReferencia: dt,
        projetoPadraoId: projR1N.id,
        desonerado: false,
        materiais: Number(matGo.toFixed(2)),
        maoDeObra: Number(moGo.toFixed(2)),
        despesasAdministrativas: Number(daGo.toFixed(2)),
        equipamentos: Number(eqGo.toFixed(2)),
        cubTotal: Number((matGo + moGo + daGo + eqGo).toFixed(2)),
        possuiComposicao: true,
        fonte: 'CBIC',
      });

      // Registro desonerado sem composição em 2023-06 para testar filtro possuiComposicao=false
      cubRows.push({
        estado: 'GO',
        mesReferencia: dt,
        projetoPadraoId: projR1N.id,
        desonerado: true,
        materiais: ano === 2023 && mes === 6 ? 0 : Number((matGo * 0.94).toFixed(2)),
        maoDeObra: ano === 2023 && mes === 6 ? 0 : Number((moGo * 0.92).toFixed(2)),
        despesasAdministrativas: ano === 2023 && mes === 6 ? 0 : Number((daGo * 0.95).toFixed(2)),
        equipamentos: ano === 2023 && mes === 6 ? 0 : Number(eqGo.toFixed(2)),
        cubTotal: Number(((matGo + moGo + daGo + eqGo) * 0.93).toFixed(2)),
        possuiComposicao: !(ano === 2023 && mes === 6),
        fonte: 'CBIC',
      });

      // SP ~12% mais caro que GO
      cubRows.push({
        estado: 'SP',
        mesReferencia: dt,
        projetoPadraoId: projR1N.id,
        desonerado: false,
        materiais: Number((matGo * 1.12).toFixed(2)),
        maoDeObra: Number((moGo * 1.12).toFixed(2)),
        despesasAdministrativas: Number((daGo * 1.12).toFixed(2)),
        equipamentos: Number((eqGo * 1.12).toFixed(2)),
        cubTotal: Number(((matGo + moGo + daGo + eqGo) * 1.12).toFixed(2)),
        possuiComposicao: true,
        fonte: 'CBIC',
      });

      // R8-N em GO
      cubRows.push({
        estado: 'GO',
        mesReferencia: dt,
        projetoPadraoId: projR8N.id,
        desonerado: false,
        materiais: Number((matGo * 0.88).toFixed(2)),
        maoDeObra: Number((moGo * 0.88).toFixed(2)),
        despesasAdministrativas: Number((daGo * 0.88).toFixed(2)),
        equipamentos: Number((eqGo * 0.88).toFixed(2)),
        cubTotal: Number(((matGo + moGo + daGo + eqGo) * 0.88).toFixed(2)),
        possuiComposicao: true,
        fonte: 'CBIC',
      });

      // Insumos: Cimento (4) e Aço (2) em PADRAO; Pedreiro (26) em SEM_ENCARGOS e COM_ENCARGOS
      insRows.push({
        estado: 'GO',
        mesReferencia: dt,
        insumoId: insCimento.id,
        modalidade: 'PADRAO',
        precoMediano: Number((30 + idx * 0.25).toFixed(2)),
      });
      insRows.push({
        estado: 'SP',
        mesReferencia: dt,
        insumoId: insCimento.id,
        modalidade: 'PADRAO',
        precoMediano: Number((34 + idx * 0.30).toFixed(2)),
      });
      insRows.push({
        estado: 'GO',
        mesReferencia: dt,
        insumoId: insAco.id,
        modalidade: 'PADRAO',
        precoMediano: Number((8 + idx * 0.08).toFixed(2)),
      });
      insRows.push({
        estado: 'GO',
        mesReferencia: dt,
        insumoId: insPedreiro.id,
        modalidade: 'SEM_ENCARGOS',
        precoMediano: Number((12 + idx * 0.1).toFixed(2)),
      });
      insRows.push({
        estado: 'GO',
        mesReferencia: dt,
        insumoId: insPedreiro.id,
        modalidade: 'COM_ENCARGOS',
        precoMediano: Number((24 + idx * 0.2).toFixed(2)),
      });
    }
  }

  await prisma.cubValor.createMany({ data: cubRows });
  await prisma.cubInsumoPreco.createMany({ data: insRows });

  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
}, 30000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.disconnectPrisma();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 10 — Funções puras de cálculo (cubHistoricoCalc)', () => {
  test('resolverModalidadeInsumo força PADRAO para 1..25 e 29 e respeita MO para 26..28', () => {
    expect(resolverModalidadeInsumo(4, 'COM_ENCARGOS')).toBe('PADRAO');
    expect(resolverModalidadeInsumo(25, 'DESONERADO')).toBe('PADRAO');
    expect(resolverModalidadeInsumo(29, 'SEM_ENCARGOS')).toBe('PADRAO');
    expect(resolverModalidadeInsumo(26, 'COM_ENCARGOS')).toBe('COM_ENCARGOS');
    expect(resolverModalidadeInsumo(27, 'DESONERADO')).toBe('DESONERADO');
    expect(resolverModalidadeInsumo(28, 'INVALIDO')).toBe('SEM_ENCARGOS');
  });

  test('calcularCagr retorna null para < 12 meses e valor exato para >= 12 meses', () => {
    expect(calcularCagr(100, 121, 11)).toBeNull();
    expect(calcularCagr(100, 121, 24)).toBeCloseTo(10, 1);
  });

  test('calcularMaterialVsMaoObra detecta viradas, ciclos e sinal de vantagemRelativaPct', () => {
    const regs = [
      { ano: 2024, mes: 1, materiais: 600, maoDeObra: 400, despesasAdministrativas: 50, equipamentos: 20, cubTotal: 1070, possuiComposicao: true },
      { ano: 2024, mes: 2, materiais: 550, maoDeObra: 450, despesasAdministrativas: 50, equipamentos: 20, cubTotal: 1070, possuiComposicao: true },
      { ano: 2024, mes: 3, materiais: 400, maoDeObra: 600, despesasAdministrativas: 50, equipamentos: 20, cubTotal: 1070, possuiComposicao: true },
      { ano: 2024, mes: 4, materiais: 0, maoDeObra: 0, despesasAdministrativas: 0, equipamentos: 0, cubTotal: 1070, possuiComposicao: false },
    ];
    const r = calcularMaterialVsMaoObra(regs);
    expect(r.serie).toHaveLength(3);
    expect(r.serie[0].vantagemRelativaPct).toBe(50); // 600/400 - 1 = +50%
    expect(r.serie[2].vantagemRelativaPct).toBe(-50); // -(600/400 - 1) = -50%
    expect(r.viradas).toHaveLength(1);
    expect(r.viradas[0].periodo).toBe('2024-03');
    expect(r.viradas[0].de).toBe('MATERIAL');
    expect(r.viradas[0].para).toBe('MAO_DE_OBRA');
    expect(r.ciclos).toHaveLength(2);
    expect(r.ciclos[0].duracaoMeses).toBe(2);
    expect(r.ciclos[1].duracaoMeses).toBe(1);
  });

  test('calcularKpisEMatriz e calcularReajusteCub retornam resultados consistentes', () => {
    const regs = [
      { ano: 2023, mes: 12, cubTotal: 1000 },
      { ano: 2024, mes: 1, cubTotal: 1010 },
      { ano: 2024, mes: 12, cubTotal: 1100 },
    ];
    const { kpis, variacaoAnual, matrizMesAno } = calcularKpisEMatriz(regs, 2024, 2024);
    expect(kpis.valorAtual.valor).toBe(1100);
    expect(variacaoAnual[0].variacaoPct).toBe(10); // 1100 vs dez/2023 (1000)
    expect(matrizMesAno[0].meses[1].varMensalPct).toBe(1); // 1010 vs dez/2023 (1000)

    const reaj = calcularReajusteCub(100000, 2000, 2500, 24);
    expect(reaj.fator).toBe(1.25);
    expect(reaj.valorCorrigido).toBe(125000);
    expect(reaj.variacaoPct).toBe(25);
  });
});

describe('Etapa 10 — Endpoints /api/cub-historico/*', () => {
  test('GET /filtros retorna estados (incluindo BR sintético), 19 projetos e 29 insumos', async () => {
    const t0 = Date.now();
    const res = await requestApp(server, { urlPath: '/api/cub-historico/filtros' });
    expect(Date.now() - t0).toBeLessThan(200);
    expect(res.status).toBe(200);
    expect(res.json.estados.some((e) => e.uf === 'GO')).toBe(true);
    expect(res.json.estados.some((e) => e.uf === 'SP')).toBe(true);
    expect(res.json.estados.some((e) => e.uf === 'BR' && e.sintetico)).toBe(true);
    expect(res.json.projetos.length).toBeGreaterThanOrEqual(15);
    expect(res.json.insumos).toHaveLength(29);
    expect(res.json.periodoGlobal.anoMin).toBe(2023);
    expect(res.json.periodoGlobal.anoMax).toBe(2025);
  });

  test('GET /serie suporta multi-estado, granularidade e ambos (desonerado)', async () => {
    const res = await requestApp(server, {
      urlPath: '/api/cub-historico/serie?estados=GO,SP&projetos=R1-N&desonerado=false&anoInicio=2023&anoFim=2025&granularidade=mensal',
    });
    expect(res.status).toBe(200);
    expect(res.json.series).toHaveLength(2);
    expect(res.json.series[0].pontos).toHaveLength(36);
    expect(res.json.series[0].pontos[0].indiceBase100).toBe(100);
    expect(res.json.kpis.valorAtual.valor).toBeGreaterThan(2000);
    expect(res.json.matrizMesAno).toHaveLength(3);

    const resAnual = await requestApp(server, {
      urlPath: '/api/cub-historico/serie?estados=GO&projetos=R1-N&desonerado=ambos&anoInicio=2023&anoFim=2025&granularidade=anual',
    });
    expect(resAnual.status).toBe(200);
    expect(resAnual.json.series).toHaveLength(2);
    expect(resAnual.json.series[0].pontos).toHaveLength(3);
  });

  test('GET /material-vs-mao-obra detecta 2 viradas, 3 ciclos e ignora mês sem composição', async () => {
    const res = await requestApp(server, {
      urlPath: '/api/cub-historico/material-vs-mao-obra?estado=GO&projeto=R1-N&desonerado=false&anoInicio=2023&anoFim=2025',
    });
    expect(res.status).toBe(200);
    expect(res.json.viradas).toHaveLength(2);
    expect(res.json.viradas[0].periodo).toBe('2024-01');
    expect(res.json.viradas[1].periodo).toBe('2025-01');
    expect(res.json.ciclos).toHaveLength(3);
    expect(res.json.ciclos[0].lider).toBe('MATERIAL');
    expect(res.json.ciclos[1].lider).toBe('MAO_DE_OBRA');
    expect(res.json.ciclos[2].lider).toBe('MATERIAL');

    const resDes = await requestApp(server, {
      urlPath: '/api/cub-historico/material-vs-mao-obra?estado=GO&projeto=R1-N&desonerado=true&anoInicio=2023&anoFim=2025',
    });
    expect(resDes.status).toBe(200);
    expect(resDes.json.totalMesesIgnoradosSemComposicao).toBe(1);
    expect(resDes.json.serie).toHaveLength(35);
  });

  test('GET /ranking ordena estados decrescente e calcula diferença vs Média Brasil', async () => {
    const res = await requestApp(server, {
      urlPath: '/api/cub-historico/ranking?mes=12&ano=2025&projeto=R1-N&desonerado=false',
    });
    expect(res.status).toBe(200);
    expect(res.json.totalEstados).toBe(2);
    expect(res.json.ranking[0].estado).toBe('SP');
    expect(res.json.ranking[1].estado).toBe('GO');
    expect(res.json.ranking[0].diffMediaBrasilPct).toBeGreaterThan(0);
    expect(res.json.ranking[1].diffMediaBrasilPct).toBeLessThan(0);
    expect(res.json.ranking[0].variacao12mPct).toBeGreaterThan(0);
  });

  test('GET /insumos/serie resolve PADRAO para material e modalidade correta para Pedreiro', async () => {
    const res = await requestApp(server, {
      urlPath: '/api/cub-historico/insumos/serie?insumos=4,26&estados=GO&modalidade=COM_ENCARGOS&anoInicio=2023&anoFim=2025',
    });
    expect(res.status).toBe(200);
    const sCimento = res.json.series.find((s) => s.insumoCodigo === 4);
    const sPedreiro = res.json.series.find((s) => s.insumoCodigo === 26);
    expect(sCimento.modalidadeEfetiva).toBe('PADRAO');
    expect(sPedreiro.modalidadeEfetiva).toBe('COM_ENCARGOS');
    expect(sPedreiro.resumo.precoInicial).toBe(24);
    expect(res.json.rankingInflacao29.length).toBeGreaterThanOrEqual(3);
  });

  test('GET /insumos/ranking-estadual compara Cimento entre SP e GO', async () => {
    const res = await requestApp(server, {
      urlPath: '/api/cub-historico/insumos/ranking-estadual?insumoCodigo=4&mes=12&ano=2025&modalidade=SEM_ENCARGOS',
    });
    expect(res.status).toBe(200);
    expect(res.json.modalidadeEfetiva).toBe('PADRAO');
    expect(res.json.ranking[0].estado).toBe('SP');
    expect(res.json.ranking[1].estado).toBe('GO');
  });

  test('POST /reajuste calcula corretamente e trata 400 / 404', async () => {
    const ok = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub-historico/reajuste',
      body: {
        valorOriginal: 100000,
        estado: 'GO',
        projeto: 'R1-N',
        desonerado: false,
        mesOrigem: 1,
        anoOrigem: 2023,
        mesDestino: 12,
        anoDestino: 2025,
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.json.valorCorrigido).toBeGreaterThan(100000);
    expect(ok.json.mesesDecorridos).toBe(35);
    expect(ok.json.formula).toContain('=');

    const bad = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub-historico/reajuste',
      body: { valorOriginal: -5, estado: 'GO', projeto: 'R1-N', mesOrigem: 1, anoOrigem: 2023, mesDestino: 12, anoDestino: 2025 },
    });
    expect(bad.status).toBe(400);

    const miss = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub-historico/reajuste',
      body: { valorOriginal: 100000, estado: 'GO', projeto: 'R1-N', mesOrigem: 1, anoOrigem: 2010, mesDestino: 12, anoDestino: 2025 },
    });
    expect(miss.status).toBe(404);
  });
});
