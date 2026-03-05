'use strict';
// routes/cub.js — Calculadora CUB / Relatório 5
const express  = require('express');
const prisma   = require('../lib/prisma');
const { parseCub } = require('../src/services/cubParser');

const router = express.Router();

// ─── Helpers ─────────────────────────────────────────────────

/** Converte Decimal Prisma → number */
function toNum(d) { return parseFloat(String(d)); }

/** Valida e constrói uma Date UTC para o 1º dia do mês */
function mesAnoParaDate(mes, ano) {
  const m = parseInt(mes, 10);
  const a = parseInt(ano, 10);
  if (!m || m < 1 || m > 12 || !a || a < 2000 || a > 2100) return null;
  return new Date(Date.UTC(a, m - 1, 1));
}

// ─── GET /api/cub/projetos-padrao ────────────────────────────
// Lista todos os projetos-padrão ABNT cadastrados no banco.
router.get('/projetos-padrao', async (req, res) => {
  try {
    const projetos = await prisma.cubProjetoPadrao.findMany({
      where:   { ativo: true },
      orderBy: { codigo: 'asc' },
      select: {
        id: true, codigo: true, nome: true,
        categoria: true, padrao: true,
        numPavimentos: true, areaProjeto: true, descricao: true,
      },
    });

    res.json(projetos.map(p => ({
      ...p,
      areaProjeto: p.areaProjeto !== null ? toNum(p.areaProjeto) : null,
    })));
  } catch (err) {
    console.error('[cub] projetos-padrao:', err);
    res.status(500).json({ error: 'Erro ao listar projetos-padrão' });
  }
});

// ─── GET /api/cub/valores ────────────────────────────────────
// Retorna todos os valores CUB de um estado/período.
// Query: estado (obrigatório), ano (obrigatório), mes (obrigatório),
//        desonerado (opcional — se omitido, retorna ambas as modalidades)
router.get('/valores', async (req, res) => {
  try {
    const { estado, ano, mes, desonerado } = req.query;

    if (!estado || !ano || !mes) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, ano, mes' });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const where = {
      estado:       estado.toUpperCase(),
      mesReferencia: mesRef,
    };
    if (desonerado !== undefined) {
      where.desonerado = desonerado === 'true';
    }

    const valores = await prisma.cubValor.findMany({
      where,
      include: { projetoPadrao: { select: { codigo: true, nome: true, categoria: true, padrao: true, areaProjeto: true } } },
      orderBy: [{ projetoPadrao: { codigo: 'asc' } }, { desonerado: 'asc' }],
    });

    res.json(valores.map(v => ({
      id:                      v.id,
      estado:                  v.estado,
      mesReferencia:           v.mesReferencia,
      desonerado:              v.desonerado,
      fonte:                   v.fonte,
      projetoPadrao:           {
        ...v.projetoPadrao,
        areaProjeto: v.projetoPadrao.areaProjeto !== null ? toNum(v.projetoPadrao.areaProjeto) : null,
      },
      materiais:               toNum(v.materiais),
      maoDeObra:               toNum(v.maoDeObra),
      despesasAdministrativas: toNum(v.despesasAdministrativas),
      equipamentos:            toNum(v.equipamentos),
      cubTotal:                toNum(v.cubTotal),
    })));
  } catch (err) {
    console.error('[cub] valores:', err);
    res.status(500).json({ error: 'Erro ao buscar valores CUB' });
  }
});

// ─── GET /api/cub/valor/:sigla ───────────────────────────────
// Retorna o CUB de um projeto específico.
// Params: :sigla (ex: R1-N)
// Query:  estado, ano, mes, desonerado (obrigatórios)
router.get('/valor/:sigla', async (req, res) => {
  try {
    const { sigla } = req.params;
    const { estado, ano, mes, desonerado } = req.query;

    if (!estado || !ano || !mes || desonerado === undefined) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, ano, mes, desonerado' });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const projeto = await prisma.cubProjetoPadrao.findUnique({
      where: { codigo: sigla.toUpperCase() },
    });
    if (!projeto) {
      return res.status(404).json({ error: `Projeto-padrão "${sigla}" não encontrado` });
    }

    const valor = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado:          estado.toUpperCase(),
          mesReferencia:   mesRef,
          projetoPadraoId: projeto.id,
          desonerado:      desonerado === 'true',
        },
      },
    });

    if (!valor) {
      return res.status(404).json({
        error: `CUB não encontrado para ${sigla} / ${estado.toUpperCase()} / ${mes}/${ano} / desonerado=${desonerado}`,
      });
    }

    res.json({
      sigla:                   projeto.codigo,
      nome:                    projeto.nome,
      estado:                  valor.estado,
      mesReferencia:           valor.mesReferencia,
      desonerado:              valor.desonerado,
      materiais:               toNum(valor.materiais),
      maoDeObra:               toNum(valor.maoDeObra),
      despesasAdministrativas: toNum(valor.despesasAdministrativas),
      equipamentos:            toNum(valor.equipamentos),
      cubTotal:                toNum(valor.cubTotal),
      areaProjeto:             projeto.areaProjeto !== null ? toNum(projeto.areaProjeto) : null,
    });
  } catch (err) {
    console.error('[cub] valor/:sigla:', err);
    res.status(500).json({ error: 'Erro ao buscar valor CUB' });
  }
});

