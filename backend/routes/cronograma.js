const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const prisma = require('../lib/prisma');
const { getBatchSize } = require('../lib/config');
const { chunkArray } = require('../lib/busca');
const { carregarArvoreSinapiEmLote, calcularHorasMOeEquipe } = require('../lib/sinapiResolver');
const { autenticar } = require('./auth');

function extrairCamposPermitidos(body) {
  const permitidos = [
    'nome', 'nivel', 'parentId', 'ordem', 'codigoSinapi', 'unidade',
    'quantidade', 'horasTotaisMO', 'jornadaHoras', 'duracaoDias',
    'dataInicio', 'dataFim', 'percentConcluido', 'predecessoras', 'equipe',
  ];
  const dados = {};
  for (const campo of permitidos) {
    if (body[campo] !== undefined) {
      dados[campo] = body[campo];
    }
  }
  if (dados.dataInicio !== undefined) {
    if (!dados.dataInicio) {
      dados.dataInicio = null;
    } else if (typeof dados.dataInicio === 'string' && !dados.dataInicio.includes('T')) {
      dados.dataInicio = new Date(dados.dataInicio + 'T00:00:00.000Z');
    } else {
      dados.dataInicio = new Date(dados.dataInicio);
    }
  }
  if (dados.dataFim !== undefined) {
    if (!dados.dataFim) {
      dados.dataFim = null;
    } else if (typeof dados.dataFim === 'string' && !dados.dataFim.includes('T')) {
      dados.dataFim = new Date(dados.dataFim + 'T00:00:00.000Z');
    } else {
      dados.dataFim = new Date(dados.dataFim);
    }
  }
  return dados;
}

// ─────────────────────────────────────────────
// GET /:orcamentoId — lista tarefas do cronograma
// ─────────────────────────────────────────────
router.get('/:orcamentoId', autenticar, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;
    const orcamentoCheck = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
    if (!orcamentoCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });

    const tarefas = await prisma.cronogramaTarefa.findMany({
      where: { orcamentoId },
      orderBy: [{ ordem: 'asc' }]
    });

    // Limpa predecessoras no formato antigo (ex: "1", "2TI", "3TT")
    // Formato válido tem ponto: "1.1", "2.3TI", "1.2TT+2d"
    const RE_INVALIDA = /^(\d+[A-Za-z]*([+-]\d+d)?|\.\d+[A-Za-z]*([+-]\d+d)?)$/;
    const tarefasLimpas = tarefas.map(t => {
      if (!t.predecessoras) return t;
      const partes = t.predecessoras.split(',').map(p => p.trim()).filter(Boolean);
      const validas = partes.filter(p => !RE_INVALIDA.test(p));
      const novasPred = validas.join(', ') || null;
      return { ...t, predecessoras: novasPred };
    });

    res.json(tarefasLimpas);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar tarefas', details: err.message });
  }
});

