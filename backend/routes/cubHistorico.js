'use strict';
/**
 * backend/routes/cubHistorico.js
 *
 * Rotas analíticas do dashboard "Histórico CUB & Materiais" (/api/cub-historico).
 * Protegidas por `autenticar` (compatível com desktop SQLite e server PostgreSQL).
 */

const express = require('express');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');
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
  calcularReajusteCub,
} = require('../lib/cubHistoricoCalc');

const router = express.Router();
router.use(autenticar);

// ─── Helpers de parsing de query ─────────────────────────────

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

function parseBool(val, fallback = false) {
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return fallback;
}

function fmtAnoMes(d) {
  if (!d) return null;
  const { ano, mes } = utcAnoMes(d);
  return `${ano}-${String(mes).padStart(2, '0')}`;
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

/**
 * Calcula série sintética de Média Brasil ('BR') a partir de linhas estaduais
 * (média aritmética por mês entre UFs ≠ 'BR').
 */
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
    const comComp = grupo.filter((x) => x.possuiComposicao !== false && x.materiais > 0 && x.maoDeObra > 0);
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
    if (oficiais.length > 0) {
      return oficiais.map(normalizarLinhaCub);
    }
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

// ─── GET /api/cub-historico/filtros ──────────────────────────
router.get('/filtros', async (_req, res) => {
  try {
    const [
      estadosCubAgg,
      estadosInsAgg,
      projetos,
      insumos,
      globalCubAgg,
      globalInsAgg,
    ] = await Promise.all([
      prisma.cubValor.groupBy({
        by: ['estado'],
        _min: { mesReferencia: true },
        _max: { mesReferencia: true },
        _count: { id: true },
      }),
      prisma.cubInsumoPreco.groupBy({
        by: ['estado'],
        _min: { mesReferencia: true },
        _max: { mesReferencia: true },
        _count: { id: true },
      }),
      prisma.cubProjetoPadrao.findMany({
        where: { ativo: true },
        orderBy: [{ categoria: 'asc' }, { codigo: 'asc' }],
        select: {
          id: true,
          codigo: true,
          nome: true,
          categoria: true,
          padrao: true,
          numPavimentos: true,
          areaProjeto: true,
        },
      }),
      prisma.cubInsumo.findMany({
        where: { ativo: true },
        orderBy: { codigo: 'asc' },
        select: {
          id: true,
          codigo: true,
          nomeCurto: true,
          descricaoCompleta: true,
          unidade: true,
          categoria: true,
        },
      }),
      prisma.cubValor.aggregate({
        _min: { mesReferencia: true },
        _max: { mesReferencia: true },
      }),
      prisma.cubInsumoPreco.aggregate({
        _min: { mesReferencia: true },
        _max: { mesReferencia: true },
      }),
    ]);

    const mapaEstados = new Map();
    for (const g of estadosCubAgg) {
      mapaEstados.set(g.estado, {
        uf: g.estado,
        nome: NOMES_UFS[g.estado] || g.estado,
        totalCub: g._count.id,
        primeiroMesCub: fmtAnoMes(g._min.mesReferencia),
        ultimoMesCub: fmtAnoMes(g._max.mesReferencia),
        totalInsumos: 0,
        primeiroMesInsumos: null,
        ultimoMesInsumos: null,
        sintetico: false,
      });
    }
    for (const g of estadosInsAgg) {
      const atual = mapaEstados.get(g.estado) || {
        uf: g.estado,
        nome: NOMES_UFS[g.estado] || g.estado,
        totalCub: 0,
        primeiroMesCub: null,
        ultimoMesCub: null,
        totalInsumos: 0,
        primeiroMesInsumos: null,
        ultimoMesInsumos: null,
        sintetico: false,
      };
      atual.totalInsumos = g._count.id;
      atual.primeiroMesInsumos = fmtAnoMes(g._min.mesReferencia);
      atual.ultimoMesInsumos = fmtAnoMes(g._max.mesReferencia);
      mapaEstados.set(g.estado, atual);
    }

    // Se houver >= 2 UFs sem registro oficial 'BR', inclui 'BR' sintético no topo
    const ufsNaoBr = [...mapaEstados.keys()].filter((u) => u !== 'BR');
    if (!mapaEstados.has('BR') && ufsNaoBr.length >= 2) {
      mapaEstados.set('BR', {
        uf: 'BR',
        nome: 'Média Brasil',
        totalCub: estadosCubAgg.reduce((a, g) => a + g._count.id, 0),
        primeiroMesCub: fmtAnoMes(globalCubAgg._min.mesReferencia),
        ultimoMesCub: fmtAnoMes(globalCubAgg._max.mesReferencia),
        totalInsumos: estadosInsAgg.reduce((a, g) => a + g._count.id, 0),
        primeiroMesInsumos: fmtAnoMes(globalInsAgg._min.mesReferencia),
        ultimoMesInsumos: fmtAnoMes(globalInsAgg._max.mesReferencia),
        sintetico: true,
      });
    }

    const estados = [...mapaEstados.values()].sort((a, b) => {
      if (a.uf === 'BR') return -1;
      if (b.uf === 'BR') return 1;
      return a.uf.localeCompare(b.uf);
    });

    const insumosPorCategoria = {
      MATERIAL: [],
      MAO_DE_OBRA: [],
      DESPESA_ADMIN: [],
      EQUIPAMENTO: [],
    };
    for (const ins of insumos) {
      if (!insumosPorCategoria[ins.categoria]) insumosPorCategoria[ins.categoria] = [];
      insumosPorCategoria[ins.categoria].push(ins);
    }

    const datasMin = [globalCubAgg._min.mesReferencia, globalInsAgg._min.mesReferencia].filter(Boolean);
    const datasMax = [globalCubAgg._max.mesReferencia, globalInsAgg._max.mesReferencia].filter(Boolean);
    const dtMin = datasMin.length > 0 ? new Date(Math.min(...datasMin.map((d) => new Date(d).getTime()))) : null;
    const dtMax = datasMax.length > 0 ? new Date(Math.max(...datasMax.map((d) => new Date(d).getTime()))) : null;

    const minParts = dtMin ? utcAnoMes(dtMin) : null;
    const maxParts = dtMax ? utcAnoMes(dtMax) : null;

    res.json({
      estados,
      projetos: projetos.map((p) => ({
        ...p,
        areaProjeto: p.areaProjeto !== null ? toNum(p.areaProjeto) : null,
      })),
      insumos,
      insumosPorCategoria,
      periodoGlobal: {
        anoMin: minParts?.ano ?? 2008,
        mesMin: minParts?.mes ?? 1,
        anoMax: maxParts?.ano ?? new Date().getUTCFullYear(),
        mesMax: maxParts?.mes ?? new Date().getUTCMonth() + 1,
      },
    });
  } catch (err) {
    console.error('[cub-historico] filtros:', err);
    res.status(500).json({ error: 'Erro ao carregar filtros do histórico CUB' });
  }
});

// ─── GET /api/cub-historico/serie ────────────────────────────
router.get('/serie', async (req, res) => {
  try {
    const anoAtual = new Date().getUTCFullYear();
    const anoInicio = parseAno(req.query.anoInicio, 2008);
    const anoFim = Math.max(anoInicio, parseAno(req.query.anoFim, anoAtual));
    const granularidadeRaw = String(req.query.granularidade || 'mensal').toLowerCase();
    const granularidade = ['mensal', 'anual', 'dezembro'].includes(granularidadeRaw) ? granularidadeRaw : 'mensal';

    const desoneradoRaw = String(req.query.desonerado || 'false').toLowerCase();
    const modalidades =
      desoneradoRaw === 'ambos'
        ? [false, true]
        : [desoneradoRaw === 'true' || desoneradoRaw === '1'];

    const estadosRaw = parseLista(req.query.estados || req.query['estados[]'], 5);
    const estados = estadosRaw.map(validarUfHistorico).filter(Boolean);
    if (estados.length === 0) {
      const primeira = await prisma.cubValor.findFirst({ select: { estado: true }, orderBy: { estado: 'asc' } });
      estados.push(primeira?.estado || 'GO');
    }

    const projetosCod = parseLista(req.query.projetos || req.query['projetos[]'] || req.query.projeto, 5)
      .map((c) => c.toUpperCase());
    if (projetosCod.length === 0) projetosCod.push('R1-N');

    const projetosDb = await prisma.cubProjetoPadrao.findMany({
      where: { codigo: { in: projetosCod } },
    });
    const projMap = new Map(projetosDb.map((p) => [p.codigo, p]));

    const dtIni = new Date(Date.UTC(anoInicio - 1, 0, 1));
    const dtFim = new Date(Date.UTC(anoFim, 11, 31, 23, 59, 59, 999));

    const combinacoes = [];
    for (const est of estados) {
      for (const cod of projetosCod) {
        const proj = projMap.get(cod);
        if (!proj) continue;
        for (const des of modalidades) {
          combinacoes.push({ estado: est, projeto: cod, projetoPadraoId: proj.id, desonerado: des });
        }
      }
    }

    const series = [];
    let principalMeta = null;

    await Promise.all(
      combinacoes.map(async (combo) => {
        const raw = await buscarRegistrosCubUF(combo.estado, combo.projetoPadraoId, combo.desonerado, dtIni, dtFim);
        const pontosMensais = enriquecerSerieMensal(raw, anoInicio, anoFim, 'cubTotal');
        const pontos = agregarGranularidade(pontosMensais, granularidade).map((p) => ({
          periodo: p.periodo,
          ano: p.ano,
          mes: p.mes,
          cubTotal: p.valor,
          indiceBase100: p.indiceBase100,
          varMensalPct: p.varMensalPct,
          var12mPct: p.var12mPct,
          parcial: Boolean(p.parcial),
        }));

        const key = `${combo.estado}_${combo.projeto}_${combo.desonerado ? 'DES' : 'SEM'}`;
        const labelPartes = [combo.estado];
        if (projetosCod.length > 1) labelPartes.push(combo.projeto);
        if (modalidades.length > 1) labelPartes.push(combo.desonerado ? 'Desonerado' : 'Sem Deson.');
        const label = labelPartes.join(' · ');

        const first = pontosMensais[0];
        const last = pontosMensais[pontosMensais.length - 1];
        const varPeriodo = first && last && first.valor > 0
          ? round2(((last.valor / first.valor) - 1) * 100)
          : null;

        series.push({
          key,
          label,
          estado: combo.estado,
          estadoNome: NOMES_UFS[combo.estado] || combo.estado,
          projeto: combo.projeto,
          desonerado: combo.desonerado,
          pontos,
          resumo: {
            valorInicial: first ? round2(first.valor) : null,
            valorAtual: last ? round2(last.valor) : null,
            variacaoPeriodoPct: varPeriodo,
            variacao12mPct: last ? last.var12mPct : null,
          },
          _raw: raw,
        });
      })
    );

    // Ordenação estável conforme combinação solicitada
    const ordemKeys = combinacoes.map(
      (c) => `${c.estado}_${c.projeto}_${c.desonerado ? 'DES' : 'SEM'}`
    );
    series.sort((a, b) => ordemKeys.indexOf(a.key) - ordemKeys.indexOf(b.key));

    principalMeta = series[0] || null;
    const { kpis, variacaoAnual, matrizMesAno } = principalMeta
      ? calcularKpisEMatriz(principalMeta._raw, anoInicio, anoFim, 'cubTotal')
      : {
          kpis: {
            valorAtual: null,
            valorInicial: null,
            variacaoPeriodoPct: null,
            variacao12mPct: null,
            cagrAnualPct: null,
            maiorAltaMensal: null,
            maiorAltaAnual: null,
          },
          variacaoAnual: [],
          matrizMesAno: [],
        };

    // Remove _raw antes de responder
    const seriesLimpas = series.map(({ _raw, ...rest }) => rest);

    res.json({
      series: seriesLimpas,
      seriePrincipalKey: principalMeta?.key || null,
      granularidade,
      anoInicio,
      anoFim,
      kpis,
      variacaoAnual,
      matrizMesAno,
    });
  } catch (err) {
    console.error('[cub-historico] serie:', err);
    res.status(500).json({ error: 'Erro ao carregar série histórica do CUB' });
  }
});

// ─── GET /api/cub-historico/material-vs-mao-obra ─────────────
router.get('/material-vs-mao-obra', async (req, res) => {
  try {
    const anoAtual = new Date().getUTCFullYear();
    const anoInicio = parseAno(req.query.anoInicio, 2008);
    const anoFim = Math.max(anoInicio, parseAno(req.query.anoFim, anoAtual));
    const desonerado = parseBool(req.query.desonerado, false);
    const projetoCodigo = String(req.query.projeto || 'R1-N').trim().toUpperCase();

    let estado = validarUfHistorico(req.query.estado);
    if (!estado) {
      const primeira = await prisma.cubValor.findFirst({ select: { estado: true }, orderBy: { estado: 'asc' } });
      estado = primeira?.estado || 'GO';
    }

    const proj = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: projetoCodigo } });
    if (!proj) {
      return res.status(404).json({ error: `Projeto-padrão "${projetoCodigo}" não encontrado` });
    }

    const dtIni = new Date(Date.UTC(anoInicio, 0, 1));
    const dtFim = new Date(Date.UTC(anoFim, 11, 31, 23, 59, 59, 999));

    const registros = await buscarRegistrosCubUF(estado, proj.id, desonerado, dtIni, dtFim);
    const totalMesesIgnoradosSemComposicao = registros.filter(
      (r) => r.possuiComposicao === false || r.materiais <= 0 || r.maoDeObra <= 0
    ).length;

    const analise = calcularMaterialVsMaoObra(registros);

    res.json({
      estado,
      estadoNome: NOMES_UFS[estado] || estado,
      projeto: proj.codigo,
      projetoNome: proj.nome,
      desonerado,
      anoInicio,
      anoFim,
      totalMesesIgnoradosSemComposicao,
      ...analise,
    });
  } catch (err) {
    console.error('[cub-historico] material-vs-mao-obra:', err);
    res.status(500).json({ error: 'Erro ao calcular relação Material × Mão de Obra' });
  }
});

