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
const crypto   = require('crypto');
const multer   = require('multer');
const { body, param, validationResult } = require('express-validator');
const prisma   = require('../lib/prisma');
const { TIPOS_OBRA, STATUS_ORCAMENTO, getBatchSize } = require('../lib/config');
const { correspondePalavras, chunkArray } = require('../lib/busca');
const { normalizarBaseOrigem, resolverBaseOrigemItem } = require('../lib/baseOrigem');
const { obterPrecoGoinfra } = require('../lib/goinfraResolver');
const {
  gerarNomeArquivoOrcamento,
  montarArquivoOrcamento,
  validarArquivoOrcamento,
  MAX_ARQUIVO_BYTES,
} = require('../lib/orcamentoArquivo');
const { autenticar } = require('./auth');

const router = express.Router();

const uploadOrcaLivre = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ARQUIVO_BYTES },
});

// ─── 20 Capítulos PCI da Caixa ────────────────────────────
const CAPITULOS_PCI = [
  'BARRACÃO+LIG. PROVISÓRIA(ÁGUA/LUZ)+PROJETO/APROVS.',
  'INFRAESTRUTURA (ESTACAS, BROCAS, BALDRAME, SAPATAS)',
  'SUPRAESTRUTURA (VIGAS, PILARES, CINTAS, ESCADAS)',
  'PAREDES E PAINÉIS',
  'ESQUADRIAS',
  'VIDROS E PLÁSTICOS',
  'COBERTURAS (ESTRUTURA E TELHAS)',
  'IMPERMEABILIZAÇÕES',
  'REVESTIMENTOS INTERNOS',
  'FORROS',
  'REVESTIMENTOS EXTERNOS',
  'PINTURAS',
  'PISOS',
  'ACABAMENTOS (SOLEIRAS, RODAPÉS, PEITORIL ETC)',
  'INSTALAÇÕES ELÉTRICAS E TELEFÔNICAS',
  'INSTALAÇÕES HIDRÁULICAS',
  'INSTALAÇÕES: ESGOTO E ÁGUAS PLUVIAIS',
  'LOUÇAS E METAIS',
  'COMPLEMENTOS (LIMPEZA FINAL E CALAFETE)',
  'OUTROS',
];

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

// ─────────────────────────────────────────────────────────
// UTILITÁRIO — NUMERAÇÃO AUTOMÁTICA DE ORÇAMENTOS
// Formato: YYYY-XXXX (ex: 2026-0001)
// Sequencial reinicia em 0001 a cada ano novo.
// ─────────────────────────────────────────────────────────

