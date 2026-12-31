'use strict';
// mcp-server/lib/backendAdapter.js
// Adaptador dual para o servidor MCP:
//   - Modo Desktop (padrão): SQLite local via backend/services/* + sinal Live Sync (.mcp-sync.json)
//   - Modo Servidor (opcional): REST HTTP via ORCALIVRE_API_URL + ORCALIVRE_API_TOKEN
const fs = require('fs');
const os = require('os');
const path = require('path');
const { emitirSinalSync } = require('./syncSignal');

function resolverDefaultDbPath() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'OrcaLivre', 'orcalivre.db');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'OrcaLivre', 'orcalivre.db');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'OrcaLivre', 'orcalivre.db');
}

function resolverBackendDir() {
  if (process.env.ORCALIVRE_BACKEND_DIR && process.env.ORCALIVRE_BACKEND_DIR.trim() !== '') {
    return path.resolve(process.env.ORCALIVRE_BACKEND_DIR.trim());
  }
  const irmao = path.resolve(__dirname, '..', '..', 'backend');
  if (fs.existsSync(path.join(irmao, 'services'))) {
    return irmao;
  }
  const siblingResources = path.resolve(__dirname, '..', '..', '..', 'backend');
  if (fs.existsSync(path.join(siblingResources, 'services'))) {
    return siblingResources;
  }
  return irmao;
}

