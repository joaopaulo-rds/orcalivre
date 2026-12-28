'use strict';
// services/goinfraService.js — Consulta, detalhamento e gestão de versões GOINFRA Obras Civis
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { buscarIdsPaginados } = require('../lib/busca');

function parseDesonerado(val) {
  if (val === undefined || val === null || val === '') return false;
  if (typeof val === 'boolean') return val;
  return String(val) === 'true' || String(val) === '1';
}

function numOrNull(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function listarVersoesGoinfra() {
  return prisma.goinfraAtualizacao.findMany({
    orderBy: [{ anoReferencia: 'desc' }, { mesReferencia: 'desc' }, { executadoEm: 'desc' }],
  });
}

async function obterVersaoAtivaGoinfra() {
  return prisma.goinfraAtualizacao.findFirst({
    where: { ativa: true },
    orderBy: { executadoEm: 'desc' },
  });
}

async function obterStatsGoinfra() {
  const [versao, totalInsumos, totalComposicoes, totalMateriais, totalMaoDeObra, totalAnalitico] = await Promise.all([
    obterVersaoAtivaGoinfra(),
    prisma.goinfraInsumo.count({ where: { ativo: true } }),
    prisma.goinfraComposicao.count({ where: { ativo: true } }),
    prisma.goinfraInsumo.count({ where: { ativo: true, tipo: 'MATERIAL' } }),
    prisma.goinfraInsumo.count({ where: { ativo: true, tipo: 'MAO_DE_OBRA' } }),
    prisma.goinfraComposicaoItem.count({
      where: { composicao: { ativo: true } },
    }),
  ]);

  return {
    versao: versao
      ? {
          id: versao.id,
          mes: versao.mesReferencia,
          ano: versao.anoReferencia,
          tabelaSemDeson: versao.tabelaSemDeson,
          tabelaComDeson: versao.tabelaComDeson,
          dataImportacao: versao.executadoEm,
        }
      : null,
    totalInsumos,
    totalMateriais,
    totalMaoDeObra,
    totalComposicoes,
    totalItens: totalInsumos + totalComposicoes,
    totalAnalitico,
  };
}

async function listarGruposGoinfra() {
  const [gruposComp, gruposIns] = await Promise.all([
    prisma.goinfraComposicao.findMany({
      where: { ativo: true, grupo: { not: null } },
      select: { grupo: true },
      distinct: ['grupo'],
      orderBy: { grupo: 'asc' },
    }),
    prisma.goinfraInsumo.findMany({
      where: { ativo: true, grupo: { not: null } },
      select: { grupo: true },
      distinct: ['grupo'],
      orderBy: { grupo: 'asc' },
    }),
  ]);

  return {
    composicoes: gruposComp.map((g) => g.grupo).filter(Boolean),
    insumos: gruposIns.map((g) => g.grupo).filter(Boolean),
  };
}

async function buscarComposicoesGoinfra({ busca, naoContem, grupo, desonerado, page = 1, limit = 40 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Math.min(200, Number(limit) || 40));
  const skip = (pageNum - 1) * limitNum;
  const desonBool = parseDesonerado(desonerado);

  const usaBuscaTexto = Boolean(
    (busca && String(busca).trim()) ||
    (naoContem && String(naoContem).trim()) ||
    (grupo && String(grupo).trim())
  );

  let composicoes;
  let total;

  if (usaBuscaTexto) {
    const ativoSql = config.isSqlite() ? 'gc."ativo" = 1' : 'gc."ativo" = true';
    const resultadoIds = await buscarIdsPaginados({
      prisma,
      tabela: 'goinfra_composicoes',
      alias: 'gc',
      colunasBusca: ['codigo', 'descricao'],
      colunaNaoContem: 'descricao',
      colunaGrupo: 'grupo',
      grupo: grupo || null,
      busca: busca || null,
      naoContem: naoContem || null,
      whereExtraSql: [ativoSql],
      orderBySql: 'gc."codigo" ASC',
      page: pageNum,
      limit: limitNum,
    });
    total = resultadoIds.total;
    composicoes = resultadoIds.ids.length > 0
      ? await prisma.goinfraComposicao.findMany({
          where: { id: { in: resultadoIds.ids } },
          orderBy: { codigo: 'asc' },
        })
      : [];
  } else {
    [composicoes, total] = await Promise.all([
      prisma.goinfraComposicao.findMany({
        where: { ativo: true },
        skip,
        take: limitNum,
        orderBy: { codigo: 'asc' },
      }),
      prisma.goinfraComposicao.count({ where: { ativo: true } }),
    ]);
  }

  const data = composicoes.map((comp) => {
    const precoMaterial = desonBool ? numOrNull(comp.materialDeson) : numOrNull(comp.materialNaoDeson);
    const precoMaoObra = desonBool ? numOrNull(comp.maoObraDeson) : numOrNull(comp.maoObraNaoDeson);
    const precoUnitario = desonBool ? numOrNull(comp.precoDesonerado) : numOrNull(comp.precoNaoDesonerado);

    return {
      id: comp.id,
      codigo: comp.codigo,
      descricao: comp.descricao,
      unidade: comp.unidade,
      grupo: comp.grupo,
      mesReferencia: comp.mesReferencia,
      anoReferencia: comp.anoReferencia,
      desonerado: desonBool,
      precoMaterial,
      precoMaoObra,
      precoUnitario,
      materialNaoDeson: numOrNull(comp.materialNaoDeson),
      maoObraNaoDeson: numOrNull(comp.maoObraNaoDeson),
      precoNaoDesonerado: numOrNull(comp.precoNaoDesonerado),
      materialDeson: numOrNull(comp.materialDeson),
      maoObraDeson: numOrNull(comp.maoObraDeson),
      precoDesonerado: numOrNull(comp.precoDesonerado),
    };
  });

  return {
    data,
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    },
  };
}

