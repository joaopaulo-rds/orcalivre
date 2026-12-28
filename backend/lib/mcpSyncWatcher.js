'use strict';
// lib/mcpSyncWatcher.js — Observa .mcp-sync.json e transmite eventos via SSE (Live Sync)
const fs = require('fs');
const path = require('path');
const config = require('./config');

const DEBOUNCE_MS = 150;
const HEARTBEAT_MS = 25000;
const POLL_MS = 2000;

const clientes = new Set();
let watcher = null;
let debounceTimer = null;
let heartbeatTimer = null;
let pollTimer = null;
let ultimoIdEmitido = null;
let ultimoRaw = null;

function enviarEvento(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    clientes.delete(res);
  }
}

function lerArquivoSync() {
  const signalPath = config.resolverMcpSyncPath();
  if (!signalPath || !fs.existsSync(signalPath)) return null;
  try {
    const raw = fs.readFileSync(signalPath, 'utf8').trim();
    if (!raw || raw === ultimoRaw) return null;
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== 'object') return null;
    const chave = payload.id || `${payload.timestamp || ''}-${payload.entidade || ''}-${payload.acao || ''}`;
    if (chave && chave === ultimoIdEmitido) return null;
    ultimoRaw = raw;
    ultimoIdEmitido = chave;
    return payload;
  } catch {
    return null;
  }
}

function verificarEEmitir() {
  if (clientes.size === 0) return;
  const payload = lerArquivoSync();
  if (!payload) return;
  for (const res of clientes) {
    enviarEvento(res, 'mcp-sync', payload);
  }
}

function agendarVerificacao() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    verificarEEmitir();
  }, DEBOUNCE_MS);
}

function iniciarWatcher() {
  const signalPath = config.resolverMcpSyncPath();
  if (!signalPath || watcher) return;

  const dir = path.dirname(signalPath);
  const targetName = path.basename(signalPath);

  try {
    fs.mkdirSync(dir, { recursive: true });
    // Sincroniza estado atual para não disparar evento antigo ao conectar
    lerArquivoSync();

    watcher = fs.watch(dir, { persistent: false }, (_eventType, filename) => {
      if (!filename || String(filename) === targetName || String(filename).startsWith(targetName)) {
        agendarVerificacao();
      }
    });
    watcher.on('error', () => {
      // Mantém polling leve ativo se fs.watch falhar no Windows
    });
  } catch {
    watcher = null;
  }

  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      for (const res of clientes) {
        try {
          res.write(': heartbeat\n\n');
        } catch {
          clientes.delete(res);
        }
      }
    }, HEARTBEAT_MS);
    if (heartbeatTimer.unref) heartbeatTimer.unref();
  }

  if (!pollTimer) {
    pollTimer = setInterval(() => {
      if (clientes.size > 0) verificarEEmitir();
    }, POLL_MS);
    if (pollTimer.unref) pollTimer.unref();
  }
}

function adicionarClienteSse(res) {
  iniciarWatcher();
  clientes.add(res);
  enviarEvento(res, 'connected', { ok: true });

  res.on('close', () => {
    clientes.delete(res);
  });
}

function encerrarWatcher() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (watcher) {
    try {
      watcher.close();
    } catch {
      // ignore
    }
    watcher = null;
  }
  for (const res of clientes) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  clientes.clear();
  ultimoIdEmitido = null;
  ultimoRaw = null;
}

module.exports = {
  iniciarWatcher,
  adicionarClienteSse,
  encerrarWatcher,
};
