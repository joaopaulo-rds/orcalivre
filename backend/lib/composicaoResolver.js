'use strict';
// lib/composicaoResolver.js — Motor unificado de explosão recursiva multi-base (SINAPI + GOINFRA + Base Própria)
const prisma = require('./prisma');
const { chunkArray } = require('./busca');
const {
  BASES_ORIGEM_VALIDAS,
  normalizarBaseOrigem,
  resolverBaseOrigemItem,
} = require('./baseOrigem');
const {
  isMaoDeObra,
  carregarArvoreSinapiEmLote,
  explodirInsumosFolha,
  construirHierarquiaAnalitica,
  calcularHorasMOeEquipe,
} = require('./sinapiResolver');
const {
  obterPrecoGoinfra,
  carregarArvoreGoinfraEmLote,
  explodirInsumosFolhaGoinfra,
  construirHierarquiaAnaliticaGoinfra,
  calcularHorasMOeEquipeGoinfra,
} = require('./goinfraResolver');

function normalizarFuncaoKey(descricao) {
  return String(descricao || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

async function carregarBasePropriaEmLote(empresaId, codigosBP) {
  const mapa = new Map();
  const codigosLimpos = [...new Set(
    (codigosBP || [])
      .filter((c) => c !== null && c !== undefined)
      .map((c) => String(c).trim())
      .filter(Boolean),
  )];
  if (!empresaId || codigosLimpos.length === 0) return mapa;

  for (const chunk of chunkArray(codigosLimpos, 200)) {
    const comps = await prisma.basePropiaComposicao.findMany({
      where: { empresaId, codigo: { in: chunk } },
      include: { insumos: true },
    });
    for (const comp of comps) {
      if (comp.codigo) {
        mapa.set(comp.codigo, comp);
      }
    }
  }

  return mapa;
}

/**
 * Particiona os itens nível 3 por `baseOrigem` e carrega em lote
 * as árvores de SINAPI, GOINFRA e Base Própria em paralelo (zero N+1).
 */
async function carregarContextoResolucao(
  itensNivel3,
  { empresaId = null, uf = 'SP', desonerado = false, incluirPrecos = true } = {},
) {
  const codigosSinapi = [];
  const codigosGoinfra = [];
  const codigosPropria = [];

  for (const item of itensNivel3 || []) {
    const codigo = item?.codigo != null ? String(item.codigo).trim() : '';
    if (!codigo) continue;
    const base = resolverBaseOrigemItem(item);
    if (base === 'GOINFRA') {
      codigosGoinfra.push(codigo);
    } else if (base === 'PROPRIA') {
      codigosPropria.push(codigo);
    } else if (base === 'SINAPI' || base === 'TCPO') {
      codigosSinapi.push(codigo);
    }
  }

  const [sinapiCache, goinfraCache, propriaMap] = await Promise.all([
    codigosSinapi.length > 0
      ? carregarArvoreSinapiEmLote(codigosSinapi, { uf, desonerado, incluirPrecos })
      : Promise.resolve({
          composicoesMap: new Map(),
          insumoPrecoMap: new Map(),
          subCompPrecoMap: new Map(),
        }),
    codigosGoinfra.length > 0
      ? carregarArvoreGoinfraEmLote(codigosGoinfra, { desonerado })
      : Promise.resolve({
          composicoesMap: new Map(),
          insumosMap: new Map(),
          desonerado: Boolean(desonerado),
        }),
    codigosPropria.length > 0
      ? carregarBasePropriaEmLote(empresaId, codigosPropria)
      : Promise.resolve(new Map()),
  ]);

  return { sinapiCache, goinfraCache, propriaMap };
}

/**
 * Explode um item nível 3 do orçamento em insumos folha,
 * despachando conforme `resolverBaseOrigemItem(item)`.
 */
function explodirItemOrcamento(item, contexto) {
  const codigo = item?.codigo != null ? String(item.codigo).trim() : '';
  const qtd = Number(item?.quantidade ?? 0);
  if (!codigo) return [];

  const base = resolverBaseOrigemItem(item);

  if (base === 'MANUAL') return [];

  if (base === 'GOINFRA') {
    return explodirInsumosFolhaGoinfra(codigo, qtd, contexto.goinfraCache);
  }

  if (base === 'PROPRIA') {
    const comp = contexto?.propriaMap?.get(codigo);
    if (!comp || !Array.isArray(comp.insumos) || comp.insumos.length === 0) return [];
    return comp.insumos.map((ins, idx) => {
      const tipoRaw = String(ins.tipo || 'MATERIAL').toUpperCase();
      const tipoClassificado =
        tipoRaw === 'MAO_DE_OBRA'
          ? 'MAO_DE_OBRA'
          : tipoRaw === 'EQUIPAMENTO'
            ? 'EQUIPAMENTO'
            : 'MATERIAL';
      const itemCodigo = ins.codigo && String(ins.codigo).trim()
        ? String(ins.codigo).trim()
        : `${codigo}-${idx + 1}`;
      return {
        itemCodigo,
        itemDescricao: ins.descricao,
        unidade: ins.unidade,
        quantidade: (Number(ins.coeficiente) || 0) * qtd,
        precoUnitario: Number(ins.precoUnitario) || 0,
        tipoClassificado,
        baseOrigem: 'PROPRIA',
      };
    });
  }

  // SINAPI / TCPO
  const folhas = explodirInsumosFolha(codigo, qtd, contexto.sinapiCache);
  return folhas.map((ins) => ({
    ...ins,
    tipoClassificado: isMaoDeObra(ins.itemDescricao) ? 'MAO_DE_OBRA' : 'MATERIAL',
    baseOrigem: 'SINAPI',
  }));
}

/**
 * Constrói a hierarquia analítica (`DashboardNodoHierarquia[]`) para um item nível 3.
 */
function construirHierarquiaItemOrcamento(item, contexto) {
  const codigo = item?.codigo != null ? String(item.codigo).trim() : '';
  const qtd = Number(item?.quantidade ?? 0);
  if (!codigo) return [];

  const base = resolverBaseOrigemItem(item);

  if (base === 'MANUAL') return [];

  if (base === 'GOINFRA') {
    return construirHierarquiaAnaliticaGoinfra(codigo, qtd, contexto.goinfraCache);
  }

  if (base === 'PROPRIA') {
    const comp = contexto?.propriaMap?.get(codigo);
    if (!comp || !Array.isArray(comp.insumos) || comp.insumos.length === 0) return [];
    return comp.insumos.map((ins, idx) => {
      const coef = Number(ins.coeficiente) || 0;
      const qtdFilho = coef * qtd;
      const preco = Number(ins.precoUnitario) || 0;
      const tipoRaw = String(ins.tipo || 'MATERIAL').toUpperCase();
      const tipoClassificado = tipoRaw === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL';
      const itemCodigo = ins.codigo && String(ins.codigo).trim()
        ? String(ins.codigo).trim()
        : `${codigo}-${idx + 1}`;
      return {
        codigo: itemCodigo,
        descricao: ins.descricao,
        unidade: ins.unidade,
        coeficiente: coef,
        quantidadeReal: qtdFilho,
        precoUnitario: preco,
        custoTotal: qtdFilho * preco,
        tipo: 'INSUMO',
        tipoClassificado,
        filhos: [],
      };
    });
  }

  // SINAPI / TCPO
  return construirHierarquiaAnalitica(codigo, qtd, contexto.sinapiCache);
}

/**
 * Calcula horas totais de mão de obra e equipe padrão para um item nível 3,
 * despachando conforme `resolverBaseOrigemItem(item)`.
 */
function calcularHorasMOeEquipeItem(item, contexto) {
  const codigo = item?.codigo != null ? String(item.codigo).trim() : '';
  const qtd = Number(item?.quantidade ?? 0);
  if (!codigo) return { horasTotaisMO: 0, equipe: [] };

  const base = resolverBaseOrigemItem(item);

  if (base === 'MANUAL') return { horasTotaisMO: 0, equipe: [] };

  if (base === 'GOINFRA') {
    return calcularHorasMOeEquipeGoinfra(codigo, qtd, contexto.goinfraCache);
  }

  if (base === 'PROPRIA') {
    const comp = contexto?.propriaMap?.get(codigo);
    if (!comp || !Array.isArray(comp.insumos) || comp.insumos.length === 0) {
      return { horasTotaisMO: 0, equipe: [] };
    }
    const funcoes = new Map();
    let horasTotaisMO = 0;
    for (const ins of comp.insumos) {
      const tipoRaw = String(ins.tipo || '').toUpperCase();
      const ehMo = tipoRaw === 'MAO_DE_OBRA';
      if (ehMo) {
        horasTotaisMO += (Number(ins.coeficiente) || 0) * qtd;
        const key = normalizarFuncaoKey(ins.descricao);
        if (key && !funcoes.has(key)) {
          funcoes.set(key, { funcao: ins.descricao, quantidade: 1 });
        }
      }
    }
    return {
      horasTotaisMO,
      equipe: Array.from(funcoes.values()),
    };
  }

  // SINAPI / TCPO
  return calcularHorasMOeEquipe(codigo, qtd, contexto.sinapiCache);
}

module.exports = {
  BASES_ORIGEM_VALIDAS,
  normalizarBaseOrigem,
  resolverBaseOrigemItem,
  obterPrecoGoinfra,
  carregarBasePropriaEmLote,
  carregarContextoResolucao,
  explodirItemOrcamento,
  construirHierarquiaItemOrcamento,
  calcularHorasMOeEquipeItem,
};
