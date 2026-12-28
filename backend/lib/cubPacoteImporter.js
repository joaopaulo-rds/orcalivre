'use strict';
// lib/cubPacoteImporter.js — Importação em lote (bulk) e exportação de pacotes CUB v1 e 29 Insumos (SQLite + PostgreSQL)
const crypto = require('crypto');
const config = require('./config');
const { seedProjetosPadrao } = require('../src/scripts/seedProjetosPadrao');
const { seedCubInsumos } = require('../src/scripts/seedCubInsumos');
const { CUB_FORMAT, SCHEMA_VERSION, round2 } = require('./pacoteSchema');

function toNum(d) {
  return parseFloat(String(d));
}

function placeholder(sqlite, idx) {
  return sqlite ? '?' : `$${idx}`;
}

function valorBool(sqlite, b) {
  return sqlite ? (b ? 1 : 0) : Boolean(b);
}

function valorData(sqlite, d) {
  return sqlite ? d.getTime() : d;
}

function montarValuesPlaceholders(sqlite, numLinhas, numCols) {
  const grupos = [];
  let idx = 1;
  for (let r = 0; r < numLinhas; r++) {
    const cols = [];
    for (let c = 0; c < numCols; c++) {
      cols.push(placeholder(sqlite, idx++));
    }
    grupos.push(`(${cols.join(', ')})`);
  }
  return grupos.join(', ');
}

function fatiar(array, tamanho) {
  const out = [];
  for (let i = 0; i < array.length; i += tamanho) {
    out.push(array.slice(i, i + tamanho));
  }
  return out;
}

async function executarGruposEmTransacao(prisma, chunks, fnExecChunk, { chunksPorTx = 15 } = {}) {
  for (let i = 0; i < chunks.length; i += chunksPorTx) {
    const grupo = chunks.slice(i, i + chunksPorTx);
    await prisma.$transaction(
      async (tx) => {
        for (const chunk of grupo) {
          await fnExecChunk(tx, chunk);
        }
      },
      { timeout: 60000 }
    );
  }
}

async function garantirProjetosPadrao(prisma) {
  const total = await prisma.cubProjetoPadrao.count();
  if (total === 0) {
    await seedProjetosPadrao(prisma, { silencioso: true });
  }
}

async function garantirCubInsumos(prisma) {
  const total = await prisma.cubInsumo.count();
  if (total === 0) {
    await seedCubInsumos(prisma, { silencioso: true });
  }
}

/**
 * Importa tabelas CUB normalizadas (formato orcalivre-cub v1) usando bulk multi-row
 * INSERT ... ON CONFLICT DO UPDATE (compatível SQLite e PostgreSQL).
 */
