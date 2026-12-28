'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa14-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;

const prisma = require('../lib/prisma');
const app = require('../server');
const { seedProjetosPadrao } = require('../src/scripts/seedProjetosPadrao');

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, urlPath) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      { hostname: '127.0.0.1', port: addr.port, path: urlPath, method: 'GET' },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(raw); } catch { /* noop */ }
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on('error', reject);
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
  const projetos = await prisma.cubProjetoPadrao.findMany({ take: 2 });
  const p1 = projetos[0];
  const p2 = projetos[1] || projetos[0];

  const combinacoes = [
    { estado: 'GO', ano: 2026, mes: 1, desonerado: false },
    { estado: 'GO', ano: 2026, mes: 2, desonerado: true },
    { estado: 'GO', ano: 2025, mes: 12, desonerado: false },
    { estado: 'SP', ano: 2026, mes: 1, desonerado: false },
    { estado: 'MG', ano: 2024, mes: 6, desonerado: true },
  ];

  for (const c of combinacoes) {
    const mesRef = new Date(Date.UTC(c.ano, c.mes - 1, 1));
    await prisma.cubValor.create({
      data: {
        projetoPadraoId: p1.id,
        estado: c.estado,
        mesReferencia: mesRef,
        desonerado: c.desonerado,
        materiais: 1000,
        maoDeObra: 800,
        despesasAdministrativas: 100,
        equipamentos: 50,
        cubTotal: 1950,
      },
    });
    if (p2.id !== p1.id) {
      await prisma.cubValor.create({
        data: {
          projetoPadraoId: p2.id,
          estado: c.estado,
          mesReferencia: mesRef,
          desonerado: c.desonerado,
          materiais: 1100,
          maoDeObra: 900,
          despesasAdministrativas: 110,
          equipamentos: 60,
          cubTotal: 2170,
        },
      });
    }
  }

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 14 — GET /api/cub/estados-disponiveis paginado e compatível', () => {
  it('sem ?paginado=true mantém retorno em array plano (compatibilidade Calculadora CUB)', async () => {
    const res = await requestApp(server, '/api/cub/estados-disponiveis');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.json)).toBe(true);
    expect(res.json.length).toBe(5);
    expect(res.json[0]).toHaveProperty('estado');
    expect(res.json[0]).toHaveProperty('mesReferencia');
    expect(res.json[0]).toHaveProperty('desonerado');
    expect(res.json[0]).toHaveProperty('totalProjetos');
  });

  it('com ?paginado=true pagina resultados e devolve metadados + opções de filtro', async () => {
    const p1 = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&limit=2&page=1');
    expect(p1.status).toBe(200);
    expect(p1.json.total).toBe(5);
    expect(p1.json.page).toBe(1);
    expect(p1.json.limit).toBe(2);
    expect(p1.json.totalPages).toBe(3);
    expect(p1.json.itens.length).toBe(2);
    expect(p1.json.estadosDisponiveis).toEqual(['GO', 'MG', 'SP']);
    expect(p1.json.anosDisponiveis).toEqual([2026, 2025, 2024]);

    const p3 = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&limit=2&page=3');
    expect(p3.status).toBe(200);
    expect(p3.json.page).toBe(3);
    expect(p3.json.itens.length).toBe(1);
  });

  it('filtra por estado, ano e desonerado combinados', async () => {
    const byUf = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&estado=GO');
    expect(byUf.status).toBe(200);
    expect(byUf.json.total).toBe(3);
    expect(byUf.json.itens.every((i) => i.estado === 'GO')).toBe(true);

    const byAno = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&ano=2026');
    expect(byAno.status).toBe(200);
    expect(byAno.json.total).toBe(3);

    const byDeson = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&estado=GO&desonerado=true');
    expect(byDeson.status).toBe(200);
    expect(byDeson.json.total).toBe(1);
    expect(byDeson.json.itens[0].desonerado).toBe(true);

    const vazio = await requestApp(server, '/api/cub/estados-disponiveis?paginado=true&estado=AC');
    expect(vazio.status).toBe(200);
    expect(vazio.json.total).toBe(0);
    expect(vazio.json.totalPages).toBe(1);
    expect(vazio.json.itens).toEqual([]);
  });
});