// ─────────────────────────────────────────────
// POST /gerar/:orcamentoId — gera cronograma automático
// ─────────────────────────────────────────────
router.post('/gerar/:orcamentoId', autenticar, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;
    const orcamentoCheck = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
    if (!orcamentoCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });

    const { dataInicio, jornadaHoras } = req.body;

    if (!dataInicio) return res.status(400).json({ error: 'dataInicio é obrigatória' });
    if (!jornadaHoras || jornadaHoras <= 0) return res.status(400).json({ error: 'jornadaHoras deve ser maior que zero' });

    // Busca o orçamento com todos os itens
    const orcamento = await prisma.orcamento.findUnique({
      where: { id: orcamentoId },
      include: { itens: { orderBy: { ordem: 'asc' } } }
    });

    if (!orcamento) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const capitulos = orcamento.itens.filter(i => i.nivel === 1);
    const itensNivel3 = orcamento.itens.filter(i => i.nivel === 3);

    // Carrega toda a árvore SINAPI em lote (zero N+1) sem precisar de preços
    const codigosRaiz = itensNivel3.map(i => i.codigo).filter(Boolean);
    const sinapiCache = await carregarArvoreSinapiEmLote(codigosRaiz, { incluirPrecos: false });

    const tarefasParaSalvar = [];
    let dataAtualGrupo = new Date(dataInicio);

    for (let ci = 0; ci < capitulos.length; ci++) {
      const capitulo = capitulos[ci];

      // Busca grupos nível 2 filhos do capítulo
      const gruposDoCapitulo = orcamento.itens.filter(
        i => i.nivel === 2 && i.parentId === capitulo.id
      );
      const idsGrupos = gruposDoCapitulo.map(g => g.id);

      // Busca itens nível 3 filhos dos grupos
      const itensViaNivel2 = itensNivel3.filter(i => idsGrupos.includes(i.parentId));

      // Busca também itens nível 3 ligados diretamente ao capítulo (sem grupo intermediário)
      const itensViaNivel1 = itensNivel3.filter(i => i.parentId === capitulo.id);

      // Une os dois conjuntos sem duplicatas
      const idsJaIncluidos = new Set(itensViaNivel2.map(i => i.id));
      const itensDoCapitulo = [
        ...itensViaNivel2,
        ...itensViaNivel1.filter(i => !idsJaIncluidos.has(i.id))
      ];

      if (itensDoCapitulo.length === 0) continue;

      const capNum = tarefasParaSalvar.length + 1;
      let duracaoTotalCapitulo = 0;
      const tarefasFilhas = [];
      let dataAtualItem = new Date(dataAtualGrupo);

      for (let ii = 0; ii < itensDoCapitulo.length; ii++) {
        const item = itensDoCapitulo[ii];
        const quantidade = Number(item.quantidade) || 1;

        // Calcula horas de MO e equipe padrão em memória (inclui subcomposições)
        let horasTotaisMO = 0;
        let equipe = [];
        if (item.codigo) {
          const calc = calcularHorasMOeEquipe(item.codigo, quantidade, sinapiCache);
          horasTotaisMO = calc.horasTotaisMO;
          equipe = calc.equipe;
        }

        // Fallback: se não encontrou MO nenhuma, usa 8h por unidade
        if (horasTotaisMO === 0) {
          horasTotaisMO = quantidade * 8;
          equipe = [{ funcao: 'Equipe geral', quantidade: 1 }];
        }

        // Calcula duração considerando a equipe (soma das quantidades por função)
        const totalFuncionarios = equipe.reduce((acc, f) => acc + f.quantidade, 0) || 1;
        const duracaoDias = Math.ceil(horasTotaisMO / (jornadaHoras * totalFuncionarios));

        const dataFimItem = new Date(dataAtualItem);
        dataFimItem.setDate(dataFimItem.getDate() + duracaoDias);

        // Predecessora: item anterior do mesmo capítulo (exceto o primeiro)
        const predecessora = ii > 0 ? `${capNum}.${ii}TI` : null;

        tarefasFilhas.push({
          nome: item.descricao || 'Item sem nome',
          codigoSinapi: item.codigo || null,
          unidade: item.unidade || null,
          quantidade,
          horasTotaisMO,
          jornadaHoras,
          duracaoDias,
          dataInicio: new Date(dataAtualItem),
          dataFim: dataFimItem,
          percentConcluido: 0,
          equipe: JSON.stringify(equipe),
          predecessoras: predecessora,
          nivel: 2,
          ordem: ii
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
          jornadaHoras,
          predecessoras: null,
          equipe: null,
          codigoSinapi: null,
          unidade: null,
          quantidade: null,
          horasTotaisMO: null
        },
        filhas: tarefasFilhas
      });

      dataAtualGrupo = new Date(dataFimGrupo);
    }

    // Apaga cronograma anterior e salva o novo em transação com lotes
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

    res.json({ ok: true, total: tarefasCriadas.length, tarefas: tarefasCriadas });
  } catch (err) {
    console.error('Erro ao gerar cronograma:', err);
    res.status(500).json({ error: 'Erro ao gerar cronograma', details: err.message });
  }
});

