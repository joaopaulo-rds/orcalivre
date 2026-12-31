'use strict';
// lib/sqliteMigrator.js — Auto-migração idempotente para bancos SQLite existentes (v1.0.0 → v1.1.0+)

const MIGRACOES_COLUNAS_SQLITE = {
  empresas: [
    ['documento', 'TEXT'],
    ['tipoDocumento', 'TEXT'],
    ['conselhoTipo', 'TEXT'],
    ['conselhoNumero', 'TEXT'],
    ['responsavelTecnico', 'TEXT'],
    ['telefone', 'TEXT'],
    ['emailComercial', 'TEXT'],
    ['cidadeUf', 'TEXT'],
    ['endereco', 'TEXT'],
    ['logoBase64', 'TEXT'],
  ],
  orcamentos: [
    ['bdiDetalhesJson', 'TEXT'],
    ['validadeDias', 'INTEGER DEFAULT 30'],
    ['condicoesPagamento', 'TEXT'],
    ['prazoExecucao', 'TEXT'],
    ['mesReferenceGoinfra', 'INTEGER'],
    ['anoReferenceGoinfra', 'INTEGER'],
  ],
  orcamento_itens: [
    ['baseOrigem', 'TEXT'],
  ],
  cub_valores: [
    ['possuiComposicao', 'BOOLEAN NOT NULL DEFAULT 1'],
  ],
  composicao_precos: [
    ['pctAtribuidoSp', 'DECIMAL'],
  ],
};

const MIGRACOES_INDICES_SQLITE = [
  {
    tabela: 'cub_valores',
    nome: 'cub_valores_estado_projetoPadraoId_desonerado_mesReferencia_idx',
    sql: 'CREATE INDEX IF NOT EXISTS "cub_valores_estado_projetoPadraoId_desonerado_mesReferencia_idx" ON "cub_valores"("estado", "projetoPadraoId", "desonerado", "mesReferencia");',
  },
  {
    tabela: 'cub_valores',
    nome: 'cub_valores_mesReferencia_projetoPadraoId_desonerado_idx',
    sql: 'CREATE INDEX IF NOT EXISTS "cub_valores_mesReferencia_projetoPadraoId_desonerado_idx" ON "cub_valores"("mesReferencia", "projetoPadraoId", "desonerado");',
  },
];

