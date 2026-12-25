#!/usr/bin/env node
'use strict';
// mcp-server/index.js — Entry point stdio do servidor MCP do OrçaLivre
//
// REGRA CRÍTICA: stdout é reservado exclusivamente para mensagens JSON-RPC do protocolo MCP.
// Qualquer console.log/info vindo do backend/Prisma é redirecionado para stderr.
console.log = (...args) => console.error(...args);
console.info = (...args) => console.error(...args);
console.debug = (...args) => console.error(...args);

const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { criarBackendAdapter } = require('./lib/backendAdapter');
const { createMcpServer, isReadOnlyEnv } = require('./lib/createMcpServer');

async function main() {
  const adapter = criarBackendAdapter();
  await adapter.init();

  const readOnly = isReadOnlyEnv();
  const server = createMcpServer({ adapter, readOnly });
  const transport = new StdioServerTransport();

  let encerrando = false;
  async function encerrar() {
    if (encerrando) return;
    encerrando = true;
    try {
      await server.close();
    } catch { /* ignore */ }
    try {
      await adapter.close();
    } catch { /* ignore */ }
    process.exit(0);
  }

  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
  process.stdin.once('end', encerrar);
  process.stdin.once('close', encerrar);

  await server.connect(transport);
}

main().catch((err) => {
  console.error('[orcalivre-mcp] Erro fatal:', err);
  process.exit(1);
});
