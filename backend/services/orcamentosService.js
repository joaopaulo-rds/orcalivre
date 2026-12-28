'use strict';
// services/orcamentosService.js — Regras de negócio compartilhadas de orçamentos
const prisma = require('../lib/prisma');
const { TIPOS_OBRA, STATUS_ORCAMENTO } = require('../lib/config');
const { correspondePalavras, normalizarTexto, chunkArray } = require('../lib/busca');
const { normalizarBaseOrigem, resolverBaseOrigemItem } = require('../lib/baseOrigem');
const { criarErro } = require('./domainError');
const { montarBdiTcu } = require('./bdiService');
const { resolverPrecoCodigo } = require('./sinapiService');
const { resolverPrecoGoinfra } = require('./goinfraService');

const CAPITULOS_PCI = [
  'BARRACÃO+LIG. PROVISÓRIA(ÁGUA/LUZ)+PROJETO/APROVS.',
  'INFRAESTRUTURA (ESTACAS, BROCAS, BALDRAME, SAPATAS)',
  'SUPRAESTRUTURA (VIGAS, PILARES, CINTAS, ESCADAS)',
  'PAREDES E PAINÉIS',
  'ESQUADRIAS',
  'VIDROS E PLÁSTICOS',
  'COBERTURAS (ESTRUTURA E TELHAS)',
  'IMPERMEABILIZAÇÕES',
  'REVESTIMENTOS INTERNOS',
  'FORROS',
  'REVESTIMENTOS EXTERNOS',
  'PINTURAS',
  'PISOS',
  'ACABAMENTOS (SOLEIRAS, RODAPÉS, PEITORIL ETC)',
  'INSTALAÇÕES ELÉTRICAS E TELEFÔNICAS',
  'INSTALAÇÕES HIDRÁULICAS',
  'INSTALAÇÕES: ESGOTO E ÁGUAS PLUVIAIS',
  'LOUÇAS E METAIS',
  'COMPLEMENTOS (LIMPEZA FINAL E CALAFETE)',
  'OUTROS',
];

async function gerarNumeroOrcamento(ano, tx = prisma) {
  const contador = await tx.contadorOrcamento.upsert({
    where: { ano },
    update: { ultimoSequencial: { increment: 1 } },
    create: { ano, ultimoSequencial: 1 },
  });
  const sequencial = String(contador.ultimoSequencial).padStart(4, '0');
  return `${ano}-${sequencial}`;
}

function montarArvore(itens) {
  const mapaId = {};
  itens.forEach(item => { mapaId[item.id] = { ...item, filhos: [] }; });

  const raiz = [];
  itens.forEach(item => {
    const no = mapaId[item.id];
    if (!item.parentId) {
      raiz.push(no);
    } else if (mapaId[item.parentId]) {
      mapaId[item.parentId].filhos.push(no);
    }
  });

  const ordenar = (nos) => {
    nos.sort((a, b) => a.ordem - b.ordem);
    nos.forEach(no => ordenar(no.filhos));
  };
  ordenar(raiz);
  return raiz;
}

async function recalcularTotais(orcamentoId, tx = prisma) {
  const agg = await tx.orcamentoItem.aggregate({
    where: { orcamentoId, nivel: 3 },
    _sum: { total: true },
  });

  const totalSemBdi = Math.round(Number(agg._sum.total ?? 0) * 100) / 100;
  const orc = await tx.orcamento.findUnique({
    where: { id: orcamentoId },
    select: { bdiPercentual: true },
  });

  const bdi = Number(orc?.bdiPercentual ?? 0);
  const totalComBdi = Math.round(totalSemBdi * (1 + bdi / 100) * 100) / 100;

  await tx.orcamento.update({
    where: { id: orcamentoId },
    data: { totalSemBdi, totalComBdi },
  });

  return { totalSemBdi, bdiPercentual: bdi, totalComBdi };
}

