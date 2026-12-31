'use strict';
// importers/lib/sinapiZipExtractor.js — Validação e extração segura de planilhas XLSX a partir de .zip da Caixa
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { requireDep } = require('./deps');

const ZIP_MAGIC_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB
const MAX_ZIP_ENTRIES = 500;

function erroZip(mensagem, code = 'ZIP_CORROMPIDO') {
  const err = new Error(mensagem);
  err.code = code;
  return err;
}

function normalizarTexto(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Tenta inferir mês (1–12) e ano (2000–2100) a partir do nome de arquivo SINAPI.
 * Ex.: SINAPI_Referência_2026_11.xlsx, SINAPI-2026-11-formato-xlsx.zip, SINAPI_202611.xlsx, SINAPI_11_2026.xlsx
 */
function inferirMesAnoDeNomeArquivo(nomeArquivo) {
  if (!nomeArquivo || typeof nomeArquivo !== 'string') {
    return { mes: null, ano: null };
  }
  const base = path.basename(nomeArquivo);

  // Padrão AAAA_MM ou AAAA-MM ou AAAA MM
  let match = base.match(/(?:^|[^0-9])(20\d{2})[\s_-](0?[1-9]|1[0-2])(?:[^0-9]|$)/);
  if (match) {
    return { ano: parseInt(match[1], 10), mes: parseInt(match[2], 10) };
  }

  // Padrão MM_AAAA ou MM-AAAA
  match = base.match(/(?:^|[^0-9])(0?[1-9]|1[0-2])[\s_-](20\d{2})(?:[^0-9]|$)/);
  if (match) {
    return { mes: parseInt(match[1], 10), ano: parseInt(match[2], 10) };
  }

  // Padrão AAAAMM (ex.: SINAPI_202611.xlsx)
  match = base.match(/(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(?:[^0-9]|$)/);
  if (match) {
    return { ano: parseInt(match[1], 10), mes: parseInt(match[2], 10) };
  }

  return { mes: null, ano: null };
}

/**
 * Valida se o caminho de uma entrada ZIP é seguro contra Zip Slip.
 */
function validarEntradaZipSegura(entryName, destinoBase) {
  if (typeof entryName !== 'string' || !entryName) {
    throw erroZip('Arquivo ZIP contém entrada com nome inválido.');
  }
  if (entryName.includes('\0')) {
    throw erroZip('Arquivo ZIP contém caractere nulo não permitido.');
  }

  const normalizado = entryName.replace(/\\/g, '/');
  if (normalizado.startsWith('/') || /^[a-zA-Z]:/.test(normalizado)) {
    throw erroZip('Arquivo ZIP contém caminho absoluto não permitido (proteção Zip Slip).');
  }

  const segmentos = normalizado.split('/');
  if (segmentos.some((seg) => seg === '..')) {
    throw erroZip('Arquivo ZIP contém navegação de diretório ".." não permitida (proteção Zip Slip).');
  }

  const baseResolvida = path.resolve(destinoBase);
  const destinoResolvido = path.resolve(baseResolvida, normalizado);
  if (destinoResolvido !== baseResolvida && !destinoResolvido.startsWith(baseResolvida + path.sep)) {
    throw erroZip('Entrada do arquivo ZIP aponta para fora da pasta segura (proteção Zip Slip).');
  }

  return normalizado;
}

/**
 * Verifica se o buffer começa com a assinatura ZIP local file header (PK\x03\x04).
 */
function validarAssinaturaZipBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  return buffer.subarray(0, 4).equals(ZIP_MAGIC_BYTES);
}

function selecionarEntradaXlsx(candidatasXlsx) {
  let escolhida = candidatasXlsx.find((c) => /sinapi.*referencia.*\.xlsx$/i.test(c.norm));
  if (!escolhida) {
    escolhida = candidatasXlsx.find((c) => /sinapi.*\.xlsx$/i.test(c.norm));
  }
  if (!escolhida && candidatasXlsx.length === 1) {
    escolhida = candidatasXlsx[0];
  }
  return escolhida || null;
}

function lerPrimeirosBytes(filePath, qtd = 4) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(qtd);
    const lidos = fs.readSync(fd, buf, 0, qtd, 0);
    return buf.subarray(0, lidos);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Valida a integridade estrutural de um arquivo ZIP SINAPI:
 * existência, tamanho mínimo, assinatura PK\x03\x04, entradas válidas, proteção Zip Slip,
 * limite descompactado e (opcionalmente) presença e leitura real da planilha SINAPI_Referência_*.xlsx.
 */
function validarIntegridadeZip(
  zipPath,
  {
    maxUncompressedBytes = MAX_UNCOMPRESSED_BYTES,
    maxEntries = MAX_ZIP_ENTRIES,
    exigirPlanilhaSinapi = true,
  } = {}
) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    throw erroZip('Arquivo ZIP não encontrado para validação.');
  }

  const stat = fs.statSync(zipPath);
  if (!stat.isFile() || stat.size < 4) {
    throw erroZip('Arquivo ZIP vazio ou truncado.');
  }

  const cabecalho = lerPrimeirosBytes(zipPath, 4);
  if (!validarAssinaturaZipBuffer(cabecalho)) {
    throw erroZip('Arquivo não possui assinatura ZIP válida (PK\\x03\\x04).');
  }

  const AdmZip = requireDep('adm-zip');
  let zip;
  try {
    zip = new AdmZip(zipPath);
  } catch (err) {
    throw erroZip(`Não foi possível abrir o arquivo ZIP: ${err.message}`);
  }

  let entries;
  try {
    entries = zip.getEntries();
  } catch (err) {
    throw erroZip(`Falha ao ler o índice do arquivo ZIP: ${err.message}`);
  }

  if (!Array.isArray(entries) || entries.length === 0) {
    throw erroZip('O arquivo ZIP está vazio.');
  }
  if (entries.length > maxEntries) {
    throw erroZip(
      `O arquivo ZIP contém entradas demais (${entries.length}). Limite de segurança: ${maxEntries}.`
    );
  }

  const destinoBaseCheck = path.dirname(path.resolve(zipPath));
  let totalUncompressed = 0;
  const candidatasXlsx = [];

  for (const entry of entries) {
    const safeName = validarEntradaZipSegura(entry.entryName, destinoBaseCheck);
    const declaredSize = Number(entry.header?.size) || 0;
    if (declaredSize < 0) {
      throw erroZip('Arquivo ZIP contém entrada com tamanho inválido.');
    }
    totalUncompressed += declaredSize;
    if (totalUncompressed > maxUncompressedBytes) {
      throw erroZip(
        'O arquivo ZIP excede o limite máximo de tamanho descompactado permitido.'
      );
    }

    if (entry.isDirectory) continue;
    if (safeName.includes('__MACOSX/')) continue;

    const baseName = path.posix.basename(safeName);
    if (baseName.startsWith('._')) continue;

    if (/\.xlsx$/i.test(baseName)) {
      candidatasXlsx.push({ entry, safeName, baseName, norm: normalizarTexto(baseName) });
    }
  }

  let escolhida = null;
  let buffer = null;

  if (exigirPlanilhaSinapi) {
    escolhida = selecionarEntradaXlsx(candidatasXlsx);
    if (!escolhida) {
      throw erroZip(
        'Nenhuma planilha "SINAPI_Referência_*.xlsx" foi encontrada dentro do ZIP. Verifique se é o arquivo oficial da Caixa.'
      );
    }

    try {
      buffer = escolhida.entry.getData();
    } catch (err) {
      throw erroZip(`Erro ao descompactar a planilha do ZIP: ${err.message}`);
    }

    if (!buffer || buffer.length === 0) {
      throw erroZip('A planilha extraída do ZIP está vazia.');
    }
    if (buffer.length > maxUncompressedBytes) {
      throw erroZip('A planilha descompactada excede o limite máximo de tamanho permitido.');
    }
  }

  return {
    bytes: stat.size,
    totalEntries: entries.length,
    totalUncompressed,
    escolhida,
    buffer,
  };
}

