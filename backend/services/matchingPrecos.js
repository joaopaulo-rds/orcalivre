/**
 * matchingPrecos.js — Serviço de Matching Automático SINAPI/SICRO
 * Algoritmo: Containment Stem-5 + Jaccard + Edit Distance + Boost Semântico
 */
'use strict';

function normalize(str) {
  return String(str).toLowerCase().normalize('NFD')
    .replace(/\p{Mn}/gu, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokenize(str, minLen = 3) {
  return normalize(str).split(' ').filter(t => t.length >= minLen);
}
function stem(t) { return t.length > 5 ? t.substring(0, 5) : t; }
function tokenizeStem(str, minLen = 4) { return tokenize(str, minLen).map(stem); }

function levenshtein(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  if (a.length > b.length) [a, b] = [b, a];
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    const curr = [j];
    for (let i = 1; i <= a.length; i++)
      curr[i] = b[j-1] === a[i-1] ? prev[i-1] : 1 + Math.min(prev[i], curr[i-1], prev[i-1]);
    prev = curr;
  }
  return prev[a.length];
}
function editSim(a, b) {
  const na = normalize(a), nb = normalize(b), mx = Math.max(na.length, nb.length);
  return mx ? 1 - levenshtein(na, nb) / mx : 1;
}
function jaccardTokens(a, b) {
  const ta = new Set(tokenize(a)), tb = new Set(tokenize(b));
  if (!ta.size && !tb.size) return 1; if (!ta.size || !tb.size) return 0;
  const inter = [...ta].filter(t => tb.has(t)).length;
  return inter / new Set([...ta, ...tb]).size;
}
function containmentStem(query, candidate) {
  const tq = tokenizeStem(query, 4), tc = new Set(tokenizeStem(candidate, 4));
  if (!tq.length) return 0;
  return tq.filter(t => tc.has(t)).length / tq.length;
}

const ABREVIACOES = { 'e=':'espessura ', ' dn ':' diametro nominal ', 'fck':'resistencia concreto ', 'pei':'resistencia ceramica ' };
function expandAbreviacoes(t) {
  let s = normalize(t);
  for (const [k,v] of Object.entries(ABREVIACOES)) s = s.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'), v);
  return s;
}

const GRUPOS_SEMANTICOS = {
  alvenaria:     ['alvenaria','vedacao','tijolo','bloco ceramico'],
  concreto:      ['concreto','armado','fck','estrutural','pilar','vigas','laje'],
  piso:          ['piso','polido','ceramica','porcelanato','contrapiso'],
  cobertura:     ['telha','telhamento','cobertura','calha','rufo','forro','lanternim'],
  estrutura_aco: ['metalica','perfil aco','pilar aco','treli','tesoura','mezanino'],
  hidraulica:    ['tubulacao','pvc','agua fria','esgoto','louça','registro'],
  eletrica:      ['eletrica','eletroduto','fiacao','cabo','tomada','quadro','disjuntor'],
  esquadria:     ['porta','janela','esquadria','aluminio','vidro'],
  fundacao:      ['fundacao','sapata','estaca','baldrame','radier','escavacao','vala'],
  revestimento:  ['chapisco','reboco','emboco','massa corrida','gesso','pintura','tinta'],
  limpeza:       ['limpeza','remocao','demolicao','locacao'],
  ponte_rolante: ['ponte rolante','guincho','trilho'],
};
function getGrupo(texto) {
  const nt = normalize(texto);
  for (const [g, termos] of Object.entries(GRUPOS_SEMANTICOS))
    if (termos.some(t => nt.includes(normalize(t)))) return g;
  return null;
}

const PESOS = { containment:0.40, jaccard:0.30, edit:0.15, jaccard_exp:0.10, boost_grupo:0.05 };
const THRESHOLD_ALTA = 0.70, THRESHOLD_MEDIA = 0.45, THRESHOLD_BAIXA = 0.25;

function scoreComposto(query, candidate) {
  const cont   = containmentStem(query, candidate);
  const jac    = jaccardTokens(query, candidate);
  const edit   = editSim(query, candidate);
  const jacExp = jaccardTokens(expandAbreviacoes(query), expandAbreviacoes(candidate));
  const boost  = (getGrupo(query) && getGrupo(query) === getGrupo(candidate)) ? 1 : 0;
  return cont*PESOS.containment + jac*PESOS.jaccard + edit*PESOS.edit + jacExp*PESOS.jaccard_exp + boost*PESOS.boost_grupo;
}
function nivelConfianca(s) {
  return s >= THRESHOLD_ALTA ? 'ALTA' : s >= THRESHOLD_MEDIA ? 'MEDIA' : s >= THRESHOLD_BAIXA ? 'BAIXA' : 'MANUAL';
}

const GRUPOS_UNIDADE = {
  AREA:   ['M2','M²','M 2','METRO QUADRADO'],
  VOLUME: ['M3','M³','M 3','METRO CUBICO'],
  LINEAR: ['M','ML','METRO','METRO LINEAR'],
  UNIDADE:['UN','UNIDADE','CJ','CONJUNTO','PC','JG'],
  VERBA:  ['VB','VERBA','SV','LS'],
  MASSA:  ['KG','TON','TONELADA'],
};
function unidadeCompativel(u1, u2) {
  if (!u1 || !u2) return true;
  const n1 = normalize(u1).toUpperCase(), n2 = normalize(u2).toUpperCase();
  if (n1 === n2) return true;
  for (const g of Object.values(GRUPOS_UNIDADE)) if (g.includes(n1) && g.includes(n2)) return true;
  return false;
}

function buildResultado(item, insumo, score, candidatos = []) {
  const conf = nivelConfianca(score);
  const preco = insumo?.precoUnitario ?? insumo?.preco_unitario ?? null;
  return {
    item: { grupo: item.grupo??null, descricao: item.descricao, unidade: item.unidade??null, quantidade: item.quantidade??null },
    pareado:   conf !== 'MANUAL',
    confianca: conf,
    score: parseFloat(score.toFixed(4)),
    insumoSugerido: insumo ? {
      id: insumo.id, codigo: insumo.codigo??null, descricao: insumo.descricao,
      unidade: insumo.unidade??null, precoUnitario: preco,
      fonte: insumo.fonte??'SINAPI', mes: insumo.mes??null, estado: insumo.estado??null,
    } : null,
    precoTotal: (insumo && item.quantidade && preco) ? parseFloat((item.quantidade * preco).toFixed(2)) : null,
    candidatos: candidatos.map(c => ({
      id: c.insumo.id, codigo: c.insumo.codigo??null, descricao: c.insumo.descricao,
      unidade: c.insumo.unidade??null,
      precoUnitario: c.insumo.precoUnitario ?? c.insumo.preco_unitario ?? null,
      score: parseFloat(c.score.toFixed(4)), confianca: nivelConfianca(c.score),
    })),
  };
}

function matchItem(item, insumos, options = {}) {
  const { topN = 3, minScore = THRESHOLD_BAIXA } = options;
  if (!insumos?.length) return buildResultado(item, null, 0, []);

  // Exact match
  const nq = normalize(item.descricao);
  const exact = insumos.find(ins => normalize(ins.descricao) === nq);
  if (exact) return buildResultado(item, exact, 1.0, [{ insumo: exact, score: 1.0 }]);

  // Pool filtrado por unidade
  const compat = insumos.filter(ins => unidadeCompativel(item.unidade, ins.unidade));
  const pool = compat.length >= 5 ? compat : insumos;

  const scored = pool
    .map(ins => ({ insumo: ins, score: scoreComposto(item.descricao, ins.descricao) }))
    .filter(r => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);

  const best = scored[0] ?? null;
  return buildResultado(item, best?.insumo ?? null, best?.score ?? 0, scored);
}

async function matchLote(itens, insumos, options = {}) {
  const t0 = Date.now();
  if (!itens?.length) throw new Error('Array de itens vazio.');
  if (!insumos?.length) throw new Error('Base de insumos vazia. Importe o SINAPI primeiro.');

  const resultados = [];
  const CHUNK = 50;
  for (let i = 0; i < itens.length; i += CHUNK) {
    await new Promise(r => setImmediate(r));
    itens.slice(i, i + CHUNK).forEach(item => resultados.push(matchItem(item, insumos, options)));
  }

  const p = resultados.filter(r => r.pareado).length;
  const stats = {
    total: resultados.length, pareados: p,
    alta:   resultados.filter(r => r.confianca === 'ALTA').length,
    media:  resultados.filter(r => r.confianca === 'MEDIA').length,
    baixa:  resultados.filter(r => r.confianca === 'BAIXA').length,
    manual: resultados.filter(r => r.confianca === 'MANUAL').length,
    taxaPareamento: parseFloat(((p / resultados.length) * 100).toFixed(1)),
    valorTotalEstimado: parseFloat(resultados.reduce((a,r) => a + (r.precoTotal??0), 0).toFixed(2)),
    tempoMs: Date.now() - t0,
  };
  return { resultados, stats };
}

function buscaLivre(query, insumos, limit = 10) {
  if (!query?.trim() || query.trim().length < 2) return [];
  return insumos
    .map(ins => ({ ...ins, score: scoreComposto(query, ins.descricao) }))
    .filter(r => r.score >= THRESHOLD_BAIXA)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(ins => ({
      id: ins.id, codigo: ins.codigo??null, descricao: ins.descricao,
      unidade: ins.unidade??null, precoUnitario: ins.precoUnitario ?? ins.preco_unitario ?? null,
      fonte: ins.fonte??'SINAPI', score: parseFloat(ins.score.toFixed(4)), confianca: nivelConfianca(ins.score),
    }));
}

function pareiarManual(item, insumo) {
  return buildResultado(item, insumo, 1.0, [{ insumo, score: 1.0 }]);
}

class MatchCache {
  constructor(ttlMs = 5*60*1000) { this._store = new Map(); this._ttl = ttlMs; }
  _key(d, u) { return `${normalize(d)}::${normalize(u??'')}`.substring(0, 200); }
  get(d, u) {
    const e = this._store.get(this._key(d, u));
    if (!e) return null;
    if (Date.now() - e.ts > this._ttl) { this._store.delete(this._key(d, u)); return null; }
    return e.v;
  }
  set(d, u, v) { this._store.set(this._key(d, u), { v, ts: Date.now() }); }
  clear() { this._store.clear(); }
  get size() { return this._store.size; }
}

const cache = new MatchCache();
function matchItemCached(item, insumos, options = {}) {
  const hit = cache.get(item.descricao, item.unidade);
  if (hit) return { ...hit, _fromCache: true };
  const r = matchItem(item, insumos, options);
  cache.set(item.descricao, item.unidade, r);
  return r;
}

module.exports = {
  matchItem, matchItemCached, matchLote, buscaLivre, pareiarManual,
  scoreComposto, normalize, nivelConfianca, getGrupo, cache,
  THRESHOLDS: { ALTA: THRESHOLD_ALTA, MEDIA: THRESHOLD_MEDIA, BAIXA: THRESHOLD_BAIXA },
  GRUPOS_SEMANTICOS,
};