// ─── GET /api/cub-historico/ranking ──────────────────────────
router.get('/ranking', async (req, res) => {
  try {
    const desonerado = parseBool(req.query.desonerado, false);
    const projetoCodigo = String(req.query.projeto || 'R1-N').trim().toUpperCase();

    const proj = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: projetoCodigo } });
    if (!proj) {
      return res.status(404).json({ error: `Projeto-padrão "${projetoCodigo}" não encontrado` });
    }

    let mes;
    let ano;
    if (req.query.mes && req.query.ano) {
      mes = parseMes(req.query.mes, 1);
      ano = parseAno(req.query.ano, new Date().getUTCFullYear());
    } else {
      const maisRecente = await prisma.cubValor.findFirst({
        where: { projetoPadraoId: proj.id, desonerado },
        orderBy: { mesReferencia: 'desc' },
        select: { mesReferencia: true },
      });
      if (!maisRecente) {
        return res.json({
          mes: null,
          ano: null,
          projeto: proj.codigo,
          desonerado,
          mediaBrasil: null,
          mediaBrasilOficial: false,
          totalEstados: 0,
          ranking: [],
        });
      }
      const p = utcAnoMes(maisRecente.mesReferencia);
      mes = p.mes;
      ano = p.ano;
    }

    const dtAtual = new Date(Date.UTC(ano, mes - 1, 1));
    const dt12m = new Date(Date.UTC(ano - 1, mes - 1, 1));

    const rows = await prisma.cubValor.findMany({
      where: {
        projetoPadraoId: proj.id,
        desonerado,
        mesReferencia: { in: [dtAtual, dt12m] },
      },
    });

    const atuais = [];
    const anterioresMap = new Map();
    let brOficial = null;

    for (const r of rows) {
      const { ano: rAno } = utcAnoMes(r.mesReferencia);
      if (rAno === ano - 1) {
        anterioresMap.set(r.estado, toNum(r.cubTotal));
      } else if (rAno === ano) {
        if (r.estado === 'BR') {
          brOficial = toNum(r.cubTotal);
        } else {
          atuais.push(normalizarLinhaCub(r));
        }
      }
    }

    const mediaBrasil =
      brOficial && brOficial > 0
        ? round2(brOficial)
        : atuais.length > 0
          ? round2(atuais.reduce((a, x) => a + x.cubTotal, 0) / atuais.length)
          : null;

    atuais.sort((a, b) => b.cubTotal - a.cubTotal);

    const ranking = atuais.map((item, idx) => {
      const ant = anterioresMap.get(item.estado);
      const variacao12mPct = ant && ant > 0 ? round2(((item.cubTotal / ant) - 1) * 100) : null;
      const diffMediaBrasilPct =
        mediaBrasil && mediaBrasil > 0
          ? round2(((item.cubTotal / mediaBrasil) - 1) * 100)
          : null;
      return {
        posicao: idx + 1,
        estado: item.estado,
        estadoNome: NOMES_UFS[item.estado] || item.estado,
        cubTotal: round2(item.cubTotal),
        materiais: round2(item.materiais),
        maoDeObra: round2(item.maoDeObra),
        despAdm: round2(item.despesasAdministrativas),
        equipamentos: round2(item.equipamentos),
        possuiComposicao: item.possuiComposicao,
        variacao12mPct,
        diffMediaBrasilPct,
      };
    });

    res.json({
      mes,
      ano,
      projeto: proj.codigo,
      projetoNome: proj.nome,
      desonerado,
      mediaBrasil,
      mediaBrasilOficial: Boolean(brOficial && brOficial > 0),
      totalEstados: ranking.length,
      ranking,
    });
  } catch (err) {
    console.error('[cub-historico] ranking:', err);
    res.status(500).json({ error: 'Erro ao calcular ranking estadual do CUB' });
  }
});

