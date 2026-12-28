'use strict';
// lib/githubReleases.js — Consulta e download seguro de pacotes das Releases oficiais do GitHub
const fs = require('fs');
const path = require('path');

const GITHUB_OWNER = 'joaopaulo-rds';
const GITHUB_REPO = 'orcalivre';
const GITHUB_API_RELEASES_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const GITHUB_API_LATEST_RELEASE_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const ALLOWED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/`;
const DADOS_CUB_DOWNLOAD_PREFIX = `${ALLOWED_DOWNLOAD_PREFIX}dados-cub/`;
const DADOS_CUB_MANIFEST_URL = `${DADOS_CUB_DOWNLOAD_PREFIX}cub-manifest.json`;
const ALLOWED_REDIRECT_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_APP_UPDATE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_CUB_MANIFEST_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 5;

const RE_ASSET_SINAPI = /^(?:(?:orcalivre|obrasmais)-)?sinapi-(\d{4})-(\d{2})\.json(?:\.gz)?$/i;
const RE_ASSET_GOINFRA = /^(?:(?:orcalivre|obrasmais)-)?goinfra-(\d{4})-(\d{2})\.json(?:\.gz)?$/i;
const RE_ASSET_CUB = /^(?:(?:orcalivre|obrasmais)-)?cub(?:[-_](\d{4})[-_](\d{2}))?\.json(?:\.gz)?$/i;
const RE_ASSET_INSTALADOR_WIN = /^OrcaLivre-Setup-.*\.exe$/i;

let cacheReleases = {
  dados: null,
  expiraEm: 0,
};

let cacheAtualizacaoApp = {
  versaoAtual: null,
  dados: null,
  expiraEm: 0,
};

let cacheManifestoCub = {
  dados: null,
  expiraEm: 0,
};

function erroComStatus(mensagem, status, extra = {}) {
  const err = new Error(mensagem);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function limparCacheReleases() {
  cacheReleases = { dados: null, expiraEm: 0 };
}

function limparCacheAtualizacaoApp() {
  cacheAtualizacaoApp = { versaoAtual: null, dados: null, expiraEm: 0 };
}

function limparCacheManifestoCub() {
  cacheManifestoCub = { dados: null, expiraEm: 0 };
}

/**
 * Valida estritamente se a URL pertence à Release fixa `dados-cub` do OrçaLivre.
 */
function validarUrlDadosCubGithub(rawUrl) {
  const validada = validarUrlDownloadGithub(rawUrl);
  if (!validada.startsWith(DADOS_CUB_DOWNLOAD_PREFIX)) {
    throw erroComStatus(
      `URL não autorizada para base histórica CUB. Apenas assets de ${DADOS_CUB_DOWNLOAD_PREFIX} são permitidos.`,
      400
    );
  }
  return validada;
}

/**
 * Consulta silenciosamente o cub-manifest.json na Release fixa `dados-cub` (cache 24h, timeout 6s).
 */
async function buscarManifestoCubGithub({
  forcarAtualizacao = false,
  fetchImpl = global.fetch,
  timeoutMs = 6000,
} = {}) {
  const agora = Date.now();
  if (!forcarAtualizacao && cacheManifestoCub.dados && agora < cacheManifestoCub.expiraEm) {
    return cacheManifestoCub.dados;
  }

  const fallbackOffline = { ok: false, offline: true, manifesto: null };
  if (typeof fetchImpl !== 'function') return fallbackOffline;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = validarUrlDadosCubGithub(DADOS_CUB_MANIFEST_URL);
    let response = null;

    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'OrcaLivre-App',
          Accept: 'application/json, */*',
        },
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location || redirects === MAX_REDIRECTS) return fallbackOffline;
        const resolved = new URL(location, currentUrl).href;
        currentUrl = validarUrlRedirectGithub(resolved);
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return fallbackOffline;
    }

    const manifesto = await response.json();
    const result = { ok: true, offline: false, manifesto };
    cacheManifestoCub = {
      dados: result,
      expiraEm: Date.now() + CACHE_CUB_MANIFEST_TTL_MS,
    };
    return result;
  } catch {
    return fallbackOffline;
  } finally {
    clearTimeout(timer);
  }
}

function parsearSemver(versao) {
  if (typeof versao !== 'string') return null;
  const limpo = versao.trim().replace(/^v/i, '');
  const match = limpo.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10),
    prerelease: match[4] || null,
  };
}

/**
 * Compara duas versões semânticas.
 * Retorna 1 se a > b, -1 se a < b, 0 se iguais (estável > prerelease da mesma versão).
 */
function compararVersoesSemver(a, b) {
  const pa = parsearSemver(a);
  const pb = parsearSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  if (!pa.prerelease && !pb.prerelease) return 0;

  return pa.prerelease.localeCompare(pb.prerelease);
}

/**
 * Valida estritamente URL de instalador oficial Windows (.exe) nas Releases do repositório.
 */
function validarUrlInstaladorGithub(rawUrl) {
  const validada = validarUrlDownloadGithub(rawUrl);
  const semQuery = validada.split('?')[0].split('#')[0];
  if (!semQuery.toLowerCase().endsWith('.exe')) {
    throw erroComStatus('Apenas instaladores oficiais .exe são permitidos.', 400);
  }
  return validada;
}

function extrairInfoAtualizacaoApp(release, versaoAtual) {
  const versaoAtualLimpa = String(versaoAtual || '').trim().replace(/^v/i, '');
  if (!release || typeof release !== 'object' || release.draft) {
    return {
      versaoAtual: versaoAtualLimpa,
      versaoMaisRecente: null,
      temAtualizacao: false,
      tagName: null,
      nomeRelease: null,
      notas: null,
      publicadaEm: null,
      releaseUrl: GITHUB_RELEASES_PAGE_URL,
      instalador: null,
    };
  }

  const tagName = String(release.tag_name || '').trim() || null;
  const versaoMaisRecente = tagName ? tagName.replace(/^v/i, '') : null;
  const temAtualizacao = Boolean(
    versaoMaisRecente && compararVersoesSemver(versaoMaisRecente, versaoAtualLimpa) > 0
  );

  const assets = Array.isArray(release.assets) ? release.assets : [];
  let assetEscolhido = assets.find(
    (a) => a && typeof a.name === 'string' && RE_ASSET_INSTALADOR_WIN.test(a.name.trim())
  );
  if (!assetEscolhido) {
    assetEscolhido = assets.find(
      (a) => a && typeof a.name === 'string' && a.name.trim().toLowerCase().endsWith('.exe')
    );
  }

  let instalador = null;
  if (assetEscolhido && assetEscolhido.browser_download_url) {
    try {
      const downloadUrl = validarUrlInstaladorGithub(assetEscolhido.browser_download_url);
      instalador = {
        nome: String(assetEscolhido.name || '').trim(),
        tamanhoBytes: Number(assetEscolhido.size) || 0,
        downloadUrl,
      };
    } catch {
      instalador = null;
    }
  }

  let releaseUrl = GITHUB_RELEASES_PAGE_URL;
  if (typeof release.html_url === 'string' && release.html_url.startsWith(`https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/`)) {
    releaseUrl = release.html_url;
  }

  return {
    versaoAtual: versaoAtualLimpa,
    versaoMaisRecente,
    temAtualizacao,
    tagName,
    nomeRelease: typeof release.name === 'string' && release.name.trim() ? release.name.trim() : tagName,
    notas: typeof release.body === 'string' ? release.body.trim() : null,
    publicadaEm: release.published_at || release.created_at || null,
    releaseUrl,
    instalador,
  };
}

/**
 * Consulta silenciosamente a última release oficial no GitHub (cache 24h, timeout 6s).
 * Nunca lança erro — em falha de rede/offline retorna ok: false, offline: true.
 */
async function buscarUltimaReleaseApp({
  versaoAtual,
  forcarAtualizacao = false,
  fetchImpl = global.fetch,
  timeoutMs = 6000,
} = {}) {
  const versaoAtualLimpa = String(versaoAtual || '').trim().replace(/^v/i, '');
  const agora = Date.now();

  if (
    !forcarAtualizacao &&
    cacheAtualizacaoApp.dados &&
    cacheAtualizacaoApp.versaoAtual === versaoAtualLimpa &&
    agora < cacheAtualizacaoApp.expiraEm
  ) {
    return cacheAtualizacaoApp.dados;
  }

  const fallbackOffline = {
    ok: false,
    offline: true,
    versaoAtual: versaoAtualLimpa,
    versaoMaisRecente: null,
    temAtualizacao: false,
    tagName: null,
    nomeRelease: null,
    notas: null,
    publicadaEm: null,
    releaseUrl: GITHUB_RELEASES_PAGE_URL,
    instalador: null,
  };

  if (typeof fetchImpl !== 'function') {
    return fallbackOffline;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(GITHUB_API_LATEST_RELEASE_URL, {
      method: 'GET',
      headers: {
        'User-Agent': 'OrcaLivre-App',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return fallbackOffline;
    }

    const json = await response.json();
    const info = {
      ok: true,
      offline: false,
      ...extrairInfoAtualizacaoApp(json, versaoAtualLimpa),
    };

    cacheAtualizacaoApp = {
      versaoAtual: versaoAtualLimpa,
      dados: info,
      expiraEm: Date.now() + CACHE_APP_UPDATE_TTL_MS,
    };

    return info;
  } catch {
    return fallbackOffline;
  } finally {
    clearTimeout(timer);
  }
}

function validarCaminhoSemTraversal(rawUrl) {
  if (rawUrl.includes('\\')) {
    throw erroComStatus('URL de download inválida.', 400);
  }
  const lower = rawUrl.toLowerCase();
  if (lower.includes('%2e') || lower.includes('%5c')) {
    throw erroComStatus('URL de download contém sequência não permitida.', 400);
  }
  if (rawUrl.includes('..')) {
    throw erroComStatus('URL de download contém navegação de diretório não permitida.', 400);
  }
}

/**
 * Valida estritamente se a URL pertence ao prefixo oficial de Releases do repositório OrçaLivre.
 * Protege contra SSRF, downgrade HTTP, credenciais embutidas, portas customizadas e traversal.
 */
function validarUrlDownloadGithub(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw erroComStatus('URL de download não informada.', 400);
  }

  const trimmed = rawUrl.trim();
  validarCaminhoSemTraversal(trimmed);

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw erroComStatus('URL de download inválida.', 400);
  }

  if (parsed.protocol !== 'https:') {
    throw erroComStatus('Apenas downloads via HTTPS são permitidos.', 400);
  }
  if (parsed.username || parsed.password) {
    throw erroComStatus('Credenciais na URL não são permitidas.', 400);
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    throw erroComStatus('Host não permitido. Use apenas as Releases oficiais do OrçaLivre no GitHub.', 400);
  }
  if (parsed.port !== '') {
    throw erroComStatus('Porta customizada não é permitida na URL de download.', 400);
  }

  let decodedPath = parsed.pathname;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    throw erroComStatus('Caminho da URL inválido.', 400);
  }
  if (decodedPath.includes('..') || decodedPath.includes('\\')) {
    throw erroComStatus('Caminho de download inválido.', 400);
  }

  if (!parsed.href.startsWith(ALLOWED_DOWNLOAD_PREFIX)) {
    throw erroComStatus(
      `URL não autorizada. Apenas assets de ${ALLOWED_DOWNLOAD_PREFIX} são permitidos.`,
      400
    );
  }

  const resto = parsed.href.slice(ALLOWED_DOWNLOAD_PREFIX.length);
  const semQuery = resto.split('?')[0].split('#')[0];
  const partes = semQuery.split('/').filter(Boolean);
  if (partes.length < 2) {
    throw erroComStatus('URL de release incompleta (esperado <tag>/<arquivo>).', 400);
  }

  return parsed.href;
}

/**
 * Valida URLs de redirect HTTPS durante o download de assets das Releases do GitHub.
 */
function validarUrlRedirectGithub(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw erroComStatus('Redirect inválido durante o download.', 400);
  }

  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw erroComStatus('URL de redirect inválida.', 400);
  }

  if (parsed.protocol !== 'https:') {
    throw erroComStatus('Redirect inseguro (não HTTPS) bloqueado.', 400);
  }
  if (parsed.username || parsed.password) {
    throw erroComStatus('Redirect com credenciais bloqueado.', 400);
  }
  if (parsed.port !== '') {
    throw erroComStatus('Redirect com porta customizada bloqueado.', 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'github.com') {
    return validarUrlDownloadGithub(parsed.href);
  }
  if (!ALLOWED_REDIRECT_HOSTS.has(host)) {
    throw erroComStatus(`Redirect para host não autorizado bloqueado (${host}).`, 400);
  }

  return parsed.href;
}

/**
 * Consulta as Releases públicas do repositório oficial no GitHub com cache em memória (15 min).
 */
async function buscarReleasesGithub({
  forcarAtualizacao = false,
  fetchImpl = global.fetch,
  timeoutMs = 10000,
} = {}) {
  const agora = Date.now();
  if (!forcarAtualizacao && cacheReleases.dados && agora < cacheReleases.expiraEm) {
    return cacheReleases.dados;
  }

  if (typeof fetchImpl !== 'function') {
    throw erroComStatus('Cliente HTTP indisponível neste ambiente Node.js.', 500);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(GITHUB_API_RELEASES_URL, {
      method: 'GET',
      headers: {
        'User-Agent': 'OrcaLivre-App',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err && (err.name === 'AbortError' || String(err.message).toLowerCase().includes('abort'))) {
      throw erroComStatus(
        'Tempo esgotado ao consultar as Releases do GitHub. Verifique sua conexão com a internet.',
        503,
        { offline: true }
      );
    }
    throw erroComStatus(
      'Sem conexão com a internet ou GitHub indisponível no momento.',
      503,
      { offline: true }
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 403 || response.status === 429) {
    throw erroComStatus(
      'Limite de consultas à API do GitHub atingido temporariamente. Aguarde alguns minutos e tente novamente.',
      429
    );
  }
  if (!response.ok) {
    throw erroComStatus(
      `Não foi possível consultar as Releases do GitHub (HTTP ${response.status}).`,
      502
    );
  }

  const json = await response.json();
  const releases = Array.isArray(json)
    ? json.filter((r) => r && !r.draft && Array.isArray(r.assets))
    : [];

  cacheReleases = {
    dados: releases,
    expiraEm: Date.now() + CACHE_TTL_MS,
  };

  return releases;
}

/**
 * Filtra e ordena assets SINAPI (orcalivre-sinapi-AAAA-MM.json.gz) das releases.
 */
function extrairAssetsSinapi(releases) {
  if (!Array.isArray(releases)) return [];

  const porReferencia = new Map();

  for (const release of releases) {
    if (!release || release.draft || !Array.isArray(release.assets)) continue;
    const tag = String(release.tag_name || '').trim();
    const publicadaEm = release.published_at || release.created_at || null;

    for (const asset of release.assets) {
      if (!asset || typeof asset.name !== 'string') continue;
      const nome = asset.name.trim();
      const match = nome.match(RE_ASSET_SINAPI);
      if (!match) continue;

      const ano = parseInt(match[1], 10);
      const mes = parseInt(match[2], 10);
      if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) continue;
      if (!Number.isInteger(mes) || mes < 1 || mes > 12) continue;

      let downloadUrl;
      try {
        downloadUrl = validarUrlDownloadGithub(asset.browser_download_url);
      } catch {
        continue;
      }

      const chave = `${ano}-${String(mes).padStart(2, '0')}`;
      const ehGz = nome.toLowerCase().endsWith('.gz');
      const item = {
        nome,
        tag,
        mes,
        ano,
        tamanhoBytes: Number(asset.size) || 0,
        downloadUrl,
        publicadaEm,
      };

      const existente = porReferencia.get(chave);
      if (!existente) {
        porReferencia.set(chave, item);
      } else {
        const existenteEhGz = existente.nome.toLowerCase().endsWith('.gz');
        if (ehGz && !existenteEhGz) {
          porReferencia.set(chave, item);
        }
      }
    }
  }

  return Array.from(porReferencia.values()).sort((a, b) => {
    if (b.ano !== a.ano) return b.ano - a.ano;
    if (b.mes !== a.mes) return b.mes - a.mes;
    const da = a.publicadaEm ? Date.parse(a.publicadaEm) : 0;
    const db = b.publicadaEm ? Date.parse(b.publicadaEm) : 0;
    return db - da;
  });
}

/**
 * Filtra e ordena assets GOINFRA (orcalivre-goinfra-AAAA-MM.json.gz) das releases.
 */
function extrairAssetsGoinfra(releases) {
  if (!Array.isArray(releases)) return [];

  const porReferencia = new Map();

  for (const release of releases) {
    if (!release || release.draft || !Array.isArray(release.assets)) continue;
    const tag = String(release.tag_name || '').trim();
    const publicadaEm = release.published_at || release.created_at || null;

    for (const asset of release.assets) {
      if (!asset || typeof asset.name !== 'string') continue;
      const nome = asset.name.trim();
      const match = nome.match(RE_ASSET_GOINFRA);
      if (!match) continue;

      const ano = parseInt(match[1], 10);
      const mes = parseInt(match[2], 10);
      if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) continue;
      if (!Number.isInteger(mes) || mes < 1 || mes > 12) continue;

      let downloadUrl;
      try {
        downloadUrl = validarUrlDownloadGithub(asset.browser_download_url);
      } catch {
        continue;
      }

      const chave = `${ano}-${String(mes).padStart(2, '0')}`;
      const ehGz = nome.toLowerCase().endsWith('.gz');
      const item = {
        nome,
        tag,
        mes,
        ano,
        tamanhoBytes: Number(asset.size) || 0,
        downloadUrl,
        publicadaEm,
      };

      const existente = porReferencia.get(chave);
      if (!existente) {
        porReferencia.set(chave, item);
      } else {
        const existenteEhGz = existente.nome.toLowerCase().endsWith('.gz');
        if (ehGz && !existenteEhGz) {
          porReferencia.set(chave, item);
        }
      }
    }
  }

  return Array.from(porReferencia.values()).sort((a, b) => {
    if (b.ano !== a.ano) return b.ano - a.ano;
    if (b.mes !== a.mes) return b.mes - a.mes;
    const da = a.publicadaEm ? Date.parse(a.publicadaEm) : 0;
    const db = b.publicadaEm ? Date.parse(b.publicadaEm) : 0;
    return db - da;
  });
}

/**
 * Filtra e ordena assets CUB (cub*.json / cub*.json.gz) das releases.
 */
function extrairAssetsCub(releases) {
  if (!Array.isArray(releases)) return [];

  const porNome = new Map();

  for (const release of releases) {
    if (!release || release.draft || !Array.isArray(release.assets)) continue;
    const tag = String(release.tag_name || '').trim();
    const publicadaEm = release.published_at || release.created_at || null;

    for (const asset of release.assets) {
      if (!asset || typeof asset.name !== 'string') continue;
      const nome = asset.name.trim();
      const match = nome.match(RE_ASSET_CUB);
      if (!match) continue;

      let downloadUrl;
      try {
        downloadUrl = validarUrlDownloadGithub(asset.browser_download_url);
      } catch {
        continue;
      }

      const ano = match[1] ? parseInt(match[1], 10) : null;
      const mes = match[2] ? parseInt(match[2], 10) : null;
      if (ano !== null && (ano < 2000 || ano > 2100)) continue;
      if (mes !== null && (mes < 1 || mes > 12)) continue;

      const chave = nome.toLowerCase();
      if (!porNome.has(chave)) {
        porNome.set(chave, {
          nome,
          tag,
          mes,
          ano,
          tamanhoBytes: Number(asset.size) || 0,
          downloadUrl,
          publicadaEm,
        });
      }
    }
  }

  return Array.from(porNome.values()).sort((a, b) => {
    const anoA = a.ano ?? 0;
    const anoB = b.ano ?? 0;
    if (anoB !== anoA) return anoB - anoA;
    const mesA = a.mes ?? 0;
    const mesB = b.mes ?? 0;
    if (mesB !== mesA) return mesB - mesA;
    const da = a.publicadaEm ? Date.parse(a.publicadaEm) : 0;
    const db = b.publicadaEm ? Date.parse(b.publicadaEm) : 0;
    return db - da;
  });
}

function apagarArquivoSilencioso(caminho) {
  if (caminho && fs.existsSync(caminho)) {
    try { fs.unlinkSync(caminho); } catch { /* ignora erro de limpeza */ }
  }
}

/**
 * Baixa um asset oficial das Releases do GitHub seguindo apenas redirects HTTPS legítimos.
 */
async function baixarArquivoGithub(
  downloadUrl,
  destPath,
  {
    maxBytes = 100 * 1024 * 1024,
    timeoutMs = 120000,
    onProgress,
    fetchImpl = global.fetch,
  } = {}
) {
  let currentUrl = validarUrlDownloadGithub(downloadUrl);
  if (typeof fetchImpl !== 'function') {
    throw erroComStatus('Cliente HTTP indisponível neste ambiente Node.js.', 500);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let writeStream = null;
  try {
    let response = null;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'OrcaLivre-App',
          Accept: 'application/octet-stream, */*',
        },
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) {
          throw erroComStatus('Redirect sem destino recebido durante o download.', 502);
        }
        if (redirects === MAX_REDIRECTS) {
          throw erroComStatus('Número excessivo de redirecionamentos durante o download.', 502);
        }
        const resolved = new URL(location, currentUrl).href;
        currentUrl = validarUrlRedirectGithub(resolved);
        continue;
      }

      break;
    }

    if (!response) {
      throw erroComStatus('Não foi possível obter resposta do servidor de download.', 502);
    }
    if (response.status === 403 || response.status === 429) {
      throw erroComStatus('Limite de downloads do GitHub atingido temporariamente.', 429);
    }
    if (!response.ok) {
      throw erroComStatus(`Falha ao baixar arquivo da Release (HTTP ${response.status}).`, 502);
    }

    const contentLengthHeader = response.headers?.get?.('content-length');
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
    if (Number.isFinite(totalBytes) && totalBytes > maxBytes) {
      throw erroComStatus('O arquivo da Release excede o tamanho máximo permitido.', 400);
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    writeStream = fs.createWriteStream(destPath);
    let bytesBaixados = 0;

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        bytesBaixados += buf.length;
        if (bytesBaixados > maxBytes) {
          await reader.cancel().catch(() => null);
          throw erroComStatus('O arquivo baixado excedeu o limite máximo permitido.', 400);
        }
        writeStream.write(buf);
        if (typeof onProgress === 'function') {
          const percentual = totalBytes > 0
            ? Math.min(100, Math.round((bytesBaixados / totalBytes) * 100))
            : 0;
          onProgress({ bytesBaixados, totalBytes, percentual });
        }
      }
    } else if (typeof response.arrayBuffer === 'function') {
      const ab = await response.arrayBuffer();
      const buf = Buffer.from(ab);
      bytesBaixados = buf.length;
      if (bytesBaixados > maxBytes) {
        throw erroComStatus('O arquivo baixado excedeu o limite máximo permitido.', 400);
      }
      writeStream.write(buf);
      if (typeof onProgress === 'function') {
        onProgress({ bytesBaixados, totalBytes: bytesBaixados, percentual: 100 });
      }
    } else {
      throw erroComStatus('Resposta HTTP sem corpo legível.', 502);
    }

    await new Promise((resolve, reject) => {
      writeStream.end((err) => (err ? reject(err) : resolve()));
      writeStream.once('error', reject);
    });
    writeStream = null;

    return { caminho: destPath, bytesBaixados, totalBytes: totalBytes || bytesBaixados };
  } catch (err) {
    if (writeStream) {
      await new Promise((resolve) => {
        writeStream.destroy();
        resolve();
      });
    }
    apagarArquivoSilencioso(destPath);

    if (err && err.status) throw err;
    if (err && (err.name === 'AbortError' || String(err.message).toLowerCase().includes('abort'))) {
      throw erroComStatus('Tempo esgotado ao baixar o arquivo da Release do GitHub.', 503, { offline: true });
    }
    throw erroComStatus(
      `Falha de rede ao baixar o arquivo da Release: ${err.message || 'erro desconhecido'}`,
      503,
      { offline: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  GITHUB_OWNER,
  GITHUB_REPO,
  GITHUB_API_RELEASES_URL,
  GITHUB_API_LATEST_RELEASE_URL,
  GITHUB_RELEASES_PAGE_URL,
  ALLOWED_DOWNLOAD_PREFIX,
  DADOS_CUB_DOWNLOAD_PREFIX,
  DADOS_CUB_MANIFEST_URL,
  ALLOWED_REDIRECT_HOSTS,
  CACHE_TTL_MS,
  CACHE_APP_UPDATE_TTL_MS,
  CACHE_CUB_MANIFEST_TTL_MS,
  limparCacheReleases,
  limparCacheAtualizacaoApp,
  limparCacheManifestoCub,
  parsearSemver,
  compararVersoesSemver,
  validarUrlDownloadGithub,
  validarUrlDadosCubGithub,
  validarUrlInstaladorGithub,
  validarUrlRedirectGithub,
  buscarReleasesGithub,
  buscarUltimaReleaseApp,
  buscarManifestoCubGithub,
  extrairInfoAtualizacaoApp,
  extrairAssetsSinapi,
  extrairAssetsGoinfra,
  extrairAssetsCub,
  baixarArquivoGithub,
};