async function gerarNumeroOrcamento(ano) {
  const contador = await prisma.contadorOrcamento.upsert({
    where:  { ano },
    update: { ultimoSequencial: { increment: 1 } },
    create: { ano, ultimoSequencial: 1 },
  });
  const sequencial = String(contador.ultimoSequencial).padStart(4, '0');
  return `${ano}-${sequencial}`;
}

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
  const totalComBdi = Math.round(totalSemBdi * (1 + bdi / 100) * 100) / 100;

  await prisma.orcamento.update({
    where: { id: orcamentoId },
    data:  {
      totalSemBdi,
      totalComBdi,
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
async function excluirRecursivo(itemId, orcamentoId) {
  const filhos = await prisma.orcamentoItem.findMany({ where: { parentId: itemId, orcamentoId }, select: { id: true } });
  for (const filho of filhos) await excluirRecursivo(filho.id, orcamentoId);
  await prisma.orcamentoItem.delete({ where: { id: itemId } });
}

/**
 * Verifica que o orçamento existe e pertence à empresa autenticada.
 * Retorna o orçamento ou null.
 */
async function verificarOrcamento(orcamentoId, empresaId) {
  return prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
}

// ─────────────────────────────────────────────────────────
// UTILITÁRIOS DE VALIDAÇÃO / SANITIZAÇÃO
// ─────────────────────────────────────────────────────────

function sanitizarTextoOpcional(valor, maxLen = 4000) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const limpo = String(valor).trim();
  if (!limpo) return null;
  return limpo.slice(0, maxLen);
}

function validarBdiDetalhesJson(valor) {
  if (valor === undefined) return { ok: true, value: undefined };
  if (valor === null || valor === '') return { ok: true, value: null };
  if (typeof valor !== 'string') {
    return { ok: false, error: 'bdiDetalhesJson deve ser uma string JSON ou null' };
  }
  if (Buffer.byteLength(valor, 'utf8') > 5120) {
    return { ok: false, error: 'bdiDetalhesJson excede o limite de 5 KB' };
  }
  try {
    const parsed = JSON.parse(valor);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'bdiDetalhesJson deve conter um objeto JSON válido' };
    }
    return { ok: true, value: valor };
  } catch {
    return { ok: false, error: 'bdiDetalhesJson contém JSON inválido' };
  }
}

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos — Lista todos + contadores por status
// ─────────────────────────────────────────────────────────
router.get('/', autenticar, async (req, res) => {
  try {
    const { status, clienteId, busca } = req.query;
    const empresaId = req.empresa.empresaId;

    const statusFiltro = status !== undefined ? String(status).trim().toUpperCase() : '';
    if (statusFiltro && !STATUS_ORCAMENTO.includes(statusFiltro)) {
      return res.status(400).json({ error: 'Status inválido' });
    }

    // Busca multi-palavra case-insensitive e sem acentos (compatível SQLite + PostgreSQL)
    const todosEmpresa = await prisma.orcamento.findMany({
      where: {
        empresaId,
        ...(clienteId && { clienteId }),
      },
      include: {
        cliente: { select: { id: true, nome: true } },
        _count:  { select: { itens: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const filtradosBusca = busca && String(busca).trim()
      ? todosEmpresa.filter(o => correspondePalavras([o.nome, o.numeroOrcamento, o.cliente?.nome], busca))
      : todosEmpresa;

    const contadoresStatus = {
      TODOS: filtradosBusca.length,
      RASCUNHO: 0,
      ENVIADO: 0,
      APROVADO: 0,
      EM_OBRA: 0,
      RECUSADO: 0,
    };
    for (const o of filtradosBusca) {
      if (Object.prototype.hasOwnProperty.call(contadoresStatus, o.status)) {
        contadoresStatus[o.status] += 1;
      }
    }

    const data = statusFiltro
      ? filtradosBusca.filter(o => o.status === statusFiltro)
      : filtradosBusca;

    // Contar apenas itens nível 3 (composições reais) para cada orçamento
    const orcamentoIds = data.map(o => o.id);
    const mapaContagem = {};
    if (orcamentoIds.length > 0) {
      for (const loteIds of chunkArray(orcamentoIds, 200)) {
        const contagemNivel3 = await prisma.orcamentoItem.groupBy({
          by: ['orcamentoId'],
          where: {
            orcamentoId: { in: loteIds },
            nivel: 3,
          },
          _count: { id: true },
        });
        for (const c of contagemNivel3) {
          mapaContagem[c.orcamentoId] = c._count.id;
        }
      }
    }

    // Substituir _count.itens pelo total de nível 3
    const dataCorrigida = data.map(o => ({
      ...o,
      _count: { itens: mapaContagem[o.id] ?? 0 },
    }));

    res.json({ data: dataCorrigida, contadoresStatus });
  } catch { res.status(500).json({ error: 'Erro ao listar orçamentos' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/importar-arquivo
// Importa orçamento editável (.orcalivre) em transação atômica.
// Aceita multipart/form-data (campo "arquivo") ou application/json.
// Deve permanecer ANTES das rotas /:id.
// ─────────────────────────────────────────────────────────
router.post('/importar-arquivo', autenticar, (req, res, next) => {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('multipart/form-data')) {
    return uploadOrcaLivre.single('arquivo')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'O arquivo excede o limite máximo de 10 MB.' });
        }
        return res.status(400).json({ error: err.message || 'Erro ao receber arquivo .orcalivre' });
      }
      return next();
    });
  }
  return next();
}, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    let arquivoRaw = null;
    let modoClienteRaw;
    let clienteIdRaw;
    let nomeOrcamentoRaw;

    if (req.file) {
      try {
        arquivoRaw = JSON.parse(req.file.buffer.toString('utf8'));
      } catch {
        return res.status(400).json({ error: 'O arquivo enviado não contém um JSON válido (.orcalivre).' });
      }
      modoClienteRaw = req.body?.modoCliente;
      clienteIdRaw = req.body?.clienteId;
      nomeOrcamentoRaw = req.body?.nomeOrcamento;
    } else if (req.body && typeof req.body === 'object') {
      if (req.body.arquivo !== undefined) {
        arquivoRaw = typeof req.body.arquivo === 'string'
          ? (() => {
              try { return JSON.parse(req.body.arquivo); } catch { return Symbol('json_invalido'); }
            })()
          : req.body.arquivo;
        if (typeof arquivoRaw === 'symbol') {
          return res.status(400).json({ error: 'O campo "arquivo" não contém um JSON válido.' });
        }
        modoClienteRaw = req.body.modoCliente;
        clienteIdRaw = req.body.clienteId;
        nomeOrcamentoRaw = req.body.nomeOrcamento;
      } else if (req.body.formato === 'orcalivre-orcamento') {
        arquivoRaw = req.body;
        modoClienteRaw = req.body.opcoes?.modoCliente;
        clienteIdRaw = req.body.opcoes?.clienteId;
        nomeOrcamentoRaw = req.body.opcoes?.nomeOrcamento;
      } else {
        arquivoRaw = req.body;
      }
    }

    if (!arquivoRaw) {
      return res.status(400).json({ error: 'Arquivo .orcalivre não informado.' });
    }

    const validacao = validarArquivoOrcamento(arquivoRaw);
    if (!validacao.ok) {
      return res.status(400).json({ error: validacao.error });
    }
    const { dados } = validacao;

    if (nomeOrcamentoRaw !== undefined && nomeOrcamentoRaw !== null && String(nomeOrcamentoRaw).trim() !== '') {
      dados.orcamento.nome = String(nomeOrcamentoRaw).trim().slice(0, 300);
    }

    const modoDefault = dados.cliente ? 'criar' : 'nenhum';
    const modoCliente = modoClienteRaw ? String(modoClienteRaw).trim().toLowerCase() : modoDefault;
    if (!['criar', 'vincular', 'nenhum'].includes(modoCliente)) {
      return res.status(400).json({ error: 'Opção "modoCliente" inválida. Use "criar", "vincular" ou "nenhum".' });
    }

    const clienteIdVinculo = clienteIdRaw ? String(clienteIdRaw).trim() : '';
    if (modoCliente === 'vincular') {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clienteIdVinculo)) {
        return res.status(400).json({ error: 'Selecione um cliente válido para vincular.' });
      }
      const clienteExiste = await prisma.cliente.findFirst({
        where: { id: clienteIdVinculo, empresaId },
        select: { id: true },
      });
      if (!clienteExiste) {
        return res.status(403).json({ error: 'Cliente não encontrado ou acesso negado.' });
      }
    }

    const anoAtual = new Date().getFullYear();
    const batchSize = getBatchSize();

    const resultado = await prisma.$transaction(async (tx) => {
      // 1. Cliente
      let clienteIdFinal = null;
      let clienteCriado = false;
      if (modoCliente === 'vincular') {
        clienteIdFinal = clienteIdVinculo;
      } else if (modoCliente === 'criar' && dados.cliente) {
        const novoCliente = await tx.cliente.create({
          data: {
            empresaId,
            nome: dados.cliente.nome,
            cnpjCpf: dados.cliente.cnpjCpf,
            email: dados.cliente.email,
            telefone: dados.cliente.telefone,
            celular: dados.cliente.celular,
            endereco: dados.cliente.endereco,
            tipoObra: dados.cliente.tipoObra,
          },
          select: { id: true },
        });
        clienteIdFinal = novoCliente.id;
        clienteCriado = true;
      }

      // 2. Número sequencial (AAAA-NNNN)
      const contadorOrc = await tx.contadorOrcamento.upsert({
        where: { ano: anoAtual },
        update: { ultimoSequencial: { increment: 1 } },
        create: { ano: anoAtual, ultimoSequencial: 1 },
      });
      const numeroOrcamento = `${anoAtual}-${String(contadorOrc.ultimoSequencial).padStart(4, '0')}`;

      // 3. Snapshot da Base Própria — sempre gera novos códigos BP-XXXX sem sobrescrever existentes
      const mapaCodigosBP = new Map();
      for (const comp of dados.basePropria) {
        const contadorBP = await tx.contadorBasePropria.upsert({
          where: { empresaId },
          update: { contador: { increment: 1 } },
          create: { empresaId, contador: 1 },
        });
        const codigoNovo = `BP-${String(contadorBP.contador).padStart(4, '0')}`;

        await tx.basePropiaComposicao.create({
          data: {
            empresaId,
            codigo: codigoNovo,
            descricao: comp.descricao,
            unidade: comp.unidade,
            precoUnitario: comp.precoUnitario,
            observacoes: comp.observacoes,
            ...(comp.insumos.length > 0 && {
              insumos: {
                create: comp.insumos.map((ins) => ({
                  codigo: ins.codigo,
                  tipo: ins.tipo,
                  descricao: ins.descricao,
                  unidade: ins.unidade,
                  coeficiente: ins.coeficiente,
                  precoUnitario: ins.precoUnitario,
                })),
              },
            }),
          },
        });

        mapaCodigosBP.set(comp.codigoOriginal, codigoNovo);
      }

      // 4. Criar orçamento
      const novoOrc = await tx.orcamento.create({
        data: {
          empresaId,
          clienteId: clienteIdFinal,
          numeroOrcamento,
          status: 'RASCUNHO',
          nome: dados.orcamento.nome,
          tipoObra: dados.orcamento.tipoObra,
          estado: dados.orcamento.estado,
          desonerado: dados.orcamento.desonerado,
          bdiPercentual: dados.orcamento.bdiPercentual,
          bdiDetalhesJson: dados.orcamento.bdiDetalhesJson,
          areaM2: dados.orcamento.areaM2,
          enderecoObra: dados.orcamento.enderecoObra,
          mesReferenceSinapi: dados.orcamento.mesReferenceSinapi,
          anoReferenceSinapi: dados.orcamento.anoReferenceSinapi,
          mesReferenceGoinfra: dados.orcamento.mesReferenceGoinfra,
          anoReferenceGoinfra: dados.orcamento.anoReferenceGoinfra,
          observacoes: dados.orcamento.observacoes,
          validadeDias: dados.orcamento.validadeDias,
          condicoesPagamento: dados.orcamento.condicoesPagamento,
          prazoExecucao: dados.orcamento.prazoExecucao,
        },
      });

      // 5. Itens do orçamento (níveis 1 → 2 → 3)
      const mapaItemIds = new Map();
      for (const item of dados.itens) {
        mapaItemIds.set(item.refId, crypto.randomUUID());
      }

      let qtdCapitulos = 0;
      let qtdItensNivel3 = 0;
      let somaNivel3 = 0;

      for (const nivel of [1, 2, 3]) {
        const doNivel = dados.itens
          .filter((i) => i.nivel === nivel)
          .map((item) => {
            const codigoFinal = item.codigo && mapaCodigosBP.has(item.codigo)
              ? mapaCodigosBP.get(item.codigo)
              : item.codigo;

            let totalFinal = item.total;
            if (nivel === 3) {
              if (totalFinal === null && item.quantidade !== null && item.precoUnitario !== null) {
                totalFinal = Math.round(item.quantidade * item.precoUnitario * 100) / 100;
              }
              somaNivel3 += Number(totalFinal ?? 0);
            }

            return {
              id: mapaItemIds.get(item.refId),
              orcamentoId: novoOrc.id,
              parentId: item.parentRefId ? (mapaItemIds.get(item.parentRefId) ?? null) : null,
              nivel: item.nivel,
              ordem: item.ordem,
              codigo: codigoFinal,
              baseOrigem: nivel === 3
                ? (item.codigo && mapaCodigosBP.has(item.codigo) ? 'PROPRIA' : item.baseOrigem)
                : null,
              descricao: item.descricao,
              unidade: item.unidade,
              quantidade: item.quantidade,
              precoUnitario: item.precoUnitario,
              total: totalFinal,
              insumoId: null,
            };
          });

        if (nivel === 1) qtdCapitulos = doNivel.length;
        if (nivel === 3) qtdItensNivel3 = doNivel.length;

        for (const chunk of chunkArray(doNivel, batchSize)) {
          await tx.orcamentoItem.createMany({ data: chunk });
        }
      }

      // 6. Cronograma (níveis 1 → 2)
      const mapaTarefaIds = new Map();
      for (const t of dados.cronograma) {
        mapaTarefaIds.set(t.refId, crypto.randomUUID());
      }

      for (const nivel of [1, 2]) {
        const tarefasNivel = dados.cronograma
          .filter((t) => t.nivel === nivel)
          .map((t) => ({
            id: mapaTarefaIds.get(t.refId),
            orcamentoId: novoOrc.id,
            parentId: t.parentRefId ? (mapaTarefaIds.get(t.parentRefId) ?? null) : null,
            ordem: t.ordem,
            nivel: t.nivel,
            nome: t.nome,
            codigoSinapi: t.codigoSinapi && mapaCodigosBP.has(t.codigoSinapi)
              ? mapaCodigosBP.get(t.codigoSinapi)
              : t.codigoSinapi,
            unidade: t.unidade,
            quantidade: t.quantidade,
            horasTotaisMO: t.horasTotaisMO,
            jornadaHoras: t.jornadaHoras,
            duracaoDias: t.duracaoDias,
            dataInicio: t.dataInicio,
            dataFim: t.dataFim,
            percentConcluido: t.percentConcluido,
            predecessoras: t.predecessoras,
            equipe: t.equipe,
          }));

        for (const chunk of chunkArray(tarefasNivel, batchSize)) {
          await tx.cronogramaTarefa.createMany({ data: chunk });
        }
      }

      // 7. Recalcular e gravar totais exatos
      const totalSemBdi = Math.round(somaNivel3 * 100) / 100;
      const bdi = Number(dados.orcamento.bdiPercentual ?? 0);
      const totalComBdi = Math.round(totalSemBdi * (1 + bdi / 100) * 100) / 100;

      const orcFinal = await tx.orcamento.update({
        where: { id: novoOrc.id },
        data: { totalSemBdi, totalComBdi },
        include: { cliente: { select: { id: true, nome: true } } },
      });

      return {
        orcamento: { ...orcFinal, _count: { itens: qtdItensNivel3 } },
        resumo: {
          capitulos: qtdCapitulos,
          itens: qtdItensNivel3,
          composicoesPropriasCriadas: mapaCodigosBP.size,
          tarefasCronograma: dados.cronograma.length,
          mapaCodigosBasePropria: Object.fromEntries(mapaCodigosBP),
          clienteCriado,
        },
      };
    }, { timeout: 30000 });

    res.status(201).json(resultado);
  } catch (err) {
    console.error('[orcamentos POST /importar-arquivo]', err);
    res.status(500).json({ error: 'Erro ao importar arquivo .orcalivre' });
  }
});

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos/:id/exportar-arquivo
// Exporta orçamento completo e editável no formato .orcalivre
// ─────────────────────────────────────────────────────────
router.get('/:id/exportar-arquivo', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const orcId = req.params.id;
    const existe = await verificarOrcamento(orcId, empresaId);
    if (!existe) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const [orcamento, itens, cronograma] = await Promise.all([
      prisma.orcamento.findUnique({
        where: { id: orcId },
        include: { cliente: true },
      }),
      prisma.orcamentoItem.findMany({
        where: { orcamentoId: orcId },
        include: { insumo: { select: { fonte: true } } },
        orderBy: [{ nivel: 'asc' }, { ordem: 'asc' }],
      }),
      prisma.cronogramaTarefa.findMany({
        where: { orcamentoId: orcId },
        orderBy: [{ nivel: 'asc' }, { ordem: 'asc' }],
      }),
    ]);

    const codigosBP = [...new Set(
      itens
        .filter((i) => i.nivel === 3 && i.codigo && (resolverBaseOrigemItem(i) === 'PROPRIA' || String(i.codigo).toUpperCase().startsWith('BP-')))
        .map((i) => String(i.codigo))
    )];

    const basePropria = codigosBP.length > 0
      ? await prisma.basePropiaComposicao.findMany({
          where: { empresaId, codigo: { in: codigosBP } },
          include: { insumos: { orderBy: { descricao: 'asc' } } },
          orderBy: { codigo: 'asc' },
        })
      : [];

    const arquivo = montarArquivoOrcamento({
      orcamento,
      cliente: orcamento.cliente,
      itens,
      basePropria,
      cronograma,
    });

    const nomeArquivo = gerarNomeArquivoOrcamento(orcamento.nome, orcamento.numeroOrcamento);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
    res.send(JSON.stringify(arquivo, null, 2));
  } catch (err) {
    console.error('[orcamentos GET /:id/exportar-arquivo]', err);
    res.status(500).json({ error: 'Erro ao exportar arquivo .orcalivre' });
  }
});

