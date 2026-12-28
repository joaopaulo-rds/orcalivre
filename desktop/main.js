'use strict';
// desktop/main.js — Processo principal Electron do OrçaLivre Desktop
const { app, BrowserWindow, Menu, dialog, shell, ipcMain, nativeTheme } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ALLOWED_REPO_URL_PREFIX,
  THEMES_PERMITIDOS,
  getDefaultSettings,
  getSettingsPath,
  lerSettings,
  salvarSettings,
  validarUrlExternaGithub,
  validarUrlInstaladorExe,
  validarUrlRedirectGithub,
  caminhoPermitidoParaAbrir,
  listarBackupsNaPasta,
  sanitizarNomeArquivoPdf,
  montarOpcoesPrintToPdf,
} = require('./lib/desktopHelpers');
const {
  gerarConfigMcp,
  resolverCaminhoClaudeConfig,
  verificarClaudeConfigurado,
  mesclarConfigClaudeDesktop,
  testarConexaoMcp,
} = require('./lib/mcpHelpers');

const RELEASES_PAGE_URL = `${ALLOWED_REPO_URL_PREFIX}/releases`;
const MAX_UPDATE_BYTES = 300 * 1024 * 1024; // 300 MB
const MAX_UPDATE_REDIRECTS = 5;
const UPDATE_DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;

app.setName('OrcaLivre');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.orcalivre.desktop');
}

let mainWindow = null;
let backendProcess = null;
let backendOrigin = null;
let encerrando = false;
let backupJaExecutadoNoQuit = false;
let atualizacaoEmAndamento = false;
let ipcRegistrado = false;

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function resolverCaminhosRecursos() {
  if (app.isPackaged) {
    return {
      backendDir: path.join(process.resourcesPath, 'backend'),
      frontendDistDir: path.join(process.resourcesPath, 'frontend-dist'),
      mcpServerScript: path.join(process.resourcesPath, 'mcp-server', 'index.js'),
    };
  }
  return {
    backendDir: path.resolve(__dirname, '..', 'backend'),
    frontendDistDir: path.resolve(__dirname, '..', 'frontend', 'dist'),
    mcpServerScript: path.resolve(__dirname, '..', 'mcp-server', 'index.js'),
  };
}

function garantirBancoInicial(userDataDir, backendDir) {
  const dbPath = path.join(userDataDir, 'orcalivre.db');
  if (!fs.existsSync(dbPath)) {
    const templatePath = path.join(backendDir, 'prisma', 'orcalivre-template.db');
    if (fs.existsSync(templatePath)) {
      fs.copyFileSync(templatePath, dbPath);
    }
  }
  return dbPath;
}

function garantirSettingsIniciais(userDataDir) {
  const settingsPath = getSettingsPath(userDataDir);
  if (!fs.existsSync(settingsPath)) {
    return salvarSettings(userDataDir, getDefaultSettings(userDataDir));
  }
  return lerSettings(userDataDir);
}

function aplicarTemaNativo(theme) {
  const valid = THEMES_PERMITIDOS.includes(theme) ? theme : 'system';
  nativeTheme.themeSource = valid;
  return valid;
}

