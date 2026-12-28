'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { requireDep } = require('./deps');
const { CUB_FORMAT, SCHEMA_VERSION, UFS_SET, validarPacoteCub } = require('./schema');

const MESES_PT = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4,
  maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function normalizar(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseBRL(str) {
  return parseFloat(str.replace(/\./g, '').replace(',', '.'));
}

function extractValues(line) {
  const matches = line.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g);
  return matches ? matches.map(parseBRL) : [];
}

const CODIGO_RE = /R\d+-[A-Z]|[A-Z]{2,3}-\d+-[A-Z]|[A-Z]{2,4}\d*[A-Z]?/g;

function extractCodes(line) {
  const semItem = line.replace(/^Item\s*/i, '').trim();
  if (/\s/.test(semItem)) {
    return semItem.split(/\s+/).filter(Boolean);
  }
  CODIGO_RE.lastIndex = 0;
  return semItem.match(CODIGO_RE) || [];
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

/**
 * Detecta a UF a partir de linhas como "Sinduscon-GO", "Sinduscon/SP",
 * nomes compostos como "Sinduscon Grande Florianópolis-SCPágina 1/1"
 * ou nomes regionais sem sigla ("Sinduscon-Rio", "Sinduscon-João Pessoa", "Sinduscon-Teresina").
 */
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

function detectarDesonerado(lines) {
  const texto = lines.join(' ');
  return /Encargos\s+Sociais\s+Desonerados/i.test(texto);
}

function parseCub(texto) {
  const lines = String(texto || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const estado = detectarEstado(lines);
  const { mes, ano } = detectarMesAno(lines);
  const mesReferencia = mes && ano ? new Date(Date.UTC(ano, mes - 1, 1)) : null;
  const desonerado = detectarDesonerado(lines);

  const registros = [];
  let codigos = [];
  let buffer = {};

  for (const line of lines) {
    if (/^Item/i.test(line)) {
      codigos = extractCodes(line);
      buffer = {};
      codigos.forEach((c) => { buffer[c] = {}; });
      continue;
    }

    if (codigos.length === 0) continue;

    const vals = extractValues(line);
    if (vals.length === 0) continue;

    if (/^materiais/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].materiais = v;
      });
    } else if (/^m[aã]o\s+de\s+obra/i.test(line) || /^m\.obra/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].maoDeObra = v;
      });
    } else if (/^despesas/i.test(line) || /^desp\./i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].despesasAdministrativas = v;
      });
    } else if (/^equipamentos/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].equipamentos = v;
      });
    } else if (/^total/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].cubTotal = v;
      });

      for (const codigo of codigos) {
        const d = buffer[codigo];
        if (
          d.materiais != null &&
          d.maoDeObra != null &&
          d.despesasAdministrativas != null &&
          d.equipamentos != null &&
          d.cubTotal != null
        ) {
          registros.push({
            codigo,
            materiais: d.materiais,
            maoDeObra: d.maoDeObra,
            despesasAdministrativas: d.despesasAdministrativas,
            equipamentos: d.equipamentos,
            cubTotal: d.cubTotal,
          });
        }
      }

      codigos = [];
      buffer = {};
    }
  }

  return {
    estado,
    mes,
    ano,
    mesReferencia,
    desonerado,
    fonte: 'CBIC',
    registros,
  };
}

function converterTextoParaTabelaCub(texto, overrides = {}) {
  const parsed = parseCub(texto);
  const estado = overrides.estado ? String(overrides.estado).trim().toUpperCase() : parsed.estado;
  const mes = overrides.mes != null ? Number(overrides.mes) : parsed.mes;
  const ano = overrides.ano != null ? Number(overrides.ano) : parsed.ano;
  const desonerado = overrides.desonerado !== undefined ? Boolean(overrides.desonerado) : parsed.desonerado;

  if (!estado || !UFS_SET.has(estado)) {
    throw new Error(`Estado (UF) não detectado ou inválido: "${String(estado)}"`);
  }
  if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    throw new Error(`Mês/ano não detectado ou inválido: ${String(mes)}/${String(ano)}`);
  }
  if (parsed.registros.length === 0) {
    throw new Error('Nenhum valor de projeto-padrão encontrado no conteúdo');
  }

  return {
    estado,
    mes,
    ano,
    desonerado,
    fonte: overrides.fonte || parsed.fonte || 'CBIC',
    valores: parsed.registros.map((r) => ({
      codigo: r.codigo,
      materiais: r.materiais,
      maoDeObra: r.maoDeObra,
      despesasAdministrativas: r.despesasAdministrativas,
      equipamentos: r.equipamentos,
      cubTotal: r.cubTotal,
    })),
  };
}

async function converterPdfParaTabelaCub(caminhoPdf, overrides = {}) {
  const pdfParse = requireDep('pdf-parse');
  const abs = path.resolve(caminhoPdf);
  const buffer = fs.readFileSync(abs);
  const data = await pdfParse(buffer);
  return converterTextoParaTabelaCub(data.text, overrides);
}

function listarArquivosCubRecursivo(dir) {
  const encontrados = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      encontrados.push(...listarArquivosCubRecursivo(full));
    } else if (/\.(pdf|txt)$/i.test(entry.name)) {
      encontrados.push(full);
    }
  }
  return encontrados.sort();
}

async function converterArquivosCubParaPacote(entrada, overrides = {}) {
  let arquivos = [];
  if (Array.isArray(entrada)) {
    arquivos = entrada.map((a) => path.resolve(a));
  } else {
    const abs = path.resolve(entrada);
    if (!fs.existsSync(abs)) {
      throw new Error(`Caminho não encontrado: ${abs}`);
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      arquivos = listarArquivosCubRecursivo(abs);
    } else {
      arquivos = [abs];
    }
  }

  if (arquivos.length === 0) {
    throw new Error('Nenhum arquivo .pdf ou .txt encontrado para conversão');
  }

  const aplicarOverride = arquivos.length === 1 ? overrides : { fonte: overrides.fonte };
  const tabelasMap = new Map();

  for (const arq of arquivos) {
    const ext = path.extname(arq).toLowerCase();
    let tabela;
    if (ext === '.pdf') {
      tabela = await converterPdfParaTabelaCub(arq, aplicarOverride);
    } else if (ext === '.txt') {
      const texto = fs.readFileSync(arq, 'utf8');
      tabela = converterTextoParaTabelaCub(texto, aplicarOverride);
    } else {
      continue;
    }
    const chave = `${tabela.estado}-${tabela.ano}-${String(tabela.mes).padStart(2, '0')}-${tabela.desonerado}`;
    tabelasMap.set(chave, tabela);
  }

  const pacote = {
    format: CUB_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: overrides.origem || 'CBIC / Sinduscon',
    tabelas: Array.from(tabelasMap.values()),
  };

  const validacao = validarPacoteCub(pacote);
  if (!validacao.valido) {
    throw new Error(`Pacote CUB gerado inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
  }

  return validacao.pacoteNormalizado;
}

function salvarPacoteCub(pacote, caminhoSaida, { gzip = false } = {}) {
  const abs = path.resolve(caminhoSaida);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const json = JSON.stringify(pacote, null, gzip ? 0 : 2);
  const buffer = gzip ? zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 }) : Buffer.from(json, 'utf8');
  fs.writeFileSync(abs, buffer);
  return { caminho: abs, bytes: buffer.length };
}

module.exports = {
  parseCub,
  converterTextoParaTabelaCub,
  converterPdfParaTabelaCub,
  converterArquivosCubParaPacote,
  salvarPacoteCub,
};
