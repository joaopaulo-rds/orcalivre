'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Banco SQLite isolado para testes da Etapa 5
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa5-test-'));
const tmpDbPath = path.join(tmpDir, 'test-etapa5.db');

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.CUB_DATA_DIR = path.join(tmpDir, 'dados-cub');
process.env.UPLOAD_TEMP_DIR = path.join(tmpDir, 'uploads-temp');
delete process.env.SERVE_FRONTEND_DIR;

const prisma = require('../lib/prisma');
const app = require('../server');
const { gerarNomeArquivoOrcamento } = require('../lib/orcamentoArquivo');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null, rawBody = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    let payload = null;
    const reqHeaders = { ...headers };

    if (rawBody !== null) {
      payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
      if (!reqHeaders['Content-Length']) {
        reqHeaders['Content-Length'] = payload.length;
      }
    } else if (body !== null) {
      payload = Buffer.from(JSON.stringify(body), 'utf8');
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      if (!reqHeaders['Content-Length']) {
        reqHeaders['Content-Length'] = payload.length;
      }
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
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      },
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function buildMultipart({ fields = {}, fileField = 'arquivo', filename = 'obra.orcalivre', content = '' }) {
  const boundary = `----OrcaLivreTestBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;
  const partes = [];

  for (const [k, v] of Object.entries(fields)) {
    partes.push(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${k}"\r\n\r\n` +
      `${String(v)}\r\n`
    );
  }

  partes.push(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fileField}"; filename="${filename}"\r\n` +
    `Content-Type: application/json; charset=utf-8\r\n\r\n` +
    `${content}\r\n`
  );
  partes.push(`--${boundary}--\r\n`);

  const body = Buffer.from(partes.join(''), 'utf8');
  return {
    body,
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': body.length,
    },
  };
}

