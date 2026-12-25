'use strict';
// services/clientesService.js — Regras de negócio compartilhadas de clientes
const prisma = require('../lib/prisma');
const { TIPOS_OBRA } = require('../lib/config');
const { correspondePalavras } = require('../lib/busca');
const { criarErro } = require('./domainError');

async function listarClientes(empresaId, { busca, tipoObra, page = 1, limit = 20 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Math.min(100, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const where = {
    empresaId,
    ...(tipoObra && { tipoObra }),
  };

  let data;
  let total;

  if (busca && String(busca).trim()) {
    const todos = await prisma.cliente.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { orcamentos: true } } },
    });
    const filtrados = todos.filter(c =>
      correspondePalavras([c.nome, c.email, c.cnpjCpf], busca)
    );
    total = filtrados.length;
    data = filtrados.slice(skip, skip + limitNum);
  } else {
    [data, total] = await Promise.all([
      prisma.cliente.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { orcamentos: true } } },
      }),
      prisma.cliente.count({ where }),
    ]);
  }

  return {
    data,
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    },
  };
}

async function criarCliente(empresaId, { nome, email, telefone, celular, endereco, cnpjCpf, tipoObra } = {}) {
  const nomeLimpo = typeof nome === 'string' ? nome.trim() : '';
  if (!nomeLimpo) {
    throw criarErro(400, 'Nome do cliente é obrigatório');
  }

  const tipoFinal = tipoObra ? String(tipoObra).trim().toUpperCase() : 'NAO_DEFINIDO';
  if (!TIPOS_OBRA.includes(tipoFinal)) {
    throw criarErro(400, `tipoObra inválido. Use: ${TIPOS_OBRA.join(', ')}`);
  }

  const emailLimpo = email && String(email).trim() ? String(email).trim() : null;
  if (emailLimpo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
    throw criarErro(400, 'Email inválido');
  }

  return prisma.cliente.create({
    data: {
      nome: nomeLimpo,
      email: emailLimpo,
      telefone: telefone && String(telefone).trim() ? String(telefone).trim() : null,
      celular: celular && String(celular).trim() ? String(celular).trim() : null,
      endereco: endereco && String(endereco).trim() ? String(endereco).trim() : null,
      cnpjCpf: cnpjCpf && String(cnpjCpf).trim() ? String(cnpjCpf).trim() : null,
      tipoObra: tipoFinal,
      empresaId,
    },
  });
}

module.exports = {
  listarClientes,
  criarCliente,
};
