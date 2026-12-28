'use strict';
/**
 * importers/cub-historico-scraper.js
 *
 * Coletor histórico automatizado de CUB (4 parcelas + total) e dos 29 insumos
 * do Lote Básico ABNT NBR 12721:2006 (2008–2026+).
 *
 * Fontes oficiais (sem CAPTCHA):
 *   - memoria.cub.org.br (Jan/2008 – Set/2015, XML/HTML)
 *   - www.cub.org.br/cub-m2-estadual/<UF>/ (Out/2015 – Atual, POST CSRF → PDF)
 *
 * Flags CLI:
 *   --fonte=memoria|atual|todos          (padrão: todos)
 *   --tipo=cub|insumos|todos             (padrão: todos)
 *   --uf=GO|GO,DF|ALL                    (padrão: ALL)
 *   --ano-inicio=2008
 *   --ano-fim=<anoAtual>
 *   --mes=<1..12>                        (opcional, coleta 1 mês específico)
 *   --ultimos-meses=<N>                  (opcional, ex: 2 para robô mensal)
 *   --delay=400                          (ms entre requisições HTTP)
 *   --cache-dir=importers/.cache
 *   --out-dir=importers/out
 *   --checkpoint=importers/.cache/checkpoint.json
 *   --base-cub=<arquivo.json[.gz]>       (merge incremental)
 *   --base-insumos=<arquivo.json[.gz]>   (merge incremental)
 *   --sem-cache                          (ignora cache local de HTML/PDF)
 *   --sem-checkpoint                     (não grava nem lê checkpoint)
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const { requireDep } = require('./lib/deps');
const {
  CUB_FORMAT,
  CUB_INSUMOS_FORMAT,
  CUB_MANIFEST_FORMAT,
  SCHEMA_VERSION,
  CODIGOS_MAO_DE_OBRA_INSUMO,
  validarPacoteCub,
  validarPacoteCubInsumos,
  validarManifestoCub,
} = require('./lib/schema');
const { converterTextoParaTabelaCub } = require('./lib/cubPdfConverter');
const { parseCubInsumosTexto } = require('./lib/cubInsumosPdfConverter');
const {
  parseMemoriaRep006,
  parseMemoriaDesonerado78,
  parseMemoriaRep002,
} = require('./lib/cubMemoriaParser');
const {
  validarTabelaCubCompleta,
  validarTabelaInsumosCompleta,
  avaliarDisjuntorGeral,
} = require('./lib/cubValidador');

const DOWNLOAD_BASE_URL = 'https://github.com/joaopaulo-rds/orcalivre/releases/download/dados-cub';

// Mapa fixo de 1 Sinduscon principal por UF — verificado ao vivo nos dois portais
const SINDUSCON_ATUAL = {
  AC: '4',  AM: '5',  BA: '6',  CE: '7',  DF: '8',  ES: '9',  GO: '10',
  MA: '11', MG: '1',  MT: '13', PA: '14', PB: '15', PE: '16', PI: '17',
  PR: '18', RJ: '20', RN: '21', RO: '25', RR: '30', SC: '26', SE: '22',
};

const SINDUSCON_MEMORIA = {
  AC: '4',  AM: '5',  BA: '6',  CE: '7',  DF: '8',  ES: '9',  GO: '10',
  MA: '11', MG: '1',  MS: '12', MT: '13', PA: '14', PB: '15', PE: '16',
  PI: '17', PR: '18', RJ: '20', RN: '21', RO: '35', RR: '30', SE: '22',
  TO: '23',
};

const SLEEP = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const args = {
    fonte: 'todos',
    tipo: 'todos',
    uf: 'ALL',
    anoInicio: 2008,
    anoFim: new Date().getUTCFullYear(),
    mes: null,
    ultimosMeses: null,
    delay: 400,
    cacheDir: path.resolve(__dirname, '.cache'),
    outDir: path.resolve(__dirname, 'out'),
    checkpoint: path.resolve(__dirname, '.cache', 'checkpoint.json'),
    baseCub: null,
    baseInsumos: null,
    semCache: false,
    semCheckpoint: false,
    aceitarSaltoHistorico: false,
    limiteDisjuntor: 0.30,
  };

  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const eq = raw.indexOf('=');
    const chave = eq === -1 ? raw.slice(2) : raw.slice(2, eq);
    const val = eq === -1 ? 'true' : raw.slice(eq + 1);
    switch (chave) {
      case 'fonte': args.fonte = val.toLowerCase(); break;
      case 'tipo': args.tipo = val.toLowerCase(); break;
      case 'uf': args.uf = val.toUpperCase(); break;
      case 'ano-inicio': args.anoInicio = parseInt(val, 10); break;
      case 'ano-fim': args.anoFim = parseInt(val, 10); break;
      case 'mes': args.mes = parseInt(val, 10); break;
      case 'ultimos-meses': args.ultimosMeses = parseInt(val, 10); break;
      case 'delay': args.delay = Math.max(0, parseInt(val, 10) || 0); break;
      case 'cache-dir': args.cacheDir = path.resolve(val); break;
      case 'out-dir': args.outDir = path.resolve(val); break;
      case 'checkpoint': args.checkpoint = path.resolve(val); break;
      case 'base-cub': args.baseCub = path.resolve(val); break;
      case 'base-insumos': args.baseInsumos = path.resolve(val); break;
      case 'sem-cache': args.semCache = val !== 'false'; break;
      case 'sem-checkpoint': args.semCheckpoint = val !== 'false'; break;
      case 'aceitar-salto-historico': args.aceitarSaltoHistorico = val !== 'false'; break;
      case 'limite-disjuntor': {
        const num = parseFloat(val);
        if (Number.isFinite(num) && num >= 0 && num <= 1) args.limiteDisjuntor = num;
        break;
      }
      default:
        break;
    }
  }
  return args;
}

function fmtAnoMes(ano, mes) {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

function refAnterior(ano, mes) {
  if (mes === 1) return { ano: ano - 1, mes: 12 };
  return { ano, mes: mes - 1 };
}

function gerarListaMeses(args) {
  if (args.ultimosMeses && args.ultimosMeses > 0) {
    const agora = new Date();
    let ano = agora.getUTCFullYear();
    let mes = agora.getUTCMonth() + 1;
    const lista = [];
    for (let i = 0; i < args.ultimosMeses; i++) {
      lista.push({ ano, mes });
      const prev = refAnterior(ano, mes);
      ano = prev.ano;
      mes = prev.mes;
    }
    return lista.reverse();
  }

  const lista = [];
  const agora = new Date();
  const maxAno = agora.getUTCFullYear();
  const maxMes = agora.getUTCMonth() + 1;

  for (let ano = args.anoInicio; ano <= args.anoFim; ano++) {
    const mesStart = args.mes ? args.mes : 1;
    const mesEnd = args.mes ? args.mes : (ano === maxAno ? maxMes : 12);
    for (let mes = mesStart; mes <= mesEnd; mes++) {
      if (ano > maxAno || (ano === maxAno && mes > maxMes)) continue;
      lista.push({ ano, mes });
    }
  }
  return lista;
}

function lerJsonGzipOuPuro(caminho) {
  if (!caminho || !fs.existsSync(caminho)) return null;
  const buf = fs.readFileSync(caminho);
  const ehGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const txt = (ehGzip ? zlib.gunzipSync(buf) : buf).toString('utf8');
  return JSON.parse(txt);
}

function salvarGzipJson(caminho, obj) {
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(caminho, gz);
  const sha256 = crypto.createHash('sha256').update(gz).digest('hex');
  return { arquivo: path.basename(caminho), tamanhoBytes: gz.length, sha256 };
}

function lerCache(cacheDir, relPath, semCache) {
  if (semCache) return null;
  const full = path.join(cacheDir, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

function gravarCache(cacheDir, relPath, buffer, semCache) {
  if (semCache) return;
  const full = path.join(cacheDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buffer);
}

async function fetchComRetry(url, opts, { tentativas = 3, timeoutMs = 20000 } = {}) {
  let ultimoErro;
  for (let i = 0; i < tentativas; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      ultimoErro = err;
      if (i < tentativas - 1) await SLEEP(800 * (i + 1));
    }
  }
  throw ultimoErro;
}

// ─── Sessão CSRF para www.cub.org.br ─────────────────────────────────────────
const sessoesAtual = new Map();

async function obterSessaoAtual(uf) {
  const existente = sessoesAtual.get(uf);
  if (existente && Date.now() < existente.expiraEm) return existente;

  const url = `http://www.cub.org.br/cub-m2-estadual/${uf}/`;
  const res = await fetchComRetry(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 OrcaLivre-CubCollector/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Falha ao abrir página de sessão ${uf} (HTTP ${res.status})`);
  }
  const cookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const html = await res.text();
  const mCsrf = html.match(/name=['"]csrfmiddlewaretoken['"]\s+value=['"]([^'"]+)['"]/);
  if (!mCsrf) {
    throw new Error(`CSRF token não encontrado para ${uf} em cub.org.br`);
  }
  const sessao = {
    csrf: mCsrf[1],
    cookie: cookieHeader,
    url,
    expiraEm: Date.now() + 10 * 60 * 1000,
  };
  sessoesAtual.set(uf, sessao);
  return sessao;
}

async function baixarPdfAtual(uf, relatorio, ano, mes, desoneracao, { cacheDir, semCache, delay }) {
  const cacheRel = path.join('atual', uf, `${ano}`, `${String(mes).padStart(2, '0')}_${relatorio}_${desoneracao}.pdf`);
  const cached = lerCache(cacheDir, cacheRel, semCache);
  if (cached) {
    return { buffer: cached, contentType: 'application/pdf', doCache: true };
  }

  const sinduscon = SINDUSCON_ATUAL[uf];
  if (!sinduscon) return { vazio: true };

  if (delay > 0) await SLEEP(delay);
  const sessao = await obterSessaoAtual(uf);
  const form = new URLSearchParams({
    csrfmiddlewaretoken: sessao.csrf,
    uf,
    sinduscon,
    relatorio,
    ano: String(ano),
    mes: String(mes),
    desoneracao,
  });
  if (relatorio === 'precos-medianos') {
    form.set('cimento', '1'); // sempre 50kg
  }

  const res = await fetchComRetry(sessao.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: sessao.cookie,
      Referer: sessao.url,
      'User-Agent': 'Mozilla/5.0 OrcaLivre-CubCollector/1.0',
    },
    body: form.toString(),
  });

  if (res.status === 403) {
    // Tenta renovar token CSRF uma vez
    sessoesAtual.delete(uf);
    const nova = await obterSessaoAtual(uf);
    form.set('csrfmiddlewaretoken', nova.csrf);
    const retry = await fetchComRetry(nova.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: nova.cookie,
        Referer: nova.url,
        'User-Agent': 'Mozilla/5.0 OrcaLivre-CubCollector/1.0',
      },
      body: form.toString(),
    });
    const ct2 = retry.headers.get('content-type') || '';
    if (!retry.ok) throw new Error(`HTTP ${retry.status} em ${uf} ${fmtAnoMes(ano, mes)} ${relatorio}`);
    if (!ct2.toLowerCase().includes('pdf')) {
      const txt = await retry.text();
      if (/ainda\s+n[aã]o\s+foi\s+publicad|n[aã]o\s+(?:existem|h[aá])\s+(?:dados|resultados|informa)|sem\s+dados|nenhum\s+resultado/i.test(txt)) {
        return { vazio: true };
      }
      return { contentType: ct2, textoErro: txt.slice(0, 300) };
    }
    const buf2 = Buffer.from(await retry.arrayBuffer());
    gravarCache(cacheDir, cacheRel, buf2, semCache);
    return { buffer: buf2, contentType: ct2, doCache: false };
  }

  const ct = res.headers.get('content-type') || '';
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} em ${uf} ${fmtAnoMes(ano, mes)} ${relatorio}`);
  }
  if (!ct.toLowerCase().includes('pdf')) {
    const txt = await res.text();
    if (/ainda\s+n[aã]o\s+foi\s+publicad|n[aã]o\s+(?:existem|h[aá])\s+(?:dados|resultados|informa)|sem\s+dados|nenhum\s+resultado|dados\s+n[aã]o\s+encontrad/i.test(txt)) {
      return { vazio: true };
    }
    return { contentType: ct, textoErro: txt.slice(0, 300) };
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  gravarCache(cacheDir, cacheRel, buffer, semCache);
  return { buffer, contentType: ct, doCache: false };
}

async function baixarXmlMemoria(uf, rep, extraBody, cacheRel, { cacheDir, semCache, delay }) {
  const cached = lerCache(cacheDir, cacheRel, semCache);
  if (cached) {
    return { xml: cached.toString('utf8'), contentType: 'text/xml', doCache: true };
  }

  const sid = SINDUSCON_MEMORIA[uf];
  if (!sid) return { vazio: true };

  if (delay > 0) await SLEEP(delay);
  const body = `responseType=xml&url=${encodeURIComponent(`intranet/reports/${rep}.uc`)}&uniqueId=${Date.now()}&sid=${sid}&rep=${rep}&${extraBody}`;
  const res = await fetchComRetry('http://memoria.cub.org.br/controller.php', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 OrcaLivre-CubCollector/1.0',
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} em memoria ${uf} ${rep}`);
  }
  const ct = res.headers.get('content-type') || 'text/xml';
  const xml = await res.text();
  if (!xml || xml.trim().length < 60) {
    return { vazio: true };
  }
  gravarCache(cacheDir, cacheRel, Buffer.from(xml, 'utf8'), semCache);
  return { xml, contentType: ct, doCache: false };
}

function chaveCub(estado, ano, mes, desonerado) {
  return `${estado}|${ano}|${String(mes).padStart(2, '0')}|${desonerado ? '1' : '0'}`;
}

function chaveInsumos(estado, ano, mes) {
  return `${estado}|${ano}|${String(mes).padStart(2, '0')}`;
}

function consolidarItensInsumo(listaPorModalidade) {
  // Otimização: itens 1–25 e 29 gravam uma única vez como "PADRAO";
  // apenas 26–28 gravam por modalidade (SEM_ENCARGOS / COM_ENCARGOS / DESONERADO).
  const mapaPadrao = new Map();
  const mapaMo = new Map();

  // Ordem preferencial para obter PADRAO: SEM_ENCARGOS > COM_ENCARGOS > DESONERADO
  const ordem = ['SEM_ENCARGOS', 'COM_ENCARGOS', 'DESONERADO'];
  for (const mod of ordem) {
    const itens = listaPorModalidade[mod];
    if (!Array.isArray(itens)) continue;
    for (const it of itens) {
      const cod = Number(it.codigo);
      if (CODIGOS_MAO_DE_OBRA_INSUMO.has(cod)) {
        mapaMo.set(`${cod}|${mod}`, {
          codigo: cod,
          modalidade: mod,
          precoMediano: it.precoMediano,
          unidade: it.unidade,
        });
      } else if (!mapaPadrao.has(cod)) {
        mapaPadrao.set(cod, {
          codigo: cod,
          modalidade: 'PADRAO',
          precoMediano: it.precoMediano,
          unidade: it.unidade,
        });
      }
    }
  }

  return [...mapaPadrao.values(), ...mapaMo.values()].sort(
    (a, b) => a.codigo - b.codigo || a.modalidade.localeCompare(b.modalidade)
  );
}

function ordenarTabelasCub(tabelas) {
  return [...tabelas].sort((a, b) => {
    if (a.estado !== b.estado) return a.estado.localeCompare(b.estado);
    if (a.ano !== b.ano) return a.ano - b.ano;
    if (a.mes !== b.mes) return a.mes - b.mes;
    return Number(a.desonerado) - Number(b.desonerado);
  });
}

function ordenarTabelasInsumos(tabelas) {
  return [...tabelas].sort((a, b) => {
    if (a.estado !== b.estado) return a.estado.localeCompare(b.estado);
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.mes - b.mes;
  });
}

function removerCampoUnidadeParaPacote(tabInsumo) {
  return {
    estado: tabInsumo.estado,
    mes: tabInsumo.mes,
    ano: tabInsumo.ano,
    fonte: tabInsumo.fonte || 'CBIC',
    itens: tabInsumo.itens.map((it) => ({
      codigo: it.codigo,
      modalidade: it.modalidade,
      precoMediano: it.precoMediano,
    })),
  };
}

function lerCheckpoint(caminho, semCheckpoint) {
  if (semCheckpoint || !fs.existsSync(caminho)) return {};
  try {
    return JSON.parse(fs.readFileSync(caminho, 'utf8'));
  } catch {
    return {};
  }
}

function salvarCheckpoint(caminho, data, semCheckpoint) {
  if (semCheckpoint) return;
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  fs.writeFileSync(caminho, JSON.stringify(data, null, 2), 'utf8');
}

async function executarColeta(args) {
  const pdfParse = requireDep('pdf-parse');
  const meses = gerarListaMeses(args);
  if (meses.length === 0) {
    throw new Error('Nenhum mês válido no intervalo informado.');
  }

  const ufsTodas = new Set([...Object.keys(SINDUSCON_ATUAL), ...Object.keys(SINDUSCON_MEMORIA)]);
  const ufsAlvo = args.uf === 'ALL'
    ? Array.from(ufsTodas).sort()
    : args.uf.split(',').map((u) => u.trim().toUpperCase()).filter((u) => ufsTodas.has(u));

  if (ufsAlvo.length === 0) {
    throw new Error(`Nenhuma UF válida selecionada: "${args.uf}"`);
  }

  // Carrega bases existentes para merge incremental (preserva histórico 2008–atual, SP/RS/BR)
  const cubMap = new Map();
  if (args.baseCub) {
    const base = lerJsonGzipOuPuro(args.baseCub);
    if (base && Array.isArray(base.tabelas)) {
      for (const tab of base.tabelas) {
        cubMap.set(chaveCub(tab.estado, tab.ano, tab.mes, tab.desonerado), tab);
      }
      console.log(`[base] CUB base carregado: ${cubMap.size} tabelas de ${args.baseCub}`);
    }
  }

  const insMap = new Map();
  if (args.baseInsumos) {
    const base = lerJsonGzipOuPuro(args.baseInsumos);
    if (base && Array.isArray(base.tabelas)) {
      for (const tab of base.tabelas) {
        insMap.set(chaveInsumos(tab.estado, tab.ano, tab.mes), tab);
      }
      console.log(`[base] Insumos base carregado: ${insMap.size} tabelas de ${args.baseInsumos}`);
    }
  }

  const checkpoint = lerCheckpoint(args.checkpoint, args.semCheckpoint);
  const anosAlteradosCub = new Set();
  const anosAlteradosIns = new Set();
  const falhas = [];
  const avisosSalto = [];
  const estadosComFalha = new Set();
  let novosCub = 0;
  let novosInsumos = 0;

  const coletarCub = args.tipo === 'cub' || args.tipo === 'todos';
  const coletarInsumos = args.tipo === 'insumos' || args.tipo === 'todos';
  const usarMemoria = args.fonte === 'memoria' || args.fonte === 'todos';
  const usarAtual = args.fonte === 'atual' || args.fonte === 'todos';

  console.log(`\n📊 Coletor Histórico CUB & 29 Insumos`);
  console.log(`   UFs (${ufsAlvo.length}): ${ufsAlvo.join(', ')}`);
  console.log(`   Período: ${fmtAnoMes(meses[0].ano, meses[0].mes)} → ${fmtAnoMes(meses[meses.length - 1].ano, meses[meses.length - 1].mes)} (${meses.length} meses)`);
  console.log(`   Fonte: ${args.fonte} | Tipo: ${args.tipo} | Delay: ${args.delay}ms\n`);

  for (const uf of ufsAlvo) {
    console.log(`── [${uf}] Iniciando coleta...`);
    let cubUfOk = 0;
    let insUfOk = 0;

    for (const { ano, mes } of meses) {
      const ref = fmtAnoMes(ano, mes);
      const ehPeriodoMemoria = ano < 2015 || (ano === 2015 && mes <= 9);

      if (ehPeriodoMemoria && !usarMemoria) continue;
      if (!ehPeriodoMemoria && !usarAtual) continue;

      const cpKey = `${uf}|${ref}|${args.tipo}`;
      if (checkpoint[cpKey] === 'ok' && !args.baseCub && !args.baseInsumos) {
        continue;
      }

      const prevRef = refAnterior(ano, mes);

      try {
        // ─── PORTAL ANTIGO: memoria.cub.org.br (Jan/2008 – Set/2015) ─────────
        if (ehPeriodoMemoria && SINDUSCON_MEMORIA[uf]) {
          if (coletarCub) {
            const resp6 = await baixarXmlMemoria(
              uf,
              'rep_006',
              `action=get_data&yid=${ano}&mid=${mes}`,
              path.join('memoria', uf, `${ano}`, `${String(mes).padStart(2, '0')}_rep006.xml`),
              args
            );
            if (resp6.xml) {
              const tab = parseMemoriaRep006(resp6.xml, { estado: uf, mes, ano });
              if (tab.valores.length > 0) {
                const ant = cubMap.get(chaveCub(uf, prevRef.ano, prevRef.mes, false));
                const valid = validarTabelaCubCompleta(tab, {
                  resposta: {
                    portal: 'memoria',
                    contentType: resp6.contentType,
                    esperado: { estado: uf, mes, ano },
                    detectado: { estado: uf, mes: tab.mesDetectado ?? mes, ano: tab.anoDetectado ?? ano },
                  },
                  valoresAnteriores: ant?.valores,
                });
                if (!valid.ok) {
                  falhas.push({ uf, ref, tipo: 'cub-memoria-sem-des', erros: valid.erros });
                  estadosComFalha.add(uf);
                } else {
                  const key = chaveCub(uf, ano, mes, false);
                  if (!cubMap.has(key)) novosCub++;
                  cubMap.set(key, {
                    estado: uf, mes, ano, desonerado: false, possuiComposicao: true, fonte: 'CBIC', valores: tab.valores,
                  });
                  anosAlteradosCub.add(ano);
                  cubUfOk++;
                }
              }
            }

            // CUB Desonerado (Nov/2013 – Set/2015, apenas total)
            if (ano > 2013 || (ano === 2013 && mes >= 11)) {
              const resp78 = await baixarXmlMemoria(
                uf,
                'tabela_cub_uf_desonerado',
                `action=get_data&yid=${ano}&mid=${mes}&vid=0`,
                path.join('memoria', uf, `${ano}`, `${String(mes).padStart(2, '0')}_rep078.xml`),
                args
              );
              if (resp78.xml) {
                const tab = parseMemoriaDesonerado78(resp78.xml, { estado: uf, mes, ano });
                if (tab.valores.length > 0) {
                  const ant = cubMap.get(chaveCub(uf, prevRef.ano, prevRef.mes, true));
                  const valid = validarTabelaCubCompleta(tab, {
                    resposta: {
                      portal: 'memoria',
                      contentType: resp78.contentType,
                      esperado: { estado: uf, mes, ano },
                      detectado: { estado: uf, mes: tab.mesDetectado ?? mes, ano: tab.anoDetectado ?? ano },
                    },
                    valoresAnteriores: ant?.valores,
                  });
                  if (!valid.ok) {
                    falhas.push({ uf, ref, tipo: 'cub-memoria-des', erros: valid.erros });
                    estadosComFalha.add(uf);
                  } else {
                    const key = chaveCub(uf, ano, mes, true);
                    if (!cubMap.has(key)) novosCub++;
                    cubMap.set(key, {
                      estado: uf, mes, ano, desonerado: true, possuiComposicao: false, fonte: 'CBIC', valores: tab.valores,
                    });
                    anosAlteradosCub.add(ano);
                    cubUfOk++;
                  }
                }
              }
            }
          }

          if (coletarInsumos) {
            const porMod = {};
            let validouUnidades = true;
            for (const [enc, mod] of [['sem', 'SEM_ENCARGOS'], ['com', 'COM_ENCARGOS']]) {
              const resp2 = await baixarXmlMemoria(
                uf,
                'rep_002',
                `action=get_data&yid=${ano}&mid=${mes}&cim=cimento_50kg&enc=${enc}`,
                path.join('memoria', uf, `${ano}`, `${String(mes).padStart(2, '0')}_rep002_${enc}.xml`),
                args
              );
              if (!resp2.xml) continue;
              const tab = parseMemoriaRep002(resp2.xml, { estado: uf, mes, ano, modalidade: mod });
              if (tab.itens.length === 0) continue;
              const valid = validarTabelaInsumosCompleta(tab, {
                resposta: {
                  portal: 'memoria',
                  contentType: resp2.contentType,
                  esperado: { estado: uf, mes, ano },
                  detectado: { estado: uf, mes, ano, cimento50kg: tab.cimento50kg },
                },
              });
              if (!valid.ok) {
                // No portal antigo alguns estados podem ter pequenos meses incompletos; registra falha
                falhas.push({ uf, ref, tipo: `insumos-memoria-${enc}`, erros: valid.erros });
                validouUnidades = false;
                if (enc === 'sem') estadosComFalha.add(uf);
              } else {
                porMod[mod] = tab.itens;
              }
            }

            if (Object.keys(porMod).length > 0 && validouUnidades) {
              const itensConsolidados = consolidarItensInsumo(porMod);
              const ant = insMap.get(chaveInsumos(uf, prevRef.ano, prevRef.mes));
              const validSalto = validarTabelaInsumosCompleta(
                { itens: itensConsolidados },
                { itensAnteriores: ant?.itens }
              );
              if (!validSalto.ok && !args.aceitarSaltoHistorico) {
                falhas.push({ uf, ref, tipo: 'insumos-memoria-salto', erros: validSalto.erros });
                estadosComFalha.add(uf);
              } else {
                if (!validSalto.ok && args.aceitarSaltoHistorico) {
                  avisosSalto.push({ uf, ref, tipo: 'insumos-memoria-salto', erros: validSalto.erros });
                }
                const key = chaveInsumos(uf, ano, mes);
                if (!insMap.has(key)) novosInsumos++;
                insMap.set(key, removerCampoUnidadeParaPacote({ estado: uf, mes, ano, fonte: 'CBIC', itens: itensConsolidados }));
                anosAlteradosIns.add(ano);
                insUfOk++;
              }
            }
          }
        }

        // ─── PORTAL ATUAL: www.cub.org.br (Out/2015 – Atual) ─────────────────
        if (!ehPeriodoMemoria && SINDUSCON_ATUAL[uf]) {
          if (coletarCub) {
            for (const [desStr, desBool] of [['sem-desoneracao', false], ['com-desoneracao', true]]) {
              const dl = await baixarPdfAtual(uf, 'composicao-cub-m2', ano, mes, desStr, args);
              if (dl.vazio) continue;
              if (!dl.buffer) {
                falhas.push({ uf, ref, tipo: `cub-atual-${desStr}`, erros: [`Resposta não-PDF (${dl.contentType}): ${dl.textoErro || ''}`] });
                estadosComFalha.add(uf);
                continue;
              }
              const parsedPdf = await pdfParse(dl.buffer);
              let tab;
              try {
                tab = converterTextoParaTabelaCub(parsedPdf.text);
              } catch (err) {
                // Alguns estados antigos de 2015-2016 podem ainda não ter desonerado publicado
                if (parsedPdf.text && parsedPdf.text.trim().length < 200) continue;
                falhas.push({ uf, ref, tipo: `cub-atual-${desStr}`, erros: [err.message] });
                estadosComFalha.add(uf);
                continue;
              }

              const ant = cubMap.get(chaveCub(uf, prevRef.ano, prevRef.mes, desBool));
              const tabValid = {
                estado: tab.estado,
                mes: tab.mes,
                ano: tab.ano,
                desonerado: tab.desonerado,
                possuiComposicao: true,
                fonte: 'CBIC',
                valores: tab.valores.map((v) => ({ ...v, possuiComposicao: true })),
              };
              const valid = validarTabelaCubCompleta(tabValid, {
                resposta: {
                  portal: 'atual',
                  contentType: dl.contentType,
                  esperado: { estado: uf, mes, ano, desonerado: desBool },
                  detectado: { estado: tab.estado, mes: tab.mes, ano: tab.ano, desonerado: tab.desonerado },
                },
                valoresAnteriores: ant?.valores,
              });
              if (!valid.ok) {
                falhas.push({ uf, ref, tipo: `cub-atual-${desStr}`, erros: valid.erros });
                estadosComFalha.add(uf);
              } else {
                const key = chaveCub(uf, ano, mes, desBool);
                if (!cubMap.has(key)) novosCub++;
                cubMap.set(key, tabValid);
                anosAlteradosCub.add(ano);
                cubUfOk++;
              }
            }
          }

          if (coletarInsumos) {
            const porMod = {};
            let falhouInsumoAtual = false;
            for (const [desStr, mod] of [
              ['sem-encargos', 'SEM_ENCARGOS'],
              ['sem-desoneracao', 'COM_ENCARGOS'],
              ['com-desoneracao', 'DESONERADO'],
            ]) {
              const dl = await baixarPdfAtual(uf, 'precos-medianos', ano, mes, desStr, args);
              if (dl.vazio) continue;
              if (!dl.buffer) {
                falhas.push({ uf, ref, tipo: `insumos-atual-${desStr}`, erros: [`Resposta não-PDF (${dl.contentType})`] });
                estadosComFalha.add(uf);
                falhouInsumoAtual = true;
                continue;
              }
              const parsedPdf = await pdfParse(dl.buffer);
              const tab = parseCubInsumosTexto(parsedPdf.text);
              if (tab.itens.length === 0) {
                if (parsedPdf.text.trim().length < 200) continue;
                falhas.push({ uf, ref, tipo: `insumos-atual-${desStr}`, erros: ['Nenhum insumo extraído do PDF'] });
                estadosComFalha.add(uf);
                falhouInsumoAtual = true;
                continue;
              }
              const valid = validarTabelaInsumosCompleta(tab, {
                resposta: {
                  portal: 'atual',
                  contentType: dl.contentType,
                  esperado: { estado: uf, mes, ano, modalidade: mod },
                  detectado: {
                    estado: tab.estado,
                    mes: tab.mes,
                    ano: tab.ano,
                    modalidade: tab.modalidade,
                    cimento50kg: tab.cimento50kg,
                  },
                },
              });
              if (!valid.ok) {
                falhas.push({ uf, ref, tipo: `insumos-atual-${desStr}`, erros: valid.erros });
                estadosComFalha.add(uf);
                falhouInsumoAtual = true;
              } else {
                porMod[mod] = tab.itens;
              }
            }

            if (Object.keys(porMod).length > 0 && !falhouInsumoAtual) {
              const itensConsolidados = consolidarItensInsumo(porMod);
              const ant = insMap.get(chaveInsumos(uf, prevRef.ano, prevRef.mes));
              const validSalto = validarTabelaInsumosCompleta(
                { itens: itensConsolidados },
                { itensAnteriores: ant?.itens }
              );
              if (!validSalto.ok && !args.aceitarSaltoHistorico) {
                falhas.push({ uf, ref, tipo: 'insumos-atual-salto', erros: validSalto.erros });
                estadosComFalha.add(uf);
              } else {
                if (!validSalto.ok && args.aceitarSaltoHistorico) {
                  avisosSalto.push({ uf, ref, tipo: 'insumos-atual-salto', erros: validSalto.erros });
                }
                const key = chaveInsumos(uf, ano, mes);
                if (!insMap.has(key)) novosInsumos++;
                insMap.set(key, removerCampoUnidadeParaPacote({ estado: uf, mes, ano, fonte: 'CBIC', itens: itensConsolidados }));
                anosAlteradosIns.add(ano);
                insUfOk++;
              }
            }
          }
        }

        checkpoint[cpKey] = 'ok';
      } catch (err) {
        falhas.push({ uf, ref, tipo: 'rede-ou-erro', erros: [err.message] });
        estadosComFalha.add(uf);
      }
    }

    salvarCheckpoint(args.checkpoint, checkpoint, args.semCheckpoint);
    console.log(`   [${uf}] Concluído: ${cubUfOk} tabelas CUB, ${insUfOk} tabelas Insumos.`);
  }

  // Trava 6 — Disjuntor Geral (Circuit Breaker)
  const disjuntor = avaliarDisjuntorGeral({
    totalEstados: ufsAlvo.length,
    estadosComFalha: estadosComFalha.size,
    limiteTaxa: args.limiteDisjuntor,
  });

  const relatorio = {
    executadoEm: new Date().toISOString(),
    ufs: ufsAlvo,
    periodo: {
      inicio: fmtAnoMes(meses[0].ano, meses[0].mes),
      fim: fmtAnoMes(meses[meses.length - 1].ano, meses[meses.length - 1].mes),
    },
    novosCub,
    novosInsumos,
    totalTabelasCub: cubMap.size,
    totalTabelasInsumos: insMap.size,
    estadosComFalha: Array.from(estadosComFalha),
    falhas,
    avisosSalto,
    disjuntor,
    sucesso: !disjuntor.disparado,
    houveAlteracoes: novosCub > 0 || novosInsumos > 0 || anosAlteradosCub.size > 0 || anosAlteradosIns.size > 0,
  };

  fs.mkdirSync(args.outDir, { recursive: true });
  fs.writeFileSync(path.join(args.outDir, 'relatorio-execucao.json'), JSON.stringify(relatorio, null, 2), 'utf8');

  if (disjuntor.disparado) {
    console.error(`\n🚨 ${disjuntor.motivo}`);
    process.exitCode = 2;
    return relatorio;
  }

  // ─── Geração de pacotes .json.gz + manifesto ───────────────────────────────
  const ultimoMesPorUf = {};
  let ultimoMesGlobal = null;
  const registrarMes = (uf, ano, mes) => {
    const ref = fmtAnoMes(ano, mes);
    if (!ultimoMesPorUf[uf] || ref > ultimoMesPorUf[uf]) ultimoMesPorUf[uf] = ref;
    if (!ultimoMesGlobal || ref > ultimoMesGlobal) ultimoMesGlobal = ref;
  };

  let cubHistoricoMeta = null;
  const cubAnuaisMeta = [];
  if (cubMap.size > 0) {
    const todasCub = ordenarTabelasCub(Array.from(cubMap.values()));
    todasCub.forEach((t) => registrarMes(t.estado, t.ano, t.mes));

    const pkgCub = {
      format: CUB_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: new Date().toISOString(),
      origem: 'CBIC / Sinduscon (OrçaLivre Histórico)',
      tabelas: todasCub,
    };
    const vCub = validarPacoteCub(pkgCub);
    if (!vCub.valido) {
      throw new Error(`Pacote CUB consolidado inválido: ${vCub.erros.slice(0, 5).join('; ')}`);
    }
    const meta = salvarGzipJson(path.join(args.outDir, 'orcalivre-cub-historico.json.gz'), vCub.pacoteNormalizado);
    cubHistoricoMeta = {
      arquivo: meta.arquivo,
      url: `${DOWNLOAD_BASE_URL}/${meta.arquivo}`,
      tamanhoBytes: meta.tamanhoBytes,
      sha256: meta.sha256,
      tipo: 'historico',
    };

    const anos = Array.from(new Set(todasCub.map((t) => t.ano))).sort();
    for (const ano of anos) {
      const doAno = todasCub.filter((t) => t.ano === ano);
      const arq = `orcalivre-cub-${ano}.json.gz`;
      const metaAno = salvarGzipJson(path.join(args.outDir, arq), {
        ...vCub.pacoteNormalizado,
        tabelas: doAno,
      });
      cubAnuaisMeta.push({
        arquivo: metaAno.arquivo,
        url: `${DOWNLOAD_BASE_URL}/${metaAno.arquivo}`,
        tamanhoBytes: metaAno.tamanhoBytes,
        sha256: metaAno.sha256,
        tipo: 'anual',
        ano,
      });
    }
  }

  let insumosHistoricoMeta = null;
  const insumosAnuaisMeta = [];
  if (insMap.size > 0) {
    const todasIns = ordenarTabelasInsumos(Array.from(insMap.values()));
    todasIns.forEach((t) => registrarMes(t.estado, t.ano, t.mes));

    const pkgIns = {
      format: CUB_INSUMOS_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: new Date().toISOString(),
      origem: 'CBIC / Sinduscon (OrçaLivre Histórico)',
      tabelas: todasIns,
    };
    const vIns = validarPacoteCubInsumos(pkgIns);
    if (!vIns.valido) {
      throw new Error(`Pacote Insumos consolidado inválido: ${vIns.erros.slice(0, 5).join('; ')}`);
    }
    const meta = salvarGzipJson(path.join(args.outDir, 'orcalivre-cub-insumos.json.gz'), vIns.pacoteNormalizado);
    insumosHistoricoMeta = {
      arquivo: meta.arquivo,
      url: `${DOWNLOAD_BASE_URL}/${meta.arquivo}`,
      tamanhoBytes: meta.tamanhoBytes,
      sha256: meta.sha256,
      tipo: 'historico',
    };

    const anos = Array.from(new Set(todasIns.map((t) => t.ano))).sort();
    for (const ano of anos) {
      const doAno = todasIns.filter((t) => t.ano === ano);
      const arq = `orcalivre-cub-insumos-${ano}.json.gz`;
      const metaAno = salvarGzipJson(path.join(args.outDir, arq), {
        ...vIns.pacoteNormalizado,
        tabelas: doAno,
      });
      insumosAnuaisMeta.push({
        arquivo: metaAno.arquivo,
        url: `${DOWNLOAD_BASE_URL}/${metaAno.arquivo}`,
        tamanhoBytes: metaAno.tamanhoBytes,
        sha256: metaAno.sha256,
        tipo: 'anual',
        ano,
      });
    }
  }

  const manifesto = {
    format: CUB_MANIFEST_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    ultimaAtualizacao: new Date().toISOString(),
    ultimoMesGlobal,
    ultimoMesPorUf,
    pacotes: {
      cubHistorico: cubHistoricoMeta,
      insumosHistorico: insumosHistoricoMeta,
      cubAnuais: cubAnuaisMeta,
      insumosAnuais: insumosAnuaisMeta,
    },
  };
  const vMan = validarManifestoCub(manifesto);
  if (!vMan.valido) {
    throw new Error(`Manifesto CUB inválido: ${vMan.erros.join('; ')}`);
  }
  fs.writeFileSync(path.join(args.outDir, 'cub-manifest.json'), JSON.stringify(vMan.manifestoNormalizado, null, 2), 'utf8');

  console.log(`\n✅ Coleta finalizada!`);
  console.log(`   CUB: ${cubMap.size} tabelas (+${novosCub} novas)`);
  console.log(`   Insumos: ${insMap.size} tabelas (+${novosInsumos} novas)`);
  console.log(`   Falhas registradas: ${falhas.length} (estados: ${estadosComFalha.size}/${ufsAlvo.length})`);
  console.log(`   Saída em: ${args.outDir}\n`);
  return relatorio;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  executarColeta(args).catch((err) => {
    console.error('\n❌ Erro fatal no coletor CUB:', err.message);
    process.exit(1);
  });
}

module.exports = {
  SINDUSCON_ATUAL,
  SINDUSCON_MEMORIA,
  consolidarItensInsumo,
  executarColeta,
};
