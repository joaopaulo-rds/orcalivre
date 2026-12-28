'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa13-test-'));
const tmpDbPath = path.join(tmpDir, 'test-etapa13.db');
const tmpSyncPath = path.join(tmpDir, '.mcp-sync.json');

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.ORCALIVRE_SYNC_SIGNAL_PATH = tmpSyncPath;
process.env.CUB_DATA_DIR = path.join(tmpDir, 'dados-cub');
process.env.UPLOAD_TEMP_DIR = path.join(tmpDir, 'uploads-temp');

const prisma = require('../lib/prisma');
const app = require('../server');
const authRouter = require('../routes/auth');
const clientesService = require('../services/clientesService');
const orcamentosService = require('../services/orcamentosService');
const basePropriaService = require('../services/basePropriaService');
const cronogramaService = require('../services/cronogramaService');
const analiseOrcamentoService = require('../services/analiseOrcamentoService');

function waitSseEvent(port, urlPath, triggerFn, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { hostname: '127.0.0.1', port, path: urlPath, headers: { Accept: 'text/event-stream' } },
      (res) => {
        let buffer = '';
        let triggered = false;

        const timer = setTimeout(() => {
          req.destroy();
          reject(new Error(`Timeout aguardando evento SSE mcp-sync. Buffer: ${buffer}`));
        }, timeoutMs);

        res.on('data', (chunk) => {
          buffer += chunk.toString('utf8');
          if (!triggered && buffer.includes('event: connected')) {
            triggered = true;
            setTimeout(() => triggerFn(), 100);
          }
          if (buffer.includes('event: mcp-sync')) {
            clearTimeout(timer);
            const match = buffer.match(/event: mcp-sync\r?\ndata: (.+)/);
            const data = match ? JSON.parse(match[1]) : null;
            req.destroy();
            resolve(data);
          }
        });
      }
    );
    req.on('error', (err) => {
      if (err.code === 'ECONNRESET') return;
      reject(err);
    });
  });
}

