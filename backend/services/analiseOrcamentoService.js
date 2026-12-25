'use strict';
// services/analiseOrcamentoService.js — Dashboard, Curva ABC (orçamento e materiais) e Material × MO
const prisma = require('../lib/prisma');
const {
  isMaoDeObra,
  carregarArvoreSinapiEmLote,
  explodirInsumosFolha,
  construirHierarquiaAnalitica,
} = require('../lib/sinapiResolver');
const { criarErro } = require('./domainError');

async function obterDashboardOrcamento(empresaId, orcamentoId) {
  const orcamentoVerificado = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
  });
  if (!orcamentoVerificado) {
    throw criarErro(403, 'Acesso negado a este orçamento');
  }

  const orc = await prisma.orcamento.findUnique({
    where: { id: orcamentoId },
    include: { cliente: { select: { nome: true } } },
  });
  if (!orc) throw criarErro(404, 'Orçamento não encontrado');

  const todosItens = await prisma.orcamentoItem.findMany({
    where: { orcamentoId },
    orderBy: { ordem: 'asc' },
  });

  const capitulos = todosItens.filter(i => i.nivel === 1);
  const grupos = todosItens.filter(i => i.nivel === 2);
  const itensN3 = todosItens.filter(i => i.nivel === 3);

  const orcamento = {
    id: orc.id,
    nome: orc.nome,
    numeroOrcamento: orc.numeroOrcamento,
    bdi: Number(orc.bdiPercentual ?? 0),
    areaM2: orc.areaM2 ? Number(orc.areaM2) : null,
    estado: orc.estado ?? null,
    desonerado: orc.desonerado ?? false,
    createdAt: orc.createdAt,
    updatedAt: orc.updatedAt,
    cliente: orc.cliente?.nome ?? null,
  };

  const valorSemBdi = itensN3.reduce(
    (acc, it) => acc + Number(it.quantidade ?? 0) * Number(it.precoUnitario ?? 0),
    0
  );
  const valorBdi = valorSemBdi * (orcamento.bdi / 100);
  const valorComBdi = valorSemBdi + valorBdi;

  const financeiro = {
    valorSemBdi: Math.round(valorSemBdi * 100) / 100,
    valorBdi: Math.round(valorBdi * 100) / 100,
    valorComBdi: Math.round(valorComBdi * 100) / 100,
    custoPorM2: orcamento.areaM2 && valorSemBdi > 0
      ? Math.round((valorSemBdi / orcamento.areaM2) * 100) / 100
      : null,
  };

  const uf = orc.estado ?? 'SP';
  const desonerado = orc.desonerado ?? false;

  const codigosRaiz = itensN3.map(i => i.codigo).filter(Boolean);
  const sinapiCache = await carregarArvoreSinapiEmLote(codigosRaiz, {
    uf,
    desonerado,
    incluirPrecos: true,
  });

  const mapaCapitulo = new Map();
  const mapaInsumos = new Map();
  const itemParaCap = new Map();

  for (const cap of capitulos) {
    const gruposIds = new Set(grupos.filter(g => g.parentId === cap.id).map(g => g.id));
    for (const item of itensN3) {
      if (gruposIds.has(item.parentId) || item.parentId === cap.id) {
        itemParaCap.set(item.id, cap.id);
      }
    }
  }

  for (const item of itensN3) {
    const capId = itemParaCap.get(item.id);
    if (!capId) continue;

    if (!mapaCapitulo.has(capId)) mapaCapitulo.set(capId, { mat: 0, mdo: 0, nao: 0 });
    const entry = mapaCapitulo.get(capId);
    const totalReal = Number(item.total ?? 0) ||
      (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));

    if (!item.codigo) {
      entry.nao += totalReal;
      continue;
    }

    const qtdItem = Number(item.quantidade ?? 0);
    const insumos = explodirInsumosFolha(item.codigo, qtdItem, sinapiCache);

    if (insumos.length === 0) {
      if (isMaoDeObra(item.descricao)) {
        entry.mdo += totalReal;
      } else {
        entry.mat += totalReal;
        const e = mapaInsumos.get(item.codigo);
        if (e) {
          e.quantidadeTotal += qtdItem;
          e.custoTotal += totalReal;
        } else {
          mapaInsumos.set(item.codigo, {
            descricao: item.descricao ?? '',
            unidade: item.unidade ?? '',
            quantidadeTotal: qtdItem,
            custoTotal: totalReal,
            precoUnitario: Number(item.precoUnitario ?? 0),
          });
        }
      }
    } else {
      const custoMat = insumos
        .filter(ins => !isMaoDeObra(ins.itemDescricao))
        .reduce((s, ins) => s + ins.quantidade * ins.precoUnitario, 0);
      const custoMdo = insumos
        .filter(ins => isMaoDeObra(ins.itemDescricao))
        .reduce((s, ins) => s + ins.quantidade * ins.precoUnitario, 0);
      const custoTotalAnalitico = custoMat + custoMdo;

      if (custoTotalAnalitico > 0) {
        entry.mat += totalReal * (custoMat / custoTotalAnalitico);
        entry.mdo += totalReal * (custoMdo / custoTotalAnalitico);
      } else {
        if (isMaoDeObra(item.descricao)) entry.mdo += totalReal;
        else entry.mat += totalReal;
      }

      const insumosMat = insumos.filter(ins => !isMaoDeObra(ins.itemDescricao));
      if (insumosMat.length > 0) {
        const custoMatAnalitico = insumosMat.reduce((s, ins) => s + ins.quantidade * ins.precoUnitario, 0);
        const propMat = custoTotalAnalitico > 0 ? custoMatAnalitico / custoTotalAnalitico : 1;
        const valorMatReal = totalReal * propMat;
        const pesoTotal = custoMatAnalitico > 0
          ? custoMatAnalitico
          : insumosMat.reduce((s, ins) => s + ins.quantidade, 0);

        for (const ins of insumosMat) {
          const pesoIns = custoMatAnalitico > 0
            ? ins.quantidade * ins.precoUnitario
            : ins.quantidade;
          const custoIns = pesoTotal > 0 ? valorMatReal * (pesoIns / pesoTotal) : 0;
          const e = mapaInsumos.get(ins.itemCodigo);
          if (e) {
            e.quantidadeTotal += ins.quantidade;
            e.custoTotal += custoIns;
          } else {
            mapaInsumos.set(ins.itemCodigo, {
              descricao: ins.itemDescricao,
              unidade: ins.unidade,
              quantidadeTotal: ins.quantidade,
              custoTotal: custoIns,
              precoUnitario: ins.precoUnitario,
            });
          }
        }
      }
    }
  }

  const materialVsMaoDeObra = capitulos.map(cap => {
    const e = mapaCapitulo.get(cap.id);
    return {
      nome: cap.descricao,
      totalMaterial: Math.round((e?.mat ?? 0) * 100) / 100,
      totalMaoDeObra: Math.round((e?.mdo ?? 0) * 100) / 100,
      totalNaoClassificado: Math.round((e?.nao ?? 0) * 100) / 100,
    };
  });

  const sorted = Array.from(mapaInsumos.entries())
    .map(([codigo, v]) => ({ codigo, ...v }))
    .sort((a, b) => b.custoTotal - a.custoTotal);

  const totalMat = sorted.reduce((s, m) => s + m.custoTotal, 0);
  let acum = 0;

  const itensCurva = sorted.map(m => {
    const percentual = totalMat > 0 ? (m.custoTotal / totalMat) * 100 : 0;
    const acumAntes = acum;
    acum += percentual;
    const classe = acumAntes < 80 ? 'A' : acumAntes < 95 ? 'B' : 'C';
    return {
      codigo: m.codigo,
      descricao: m.descricao,
      unidade: m.unidade,
      quantidadeTotal: Math.round((m.quantidadeTotal ?? 0) * 1000) / 1000,
      precoUnitario: Math.round((m.precoUnitario ?? 0) * 100) / 100,
      valorTotal: Math.round(m.custoTotal * 100) / 100,
      percentual: Math.round(percentual * 100) / 100,
      percentualAcumulado: Math.round(acum * 100) / 100,
      classe,
    };
  });

  const somarValor = (cls) => itensCurva.filter(i => i.classe === cls).reduce((s, i) => s + i.valorTotal, 0);
  const curvaMateriais = {
    itens: itensCurva,
    resumo: {
      totalValor: Math.round(totalMat * 100) / 100,
      classeA: {
        percentualCusto: totalMat > 0 ? Math.round(somarValor('A') / totalMat * 10000) / 100 : 0,
        quantidade: itensCurva.filter(i => i.classe === 'A').length,
      },
      classeB: {
        percentualCusto: totalMat > 0 ? Math.round(somarValor('B') / totalMat * 10000) / 100 : 0,
        quantidade: itensCurva.filter(i => i.classe === 'B').length,
      },
      classeC: {
        percentualCusto: totalMat > 0 ? Math.round(somarValor('C') / totalMat * 10000) / 100 : 0,
        quantidade: itensCurva.filter(i => i.classe === 'C').length,
      },
    },
  };

  const composicoesAbertas = capitulos.map(cap => {
    const gruposDoCapitulo = new Set(
      grupos.filter(g => g.parentId === cap.id).map(g => g.id)
    );
    const itens = itensN3
      .filter(i => gruposDoCapitulo.has(i.parentId))
      .map(item => {
        const qtd = Number(item.quantidade ?? 0);
        const hierarquia = item.codigo
          ? construirHierarquiaAnalitica(item.codigo, qtd, sinapiCache)
          : [];
        return {
          id: item.id,
          codigo: item.codigo,
          descricao: item.descricao,
          unidade: item.unidade,
          quantidade: qtd,
          precoUnitario: Number(item.precoUnitario ?? 0),
          total: Number(item.total ?? 0),
          hierarquia,
        };
      });
    return { id: cap.id, codigo: cap.codigo, descricao: cap.descricao, itens };
  });

  return {
    orcamento,
    financeiro,
    materialVsMaoDeObra,
    curvaMateriais,
    composicoesAbertas,
    _metaCapitulos: { capitulos, grupos, itensN3 },
  };
}