// ─── POST /api/cub/calcular ──────────────────────────────────
// Calcula o custo estimado da obra com base no CUB + BDI.
// Body: { sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano }
router.post('/calcular', async (req, res) => {
  try {
    const { sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano } = req.body;

    if (!sigla || !estado || area == null || areaEquivalente == null || bdi == null || desonerado == null || !mes || !ano) {
      return res.status(400).json({
        error: 'Campos obrigatórios: sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano',
      });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const projeto = await prisma.cubProjetoPadrao.findUnique({
      where: { codigo: sigla.toUpperCase() },
    });
    if (!projeto) {
      return res.status(404).json({ error: `Projeto-padrão "${sigla}" não encontrado` });
    }

    const valor = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado:          estado.toUpperCase(),
          mesReferencia:   mesRef,
          projetoPadraoId: projeto.id,
          desonerado:      Boolean(desonerado),
        },
      },
    });
    if (!valor) {
      return res.status(404).json({
        error: `CUB não disponível para ${sigla} / ${estado.toUpperCase()} / ${mes}/${ano}`,
      });
    }

    const cubUnitario   = toNum(valor.cubTotal);
    const areaCal       = parseFloat(areaEquivalente);
    // Normaliza BDI: aceita tanto 25 (%) quanto 0.25 (fração decimal)
    // Valores < 1 são tratados como fração e convertidos para percentual
    let bdiPct = parseFloat(bdi);
    if (bdiPct > 0 && bdiPct < 1) bdiPct = bdiPct * 100;

    if (isNaN(areaCal) || areaCal <= 0) {
      return res.status(400).json({ error: 'areaEquivalente deve ser um número positivo' });
    }
    if (isNaN(bdiPct) || bdiPct < 0 || bdiPct > 100) {
      return res.status(400).json({ error: 'BDI deve estar entre 0 e 100' });
    }

    // Decompõe o CUB total nas 4 composições proporcionalmente à área
    const mat  = toNum(valor.materiais);
    const mdo  = toNum(valor.maoDeObra);
    const desp = toNum(valor.despesasAdministrativas);
    const equi = toNum(valor.equipamentos);

    const materiaisTotal  = arredondar(mat  * areaCal);
    const maoDeObraTotal  = arredondar(mdo  * areaCal);
    const despesasTotal   = arredondar(desp * areaCal);
    const equipamentosTotal = arredondar(equi * areaCal);

    const subtotal  = arredondar(cubUnitario * areaCal);
    const bdiValor  = arredondar(subtotal * bdiPct / 100);
    const total     = arredondar(subtotal + bdiValor);

    res.json({
      materiais:       materiaisTotal,
      maoDeObra:       maoDeObraTotal,
      despesasAdm:     despesasTotal,
      equipamentos:    equipamentosTotal,
      subtotal,
      bdiValor,
      total,
      cubUtilizado:    cubUnitario,
      areaEquivalente: areaCal,
    });
  } catch (err) {
    console.error('[cub] calcular:', err);
    res.status(500).json({ error: 'Erro ao calcular estimativa CUB' });
  }
});

function arredondar(n) { return Math.round(n * 100) / 100; }

// ─── POST /api/cub/salvar-resultado ──────────────────────────
// Salva uma estimativa CUB em CalculadoraResultado.
// Body: { tipoObra, estado, sigla, areaM2, cubUnitario, fatorCorrecao,
//         valorEstimado, orcamentoId, parametros }
router.post('/salvar-resultado', async (req, res) => {
  try {
    const {
      tipoObra, estado, sigla, areaM2, cubUnitario,
      fatorCorrecao, valorEstimado, orcamentoId, parametros,
    } = req.body;

    if (!tipoObra || !estado || areaM2 == null || cubUnitario == null || valorEstimado == null) {
      return res.status(400).json({
        error: 'Campos obrigatórios: tipoObra, estado, areaM2, cubUnitario, valorEstimado',
      });
    }

    // Valida enum TipoObra
    const tiposValidos = ['GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO'];
    if (!tiposValidos.includes(tipoObra)) {
      return res.status(400).json({ error: `tipoObra inválido. Use: ${tiposValidos.join(', ')}` });
    }

    let projetoPadraoId = null;
    if (sigla) {
      const projeto = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: sigla.toUpperCase() } });
      projetoPadraoId = projeto?.id ?? null;
    }

    const resultado = await prisma.calculadoraResultado.create({
      data: {
        tipoObra,
        estado:          estado.toUpperCase(),
        projetoPadraoId,
        areaM2:          parseFloat(areaM2),
        cubUnitario:     parseFloat(cubUnitario),
        fatorCorrecao:   fatorCorrecao != null ? parseFloat(fatorCorrecao) : 1,
        valorEstimado:   parseFloat(valorEstimado),
        orcamentoId:     orcamentoId ?? null,
        parametros:      parametros ?? null,
      },
    });

    res.status(201).json({
      ...resultado,
      areaM2:        toNum(resultado.areaM2),
      cubUnitario:   toNum(resultado.cubUnitario),
      fatorCorrecao: toNum(resultado.fatorCorrecao),
      valorEstimado: toNum(resultado.valorEstimado),
    });
  } catch (err) {
    // Conflito de orcamentoId único
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Este orçamento já possui uma estimativa CUB salva' });
    }
    console.error('[cub] salvar-resultado:', err);
    res.status(500).json({ error: 'Erro ao salvar resultado' });
  }
});