// ─── GET /api/cub-historico/insumos/serie ────────────────────
router.get('/insumos/serie', async (req, res) => {
  try {
    const anoAtual = new Date().getUTCFullYear();
    const anoInicio = parseAno(req.query.anoInicio, 2008);
    const anoFim = Math.max(anoInicio, parseAno(req.query.anoFim, anoAtual));

    const modRaw = String(req.query.modalidade || 'SEM_ENCARGOS').trim().toUpperCase();
    const modalidadeMaoObra = MODALIDADES_MAO_OBRA.has(modRaw) ? modRaw : 'SEM_ENCARGOS';

    const insumosRaw = parseLista(req.query.insumos || req.query['insumos[]'], 5)
      .map((x) => parseInt(x, 10))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 29);
    const codigosInsumos = insumosRaw.length > 0 ? insumosRaw : [4]; // default: Cimento 50kg

    const estadosRaw = parseLista(req.query.estados || req.query['estados[]'], 5);
    const estados = estadosRaw.map(validarUfHistorico).filter(Boolean);
    if (estados.length === 0) {
      const prim = await prisma.cubInsumoPreco.findFirst({ select: { estado: true }, orderBy: { estado: 'asc' } });
      estados.push(prim?.estado || 'GO');
    }
    const estadoPrincipal = estados[0];

    const todosInsumos = await prisma.cubInsumo.findMany({
      where: { ativo: true },
      orderBy: { codigo: 'asc' },
    });
    const insumoPorCod = new Map(todosInsumos.map((i) => [i.codigo, i]));
    const insumoPorId = new Map(todosInsumos.map((i) => [i.id, i]));

    const dtIni = new Date(Date.UTC(anoInicio - 1, 0, 1));
    const dtFim = new Date(Date.UTC(anoFim, 11, 31, 23, 59, 59, 999));

    const insumosSelIds = codigosInsumos
      .map((c) => insumoPorCod.get(c)?.id)
      .filter(Boolean);

    const usaBrSintetico = estados.includes('BR');

    const [precosSeriesDb, precosRankingDb] = await Promise.all([
      prisma.cubInsumoPreco.findMany({
        where: {
          insumoId: { in: insumosSelIds },
          ...(usaBrSintetico ? {} : { estado: { in: estados } }),
          modalidade: { in: ['PADRAO', modalidadeMaoObra] },
          mesReferencia: { gte: dtIni, lte: dtFim },
        },
        orderBy: { mesReferencia: 'asc' },
      }),
      // Ranking de inflação dos 29 insumos no estado principal (1 query)
      prisma.cubInsumoPreco.findMany({
        where: {
          ...(estadoPrincipal === 'BR' ? { estado: { not: 'BR' } } : { estado: estadoPrincipal }),
          modalidade: { in: ['PADRAO', modalidadeMaoObra] },
          mesReferencia: { gte: new Date(Date.UTC(anoInicio, 0, 1)), lte: dtFim },
        },
        orderBy: { mesReferencia: 'asc' },
      }),
    ]);

    // Agrupa séries selecionadas por (codigo, estado)
    function extrairPontosInsumo(cod, est) {
      const ins = insumoPorCod.get(cod);
      if (!ins) return [];
      const modEfetiva = resolverModalidadeInsumo(cod, modalidadeMaoObra);

      if (est === 'BR') {
        const oficiais = precosSeriesDb.filter(
          (p) => p.insumoId === ins.id && p.estado === 'BR' && p.modalidade === modEfetiva
        );
        if (oficiais.length > 0) {
          return oficiais.map((p) => {
            const { ano, mes } = utcAnoMes(p.mesReferencia);
            return { ano, mes, precoMediano: toNum(p.precoMediano) };
          });
        }
        // Média aritmética das UFs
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
          .filter((g) => g.vals.length > 0)
          .map((g) => ({
            ano: g.ano,
            mes: g.mes,
            precoMediano: round2(g.vals.reduce((a, b) => a + b, 0) / g.vals.length),
          }))
          .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
      }

      return precosSeriesDb
        .filter((p) => p.insumoId === ins.id && p.estado === est && p.modalidade === modEfetiva)
        .map((p) => {
          const { ano, mes } = utcAnoMes(p.mesReferencia);
          return { ano, mes, precoMediano: toNum(p.precoMediano) };
        });
    }

    const series = [];
    let rawPrincipal = null;
    for (const cod of codigosInsumos) {
      const ins = insumoPorCod.get(cod);
      if (!ins) continue;
      const modEfetiva = resolverModalidadeInsumo(cod, modalidadeMaoObra);
      for (const est of estados) {
        const raw = extrairPontosInsumo(cod, est);
        if (!rawPrincipal) rawPrincipal = raw;
        const enriquecidos = enriquecerSerieMensal(raw, anoInicio, anoFim, 'precoMediano');
        const first = enriquecidos[0];
        const last = enriquecidos[enriquecidos.length - 1];
        const varPeriodo = first && last && first.valor > 0
          ? round2(((last.valor / first.valor) - 1) * 100)
          : null;

        const labelPartes = [];
        if (codigosInsumos.length > 1 || estados.length === 1) labelPartes.push(ins.nomeCurto);
        if (estados.length > 1) labelPartes.push(est);

        series.push({
          key: `INS_${cod}_${est}`,
          label: labelPartes.join(' · '),
          insumoCodigo: cod,
          insumoNome: ins.nomeCurto,
          unidade: ins.unidade,
          categoria: ins.categoria,
          estado: est,
          modalidadeEfetiva: modEfetiva,
          pontos: enriquecidos.map((p) => ({
            periodo: p.periodo,
            ano: p.ano,
            mes: p.mes,
            precoMediano: p.valor,
            indiceBase100: p.indiceBase100,
            varMensalPct: p.varMensalPct,
            var12mPct: p.var12mPct,
          })),
          resumo: {
            precoInicial: first ? first.valor : null,
            precoFinal: last ? last.valor : null,
            variacaoPct: varPeriodo,
            variacao12mPct: last ? last.var12mPct : null,
          },
        });
      }
    }

    const matrizPrincipal = rawPrincipal
      ? calcularKpisEMatriz(rawPrincipal, anoInicio, anoFim, 'precoMediano').matrizMesAno
      : [];

    // Calcula ranking de inflação dos 29 insumos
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
        .map((g) => ({
          ano: g.ano,
          mes: g.mes,
          valor: round2(g.vals.reduce((a, b) => a + b, 0) / g.vals.length),
        }))
        .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

      const first = pontos[0];
      const last = pontos[pontos.length - 1];
      const mesesDecorridos = chaveMesAbsoluto(last.ano, last.mes) - chaveMesAbsoluto(first.ano, first.mes);
      const variacaoPct = first.valor > 0 ? round2(((last.valor / first.valor) - 1) * 100) : null;
      const cagrAnualPct = calcularCagr(first.valor, last.valor, mesesDecorridos);

      rankingInflacao29.push({
        codigo: ins.codigo,
        nomeCurto: ins.nomeCurto,
        unidade: ins.unidade,
        categoria: ins.categoria,
        modalidadeEfetiva: resolverModalidadeInsumo(ins.codigo, modalidadeMaoObra),
        precoInicial: first.valor,
        periodoInicial: `${first.ano}-${String(first.mes).padStart(2, '0')}`,
        precoFinal: last.valor,
        periodoFinal: `${last.ano}-${String(last.mes).padStart(2, '0')}`,
        variacaoPct,
        cagrAnualPct,
        meses: pontos.length,
      });
    }

    rankingInflacao29.sort((a, b) => (b.variacaoPct ?? -Infinity) - (a.variacaoPct ?? -Infinity));

    res.json({
      estadoPrincipal,
      modalidadeMaoObra,
      anoInicio,
      anoFim,
      series,
      matrizPrincipal,
      rankingInflacao29,
    });
  } catch (err) {
    console.error('[cub-historico] insumos/serie:', err);
    res.status(500).json({ error: 'Erro ao carregar série histórica dos insumos CUB' });
  }
});

