'use strict';
// services/cronogramaService.js — Geração automática de cronograma e desembolso mensal
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { getBatchSize } = require('../lib/config');
const { chunkArray } = require('../lib/busca');
const { carregarContextoResolucao, calcularHorasMOeEquipeItem } = require('../lib/composicaoResolver');
const { criarErro } = require('./domainError');

function calcularDesembolsoMensal(tarefasFilhas, itensNivel3, bdiPercentual = 0) {
  const itensPorCodigo = {};
  for (const item of itensNivel3) {
    const cod = item.codigo || '';
    if (!cod) continue;
    if (!itensPorCodigo[cod]) itensPorCodigo[cod] = 0;
    itensPorCodigo[cod] += Number(item.total ?? 0);
  }

  const contagemCodigo = {};
  for (const t of tarefasFilhas) {
    if (t.codigoSinapi) {
      contagemCodigo[t.codigoSinapi] = (contagemCodigo[t.codigoSinapi] || 0) + 1;
    }
  }

  const fatorBdi = 1 + Number(bdiPercentual || 0) / 100;
  const porMes = new Map();
  let minData = null;
  let maxData = null;

  for (const t of tarefasFilhas) {
    if (!t.dataInicio || !t.dataFim) continue;
    const inicio = new Date(t.dataInicio);
    const fim = new Date(t.dataFim);
    if (!Number.isFinite(inicio.getTime()) || !Number.isFinite(fim.getTime())) continue;

    if (!minData || inicio < minData) minData = inicio;
    if (!maxData || fim > maxData) maxData = fim;

    const valorSemBdi = t.valorFinanceiro !== undefined
      ? Number(t.valorFinanceiro)
      : (t.codigoSinapi && itensPorCodigo[t.codigoSinapi]
          ? itensPorCodigo[t.codigoSinapi] / (contagemCodigo[t.codigoSinapi] || 1)
          : 0);

    const diasTotais = Math.max(1, Math.round((fim - inicio) / 86400000));
    const cursor = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1));
    const limite = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth(), 1));

    while (cursor <= limite) {
      const mesIni = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
      const mesFimExcl = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));

      const sobIni = inicio > mesIni ? inicio : mesIni;
      const sobFim = fim < mesFimExcl ? fim : mesFimExcl;
      const diasMes = Math.max(0, (sobFim - sobIni) / 86400000);

      if (diasMes > 0) {
        const chave = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
        const fracao = diasMes / diasTotais;
        const atual = porMes.get(chave) || 0;
        porMes.set(chave, atual + valorSemBdi * fracao);
      }

      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  const desembolsoMensal = [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mes, valSemBdi]) => ({
      mes,
      valorSemBdi: Math.round(valSemBdi * 100) / 100,
      valorComBdi: Math.round(valSemBdi * fatorBdi * 100) / 100,
    }));

  const mesMaiorDesembolso = desembolsoMensal.reduce(
    (max, cur) => (!max || cur.valorComBdi > max.valorComBdi ? cur : max),
    null
  );

  const duracaoTotalDias = minData && maxData
    ? Math.max(1, Math.round((maxData - minData) / 86400000))
    : 0;

  return {
    desembolsoMensal,
    mesMaiorDesembolso,
    dataInicioObra: minData ? minData.toISOString().slice(0, 10) : null,
    dataFimObra: maxData ? maxData.toISOString().slice(0, 10) : null,
    duracaoTotalDias,
  };
}

