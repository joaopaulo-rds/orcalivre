'use strict';
// mcp-server/lib/createMcpServer.js — Registro das tools MCP de alto nível do OrçaLivre
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { version: MCP_VERSION } = require('../package.json');

const INSTRUCOES_ORCALIVRE = `
Você está conectado ao OrçaLivre (sistema local de orçamentação, planejamento e gestão de custos de obras civis no Brasil).

BASES DE DADOS DISPONÍVEIS (MULTI-BASE):
- SINAPI (Caixa Econômica Federal — nacional por UF, desonerado / não desonerado).
- GOINFRA (Agência Goiana de Infraestrutura e Transportes — Obras Civis, Estado de Goiás).
- Base Própria da empresa (códigos BP-XXXX).
- Índices Econômicos oficiais do Banco Central/SGS (INCC-M 7456, INCC-DI 192, IPCA 433 e IGP-M 189) via "consultar_indices_economicos" e "calcular_reajuste_indice".
- Você pode misturar livremente itens SINAPI, GOINFRA, Base Própria e MANUAL no mesmo orçamento.

REGRAS OBRIGATÓRIAS DE SEGURANÇA E CONFIABILIDADE:
1. Antes de adicionar serviços ao orçamento com "adicionar_itens_em_lote", SEMPRE pesquise os códigos reais usando "buscar_sinapi", "buscar_goinfra" ou "listar_base_propria".
2. Para obras em Goiás ou quando o usuário pedir GOINFRA, use "buscar_goinfra" / "detalhar_composicao_goinfra", PRESERVE zeros à esquerda nos códigos (ex.: "020135") e SEMPRE informe baseOrigem: "GOINFRA" em "adicionar_itens_em_lote" (NUNCA misture um código GOINFRA como SINAPI).
3. NUNCA invente códigos SINAPI/GOINFRA nem preços fictícios sem avisar explicitamente o usuário. Se não houver código oficial adequado e o usuário pedir uma estimativa manual, use baseOrigem: "MANUAL" deixando claro que o preço foi estimado manualmente.
4. Ao inserir vários serviços, prefira "adicionar_itens_em_lote" (1 chamada resolve capítulo, grupo nível 2, preços oficiais da base/modalidade e totais).
5. Este servidor NÃO permite exclusões destrutivas em massa (não existem tools para excluir orçamentos, clientes, medições ou restaurar backups).
6. Valores monetários estão em Reais (BRL). Percentuais de BDI estão em pontos percentuais (ex.: 22.53 significa 22,53%).
`.trim();

function okJson(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

function errText(err) {
  const msg = err && err.message ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: 'text', text: `Erro: ${msg}` }],
  };
}