async function excluirRecursivo(itemId, orcamentoId) {
  const filhos = await prisma.orcamentoItem.findMany({
    where: { parentId: itemId, orcamentoId },
    select: { id: true },
  });
  for (const filho of filhos) await excluirRecursivo(filho.id, orcamentoId);
  await prisma.orcamentoItem.delete({ where: { id: itemId } });
}

async function verificarOrcamento(orcamentoId, empresaId) {
  return prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
}

function sanitizarTextoOpcional(valor, maxLen = 4000) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const limpo = String(valor).trim();
  if (!limpo) return null;
  return limpo.slice(0, maxLen);
}

function validarBdiDetalhesJson(valor) {
  if (valor === undefined) return { ok: true, value: undefined };
  if (valor === null || valor === '') return { ok: true, value: null };
  if (typeof valor !== 'string') {
    return { ok: false, error: 'bdiDetalhesJson deve ser uma string JSON ou null' };
  }
  if (Buffer.byteLength(valor, 'utf8') > 5120) {
    return { ok: false, error: 'bdiDetalhesJson excede o limite de 5 KB' };
  }
  try {
    const parsed = JSON.parse(valor);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'bdiDetalhesJson deve conter um objeto JSON válido' };
    }
    return { ok: true, value: valor };
  } catch {
    return { ok: false, error: 'bdiDetalhesJson contém JSON inválido' };
  }
}