const MIGRACOES_TABELAS_SQLITE = [
  {
    nome: 'medicoes',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "medicoes" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "orcamentoId" TEXT NOT NULL,
        "empresaId" TEXT NOT NULL,
        "numero" INTEGER NOT NULL,
        "descricao" TEXT NOT NULL,
        "dataInicio" DATETIME NOT NULL,
        "dataFim" DATETIME NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'ABERTA',
        "observacoes" TEXT,
        "valorTotalMedido" DECIMAL NOT NULL DEFAULT 0,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL,
        CONSTRAINT "medicoes_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES "orcamentos" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "medicoes_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
      );
    `,
    indexesSql: [
      'CREATE INDEX IF NOT EXISTS "medicoes_orcamentoId_idx" ON "medicoes"("orcamentoId");',
      'CREATE INDEX IF NOT EXISTS "medicoes_empresaId_idx" ON "medicoes"("empresaId");',
      'CREATE UNIQUE INDEX IF NOT EXISTS "medicoes_orcamentoId_numero_key" ON "medicoes"("orcamentoId", "numero");',
    ],
  },
  {
    nome: 'medicao_itens',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "medicao_itens" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "medicaoId" TEXT NOT NULL,
        "orcamentoItemId" TEXT NOT NULL,
        "quantidadeMedida" DECIMAL NOT NULL DEFAULT 0,
        "percentualMedido" DECIMAL NOT NULL DEFAULT 0,
        "valorMedido" DECIMAL NOT NULL DEFAULT 0,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL,
        CONSTRAINT "medicao_itens_medicaoId_fkey" FOREIGN KEY ("medicaoId") REFERENCES "medicoes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "medicao_itens_orcamentoItemId_fkey" FOREIGN KEY ("orcamentoItemId") REFERENCES "orcamento_itens" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
    `,
    indexesSql: [
      'CREATE INDEX IF NOT EXISTS "medicao_itens_medicaoId_idx" ON "medicao_itens"("medicaoId");',
      'CREATE INDEX IF NOT EXISTS "medicao_itens_orcamentoItemId_idx" ON "medicao_itens"("orcamentoItemId");',
      'CREATE UNIQUE INDEX IF NOT EXISTS "medicao_itens_medicaoId_orcamentoItemId_key" ON "medicao_itens"("medicaoId", "orcamentoItemId");',
    ],
  },
  {
    nome: 'cub_insumos',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "cub_insumos" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "codigo" INTEGER NOT NULL,
        "nomeCurto" TEXT NOT NULL,
        "descricaoCompleta" TEXT NOT NULL,
        "unidade" TEXT NOT NULL,
        "categoria" TEXT NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `,
    indexesSql: [
      'CREATE UNIQUE INDEX IF NOT EXISTS "cub_insumos_codigo_key" ON "cub_insumos"("codigo");',
    ],
  },
  {
    nome: 'cub_insumo_precos',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "cub_insumo_precos" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "estado" TEXT NOT NULL,
        "mesReferencia" DATETIME NOT NULL,
        "insumoId" TEXT NOT NULL,
        "modalidade" TEXT NOT NULL,
        "precoMediano" DECIMAL NOT NULL,
        "fonte" TEXT NOT NULL DEFAULT 'CBIC',
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL,
        CONSTRAINT "cub_insumo_precos_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "cub_insumos" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
    `,
    indexesSql: [
      'CREATE UNIQUE INDEX IF NOT EXISTS "cub_insumo_precos_estado_mesReferencia_insumoId_modalidade_key" ON "cub_insumo_precos"("estado", "mesReferencia", "insumoId", "modalidade");',
      'CREATE INDEX IF NOT EXISTS "cub_insumo_precos_estado_insumoId_modalidade_mesReferencia_idx" ON "cub_insumo_precos"("estado", "insumoId", "modalidade", "mesReferencia");',
      'CREATE INDEX IF NOT EXISTS "cub_insumo_precos_mesReferencia_insumoId_modalidade_idx" ON "cub_insumo_precos"("mesReferencia", "insumoId", "modalidade");',
    ],
  },
  {
    nome: 'goinfra_atualizacoes',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "goinfra_atualizacoes" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "mesReferencia" INTEGER NOT NULL,
        "anoReferencia" INTEGER NOT NULL,
        "tabelaSemDeson" TEXT,
        "tabelaComDeson" TEXT,
        "dataBase" DATETIME NOT NULL,
        "totalInsumos" INTEGER NOT NULL DEFAULT 0,
        "totalComposicoes" INTEGER NOT NULL DEFAULT 0,
        "ativa" BOOLEAN NOT NULL DEFAULT false,
        "status" TEXT NOT NULL,
        "observacoes" TEXT,
        "executadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `,
    indexesSql: [
      'CREATE INDEX IF NOT EXISTS "goinfra_atualizacoes_mesReferencia_anoReferencia_idx" ON "goinfra_atualizacoes"("mesReferencia", "anoReferencia");',
    ],
  },
  {
    nome: 'goinfra_insumos',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "goinfra_insumos" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "codigo" TEXT NOT NULL,
        "descricao" TEXT NOT NULL,
        "unidade" TEXT NOT NULL,
        "tipo" TEXT NOT NULL,
        "grupo" TEXT,
        "salarioBase" DECIMAL,
        "encargosNaoDeson" DECIMAL,
        "encargosDeson" DECIMAL,
        "precoNaoDesonerado" DECIMAL,
        "precoDesonerado" DECIMAL,
        "mesReferencia" INTEGER NOT NULL,
        "anoReferencia" INTEGER NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL
      );
    `,
    indexesSql: [
      'CREATE UNIQUE INDEX IF NOT EXISTS "goinfra_insumos_codigo_mesReferencia_anoReferencia_key" ON "goinfra_insumos"("codigo", "mesReferencia", "anoReferencia");',
      'CREATE INDEX IF NOT EXISTS "goinfra_insumos_codigo_idx" ON "goinfra_insumos"("codigo");',
      'CREATE INDEX IF NOT EXISTS "goinfra_insumos_descricao_idx" ON "goinfra_insumos"("descricao");',
      'CREATE INDEX IF NOT EXISTS "goinfra_insumos_tipo_idx" ON "goinfra_insumos"("tipo");',
      'CREATE INDEX IF NOT EXISTS "goinfra_insumos_grupo_idx" ON "goinfra_insumos"("grupo");',
    ],
  },
  {
    nome: 'goinfra_composicoes',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "goinfra_composicoes" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "codigo" TEXT NOT NULL,
        "descricao" TEXT NOT NULL,
        "unidade" TEXT NOT NULL,
        "grupo" TEXT,
        "materialNaoDeson" DECIMAL,
        "maoObraNaoDeson" DECIMAL,
        "precoNaoDesonerado" DECIMAL,
        "materialDeson" DECIMAL,
        "maoObraDeson" DECIMAL,
        "precoDesonerado" DECIMAL,
        "mesReferencia" INTEGER NOT NULL,
        "anoReferencia" INTEGER NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL
      );
    `,
    indexesSql: [
      'CREATE UNIQUE INDEX IF NOT EXISTS "goinfra_composicoes_codigo_mesReferencia_anoReferencia_key" ON "goinfra_composicoes"("codigo", "mesReferencia", "anoReferencia");',
      'CREATE INDEX IF NOT EXISTS "goinfra_composicoes_codigo_idx" ON "goinfra_composicoes"("codigo");',
      'CREATE INDEX IF NOT EXISTS "goinfra_composicoes_descricao_idx" ON "goinfra_composicoes"("descricao");',
      'CREATE INDEX IF NOT EXISTS "goinfra_composicoes_grupo_idx" ON "goinfra_composicoes"("grupo");',
    ],
  },
  {
    nome: 'goinfra_composicao_itens',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "goinfra_composicao_itens" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "composicaoId" TEXT NOT NULL,
        "itemTipo" TEXT NOT NULL,
        "itemCodigo" TEXT NOT NULL,
        "itemDescricao" TEXT NOT NULL,
        "unidade" TEXT NOT NULL,
        "coeficiente" DECIMAL NOT NULL,
        "salarioBase" DECIMAL,
        "encargosNaoDeson" DECIMAL,
        "encargosDeson" DECIMAL,
        "precoUnitarioNaoDeson" DECIMAL,
        "precoUnitarioDeson" DECIMAL,
        "ordem" INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT "goinfra_composicao_itens_composicaoId_fkey" FOREIGN KEY ("composicaoId") REFERENCES "goinfra_composicoes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
    `,
    indexesSql: [
      'CREATE INDEX IF NOT EXISTS "goinfra_composicao_itens_composicaoId_idx" ON "goinfra_composicao_itens"("composicaoId");',
      'CREATE INDEX IF NOT EXISTS "goinfra_composicao_itens_itemCodigo_idx" ON "goinfra_composicao_itens"("itemCodigo");',
    ],
  },
  {
    nome: 'indices_economicos',
    createTableSql: `
      CREATE TABLE IF NOT EXISTS "indices_economicos" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "sigla" TEXT NOT NULL,
        "serieCodigo" INTEGER NOT NULL,
        "mesReferencia" DATETIME NOT NULL,
        "variacaoMensal" DECIMAL NOT NULL,
        "numeroIndice" DECIMAL NOT NULL,
        "variacaoYtd" DECIMAL NOT NULL,
        "variacao12m" DECIMAL,
        "fonte" TEXT NOT NULL,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL
      );
    `,
    indexesSql: [
      'CREATE UNIQUE INDEX IF NOT EXISTS "indices_economicos_sigla_mesReferencia_key" ON "indices_economicos"("sigla", "mesReferencia");',
      'CREATE INDEX IF NOT EXISTS "indices_economicos_sigla_mesReferencia_idx" ON "indices_economicos"("sigla", "mesReferencia");',
    ],
  },
];

/**
 * Garante que todas as colunas novas definidas em MIGRACOES_COLUNAS_SQLITE
 * e tabelas novas em MIGRACOES_TABELAS_SQLITE existam no banco SQLite local
 * sem apagar nem sobrescrever dados existentes.
 * Pode ser executada repetidamente de forma segura (idempotente).
 */
async function aplicarMigracoesSqlite(baseClient) {
  const adicionadas = [];
  const tabelasCriadas = [];

  for (const [tabela, colunas] of Object.entries(MIGRACOES_COLUNAS_SQLITE)) {
    const tabelaExiste = await baseClient.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='${tabela}';`
    );
    if (!Array.isArray(tabelaExiste) || tabelaExiste.length === 0) {
      continue;
    }

    const info = await baseClient.$queryRawUnsafe(`PRAGMA table_info("${tabela}");`);
    // Lê apenas r.name para evitar qualquer erro de serialização com BigInt (cid/pk)
    const existentes = new Set(
      Array.isArray(info) ? info.map((r) => String(r.name)) : []
    );

    for (const [coluna, definicao] of colunas) {
      if (!existentes.has(coluna)) {
        await baseClient.$executeRawUnsafe(
          `ALTER TABLE "${tabela}" ADD COLUMN "${coluna}" ${definicao};`
        );
        adicionadas.push(`${tabela}.${coluna}`);
      }
    }
  }

  for (const migracaoTabela of MIGRACOES_TABELAS_SQLITE) {
    const tabelaExiste = await baseClient.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='${migracaoTabela.nome}';`
    );
    if (!Array.isArray(tabelaExiste) || tabelaExiste.length === 0) {
      await baseClient.$executeRawUnsafe(migracaoTabela.createTableSql);
      for (const idxSql of migracaoTabela.indexesSql || []) {
        await baseClient.$executeRawUnsafe(idxSql);
      }
      tabelasCriadas.push(migracaoTabela.nome);
    }
  }

  for (const idx of MIGRACOES_INDICES_SQLITE) {
    const tabelaExiste = await baseClient.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='${idx.tabela}';`
    );
    if (Array.isArray(tabelaExiste) && tabelaExiste.length > 0) {
      await baseClient.$executeRawUnsafe(idx.sql);
    }
  }

  if (adicionadas.length > 0) {
    console.log(
      `[sqliteMigrator] Colunas adicionadas automaticamente (${adicionadas.length}): ${adicionadas.join(', ')}`
    );
  }
  if (tabelasCriadas.length > 0) {
    console.log(
      `[sqliteMigrator] Tabelas criadas automaticamente (${tabelasCriadas.length}): ${tabelasCriadas.join(', ')}`
    );
  }

  return { adicionadas, tabelasCriadas };
}

module.exports = {
  aplicarMigracoesSqlite,
  MIGRACOES_COLUNAS_SQLITE,
  MIGRACOES_INDICES_SQLITE,
  MIGRACOES_TABELAS_SQLITE,
};