// ─────────────────────────────────────────────
// PUT /lote/:orcamentoId — salva múltiplas tarefas em uma única transação
// Body: { tarefas: Array<{ id?: string, nome: string, ... }> }
// ─────────────────────────────────────────────
router.put('/lote/:orcamentoId', autenticar, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;
    const orcamentoCheck = await prisma.orcamento.findFirst({
      where: { id: orcamentoId, empresaId },
      select: { id: true },
    });
    if (!orcamentoCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });

    const { tarefas } = req.body;
    if (!Array.isArray(tarefas)) {
      return res.status(400).json({ error: 'Campo "tarefas" deve ser um array' });
    }

    // Valida que todos os IDs informados pertencem a este orçamento
    const idsExistentes = tarefas.map(t => t?.id).filter(Boolean);
    if (idsExistentes.length > 0) {
      const encontradas = await prisma.cronogramaTarefa.findMany({
        where: { id: { in: idsExistentes }, orcamentoId },
        select: { id: true },
      });
      const setEncontradas = new Set(encontradas.map(t => t.id));
      for (const id of idsExistentes) {
        if (!setEncontradas.has(id)) {
          return res.status(403).json({ error: 'Uma ou mais tarefas não pertencem a este orçamento' });
        }
      }
    }

    const salvas = await prisma.$transaction(async (tx) => {
      const resultados = [];
      for (const item of tarefas) {
        if (!item?.nome || !String(item.nome).trim()) {
          throw new Error('Todas as tarefas precisam ter nome preenchido');
        }
        const dados = extrairCamposPermitidos(item);
        if (item.id) {
          const atualizada = await tx.cronogramaTarefa.update({
            where: { id: item.id },
            data: dados,
          });
          resultados.push(atualizada);
        } else {
          const criada = await tx.cronogramaTarefa.create({
            data: { ...dados, orcamentoId, nome: String(item.nome) },
          });
          resultados.push(criada);
        }
      }
      return resultados;
    });

    res.json(salvas);
  } catch (err) {
    console.error('[cronograma PUT /lote]', err);
    res.status(400).json({ error: err.message || 'Erro ao salvar cronograma em lote' });
  }
});

// ─────────────────────────────────────────────
// POST / — cria tarefa manual
// ─────────────────────────────────────────────
router.post('/', autenticar, async (req, res) => {
  try {
    const { orcamentoId, nome } = req.body;
    if (!orcamentoId || !nome) return res.status(400).json({ error: 'orcamentoId e nome são obrigatórios' });

    const orcamentoCheck = await prisma.orcamento.findFirst({
      where: { id: orcamentoId, empresaId: req.empresa.empresaId },
      select: { id: true },
    });
    if (!orcamentoCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });

    const dados = extrairCamposPermitidos(req.body);
    if (dados.parentId) {
      const parentCheck = await prisma.cronogramaTarefa.findFirst({
        where: { id: dados.parentId, orcamentoId },
        select: { id: true },
      });
      if (!parentCheck) return res.status(400).json({ error: 'Tarefa pai inválida para este orçamento' });
    }

    const tarefa = await prisma.cronogramaTarefa.create({
      data: { ...dados, orcamentoId, nome },
    });
    res.status(201).json(tarefa);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao criar tarefa', details: err.message });
  }
});