async function gerarCronogramaAutomatico(empresaId, orcamentoId, { dataInicio, jornadaHoras = 8 } = {}) {
  const orcamentoCheck = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
  if (!orcamentoCheck) throw criarErro(403, 'Acesso negado a este orçamento');

  if (!dataInicio) throw criarErro(400, 'dataInicio é obrigatória');
  const dtInicio = new Date(
    typeof dataInicio === 'string' && !dataInicio.includes('T')
      ? `${dataInicio}T00:00:00.000Z`
      : dataInicio
  );
  if (!Number.isFinite(dtInicio.getTime())) {
    throw criarErro(400, 'dataInicio inválida (use formato YYYY-MM-DD)');
  }

  const jornada = Number(jornadaHoras);
  if (!Number.isFinite(jornada) || jornada <= 0) {
    throw criarErro(400, 'jornadaHoras deve ser maior que zero');
  }

  const orcamento = await prisma.orcamento.findUnique({
    where: { id: orcamentoId },
    include: {
      itens: {
        include: { insumo: { select: { fonte: true } } },
        orderBy: { ordem: 'asc' },
      },
    },
  });
  if (!orcamento) throw criarErro(404, 'Orçamento não encontrado');

  const capitulos = orcamento.itens.filter(i => i.nivel === 1);
  const itensNivel3 = orcamento.itens.filter(i => i.nivel === 3);

  const contextoResolucao = await carregarContextoResolucao(itensNivel3, {
    empresaId,
    uf: orcamento.estado || 'SP',
    desonerado: Boolean(orcamento.desonerado),
    incluirPrecos: false,
  });

  const tarefasParaSalvar = [];
  const filhasComValor = [];
  let dataAtualGrupo = new Date(dtInicio);

  for (let ci = 0; ci < capitulos.length; ci++) {
    const capitulo = capitulos[ci];

    const gruposDoCapitulo = orcamento.itens.filter(
      i => i.nivel === 2 && i.parentId === capitulo.id
    );
    const idsGrupos = gruposDoCapitulo.map(g => g.id);

    const itensViaNivel2 = itensNivel3.filter(i => idsGrupos.includes(i.parentId));
    const itensViaNivel1 = itensNivel3.filter(i => i.parentId === capitulo.id);

    const idsJaIncluidos = new Set(itensViaNivel2.map(i => i.id));
    const itensDoCapitulo = [
      ...itensViaNivel2,
      ...itensViaNivel1.filter(i => !idsJaIncluidos.has(i.id)),
    ];

    if (itensDoCapitulo.length === 0) continue;

    const capNum = tarefasParaSalvar.length + 1;
    let duracaoTotalCapitulo = 0;
    const tarefasFilhas = [];
    let dataAtualItem = new Date(dataAtualGrupo);

    for (let ii = 0; ii < itensDoCapitulo.length; ii++) {
      const item = itensDoCapitulo[ii];
      const quantidade = Number(item.quantidade) || 1;

      let horasTotaisMO = 0;
      let equipe = [];
      if (item.codigo) {
        const calc = calcularHorasMOeEquipeItem(item, contextoResolucao);
        horasTotaisMO = calc.horasTotaisMO;
        equipe = calc.equipe;
      }

      if (horasTotaisMO === 0) {
        horasTotaisMO = quantidade * 8;
        equipe = [{ funcao: 'Equipe geral', quantidade: 1 }];
      }

      const totalFuncionarios = equipe.reduce((acc, f) => acc + f.quantidade, 0) || 1;
      const duracaoDias = Math.max(1, Math.ceil(horasTotaisMO / (jornada * totalFuncionarios)));

      const dataFimItem = new Date(dataAtualItem);
      dataFimItem.setDate(dataFimItem.getDate() + duracaoDias);

      const predecessora = ii > 0 ? `${capNum}.${ii}TI` : null;

      const filha = {
        nome: item.descricao || 'Item sem nome',
        codigoSinapi: item.codigo || null,
        unidade: item.unidade || null,
        quantidade,
        horasTotaisMO,
        jornadaHoras: jornada,
        duracaoDias,
        dataInicio: new Date(dataAtualItem),
        dataFim: dataFimItem,
        percentConcluido: 0,
        equipe: JSON.stringify(equipe),
        predecessoras: predecessora,
        nivel: 2,
        ordem: ii,
      };
      tarefasFilhas.push(filha);
      filhasComValor.push({
        ...filha,
        valorFinanceiro: Number(item.total ?? 0),
      });

      duracaoTotalCapitulo += duracaoDias;
      dataAtualItem = new Date(dataFimItem);
    }

    const dataFimGrupo = new Date(dataAtualGrupo);
    dataFimGrupo.setDate(dataFimGrupo.getDate() + duracaoTotalCapitulo);

    tarefasParaSalvar.push({
      grupo: {
        nome: capitulo.descricao || 'Capítulo',
        nivel: 1,
        ordem: capNum - 1,
        duracaoDias: duracaoTotalCapitulo,
        dataInicio: new Date(dataAtualGrupo),
        dataFim: dataFimGrupo,
        percentConcluido: 0,
        jornadaHoras: jornada,
        predecessoras: null,
        equipe: null,
        codigoSinapi: null,
        unidade: null,
        quantidade: null,
        horasTotaisMO: null,
      },
      filhas: tarefasFilhas,
    });

    dataAtualGrupo = new Date(dataFimGrupo);
  }

  const registrosGrupos = [];
  const registrosFilhas = [];
  const tarefasCriadas = [];

  for (const bloco of tarefasParaSalvar) {
    const grupoId = crypto.randomUUID();
    const grupoRow = { id: grupoId, ...bloco.grupo, orcamentoId };
    registrosGrupos.push(grupoRow);
    tarefasCriadas.push(grupoRow);

    for (const filha of bloco.filhas) {
      const filhaRow = { id: crypto.randomUUID(), ...filha, orcamentoId, parentId: grupoId };
      registrosFilhas.push(filhaRow);
      tarefasCriadas.push(filhaRow);
    }
  }

  const batchSize = getBatchSize();
  await prisma.$transaction(async (tx) => {
    await tx.cronogramaTarefa.deleteMany({ where: { orcamentoId } });
    for (const chunk of chunkArray(registrosGrupos, batchSize)) {
      await tx.cronogramaTarefa.createMany({ data: chunk });
    }
    for (const chunk of chunkArray(registrosFilhas, batchSize)) {
      await tx.cronogramaTarefa.createMany({ data: chunk });
    }
  });

  const resumoFinanceiro = calcularDesembolsoMensal(
    filhasComValor,
    itensNivel3,
    Number(orcamento.bdiPercentual ?? 0)
  );

  return {
    ok: true,
    total: tarefasCriadas.length,
    tarefas: tarefasCriadas,
    resumoFinanceiro,
  };
}

module.exports = {
  calcularDesembolsoMensal,
  gerarCronogramaAutomatico,
};
