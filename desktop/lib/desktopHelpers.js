'use strict';
// desktop/lib/desktopHelpers.js — Helpers puros e seguros para preferências, URLs e backups locais
const fs = require('fs');
const path = require('path');

const GITHUB_OWNER = 'joaopaulo-rds';
const GITHUB_REPO = 'orcalivre';
const ALLOWED_REPO_URL_PREFIX = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const ALLOWED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/`;
const ALLOWED_REDIRECT_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);
const RETENCOES_PERMITIDAS = [5, 10, 15];
const THEMES_PERMITIDOS = ['light', 'dark', 'system'];
const RE_AUTO_BACKUP_NOME = /^orcalivre-auto-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}(?:-\d{2})?\.db$/;

// Dimensões ISO exatas em polegadas (orientação Retrato)
const PDF_FORMATS_INCHES = {
  A4: { width: 8.27, height: 11.69 },
  A3: { width: 11.69, height: 16.54 },
  A2: { width: 16.54, height: 23.39 },
  A1: { width: 23.39, height: 33.11 },
};

function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizarNomeArquivoPdf(nomeBruto) {
  let base = typeof nomeBruto === 'string' ? nomeBruto.trim() : '';
  base = base.replace(/\.pdf$/i, '').trim();
  base = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  base = base.replace(/[/\\:*?"<>|]/g, '-');
  base = base.replace(/\s+/g, '');
  base = base.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  base = base.slice(0, 140).replace(/-+$/g, '');
  if (!base) base = 'OrcaLivre-Relatorio';
  return `${base}.pdf`;
}

function montarOpcoesPrintToPdf({
  formato = 'A4',
  orientacao = 'portrait',
  margemMm = 7,
  margemBaseMm = 12,
  rodapeTexto = '',
} = {}) {
  const fmt = typeof formato === 'string' && Object.prototype.hasOwnProperty.call(PDF_FORMATS_INCHES, formato.toUpperCase())
    ? formato.toUpperCase()
    : 'A4';
  const isLandscape = orientacao === 'landscape';
  const margemValida = Number.isFinite(Number(margemMm)) && Number(margemMm) >= 0 && Number(margemMm) <= 50
    ? Number(margemMm)
    : 7;
  const margemBaseValida = Number.isFinite(Number(margemBaseMm)) && Number(margemBaseMm) >= 0 && Number(margemBaseMm) <= 50
    ? Number(margemBaseMm)
    : 12;
  const marginIn = Number((margemValida / 25.4).toFixed(3));
  const marginBottomIn = Number((margemBaseValida / 25.4).toFixed(3));
  const rodapeEscapado = escaparHtml(rodapeTexto);

  return {
    pageSize: PDF_FORMATS_INCHES[fmt],
    landscape: isLandscape,
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: `<div style="font-size:8px;color:#64748b;width:100%;padding:0 7mm 2mm;display:flex;justify-content:space-between;align-items:center;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif;"><span>${rodapeEscapado}</span><span>P&#225;gina <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
    margins: {
      top: marginIn,
      bottom: marginBottomIn,
      left: marginIn,
      right: marginIn,
    },
  };
}

function getDefaultSettings(userDataDir) {
  return {
    autoBackupEnabled: true,
    autoBackupRetention: 5,
    autoBackupDir: path.join(userDataDir, 'backups-auto'),
    theme: 'system',
    mcpReadOnly: false,
  };
}

function getSettingsPath(userDataDir) {
  return path.join(userDataDir, 'desktop-settings.json');
}

function sanitizarDir(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\0')) return fallback;
  return path.resolve(trimmed);
}

function lerSettings(userDataDir) {
  const defaults = getDefaultSettings(userDataDir);
  const settingsPath = getSettingsPath(userDataDir);
  if (!fs.existsSync(settingsPath)) {
    return defaults;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (!raw || typeof raw !== 'object') return defaults;

    const autoBackupEnabled =
      typeof raw.autoBackupEnabled === 'boolean'
        ? raw.autoBackupEnabled
        : defaults.autoBackupEnabled;

    const ret = Number(raw.autoBackupRetention);
    const autoBackupRetention = RETENCOES_PERMITIDAS.includes(ret)
      ? ret
      : defaults.autoBackupRetention;

    const autoBackupDir = sanitizarDir(raw.autoBackupDir, defaults.autoBackupDir);
    const theme = THEMES_PERMITIDOS.includes(raw.theme) ? raw.theme : defaults.theme;
    const mcpReadOnly =
      typeof raw.mcpReadOnly === 'boolean'
        ? raw.mcpReadOnly
        : defaults.mcpReadOnly;

    return {
      autoBackupEnabled,
      autoBackupRetention,
      autoBackupDir,
      theme,
      mcpReadOnly,
    };
  } catch {
    return defaults;
  }
}