// ─── GET /api/cub-historico/insumos/ranking-estadual ─────────
router.get('/insumos/ranking-estadual', async (req, res) => {
  try {
    const insumoCodigo = parseInt(req.query.insumoCodigo, 10);
    if (!Number.isInteger(insumoCodigo) || insumoCodigo < 1 || insumoCodigo > 29) {
      return res.status(400).json({ error: 'insumoCodigo deve ser um inteiro entre 1 e 29' });
    }

    const insumo = await prisma.cubInsumo.findUnique({ where: { codigo: insumoCodigo } });
    if (!insumo) {
      return res.status(404).json({ error: `Insumo CUB #${insumoCodigo} não encontrado` });
    }

    const modalidadeEfetiva = resolverModalidadeInsumo(insumo.codigo, req.query.modalidade);

    let mes;
    let ano;
    if (req.query.mes && req.query.ano) {
      mes = parseMes(req.query.mes, 1);
      ano = parseAno(req.query.ano, new Date().getUTCFullYear());
    } else {
      const maisRecente = await prisma.cubInsumoPreco.findFirst({
        where: { insumoId: insumo.id, modalidade: modalidadeEfetiva },
        orderBy: { mesReferencia: 'desc' },
        select: { mesReferencia: true },
      });
      if (!maisRecente) {
        return res.json({
          insumo,
          modalidadeEfetiva,
          mes: null,
          ano: null,
          mediaBrasil: null,
          mediaBrasilOficial: false,
          ranking: [],
        });
      }
      const p = utcAnoMes(maisRecente.mesReferencia);
      mes = p.mes;
      ano = p.ano;
    }

    const dtAtual = new Date(Date.UTC(ano, mes - 1, 1));
    const dt12m = new Date(Date.UTC(ano - 1, mes - 1, 1));

    const rows = await prisma.cubInsumoPreco.findMany({
      where: {
        insumoId: insumo.id,
        modalidade: modalidadeEfetiva,
        mesReferencia: { in: [dtAtual, dt12m] },
      },
    });

    const atuais = [];
    const antMap = new Map();
    let brOficial = null;

    for (const r of rows) {
      const { ano: rAno } = utcAnoMes(r.mesReferencia);
      const val = toNum(r.precoMediano);
      if (val <= 0) continue;
      if (rAno === ano - 1) {
        antMap.set(r.estado, val);
      } else if (rAno === ano) {
        if (r.estado === 'BR') brOficial = val;
        else atuais.push({ estado: r.estado, precoMediano: round2(val) });
      }
    }

    const mediaBrasil =
      brOficial && brOficial > 0
        ? round2(brOficial)
        : atuais.length > 0
          ? round2(atuais.reduce((a, x) => a + x.precoMediano, 0) / atuais.length)
          : null;

    atuais.sort((a, b) => b.precoMediano - a.precoMediano);

    const ranking = atuais.map((item, idx) => {
      const ant = antMap.get(item.estado);
      const variacao12mPct = ant && ant > 0 ? round2(((item.precoMediano / ant) - 1) * 100) : null;
      const diffMediaBrasilPct =
        mediaBrasil && mediaBrasil > 0
          ? round2(((item.precoMediano / mediaBrasil) - 1) * 100)
          : null;
      return {
        posicao: idx + 1,
        estado: item.estado,
        estadoNome: NOMES_UFS[item.estado] || item.estado,
        precoMediano: item.precoMediano,
        variacao12mPct,
        diffMediaBrasilPct,
      };
    });

    res.json({
      insumo: {
        id: insumo.id,
        codigo: insumo.codigo,
        nomeCurto: insumo.nomeCurto,
        unidade: insumo.unidade,
        categoria: insumo.categoria,
      },
      modalidadeEfetiva,
      mes,
      ano,
      mediaBrasil,
      mediaBrasilOficial: Boolean(brOficial && brOficial > 0),
      ranking,
    });
  } catch (err) {
    console.error('[cub-historico] insumos/ranking-estadual:', err);
    res.status(500).json({ error: 'Erro ao calcular ranking estadual do insumo' });
  }
});