async function listarOrcamentos(empresaId, { status, clienteId, busca } = {}) {
  const statusFiltro = status !== undefined && status !== null ? String(status).trim().toUpperCase() : '';
  if (statusFiltro && !STATUS_ORCAMENTO.includes(statusFiltro)) {
    throw criarErro(400, 'Status inválido');
  }

  const todosEmpresa = await prisma.orcamento.findMany({
    where: {
      empresaId,
      ...(clienteId && { clienteId }),
    },
    include: {
      cliente: { select: { id: true, nome: true } },
      _count: { select: { itens: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });

  const filtradosBusca = busca && String(busca).trim()
    ? todosEmpresa.filter(o => correspondePalavras([o.nome, o.numeroOrcamento, o.cliente?.nome], busca))
    : todosEmpresa;

  const contadoresStatus = {
    TODOS: filtradosBusca.length,
    RASCUNHO: 0,
    ENVIADO: 0,
    APROVADO: 0,
    EM_OBRA: 0,
    RECUSADO: 0,
  };
  for (const o of filtradosBusca) {
    if (Object.prototype.hasOwnProperty.call(contadoresStatus, o.status)) {
      contadoresStatus[o.status] += 1;
    }
  }

  const data = statusFiltro
    ? filtradosBusca.filter(o => o.status === statusFiltro)
    : filtradosBusca;

  const orcamentoIds = data.map(o => o.id);
  const mapaContagem = {};
  if (orcamentoIds.length > 0) {
    for (const loteIds of chunkArray(orcamentoIds, 200)) {
      const contagemNivel3 = await prisma.orcamentoItem.groupBy({
        by: ['orcamentoId'],
        where: {
          orcamentoId: { in: loteIds },
          nivel: 3,
        },
        _count: { id: true },
      });
      for (const c of contagemNivel3) {
        mapaContagem[c.orcamentoId] = c._count.id;
      }
    }
  }

  const dataCorrigida = data.map(o => ({
    ...o,
    _count: { itens: mapaContagem[o.id] ?? 0 },
  }));

  return { data: dataCorrigida, contadoresStatus };
}

async function obterOrcamento(empresaId, orcamentoId) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) return null;

  const [orcamento, itens] = await Promise.all([
    prisma.orcamento.findUnique({
      where: { id: orcamentoId },
      include: { cliente: true },
    }),
    prisma.orcamentoItem.findMany({
      where: { orcamentoId },
      include: { insumo: { select: { codigo: true, descricao: true, unidade: true, fonte: true } } },
      orderBy: { ordem: 'asc' },
    }),
  ]);

  const itensNormalizados = itens.map(it =>
    it.nivel === 3 ? { ...it, baseOrigem: resolverBaseOrigemItem(it) } : it
  );
  const arvore = montarArvore(itensNormalizados);
  const capitulosResumo = arvore
    .filter(n => n.nivel === 1)
    .map(cap => {
      const itensN3 = (cap.filhos || []).flatMap(f => (f.nivel === 2 ? (f.filhos || []) : [f])).filter(i => i.nivel === 3);
      const total = itensN3.reduce((acc, it) => acc + Number(it.total ?? 0), 0);
      return {
        id: cap.id,
        codigo: cap.codigo,
        descricao: cap.descricao,
        qtdItens: itensN3.length,
        total: Math.round(total * 100) / 100,
      };
    });

  return { ...orcamento, arvore, itens: itensNormalizados, capitulosResumo };
}

async function criarOrcamento(empresaId, params = {}) {
  const {
    clienteId,
    nome,
    tipoObra,
    estado,
    desonerado,
    bdiPercentual,
    bdiDetalhesJson,
    bdiTcu,
    observacoes,
    validadeDias,
    condicoesPagamento,
    prazoExecucao,
    tipoPCI,
    enderecoObra,
    areaM2,
  } = params;

  const nomeLimpo = typeof nome === 'string' ? nome.trim() : '';
  if (!nomeLimpo) {
    throw criarErro(400, 'Nome do orçamento é obrigatório');
  }

  const tipoFinal = tipoObra ? String(tipoObra).trim().toUpperCase() : 'NAO_DEFINIDO';
  if (!TIPOS_OBRA.includes(tipoFinal)) {
    throw criarErro(400, `tipoObra inválido. Use: ${TIPOS_OBRA.join(', ')}`);
  }

  const desonBool = desonerado !== undefined ? Boolean(desonerado) : true;
  let bdiFinal = bdiPercentual !== undefined && bdiPercentual !== null && bdiPercentual !== ''
    ? Number(bdiPercentual)
    : null;
  let bdiDetalhesFinal = null;

  if (bdiTcu && typeof bdiTcu === 'object') {
    const tcu = montarBdiTcu({ ...bdiTcu, desonerado: desonBool });
    bdiFinal = tcu.bdiPercentual;
    bdiDetalhesFinal = tcu.bdiDetalhesJson;
  } else {
    const validacaoBdi = validarBdiDetalhesJson(bdiDetalhesJson);
    if (!validacaoBdi.ok) {
      throw criarErro(400, validacaoBdi.error);
    }
    bdiDetalhesFinal = validacaoBdi.value ?? null;
  }

  if (bdiFinal !== null && (!Number.isFinite(bdiFinal) || bdiFinal < 0 || bdiFinal > 200)) {
    throw criarErro(400, 'bdiPercentual deve estar entre 0 e 200');
  }

  if (clienteId) {
    const clienteCheck = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId } });
    if (!clienteCheck) throw criarErro(403, 'Acesso negado a este cliente');
  }

  const anoAtual = new Date().getFullYear();
  const numeroOrcamento = await gerarNumeroOrcamento(anoAtual);
  const versaoAtiva = await prisma.sinapiAtualizacao.findFirst({ where: { ativa: true } });

  const orc = await prisma.orcamento.create({
    data: {
      clienteId: clienteId || null,
      nome: nomeLimpo,
      tipoObra: tipoFinal,
      estado: estado ? String(estado).trim().toUpperCase() : null,
      desonerado: desonBool,
      bdiPercentual: bdiFinal,
      bdiDetalhesJson: bdiDetalhesFinal,
      observacoes: sanitizarTextoOpcional(observacoes, 8000) ?? null,
      validadeDias: validadeDias !== undefined && validadeDias !== null && validadeDias !== '' ? Number(validadeDias) : 30,
      condicoesPagamento: sanitizarTextoOpcional(condicoesPagamento, 500) ?? null,
      prazoExecucao: sanitizarTextoOpcional(prazoExecucao, 200) ?? null,
      enderecoObra: sanitizarTextoOpcional(enderecoObra, 500) ?? null,
      areaM2: areaM2 ? Number(areaM2) : null,
      status: 'RASCUNHO',
      numeroOrcamento,
      empresaId,
      mesReferenceSinapi: versaoAtiva?.mesReferencia ?? null,
      anoReferenceSinapi: versaoAtiva?.anoReferencia ?? null,
    },
    include: { cliente: { select: { id: true, nome: true } } },
  });

  let capitulos = [];
  if (tipoPCI === true || tipoPCI === 'true') {
    await prisma.orcamentoItem.createMany({
      data: CAPITULOS_PCI.map((descricao, idx) => ({
        orcamentoId: orc.id,
        parentId: null,
        nivel: 1,
        ordem: idx,
        codigo: String(idx + 1).padStart(2, '0'),
        descricao,
      })),
    });
    capitulos = await prisma.orcamentoItem.findMany({
      where: { orcamentoId: orc.id, nivel: 1 },
      orderBy: { ordem: 'asc' },
      select: { id: true, codigo: true, descricao: true, ordem: true },
    });
  }

  return capitulos.length > 0 ? { ...orc, capitulos } : orc;
}