describe('Etapa 5 — Compartilhamento de Orçamento Editável (.orcalivre)', () => {
  let instancia;
  let clienteOriginal;
  let compOriginal;
  let orcOriginal;
  let arquivoExportadoJson;
  let arquivoExportadoRaw;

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

  test('Helper gerarNomeArquivoOrcamento sanitiza acentos e caracteres especiais', () => {
    expect(gerarNomeArquivoOrcamento('Casa Residência — João & Maria', '2026-0001'))
      .toBe('casa-residencia-joao-maria-2026-0001.orcalivre');
    expect(gerarNomeArquivoOrcamento('Obra Sem Número', null))
      .toBe('obra-sem-numero.orcalivre');
  });

  test('Round-trip completo: exportar e importar orçamento (modo criar) preserva totais, Base Própria (sem colisão) e cronograma', async () => {
    // 1. Criar cliente
    const cliRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/clientes',
      body: {
        nome: 'Construtora Alvorada S/A',
        cnpjCpf: '12.345.678/0001-90',
        email: 'contato@alvorada.com.br',
        telefone: '(62) 3333-4444',
        celular: '(62) 99999-8888',
        endereco: 'Av. Brasil, 100 - Goiânia/GO',
        tipoObra: 'CASA',
      },
    });
    expect(cliRes.status).toBe(201);
    clienteOriginal = cliRes.json;

    // 2. Criar composição na Base Própria com 2 insumos (deve receber BP-0001)
    const bpRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/base-propria',
      body: {
        descricao: 'Execução de parede estrutural personalizada',
        unidade: 'M2',
        precoUnitario: 120.5,
        observacoes: 'Composição própria de teste',
        insumos: [
          { codigo: '00001', tipo: 'MATERIAL', descricao: 'Bloco estrutural 14x19x39', unidade: 'UN', coeficiente: 12.5, precoUnitario: 4.5 },
          { codigo: '88309', tipo: 'MAO_DE_OBRA', descricao: 'Pedreiro com encargos', unidade: 'H', coeficiente: 1.8, precoUnitario: 35.7 },
        ],
      },
    });
    expect(bpRes.status).toBe(201);
    compOriginal = bpRes.json;
    expect(compOriginal.codigo).toBe('BP-0001');

    // 3. Criar orçamento completo
    const bdiDetalhesJson = JSON.stringify({
      perfil: 'construcao_edificios',
      ac: 4, s: 0.4, g: 0.4, r: 1.27, df: 1.23, l: 7.4,
      pis: 0.65, cofins: 3.0, iss: 3.0, cprb: 0, tributos: 6.65,
    });

    const orcRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: {
        nome: 'Residência Parque das Águas',
        clienteId: clienteOriginal.id,
        tipoObra: 'CASA',
        estado: 'GO',
        desonerado: false,
        bdiPercentual: 23.45,
        bdiDetalhesJson,
        areaM2: 185.5,
        enderecoObra: 'Rua dos Ipês, Quadra 12',
        observacoes: 'Preços baseados em referência SINAPI.\nPrazo sujeito às chuvas.',
        validadeDias: 45,
        condicoesPagamento: '30% entrada + medições mensais',
        prazoExecucao: '8 meses',
      },
    });
    expect(orcRes.status).toBe(201);
    orcOriginal = orcRes.json;

    // 4. Criar 2 capítulos e 2 itens (1 SINAPI + 1 Base Própria BP-0001)
    const cap1 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOriginal.id}/itens`,
      body: { nivel: 1, codigo: '01', descricao: '01 - FUNDAÇÃO' },
    })).json;
    const cap2 = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOriginal.id}/itens`,
      body: { nivel: 1, codigo: '02', descricao: '02 - PAREDES E PAINÉIS' },
    })).json;

    const itemSinapi = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOriginal.id}/itens`,
      body: {
        nivel: 3,
        parentId: cap1.id,
        codigo: '93358',
        descricao: 'ESCAVAÇÃO MANUAL DE VALA',
        unidade: 'M3',
        quantidade: 25,
        precoUnitario: 60.0,
      },
    });
    expect(itemSinapi.status).toBe(201);

    const itemBP = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcOriginal.id}/itens`,
      body: {
        nivel: 3,
        parentId: cap2.id,
        codigo: compOriginal.codigo,
        descricao: compOriginal.descricao,
        unidade: compOriginal.unidade,
        quantidade: 100,
        precoUnitario: 120.5,
      },
    });
    expect(itemBP.status).toBe(201);

    // 5. Criar cronograma com nível 1 (capítulo) e nível 2 (serviços, um usando BP-0001)
    const tarefaCap = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/cronograma',
      body: {
        orcamentoId: orcOriginal.id,
        nivel: 1,
        ordem: 0,
        nome: '02 - PAREDES E PAINÉIS',
        dataInicio: '2027-01-10',
        dataFim: '2027-01-25',
        duracaoDias: 15,
        jornadaHoras: 8,
        percentConcluido: 20,
      },
    });
    expect(tarefaCap.status).toBe(201);

    const equipeJson = JSON.stringify([{ funcao: 'Pedreiro', quantidade: 2 }, { funcao: 'Servente', quantidade: 2 }]);
    const tarefaSrv = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/cronograma',
      body: {
        orcamentoId: orcOriginal.id,
        nivel: 2,
        parentId: tarefaCap.json.id,
        ordem: 0,
        nome: compOriginal.descricao,
        codigoSinapi: compOriginal.codigo,
        unidade: 'M2',
        quantidade: 100,
        horasTotaisMO: 180,
        jornadaHoras: 8,
        duracaoDias: 12,
        dataInicio: '2027-01-10',
        dataFim: '2027-01-22',
        percentConcluido: 35,
        predecessoras: '1.1TI',
        equipe: equipeJson,
      },
    });
    expect(tarefaSrv.status).toBe(201);

    // Buscar orçamento original atualizado para conferir totais
    const detalheOrig = (await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${orcOriginal.id}`,
    })).json;
    expect(Number(detalheOrig.totalSemBdi)).toBeCloseTo(13550, 2); // 25*60 + 100*120.5

    // 6. Exportar .orcalivre
    const expRes = await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${orcOriginal.id}/exportar-arquivo`,
    });
    expect(expRes.status).toBe(200);
    expect(expRes.headers['content-type']).toMatch(/application\/json/i);
    expect(expRes.headers['content-disposition']).toMatch(/\.orcalivre"/);

    arquivoExportadoRaw = expRes.raw;
    arquivoExportadoJson = expRes.json;

    expect(arquivoExportadoJson.formato).toBe('orcalivre-orcamento');
    expect(arquivoExportadoJson.versaoSchema).toBe(1);
    expect(arquivoExportadoJson.orcamento.nome).toBe('Residência Parque das Águas');
    expect(arquivoExportadoJson.orcamento.bdiDetalhesJson).toBe(bdiDetalhesJson);
    expect(arquivoExportadoJson.cliente.nome).toBe('Construtora Alvorada S/A');
    expect(arquivoExportadoJson.basePropria).toHaveLength(1);
    expect(arquivoExportadoJson.basePropria[0].codigoOriginal).toBe('BP-0001');
    expect(arquivoExportadoJson.basePropria[0].insumos).toHaveLength(2);
    expect(arquivoExportadoJson.cronograma).toHaveLength(2);

    // 7. Importar via JSON (modo criar)
    const impRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: {
        arquivo: arquivoExportadoJson,
        modoCliente: 'criar',
      },
    });
    expect(impRes.status).toBe(201);
    const { orcamento: orcImp, resumo } = impRes.json;

    expect(orcImp.numeroOrcamento).not.toBe(detalheOrig.numeroOrcamento);
    expect(orcImp.status).toBe('RASCUNHO');
    expect(orcImp.clienteId).not.toBe(clienteOriginal.id);
    expect(orcImp.cliente.nome).toBe('Construtora Alvorada S/A');
    expect(Number(orcImp.totalSemBdi)).toBeCloseTo(Number(detalheOrig.totalSemBdi), 2);
    expect(Number(orcImp.totalComBdi)).toBeCloseTo(Number(detalheOrig.totalComBdi), 2);
    expect(orcImp.bdiDetalhesJson).toBe(bdiDetalhesJson);
    expect(orcImp.validadeDias).toBe(45);
    expect(orcImp.condicoesPagamento).toBe('30% entrada + medições mensais');
    expect(orcImp.prazoExecucao).toBe('8 meses');
    expect(orcImp.observacoes).toBe('Preços baseados em referência SINAPI.\nPrazo sujeito às chuvas.');

    expect(resumo.capitulos).toBe(2);
    expect(resumo.itens).toBe(2);
    expect(resumo.composicoesPropriasCriadas).toBe(1);
    expect(resumo.tarefasCronograma).toBe(2);
    expect(resumo.clienteCriado).toBe(true);
    expect(resumo.mapaCodigosBasePropria['BP-0001']).toBe('BP-0002');

    // Verificar que BP-0001 permanece intacta e BP-0002 foi criada com 2 insumos
    const bp1Check = await prisma.basePropiaComposicao.findFirst({
      where: { codigo: 'BP-0001' },
      include: { insumos: true },
    });
    const bp2Check = await prisma.basePropiaComposicao.findFirst({
      where: { codigo: 'BP-0002' },
      include: { insumos: true },
    });
    expect(bp1Check).not.toBeNull();
    expect(bp2Check).not.toBeNull();
    expect(bp2Check.descricao).toBe(compOriginal.descricao);
    expect(bp2Check.insumos).toHaveLength(2);

    // Verificar itens importados e remapeamento de BP-0001 -> BP-0002
    const detalheImp = (await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${orcImp.id}`,
    })).json;
    const itensN3 = detalheImp.itens.filter((i) => i.nivel === 3);
    expect(itensN3).toHaveLength(2);
    const sinapiImp = itensN3.find((i) => i.codigo === '93358');
    const bpImp = itensN3.find((i) => i.codigo === 'BP-0002');
    expect(sinapiImp).toBeDefined();
    expect(Number(sinapiImp.quantidade)).toBe(25);
    expect(Number(sinapiImp.precoUnitario)).toBe(60);
    expect(Number(sinapiImp.total)).toBe(1500);
    expect(bpImp).toBeDefined();
    expect(Number(bpImp.quantidade)).toBe(100);
    expect(Number(bpImp.precoUnitario)).toBe(120.5);
    expect(Number(bpImp.total)).toBe(12050);

    // Verificar cronograma importado com parentId e codigoSinapi remapeados
    const cronImp = (await requestApp(instancia.server, {
      urlPath: `/api/cronograma/${orcImp.id}`,
    })).json;
    expect(cronImp).toHaveLength(2);
    const tCapImp = cronImp.find((t) => t.nivel === 1);
    const tSrvImp = cronImp.find((t) => t.nivel === 2);
    expect(tCapImp).toBeDefined();
    expect(tSrvImp).toBeDefined();
    expect(tSrvImp.parentId).toBe(tCapImp.id);
    expect(tSrvImp.codigoSinapi).toBe('BP-0002');
    expect(tSrvImp.equipe).toBe(equipeJson);
    expect(tSrvImp.predecessoras).toBe('1.1TI');
    expect(tSrvImp.percentConcluido).toBe(35);
    expect(tSrvImp.duracaoDias).toBe(12);
    expect(tSrvImp.dataInicio.slice(0, 10)).toBe('2027-01-10');
    expect(tSrvImp.dataFim.slice(0, 10)).toBe('2027-01-22');
  });

  test('Upload multipart .orcalivre (modo vincular + nome customizado) e isolamento multi-tenant', async () => {
    const clientesAntes = await prisma.cliente.count();

    const mp = buildMultipart({
      fields: {
        modoCliente: 'vincular',
        clienteId: clienteOriginal.id,
        nomeOrcamento: 'Obra Importada Custom',
      },
      filename: 'teste.orcalivre',
      content: arquivoExportadoRaw,
    });

    const impRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      headers: mp.headers,
      rawBody: mp.body,
    });

    expect(impRes.status).toBe(201);
    expect(impRes.json.orcamento.nome).toBe('Obra Importada Custom');
    expect(impRes.json.orcamento.clienteId).toBe(clienteOriginal.id);
    expect(impRes.json.resumo.clienteCriado).toBe(false);
    expect(impRes.json.resumo.mapaCodigosBasePropria['BP-0001']).toBe('BP-0003');
    expect(await prisma.cliente.count()).toBe(clientesAntes);

    // Isolamento multi-tenant: outra empresa não pode ser acessada na exportação nem vinculada na importação
    const outraEmpresa = await prisma.empresa.create({
      data: {
        nome: 'Outra Empresa Ltda',
        email: `outra-${Date.now()}@empresa.test`,
        passwordHash: 'hash-teste',
      },
    });
    const outroCliente = await prisma.cliente.create({
      data: {
        empresaId: outraEmpresa.id,
        nome: 'Cliente Secreto',
      },
    });
    const outroOrc = await prisma.orcamento.create({
      data: {
        empresaId: outraEmpresa.id,
        clienteId: outroCliente.id,
        nome: 'Orçamento Secreto',
      },
    });

    const expBloqueado = await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${outroOrc.id}/exportar-arquivo`,
    });
    expect(expBloqueado.status).toBe(404);

    const impBloqueado = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: {
        arquivo: arquivoExportadoJson,
        modoCliente: 'vincular',
        clienteId: outroCliente.id,
      },
    });
    expect(impBloqueado.status).toBe(403);
  });

  test('Arquivos inválidos ou corrompidos retornam HTTP 400 sem criar registros parciais', async () => {
    const contagensAntes = {
      orcamentos: await prisma.orcamento.count(),
      clientes: await prisma.cliente.count(),
      basePropria: await prisma.basePropiaComposicao.count(),
      cronograma: await prisma.cronogramaTarefa.count(),
    };

    // 1. Formato errado
    const rFormato = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: { ...arquivoExportadoJson, formato: 'outro-formato' } },
    });
    expect(rFormato.status).toBe(400);

    // 2. versaoSchema não suportada
    const rVersao = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: { ...arquivoExportadoJson, versaoSchema: 99 } },
    });
    expect(rVersao.status).toBe(400);

    // 3. JSON malformado via multipart
    const mpQuebrado = buildMultipart({
      fields: { modoCliente: 'nenhum' },
      filename: 'corrompido.orcalivre',
      content: '{ "formato": "orcalivre-orcamento", ',
    });
    const rQuebrado = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      headers: mpQuebrado.headers,
      rawBody: mpQuebrado.body,
    });
    expect(rQuebrado.status).toBe(400);

    // 4. parentRefId inexistente (órfão)
    const itensOrfao = [
      { refId: 'item-1', parentRefId: 'nao-existe', ordem: 0, nivel: 3, descricao: 'Item órfão', quantidade: 1, precoUnitario: 10, total: 10 },
    ];
    const rOrfao = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: { ...arquivoExportadoJson, itens: itensOrfao, cronograma: [] } },
    });
    expect(rOrfao.status).toBe(400);

    // 5. Ciclo em parentRefId
    const itensCiclo = [
      { refId: 'a', parentRefId: 'b', ordem: 0, nivel: 3, descricao: 'A' },
      { refId: 'b', parentRefId: 'a', ordem: 1, nivel: 3, descricao: 'B' },
    ];
    const rCiclo = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: { ...arquivoExportadoJson, itens: itensCiclo, cronograma: [] } },
    });
    expect(rCiclo.status).toBe(400);

    // 6. Quantidade não numérica
    const itensNaN = [
      { refId: 'cap-1', parentRefId: null, ordem: 0, nivel: 1, descricao: 'Capítulo' },
      { refId: 'it-1', parentRefId: 'cap-1', ordem: 0, nivel: 3, descricao: 'Item inválido', quantidade: 'abc' },
    ];
    const rNaN = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: { ...arquivoExportadoJson, itens: itensNaN, cronograma: [] } },
    });
    expect(rNaN.status).toBe(400);

    const contagensDepois = {
      orcamentos: await prisma.orcamento.count(),
      clientes: await prisma.cliente.count(),
      basePropria: await prisma.basePropiaComposicao.count(),
      cronograma: await prisma.cronogramaTarefa.count(),
    };

    expect(contagensDepois).toEqual(contagensAntes);
  });

  test('Round-trip multi-base (.orcalivre): preserva SINAPI, GOINFRA (zero à esquerda), PROPRIA e MANUAL + referências', async () => {
    const bpMultiRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/base-propria',
      body: {
        descricao: 'Serviço próprio multi-base',
        unidade: 'M2',
        precoUnitario: 80.0,
        insumos: [
          { codigo: '1001', tipo: 'MATERIAL', descricao: 'Insumo próprio', unidade: 'UN', coeficiente: 2, precoUnitario: 40.0 },
        ],
      },
    });
    expect(bpMultiRes.status).toBe(201);
    const bpMulti = bpMultiRes.json;

    const orcMultiRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos',
      body: {
        nome: 'Obra Multi-Base GOINFRA',
        clienteId: clienteOriginal.id,
        tipoObra: 'CASA',
        estado: 'GO',
        desonerado: false,
        bdiPercentual: 20,
      },
    });
    expect(orcMultiRes.status).toBe(201);
    const orcMulti = orcMultiRes.json;

    await prisma.orcamento.update({
      where: { id: orcMulti.id },
      data: { mesReferenceGoinfra: 8, anoReferenceGoinfra: 2026 },
    });

    const cap = (await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcMulti.id}/itens`,
      body: { nivel: 1, codigo: '01', descricao: 'SERVIÇOS MISTOS' },
    })).json;

    await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcMulti.id}/itens`,
      body: { nivel: 3, parentId: cap.id, codigo: '93358', baseOrigem: 'SINAPI', descricao: 'Escavação SINAPI', unidade: 'M3', quantidade: 10, precoUnitario: 50 },
    });
    await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcMulti.id}/itens`,
      body: { nivel: 3, parentId: cap.id, codigo: '020135', baseOrigem: 'GOINFRA', descricao: 'Alvenaria GOINFRA', unidade: 'M2', quantidade: 20, precoUnitario: 75 },
    });
    await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcMulti.id}/itens`,
      body: { nivel: 3, parentId: cap.id, codigo: bpMulti.codigo, baseOrigem: 'PROPRIA', descricao: bpMulti.descricao, unidade: 'M2', quantidade: 5, precoUnitario: 80 },
    });
    await requestApp(instancia.server, {
      method: 'POST',
      urlPath: `/api/orcamentos/${orcMulti.id}/itens`,
      body: { nivel: 3, parentId: cap.id, baseOrigem: 'MANUAL', descricao: 'Placa manual', unidade: 'UN', quantidade: 1, precoUnitario: 300 },
    });

    const expRes = await requestApp(instancia.server, {
      urlPath: `/api/orcamentos/${orcMulti.id}/exportar-arquivo`,
    });
    expect(expRes.status).toBe(200);
    expect(expRes.json.orcamento.mesReferenceGoinfra).toBe(8);
    expect(expRes.json.orcamento.anoReferenceGoinfra).toBe(2026);

    const itensExp = expRes.json.itens.filter((i) => i.nivel === 3);
    expect(itensExp).toHaveLength(4);
    expect(itensExp.find((i) => i.codigo === '020135').baseOrigem).toBe('GOINFRA');
    expect(itensExp.find((i) => i.codigo === '93358').baseOrigem).toBe('SINAPI');
    expect(itensExp.find((i) => i.codigo === bpMulti.codigo).baseOrigem).toBe('PROPRIA');
    expect(itensExp.find((i) => !i.codigo).baseOrigem).toBe('MANUAL');

    const impRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: expRes.json, modoCliente: 'vincular', clienteId: clienteOriginal.id },
    });
    expect(impRes.status).toBe(201);
    const orcImp = impRes.json.orcamento;
    expect(orcImp.mesReferenceGoinfra).toBe(8);
    expect(orcImp.anoReferenceGoinfra).toBe(2026);
    expect(Number(orcImp.totalSemBdi)).toBeCloseTo(2700, 2); // 500 + 1500 + 400 + 300
    expect(Number(orcImp.totalComBdi)).toBeCloseTo(3240, 2);

    const detImp = (await requestApp(instancia.server, { urlPath: `/api/orcamentos/${orcImp.id}` })).json;
    const n3 = detImp.itens.filter((i) => i.nivel === 3);
    expect(n3.find((i) => i.codigo === '020135').baseOrigem).toBe('GOINFRA');
    expect(n3.find((i) => i.codigo === '93358').baseOrigem).toBe('SINAPI');
    expect(n3.find((i) => i.descricao === bpMulti.descricao).baseOrigem).toBe('PROPRIA');
    expect(n3.find((i) => i.descricao === 'Placa manual').baseOrigem).toBe('MANUAL');
  });

  test('Retrocompatibilidade: arquivo legado sem baseOrigem infere PROPRIA, SINAPI e MANUAL', async () => {
    const arquivoLegado = {
      formato: 'orcalivre-orcamento',
      versaoSchema: 1,
      orcamento: {
        nome: 'Orçamento Legado Sem baseOrigem',
        tipoObra: 'CASA',
        estado: 'GO',
        desonerado: false,
        bdiPercentual: 10,
      },
      cliente: null,
      itens: [
        { refId: 'cap-1', parentRefId: null, ordem: 0, nivel: 1, codigo: '01', descricao: 'CAP 01' },
        { refId: 'grp-1', parentRefId: 'cap-1', ordem: 0, nivel: 2, descricao: 'Grupo' },
        { refId: 'it-bp', parentRefId: 'grp-1', ordem: 0, nivel: 3, codigo: 'BP-0099', descricao: 'Item próprio legado', unidade: 'M2', quantidade: 2, precoUnitario: 50, total: 100 },
        { refId: 'it-sin', parentRefId: 'grp-1', ordem: 1, nivel: 3, codigo: '88309', descricao: 'Item SINAPI legado', unidade: 'M2', quantidade: 3, precoUnitario: 100, total: 300 },
        { refId: 'it-man', parentRefId: 'grp-1', ordem: 2, nivel: 3, codigo: null, descricao: 'Item manual legado', unidade: 'VB', quantidade: 1, precoUnitario: 200, total: 200 },
      ],
      basePropria: [],
      cronograma: [],
    };

    const impRes = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/orcamentos/importar-arquivo',
      body: { arquivo: arquivoLegado, modoCliente: 'nenhum' },
    });
    expect(impRes.status).toBe(201);
    const det = (await requestApp(instancia.server, { urlPath: `/api/orcamentos/${impRes.json.orcamento.id}` })).json;
    const n3 = det.itens.filter((i) => i.nivel === 3);
    expect(n3.find((i) => i.codigo === 'BP-0099').baseOrigem).toBe('PROPRIA');
    expect(n3.find((i) => i.codigo === '88309').baseOrigem).toBe('SINAPI');
    expect(n3.find((i) => !i.codigo).baseOrigem).toBe('MANUAL');
  });
});