function gravarJsonAtomico(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function salvarSettings(userDataDir, partial = {}) {
  if (!partial || typeof partial !== 'object') {
    throw new Error('Preferências inválidas.');
  }
  const defaults = getDefaultSettings(userDataDir);
  const atual = lerSettings(userDataDir);

  const autoBackupEnabled =
    partial.autoBackupEnabled !== undefined
      ? Boolean(partial.autoBackupEnabled)
      : atual.autoBackupEnabled;

  let autoBackupRetention = atual.autoBackupRetention;
  if (partial.autoBackupRetention !== undefined) {
    const ret = Number(partial.autoBackupRetention);
    if (!RETENCOES_PERMITIDAS.includes(ret)) {
      throw new Error(`Retenção inválida. Valores permitidos: ${RETENCOES_PERMITIDAS.join(', ')}.`);
    }
    autoBackupRetention = ret;
  }

  let autoBackupDir = atual.autoBackupDir;
  if (partial.autoBackupDir !== undefined) {
    if (partial.autoBackupDir === null || (typeof partial.autoBackupDir === 'string' && partial.autoBackupDir.trim() === '')) {
      autoBackupDir = defaults.autoBackupDir;
    } else if (typeof partial.autoBackupDir === 'string') {
      if (partial.autoBackupDir.includes('\0')) {
        throw new Error('Caminho da pasta de backup inválido.');
      }
      autoBackupDir = path.resolve(partial.autoBackupDir.trim());
    } else {
      throw new Error('Caminho da pasta de backup inválido.');
    }
  }

  let theme = atual.theme;
  if (partial.theme !== undefined) {
    if (!THEMES_PERMITIDOS.includes(partial.theme)) {
      throw new Error(`Tema inválido. Valores permitidos: ${THEMES_PERMITIDOS.join(', ')}.`);
    }
    theme = partial.theme;
  }

  const mcpReadOnly =
    partial.mcpReadOnly !== undefined
      ? Boolean(partial.mcpReadOnly)
      : atual.mcpReadOnly;

  fs.mkdirSync(autoBackupDir, { recursive: true });

  const novo = {
    autoBackupEnabled,
    autoBackupRetention,
    autoBackupDir,
    theme,
    mcpReadOnly,
  };
  gravarJsonAtomico(getSettingsPath(userDataDir), novo);
  return novo;
}

function validarSemTraversal(rawUrl) {
  if (rawUrl.includes('\\')) {
    throw new Error('URL inválida.');
  }
  const lower = rawUrl.toLowerCase();
  if (lower.includes('%2e') || lower.includes('%5c')) {
    throw new Error('URL contém sequência não permitida.');
  }
  if (rawUrl.includes('..')) {
    throw new Error('URL contém navegação de diretório não permitida.');
  }
}

function validarUrlBaseGithub(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('URL não informada.');
  }
  const trimmed = rawUrl.trim();
  validarSemTraversal(trimmed);

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL inválida.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Apenas URLs HTTPS são permitidas.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credenciais na URL não são permitidas.');
  }
  if (parsed.port !== '') {
    throw new Error('Porta customizada não é permitida.');
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    throw new Error('Host não permitido. Apenas github.com/joaopaulo-rds/orcalivre é aceito.');
  }

  let decodedPath = parsed.pathname;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    throw new Error('Caminho da URL inválido.');
  }
  if (decodedPath.includes('..') || decodedPath.includes('\\')) {
    throw new Error('Caminho da URL inválido.');
  }

  return parsed;
}