async function adicionarCapitulo(empresaId, orcamentoId, { descricao, codigo } = {}) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  const descLimpa = typeof descricao === 'string' ? descricao.trim() : '';
  if (!descLimpa) throw criarErro(400, 'Descrição do capítulo é obrigatória');

  const agg = await prisma.orcamentoItem.aggregate({
    where: { orcamentoId, nivel: 1, parentId: null },
    _max: { ordem: true },
  });
  const ordem = (agg._max.ordem ?? -1) + 1;
  const totalCaps = await prisma.orcamentoItem.count({ where: { orcamentoId, nivel: 1 } });
  const codFinal = codigo && String(codigo).trim()
    ? String(codigo).trim()
    : String(totalCaps + 1).padStart(2, '0');

  return prisma.orcamentoItem.create({
    data: {
      orcamentoId,
      parentId: null,
      nivel: 1,
      ordem,
      codigo: codFinal,
      descricao: descLimpa,
    },
  });
}

function resolverCapituloAlvo(capitulos, itemInput) {
  if (itemInput.capituloId) {
    const porId = capitulos.find(c => c.id === String(itemInput.capituloId).trim());
    if (porId) return porId;
  }

  if (itemInput.capituloCodigo !== undefined && itemInput.capituloCodigo !== null && String(itemInput.capituloCodigo).trim() !== '') {
    const raw = String(itemInput.capituloCodigo).trim();
    const pad2 = /^\d+$/.test(raw) ? raw.padStart(2, '0') : raw;
    const porCod = capitulos.find(c => {
      const cod = String(c.codigo || '').trim();
      return cod === raw || cod === pad2 || cod.replace(/^0+/, '') === raw.replace(/^0+/, '');
    });
    if (porCod) return porCod;
  }

  if (itemInput.capituloDescricao && String(itemInput.capituloDescricao).trim()) {
    const alvoNorm = normalizarTexto(itemInput.capituloDescricao);
    const porDesc = capitulos.find(c => normalizarTexto(c.descricao).includes(alvoNorm));
    if (porDesc) return porDesc;
  }

  return null;
}

/**
 * Adiciona 1..100 itens nível 3 em lote, resolvendo capítulo alvo (id/código/descrição),
 * grupo nível 2 automático e preço oficial SINAPI/Base Própria com fallback SP.
 */
