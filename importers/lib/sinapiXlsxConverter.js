'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { requireDep } = require('./deps');
const { SINAPI_FORMAT, SCHEMA_VERSION, UFS, validarPacoteSinapi } = require('./schema');
const {
  parsePctAtribuidoSp,
  localizarCabecalhoAbaSinapi,
  validarVolumeMinimoSinapi,
  validarConsistenciaPrecosSinapi,
} = require('./sinapiValidador');

function toFloat(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const num = parseFloat(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

function lerAba(workbook, nomeAba) {
  const XLSX = requireDep('xlsx');
  const ws = workbook.Sheets[nomeAba];
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo XLSX`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
}

function lerAbaComposicao(workbook, nomeAba) {
  const XLSX = requireDep('xlsx');
  const ws = workbook.Sheets[nomeAba];
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo XLSX`);
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  const cabecalho = localizarCabecalhoAbaSinapi(rows, 'COMPOSICOES', nomeAba);
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: cabecalho.colCodigo });
    const cell = ws[cellRef];
    if (cell && cell.f) {
      const match = cell.f.match(/,(\d+)\)$/);
      if (match) {
        if (!rows[r]) rows[r] = [];
        rows[r][cabecalho.colCodigo] = parseInt(match[1], 10);
      }
    }
  }
  return { rows, cabecalho };
}

function detectarReferenciaPorNome(caminhoArquivo) {
  const base = path.basename(caminhoArquivo);
  // Padrões comuns Caixa: SINAPI_Referência_2026_01.xlsx ou 2026-01 ou 01_2026
  let m = base.match(/(20\d{2})[-_\s](0?[1-9]|1[0-2])\b/);
  if (m) return { ano: parseInt(m[1], 10), mes: parseInt(m[2], 10) };

  m = base.match(/\b(0?[1-9]|1[0-2])[-_\s](20\d{2})\b/);
  if (m) return { mes: parseInt(m[1], 10), ano: parseInt(m[2], 10) };

  return { mes: null, ano: null };
}

/**
 * Extrai dados de um workbook XLSX oficial da Caixa para o formato aberto orcalivre-sinapi v1.
 * Aplica as Travas 1 (cabeçalho dinâmico + 27 UFs), 2 (volume mínimo + âncoras) e 3 (consistência desonerado).
 * Lê exclusivamente ISD/ICD (insumos) e CSD/CCD (composições) — nunca sobrescreve com ISE/CSE.
 */
