const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');
const { gerarCronogramaAutomatico } = require('../services/cronogramaService');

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
    const resultado = await gerarCronogramaAutomatico(
      req.empresa.empresaId,
      req.params.orcamentoId,
      req.body
    );
    res.json({ ok: true, total: resultado.total, tarefas: resultado.tarefas });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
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
        nome: true,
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
      select: { id: true, codigo: true, total: true, descricao: true }
    });

    const normNome = (v) => String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

    let totalOrcamento = 0;
    const itensDisponiveis = itensOrcamento.map(it => {
      const val = Number(it.total) || 0;
      totalOrcamento += val;
      return {
        id: it.id,
        codigo: it.codigo ? String(it.codigo).trim() : '',
        nomeNorm: normNome(it.descricao),
        valor: val,
        usado: false,
      };
    });

    // 1º passe: casamento exato 1-para-1 por (código, descrição normalizada)
    // Evita misturar itens SINAPI e GOINFRA com o mesmo número de código
    const tarefasComValor = tarefas.map(t => {
      const cod = t.codigoSinapi ? String(t.codigoSinapi).trim() : '';
      const nm = normNome(t.nome);
      if (cod && nm) {
        const matchExato = itensDisponiveis.find(i => !i.usado && i.codigo === cod && i.nomeNorm === nm);
        if (matchExato) {
          matchExato.usado = true;
          return { ...t, valorFinanceiro: matchExato.valor };
        }
      }
      return { ...t, valorFinanceiro: null };
    });

    // 2º passe (fallback): divisão proporcional por código entre tarefas não casadas
    const itensPorCodigoRestantes = {};
    for (const i of itensDisponiveis) {
      if (i.usado || !i.codigo) continue;
      if (!itensPorCodigoRestantes[i.codigo]) itensPorCodigoRestantes[i.codigo] = 0;
      itensPorCodigoRestantes[i.codigo] += i.valor;
    }

    const contagemCodigoRestante = {};
    for (const t of tarefasComValor) {
      if (t.valorFinanceiro !== null || !t.codigoSinapi) continue;
      const cod = String(t.codigoSinapi).trim();
      contagemCodigoRestante[cod] = (contagemCodigoRestante[cod] ?? 0) + 1;
    }

    for (const t of tarefasComValor) {
      if (t.valorFinanceiro !== null) continue;
      const cod = t.codigoSinapi ? String(t.codigoSinapi).trim() : '';
      if (!cod || itensPorCodigoRestantes[cod] === undefined) {
        t.valorFinanceiro = 0;
      } else {
        t.valorFinanceiro = itensPorCodigoRestantes[cod] / (contagemCodigoRestante[cod] ?? 1);
      }
    }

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
