'use strict';
// lib/goinfraPacoteImporter.js — Importação/exportação em lote de pacotes GOINFRA Obras Civis (SQLite + PostgreSQL)
const crypto = require('crypto');
const config = require('./config');
const {
  GOINFRA_FORMAT,
  SCHEMA_VERSION,
  validarPacoteGoinfra,
} = require('./pacoteSchema');

let importacaoEmAndamento = false;

function isImportacaoGoinfraEmAndamento() {
  return importacaoEmAndamento;
}

function placeholder(sqlite, idx) {
  return sqlite ? '?' : `$${idx}`;
}

function valorBool(sqlite, b) {
  return sqlite ? (b ? 1 : 0) : Boolean(b);
}

function valorAgora(sqlite) {
  return sqlite ? Date.now() : new Date();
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

function calcularMediana(valores) {
  if (!Array.isArray(valores) || valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return ordenados[meio];
  return (ordenados[meio - 1] + ordenados[meio]) / 2;
}

/**
 * Trava 5 (Banco) — Detector de salto anômalo (> ±30% mediana) em relação à versão GOINFRA ativa.
 */
async function validarSaltoAnomaloGoinfraBanco(prisma, pacote, { maxMediana = 0.30, minAmostra = 1 } = {}) {
  const { mes, ano } = pacote.referencia;
  const versaoAtiva = await prisma.goinfraAtualizacao.findFirst({
    where: { ativa: true, status: 'SUCESSO' },
  });

  if (!versaoAtiva) {
    return { ok: true, amostra: 0, medianaAbs: 0 };
  }
  if (versaoAtiva.mesReferencia === mes && versaoAtiva.anoReferencia === ano) {
    return { ok: true, amostra: 0, medianaAbs: 0 };
  }

  const mapaNovoComp = new Map();
  for (const c of pacote.composicoes) {
    const p = c.precoNaoDesonerado ?? c.precoDesonerado;
    if (Number.isFinite(Number(p)) && Number(p) > 0) {
      mapaNovoComp.set(c.codigo, Number(p));
    }
  }

  const atuais = await prisma.goinfraComposicao.findMany({
    where: {
      mesReferencia: versaoAtiva.mesReferencia,
      anoReferencia: versaoAtiva.anoReferencia,
    },
    select: {
      codigo: true,
      precoNaoDesonerado: true,
      precoDesonerado: true,
    },
  });

  const variacoes = [];
  for (const reg of atuais) {
    const novo = mapaNovoComp.get(reg.codigo);
    const ant = reg.precoNaoDesonerado != null
      ? Number(reg.precoNaoDesonerado)
      : (reg.precoDesonerado != null ? Number(reg.precoDesonerado) : NaN);
    if (Number.isFinite(novo) && novo > 0 && Number.isFinite(ant) && ant > 0) {
      variacoes.push(Math.abs(novo - ant) / ant);
    }
  }

  // Fallback para insumos se não houver sobreposição de composições
  if (variacoes.length === 0) {
    const mapaNovoIns = new Map();
    for (const i of pacote.insumos) {
      const p = i.precoNaoDesonerado ?? i.precoDesonerado;
      if (Number.isFinite(Number(p)) && Number(p) > 0) {
        mapaNovoIns.set(`${i.tipo}|${i.codigo}`, Number(p));
      }
    }
    const insAtuais = await prisma.goinfraInsumo.findMany({
      where: {
        mesReferencia: versaoAtiva.mesReferencia,
        anoReferencia: versaoAtiva.anoReferencia,
      },
      select: {
        tipo: true,
        codigo: true,
        precoNaoDesonerado: true,
        precoDesonerado: true,
      },
    });
    for (const reg of insAtuais) {
      const novo = mapaNovoIns.get(`${reg.tipo}|${reg.codigo}`);
      const ant = reg.precoNaoDesonerado != null
        ? Number(reg.precoNaoDesonerado)
        : (reg.precoDesonerado != null ? Number(reg.precoDesonerado) : NaN);
      if (Number.isFinite(novo) && novo > 0 && Number.isFinite(ant) && ant > 0) {
        variacoes.push(Math.abs(novo - ant) / ant);
      }
    }
  }

  const amostra = variacoes.length;
  const medianaAbs = calcularMediana(variacoes);
  if (amostra >= minAmostra && medianaAbs > maxMediana) {
    return {
      ok: false,
      amostra,
      medianaAbs,
      erro: `Salto anômalo detectado na GOINFRA (${String(mes).padStart(2, '0')}/${ano} vs. ${String(versaoAtiva.mesReferencia).padStart(2, '0')}/${versaoAtiva.anoReferencia}): variação mediana de ${(medianaAbs * 100).toFixed(1)}% em ${amostra} itens (limite ±${(maxMediana * 100).toFixed(0)}%). Importação bloqueada para proteger a base.`,
    };
  }

  return { ok: true, amostra, medianaAbs };
}

/**
 * Importa um pacote orcalivre-goinfra v1 em lote (SQLite + PostgreSQL), 100% isolado do SINAPI.
 */
async function importarPacoteGoinfra(
  prisma,
  pacoteRaw,
  { onProgress, origemObservacao, validarSaltoVsBanco = true } = {}
) {
  if (importacaoEmAndamento) {
    const err = new Error('Já existe uma importação GOINFRA em andamento. Aguarde a conclusão.');
    err.status = 409;
    throw err;
  }

  const validacao = validarPacoteGoinfra(pacoteRaw);
  if (!validacao.valido) {
    const err = new Error(`Pacote GOINFRA inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
    err.status = 400;
    err.erros = validacao.erros;
    throw err;
  }

  const pacote = validacao.pacoteNormalizado;
  const { mes, ano, tabelaSemDeson, tabelaComDeson } = pacote.referencia;

  importacaoEmAndamento = true;
  const inicio = Date.now();
  let versaoId = null;

  try {
    if (validarSaltoVsBanco) {
      const resSalto = await validarSaltoAnomaloGoinfraBanco(prisma, pacote);
      if (!resSalto.ok) {
        const err = new Error(resSalto.erro);
        err.status = 422;
        err.saltoMediano = resSalto.medianaAbs;
        throw err;
      }
    }

    const sqlite = config.isSqlite();
    const emitir = (percentual, mensagem, etapa) => {
      if (typeof onProgress === 'function') {
        onProgress(percentual, mensagem, etapa);
      }
    };

    const versaoExistente = await prisma.goinfraAtualizacao.findFirst({
      where: { mesReferencia: mes, anoReferencia: ano },
    });
    if (versaoExistente) {
      versaoId = versaoExistente.id;
      await prisma.goinfraAtualizacao.update({
        where: { id: versaoId },
        data: {
          status: 'PROCESSANDO',
          ativa: false,
          tabelaSemDeson: tabelaSemDeson ?? versaoExistente.tabelaSemDeson,
          tabelaComDeson: tabelaComDeson ?? versaoExistente.tabelaComDeson,
        },
      });
    } else {
      const criada = await prisma.goinfraAtualizacao.create({
        data: {
          mesReferencia: mes,
          anoReferencia: ano,
          tabelaSemDeson,
          tabelaComDeson,
          dataBase: new Date(Date.UTC(ano, mes - 1, 1)),
          status: 'PROCESSANDO',
          ativa: false,
        },
      });
      versaoId = criada.id;
    }

    const agora = valorAgora(sqlite);

    // ─── Fase 1: INSUMOS (0% → 30%) ──────────────────────────────────────────
    emitir(5, `Preparando ${pacote.insumos.length.toLocaleString('pt-BR')} insumos GOINFRA...`, 'insumos');

    const existentesInsumos = await prisma.goinfraInsumo.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      select: { id: true, codigo: true },
    });
    const insumoIdMap = new Map(existentesInsumos.map((i) => [i.codigo, i.id]));

    const insumosDedup = new Map();
    for (const ins of pacote.insumos) {
      let id = insumoIdMap.get(ins.codigo);
      if (!id) {
        id = crypto.randomUUID();
        insumoIdMap.set(ins.codigo, id);
      }
      insumosDedup.set(ins.codigo, { ...ins, id });
    }
    const listaInsumos = Array.from(insumosDedup.values());

    // 16 colunas → chunk 60 (960 params, seguro para SQLite <= 999)
    const chunksInsumos = fatiar(listaInsumos, 60);
    let insProc = 0;

    await executarGruposEmTransacao(prisma, chunksInsumos, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 16);
      const params = [];
      for (const ins of chunk) {
        params.push(
          ins.id,
          ins.codigo,
          ins.descricao,
          ins.unidade || '',
          ins.tipo,
          ins.grupo,
          ins.salarioBase,
          ins.encargosNaoDeson,
          ins.encargosDeson,
          ins.precoNaoDesonerado,
          ins.precoDesonerado,
          mes,
          ano,
          valorBool(sqlite, true),
          agora,
          agora
        );
      }
      const sql = `
        INSERT INTO "goinfra_insumos" (
          "id", "codigo", "descricao", "unidade", "tipo", "grupo",
          "salarioBase", "encargosNaoDeson", "encargosDeson",
          "precoNaoDesonerado", "precoDesonerado",
          "mesReferencia", "anoReferencia", "ativo", "createdAt", "updatedAt"
        ) VALUES ${valuesSql}
        ON CONFLICT ("codigo", "mesReferencia", "anoReferencia") DO UPDATE SET
          "descricao" = EXCLUDED."descricao",
          "unidade" = EXCLUDED."unidade",
          "tipo" = EXCLUDED."tipo",
          "grupo" = EXCLUDED."grupo",
          "salarioBase" = EXCLUDED."salarioBase",
          "encargosNaoDeson" = EXCLUDED."encargosNaoDeson",
          "encargosDeson" = EXCLUDED."encargosDeson",
          "precoNaoDesonerado" = EXCLUDED."precoNaoDesonerado",
          "precoDesonerado" = EXCLUDED."precoDesonerado",
          "ativo" = EXCLUDED."ativo",
          "updatedAt" = EXCLUDED."updatedAt"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      insProc += chunk.length;
      const pct = 5 + Math.round((insProc / Math.max(1, listaInsumos.length)) * 25);
      emitir(pct, `Insumos GOINFRA: ${insProc.toLocaleString('pt-BR')}/${listaInsumos.length.toLocaleString('pt-BR')}...`, 'insumos');
    });

    // ─── Fase 2: COMPOSIÇÕES (30% → 60%) ─────────────────────────────────────
    emitir(32, `Preparando ${pacote.composicoes.length.toLocaleString('pt-BR')} composições GOINFRA...`, 'composicoes');

    const existentesComps = await prisma.goinfraComposicao.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      select: { id: true, codigo: true },
    });
    const compIdMap = new Map(existentesComps.map((c) => [c.codigo, c.id]));

    const compsDedup = new Map();
    for (const comp of pacote.composicoes) {
      let id = compIdMap.get(comp.codigo);
      if (!id) {
        id = crypto.randomUUID();
        compIdMap.set(comp.codigo, id);
      }
      compsDedup.set(comp.codigo, { ...comp, id });
    }
    const listaComps = Array.from(compsDedup.values());

    // 16 colunas → chunk 60 (960 params)
    const chunksComps = fatiar(listaComps, 60);
    let compProc = 0;

    await executarGruposEmTransacao(prisma, chunksComps, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 16);
      const params = [];
      for (const comp of chunk) {
        params.push(
          comp.id,
          comp.codigo,
          comp.descricao,
          comp.unidade || '',
          comp.grupo,
          comp.materialNaoDeson,
          comp.maoObraNaoDeson,
          comp.precoNaoDesonerado,
          comp.materialDeson,
          comp.maoObraDeson,
          comp.precoDesonerado,
          mes,
          ano,
          valorBool(sqlite, true),
          agora,
          agora
        );
      }
      const sql = `
        INSERT INTO "goinfra_composicoes" (
          "id", "codigo", "descricao", "unidade", "grupo",
          "materialNaoDeson", "maoObraNaoDeson", "precoNaoDesonerado",
          "materialDeson", "maoObraDeson", "precoDesonerado",
          "mesReferencia", "anoReferencia", "ativo", "createdAt", "updatedAt"
        ) VALUES ${valuesSql}
        ON CONFLICT ("codigo", "mesReferencia", "anoReferencia") DO UPDATE SET
          "descricao" = EXCLUDED."descricao",
          "unidade" = EXCLUDED."unidade",
          "grupo" = EXCLUDED."grupo",
          "materialNaoDeson" = EXCLUDED."materialNaoDeson",
          "maoObraNaoDeson" = EXCLUDED."maoObraNaoDeson",
          "precoNaoDesonerado" = EXCLUDED."precoNaoDesonerado",
          "materialDeson" = EXCLUDED."materialDeson",
          "maoObraDeson" = EXCLUDED."maoObraDeson",
          "precoDesonerado" = EXCLUDED."precoDesonerado",
          "ativo" = EXCLUDED."ativo",
          "updatedAt" = EXCLUDED."updatedAt"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      compProc += chunk.length;
      const pct = 32 + Math.round((compProc / Math.max(1, listaComps.length)) * 28);
      emitir(pct, `Composições GOINFRA: ${compProc.toLocaleString('pt-BR')}/${listaComps.length.toLocaleString('pt-BR')}...`, 'composicoes');
    });

    // ─── Fase 3: ITENS ANALÍTICOS (60% → 95%) ────────────────────────────────
    emitir(62, 'Atualizando detalhamento analítico das composições GOINFRA...', 'analitico');

    const idsCompsVersao = listaComps.map((c) => c.id);
    if (idsCompsVersao.length > 0) {
      for (const idsChunk of fatiar(idsCompsVersao, 500)) {
        await prisma.goinfraComposicaoItem.deleteMany({
          where: { composicaoId: { in: idsChunk } },
        });
      }
    }

    const itensAnalitico = [];
    for (const comp of listaComps) {
      for (let i = 0; i < (comp.itens || []).length; i++) {
        const it = comp.itens[i];
        itensAnalitico.push({
          id: crypto.randomUUID(),
          composicaoId: comp.id,
          itemTipo: it.itemTipo,
          itemCodigo: it.itemCodigo,
          itemDescricao: it.itemDescricao || '',
          unidade: it.unidade || '',
          coeficiente: it.coeficiente,
          salarioBase: it.salarioBase ?? null,
          encargosNaoDeson: it.encargosNaoDeson ?? null,
          encargosDeson: it.encargosDeson ?? null,
          precoUnitarioNaoDeson: it.precoUnitarioNaoDeson ?? null,
          precoUnitarioDeson: it.precoUnitarioDeson ?? null,
          ordem: Number.isInteger(it.ordem) ? it.ordem : i,
        });
      }
    }

    // 13 colunas → chunk 70 (910 params)
    const chunksAnalitico = fatiar(itensAnalitico, 70);
    let analiticoProc = 0;

    await executarGruposEmTransacao(prisma, chunksAnalitico, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 13);
      const params = [];
      for (const it of chunk) {
        params.push(
          it.id,
          it.composicaoId,
          it.itemTipo,
          it.itemCodigo,
          it.itemDescricao,
          it.unidade,
          it.coeficiente,
          it.salarioBase,
          it.encargosNaoDeson,
          it.encargosDeson,
          it.precoUnitarioNaoDeson,
          it.precoUnitarioDeson,
          it.ordem
        );
      }
      const sql = `
        INSERT INTO "goinfra_composicao_itens" (
          "id", "composicaoId", "itemTipo", "itemCodigo", "itemDescricao",
          "unidade", "coeficiente", "salarioBase", "encargosNaoDeson", "encargosDeson",
          "precoUnitarioNaoDeson", "precoUnitarioDeson", "ordem"
        ) VALUES ${valuesSql}
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      analiticoProc += chunk.length;
      if (analiticoProc % 700 === 0 || analiticoProc === itensAnalitico.length) {
        const pct = 62 + Math.round((analiticoProc / Math.max(1, itensAnalitico.length)) * 32);
        emitir(pct, `Analítico GOINFRA: ${analiticoProc.toLocaleString('pt-BR')}/${itensAnalitico.length.toLocaleString('pt-BR')} itens...`, 'analitico');
      }
    });

    // ─── Fase 4: Ativar versão (95% → 100%) ─────────────────────────────────
    emitir(96, 'Ativando versão GOINFRA...', 'analitico');

    const duracaoMs = Date.now() - inicio;
    const obsTexto =
      origemObservacao ||
      `Importado via pacote OrçaLivre GOINFRA v1 em ${new Date().toLocaleString('pt-BR')} (${(duracaoMs / 1000).toFixed(1)}s). Analítico: ${itensAnalitico.length.toLocaleString('pt-BR')} itens.`;

    await prisma.$transaction([
      prisma.goinfraInsumo.updateMany({
        where: { NOT: { mesReferencia: mes, anoReferencia: ano } },
        data: { ativo: false },
      }),
      prisma.goinfraInsumo.updateMany({
        where: { mesReferencia: mes, anoReferencia: ano },
        data: { ativo: true },
      }),
      prisma.goinfraComposicao.updateMany({
        where: { NOT: { mesReferencia: mes, anoReferencia: ano } },
        data: { ativo: false },
      }),
      prisma.goinfraComposicao.updateMany({
        where: { mesReferencia: mes, anoReferencia: ano },
        data: { ativo: true },
      }),
      prisma.goinfraAtualizacao.updateMany({
        where: { NOT: { id: versaoId } },
        data: { ativa: false },
      }),
      prisma.goinfraAtualizacao.update({
        where: { id: versaoId },
        data: {
          status: 'SUCESSO',
          ativa: true,
          tabelaSemDeson,
          tabelaComDeson,
          totalInsumos: listaInsumos.length,
          totalComposicoes: listaComps.length,
          observacoes: obsTexto,
        },
      }),
    ]);

    emitir(100, 'Importação GOINFRA concluída!', 'analitico');

    return {
      mes,
      ano,
      tabelaSemDeson,
      tabelaComDeson,
      totalInsumos: listaInsumos.length,
      totalComposicoes: listaComps.length,
      totalAnalitico: itensAnalitico.length,
      duracaoMs,
    };
  } catch (err) {
    if (versaoId) {
      await prisma.goinfraAtualizacao
        .update({
          where: { id: versaoId },
          data: { status: 'ERRO', observacoes: String(err.message) },
        })
        .catch(() => null);
    }
    throw err;
  } finally {
    importacaoEmAndamento = false;
  }
}