function criarTelaSplash(darkMode = false) {
  const bg = darkMode
    ? 'linear-gradient(135deg, #020617 0%, #0b1120 50%, #013a47 100%)'
    : 'linear-gradient(135deg, #012b36 0%, #025a6e 55%, #0588A6 100%)';
  const subColor = darkMode ? '#94a3b8' : '#d0eef4';
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>OrçaLivre</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      height: 100vh; display: flex; align-items: center; justify-content: center;
      background: ${bg};
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #fff;
    }
    .box { text-align: center; }
    .logo {
      width: 72px; height: 72px; margin: 0 auto 18px; border-radius: 16px;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 12px 28px rgba(0,0,0,0.28);
    }
    h1 { font-size: 24px; font-weight: 700; letter-spacing: -0.4px; margin-bottom: 6px; }
    p { font-size: 13px; color: ${subColor}; margin-bottom: 20px; }
    .spinner {
      width: 26px; height: 26px; margin: 0 auto;
      border: 3px solid rgba(255,255,255,0.25); border-top-color: #fff;
      border-radius: 50%; animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
  </style>
</head>
<body>
  <div class="box">
    <div class="logo">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="72" height="72" fill="none">
        <defs>
          <linearGradient id="ol-bg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#024d5e"/>
            <stop offset="100%" stop-color="#0588A6"/>
          </linearGradient>
        </defs>
        <rect width="256" height="256" rx="56" fill="url(#ol-bg)"/>
        <path d="M112 52L42 110C38.5 113 40.5 118.5 45 118.5H60V182C60 188.6 65.4 194 72 194H152C158.6 194 164 188.6 164 182V118.5H179C183.5 118.5 185.5 113 182 110L112 52Z" fill="#ffffff"/>
        <rect x="97" y="138" width="30" height="56" rx="6" fill="#036980"/>
        <circle cx="176" cy="176" r="52" fill="#10b981" stroke="#036980" stroke-width="10"/>
        <text x="176" y="199" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-weight="900" font-size="68">$</text>
      </svg>
    </div>
    <h1>OrçaLivre</h1>
    <p>Iniciando banco de dados local…</p>
    <div class="spinner"></div>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function iniciarBackend(caminhos, userDataDir) {
  return new Promise((resolve, reject) => {
    const cubDir = path.join(userDataDir, 'dados-cub');
    const logsDir = path.join(userDataDir, 'logs');
    const uploadTempDir = path.join(userDataDir, 'temp-uploads');
    const settings = garantirSettingsIniciais(userDataDir);
    for (const dir of [cubDir, logsDir, uploadTempDir, settings.autoBackupDir]) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const dbPath = garantirBancoInicial(userDataDir, caminhos.backendDir);
    const serverScript = path.join(caminhos.backendDir, 'server.js');
    const logStream = fs.createWriteStream(path.join(logsDir, 'backend.log'), { flags: 'a' });
    logStream.write(`\n===== OrçaLivre Desktop ${new Date().toISOString()} =====\n`);

    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      APP_MODE: 'desktop',
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      SQLITE_DB_PATH: dbPath,
      DATABASE_URL: `file:${dbPath.replace(/\\/g, '/')}`,
      CUB_DATA_DIR: cubDir,
      UPLOAD_TEMP_DIR: uploadTempDir,
      DESKTOP_SETTINGS_PATH: getSettingsPath(userDataDir),
      SERVE_FRONTEND_DIR: caminhos.frontendDistDir,
    };

    const child = spawn(process.execPath, [serverScript], {
      cwd: caminhos.backendDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    backendProcess = child;

    let resolvido = false;
    let bufferStdout = '';
    const timer = setTimeout(() => {
      if (!resolvido) {
        resolvido = true;
        reject(new Error('Tempo esgotado (25s) aguardando inicialização do servidor local.'));
      }
    }, 25000);

    child.stdout.on('data', (chunk) => {
      const texto = chunk.toString('utf8');
      logStream.write(texto);
      if (!resolvido) {
        bufferStdout += texto;
        const match = bufferStdout.match(/(?:ORCALIVRE|OBRASMAIS)_READY_PORT=(\d+)/);
        if (match) {
          resolvido = true;
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      logStream.write(chunk.toString('utf8'));
    });

    child.once('error', (err) => {
      logStream.write(`[spawn error] ${err.message}\n`);
      if (!resolvido) {
        resolvido = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.once('exit', (code, signal) => {
      logStream.write(`[backend exit] code=${code} signal=${signal}\n`);
      if (!resolvido) {
        resolvido = true;
        clearTimeout(timer);
        reject(new Error(`Servidor local encerrou inesperadamente (código ${code ?? signal}). Verifique ${path.join(logsDir, 'backend.log')}.`));
      }
      backendProcess = null;
    });
  });
}

async function executarBackupAutomaticoNoBackend(userDataDir, { forcar = false } = {}) {
  if (!backendOrigin || !backendProcess || backendProcess.killed) {
    return { ok: false, motivo: 'backend_indisponivel' };
  }

  const settings = lerSettings(userDataDir);
  if (!forcar && !settings.autoBackupEnabled) {
    return { ok: true, executado: false, motivo: 'desativado' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${backendOrigin}/api/backup/executar-automatico`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destinoDir: settings.autoBackupDir,
        retencao: settings.autoBackupRetention,
        forcar,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, motivo: `http_${res.status}` };
    }
    return await res.json();
  } catch {
    return { ok: false, motivo: 'erro_rede' };
  } finally {
    clearTimeout(timer);
  }
}

function encerrarBackend() {
  return new Promise((resolve) => {
    if (!backendProcess || backendProcess.killed) {
      return resolve();
    }
    const child = backendProcess;
    const timeout = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignora se já saiu
      }
      resolve();
    }, 4000);

    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });

    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timeout);
      resolve();
    }
  });
}

function emitirProgressoUpdate(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-download-progress', payload);
  }
}

function removerArquivoSilencioso(caminho) {
  if (caminho && fs.existsSync(caminho)) {
    try {
      fs.unlinkSync(caminho);
    } catch {
      // ignora erro de limpeza
    }
  }
}

function validarCabecalhoPE(caminho) {
  const stat = fs.statSync(caminho);
  if (stat.size < 1024) return false;
  const fd = fs.openSync(caminho, 'r');
  try {
    const header = Buffer.alloc(2);
    const bytesLidos = fs.readSync(fd, header, 0, 2, 0);
    return bytesLidos === 2 && header[0] === 0x4d && header[1] === 0x5a; // 'MZ'
  } finally {
    fs.closeSync(fd);
  }
}

async function baixarInstaladorSeguro(downloadUrl, destPath) {
  let currentUrl = validarUrlInstaladorExe(downloadUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPDATE_DOWNLOAD_TIMEOUT_MS);
  let writeStream = null;

  try {
    let response = null;
    for (let redirects = 0; redirects <= MAX_UPDATE_REDIRECTS; redirects++) {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'OrcaLivre-Desktop',
          Accept: 'application/octet-stream, */*',
        },
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) {
          throw new Error('Redirecionamento inválido ao baixar o instalador.');
        }
        if (redirects === MAX_UPDATE_REDIRECTS) {
          throw new Error('Número excessivo de redirecionamentos ao baixar o instalador.');
        }
        currentUrl = validarUrlRedirectGithub(new URL(location, currentUrl).href);
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      throw new Error(`Falha ao baixar o instalador (HTTP ${response ? response.status : 'sem resposta'}).`);
    }

    const totalHeader = response.headers?.get?.('content-length');
    const totalBytes = totalHeader ? parseInt(totalHeader, 10) : 0;
    if (Number.isFinite(totalBytes) && totalBytes > MAX_UPDATE_BYTES) {
      throw new Error('O arquivo do instalador excede o tamanho máximo permitido.');
    }

    writeStream = fs.createWriteStream(destPath);
    let bytesBaixados = 0;
    let ultimoEmit = 0;

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        bytesBaixados += buf.length;
        if (bytesBaixados > MAX_UPDATE_BYTES) {
          await reader.cancel().catch(() => null);
          throw new Error('O instalador baixado excedeu o limite máximo permitido.');
        }
        writeStream.write(buf);

        const agora = Date.now();
        if (agora - ultimoEmit >= 150) {
          ultimoEmit = agora;
          emitirProgressoUpdate({
            etapa: 'baixando',
            bytesBaixados,
            totalBytes,
            percentual: totalBytes > 0 ? Math.min(100, Math.round((bytesBaixados / totalBytes) * 100)) : 0,
            mensagem: 'Baixando nova versão…',
          });
        }
      }
    } else {
      const ab = await response.arrayBuffer();
      const buf = Buffer.from(ab);
      if (buf.length > MAX_UPDATE_BYTES) {
        throw new Error('O instalador baixado excedeu o limite máximo permitido.');
      }
      bytesBaixados = buf.length;
      writeStream.write(buf);
    }

    await new Promise((resolve, reject) => {
      writeStream.end((err) => (err ? reject(err) : resolve()));
      writeStream.once('error', reject);
    });
    writeStream = null;

    emitirProgressoUpdate({
      etapa: 'baixando',
      bytesBaixados,
      totalBytes: totalBytes || bytesBaixados,
      percentual: 100,
      mensagem: 'Download concluído.',
    });

    if (!validarCabecalhoPE(destPath)) {
      throw new Error('O arquivo baixado não é um instalador Windows válido.');
    }

    return destPath;
  } catch (err) {
    if (writeStream) {
      await new Promise((resolve) => {
        writeStream.destroy();
        resolve();
      });
    }
    removerArquivoSilencioso(destPath);
    if (err && (err.name === 'AbortError' || String(err.message).toLowerCase().includes('abort'))) {
      throw new Error('Tempo esgotado ao baixar a nova versão. Tente novamente ou abra no navegador.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function registrarIpcHandlers(userDataDir) {
  if (ipcRegistrado) return;
  ipcRegistrado = true;

  ipcMain.handle('desktop:get-app-version', () => app.getVersion());

  ipcMain.handle('desktop:get-settings', () => {
    const settings = lerSettings(userDataDir);
    const defaults = getDefaultSettings(userDataDir);
    return {
      ...settings,
      defaultAutoBackupDir: defaults.autoBackupDir,
      userDataDir,
    };
  });

  ipcMain.handle('desktop:save-settings', (_event, partial) => {
    const salvo = salvarSettings(userDataDir, partial);
    if (partial && partial.theme !== undefined) {
      aplicarTemaNativo(salvo.theme);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0b1120' : '#f1f5f9');
      }
    }
    return salvo;
  });

  ipcMain.handle('desktop:set-native-theme', (_event, mode) => {
    const salvo = salvarSettings(userDataDir, { theme: mode });
    aplicarTemaNativo(salvo.theme);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0b1120' : '#f1f5f9');
    }
    return {
      ok: true,
      theme: salvo.theme,
      shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
    };
  });

  ipcMain.handle('desktop:escolher-pasta-backup', async () => {
    const atual = lerSettings(userDataDir);
    const resultado = await dialog.showOpenDialog(mainWindow, {
      title: 'Escolher pasta para backups automáticos',
      defaultPath: atual.autoBackupDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (resultado.canceled || !resultado.filePaths || resultado.filePaths.length === 0) {
      return { canceled: true, caminho: null };
    }
    return { canceled: false, caminho: resultado.filePaths[0] };
  });

  ipcMain.handle('desktop:abrir-pasta', async (_event, caminho) => {
    const atual = lerSettings(userDataDir);
    const resolved = caminhoPermitidoParaAbrir(caminho, userDataDir, atual.autoBackupDir);
    fs.mkdirSync(resolved, { recursive: true });
    const erro = await shell.openPath(resolved);
    if (erro) {
      throw new Error(`Não foi possível abrir a pasta: ${erro}`);
    }
    return { ok: true };
  });

  ipcMain.handle('desktop:listar-backups-automaticos', () => {
    const atual = lerSettings(userDataDir);
    return listarBackupsNaPasta(atual.autoBackupDir);
  });

  ipcMain.handle('desktop:abrir-url-externa', async (_event, url) => {
    const validUrl = validarUrlExternaGithub(url);
    await shell.openExternal(validUrl);
    return { ok: true };
  });

  ipcMain.handle('desktop:exportar-pdf-pagina', async (event, opts) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      const nomeArquivoPdf = sanitizarNomeArquivoPdf(opts && opts.nomeArquivo);
      let defaultDir;
      try {
        defaultDir = app.getPath('documents');
      } catch {
        defaultDir = app.getPath('downloads');
      }
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: 'Salvar PDF',
        defaultPath: path.join(defaultDir, nomeArquivoPdf),
        filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) {
        return { ok: false, canceled: true };
      }

      const printOptions = montarOpcoesPrintToPdf({
        formato: opts && opts.formato,
        orientacao: opts && opts.orientacao,
        margemMm: opts && opts.margemMm,
        margemBaseMm: opts && opts.margemBaseMm,
        rodapeTexto: opts && opts.rodapeTexto,
      });
      const bgAnterior =
        (win && !win.isDestroyed() && typeof win.getBackgroundColor === 'function' && win.getBackgroundColor()) ||
        (nativeTheme.shouldUseDarkColors ? '#0b1120' : '#f1f5f9');
      if (win && !win.isDestroyed()) {
        win.setBackgroundColor('#ffffff');
      }
      await new Promise((r) => setTimeout(r, 80));
      let pdfBuffer;
      try {
        pdfBuffer = await event.sender.printToPDF(printOptions);
      } finally {
        if (win && !win.isDestroyed()) {
          win.setBackgroundColor(bgAnterior);
        }
      }
      fs.writeFileSync(filePath, pdfBuffer);
      return {
        ok: true,
        canceled: false,
        filePath,
        tamanhoBytes: pdfBuffer.length,
      };
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        error: err && err.message ? err.message : 'Erro ao gerar o PDF.',
      };
    }
  });

  // ── Integração com IAs (Servidor MCP Local) ──
  const montarDadosMcp = (overrideReadOnly) => {
    const caminhos = resolverCaminhosRecursos();
    const settings = lerSettings(userDataDir);
    const readOnly = overrideReadOnly !== undefined ? Boolean(overrideReadOnly) : Boolean(settings.mcpReadOnly);
    const dbPath = path.join(userDataDir, 'orcalivre.db');
    const backendDirOpt = app.isPackaged ? null : caminhos.backendDir;
    const configObj = gerarConfigMcp({
      execPath: process.execPath,
      mcpScriptPath: caminhos.mcpServerScript,
      dbPath,
      readOnly,
      backendDir: backendDirOpt,
    });
    const claudeConfigPath = resolverCaminhoClaudeConfig(app.getPath('appData'));
    return {
      execPath: process.execPath,
      mcpScriptPath: caminhos.mcpServerScript,
      dbPath,
      backendDir: backendDirOpt,
      readOnly,
      configObj,
      configJson: JSON.stringify(configObj, null, 2),
      claudeConfigPath,
      claudeConfigurado: verificarClaudeConfigurado(claudeConfigPath),
      scriptExiste: fs.existsSync(caminhos.mcpServerScript),
    };
  };

  ipcMain.handle('desktop:get-mcp-config', (_event, opts) => {
    const dados = montarDadosMcp(opts && typeof opts === 'object' ? opts.readOnly : undefined);
    return {
      readOnly: dados.readOnly,
      mcpScriptPath: dados.mcpScriptPath,
      dbPath: dados.dbPath,
      configJson: dados.configJson,
      claudeConfigPath: dados.claudeConfigPath,
      claudeConfigurado: dados.claudeConfigurado,
      scriptExiste: dados.scriptExiste,
    };
  });

  ipcMain.handle('desktop:configurar-claude-desktop', (_event, opts) => {
    try {
      const dados = montarDadosMcp(opts && typeof opts === 'object' ? opts.readOnly : undefined);
      const res = mesclarConfigClaudeDesktop(dados.claudeConfigPath, dados.configObj.mcpServers.orcalivre);
      return res;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Erro ao configurar Claude Desktop.' };
    }
  });

  ipcMain.handle('desktop:testar-conexao-mcp', async (_event, opts) => {
    const dados = montarDadosMcp(opts && typeof opts === 'object' ? opts.readOnly : undefined);
    return testarConexaoMcp({
      execPath: dados.execPath,
      mcpScriptPath: dados.mcpScriptPath,
      dbPath: dados.dbPath,
      readOnly: dados.readOnly,
      backendDir: dados.backendDir,
    });
  });

  ipcMain.handle('desktop:baixar-e-instalar-atualizacao', async (_event, downloadUrl) => {
    if (atualizacaoEmAndamento) {
      return { ok: false, error: 'Já existe uma atualização em andamento.' };
    }
    atualizacaoEmAndamento = true;

    let destPath = null;
    try {
      const validUrl = validarUrlInstaladorExe(downloadUrl);
      const parsed = new URL(validUrl);
      const nomeBruto = path.basename(decodeURIComponent(parsed.pathname));
      const nomeLimpo = nomeBruto.replace(/[^a-zA-Z0-9._-]/g, '_') || 'OrcaLivre-Setup.exe';
      destPath = path.join(os.tmpdir(), `orcalivre-update-${Date.now()}-${nomeLimpo}`);

      emitirProgressoUpdate({
        etapa: 'baixando',
        bytesBaixados: 0,
        totalBytes: 0,
        percentual: 0,
        mensagem: 'Iniciando download da nova versão…',
      });

      await baixarInstaladorSeguro(validUrl, destPath);

      emitirProgressoUpdate({
        etapa: 'backup',
        bytesBaixados: 0,
        totalBytes: 0,
        percentual: 100,
        mensagem: 'Criando backup automático de segurança…',
      });
      await executarBackupAutomaticoNoBackend(userDataDir, { forcar: true });
      backupJaExecutadoNoQuit = true;

      emitirProgressoUpdate({
        etapa: 'instalando',
        bytesBaixados: 0,
        totalBytes: 0,
        percentual: 100,
        mensagem: 'Abrindo o instalador e encerrando o OrçaLivre…',
      });

      const erroOpen = await shell.openPath(destPath);
      if (erroOpen) {
        const proc = spawn(destPath, [], {
          detached: true,
          stdio: 'ignore',
        });
        proc.unref();
      }

      setTimeout(async () => {
        encerrando = true;
        await encerrarBackend();
        app.quit();
      }, 350);

      return { ok: true };
    } catch (err) {
      const msg = err && err.message ? err.message : 'Erro desconhecido ao baixar a atualização.';
      removerArquivoSilencioso(destPath);
      emitirProgressoUpdate({
        etapa: 'erro',
        bytesBaixados: 0,
        totalBytes: 0,
        percentual: 0,
        mensagem: msg,
      });
      atualizacaoEmAndamento = false;
      return { ok: false, error: msg };
    }
  });
}

function montarMenu(userDataDir) {
  const template = [
    {
      label: 'Arquivo',
      submenu: [
        {
          label: 'Abrir pasta de dados',
          click: () => shell.openPath(userDataDir),
        },
        {
          label: 'Imprimir...',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return;
            const win = mainWindow;
            const bgAnterior =
              (typeof win.getBackgroundColor === 'function' && win.getBackgroundColor()) ||
              (nativeTheme.shouldUseDarkColors ? '#0b1120' : '#f1f5f9');
            win.setBackgroundColor('#ffffff');
            setTimeout(() => {
              if (win.isDestroyed()) return;
              win.webContents.print({}, () => {
                if (!win.isDestroyed()) {
                  win.setBackgroundColor(bgAnterior);
                }
              });
            }, 60);
          },
        },
        { type: 'separator' },
        { label: 'Sair', role: 'quit' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Desfazer', role: 'undo' },
        { label: 'Refazer', role: 'redo' },
        { type: 'separator' },
        { label: 'Recortar', role: 'cut' },
        { label: 'Copiar', role: 'copy' },
        { label: 'Colar', role: 'paste' },
        { label: 'Selecionar tudo', role: 'selectAll' },
      ],
    },
    {
      label: 'Visualizar',
      submenu: [
        { label: 'Recarregar', role: 'reload' },
        { label: 'Alternar tela cheia', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Mais zoom', role: 'zoomIn' },
        { label: 'Menos zoom', role: 'zoomOut' },
        { label: 'Zoom padrão', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Ferramentas do desenvolvedor', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Ajuda',
      submenu: [
        {
          label: 'Verificar atualizações...',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed() && backendOrigin) {
              mainWindow.loadURL(`${backendOrigin}/minha-conta#atualizacoes`).catch(() => {
                shell.openExternal(RELEASES_PAGE_URL).catch(() => null);
              });
            } else {
              shell.openExternal(RELEASES_PAGE_URL).catch(() => null);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Sobre o OrçaLivre',
          click: async () => {
            const res = await dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Sobre o OrçaLivre',
              message: `OrçaLivre Desktop v${app.getVersion()}`,
              detail:
                'Sistema gratuito e open-source de orçamentação, planejamento e gestão de custos de obras civis.\n\n' +
                `Seus dados ficam armazenados localmente em:\n${userDataDir}`,
              buttons: ['OK', 'Ver Releases no GitHub'],
              defaultId: 0,
            });
            if (res.response === 1) {
              shell.openExternal(RELEASES_PAGE_URL).catch(() => null);
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function criarJanela(userDataDir) {
  const icoPath = path.join(__dirname, 'assets', 'icon.ico');
  const pngPath = path.join(__dirname, 'assets', 'icon.png');
  const iconPath =
    process.platform === 'win32'
      ? (fs.existsSync(icoPath) ? icoPath : pngPath)
      : pngPath;
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'OrçaLivre — Orçamento de Obras',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b1120' : '#f1f5f9',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (backendOrigin && url.startsWith(backendOrigin)) {
      return { action: 'allow' };
    }
    try {
      const valid = validarUrlExternaGithub(url);
      shell.openExternal(valid).catch(() => null);
    } catch {
      // ignora URLs externas não autorizadas
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  montarMenu(userDataDir);
  mainWindow.loadURL(criarTelaSplash(nativeTheme.shouldUseDarkColors));
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  const settingsIniciais = garantirSettingsIniciais(userDataDir);
  aplicarTemaNativo(settingsIniciais.theme);
  registrarIpcHandlers(userDataDir);
  criarJanela(userDataDir);

  try {
    const caminhos = resolverCaminhosRecursos();
    const port = await iniciarBackend(caminhos, userDataDir);
    backendOrigin = `http://127.0.0.1:${port}`;
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(backendOrigin);
    }
  } catch (err) {
    dialog.showErrorBox(
      'Erro ao iniciar o OrçaLivre',
      `${err.message}\n\nSe o problema persistir, verifique os logs em:\n${path.join(userDataDir, 'logs', 'backend.log')}`
    );
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  if (encerrando) return;
  if (backendProcess) {
    event.preventDefault();
    encerrando = true;
    const userDataDir = app.getPath('userData');
    if (!backupJaExecutadoNoQuit) {
      backupJaExecutadoNoQuit = true;
      await executarBackupAutomaticoNoBackend(userDataDir, { forcar: false });
    }
    await encerrarBackend();
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