function extrairWorkbookSinapi(
  workbook,
  {
    mes,
    ano,
    origem = 'SINAPI Caixa',
    validarVolumeMinimo = true,
    validarConsistencia = true,
  } = {}
) {
  const mesNum = Number(mes);
  const anoNum = Number(ano);
  if (!Number.isInteger(mesNum) || mesNum < 1 || mesNum > 12) {
    throw new Error('Mês de referência inválido (informe 1 a 12)');
  }
  if (!Number.isInteger(anoNum) || anoNum < 2000 || anoNum > 2100) {
    throw new Error('Ano de referência inválido (informe 2000 a 2100)');
  }

  // 1. Insumos (ISD = não desonerado, ICD = desonerado)
  const insumosMap = new Map();
  const cfgInsumos = [
    { aba: 'ISD', chave: 'naoDesonerado' },
    { aba: 'ICD', chave: 'desonerado' },
  ];

  for (const cfg of cfgInsumos) {
    if (!workbook.Sheets[cfg.aba]) {
      throw new Error(`Aba obrigatória "${cfg.aba}" não encontrada na planilha SINAPI`);
    }
    const rows = lerAba(workbook, cfg.aba);
    const cab = localizarCabecalhoAbaSinapi(rows, 'INSUMOS', cfg.aba);
    const dados = rows
      .slice(cab.linhaDadosInicio)
      .filter((r) => r && r[cab.colCodigo] !== null && r[cab.colCodigo] !== undefined);

    for (const row of dados) {
      const classificacao =
        cab.colClassificacao !== -1 && row[cab.colClassificacao]
          ? String(row[cab.colClassificacao]).trim()
          : null;
      const codigo = String(row[cab.colCodigo]).trim();
      if (!codigo) continue;
      const descricao = row[cab.colDescricao] ? String(row[cab.colDescricao]).trim() : '';
      const unidade = row[cab.colUnidade] ? String(row[cab.colUnidade]).trim() : '';
      const origemPreco =
        cab.colOrigem !== -1 && row[cab.colOrigem]
          ? String(row[cab.colOrigem]).trim()
          : null;

      let ins = insumosMap.get(codigo);
      if (!ins) {
        ins = {
          codigo,
          descricao,
          unidade,
          classificacao,
          origemPreco,
          precos: {
            naoDesonerado: {},
            desonerado: {},
          },
        };
        insumosMap.set(codigo, ins);
      }

      for (const uf of UFS) {
        const preco = toFloat(row[cab.colsUf[uf]]);
        if (preco === null || preco < 0) continue;
        ins.precos[cfg.chave][uf] = preco;
      }
    }
  }

  // 2. Composições (CSD = não desonerado, CCD = desonerado)
  const composicoesMap = new Map();
  const cfgComposicoes = [
    { aba: 'CSD', chave: 'naoDesonerado' },
    { aba: 'CCD', chave: 'desonerado' },
  ];

  for (const cfg of cfgComposicoes) {
    if (!workbook.Sheets[cfg.aba]) {
      throw new Error(`Aba obrigatória "${cfg.aba}" não encontrada na planilha SINAPI`);
    }
    const { rows, cabecalho: cab } = lerAbaComposicao(workbook, cfg.aba);
    const dados = rows
      .slice(cab.linhaDadosInicio)
      .filter((r) => r && r[cab.colCodigo] !== null && r[cab.colCodigo] !== undefined && r[cab.colCodigo] !== 0);

    for (const row of dados) {
      const classificacao =
        cab.colClassificacao !== -1 && row[cab.colClassificacao]
          ? String(row[cab.colClassificacao]).trim()
          : null;
      const codigoSinapi = String(row[cab.colCodigo]).trim();
      if (!codigoSinapi || codigoSinapi === '0') continue;
      const descricao = row[cab.colDescricao] ? String(row[cab.colDescricao]).trim() : '';
      const unidade = row[cab.colUnidade] ? String(row[cab.colUnidade]).trim() : '';

      let comp = composicoesMap.get(codigoSinapi);
      if (!comp) {
        comp = {
          codigoSinapi,
          descricao,
          unidade,
          classificacao,
          precos: {
            naoDesonerado: {},
            desonerado: {},
          },
          pctAtribuidoSp: {
            naoDesonerado: {},
            desonerado: {},
          },
          itens: [],
        };
        composicoesMap.set(codigoSinapi, comp);
      }

      for (const uf of UFS) {
        const preco = toFloat(row[cab.colsUf[uf]]);
        if (preco === null || preco <= 0) continue;
        comp.precos[cfg.chave][uf] = preco;
        if (cab.colsPctAs && cab.colsPctAs[uf] !== undefined) {
          const pctAs = parsePctAtribuidoSp(row[cab.colsPctAs[uf]]);
          if (pctAs !== null) {
            comp.pctAtribuidoSp[cfg.chave][uf] = pctAs;
          }
        }
      }
    }
  }

  // 3. Analítico
  if (!workbook.Sheets['Analítico']) {
    throw new Error('Aba obrigatória "Analítico" não encontrada na planilha SINAPI');
  }
  const rowsAnalitico = lerAba(workbook, 'Analítico');
  const cabAn = localizarCabecalhoAbaSinapi(rowsAnalitico, 'ANALITICO', 'Analítico');
  const dadosAnalitico = rowsAnalitico
    .slice(cabAn.linhaDadosInicio)
    .filter((r) => r && r.some((c) => c !== null && c !== undefined));

  let compAtual = null;
  for (const row of dadosAnalitico) {
    const codigoComp = row[cabAn.colCompCodigo] !== null && row[cabAn.colCompCodigo] !== undefined
      ? String(row[cabAn.colCompCodigo]).trim()
      : null;
    const itemTipo = row[cabAn.colItemTipo] ? String(row[cabAn.colItemTipo]).trim() : null;
    const itemCodigo = row[cabAn.colItemCodigo] !== null && row[cabAn.colItemCodigo] !== undefined
      ? String(row[cabAn.colItemCodigo]).trim()
      : null;
    const itemDescricao = cabAn.colDescricao !== -1 && row[cabAn.colDescricao]
      ? String(row[cabAn.colDescricao]).trim()
      : '';
    const unidade = cabAn.colUnidade !== -1 && row[cabAn.colUnidade]
      ? String(row[cabAn.colUnidade]).trim()
      : '';
    const coeficiente = toFloat(row[cabAn.colCoeficiente]);

    if (!itemTipo && codigoComp) {
      compAtual = composicoesMap.get(codigoComp) || null;
      continue;
    }

    if (itemTipo && itemCodigo && coeficiente !== null && coeficiente >= 0 && compAtual) {
      compAtual.itens.push({
        itemCodigo,
        itemTipo,
        itemDescricao,
        unidade,
        coeficiente,
      });
    }
  }

  const pacote = {
    format: SINAPI_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem,
    referencia: { mes: mesNum, ano: anoNum },
    ufs: [...UFS],
    insumos: Array.from(insumosMap.values()),
    composicoes: Array.from(composicoesMap.values()),
  };

  const validacao = validarPacoteSinapi(pacote);
  if (!validacao.valido) {
    throw new Error(`Pacote SINAPI gerado inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
  }

  const normalizado = validacao.pacoteNormalizado;

  if (validarVolumeMinimo) {
    const resVol = validarVolumeMinimoSinapi(normalizado);
    if (!resVol.ok) {
      throw new Error(`Trava SINAPI (Volume Mínimo) falhou: ${resVol.erros.join('; ')}`);
    }
  }

  if (validarConsistencia) {
    const resCons = validarConsistenciaPrecosSinapi(normalizado);
    if (!resCons.ok) {
      throw new Error(`Trava SINAPI (Consistência de Preços) falhou: ${resCons.erros.slice(0, 5).join('; ')}`);
    }
  }

  return normalizado;
}

function converterXlsxParaPacoteSinapi(caminhoXlsx, opts = {}) {
  const caminhoAbs = path.resolve(caminhoXlsx);
  if (!fs.existsSync(caminhoAbs)) {
    throw new Error(`Arquivo não encontrado: ${caminhoAbs}`);
  }
  const detectado = detectarReferenciaPorNome(caminhoAbs);
  const mes = opts.mes ?? detectado.mes;
  const ano = opts.ano ?? detectado.ano;
  if (!mes || !ano) {
    throw new Error('Mês e ano não detectados no nome do arquivo. Informe --mes e --ano.');
  }

  const XLSX = requireDep('xlsx');
  const workbook = XLSX.readFile(caminhoAbs);
  return extrairWorkbookSinapi(workbook, {
    mes,
    ano,
    origem: opts.origem || `SINAPI Caixa (${path.basename(caminhoAbs)})`,
    validarVolumeMinimo: opts.validarVolumeMinimo,
    validarConsistencia: opts.validarConsistencia,
  });
}

function salvarPacoteSinapi(pacote, caminhoSaida, { gzip = true } = {}) {
  const abs = path.resolve(caminhoSaida);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const json = JSON.stringify(pacote);
  const buffer = gzip ? zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 }) : Buffer.from(json, 'utf8');
  fs.writeFileSync(abs, buffer);
  return { caminho: abs, bytes: buffer.length };
}

module.exports = {
  extrairWorkbookSinapi,
  converterXlsxParaPacoteSinapi,
  salvarPacoteSinapi,
  detectarReferenciaPorNome,
};