async function detalharComposicaoGoinfra(codigo, { desonerado } = {}) {
  const desonBool = parseDesonerado(desonerado);
  const codStr = String(codigo || '').trim();

  const composicao = await prisma.goinfraComposicao.findFirst({
    where: { codigo: codStr, ativo: true },
    include: {
      itens: {
        orderBy: { ordem: 'asc' },
      },
    },
  });

  if (!composicao) return null;

  const itensFormatados = composicao.itens.map((it) => {
    const precoUnitario = desonBool
      ? numOrNull(it.precoUnitarioDeson)
      : numOrNull(it.precoUnitarioNaoDeson);
    const encargos = desonBool
      ? numOrNull(it.encargosDeson)
      : numOrNull(it.encargosNaoDeson);
    const coeficiente = Number(it.coeficiente);
    const subtotal = precoUnitario !== null ? Math.round(precoUnitario * coeficiente * 100) / 100 : null;

    return {
      id: it.id,
      composicaoId: it.composicaoId,
      itemTipo: it.itemTipo,
      itemCodigo: it.itemCodigo,
      itemDescricao: it.itemDescricao,
      unidade: it.unidade,
      coeficiente,
      salarioBase: numOrNull(it.salarioBase),
      encargos,
      precoUnitario,
      subtotal,
      precoUnitarioNaoDeson: numOrNull(it.precoUnitarioNaoDeson),
      precoUnitarioDeson: numOrNull(it.precoUnitarioDeson),
      encargosNaoDeson: numOrNull(it.encargosNaoDeson),
      encargosDeson: numOrNull(it.encargosDeson),
      ordem: it.ordem,
    };
  });

  const itensMaoDeObra = itensFormatados.filter((i) => i.itemTipo === 'MAO_DE_OBRA');
  const itensMateriais = itensFormatados.filter((i) => i.itemTipo === 'MATERIAL');
  const itensOutros = itensFormatados.filter((i) => i.itemTipo !== 'MAO_DE_OBRA' && i.itemTipo !== 'MATERIAL');

  const totalMaterial = desonBool ? numOrNull(composicao.materialDeson) : numOrNull(composicao.materialNaoDeson);
  const totalMaoObra = desonBool ? numOrNull(composicao.maoObraDeson) : numOrNull(composicao.maoObraNaoDeson);
  const precoTotal = desonBool ? numOrNull(composicao.precoDesonerado) : numOrNull(composicao.precoNaoDesonerado);

  return {
    id: composicao.id,
    codigo: composicao.codigo,
    descricao: composicao.descricao,
    unidade: composicao.unidade,
    grupo: composicao.grupo,
    mesReferencia: composicao.mesReferencia,
    anoReferencia: composicao.anoReferencia,
    desonerado: desonBool,
    totalMaterial,
    totalMaoObra,
    precoTotal,
    materialNaoDeson: numOrNull(composicao.materialNaoDeson),
    maoObraNaoDeson: numOrNull(composicao.maoObraNaoDeson),
    precoNaoDesonerado: numOrNull(composicao.precoNaoDesonerado),
    materialDeson: numOrNull(composicao.materialDeson),
    maoObraDeson: numOrNull(composicao.maoObraDeson),
    precoDesonerado: numOrNull(composicao.precoDesonerado),
    itens: itensFormatados,
    itensMaoDeObra,
    itensMateriais,
    itensOutros,
  };
}