// ─────────────────────────────────────────────────────────
// GET /api/orcamentos/:id — Detalhe + árvore completa
// ─────────────────────────────────────────────────────────
router.get('/:id', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orc = await verificarOrcamento(req.params.id, req.empresa.empresaId);
    if (!orc) return res.status(404).json({ error: 'Orçamento não encontrado' });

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

    res.json({ ...orcamento, arvore: montarArvore(itens), itens });
  } catch { res.status(500).json({ error: 'Erro ao buscar orçamento' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos — Criar cabeçalho
// ─────────────────────────────────────────────────────────
router.post('/', autenticar, [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('tipoObra').optional().isIn(TIPOS_OBRA),
  body('bdiPercentual').optional({ nullable: true }).isFloat({ min: 0, max: 200 }),
  body('validadeDias').optional({ nullable: true }).isInt({ min: 1, max: 3650 }),
], validate, async (req, res) => {
  try {
    const {
      clienteId,
      nome,
      tipoObra,
      estado,
      desonerado,
      bdiPercentual,
      bdiDetalhesJson,
      observacoes,
      validadeDias,
      condicoesPagamento,
      prazoExecucao,
      tipoPCI,
      enderecoObra,
      areaM2,
    } = req.body;

    const validacaoBdi = validarBdiDetalhesJson(bdiDetalhesJson);
    if (!validacaoBdi.ok) {
      return res.status(400).json({ error: validacaoBdi.error });
    }

    if (clienteId) {
      const clienteCheck = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId: req.empresa.empresaId } });
      if (!clienteCheck) return res.status(403).json({ error: 'Acesso negado a este cliente' });
    }
    const anoAtual = new Date().getFullYear();
    const numeroOrcamento = await gerarNumeroOrcamento(anoAtual);
    // Captura versão SINAPI ativa para registrar no orçamento
    const versaoAtiva = await prisma.sinapiAtualizacao.findFirst({ where: { ativa: true } });
    const orc = await prisma.orcamento.create({
      data: {
        clienteId: clienteId || null, nome,
        tipoObra:  tipoObra || 'NAO_DEFINIDO',
        estado:    estado || null,
        desonerado: desonerado ?? true,
        bdiPercentual: bdiPercentual !== undefined && bdiPercentual !== null && bdiPercentual !== '' ? Number(bdiPercentual) : null,
        bdiDetalhesJson: validacaoBdi.value ?? null,
        observacoes: sanitizarTextoOpcional(observacoes, 8000) ?? null,
        validadeDias: validadeDias !== undefined && validadeDias !== null && validadeDias !== '' ? Number(validadeDias) : 30,
        condicoesPagamento: sanitizarTextoOpcional(condicoesPagamento, 500) ?? null,
        prazoExecucao: sanitizarTextoOpcional(prazoExecucao, 200) ?? null,
        enderecoObra: sanitizarTextoOpcional(enderecoObra, 500) ?? null,
        areaM2: areaM2 ? Number(areaM2) : null,
        status: 'RASCUNHO',
        numeroOrcamento,
        empresaId: req.empresa.empresaId,
        mesReferenceSinapi: versaoAtiva?.mesReferencia ?? null,
        anoReferenceSinapi: versaoAtiva?.anoReferencia ?? null,
      },
      include: { cliente: { select: { id: true, nome: true } } },
    });

    // Auto-criar os 20 capítulos PCI quando solicitado
    if (tipoPCI === true || tipoPCI === 'true') {
      await prisma.orcamentoItem.createMany({
        data: CAPITULOS_PCI.map((descricao, idx) => ({
          orcamentoId: orc.id,
          parentId:    null,
          nivel:       1,
          ordem:       idx,
          codigo:      String(idx + 1).padStart(2, '0'),
          descricao,
        })),
      });
    }

    res.status(201).json(orc);
  } catch { res.status(500).json({ error: 'Erro ao criar orçamento' }); }
});