/**
 * Retorna visão consolidada analítica para o MCP:
 * resumo por capítulo, Curva ABC do Orçamento, Curva ABC dos Materiais e Material × MO.
 */
async function obterCurvaAbcEResumo(empresaId, orcamentoId) {
  const dash = await obterDashboardOrcamento(empresaId, orcamentoId);
  const { capitulos, grupos, itensN3 } = dash._metaCapitulos;
  const totalGeral = dash.financeiro.valorSemBdi;

  const resumoCapitulos = capitulos.map(cap => {
    const grpIds = new Set(grupos.filter(g => g.parentId === cap.id).map(g => g.id));
    const doCap = itensN3.filter(i => grpIds.has(i.parentId) || i.parentId === cap.id);
    const totalCap = doCap.reduce((acc, i) => acc + Number(i.total ?? 0), 0);
    return {
      id: cap.id,
      codigo: cap.codigo,
      descricao: cap.descricao,
      qtdItens: doCap.length,
      totalSemBdi: Math.round(totalCap * 100) / 100,
      totalComBdi: Math.round(totalCap * (1 + dash.orcamento.bdi / 100) * 100) / 100,
      percentual: totalGeral > 0 ? Math.round((totalCap / totalGeral) * 10000) / 100 : 0,
    };
  });

  // Curva ABC dos itens do orçamento (nível 3)
  const itensOrdenados = itensN3
    .map(i => ({
      id: i.id,
      codigo: i.codigo,
      descricao: i.descricao,
      unidade: i.unidade,
      quantidade: Number(i.quantidade ?? 0),
      precoUnitario: Number(i.precoUnitario ?? 0),
      valorTotal: Math.round((Number(i.total ?? 0) || Number(i.quantidade ?? 0) * Number(i.precoUnitario ?? 0)) * 100) / 100,
    }))
    .sort((a, b) => b.valorTotal - a.valorTotal);

  let acumOrc = 0;
  const itensAbcOrc = itensOrdenados.map((it, idx) => {
    const pct = totalGeral > 0 ? (it.valorTotal / totalGeral) * 100 : 0;
    const acumAntes = acumOrc;
    acumOrc += pct;
    const classe = acumAntes < 80 ? 'A' : acumAntes < 95 ? 'B' : 'C';
    return {
      posicao: idx + 1,
      ...it,
      percentual: Math.round(pct * 100) / 100,
      percentualAcumulado: Math.round(acumOrc * 100) / 100,
      classe,
    };
  });

  const somarClasseOrc = (cls) => itensAbcOrc.filter(i => i.classe === cls).reduce((s, i) => s + i.valorTotal, 0);
  const curvaAbcOrcamento = {
    itens: itensAbcOrc,
    resumo: {
      totalValor: Math.round(totalGeral * 100) / 100,
      classeA: {
        percentualCusto: totalGeral > 0 ? Math.round(somarClasseOrc('A') / totalGeral * 10000) / 100 : 0,
        quantidade: itensAbcOrc.filter(i => i.classe === 'A').length,
      },
      classeB: {
        percentualCusto: totalGeral > 0 ? Math.round(somarClasseOrc('B') / totalGeral * 10000) / 100 : 0,
        quantidade: itensAbcOrc.filter(i => i.classe === 'B').length,
      },
      classeC: {
        percentualCusto: totalGeral > 0 ? Math.round(somarClasseOrc('C') / totalGeral * 10000) / 100 : 0,
        quantidade: itensAbcOrc.filter(i => i.classe === 'C').length,
      },
    },
  };

  return {
    orcamento: dash.orcamento,
    financeiro: dash.financeiro,
    resumoCapitulos,
    curvaAbcOrcamento,
    curvaAbcMateriais: dash.curvaMateriais,
    materialVsMaoDeObra: dash.materialVsMaoDeObra,
  };
}

module.exports = {
  obterDashboardOrcamento,
  obterCurvaAbcEResumo,
};
