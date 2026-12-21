'use strict';
// lib/sinapiZipExtractor.js — Extração segura de planilhas XLSX a partir de arquivos .zip da Caixa
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB
const MAX_ZIP_ENTRIES = 500;

function erroComStatus(mensagem, status = 400) {
  const err = new Error(mensagem);
  err.status = status;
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
    throw erroComStatus('Arquivo ZIP contém entrada com nome inválido.', 400);
  }
  if (entryName.includes('\0')) {
    throw erroComStatus('Arquivo ZIP contém caractere nulo não permitido.', 400);
  }

  const normalizado = entryName.replace(/\\/g, '/');
  if (normalizado.startsWith('/') || /^[a-zA-Z]:/.test(normalizado)) {
    throw erroComStatus('Arquivo ZIP contém caminho absoluto não permitido (proteção Zip Slip).', 400);
  }

  const segmentos = normalizado.split('/');
  if (segmentos.some((seg) => seg === '..')) {
    throw erroComStatus('Arquivo ZIP contém navegação de diretório ".." não permitida (proteção Zip Slip).', 400);
  }

  const baseResolvida = path.resolve(destinoBase);
  const destinoResolvido = path.resolve(baseResolvida, normalizado);
  if (destinoResolvido !== baseResolvida && !destinoResolvido.startsWith(baseResolvida + path.sep)) {
    throw erroComStatus('Entrada do arquivo ZIP aponta para fora da pasta segura (proteção Zip Slip).', 400);
  }

  return normalizado;
}

/**
 * Extrai com segurança a planilha SINAPI_Referência_*.xlsx de um arquivo .zip oficial da Caixa.
 */
function extrairXlsxDeZipSinapi(
  zipPath,
  destDir,
  { maxUncompressedBytes = MAX_UNCOMPRESSED_BYTES, nomeOriginalZip } = {}
) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    throw erroComStatus('Arquivo ZIP não encontrado para extração.', 400);
  }

  let zip;
  try {
    zip = new AdmZip(zipPath);
  } catch (err) {
    throw erroComStatus(`Não foi possível abrir o arquivo ZIP: ${err.message}`, 400);
  }

  const entries = zip.getEntries();
  if (!Array.isArray(entries) || entries.length === 0) {
    throw erroComStatus('O arquivo ZIP está vazio.', 400);
  }
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw erroComStatus(
      `O arquivo ZIP contém entradas demais (${entries.length}). Limite de segurança: ${MAX_ZIP_ENTRIES}.`,
      400
    );
  }

  fs.mkdirSync(destDir, { recursive: true });

  let totalUncompressed = 0;
  const candidatasXlsx = [];

  for (const entry of entries) {
    const safeName = validarEntradaZipSegura(entry.entryName, destDir);
    const declaredSize = Number(entry.header?.size) || 0;
    if (declaredSize < 0) {
      throw erroComStatus('Arquivo ZIP contém entrada com tamanho inválido.', 400);
    }
    totalUncompressed += declaredSize;
    if (totalUncompressed > maxUncompressedBytes) {
      throw erroComStatus(
        'O arquivo ZIP excede o limite máximo de tamanho descompactado permitido.',
        400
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

  let escolhida = candidatasXlsx.find((c) => /sinapi.*referencia.*\.xlsx$/i.test(c.norm));
  if (!escolhida) {
    escolhida = candidatasXlsx.find((c) => /sinapi.*\.xlsx$/i.test(c.norm));
  }
  if (!escolhida && candidatasXlsx.length === 1) {
    escolhida = candidatasXlsx[0];
  }

  if (!escolhida) {
    throw erroComStatus(
      'Nenhuma planilha "SINAPI_Referência_*.xlsx" foi encontrada dentro do ZIP. Verifique se é o arquivo oficial da Caixa ou use o botão "Baixar SINAPI mais recente".',
      400
    );
  }

  let buffer;
  try {
    buffer = escolhida.entry.getData();
  } catch (err) {
    throw erroComStatus(`Erro ao extrair a planilha do ZIP: ${err.message}`, 400);
  }

  if (!buffer || buffer.length === 0) {
    throw erroComStatus('A planilha extraída do ZIP está vazia.', 400);
  }
  if (buffer.length > maxUncompressedBytes) {
    throw erroComStatus(
      'A planilha descompactada excede o limite máximo de tamanho permitido.',
      400
    );
  }

  const nomeTempSeguro = `sinapi_zip_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.xlsx`;
  const xlsxPath = path.join(destDir, nomeTempSeguro);
  fs.writeFileSync(xlsxPath, buffer);

  const inferidoPlanilha = inferirMesAnoDeNomeArquivo(escolhida.baseName);
  const inferidoZip = inferirMesAnoDeNomeArquivo(nomeOriginalZip || path.basename(zipPath));

  return {
    xlsxPath,
    originalEntryName: escolhida.baseName,
    mesInferido: inferidoPlanilha.mes ?? inferidoZip.mes,
    anoInferido: inferidoPlanilha.ano ?? inferidoZip.ano,
    tamanhoBytes: buffer.length,
  };
}

module.exports = {
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
  inferirMesAnoDeNomeArquivo,
  validarEntradaZipSegura,
  extrairXlsxDeZipSinapi,
};