async function adicionarItensEmLote(empresaId, orcamentoId, itens) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  if (!Array.isArray(itens) || itens.length === 0) {
    throw criarErro(400, 'itens deve ser um array com pelo menos 1 item');
  }
  if (itens.length > 100) {
    throw criarErro(400, 'Envie no máximo 100 itens por chamada');
  }

  const capitulos = await prisma.orcamentoItem.findMany({
    where: { orcamentoId, nivel: 1 },
    orderBy: { ordem: 'asc' },
    select: { id: true, codigo: true, descricao: true },
  });
  if (capitulos.length === 0) {
    throw criarErro(400, 'O orçamento ainda não possui capítulos. Crie um capítulo via adicionar_capitulo primeiro.');
  }

  const uf = orc.estado || 'SP';
  const desonerado = Boolean(orc.desonerado);
  const avisos = [];
  const preparados = [];
  let adicionouGoinfra = false;
  let refGoinfraFallback = null;

  for (let i = 0; i < itens.length; i++) {
    const entrada = itens[i] || {};
    const cap = resolverCapituloAlvo(capitulos, entrada);
    if (!cap) {
      const listaCaps = capitulos.map(c => `${c.codigo || '-'} - ${c.descricao}`).join('; ');
      throw criarErro(
        400,
        `Item #${i + 1}: capítulo não encontrado. Informe capituloId, capituloCodigo ou capituloDescricao válido. Capítulos disponíveis: ${listaCaps}`
      );
    }

    const quantidade = Number(entrada.quantidade);
    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      throw criarErro(400, `Item #${i + 1}: quantidade deve ser um número maior que zero`);
    }

    const baseRaw =
      entrada.baseOrigem !== undefined && entrada.baseOrigem !== null && String(entrada.baseOrigem).trim() !== ''
        ? entrada.baseOrigem
        : entrada.origem;
    const baseInformada = baseRaw !== undefined && baseRaw !== null && String(baseRaw).trim() !== '';
    const baseNorm = baseInformada ? normalizarBaseOrigem(baseRaw) : null;
    if (baseInformada && !baseNorm) {
      throw criarErro(
        400,
        `Item #${i + 1}: baseOrigem "${String(baseRaw)}" inválida. Use SINAPI, GOINFRA, PROPRIA ou MANUAL.`
      );
    }

    const codigoInput = entrada.codigo ? String(entrada.codigo).trim() : '';

    if (baseNorm === 'MANUAL') {
      const desc = typeof entrada.descricao === 'string' ? entrada.descricao.trim() : '';
      const unid = typeof entrada.unidade === 'string' ? entrada.unidade.trim() : '';
      const pUnit = Number(entrada.precoUnitario);
      if (!desc || !unid) {
        throw criarErro(400, `Item #${i + 1} (MANUAL): descrição e unidade são obrigatórias`);
      }
      if (!Number.isFinite(pUnit) || pUnit < 0) {
        throw criarErro(400, `Item #${i + 1} (MANUAL): precoUnitario deve ser um número >= 0`);
      }
      preparados.push({
        capituloId: cap.id,
        capituloCodigo: cap.codigo,
        capituloDescricao: cap.descricao,
        codigo: codigoInput || null,
        baseOrigem: 'MANUAL',
        descricao: desc,
        unidade: unid,
        quantidade,
        precoUnitario: Math.round(pUnit * 100) / 100,
        total: Math.round(quantidade * pUnit * 100) / 100,
        insumoId: null,
        origemResolvida: 'MANUAL',
      });
      continue;
    }

    if (!codigoInput) {
      throw criarErro(
        400,
        `Item #${i + 1}: informe o "codigo" (SINAPI, GOINFRA ou BP-XXXX) ou use baseOrigem: "MANUAL" com descrição, unidade e preço estimados.`
      );
    }

    if (baseNorm === 'GOINFRA') {
      const resolvidoG = await resolverPrecoGoinfra(codigoInput, { desonerado });
      if (!resolvidoG) {
        throw criarErro(
          400,
          `Item #${i + 1}: código GOINFRA "${codigoInput}" não encontrado na tabela ativa. ` +
          'Pesquise códigos reais usando buscar_goinfra antes de inserir (preservando zeros à esquerda, ex.: "020135").'
        );
      }

      const precoFinalG = entrada.precoUnitario !== undefined && entrada.precoUnitario !== null
        ? Number(entrada.precoUnitario)
        : resolvidoG.precoUnitario;

      if (precoFinalG === null || !Number.isFinite(precoFinalG) || precoFinalG < 0) {
        throw criarErro(
          400,
          `Item #${i + 1}: o código GOINFRA "${codigoInput}" não possui preço disponível para a modalidade ${desonerado ? 'Desonerado' : 'Não Desonerado'}.`
        );
      }

      if (orc.estado && orc.estado !== 'GO') {
        avisos.push(`Código GOINFRA ${resolvidoG.codigo}: a tabela GOINFRA utiliza preços referenciais do Estado de Goiás (GO).`);
      }

      adicionouGoinfra = true;
      if (!refGoinfraFallback && resolvidoG.mesReferencia && resolvidoG.anoReferencia) {
        refGoinfraFallback = { mes: resolvidoG.mesReferencia, ano: resolvidoG.anoReferencia };
      }

      preparados.push({
        capituloId: cap.id,
        capituloCodigo: cap.codigo,
        capituloDescricao: cap.descricao,
        codigo: resolvidoG.codigo,
        baseOrigem: 'GOINFRA',
        descricao: (typeof entrada.descricao === 'string' && entrada.descricao.trim()) ? entrada.descricao.trim() : resolvidoG.descricao,
        unidade: (typeof entrada.unidade === 'string' && entrada.unidade.trim()) ? entrada.unidade.trim() : (resolvidoG.unidade || 'UN'),
        quantidade,
        precoUnitario: Math.round(precoFinalG * 100) / 100,
        total: Math.round(quantidade * precoFinalG * 100) / 100,
        insumoId: null,
        origemResolvida: 'GOINFRA',
      });
      continue;
    }

    const resolvido = await resolverPrecoCodigo(codigoInput, { uf, desonerado, empresaId });
    if (baseNorm === 'PROPRIA') {
      if (!resolvido || resolvido.origem !== 'BASE_PROPRIA') {
        throw criarErro(
          400,
          `Item #${i + 1}: composição da Base Própria "${codigoInput}" não encontrada. Pesquise códigos BP-XXXX usando listar_base_propria.`
        );
      }
    } else if (!resolvido) {
      throw criarErro(
        400,
        `Item #${i + 1}: código "${codigoInput}" não encontrado no SINAPI nem na Base Própria. ` +
        'Pesquise códigos reais usando buscar_sinapi, buscar_goinfra (com baseOrigem: "GOINFRA") ou listar_base_propria antes de inserir (ou use baseOrigem: "MANUAL" avisando o usuário).'
      );
    }

    const precoFinal = entrada.precoUnitario !== undefined && entrada.precoUnitario !== null
      ? Number(entrada.precoUnitario)
      : resolvido.precoUnitario;

    if (precoFinal === null || !Number.isFinite(precoFinal) || precoFinal < 0) {
      throw criarErro(
        400,
        `Item #${i + 1}: o código "${codigoInput}" não possui preço disponível para ${uf}/${desonerado ? 'Desonerado' : 'Não Desonerado'} (nem fallback SP).`
      );
    }

    if (resolvido.usouFallbackSP) {
      avisos.push(`Código ${resolvido.codigo}: preço de ${uf} indisponível; usado fallback de SP (R$ ${precoFinal.toFixed(2)}).`);
    }

    const baseItemFinal = resolvido.origem === 'BASE_PROPRIA' ? 'PROPRIA' : (baseNorm || 'SINAPI');

    preparados.push({
      capituloId: cap.id,
      capituloCodigo: cap.codigo,
      capituloDescricao: cap.descricao,
      codigo: resolvido.codigo,
      baseOrigem: baseItemFinal,
      descricao: (typeof entrada.descricao === 'string' && entrada.descricao.trim()) ? entrada.descricao.trim() : resolvido.descricao,
      unidade: (typeof entrada.unidade === 'string' && entrada.unidade.trim()) ? entrada.unidade.trim() : (resolvido.unidade || 'UN'),
      quantidade,
      precoUnitario: Math.round(precoFinal * 100) / 100,
      total: Math.round(quantidade * precoFinal * 100) / 100,
      insumoId: resolvido.insumoId || null,
      origemResolvida: resolvido.origem,
    });
  }

  const resultado = await prisma.$transaction(async (tx) => {
    const gruposCache = new Map();
    const ordensCache = new Map();
    const criados = [];

    for (const p of preparados) {
      let grupoId = gruposCache.get(p.capituloId);
      if (!grupoId) {
        let grupo = await tx.orcamentoItem.findFirst({
          where: { orcamentoId, parentId: p.capituloId, nivel: 2 },
          orderBy: { ordem: 'asc' },
        });
        if (!grupo) {
          const aggGrp = await tx.orcamentoItem.aggregate({
            where: { orcamentoId, parentId: p.capituloId },
            _max: { ordem: true },
          });
          grupo = await tx.orcamentoItem.create({
            data: {
              orcamentoId,
              parentId: p.capituloId,
              nivel: 2,
              ordem: (aggGrp._max.ordem ?? -1) + 1,
              descricao: 'Grupo de serviços',
            },
          });
        }
        grupoId = grupo.id;
        gruposCache.set(p.capituloId, grupoId);
      }

      let proxOrdem = ordensCache.get(grupoId);
      if (proxOrdem === undefined) {
        const aggOrd = await tx.orcamentoItem.aggregate({
          where: { orcamentoId, parentId: grupoId },
          _max: { ordem: true },
        });
        proxOrdem = (aggOrd._max.ordem ?? -1) + 1;
      }
      ordensCache.set(grupoId, proxOrdem + 1);

      const criado = await tx.orcamentoItem.create({
        data: {
          orcamentoId,
          parentId: grupoId,
          nivel: 3,
          ordem: proxOrdem,
          codigo: p.codigo,
          baseOrigem: p.baseOrigem,
          descricao: p.descricao,
          unidade: p.unidade,
          quantidade: p.quantidade,
          precoUnitario: p.precoUnitario,
          total: p.total,
          insumoId: p.insumoId,
        },
      });
      criados.push({
        ...criado,
        capituloCodigo: p.capituloCodigo,
        capituloDescricao: p.capituloDescricao,
        origemResolvida: p.origemResolvida,
      });
    }

    if (adicionouGoinfra && orc.mesReferenceGoinfra == null) {
      const versaoGoinfraAtiva = await tx.goinfraAtualizacao.findFirst({
        where: { ativa: true },
        orderBy: { executadoEm: 'desc' },
      });
      const mesRef = versaoGoinfraAtiva?.mesReferencia ?? refGoinfraFallback?.mes ?? null;
      const anoRef = versaoGoinfraAtiva?.anoReferencia ?? refGoinfraFallback?.ano ?? null;
      if (mesRef && anoRef) {
        await tx.orcamento.update({
          where: { id: orcamentoId },
          data: {
            mesReferenceGoinfra: mesRef,
            anoReferenceGoinfra: anoRef,
          },
        });
      }
    }

    const totais = await recalcularTotais(orcamentoId, tx);
    return { criados, totais };
  });

  return {
    adicionados: resultado.criados.length,
    itens: resultado.criados,
    totais: resultado.totais,
    avisos,
  };
}

