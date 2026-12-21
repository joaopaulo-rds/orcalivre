'use strict';
// desktop/main.js — Processo principal Electron do OrçaLivre Desktop
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

app.setName('OrcaLivre');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.orcalivre.desktop');
}

let mainWindow = null;
let backendProcess = null;
let backendOrigin = null;
let encerrando = false;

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
    };
  }
  return {
    backendDir: path.resolve(__dirname, '..', 'backend'),
    frontendDistDir: path.resolve(__dirname, '..', 'frontend', 'dist'),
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

function criarTelaSplash() {
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>OrçaLivre</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      height: 100vh; display: flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, #012b36 0%, #025a6e 55%, #0588A6 100%);
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #fff;
    }
    .box { text-align: center; }
    .logo {
      width: 72px; height: 72px; margin: 0 auto 18px; border-radius: 16px;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 12px 28px rgba(0,0,0,0.28);
    }
    h1 { font-size: 24px; font-weight: 700; letter-spacing: -0.4px; margin-bottom: 6px; }
    p { font-size: 13px; color: #d0eef4; margin-bottom: 20px; }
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
    for (const dir of [cubDir, logsDir, uploadTempDir]) {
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
          click: () => mainWindow?.webContents.print(),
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
          label: 'Sobre o OrçaLivre',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Sobre o OrçaLivre',
              message: `OrçaLivre Desktop v${app.getVersion()}`,
              detail:
                'Sistema gratuito e open-source de orçamentação, planejamento e gestão de custos de obras civis.\n\n' +
                `Seus dados ficam armazenados localmente em:\n${userDataDir}`,
            });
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
    shell.openExternal(url).catch(() => null);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  montarMenu(userDataDir);
  mainWindow.loadURL(criarTelaSplash());
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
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
    await encerrarBackend();
    app.quit();
  }
});

app.on('window-all-closed', async () => {
  if (process.platform !== 'darwin') {
    await encerrarBackend();
    app.quit();
  }
});
