'use strict';
// routes/medicoes.js — Boletim de Medição de Obra (Previsto × Realizado)
// Suporta arquitetura dual (SQLite desktop e PostgreSQL server multi-tenant).

const express = require('express');
const prisma = require('../lib/prisma');
const { resolverBaseOrigemItem } = require('../lib/baseOrigem');
const { autenticar } = require('./auth');

const router = express.Router();

// ─── Helpers numéricos e de texto ───────────────────────────────────────────

function round2(v) {
  return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

function round4(v) {
  return Math.round((Number(v) + Number.EPSILON) * 10000) / 10000;
}

function normalizarTexto(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDataIso(valor) {
  if (!valor) return null;
  const s = String(valor).trim();
  const data = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T00:00:00.000Z`)
    : new Date(s);
  if (Number.isNaN(data.getTime())) return null;
  return data;
}

function sanitizarTextoOpcional(valor, maxLen = 4000) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const limpo = String(valor).trim();
  if (!limpo) return null;
  return limpo.slice(0, maxLen);
}

function lerNumeroStrict(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = typeof valor === 'string'
    ? Number(valor.replace(',', '.'))
    : Number(valor);
  if (!Number.isFinite(n)) return NaN;
  return n;
}

/**
 * Monta os capítulos (nível 1) com seus respectivos itens nível 3,
 * seguindo a mesma resolução de cronograma.js (via nível 2 ou direto ao capítulo).
 */
function agruparCapitulosComItens(itensOrcamento) {
  const ordenados = [...itensOrcamento].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const capitulosRaw = ordenados.filter((i) => i.nivel === 1);
  const gruposRaw = ordenados.filter((i) => i.nivel === 2);
  const itensN3Raw = ordenados.filter((i) => i.nivel === 3);

  const gruposPorCapId = new Map();
  for (const g of gruposRaw) {
    if (!g.parentId) continue;
    if (!gruposPorCapId.has(g.parentId)) gruposPorCapId.set(g.parentId, []);
    gruposPorCapId.get(g.parentId).push(g);
  }

  const n3PorParentId = new Map();
  for (const it of itensN3Raw) {
    const pid = it.parentId || '';
    if (!n3PorParentId.has(pid)) n3PorParentId.set(pid, []);
    n3PorParentId.get(pid).push(it);
  }

  const usados = new Set();
  const capitulos = [];

  for (let ci = 0; ci < capitulosRaw.length; ci++) {
    const cap = capitulosRaw[ci];
    const filhosCap = [];

    const grupos = gruposPorCapId.get(cap.id) || [];
    for (const g of grupos) {
      const viaGrupo = n3PorParentId.get(g.id) || [];
      for (const it of viaGrupo) {
        if (!usados.has(it.id)) {
          usados.add(it.id);
          filhosCap.push(it);
        }
      }
    }

    const diretos = n3PorParentId.get(cap.id) || [];
    for (const it of diretos) {
      if (!usados.has(it.id)) {
        usados.add(it.id);
        filhosCap.push(it);
      }
    }

    if (filhosCap.length === 0) continue;

    capitulos.push({
      id: cap.id,
      codigo: cap.codigo || String(ci + 1).padStart(2, '0'),
      descricao: cap.descricao || 'Capítulo',
      ordem: cap.ordem ?? ci,
      itens: filhosCap,
    });
  }

  // Fallback defensivo para itens nível 3 órfãos (sem capítulo válido)
  const orfaos = itensN3Raw.filter((it) => !usados.has(it.id));
  if (orfaos.length > 0) {
    capitulos.push({
      id: '__sem_capitulo__',
      codigo: String(capitulos.length + 1).padStart(2, '0'),
      descricao: 'Itens sem capítulo',
      ordem: 999999,
      itens: orfaos,
    });
  }

  return capitulos;
}

/**
 * Calcula valores financeiros e percentuais de um item nível 3.
 */
function calcularMetricasOrcamentoItem(item, fatorBdi) {
  const quantidadeOrcada = Number(item.quantidade ?? 0);
  const precoUnitarioSemBdi = Number(item.precoUnitario ?? 0);
  const precoUnitarioComBdi = precoUnitarioSemBdi * fatorBdi;
  const valorOrcadoSemBdi = item.total != null
    ? Number(item.total)
    : quantidadeOrcada * precoUnitarioSemBdi;
  const valorOrcadoComBdi = round2(valorOrcadoSemBdi * fatorBdi);

  return {
    quantidadeOrcada,
    precoUnitarioSemBdi,
    precoUnitarioComBdi,
    valorOrcadoSemBdi: round2(valorOrcadoSemBdi),
    valorOrcadoComBdi,
  };
}

/**
 * Constrói o payload completo de detalhe de uma medição cruzando orçamento,
 * acumulado anterior e lançamentos atuais.
 */
async function montarDetalheMedicao(medicaoId, empresaId) {
  const medicao = await prisma.medicao.findFirst({
    where: { id: medicaoId, empresaId },
    include: {
      itens: true,
      orcamento: {
        include: {
          cliente: {
            select: {
              id: true,
              nome: true,
              cnpjCpf: true,
              endereco: true,
              email: true,
              telefone: true,
              celular: true,
            },
          },
          itens: {
            include: { insumo: { select: { fonte: true } } },
            orderBy: { ordem: 'asc' },
          },
        },
      },
    },
  });

  if (!medicao) return null;

  const orc = medicao.orcamento;
  const bdiPercentual = Number(orc.bdiPercentual ?? 0);
  const fatorBdi = 1 + bdiPercentual / 100;

  // Medições anteriores (numero < medicao.numero) para acumulado anterior
  const medicoesAnteriores = await prisma.medicao.findMany({
    where: {
      orcamentoId: medicao.orcamentoId,
      numero: { lt: medicao.numero },
    },
    include: { itens: true },
  });

  // Checa se é a última medição do orçamento e se há cronograma
  const [ultimaMedicao, countCronograma] = await Promise.all([
    prisma.medicao.findFirst({
      where: { orcamentoId: medicao.orcamentoId },
      orderBy: { numero: 'desc' },
      select: { id: true, numero: true },
    }),
    prisma.cronogramaTarefa.count({
      where: { orcamentoId: medicao.orcamentoId },
    }),
  ]);

  const acumuladoAnteriorMap = new Map();
  for (const mAnt of medicoesAnteriores) {
    for (const mi of mAnt.itens) {
      const atual = acumuladoAnteriorMap.get(mi.orcamentoItemId) || { qtd: 0, valor: 0 };
      atual.qtd = round4(atual.qtd + Number(mi.quantidadeMedida ?? 0));
      atual.valor = round2(atual.valor + Number(mi.valorMedido ?? 0));
      acumuladoAnteriorMap.set(mi.orcamentoItemId, atual);
    }
  }

  const lancamentoAtualMap = new Map();
  for (const mi of medicao.itens) {
    lancamentoAtualMap.set(mi.orcamentoItemId, mi);
  }

  const capitulosAgrupados = agruparCapitulosComItens(orc.itens || []);
  let possuiAditivo = false;

  let totalOrcadoSemBdi = 0;
  let totalOrcadoComBdi = 0;
  let totalAcumuladoAnteriorValor = 0;
  let totalMedidoAtualSemBdi = 0;
  let totalMedidoAtualValor = 0;
  let totalItensMedidos = 0;

  const capitulos = capitulosAgrupados.map((cap) => {
    let capOrcSemBdi = 0;
    let capOrcComBdi = 0;
    let capAntValor = 0;
    let capAtualSemBdi = 0;
    let capAtualValor = 0;

    const itens = cap.itens.map((it) => {
      const m = calcularMetricasOrcamentoItem(it, fatorBdi);
      const ant = acumuladoAnteriorMap.get(it.id) || { qtd: 0, valor: 0 };
      const lanc = lancamentoAtualMap.get(it.id);

      const qtdMedida = lanc ? Number(lanc.quantidadeMedida ?? 0) : 0;
      const pctMedido = m.quantidadeOrcada > 0
        ? round4((qtdMedida / m.quantidadeOrcada) * 100)
        : 0;
      const valorMedidoSemBdi = round2(qtdMedida * m.precoUnitarioSemBdi);
      const valorMedido = lanc ? Number(lanc.valorMedido ?? 0) : 0;

      const antPct = m.quantidadeOrcada > 0
        ? round4((ant.qtd / m.quantidadeOrcada) * 100)
        : 0;

      const acumTotalQtd = round4(ant.qtd + qtdMedida);
      const acumTotalPct = m.quantidadeOrcada > 0
        ? round4((acumTotalQtd / m.quantidadeOrcada) * 100)
        : 0;
      const acumTotalValor = round2(ant.valor + valorMedido);

      const saldoQtd = round4(Math.max(0, m.quantidadeOrcada - acumTotalQtd));
      const saldoValor = round2(Math.max(0, m.valorOrcadoComBdi - acumTotalValor));
      const saldoPct = m.quantidadeOrcada > 0
        ? round4(Math.max(0, 100 - acumTotalPct))
        : 0;

      const excedeOrcado = m.quantidadeOrcada > 0 && acumTotalQtd > m.quantidadeOrcada + 1e-4;
      if (excedeOrcado) possuiAditivo = true;
      if (qtdMedida > 0) totalItensMedidos++;

      capOrcSemBdi += m.valorOrcadoSemBdi;
      capOrcComBdi += m.valorOrcadoComBdi;
      capAntValor += ant.valor;
      capAtualSemBdi += valorMedidoSemBdi;
      capAtualValor += valorMedido;

      return {
        orcamentoItemId: it.id,
        codigo: it.codigo || '',
        baseOrigem: resolverBaseOrigemItem(it),
        descricao: it.descricao || '',
        unidade: it.unidade || '',
        ordem: it.ordem ?? 0,
        quantidadeOrcada: m.quantidadeOrcada,
        precoUnitarioSemBdi: m.precoUnitarioSemBdi,
        precoUnitarioComBdi: m.precoUnitarioComBdi,
        valorOrcadoSemBdi: m.valorOrcadoSemBdi,
        valorOrcadoComBdi: m.valorOrcadoComBdi,
        acumuladoAnteriorQtd: ant.qtd,
        acumuladoAnteriorPct: antPct,
        acumuladoAnteriorValor: ant.valor,
        quantidadeMedida: qtdMedida,
        percentualMedido: pctMedido,
        valorMedidoSemBdi,
        valorMedido,
        acumuladoTotalQtd: acumTotalQtd,
        acumuladoTotalPct: acumTotalPct,
        acumuladoTotalValor: acumTotalValor,
        saldoQtd,
        saldoValor,
        saldoPct,
        excedeOrcado,
      };
    });

    capOrcSemBdi = round2(capOrcSemBdi);
    capOrcComBdi = round2(capOrcComBdi);
    capAntValor = round2(capAntValor);
    capAtualSemBdi = round2(capAtualSemBdi);
    capAtualValor = round2(capAtualValor);
    const capAcumTotalValor = round2(capAntValor + capAtualValor);
    const capSaldoValor = round2(Math.max(0, capOrcComBdi - capAcumTotalValor));

    totalOrcadoSemBdi += capOrcSemBdi;
    totalOrcadoComBdi += capOrcComBdi;
    totalAcumuladoAnteriorValor += capAntValor;
    totalMedidoAtualSemBdi += capAtualSemBdi;
    totalMedidoAtualValor += capAtualValor;

    return {
      id: cap.id,
      codigo: cap.codigo,
      descricao: cap.descricao,
      ordem: cap.ordem,
      valorOrcadoSemBdi: capOrcSemBdi,
      valorOrcadoComBdi: capOrcComBdi,
      acumuladoAnteriorValor: capAntValor,
      acumuladoAnteriorPct: capOrcComBdi > 0 ? round4((capAntValor / capOrcComBdi) * 100) : 0,
      medidoAtualSemBdi: capAtualSemBdi,
      medidoAtualValor: capAtualValor,
      medidoAtualPct: capOrcComBdi > 0 ? round4((capAtualValor / capOrcComBdi) * 100) : 0,
      acumuladoTotalValor: capAcumTotalValor,
      acumuladoTotalPct: capOrcComBdi > 0 ? round4((capAcumTotalValor / capOrcComBdi) * 100) : 0,
      saldoValor: capSaldoValor,
      saldoPct: capOrcComBdi > 0 ? round4(Math.max(0, (capSaldoValor / capOrcComBdi) * 100)) : 0,
      itens,
    };
  });

  totalOrcadoSemBdi = round2(totalOrcadoSemBdi);
  totalOrcadoComBdi = round2(totalOrcadoComBdi);
  totalAcumuladoAnteriorValor = round2(totalAcumuladoAnteriorValor);
  totalMedidoAtualSemBdi = round2(totalMedidoAtualSemBdi);
  totalMedidoAtualValor = round2(totalMedidoAtualValor);
  const totalAcumuladoValor = round2(totalAcumuladoAnteriorValor + totalMedidoAtualValor);
  const totalSaldoValor = round2(Math.max(0, totalOrcadoComBdi - totalAcumuladoValor));
  const valorBdiAtual = round2(totalMedidoAtualValor - totalMedidoAtualSemBdi);

  return {
    medicao: {
      id: medicao.id,
      orcamentoId: medicao.orcamentoId,
      empresaId: medicao.empresaId,
      numero: medicao.numero,
      descricao: medicao.descricao,
      dataInicio: medicao.dataInicio,
      dataFim: medicao.dataFim,
      status: medicao.status,
      observacoes: medicao.observacoes,
      valorTotalMedido: Number(medicao.valorTotalMedido ?? 0),
      createdAt: medicao.createdAt,
      updatedAt: medicao.updatedAt,
    },
    orcamento: {
      id: orc.id,
      nome: orc.nome,
      numeroOrcamento: orc.numeroOrcamento,
      estado: orc.estado,
      desonerado: orc.desonerado,
      bdiPercentual,
      areaM2: orc.areaM2 != null ? String(orc.areaM2) : null,
      status: orc.status,
      mesReferenceSinapi: orc.mesReferenceSinapi,
      anoReferenceSinapi: orc.anoReferenceSinapi,
      mesReferenceGoinfra: orc.mesReferenceGoinfra,
      anoReferenceGoinfra: orc.anoReferenceGoinfra,
      cliente: orc.cliente,
    },
    resumo: {
      valorTotalOrcadoSemBdi: totalOrcadoSemBdi,
      valorTotalOrcado: totalOrcadoComBdi,
      bdiPercentual,
      acumuladoAnteriorValor: totalAcumuladoAnteriorValor,
      acumuladoAnteriorPct: totalOrcadoComBdi > 0
        ? round4((totalAcumuladoAnteriorValor / totalOrcadoComBdi) * 100)
        : 0,
      medidoAtualSemBdi: totalMedidoAtualSemBdi,
      medidoAtualBdiValor: valorBdiAtual,
      medidoAtualValor: totalMedidoAtualValor,
      medidoAtualPct: totalOrcadoComBdi > 0
        ? round4((totalMedidoAtualValor / totalOrcadoComBdi) * 100)
        : 0,
      acumuladoTotalValor: totalAcumuladoValor,
      acumuladoTotalPct: totalOrcadoComBdi > 0
        ? round4((totalAcumuladoValor / totalOrcadoComBdi) * 100)
        : 0,
      saldoValor: totalSaldoValor,
      saldoPct: totalOrcadoComBdi > 0
        ? round4(Math.max(0, (totalSaldoValor / totalOrcadoComBdi) * 100))
        : 0,
      totalItensMedidos,
    },
    capitulos,
    ehUltima: Boolean(ultimaMedicao && ultimaMedicao.id === medicao.id),
    temCronograma: countCronograma > 0,
    possuiAditivo,
  };
}

/**
 * Sincroniza % concluído das tarefas do cronograma a partir do acumulado
 * medido em cada item nível 3 do orçamento (casamento em 3 níveis).
 */
async function sincronizarCronogramaComMedicoes(tx, orcamentoId, mapaAcumuladoPctPorItemId, itensNivel3) {
  const tarefas = await tx.cronogramaTarefa.findMany({
    where: { orcamentoId },
    orderBy: [{ ordem: 'asc' }],
  });

  if (!tarefas || tarefas.length === 0) {
    return { tarefasAtualizadas: 0, capitulosAtualizados: 0 };
  }

  const tarefasN2 = tarefas.filter((t) => t.nivel === 2);
  const tarefasN1 = tarefas.filter((t) => t.nivel === 1);
  const usadasN2 = new Set();
  const pctPorTarefaId = new Map();
  const updatesN2 = [];

  for (const item of itensNivel3) {
    const pctAcum = mapaAcumuladoPctPorItemId.get(item.id);
    if (pctAcum === undefined) continue;

    const codNorm = normalizarTexto(item.codigo);
    const nomeNorm = normalizarTexto(item.descricao);
    let match = null;

    // 1º: código + nome
    if (codNorm && nomeNorm) {
      match = tarefasN2.find(
        (t) =>
          !usadasN2.has(t.id) &&
          normalizarTexto(t.codigoSinapi) === codNorm &&
          normalizarTexto(t.nome) === nomeNorm
      );
    }
    // 2º: nome exato normalizado
    if (!match && nomeNorm) {
      match = tarefasN2.find(
        (t) => !usadasN2.has(t.id) && normalizarTexto(t.nome) === nomeNorm
      );
    }
    // 3º: código SINAPI
    if (!match && codNorm) {
      match = tarefasN2.find(
        (t) => !usadasN2.has(t.id) && normalizarTexto(t.codigoSinapi) === codNorm
      );
    }

    if (!match) continue;
    usadasN2.add(match.id);
    const novoPct = Math.min(100, Math.max(0, round2(pctAcum)));
    pctPorTarefaId.set(match.id, novoPct);

    if (Number(match.percentConcluido ?? 0) !== novoPct) {
      updatesN2.push({ id: match.id, percentConcluido: novoPct });
    }
  }

  for (const u of updatesN2) {
    await tx.cronogramaTarefa.update({
      where: { id: u.id },
      data: { percentConcluido: u.percentConcluido },
    });
  }

  // Recalcula capítulos (nível 1) como média ponderada por duracaoDias || 1
  let capitulosAtualizados = 0;
  for (const cap of tarefasN1) {
    const filhas = tarefasN2.filter((t) => t.parentId === cap.id);
    if (filhas.length === 0) continue;

    // Só atualiza o capítulo se ao menos uma filha foi atualizada/casada
    if (!filhas.some((f) => pctPorTarefaId.has(f.id))) continue;

    let somaPeso = 0;
    let somaPonderada = 0;
    for (const f of filhas) {
      const peso = Number(f.duracaoDias) > 0 ? Number(f.duracaoDias) : 1;
      const pct = pctPorTarefaId.has(f.id)
        ? pctPorTarefaId.get(f.id)
        : Number(f.percentConcluido ?? 0);
      somaPeso += peso;
      somaPonderada += peso * pct;
    }

    const novoPctCap = somaPeso > 0 ? Math.min(100, Math.max(0, round2(somaPonderada / somaPeso))) : 0;
    if (Number(cap.percentConcluido ?? 0) !== novoPctCap) {
      await tx.cronogramaTarefa.update({
        where: { id: cap.id },
        data: { percentConcluido: novoPctCap },
      });
      capitulosAtualizados++;
    }
  }

  return { tarefasAtualizadas: updatesN2.length, capitulosAtualizados };
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/medicoes/orcamento/:orcamentoId — Lista medições + resumo acumulado
// ─────────────────────────────────────────────────────────────────────────────
router.get('/orcamento/:orcamentoId', autenticar, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;

    const orc = await prisma.orcamento.findFirst({
      where: { id: orcamentoId, empresaId },
      include: {
        cliente: { select: { id: true, nome: true } },
        itens: {
          where: { nivel: 3 },
          select: { id: true, quantidade: true, precoUnitario: true, total: true },
        },
      },
    });

    if (!orc) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const bdiPercentual = Number(orc.bdiPercentual ?? 0);
    const fatorBdi = 1 + bdiPercentual / 100;

    let valorTotalOrcadoSemBdi = 0;
    let valorTotalOrcado = 0;
    for (const it of orc.itens) {
      const m = calcularMetricasOrcamentoItem(it, fatorBdi);
      valorTotalOrcadoSemBdi += m.valorOrcadoSemBdi;
      valorTotalOrcado += m.valorOrcadoComBdi;
    }
    valorTotalOrcadoSemBdi = round2(valorTotalOrcadoSemBdi);
    valorTotalOrcado = round2(valorTotalOrcado);

    const medicoesRaw = await prisma.medicao.findMany({
      where: { orcamentoId, empresaId },
      orderBy: { numero: 'asc' },
      include: { _count: { select: { itens: true } } },
    });

    let totalMedidoFechado = 0;
    let totalMedidoGeral = 0;
    let medicaoAberta = null;
    let maxNumero = 0;

    const medicoes = medicoesRaw.map((m) => {
      const valor = round2(Number(m.valorTotalMedido ?? 0));
      if (m.status === 'FECHADA') totalMedidoFechado += valor;
      if (m.status === 'ABERTA') medicaoAberta = m;
      totalMedidoGeral += valor;
      if (m.numero > maxNumero) maxNumero = m.numero;

      return {
        id: m.id,
        orcamentoId: m.orcamentoId,
        numero: m.numero,
        descricao: m.descricao,
        dataInicio: m.dataInicio,
        dataFim: m.dataFim,
        status: m.status,
        observacoes: m.observacoes,
        valorTotalMedido: valor,
        qtdItensMedidos: m._count?.itens ?? 0,
        percentualMedido: valorTotalOrcado > 0 ? round4((valor / valorTotalOrcado) * 100) : 0,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      };
    });

    totalMedidoFechado = round2(totalMedidoFechado);
    totalMedidoGeral = round2(totalMedidoGeral);
    const saldoValor = round2(Math.max(0, valorTotalOrcado - totalMedidoGeral));

    res.json({
      orcamento: {
        id: orc.id,
        nome: orc.nome,
        numeroOrcamento: orc.numeroOrcamento,
        status: orc.status,
        estado: orc.estado,
        desonerado: orc.desonerado,
        bdiPercentual,
        cliente: orc.cliente,
      },
      medicoes,
      resumo: {
        valorTotalOrcado,
        valorTotalOrcadoSemBdi,
        bdiPercentual,
        totalMedidoFechado,
        percentualFechado: valorTotalOrcado > 0
          ? round4((totalMedidoFechado / valorTotalOrcado) * 100)
          : 0,
        totalMedidoGeral,
        percentualGeral: valorTotalOrcado > 0
          ? round4((totalMedidoGeral / valorTotalOrcado) * 100)
          : 0,
        saldoValor,
        saldoPercentual: valorTotalOrcado > 0
          ? round4(Math.max(0, (saldoValor / valorTotalOrcado) * 100))
          : 0,
        temMedicaoAberta: Boolean(medicaoAberta),
        medicaoAbertaId: medicaoAberta?.id ?? null,
        proximoNumero: maxNumero + 1,
      },
    });
  } catch (err) {
    console.error('[medicoes GET /orcamento/:orcamentoId]', err);
    res.status(500).json({ error: 'Erro ao listar medições do orçamento', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/medicoes — Cria nova medição ABERTA (bloqueia se já houver aberta)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/', autenticar, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const { orcamentoId, descricao, dataInicio, dataFim, observacoes } = req.body || {};

    if (!orcamentoId) {
      return res.status(400).json({ error: 'orcamentoId é obrigatório' });
    }

    const orc = await prisma.orcamento.findFirst({
      where: { id: String(orcamentoId), empresaId },
      select: { id: true },
    });
    if (!orc) {
      return res.status(404).json({ error: 'Orçamento não encontrado' });
    }

    const dtInicio = parseDataIso(dataInicio);
    const dtFim = parseDataIso(dataFim);
    if (!dtInicio || !dtFim) {
      return res.status(400).json({ error: 'Datas de início e fim são obrigatórias e devem ser válidas' });
    }
    if (dtFim.getTime() < dtInicio.getTime()) {
      return res.status(400).json({ error: 'A data final deve ser igual ou posterior à data inicial' });
    }

    const abertaExistente = await prisma.medicao.findFirst({
      where: { orcamentoId: orc.id, status: 'ABERTA' },
      select: { id: true, numero: true },
    });
    if (abertaExistente) {
      return res.status(409).json({
        error: `Já existe uma medição em aberto (${abertaExistente.numero}ª Medição). Feche-a antes de abrir uma nova.`,
      });
    }

    const ultima = await prisma.medicao.findFirst({
      where: { orcamentoId: orc.id },
      orderBy: { numero: 'desc' },
      select: { numero: true },
    });
    const numero = (ultima?.numero ?? 0) + 1;
    const descLimpa = sanitizarTextoOpcional(descricao, 200) || `${numero}ª Medição`;
    const obsLimpa = sanitizarTextoOpcional(observacoes, 4000) ?? null;

    const criada = await prisma.medicao.create({
      data: {
        orcamentoId: orc.id,
        empresaId,
        numero,
        descricao: descLimpa,
        dataInicio: dtInicio,
        dataFim: dtFim,
        status: 'ABERTA',
        observacoes: obsLimpa,
        valorTotalMedido: 0,
      },
    });

    res.status(201).json({
      ...criada,
      valorTotalMedido: Number(criada.valorTotalMedido ?? 0),
    });
  } catch (err) {
    console.error('[medicoes POST /]', err);
    res.status(500).json({ error: 'Erro ao criar medição', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/medicoes/:id — Detalhe completo (árvore × acumulado × atual × saldo)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/:id', autenticar, async (req, res) => {
  try {
    const detalhe = await montarDetalheMedicao(req.params.id, req.empresa.empresaId);
    if (!detalhe) {
      return res.status(404).json({ error: 'Medição não encontrada' });
    }
    res.json(detalhe);
  } catch (err) {
    console.error('[medicoes GET /:id]', err);
    res.status(500).json({ error: 'Erro ao carregar medição', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/medicoes/:id — Atualiza cabeçalho da medição (apenas ABERTA)
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id', autenticar, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const medicao = await prisma.medicao.findFirst({
      where: { id: req.params.id, empresaId },
    });
    if (!medicao) {
      return res.status(404).json({ error: 'Medição não encontrada' });
    }
    if (medicao.status !== 'ABERTA') {
      return res.status(400).json({ error: 'Medição fechada não pode ser editada' });
    }

    const dados = {};
    if (req.body?.descricao !== undefined) {
      const d = sanitizarTextoOpcional(req.body.descricao, 200);
      if (!d) return res.status(400).json({ error: 'Descrição não pode ser vazia' });
      dados.descricao = d;
    }
    if (req.body?.observacoes !== undefined) {
      dados.observacoes = sanitizarTextoOpcional(req.body.observacoes, 4000);
    }

    const novaDataInicio = req.body?.dataInicio !== undefined
      ? parseDataIso(req.body.dataInicio)
      : medicao.dataInicio;
    const novaDataFim = req.body?.dataFim !== undefined
      ? parseDataIso(req.body.dataFim)
      : medicao.dataFim;

    if (!novaDataInicio || !novaDataFim) {
      return res.status(400).json({ error: 'Datas informadas são inválidas' });
    }
    if (novaDataFim.getTime() < novaDataInicio.getTime()) {
      return res.status(400).json({ error: 'A data final deve ser igual ou posterior à data inicial' });
    }

    if (req.body?.dataInicio !== undefined) dados.dataInicio = novaDataInicio;
    if (req.body?.dataFim !== undefined) dados.dataFim = novaDataFim;

    const atualizada = await prisma.medicao.update({
      where: { id: medicao.id },
      data: dados,
    });

    res.json({
      ...atualizada,
      valorTotalMedido: Number(atualizada.valorTotalMedido ?? 0),
    });
  } catch (err) {
    console.error('[medicoes PUT /:id]', err);
    res.status(500).json({ error: 'Erro ao atualizar medição', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/medicoes/:id/itens — Salva lançamentos em lote (enquanto ABERTA)
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id/itens', autenticar, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const medicao = await prisma.medicao.findFirst({
      where: { id: req.params.id, empresaId },
      include: {
        orcamento: {
          include: {
            itens: { where: { nivel: 3 } },
          },
        },
      },
    });

    if (!medicao) {
      return res.status(404).json({ error: 'Medição não encontrada' });
    }
    if (medicao.status !== 'ABERTA') {
      return res.status(400).json({ error: 'Medição fechada não pode receber alterações' });
    }

    const { itens, permitirAditivo = false, observacoes } = req.body || {};
    if (!Array.isArray(itens)) {
      return res.status(400).json({ error: 'O campo itens deve ser um array' });
    }

    const bdiPercentual = Number(medicao.orcamento.bdiPercentual ?? 0);
    const fatorBdi = 1 + bdiPercentual / 100;

    // Mapa estrito dos itens nível 3 que pertencem ao orçamento (proteção contra IDOR)
    const mapaItensOrc = new Map();
    for (const it of medicao.orcamento.itens) {
      mapaItensOrc.set(it.id, it);
    }

    // Acumulado anterior por item (medições com numero < medicao.numero)
    const medicoesAnteriores = await prisma.medicao.findMany({
      where: {
        orcamentoId: medicao.orcamentoId,
        numero: { lt: medicao.numero },
      },
      include: { itens: true },
    });
    const acumuladoAntQtd = new Map();
    for (const mAnt of medicoesAnteriores) {
      for (const mi of mAnt.itens) {
        acumuladoAntQtd.set(
          mi.orcamentoItemId,
          round4((acumuladoAntQtd.get(mi.orcamentoItemId) || 0) + Number(mi.quantidadeMedida ?? 0))
        );
      }
    }

    const paraSalvar = [];
    const itensExcedentes = [];

    for (const entrada of itens) {
      const orcamentoItemId = String(entrada?.orcamentoItemId || '');
      const itemOrc = mapaItensOrc.get(orcamentoItemId);
      if (!itemOrc) {
        return res.status(400).json({
          error: `Item inválido ou não pertence a este orçamento: ${orcamentoItemId}`,
        });
      }

      const qtdEnviada = lerNumeroStrict(entrada.quantidadeMedida);
      const pctEnviado = lerNumeroStrict(entrada.percentualMedido);

      if (Number.isNaN(qtdEnviada) || Number.isNaN(pctEnviado)) {
        return res.status(400).json({
          error: `Valor numérico inválido para o item ${itemOrc.codigo || itemOrc.descricao}`,
        });
      }
      if ((qtdEnviada !== null && qtdEnviada < 0) || (pctEnviado !== null && pctEnviado < 0)) {
        return res.status(400).json({
          error: `Quantidades e percentuais não podem ser negativos (${itemOrc.codigo || itemOrc.descricao})`,
        });
      }

      const m = calcularMetricasOrcamentoItem(itemOrc, fatorBdi);
      let quantidadeMedida = 0;
      let percentualMedido = 0;

      if (m.quantidadeOrcada > 0) {
        if (qtdEnviada !== null) {
          quantidadeMedida = round4(qtdEnviada);
          percentualMedido = round4((quantidadeMedida / m.quantidadeOrcada) * 100);
        } else if (pctEnviado !== null) {
          percentualMedido = round4(pctEnviado);
          quantidadeMedida = round4((percentualMedido / 100) * m.quantidadeOrcada);
        }
      }

      const antQtd = acumuladoAntQtd.get(orcamentoItemId) || 0;
      const acumTotalQtd = round4(antQtd + quantidadeMedida);
      if (m.quantidadeOrcada > 0 && acumTotalQtd > m.quantidadeOrcada + 1e-4) {
        const acumTotalPct = round4((acumTotalQtd / m.quantidadeOrcada) * 100);
        itensExcedentes.push({
          orcamentoItemId,
          codigo: itemOrc.codigo || '',
          descricao: itemOrc.descricao || '',
          quantidadeOrcada: m.quantidadeOrcada,
          acumuladoTotalQtd: acumTotalQtd,
          acumuladoTotalPct: acumTotalPct,
        });
      }

      const valorMedido = round2(quantidadeMedida * m.precoUnitarioComBdi);
      paraSalvar.push({
        orcamentoItemId,
        quantidadeMedida,
        percentualMedido,
        valorMedido,
      });
    }

    if (itensExcedentes.length > 0 && permitirAditivo !== true) {
      return res.status(400).json({
        error: 'Um ou mais itens excedem 100% da quantidade orçada. Ative "Permitir aditivo" para confirmar o excedente.',
        code: 'EXCEDE_ORCADO',
        itensExcedentes,
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const item of paraSalvar) {
        if (item.quantidadeMedida <= 0) {
          await tx.medicaoItem.deleteMany({
            where: {
              medicaoId: medicao.id,
              orcamentoItemId: item.orcamentoItemId,
            },
          });
        } else {
          await tx.medicaoItem.upsert({
            where: {
              medicaoId_orcamentoItemId: {
                medicaoId: medicao.id,
                orcamentoItemId: item.orcamentoItemId,
              },
            },
            create: {
              medicaoId: medicao.id,
              orcamentoItemId: item.orcamentoItemId,
              quantidadeMedida: item.quantidadeMedida,
              percentualMedido: item.percentualMedido,
              valorMedido: item.valorMedido,
            },
            update: {
              quantidadeMedida: item.quantidadeMedida,
              percentualMedido: item.percentualMedido,
              valorMedido: item.valorMedido,
            },
          });
        }
      }

      // Recalcula o total medido a partir dos itens persistidos no banco
      const itensPersistidos = await tx.medicaoItem.findMany({
        where: { medicaoId: medicao.id },
        select: { valorMedido: true },
      });
      const totalMedido = round2(
        itensPersistidos.reduce((acc, mi) => acc + Number(mi.valorMedido ?? 0), 0)
      );

      const updateData = { valorTotalMedido: totalMedido };
      if (observacoes !== undefined) {
        updateData.observacoes = sanitizarTextoOpcional(observacoes, 4000);
      }

      await tx.medicao.update({
        where: { id: medicao.id },
        data: updateData,
      });
    });

    const detalhe = await montarDetalheMedicao(medicao.id, empresaId);
    res.json(detalhe);
  } catch (err) {
    console.error('[medicoes PUT /:id/itens]', err);
    res.status(500).json({ error: 'Erro ao salvar itens da medição', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/medicoes/:id/fechar — Fecha medição e sincroniza cronograma
// ─────────────────────────────────────────────────────────────────────────────
router.post('/:id/fechar', autenticar, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const { sincronizarCronograma = true, observacoes } = req.body || {};

    const medicao = await prisma.medicao.findFirst({
      where: { id: req.params.id, empresaId },
      include: {
        itens: true,
        orcamento: {
          include: { itens: { where: { nivel: 3 } } },
        },
      },
    });

    if (!medicao) {
      return res.status(404).json({ error: 'Medição não encontrada' });
    }
    if (medicao.status !== 'ABERTA') {
      return res.status(400).json({ error: 'Esta medição já está fechada' });
    }

    const totalMedido = round2(
      medicao.itens.reduce((acc, mi) => acc + Number(mi.valorMedido ?? 0), 0)
    );

    const resultado = await prisma.$transaction(async (tx) => {
      const updateData = {
        status: 'FECHADA',
        valorTotalMedido: totalMedido,
      };
      if (observacoes !== undefined) {
        updateData.observacoes = sanitizarTextoOpcional(observacoes, 4000);
      }

      const fechada = await tx.medicao.update({
        where: { id: medicao.id },
        data: updateData,
      });

      let cronogramaSincronizado = { tarefasAtualizadas: 0, capitulosAtualizados: 0 };

      if (sincronizarCronograma !== false) {
        // Acumulado total até esta medição (inclusive) por item nível 3
        const todasAteEsta = await tx.medicao.findMany({
          where: {
            orcamentoId: medicao.orcamentoId,
            numero: { lte: medicao.numero },
          },
          include: { itens: true },
        });

        const somaQtdPorItem = new Map();
        for (const m of todasAteEsta) {
          for (const mi of m.itens) {
            somaQtdPorItem.set(
              mi.orcamentoItemId,
              round4((somaQtdPorItem.get(mi.orcamentoItemId) || 0) + Number(mi.quantidadeMedida ?? 0))
            );
          }
        }

        const mapaAcumPct = new Map();
        for (const it of medicao.orcamento.itens) {
          const qtdOrc = Number(it.quantidade ?? 0);
          if (qtdOrc <= 0) continue;
          const qtdAcum = somaQtdPorItem.get(it.id) || 0;
          mapaAcumPct.set(it.id, round4((qtdAcum / qtdOrc) * 100));
        }

        cronogramaSincronizado = await sincronizarCronogramaComMedicoes(
          tx,
          medicao.orcamentoId,
          mapaAcumPct,
          medicao.orcamento.itens
        );
      }

      return { fechada, cronogramaSincronizado };
    });

    res.json({
      ok: true,
      medicao: {
        ...resultado.fechada,
        valorTotalMedido: Number(resultado.fechada.valorTotalMedido ?? 0),
      },
      cronogramaSincronizado: resultado.cronogramaSincronizado,
    });
  } catch (err) {
    console.error('[medicoes POST /:id/fechar]', err);
    res.status(500).json({ error: 'Erro ao fechar medição', details: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/medicoes/:id — Exclui apenas a última medição se estiver ABERTA
// ─────────────────────────────────────────────────────────────────────────────
router.delete('/:id', autenticar, async (req, res) => {
  try {
    const empresaId = req.empresa.empresaId;
    const medicao = await prisma.medicao.findFirst({
      where: { id: req.params.id, empresaId },
    });

    if (!medicao) {
      return res.status(404).json({ error: 'Medição não encontrada' });
    }
    if (medicao.status !== 'ABERTA') {
      return res.status(400).json({ error: 'Apenas medições abertas podem ser excluídas' });
    }

    const ultima = await prisma.medicao.findFirst({
      where: { orcamentoId: medicao.orcamentoId },
      orderBy: { numero: 'desc' },
      select: { id: true, numero: true },
    });
    if (!ultima || ultima.id !== medicao.id) {
      return res.status(400).json({ error: 'Apenas a última medição do orçamento pode ser excluída' });
    }

    await prisma.medicao.delete({ where: { id: medicao.id } });
    res.json({ ok: true });
  } catch (err) {
    console.error('[medicoes DELETE /:id]', err);
    res.status(500).json({ error: 'Erro ao excluir medição', details: err.message });
  }
});

module.exports = router;
