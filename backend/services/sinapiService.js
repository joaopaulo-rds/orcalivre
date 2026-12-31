'use strict';
// services/sinapiService.js — Busca e detalhamento SINAPI compartilhados entre rotas e MCP
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { UFS } = require('../lib/pacoteSchema');
const { buscarIdsPaginados } = require('../lib/busca');
const { criarErro } = require('./domainError');

function parseDesonerado(val) {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'boolean') return val;
  return String(val) === 'true' || String(val) === '1';
}

async function buscarComposicoes({ busca, uf, desonerado, grupo, naoContem, page = 1, limit = 40 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 40);
  const skip = (pageNum - 1) * limitNum;
  const ufUpper = uf ? String(uf).toUpperCase() : null;
  const desonBool = parseDesonerado(desonerado);

  const usaBuscaTexto = Boolean(
    (busca && String(busca).trim()) ||
    (naoContem && String(naoContem).trim()) ||
    (grupo && String(grupo).trim())
  );

  const includePrecos = ufUpper
    ? {
        precos: {
          where: {
            uf: ufUpper,
            ...(desonBool !== undefined && { desonerado: desonBool }),
          },
          select: { uf: true, desonerado: true, precoUnitario: true, pctAtribuidoSp: true },
          take: 1,
        },
      }
    : false;

  let composicoes;
  let total;

  if (usaBuscaTexto) {
    const ativoSql = config.isSqlite() ? 'c."ativo" = 1' : 'c."ativo" = true';
    const whereExtraSql = [ativoSql];
    if (ufUpper) {
      whereExtraSql.push(
        'EXISTS (SELECT 1 FROM "composicao_precos" cp WHERE cp."composicaoId" = c."id" AND cp."precoUnitario" IS NOT NULL)'
      );
    }
    const resultadoIds = await buscarIdsPaginados({
      prisma,
      tabela: 'composicoes',
      alias: 'c',
      colunasBusca: ['codigoSinapi', 'descricao'],
      colunaNaoContem: 'descricao',
      colunaGrupo: 'classificacao',
      grupo: grupo || null,
      busca: busca || null,
      naoContem: naoContem || null,
      whereExtraSql,
      orderBySql: 'c."codigoSinapi" ASC',
      page: pageNum,
      limit: limitNum,
    });
    total = resultadoIds.total;
    composicoes = resultadoIds.ids.length > 0
      ? await prisma.composicao.findMany({
          where: { id: { in: resultadoIds.ids } },
          orderBy: { codigoSinapi: 'asc' },
          include: includePrecos,
        })
      : [];
  } else {
    const whereComPreco = ufUpper ? {
      ativo: true,
      precos: {
        some: {
          precoUnitario: { not: null },
        },
      },
    } : { ativo: true };

    [composicoes, total] = await Promise.all([
      prisma.composicao.findMany({
        where: whereComPreco,
        skip,
        take: limitNum,
        orderBy: { codigoSinapi: 'asc' },
        include: includePrecos,
      }),
      prisma.composicao.count({ where: whereComPreco }),
    ]);
  }

  let precosSPMap = {};
  if (ufUpper && ufUpper !== 'SP') {
    const semPreco = composicoes.filter(c => !c.precos || c.precos.length === 0);
    if (semPreco.length > 0) {
      const idsSemPreco = semPreco.map(c => c.id);
      const precosSP = await prisma.composicaoPreco.findMany({
        where: {
          composicaoId: { in: idsSemPreco },
          uf: 'SP',
          ...(desonBool !== undefined && { desonerado: desonBool }),
          precoUnitario: { not: null },
        },
        select: { composicaoId: true, precoUnitario: true },
      });
      precosSPMap = Object.fromEntries(precosSP.map(p => [p.composicaoId, p.precoUnitario]));
    }
  }

  const data = composicoes.map(comp => {
    if (!ufUpper || !comp.precos) return comp;
    const { precos, ...resto } = comp;
    const precoUF = precos[0]?.precoUnitario ?? null;
    if (precoUF !== null) {
      return {
        ...resto,
        precoUnitario: precoUF,
        pctAtribuidoSp: precos[0]?.pctAtribuidoSp != null ? Number(precos[0].pctAtribuidoSp) : null,
        uf: ufUpper,
        usouFallbackSP: false,
      };
    }
    const precoSP = precosSPMap[comp.id] ?? null;
    return {
      ...resto,
      precoUnitario: precoSP,
      precoFallbackSP: precoSP,
      pctAtribuidoSp: null,
      uf: ufUpper,
      usouFallbackSP: precoSP !== null,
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

async function listarGruposComposicoes() {
  const grupos = await prisma.composicao.findMany({
    where: { ativo: true, classificacao: { not: null } },
    select: { classificacao: true },
    distinct: ['classificacao'],
    orderBy: { classificacao: 'asc' },
  });
  return grupos.map(g => g.classificacao);
}

async function detalharComposicao(codigo, { uf, desonerado } = {}) {
  const ufUpper = uf ? String(uf).toUpperCase() : null;
  const desoneradoBool = parseDesonerado(desonerado);

  const composicao = await prisma.composicao.findFirst({
    where: { codigoSinapi: String(codigo), ativo: true },
    include: {
      precos: ufUpper
        ? {
            where: {
              uf: ufUpper,
              ...(desoneradoBool !== undefined && {
                desonerado: desoneradoBool,
              }),
            },
          }
        : { orderBy: [{ uf: 'asc' }, { desonerado: 'asc' }] },
      itens: {
        orderBy: { itemTipo: 'asc' },
      },
    },
  });

  if (!composicao) return null;

  let precoTotal = ufUpper && composicao.precos[0]?.precoUnitario != null
    ? Number(composicao.precos[0].precoUnitario)
    : null;
  let precoFallbackSP = null;
  let usouFallbackSP = false;

  if (ufUpper && ufUpper !== 'SP' && precoTotal === null) {
    const precoSPReg = await prisma.composicaoPreco.findFirst({
      where: {
        composicaoId: composicao.id,
        uf: 'SP',
        ...(desoneradoBool !== undefined && { desonerado: desoneradoBool }),
        precoUnitario: { not: null },
      },
      select: { precoUnitario: true },
    });
    if (precoSPReg?.precoUnitario != null) {
      precoTotal = Number(precoSPReg.precoUnitario);
      precoFallbackSP = String(precoSPReg.precoUnitario);
      usouFallbackSP = true;
    }
  }

  let itensEnriquecidos = composicao.itens;
  if (ufUpper && composicao.itens.length > 0) {
    const codigos = composicao.itens.map(it => it.itemCodigo);
    const filtroDesonerado = desoneradoBool !== undefined ? { desonerado: desoneradoBool } : {};

    const [insumosPrecos, subCompsPrecos] = await Promise.all([
      prisma.insumo.findMany({
        where: { codigo: { in: codigos }, ativo: true },
        include: {
          precos: {
            where: { uf: ufUpper, ...filtroDesonerado },
            take: 1,
          },
        },
      }),
      prisma.composicao.findMany({
        where: { codigoSinapi: { in: codigos }, ativo: true },
        include: {
          precos: {
            where: { uf: ufUpper, ...filtroDesonerado },
            take: 1,
          },
        },
      }),
    ]);

    const insumosSemPreco = insumosPrecos.filter(i => !i.precos || i.precos.length === 0 || i.precos[0]?.precoUnitario == null).map(i => i.codigo);
    const subCompsSemPreco = subCompsPrecos.filter(c => !c.precos || c.precos.length === 0 || c.precos[0]?.precoUnitario == null).map(c => c.codigoSinapi);

    const [insumosSP, subCompsSP] = ufUpper !== 'SP' ? await Promise.all([
      insumosSemPreco.length > 0 ? prisma.insumo.findMany({
        where: { codigo: { in: insumosSemPreco }, ativo: true },
        include: {
          precos: {
            where: { uf: 'SP', ...filtroDesonerado },
            take: 1,
          },
        },
      }) : [],
      subCompsSemPreco.length > 0 ? prisma.composicao.findMany({
        where: { codigoSinapi: { in: subCompsSemPreco }, ativo: true },
        include: {
          precos: {
            where: { uf: 'SP', ...filtroDesonerado },
            take: 1,
          },
        },
      }) : [],
    ]) : [[], []];

    const insumoPrecoMap = new Map();
    const insumoFallbackSPSet = new Set();
    for (const ins of insumosPrecos) {
      insumoPrecoMap.set(ins.codigo, ins.precos?.[0]?.precoUnitario ?? null);
    }
    for (const ins of insumosSP) {
      if (!insumoPrecoMap.has(ins.codigo) || insumoPrecoMap.get(ins.codigo) === null) {
        insumoPrecoMap.set(ins.codigo, ins.precos?.[0]?.precoUnitario ?? null);
        if (ins.precos?.[0]?.precoUnitario != null) insumoFallbackSPSet.add(ins.codigo);
      }
    }

    const subCompPrecoMap = new Map();
    const subCompFallbackSPSet = new Set();
    for (const comp of subCompsPrecos) {
      subCompPrecoMap.set(comp.codigoSinapi, comp.precos?.[0]?.precoUnitario ?? null);
    }
    for (const comp of subCompsSP) {
      if (!subCompPrecoMap.has(comp.codigoSinapi) || subCompPrecoMap.get(comp.codigoSinapi) === null) {
        subCompPrecoMap.set(comp.codigoSinapi, comp.precos?.[0]?.precoUnitario ?? null);
        if (comp.precos?.[0]?.precoUnitario != null) subCompFallbackSPSet.add(comp.codigoSinapi);
      }
    }

    itensEnriquecidos = composicao.itens.map(item => ({
      ...item,
      precoUnitario: item.itemTipo === 'INSUMO'
        ? (insumoPrecoMap.get(item.itemCodigo) ?? null)
        : (subCompPrecoMap.get(item.itemCodigo) ?? null),
      usouFallbackSP: item.itemTipo === 'INSUMO'
        ? insumoFallbackSPSet.has(item.itemCodigo)
        : subCompFallbackSPSet.has(item.itemCodigo),
    }));
  }

  const pctAtribuidoSp =
    ufUpper && !usouFallbackSP && composicao.precos[0]?.pctAtribuidoSp != null
      ? Number(composicao.precos[0].pctAtribuidoSp)
      : null;

  return { ...composicao, itens: itensEnriquecidos, precoTotal, precoFallbackSP, usouFallbackSP, pctAtribuidoSp };
}

async function buscarInsumos({ busca, uf, desonerado, fonte, naoContem, page = 1, limit = 40 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 40);
  const skip = (pageNum - 1) * limitNum;
  const ufUpper = uf ? String(uf).toUpperCase() : null;
  const desonBool = parseDesonerado(desonerado);

  if (fonte && !config.FONTES_INSUMO.includes(String(fonte))) {
    throw criarErro(400, `Fonte inválida. Use: ${config.FONTES_INSUMO.join(', ')}`);
  }

  const usaBuscaTexto = Boolean(
    (busca && String(busca).trim()) ||
    (naoContem && String(naoContem).trim())
  );

  const includePrecos = ufUpper
    ? {
        precos: {
          where: {
            uf: ufUpper,
            ...(desonBool !== undefined && {
              desonerado: desonBool,
            }),
            precoUnitario: { not: null },
          },
          select: { uf: true, desonerado: true, precoUnitario: true },
          take: 1,
        },
      }
    : false;

  let insumos;
  let total;

  if (usaBuscaTexto) {
    const ativoSql = config.isSqlite() ? 'i."ativo" = 1' : 'i."ativo" = true';
    const whereExtraSql = [ativoSql];
    const paramsExtras = [];

    if (fonte) {
      whereExtraSql.push(`i."fonte" = {{P${paramsExtras.length}}}`);
      paramsExtras.push(String(fonte));
    }
    if (ufUpper) {
      whereExtraSql.push(
        'EXISTS (SELECT 1 FROM "insumo_precos" ip WHERE ip."insumoId" = i."id" AND ip."precoUnitario" IS NOT NULL)'
      );
    }

    const resultadoIds = await buscarIdsPaginados({
      prisma,
      tabela: 'insumos',
      alias: 'i',
      colunasBusca: ['codigo', 'descricao'],
      colunaNaoContem: 'descricao',
      busca: busca || null,
      naoContem: naoContem || null,
      whereExtraSql,
      paramsExtras,
      orderBySql: 'i."codigo" ASC',
      page: pageNum,
      limit: limitNum,
    });

    total = resultadoIds.total;
    insumos = resultadoIds.ids.length > 0
      ? await prisma.insumo.findMany({
          where: { id: { in: resultadoIds.ids } },
          orderBy: { codigo: 'asc' },
          include: includePrecos,
        })
      : [];
  } else {
    const where = {
      ativo: true,
      ...(fonte && { fonte: String(fonte) }),
    };
    const whereComPreco = ufUpper ? {
      ...where,
      precos: {
        some: {
          precoUnitario: { not: null },
        },
      },
    } : where;

    [insumos, total] = await Promise.all([
      prisma.insumo.findMany({
        where: whereComPreco,
        skip,
        take: limitNum,
        orderBy: { codigo: 'asc' },
        include: includePrecos,
      }),
      prisma.insumo.count({ where: whereComPreco }),
    ]);
  }

  let precosSPMap = {};
  if (ufUpper && ufUpper !== 'SP') {
    const semPreco = insumos.filter(i => !i.precos || i.precos.length === 0);
    if (semPreco.length > 0) {
      const idsSemPreco = semPreco.map(i => i.id);
      const precosSP = await prisma.insumoPreco.findMany({
        where: {
          insumoId: { in: idsSemPreco },
          uf: 'SP',
          ...(desonBool !== undefined && { desonerado: desonBool }),
          precoUnitario: { not: null },
        },
        select: { insumoId: true, precoUnitario: true },
      });
      precosSPMap = Object.fromEntries(precosSP.map(p => [p.insumoId, p.precoUnitario]));
    }
  }

  const data = insumos.map(insumo => {
    if (!ufUpper || !insumo.precos) return insumo;
    const { precos, ...resto } = insumo;
    const precoUF = precos[0]?.precoUnitario ?? null;
    if (precoUF !== null) {
      return { ...resto, precoUnitario: precoUF, uf: ufUpper, usouFallbackSP: false };
    }
    const precoSP = precosSPMap[insumo.id] ?? null;
    return {
      ...resto,
      precoUnitario: precoSP,
      precoFallbackSP: precoSP,
      uf: ufUpper,
      usouFallbackSP: precoSP !== null,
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

/**
 * Resolve preço oficial e metadados de um código (`BP-*`, composição SINAPI ou insumo SINAPI)
 * com fallback automático para SP.
 */
async function resolverPrecoCodigo(codigo, { uf = 'SP', desonerado = false, empresaId = null } = {}) {
  const codLimpo = String(codigo || '').trim();
  if (!codLimpo) return null;

  const ufUpper = String(uf || 'SP').toUpperCase();
  const desonBool = Boolean(desonerado);

  // 1. Base Própria (BP-XXXX)
  if (codLimpo.toUpperCase().startsWith('BP-')) {
    if (!empresaId) return null;
    const compProp = await prisma.basePropiaComposicao.findFirst({
      where: { empresaId, codigo: codLimpo.toUpperCase() },
    });
    if (!compProp) return null;
    return {
      origem: 'BASE_PROPRIA',
      codigo: compProp.codigo,
      descricao: compProp.descricao,
      unidade: compProp.unidade,
      precoUnitario: Number(compProp.precoUnitario ?? 0),
      usouFallbackSP: false,
      insumoId: null,
    };
  }

  // 2. Composição SINAPI
  const ufsBusca = ufUpper !== 'SP' ? [ufUpper, 'SP'] : ['SP'];
  const comp = await prisma.composicao.findFirst({
    where: { codigoSinapi: codLimpo, ativo: true },
    include: {
      precos: {
        where: { uf: { in: ufsBusca }, desonerado: desonBool, precoUnitario: { not: null } },
        select: { uf: true, precoUnitario: true },
      },
    },
  });
  if (comp) {
    const pUF = comp.precos.find(p => p.uf === ufUpper && p.precoUnitario != null);
    const pSP = comp.precos.find(p => p.uf === 'SP' && p.precoUnitario != null);
    const preco = pUF ? Number(pUF.precoUnitario) : (pSP ? Number(pSP.precoUnitario) : null);
    return {
      origem: 'SINAPI_COMPOSICAO',
      codigo: comp.codigoSinapi,
      descricao: comp.descricao,
      unidade: comp.unidade,
      precoUnitario: preco,
      usouFallbackSP: !pUF && Boolean(pSP),
      insumoId: null,
    };
  }

  // 3. Insumo SINAPI
  const ins = await prisma.insumo.findFirst({
    where: { codigo: codLimpo, ativo: true },
    include: {
      precos: {
        where: { uf: { in: ufsBusca }, desonerado: desonBool, precoUnitario: { not: null } },
        select: { uf: true, precoUnitario: true },
      },
    },
  });
  if (ins) {
    const pUF = ins.precos.find(p => p.uf === ufUpper && p.precoUnitario != null);
    const pSP = ins.precos.find(p => p.uf === 'SP' && p.precoUnitario != null);
    const preco = pUF ? Number(pUF.precoUnitario) : (pSP ? Number(pSP.precoUnitario) : null);
    return {
      origem: 'SINAPI_INSUMO',
      codigo: ins.codigo,
      descricao: ins.descricao,
      unidade: ins.unidade,
      precoUnitario: preco,
      usouFallbackSP: !pUF && Boolean(pSP),
      insumoId: ins.id,
    };
  }

  return null;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function montarComparativoUf({
  tipo,
  codigo,
  descricao,
  unidade,
  classificacao,
  precos,
  ufReferencia,
  desonerado,
}) {
  const ufRefUpper = String(ufReferencia || '').trim().toUpperCase();
  const ufRef = UFS.includes(ufRefUpper) ? ufRefUpper : 'SP';

  const mapaPrecos = new Map();
  for (const reg of precos || []) {
    if (reg.precoUnitario === null || reg.precoUnitario === undefined) continue;
    const preco = Number(reg.precoUnitario);
    if (!Number.isFinite(preco) || preco <= 0) continue;
    const uf = String(reg.uf || '').trim().toUpperCase();
    if (!UFS.includes(uf)) continue;
    mapaPrecos.set(uf, {
      preco: round2(preco),
      pctAtribuidoSp:
        reg.pctAtribuidoSp !== null && reg.pctAtribuidoSp !== undefined
          ? round2(Number(reg.pctAtribuidoSp))
          : null,
    });
  }

  let menor = null;
  let maior = null;
  let soma = 0;
  let totalUfsComPreco = 0;

  for (const uf of UFS) {
    const entry = mapaPrecos.get(uf);
    if (!entry) continue;
    totalUfsComPreco++;
    soma += entry.preco;
    if (!menor || entry.preco < menor.preco) {
      menor = { uf, preco: entry.preco };
    }
    if (!maior || entry.preco > maior.preco) {
      maior = { uf, preco: entry.preco };
    }
  }

  const mediaNacional = totalUfsComPreco > 0 ? round2(soma / totalUfsComPreco) : null;
  const amplitudePercentual =
    menor && maior && menor.preco > 0
      ? round2(((maior.preco - menor.preco) / menor.preco) * 100)
      : null;
  const precoReferencia = mapaPrecos.get(ufRef)?.preco ?? null;

  const estados = UFS.map((uf) => {
    const entry = mapaPrecos.get(uf) || null;
    const preco = entry ? entry.preco : null;
    return {
      uf,
      preco,
      pctAtribuidoSp: entry ? entry.pctAtribuidoSp : null,
      desvioVsReferenciaPct:
        preco !== null && precoReferencia !== null && precoReferencia > 0
          ? round2(((preco - precoReferencia) / precoReferencia) * 100)
          : null,
      desvioVsMediaPct:
        preco !== null && mediaNacional !== null && mediaNacional > 0
          ? round2(((preco - mediaNacional) / mediaNacional) * 100)
          : null,
      ehReferencia: uf === ufRef,
      ehMenor: menor !== null && preco !== null && preco === menor.preco,
      ehMaior: maior !== null && preco !== null && preco === maior.preco,
    };
  });

  estados.sort((a, b) => {
    if (a.preco !== null && b.preco !== null) {
      if (a.preco !== b.preco) return a.preco - b.preco;
      return a.uf.localeCompare(b.uf);
    }
    if (a.preco !== null) return -1;
    if (b.preco !== null) return 1;
    return a.uf.localeCompare(b.uf);
  });

  return {
    tipo,
    codigo,
    descricao,
    unidade: unidade || '',
    classificacao: classificacao || null,
    desonerado: Boolean(desonerado),
    ufReferencia: ufRef,
    precoReferencia,
    resumo: {
      totalUfsComPreco,
      menor,
      maior,
      mediaNacional,
      amplitudePercentual,
    },
    estados,
  };
}

async function compararPrecosPorUfComposicao(codigo, { uf = 'SP', desonerado = false } = {}) {
  const desonBool = parseDesonerado(desonerado) ?? false;
  const composicao = await prisma.composicao.findFirst({
    where: { codigoSinapi: String(codigo), ativo: true },
    include: {
      precos: {
        where: { desonerado: desonBool },
        select: { uf: true, precoUnitario: true, pctAtribuidoSp: true },
      },
    },
  });
  if (!composicao) return null;

  return montarComparativoUf({
    tipo: 'composicoes',
    codigo: composicao.codigoSinapi,
    descricao: composicao.descricao,
    unidade: composicao.unidade,
    classificacao: composicao.classificacao,
    precos: composicao.precos,
    ufReferencia: uf,
    desonerado: desonBool,
  });
}

async function compararPrecosPorUfInsumo(codigo, { uf = 'SP', desonerado = false } = {}) {
  const desonBool = parseDesonerado(desonerado) ?? false;
  const insumo = await prisma.insumo.findFirst({
    where: { codigo: String(codigo), ativo: true },
    include: {
      precos: {
        where: { desonerado: desonBool },
        select: { uf: true, precoUnitario: true },
      },
    },
  });
  if (!insumo) return null;

  return montarComparativoUf({
    tipo: 'insumos',
    codigo: insumo.codigo,
    descricao: insumo.descricao,
    unidade: insumo.unidade,
    classificacao: insumo.classificacao,
    precos: insumo.precos,
    ufReferencia: uf,
    desonerado: desonBool,
  });
}

module.exports = {
  buscarComposicoes,
  listarGruposComposicoes,
  detalharComposicao,
  buscarInsumos,
  resolverPrecoCodigo,
  compararPrecosPorUfComposicao,
  compararPrecosPorUfInsumo,
};
