// routes/dashboard.js
// ============================================================
// ROTA DE DASHBOARD — Dados consolidados de um orçamento
//
// GET /api/dashboard/:orcamentoId
// Retorna:
//   orcamento          — dados básicos (inclui estado e desonerado)
//   financeiro         — totais sem BDI, BDI e com BDI
//   materialVsMaoDeObra — distribuição por capítulo (mesma lógica de
//                         MaterialVsMaoDeObraView em Relatorios.tsx)
//   curvaMateriais     — ABC dos insumos de material (mesma lógica de
//                         CurvaAbcMateriaisView em Relatorios.tsx)
//   composicoesAbertas  — itens nível 3 por capítulo (hierarquia resolvida
//                         no frontend, idêntico ao Relatorios.tsx)
// ============================================================

const express = require('express');
const { param, validationResult } = require('express-validator');
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─── Mesma lista de PALAVRAS_MAO_DE_OBRA do Relatorios.tsx ───────────────────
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

function isMaoDeObra(descricao) {
  const upper = (descricao ?? '').toUpperCase();
  return PALAVRAS_MAO_DE_OBRA.some(p => upper.includes(p));
}

// ─── resolverInsumosRecursivo ─────────────────────────────────────────────────
// Equivalente direto da função homônima de Relatorios.tsx, usando Prisma
// em vez de chamadas HTTP. Retorna array flat de insumos folha com
// quantidade real (coeficientes acumulados × qtdParent) e preço na UF.
async function resolverInsumosRecursivo(
  codigo,
  quantidadeParent,
  uf,
  desonerado,
  profundidade = 0,
  visitados = new Set(),
) {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  const comp = await prisma.composicao.findFirst({
    where:   { codigoSinapi: codigo, ativo: true },
    include: { itens: true },
  });
  if (!comp || !comp.itens.length) return [];

  const insumoCodigos = comp.itens
    .filter(it => it.itemTipo === 'INSUMO')
    .map(it => it.itemCodigo);

  const wherePreco = {
    uf: (uf || 'SP').toUpperCase(),
    ...(desonerado !== undefined && { desonerado }),
  };

  const insumosPrecos = insumoCodigos.length > 0
    ? await prisma.insumo.findMany({
        where:  { codigo: { in: insumoCodigos }, ativo: true },
        select: {
          codigo: true,
          precos: { where: wherePreco, select: { precoUnitario: true }, take: 1 },
        },
      })
    : [];

  const insumoPrecoMap = new Map(
    insumosPrecos.map(ins => [ins.codigo, Number(ins.precos[0]?.precoUnitario ?? 0)])
  );

  const resultado = [];
  for (const it of comp.itens) {
    const coef     = Number(it.coeficiente);
    const qtdFilho = coef * quantidadeParent;
    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        itemCodigo:    it.itemCodigo,
        itemDescricao: it.itemDescricao,
        unidade:       it.unidade,
        quantidade:    qtdFilho,
        precoUnitario: insumoPrecoMap.get(it.itemCodigo) ?? 0,
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      const filhos = await resolverInsumosRecursivo(
        it.itemCodigo, qtdFilho, uf, desonerado,
        profundidade + 1, new Set(visitados),
      );
      resultado.push(...filhos);
    }
  }
  return resultado;
}