// ─────────────────────────────────────────────────────────
// PUT /api/orcamentos/:id — Atualizar cabeçalho
// ─────────────────────────────────────────────────────────
router.put('/:id', autenticar, [
  param('id').isUUID(),
  body('tipoObra').optional().isIn(TIPOS_OBRA),
  body('status').optional().isIn(STATUS_ORCAMENTO),
  body('bdiPercentual').optional({ nullable: true }).isFloat({ min: 0, max: 200 }),
  body('validadeDias').optional({ nullable: true }).isInt({ min: 1, max: 3650 }),
], validate, async (req, res) => {
  try {
    const existente = await verificarOrcamento(req.params.id, req.empresa.empresaId);
    if (!existente) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const {
      nome,
      clienteId,
      tipoObra,
      estado,
      desonerado,
      bdiPercentual,
      bdiDetalhesJson,
      status,
      observacoes,
      validadeDias,
      condicoesPagamento,
      prazoExecucao,
      enderecoObra,
      areaM2,
    } = req.body;

    const validacaoBdi = validarBdiDetalhesJson(bdiDetalhesJson);
    if (!validacaoBdi.ok) {
      return res.status(400).json({ error: validacaoBdi.error });
    }

    if (clienteId) {
      const clienteCheck = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId: req.empresa.empresaId } });
      if (!clienteCheck) return res.status(403).json({ error: 'Acesso negado a este cliente' });
    }

    const dataUpdate = {
      ...(nome          !== undefined && { nome }),
      ...(clienteId     !== undefined && { clienteId }),
      ...(tipoObra      !== undefined && { tipoObra }),
      ...(estado        !== undefined && { estado }),
      ...(desonerado    !== undefined && { desonerado }),
      ...(status        !== undefined && { status }),
      ...(observacoes   !== undefined && { observacoes: sanitizarTextoOpcional(observacoes, 8000) }),
      ...(validadeDias  !== undefined && { validadeDias: validadeDias !== null && validadeDias !== '' ? Number(validadeDias) : null }),
      ...(condicoesPagamento !== undefined && { condicoesPagamento: sanitizarTextoOpcional(condicoesPagamento, 500) }),
      ...(prazoExecucao !== undefined && { prazoExecucao: sanitizarTextoOpcional(prazoExecucao, 200) }),
      ...(enderecoObra  !== undefined && { enderecoObra: sanitizarTextoOpcional(enderecoObra, 500) }),
      ...(areaM2        !== undefined && { areaM2: areaM2 ? Number(areaM2) : null }),
    };

    if (bdiPercentual !== undefined) {
      dataUpdate.bdiPercentual = bdiPercentual !== null && bdiPercentual !== '' ? Number(bdiPercentual) : null;
      // Regra de consistência: editar BDI manualmente sem detalhamento limpa bdiDetalhesJson
      dataUpdate.bdiDetalhesJson = bdiDetalhesJson !== undefined ? validacaoBdi.value : null;
    } else if (bdiDetalhesJson !== undefined) {
      dataUpdate.bdiDetalhesJson = validacaoBdi.value;
    }

    const orc = await prisma.orcamento.update({
      where: { id: req.params.id },
      data: dataUpdate,
      include: { cliente: { select: { id: true, nome: true } } },
    });
    if (bdiPercentual !== undefined) {
      const totais = await recalcularTotais(req.params.id);
      return res.json({ ...orc, totalSemBdi: totais.totalSemBdi, totalComBdi: totais.totalComBdi });
    }
    res.json(orc);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Não encontrado' });
    res.status(500).json({ error: 'Erro ao atualizar orçamento' });
  }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/duplicar — Duplicação transacional completa
// Copia cabeçalho + todos os itens preservando hierarquia (nível 1 → 2 → 3)
// ─────────────────────────────────────────────────────────
router.post('/:id/duplicar', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const originalId = req.params.id;
    const existe = await verificarOrcamento(originalId, empresaId);
    if (!existe) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const anoAtual = new Date().getFullYear();
    const batchSize = getBatchSize();

    const resultado = await prisma.$transaction(async (tx) => {
      const original = await tx.orcamento.findUnique({
        where: { id: originalId },
        include: {
          itens: { orderBy: [{ nivel: 'asc' }, { ordem: 'asc' }] },
        },
      });
      if (!original) return null;

      // Calcula nome incremental único dentro da empresa
      const nomeBase = original.nome.replace(/ \(cópia(?: \d+)?\)$/, '');
      const existentes = await tx.orcamento.findMany({
        where: { empresaId },
        select: { nome: true },
      });
      const nomesSet = new Set(existentes.map(o => o.nome));
      let nomeNovo = `${nomeBase} (cópia)`;
      let sufixo = 2;
      while (nomesSet.has(nomeNovo)) {
        nomeNovo = `${nomeBase} (cópia ${sufixo})`;
        sufixo++;
      }

      // Gera novo número sequencial dentro da transação
      const contador = await tx.contadorOrcamento.upsert({
        where:  { ano: anoAtual },
        update: { ultimoSequencial: { increment: 1 } },
        create: { ano: anoAtual, ultimoSequencial: 1 },
      });
      const numeroOrcamento = `${anoAtual}-${String(contador.ultimoSequencial).padStart(4, '0')}`;

      const novoOrc = await tx.orcamento.create({
        data: {
          clienteId:          original.clienteId,
          nome:               nomeNovo,
          tipoObra:           original.tipoObra,
          estado:             original.estado,
          desonerado:         original.desonerado,
          bdiPercentual:      original.bdiPercentual,
          bdiDetalhesJson:    original.bdiDetalhesJson,
          totalSemBdi:        original.totalSemBdi,
          totalComBdi:        original.totalComBdi,
          status:             'RASCUNHO',
          observacoes:        original.observacoes,
          validadeDias:       original.validadeDias,
          condicoesPagamento: original.condicoesPagamento,
          prazoExecucao:      original.prazoExecucao,
          enderecoObra:       original.enderecoObra,
          areaM2:             original.areaM2,
          numeroOrcamento,
          empresaId,
          mesReferenceSinapi: original.mesReferenceSinapi,
          anoReferenceSinapi: original.anoReferenceSinapi,
          mesReferenceGoinfra: original.mesReferenceGoinfra,
          anoReferenceGoinfra: original.anoReferenceGoinfra,
        },
        include: { cliente: { select: { id: true, nome: true } } },
      });

      // Pré-gera UUIDs para manter integridade de parentId em lotes por nível
      const mapaIds = new Map();
      for (const item of original.itens) {
        mapaIds.set(item.id, crypto.randomUUID());
      }

      const niveis = [1, 2, 3];
      let qtdNivel3 = 0;
      for (const nivel of niveis) {
        const doNivel = original.itens
          .filter(i => i.nivel === nivel)
          .map(item => ({
            id:             mapaIds.get(item.id),
            orcamentoId:    novoOrc.id,
            parentId:       item.parentId ? (mapaIds.get(item.parentId) ?? null) : null,
            nivel:          item.nivel,
            ordem:          item.ordem,
            codigo:         item.codigo,
            baseOrigem:     item.baseOrigem,
            descricao:      item.descricao,
            unidade:        item.unidade,
            quantidade:     item.quantidade,
            precoUnitario:  item.precoUnitario,
            total:          item.total,
            insumoId:       item.insumoId,
            confiancaMatch: item.confiancaMatch,
            scoreMatch:     item.scoreMatch,
            pareadoAuto:    item.pareadoAuto,
            origemWizard:   item.origemWizard,
          }));
        if (nivel === 3) qtdNivel3 = doNivel.length;

        for (const chunk of chunkArray(doNivel, batchSize)) {
          await tx.orcamentoItem.createMany({ data: chunk });
        }
      }

      return { ...novoOrc, _count: { itens: qtdNivel3 } };
    });

    if (!resultado) return res.status(404).json({ error: 'Orçamento não encontrado' });
    res.status(201).json(resultado);
  } catch (err) {
    console.error('[orcamentos POST /:id/duplicar]', err);
    res.status(500).json({ error: 'Erro ao duplicar orçamento' });
  }
});