function validarUrlExternaGithub(rawUrl) {
  const parsed = validarUrlBaseGithub(rawUrl);
  const esperado = `/${GITHUB_OWNER}/${GITHUB_REPO}`;
  const pathLower = parsed.pathname.toLowerCase();
  const espLower = esperado.toLowerCase();

  if (pathLower !== espLower && !pathLower.startsWith(`${espLower}/`)) {
    throw new Error(`URL externa não autorizada. Apenas ${ALLOWED_REPO_URL_PREFIX}/... é permitido.`);
  }
  return parsed.href;
}

function validarUrlInstaladorExe(rawUrl) {
  const parsed = validarUrlBaseGithub(rawUrl);
  if (!parsed.href.startsWith(ALLOWED_DOWNLOAD_PREFIX)) {
    throw new Error(`URL de instalador não autorizada. Use apenas ${ALLOWED_DOWNLOAD_PREFIX}`);
  }

  const resto = parsed.href.slice(ALLOWED_DOWNLOAD_PREFIX.length);
  const semQuery = resto.split('?')[0].split('#')[0];
  const partes = semQuery.split('/').filter(Boolean);
  if (partes.length < 2) {
    throw new Error('URL de release incompleta (esperado <tag>/<arquivo>.exe).');
  }

  const nomeArquivo = partes[partes.length - 1];
  if (!nomeArquivo.toLowerCase().endsWith('.exe')) {
    throw new Error('Apenas instaladores oficiais .exe são permitidos.');
  }

  return parsed.href;
}

function validarUrlRedirectGithub(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Redirect inválido.');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL de redirect inválida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Redirect não HTTPS bloqueado.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Redirect com credenciais bloqueado.');
  }
  if (parsed.port !== '') {
    throw new Error('Redirect com porta customizada bloqueado.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'github.com') {
    return validarUrlInstaladorExe(parsed.href);
  }
  if (!ALLOWED_REDIRECT_HOSTS.has(host)) {
    throw new Error(`Redirect para host não autorizado bloqueado (${host}).`);
  }
  return parsed.href;
}

function normalizarParaComparacao(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function caminhoPermitidoParaAbrir(caminho, userDataDir, autoBackupDir) {
  if (typeof caminho !== 'string' || !caminho.trim() || caminho.includes('\0')) {
    throw new Error('Caminho inválido.');
  }
  const alvo = path.resolve(caminho.trim());
  const alvoNorm = normalizarParaComparacao(alvo);
  const permitidos = [userDataDir, autoBackupDir]
    .filter((p) => typeof p === 'string' && p.trim() !== '')
    .map(normalizarParaComparacao);

  if (!permitidos.includes(alvoNorm)) {
    throw new Error('Abertura permitida apenas para a pasta de dados ou de backup configurada.');
  }
  return alvo;
}

function listarBackupsNaPasta(dir) {
  if (typeof dir !== 'string' || !dir.trim() || !fs.existsSync(dir)) {
    return [];
  }
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return [];
  }

  const itens = [];
  for (const nome of entries) {
    if (!RE_AUTO_BACKUP_NOME.test(nome)) continue;
    const caminho = path.join(dir, nome);
    try {
      const stat = fs.statSync(caminho);
      if (!stat.isFile()) continue;
      itens.push({
        nome,
        caminho,
        tamanhoBytes: stat.size,
        criadaEm: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // ignora arquivo inacessível
    }
  }

  itens.sort((a, b) => {
    if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
    return b.nome.localeCompare(a.nome);
  });

  return itens.map(({ mtimeMs: _mtimeMs, ...resto }) => resto);
}

module.exports = {
  GITHUB_OWNER,
  GITHUB_REPO,
  ALLOWED_REPO_URL_PREFIX,
  ALLOWED_DOWNLOAD_PREFIX,
  ALLOWED_REDIRECT_HOSTS,
  RETENCOES_PERMITIDAS,
  THEMES_PERMITIDOS,
  RE_AUTO_BACKUP_NOME,
  PDF_FORMATS_INCHES,
  escaparHtml,
  sanitizarNomeArquivoPdf,
  montarOpcoesPrintToPdf,
  getDefaultSettings,
  getSettingsPath,
  lerSettings,
  salvarSettings,
  validarUrlExternaGithub,
  validarUrlInstaladorExe,
  validarUrlRedirectGithub,
  caminhoPermitidoParaAbrir,
  listarBackupsNaPasta,
};
