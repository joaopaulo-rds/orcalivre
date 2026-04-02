const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { autenticar } = require('./auth');

// ─────────────────────────────────────────────
// FUNÇÃO AUXILIAR — calcula horas de MO recursivamente
// Entra na composição, soma MO direta + MO das subcomposições
// coeficientePai = multiplicador acumulado dos níveis acima
// visitados = Set para evitar loop infinito em composições circulares
// ─────────────────────────────────────────────
async function calcularHorasMO(codigoSinapi, quantidade, jornadaHoras, visitados = new Set()) {
  if (visitados.has(codigoSinapi)) return 0;
  visitados.add(codigoSinapi);

  const composicao = await prisma.composicao.findFirst({
    where: { codigoSinapi, ativo: true },
    include: { itens: true }
  });

  if (!composicao) return 0;

  let horasTotais = 0;

  for (const item of composicao.itens) {
    const coef = Number(item.coeficiente);

    if (item.itemTipo === 'INSUMO') {
      // Verifica se é mão de obra pela descrição
      const desc = (item.itemDescricao || '').toUpperCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // remove acentos

      const naoEhPessoa = [
        'EPI', 'FERRAMENTA', 'MATERIAL', 'CIMENTO', 'AREIA',
        'BRITA', 'TINTA', 'TUBO', 'FIO', 'CABO', 'TIJOLO',
        'BLOCO', 'TELHA', 'VERGALHAO', 'ACO', 'MADEIRA',
        'COMPENSADO', 'PREGO', 'PARAFUSO', 'COLA', 'MASSA',
        'ARGAMASSA', 'CONCRETO', 'IMPERMEABILIZANTE'
      ].some(termo => desc.startsWith(termo));

      const ehMO = !naoEhPessoa && [
        'PEDREIRO', 'SERVENTE', 'AJUDANTE', 'CARPINTEIRO',
        'ENCANADOR', 'ELETRICISTA', 'PINTOR', 'ARMADOR',
        'OPERADOR', 'MESTRE', 'TECNICO', 'ENGENHEIRO',
        'AUXILIAR', 'OFICIAL', 'MEIO OFICIAL', 'MAO DE OBRA',
        'MONTADOR', 'SOLDADOR', 'IMPERMEABILIZADOR', 'AZULEJISTA',
        'GESSEIRO', 'SERRALHEIRO', 'MARMORISTA', 'VIDRACEIRO',
        'MOTORISTA', 'VIGIA', 'APONTADOR', 'TOPOGRAFO',
        'BOMBEIRO', 'ENCARREGADO'
      ].some(termo => desc.includes(termo));

      if (ehMO) {
        horasTotais += coef * quantidade;
      }

    } else if (item.itemTipo === 'COMPOSICAO') {
      // Entra na subcomposição recursivamente
      // A quantidade da subcomposição = coeficiente × quantidade do pai
      const horasSubcomp = await calcularHorasMO(
        item.itemCodigo,
        coef * quantidade,
        jornadaHoras,
        new Set(visitados) // cópia do Set para não contaminar outros ramos
      );
      horasTotais += horasSubcomp;
    }
  }

  return horasTotais;
}