function isReadOnlyEnv() {
  const raw = String(process.env.ORCALIVRE_MCP_READONLY || '').trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function createMcpServer({ adapter, readOnly = isReadOnlyEnv() }) {
  const server = new McpServer(
    {
      name: 'orcalivre',
      version: MCP_VERSION,
    },
    {
      instructions: INSTRUCOES_ORCALIVRE,
    }
  );

  const runTool = (fn) => async (args) => {
    try {
      const resultado = await fn(args || {});
      return okJson(resultado);
    } catch (err) {
      return errText(err);
    }
  };

  // ═══════════════════════════════════════════════════════════
  // TOOLS DE LEITURA & ANÁLISE (sempre disponíveis — 14 tools)
  // ═══════════════════════════════════════════════════════════

  server.tool(
    'listar_clientes',
    'Lista ou busca clientes cadastrados no OrçaLivre (com contagem de orçamentos vinculados).',
    {
      busca: z.string().optional().describe('Texto para buscar por nome, email ou CPF/CNPJ'),
      tipoObra: z.enum(['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO']).optional(),
      page: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    runTool((args) => adapter.listarClientes(args))
  );

  server.tool(
    'listar_orcamentos',
    'Lista orçamentos cadastrados com filtro opcional por cliente, status ou texto de busca.',
    {
      busca: z.string().optional().describe('Busca por nome do orçamento, número (AAAA-NNNN) ou nome do cliente'),
      clienteId: z.string().optional().describe('UUID do cliente para filtrar'),
      status: z.enum(['RASCUNHO', 'ENVIADO', 'APROVADO', 'EM_OBRA', 'RECUSADO']).optional(),
    },
    runTool((args) => adapter.listarOrcamentos(args))
  );

  server.tool(
    'obter_orcamento',
    'Retorna um orçamento completo com metadados, referências SINAPI e GOINFRA, BDI, capítulos (capitulosResumo), árvore hierárquica (cada item nível 3 inclui baseOrigem) e totais.',
    {
      orcamentoId: z.string().uuid().describe('UUID do orçamento'),
    },
    runTool(({ orcamentoId }) => adapter.obterOrcamento(orcamentoId))
  );

  server.tool(
    'buscar_sinapi',
    'Pesquisa composições ou insumos oficiais na base SINAPI local por palavras-chave, UF e desoneração (com fallback automático para SP). SEMPRE use esta tool antes de inserir itens SINAPI.',
    {
      busca: z.string().describe('Palavras-chave ou código SINAPI (ex.: "alvenaria bloco ceramico 9x19")'),
      tipo: z.enum(['composicoes', 'insumos']).optional().default('composicoes').describe('Pesquisar composições de serviço ou insumos individuais'),
      uf: z.string().length(2).optional().default('GO').describe('Sigla do estado (UF) com 2 letras'),
      desonerado: z.boolean().optional().default(false).describe('true = desonerado, false = não desonerado'),
      naoContem: z.string().optional().describe('Palavras a excluir da descrição'),
      grupo: z.string().optional().describe('Filtro de grupo/classificação (apenas composições)'),
      page: z.number().int().min(1).optional().default(1),
      limit: z.number().int().min(1).max(50).optional().default(20),
    },
    runTool((args) => adapter.buscarSinapi(args))
  );

  server.tool(
    'detalhar_composicao_sinapi',
    'Retorna o detalhamento analítico completo de uma composição SINAPI (insumos, subcomposições, coeficientes e preços na UF, com fallback SP).',
    {
      codigo: z.string().describe('Código SINAPI da composição'),
      uf: z.string().length(2).optional().default('GO').describe('Sigla do estado (UF)'),
      desonerado: z.boolean().optional().default(false),
    },
    runTool(({ codigo, uf, desonerado }) => adapter.detalharComposicaoSinapi(codigo, { uf, desonerado }))
  );

  server.tool(
    'buscar_goinfra',
    'Pesquisa composições de serviço ou insumos (Materiais e Mão de Obra) na base oficial GOINFRA Obras Civis (Goiás). SEMPRE use esta tool antes de inserir itens com baseOrigem: "GOINFRA" e preserve zeros à esquerda nos códigos (ex.: "020135").',
    {
      busca: z.string().optional().describe('Palavras-chave ou código GOINFRA preservando zeros à esquerda (ex.: "020135" ou "alvenaria bloco")'),
      tipo: z.enum(['composicoes', 'insumos']).optional().default('composicoes').describe('Pesquisar composições de serviço ou insumos individuais'),
      tipoInsumo: z.enum(['TODOS', 'MATERIAL', 'MAO_DE_OBRA']).optional().describe('Filtro apenas para tipo = "insumos"'),
      desonerado: z.boolean().optional().default(false).describe('true = Com Desoneração, false = Sem Desoneração'),
      naoContem: z.string().optional().describe('Palavras a excluir da descrição'),
      grupo: z.string().optional().describe('Filtro de grupo GOINFRA'),
      page: z.number().int().min(1).optional().default(1),
      limit: z.number().int().min(1).max(50).optional().default(20),
    },
    runTool((args) => adapter.buscarGoinfra(args))
  );

  server.tool(
    'detalhar_composicao_goinfra',
    'Retorna o detalhamento analítico completo de uma composição GOINFRA Obras Civis: seções (B) Mão de Obra (com horas de consumo, salário-base e encargos) e (C) Materiais.',
    {
      codigo: z.string().describe('Código GOINFRA da composição preservando zeros à esquerda, ex.: "020135"'),
      desonerado: z.boolean().optional().default(false),
    },
    runTool(({ codigo, desonerado }) => adapter.detalharComposicaoGoinfra(codigo, { desonerado }))
  );

  server.tool(
    'listar_base_propria',
    'Lista ou busca composições personalizadas da Base Própria da empresa (códigos BP-XXXX).',
    {
      busca: z.string().optional().describe('Texto ou código BP-XXXX'),
      page: z.number().int().min(1).optional().default(1),
      limit: z.number().int().min(1).max(100).optional().default(20),
    },
    runTool((args) => adapter.listarBasePropria(args))
  );

  server.tool(
    'detalhar_base_propria',
    'Retorna os detalhes e insumos de uma composição da Base Própria por UUID ou código BP-XXXX.',
    {
      idOuCodigo: z.string().describe('UUID ou código BP-XXXX da composição própria'),
    },
    runTool(({ idOuCodigo }) => adapter.detalharBasePropria(idOuCodigo))
  );

  server.tool(
    'obter_curva_abc_e_resumo',
    'Analisa um orçamento multi-base (SINAPI + GOINFRA + Base Própria + MANUAL) retornando resumo financeiro, resumo por capítulo, Curva ABC do Orçamento (com baseOrigem), Curva ABC dos Materiais e distribuição Material × Mão de Obra.',
    {
      orcamentoId: z.string().uuid().describe('UUID do orçamento'),
    },
    runTool(({ orcamentoId }) => adapter.obterCurvaAbcEResumo(orcamentoId))
  );

  server.tool(
    'consultar_historico_cub',
    'Consulta a base histórica do CUB (2008–atual): evolução temporal, KPIs, variação anual, análise Material × Mão de Obra (com viradas e ciclos) e ranking estadual opcional.',
    {
      estados: z.array(z.string()).max(5).optional().describe('Lista de UFs (ou "BR" para Média Brasil), ex.: ["GO", "SP"]'),
      projetos: z.array(z.string()).max(5).optional().describe('Projetos-padrão ABNT, ex.: ["R1-N", "R8-N"]'),
      desonerado: z.boolean().optional().default(false),
      anoInicio: z.number().int().min(2008).max(2100).optional().default(2015),
      anoFim: z.number().int().min(2008).max(2100).optional(),
      granularidade: z.enum(['mensal', 'anual', 'dezembro']).optional().default('anual'),
      incluirMaterialVsMaoObra: z.boolean().optional().default(true),
      incluirRanking: z.boolean().optional().default(false),
      mesRanking: z.number().int().min(1).max(12).optional(),
      anoRanking: z.number().int().min(2008).max(2100).optional(),
    },
    runTool((args) => adapter.consultarHistoricoCub(args))
  );

  server.tool(
    'consultar_historico_insumos_cub',
    'Consulta a série histórica e o ranking de inflação dos 29 insumos do Lote Básico ABNT NBR 12721 (ex.: código 4 = Cimento 50kg, 2 = Aço CA-50 10mm, 26 = Pedreiro).',
    {
      insumos: z.array(z.number().int().min(1).max(29)).max(5).optional().describe('Códigos de 1 a 29 dos insumos CUB'),
      estados: z.array(z.string()).max(5).optional().describe('UFs (ou "BR" para Média Brasil)'),
      modalidade: z.enum(['SEM_ENCARGOS', 'COM_ENCARGOS', 'DESONERADO']).optional().default('SEM_ENCARGOS'),
      anoInicio: z.number().int().min(2008).max(2100).optional().default(2015),
      anoFim: z.number().int().min(2008).max(2100).optional(),
      incluirRankingEstadual: z.boolean().optional().default(false),
      mesRanking: z.number().int().min(1).max(12).optional(),
      anoRanking: z.number().int().min(2008).max(2100).optional(),
    },
    runTool((args) => adapter.consultarHistoricoInsumosCub(args))
  );

  server.tool(
    'consultar_indices_economicos',
    'Consulta os índices econômicos oficiais do Banco Central (SGS): INCC-M (7456), INCC-DI (192), IPCA (433) e IGP-M (189). Retorna último mês, acumulado no ano (YTD), acumulado 12M, tendência e, opcionalmente, série histórica e comparativo/spread contra o CUB estadual.',
    {
      siglas: z.array(z.enum(['INCC-M', 'INCC-DI', 'IPCA', 'IGP-M'])).optional().describe('Filtrar índices específicos (padrão: todos os 4)'),
      periodo: z.enum(['2A', '5A', '10A', 'DESDE_2008']).optional().describe('Atalho de período para série histórica'),
      anoInicio: z.number().int().min(2008).max(2100).optional(),
      anoFim: z.number().int().min(2008).max(2100).optional(),
      incluirHistorico: z.boolean().optional().default(false).describe('true para incluir série histórica mês a mês'),
      incluirCubEstado: z.string().length(2).optional().describe('UF (ex.: "GO", "SP") para sobrepor o CUB estadual e calcular spreads'),
      cubProjeto: z.string().optional().default('R1-N').describe('Projeto-padrão ABNT do CUB (ex.: "R1-N", "R8-N")'),
      cubDesonerado: z.boolean().optional().default(false),
    },
    runTool((args) => adapter.consultarIndicesEconomicos(args))
  );

  server.tool(
    'calcular_reajuste_indice',
    'Reajusta um valor livre ou um orçamento salvo (orcamentoId) comparando INCC-M, INCC-DI, IPCA e IGP-M lado a lado, devolvendo valor corrigido, diferença em R$, variação %, fator multiplicador, CAGR anual e memória de cálculo pronta para copiar.',
    {
      valorOriginal: z.number().positive().optional().describe('Valor base em R$ (opcional se orcamentoId for informado)'),
      orcamentoId: z.string().uuid().optional().describe('UUID de um orçamento salvo para puxar valor e competência automaticamente'),
      siglas: z.array(z.enum(['INCC-M', 'INCC-DI', 'IPCA', 'IGP-M'])).optional().describe('Filtrar índices específicos (padrão: todos os 4)'),
      mesInicio: z.number().int().min(1).max(12).optional(),
      anoInicio: z.number().int().min(2008).max(2100).optional(),
      mesFim: z.number().int().min(1).max(12).optional(),
      anoFim: z.number().int().min(2008).max(2100).optional(),
    },
    runTool((args) => adapter.calcularReajusteIndice(args))
  );

  // ═══════════════════════════════════════════════════════════
  // TOOLS DE ESCRITA VALIDADA (desativadas se readOnly = true)
  // ═══════════════════════════════════════════════════════════
  if (!readOnly) {
    server.tool(
      'criar_cliente',
      'Cadastra um novo cliente no OrçaLivre.',
      {
        nome: z.string().min(1).describe('Nome completo ou razão social'),
        email: z.string().optional(),
        telefone: z.string().optional(),
        celular: z.string().optional(),
        endereco: z.string().optional(),
        cnpjCpf: z.string().optional(),
        tipoObra: z.enum(['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO']).optional().default('NAO_DEFINIDO'),
      },
      runTool((args) => adapter.criarCliente(args))
    );

    server.tool(
      'criar_orcamento',
      'Cria um novo orçamento com numeração sequencial AAAA-NNNN, estrutura PCI Caixa (20 capítulos) ou Livre, UF, desoneração e BDI simples ou TCU.',
      {
        nome: z.string().min(1).describe('Título/nome da obra'),
        clienteId: z.string().uuid().optional().describe('UUID do cliente vinculado'),
        tipoObra: z.enum(['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO']).optional().default('CASA'),
        estado: z.string().length(2).optional().default('GO').describe('UF para preços SINAPI (ex.: "GO", "SP")'),
        desonerado: z.boolean().optional().default(false),
        tipoPCI: z.boolean().optional().default(true).describe('true = cria os 20 capítulos padrão PCI Caixa; false = estrutura Livre'),
        areaM2: z.number().positive().optional(),
        enderecoObra: z.string().optional(),
        bdiPercentual: z.number().min(0).max(200).optional().describe('BDI simples em % (ignorado se bdiTcu for informado)'),
        bdiTcu: z.object({
          perfil: z.enum(['construcao_edificios', 'reforma', 'fornecimento_materiais', 'goinfra_obras_civis', 'personalizado']).optional(),
          ac: z.number().min(0).max(50).optional(),
          s: z.number().min(0).max(20).optional(),
          r: z.number().min(0).max(20).optional(),
          g: z.number().min(0).max(20).optional(),
          df: z.number().min(0).max(30).optional(),
          l: z.number().min(0).max(50).optional(),
          pis: z.number().min(0).max(99).optional(),
          cofins: z.number().min(0).max(99).optional(),
          iss: z.number().min(0).max(99).optional(),
          cprb: z.number().min(0).max(99).optional(),
        }).optional().describe('Parâmetros para cálculo oficial de BDI TCU (Acórdão 2622/2013)'),
        observacoes: z.string().optional(),
        validadeDias: z.number().int().min(1).max(3650).optional(),
        condicoesPagamento: z.string().optional(),
        prazoExecucao: z.string().optional(),
      },
      runTool((args) => adapter.criarOrcamento(args))
    );

    server.tool(
      'adicionar_capitulo',
      'Adiciona um novo capítulo (nível 1) a um orçamento existente.',
      {
        orcamentoId: z.string().uuid(),
        descricao: z.string().min(1).describe('Nome do capítulo (ex.: "MURO DE ARRIMO")'),
        codigo: z.string().optional().describe('Código opcional (ex.: "21")'),
      },
      runTool(({ orcamentoId, descricao, codigo }) =>
        adapter.adicionarCapitulo(orcamentoId, { descricao, codigo })
      )
    );

    server.tool(
      'adicionar_itens_em_lote',
      'Adiciona de 1 a 100 itens nível 3 em um orçamento multi-base (SINAPI, GOINFRA, PROPRIA ou MANUAL). Resolve automaticamente o capítulo, cria/reaproveita o grupo nível 2, busca preços oficiais da base correspondente (para GOINFRA use baseOrigem: "GOINFRA" e preserve zeros à esquerda; grava mesReferenceGoinfra/anoReferenceGoinfra) e recalcula totais em transação. NUNCA invente códigos — pesquise antes com buscar_sinapi, buscar_goinfra ou listar_base_propria, ou use baseOrigem: "MANUAL" avisando o usuário.',
      {
        orcamentoId: z.string().uuid(),
        itens: z.array(z.object({
          capituloId: z.string().uuid().optional().describe('UUID do capítulo (nível 1)'),
          capituloCodigo: z.string().optional().describe('Código do capítulo (ex.: "02" ou "04")'),
          capituloDescricao: z.string().optional().describe('Trecho do nome do capítulo (ex.: "INFRAESTRUTURA" ou "PAREDES")'),
          codigo: z.string().optional().describe('Código real SINAPI, GOINFRA (ex.: "020135") ou BP-XXXX (obrigatório exceto quando MANUAL)'),
          baseOrigem: z.enum(['SINAPI', 'GOINFRA', 'PROPRIA', 'MANUAL']).optional().describe('Base de origem do item (OBRIGATÓRIO informar "GOINFRA" para códigos GOINFRA)'),
          origem: z.enum(['SINAPI', 'GOINFRA', 'BASE_PROPRIA', 'PROPRIA', 'MANUAL']).optional().describe('Alias retrocompatível de baseOrigem'),
          descricao: z.string().optional().describe('Opcional para SINAPI/GOINFRA/BP (usa descrição oficial); obrigatório para MANUAL'),
          unidade: z.string().optional().describe('Opcional para SINAPI/GOINFRA/BP (usa unidade oficial); obrigatório para MANUAL'),
          quantidade: z.number().positive(),
          precoUnitario: z.number().min(0).optional().describe('Opcional para SINAPI/GOINFRA/BP (usa preço oficial); obrigatório para MANUAL'),
        })).min(1).max(100),
      },
      runTool(({ orcamentoId, itens }) => adapter.adicionarItensEmLote(orcamentoId, itens))
    );

    server.tool(
      'atualizar_item_orcamento',
      'Atualiza quantidade, descrição, unidade ou preço unitário de um item existente do orçamento e recalcula totais automaticamente.',
      {
        orcamentoId: z.string().uuid(),
        itemId: z.string().uuid(),
        quantidade: z.number().min(0).optional(),
        descricao: z.string().min(1).optional(),
        unidade: z.string().optional(),
        precoUnitario: z.number().min(0).optional(),
      },
      runTool(({ orcamentoId, itemId, ...dados }) =>
        adapter.atualizarItemOrcamento(orcamentoId, itemId, dados)
      )
    );

    server.tool(
      'remover_item_orcamento',
      'Remove um único item individual (nível 3) do orçamento e recalcula totais. Bloqueia remoção de capítulos ou grupos inteiros.',
      {
        orcamentoId: z.string().uuid(),
        itemId: z.string().uuid(),
      },
      runTool(({ orcamentoId, itemId }) => adapter.removerItemOrcamento(orcamentoId, itemId))
    );

    server.tool(
      'atualizar_bdi_orcamento',
      'Atualiza o BDI de um orçamento usando percentual simples (bdiPercentual) ou fórmula oficial TCU (tcu) e recalcula totais.',
      {
        orcamentoId: z.string().uuid(),
        bdiPercentual: z.number().min(0).max(200).optional().describe('BDI simples em % (limpa detalhamento TCU anterior)'),
        tcu: z.object({
          perfil: z.enum(['construcao_edificios', 'reforma', 'fornecimento_materiais', 'goinfra_obras_civis', 'personalizado']).optional(),
          ac: z.number().min(0).max(50).optional(),
          s: z.number().min(0).max(20).optional(),
          r: z.number().min(0).max(20).optional(),
          g: z.number().min(0).max(20).optional(),
          df: z.number().min(0).max(30).optional(),
          l: z.number().min(0).max(50).optional(),
          pis: z.number().min(0).max(99).optional(),
          cofins: z.number().min(0).max(99).optional(),
          iss: z.number().min(0).max(99).optional(),
          cprb: z.number().min(0).max(99).optional(),
        }).optional().describe('Parâmetros para cálculo oficial de BDI TCU (Acórdão 2622/2013)'),
      },
      runTool(({ orcamentoId, bdiPercentual, tcu }) =>
        adapter.atualizarBdiOrcamento(orcamentoId, { bdiPercentual, tcu })
      )
    );

    server.tool(
      'criar_composicao_base_propria',
      'Cria uma nova composição na Base Própria com código automático BP-XXXX e insumos opcionais (se precoUnitario omitido/zero, soma automaticamente os insumos). Aceita insumos manuais ou referências SINAPI/GOINFRA (quando baseOrigem + codigo são informados, descrição/unidade/preço podem ser resolvidos automaticamente).',
      {
        descricao: z.string().min(1),
        unidade: z.string().min(1),
        precoUnitario: z.number().min(0).optional(),
        observacoes: z.string().optional(),
        uf: z.string().length(2).optional().default('GO').describe('UF para resolver referências SINAPI, se usadas'),
        desonerado: z.boolean().optional().default(false).describe('Modalidade para resolver referências SINAPI/GOINFRA, se usadas'),
        insumos: z.array(z.object({
          codigo: z.string().optional(),
          baseOrigem: z.enum(['SINAPI', 'GOINFRA', 'MANUAL']).optional().describe('Base de origem do insumo/referência para resolução automática'),
          descricao: z.string().min(1).optional().describe('Opcional se baseOrigem (SINAPI/GOINFRA) + codigo forem informados'),
          unidade: z.string().min(1).optional().describe('Opcional se baseOrigem (SINAPI/GOINFRA) + codigo forem informados'),
          coeficiente: z.number().min(0),
          precoUnitario: z.number().min(0).optional().describe('Opcional se baseOrigem (SINAPI/GOINFRA) + codigo forem informados'),
          tipo: z.enum(['MATERIAL', 'MAO_DE_OBRA', 'EQUIPAMENTO', 'SERVICO', 'OUTROS']).optional(),
        })).optional(),
      },
      runTool((args) => adapter.criarComposicaoBasePropria(args))
    );

    server.tool(
      'gerar_cronograma_automatico',
      'Gera automaticamente o cronograma de obra por horas de mão de obra (motor unificado SINAPI + GOINFRA seção B + Base Própria), retornando as tarefas, duração total e desembolso mensal (incluindo o mês de maior desembolso).',
      {
        orcamentoId: z.string().uuid(),
        dataInicio: z.string().describe('Data de início da obra no formato YYYY-MM-DD'),
        jornadaHoras: z.number().positive().max(24).optional().default(8).describe('Jornada diária em horas (padrão 8)'),
      },
      runTool(({ orcamentoId, dataInicio, jornadaHoras }) =>
        adapter.gerarCronogramaAutomatico(orcamentoId, { dataInicio, jornadaHoras })
      )
    );
  }

  return server;
}

module.exports = {
  createMcpServer,
  isReadOnlyEnv,
  INSTRUCOES_ORCALIVRE,
};
