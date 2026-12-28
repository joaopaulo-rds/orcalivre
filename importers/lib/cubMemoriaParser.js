'use strict';
// importers/lib/cubMemoriaParser.js — Parser XML/HTML do portal histórico memoria.cub.org.br (2008–Set/2015)

const MAPA_PROJETOS_REP006 = {
  1: 'R1-B',
  2: 'PP-4-B',
  3: 'R8-B',
  4: 'PIS',
  5: 'R1-N',
  6: 'PP-4-N',
  7: 'R8-N',
  8: 'R16-N',
  9: 'R1-A',
  10: 'R8-A',
  11: 'R16-A',
  12: 'CAL-8-N',
  13: 'CSL-8-N',
  14: 'CSL-16-N',
  15: 'CAL-8-A',
  16: 'CSL-8-A',
  17: 'CSL-16-A',
  18: 'RP1Q',
  19: 'GI',
};

const MESES_PT = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4,
  maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&sup2;/gi, '²')
    .replace(/&sup3;/gi, '³')
    .replace(/&oslash;/gi, 'ø')
    .replace(/&deg;/gi, 'º')
    .replace(/&ordm;/gi, 'º')
    .replace(/&aacute;/gi, 'á')
    .replace(/&agrave;/gi, 'à')
    .replace(/&atilde;/gi, 'ã')
    .replace(/&acirc;/gi, 'â')
    .replace(/&eacute;/gi, 'é')
    .replace(/&ecirc;/gi, 'ê')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&ocirc;/gi, 'ô')
    .replace(/&otilde;/gi, 'õ')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ccedil;/gi, 'ç')
    .replace(/&Aacute;/gi, 'Á')
    .replace(/&Atilde;/gi, 'Ã')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&Oacute;/gi, 'Ó')
    .replace(/&Ccedil;/gi, 'Ç')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(parseInt(n, 10)));
}

