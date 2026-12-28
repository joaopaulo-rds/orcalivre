'use strict';
// desktop/lib/mcpHelpers.js — Geração de config MCP, merge seguro no Claude Desktop e teste de handshake stdio
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

/**
 * Monta o objeto JSON de configuração MCP (compatível com Claude Desktop, Cursor, Antigravity e VS Code).
 * No Desktop empacotado, usa o próprio OrçaLivre.exe com ELECTRON_RUN_AS_NODE=1 (zero dependência de Node.js).
 */
function gerarConfigMcp({ execPath, mcpScriptPath, dbPath, readOnly = false, backendDir = null }) {
  const env = {
    ELECTRON_RUN_AS_NODE: '1',
    ORCALIVRE_DB_PATH: dbPath,
    ORCALIVRE_MCP_READONLY: readOnly ? 'true' : 'false',
  };
  if (backendDir) {
    env.ORCALIVRE_BACKEND_DIR = backendDir;
  }

  return {
    mcpServers: {
      orcalivre: {
        command: execPath,
        args: [mcpScriptPath],
        env,
      },
    },
  };
}

function resolverCaminhoClaudeConfig(appDataDir = null) {
  if (process.platform === 'win32') {
    const base = appDataDir || process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(base, 'Claude', 'claude_desktop_config.json');
  }
  if (process.platform === 'darwin') {
    const base = appDataDir || path.join(os.homedir(), 'Library', 'Application Support');
    return path.join(base, 'Claude', 'claude_desktop_config.json');
  }
  const base = appDataDir || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'Claude', 'claude_desktop_config.json');
}

function verificarClaudeConfigurado(configPath) {
  if (!configPath || !fs.existsSync(configPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return Boolean(parsed && parsed.mcpServers && parsed.mcpServers.orcalivre);
  } catch {
    return false;
  }
}

/**
 * Mescla apenas `mcpServers.orcalivre` no arquivo claude_desktop_config.json,
 * criando backup `.bak` caso o arquivo anterior exista e preservando todos os outros servidores MCP.
 */
function mesclarConfigClaudeDesktop(configPath, orcaLivreServerConfig) {
  if (!configPath || typeof configPath !== 'string') {
    throw new Error('Caminho do arquivo de configuração do Claude Desktop inválido.');
  }
  if (!orcaLivreServerConfig || typeof orcaLivreServerConfig !== 'object') {
    throw new Error('Configuração MCP do OrçaLivre inválida.');
  }

  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });

  let backupCriado = null;
  let configAtual = {};

  if (fs.existsSync(configPath)) {
    const conteudoAnterior = fs.readFileSync(configPath, 'utf8');
    backupCriado = `${configPath}.bak`;
    fs.writeFileSync(backupCriado, conteudoAnterior, 'utf8');

    if (conteudoAnterior.trim()) {
      try {
        const parsed = JSON.parse(conteudoAnterior);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('JSON raiz não é um objeto');
        }
        configAtual = parsed;
      } catch (err) {
        throw new Error(
          `O arquivo existente "${configPath}" contém JSON inválido (${err.message}). ` +
          `Um backup foi salvo em "${backupCriado}". Corrija ou remova o arquivo antes de tentar novamente.`
        );
      }
    }
  }

  const mcpServersAtual =
    configAtual.mcpServers && typeof configAtual.mcpServers === 'object' && !Array.isArray(configAtual.mcpServers)
      ? configAtual.mcpServers
      : {};

  const novoConfig = {
    ...configAtual,
    mcpServers: {
      ...mcpServersAtual,
      orcalivre: orcaLivreServerConfig,
    },
  };

  const tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(novoConfig, null, 2), 'utf8');
  fs.renameSync(tmpPath, configPath);

  return {
    ok: true,
    configPath,
    backupCriado,
    servidoresConfigurados: Object.keys(novoConfig.mcpServers),
  };
}