/**
 * Extrai com segurança a planilha SINAPI_Referência_*.xlsx de um arquivo .zip oficial da Caixa.
 */
function extrairXlsxDeZipSinapi(
  zipPath,
  destDir,
  { maxUncompressedBytes = MAX_UNCOMPRESSED_BYTES, nomeOriginalZip } = {}
) {
  const validacao = validarIntegridadeZip(zipPath, {
    maxUncompressedBytes,
    exigirPlanilhaSinapi: true,
  });

  // Garante novamente que todas as entradas sejam seguras contra destDir específico
  validarEntradaZipSegura(validacao.escolhida.entry.entryName, destDir);

  fs.mkdirSync(destDir, { recursive: true });
  const nomeTempSeguro = `sinapi_zip_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.xlsx`;
  const xlsxPath = path.join(destDir, nomeTempSeguro);
  fs.writeFileSync(xlsxPath, validacao.buffer);

  const inferidoPlanilha = inferirMesAnoDeNomeArquivo(validacao.escolhida.baseName);
  const inferidoZip = inferirMesAnoDeNomeArquivo(nomeOriginalZip || path.basename(zipPath));

  return {
    xlsxPath,
    originalEntryName: validacao.escolhida.baseName,
    mesInferido: inferidoPlanilha.mes ?? inferidoZip.mes,
    anoInferido: inferidoPlanilha.ano ?? inferidoZip.ano,
    tamanhoBytes: validacao.buffer.length,
  };
}

module.exports = {
  ZIP_MAGIC_BYTES,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
  inferirMesAnoDeNomeArquivo,
  validarEntradaZipSegura,
  validarAssinaturaZipBuffer,
  validarIntegridadeZip,
  extrairXlsxDeZipSinapi,
};
