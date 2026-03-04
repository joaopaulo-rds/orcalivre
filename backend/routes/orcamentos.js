// src/routes/orcamentos.js
// ============================================================
// ROTAS DE ORÇAMENTO — Tabela Hierárquica
//
// Estrutura de 3 níveis (replica lógica do ORÇ. BS):
//   Nível 1 — Capítulo  (ex: "01 - FUNDAÇÃO")
//   Nível 2 — Grupo     (ex: "01.01 - Serviços Preliminares")
//   Nível 3 — Item      (ex: "01.01.001 - Escavação manual m³")
// ============================================================

const express  = require('express');
const { body, param, validationResult } = require('express-validator');
const prisma   = require('../lib/prisma');

const router = express.Router();

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─────────────────────────────────────────────────────────
// UTILITÁRIOS DE HIERARQUIA
// ─────────────────────────────────────────────────────────

/**
 * Monta a árvore hierárquica a partir de uma lista plana.
 * Retorna: [ capítulo { filhos: [ grupo { filhos: [ itens ] } ] } ]
 */
function montarArvore(itens) {
  const mapaId = {};
  itens.forEach(item => { mapaId[item.id] = { ...item, filhos: [] }; });

  const raiz = [];
  itens.forEach(item => {
    const no = mapaId[item.id];
    if (!item.parentId) {
      raiz.push(no);
    } else if (mapaId[item.parentId]) {
      mapaId[item.parentId].filhos.push(no);
    }
  });

  const ordenar = (nos) => {
    nos.sort((a, b) => a.ordem - b.ordem);
    nos.forEach(no => ordenar(no.filhos));
  };
  ordenar(raiz);
  return raiz;
}

/**
 * Recalcula totalSemBdi e totalComBdi do orçamento
 * somando todos os itens nível 3.
 */
async function recalcularTotais(orcamentoId) {
  const agg = await prisma.orcamentoItem.aggregate({
    where: { orcamentoId, nivel: 3 },
    _sum:  { total: true },
  });

  const totalSemBdi = Number(agg._sum.total ?? 0);
  const orc = await prisma.orcamento.findUnique({
    where: { id: orcamentoId },
    select: { bdiPercentual: true },
  });

  const bdi = Number(orc?.bdiPercentual ?? 0);
  const totalComBdi = totalSemBdi * (1 + bdi / 100);

  await prisma.orcamento.update({
    where: { id: orcamentoId },
    data:  {
      totalSemBdi,
      totalComBdi: Math.round(totalComBdi * 100) / 100,
    },
  });

  return { totalSemBdi, totalComBdi };
}

/**
 * Renumera automaticamente todos os códigos:
 * "01", "01.01", "01.01.001"
 */
async function renumerarCodigos(orcamentoId) {
  const todos  = await prisma.orcamentoItem.findMany({
    where:   { orcamentoId },
    orderBy: { ordem: 'asc' },
  });
  const arvore  = montarArvore(todos);
  const updates = [];
  let iCap = 0;

  for (const cap of arvore) {
    iCap++;
    const codCap = String(iCap).padStart(2, '0');
    updates.push({ id: cap.id, codigo: codCap });
    let iGrp = 0;

    for (const grp of cap.filhos) {
      iGrp++;
      const codGrp = `${codCap}.${String(iGrp).padStart(2, '0')}`;
      updates.push({ id: grp.id, codigo: codGrp });
      let iItem = 0;

      for (const item of grp.filhos) {
        iItem++;
        updates.push({ id: item.id, codigo: `${codGrp}.${String(iItem).padStart(3, '0')}` });
      }
    }
  }

  await prisma.$transaction(
    updates.map(u => prisma.orcamentoItem.update({ where: { id: u.id }, data: { codigo: u.codigo } }))
  );
}

/**
 * Exclui um item e todos os seus descendentes recursivamente.
 */