/**
 * Executa um handshake JSON-RPC real (`initialize` + `notifications/initialized` + `tools/list`)
 * contra o servidor MCP via stdio e encerra o processo filho em seguida.
 */
function testarConexaoMcp({
  execPath,
  mcpScriptPath,
  dbPath,
  readOnly = false,
  backendDir = null,
  timeoutMs = 15000,
}) {
  return new Promise((resolve) => {
    const inicio = Date.now();
    if (!fs.existsSync(mcpScriptPath)) {
      return resolve({
        ok: false,
        error: `Arquivo do servidor MCP não encontrado em: ${mcpScriptPath}`,
        latenciaMs: Date.now() - inicio,
      });
    }

    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      ORCALIVRE_DB_PATH: dbPath,
      ORCALIVRE_MCP_READONLY: readOnly ? 'true' : 'false',
    };
    if (backendDir) {
      env.ORCALIVRE_BACKEND_DIR = backendDir;
    }

    let child;
    try {
      child = spawn(execPath, [mcpScriptPath], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      return resolve({
        ok: false,
        error: `Falha ao iniciar processo MCP: ${err.message}`,
        latenciaMs: Date.now() - inicio,
      });
    }

    let finalizado = false;
    let bufferStdout = '';
    let stderrLogs = '';
    let initRes = null;

    const finalizar = (resultado) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      try { child.stdin.end(); } catch { /* ignore */ }
      try { child.kill(); } catch { /* ignore */ }
      resolve({
        ...resultado,
        latenciaMs: Date.now() - inicio,
      });
    };

    const timer = setTimeout(() => {
      finalizar({
        ok: false,
        error: `Tempo esgotado (${Math.round(timeoutMs / 1000)}s) aguardando resposta do servidor MCP.${stderrLogs ? ` Detalhe: ${stderrLogs.slice(0, 300)}` : ''}`,
      });
    }, timeoutMs);

    const enviar = (obj) => {
      try {
        child.stdin.write(`${JSON.stringify(obj)}\n`);
      } catch { /* ignore */ }
    };

    const processarLinha = (linha) => {
      const trimmed = linha.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }

      if (msg.id === 1) {
        if (msg.error) {
          return finalizar({ ok: false, error: msg.error.message || 'Erro no handshake initialize' });
        }
        initRes = msg.result;
        enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });
        enviar({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      } else if (msg.id === 2) {
        if (msg.error) {
          return finalizar({ ok: false, error: msg.error.message || 'Erro ao listar tools MCP' });
        }
        const tools = Array.isArray(msg.result?.tools) ? msg.result.tools.map((t) => t.name) : [];
        finalizar({
          ok: true,
          serverInfo: initRes?.serverInfo || { name: 'orcalivre' },
          totalTools: tools.length,
          tools,
          readOnly: Boolean(readOnly),
        });
      }
    };

    child.stdout.on('data', (chunk) => {
      bufferStdout += chunk.toString('utf8');
      let idx;
      while ((idx = bufferStdout.indexOf('\n')) !== -1) {
        const linha = bufferStdout.slice(0, idx);
        bufferStdout = bufferStdout.slice(idx + 1);
        processarLinha(linha);
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrLogs += chunk.toString('utf8');
    });

    child.once('error', (err) => {
      finalizar({ ok: false, error: `Erro no processo MCP: ${err.message}` });
    });

    child.once('exit', (code) => {
      if (!finalizado) {
        finalizar({
          ok: false,
          error: `Servidor MCP encerrou inesperadamente (código ${code}).${stderrLogs ? ` ${stderrLogs.slice(0, 300)}` : ''}`,
        });
      }
    });

    enviar({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'orcalivre-desktop-selftest', version: '1.3.0' },
      },
    });
  });
}

module.exports = {
  gerarConfigMcp,
  resolverCaminhoClaudeConfig,
  verificarClaudeConfigurado,
  mesclarConfigClaudeDesktop,
  testarConexaoMcp,
};