async function buscarInsumosGoinfra({ busca, naoContem, tipo, grupo, desonerado, page = 1, limit = 40 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Math.min(200, Number(limit) || 40));
  const skip = (pageNum - 1) * limitNum;
  const desonBool = parseDesonerado(desonerado);

  const tipoUpper = tipo ? String(tipo).trim().toUpperCase() : null;
  const tipoValido = tipoUpper === 'MATERIAL' || tipoUpper === 'MAO_DE_OBRA' ? tipoUpper : null;

  const usaBuscaTexto = Boolean(
    (busca && String(busca).trim()) ||
    (naoContem && String(naoContem).trim()) ||
    (grupo && String(grupo).trim())
  );

  let insumos;
  let total;

  if (usaBuscaTexto) {
    const ativoSql = config.isSqlite() ? 'gi."ativo" = 1' : 'gi."ativo" = true';
    const whereExtraSql = [ativoSql];
    const paramsExtras = [];

    if (tipoValido) {
      whereExtraSql.push(`gi."tipo" = {{P${paramsExtras.length}}}`);
      paramsExtras.push(tipoValido);
    }

    const resultadoIds = await buscarIdsPaginados({
      prisma,
      tabela: 'goinfra_insumos',
      alias: 'gi',
      colunasBusca: ['codigo', 'descricao'],
      colunaNaoContem: 'descricao',
      colunaGrupo: 'grupo',
      grupo: grupo || null,
      busca: busca || null,
      naoContem: naoContem || null,
      whereExtraSql,
      paramsExtras,
      orderBySql: 'gi."codigo" ASC',
      page: pageNum,
      limit: limitNum,
    });
    total = resultadoIds.total;
    insumos = resultadoIds.ids.length > 0
      ? await prisma.goinfraInsumo.findMany({
          where: { id: { in: resultadoIds.ids } },
          orderBy: { codigo: 'asc' },
        })
      : [];
  } else {
    const where = {
      ativo: true,
      ...(tipoValido && { tipo: tipoValido }),
    };
    [insumos, total] = await Promise.all([
      prisma.goinfraInsumo.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { codigo: 'asc' },
      }),
      prisma.goinfraInsumo.count({ where }),
    ]);
  }

  const data = insumos.map((ins) => {
    const precoUnitario = desonBool
      ? (numOrNull(ins.precoDesonerado) ?? numOrNull(ins.precoNaoDesonerado))
      : (numOrNull(ins.precoNaoDesonerado) ?? numOrNull(ins.precoDesonerado));
    const encargos = desonBool ? numOrNull(ins.encargosDeson) : numOrNull(ins.encargosNaoDeson);

    return {
      id: ins.id,
      codigo: ins.codigo,
      descricao: ins.descricao,
      unidade: ins.unidade,
      tipo: ins.tipo,
      grupo: ins.grupo,
      salarioBase: numOrNull(ins.salarioBase),
      encargos,
      precoUnitario,
      desonerado: desonBool,
      encargosNaoDeson: numOrNull(ins.encargosNaoDeson),
      encargosDeson: numOrNull(ins.encargosDeson),
      precoNaoDesonerado: numOrNull(ins.precoNaoDesonerado),
      precoDesonerado: numOrNull(ins.precoDesonerado),
      mesReferencia: ins.mesReferencia,
      anoReferencia: ins.anoReferencia,
    };
  });

  return {
    data,
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    },
  };
}

