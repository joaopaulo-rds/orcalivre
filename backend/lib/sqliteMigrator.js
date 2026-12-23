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
  ],
};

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
  MIGRACOES_TABELAS_SQLITE,
};