/**
 * Exporta uma versão GOINFRA do banco para o formato oficial orcalivre-goinfra v1.
 */
async function exportarPacoteGoinfra(prisma, versaoId) {
  const versao = await prisma.goinfraAtualizacao.findUnique({ where: { id: versaoId } });
  if (!versao) {
    const err = new Error('Versão GOINFRA não encontrada.');
    err.status = 404;
    throw err;
  }

  const mes = Number(versao.mesReferencia);
  const ano = Number(versao.anoReferencia);

  const [insumosDb, composicoesDb] = await Promise.all([
    prisma.goinfraInsumo.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      orderBy: { codigo: 'asc' },
    }),
    prisma.goinfraComposicao.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      orderBy: { codigo: 'asc' },
    }),
  ]);

  const compIds = composicoesDb.map((c) => c.id);
  const itensDb = [];
  for (const idsChunk of fatiar(compIds, 400)) {
    const chunk = await prisma.goinfraComposicaoItem.findMany({
      where: { composicaoId: { in: idsChunk } },
      orderBy: { ordem: 'asc' },
    });
    itensDb.push(...chunk);
  }

  const itensPorComp = new Map();
  for (const it of itensDb) {
    let arr = itensPorComp.get(it.composicaoId);
    if (!arr) {
      arr = [];
      itensPorComp.set(it.composicaoId, arr);
    }
    arr.push({
      itemTipo: it.itemTipo,
      itemCodigo: it.itemCodigo,
      itemDescricao: it.itemDescricao,
      unidade: it.unidade,
      coeficiente: Number(it.coeficiente),
      salarioBase: it.salarioBase != null ? Number(it.salarioBase) : null,
      encargosNaoDeson: it.encargosNaoDeson != null ? Number(it.encargosNaoDeson) : null,
      encargosDeson: it.encargosDeson != null ? Number(it.encargosDeson) : null,
      precoUnitarioNaoDeson: it.precoUnitarioNaoDeson != null ? Number(it.precoUnitarioNaoDeson) : null,
      precoUnitarioDeson: it.precoUnitarioDeson != null ? Number(it.precoUnitarioDeson) : null,
      ordem: it.ordem,
    });
  }

  const pacoteBruto = {
    format: GOINFRA_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: 'OrçaLivre GOINFRA Export',
    referencia: {
      mes,
      ano,
      tabelaSemDeson: versao.tabelaSemDeson || null,
      tabelaComDeson: versao.tabelaComDeson || null,
      uf: 'GO',
    },
    insumos: insumosDb.map((ins) => ({
      codigo: ins.codigo,
      descricao: ins.descricao,
      unidade: ins.unidade,
      tipo: ins.tipo,
      grupo: ins.grupo || null,
      salarioBase: ins.salarioBase != null ? Number(ins.salarioBase) : null,
      encargosNaoDeson: ins.encargosNaoDeson != null ? Number(ins.encargosNaoDeson) : null,
      encargosDeson: ins.encargosDeson != null ? Number(ins.encargosDeson) : null,
      precoNaoDesonerado: ins.precoNaoDesonerado != null ? Number(ins.precoNaoDesonerado) : null,
      precoDesonerado: ins.precoDesonerado != null ? Number(ins.precoDesonerado) : null,
    })),
    composicoes: composicoesDb.map((c) => ({
      codigo: c.codigo,
      descricao: c.descricao,
      unidade: c.unidade,
      grupo: c.grupo || null,
      materialNaoDeson: c.materialNaoDeson != null ? Number(c.materialNaoDeson) : null,
      maoObraNaoDeson: c.maoObraNaoDeson != null ? Number(c.maoObraNaoDeson) : null,
      precoNaoDesonerado: c.precoNaoDesonerado != null ? Number(c.precoNaoDesonerado) : null,
      materialDeson: c.materialDeson != null ? Number(c.materialDeson) : null,
      maoObraDeson: c.maoObraDeson != null ? Number(c.maoObraDeson) : null,
      precoDesonerado: c.precoDesonerado != null ? Number(c.precoDesonerado) : null,
      itens: itensPorComp.get(c.id) || [],
    })),
  };

  const validacao = validarPacoteGoinfra(pacoteBruto);
  if (!validacao.valido) {
    const err = new Error(`Falha ao validar pacote GOINFRA exportado: ${validacao.erros.slice(0, 5).join('; ')}`);
    err.status = 500;
    throw err;
  }

  const filename = `orcalivre-goinfra-${ano}-${String(mes).padStart(2, '0')}.json.gz`;
  return { pacote: validacao.pacoteNormalizado, filename };
}

module.exports = {
  isImportacaoGoinfraEmAndamento,
  validarSaltoAnomaloGoinfraBanco,
  importarPacoteGoinfra,
  exportarPacoteGoinfra,
};