async function importarTabelasCub(prisma, tabelas, { onProgress } = {}) {
  await garantirProjetosPadrao(prisma);

  const projetos = await prisma.cubProjetoPadrao.findMany({
    select: { id: true, codigo: true },
  });
  const projetoIdMap = new Map(projetos.map((p) => [p.codigo.toUpperCase(), p.id]));

  const sqlite = config.isSqlite();
  const agora = valorData(sqlite, new Date());

  // Consulta chaves existentes para contabilizar inseridos vs atualizados com precisão
  const ufsAlvo = Array.from(new Set(tabelas.map((t) => String(t.estado).trim().toUpperCase())));
  const existentesDb = ufsAlvo.length > 0
    ? await prisma.cubValor.findMany({
        where: { estado: { in: ufsAlvo } },
        select: { id: true, estado: true, mesReferencia: true, projetoPadraoId: true, desonerado: true },
      })
    : [];

  const existentesMap = new Map();
  for (const r of existentesDb) {
    const key = `${r.estado}|${r.mesReferencia.getTime()}|${r.projetoPadraoId}|${r.desonerado ? 1 : 0}`;
    existentesMap.set(key, r.id);
  }

  // Deduplica todas as linhas em memória antes do bulk insert (evita erro ON CONFLICT no Postgres)
  const dedup = new Map();
  let inseridos = 0;
  let atualizados = 0;
  let ignorados = 0;
  const resumoTabelas = [];

  for (const tab of tabelas) {
    const estado = String(tab.estado).trim().toUpperCase();
    const desonerado = Boolean(tab.desonerado);
    const fonte = tab.fonte || 'CBIC';
    const mesRefDate = new Date(Date.UTC(Number(tab.ano), Number(tab.mes) - 1, 1));
    const mesRefMs = mesRefDate.getTime();
    const tabPossuiComp = tab.possuiComposicao !== undefined ? Boolean(tab.possuiComposicao) : true;

    let tabInseridos = 0;
    let tabAtualizados = 0;
    let tabIgnorados = 0;

    for (const val of tab.valores || []) {
      const codigo = String(val.codigo).trim().toUpperCase();
      const projetoPadraoId = projetoIdMap.get(codigo);
      if (!projetoPadraoId) {
        tabIgnorados++;
        continue;
      }

      const key = `${estado}|${mesRefMs}|${projetoPadraoId}|${desonerado ? 1 : 0}`;
      const idExistente = existentesMap.get(key);
      const jaVisto = dedup.has(key);

      if (!jaVisto) {
        if (idExistente) tabAtualizados++;
        else tabInseridos++;
      }

      const possuiComposicao = val.possuiComposicao !== undefined
        ? Boolean(val.possuiComposicao)
        : tabPossuiComp;

      dedup.set(key, {
        id: idExistente || crypto.randomUUID(),
        estado,
        mesReferencia: mesRefDate,
        projetoPadraoId,
        desonerado,
        materiais: round2(Number(val.materiais) || 0),
        maoDeObra: round2(Number(val.maoDeObra) || 0),
        despesasAdministrativas: round2(Number(val.despesasAdministrativas) || 0),
        equipamentos: round2(Number(val.equipamentos) || 0),
        cubTotal: round2(Number(val.cubTotal) || 0),
        possuiComposicao,
        fonte,
      });
    }

    inseridos += tabInseridos;
    atualizados += tabAtualizados;
    ignorados += tabIgnorados;
    resumoTabelas.push({
      estado,
      mes: tab.mes,
      ano: tab.ano,
      desonerado,
      fonte,
      inseridos: tabInseridos,
      atualizados: tabAtualizados,
      ignorados: tabIgnorados,
    });
  }

  const registros = Array.from(dedup.values());
  // 14 colunas → chunk de 65 linhas = 910 bind params (seguro para limite 999 do SQLite)
  const chunks = fatiar(registros, 65);
  let processados = 0;

  await executarGruposEmTransacao(prisma, chunks, async (tx, chunk) => {
    const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 14);
    const params = [];
    for (const r of chunk) {
      params.push(
        r.id,
        r.estado,
        valorData(sqlite, r.mesReferencia),
        r.projetoPadraoId,
        valorBool(sqlite, r.desonerado),
        r.materiais,
        r.maoDeObra,
        r.despesasAdministrativas,
        r.equipamentos,
        r.cubTotal,
        valorBool(sqlite, r.possuiComposicao),
        r.fonte,
        agora,
        agora
      );
    }

    const sql = `
      INSERT INTO "cub_valores" (
        "id", "estado", "mesReferencia", "projetoPadraoId", "desonerado",
        "materiais", "maoDeObra", "despesasAdministrativas", "equipamentos",
        "cubTotal", "possuiComposicao", "fonte", "createdAt", "updatedAt"
      ) VALUES ${valuesSql}
      ON CONFLICT ("estado", "mesReferencia", "projetoPadraoId", "desonerado") DO UPDATE SET
        "materiais" = EXCLUDED."materiais",
        "maoDeObra" = EXCLUDED."maoDeObra",
        "despesasAdministrativas" = EXCLUDED."despesasAdministrativas",
        "equipamentos" = EXCLUDED."equipamentos",
        "cubTotal" = EXCLUDED."cubTotal",
        "possuiComposicao" = EXCLUDED."possuiComposicao",
        "fonte" = EXCLUDED."fonte",
        "updatedAt" = EXCLUDED."updatedAt"
    `;
    await tx.$executeRawUnsafe(sql, ...params);

    processados += chunk.length;
    if (typeof onProgress === 'function' && (processados % 650 === 0 || processados === registros.length)) {
      const pct = Math.round((processados / Math.max(1, registros.length)) * 100);
      onProgress(pct, `CUB: ${processados.toLocaleString('pt-BR')}/${registros.length.toLocaleString('pt-BR')} registros...`);
    }
  });

  return {
    totalTabelas: tabelas.length,
    inseridos,
    atualizados,
    ignorados,
    tabelas: resumoTabelas,
  };
}

