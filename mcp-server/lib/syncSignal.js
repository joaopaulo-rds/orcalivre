'use strict';
// mcp-server/lib/syncSignal.js — Escreve arquivo-sinal atômico (.mcp-sync.json) para Live Sync
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Grava atomicamente um sinal de sincronização para o backend Desktop observar via fs.watch.
 * Nunca lança erro (Live Sync não deve abortar uma escrita já persistida no SQLite).
 */
function emitirSinalSync(signalPath, { entidade, orcamentoId = null, acao, resumo }) {
  if (!signalPath) return false;

  const payload = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    entidade: String(entidade || 'geral'),
    orcamentoId: orcamentoId ? String(orcamentoId) : null,
    acao: String(acao || 'atualizado'),
    resumo: String(resumo || 'Dados atualizados via IA (MCP)'),
  };

  const json = JSON.stringify(payload);
  const dir = path.dirname(signalPath);
  const tmpPath = `${signalPath}.${process.pid}.${Date.now()}.tmp`;

  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmpPath, json, 'utf8');
    try {
      fs.renameSync(tmpPath, signalPath);
    } catch {
      // Fallback para contenção transitória no Windows (ex.: antivírus/fs.watch lendo)
      fs.writeFileSync(signalPath, json, 'utf8');
      try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    }
    return true;
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch { /* ignore */ }
    return false;
  }
}

module.exports = { emitirSinalSync };
