'use strict';
// lib/busca.js — Helpers de busca case-insensitive e sem acentos compatíveis com SQLite e PostgreSQL
const config = require('./config');

const CHARS_ORIGEM_LOWER = 'áàâãéêíóôõúç';
const CHARS_ORIGEM_UPPER = 'ÁÀÂÃÉÊÍÓÔÕÚÇ';
const CHARS_DESTINO      = 'aaaaeeiooouc';

/**
 * Normaliza uma string em JS: remove diacríticos e converte para minúsculas.
 */
function normalizarTexto(str) {
  return (str ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Quebra um texto de busca em palavras não vazias.
 */
function extrairPalavras(texto) {
  if (!texto) return [];
  return String(texto).trim().split(/\s+/).filter(Boolean);
}

/**
 * Verifica em memória se um registro corresponde às palavras de busca (AND de ORs)
 * e não contém nenhuma das palavras de exclusão no campo de descrição.
 */
function correspondePalavras(campos, busca, naoContem, campoDescricao = null) {
  const palavrasBusca = extrairPalavras(busca).map(normalizarTexto);
  const palavrasNao = extrairPalavras(naoContem).map(normalizarTexto);

  if (palavrasBusca.length > 0) {
    const camposNorm = campos.map(normalizarTexto);
    for (const p of palavrasBusca) {
      if (!camposNorm.some(c => c.includes(p))) return false;
    }
  }

  if (palavrasNao.length > 0) {
    const alvoNao = normalizarTexto(campoDescricao !== null ? campoDescricao : (campos[0] ?? ''));
    for (const p of palavrasNao) {
      if (alvoNao.includes(p)) return false;
    }
  }

  return true;
}

/**
 * Aplica REPLACE apenas para um conjunto pequeno de caracteres (evita estourar parser stack do SQLite).
 */
function sqlReplaceChars(exprInicial, origens, destinos) {
  let expr = exprInicial;
  for (let i = 0; i < origens.length; i++) {
    expr = `REPLACE(${expr}, '${origens[i]}', '${destinos[i]}')`;
  }
  return expr;
}

/**
 * Gera expressão SQL que normaliza uma coluna (lowercase + remove acentos PT-BR).
 * Em PostgreSQL usa TRANSLATE; em SQLite usa apenas os 12 acentos minúsculos
 * (use buscarIdsPaginados para normalização completa maiúsculas + minúsculas em 2 etapas via CTE).
 */
function sqlNormalizarColuna(colExpr) {
  const base = `COALESCE(${colExpr}, '')`;
  if (!config.isSqlite()) {
    return `TRANSLATE(LOWER(${base}), '${CHARS_ORIGEM_LOWER}', '${CHARS_DESTINO}')`;
  }
  return sqlReplaceChars(`LOWER(${base})`, CHARS_ORIGEM_LOWER, CHARS_DESTINO);
}

/**
 * Escapa curingas de LIKE (\, %, _) e envolve o termo em %...%
 */
function escaparLike(termo) {
  const norm = normalizarTexto(termo);
  const escaped = norm.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
  return `%${escaped}%`;
}

/**
 * Executa busca paginada de IDs usando SQL parametrizado compatível com SQLite e PostgreSQL.
 * Em SQLite, normaliza maiúsculas e minúsculas acentuadas em duas CTEs curtas para nunca
 * atingir o limite de profundidade do parser SQLite.
 * Retorna { ids: string[], total: number }.
 */
async function buscarIdsPaginados({
  prisma,
  tabela,
  alias,
  colunasBusca = [],
  colunaNaoContem = null,
  colunaGrupo = null,
  grupo = null,
  busca = null,
  naoContem = null,
  whereExtraSql = [],
  paramsExtras = [],
  orderBySql,
  page = 1,
  limit = 40,
}) {
  const sqlite = config.isSqlite();
  const params = [];
  const nextPlaceholder = (val) => {
    params.push(val);
    return sqlite ? '?' : `$${params.length}`;
  };

  // Coleta colunas que precisam de normalização (para pipeline CTE em SQLite)
  const palavrasBusca = extrairPalavras(busca);
  const palavrasNao = extrairPalavras(naoContem);
  const colunasUnicas = new Set();
  if (colunaGrupo && grupo) colunasUnicas.add(colunaGrupo);
  if (palavrasBusca.length > 0) colunasBusca.forEach(c => colunasUnicas.add(c));
  if (palavrasNao.length > 0 && colunaNaoContem) colunasUnicas.add(colunaNaoContem);
  const listaColsNorm = Array.from(colunasUnicas);

  // Mapeia nome da coluna -> expressão normalizada (no SQLite referencia alias da CTE)
  const colNormExpr = (col) => sqlite
    ? `"_n_${col}"`
    : sqlNormalizarColuna(`${alias}."${col}"`);

  // Constrói condições extras (apenas colunas da tabela base)
  const condicoesBase = [];
  for (const extra of whereExtraSql) {
    let expr = extra;
    if (paramsExtras.length > 0) {
      expr = expr.replace(/\{\{P(\d+)\}\}/g, (_m, n) => nextPlaceholder(paramsExtras[Number(n)]));
    }
    condicoesBase.push(expr);
  }

  // Constrói condições de filtro textual
  const condicoesTexto = [];
  if (colunaGrupo && grupo) {
    const ph = nextPlaceholder(escaparLike(grupo));
    condicoesTexto.push(`${colNormExpr(colunaGrupo)} LIKE ${ph} ESCAPE '\\'`);
  }
  if (palavrasBusca.length > 0 && colunasBusca.length > 0) {
    for (const palavra of palavrasBusca) {
      const pattern = escaparLike(palavra);
      const ors = colunasBusca.map(col => {
        const ph = nextPlaceholder(pattern);
        return `${colNormExpr(col)} LIKE ${ph} ESCAPE '\\'`;
      });
      condicoesTexto.push(`(${ors.join(' OR ')})`);
    }
  }
  if (palavrasNao.length > 0 && colunaNaoContem) {
    for (const palavra of palavrasNao) {
      const ph = nextPlaceholder(escaparLike(palavra));
      condicoesTexto.push(`${colNormExpr(colunaNaoContem)} NOT LIKE ${ph} ESCAPE '\\'`);
    }
  }

  const limitNum = Math.max(1, Number(limit) || 40);
  const pageNum = Math.max(1, Number(page) || 1);
  const offsetNum = (pageNum - 1) * limitNum;

  const phLimit = sqlite ? '?' : `$${params.length + 1}`;
  const phOffset = sqlite ? '?' : `$${params.length + 2}`;

  let countSql;
  let idsSql;

  if (sqlite && listaColsNorm.length > 0) {
    const whereBase = condicoesBase.length > 0 ? `WHERE ${condicoesBase.join(' AND ')}` : '';
    const whereTexto = condicoesTexto.length > 0 ? `WHERE ${condicoesTexto.join(' AND ')}` : '';
    const orderByCol = orderBySql.replace(new RegExp(`\\b${alias}\\.`, 'g'), '');

    const colsSelectOrig = listaColsNorm.map(c => `${alias}."${c}"`).join(', ');
    const colsSelectOrder = listaColsNorm
      .filter(c => c !== 'id')
      .map(c => `${alias}."${c}"`)
      .join(', ');
    // Mantém coluna de ordenação (ex: codigoSinapi / codigo) mesmo que não esteja em listaColsNorm
    const colOrderMatch = orderByCol.match(/"([^"]+)"/);
    const colOrderExtra = colOrderMatch && !listaColsNorm.includes(colOrderMatch[1]) && colOrderMatch[1] !== 'id'
      ? `${alias}."${colOrderMatch[1]}"`
      : null;

    const baseSelectCols = [`${alias}."id"`, ...(colOrderExtra ? [colOrderExtra] : []), colsSelectOrig]
      .filter(Boolean)
      .join(', ');

    const step1Cols = [
      '"id"',
      ...(colOrderExtra ? [`"${colOrderMatch[1]}"`] : []),
      ...listaColsNorm.map(c => `${sqlReplaceChars(`COALESCE("${c}", '')`, CHARS_ORIGEM_UPPER, CHARS_DESTINO)} AS "_u_${c}"`),
    ].join(', ');

    const step2Cols = [
      '"id"',
      ...(colOrderExtra ? [`"${colOrderMatch[1]}"`] : []),
      ...listaColsNorm.map(c => `${sqlReplaceChars(`LOWER("_u_${c}")`, CHARS_ORIGEM_LOWER, CHARS_DESTINO)} AS "_n_${c}"`),
    ].join(', ');

    const ctePrefix =
      `WITH _base AS (SELECT ${baseSelectCols} FROM "${tabela}" ${alias} ${whereBase}), ` +
      `_s1 AS (SELECT ${step1Cols} FROM _base), ` +
      `_norm AS (SELECT ${step2Cols} FROM _s1) `;

    countSql = `${ctePrefix}SELECT COUNT(*) AS total FROM _norm ${whereTexto}`;
    idsSql = `${ctePrefix}SELECT "id" FROM _norm ${whereTexto} ORDER BY ${orderByCol} LIMIT ${phLimit} OFFSET ${phOffset}`;
    void colsSelectOrder;
  } else {
    const todasConds = [...condicoesBase, ...condicoesTexto];
    const whereClause = todasConds.length > 0 ? `WHERE ${todasConds.join(' AND ')}` : '';
    countSql = `SELECT COUNT(*) AS total FROM "${tabela}" ${alias} ${whereClause}`;
    idsSql = `SELECT ${alias}."id" FROM "${tabela}" ${alias} ${whereClause} ORDER BY ${orderBySql} LIMIT ${phLimit} OFFSET ${phOffset}`;
  }

  const paramsCount = [...params];
  const paramsIds = [...params, limitNum, offsetNum];

  const [countRows, idRows] = await Promise.all([
    prisma.$queryRawUnsafe(countSql, ...paramsCount),
    prisma.$queryRawUnsafe(idsSql, ...paramsIds),
  ]);

  const total = Number(countRows?.[0]?.total ?? 0);
  const ids = (idRows || []).map(r => r.id);

  return { ids, total };
}

/**
 * Divide um array em lotes menores para respeitar limites de parâmetros SQL no SQLite.
 */
function chunkArray(arr, size = 200) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

module.exports = {
  normalizarTexto,
  extrairPalavras,
  correspondePalavras,
  sqlNormalizarColuna,
  escaparLike,
  buscarIdsPaginados,
  chunkArray,
};
