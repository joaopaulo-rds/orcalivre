'use strict';
const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-mcp-test-'));
const dbPath = path.join(tmpRoot, 'mcp-test.db');
const syncPath = path.join(tmpRoot, '.mcp-sync.json');
const backendDir = path.resolve(__dirname, '..', '..', 'backend');
const mcpScript = path.resolve(__dirname, '..', 'index.js');

after(() => {
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch { /* ignore Windows handle delay on tmp */ }
});

function criarClienteMcpStdio(extraEnv = {}) {
  const child = spawn(process.execPath, [mcpScript], {
    env: {
      ...process.env,
      ORCALIVRE_DB_PATH: dbPath,
      ORCALIVRE_BACKEND_DIR: backendDir,
      ORCALIVRE_SYNC_SIGNAL_PATH: syncPath,
      ...extraEnv,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let nextId = 1;
  let buffer = '';
  let stderr = '';
  const pending = new Map();

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const linha = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!linha) continue;
      let msg;
      try {
        msg = JSON.parse(linha);
      } catch (err) {
        for (const [, p] of pending) p.reject(new Error(`stdout poluído (não-JSON): ${linha}`));
        pending.clear();
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      }
    }
  });

  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  function sendRaw(obj) {
    child.stdin.write(`${JSON.stringify(obj)}\n`);
  }

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout em ${method}. stderr: ${stderr.slice(0, 400)}`));
      }, 20000);
      pending.set(id, {
        resolve: (val) => { clearTimeout(timer); resolve(val); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      });
      sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  }

  async function callTool(name, args = {}) {
    const res = await request('tools/call', { name, arguments: args });
    const text = res?.content?.[0]?.text ?? '';
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { isError: Boolean(res?.isError), text, json };
  }

  async function close() {
    await new Promise((resolve) => {
      const t = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        resolve();
      }, 3000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
      try { child.stdin.end(); } catch { /* ignore */ }
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
    });
  }

  return { child, request, sendRaw, callTool, close, getStderr: () => stderr };
}

async function seedSinapiECub() {
  process.env.APP_MODE = 'desktop';
  process.env.SQLITE_DB_PATH = dbPath;
  process.env.DATABASE_URL = `file:${dbPath.replace(/\\/g, '/')}`;
  const prisma = require(path.join(backendDir, 'lib', 'prisma'));
  await prisma.inicializarBanco();
  const { seedProjetosPadrao } = require(path.join(backendDir, 'src', 'scripts', 'seedProjetosPadrao'));
  const { seedCubInsumos } = require(path.join(backendDir, 'src', 'scripts', 'seedCubInsumos'));
  if ((await prisma.cubProjetoPadrao.count()) === 0) await seedProjetosPadrao(prisma, { silencioso: true });
  if ((await prisma.cubInsumo.count()) === 0) await seedCubInsumos(prisma, { silencioso: true });

  await prisma.composicao.create({
    data: {
      codigoSinapi: '88309',
      descricao: 'ALVENARIA BLOCO CERAMICO 9X19X19CM ARGAMASSA',
      unidade: 'M2',
      classificacao: 'PAREDES',
      mesReferencia: 11,
      anoReferencia: 2026,
      ativo: true,
      precos: { create: [{ uf: 'GO', desonerado: false, precoUnitario: 90.0 }] },
      itens: {
        create: [
          { itemTipo: 'INSUMO', itemCodigo: '1111', itemDescricao: 'PEDREIRO HORISTA', unidade: 'H', coeficiente: 1.0 },
          { itemTipo: 'INSUMO', itemCodigo: '2222', itemDescricao: 'BLOCO CERAMICO 9X19X19', unidade: 'UN', coeficiente: 25 },
        ],
      },
    },
  });
  await prisma.insumo.createMany({
    data: [
      { codigo: '1111', descricao: 'PEDREIRO HORISTA', unidade: 'H', fonte: 'SINAPI', ativo: true },
      { codigo: '2222', descricao: 'BLOCO CERAMICO 9X19X19', unidade: 'UN', fonte: 'SINAPI', ativo: true },
    ],
  });
  const i1 = await prisma.insumo.findFirst({ where: { codigo: '1111' } });
  const i2 = await prisma.insumo.findFirst({ where: { codigo: '2222' } });
  await prisma.insumoPreco.createMany({
    data: [
      { insumoId: i1.id, uf: 'GO', desonerado: false, precoUnitario: 25.0 },
      { insumoId: i2.id, uf: 'GO', desonerado: false, precoUnitario: 1.4 },
    ],
  });

  const proj = await prisma.cubProjetoPadrao.findFirst({ where: { codigo: 'R1-N' } });
  const insCim = await prisma.cubInsumo.findFirst({ where: { codigo: 4 } });
  await prisma.cubValor.createMany({
    data: [
      {
        estado: 'GO',
        projetoPadraoId: proj.id,
        mesReferencia: new Date(Date.UTC(2025, 0, 1)),
        desonerado: false,
        materiais: 1200,
        maoDeObra: 1000,
        despesasAdministrativas: 100,
        equipamentos: 50,
        cubTotal: 2350,
        possuiComposicao: true,
      },
      {
        estado: 'GO',
        projetoPadraoId: proj.id,
        mesReferencia: new Date(Date.UTC(2026, 0, 1)),
        desonerado: false,
        materiais: 1300,
        maoDeObra: 1100,
        despesasAdministrativas: 110,
        equipamentos: 60,
        cubTotal: 2570,
        possuiComposicao: true,
      },
    ],
  });
  await prisma.cubInsumoPreco.create({
    data: {
      estado: 'GO',
      insumoId: insCim.id,
      mesReferencia: new Date(Date.UTC(2026, 0, 1)),
      modalidade: 'PADRAO',
      precoMediano: 38.5,
    },
  });

  await prisma.disconnectPrisma();
}

describe('OrçaLivre MCP Server (stdio)', () => {
  it('executa handshake, fluxo completo de 19 tools, emite .mcp-sync.json e bloqueia ações perigosas', async () => {
    await seedSinapiECub();
    const client = criarClienteMcpStdio({ ORCALIVRE_MCP_READONLY: 'false' });

    try {
      const init = await client.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test-runner', version: '1.0.0' },
      });
      assert.equal(init.serverInfo.name, 'orcalivre');
      client.sendRaw({ jsonrpc: '2.0', method: 'notifications/initialized' });

      const listaTools = await client.request('tools/list');
      const nomes = listaTools.tools.map((t) => t.name);
      assert.equal(nomes.length, 19);

      // Nenhuma tool destrutiva pode existir
      for (const proibida of ['excluir_orcamento', 'excluir_cliente', 'excluir_medicao', 'restaurar_backup', 'sql']) {
        assert.equal(nomes.includes(proibida), false, `Tool proibida encontrada: ${proibida}`);
      }

      // 1. Criar cliente
      const rCli = await client.callTool('criar_cliente', { nome: 'Construtora MCP Ltda', tipoObra: 'CASA' });
      assert.equal(rCli.isError, false, rCli.text);
      const clienteId = rCli.json.id;
      assert.ok(fs.existsSync(syncPath), '.mcp-sync.json deve ser emitido após escrita');

      // 2. Criar orçamento PCI
      const rOrc = await client.callTool('criar_orcamento', {
        nome: 'Residência MCP 120m²',
        clienteId,
        estado: 'GO',
        desonerado: false,
        tipoPCI: true,
        areaM2: 120,
      });
      assert.equal(rOrc.isError, false, rOrc.text);
      const orcId = rOrc.json.id;
      assert.equal(rOrc.json.capitulos.length, 20);

      // 3. Buscar e detalhar SINAPI
      const rSin = await client.callTool('buscar_sinapi', { busca: 'alvenaria', uf: 'GO', desonerado: false });
      assert.equal(rSin.isError, false, rSin.text);
      assert.equal(rSin.json.data[0].codigoSinapi, '88309');

      const rDet = await client.callTool('detalhar_composicao_sinapi', { codigo: '88309', uf: 'GO', desonerado: false });
      assert.equal(rDet.isError, false, rDet.text);
      assert.equal(rDet.json.itens.length, 2);

      // 4. Criar e consultar Base Própria
      const rBp = await client.callTool('criar_composicao_base_propria', {
        descricao: 'Muro de arrimo próprio',
        unidade: 'M2',
        insumos: [{ descricao: 'Concreto', unidade: 'M3', coeficiente: 0.2, precoUnitario: 500 }],
      });
      assert.equal(rBp.isError, false, rBp.text);
      assert.match(rBp.json.codigo, /^BP-\d{4}$/);

      const rBpList = await client.callTool('listar_base_propria', { busca: 'arrimo' });
      assert.equal(rBpList.json.composicoes.length, 1);

      const rBpDet = await client.callTool('detalhar_base_propria', { idOuCodigo: rBp.json.codigo });
      assert.equal(rBpDet.json.codigo, rBp.json.codigo);

      // 5. Adicionar capítulo e itens em lote
      const rCap = await client.callTool('adicionar_capitulo', { orcamentoId: orcId, descricao: 'SERVIÇOS EXTRAS' });
      assert.equal(rCap.isError, false, rCap.text);

      const rLote = await client.callTool('adicionar_itens_em_lote', {
        orcamentoId: orcId,
        itens: [
          { capituloCodigo: '04', codigo: '88309', quantidade: 40 },
          { capituloId: rCap.json.id, codigo: rBp.json.codigo, quantidade: 5 },
          { capituloCodigo: '01', origem: 'MANUAL', descricao: 'Ligação provisória', unidade: 'VB', quantidade: 1, precoUnitario: 500 },
        ],
      });
      assert.equal(rLote.isError, false, rLote.text);
      assert.equal(rLote.json.adicionados, 3);
      assert.equal(rLote.json.totais.totalSemBdi, 40 * 90 + 5 * 100 + 500);

      // Código SINAPI inexistente deve falhar
      const rFake = await client.callTool('adicionar_itens_em_lote', {
        orcamentoId: orcId,
        itens: [{ capituloCodigo: '04', codigo: '00000000', quantidade: 1 }],
      });
      assert.equal(rFake.isError, true);

      // 6. Atualizar item
      const itemManualId = rLote.json.itens[2].id;
      const rUpdItem = await client.callTool('atualizar_item_orcamento', {
        orcamentoId: orcId,
        itemId: itemManualId,
        quantidade: 2,
      });
      assert.equal(rUpdItem.isError, false, rUpdItem.text);
      assert.equal(rUpdItem.json.totais.totalSemBdi, 40 * 90 + 5 * 100 + 1000);

      // 7. Atualizar BDI TCU
      const rBdi = await client.callTool('atualizar_bdi_orcamento', {
        orcamentoId: orcId,
        tcu: { perfil: 'construcao_edificios' },
      });
      assert.equal(rBdi.isError, false, rBdi.text);
      assert.ok(rBdi.json.bdiPercentual > 20);

      // 8. Bloquear remoção de capítulo e permitir remoção de item nível 3
      const rRemCap = await client.callTool('remover_item_orcamento', {
        orcamentoId: orcId,
        itemId: rCap.json.id,
      });
      assert.equal(rRemCap.isError, true);

      const rRemItem = await client.callTool('remover_item_orcamento', {
        orcamentoId: orcId,
        itemId: itemManualId,
      });
      assert.equal(rRemItem.isError, false, rRemItem.text);

      // 9. Gerar cronograma automático
      const rCrono = await client.callTool('gerar_cronograma_automatico', {
        orcamentoId: orcId,
        dataInicio: '2027-03-01',
        jornadaHoras: 8,
      });
      assert.equal(rCrono.isError, false, rCrono.text);
      assert.ok(rCrono.json.resumoFinanceiro.mesMaiorDesembolso);

      // 10. Curva ABC e resumo + obter_orcamento
      const rAbc = await client.callTool('obter_curva_abc_e_resumo', { orcamentoId: orcId });
      assert.equal(rAbc.isError, false, rAbc.text);
      assert.equal(rAbc.json.curvaAbcOrcamento.itens.length, 2);

      const rObt = await client.callTool('obter_orcamento', { orcamentoId: orcId });
      assert.equal(rObt.isError, false, rObt.text);
      assert.equal(rObt.json.id, orcId);

      // 11. Histórico CUB e Insumos
      const rCub = await client.callTool('consultar_historico_cub', {
        estados: ['GO'],
        projetos: ['R1-N'],
        anoInicio: 2025,
        anoFim: 2026,
      });
      assert.equal(rCub.isError, false, rCub.text);
      assert.equal(rCub.json.series[0].pontos.length, 2);

      const rIns = await client.callTool('consultar_historico_insumos_cub', {
        insumos: [4],
        estados: ['GO'],
        anoInicio: 2026,
        anoFim: 2026,
      });
      assert.equal(rIns.isError, false, rIns.text);
      assert.equal(rIns.json.series[0].resumo.precoFinal, 38.5);
    } finally {
      await client.close();
    }
  });

  it('ORCALIVRE_MCP_READONLY=true oculta todas as tools de escrita', async () => {
    const client = criarClienteMcpStdio({ ORCALIVRE_MCP_READONLY: 'true' });
    try {
      await client.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'readonly-test', version: '1.0.0' },
      });
      client.sendRaw({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const lista = await client.request('tools/list');
      const nomes = lista.tools.map((t) => t.name);
      assert.equal(nomes.length, 10);
      assert.equal(nomes.includes('criar_orcamento'), false);
      assert.equal(nomes.includes('adicionar_itens_em_lote'), false);
      assert.equal(nomes.includes('listar_orcamentos'), true);
      assert.equal(nomes.includes('buscar_sinapi'), true);
    } finally {
      await client.close();
    }
  });
});
