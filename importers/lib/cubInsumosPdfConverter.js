'use strict';
// importers/lib/cubInsumosPdfConverter.js — Parser de PDF Relatório 1 (Preços medianos — 29 insumos ABNT NBR 12721)
const fs = require('fs');
const path = require('path');
const { requireDep } = require('./deps');
const { UFS_SET } = require('./schema');

const MESES_PT = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4,
  maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function normalizar(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseBRL(str) {
  return parseFloat(String(str).replace(/\./g, '').replace(',', '.'));
}

const SINDUSCON_NOME_PARA_UF = [
  ['sinduscon-rio', 'RJ'],
  ['sinduscon rio', 'RJ'],
  ['joao pessoa', 'PB'],
  ['teresina', 'PI'],
  ['florianopolis', 'SC'],
  ['sao paulo', 'SP'],
  ['porto alegre', 'RS'],
  ['curitiba', 'PR'],
  ['belo horizonte', 'MG'],
  ['salvador', 'BA'],
  ['recife', 'PE'],
  ['fortaleza', 'CE'],
  ['goiania', 'GO'],
  ['manaus', 'AM'],
  ['belem', 'PA'],
  ['vitoria', 'ES'],
  ['cuiaba', 'MT'],
  ['campo grande', 'MS'],
  ['natal', 'RN'],
  ['aracaju', 'SE'],
  ['maceio', 'AL'],
  ['sao luis', 'MA'],
  ['rio branco', 'AC'],
  ['porto velho', 'RO'],
  ['boa vista', 'RR'],
  ['palmas', 'TO'],
  ['macapa', 'AP'],
];

function detectarEstado(lines) {
  const regexDireta = /[Ss]induscon[-/\s]([A-Za-z]{2})(?:\b|(?=[Pp][áa]gina)|(?=[Dd]ata)|(?=\s|$|\||[-–—]))/g;
  for (const line of lines) {
    regexDireta.lastIndex = 0;
    let m;
    while ((m = regexDireta.exec(line)) !== null) {
      const uf = m[1].toUpperCase();
      if (UFS_SET.has(uf)) return uf;
    }
  }
  const regexComposta = /[Ss]induscon[^\n\r|]*?[-/]([A-Za-z]{2})(?:\b|(?=[Pp][áa]gina)|(?=[Dd]ata)|(?=\s|$|\||[-–—]))/g;
  for (const line of lines) {
    regexComposta.lastIndex = 0;
    let m;
    while ((m = regexComposta.exec(line)) !== null) {
      const uf = m[1].toUpperCase();
      if (UFS_SET.has(uf)) return uf;
    }
  }
  for (const line of lines) {
    const norm = normalizar(line);
    if (!norm.includes('sinduscon')) continue;
    for (const [termo, uf] of SINDUSCON_NOME_PARA_UF) {
      if (norm.includes(termo)) return uf;
    }
  }
  return null;
}

function detectarMesAno(lines) {
  // 1ª tentativa: linha exata "Outubro/2026"
  for (const line of lines) {
    const m = line.match(/^([A-Za-zÀ-ÿ]+)\/(\d{4})$/);
    if (!m) continue;
    const mes = MESES_PT[normalizar(m[1])];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return { mes, ano };
    }
  }
  // 2ª tentativa (padrão SC): "CUB/m² dados de Setembro/2026, para ser usado em Outubro/2026"
  for (const line of lines) {
    const m = line.match(/para\s+ser\s+usado\s+em\s+([A-Za-zÀ-ÿ]+)\/(\d{4})/i);
    if (!m) continue;
    const mes = MESES_PT[normalizar(m[1])];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return { mes, ano };
    }
  }
  // 3ª tentativa (fallback): qualquer Mês/Ano em linha que não seja Data de emissão
  for (const line of lines) {
    if (/data\s+de\s+emiss[aã]o/i.test(line)) continue;
    const m = line.match(/\b([A-Za-zÀ-ÿ]+)\/(\d{4})\b/);
    if (!m) continue;
    const mes = MESES_PT[normalizar(m[1])];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return { mes, ano };
    }
  }
  return { mes: null, ano: null };
}