async function ativarVersaoGoinfra(id) {
  const versao = await prisma.goinfraAtualizacao.findUnique({ where: { id } });
  if (!versao) return null;

  const { mesReferencia: mes, anoReferencia: ano } = versao;
  const resultados = await prisma.$transaction([
    prisma.goinfraAtualizacao.updateMany({ data: { ativa: false } }),
    prisma.goinfraAtualizacao.update({ where: { id }, data: { ativa: true } }),
    prisma.goinfraInsumo.updateMany({
      where: { NOT: { mesReferencia: mes, anoReferencia: ano } },
      data: { ativo: false },
    }),
    prisma.goinfraInsumo.updateMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      data: { ativo: true },
    }),
    prisma.goinfraComposicao.updateMany({
      where: { NOT: { mesReferencia: mes, anoReferencia: ano } },
      data: { ativo: false },
    }),
    prisma.goinfraComposicao.updateMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      data: { ativo: true },
    }),
  ]);

  return resultados[1];
}

async function resolverPrecoGoinfra(codigo, { desonerado = false } = {}) {
  const codLimpo = String(codigo || '').trim();
  if (!codLimpo) return null;

  const desonBool = parseDesonerado(desonerado);

  // 1. Composição GOINFRA
  const comp = await prisma.goinfraComposicao.findFirst({
    where: { codigo: codLimpo, ativo: true },
  });
  if (comp) {
    const precoUnitario = desonBool
      ? (numOrNull(comp.precoDesonerado) ?? numOrNull(comp.precoNaoDesonerado))
      : (numOrNull(comp.precoNaoDesonerado) ?? numOrNull(comp.precoDesonerado));
    return {
      origem: 'GOINFRA',
      baseOrigem: 'GOINFRA',
      tipoGoinfra: 'COMPOSICAO',
      codigo: comp.codigo,
      descricao: comp.descricao,
      unidade: comp.unidade,
      precoUnitario,
      mesReferencia: comp.mesReferencia,
      anoReferencia: comp.anoReferencia,
      usouFallbackSP: false,
      insumoId: null,
    };
  }

  // 2. Insumo GOINFRA (Material ou Mão de Obra)
  const ins = await prisma.goinfraInsumo.findFirst({
    where: { codigo: codLimpo, ativo: true },
  });
  if (ins) {
    const precoUnitario = desonBool
      ? (numOrNull(ins.precoDesonerado) ?? numOrNull(ins.precoNaoDesonerado))
      : (numOrNull(ins.precoNaoDesonerado) ?? numOrNull(ins.precoDesonerado));
    return {
      origem: 'GOINFRA',
      baseOrigem: 'GOINFRA',
      tipoGoinfra: ins.tipo,
      codigo: ins.codigo,
      descricao: ins.descricao,
      unidade: ins.unidade,
      precoUnitario,
      mesReferencia: ins.mesReferencia,
      anoReferencia: ins.anoReferencia,
      usouFallbackSP: false,
      insumoId: null,
    };
  }

  return null;
}

module.exports = {
  listarVersoesGoinfra,
  obterVersaoAtivaGoinfra,
  obterStatsGoinfra,
  listarGruposGoinfra,
  buscarComposicoesGoinfra,
  detalharComposicaoGoinfra,
  buscarInsumosGoinfra,
  ativarVersaoGoinfra,
  resolverPrecoGoinfra,
};
