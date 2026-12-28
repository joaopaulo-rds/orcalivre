'use strict';
// lib/goinfraResolver.js — Carregamento em lote e explosão recursiva GOINFRA 100% em memória
const prisma = require('./prisma');
const { chunkArray } = require('./busca');

function obterPrecoGoinfra(deson, precoDeson, precoNaoDeson) {
  const escolhido = deson
    ? (precoDeson ?? precoNaoDeson ?? 0)
    : (precoNaoDeson ?? precoDeson ?? 0);
  const num = Number(escolhido);
  return Number.isFinite(num) ? num : 0;
}

function normalizarFuncaoKey(descricao) {
  return String(descricao || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Carrega em lote todas as composições GOINFRA alcançáveis a partir de `codigosRaiz`
 * (preservando zeros à esquerda) e, para os códigos não encontrados como composição,
 * busca em `GoinfraInsumo`.
 */
async function carregarArvoreGoinfraEmLote(
  codigosRaiz,
  { desonerado = false, maxProfundidade = 4 } = {},
) {
  const composicoesMap = new Map();
  const insumosMap = new Map();

  const codigosLimpos = [...new Set(
    (codigosRaiz || [])
      .filter((c) => c !== null && c !== undefined)
      .map((c) => String(c).trim())
      .filter(Boolean),
  )];

  const visitados = new Set();
  let fronteira = [...codigosLimpos];

  for (let nivel = 0; nivel <= maxProfundidade && fronteira.length > 0; nivel++) {
    const pendentes = fronteira.filter((c) => !visitados.has(c));
    if (pendentes.length === 0) break;
    pendentes.forEach((c) => visitados.add(c));

    const proximaFronteira = new Set();

    for (const chunk of chunkArray(pendentes, 200)) {
      const comps = await prisma.goinfraComposicao.findMany({
        where: { codigo: { in: chunk }, ativo: true },
        include: { itens: { orderBy: { ordem: 'asc' } } },
      });

      for (const comp of comps) {
        if (!composicoesMap.has(comp.codigo)) {
          composicoesMap.set(comp.codigo, comp);
        }
        for (const it of comp.itens || []) {
          if (it.itemTipo === 'COMPOSICAO') {
            const subCod = String(it.itemCodigo || '').trim();
            if (subCod && !visitados.has(subCod)) {
              proximaFronteira.add(subCod);
            }
          }
        }
      }
    }

    fronteira = Array.from(proximaFronteira);
  }

  const faltantes = codigosLimpos.filter((c) => !composicoesMap.has(c));
  if (faltantes.length > 0) {
    for (const chunk of chunkArray(faltantes, 200)) {
      const insumos = await prisma.goinfraInsumo.findMany({
        where: { codigo: { in: chunk }, ativo: true },
      });
      for (const ins of insumos) {
        if (!insumosMap.has(ins.codigo)) {
          insumosMap.set(ins.codigo, ins);
        }
      }
    }
  }

  return {
    composicoesMap,
    insumosMap,
    desonerado: Boolean(desonerado),
  };
}

/**
 * Explode recursivamente uma composição ou insumo GOINFRA em folhas 100% em memória.
 */
function explodirInsumosFolhaGoinfra(
  codigo,
  quantidadeParent,
  cache,
  profundidade = 0,
  visitados = new Set(),
) {
  const codStr = String(codigo || '').trim();
  if (!codStr || profundidade > 4 || visitados.has(codStr)) return [];

  const nextVisitados = new Set(visitados);
  nextVisitados.add(codStr);

  const deson = Boolean(cache?.desonerado);
  const comp = cache?.composicoesMap?.get(codStr);

  if (comp && Array.isArray(comp.itens) && comp.itens.length > 0) {
    const resultado = [];
    for (const it of comp.itens) {
      const coef = Number(it.coeficiente) || 0;
      const qtdFilho = coef * quantidadeParent;
      const itemCod = String(it.itemCodigo || '').trim();

      if (it.itemTipo === 'COMPOSICAO') {
        resultado.push(
          ...explodirInsumosFolhaGoinfra(itemCod, qtdFilho, cache, profundidade + 1, nextVisitados),
        );
      } else {
        const precoUnitario = obterPrecoGoinfra(
          deson,
          it.precoUnitarioDeson,
          it.precoUnitarioNaoDeson,
        );
        resultado.push({
          itemCodigo: itemCod,
          itemDescricao: it.itemDescricao,
          unidade: it.unidade,
          quantidade: qtdFilho,
          precoUnitario,
          tipoClassificado: it.itemTipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL',
          baseOrigem: 'GOINFRA',
        });
      }
    }
    return resultado;
  }

  const ins = cache?.insumosMap?.get(codStr);
  if (ins) {
    const precoUnitario = obterPrecoGoinfra(
      deson,
      ins.precoDesonerado,
      ins.precoNaoDesonerado,
    );
    return [{
      itemCodigo: ins.codigo,
      itemDescricao: ins.descricao,
      unidade: ins.unidade,
      quantidade: quantidadeParent,
      precoUnitario,
      tipoClassificado: ins.tipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL',
      baseOrigem: 'GOINFRA',
    }];
  }

  return [];
}

/**
 * Constrói a árvore analítica no formato `DashboardNodoHierarquia` para GOINFRA.
 */
function construirHierarquiaAnaliticaGoinfra(
  codigo,
  quantidadeParent,
  cache,
  profundidade = 0,
  visitados = new Set(),
) {
  const codStr = String(codigo || '').trim();
  if (!codStr || profundidade > 4 || visitados.has(codStr)) return [];

  const nextVisitados = new Set(visitados);
  nextVisitados.add(codStr);

  const deson = Boolean(cache?.desonerado);
  const comp = cache?.composicoesMap?.get(codStr);

  if (comp && Array.isArray(comp.itens) && comp.itens.length > 0) {
    const resultado = [];
    for (const it of comp.itens) {
      const coef = Number(it.coeficiente) || 0;
      const qtdFilho = coef * quantidadeParent;
      const itemCod = String(it.itemCodigo || '').trim();
      const preco = obterPrecoGoinfra(
        deson,
        it.precoUnitarioDeson,
        it.precoUnitarioNaoDeson,
      );
      const tipoClassificado = it.itemTipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL';

      if (it.itemTipo === 'COMPOSICAO') {
        const filhos = construirHierarquiaAnaliticaGoinfra(
          itemCod,
          qtdFilho,
          cache,
          profundidade + 1,
          nextVisitados,
        );
        const custoFilhos = filhos.reduce((s, f) => s + f.custoTotal, 0);
        resultado.push({
          codigo: itemCod,
          descricao: it.itemDescricao,
          unidade: it.unidade,
          coeficiente: coef,
          quantidadeReal: qtdFilho,
          precoUnitario: preco,
          custoTotal: custoFilhos || qtdFilho * preco,
          tipo: 'COMPOSICAO',
          tipoClassificado,
          filhos,
        });
      } else {
        resultado.push({
          codigo: itemCod,
          descricao: it.itemDescricao,
          unidade: it.unidade,
          coeficiente: coef,
          quantidadeReal: qtdFilho,
          precoUnitario: preco,
          custoTotal: qtdFilho * preco,
          tipo: 'INSUMO',
          tipoClassificado,
          filhos: [],
        });
      }
    }
    return resultado;
  }

  return [];
}

/**
 * Calcula horas totais de mão de obra e equipe padrão GOINFRA
 * a partir da seção `(B) Mãos-de-obra`, onde `coeficiente` (`Consumo`) já está em horas.
 */
function calcularHorasMOeEquipeGoinfra(codigo, quantidade, cache) {
  const codStr = String(codigo || '').trim();
  const funcoes = new Map();

  function percorrer(cod, qtd, visitados, profundidade) {
    if (!cod || profundidade > 4 || visitados.has(cod)) return 0;
    const nextVisitados = new Set(visitados);
    nextVisitados.add(cod);

    const comp = cache?.composicoesMap?.get(cod);
    if (!comp || !Array.isArray(comp.itens)) return 0;

    let horas = 0;
    for (const it of comp.itens) {
      const coef = Number(it.coeficiente) || 0;
      if (it.itemTipo === 'MAO_DE_OBRA') {
        horas += coef * qtd;
        const key = normalizarFuncaoKey(it.itemDescricao);
        if (key && !funcoes.has(key)) {
          funcoes.set(key, { funcao: it.itemDescricao, quantidade: 1 });
        }
      } else if (it.itemTipo === 'COMPOSICAO') {
        horas += percorrer(String(it.itemCodigo || '').trim(), coef * qtd, nextVisitados, profundidade + 1);
      }
    }
    return horas;
  }

  let horasTotaisMO = percorrer(codStr, Number(quantidade) || 0, new Set(), 0);

  if (horasTotaisMO === 0 && !cache?.composicoesMap?.has(codStr)) {
    const ins = cache?.insumosMap?.get(codStr);
    if (ins && ins.tipo === 'MAO_DE_OBRA') {
      horasTotaisMO = Number(quantidade) || 0;
      const key = normalizarFuncaoKey(ins.descricao);
      if (key) {
        funcoes.set(key, { funcao: ins.descricao, quantidade: 1 });
      }
    }
  }

  return {
    horasTotaisMO,
    equipe: Array.from(funcoes.values()),
  };
}

module.exports = {
  obterPrecoGoinfra,
  carregarArvoreGoinfraEmLote,
  explodirInsumosFolhaGoinfra,
  construirHierarquiaAnaliticaGoinfra,
  calcularHorasMOeEquipeGoinfra,
};
