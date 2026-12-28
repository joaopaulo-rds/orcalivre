'use strict';
// services/cubHistoricoService.js — Consultas analíticas do Histórico CUB & 29 Insumos
const prisma = require('../lib/prisma');
const {
  NOMES_UFS,
  UFS_HISTORICO,
  MODALIDADES_MAO_OBRA,
  toNum,
  round2,
  utcAnoMes,
  chaveMesAbsoluto,
  resolverModalidadeInsumo,
  calcularCagr,
  enriquecerSerieMensal,
  agregarGranularidade,
  calcularKpisEMatriz,
  calcularMaterialVsMaoObra,
} = require('../lib/cubHistoricoCalc');
const { criarErro } = require('./domainError');

function parseLista(raw, maxItens = 5) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(',');
  const vistos = new Set();
  const saida = [];
  for (const item of arr) {
    const limpo = String(item).trim();
    if (!limpo || vistos.has(limpo)) continue;
    vistos.add(limpo);
    saida.push(limpo);
    if (saida.length >= maxItens) break;
  }
  return saida;
}

function validarUfHistorico(uf) {
  if (!uf || typeof uf !== 'string') return null;
  const u = uf.trim().toUpperCase();
  return UFS_HISTORICO.has(u) ? u : null;
}

function parseAno(val, fallback) {
  const n = parseInt(val, 10);
  if (Number.isInteger(n) && n >= 1990 && n <= 2100) return n;
  return fallback;
}

function parseMes(val, fallback) {
  const n = parseInt(val, 10);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return fallback;
}

function normalizarLinhaCub(row) {
  const { ano, mes } = utcAnoMes(row.mesReferencia);
  return {
    estado: row.estado,
    ano,
    mes,
    desonerado: Boolean(row.desonerado),
    materiais: toNum(row.materiais),
    maoDeObra: toNum(row.maoDeObra),
    despesasAdministrativas: toNum(row.despesasAdministrativas),
    equipamentos: toNum(row.equipamentos),
    cubTotal: toNum(row.cubTotal),
    possuiComposicao: row.possuiComposicao !== false,
  };
}

function calcularMediaBrasilLinhas(linhasEstaduais, desonerado) {
  const porMes = new Map();
  for (const l of linhasEstaduais) {
    if (l.estado === 'BR') continue;
    const chave = `${l.ano}-${String(l.mes).padStart(2, '0')}`;
    if (!porMes.has(chave)) porMes.set(chave, []);
    porMes.get(chave).push(l);
  }

  const resultado = [];
  for (const grupo of porMes.values()) {
    const n = grupo.length;
    if (n === 0) continue;
    const somaTotal = grupo.reduce((a, x) => a + x.cubTotal, 0);
    const comComp = grupo.filter(x => x.possuiComposicao !== false && x.materiais > 0 && x.maoDeObra > 0);
    const possuiComp = comComp.length > 0;
    const nc = comComp.length || 1;
    resultado.push({
      estado: 'BR',
      ano: grupo[0].ano,
      mes: grupo[0].mes,
      desonerado,
      materiais: possuiComp ? round2(comComp.reduce((a, x) => a + x.materiais, 0) / nc) : 0,
      maoDeObra: possuiComp ? round2(comComp.reduce((a, x) => a + x.maoDeObra, 0) / nc) : 0,
      despesasAdministrativas: possuiComp ? round2(comComp.reduce((a, x) => a + x.despesasAdministrativas, 0) / nc) : 0,
      equipamentos: possuiComp ? round2(comComp.reduce((a, x) => a + x.equipamentos, 0) / nc) : 0,
      cubTotal: round2(somaTotal / n),
      possuiComposicao: possuiComp,
      sintetico: true,
    });
  }
  return resultado.sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
}