function criarHttpAdapter(apiUrlRaw, apiToken) {
  const baseUrl = apiUrlRaw.replace(/\/+$/, '').replace(/\/api$/, '') + '/api';

  async function req(method, urlPath, { query = null, body = null } = {}) {
    const url = new URL(`${baseUrl}${urlPath}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
        }
      }
    }
    const headers = { Accept: 'application/json' };
    if (apiToken) headers.Authorization = `Bearer ${apiToken}`;
    if (body !== null) headers['Content-Type'] = 'application/json';

    const res = await fetch(url.href, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const msg = (json && (json.error || (json.errors && json.errors[0]?.msg))) || `Erro HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  return {
    mode: 'server',
    async init() {},
    async close() {},

    listarClientes: (params) => req('GET', '/clientes', { query: params }),
    listarOrcamentos: (params) => req('GET', '/orcamentos', { query: params }),
    obterOrcamento: (orcamentoId) => req('GET', `/orcamentos/${orcamentoId}`),
    buscarSinapi: async ({ tipo = 'composicoes', ...params }) => {
      if (tipo === 'insumos') {
        const res = await req('GET', '/insumos', { query: params });
        return { tipo: 'insumos', ...res };
      }
      const res = await req('GET', '/composicoes', { query: params });
      return { tipo: 'composicoes', ...res };
    },
    detalharComposicaoSinapi: (codigo, params) => req('GET', `/composicoes/${encodeURIComponent(codigo)}`, { query: params }),
    buscarGoinfra: async ({ tipo = 'composicoes', tipoInsumo, ...params } = {}) => {
      if (tipo === 'insumos') {
        const res = await req('GET', '/goinfra/insumos', { query: { ...params, tipo: tipoInsumo } });
        return { tipo: 'insumos', ...res };
      }
      const res = await req('GET', '/goinfra/composicoes', { query: params });
      return { tipo: 'composicoes', ...res };
    },
    detalharComposicaoGoinfra: (codigo, params) => req('GET', `/goinfra/composicoes/${encodeURIComponent(codigo)}`, { query: params }),
    listarBasePropria: (params) => req('GET', '/base-propria', { query: params }),
    detalharBasePropria: async (idOuCodigo) => {
      try {
        return await req('GET', `/base-propria/${encodeURIComponent(idOuCodigo)}`);
      } catch {
        const lista = await req('GET', '/base-propria', { query: { busca: idOuCodigo, limit: 20 } });
        const achado = (lista?.composicoes || []).find(
          c => c.id === idOuCodigo || String(c.codigo).toUpperCase() === String(idOuCodigo).toUpperCase()
        );
        if (!achado) throw new Error(`Composição própria "${idOuCodigo}" não encontrada`);
        return achado;
      }
    },
    obterCurvaAbcEResumo: (orcamentoId) => req('GET', `/dashboard/${orcamentoId}`),
    consultarHistoricoCub: (params) => req('GET', '/cub-historico/serie', { query: params }),
    consultarHistoricoInsumosCub: (params) => req('GET', '/cub-historico/insumos/serie', { query: params }),
    consultarIndicesEconomicos: async (params = {}) => {
      const resumo = await req('GET', '/indices/resumo');
      if (!resumo?.possuiDados) {
        return {
          ...resumo,
          mensagem: 'Nenhum índice econômico sincronizado no banco local. Solicite ao usuário clicar em "Atualizar Índices (Banco Central)" na tela Índices Econômicos.',
        };
      }
      const siglasFiltradas = Array.isArray(params.siglas) && params.siglas.length > 0 ? params.siglas : null;
      const indicesResumo = siglasFiltradas
        ? (resumo.indices || []).filter((i) => siglasFiltradas.includes(i.sigla))
        : resumo.indices;
      const querSerie = Boolean(
        params.incluirHistorico ||
        params.periodo ||
        params.anoInicio ||
        params.incluirCubEstado
      );
      if (!querSerie) {
        return {
          ...resumo,
          indices: indicesResumo,
        };
      }
      const serie = await req('GET', '/indices/serie', {
        query: {
          siglas: siglasFiltradas || undefined,
          periodo: params.periodo,
          anoInicio: params.anoInicio,
          anoFim: params.anoFim,
          incluirCub: params.incluirCubEstado ? 'true' : undefined,
          cubEstado: params.incluirCubEstado,
          cubProjeto: params.cubProjeto,
          cubDesonerado: params.cubDesonerado !== undefined ? String(params.cubDesonerado) : undefined,
        },
      });
      return {
        ...resumo,
        indices: indicesResumo,
        serie,
      };
    },
    calcularReajusteIndice: (params) => req('POST', '/indices/reajuste', { body: params }),

    criarCliente: (params) => req('POST', '/clientes', { body: params }),
    criarOrcamento: (params) => req('POST', '/orcamentos', { body: params }),
    adicionarCapitulo: (orcamentoId, params) =>
      req('POST', `/orcamentos/${orcamentoId}/itens`, { body: { nivel: 1, ...params } }),
    adicionarItensEmLote: async (orcamentoId, itens) => {
      // No modo HTTP remoto, resolve capítulos e insere item a item validando códigos
      const orc = await req('GET', `/orcamentos/${orcamentoId}`);
      const capitulos = (orc?.arvore || []).filter(n => n.nivel === 1);
      const criados = [];
      for (const it of itens) {
        const cap = capitulos.find(c =>
          (it.capituloId && c.id === it.capituloId) ||
          (it.capituloCodigo && String(c.codigo || '').padStart(2, '0') === String(it.capituloCodigo).padStart(2, '0')) ||
          (it.capituloDescricao && String(c.descricao || '').toLowerCase().includes(String(it.capituloDescricao).toLowerCase()))
        );
        if (!cap) throw new Error(`Capítulo não encontrado para o item ${it.codigo || it.descricao}`);
        let desc = it.descricao;
        let unid = it.unidade;
        let preco = it.precoUnitario;
        const baseRaw = String(it.baseOrigem || it.origem || '').trim().toUpperCase();
        const baseNorm = baseRaw === 'BASE_PROPRIA' ? 'PROPRIA' : baseRaw;
        let baseFinal = baseNorm || null;

        if (baseNorm !== 'MANUAL' && it.codigo) {
          if (baseNorm === 'GOINFRA') {
            let achadoG = null;
            try {
              const compG = await req('GET', `/goinfra/composicoes/${encodeURIComponent(it.codigo)}`, {
                query: { desonerado: orc.desonerado },
              });
              achadoG = { descricao: compG.descricao, unidade: compG.unidade, preco: Number(compG.precoTotal ?? 0) };
            } catch {
              const listaG = await req('GET', '/goinfra/insumos', {
                query: { busca: it.codigo, desonerado: orc.desonerado, limit: 10 },
              });
              const insG = (listaG?.data || []).find(i => String(i.codigo).trim() === String(it.codigo).trim());
              if (insG) {
                achadoG = { descricao: insG.descricao, unidade: insG.unidade, preco: Number(insG.precoUnitario ?? 0) };
              }
            }
            if (!achadoG) throw new Error(`Código GOINFRA "${it.codigo}" não encontrado`);
            desc = desc || achadoG.descricao;
            unid = unid || achadoG.unidade;
            preco = preco !== undefined ? preco : achadoG.preco;
            baseFinal = 'GOINFRA';
          } else if (baseNorm === 'PROPRIA' || String(it.codigo).toUpperCase().startsWith('BP-')) {
            const lista = await req('GET', '/base-propria', { query: { busca: it.codigo, limit: 10 } });
            const bp = (lista?.composicoes || []).find(c => String(c.codigo).toUpperCase() === String(it.codigo).toUpperCase());
            if (!bp) throw new Error(`Código Base Própria "${it.codigo}" não encontrado`);
            desc = desc || bp.descricao;
            unid = unid || bp.unidade;
            preco = preco !== undefined ? preco : Number(bp.precoUnitario);
            baseFinal = 'PROPRIA';
          } else {
            const comp = await req('GET', `/composicoes/${encodeURIComponent(it.codigo)}`, {
              query: { uf: orc.estado || 'SP', desonerado: orc.desonerado },
            });
            desc = desc || comp.descricao;
            unid = unid || comp.unidade;
            preco = preco !== undefined ? preco : Number(comp.precoTotal ?? 0);
            baseFinal = 'SINAPI';
          }
        } else if (baseNorm === 'MANUAL') {
          baseFinal = 'MANUAL';
        }
        const criado = await req('POST', `/orcamentos/${orcamentoId}/itens`, {
          body: {
            nivel: 3,
            parentId: cap.id,
            codigo: it.codigo || null,
            baseOrigem: baseFinal,
            descricao: desc,
            unidade: unid,
            quantidade: it.quantidade,
            precoUnitario: preco,
          },
        });
        criados.push(criado);
      }
      const atualizado = await req('GET', `/orcamentos/${orcamentoId}`);
      return {
        adicionados: criados.length,
        itens: criados,
        totais: {
          totalSemBdi: Number(atualizado.totalSemBdi ?? 0),
          bdiPercentual: Number(atualizado.bdiPercentual ?? 0),
          totalComBdi: Number(atualizado.totalComBdi ?? 0),
        },
        avisos: [],
      };
    },
    atualizarItemOrcamento: (orcamentoId, itemId, dados) =>
      req('PUT', `/orcamentos/${orcamentoId}/itens/${itemId}`, { body: dados }),
    removerItemOrcamento: async (orcamentoId, itemId) => {
      await req('DELETE', `/orcamentos/${orcamentoId}/itens/${itemId}`);
      return { ok: true, removidoId: itemId };
    },
    atualizarBdiOrcamento: async (orcamentoId, { bdiPercentual, tcu }) => {
      let bdiFinal = bdiPercentual;
      let bdiDetalhesJson = null;
      if (tcu) {
        const calc = await req('POST', '/bdi/calcular', { body: tcu });
        bdiFinal = Math.round(Number(calc.bdi) * 100) / 100;
        bdiDetalhesJson = JSON.stringify({ ...calc.detalhamento, perfil: tcu.perfil || 'personalizado', formula: calc.formula });
      }
      return req('PUT', `/orcamentos/${orcamentoId}`, { body: { bdiPercentual: bdiFinal, bdiDetalhesJson } });
    },
    criarComposicaoBasePropria: (params) => req('POST', '/base-propria', { body: params }),
    gerarCronogramaAutomatico: (orcamentoId, params) =>
      req('POST', `/cronograma/gerar/${orcamentoId}`, { body: params }),
  };
}

function criarSqliteAdapter() {
  const dbPath = path.resolve(
    process.env.ORCALIVRE_DB_PATH ||
    process.env.SQLITE_DB_PATH ||
    resolverDefaultDbPath()
  );
  const backendDir = resolverBackendDir();
  const signalPath = process.env.ORCALIVRE_SYNC_SIGNAL_PATH
    ? path.resolve(process.env.ORCALIVRE_SYNC_SIGNAL_PATH)
    : path.join(path.dirname(dbPath), '.mcp-sync.json');

  // IMPORTANTE: definir env ANTES de carregar backend/lib/config.js ou prisma.js
  process.env.APP_MODE = 'desktop';
  process.env.SQLITE_DB_PATH = dbPath;
  process.env.DATABASE_URL = `file:${dbPath.replace(/\\/g, '/')}`;
  process.env.ORCALIVRE_SYNC_SIGNAL_PATH = signalPath;

  const prisma = require(path.join(backendDir, 'lib', 'prisma'));
  const authRouter = require(path.join(backendDir, 'routes', 'auth'));
  const { seedProjetosPadrao } = require(path.join(backendDir, 'src', 'scripts', 'seedProjetosPadrao'));
  const { seedCubInsumos } = require(path.join(backendDir, 'src', 'scripts', 'seedCubInsumos'));
  const clientesService = require(path.join(backendDir, 'services', 'clientesService'));
  const sinapiService = require(path.join(backendDir, 'services', 'sinapiService'));
  const goinfraService = require(path.join(backendDir, 'services', 'goinfraService'));
  const basePropriaService = require(path.join(backendDir, 'services', 'basePropriaService'));
  const orcamentosService = require(path.join(backendDir, 'services', 'orcamentosService'));
  const cronogramaService = require(path.join(backendDir, 'services', 'cronogramaService'));
  const analiseOrcamentoService = require(path.join(backendDir, 'services', 'analiseOrcamentoService'));
  const cubHistoricoService = require(path.join(backendDir, 'services', 'cubHistoricoService'));
  const indicesEconomicosService = require(path.join(backendDir, 'services', 'indicesEconomicosService'));

  let empresaId = null;
  let iniciado = false;

  async function init() {
    if (iniciado) return;
    await prisma.inicializarBanco();
    const empresa = await authRouter.garantirEmpresaLocal();
    empresaId = empresa.id;

    const totalProj = await prisma.cubProjetoPadrao.count();
    if (totalProj === 0) {
      await seedProjetosPadrao(prisma, { silencioso: true });
    }
    const totalIns = await prisma.cubInsumo.count();
    if (totalIns === 0) {
      await seedCubInsumos(prisma, { silencioso: true });
    }
    iniciado = true;
  }

  async function ensureInit() {
    if (!iniciado) await init();
  }

  function sinalizar(entidade, orcamentoId, acao, resumo) {
    emitirSinalSync(signalPath, { entidade, orcamentoId, acao, resumo });
  }

  return {
    mode: 'desktop',
    dbPath,
    signalPath,
    init,
    close: async () => {
      await prisma.disconnectPrisma().catch(() => null);
    },

    // ── Leitura ──
    listarClientes: async (params) => {
      await ensureInit();
      return clientesService.listarClientes(empresaId, params);
    },
    listarOrcamentos: async (params) => {
      await ensureInit();
      return orcamentosService.listarOrcamentos(empresaId, params);
    },
    obterOrcamento: async (orcamentoId) => {
      await ensureInit();
      const orc = await orcamentosService.obterOrcamento(empresaId, orcamentoId);
      if (!orc) throw new Error('Orçamento não encontrado');
      return orc;
    },
    buscarSinapi: async ({ tipo = 'composicoes', ...params } = {}) => {
      await ensureInit();
      if (tipo === 'insumos') {
        const res = await sinapiService.buscarInsumos(params);
        return { tipo: 'insumos', ...res };
      }
      const res = await sinapiService.buscarComposicoes(params);
      return { tipo: 'composicoes', ...res };
    },
    detalharComposicaoSinapi: async (codigo, params) => {
      await ensureInit();
      const comp = await sinapiService.detalharComposicao(codigo, params);
      if (!comp) throw new Error(`Composição SINAPI "${codigo}" não encontrada`);
      return comp;
    },
    buscarGoinfra: async ({ tipo = 'composicoes', tipoInsumo, ...params } = {}) => {
      await ensureInit();
      if (tipo === 'insumos') {
        const res = await goinfraService.buscarInsumosGoinfra({ ...params, tipo: tipoInsumo });
        return { tipo: 'insumos', ...res };
      }
      const res = await goinfraService.buscarComposicoesGoinfra(params);
      return { tipo: 'composicoes', ...res };
    },
    detalharComposicaoGoinfra: async (codigo, params) => {
      await ensureInit();
      const comp = await goinfraService.detalharComposicaoGoinfra(codigo, params);
      if (!comp) throw new Error(`Composição GOINFRA "${codigo}" não encontrada`);
      return comp;
    },
    listarBasePropria: async (params) => {
      await ensureInit();
      return basePropriaService.listarBasePropria(empresaId, params);
    },
    detalharBasePropria: async (idOuCodigo) => {
      await ensureInit();
      const comp = await basePropriaService.detalharBasePropria(empresaId, idOuCodigo);
      if (!comp) throw new Error(`Composição da Base Própria "${idOuCodigo}" não encontrada`);
      return comp;
    },
    obterCurvaAbcEResumo: async (orcamentoId) => {
      await ensureInit();
      return analiseOrcamentoService.obterCurvaAbcEResumo(empresaId, orcamentoId);
    },
    consultarHistoricoCub: async (params) => {
      await ensureInit();
      return cubHistoricoService.consultarHistoricoCub(params);
    },
    consultarHistoricoInsumosCub: async (params) => {
      await ensureInit();
      return cubHistoricoService.consultarHistoricoInsumosCub(params);
    },
    consultarIndicesEconomicos: async (params = {}) => {
      await ensureInit();
      const resumo = await indicesEconomicosService.obterResumoIndices();
      if (!resumo.possuiDados) {
        return {
          ...resumo,
          mensagem: 'Nenhum índice econômico sincronizado no banco local. Solicite ao usuário clicar em "Atualizar Índices (Banco Central)" na tela Índices Econômicos.',
        };
      }
      const siglasFiltradas = Array.isArray(params.siglas) && params.siglas.length > 0 ? params.siglas : null;
      const indicesResumo = siglasFiltradas
        ? resumo.indices.filter((i) => siglasFiltradas.includes(i.sigla))
        : resumo.indices;
      const querSerie = Boolean(
        params.incluirHistorico ||
        params.periodo ||
        params.anoInicio ||
        params.incluirCubEstado
      );
      if (!querSerie) {
        return {
          ...resumo,
          indices: indicesResumo,
        };
      }
      const serie = await indicesEconomicosService.obterSerieHistorica({
        siglas: siglasFiltradas || undefined,
        periodo: params.periodo,
        anoInicio: params.anoInicio,
        anoFim: params.anoFim,
        incluirCub: Boolean(params.incluirCubEstado),
        cubEstado: params.incluirCubEstado,
        cubProjeto: params.cubProjeto || 'R1-N',
        cubDesonerado: Boolean(params.cubDesonerado),
      });
      return {
        ...resumo,
        indices: indicesResumo,
        serie,
      };
    },
    calcularReajusteIndice: async (params = {}) => {
      await ensureInit();
      return indicesEconomicosService.calcularReajusteMonetario({
        ...params,
        empresaId,
      });
    },

    // ── Escrita validada + Live Sync ──
    criarCliente: async (params) => {
      await ensureInit();
      const cli = await clientesService.criarCliente(empresaId, params);
      sinalizar('clientes', null, 'criado', `Cliente "${cli.nome}" criado via IA (MCP)`);
      return cli;
    },
    criarOrcamento: async (params) => {
      await ensureInit();
      const orc = await orcamentosService.criarOrcamento(empresaId, params);
      sinalizar('orcamento', orc.id, 'criado', `Orçamento "${orc.nome}" criado via IA (MCP)`);
      return orc;
    },
    adicionarCapitulo: async (orcamentoId, params) => {
      await ensureInit();
      const cap = await orcamentosService.adicionarCapitulo(empresaId, orcamentoId, params);
      sinalizar('orcamento', orcamentoId, 'capitulo_adicionado', `Capítulo "${cap.descricao}" adicionado via IA (MCP)`);
      return cap;
    },
    adicionarItensEmLote: async (orcamentoId, itens) => {
      await ensureInit();
      const res = await orcamentosService.adicionarItensEmLote(empresaId, orcamentoId, itens);
      sinalizar('orcamento', orcamentoId, 'itens_adicionados', `${res.adicionados} item(ns) adicionado(s) via IA (MCP)`);
      return res;
    },
    atualizarItemOrcamento: async (orcamentoId, itemId, dados) => {
      await ensureInit();
      const res = await orcamentosService.atualizarItemOrcamento(empresaId, orcamentoId, itemId, dados);
      sinalizar('orcamento', orcamentoId, 'item_atualizado', 'Item do orçamento atualizado via IA (MCP)');
      return res;
    },
    removerItemOrcamento: async (orcamentoId, itemId) => {
      await ensureInit();
      const res = await orcamentosService.removerItemOrcamento(empresaId, orcamentoId, itemId, { apenasNivel3: true });
      sinalizar('orcamento', orcamentoId, 'item_removido', 'Item removido do orçamento via IA (MCP)');
      return res;
    },
    atualizarBdiOrcamento: async (orcamentoId, params) => {
      await ensureInit();
      const res = await orcamentosService.atualizarBdiOrcamento(empresaId, orcamentoId, params);
      sinalizar('orcamento', orcamentoId, 'bdi_atualizado', `BDI atualizado para ${res.bdiPercentual}% via IA (MCP)`);
      return res;
    },
    criarComposicaoBasePropria: async (params) => {
      await ensureInit();
      const comp = await basePropriaService.criarComposicaoBasePropria(empresaId, params);
      sinalizar('base_propria', null, 'criada', `Composição ${comp.codigo} criada na Base Própria via IA (MCP)`);
      return comp;
    },
    gerarCronogramaAutomatico: async (orcamentoId, params) => {
      await ensureInit();
      const res = await cronogramaService.gerarCronogramaAutomatico(empresaId, orcamentoId, params);
      sinalizar('cronograma', orcamentoId, 'gerado', 'Cronograma atualizado via IA (MCP)');
      return res;
    },
  };
}

function criarBackendAdapter() {
  const apiUrl = (process.env.ORCALIVRE_API_URL || '').trim();
  if (apiUrl) {
    return criarHttpAdapter(apiUrl, (process.env.ORCALIVRE_API_TOKEN || '').trim());
  }
  return criarSqliteAdapter();
}

module.exports = {
  criarBackendAdapter,
  resolverDefaultDbPath,
  resolverBackendDir,
};
