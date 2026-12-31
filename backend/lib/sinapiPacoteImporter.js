'use strict';
// lib/sinapiPacoteImporter.js — Importação em lote de pacotes SINAPI (SQLite + PostgreSQL)
const crypto = require('crypto');
const XLSX = require('xlsx');
const config = require('./config');
const {
  SINAPI_FORMAT,
  SCHEMA_VERSION,
  UFS,
  validarPacoteSinapi,
} = require('./pacoteSchema');
const {
  parsePctAtribuidoSp,
  localizarCabecalhoAbaSinapi,
  validarVolumeMinimoSinapi,
  validarConsistenciaPrecosSinapi,
  validarSaltoAnomaloSinapiBanco,
} = require('./sinapiValidador');

// Lock em memória para impedir importações simultâneas
let importacaoEmAndamento = false;

function isImportacaoSinapiEmAndamento() {
  return importacaoEmAndamento;
}

function toFloat(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const num = parseFloat(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

function lerAba(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba];
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
}

function lerAbaComposicao(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba];
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`);
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  const cabecalho = localizarCabecalhoAbaSinapi(rows, 'COMPOSICOES', nomeAba);
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: cabecalho.colCodigo });
    const cell = ws[cellRef];
    if (cell && cell.f) {
      const match = cell.f.match(/,(\d+)\)$/);
      if (match) {
        if (!rows[r]) rows[r] = [];
        rows[r][cabecalho.colCodigo] = parseInt(match[1], 10);
      }
    }
  }
  return { rows, cabecalho };
}

/**
 * Converte um workbook XLSX oficial da Caixa para o formato orcalivre-sinapi v1.
 * Aplica as Travas 1 (cabeçalho dinâmico + 27 UFs), 2 (volume mínimo + âncoras) e 3 (consistência desonerado).
 * Lê apenas ISD/ICD (insumos) e CSD/CCD (composições) — nunca sobrescreve com ISE/CSE.
 */
function converterWorkbookSinapiParaPacote(workbook, mes, ano, opts = {}) {
  const mesNum = Number(mes);
  const anoNum = Number(ano);
  const skipMin = process.env.SINAPI_SKIP_MIN_VOLUME === '1';
  const validarVolumeMinimo = opts.validarVolumeMinimo !== undefined ? opts.validarVolumeMinimo : !skipMin;
  const validarConsistencia = opts.validarConsistencia !== undefined ? opts.validarConsistencia : !skipMin;

  const insumosMap = new Map();
  for (const cfg of [
    { aba: 'ISD', chave: 'naoDesonerado' },
    { aba: 'ICD', chave: 'desonerado' },
  ]) {
    const rows = lerAba(workbook, cfg.aba);
    const cab = localizarCabecalhoAbaSinapi(rows, 'INSUMOS', cfg.aba);
    const dados = rows
      .slice(cab.linhaDadosInicio)
      .filter((r) => r && r[cab.colCodigo] !== null && r[cab.colCodigo] !== undefined);
    for (const row of dados) {
      const classificacao =
        cab.colClassificacao !== -1 && row[cab.colClassificacao]
          ? String(row[cab.colClassificacao]).trim()
          : null;
      const codigo = String(row[cab.colCodigo]).trim();
      if (!codigo) continue;
      const descricao = row[cab.colDescricao] ? String(row[cab.colDescricao]).trim() : '';
      const unidade = row[cab.colUnidade] ? String(row[cab.colUnidade]).trim() : '';
      const origemPreco =
        cab.colOrigem !== -1 && row[cab.colOrigem]
          ? String(row[cab.colOrigem]).trim()
          : null;

      let ins = insumosMap.get(codigo);
      if (!ins) {
        ins = {
          codigo,
          descricao,
          unidade,
          classificacao,
          origemPreco,
          precos: { naoDesonerado: {}, desonerado: {} },
        };
        insumosMap.set(codigo, ins);
      }
      for (const uf of UFS) {
        const preco = toFloat(row[cab.colsUf[uf]]);
        if (preco === null || preco < 0) continue;
        ins.precos[cfg.chave][uf] = preco;
      }
    }
  }

  const composicoesMap = new Map();
  for (const cfg of [
    { aba: 'CSD', chave: 'naoDesonerado' },
    { aba: 'CCD', chave: 'desonerado' },
  ]) {
    const { rows, cabecalho: cab } = lerAbaComposicao(workbook, cfg.aba);
    const dados = rows
      .slice(cab.linhaDadosInicio)
      .filter((r) => r && r[cab.colCodigo] !== null && r[cab.colCodigo] !== undefined && r[cab.colCodigo] !== 0);
    for (const row of dados) {
      const classificacao =
        cab.colClassificacao !== -1 && row[cab.colClassificacao]
          ? String(row[cab.colClassificacao]).trim()
          : null;
      const codigoSinapi = String(row[cab.colCodigo]).trim();
      if (!codigoSinapi || codigoSinapi === '0') continue;
      const descricao = row[cab.colDescricao] ? String(row[cab.colDescricao]).trim() : '';
      const unidade = row[cab.colUnidade] ? String(row[cab.colUnidade]).trim() : '';

      let comp = composicoesMap.get(codigoSinapi);
      if (!comp) {
        comp = {
          codigoSinapi,
          descricao,
          unidade,
          classificacao,
          precos: { naoDesonerado: {}, desonerado: {} },
          pctAtribuidoSp: { naoDesonerado: {}, desonerado: {} },
          itens: [],
        };
        composicoesMap.set(codigoSinapi, comp);
      }
      for (const uf of UFS) {
        const preco = toFloat(row[cab.colsUf[uf]]);
        if (preco === null || preco <= 0) continue;
        comp.precos[cfg.chave][uf] = preco;
        if (cab.colsPctAs && cab.colsPctAs[uf] !== undefined) {
          const pctAs = parsePctAtribuidoSp(row[cab.colsPctAs[uf]]);
          if (pctAs !== null) {
            comp.pctAtribuidoSp[cfg.chave][uf] = pctAs;
          }
        }
      }
    }
  }

  const rowsAnalitico = lerAba(workbook, 'Analítico');
  const cabAn = localizarCabecalhoAbaSinapi(rowsAnalitico, 'ANALITICO', 'Analítico');
  const dadosAnalitico = rowsAnalitico
    .slice(cabAn.linhaDadosInicio)
    .filter((r) => r && r.some((c) => c !== null && c !== undefined));
  let compAtual = null;
  for (const row of dadosAnalitico) {
    const codigoComp = row[cabAn.colCompCodigo] !== null && row[cabAn.colCompCodigo] !== undefined
      ? String(row[cabAn.colCompCodigo]).trim()
      : null;
    const itemTipo = row[cabAn.colItemTipo] ? String(row[cabAn.colItemTipo]).trim() : null;
    const itemCodigo = row[cabAn.colItemCodigo] !== null && row[cabAn.colItemCodigo] !== undefined
      ? String(row[cabAn.colItemCodigo]).trim()
      : null;
    const itemDescricao = cabAn.colDescricao !== -1 && row[cabAn.colDescricao]
      ? String(row[cabAn.colDescricao]).trim()
      : '';
    const unidade = cabAn.colUnidade !== -1 && row[cabAn.colUnidade]
      ? String(row[cabAn.colUnidade]).trim()
      : '';
    const coeficiente = toFloat(row[cabAn.colCoeficiente]);

    if (!itemTipo && codigoComp) {
      compAtual = composicoesMap.get(codigoComp) || null;
      continue;
    }
    if (itemTipo && itemCodigo && coeficiente !== null && coeficiente >= 0 && compAtual) {
      compAtual.itens.push({ itemCodigo, itemTipo, itemDescricao, unidade, coeficiente });
    }
  }

  const pacote = {
    format: SINAPI_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: 'SINAPI Caixa (XLSX)',
    referencia: { mes: mesNum, ano: anoNum },
    ufs: [...UFS],
    insumos: Array.from(insumosMap.values()),
    composicoes: Array.from(composicoesMap.values()),
  };

  const validacao = validarPacoteSinapi(pacote);
  if (!validacao.valido) {
    throw new Error(`Planilha SINAPI gerou pacote inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
  }

  const normalizado = validacao.pacoteNormalizado;
  if (validarVolumeMinimo) {
    const resVol = validarVolumeMinimoSinapi(normalizado);
    if (!resVol.ok) {
      throw new Error(`Trava SINAPI (Volume Mínimo) falhou: ${resVol.erros.join('; ')}`);
    }
  }
  if (validarConsistencia) {
    const resCons = validarConsistenciaPrecosSinapi(normalizado);
    if (!resCons.ok) {
      throw new Error(`Trava SINAPI (Consistência de Preços) falhou: ${resCons.erros.slice(0, 5).join('; ')}`);
    }
  }

  return normalizado;
}