// ─── POST /api/cub/importar ──────────────────────────────────
// Importa valores CUB a partir do texto do Relatório 5.
// Body: { conteudo: string, estado?, mes?, ano?, desonerado? }
// Os campos opcionais sobrescrevem o que o parser detectar no texto.
router.post('/importar', async (req, res) => {
  try {
    const { conteudo, estado: estadoOverride, mes, ano, desonerado: desoneradoOverride } = req.body;

    if (!conteudo || typeof conteudo !== 'string' || conteudo.trim().length === 0) {
      return res.status(400).json({ error: 'Campo "conteudo" é obrigatório (texto do Relatório 5)' });
    }

    const dados = parseCub(conteudo);

    // Overrides opcionais
    if (estadoOverride) dados.estado = estadoOverride.toUpperCase();
    if (mes && ano) {
      const d = mesAnoParaDate(mes, ano);
      if (!d) return res.status(400).json({ error: 'Mês ou ano inválidos' });
      dados.mesReferencia = d;
    }
    if (desoneradoOverride !== undefined) dados.desonerado = Boolean(desoneradoOverride);

    if (!dados.estado)        return res.status(422).json({ error: 'Estado (UF) não detectado no conteúdo' });
    if (!dados.mesReferencia) return res.status(422).json({ error: 'Mês/ano de referência não detectado' });
    if (dados.registros.length === 0) return res.status(422).json({ error: 'Nenhum dado de projeto encontrado no conteúdo' });

    let inseridos = 0, atualizados = 0, ignorados = 0;
    const detalhes = [];

    for (const reg of dados.registros) {
      const projeto = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: reg.codigo } });

      if (!projeto) {
        ignorados++;
        detalhes.push({ codigo: reg.codigo, acao: 'ignorado', motivo: 'código não encontrado' });
        continue;
      }

      const chave = {
        estado:          dados.estado,
        mesReferencia:   dados.mesReferencia,
        projetoPadraoId: projeto.id,
        desonerado:      dados.desonerado,
      };

      const payload = {
        materiais:               reg.materiais,
        maoDeObra:               reg.maoDeObra,
        despesasAdministrativas: reg.despesasAdministrativas,
        equipamentos:            reg.equipamentos,
        cubTotal:                reg.cubTotal,
        fonte:                   dados.fonte,
      };

      const existente = await prisma.cubValor.findUnique({
        where: { estado_mesReferencia_projetoPadraoId_desonerado: chave },
      });

      if (existente) {
        await prisma.cubValor.update({ where: { id: existente.id }, data: payload });
        atualizados++;
        detalhes.push({ codigo: reg.codigo, acao: 'atualizado', cubTotal: reg.cubTotal });
      } else {
        await prisma.cubValor.create({ data: { ...chave, ...payload } });
        inseridos++;
        detalhes.push({ codigo: reg.codigo, acao: 'inserido', cubTotal: reg.cubTotal });
      }
    }

    res.status(200).json({
      estado:       dados.estado,
      mesReferencia: dados.mesReferencia,
      desonerado:   dados.desonerado,
      inseridos,
      atualizados,
      ignorados,
      detalhes,
    });
  } catch (err) {
    console.error('[cub] importar:', err);
    res.status(500).json({ error: 'Erro ao importar dados CUB' });
  }
});

// ─── GET /api/cub/estados-disponiveis ────────────────────────
// Lista estados e períodos que têm dados importados no banco.
router.get('/estados-disponiveis', async (req, res) => {
  try {
    // Agrupa por estado + mesReferencia + desonerado
    const grupos = await prisma.cubValor.groupBy({
      by:      ['estado', 'mesReferencia', 'desonerado'],
      _count:  { id: true },
      orderBy: [{ estado: 'asc' }, { mesReferencia: 'desc' }],
    });

    res.json(grupos.map(g => ({
      estado:        g.estado,
      mesReferencia: g.mesReferencia,
      desonerado:    g.desonerado,
      totalProjetos: g._count.id,
    })));
  } catch (err) {
    console.error('[cub] estados-disponiveis:', err);
    res.status(500).json({ error: 'Erro ao listar estados disponíveis' });
  }
});

module.exports = router;