async function excluirRecursivo(itemId) {
  const filhos = await prisma.orcamentoItem.findMany({ where: { parentId: itemId }, select: { id: true } });
  for (const filho of filhos) await excluirRecursivo(filho.id);
  await prisma.orcamentoItem.delete({ where: { id: itemId } });
}

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos — Lista todos
// ─────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, clienteId } = req.query;
    const data = await prisma.orcamento.findMany({
      where: {
        ...(status    && { status }),
        ...(clienteId && { clienteId }),
      },
      include: {
        cliente: { select: { id: true, nome: true } },
        _count:  { select: { itens: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data });
  } catch { res.status(500).json({ error: 'Erro ao listar orçamentos' }); }
});

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos/:id — Detalhe + árvore completa
// ─────────────────────────────────────────────────────────
router.get('/:id', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const [orcamento, itens] = await Promise.all([
      prisma.orcamento.findUnique({
        where:   { id: req.params.id },
        include: { cliente: true },
      }),
      prisma.orcamentoItem.findMany({
        where:   { orcamentoId: req.params.id },
        include: { insumo: { select: { codigo: true, descricao: true, unidade: true } } },
        orderBy: { ordem: 'asc' },
      }),
    ]);

    if (!orcamento) return res.status(404).json({ error: 'Orçamento não encontrado' });
    res.json({ ...orcamento, arvore: montarArvore(itens), itens });
  } catch { res.status(500).json({ error: 'Erro ao buscar orçamento' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos — Criar cabeçalho
// ─────────────────────────────────────────────────────────
router.post('/', [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('tipoObra').optional().isIn(['GALPAO','CASA','REFORMA','EDIFICIO','NAO_DEFINIDO']),
  body('bdiPercentual').optional().isFloat({ min: 0, max: 100 }),
], validate, async (req, res) => {
  try {
    const { clienteId, nome, tipoObra, estado, desonerado, bdiPercentual, observacoes } = req.body;
    const orc = await prisma.orcamento.create({
      data: {
        clienteId: clienteId || null, nome,
        tipoObra:  tipoObra || 'NAO_DEFINIDO',
        estado:    estado || null,
        desonerado: desonerado ?? true,
        bdiPercentual: bdiPercentual || null,
        observacoes: observacoes || null,
        status: 'RASCUNHO',
      },
      include: { cliente: { select: { id: true, nome: true } } },
    });
    res.status(201).json(orc);
  } catch { res.status(500).json({ error: 'Erro ao criar orçamento' }); }
});

// ─────────────────────────────────────────────────────────
// PUT /api/orcamentos/:id — Atualizar cabeçalho
// ─────────────────────────────────────────────────────────
router.put('/:id', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const { nome, clienteId, tipoObra, estado, desonerado, bdiPercentual, status, observacoes } = req.body;
    const orc = await prisma.orcamento.update({
      where: { id: req.params.id },
      data: {
        ...(nome          !== undefined && { nome }),
        ...(clienteId     !== undefined && { clienteId }),
        ...(tipoObra      !== undefined && { tipoObra }),
        ...(estado        !== undefined && { estado }),
        ...(desonerado    !== undefined && { desonerado }),
        ...(bdiPercentual !== undefined && { bdiPercentual }),
        ...(status        !== undefined && { status }),
        ...(observacoes   !== undefined && { observacoes }),
      },
      include: { cliente: { select: { id: true, nome: true } } },
    });
    if (bdiPercentual !== undefined) await recalcularTotais(req.params.id);
    res.json(orc);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Não encontrado' });
    res.status(500).json({ error: 'Erro ao atualizar orçamento' });
  }
});

// ─────────────────────────────────────────────────────────
// DELETE /api/orcamentos/:id
// ─────────────────────────────────────────────────────────
router.delete('/:id', [param('id').isUUID()], validate, async (req, res) => {
  try {
    await prisma.orcamento.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Não encontrado' });
    res.status(500).json({ error: 'Erro ao excluir' });
  }
});

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos/:id/arvore — Árvore hierárquica leve
// ─────────────────────────────────────────────────────────
router.get('/:id/arvore', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const itens = await prisma.orcamentoItem.findMany({
      where:   { orcamentoId: req.params.id },
      select: {
        id: true, parentId: true, nivel: true, ordem: true,
        codigo: true, descricao: true, unidade: true,
        quantidade: true, precoUnitario: true, total: true,
        insumo: { select: { codigo: true, fonte: true } },
      },
      orderBy: { ordem: 'asc' },
    });
    res.json({ arvore: montarArvore(itens), total: itens.length });
  } catch { res.status(500).json({ error: 'Erro ao buscar árvore' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/itens — Adicionar item
// ─────────────────────────────────────────────────────────
router.post('/:id/itens', [
  param('id').isUUID(),
  body('nivel').isInt({ min: 1, max: 3 }),
  body('descricao').notEmpty(),
], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    const { nivel, parentId, descricao, unidade, quantidade, precoUnitario, codigo, insumoId } = req.body;

    // Validar parentId
    if (parentId) {
      const parent = await prisma.orcamentoItem.findFirst({ where: { id: parentId, orcamentoId } });
      if (!parent) return res.status(400).json({ error: 'Pai inválido' });
    }

    // Próxima posição de ordem
    const agg = await prisma.orcamentoItem.aggregate({
      where: { orcamentoId, parentId: parentId || null },
      _max:  { ordem: true },
    });
    const ordem = (agg._max.ordem ?? -1) + 1;

    const qtd  = quantidade    ? Number(quantidade)    : null;
    const pUnit = precoUnitario ? Number(precoUnitario) : null;

    const item = await prisma.orcamentoItem.create({
      data: {
        orcamentoId,
        parentId:     parentId || null,
        nivel:        Number(nivel),
        ordem, codigo, descricao, unidade,
        quantidade:    qtd,
        precoUnitario: pUnit,
        total:         qtd && pUnit ? qtd * pUnit : null,
        insumoId:      insumoId || null,
      },
      include: { insumo: { select: { codigo: true, descricao: true } } },
    });

    if (Number(nivel) === 3) await recalcularTotais(orcamentoId);
    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao adicionar item' });
  }
});

// ─────────────────────────────────────────────────────────
// PUT /api/orcamentos/:id/itens/:itemId — Editar item
// ─────────────────────────────────────────────────────────
router.put('/:id/itens/:itemId', [
  param('id').isUUID(), param('itemId').isUUID(),
], validate, async (req, res) => {
  try {
    const { descricao, unidade, quantidade, precoUnitario, codigo, insumoId } = req.body;
    const atual = await prisma.orcamentoItem.findUnique({ where: { id: req.params.itemId } });
    if (!atual) return res.status(404).json({ error: 'Item não encontrado' });

    const qtd  = quantidade    !== undefined ? Number(quantidade)    : Number(atual.quantidade   ?? 0);
    const pUnit = precoUnitario !== undefined ? Number(precoUnitario) : Number(atual.precoUnitario ?? 0);

    const item = await prisma.orcamentoItem.update({
      where: { id: req.params.itemId },
      data: {
        ...(descricao     !== undefined && { descricao }),
        ...(unidade       !== undefined && { unidade }),
        ...(quantidade    !== undefined && { quantidade: Number(quantidade) }),
        ...(precoUnitario !== undefined && { precoUnitario: Number(precoUnitario) }),
        ...(codigo        !== undefined && { codigo }),
        ...(insumoId      !== undefined && { insumoId }),
        total: qtd && pUnit ? qtd * pUnit : null,
      },
    });

    if (atual.nivel === 3) await recalcularTotais(req.params.id);
    res.json(item);
  } catch { res.status(500).json({ error: 'Erro ao editar item' }); }
});

// ─────────────────────────────────────────────────────────
// DELETE /api/orcamentos/:id/itens/:itemId
// ─────────────────────────────────────────────────────────
router.delete('/:id/itens/:itemId', [
  param('id').isUUID(), param('itemId').isUUID(),
], validate, async (req, res) => {
  try {
    const item = await prisma.orcamentoItem.findUnique({ where: { id: req.params.itemId } });
    if (!item) return res.status(404).json({ error: 'Item não encontrado' });
    await excluirRecursivo(req.params.itemId);
    await recalcularTotais(req.params.id);
    res.status(204).send();
  } catch { res.status(500).json({ error: 'Erro ao excluir item' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/itens/reordenar
// Body: { itens: [ { id, ordem } ] }
// ─────────────────────────────────────────────────────────
router.post('/:id/itens/reordenar', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const { itens } = req.body;
    if (!Array.isArray(itens)) return res.status(400).json({ error: 'itens deve ser array' });

    await prisma.$transaction(
      itens.map(({ id, ordem }) =>
        prisma.orcamentoItem.update({ where: { id }, data: { ordem: Number(ordem) } })
      )
    );
    res.json({ ok: true, atualizados: itens.length });
  } catch { res.status(500).json({ error: 'Erro ao reordenar' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/renumerar
// Renumera automaticamente: "01", "01.01", "01.01.001"
// ─────────────────────────────────────────────────────────
router.post('/:id/renumerar', [param('id').isUUID()], validate, async (req, res) => {
  try {
    await renumerarCodigos(req.params.id);
    res.json({ ok: true, msg: 'Códigos renumerados' });
  } catch { res.status(500).json({ error: 'Erro ao renumerar' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/itens/:itemId/vincular-insumo
// Vincula insumo SINAPI → comportamento por nível:
//   Nível 3: atualiza o próprio item com preço/insumo
//   Nível 2: cria novo item filho nível 3 dentro do grupo
//   Nível 1: reutiliza/cria grupo nível 2, depois cria item nível 3
// ─────────────────────────────────────────────────────────
router.post('/:id/itens/:itemId/vincular-insumo', [
  param('id').isUUID(), param('itemId').isUUID(),
  body('insumoId').isUUID(),
], validate, async (req, res) => {
  try {
    const { insumoId, desonerado = true } = req.body;
    const orcamentoId = req.params.id;

    const insumo = await prisma.insumo.findUnique({ where: { id: insumoId } });
    if (!insumo) return res.status(404).json({ error: 'Insumo não encontrado' });

    const preco = desonerado
      ? Number(insumo.precoDesonerado ?? insumo.precoNaoDesonerado ?? 0)
      : Number(insumo.precoNaoDesonerado ?? 0);

    const itemAlvo = await prisma.orcamentoItem.findUnique({ where: { id: req.params.itemId } });
    if (!itemAlvo) return res.status(404).json({ error: 'Item não encontrado' });

    // ── Nível 3: atualizar o próprio item (comportamento original) ──
    if (itemAlvo.nivel === 3) {
      const total = itemAlvo.quantidade ? Number(itemAlvo.quantidade) * preco : null;
      const atualizado = await prisma.orcamentoItem.update({
        where: { id: req.params.itemId },
        data:  { insumoId, unidade: insumo.unidade ?? undefined, precoUnitario: preco, total },
        include: { insumo: { select: { codigo: true, fonte: true } } },
      });
      await recalcularTotais(orcamentoId);
      return res.json(atualizado);
    }

    // ── Nível 1 ou 2: criar novo item filho nível 3 ─────────────────
    let parentId;

    if (itemAlvo.nivel === 1) {
      // Reutilizar primeiro grupo (nível 2) existente ou criar um novo
      const grupoExistente = await prisma.orcamentoItem.findFirst({
        where:   { parentId: itemAlvo.id, nivel: 2, orcamentoId },
        orderBy: { ordem: 'asc' },
      });

      if (grupoExistente) {
        parentId = grupoExistente.id;
      } else {
        const aggGrp = await prisma.orcamentoItem.aggregate({
          where: { orcamentoId, parentId: itemAlvo.id },
          _max:  { ordem: true },
        });
        const novoGrupo = await prisma.orcamentoItem.create({
          data: {
            orcamentoId,
            parentId: itemAlvo.id,
            nivel:    2,
            ordem:    (aggGrp._max.ordem ?? -1) + 1,
            descricao: 'Grupo de serviços',
            codigo:   null,
          },
        });
        parentId = novoGrupo.id;
      }
    } else {
      // Nível 2 (grupo): usar como pai direto
      parentId = itemAlvo.id;
    }

    // Calcular próxima ordem dentro do pai
    const aggItem = await prisma.orcamentoItem.aggregate({
      where: { orcamentoId, parentId },
      _max:  { ordem: true },
    });

    const novoItem = await prisma.orcamentoItem.create({
      data: {
        orcamentoId,
        parentId,
        nivel:         3,
        ordem:         (aggItem._max.ordem ?? -1) + 1,
        descricao:     insumo.descricao,
        unidade:       insumo.unidade ?? null,
        quantidade:    1,
        precoUnitario: preco,
        total:         preco,   // quantidade 1 × preço
        insumoId,
      },
      include: { insumo: { select: { codigo: true, fonte: true } } },
    });

    await recalcularTotais(orcamentoId);
    res.status(201).json(novoItem);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao vincular insumo' });
  }
});

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos/:id/resumo
// Totais por capítulo para o Dashboard / Curva S
// ─────────────────────────────────────────────────────────
router.get('/:id/resumo', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orc = await prisma.orcamento.findUnique({
      where:  { id: req.params.id },
      select: { totalSemBdi: true, totalComBdi: true, bdiPercentual: true },
    });
    if (!orc) return res.status(404).json({ error: 'Não encontrado' });

    const capitulos = await prisma.orcamentoItem.findMany({
      where:   { orcamentoId: req.params.id, nivel: 1 },
      include: { filhos: { include: { filhos: { select: { total: true } } } } },
      orderBy: { ordem: 'asc' },
    });

    const totalGeral = Number(orc.totalSemBdi ?? 0);

    const resumoCapitulos = capitulos.map(cap => {
      const totalCap = cap.filhos
        .flatMap(g => g.filhos)
        .reduce((acc, i) => acc + Number(i.total ?? 0), 0);

      return {
        id:        cap.id,
        codigo:    cap.codigo,
        descricao: cap.descricao,
        total:     Math.round(totalCap * 100) / 100,
        percentual: totalGeral > 0 ? Math.round((totalCap / totalGeral) * 10000) / 100 : 0,
      };
    });

    res.json({
      totais: {
        semBdi:   totalGeral,
        bdi:      Number(orc.bdiPercentual ?? 0),
        comBdi:   Number(orc.totalComBdi ?? 0),
        valorBdi: Number(orc.totalComBdi ?? 0) - totalGeral,
      },
      capitulos: resumoCapitulos,
    });
  } catch { res.status(500).json({ error: 'Erro ao gerar resumo' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/itens/lote
// Adiciona N itens de uma vez (com suporte a tempId para hierarquia)
// Body: { itens: [ { tempId, parentTempId, nivel, descricao, ... } ] }
// ─────────────────────────────────────────────────────────
router.post('/:id/itens/lote', [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    const { itens } = req.body;
    if (!Array.isArray(itens) || !itens.length) {
      return res.status(400).json({ error: 'itens deve ser array não vazio' });
    }

    const criados  = [];
    const mapaTemp = {}; // tempId → id real

    for (const [idx, it] of itens.entries()) {
      const parentIdReal = it.parentTempId ? mapaTemp[it.parentTempId] : (it.parentId || null);
      const qtd  = it.quantidade    ? Number(it.quantidade)    : null;
      const pUnit = it.precoUnitario ? Number(it.precoUnitario) : null;

      const criado = await prisma.orcamentoItem.create({
        data: {
          orcamentoId, parentId: parentIdReal,
          nivel: Number(it.nivel), ordem: idx,
          codigo: it.codigo || null, descricao: it.descricao,
          unidade: it.unidade || null,
          quantidade: qtd, precoUnitario: pUnit,
          total: qtd && pUnit ? qtd * pUnit : null,
        },
      });

      if (it.tempId) mapaTemp[it.tempId] = criado.id;
      criados.push(criado);
    }

    await recalcularTotais(orcamentoId);
    res.status(201).json({ criados: criados.length, itens: criados });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao adicionar itens em lote' });
  }
});

module.exports = router;