function detectarModalidade(texto) {
  const norm = normalizar(texto);
  if (/m\.?\s*obra\s+sem\s+encargos/i.test(norm) || /sem\s+encargos\s+sociais/i.test(norm)) {
    return 'SEM_ENCARGOS';
  }
  if (/encargos\s+sociais\s+desonerados/i.test(norm) || /com\s+desoneracao/i.test(norm)) {
    return 'DESONERADO';
  }
  if (/m\.?\s*obra\s+com\s+encargos\s+sociais/i.test(norm) || /com\s+encargos\s+sociais/i.test(norm)) {
    return 'COM_ENCARGOS';
  }
  return null;
}

function detectarCimento50kg(texto) {
  if (/Cimento\s+50\s*kg/i.test(texto)) return true;
  if (/Cimento\s+1?\s*kg/i.test(texto)) return false;
  return null;
}

const HEADERS_SECAO_RE = /^(?:Materiais|M[aã]o de Obra|Despesas Administrativas|Equipamentos|Varia[cç][aã]o %|Item\s*Lote|M[eê]s|Acumulado|ano|12 meses|Sinduscon|CUB\/m|Relat[oó]rio|\*)/i;

const UNIDADES_VALIDAS = ['h c/e', 'h s/e', '50kg', '50 kg', 'm²', 'm³', 'm2', 'm3', 'kg', 'un', 'dia', 'l', 'm', 'h'];

function normalizarUnidade(u) {
  const limpo = u.toLowerCase().replace(/\s+/g, ' ').trim();
  if (limpo === '50kg') return '50 kg';
  if (limpo === 'm2') return 'm²';
  if (limpo === 'm3') return 'm³';
  return limpo;
}

/**
 * Extrai unidade e preço mediano do texto acumulado do item (já sem o código inicial).
 * Trata corretamente colunas coladas sem espaço pelo pdf-parse:
 *   "Chapa ... m²71,790,60%0,60%2,87%"  → unidade = "m²", preço = 71.79
 *   "Areia médiam³150,00-6,25%-6,25%0,00%" → unidade = "m³", preço = 150.00
 *   "Aço ... kg5,790,00%0,00%-12,93%" → unidade = "kg", preço = 5.79
 */
function extrairUnidadeEPreco(codigo, corpo) {
  const limpo = corpo.replace(/\s+/g, ' ').trim();
  // O bloco de valores no final da linha sempre consiste em:
  //   <precoBRL> <pct1>% <pct2>% <pct3>%
  // (onde cada pct pode ter sinal "-" opcional e os valores podem vir colados sem espaço)
  const mTail = limpo.match(
    /(\d{1,3}(?:\.\d{3})*,\d{2})\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})%\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})%\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})%\s*$/
  );

  let precoMediano = null;
  let antes = '';

  if (mTail) {
    precoMediano = parseBRL(mTail[1]);
    antes = limpo.slice(0, mTail.index).trim();
  } else {
    // Fallback para linhas sem as 3 variações percentuais (ex.: "-" ou só 1-2 %)
    const semPct = limpo.replace(/(?:-?\d{1,3}(?:\.\d{3})*,\d{2}%\s*)+$/g, '').trim();
    const mPreco = semPct.match(/(\d{1,3}(?:\.\d{3})*,\d{2})$/);
    if (!mPreco) return null;
    precoMediano = parseBRL(mPreco[1]);
    antes = semPct.slice(0, mPreco.index).trim();
  }

  if (!Number.isFinite(precoMediano) || precoMediano <= 0) return null;

  const antesLower = antes.toLowerCase();
  for (const unid of UNIDADES_VALIDAS) {
    if (antesLower.endsWith(unid)) {
      return { codigo, unidade: normalizarUnidade(unid), precoMediano };
    }
  }
  return null;
}

/**
 * Faz parsing do texto extraído do PDF "Relatório 1 - Preços medianos".
 */
