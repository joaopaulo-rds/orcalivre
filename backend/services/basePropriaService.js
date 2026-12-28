'use strict';
// services/basePropriaService.js — Regras de negócio compartilhadas da Base Própria (BP-XXXX)
const prisma = require('../lib/prisma');
const { correspondePalavras } = require('../lib/busca');
const { normalizarBaseOrigem } = require('../lib/baseOrigem');
const { criarErro } = require('./domainError');
const { resolverPrecoGoinfra } = require('./goinfraService');
const { resolverPrecoCodigo } = require('./sinapiService');

const TIPOS_INSUMO_VALIDOS = new Set(['MATERIAL', 'MAO_DE_OBRA', 'EQUIPAMENTO', 'SERVICO', 'OUTROS']);

async function gerarCodigoBasePropria(empresaId, tx = prisma) {
  const contador = await tx.contadorBasePropria.upsert({
    where: { empresaId },
    update: { contador: { increment: 1 } },
    create: { empresaId, contador: 1 },
  });
  return `BP-${String(contador.contador).padStart(4, '0')}`;
}

async function listarBasePropria(empresaId, { busca, page = 1, limit = 20 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Math.min(100, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const where = { empresaId };

  let composicoes;
  let total;

  if (busca && String(busca).trim()) {
    const todas = await prisma.basePropiaComposicao.findMany({
      where,
      orderBy: { criadoEm: 'desc' },
      include: { insumos: { orderBy: { descricao: 'asc' } } },
    });
    const filtradas = todas.filter(c =>
      correspondePalavras([c.descricao, c.codigo], busca)
    );
    total = filtradas.length;
    composicoes = filtradas.slice(skip, skip + limitNum);
  } else {
    [composicoes, total] = await Promise.all([
      prisma.basePropiaComposicao.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { criadoEm: 'desc' },
        include: { insumos: { orderBy: { descricao: 'asc' } } },
      }),
      prisma.basePropiaComposicao.count({ where }),
    ]);
  }

  return {
    composicoes,
    total,
    page: pageNum,
    totalPages: Math.ceil(total / limitNum),
  };
}

async function detalharBasePropria(empresaId, idOuCodigo) {
  const chave = String(idOuCodigo || '').trim();
  if (!chave) return null;

  const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chave);
  const where = ehUuid
    ? { id: chave, empresaId }
    : { codigo: chave.toUpperCase(), empresaId };

  return prisma.basePropiaComposicao.findFirst({
    where,
    include: { insumos: { orderBy: { descricao: 'asc' } } },
  });
}

async function criarComposicaoBasePropria(
  empresaId,
  { descricao, unidade, precoUnitario, observacoes, insumos, desonerado = false, uf = 'GO' } = {}
) {
  const descLimpa = typeof descricao === 'string' ? descricao.trim() : '';
  const unidLimpa = typeof unidade === 'string' ? unidade.trim() : '';
  if (!descLimpa || !unidLimpa) {
    throw criarErro(400, 'Descrição e unidade são obrigatórios');
  }

  const listaInsumos = [];
  if (Array.isArray(insumos)) {
    for (let idx = 0; idx < insumos.length; idx++) {
      const ins = insumos[idx] || {};
      const baseIns = normalizarBaseOrigem(ins.baseOrigem ?? ins.origem);
      const codIns = ins.codigo && String(ins.codigo).trim() ? String(ins.codigo).trim() : null;

      let d = typeof ins.descricao === 'string' ? ins.descricao.trim() : '';
      let u = typeof ins.unidade === 'string' ? ins.unidade.trim() : '';
      let pRaw = ins.precoUnitario;
      let tipoRaw = typeof ins.tipo === 'string' ? ins.tipo.trim().toUpperCase() : '';

      const precisaResolver = !d || !u || pRaw === undefined || pRaw === null || pRaw === '';
      if (baseIns === 'GOINFRA' && codIns && precisaResolver) {
        const ref = await resolverPrecoGoinfra(codIns, { desonerado });
        if (!ref) {
          throw criarErro(400, `Insumo/serviço GOINFRA "${codIns}" (posição ${idx + 1}) não encontrado na tabela ativa.`);
        }
        if (!d) d = ref.descricao;
        if (!u) u = ref.unidade || 'UN';
        if (pRaw === undefined || pRaw === null || pRaw === '') pRaw = ref.precoUnitario ?? 0;
        if (!tipoRaw) tipoRaw = ref.tipoGoinfra === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL';
      } else if (baseIns === 'SINAPI' && codIns && precisaResolver) {
        const ref = await resolverPrecoCodigo(codIns, { uf, desonerado, empresaId });
        if (!ref) {
          throw criarErro(400, `Insumo/serviço SINAPI "${codIns}" (posição ${idx + 1}) não encontrado.`);
        }
        if (!d) d = ref.descricao;
        if (!u) u = ref.unidade || 'UN';
        if (pRaw === undefined || pRaw === null || pRaw === '') pRaw = ref.precoUnitario ?? 0;
      }

      if (!d || !u) {
        throw criarErro(400, `Insumo na posição ${idx + 1} precisa de descrição e unidade`);
      }
      const coef = Number(ins.coeficiente ?? 1);
      const pUnit = Number(pRaw ?? 0);
      if (!Number.isFinite(coef) || coef < 0) {
        throw criarErro(400, `Coeficiente inválido no insumo "${d}"`);
      }
      if (!Number.isFinite(pUnit) || pUnit < 0) {
        throw criarErro(400, `Preço unitário inválido no insumo "${d}"`);
      }
      const tipo = TIPOS_INSUMO_VALIDOS.has(tipoRaw) ? tipoRaw : 'MATERIAL';
      listaInsumos.push({
        codigo: codIns,
        descricao: d,
        unidade: u,
        coeficiente: coef,
        precoUnitario: pUnit,
        tipo,
      });
    }
  }

  let precoFinal = precoUnitario !== undefined && precoUnitario !== null && precoUnitario !== ''
    ? Number(precoUnitario)
    : 0;
  if (!Number.isFinite(precoFinal) || precoFinal < 0) {
    throw criarErro(400, 'precoUnitario deve ser um número >= 0');
  }

  if (listaInsumos.length > 0 && precoFinal === 0) {
    const soma = listaInsumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0);
    precoFinal = Math.round(soma * 100) / 100;
  }

  return prisma.$transaction(async (tx) => {
    const codigoGerado = await gerarCodigoBasePropria(empresaId, tx);
    return tx.basePropiaComposicao.create({
      data: {
        empresaId,
        codigo: codigoGerado,
        descricao: descLimpa,
        unidade: unidLimpa,
        precoUnitario: precoFinal,
        observacoes: observacoes && String(observacoes).trim() ? String(observacoes).trim() : null,
        ...(listaInsumos.length > 0 && {
          insumos: {
            create: listaInsumos,
          },
        }),
      },
      include: { insumos: { orderBy: { descricao: 'asc' } } },
    });
  });
}

module.exports = {
  gerarCodigoBasePropria,
  listarBasePropria,
  detalharBasePropria,
  criarComposicaoBasePropria,
};