// ─── POST /api/cub-historico/reajuste ────────────────────────
router.post('/reajuste', async (req, res) => {
  try {
    const valorOriginal = Number(req.body?.valorOriginal);
    if (!Number.isFinite(valorOriginal) || valorOriginal <= 0) {
      return res.status(400).json({ error: 'Informe um valor original maior que zero.' });
    }

    const estado = validarUfHistorico(req.body?.estado);
    if (!estado) {
      return res.status(400).json({ error: 'Estado (UF) inválido.' });
    }

    const projetoCodigo = String(req.body?.projeto || 'R1-N').trim().toUpperCase();
    const desonerado = parseBool(req.body?.desonerado, false);

    const mesOrigem = parseInt(req.body?.mesOrigem, 10);
    const anoOrigem = parseInt(req.body?.anoOrigem, 10);
    const mesDestino = parseInt(req.body?.mesDestino, 10);
    const anoDestino = parseInt(req.body?.anoDestino, 10);

    if (
      !Number.isInteger(mesOrigem) || mesOrigem < 1 || mesOrigem > 12 ||
      !Number.isInteger(anoOrigem) || anoOrigem < 1990 || anoOrigem > 2100 ||
      !Number.isInteger(mesDestino) || mesDestino < 1 || mesDestino > 12 ||
      !Number.isInteger(anoDestino) || anoDestino < 1990 || anoDestino > 2100
    ) {
      return res.status(400).json({ error: 'Mês/ano de origem e destino inválidos.' });
    }

    const proj = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: projetoCodigo } });
    if (!proj) {
      return res.status(404).json({ error: `Projeto-padrão "${projetoCodigo}" não encontrado.` });
    }

    const dtOrigem = new Date(Date.UTC(anoOrigem, mesOrigem - 1, 1));
    const dtDestino = new Date(Date.UTC(anoDestino, mesDestino - 1, 1));

    const [regOrigemArr, regDestinoArr] = await Promise.all([
      buscarRegistrosCubUF(estado, proj.id, desonerado, dtOrigem, dtOrigem),
      buscarRegistrosCubUF(estado, proj.id, desonerado, dtDestino, dtDestino),
    ]);

    const origem = regOrigemArr[0];
    const destino = regDestinoArr[0];

    if (!origem || origem.cubTotal <= 0) {
      return res.status(404).json({
        error: `CUB não encontrado para ${estado} / ${proj.codigo} em ${String(mesOrigem).padStart(2, '0')}/${anoOrigem}.`,
      });
    }
    if (!destino || destino.cubTotal <= 0) {
      return res.status(404).json({
        error: `CUB não encontrado para ${estado} / ${proj.codigo} em ${String(mesDestino).padStart(2, '0')}/${anoDestino}.`,
      });
    }

    const mesesDecorridos = chaveMesAbsoluto(anoDestino, mesDestino) - chaveMesAbsoluto(anoOrigem, mesOrigem);
    const calc = calcularReajusteCub(valorOriginal, origem.cubTotal, destino.cubTotal, mesesDecorridos);

    res.json({
      ...calc,
      estado,
      estadoNome: NOMES_UFS[estado] || estado,
      projeto: proj.codigo,
      projetoNome: proj.nome,
      desonerado,
      origem: {
        mes: mesOrigem,
        ano: anoOrigem,
        cubTotal: round2(origem.cubTotal),
      },
      destino: {
        mes: mesDestino,
        ano: anoDestino,
        cubTotal: round2(destino.cubTotal),
      },
      formula: `${calc.valorOriginal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} × (${round2(destino.cubTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ÷ ${round2(origem.cubTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) = ${calc.valorCorrigido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
    });
  } catch (err) {
    console.error('[cub-historico] reajuste:', err);
    res.status(500).json({ error: 'Erro ao calcular reajuste pelo CUB' });
  }
});

module.exports = router;
