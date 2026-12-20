'use strict';
// lib/sinapiResolver.js — Carregamento em lote e explosão recursiva SINAPI 100% em memória
const prisma = require('./prisma');
const { chunkArray } = require('./busca');

const PALAVRAS_MAO_DE_OBRA = [
  'SERVENTE', 'PEDREIRO', 'CARPINTEIRO', 'ENCANADOR',
  'ELETRICISTA', 'PINTOR', 'ARMADOR',
  'HORISTA', 'ENCARGOS COMPLEMENTARES',
  'OPERADOR', 'OFICIAL', 'AJUDANTE', 'MOTORISTA', 'VIGIA',
  'MESTRE', 'ENCARREGADO', 'TÉCNICO', 'ENGENHEIRO', 'TOPÓGRAFO', 'AUXILIAR',
  'CALDEIREIRO', 'MONTADOR', 'SOLDADOR', 'SERRALHEIRO',
  'IMPERMEABILIZADOR', 'AZULEJISTA', 'GESSEIRO', 'MARMORISTA',
  'VIDRACEIRO', 'JARDINEIRO',
];

const NAO_EH_PESSOA_CRONO = [
  'EPI', 'FERRAMENTA', 'MATERIAL', 'CIMENTO', 'AREIA',
  'BRITA', 'TINTA', 'TUBO', 'FIO', 'CABO', 'TIJOLO',
  'BLOCO', 'TELHA', 'VERGALHAO', 'ACO', 'MADEIRA',
  'COMPENSADO', 'PREGO', 'PARAFUSO', 'COLA', 'MASSA',
  'ARGAMASSA', 'CONCRETO', 'IMPERMEABILIZANTE',
];

const PALAVRAS_MO_CRONO = [
  'PEDREIRO', 'SERVENTE', 'AJUDANTE', 'CARPINTEIRO',
  'ENCANADOR', 'ELETRICISTA', 'PINTOR', 'ARMADOR',
  'OPERADOR', 'MESTRE', 'TECNICO', 'ENGENHEIRO',
  'AUXILIAR', 'OFICIAL', 'MEIO OFICIAL', 'MAO DE OBRA',
  'MONTADOR', 'SOLDADOR', 'IMPERMEABILIZADOR', 'AZULEJISTA',
  'GESSEIRO', 'SERRALHEIRO', 'MARMORISTA', 'VIDRACEIRO',
  'MOTORISTA', 'VIGIA', 'APONTADOR', 'TOPOGRAFO',
  'BOMBEIRO', 'ENCARREGADO',
];

function isMaoDeObra(descricao) {
  const upper = (descricao ?? '').toUpperCase();
  return PALAVRAS_MAO_DE_OBRA.some(p => upper.includes(p));
}

function isMaoDeObraPessoa(descricao) {
  const desc = (descricao || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const naoEhPessoa = NAO_EH_PESSOA_CRONO.some(termo => desc.startsWith(termo));
  if (naoEhPessoa) return false;
  return PALAVRAS_MO_CRONO.some(termo => desc.includes(termo));
}

/**
 * Carrega em lote todas as composições SINAPI alcançáveis a partir de `codigosRaiz`
 * (BFS até `maxProfundidade` níveis) e, opcionalmente, os preços de todos os insumos
 * e subcomposições encontrados com fallback automático para SP.
 */
async function carregarArvoreSinapiEmLote(
  codigosRaiz,
  { uf = 'SP', desonerado = false, incluirPrecos = true, maxProfundidade = 5 } = {},
) {
  const composicoesMap = new Map();
  const insumoPrecoMap = new Map();
  const subCompPrecoMap = new Map();
  const codigosInsumos = new Set();
  const codigosSubComps = new Set();

  const visitados = new Set();
  let fronteira = [...new Set((codigosRaiz || []).filter(Boolean))];
  const ufUpper = (uf || 'SP').toUpperCase();
  const filtroDesonerado = desonerado !== undefined ? { desonerado: Boolean(desonerado) } : {};

  for (let nivel = 0; nivel <= maxProfundidade && fronteira.length > 0; nivel++) {
    const pendentes = fronteira.filter(c => !visitados.has(c));
    if (pendentes.length === 0) break;
    pendentes.forEach(c => visitados.add(c));

    const proximaFronteira = new Set();

    for (const chunk of chunkArray(pendentes, 200)) {
      const comps = await prisma.composicao.findMany({
        where: { codigoSinapi: { in: chunk }, ativo: true },
        include: { itens: true },
      });

      for (const comp of comps) {
        if (!composicoesMap.has(comp.codigoSinapi)) {
          composicoesMap.set(comp.codigoSinapi, comp);
        }
        for (const it of comp.itens) {
          if (it.itemTipo === 'INSUMO') {
            codigosInsumos.add(it.itemCodigo);
          } else if (it.itemTipo === 'COMPOSICAO') {
            codigosSubComps.add(it.itemCodigo);
            if (!visitados.has(it.itemCodigo)) {
              proximaFronteira.add(it.itemCodigo);
            }
          }
        }
      }
    }

    fronteira = Array.from(proximaFronteira);
  }

  if (incluirPrecos) {
    // 1. Preços de insumos em lote (UF + fallback SP)
    if (codigosInsumos.size > 0) {
      const listaInsumos = Array.from(codigosInsumos);
      const ufsBusca = ufUpper !== 'SP' ? [ufUpper, 'SP'] : ['SP'];

      for (const chunk of chunkArray(listaInsumos, 200)) {
        const insumos = await prisma.insumo.findMany({
          where: { codigo: { in: chunk }, ativo: true },
          select: {
            codigo: true,
            precos: {
              where: { uf: { in: ufsBusca }, ...filtroDesonerado },
              select: { uf: true, precoUnitario: true },
            },
          },
        });
        for (const ins of insumos) {
          const pUF = ins.precos.find(p => p.uf === ufUpper && p.precoUnitario != null);
          const pSP = ins.precos.find(p => p.uf === 'SP' && p.precoUnitario != null);
          const preco = pUF ? Number(pUF.precoUnitario) : (pSP ? Number(pSP.precoUnitario) : 0);
          insumoPrecoMap.set(ins.codigo, preco);
        }
      }
    }

    // 2. Preços de subcomposições em lote (UF + fallback SP)
    if (codigosSubComps.size > 0) {
      const listaSub = Array.from(codigosSubComps);
      const ufsBusca = ufUpper !== 'SP' ? [ufUpper, 'SP'] : ['SP'];

      for (const chunk of chunkArray(listaSub, 200)) {
        const comps = await prisma.composicao.findMany({
          where: { codigoSinapi: { in: chunk }, ativo: true },
          select: {
            codigoSinapi: true,
            precos: {
              where: { uf: { in: ufsBusca }, ...filtroDesonerado },
              select: { uf: true, precoUnitario: true },
            },
          },
        });
        for (const comp of comps) {
          const pUF = comp.precos.find(p => p.uf === ufUpper && p.precoUnitario != null);
          const pSP = comp.precos.find(p => p.uf === 'SP' && p.precoUnitario != null);
          const preco = pUF ? Number(pUF.precoUnitario) : (pSP ? Number(pSP.precoUnitario) : 0);
          subCompPrecoMap.set(comp.codigoSinapi, preco);
        }
      }
    }
  }

  return { composicoesMap, insumoPrecoMap, subCompPrecoMap };
}

/**
 * Explode recursivamente uma composição em insumos folha 100% em memória.
 */
function explodirInsumosFolha(codigo, quantidadeParent, cache, profundidade = 0, visitados = new Set()) {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  const nextVisitados = new Set(visitados);
  nextVisitados.add(codigo);

  const comp = cache.composicoesMap.get(codigo);
  if (!comp || !comp.itens || comp.itens.length === 0) return [];

  const resultado = [];
  for (const it of comp.itens) {
    const coef = Number(it.coeficiente);
    const qtdFilho = coef * quantidadeParent;
    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        itemCodigo:    it.itemCodigo,
        itemDescricao: it.itemDescricao,
        unidade:       it.unidade,
        quantidade:    qtdFilho,
        precoUnitario: cache.insumoPrecoMap.get(it.itemCodigo) ?? 0,
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      resultado.push(
        ...explodirInsumosFolha(it.itemCodigo, qtdFilho, cache, profundidade + 1, nextVisitados),
      );
    }
  }
  return resultado;
}