async function buscarRegistrosCubUF(estado, projetoPadraoId, desonerado, dtIni, dtFim) {
  if (estado === 'BR') {
    const oficiais = await prisma.cubValor.findMany({
      where: {
        estado: 'BR',
        projetoPadraoId,
        desonerado,
        mesReferencia: { gte: dtIni, lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    });
    if (oficiais.length > 0) return oficiais.map(normalizarLinhaCub);

    const todosEstados = await prisma.cubValor.findMany({
      where: {
        estado: { not: 'BR' },
        projetoPadraoId,
        desonerado,
        mesReferencia: { gte: dtIni, lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    });
    return calcularMediaBrasilLinhas(todosEstados.map(normalizarLinhaCub), desonerado);
  }

  const rows = await prisma.cubValor.findMany({
    where: {
      estado,
      projetoPadraoId,
      desonerado,
      mesReferencia: { gte: dtIni, lte: dtFim },
    },
    orderBy: { mesReferencia: 'asc' },
  });
  return rows.map(normalizarLinhaCub);
}

async function consultarHistoricoCub({
  estados,
  projetos,
  desonerado = false,
  anoInicio,
  anoFim,
  granularidade = 'anual',
  incluirMaterialVsMaoObra = true,
  incluirRanking = false,
  mesRanking,
  anoRanking,
} = {}) {
  const anoAtual = new Date().getUTCFullYear();
  const aIni = parseAno(anoInicio, 2008);
  const aFim = Math.max(aIni, parseAno(anoFim, anoAtual));
  const granNorm = ['mensal', 'anual', 'dezembro'].includes(String(granularidade).toLowerCase())
    ? String(granularidade).toLowerCase()
    : 'anual';

  const desonBool = desonerado === true || String(desonerado).toLowerCase() === 'true';

  const listaEstados = parseLista(estados, 5).map(validarUfHistorico).filter(Boolean);
  if (listaEstados.length === 0) {
    const prim = await prisma.cubValor.findFirst({ select: { estado: true }, orderBy: { estado: 'asc' } });
    listaEstados.push(prim?.estado || 'GO');
  }

  const listaProjetos = parseLista(projetos, 5).map(c => c.toUpperCase());
  if (listaProjetos.length === 0) listaProjetos.push('R1-N');

  const projetosDb = await prisma.cubProjetoPadrao.findMany({
    where: { codigo: { in: listaProjetos } },
  });
  const projMap = new Map(projetosDb.map(p => [p.codigo, p]));
  if (projMap.size === 0) {
    throw criarErro(404, `Nenhum projeto-padrão encontrado para: ${listaProjetos.join(', ')}`);
  }

  const dtIni = new Date(Date.UTC(aIni - 1, 0, 1));
  const dtFim = new Date(Date.UTC(aFim, 11, 31, 23, 59, 59, 999));

  const series = [];
  let rawPrincipal = [];
  let principalProj = null;

  for (const est of listaEstados) {
    for (const cod of listaProjetos) {
      const proj = projMap.get(cod);
      if (!proj) continue;
      const raw = await buscarRegistrosCubUF(est, proj.id, desonBool, dtIni, dtFim);
      if (!principalProj) {
        rawPrincipal = raw;
        principalProj = { estado: est, projeto: proj };
      }
      const pontosMensais = enriquecerSerieMensal(raw, aIni, aFim, 'cubTotal');
      const pontos = agregarGranularidade(pontosMensais, granNorm).map(p => ({
        periodo: p.periodo,
        ano: p.ano,
        mes: p.mes,
        cubTotal: p.valor,
        indiceBase100: p.indiceBase100,
        varMensalPct: p.varMensalPct,
        var12mPct: p.var12mPct,
      }));
      const first = pontosMensais[0];
      const last = pontosMensais[pontosMensais.length - 1];
      series.push({
        estado: est,
        estadoNome: NOMES_UFS[est] || est,
        projeto: cod,
        desonerado: desonBool,
        pontos,
        resumo: {
          valorInicial: first ? round2(first.valor) : null,
          valorAtual: last ? round2(last.valor) : null,
          variacaoPeriodoPct: first && last && first.valor > 0 ? round2(((last.valor / first.valor) - 1) * 100) : null,
          variacao12mPct: last ? last.var12mPct : null,
        },
      });
    }
  }

  const { kpis, variacaoAnual } = principalProj
    ? calcularKpisEMatriz(rawPrincipal, aIni, aFim, 'cubTotal')
    : { kpis: null, variacaoAnual: [] };

  let materialVsMaoObra = null;
  if (incluirMaterialVsMaoObra && principalProj) {
    const dtCompIni = new Date(Date.UTC(aIni, 0, 1));
    const filtrados = rawPrincipal.filter(r => r.ano >= aIni && r.ano <= aFim);
    const analise = calcularMaterialVsMaoObra(filtrados.length > 0 ? filtrados : rawPrincipal);
    materialVsMaoObra = {
      estado: principalProj.estado,
      projeto: principalProj.projeto.codigo,
      kpis: analise.kpis,
      viradas: analise.viradas,
      ciclos: analise.ciclos,
      ultimoPonto: analise.serie.length > 0 ? analise.serie[analise.serie.length - 1] : null,
      periodoAnalisado: `${dtCompIni.getUTCFullYear()}-${aFim}`,
    };
  }

  let rankingEstadual = null;
  if (incluirRanking && principalProj) {
    const proj = principalProj.projeto;
    let mes = mesRanking ? parseMes(mesRanking, 1) : null;
    let ano = anoRanking ? parseAno(anoRanking, aFim) : null;

    if (!mes || !ano) {
      const maisRecente = await prisma.cubValor.findFirst({
        where: { projetoPadraoId: proj.id, desonerado: desonBool },
        orderBy: { mesReferencia: 'desc' },
        select: { mesReferencia: true },
      });
      if (maisRecente) {
        const p = utcAnoMes(maisRecente.mesReferencia);
        mes = p.mes;
        ano = p.ano;
      }
    }

    if (mes && ano) {
      const dtAtual = new Date(Date.UTC(ano, mes - 1, 1));
      const dt12m = new Date(Date.UTC(ano - 1, mes - 1, 1));
      const rows = await prisma.cubValor.findMany({
        where: { projetoPadraoId: proj.id, desonerado: desonBool, mesReferencia: { in: [dtAtual, dt12m] } },
      });

      const atuais = [];
      const antMap = new Map();
      let brOficial = null;
      for (const r of rows) {
        const { ano: rAno } = utcAnoMes(r.mesReferencia);
        if (rAno === ano - 1) antMap.set(r.estado, toNum(r.cubTotal));
        else if (rAno === ano) {
          if (r.estado === 'BR') brOficial = toNum(r.cubTotal);
          else atuais.push(normalizarLinhaCub(r));
        }
      }
      const mediaBrasil = brOficial && brOficial > 0
        ? round2(brOficial)
        : (atuais.length > 0 ? round2(atuais.reduce((a, x) => a + x.cubTotal, 0) / atuais.length) : null);
      atuais.sort((a, b) => b.cubTotal - a.cubTotal);
      rankingEstadual = {
        mes,
        ano,
        projeto: proj.codigo,
        mediaBrasil,
        ranking: atuais.map((it, idx) => {
          const ant = antMap.get(it.estado);
          return {
            posicao: idx + 1,
            estado: it.estado,
            estadoNome: NOMES_UFS[it.estado] || it.estado,
            cubTotal: round2(it.cubTotal),
            variacao12mPct: ant && ant > 0 ? round2(((it.cubTotal / ant) - 1) * 100) : null,
            diffMediaBrasilPct: mediaBrasil && mediaBrasil > 0 ? round2(((it.cubTotal / mediaBrasil) - 1) * 100) : null,
          };
        }),
      };
    }
  }

  return {
    anoInicio: aIni,
    anoFim: aFim,
    granularidade: granNorm,
    desonerado: desonBool,
    kpis,
    variacaoAnual,
    series,
    materialVsMaoObra,
    rankingEstadual,
  };
}

async function consultarHistoricoInsumosCub({
  insumos,
  estados,
  modalidade = 'SEM_ENCARGOS',
  anoInicio,
  anoFim,
  incluirRankingEstadual = false,
  mesRanking,
  anoRanking,
} = {}) {
  const anoAtual = new Date().getUTCFullYear();
  const aIni = parseAno(anoInicio, 2008);
  const aFim = Math.max(aIni, parseAno(anoFim, anoAtual));

  const modRaw = String(modalidade || 'SEM_ENCARGOS').trim().toUpperCase();
  const modalidadeMaoObra = MODALIDADES_MAO_OBRA.has(modRaw) ? modRaw : 'SEM_ENCARGOS';

  const listaEstados = parseLista(estados, 5).map(validarUfHistorico).filter(Boolean);
  if (listaEstados.length === 0) {
    const prim = await prisma.cubInsumoPreco.findFirst({ select: { estado: true }, orderBy: { estado: 'asc' } });
    listaEstados.push(prim?.estado || 'GO');
  }
  const estadoPrincipal = listaEstados[0];

  const todosInsumos = await prisma.cubInsumo.findMany({
    where: { ativo: true },
    orderBy: { codigo: 'asc' },
  });
  const insumoPorCod = new Map(todosInsumos.map(i => [i.codigo, i]));
  const insumoPorId = new Map(todosInsumos.map(i => [i.id, i]));

  const insumosRaw = parseLista(insumos, 5)
    .map(x => parseInt(x, 10))
    .filter(n => Number.isInteger(n) && n >= 1 && n <= 29);
  const codigosSel = insumosRaw.length > 0 ? insumosRaw : [4];

  const dtIni = new Date(Date.UTC(aIni - 1, 0, 1));
  const dtFim = new Date(Date.UTC(aFim, 11, 31, 23, 59, 59, 999));

  const insumosSelIds = codigosSel.map(c => insumoPorCod.get(c)?.id).filter(Boolean);
  const usaBrSintetico = listaEstados.includes('BR');

  const [precosSeriesDb, precosRankingDb] = await Promise.all([
    prisma.cubInsumoPreco.findMany({
      where: {
        insumoId: { in: insumosSelIds },
        ...(usaBrSintetico ? {} : { estado: { in: listaEstados } }),
        modalidade: { in: ['PADRAO', modalidadeMaoObra] },
        mesReferencia: { gte: dtIni, lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    }),
    prisma.cubInsumoPreco.findMany({
      where: {
        ...(estadoPrincipal === 'BR' ? { estado: { not: 'BR' } } : { estado: estadoPrincipal }),
        modalidade: { in: ['PADRAO', modalidadeMaoObra] },
        mesReferencia: { gte: new Date(Date.UTC(aIni, 0, 1)), lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    }),
  ]);

  function extrairPontos(cod, est) {
    const ins = insumoPorCod.get(cod);
    if (!ins) return [];
    const modEfetiva = resolverModalidadeInsumo(cod, modalidadeMaoObra);

    if (est === 'BR') {
      const oficiais = precosSeriesDb.filter(p => p.insumoId === ins.id && p.estado === 'BR' && p.modalidade === modEfetiva);
      if (oficiais.length > 0) {
        return oficiais.map(p => {
          const { ano, mes } = utcAnoMes(p.mesReferencia);
          return { ano, mes, precoMediano: toNum(p.precoMediano) };
        });
      }
      const porMes = new Map();
      for (const p of precosSeriesDb) {
        if (p.insumoId !== ins.id || p.estado === 'BR' || p.modalidade !== modEfetiva) continue;
        const { ano, mes } = utcAnoMes(p.mesReferencia);
        const k = `${ano}-${String(mes).padStart(2, '0')}`;
        if (!porMes.has(k)) porMes.set(k, { ano, mes, vals: [] });
        const v = toNum(p.precoMediano);
        if (v > 0) porMes.get(k).vals.push(v);
      }
      return [...porMes.values()]
        .filter(g => g.vals.length > 0)
        .map(g => ({
          ano: g.ano,
          mes: g.mes,
          precoMediano: round2(g.vals.reduce((a, b) => a + b, 0) / g.vals.length),
        }))
        .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
    }

    return precosSeriesDb
      .filter(p => p.insumoId === ins.id && p.estado === est && p.modalidade === modEfetiva)
      .map(p => {
        const { ano, mes } = utcAnoMes(p.mesReferencia);
        return { ano, mes, precoMediano: toNum(p.precoMediano) };
      });
  }

  const series = [];
  for (const cod of codigosSel) {
    const ins = insumoPorCod.get(cod);
    if (!ins) continue;
    const modEfetiva = resolverModalidadeInsumo(cod, modalidadeMaoObra);
    for (const est of listaEstados) {
      const raw = extrairPontos(cod, est);
      const enriquecidos = enriquecerSerieMensal(raw, aIni, aFim, 'precoMediano');
      const first = enriquecidos[0];
      const last = enriquecidos[enriquecidos.length - 1];
      series.push({
        codigo: cod,
        nomeCurto: ins.nomeCurto,
        unidade: ins.unidade,
        categoria: ins.categoria,
        estado: est,
        modalidadeEfetiva: modEfetiva,
        resumo: {
          precoInicial: first ? first.valor : null,
          periodoInicial: first ? first.periodo : null,
          precoFinal: last ? last.valor : null,
          periodoFinal: last ? last.periodo : null,
          variacaoPct: first && last && first.valor > 0 ? round2(((last.valor / first.valor) - 1) * 100) : null,
          variacao12mPct: last ? last.var12mPct : null,
        },
        pontosAnuais: agregarGranularidade(enriquecidos, 'anual').map(p => ({
          ano: p.ano,
          precoMediano: p.valor,
          indiceBase100: p.indiceBase100,
        })),
      });
    }
  }

  const mapaRanking = new Map();
  for (const p of precosRankingDb) {
    const ins = insumoPorId.get(p.insumoId);
    if (!ins) continue;
    const modEfetiva = resolverModalidadeInsumo(ins.codigo, modalidadeMaoObra);
    if (p.modalidade !== modEfetiva) continue;
    const { ano, mes } = utcAnoMes(p.mesReferencia);
    const val = toNum(p.precoMediano);
    if (val <= 0) continue;

    if (!mapaRanking.has(ins.codigo)) mapaRanking.set(ins.codigo, new Map());
    const porMes = mapaRanking.get(ins.codigo);
    const k = `${ano}-${String(mes).padStart(2, '0')}`;
    if (!porMes.has(k)) porMes.set(k, { ano, mes, vals: [] });
    porMes.get(k).vals.push(val);
  }

  const rankingInflacao29 = [];
  for (const ins of todosInsumos) {
    const porMes = mapaRanking.get(ins.codigo);
    if (!porMes || porMes.size === 0) continue;
    const pontos = [...porMes.values()]
      .map(g => ({ ano: g.ano, mes: g.mes, valor: round2(g.vals.reduce((a, b) => a + b, 0) / g.vals.length) }))
      .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

    const first = pontos[0];
    const last = pontos[pontos.length - 1];
    const mesesDecorridos = chaveMesAbsoluto(last.ano, last.mes) - chaveMesAbsoluto(first.ano, first.mes);
    rankingInflacao29.push({
      codigo: ins.codigo,
      nomeCurto: ins.nomeCurto,
      unidade: ins.unidade,
      categoria: ins.categoria,
      precoInicial: first.valor,
      periodoInicial: `${first.ano}-${String(first.mes).padStart(2, '0')}`,
      precoFinal: last.valor,
      periodoFinal: `${last.ano}-${String(last.mes).padStart(2, '0')}`,
      variacaoPct: first.valor > 0 ? round2(((last.valor / first.valor) - 1) * 100) : null,
      cagrAnualPct: calcularCagr(first.valor, last.valor, mesesDecorridos),
    });
  }
  rankingInflacao29.sort((a, b) => (b.variacaoPct ?? -Infinity) - (a.variacaoPct ?? -Infinity));

  let rankingEstadual = null;
  if (incluirRankingEstadual && codigosSel.length > 0) {
    const ins = insumoPorCod.get(codigosSel[0]);
    if (ins) {
      const modEfetiva = resolverModalidadeInsumo(ins.codigo, modalidadeMaoObra);
      let mes = mesRanking ? parseMes(mesRanking, 1) : null;
      let ano = anoRanking ? parseAno(anoRanking, aFim) : null;
      if (!mes || !ano) {
        const maisRecente = await prisma.cubInsumoPreco.findFirst({
          where: { insumoId: ins.id, modalidade: modEfetiva },
          orderBy: { mesReferencia: 'desc' },
          select: { mesReferencia: true },
        });
        if (maisRecente) {
          const p = utcAnoMes(maisRecente.mesReferencia);
          mes = p.mes;
          ano = p.ano;
        }
      }
      if (mes && ano) {
        const dtAtual = new Date(Date.UTC(ano, mes - 1, 1));
        const dt12m = new Date(Date.UTC(ano - 1, mes - 1, 1));
        const rows = await prisma.cubInsumoPreco.findMany({
          where: { insumoId: ins.id, modalidade: modEfetiva, mesReferencia: { in: [dtAtual, dt12m] } },
        });
        const atuais = [];
        const antMap = new Map();
        for (const r of rows) {
          const { ano: rAno } = utcAnoMes(r.mesReferencia);
          const v = toNum(r.precoMediano);
          if (v <= 0) continue;
          if (rAno === ano - 1) antMap.set(r.estado, v);
          else if (rAno === ano && r.estado !== 'BR') atuais.push({ estado: r.estado, precoMediano: round2(v) });
        }
        atuais.sort((a, b) => b.precoMediano - a.precoMediano);
        rankingEstadual = {
          insumoCodigo: ins.codigo,
          insumoNome: ins.nomeCurto,
          unidade: ins.unidade,
          mes,
          ano,
          ranking: atuais.map((it, idx) => {
            const ant = antMap.get(it.estado);
            return {
              posicao: idx + 1,
              estado: it.estado,
              estadoNome: NOMES_UFS[it.estado] || it.estado,
              precoMediano: it.precoMediano,
              variacao12mPct: ant && ant > 0 ? round2(((it.precoMediano / ant) - 1) * 100) : null,
            };
          }),
        };
      }
    }
  }

  return {
    estadoPrincipal,
    modalidadeMaoObra,
    anoInicio: aIni,
    anoFim: aFim,
    catalogoInsumos: todosInsumos.map(i => ({ codigo: i.codigo, nomeCurto: i.nomeCurto, unidade: i.unidade, categoria: i.categoria })),
    series,
    rankingInflacao29,
    rankingEstadual,
  };
}

module.exports = {
  consultarHistoricoCub,
  consultarHistoricoInsumosCub,
};
