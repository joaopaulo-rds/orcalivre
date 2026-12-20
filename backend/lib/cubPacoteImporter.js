'use strict';
// lib/cubPacoteImporter.js — Importação e exportação de pacotes CUB v1 (SQLite + PostgreSQL)
const { seedProjetosPadrao } = require('../src/scripts/seedProjetosPadrao');
const { CUB_FORMAT, SCHEMA_VERSION, round2 } = require('./pacoteSchema');

function toNum(d) {
  return parseFloat(String(d));
}

async function garantirProjetosPadrao(prisma) {
  const total = await prisma.cubProjetoPadrao.count();
  if (total === 0) {
    await seedProjetosPadrao(prisma, { silencioso: true });
  }
}

/**
 * Importa um array de tabelas CUB normalizadas (formato orcalivre-cub v1)
 * em transação por tabela, garantindo os 19 projetos-padrão ABNT antes do upsert.
 */
async function importarTabelasCub(prisma, tabelas) {
  await garantirProjetosPadrao(prisma);

  const projetos = await prisma.cubProjetoPadrao.findMany({
    select: { id: true, codigo: true },
  });
  const projetoIdMap = new Map(projetos.map((p) => [p.codigo.toUpperCase(), p.id]));

  let inseridos = 0;
  let atualizados = 0;
  let ignorados = 0;
  const resumoTabelas = [];

  for (const tab of tabelas) {
    const mesReferencia = new Date(Date.UTC(tab.ano, tab.mes - 1, 1));
    let tabInseridos = 0;
    let tabAtualizados = 0;
    let tabIgnorados = 0;

    await prisma.$transaction(async (tx) => {
      for (const val of tab.valores) {
        const codigo = String(val.codigo).trim().toUpperCase();
        const projetoPadraoId = projetoIdMap.get(codigo);
        if (!projetoPadraoId) {
          tabIgnorados++;
          continue;
        }

        const chave = {
          estado: tab.estado,
          mesReferencia,
          projetoPadraoId,
          desonerado: Boolean(tab.desonerado),
        };

        const payload = {
          materiais: round2(val.materiais),
          maoDeObra: round2(val.maoDeObra),
          despesasAdministrativas: round2(val.despesasAdministrativas),
          equipamentos: round2(val.equipamentos),
          cubTotal: round2(val.cubTotal),
          fonte: tab.fonte || 'CBIC',
        };

        const existente = await tx.cubValor.findUnique({
          where: { estado_mesReferencia_projetoPadraoId_desonerado: chave },
          select: { id: true },
        });

        if (existente) {
          await tx.cubValor.update({ where: { id: existente.id }, data: payload });
          tabAtualizados++;
        } else {
          await tx.cubValor.create({ data: { ...chave, ...payload } });
          tabInseridos++;
        }
      }
    });

    inseridos += tabInseridos;
    atualizados += tabAtualizados;
    ignorados += tabIgnorados;
    resumoTabelas.push({
      estado: tab.estado,
      mes: tab.mes,
      ano: tab.ano,
      desonerado: Boolean(tab.desonerado),
      fonte: tab.fonte || 'CBIC',
      inseridos: tabInseridos,
      atualizados: tabAtualizados,
      ignorados: tabIgnorados,
    });
  }

  return {
    totalTabelas: tabelas.length,
    inseridos,
    atualizados,
    ignorados,
    tabelas: resumoTabelas,
  };
}

/**
 * Exporta os valores CUB do banco no formato aberto orcalivre-cub v1.
 */
async function exportarPacoteCub(prisma, filtros = {}) {
  const where = {};
  if (filtros.estado) where.estado = String(filtros.estado).trim().toUpperCase();
  if (filtros.desonerado !== undefined && filtros.desonerado !== '') {
    where.desonerado = String(filtros.desonerado) === 'true';
  }
  if (filtros.mes && filtros.ano) {
    where.mesReferencia = new Date(Date.UTC(Number(filtros.ano), Number(filtros.mes) - 1, 1));
  }

  const registros = await prisma.cubValor.findMany({
    where,
    include: { projetoPadrao: { select: { codigo: true } } },
    orderBy: [
      { estado: 'asc' },
      { mesReferencia: 'desc' },
      { desonerado: 'asc' },
      { projetoPadrao: { codigo: 'asc' } },
    ],
  });

  const tabelasMap = new Map();
  for (const r of registros) {
    const mes = r.mesReferencia.getUTCMonth() + 1;
    const ano = r.mesReferencia.getUTCFullYear();
    const chave = `${r.estado}-${ano}-${String(mes).padStart(2, '0')}-${r.desonerado}`;
    let tab = tabelasMap.get(chave);
    if (!tab) {
      tab = {
        estado: r.estado,
        mes,
        ano,
        desonerado: r.desonerado,
        fonte: r.fonte || 'CBIC',
        valores: [],
      };
      tabelasMap.set(chave, tab);
    }
    tab.valores.push({
      codigo: r.projetoPadrao.codigo,
      materiais: round2(toNum(r.materiais)),
      maoDeObra: round2(toNum(r.maoDeObra)),
      despesasAdministrativas: round2(toNum(r.despesasAdministrativas)),
      equipamentos: round2(toNum(r.equipamentos)),
      cubTotal: round2(toNum(r.cubTotal)),
    });
  }

  return {
    format: CUB_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: 'OrçaLivre Export',
    tabelas: Array.from(tabelasMap.values()),
  };
}

module.exports = {
  garantirProjetosPadrao,
  importarTabelasCub,
  exportarPacoteCub,
};
