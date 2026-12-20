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
const {
  isMaoDeObra,
  carregarArvoreSinapiEmLote,
  explodirInsumosFolha,
  construirHierarquiaAnalitica,
} = require('../lib/sinapiResolver');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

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
    const uf         = orc.estado ?? 'SP';
    const desonerado = orc.desonerado ?? false;

    // Pré-carrega toda a árvore SINAPI dos itens nível 3 em lote (zero N+1)
    const codigosRaiz = itensN3.map(i => i.codigo).filter(Boolean);
    const sinapiCache = await carregarArvoreSinapiEmLote(codigosRaiz, {
      uf,
      desonerado,
      incluirPrecos: true,
    });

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
      const insumos = explodirInsumosFolha(item.codigo, qtdItem, sinapiCache);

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
    // Já inclui hierarquia analítica resolvida em lote no backend (elimina N+1 no Dashboard.tsx).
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
            id:            item.id,
            codigo:        item.codigo,
            descricao:     item.descricao,
            unidade:       item.unidade,
            quantidade:    qtd,
            precoUnitario: Number(item.precoUnitario ?? 0),
            total:         Number(item.total         ?? 0),
            hierarquia,
          };
        });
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