/**
 * Importa tabelas de preços medianos dos 29 insumos CUB (formato orcalivre-cub-insumos v1)
 * usando bulk multi-row INSERT ... ON CONFLICT DO UPDATE (compatível SQLite e PostgreSQL).
 */
async function importarPacoteCubInsumos(prisma, tabelas, { onProgress } = {}) {
  await garantirCubInsumos(prisma);

  const insumos = await prisma.cubInsumo.findMany({
    select: { id: true, codigo: true },
  });
  const insumoIdMap = new Map(insumos.map((i) => [Number(i.codigo), i.id]));

  const sqlite = config.isSqlite();
  const agora = valorData(sqlite, new Date());

  const ufsAlvo = Array.from(new Set(tabelas.map((t) => String(t.estado).trim().toUpperCase())));
  const existentesDb = ufsAlvo.length > 0
    ? await prisma.cubInsumoPreco.findMany({
        where: { estado: { in: ufsAlvo } },
        select: { id: true, estado: true, mesReferencia: true, insumoId: true, modalidade: true },
      })
    : [];

  const existentesMap = new Map();
  for (const r of existentesDb) {
    const key = `${r.estado}|${r.mesReferencia.getTime()}|${r.insumoId}|${r.modalidade}`;
    existentesMap.set(key, r.id);
  }

  const dedup = new Map();
  let inseridos = 0;
  let atualizados = 0;
  let ignorados = 0;

  for (const tab of tabelas) {
    const estado = String(tab.estado).trim().toUpperCase();
    const fonte = tab.fonte || 'CBIC';
    const mesRefDate = new Date(Date.UTC(Number(tab.ano), Number(tab.mes) - 1, 1));
    const mesRefMs = mesRefDate.getTime();

    for (const it of tab.itens || []) {
      const insumoId = insumoIdMap.get(Number(it.codigo));
      if (!insumoId) {
        ignorados++;
        continue;
      }
      const modalidade = String(it.modalidade || 'PADRAO').trim().toUpperCase();
      const key = `${estado}|${mesRefMs}|${insumoId}|${modalidade}`;
      const idExistente = existentesMap.get(key);

      if (!dedup.has(key)) {
        if (idExistente) atualizados++;
        else inseridos++;
      }

      dedup.set(key, {
        id: idExistente || crypto.randomUUID(),
        estado,
        mesReferencia: mesRefDate,
        insumoId,
        modalidade,
        precoMediano: round2(Number(it.precoMediano)),
        fonte,
      });
    }
  }

  const registros = Array.from(dedup.values());
  // 9 colunas → chunk de 100 linhas = 900 bind params (seguro para limite 999 do SQLite)
  const chunks = fatiar(registros, 100);
  let processados = 0;

  await executarGruposEmTransacao(prisma, chunks, async (tx, chunk) => {
    const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 9);
    const params = [];
    for (const r of chunk) {
      params.push(
        r.id,
        r.estado,
        valorData(sqlite, r.mesReferencia),
        r.insumoId,
        r.modalidade,
        r.precoMediano,
        r.fonte,
        agora,
        agora
      );
    }

    const sql = `
      INSERT INTO "cub_insumo_precos" (
        "id", "estado", "mesReferencia", "insumoId", "modalidade",
        "precoMediano", "fonte", "createdAt", "updatedAt"
      ) VALUES ${valuesSql}
      ON CONFLICT ("estado", "mesReferencia", "insumoId", "modalidade") DO UPDATE SET
        "precoMediano" = EXCLUDED."precoMediano",
        "fonte" = EXCLUDED."fonte",
        "updatedAt" = EXCLUDED."updatedAt"
    `;
    await tx.$executeRawUnsafe(sql, ...params);

    processados += chunk.length;
    if (typeof onProgress === 'function' && (processados % 1000 === 0 || processados === registros.length)) {
      const pct = Math.round((processados / Math.max(1, registros.length)) * 100);
      onProgress(pct, `Insumos CUB: ${processados.toLocaleString('pt-BR')}/${registros.length.toLocaleString('pt-BR')} preços...`);
    }
  });

  return {
    totalTabelas: tabelas.length,
    inseridos,
    atualizados,
    ignorados,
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
        possuiComposicao: r.possuiComposicao !== false,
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
      possuiComposicao: r.possuiComposicao !== false,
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
  garantirCubInsumos,
  importarTabelasCub,
  importarPacoteCubInsumos,
  exportarPacoteCub,
};