// ─────────────────────────────────────────────
// FUNÇÃO AUXILIAR — monta equipe padrão a partir da composição
// Retorna JSON com as funções de MO encontradas e quantidade 1 cada
// ─────────────────────────────────────────────
async function montarEquipePadrao(codigoSinapi, visitados = new Set()) {
  if (visitados.has(codigoSinapi)) return [];
  visitados.add(codigoSinapi);

  const composicao = await prisma.composicao.findFirst({
    where: { codigoSinapi, ativo: true },
    include: { itens: true }
  });

  if (!composicao) return [];

  const funcoes = new Map(); // chave = descrição normalizada, valor = { funcao, quantidade }

  for (const item of composicao.itens) {
    if (item.itemTipo === 'INSUMO') {
      const desc = (item.itemDescricao || '').toUpperCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      const naoEhPessoa = [
        'EPI', 'FERRAMENTA', 'MATERIAL', 'CIMENTO', 'AREIA',
        'BRITA', 'TINTA', 'TUBO', 'FIO', 'CABO', 'TIJOLO',
        'BLOCO', 'TELHA', 'VERGALHAO', 'ACO', 'MADEIRA',
        'COMPENSADO', 'PREGO', 'PARAFUSO', 'COLA', 'MASSA',
        'ARGAMASSA', 'CONCRETO', 'IMPERMEABILIZANTE'
      ].some(termo => desc.startsWith(termo));

      const ehMO = !naoEhPessoa && [
        'PEDREIRO', 'SERVENTE', 'AJUDANTE', 'CARPINTEIRO',
        'ENCANADOR', 'ELETRICISTA', 'PINTOR', 'ARMADOR',
        'OPERADOR', 'MESTRE', 'TECNICO', 'ENGENHEIRO',
        'AUXILIAR', 'OFICIAL', 'MEIO OFICIAL', 'MAO DE OBRA',
        'MONTADOR', 'SOLDADOR', 'IMPERMEABILIZADOR', 'AZULEJISTA',
        'GESSEIRO', 'SERRALHEIRO', 'MARMORISTA', 'VIDRACEIRO',
        'MOTORISTA', 'VIGIA', 'APONTADOR', 'TOPOGRAFO',
        'BOMBEIRO', 'ENCARREGADO'
      ].some(termo => desc.includes(termo));

      if (ehMO) {
        const nomeFuncao = item.itemDescricao; // mantém original com acentos
        if (!funcoes.has(desc)) {
          funcoes.set(desc, { funcao: nomeFuncao, quantidade: 1 });
        }
      }

    } else if (item.itemTipo === 'COMPOSICAO') {
      const subFuncoes = await montarEquipePadrao(item.itemCodigo, new Set(visitados));
      for (const sf of subFuncoes) {
        const key = sf.funcao.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!funcoes.has(key)) {
          funcoes.set(key, sf);
        }
      }
    }
  }

  return Array.from(funcoes.values());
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

      let duracaoTotalCapitulo = 0;
      const tarefasFilhas = [];
      let dataAtualItem = new Date(dataAtualGrupo);

      for (let ii = 0; ii < itensDoCapitulo.length; ii++) {
        const item = itensDoCapitulo[ii];
        const quantidade = Number(item.quantidade) || 1;

        // Calcula horas de MO recursivamente (inclui subcomposições)
        let horasTotaisMO = 0;
        if (item.codigo) {
          horasTotaisMO = await calcularHorasMO(item.codigo, quantidade, jornadaHoras);
        }

        // Monta equipe padrão com as funções encontradas
        let equipe = [];
        if (item.codigo) {
          equipe = await montarEquipePadrao(item.codigo);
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
        const predecessora = ii > 0 ? String(ii) : null; // índice relativo, resolvido no frontend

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
          ordem: ci,
          duracaoDias: duracaoTotalCapitulo,
          dataInicio: new Date(dataAtualGrupo),
          dataFim: dataFimGrupo,
          percentConcluido: 0,
          jornadaHoras,
          predecessoras: ci > 0 ? String(ci - 1) : null,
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

    // Apaga cronograma anterior e salva o novo
    await prisma.cronogramaTarefa.deleteMany({ where: { orcamentoId } });

    const tarefasCriadas = [];
    for (const bloco of tarefasParaSalvar) {
      const grupo = await prisma.cronogramaTarefa.create({
        data: { ...bloco.grupo, orcamentoId }
      });
      tarefasCriadas.push(grupo);

      for (const filha of bloco.filhas) {
        const tarefa = await prisma.cronogramaTarefa.create({
          data: { ...filha, orcamentoId, parentId: grupo.id }
        });
        tarefasCriadas.push(tarefa);
      }
    }

    res.json({ ok: true, total: tarefasCriadas.length, tarefas: tarefasCriadas });
  } catch (err) {
    console.error('Erro ao gerar cronograma:', err);
    res.status(500).json({ error: 'Erro ao gerar cronograma', details: err.message });
  }
});

// ─────────────────────────────────────────────
// POST / — cria tarefa manual
// ─────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { orcamentoId, nome, ...resto } = req.body;
    if (!orcamentoId || !nome) return res.status(400).json({ error: 'orcamentoId e nome são obrigatórios' });

    const dados = { ...resto };
    if (dados.dataInicio && !dados.dataInicio.includes('T')) {
      dados.dataInicio = new Date(dados.dataInicio + 'T00:00:00.000Z');
    } else if (dados.dataInicio) {
      dados.dataInicio = new Date(dados.dataInicio);
    }
    if (dados.dataFim && !dados.dataFim.includes('T')) {
      dados.dataFim = new Date(dados.dataFim + 'T00:00:00.000Z');
    } else if (dados.dataFim) {
      dados.dataFim = new Date(dados.dataFim);
    }

    const tarefa = await prisma.cronogramaTarefa.create({
      data: { orcamentoId, nome, ...dados }
    });
    res.status(201).json(tarefa);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao criar tarefa', details: err.message });
  }
});

// ─────────────────────────────────────────────
// PUT /:id — atualiza tarefa
// ─────────────────────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const dados = { ...req.body };

    if (dados.dataInicio && !dados.dataInicio.includes('T')) {
      dados.dataInicio = new Date(dados.dataInicio + 'T00:00:00.000Z');
    } else if (dados.dataInicio) {
      dados.dataInicio = new Date(dados.dataInicio);
    }
    if (dados.dataFim && !dados.dataFim.includes('T')) {
      dados.dataFim = new Date(dados.dataFim + 'T00:00:00.000Z');
    } else if (dados.dataFim) {
      dados.dataFim = new Date(dados.dataFim);
    }

    const tarefa = await prisma.cronogramaTarefa.update({
      where: { id },
      data: dados
    });
    res.json(tarefa);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao atualizar tarefa', details: err.message });
  }
});

// ─────────────────────────────────────────────
// DELETE /:id — exclui tarefa
// ─────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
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