describe('Etapa 13 — SQLite WAL, backend/services compartilhados e Live Sync SSE', () => {
  let instancia;
  let empresaId;

  beforeAll(async () => {
    instancia = await app.iniciarServidor({ port: 0, host: '127.0.0.1' });
    const emp = await authRouter.garantirEmpresaLocal();
    empresaId = emp.id;

    // Seed mínimo SINAPI para testes
    await prisma.composicao.create({
      data: {
        codigoSinapi: '99111',
        descricao: 'ALVENARIA DE VEDACAO DE BLOCOS CERAMICOS 9X19X19CM',
        unidade: 'M2',
        classificacao: 'PAREDES',
        mesReferencia: 11,
        anoReferencia: 2026,
        ativo: true,
        precos: {
          create: [
            { uf: 'GO', desonerado: false, precoUnitario: 95.5 },
            { uf: 'SP', desonerado: false, precoUnitario: 100.0 },
          ],
        },
        itens: {
          create: [
            { itemTipo: 'INSUMO', itemCodigo: '00004750', itemDescricao: 'PEDREIRO COM ENCARGOS COMPLEMENTARES', unidade: 'H', coeficiente: 1.1 },
            { itemTipo: 'INSUMO', itemCodigo: '00007271', itemDescricao: 'BLOCO CERAMICO 9X19X19CM', unidade: 'UN', coeficiente: 25 },
          ],
        },
      },
    });
    await prisma.insumo.createMany({
      data: [
        { codigo: '00004750', descricao: 'PEDREIRO COM ENCARGOS COMPLEMENTARES', unidade: 'H', fonte: 'SINAPI', ativo: true },
        { codigo: '00007271', descricao: 'BLOCO CERAMICO 9X19X19CM', unidade: 'UN', fonte: 'SINAPI', ativo: true },
      ],
    });
    const ped = await prisma.insumo.findFirst({ where: { codigo: '00004750' } });
    const blo = await prisma.insumo.findFirst({ where: { codigo: '00007271' } });
    await prisma.insumoPreco.createMany({
      data: [
        { insumoId: ped.id, uf: 'GO', desonerado: false, precoUnitario: 28.0 },
        { insumoId: blo.id, uf: 'GO', desonerado: false, precoUnitario: 1.5 },
      ],
    });
  }, 30000);

  afterAll(async () => {
    if (instancia) await instancia.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore Windows handle delay */ }
  });

  test('SQLite está em WAL mode com busy_timeout >= 5000', async () => {
    const base = prisma.getBaseClient();
    const jm = await base.$queryRawUnsafe('PRAGMA journal_mode;');
    const bt = await base.$queryRawUnsafe('PRAGMA busy_timeout;');
    expect(String(jm[0].journal_mode).toLowerCase()).toBe('wal');
    expect(Number(bt[0].timeout)).toBeGreaterThanOrEqual(5000);
  });

  test('Fluxo de serviços: cliente -> orçamento PCI -> Base Própria -> lote -> BDI TCU -> Curva ABC -> cronograma', async () => {
    const cliente = await clientesService.criarCliente(empresaId, {
      nome: 'João Silva Teste',
      tipoObra: 'CASA',
    });
    expect(cliente.id).toBeTruthy();

    const orc = await orcamentosService.criarOrcamento(empresaId, {
      nome: 'Casa Térrea 120m²',
      clienteId: cliente.id,
      tipoObra: 'CASA',
      estado: 'GO',
      desonerado: false,
      tipoPCI: true,
      areaM2: 120,
      bdiTcu: { perfil: 'construcao_edificios' },
    });
    expect(orc.capitulos).toHaveLength(20);
    // ((1 + 0.04 + 0.004 + 0.004 + 0.0127) * 1.0123 * 1.074) / (1 - 0.0665) - 1 = 23.54%
    expect(Number(orc.bdiPercentual)).toBeCloseTo(23.54, 2);

    const bp = await basePropriaService.criarComposicaoBasePropria(empresaId, {
      descricao: 'Muro de arrimo customizado',
      unidade: 'M2',
      insumos: [
        { descricao: 'Concreto usinado', unidade: 'M3', coeficiente: 0.25, precoUnitario: 420, tipo: 'MATERIAL' },
        { descricao: 'Pedreiro', unidade: 'H', coeficiente: 2, precoUnitario: 28, tipo: 'MAO_DE_OBRA' },
      ],
    });
    expect(bp.codigo).toMatch(/^BP-\d{4}$/);
    expect(Number(bp.precoUnitario)).toBeCloseTo(161, 2);

    const lote = await orcamentosService.adicionarItensEmLote(empresaId, orc.id, [
      { capituloCodigo: '04', codigo: '99111', quantidade: 50 },
      { capituloDescricao: 'OUTROS', codigo: bp.codigo, quantidade: 10 },
      { capituloCodigo: '01', origem: 'MANUAL', descricao: 'Placa da obra', unidade: 'UN', quantidade: 1, precoUnitario: 850 },
    ]);
    expect(lote.adicionados).toBe(3);
    expect(lote.totais.totalSemBdi).toBeCloseTo(50 * 95.5 + 10 * 161 + 850, 2);

    // Bloqueia código SINAPI inexistente
    await expect(
      orcamentosService.adicionarItensEmLote(empresaId, orc.id, [
        { capituloCodigo: '04', codigo: '99999999', quantidade: 10 },
      ])
    ).rejects.toThrow(/não encontrado/i);

    // Bloqueia remoção de capítulo nível 1
    await expect(
      orcamentosService.removerItemOrcamento(empresaId, orc.id, orc.capitulos[0].id, { apenasNivel3: true })
    ).rejects.toThrow(/nível 3/i);

    // Atualiza BDI TCU para reforma
    const bdiRes = await orcamentosService.atualizarBdiOrcamento(empresaId, orc.id, {
      tcu: { perfil: 'reforma' },
    });
    expect(bdiRes.bdiDetalhes.perfil).toBe('reforma');
    expect(bdiRes.totais.totalComBdi).toBeGreaterThan(bdiRes.totais.totalSemBdi);

    // Curva ABC e resumo
    const analise = await analiseOrcamentoService.obterCurvaAbcEResumo(empresaId, orc.id);
    expect(analise.curvaAbcOrcamento.itens).toHaveLength(3);
    expect(analise.curvaAbcMateriais.itens.length).toBeGreaterThan(0);

    // Cronograma automático com desembolso mensal
    const crono = await cronogramaService.gerarCronogramaAutomatico(empresaId, orc.id, {
      dataInicio: '2027-03-01',
      jornadaHoras: 8,
    });
    expect(crono.ok).toBe(true);
    expect(crono.resumoFinanceiro.desembolsoMensal.length).toBeGreaterThan(0);
    expect(crono.resumoFinanceiro.mesMaiorDesembolso).toBeTruthy();
  });

  test('GET /api/config expõe mcpSyncEnabled=true e SSE recebe evento mcp-sync', async () => {
    const port = instancia.port;
    const cfg = await new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path: '/api/config' }, (res) => {
        let raw = '';
        res.on('data', c => { raw += c; });
        res.on('end', () => resolve(JSON.parse(raw)));
      }).on('error', reject);
    });
    expect(cfg.mcpSyncEnabled).toBe(true);

    const payloadRecebido = await waitSseEvent(port, '/api/config/eventos-sync', () => {
      fs.writeFileSync(
        tmpSyncPath,
        JSON.stringify({
          id: 'evt-teste-1',
          timestamp: new Date().toISOString(),
          entidade: 'orcamento',
          orcamentoId: '00000000-0000-4000-8000-000000000001',
          acao: 'itens_adicionados',
          resumo: '3 itens adicionados via IA (MCP)',
        }),
        'utf8'
      );
    });
    expect(payloadRecebido).toBeTruthy();
    expect(payloadRecebido.id).toBe('evt-teste-1');
    expect(payloadRecebido.resumo).toContain('IA (MCP)');
  });
});
