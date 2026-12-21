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

/**
 * Garante que todas as colunas novas definidas em MIGRACOES_COLUNAS_SQLITE
 * existam no banco SQLite local sem apagar nem sobrescrever dados existentes.
 * Pode ser executada repetidamente de forma segura (idempotente).
 */
async function aplicarMigracoesSqlite(baseClient) {
  const adicionadas = [];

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

  if (adicionadas.length > 0) {
    console.log(
      `[sqliteMigrator] Colunas adicionadas automaticamente (${adicionadas.length}): ${adicionadas.join(', ')}`
    );
  }

  return { adicionadas };
}

module.exports = {
  aplicarMigracoesSqlite,
  MIGRACOES_COLUNAS_SQLITE,
};