async function atualizarItemOrcamento(empresaId, orcamentoId, itemId, dados = {}) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  const atual = await prisma.orcamentoItem.findFirst({ where: { id: itemId, orcamentoId } });
  if (!atual) throw criarErro(404, 'Item não encontrado neste orçamento');

  const { descricao, unidade, codigo, baseOrigem, ordem, quantidade, precoUnitario, insumoId } = dados;
  const update = {};
  if (descricao !== undefined) update.descricao = String(descricao);
  if (unidade !== undefined) update.unidade = unidade === null ? null : String(unidade);
  if (codigo !== undefined) update.codigo = codigo === null ? null : String(codigo);
  if (baseOrigem !== undefined) {
    if (baseOrigem === null || String(baseOrigem).trim() === '') {
      update.baseOrigem = null;
    } else {
      const bNorm = normalizarBaseOrigem(baseOrigem);
      if (!bNorm) throw criarErro(400, 'baseOrigem inválida');
      update.baseOrigem = bNorm;
    }
  }
  if (ordem !== undefined) update.ordem = Number(ordem);
  if (quantidade !== undefined) {
    const q = quantidade === null || quantidade === '' ? null : Number(quantidade);
    if (q !== null && (!Number.isFinite(q) || q < 0)) {
      throw criarErro(400, 'quantidade inválida');
    }
    update.quantidade = q;
  }
  if (precoUnitario !== undefined) {
    const p = precoUnitario === null || precoUnitario === '' ? null : Number(precoUnitario);
    if (p !== null && (!Number.isFinite(p) || p < 0)) {
      throw criarErro(400, 'precoUnitario inválido');
    }
    update.precoUnitario = p;
  }
  if (insumoId !== undefined) update.insumoId = insumoId;

  if (quantidade !== undefined || precoUnitario !== undefined) {
    const qtd = quantidade !== undefined ? Number(update.quantidade ?? 0) : Number(atual.quantidade ?? 0);
    const pUnit = precoUnitario !== undefined ? Number(update.precoUnitario ?? 0) : Number(atual.precoUnitario ?? 0);
    update.total = qtd && pUnit ? Math.round(qtd * pUnit * 100) / 100 : null;
  }

  const item = await prisma.orcamentoItem.update({
    where: { id: itemId },
    data: update,
  });

  const totais = atual.nivel === 3 ? await recalcularTotais(orcamentoId) : null;
  return totais ? { item, totais } : { item };
}