// ─────────────────────────────────────────────────────────
// DELETE /api/orcamentos/:id
// ─────────────────────────────────────────────────────────
router.delete('/:id', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const existente = await verificarOrcamento(req.params.id, req.empresa.empresaId);
    if (!existente) return res.status(404).json({ error: 'Orçamento não encontrado' });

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
router.get('/:id/arvore', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    if (!await verificarOrcamento(req.params.id, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }
    const itens = await prisma.orcamentoItem.findMany({
      where:   { orcamentoId: req.params.id },
      select: {
        id: true, parentId: true, nivel: true, ordem: true,
        codigo: true, baseOrigem: true, descricao: true, unidade: true,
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
router.post('/:id/itens', autenticar, [
  param('id').isUUID(),
  body('nivel').isInt({ min: 1, max: 3 }),
  body('descricao').notEmpty(),
], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    const orcamento = await verificarOrcamento(orcamentoId, req.empresa.empresaId);
    if (!orcamento) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { nivel, parentId, descricao, unidade, quantidade, precoUnitario, codigo, insumoId, baseOrigem, fonte } = req.body;
    const codigoLimpo = codigo !== undefined && codigo !== null && String(codigo).trim() !== ''
      ? String(codigo).trim()
      : null;
    const baseInformada = normalizarBaseOrigem(baseOrigem) ?? normalizarBaseOrigem(fonte);
    const baseOrigemFinal = Number(nivel) === 3
      ? (baseInformada ?? (codigoLimpo?.toUpperCase().startsWith('BP-')
          ? 'PROPRIA'
          : (codigoLimpo || insumoId ? 'SINAPI' : 'MANUAL')))
      : (baseInformada ?? null);

    // Validar parentId
    if (parentId) {
      const parent = await prisma.orcamentoItem.findFirst({ where: { id: parentId, orcamentoId } });
      if (!parent) return res.status(400).json({ error: 'Pai inválido' });
    }

    // Se item nível 3 tem parentId apontando para nível 1 (capítulo),
    // criar grupo intermediário nível 2 automaticamente
    let parentIdReal = parentId || null;
    if (Number(nivel) === 3 && parentId) {
      const pai = await prisma.orcamentoItem.findFirst({ where: { id: parentId, orcamentoId } });
      if (pai && pai.nivel === 1) {
        // Buscar grupo existente ou criar novo
        let grupo = await prisma.orcamentoItem.findFirst({
          where: { parentId: pai.id, nivel: 2, orcamentoId },
          orderBy: { ordem: 'asc' },
        });
        if (!grupo) {
          const aggGrp = await prisma.orcamentoItem.aggregate({
            where: { orcamentoId, parentId: pai.id },
            _max: { ordem: true },
          });
          grupo = await prisma.orcamentoItem.create({
            data: {
              orcamentoId,
              parentId: pai.id,
              nivel: 2,
              ordem: (aggGrp._max.ordem ?? -1) + 1,
              descricao: 'Grupo de serviços',
            },
          });
        }
        parentIdReal = grupo.id;
      }
    }

    // Próxima posição de ordem
    const agg = await prisma.orcamentoItem.aggregate({
      where: { orcamentoId, parentId: parentIdReal },
      _max:  { ordem: true },
    });
    const ordem = (agg._max.ordem ?? -1) + 1;

    const qtd  = quantidade    ? Number(quantidade)    : null;
    const pUnit = precoUnitario ? Number(precoUnitario) : null;

    const item = await prisma.orcamentoItem.create({
      data: {
        orcamentoId,
        parentId:      parentIdReal,
        nivel:         Number(nivel),
        ordem,
        codigo:        codigoLimpo,
        baseOrigem:    baseOrigemFinal,
        descricao, unidade,
        quantidade:    qtd,
        precoUnitario: pUnit,
        total:         qtd && pUnit ? qtd * pUnit : null,
        insumoId:      insumoId || null,
      },
      include: { insumo: { select: { codigo: true, descricao: true } } },
    });

    if (baseOrigemFinal === 'GOINFRA' && orcamento.mesReferenceGoinfra == null) {
      const versaoGoinfraAtiva = await prisma.goinfraAtualizacao.findFirst({
        where: { ativa: true },
        orderBy: { executadoEm: 'desc' },
      });
      if (versaoGoinfraAtiva) {
        await prisma.orcamento.update({
          where: { id: orcamentoId },
          data: {
            mesReferenceGoinfra: versaoGoinfraAtiva.mesReferencia,
            anoReferenceGoinfra: versaoGoinfraAtiva.anoReferencia,
          },
        });
      }
    }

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
router.put('/:id/itens/:itemId', autenticar, [
  param('id').isUUID(), param('itemId').isUUID(),
], validate, async (req, res) => {
  try {
    if (!await verificarOrcamento(req.params.id, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { descricao, unidade, codigo, baseOrigem, ordem, quantidade, precoUnitario, insumoId } = req.body;
    const atual = await prisma.orcamentoItem.findFirst({ where: { id: req.params.itemId, orcamentoId: req.params.id } });
    if (!atual) return res.status(404).json({ error: 'Item não encontrado' });

    const item = await prisma.orcamentoItem.update({
      where: { id: req.params.itemId },
      data: (() => {
        const update = {};
        if (descricao     !== undefined) update.descricao     = descricao;
        if (unidade       !== undefined) update.unidade       = unidade;
        if (codigo        !== undefined) update.codigo        = codigo === null ? null : String(codigo).trim();
        if (baseOrigem    !== undefined) update.baseOrigem    = normalizarBaseOrigem(baseOrigem);
        if (ordem         !== undefined) update.ordem         = Number(ordem);
        if (quantidade    !== undefined) update.quantidade    = quantidade    ? Number(quantidade)    : null;
        if (precoUnitario !== undefined) update.precoUnitario = precoUnitario ? Number(precoUnitario) : null;
        if (insumoId      !== undefined) update.insumoId      = insumoId;
        // Recalcular total apenas se pelo menos um dos dois foi enviado
        if (quantidade !== undefined || precoUnitario !== undefined) {
          const qtd   = quantidade    !== undefined ? Number(quantidade)    : Number(atual.quantidade    ?? 0);
          const pUnit = precoUnitario !== undefined ? Number(precoUnitario) : Number(atual.precoUnitario ?? 0);
          update.total = qtd && pUnit ? qtd * pUnit : null;
        }
        return update;
      })(),
    });

    if (atual.nivel === 3) await recalcularTotais(req.params.id);
    res.json(item);
  } catch { res.status(500).json({ error: 'Erro ao editar item' }); }
});

// ─────────────────────────────────────────────────────────
// DELETE /api/orcamentos/:id/itens/:itemId
// ─────────────────────────────────────────────────────────
router.delete('/:id/itens/:itemId', autenticar, [
  param('id').isUUID(), param('itemId').isUUID(),
], validate, async (req, res) => {
  try {
    if (!await verificarOrcamento(req.params.id, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const item = await prisma.orcamentoItem.findFirst({ where: { id: req.params.itemId, orcamentoId: req.params.id } });
    if (!item) return res.status(404).json({ error: 'Item não encontrado' });
    await excluirRecursivo(req.params.itemId, req.params.id);
    await recalcularTotais(req.params.id);
    res.status(204).send();
  } catch { res.status(500).json({ error: 'Erro ao excluir item' }); }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/itens/reordenar
// Body: { itens: [ { id, ordem } ] }
// Suporta reordenação de capítulos (nível 1) ou itens (nível 3)
// dentro do mesmo capítulo, com renumeração segura de prefixo para capítulos.
// ─────────────────────────────────────────────────────────
router.post('/:id/itens/reordenar', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    if (!await verificarOrcamento(orcamentoId, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { itens } = req.body;
    if (!Array.isArray(itens) || itens.length === 0) {
      return res.status(400).json({ error: 'itens deve ser um array não vazio' });
    }

    const idsVistos = new Set();
    const entradasValidas = [];
    for (const entry of itens) {
      const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
      const ordem = Number(entry?.ordem);
      if (!id || idsVistos.has(id) || !Number.isInteger(ordem) || ordem < 0) {
        return res.status(400).json({ error: 'Lista de itens contém IDs ou ordens inválidas' });
      }
      idsVistos.add(id);
      entradasValidas.push({ id, ordem });
    }

    const uniqueIds = [...idsVistos];
    const registros = await prisma.orcamentoItem.findMany({
      where: { id: { in: uniqueIds }, orcamentoId },
      select: { id: true, nivel: true, parentId: true, codigo: true, descricao: true },
    });
    if (registros.length !== uniqueIds.length) {
      return res.status(403).json({ error: 'Um ou mais itens não pertencem a este orçamento' });
    }

    const niveis = new Set(registros.map(r => r.nivel));
    if (niveis.size !== 1) {
      return res.status(400).json({ error: 'Todos os itens reordenados devem ter o mesmo nível hierárquico' });
    }
    const nivel = registros[0].nivel;
    if (nivel !== 1 && nivel !== 3) {
      return res.status(400).json({ error: 'Reordenação suportada apenas para capítulos (nível 1) ou itens (nível 3)' });
    }

    if (nivel === 3) {
      // Verifica que todos os itens pertencem ao mesmo capítulo (ancestral nível 1)
      const parentIds = [...new Set(registros.map(r => r.parentId).filter(Boolean))];
      const pais = parentIds.length > 0
        ? await prisma.orcamentoItem.findMany({
            where: { id: { in: parentIds }, orcamentoId },
            select: { id: true, nivel: true, parentId: true },
          })
        : [];
      const mapaPais = new Map(pais.map(p => [p.id, p]));
      const capitulosAncestrais = new Set(
        registros.map(r => {
          if (!r.parentId) return '__raiz__';
          const pai = mapaPais.get(r.parentId);
          if (!pai) return r.parentId;
          return pai.nivel === 2 && pai.parentId ? pai.parentId : pai.id;
        })
      );
      if (capitulosAncestrais.size > 1) {
        return res.status(400).json({ error: 'Todos os itens reordenados devem pertencer ao mesmo capítulo' });
      }

      await prisma.$transaction([
        ...entradasValidas.map(({ id, ordem }) =>
          prisma.orcamentoItem.update({
            where: { id },
            data: { ordem },
          })
        ),
        prisma.orcamento.update({
          where: { id: orcamentoId },
          data: { updatedAt: new Date() },
        }),
      ]);

      return res.json({ ok: true, atualizados: entradasValidas.length, nivel: 3 });
    }

    // Nível 1: reordena capítulos e renumera prefixos numéricos automaticamente
    await prisma.$transaction(async (tx) => {
      for (const { id, ordem } of entradasValidas) {
        await tx.orcamentoItem.update({
          where: { id },
          data: { ordem },
        });
      }

      const todosCapitulos = await tx.orcamentoItem.findMany({
        where: { orcamentoId, nivel: 1 },
        orderBy: [{ ordem: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, codigo: true, descricao: true, ordem: true },
      });

      for (let idx = 0; idx < todosCapitulos.length; idx++) {
        const cap = todosCapitulos[idx];
        const prefixo = String(idx + 1).padStart(2, '0');
        const dataCap = { ordem: idx };

        if (typeof cap.codigo === 'string' && /^\d+$/.test(cap.codigo.trim())) {
          dataCap.codigo = prefixo;
        }
        if (typeof cap.descricao === 'string' && /^\d{1,2}(\s*[-–.]\s*)/.test(cap.descricao)) {
          dataCap.descricao = cap.descricao.replace(/^\d{1,2}(\s*[-–.]\s*)/, `${prefixo}$1`);
        }

        await tx.orcamentoItem.update({
          where: { id: cap.id },
          data: dataCap,
        });
      }

      await tx.orcamento.update({
        where: { id: orcamentoId },
        data: { updatedAt: new Date() },
      });
    });

    res.json({ ok: true, atualizados: entradasValidas.length, nivel: 1 });
  } catch (err) {
    console.error('[orcamentos POST /:id/itens/reordenar]', err);
    res.status(500).json({ error: 'Erro ao reordenar' });
  }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/renumerar
// Renumera automaticamente: "01", "01.01", "01.01.001"
// ─────────────────────────────────────────────────────────
router.post('/:id/renumerar', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    if (!await verificarOrcamento(req.params.id, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }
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
router.post('/:id/itens/:itemId/vincular-insumo', autenticar, [
  param('id').isUUID(), param('itemId').isUUID(),
  body('insumoId').isUUID(),
], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    const orcamento = await verificarOrcamento(orcamentoId, req.empresa.empresaId);
    if (!orcamento) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { insumoId } = req.body;
    const uf = String(req.body.uf || orcamento.estado || 'SP').toUpperCase();
    const desoneradoBool = req.body.desonerado !== undefined ? Boolean(req.body.desonerado) : Boolean(orcamento.desonerado);

    const insumo = await prisma.insumo.findUnique({
      where:   { id: insumoId },
      include: { precos: { where: { uf: { in: [uf, 'SP'] }, desonerado: desoneradoBool } } },
    });
    if (!insumo) return res.status(404).json({ error: 'Insumo não encontrado' });

    const precoUF = insumo.precos.find(p => p.uf === uf && p.precoUnitario != null);
    const precoSP = insumo.precos.find(p => p.uf === 'SP' && p.precoUnitario != null);
    const preco = precoUF
      ? Number(precoUF.precoUnitario)
      : precoSP
        ? Number(precoSP.precoUnitario)
        : (desoneradoBool
            ? Number(insumo.precoDesonerado ?? insumo.precoNaoDesonerado ?? 0)
            : Number(insumo.precoNaoDesonerado ?? 0));

    const itemAlvo = await prisma.orcamentoItem.findFirst({ where: { id: req.params.itemId, orcamentoId } });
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
router.get('/:id/resumo', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    if (!await verificarOrcamento(req.params.id, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const orc = await prisma.orcamento.findUnique({
      where:  { id: req.params.id },
      select: { totalSemBdi: true, totalComBdi: true, bdiPercentual: true },
    });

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
router.post('/:id/itens/lote', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    const orcamento = await verificarOrcamento(orcamentoId, req.empresa.empresaId);
    if (!orcamento) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { itens } = req.body;
    if (!Array.isArray(itens) || !itens.length) {
      return res.status(400).json({ error: 'itens deve ser array não vazio' });
    }

    const criados  = [];
    const mapaTemp = {}; // tempId → id real
    let adicionouGoinfra = false;

    for (const [idx, it] of itens.entries()) {
      const parentIdReal = it.parentTempId ? mapaTemp[it.parentTempId] : (it.parentId || null);
      const qtd  = it.quantidade    ? Number(it.quantidade)    : null;
      const pUnit = it.precoUnitario ? Number(it.precoUnitario) : null;
      const codigoLimpo = it.codigo !== undefined && it.codigo !== null && String(it.codigo).trim() !== ''
        ? String(it.codigo).trim()
        : null;
      const baseInformada = normalizarBaseOrigem(it.baseOrigem) ?? normalizarBaseOrigem(it.fonte);
      const baseOrigemFinal = Number(it.nivel) === 3
        ? (baseInformada ?? (codigoLimpo?.toUpperCase().startsWith('BP-')
            ? 'PROPRIA'
            : (codigoLimpo ? 'SINAPI' : 'MANUAL')))
        : (baseInformada ?? null);

      if (baseOrigemFinal === 'GOINFRA') adicionouGoinfra = true;

      const criado = await prisma.orcamentoItem.create({
        data: {
          orcamentoId, parentId: parentIdReal,
          nivel: Number(it.nivel), ordem: idx,
          codigo: codigoLimpo,
          baseOrigem: baseOrigemFinal,
          descricao: it.descricao,
          unidade: it.unidade || null,
          quantidade: qtd, precoUnitario: pUnit,
          total: qtd && pUnit ? qtd * pUnit : null,
        },
      });

      if (it.tempId) mapaTemp[it.tempId] = criado.id;
      criados.push(criado);
    }

    if (adicionouGoinfra && orcamento.mesReferenceGoinfra == null) {
      const versaoGoinfraAtiva = await prisma.goinfraAtualizacao.findFirst({
        where: { ativa: true },
        orderBy: { executadoEm: 'desc' },
      });
      if (versaoGoinfraAtiva) {
        await prisma.orcamento.update({
          where: { id: orcamentoId },
          data: {
            mesReferenceGoinfra: versaoGoinfraAtiva.mesReferencia,
            anoReferenceGoinfra: versaoGoinfraAtiva.anoReferencia,
          },
        });
      }
    }

    await recalcularTotais(orcamentoId);
    res.status(201).json({ criados: criados.length, itens: criados });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao adicionar itens em lote' });
  }
});

// ─────────────────────────────────────────────────────────
// PUT /api/orcamentos/:id/itens/:itemId/mover
// Move um item para outro capítulo (cria grupo de serviços se necessário)
// Body: { novoCapituloId: string }
// ─────────────────────────────────────────────────────────
router.put('/:id/itens/:itemId/mover', autenticar, [
  param('id').isUUID(),
  param('itemId').isUUID(),
  body('novoCapituloId').isUUID(),
], validate, async (req, res) => {
  try {
    const orcamentoId = req.params.id;
    if (!await verificarOrcamento(orcamentoId, req.empresa.empresaId)) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const { novoCapituloId } = req.body;
    const itemId = req.params.itemId;

    const item = await prisma.orcamentoItem.findFirst({
      where: { id: itemId, orcamentoId },
    });
    if (!item) return res.status(404).json({ error: 'Item não encontrado' });

    const novoCapitulo = await prisma.orcamentoItem.findFirst({
      where: { id: novoCapituloId, orcamentoId, nivel: 1 },
    });
    if (!novoCapitulo) return res.status(404).json({ error: 'Capítulo destino não encontrado' });

    let grupoDestino = await prisma.orcamentoItem.findFirst({
      where: { parentId: novoCapituloId, nivel: 2, orcamentoId },
      orderBy: { ordem: 'asc' },
    });

    if (!grupoDestino) {
      const aggGrp = await prisma.orcamentoItem.aggregate({
        where: { orcamentoId, parentId: novoCapituloId },
        _max: { ordem: true },
      });
      grupoDestino = await prisma.orcamentoItem.create({
        data: {
          orcamentoId,
          parentId: novoCapituloId,
          nivel: 2,
          ordem: (aggGrp._max.ordem ?? -1) + 1,
          descricao: 'Grupo de serviços',
        },
      });
    }

    const aggItem = await prisma.orcamentoItem.aggregate({
      where: { orcamentoId, parentId: grupoDestino.id },
      _max: { ordem: true },
    });

    const itemAtualizado = await prisma.orcamentoItem.update({
      where: { id: itemId },
      data: {
        parentId: grupoDestino.id,
        ordem: (aggItem._max.ordem ?? -1) + 1,
      },
      include: { insumo: { select: { codigo: true, fonte: true } } },
    });

    await recalcularTotais(orcamentoId);
    res.json(itemAtualizado);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao mover item' });
  }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/atualizar-precos-sinapi
// Preview (sem ?confirmar) ou aplicação (body: { confirmar: true })
// Busca preços da versão SINAPI ativa para todos os itens nível 3 com código SINAPI
// ─────────────────────────────────────────────────────────
router.post('/:id/atualizar-precos-sinapi', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orcamento = await verificarOrcamento(req.params.id, req.empresa.empresaId);
    if (!orcamento) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const versaoAtiva = await prisma.sinapiAtualizacao.findFirst({ where: { ativa: true } });
    if (!versaoAtiva) return res.status(404).json({ error: 'Nenhuma versão SINAPI ativa encontrada' });

    // Busca itens nível 3 com código preenchido — filtra estritamente SINAPI (nunca toca GOINFRA/PROPRIA/MANUAL/TCPO)
    const itensTodos = await prisma.orcamentoItem.findMany({
      where: { orcamentoId: req.params.id, nivel: 3, codigo: { not: null } },
      include: { insumo: { select: { fonte: true } } },
    });
    const itens = itensTodos.filter(item => resolverBaseOrigemItem(item) === 'SINAPI');

    const uf         = orcamento.estado || 'SP';
    const desonerado = orcamento.desonerado;

    const previewItens = [];

    for (const item of itens) {
      if (!item.codigo) continue;

      let precoNovo = null;

      // 1. Tenta como composição SINAPI na versão ativa + UF do orçamento
      const composicao = await prisma.composicao.findFirst({
        where: {
          codigoSinapi:  item.codigo,
          mesReferencia: versaoAtiva.mesReferencia ?? undefined,
          anoReferencia: versaoAtiva.anoReferencia ?? undefined,
        },
        include: { precos: { where: { uf, desonerado } } },
      });

      if (composicao && composicao.precos.length > 0) {
        precoNovo = Number(composicao.precos[0].precoUnitario ?? 0);
      } else if (composicao && uf !== 'SP') {
        // fallback SP
        const composicaoSP = await prisma.composicao.findFirst({
          where: {
            codigoSinapi:  item.codigo,
            mesReferencia: versaoAtiva.mesReferencia ?? undefined,
            anoReferencia: versaoAtiva.anoReferencia ?? undefined,
          },
          include: { precos: { where: { uf: 'SP', desonerado } } },
        });
        if (composicaoSP && composicaoSP.precos.length > 0) {
          precoNovo = Number(composicaoSP.precos[0].precoUnitario ?? 0);
        }
      }

      // 2. Se não achou como composição, tenta como insumo SINAPI
      if (precoNovo === null) {
        const insumoPreco = await prisma.insumoPreco.findFirst({
          where: { insumo: { codigo: item.codigo }, uf, desonerado },
        });
        if (insumoPreco) {
          precoNovo = Number(insumoPreco.precoUnitario ?? 0);
        } else if (uf !== 'SP') {
          const insumoPrecoSP = await prisma.insumoPreco.findFirst({
            where: { insumo: { codigo: item.codigo }, uf: 'SP', desonerado },
          });
          if (insumoPrecoSP) precoNovo = Number(insumoPrecoSP.precoUnitario ?? 0);
        }
      }

      if (precoNovo === null) continue; // código não encontrado no SINAPI

      const precoAtual        = Number(item.precoUnitario ?? 0);
      const diferenca         = Math.round((precoNovo - precoAtual) * 100) / 100;
      const percentualMudanca = precoAtual !== 0
        ? Math.round(((precoNovo - precoAtual) / precoAtual) * 10000) / 100
        : 0;

      previewItens.push({
        id:               item.id,
        descricao:        item.descricao,
        codigoSinapi:     item.codigo,
        quantidade:       item.quantidade ? Number(item.quantidade) : null,
        precoAtual,
        precoNovo,
        diferenca,
        percentualMudanca,
      });
    }

    const totalAtual     = Math.round(previewItens.reduce((a, i) => a + i.precoAtual * (i.quantidade ?? 0), 0) * 100) / 100;
    const totalNovo      = Math.round(previewItens.reduce((a, i) => a + i.precoNovo  * (i.quantidade ?? 0), 0) * 100) / 100;
    const diferencaTotal = Math.round((totalNovo - totalAtual) * 100) / 100;

    // ── MODO PREVIEW (padrão) ──────────────────────────────────────────
    if (!req.body.confirmar) {
      return res.json({
        versaoAtual: { mes: orcamento.mesReferenceSinapi, ano: orcamento.anoReferenceSinapi },
        versaoNova:  { mes: versaoAtiva.mesReferencia,    ano: versaoAtiva.anoReferencia    },
        itens:        previewItens,
        totalAtual,
        totalNovo,
        diferencaTotal,
      });
    }

    // ── MODO CONFIRMAÇÃO — aplica as mudanças ─────────────────────────
    await prisma.$transaction([
      ...previewItens.map(preview =>
        prisma.orcamentoItem.update({
          where: { id: preview.id },
          data: {
            precoUnitario: preview.precoNovo,
            total: preview.quantidade !== null
              ? Math.round(preview.quantidade * preview.precoNovo * 100) / 100
              : null,
          },
        })
      ),
      prisma.orcamento.update({
        where: { id: req.params.id },
        data: {
          mesReferenceSinapi: versaoAtiva.mesReferencia,
          anoReferenceSinapi: versaoAtiva.anoReferencia,
        },
      }),
    ]);

    await recalcularTotais(req.params.id);

    res.json({ sucesso: true, itensAtualizados: previewItens.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar preços SINAPI' });
  }
});

// ─────────────────────────────────────────────────────────
// POST /api/orcamentos/:id/atualizar-precos-goinfra
// Preview (sem confirmar) ou aplicação (body: { confirmar: true })
// Atualiza ESTRITAMENTE itens com baseOrigem === 'GOINFRA'
// ─────────────────────────────────────────────────────────
router.post('/:id/atualizar-precos-goinfra', autenticar, [param('id').isUUID()], validate, async (req, res) => {
  try {
    const orcamento = await verificarOrcamento(req.params.id, req.empresa.empresaId);
    if (!orcamento) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const versaoAtiva = await prisma.goinfraAtualizacao.findFirst({
      where: { ativa: true },
      orderBy: { executadoEm: 'desc' },
    });
    if (!versaoAtiva) return res.status(404).json({ error: 'Nenhuma versão GOINFRA ativa encontrada' });

    const itensTodos = await prisma.orcamentoItem.findMany({
      where: { orcamentoId: req.params.id, nivel: 3, codigo: { not: null } },
      include: { insumo: { select: { fonte: true } } },
    });
    const itens = itensTodos.filter(item => resolverBaseOrigemItem(item) === 'GOINFRA');

    const codigos = [...new Set(itens.map(i => String(i.codigo || '').trim()).filter(Boolean))];
    const compsMap = new Map();
    const insMap = new Map();

    if (codigos.length > 0) {
      for (const chunk of chunkArray(codigos, 200)) {
        const comps = await prisma.goinfraComposicao.findMany({
          where: {
            codigo: { in: chunk },
            mesReferencia: versaoAtiva.mesReferencia,
            anoReferencia: versaoAtiva.anoReferencia,
            ativo: true,
          },
          select: {
            codigo: true,
            precoNaoDesonerado: true,
            precoDesonerado: true,
          },
        });
        for (const c of comps) compsMap.set(c.codigo, c);
      }

      const faltantes = codigos.filter(c => !compsMap.has(c));
      if (faltantes.length > 0) {
        for (const chunk of chunkArray(faltantes, 200)) {
          const ins = await prisma.goinfraInsumo.findMany({
            where: {
              codigo: { in: chunk },
              mesReferencia: versaoAtiva.mesReferencia,
              anoReferencia: versaoAtiva.anoReferencia,
              ativo: true,
            },
            select: {
              codigo: true,
              precoNaoDesonerado: true,
              precoDesonerado: true,
            },
          });
          for (const i of ins) insMap.set(i.codigo, i);
        }
      }
    }

    const desonerado = Boolean(orcamento.desonerado);
    const previewItens = [];

    for (const item of itens) {
      const cod = String(item.codigo || '').trim();
      const comp = compsMap.get(cod);
      const ins = !comp ? insMap.get(cod) : null;
      if (!comp && !ins) continue;

      const fonte = comp || ins;
      const precoNovo = obterPrecoGoinfra(desonerado, fonte.precoDesonerado, fonte.precoNaoDesonerado);
      const precoAtual = Number(item.precoUnitario ?? 0);
      const diferenca = Math.round((precoNovo - precoAtual) * 100) / 100;
      const percentualMudanca = precoAtual !== 0
        ? Math.round(((precoNovo - precoAtual) / precoAtual) * 10000) / 100
        : 0;

      previewItens.push({
        id: item.id,
        descricao: item.descricao,
        codigoGoinfra: cod,
        quantidade: item.quantidade != null ? Number(item.quantidade) : null,
        precoAtual,
        precoNovo,
        diferenca,
        percentualMudanca,
      });
    }

    const totalAtual = Math.round(previewItens.reduce((a, i) => a + i.precoAtual * (i.quantidade ?? 0), 0) * 100) / 100;
    const totalNovo = Math.round(previewItens.reduce((a, i) => a + i.precoNovo * (i.quantidade ?? 0), 0) * 100) / 100;
    const diferencaTotal = Math.round((totalNovo - totalAtual) * 100) / 100;

    if (!req.body.confirmar) {
      return res.json({
        versaoAtual: { mes: orcamento.mesReferenceGoinfra, ano: orcamento.anoReferenceGoinfra },
        versaoNova: {
          mes: versaoAtiva.mesReferencia,
          ano: versaoAtiva.anoReferencia,
          tabelaSemDeson: versaoAtiva.tabelaSemDeson,
          tabelaComDeson: versaoAtiva.tabelaComDeson,
        },
        itens: previewItens,
        totalAtual,
        totalNovo,
        diferencaTotal,
      });
    }

    await prisma.$transaction([
      ...previewItens.map(preview =>
        prisma.orcamentoItem.update({
          where: { id: preview.id },
          data: {
            precoUnitario: preview.precoNovo,
            total: preview.quantidade !== null
              ? Math.round(preview.quantidade * preview.precoNovo * 100) / 100
              : null,
          },
        })
      ),
      prisma.orcamento.update({
        where: { id: req.params.id },
        data: {
          mesReferenceGoinfra: versaoAtiva.mesReferencia,
          anoReferenceGoinfra: versaoAtiva.anoReferencia,
        },
      }),
    ]);

    await recalcularTotais(req.params.id);

    res.json({ sucesso: true, itensAtualizados: previewItens.length });
  } catch (err) {
    console.error('[orcamentos POST /:id/atualizar-precos-goinfra]', err);
    res.status(500).json({ error: 'Erro ao atualizar preços GOINFRA' });
  }
});

module.exports = router;