// ─────────────────────────────────────────────
// PUT /:id — atualiza tarefa
// ─────────────────────────────────────────────
router.put('/:id', autenticar, async (req, res) => {
  try {
    const { id } = req.params;
    const existente = await prisma.cronogramaTarefa.findUnique({
      where: { id },
      include: { orcamento: { select: { empresaId: true } } },
    });
    if (!existente) return res.status(404).json({ error: 'Tarefa não encontrada' });
    if (existente.orcamento.empresaId !== req.empresa.empresaId) {
      return res.status(403).json({ error: 'Acesso negado a esta tarefa' });
    }

    const dados = extrairCamposPermitidos(req.body);
    if (dados.parentId) {
      const parentCheck = await prisma.cronogramaTarefa.findFirst({
        where: { id: dados.parentId, orcamentoId: existente.orcamentoId },
        select: { id: true },
      });
      if (!parentCheck) return res.status(400).json({ error: 'Tarefa pai inválida para este orçamento' });
    }

    const tarefa = await prisma.cronogramaTarefa.update({
      where: { id },
      data: dados,
    });
    res.json(tarefa);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao atualizar tarefa', details: err.message });
  }
});

// ─────────────────────────────────────────────
// DELETE /:id — exclui tarefa
// ─────────────────────────────────────────────
router.delete('/:id', autenticar, async (req, res) => {
  try {
    const existente = await prisma.cronogramaTarefa.findUnique({
      where: { id: req.params.id },
      include: { orcamento: { select: { empresaId: true } } },
    });
    if (!existente) return res.status(404).json({ error: 'Tarefa não encontrada' });
    if (existente.orcamento.empresaId !== req.empresa.empresaId) {
      return res.status(403).json({ error: 'Acesso negado a esta tarefa' });
    }

    await prisma.cronogramaTarefa.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: 'Erro ao excluir tarefa', details: err.message });
  }
});