/**
 * Constrói a árvore analítica preservando subcomposições como nós expansíveis (Dashboard).
 */
function construirHierarquiaAnalitica(codigo, quantidadeParent, cache, profundidade = 0, visitados = new Set()) {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  const nextVisitados = new Set(visitados);
  nextVisitados.add(codigo);

  const comp = cache.composicoesMap.get(codigo);
  if (!comp || !comp.itens || comp.itens.length === 0) return [];

  const resultado = [];
  for (const it of comp.itens) {
    const coef = Number(it.coeficiente);
    const qtdFilho = coef * quantidadeParent;
    const tipoClassificado = isMaoDeObra(it.itemDescricao) ? 'MAO_DE_OBRA' : 'MATERIAL';

    if (it.itemTipo === 'INSUMO') {
      const preco = cache.insumoPrecoMap.get(it.itemCodigo) ?? 0;
      resultado.push({
        codigo: it.itemCodigo,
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
    } else if (it.itemTipo === 'COMPOSICAO') {
      const preco = cache.subCompPrecoMap.get(it.itemCodigo) ?? 0;
      const filhos = construirHierarquiaAnalitica(it.itemCodigo, qtdFilho, cache, profundidade + 1, nextVisitados);
      const custoFilhos = filhos.reduce((s, f) => s + f.custoTotal, 0);
      resultado.push({
        codigo: it.itemCodigo,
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
    }
  }
  return resultado;
}

/**
 * Calcula horas totais de mão de obra e equipe padrão em travessia única 100% em memória.
 */
function calcularHorasMOeEquipe(codigoSinapi, quantidade, cache) {
  const funcoes = new Map();

  function percorrer(codigo, qtd, visitados) {
    if (visitados.has(codigo)) return 0;
    const nextVisitados = new Set(visitados);
    nextVisitados.add(codigo);

    const comp = cache.composicoesMap.get(codigo);
    if (!comp || !comp.itens) return 0;

    let horas = 0;
    for (const item of comp.itens) {
      const coef = Number(item.coeficiente);
      if (item.itemTipo === 'INSUMO') {
        if (isMaoDeObraPessoa(item.itemDescricao)) {
          horas += coef * qtd;
          const key = (item.itemDescricao || '')
            .toUpperCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          if (!funcoes.has(key)) {
            funcoes.set(key, { funcao: item.itemDescricao, quantidade: 1 });
          }
        }
      } else if (item.itemTipo === 'COMPOSICAO') {
        horas += percorrer(item.itemCodigo, coef * qtd, nextVisitados);
      }
    }
    return horas;
  }

  const horasTotaisMO = percorrer(codigoSinapi, quantidade, new Set());
  return {
    horasTotaisMO,
    equipe: Array.from(funcoes.values()),
  };
}

module.exports = {
  PALAVRAS_MAO_DE_OBRA,
  isMaoDeObra,
  isMaoDeObraPessoa,
  carregarArvoreSinapiEmLote,
  explodirInsumosFolha,
  construirHierarquiaAnalitica,
  calcularHorasMOeEquipe,
};