// ─── Helpers SQL Bulk (SQLite + PostgreSQL) ──────────────────────────────────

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

/**
 * Importa um pacote orcalivre-sinapi v1 validado usando bulk multi-row
 * INSERT ... ON CONFLICT DO UPDATE (compatível com SQLite e PostgreSQL).
 */
async function importarPacoteSinapi(
  prisma,
  pacoteRaw,
  { onProgress, origemObservacao, validarSaltoVsBanco = true } = {}
) {
  if (importacaoEmAndamento) {
    const err = new Error('Já existe uma importação SINAPI em andamento. Aguarde a conclusão.');
    err.status = 409;
    throw err;
  }

  const validacao = validarPacoteSinapi(pacoteRaw);
  if (!validacao.valido) {
    const err = new Error(`Pacote SINAPI inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
    err.status = 400;
    err.erros = validacao.erros;
    throw err;
  }

  const pacote = validacao.pacoteNormalizado;
  const { mes, ano } = pacote.referencia;

  // Adquire lock ANTES de qualquer await assíncrono (evita race condition em chamadas simultâneas)
  importacaoEmAndamento = true;
  const inicio = Date.now();
  let versaoId = null;

  try {
    // Trava 4 — Detector de Salto Anômalo vs. Versão Ativa no Banco (fail-closed antes de gravar)
    if (validarSaltoVsBanco) {
      const resSalto = await validarSaltoAnomaloSinapiBanco(prisma, pacote);
      if (!resSalto.ok) {
        const err = new Error(resSalto.erro);
        err.status = 422;
        err.saltoMediano = resSalto.medianaAbs;
        throw err;
      }
    }

    const sqlite = config.isSqlite();
    const emitir = (percentual, mensagem) => {
      if (typeof onProgress === 'function') {
        onProgress(percentual, mensagem);
      }
    };

    // 1. Registrar/atualizar versão como PROCESSANDO
    const versaoExistente = await prisma.sinapiAtualizacao.findFirst({
      where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano },
    });
    if (versaoExistente) {
      versaoId = versaoExistente.id;
      await prisma.sinapiAtualizacao.update({
        where: { id: versaoId },
        data: { status: 'PROCESSANDO', ativa: false },
      });
    } else {
      const criada = await prisma.sinapiAtualizacao.create({
        data: {
          estado: 'NACIONAL',
          dataReferencia: new Date(Date.UTC(ano, mes - 1, 1)),
          status: 'PROCESSANDO',
          mesReferencia: mes,
          anoReferencia: ano,
          ativa: false,
        },
      });
      versaoId = criada.id;
    }

    const agora = valorAgora(sqlite);

    // ─── Fase 1: INSUMOS e PREÇOS (0% → 35%) ────────────────────────────────
    emitir(2, `Preparando ${pacote.insumos.length.toLocaleString('pt-BR')} insumos...`);

    const existentesInsumos = await prisma.insumo.findMany({
      select: { id: true, codigo: true },
    });
    const insumoIdMap = new Map(existentesInsumos.map((i) => [i.codigo, i.id]));

    // Deduplicar por codigo (evita erro ON CONFLICT no PostgreSQL)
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

    // 12 colunas → chunk 70 (~840 params, seguro para SQLite <= 999)
    const chunksInsumos = fatiar(listaInsumos, 70);
    let insumosProcessados = 0;

    await executarGruposEmTransacao(prisma, chunksInsumos, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 12);
      const params = [];
      for (const ins of chunk) {
        params.push(
          ins.id,
          ins.codigo,
          ins.descricao,
          ins.unidade || '',
          'SINAPI',
          ins.classificacao,
          ins.origemPreco,
          mes,
          ano,
          valorBool(sqlite, true),
          agora,
          agora
        );
      }
      const sql = `
        INSERT INTO "insumos" (
          "id", "codigo", "descricao", "unidade", "fonte",
          "classificacao", "origemPreco", "mesReferencia", "anoReferencia",
          "ativo", "createdAt", "updatedAt"
        ) VALUES ${valuesSql}
        ON CONFLICT ("codigo") DO UPDATE SET
          "descricao" = EXCLUDED."descricao",
          "unidade" = EXCLUDED."unidade",
          "fonte" = EXCLUDED."fonte",
          "classificacao" = EXCLUDED."classificacao",
          "origemPreco" = EXCLUDED."origemPreco",
          "mesReferencia" = EXCLUDED."mesReferencia",
          "anoReferencia" = EXCLUDED."anoReferencia",
          "ativo" = EXCLUDED."ativo",
          "updatedAt" = EXCLUDED."updatedAt"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      insumosProcessados += chunk.length;
      const pct = 2 + Math.round((insumosProcessados / Math.max(1, listaInsumos.length)) * 13);
      emitir(pct, `Insumos: ${insumosProcessados.toLocaleString('pt-BR')}/${listaInsumos.length.toLocaleString('pt-BR')}...`);
    });

    // Montar preços de insumos deduplicados por (insumoId, uf, desonerado)
    const precosInsumoDedup = new Map();
    for (const ins of listaInsumos) {
      const naoDes = ins.precos?.naoDesonerado || {};
      for (const [uf, preco] of Object.entries(naoDes)) {
        precosInsumoDedup.set(`${ins.id}|${uf}|0`, { insumoId: ins.id, uf, desonerado: false, preco });
      }
      const des = ins.precos?.desonerado || {};
      for (const [uf, preco] of Object.entries(des)) {
        precosInsumoDedup.set(`${ins.id}|${uf}|1`, { insumoId: ins.id, uf, desonerado: true, preco });
      }
    }
    const listaPrecosInsumo = Array.from(precosInsumoDedup.values());

    // 5 colunas → chunk 180 (900 params)
    const chunksPrecosInsumo = fatiar(listaPrecosInsumo, 180);
    let precosInsumoProcessados = 0;

    await executarGruposEmTransacao(prisma, chunksPrecosInsumo, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 5);
      const params = [];
      for (const p of chunk) {
        params.push(crypto.randomUUID(), p.insumoId, p.uf, valorBool(sqlite, p.desonerado), p.preco);
      }
      const sql = `
        INSERT INTO "insumo_precos" ("id", "insumoId", "uf", "desonerado", "precoUnitario")
        VALUES ${valuesSql}
        ON CONFLICT ("insumoId", "uf", "desonerado") DO UPDATE SET
          "precoUnitario" = EXCLUDED."precoUnitario"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      precosInsumoProcessados += chunk.length;
      if (precosInsumoProcessados % 1800 === 0 || precosInsumoProcessados === listaPrecosInsumo.length) {
        const pct = 15 + Math.round((precosInsumoProcessados / Math.max(1, listaPrecosInsumo.length)) * 20);
        emitir(pct, `Preços de insumos: ${precosInsumoProcessados.toLocaleString('pt-BR')}/${listaPrecosInsumo.length.toLocaleString('pt-BR')}...`);
      }
    });

    // ─── Fase 2: COMPOSIÇÕES e PREÇOS (35% → 75%) ───────────────────────────
    emitir(35, `Preparando ${pacote.composicoes.length.toLocaleString('pt-BR')} composições...`);

    const existentesComps = await prisma.composicao.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      select: { id: true, codigoSinapi: true },
    });
    const compIdMap = new Map(existentesComps.map((c) => [c.codigoSinapi, c.id]));

    const compsDedup = new Map();
    for (const comp of pacote.composicoes) {
      let id = compIdMap.get(comp.codigoSinapi);
      if (!id) {
        id = crypto.randomUUID();
        compIdMap.set(comp.codigoSinapi, id);
      }
      compsDedup.set(comp.codigoSinapi, { ...comp, id });
    }
    const listaComps = Array.from(compsDedup.values());

    // 10 colunas → chunk 90 (900 params)
    const chunksComps = fatiar(listaComps, 90);
    let compsProcessadas = 0;

    await executarGruposEmTransacao(prisma, chunksComps, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 10);
      const params = [];
      for (const comp of chunk) {
        params.push(
          comp.id,
          comp.codigoSinapi,
          comp.descricao,
          comp.unidade || '',
          comp.classificacao,
          mes,
          ano,
          valorBool(sqlite, true),
          agora,
          agora
        );
      }
      const sql = `
        INSERT INTO "composicoes" (
          "id", "codigoSinapi", "descricao", "unidade", "classificacao",
          "mesReferencia", "anoReferencia", "ativo", "createdAt", "updatedAt"
        ) VALUES ${valuesSql}
        ON CONFLICT ("codigoSinapi", "mesReferencia", "anoReferencia") DO UPDATE SET
          "descricao" = EXCLUDED."descricao",
          "unidade" = EXCLUDED."unidade",
          "classificacao" = EXCLUDED."classificacao",
          "ativo" = EXCLUDED."ativo",
          "updatedAt" = EXCLUDED."updatedAt"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      compsProcessadas += chunk.length;
      const pct = 35 + Math.round((compsProcessadas / Math.max(1, listaComps.length)) * 15);
      emitir(pct, `Composições: ${compsProcessadas.toLocaleString('pt-BR')}/${listaComps.length.toLocaleString('pt-BR')}...`);
    });

    const precosCompDedup = new Map();
    for (const comp of listaComps) {
      const naoDes = comp.precos?.naoDesonerado || {};
      const pctNaoDes = comp.pctAtribuidoSp?.naoDesonerado || {};
      for (const [uf, preco] of Object.entries(naoDes)) {
        const pctVal = pctNaoDes[uf] !== undefined && pctNaoDes[uf] !== null ? pctNaoDes[uf] : null;
        precosCompDedup.set(`${comp.id}|${uf}|0`, { composicaoId: comp.id, uf, desonerado: false, preco, pctAtribuidoSp: pctVal });
      }
      const des = comp.precos?.desonerado || {};
      const pctDes = comp.pctAtribuidoSp?.desonerado || {};
      for (const [uf, preco] of Object.entries(des)) {
        const pctVal = pctDes[uf] !== undefined && pctDes[uf] !== null ? pctDes[uf] : null;
        precosCompDedup.set(`${comp.id}|${uf}|1`, { composicaoId: comp.id, uf, desonerado: true, preco, pctAtribuidoSp: pctVal });
      }
    }
    const listaPrecosComp = Array.from(precosCompDedup.values());

    // 6 colunas → chunk 150 (900 params, seguro para SQLite <= 999)
    const chunksPrecosComp = fatiar(listaPrecosComp, 150);
    let precosCompProcessados = 0;

    await executarGruposEmTransacao(prisma, chunksPrecosComp, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 6);
      const params = [];
      for (const p of chunk) {
        params.push(crypto.randomUUID(), p.composicaoId, p.uf, valorBool(sqlite, p.desonerado), p.preco, p.pctAtribuidoSp);
      }
      const sql = `
        INSERT INTO "composicao_precos" ("id", "composicaoId", "uf", "desonerado", "precoUnitario", "pctAtribuidoSp")
        VALUES ${valuesSql}
        ON CONFLICT ("composicaoId", "uf", "desonerado") DO UPDATE SET
          "precoUnitario" = EXCLUDED."precoUnitario",
          "pctAtribuidoSp" = EXCLUDED."pctAtribuidoSp"
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      precosCompProcessados += chunk.length;
      if (precosCompProcessados % 1800 === 0 || precosCompProcessados === listaPrecosComp.length) {
        const pct = 50 + Math.round((precosCompProcessados / Math.max(1, listaPrecosComp.length)) * 25);
        emitir(pct, `Preços de composições: ${precosCompProcessados.toLocaleString('pt-BR')}/${listaPrecosComp.length.toLocaleString('pt-BR')}...`);
      }
    });

    // ─── Fase 3: ANALÍTICO (75% → 95%) ──────────────────────────────────────
    emitir(75, 'Atualizando detalhamento analítico das composições...');

    // Remover analítico apenas das composições desta versão (preserva histórico)
    const idsCompsVersao = listaComps.map((c) => c.id);
    if (idsCompsVersao.length > 0) {
      const chunksDelete = fatiar(idsCompsVersao, 500);
      for (const idsChunk of chunksDelete) {
        await prisma.composicaoInsumo.deleteMany({
          where: { composicaoId: { in: idsChunk } },
        });
      }
    }

    const itensAnalitico = [];
    for (const comp of listaComps) {
      for (const it of comp.itens || []) {
        itensAnalitico.push({
          id: crypto.randomUUID(),
          composicaoId: comp.id,
          itemCodigo: it.itemCodigo,
          itemTipo: it.itemTipo,
          itemDescricao: it.itemDescricao || '',
          unidade: it.unidade || '',
          coeficiente: it.coeficiente,
        });
      }
    }

    // 7 colunas → chunk 120 (840 params)
    const chunksAnalitico = fatiar(itensAnalitico, 120);
    let analiticoProcessado = 0;

    await executarGruposEmTransacao(prisma, chunksAnalitico, async (tx, chunk) => {
      const valuesSql = montarValuesPlaceholders(sqlite, chunk.length, 7);
      const params = [];
      for (const it of chunk) {
        params.push(
          it.id,
          it.composicaoId,
          it.itemCodigo,
          it.itemTipo,
          it.itemDescricao,
          it.unidade,
          it.coeficiente
        );
      }
      const sql = `
        INSERT INTO "composicao_insumos" (
          "id", "composicaoId", "itemCodigo", "itemTipo",
          "itemDescricao", "unidade", "coeficiente"
        ) VALUES ${valuesSql}
      `;
      await tx.$executeRawUnsafe(sql, ...params);
      analiticoProcessado += chunk.length;
      if (analiticoProcessado % 1200 === 0 || analiticoProcessado === itensAnalitico.length) {
        const pct = 75 + Math.round((analiticoProcessado / Math.max(1, itensAnalitico.length)) * 20);
        emitir(pct, `Analítico: ${analiticoProcessado.toLocaleString('pt-BR')}/${itensAnalitico.length.toLocaleString('pt-BR')} itens...`);
      }
    });

    // ─── Fase 4: Ativar versão (95% → 100%) ─────────────────────────────────
    emitir(96, 'Ativando versão SINAPI...');

    const duracaoMs = Date.now() - inicio;
    const totalPrecos = listaPrecosInsumo.length + listaPrecosComp.length;
    const obsTexto =
      origemObservacao ||
      `Importado via pacote OrçaLivre v1 em ${new Date().toLocaleString('pt-BR')} (${(duracaoMs / 1000).toFixed(1)}s). Analítico: ${itensAnalitico.length.toLocaleString('pt-BR')} itens.`;

    await prisma.$transaction([
      prisma.composicao.updateMany({
        where: { NOT: { mesReferencia: mes, anoReferencia: ano } },
        data: { ativo: false },
      }),
      prisma.composicao.updateMany({
        where: { mesReferencia: mes, anoReferencia: ano },
        data: { ativo: true },
      }),
      prisma.sinapiAtualizacao.updateMany({
        where: { estado: 'NACIONAL', NOT: { id: versaoId } },
        data: { ativa: false },
      }),
      prisma.sinapiAtualizacao.update({
        where: { id: versaoId },
        data: {
          status: 'SUCESSO',
          ativa: true,
          totalInsumos: listaInsumos.length,
          totalComposicoes: listaComps.length,
          observacoes: obsTexto,
        },
      }),
    ]);

    emitir(100, 'Importação SINAPI concluída!');

    return {
      mes,
      ano,
      totalInsumos: listaInsumos.length,
      totalComposicoes: listaComps.length,
      totalPrecos,
      totalAnalitico: itensAnalitico.length,
      duracaoMs,
    };
  } catch (err) {
    if (versaoId) {
      await prisma.sinapiAtualizacao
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
 * Exporta uma versão SINAPI cadastrada no banco para o formato oficial orcalivre-sinapi v1.
 * Usa queries planas em memória para evitar limite de bind params no SQLite e otimizar performance.
 */
async function exportarPacoteSinapi(prisma, versaoId) {
  const versao = await prisma.sinapiAtualizacao.findUnique({ where: { id: versaoId } });
  if (!versao) {
    const err = new Error('Versão SINAPI não encontrada.');
    err.status = 404;
    throw err;
  }

  const mes = Number(versao.mesReferencia);
  const ano = Number(versao.anoReferencia);
  if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    const err = new Error('Versão SINAPI sem mês/ano de referência válidos para exportação.');
    err.status = 400;
    throw err;
  }

  const [insumosDb, insumoPrecosDb, composicoesDb, composicaoPrecosDb, composicaoItensDb] = await Promise.all([
    prisma.insumo.findMany({
      where: { ativo: true, fonte: 'SINAPI' },
      select: {
        id: true,
        codigo: true,
        descricao: true,
        unidade: true,
        classificacao: true,
        origemPreco: true,
      },
      orderBy: { codigo: 'asc' },
    }),
    prisma.insumoPreco.findMany({
      select: {
        insumoId: true,
        uf: true,
        desonerado: true,
        precoUnitario: true,
      },
    }),
    prisma.composicao.findMany({
      where: { mesReferencia: mes, anoReferencia: ano },
      select: {
        id: true,
        codigoSinapi: true,
        descricao: true,
        unidade: true,
        classificacao: true,
      },
      orderBy: { codigoSinapi: 'asc' },
    }),
    prisma.composicaoPreco.findMany({
      select: {
        composicaoId: true,
        uf: true,
        desonerado: true,
        precoUnitario: true,
        pctAtribuidoSp: true,
      },
    }),
    prisma.composicaoInsumo.findMany({
      select: {
        composicaoId: true,
        itemCodigo: true,
        itemTipo: true,
        itemDescricao: true,
        unidade: true,
        coeficiente: true,
      },
    }),
  ]);

  const ufsEncontradas = new Set();

  const insumoPrecosMap = new Map();
  for (const p of insumoPrecosDb) {
    if (p.precoUnitario === null || p.precoUnitario === undefined) continue;
    const val = Number(p.precoUnitario);
    if (!Number.isFinite(val) || val < 0) continue;
    let bucket = insumoPrecosMap.get(p.insumoId);
    if (!bucket) {
      bucket = { naoDesonerado: {}, desonerado: {} };
      insumoPrecosMap.set(p.insumoId, bucket);
    }
    const chave = p.desonerado ? 'desonerado' : 'naoDesonerado';
    bucket[chave][p.uf] = val;
    ufsEncontradas.add(p.uf);
  }

  const compIdsSet = new Set(composicoesDb.map((c) => c.id));

  const compPrecosMap = new Map();
  const compPctAsMap = new Map();
  for (const p of composicaoPrecosDb) {
    if (!compIdsSet.has(p.composicaoId)) continue;
    if (p.precoUnitario === null || p.precoUnitario === undefined) continue;
    const val = Number(p.precoUnitario);
    if (!Number.isFinite(val) || val < 0) continue;
    let bucket = compPrecosMap.get(p.composicaoId);
    if (!bucket) {
      bucket = { naoDesonerado: {}, desonerado: {} };
      compPrecosMap.set(p.composicaoId, bucket);
    }
    const chave = p.desonerado ? 'desonerado' : 'naoDesonerado';
    bucket[chave][p.uf] = val;
    ufsEncontradas.add(p.uf);

    if (p.pctAtribuidoSp !== null && p.pctAtribuidoSp !== undefined) {
      const pct = Number(p.pctAtribuidoSp);
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        let pctBucket = compPctAsMap.get(p.composicaoId);
        if (!pctBucket) {
          pctBucket = { naoDesonerado: {}, desonerado: {} };
          compPctAsMap.set(p.composicaoId, pctBucket);
        }
        pctBucket[chave][p.uf] = Math.round(pct * 100) / 100;
      }
    }
  }

  const compItensMap = new Map();
  for (const it of composicaoItensDb) {
    if (!compIdsSet.has(it.composicaoId)) continue;
    const coef = Number(it.coeficiente);
    if (!Number.isFinite(coef) || coef < 0) continue;
    let lista = compItensMap.get(it.composicaoId);
    if (!lista) {
      lista = [];
      compItensMap.set(it.composicaoId, lista);
    }
    lista.push({
      itemCodigo: it.itemCodigo,
      itemTipo: it.itemTipo,
      itemDescricao: it.itemDescricao || '',
      unidade: it.unidade || '',
      coeficiente: coef,
    });
  }

  const pacoteBruto = {
    format: SINAPI_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: 'OrçaLivre Export',
    referencia: { mes, ano },
    ufs: ufsEncontradas.size > 0 ? UFS.filter((u) => ufsEncontradas.has(u)) : [...UFS],
    insumos: insumosDb.map((ins) => ({
      codigo: ins.codigo,
      descricao: ins.descricao,
      unidade: ins.unidade || '',
      classificacao: ins.classificacao || null,
      origemPreco: ins.origemPreco || null,
      precos: insumoPrecosMap.get(ins.id) || { naoDesonerado: {}, desonerado: {} },
    })),
    composicoes: composicoesDb.map((comp) => ({
      codigoSinapi: comp.codigoSinapi,
      descricao: comp.descricao,
      unidade: comp.unidade || '',
      classificacao: comp.classificacao || null,
      precos: compPrecosMap.get(comp.id) || { naoDesonerado: {}, desonerado: {} },
      ...(compPctAsMap.has(comp.id) ? { pctAtribuidoSp: compPctAsMap.get(comp.id) } : {}),
      itens: compItensMap.get(comp.id) || [],
    })),
  };

  const validacao = validarPacoteSinapi(pacoteBruto);
  if (!validacao.valido) {
    const err = new Error(`Pacote exportado inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
    err.status = 500;
    throw err;
  }

  const filename = `orcalivre-sinapi-${ano}-${String(mes).padStart(2, '0')}.json.gz`;
  return {
    pacote: validacao.pacoteNormalizado,
    mes,
    ano,
    filename,
  };
}

module.exports = {
  isImportacaoSinapiEmAndamento,
  converterWorkbookSinapiParaPacote,
  importarPacoteSinapi,
  exportarPacoteSinapi,
};
