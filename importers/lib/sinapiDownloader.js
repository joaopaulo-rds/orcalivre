'use strict';
// importers/lib/sinapiDownloader.js — Downloader oficial do SINAPI (Caixa) com cookies, proteção anti-loop, cache e 4 Travas Fail-Closed
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const {
  validarAssinaturaZipBuffer,
  validarIntegridadeZip,
  extrairXlsxDeZipSinapi,
} = require('./sinapiZipExtractor');
const {
  converterXlsxParaPacoteSinapi,
  salvarPacoteSinapi,
} = require('./sinapiXlsxConverter');
const {
  validarSaltoAnomaloEntrePacotesSinapi,
} = require('./sinapiValidador');

const CAIXA_BASE_URL = 'https://www.caixa.gov.br/Downloads/sinapi-relatorios-mensais';
const CAIXA_REFERER = 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx';
const DEFAULT_TIMEOUT_MS = 60000;
const DEFAULT_MAX_REDIRECTS = 10;
const DEFAULT_MAX_ZIP_BYTES = 150 * 1024 * 1024; // 150 MB

const BROWSER_HEADERS = Object.freeze({
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/zip,application/octet-stream;q=0.8,*/*;q=0.7',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: CAIXA_REFERER,
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-User': '?1',
});

const RE_WAF_HTML = /access denied|forbidden|akamai|edgesuite|cloudflare|attention required|request blocked|incapsula|bot detection|captcha|verify you are human|reference #\d+|unauthorized|just a moment/i;
const RE_NOT_FOUND_HTML = /404\b|not found|p[aá]gina n[aã]o encontrada|arquivo n[aã]o encontrado|recurso n[aã]o encontrado/i;

function erroDownloader(mensagem, code, extra = {}) {
  const err = new Error(mensagem);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function apagarSilencioso(caminho) {
  if (!caminho) return;
  try {
    if (fs.existsSync(caminho)) fs.unlinkSync(caminho);
  } catch {
    // ignora erro de limpeza
  }
}

function formatarReferencia(ano, mes) {
  const anoNum = Number(ano);
  const mesNum = Number(mes);
  if (!Number.isInteger(anoNum) || anoNum < 2000 || anoNum > 2100) {
    throw erroDownloader(`Ano inválido: ${ano}. Informe entre 2000 e 2100.`, 'REFERENCIA_INVALIDA');
  }
  if (!Number.isInteger(mesNum) || mesNum < 1 || mesNum > 12) {
    throw erroDownloader(`Mês inválido: ${mes}. Informe entre 1 e 12.`, 'REFERENCIA_INVALIDA');
  }
  return `${anoNum}-${String(mesNum).padStart(2, '0')}`;
}

function montarUrlSinapiCaixa(ano, mes, baseUrl = CAIXA_BASE_URL) {
  const ref = formatarReferencia(ano, mes);
  const baseLimpa = String(baseUrl || CAIXA_BASE_URL).replace(/\/+$/, '');
  return `${baseLimpa}/SINAPI-${ref}-formato-xlsx.zip`;
}

function resolverCandidatosMaisRecentes(dataReferencia = new Date(), qtdMeses = 2) {
  const dt = dataReferencia instanceof Date ? dataReferencia : new Date(dataReferencia);
  if (Number.isNaN(dt.getTime())) {
    throw erroDownloader('Data de referência inválida.', 'REFERENCIA_INVALIDA');
  }
  const total = Math.max(1, Math.min(24, Number(qtdMeses) || 2));
  const candidatos = [];
  let ano = dt.getUTCFullYear();
  let mes = dt.getUTCMonth() + 1;

  for (let i = 0; i < total; i++) {
    candidatos.push({
      ano,
      mes,
      ref: formatarReferencia(ano, mes),
    });
    mes -= 1;
    if (mes < 1) {
      mes = 12;
      ano -= 1;
    }
  }
  return candidatos;
}

class CookieJar {
  constructor() {
    this._cookies = new Map();
  }

  _extrairSetCookies(headers) {
    if (!headers) return [];
    if (typeof headers.getSetCookie === 'function') {
      return headers.getSetCookie();
    }
    const raw = typeof headers.get === 'function' ? headers.get('set-cookie') : null;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    // Split seguro preservando vírgulas dentro de atributos Expires=Wed, 21 Oct ...
    return String(raw).split(/,(?=\s*[^;=,\s]+=[^;,]*)/);
  }

  atualizarDeHeaders(headers) {
    const linhas = this._extrairSetCookies(headers);
    let mudou = false;

    for (const linha of linhas) {
      if (!linha || typeof linha !== 'string') continue;
      const primeiroPar = linha.split(';')[0].trim();
      const idx = primeiroPar.indexOf('=');
      if (idx <= 0) continue;

      const nome = primeiroPar.slice(0, idx).trim();
      const valor = primeiroPar.slice(idx + 1).trim();
      if (!nome) continue;

      const anterior = this._cookies.get(nome);
      if (anterior !== valor) {
        this._cookies.set(nome, valor);
        mudou = true;
      }
    }

    return mudou;
  }

  toHeader() {
    if (this._cookies.size === 0) return '';
    return Array.from(this._cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  size() {
    return this._cookies.size;
  }
}

function validarHostPermitido(urlStr, { allowedHosts, allowHttpLocalhost = false } = {}) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw erroDownloader(`URL inválida: ${urlStr}`, 'URL_INVALIDA');
  }

  const host = parsed.hostname.toLowerCase();
  const ehLocalhost = host === '127.0.0.1' || host === 'localhost';

  if (parsed.protocol === 'http:') {
    if (!(allowHttpLocalhost && ehLocalhost)) {
      throw erroDownloader(
        `Protocolo HTTP inseguro bloqueado: ${parsed.href}`,
        'HOST_NAO_AUTORIZADO',
        { url: parsed.href }
      );
    }
  } else if (parsed.protocol !== 'https:') {
    throw erroDownloader(
      `Protocolo não permitido (${parsed.protocol}): ${parsed.href}`,
      'HOST_NAO_AUTORIZADO',
      { url: parsed.href }
    );
  }

  if (Array.isArray(allowedHosts) && allowedHosts.length > 0) {
    const permitido = allowedHosts.some((h) => {
      const alvo = String(h).toLowerCase();
      return host === alvo || host.endsWith(`.${alvo}`);
    });
    if (!permitido) {
      throw erroDownloader(
        `Host não autorizado no redirecionamento: ${host}`,
        'HOST_NAO_AUTORIZADO',
        { url: parsed.href }
      );
    }
    return parsed.href;
  }

  if (host !== 'caixa.gov.br' && !host.endsWith('.caixa.gov.br')) {
    throw erroDownloader(
      `Host não autorizado para download SINAPI: ${host}`,
      'HOST_NAO_AUTORIZADO',
      { url: parsed.href }
    );
  }

  return parsed.href;
}

function classificarErroHttp(status, contentType = '', bodySnippet = '') {
  const ct = String(contentType || '').toLowerCase();
  const snippet = String(bodySnippet || '').trim();
  const resumo = snippet.replace(/\s+/g, ' ').slice(0, 180);

  if (status === 404) {
    return {
      code: 'HTTP_404',
      mensagem: `Arquivo SINAPI não encontrado (HTTP 404).`,
    };
  }
  if (status === 401 || status === 403 || status === 429) {
    return {
      code: 'BLOQUEADO_HTTP_403',
      mensagem: `Acesso bloqueado pelo servidor da Caixa (HTTP ${status})${resumo ? `: ${resumo}` : ''}.`,
    };
  }
  if (status < 200 || status >= 300) {
    return {
      code: 'HTTP_ERRO',
      mensagem: `Erro HTTP ${status} ao baixar arquivo SINAPI${resumo ? `: ${resumo}` : ''}.`,
    };
  }

  // HTTP 200 mas conteúdo não é ZIP (ex.: página HTML de WAF/erro)
  if (RE_WAF_HTML.test(snippet)) {
    return {
      code: 'BLOQUEADO_WAF_HTML',
      mensagem: `Servidor retornou página HTML de bloqueio/WAF (HTTP 200, ${ct || 'sem content-type'})${resumo ? `: ${resumo}` : ''}.`,
    };
  }
  if (RE_NOT_FOUND_HTML.test(snippet)) {
    return {
      code: 'HTTP_404',
      mensagem: `Servidor retornou página HTML indicando arquivo não encontrado (HTTP 200).`,
    };
  }

  return {
    code: 'CONTEUDO_NAO_ZIP',
    mensagem: `Servidor retornou conteúdo que não é um ZIP válido (HTTP 200, ${ct || 'sem content-type'})${resumo ? `: ${resumo}` : ''}.`,
  };
}

async function lerSnippetResposta(response, maxBytes = 2048) {
  try {
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        chunks.push(buf);
        total += buf.length;
      }
      await reader.cancel().catch(() => null);
      return Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8');
    }
    if (typeof response.text === 'function') {
      const txt = await response.text();
      return txt.slice(0, maxBytes);
    }
  } catch {
    // ignora falha ao ler snippet
  }
  return '';
}

function ehContentTypeTextoOuHtml(contentType) {
  const ct = String(contentType || '').toLowerCase();
  return ct.includes('text/html') || ct.includes('application/xhtml+xml') || ct.includes('text/plain');
}

function isAbortError(err) {
  return Boolean(
    err && (err.name === 'AbortError' || String(err.message || '').toLowerCase().includes('abort'))
  );
}

/**
 * Baixa um arquivo ZIP oficial do SINAPI com headers de navegador, CookieJar,
 * proteção contra loop de redirecionamento, validação de integridade e cache atômico (.part -> .zip).
 */
async function baixarZipSinapi(
  url,
  destinoZip,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    maxBytes = DEFAULT_MAX_ZIP_BYTES,
    usarCache = true,
    exigirPlanilhaSinapi = true,
    warmupUrl = null,
    allowedHosts = null,
    allowHttpLocalhost = false,
    headersExtras = {},
    fetchImpl = global.fetch,
    log = null,
  } = {}
) {
  const registrar = typeof log === 'function' ? log : () => {};

  if (typeof fetchImpl !== 'function') {
    throw erroDownloader('Cliente HTTP (fetch) indisponível neste ambiente Node.js.', 'HTTP_INDISPONIVEL');
  }

  // 1. Verifica cache local existente
  if (usarCache && destinoZip && fs.existsSync(destinoZip)) {
    try {
      const valid = validarIntegridadeZip(destinoZip, { exigirPlanilhaSinapi });
      registrar(`Cache válido reutilizado: ${destinoZip} (${(valid.bytes / 1024 / 1024).toFixed(2)} MB)`);
      return {
        caminhoZip: destinoZip,
        origem: 'cache',
        bytes: valid.bytes,
        url,
        redirecionamentos: 0,
      };
    } catch (err) {
      registrar(`Cache inválido descartado (${err.message}). Baixando novamente...`);
      apagarSilencioso(destinoZip);
    }
  }

  const jar = new CookieJar();
  const hostOpts = { allowedHosts, allowHttpLocalhost };
  const partPath = `${destinoZip}.part`;

  // 2. Warm-up opcional para coletar cookies de sessão (não-fatal)
  if (warmupUrl) {
    const wuController = new AbortController();
    const wuTimer = setTimeout(() => wuController.abort(), Math.min(timeoutMs, 15000));
    try {
      const wuUrl = validarHostPermitido(warmupUrl, hostOpts);
      const wuRes = await fetchImpl(wuUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { ...BROWSER_HEADERS, ...headersExtras },
        signal: wuController.signal,
      });
      jar.atualizarDeHeaders(wuRes.headers);
      await wuRes.body?.cancel?.().catch(() => null);
    } catch {
      // warm-up é apenas best-effort
    } finally {
      clearTimeout(wuTimer);
    }
  }

  // 3. Loop manual de redirecionamento com CookieJar e proteção anti-loop
  let currentUrl = validarHostPermitido(url, hostOpts);
  const visitadas = new Map();
  let redirecionamentos = 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let writeStream = null;

  try {
    let response = null;

    while (true) {
      visitadas.set(currentUrl, (visitadas.get(currentUrl) || 0) + 1);

      const reqHeaders = {
        ...BROWSER_HEADERS,
        ...headersExtras,
      };
      const cookieHeader = jar.toHeader();
      if (cookieHeader) {
        reqHeaders.Cookie = cookieHeader;
      }

      response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: reqHeaders,
        signal: controller.signal,
      });

      const cookieMudou = jar.atualizarDeHeaders(response.headers);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        await response.body?.cancel?.().catch(() => null);

        if (!location) {
          throw erroDownloader(
            `Redirecionamento HTTP ${response.status} sem cabeçalho Location.`,
            'LOOP_REDIRECIONAMENTO',
            { url: currentUrl, status: response.status }
          );
        }

        redirecionamentos += 1;
        if (redirecionamentos > maxRedirects) {
          throw erroDownloader(
            `Número excessivo de redirecionamentos (>${maxRedirects}) em ${currentUrl}.`,
            'LOOP_REDIRECIONAMENTO',
            { url: currentUrl, redirecionamentos }
          );
        }

        const nextUrl = validarHostPermitido(new URL(location, currentUrl).href, hostOpts);
        const jaVezes = visitadas.get(nextUrl) || 0;
        // Permite 1 self-redirect SOMENTE quando o servidor enviou cookie novo (desafio de sessão típico da Caixa/Akamai)
        if (jaVezes > 0 && (!cookieMudou || jaVezes >= 2)) {
          throw erroDownloader(
            `Loop de redirecionamento detectado para ${nextUrl} (${jaVezes + 1}x).`,
            'LOOP_REDIRECIONAMENTO',
            { url: nextUrl, redirecionamentos }
          );
        }

        currentUrl = nextUrl;
        continue;
      }

      break;
    }

    if (!response) {
      throw erroDownloader('Sem resposta do servidor da Caixa.', 'HTTP_ERRO', { url: currentUrl });
    }

    const contentType = response.headers?.get?.('content-type') || '';

    if (!response.ok) {
      const snippet = await lerSnippetResposta(response);
      const info = classificarErroHttp(response.status, contentType, snippet);
      throw erroDownloader(info.mensagem, info.code, {
        status: response.status,
        url: currentUrl,
        contentType,
      });
    }

    if (ehContentTypeTextoOuHtml(contentType)) {
      const snippet = await lerSnippetResposta(response);
      const info = classificarErroHttp(response.status, contentType, snippet);
      throw erroDownloader(info.mensagem, info.code, {
        status: response.status,
        url: currentUrl,
        contentType,
      });
    }

    const contentLengthHeader = response.headers?.get?.('content-length');
    const contentLength = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      await response.body?.cancel?.().catch(() => null);
      throw erroDownloader(
        `Arquivo ZIP excede o limite máximo permitido (${(contentLength / 1024 / 1024).toFixed(1)} MB).`,
        'ZIP_MUITO_GRANDE',
        { url: currentUrl }
      );
    }

    fs.mkdirSync(path.dirname(destinoZip), { recursive: true });
    apagarSilencioso(partPath);
    writeStream = fs.createWriteStream(partPath);

    let bytesBaixados = 0;
    const chunksIniciais = [];
    let bytesIniciais = 0;

    const processarChunk = (buf) => {
      if (bytesIniciais < 2048) {
        const falta = 2048 - bytesIniciais;
        const pedaco = buf.subarray(0, falta);
        chunksIniciais.push(pedaco);
        bytesIniciais += pedaco.length;
      }
      bytesBaixados += buf.length;
      if (bytesBaixados > maxBytes) {
        throw erroDownloader('Arquivo baixado excedeu o limite máximo permitido.', 'ZIP_MUITO_GRANDE', {
          url: currentUrl,
        });
      }
      writeStream.write(buf);
    };

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          processarChunk(Buffer.from(value));
        }
      } catch (err) {
        await reader.cancel().catch(() => null);
        throw err;
      }
    } else if (typeof response.arrayBuffer === 'function') {
      const ab = await response.arrayBuffer();
      processarChunk(Buffer.from(ab));
    } else {
      throw erroDownloader('Formato de resposta HTTP não suportado.', 'HTTP_ERRO', { url: currentUrl });
    }

    await new Promise((resolve, reject) => {
      writeStream.on('error', reject);
      writeStream.end(resolve);
    });
    writeStream = null;

    const amostraInicial = Buffer.concat(chunksIniciais);
    if (!validarAssinaturaZipBuffer(amostraInicial)) {
      const snippet = amostraInicial.toString('utf8');
      const info = classificarErroHttp(response.status, contentType, snippet);
      apagarSilencioso(partPath);
      throw erroDownloader(info.mensagem, info.code, {
        status: response.status,
        url: currentUrl,
        contentType,
      });
    }

    // Valida integridade real do ZIP (PK header, entradas, Zip Slip e presença/leitura do XLSX)
    validarIntegridadeZip(partPath, { exigirPlanilhaSinapi });

    fs.renameSync(partPath, destinoZip);

    return {
      caminhoZip: destinoZip,
      origem: 'download',
      bytes: bytesBaixados,
      url: currentUrl,
      redirecionamentos,
    };
  } catch (err) {
    if (writeStream) {
      writeStream.destroy();
      writeStream = null;
    }
    apagarSilencioso(partPath);

    if (isAbortError(err)) {
      throw erroDownloader(
        `Tempo esgotado (${Math.round(timeoutMs / 1000)}s) ao baixar SINAPI de ${currentUrl}.`,
        'TIMEOUT',
        { url: currentUrl }
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (writeStream) {
      writeStream.destroy();
    }
  }
}

/**
 * Carrega um pacote anterior .json ou .json.gz para a Trava 4 (salto anômalo).
 */
function carregarPacoteAnterior(caminho) {
  if (!caminho) return null;
  const abs = path.resolve(caminho);
  if (!fs.existsSync(abs)) return null;

  const buf = fs.readFileSync(abs);
  const ehGzip = abs.toLowerCase().endsWith('.gz') || (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b);
  const jsonText = (ehGzip ? zlib.gunzipSync(buf) : buf).toString('utf8');
  return JSON.parse(jsonText);
}

/**
 * Orquestra o fluxo completo: resolve competência -> verifica já publicados ->
 * baixa ZIP (com cache) -> extrai XLSX -> converte com Travas 1-3 -> valida Trava 4 -> salva .json.gz.
 */
async function executarDownloadEConversaoSinapi({
  mes,
  ano,
  maisRecente = false,
  tentarMeses = 2,
  dataReferencia = new Date(),
  baseUrl = CAIXA_BASE_URL,
  warmupUrl = CAIXA_REFERER,
  outDir = path.resolve(process.cwd(), 'importers', 'out'),
  saida = null,
  cacheDir = path.resolve(process.cwd(), 'importers', '.cache', 'sinapi'),
  usarCache = true,
  gzip = true,
  jaPublicados = [],
  forcar = false,
  baseAnteriorPath = null,
  limiteSalto = 0.30,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRedirects = DEFAULT_MAX_REDIRECTS,
  allowedHosts = null,
  allowHttpLocalhost = false,
  headersExtras = {},
  validarVolumeMinimo = true,
  validarConsistencia = true,
  fetchImpl = global.fetch,
  log = null,
} = {}) {
  const registrar = typeof log === 'function' ? log : () => {};
  const setPublicados = new Set(
    (Array.isArray(jaPublicados) ? jaPublicados : String(jaPublicados || '').split(','))
      .map((s) => String(s || '').trim())
      .filter(Boolean)
  );

  let candidatos;
  const modoMaisRecente = Boolean(maisRecente || (!mes && !ano));
  if (mes !== undefined && mes !== null && ano !== undefined && ano !== null && !maisRecente) {
    candidatos = [{ ano: Number(ano), mes: Number(mes), ref: formatarReferencia(ano, mes) }];
  } else if (modoMaisRecente) {
    candidatos = resolverCandidatosMaisRecentes(dataReferencia, tentarMeses);
  } else {
    throw erroDownloader(
      'Informe ambos --mes e --ano ou use --mais-recente.',
      'REFERENCIA_INVALIDA'
    );
  }

  const tentativas = [];

  for (let i = 0; i < candidatos.length; i++) {
    const cand = candidatos[i];
    const url = montarUrlSinapiCaixa(cand.ano, cand.mes, baseUrl);
    const cacheZipPath = path.join(cacheDir, `SINAPI-${cand.ref}-formato-xlsx.zip`);

    if (!forcar && setPublicados.has(cand.ref)) {
      const msg = `SINAPI ${cand.ref} já está publicado nas Releases do GitHub. Nada a fazer.`;
      tentativas.push({ ref: cand.ref, url, status: 'ja_publicado' });
      registrar(msg);
      return {
        status: 'ja_publicado',
        referencia: cand,
        motivo: msg,
        tentativas,
        executadoEm: new Date().toISOString(),
      };
    }

    registrar(`Tentando baixar SINAPI ${cand.ref}: ${url}`);

    let downloadRes;
    try {
      downloadRes = await baixarZipSinapi(url, cacheZipPath, {
        timeoutMs,
        maxRedirects,
        usarCache,
        exigirPlanilhaSinapi: true,
        warmupUrl,
        allowedHosts,
        allowHttpLocalhost,
        headersExtras,
        fetchImpl,
        log: registrar,
      });
    } catch (err) {
      tentativas.push({
        ref: cand.ref,
        url,
        status: 'erro',
        codigoErro: err.code || 'ERRO',
        erro: err.message,
      });

      // No modo --mais-recente, um 404 limpo apenas avança para o mês anterior
      if (modoMaisRecente && err.code === 'HTTP_404' && i < candidatos.length - 1) {
        registrar(`SINAPI ${cand.ref} ainda não publicado (404). Tentando mês anterior...`);
        continue;
      }

      err.tentativas = tentativas;
      err.referencia = cand;
      throw err;
    }

    // ZIP baixado/validado — extrai e converte em pasta temporária isolada
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-sinapi-dl-'));
    try {
      const extraido = extrairXlsxDeZipSinapi(downloadRes.caminhoZip, tempDir, {
        nomeOriginalZip: path.basename(cacheZipPath),
      });

      registrar(`Planilha extraída: ${extraido.originalEntryName} (${(extraido.tamanhoBytes / 1024 / 1024).toFixed(2)} MB)`);
      registrar('Convertendo XLSX e executando Travas Fail-Closed (1, 2 e 3)...');

      let pacote;
      try {
        pacote = converterXlsxParaPacoteSinapi(extraido.xlsxPath, {
          mes: cand.mes,
          ano: cand.ano,
          origem: `SINAPI Caixa (${extraido.originalEntryName})`,
          validarVolumeMinimo,
          validarConsistencia,
        });
      } catch (err) {
        throw erroDownloader(err.message, 'TRAVA_INTEGRIDADE', {
          referencia: cand,
          tentativas,
        });
      }

      // Trava 4 (pacote vs. pacote anterior, quando fornecido)
      if (baseAnteriorPath) {
        const pacoteAnterior = carregarPacoteAnterior(baseAnteriorPath);
        if (pacoteAnterior) {
          const resSalto = validarSaltoAnomaloEntrePacotesSinapi(pacoteAnterior, pacote, {
            maxMediana: Number.isFinite(Number(limiteSalto)) ? Number(limiteSalto) : 0.30,
          });
          if (!resSalto.ok) {
            throw erroDownloader(resSalto.erro, 'TRAVA_INTEGRIDADE', {
              referencia: cand,
              tentativas,
              salto: resSalto,
            });
          }
          registrar(
            `Trava 4 OK: variação mediana ${(resSalto.medianaAbs * 100).toFixed(2)}% (amostra: ${resSalto.amostra} insumos).`
          );
        }
      }

      const extSaida = gzip ? 'json.gz' : 'json';
      const caminhoFinal = saida
        ? path.resolve(saida)
        : path.resolve(outDir, `orcalivre-sinapi-${cand.ref}.${extSaida}`);

      const { caminho, bytes } = salvarPacoteSinapi(pacote, caminhoFinal, { gzip });

      const stats = {
        insumos: pacote.insumos.length,
        composicoes: pacote.composicoes.length,
        analitico: pacote.composicoes.reduce((acc, c) => acc + (c.itens?.length || 0), 0),
        precosInsumo: pacote.insumos.reduce(
          (acc, ins) =>
            acc +
            Object.keys(ins.precos?.naoDesonerado || {}).length +
            Object.keys(ins.precos?.desonerado || {}).length,
          0
        ),
        precosComposicao: pacote.composicoes.reduce(
          (acc, comp) =>
            acc +
            Object.keys(comp.precos?.naoDesonerado || {}).length +
            Object.keys(comp.precos?.desonerado || {}).length,
          0
        ),
      };

      tentativas.push({ ref: cand.ref, url, status: 'sucesso', origemZip: downloadRes.origem });

      return {
        status: 'sucesso',
        referencia: cand,
        caminhoPacote: caminho,
        bytesPacote: bytes,
        origemZip: downloadRes.origem,
        bytesZip: downloadRes.bytes,
        redirecionamentos: downloadRes.redirecionamentos,
        planilhaOriginal: extraido.originalEntryName,
        stats,
        tentativas,
        executadoEm: new Date().toISOString(),
      };
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignora erro de limpeza
      }
    }
  }

  const msgNaoDisp = `Nenhum pacote SINAPI encontrado para os candidatos testados (${candidatos.map((c) => c.ref).join(', ')}).`;
  return {
    status: 'nao_disponivel',
    referencia: null,
    motivo: msgNaoDisp,
    tentativas,
    executadoEm: new Date().toISOString(),
  };
}

module.exports = {
  CAIXA_BASE_URL,
  CAIXA_REFERER,
  BROWSER_HEADERS,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_MAX_ZIP_BYTES,
  CookieJar,
  formatarReferencia,
  montarUrlSinapiCaixa,
  resolverCandidatosMaisRecentes,
  validarHostPermitido,
  classificarErroHttp,
  carregarPacoteAnterior,
  baixarZipSinapi,
  executarDownloadEConversaoSinapi,
};