async function removerItemOrcamento(empresaId, orcamentoId, itemId, { apenasNivel3 = true } = {}) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  const item = await prisma.orcamentoItem.findFirst({ where: { id: itemId, orcamentoId } });
  if (!item) throw criarErro(404, 'Item não encontrado neste orçamento');

  if (apenasNivel3 && item.nivel !== 3) {
    throw criarErro(400, 'Remoção via MCP permitida apenas para itens individuais (nível 3), não capítulos ou grupos inteiros.');
  }

  await excluirRecursivo(itemId, orcamentoId);
  const totais = await recalcularTotais(orcamentoId);
  return { ok: true, removidoId: itemId, descricao: item.descricao, totais };
}

async function atualizarBdiOrcamento(empresaId, orcamentoId, { bdiPercentual, tcu } = {}) {
  const orc = await verificarOrcamento(orcamentoId, empresaId);
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  let novoBdi;
  let novoDetalhesJson = null;

  if (tcu && typeof tcu === 'object') {
    const calc = montarBdiTcu({ ...tcu, desonerado: Boolean(orc.desonerado) });
    novoBdi = calc.bdiPercentual;
    novoDetalhesJson = calc.bdiDetalhesJson;
  } else if (bdiPercentual !== undefined && bdiPercentual !== null && bdiPercentual !== '') {
    const num = Number(bdiPercentual);
    if (!Number.isFinite(num) || num < 0 || num > 200) {
      throw criarErro(400, 'bdiPercentual deve ser um número entre 0 e 200');
    }
    novoBdi = Math.round(num * 100) / 100;
    novoDetalhesJson = null;
  } else {
    throw criarErro(400, 'Informe "bdiPercentual" (BDI simples) ou o objeto "tcu" (fórmula oficial TCU).');
  }

  await prisma.orcamento.update({
    where: { id: orcamentoId },
    data: {
      bdiPercentual: novoBdi,
      bdiDetalhesJson: novoDetalhesJson,
    },
  });

  const totais = await recalcularTotais(orcamentoId);
  return {
    orcamentoId,
    bdiPercentual: novoBdi,
    bdiDetalhes: novoDetalhesJson ? JSON.parse(novoDetalhesJson) : null,
    totais,
  };
}

module.exports = {
  CAPITULOS_PCI,
  gerarNumeroOrcamento,
  montarArvore,
  recalcularTotais,
  excluirRecursivo,
  verificarOrcamento,
  sanitizarTextoOpcional,
  validarBdiDetalhesJson,
  listarOrcamentos,
  obterOrcamento,
  criarOrcamento,
  adicionarCapitulo,
  adicionarItensEmLote,
  atualizarItemOrcamento,
  removerItemOrcamento,
  atualizarBdiOrcamento,
};