// ─── GET /api/dashboard/:orcamentoId ─────────────────────────────────────────
router.get('/:orcamentoId', autenticar, [param('orcamentoId').isUUID()], validate, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;

    // Verificar se o orçamento pertence à empresa logada
    const orcamentoVerificado = await prisma.orcamento.findFirst({
      where: { id: orcamentoId, empresaId }
    });
    if (!orcamentoVerificado) {
      return res.status(403).json({ error: 'Acesso negado a este orçamento' });
    }

    // ── 1. Orçamento + cliente ──────────────────────────────────────────────
    const orc = await prisma.orcamento.findUnique({
      where:   { id: orcamentoId },
      include: { cliente: { select: { nome: true } } },
    });
    if (!orc) return res.status(404).json({ error: 'Orçamento não encontrado' });

    // ── 2. Todos os itens ───────────────────────────────────────────────────
    const todosItens = await prisma.orcamentoItem.findMany({
      where:   { orcamentoId },
      orderBy: { ordem: 'asc' },
    });

    const capitulos = todosItens.filter(i => i.nivel === 1);
    const grupos    = todosItens.filter(i => i.nivel === 2);
    const itensN3   = todosItens.filter(i => i.nivel === 3);

    // ── 3. Dados básicos do orçamento ──────────────────────────────────────
    const orcamento = {
      id:              orc.id,
      nome:            orc.nome,
      numeroOrcamento: orc.numeroOrcamento,
      bdi:             Number(orc.bdiPercentual ?? 0),
      areaM2:          orc.areaM2 ? Number(orc.areaM2) : null,
      estado:          orc.estado ?? null,
      desonerado:      orc.desonerado ?? false,
      createdAt:       orc.createdAt,
      updatedAt:       orc.updatedAt,
      cliente:         orc.cliente?.nome ?? null,
    };

    // ── 4. Financeiro ───────────────────────────────────────────────────────
    const valorSemBdi = itensN3.reduce(
      (acc, it) => acc + Number(it.quantidade ?? 0) * Number(it.precoUnitario ?? 0), 0
    );
    const valorBdi    = valorSemBdi * (orcamento.bdi / 100);
    const valorComBdi = valorSemBdi + valorBdi;

    const financeiro = {
      valorSemBdi:  Math.round(valorSemBdi  * 100) / 100,
      valorBdi:     Math.round(valorBdi     * 100) / 100,
      valorComBdi:  Math.round(valorComBdi  * 100) / 100,
      custoPorM2:   orcamento.areaM2 && valorSemBdi > 0
        ? Math.round((valorSemBdi / orcamento.areaM2) * 100) / 100
        : null,
    };

    // ── 5 + 6. Material vs Mão de Obra e Curva ABC dos Materiais ─────────
    // Single pass: cada item resolve os insumos UMA vez e alimenta AMBOS
    // os relatórios, mesma lógica de MaterialVsMaoDeObraView e
    // CurvaAbcMateriaisView em Relatorios.tsx.
    const uf         = orc.estado ?? '';
    const desonerado = orc.desonerado ?? false;

    // mapa capítulo → acumuladores MvMO
    const mapaCapitulo = new Map(); // capId → { mat, mdo, nao }
    // mapa insumo → acumuladores Curva ABC
    const mapaInsumos  = new Map(); // insumo codigo → { descricao, unidade, quantidadeTotal, custoTotal }

    // Pré-computar: capId de cada item (evita loop O(n²) por item)
    const itemParaCap = new Map(); // itemId → capId
    for (const cap of capitulos) {
      const gruposIds = new Set(grupos.filter(g => g.parentId === cap.id).map(g => g.id));
      for (const item of itensN3) {
        if (gruposIds.has(item.parentId)) itemParaCap.set(item.id, cap.id);
      }
    }

    for (const item of itensN3) {
      const capId = itemParaCap.get(item.id);
      if (!capId) continue;

      if (!mapaCapitulo.has(capId)) mapaCapitulo.set(capId, { mat: 0, mdo: 0, nao: 0 });
      const entry     = mapaCapitulo.get(capId);
      const totalReal = Number(item.total ?? 0) ||
        (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));

      // Item manual (sem código SINAPI) → não classificado, sem analítico
      if (!item.codigo) {
        entry.nao += totalReal;
        continue;
      }

      const qtdItem = Number(item.quantidade ?? 0);
      const insumos = await resolverInsumosRecursivo(item.codigo, qtdItem, uf, desonerado);

      if (insumos.length === 0) {
        // Sem composição analítica → fallback por descrição do item
        if (isMaoDeObra(item.descricao)) {
          entry.mdo += totalReal;
        } else {
          entry.mat += totalReal;
          // Curva ABC: item inteiro tratado como material
          const e = mapaInsumos.get(item.codigo);
          if (e) {
            e.quantidadeTotal += qtdItem;
            e.custoTotal      += totalReal;
          } else {
            mapaInsumos.set(item.codigo, {
              descricao:       item.descricao ?? '',
              unidade:         item.unidade ?? '',
              quantidadeTotal: qtdItem,
              custoTotal:      totalReal,
              precoUnitario:   Number(item.precoUnitario ?? 0),
            });
          }
        }
      } else {
        // ─ MvMO: split proporcional por custos analíticos ─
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
          else                             entry.mat += totalReal;
        }

        // ─ Curva ABC: distribuir valorMatReal entre insumos de material ─
        const insumosMat = insumos.filter(ins => !isMaoDeObra(ins.itemDescricao));
        if (insumosMat.length > 0) {
          const custoMatAnalitico  = insumosMat.reduce((s, ins) => s + ins.quantidade * ins.precoUnitario, 0);
          const propMat            = custoTotalAnalitico > 0 ? custoMatAnalitico / custoTotalAnalitico : 1;
          const valorMatReal       = totalReal * propMat;

          const pesoTotal = custoMatAnalitico > 0
            ? custoMatAnalitico
            : insumosMat.reduce((s, ins) => s + ins.quantidade, 0);

          for (const ins of insumosMat) {
            const pesoIns  = custoMatAnalitico > 0
              ? ins.quantidade * ins.precoUnitario
              : ins.quantidade;
            const custoIns = pesoTotal > 0 ? valorMatReal * (pesoIns / pesoTotal) : 0;
            const e = mapaInsumos.get(ins.itemCodigo);
            if (e) {
              e.quantidadeTotal += ins.quantidade;
              e.custoTotal      += custoIns;
            } else {
              mapaInsumos.set(ins.itemCodigo, {
                descricao:       ins.itemDescricao,
                unidade:         ins.unidade,
                quantidadeTotal: ins.quantidade,
                custoTotal:      custoIns,
                precoUnitario:   ins.precoUnitario,
              });
            }
          }
        }
      }
    }

    // ── Montar materialVsMaoDeObra ──────────────────────────────────────────
    const materialVsMaoDeObra = capitulos.map(cap => {
      const e = mapaCapitulo.get(cap.id);
      return {
        nome:                 cap.descricao,
        totalMaterial:        Math.round((e?.mat ?? 0) * 100) / 100,
        totalMaoDeObra:       Math.round((e?.mdo ?? 0) * 100) / 100,
        totalNaoClassificado: Math.round((e?.nao ?? 0) * 100) / 100,
      };
    });

    // ── Montar curvaMateriais (mesma classificação ABC de CurvaAbcMateriaisView) ─
    const sorted = Array.from(mapaInsumos.entries())
      .map(([codigo, v]) => ({ codigo, ...v }))
      .sort((a, b) => b.custoTotal - a.custoTotal);

    const totalMat = sorted.reduce((s, m) => s + m.custoTotal, 0);
    let acum = 0;

    const itensCurva = sorted.map(m => {
      const percentual  = totalMat > 0 ? (m.custoTotal / totalMat) * 100 : 0;
      const acumAntes   = acum;
      acum             += percentual;
      const classe      = acumAntes < 80 ? 'A' : acumAntes < 95 ? 'B' : 'C';
      return {
        codigo:              m.codigo,
        descricao:           m.descricao,
        unidade:             m.unidade,
        precoUnitario:       Math.round((m.precoUnitario ?? 0) * 100) / 100,
        valorTotal:          Math.round(m.custoTotal   * 100) / 100,
        percentual:          Math.round(percentual     * 100) / 100,
        percentualAcumulado: Math.round(acum           * 100) / 100,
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
          quantidade:      itensCurva.filter(i => i.classe === 'A').length,
        },
        classeB: {
          percentualCusto: totalMat > 0 ? Math.round(somarValor('B') / totalMat * 10000) / 100 : 0,
          quantidade:      itensCurva.filter(i => i.classe === 'B').length,
        },
        classeC: {
          percentualCusto: totalMat > 0 ? Math.round(somarValor('C') / totalMat * 10000) / 100 : 0,
          quantidade:      itensCurva.filter(i => i.classe === 'C').length,
        },
      },
    };

    // ── 7. Composições Abertas ──────────────────────────────────────────────
    // Itens nível 3 por capítulo. A hierarquia analítica é resolvida no
    // frontend (Dashboard.tsx via resolverHierarquia + sinapiApi.detalheComposicao),
    // idêntico ao ComposicoesAbertasView em Relatorios.tsx.
    const composicoesAbertas = capitulos.map(cap => {
      const gruposDoCapitulo = new Set(
        grupos.filter(g => g.parentId === cap.id).map(g => g.id)
      );
      const itens = itensN3
        .filter(i => gruposDoCapitulo.has(i.parentId))
        .map(item => ({
          id:            item.id,
          codigo:        item.codigo,
          descricao:     item.descricao,
          unidade:       item.unidade,
          quantidade:    Number(item.quantidade    ?? 0),
          precoUnitario: Number(item.precoUnitario ?? 0),
          total:         Number(item.total         ?? 0),
        }));
      return { id: cap.id, codigo: cap.codigo, descricao: cap.descricao, itens };
    });

    // ── Resposta final ──────────────────────────────────────────────────────
    res.json({
      orcamento,
      financeiro,
      materialVsMaoDeObra,
      curvaMateriais,
      composicoesAbertas,
    });
  } catch (err) {
    console.error('[dashboard GET /:orcamentoId]', err);
    res.status(500).json({ error: 'Erro ao gerar dados do dashboard' });
  }
});

module.exports = router;