function parseCubInsumosTexto(texto) {
  const lines = String(texto || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const estado = detectarEstado(lines);
  const { mes, ano } = detectarMesAno(lines);
  const modalidade = detectarModalidade(texto);
  const cimento50kg = detectarCimento50kg(texto);

  // Coleta blocos de itens 1..29 preservando quebras de linha em descrições longas (ex.: itens 11..14)
  const blocos = [];
  let atual = null;
  let iniciouItens = false;

  for (const line of lines) {
    if (/^Materiais$/i.test(line)) {
      iniciouItens = true;
      continue;
    }
    if (!iniciouItens) {
      // Caso o título "Materiais" não venha isolado, inicia ao detectar "1Chapa..." ou "1 Chapa..."
      if (/^1\s*[A-Za-zÀ-ÿ]/.test(line)) {
        iniciouItens = true;
      } else {
        continue;
      }
    }

    if (HEADERS_SECAO_RE.test(line)) {
      if (atual && /^(?:M[aã]o de Obra|Despesas Administrativas|Equipamentos)/i.test(line)) {
        blocos.push(atual);
        atual = null;
      }
      continue;
    }

    const ultimoCodigo = blocos.length > 0 ? blocos[blocos.length - 1].codigo : 0;
    const baseEsperada = atual ? atual.codigo : ultimoCodigo;
    const proximoEsperado = baseEsperada + 1;
    const mCodigoSozinho = line.match(/^(\d{1,2})$/);
    if (mCodigoSozinho) {
      const cod = parseInt(mCodigoSozinho[1], 10);
      if (cod >= 1 && cod <= 29 && (cod === proximoEsperado || (cod > baseEsperada && cod <= baseEsperada + 3))) {
        if (atual) blocos.push(atual);
        atual = { codigo: cod, texto: '' };
        continue;
      }
    }

    const mInicio = line.match(/^(\d{1,2})\s*([A-Za-zÀ-ÿ].*)$/);
    if (mInicio) {
      const cod = parseInt(mInicio[1], 10);
      // Evita confundir dimensões no meio de continuação de linha com novo código de item
      if (cod >= 1 && cod <= 29 && (cod === proximoEsperado || (cod > baseEsperada && cod <= baseEsperada + 3))) {
        if (atual) blocos.push(atual);
        atual = { codigo: cod, texto: mInicio[2] };
        continue;
      }
    }

    // Também checa 2 dígitos + espaço/letra (ex.: "11Esquadria") — atenção: regex \d{1,2} acima é greedy para 11,
    // mas não aceita "18 mm" se proximoEsperado != 18; e caso falte o título "Materiais" ou haja linhas de seção:
    if (atual) {
      atual.texto = atual.texto ? `${atual.texto} ${line}` : line;
    }
  }
  if (atual) blocos.push(atual);

  const itens = [];
  for (const bloco of blocos) {
    const extraido = extrairUnidadeEPreco(bloco.codigo, bloco.texto);
    if (extraido) {
      itens.push(extraido);
    }
  }

  return {
    estado,
    mes,
    ano,
    modalidade,
    cimento50kg,
    fonte: 'CBIC',
    itens,
  };
}

async function converterPdfParaTabelaCubInsumos(caminhoOuBuffer, overrides = {}) {
  const pdfParse = requireDep('pdf-parse');
  const buffer = Buffer.isBuffer(caminhoOuBuffer)
    ? caminhoOuBuffer
    : fs.readFileSync(path.resolve(caminhoOuBuffer));
  const data = await pdfParse(buffer);
  const parsed = parseCubInsumosTexto(data.text);
  return {
    ...parsed,
    ...(overrides.estado ? { estado: String(overrides.estado).toUpperCase() } : {}),
    ...(overrides.mes != null ? { mes: Number(overrides.mes) } : {}),
    ...(overrides.ano != null ? { ano: Number(overrides.ano) } : {}),
    ...(overrides.modalidade ? { modalidade: String(overrides.modalidade).toUpperCase() } : {}),
    ...(overrides.fonte ? { fonte: overrides.fonte } : {}),
  };
}

module.exports = {
  parseCubInsumosTexto,
  converterPdfParaTabelaCubInsumos,
};