function normalizar(str) {
  return decodeHtmlEntities(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBRL(str) {
  const limpo = String(str || '').replace(/[^\d.,-]/g, '').trim();
  if (!limpo || limpo === '-') return null;
  const num = parseFloat(limpo.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

function extrairPeriodoDeTexto(texto) {
  const limpo = decodeHtmlEntities(texto);
  const m = limpo.match(/([A-Za-zÀ-ÿ]+)\s*\/\s*(\d{4})/);
  if (!m) return { mes: null, ano: null };
  const mes = MESES_PT[normalizar(m[1])] || null;
  const ano = parseInt(m[2], 10);
  return { mes, ano: ano >= 2000 && ano <= 2100 ? ano : null };
}

/**
 * Faz parsing de rep_006.uc (Composição CUB/m² — 4 parcelas + total, sem desoneração).
 */
function parseMemoriaRep006(xml, { estado, mes, ano } = {}) {
  const text = String(xml || '');
  const mPeriodo = text.match(/target_id="periodo"[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/node>/i);
  const periodoDetectado = mPeriodo ? extrairPeriodoDeTexto(mPeriodo[1]) : { mes: null, ano: null };

  const nodes = {};
  const nodeRe = /<node\s+type="text"\s+target_id="([^"]+)"\s+value="([^"]*)"\s*\/>/gi;
  let m;
  while ((m = nodeRe.exec(text)) !== null) {
    nodes[m[1]] = m[2];
  }

  const valores = [];
  for (let k = 1; k <= 19; k++) {
    const codigo = MAPA_PROJETOS_REP006[k];
    const materiais = parseBRL(nodes[`1_${k}`]);
    const maoDeObra = parseBRL(nodes[`2_${k}`]);
    const despesasAdministrativas = parseBRL(nodes[`3_${k}`]);
    const equipamentos = parseBRL(nodes[`4_${k}`]);
    const cubTotal = parseBRL(nodes[`tt_${k}`]);

    if (
      materiais === null ||
      maoDeObra === null ||
      despesasAdministrativas === null ||
      equipamentos === null ||
      cubTotal === null
    ) {
      continue;
    }

    valores.push({
      codigo,
      materiais,
      maoDeObra,
      despesasAdministrativas,
      equipamentos,
      cubTotal,
      possuiComposicao: true,
    });
  }

  return {
    estado: estado ? String(estado).toUpperCase() : null,
    mes: mes ?? periodoDetectado.mes,
    ano: ano ?? periodoDetectado.ano,
    mesDetectado: periodoDetectado.mes,
    anoDetectado: periodoDetectado.ano,
    desonerado: false,
    possuiComposicao: true,
    fonte: 'CBIC',
    valores,
  };
}

/**
 * Faz parsing de tabela_cub_uf_desonerado.uc (CUB Desonerado Nov/2013–Set/2015 — apenas total, sem 4 parcelas).
 */
function parseMemoriaDesonerado78(xml, { estado, mes, ano } = {}) {
  const raw = String(xml || '');
  const mCdata = raw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/i);
  const html = mCdata ? mCdata[1] : raw;

  const periodoDetectado = extrairPeriodoDeTexto(html.slice(0, 1000));

  // Identifica blocos de seção (Residenciais vs Comerciais) e tabelas individuais
  const tabelas = html.match(/<table[^>]*class="bordasimples"[\s\S]*?<\/table>/gi) || [];
  const valoresMap = new Map();

  let contextoCategoria = 'RESIDENCIAL';
  let posAnterior = 0;

  for (const tabela of tabelas) {
    const idx = html.indexOf(tabela, posAnterior);
    const trechoAntes = normalizar(html.slice(Math.max(0, idx - 600), idx));
    posAnterior = idx + tabela.length;

    if (trechoAntes.includes('comerciais')) contextoCategoria = 'COMERCIAL';
    else if (trechoAntes.includes('residenciais')) contextoCategoria = 'RESIDENCIAL';
    if (trechoAntes.includes('galpao') || trechoAntes.includes('rp1q')) contextoCategoria = 'OUTROS';

    const tabNorm = normalizar(tabela);
    let padraoSufixo = null;
    if (tabNorm.includes('padrao baixo')) padraoSufixo = 'B';
    else if (tabNorm.includes('padrao normal')) padraoSufixo = 'N';
    else if (tabNorm.includes('padrao alto')) padraoSufixo = 'A';

    const rows = tabela.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const row of rows) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
        decodeHtmlEntities(c[1].replace(/<[^>]+>/g, '')).trim()
      );
      if (cells.length < 2) continue;
      const rotulo = cells[0].toUpperCase().replace(/\s+/g, '');
      const valor = parseBRL(cells[1]);
      if (valor === null || valor <= 0) continue;

      let codigo = null;
      if (rotulo === 'R-1' || rotulo === 'R1') codigo = padraoSufixo ? `R1-${padraoSufixo}` : null;
      else if (rotulo === 'PP-4' || rotulo === 'PP4') codigo = padraoSufixo ? `PP-4-${padraoSufixo}` : null;
      else if (rotulo === 'R-8' || rotulo === 'R8') codigo = padraoSufixo ? `R8-${padraoSufixo}` : null;
      else if (rotulo === 'R-16' || rotulo === 'R16') codigo = padraoSufixo ? `R16-${padraoSufixo}` : null;
      else if (rotulo === 'PIS') codigo = 'PIS';
      else if (rotulo === 'RP1Q') codigo = 'RP1Q';
      else if (rotulo === 'GI') codigo = 'GI';
      else if (rotulo === 'CAL-8' || rotulo === 'CAL8') codigo = padraoSufixo ? `CAL-8-${padraoSufixo}` : null;
      else if (rotulo === 'CSL-8' || rotulo === 'CSL8') codigo = padraoSufixo ? `CSL-8-${padraoSufixo}` : null;
      else if (rotulo === 'CSL-16' || rotulo === 'CSL16') codigo = padraoSufixo ? `CSL-16-${padraoSufixo}` : null;
      else if (contextoCategoria === 'COMERCIAL' && rotulo.startsWith('CAL')) codigo = padraoSufixo ? `CAL-8-${padraoSufixo}` : null;

      if (codigo && !valoresMap.has(codigo)) {
        valoresMap.set(codigo, {
          codigo,
          materiais: 0,
          maoDeObra: 0,
          despesasAdministrativas: 0,
          equipamentos: 0,
          cubTotal: valor,
          possuiComposicao: false,
        });
      }
    }
  }

  return {
    estado: estado ? String(estado).toUpperCase() : null,
    mes: mes ?? periodoDetectado.mes,
    ano: ano ?? periodoDetectado.ano,
    mesDetectado: periodoDetectado.mes,
    anoDetectado: periodoDetectado.ano,
    desonerado: true,
    possuiComposicao: false,
    fonte: 'CBIC',
    valores: Array.from(valoresMap.values()),
  };
}

/**
 * Faz parsing de rep_002.uc (Preços medianos — 29 insumos ABNT NBR 12721).
 */
function parseMemoriaRep002(xml, { estado, mes, ano, modalidade = 'SEM_ENCARGOS' } = {}) {
  const raw = String(xml || '');
  const mCdata = raw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/i);
  const html = mCdata ? mCdata[1] : raw;

  const itens = [];
  const rows = html.match(/<tr[^>]*class="rowdados[^"]*"[\s\S]*?<\/tr>/gi) || [];

  for (const row of rows) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length < 4) continue;

    const codStr = decodeHtmlEntities(cells[0].replace(/<[^>]+>/g, '')).trim();
    const codigo = parseInt(codStr, 10);
    if (!Number.isInteger(codigo) || codigo < 1 || codigo > 29) continue;

    const unidRaw = decodeHtmlEntities(cells[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    const precoStr = decodeHtmlEntities(cells[3].replace(/<[^>]+>/g, '')).trim();
    const precoMediano = parseBRL(precoStr);

    if (precoMediano === null || precoMediano <= 0) continue;

    itens.push({
      codigo,
      unidade: unidRaw,
      precoMediano,
    });
  }

  return {
    estado: estado ? String(estado).toUpperCase() : null,
    mes: mes != null ? Number(mes) : null,
    ano: ano != null ? Number(ano) : null,
    modalidade,
    cimento50kg: itens.some((i) => i.codigo === 4 && /50\s*kg/i.test(i.unidade)),
    fonte: 'CBIC',
    itens,
  };
}

module.exports = {
  MAPA_PROJETOS_REP006,
  decodeHtmlEntities,
  parseBRL,
  parseMemoriaRep006,
  parseMemoriaDesonerado78,
  parseMemoriaRep002,
};