// ─────────────────────────────────────────────
// GET /:orcamentoId/curva-s — dados para Curva S financeira
// Retorna evolução semanal planejada e realizada (%)
// ─────────────────────────────────────────────
router.get('/:orcamentoId/curva-s', autenticar, async (req, res) => {
  try {
    const { orcamentoId } = req.params;
    const empresaId = req.empresa.empresaId;
    const orcamentoCheck = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
    if (!orcamentoCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });

    // Busca tarefas nível 2 (itens do cronograma) com datas e progresso
    const tarefas = await prisma.cronogramaTarefa.findMany({
      where: { orcamentoId, nivel: 2 },
      select: {
        codigoSinapi: true,
        dataInicio: true,
        dataFim: true,
        duracaoDias: true,
        percentConcluido: true,
        quantidade: true
      }
    });

    // Busca itens nível 3 do orçamento para obter valores financeiros
    const itensOrcamento = await prisma.orcamentoItem.findMany({
      where: { orcamentoId, nivel: 3 },
      select: { codigo: true, total: true, descricao: true }
    });

    // Mapa codigo → lista de valores (pode ter múltiplas ocorrências)
    const itensPorCodigo = {};
    let totalOrcamento = 0;
    for (const item of itensOrcamento) {
      const cod = item.codigo ?? '';
      const val = Number(item.total) || 0;
      totalOrcamento += val;
      if (!cod) continue;
      if (!itensPorCodigo[cod]) itensPorCodigo[cod] = [];
      itensPorCodigo[cod].push(val);
    }

    // Para tarefas com código duplicado no orçamento,
    // usa a média dos valores em vez de somar tudo
    // Isso distribui o valor proporcionalmente entre as tarefas que compartilham o mesmo código
    const contagemCodigo = {};
    for (const tarefa of tarefas) {
      if (tarefa.codigoSinapi) {
        contagemCodigo[tarefa.codigoSinapi] = (contagemCodigo[tarefa.codigoSinapi] ?? 0) + 1;
      }
    }

    // Vincula valor financeiro a cada tarefa
    // Se o código aparece N vezes no cronograma, divide o valor total do código por N
    const tarefasComValor = tarefas.map(t => {
      if (!t.codigoSinapi || !itensPorCodigo[t.codigoSinapi]) {
        return { ...t, valorFinanceiro: 0 };
      }
      const valorTotalCodigo = itensPorCodigo[t.codigoSinapi].reduce((a, b) => a + b, 0);
      const qtdTarefasComCodigo = contagemCodigo[t.codigoSinapi] ?? 1;
      return { ...t, valorFinanceiro: valorTotalCodigo / qtdTarefasComCodigo };
    });

    // Filtra tarefas com datas válidas para o cálculo das semanas
    const tarefasFinais = tarefasComValor.filter(t => t.dataInicio && t.dataFim);

    if (tarefasFinais.length === 0) {
      return res.json({ semanas: [], totalOrcamento });
    }

    // Determina intervalo total do cronograma
    const minDate = tarefasFinais.reduce((m, t) => {
      const d = new Date(t.dataInicio);
      return d < m ? d : m;
    }, new Date(tarefasFinais[0].dataInicio));

    const maxDate = tarefasFinais.reduce((m, t) => {
      const d = new Date(t.dataFim);
      return d > m ? d : m;
    }, new Date(tarefasFinais[0].dataFim));

    // Gera semanas (segunda-feira de cada semana)
    const semanas = [];
    const start = new Date(minDate);
    // Recua para a segunda-feira da semana
    const dia = start.getDay();
    const diff = dia === 0 ? -6 : 1 - dia;
    start.setDate(start.getDate() + diff);
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(maxDate);
    end.setUTCHours(23, 59, 59, 999);

    let cursor = new Date(start);
    while (cursor <= end) {
      semanas.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 7);
    }

    // Para cada semana, calcula valor planejado e realizado acumulados
    const resultSemanas = semanas.map(semanaInicio => {
      const semanaFim = new Date(semanaInicio);
      semanaFim.setDate(semanaFim.getDate() + 6);
      semanaFim.setUTCHours(23, 59, 59, 999);

      let planejadoSemana = 0;
      let realizadoSemana = 0;

      for (const tarefa of tarefasFinais) {
        const tInicio = new Date(tarefa.dataInicio);
        const tFim = new Date(tarefa.dataFim);
        const duracaoTotal = Math.max(1, (tFim - tInicio) / 86400000);

        // Intersecção da tarefa com a semana atual
        const sobrepostoInicio = tInicio > semanaInicio ? tInicio : semanaInicio;
        const sobrepostoFim = tFim < semanaFim ? tFim : semanaFim;

        if (sobrepostoInicio <= sobrepostoFim) {
          const diasSobrepostos = Math.max(0, (sobrepostoFim - sobrepostoInicio) / 86400000);
          const fracao = diasSobrepostos / duracaoTotal;
          planejadoSemana += tarefa.valorFinanceiro * fracao;

          const pct = (Number(tarefa.percentConcluido) || 0) / 100;
          realizadoSemana += tarefa.valorFinanceiro * fracao * pct;
        }
      }

      return {
        semana: semanaInicio.toISOString().slice(0, 10),
        planejado: Math.round(planejadoSemana * 100) / 100,
        realizado: Math.round(realizadoSemana * 100) / 100
      };
    });

    // Converte para acumulado e percentual
    let acumPlanejado = 0;
    let acumRealizado = 0;
    const semanasAcumuladas = resultSemanas.map(s => {
      acumPlanejado += s.planejado;
      acumRealizado += s.realizado;
      return {
        semana: s.semana,
        planejado: Math.round(acumPlanejado * 100) / 100,
        realizado: Math.round(acumRealizado * 100) / 100,
        pctPlanejado: totalOrcamento > 0 ? Math.min(100, Math.round((acumPlanejado / totalOrcamento) * 10000) / 100) : 0,
        pctRealizado: totalOrcamento > 0 ? Math.min(100, Math.round((acumRealizado / totalOrcamento) * 10000) / 100) : 0
      };
    });

    res.json({ semanas: semanasAcumuladas, totalOrcamento });
  } catch (err) {
    console.error('Erro ao calcular curva S:', err);
    res.status(500).json({ error: 'Erro ao calcular curva S', details: err.message });
  }
});

module.exports = router;
