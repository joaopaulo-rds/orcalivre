'use strict';
const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  getDefaultSettings,
  lerSettings,
  salvarSettings,
} = require('../lib/desktopHelpers');
const {
  gerarConfigMcp,
  verificarClaudeConfigurado,
  mesclarConfigClaudeDesktop,
  testarConexaoMcp,
} = require('../lib/mcpHelpers');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-mcp-helpers-'));
after(() => {
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch { /* ignore Windows handle delay on tmp */ }
});

describe('mcpHelpers & desktopHelpers.mcpReadOnly', () => {
  it('persiste mcpReadOnly em desktop-settings.json', () => {
    const dir = path.join(tmpRoot, 'settings');
    assert.equal(getDefaultSettings(dir).mcpReadOnly, false);
    const salvo = salvarSettings(dir, { mcpReadOnly: true });
    assert.equal(salvo.mcpReadOnly, true);
    assert.equal(lerSettings(dir).mcpReadOnly, true);
  });

  it('gerarConfigMcp cria comando ELECTRON_RUN_AS_NODE=1', () => {
    const cfg = gerarConfigMcp({
      execPath: 'C:\\Program Files\\OrçaLivre\\OrçaLivre.exe',
      mcpScriptPath: 'C:\\Program Files\\OrçaLivre\\resources\\mcp-server\\index.js',
      dbPath: 'C:\\Users\\Demo\\AppData\\Roaming\\OrcaLivre\\orcalivre.db',
      readOnly: true,
    });
    assert.equal(cfg.mcpServers.orcalivre.env.ELECTRON_RUN_AS_NODE, '1');
    assert.equal(cfg.mcpServers.orcalivre.env.ORCALIVRE_MCP_READONLY, 'true');
  });

  it('mesclarConfigClaudeDesktop cria arquivo, faz backup .bak e preserva outros servidores', () => {
    const cfgPath = path.join(tmpRoot, 'Claude', 'claude_desktop_config.json');
    const serverCfg = { command: 'orcalivre.exe', args: ['index.js'], env: { ELECTRON_RUN_AS_NODE: '1' } };

    // 1. Criação inicial
    const res1 = mesclarConfigClaudeDesktop(cfgPath, serverCfg);
    assert.equal(res1.ok, true);
    assert.equal(res1.backupCriado, null);
    assert.equal(verificarClaudeConfigurado(cfgPath), true);

    // 2. Adiciona outro servidor e faz merge
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        theme: 'dark',
        mcpServers: { outroServidor: { command: 'node', args: ['other.js'] } },
      }, null, 2),
      'utf8'
    );
    const res2 = mesclarConfigClaudeDesktop(cfgPath, serverCfg);
    assert.equal(res2.ok, true);
    assert.ok(res2.backupCriado && fs.existsSync(res2.backupCriado));
    const finalJson = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(finalJson.theme, 'dark');
    assert.ok(finalJson.mcpServers.outroServidor);
    assert.ok(finalJson.mcpServers.orcalivre);

    // 3. JSON corrompido lança erro sem sobrescrever
    fs.writeFileSync(cfgPath, '{corrompido', 'utf8');
    assert.throws(() => mesclarConfigClaudeDesktop(cfgPath, serverCfg), /JSON inválido/);
    assert.equal(fs.readFileSync(cfgPath, 'utf8'), '{corrompido');
  });

  it('testarConexaoMcp executa handshake real com mcp-server/index.js', async () => {
    const mcpScript = path.resolve(__dirname, '..', '..', 'mcp-server', 'index.js');
    const backendDir = path.resolve(__dirname, '..', '..', 'backend');
    const dbPath = path.join(tmpRoot, 'handshake.db');

    const res = await testarConexaoMcp({
      execPath: process.execPath,
      mcpScriptPath: mcpScript,
      dbPath,
      backendDir,
      readOnly: true,
    });
    assert.equal(res.ok, true, res.error);
    assert.equal(res.totalTools, 10);
    assert.equal(res.readOnly, true);
    assert.ok(res.latenciaMs >= 0);
  });
});
