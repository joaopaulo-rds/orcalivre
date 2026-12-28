'use strict';
// importers/lib/goinfraXlsConverter.js — Conversor oficial GOINFRA Obras Civis (.xls/.xlsx) → pacote orcalivre-goinfra v1
// Inclui 5 Travas de Integridade Fail-Closed contra mudanças de layout, mistura de datas-base ou arquivos inconsistentes.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { requireDep } = require('./deps');
const {
  GOINFRA_FORMAT,
  SCHEMA_VERSION,
  validarPacoteGoinfra,
} = require('./schema');

const MESES_PT = {
  janeiro: 1, jan: 1,
  fevereiro: 2, fev: 2,
  marco: 3, mar: 3,
  abril: 4, abr: 4,
  maio: 5, mai: 5,
  junho: 6, jun: 6,
  julho: 7, jul: 7,
  agosto: 8, ago: 8,
  setembro: 9, set: 9,
  outubro: 10, out: 10,
  novembro: 11, nov: 11,
  dezembro: 12, dez: 12,
};

function normTexto(val) {
  return String(val ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function limparStr(val) {
  return String(val ?? '').replace(/\s+/g, ' ').trim();
}

function toNum(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  let s = String(val).trim();
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function lerCodigoCelula(ws, r, c, row, XLSX) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws ? ws[addr] : null;
  if (cell) {
    if (typeof cell.w === 'string' && cell.w.trim() !== '') {
      return cell.w.trim();
    }
    if (cell.v !== null && cell.v !== undefined) {
      return String(cell.v).trim();
    }
  }
  const fallback = row ? row[c] : null;
  return fallback !== null && fallback !== undefined ? String(fallback).trim() : '';
}

function extrairMetadadosTexto(textoCompleto) {
  const upper = textoCompleto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  const ehObrasCivis = upper.includes('OBRAS CIVIS') && !upper.includes('PROJETOS E CONSULTORIA');
  const possuiBdiEmbutido = /VALORES\s+COM\s+BDI/.test(upper);

  let tabelaCodigo = null;
  const matchTab = upper.match(/\b(T\d{3,4})\b/);
  if (matchTab) {
    tabelaCodigo = matchTab[1];
  }

  let desonerado = null;
  if (upper.includes('SEM DESONERACAO')) {
    desonerado = false;
  } else if (upper.includes('COM DESONERACAO')) {
    desonerado = true;
  }

  let mes = null;
  let ano = null;
  const matchData = upper.match(/DATA\s*BASE\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/);
  if (matchData) {
    mes = parseInt(matchData[2], 10);
    ano = parseInt(matchData[3], 10);
  } else {
    const matchMesAno = normTexto(textoCompleto).match(
      /\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\s*\/\s*(\d{2,4})\b/
    );
    if (matchMesAno) {
      mes = MESES_PT[matchMesAno[1]] || null;
      const y = parseInt(matchMesAno[2], 10);
      ano = y < 100 ? 2000 + y : y;
    }
  }

  return { ehObrasCivis, possuiBdiEmbutido, tabelaCodigo, desonerado, mes, ano };
}

function detectarColunasCabecalhoSintetico(row) {
  let colCodigo = -1;
  let colServico = -1;
  let colUnidade = -1;
  let colMaterial = -1;
  let colMaoObra = -1;
  let colTotal = -1;

  for (let c = 0; c < row.length; c++) {
    const txt = normTexto(row[c]);
    if (!txt) continue;
    if (colCodigo === -1 && txt.includes('codigo')) colCodigo = c;
    else if (colServico === -1 && (txt.includes('servico') || txt.includes('descricao'))) colServico = c;
    else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
    else if (colMaterial === -1 && txt.includes('material')) colMaterial = c;
    else if (colMaoObra === -1 && (txt.includes('mao-de-obra') || txt.includes('mao de obra'))) colMaoObra = c;
    else if (colTotal === -1 && (txt === 'total' || txt.includes('preco unitario') || txt.includes('custo total'))) colTotal = c;
  }

  if (colCodigo !== -1 && colServico !== -1 && colUnidade !== -1 && colMaterial !== -1 && colMaoObra !== -1 && colTotal !== -1) {
    return { colCodigo, colServico, colUnidade, colMaterial, colMaoObra, colTotal };
  }
  return null;
}

function detectarColunasCabecalhoMaterial(row) {
  let colCodigo = -1;
  let colDescricao = -1;
  let colUnidade = -1;
  let colCusto = -1;

  for (let c = 0; c < row.length; c++) {
    const txt = normTexto(row[c]);
    if (!txt) continue;
    if (colCodigo === -1 && txt.includes('codigo')) colCodigo = c;
    else if (colDescricao === -1 && (txt.includes('descricao') || txt.includes('material'))) colDescricao = c;
    else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
    else if (colCusto === -1 && (txt.includes('custo unitario') || txt.includes('valor unitario') || txt.includes('preco'))) colCusto = c;
  }

  if (colCodigo !== -1 && colDescricao !== -1 && colUnidade !== -1 && colCusto !== -1) {
    return { colCodigo, colDescricao, colUnidade, colCusto };
  }
  return null;
}

function detectarColunasCabecalhoMaoObra(row) {
  let colCodigo = -1;
  let colDescricao = -1;
  let colEqSalarial = -1;
  let colSalHora = -1;
  let colEncargos = -1;

  for (let c = 0; c < row.length; c++) {
    const txt = normTexto(row[c]);
    if (!txt) continue;
    if (colCodigo === -1 && txt.includes('codigo')) colCodigo = c;
    else if (colDescricao === -1 && (txt.includes('descricao') || txt.includes('funcao') || txt.includes('mao-de-obra') || txt.includes('mao de obra') || txt.includes('categoria'))) colDescricao = c;
    else if (colEqSalarial === -1 && txt.includes('eq') && txt.includes('salar')) colEqSalarial = c;
    else if (colSalHora === -1 && (txt.includes('sal/hora') || txt.includes('salario hora') || txt.includes('custo horario') || txt.includes('valor hora'))) colSalHora = c;
    else if (colEncargos === -1 && txt.includes('encargo')) colEncargos = c;
  }

  if (colCodigo !== -1 && colDescricao !== -1 && colSalHora !== -1) {
    return { colCodigo, colDescricao, colEqSalarial, colSalHora, colEncargos };
  }
  return null;
}

function detectarColunasSecaoAnalitico(row) {
  let colCodigo = -1;
  let secao = null;
  let colDescricao = -1;
  let colEqSalarial = -1;
  let colSalHora = -1;
  let colEncargos = -1;
  let colUnidade = -1;
  let colValorUnit = -1;
  let colConsumo = -1;
  let colValorTotal = -1;

  for (let c = 0; c < row.length; c++) {
    const raw = limparStr(row[c]);
    const txt = normTexto(raw);
    if (!txt) continue;
    if (colCodigo === -1 && txt.includes('codigo')) {
      colCodigo = c;
      continue;
    }
    const mSec = raw.match(/^\(([A-E])\)\s*(.*)$/);
    if (mSec && !secao) {
      secao = mSec[1];
      colDescricao = c;
      continue;
    }
    if (colEqSalarial === -1 && txt.includes('eq') && txt.includes('salar')) colEqSalarial = c;
    else if (colSalHora === -1 && (txt.includes('sal/hora') || txt.includes('salario hora'))) colSalHora = c;
    else if (colEncargos === -1 && txt.includes('encargo')) colEncargos = c;
    else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
    else if (colValorUnit === -1 && (txt.includes('valor unitario') || txt.includes('custo unitario'))) colValorUnit = c;
    else if (colConsumo === -1 && (txt.includes('consumo') || txt.includes('coeficiente'))) colConsumo = c;
    else if (colValorTotal === -1 && (txt.includes('valor total') || txt.includes('custo horario') || txt === 'total')) colValorTotal = c;
  }

  if (!secao || colCodigo === -1 || colDescricao === -1 || colConsumo === -1) {
    return null;
  }

  return {
    secao,
    colCodigo,
    colDescricao,
    colEqSalarial,
    colSalHora,
    colEncargos,
    colUnidade,
    colValorUnit,
    colConsumo,
    colValorTotal,
  };
}

function encontrarPrimeiroNumeroLinha(row, inicio = 1) {
  for (let c = inicio; c < row.length; c++) {
    const n = toNum(row[c]);
    if (n !== null) return n;
  }
  return null;
}

function inspecionarWorkbookGoinfra(wb, nomeArquivo = 'arquivo.xls') {
  const XLSX = requireDep('xlsx');
  const nomeAba = wb && Array.isArray(wb.SheetNames) ? wb.SheetNames[0] : null;
  const ws = nomeAba ? wb.Sheets[nomeAba] : null;
  if (!ws) {
    return {
      arquivo: nomeArquivo,
      valido: false,
      tipo: null,
      tabelaCodigo: null,
      desonerado: null,
      mes: null,
      ano: null,
      erro: 'Planilha vazia ou sem abas legíveis.',
    };
  }

  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const limite = Math.min(rows.length, 25);

  let textoTopo = '';
  let achouSintetico = false;
  let achouAnalitico = false;
  let achouMaterial = false;
  let achouMaoObra = false;

  for (let r = 0; r < limite; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const linhaTxt = row.filter((v) => v !== null && v !== '').map((v) => String(v)).join(' | ');
    if (r < 12 && linhaTxt) {
      textoTopo += `${linhaTxt} `;
    }
    const normLinha = normTexto(linhaTxt);

    if (r < 12 && (normLinha.startsWith('servico:') || normLinha.includes('| servico:') || normLinha.includes('relatorio de composicao do servico'))) {
      achouAnalitico = true;
    }
    if (detectarColunasSecaoAnalitico(row)) {
      achouAnalitico = true;
    }
    if (detectarColunasCabecalhoSintetico(row)) {
      achouSintetico = true;
    }
    if (detectarColunasCabecalhoMaterial(row)) {
      achouMaterial = true;
    }
    if (detectarColunasCabecalhoMaoObra(row) && !normLinha.includes('(b) maos-de-obra')) {
      achouMaoObra = true;
    }
  }

  const meta = extrairMetadadosTexto(textoTopo);
  let tipo = null;
  if (achouAnalitico) tipo = 'analitico';
  else if (achouSintetico) tipo = 'sintetico';
  else if (achouMaterial) tipo = 'material';
  else if (achouMaoObra) tipo = 'mao_obra';

  const erros = [];
  if (!meta.ehObrasCivis) {
    erros.push('Arquivo não pertence à Tabela de Custos de Obras Civis da GOINFRA.');
  }
  if (meta.possuiBdiEmbutido) {
    erros.push('Tabela com BDI embutido não é suportada (envie a tabela de custo direto de Obras Civis).');
  }
  if (!tipo) {
    erros.push('Cabeçalhos GOINFRA não reconhecidos (esperado Sintético, Analítico, Material ou Mão de Obra).');
  }
  if (meta.desonerado === null) {
    erros.push('Não foi possível detectar se a tabela é SEM DESONERAÇÃO ou COM DESONERAÇÃO.');
  }
  if (!meta.mes || !meta.ano || meta.mes < 1 || meta.mes > 12 || meta.ano < 2000 || meta.ano > 2100) {
    erros.push('Não foi possível detectar a Data Base (mês/ano) do arquivo.');
  }

  return {
    arquivo: nomeArquivo,
    valido: erros.length === 0,
    tipo,
    tabelaCodigo: meta.tabelaCodigo,
    desonerado: meta.desonerado,
    mes: meta.mes,
    ano: meta.ano,
    erro: erros.length > 0 ? erros.join(' ') : null,
  };
}

function inspecionarArquivoGoinfra(caminhoArquivo, nomeExibicao = null) {
  const XLSX = requireDep('xlsx');
  const nome = nomeExibicao || path.basename(caminhoArquivo);
  try {
    const wb = XLSX.readFile(caminhoArquivo);
    return inspecionarWorkbookGoinfra(wb, nome);
  } catch (err) {
    return {
      arquivo: nome,
      valido: false,
      tipo: null,
      tabelaCodigo: null,
      desonerado: null,
      mes: null,
      ano: null,
      erro: `Falha ao ler arquivo Excel: ${err.message}`,
    };
  }
}

function parseSintetico(wb, meta, XLSX) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

  let cab = null;
  let linhaCab = -1;
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const d = detectarColunasCabecalhoSintetico(row);
    if (d) {
      cab = d;
      linhaCab = r;
      break;
    }
  }
  if (!cab) {
    throw new Error(
      `Trava 1 (Cabeçalho Sintético) falhou em "${meta.arquivo}": colunas Código Auxiliar, Serviço, Unidade, Material, Mão-de-obra e Total não encontradas.`
    );
  }

  const servicos = new Map();
  let grupoAtual = null;

  for (let r = linhaCab + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const codigo = lerCodigoCelula(ws, r, cab.colCodigo, row, XLSX);
    const descricao = limparStr(row[cab.colServico]);
    const unidade = limparStr(row[cab.colUnidade]);
    const material = toNum(row[cab.colMaterial]);
    const maoObra = toNum(row[cab.colMaoObra]);
    const total = toNum(row[cab.colTotal]);

    if (!codigo || /^SCO\s*-/i.test(codigo)) continue;
    if (normTexto(codigo).includes('codigo auxiliar')) continue;

    // Linha de grupo: código curto (<= 4 dígitos), nome na coluna Serviço, sem unidade nem valores
    if (/^\d{1,4}$/.test(codigo) && descricao && !unidade && material === null && maoObra === null && total === null) {
      grupoAtual = descricao;
      continue;
    }

    // Linha de capítulo resumo ou subgrupo (ex: 020000 S/U 0 0 0)
    if (!unidade || unidade.toUpperCase() === 'S/U') continue;
    if ((material ?? 0) === 0 && (maoObra ?? 0) === 0 && (total ?? 0) === 0) continue;

    servicos.set(codigo, {
      codigo,
      descricao,
      unidade,
      grupo: grupoAtual,
      material: material ?? 0,
      maoObra: maoObra ?? 0,
      total: total ?? 0,
    });
  }

  return servicos;
}

function parseMaterial(wb, meta, XLSX) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

  let cab = null;
  let grupoAtual = null;
  const materiais = new Map();

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const cabDetectado = detectarColunasCabecalhoMaterial(row);
    if (cabDetectado) {
      cab = cabDetectado;
      continue;
    }

    // Linha de grupo (ex: "01 - MATERIAL BÁSICO") pode aparecer ANTES do primeiro cabeçalho
    const c0Raw = limparStr(row[0]);
    const temOutrasCols = row.slice(1).some((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (/^\d{1,3}\s*-\s*.+/.test(c0Raw) && !temOutrasCols) {
      grupoAtual = c0Raw;
      continue;
    }

    if (!cab) continue;

    const c0 = lerCodigoCelula(ws, r, cab.colCodigo, row, XLSX);
    if (!c0 || /^SCO\s*-/i.test(c0)) continue;

    const descricao = limparStr(row[cab.colDescricao]);
    const unidade = limparStr(row[cab.colUnidade]);
    const preco = toNum(row[cab.colCusto]);

    if (!descricao || preco === null || preco < 0) continue;

    materiais.set(c0, {
      codigo: c0,
      descricao,
      unidade,
      tipo: 'MATERIAL',
      grupo: grupoAtual,
      preco,
    });
  }

  if (!cab) {
    throw new Error(
      `Trava 1 (Cabeçalho Material) falhou em "${meta.arquivo}": colunas Código Auxiliar, Descrição do Material, Unidade e Custo Unitário não encontradas.`
    );
  }

  return materiais;
}

function parseMaoObra(wb, meta, XLSX) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

  let cab = null;
  const funcoes = new Map();

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const cabDetectado = detectarColunasCabecalhoMaoObra(row);
    if (cabDetectado) {
      cab = cabDetectado;
      continue;
    }
    if (!cab) continue;

    const codigo = lerCodigoCelula(ws, r, cab.colCodigo, row, XLSX);
    const descricao = limparStr(row[cab.colDescricao]);
    const salHora = toNum(row[cab.colSalHora]);
    if (!codigo || !descricao || salHora === null || salHora < 0) continue;
    if (/^SCO\s*-/i.test(codigo)) continue;

    funcoes.set(codigo, {
      codigo,
      descricao,
      unidade: 'h',
      tipo: 'MAO_DE_OBRA',
      grupo: 'MÃO DE OBRA',
      salarioBase: cab.colEqSalarial !== -1 ? toNum(row[cab.colEqSalarial]) : null,
      encargos: cab.colEncargos !== -1 ? toNum(row[cab.colEncargos]) : null,
      preco: salHora,
    });
  }

  if (!cab) {
    throw new Error(
      `Trava 1 (Cabeçalho Mão de Obra) falhou em "${meta.arquivo}": colunas obrigatórias não encontradas.`
    );
  }

  return funcoes;
}

function parseAnalitico(wb, meta, XLSX) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

  const composicoes = new Map();
  const maoObraEncontrada = new Map();
  const materiaisEncontrados = new Map();

  let achouAlgumCabecalhoSecao = false;
  let compAtual = null;
  let secaoAtual = null;
  let ordemItem = 0;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const col0Raw = limparStr(row[0]);
    if (!col0Raw && !row.some((v) => v !== null && v !== '')) continue;

    // Cabeçalho de serviço: "Serviço: 020135 - DESCRIÇÃO..."
    if (/^Servi[cç]o\s*:/i.test(col0Raw)) {
      const m = col0Raw.match(/^Servi[cç]o\s*:\s*([^\s-]+)\s*-\s*(.*)$/i);
      if (m) {
        let unidade = '';
        for (let c = 1; c < row.length; c++) {
          const celTxt = limparStr(row[c]);
          const mu = celTxt.match(/^Unidade\s*:\s*(.*)$/i);
          if (mu) {
            unidade = mu[1].trim();
            break;
          }
        }
        compAtual = {
          codigo: m[1].trim(),
          descricao: m[2].trim(),
          unidade,
          totaisSecao: { A: 0, B: 0, C: 0, D: 0, E: 0 },
          precoTotal: null,
          itens: [],
        };
        composicoes.set(compAtual.codigo, compAtual);
        secaoAtual = null;
        ordemItem = 0;
        continue;
      }
    }

    if (!compAtual) continue;

    // Detecção dinâmica de seção (A), (B), (C), (D), (E)
    const cabSecao = detectarColunasSecaoAnalitico(row);
    if (cabSecao) {
      achouAlgumCabecalhoSecao = true;
      secaoAtual = cabSecao;
      continue;
    }

    // Rodapé de seção: "(B) Total:" etc.
    const mTotSec = col0Raw.match(/^\(([A-E])\)\s*Total\s*:?/i);
    if (mTotSec) {
      const letra = mTotSec[1].toUpperCase();
      const val = encontrarPrimeiroNumeroLinha(row, 1);
      compAtual.totaisSecao[letra] = val ?? 0;
      secaoAtual = null;
      continue;
    }

    if (/^Custo direto total/i.test(col0Raw)) {
      secaoAtual = null;
      continue;
    }
    if (/^BDI\s*:/i.test(col0Raw)) {
      secaoAtual = null;
      continue;
    }
    if (/^Pre[cç]o unit[aá]rio total/i.test(col0Raw)) {
      compAtual.precoTotal = encontrarPrimeiroNumeroLinha(row, 1) ?? 0;
      secaoAtual = null;
      continue;
    }
    if (/^Tabela de pre[cç]os\s*:/i.test(col0Raw) || /^SCO\s*-/i.test(col0Raw)) {
      secaoAtual = null;
      continue;
    }

    // Linha de item dentro da seção atual
    if (secaoAtual) {
      const itemCodigo = lerCodigoCelula(ws, r, secaoAtual.colCodigo, row, XLSX);
      const itemDescricao = limparStr(row[secaoAtual.colDescricao]);
      const coeficiente = toNum(row[secaoAtual.colConsumo]);
      if (!itemCodigo || !itemDescricao || coeficiente === null || coeficiente < 0) continue;

      if (secaoAtual.secao === 'B') {
        const salarioBase = secaoAtual.colEqSalarial !== -1 ? toNum(row[secaoAtual.colEqSalarial]) : null;
        const salHora = secaoAtual.colSalHora !== -1 ? toNum(row[secaoAtual.colSalHora]) : null;
        const encargos = secaoAtual.colEncargos !== -1 ? toNum(row[secaoAtual.colEncargos]) : null;
        compAtual.itens.push({
          itemTipo: 'MAO_DE_OBRA',
          itemCodigo,
          itemDescricao,
          unidade: 'h',
          coeficiente,
          salarioBase,
          encargos,
          precoUnitario: salHora,
          ordem: ordemItem++,
        });
        if (!maoObraEncontrada.has(itemCodigo) && salHora !== null) {
          maoObraEncontrada.set(itemCodigo, {
            codigo: itemCodigo,
            descricao: itemDescricao,
            unidade: 'h',
            tipo: 'MAO_DE_OBRA',
            grupo: 'MÃO DE OBRA',
            salarioBase,
            encargos,
            preco: salHora,
          });
        }
      } else if (secaoAtual.secao === 'C') {
        const unidade = secaoAtual.colUnidade !== -1 ? limparStr(row[secaoAtual.colUnidade]) : '';
        const valorUnit = secaoAtual.colValorUnit !== -1 ? toNum(row[secaoAtual.colValorUnit]) : null;
        compAtual.itens.push({
          itemTipo: 'MATERIAL',
          itemCodigo,
          itemDescricao,
          unidade,
          coeficiente,
          salarioBase: null,
          encargos: null,
          precoUnitario: valorUnit,
          ordem: ordemItem++,
        });
        if (!materiaisEncontrados.has(itemCodigo) && valorUnit !== null) {
          materiaisEncontrados.set(itemCodigo, {
            codigo: itemCodigo,
            descricao: itemDescricao,
            unidade,
            tipo: 'MATERIAL',
            grupo: null,
            preco: valorUnit,
          });
        }
      } else {
        // Seções futuras (A), (D), (E)
        const unidade = secaoAtual.colUnidade !== -1 ? limparStr(row[secaoAtual.colUnidade]) : '';
        const valorUnit = secaoAtual.colValorUnit !== -1
          ? toNum(row[secaoAtual.colValorUnit])
          : (secaoAtual.colSalHora !== -1 ? toNum(row[secaoAtual.colSalHora]) : null);
        compAtual.itens.push({
          itemTipo: 'MATERIAL',
          itemCodigo,
          itemDescricao,
          unidade,
          coeficiente,
          salarioBase: null,
          encargos: null,
          precoUnitario: valorUnit,
          ordem: ordemItem++,
        });
      }
    }
  }

  if (!achouAlgumCabecalhoSecao || composicoes.size === 0) {
    throw new Error(
      `Trava 1 (Cabeçalho Analítico) falhou em "${meta.arquivo}": seções (B) Mãos-de-obra / (C) Materiais ou serviços não encontrados.`
    );
  }

  return { composicoes, maoObraEncontrada, materiaisEncontrados };
}

function validarProvaRealModalidade(label, sintetico, analitico, tolerancia = 0.05) {
  if (analitico) {
    for (const [cod, comp] of analitico.composicoes) {
      const somaSecoes =
        (comp.totaisSecao.A || 0) +
        (comp.totaisSecao.B || 0) +
        (comp.totaisSecao.C || 0) +
        (comp.totaisSecao.D || 0) +
        (comp.totaisSecao.E || 0);
      const total = comp.precoTotal ?? somaSecoes;
      if (Math.abs(somaSecoes - total) > tolerancia) {
        throw new Error(
          `Trava 4 (Prova Real Analítico — ${label}): serviço ${cod} possui soma das seções R$ ${somaSecoes.toFixed(2)} diferente do Preço unitário total R$ ${total.toFixed(2)}.`
        );
      }
    }
  }

  if (sintetico && analitico) {
    const emSinSemAn = [];
    for (const cod of sintetico.keys()) {
      if (!analitico.composicoes.has(cod)) emSinSemAn.push(cod);
    }
    const emAnSemSin = [];
    for (const cod of analitico.composicoes.keys()) {
      if (!sintetico.has(cod)) emAnSemSin.push(cod);
    }
    if (emSinSemAn.length > 0 || emAnSemSin.length > 0) {
      const partes = [];
      if (emSinSemAn.length > 0) partes.push(`${emSinSemAn.length} serviço(s) no Sintético ausente(s) no Analítico (${emSinSemAn.slice(0, 5).join(', ')})`);
      if (emAnSemSin.length > 0) partes.push(`${emAnSemSin.length} serviço(s) no Analítico ausente(s) no Sintético (${emAnSemSin.slice(0, 5).join(', ')})`);
      throw new Error(`Trava 4 (Prova Real Sintético × Analítico — ${label}): ${partes.join('; ')}.`);
    }

    for (const [cod, sin] of sintetico) {
      const an = analitico.composicoes.get(cod);
      const matAn = an.totaisSecao.C || 0;
      const moAn = an.totaisSecao.B || 0;
      const totAn = an.precoTotal ?? (matAn + moAn);
      if (Math.abs(sin.material - matAn) > tolerancia) {
        throw new Error(
          `Trava 4 (Prova Real — ${label}): serviço ${cod} diverge em Material (Sintético R$ ${sin.material.toFixed(2)} vs Analítico R$ ${matAn.toFixed(2)}).`
        );
      }
      if (Math.abs(sin.maoObra - moAn) > tolerancia) {
        throw new Error(
          `Trava 4 (Prova Real — ${label}): serviço ${cod} diverge em Mão de Obra (Sintético R$ ${sin.maoObra.toFixed(2)} vs Analítico R$ ${moAn.toFixed(2)}).`
        );
      }
      if (Math.abs(sin.total - totAn) > tolerancia) {
        throw new Error(
          `Trava 4 (Prova Real — ${label}): serviço ${cod} diverge no Total (Sintético R$ ${sin.total.toFixed(2)} vs Analítico R$ ${totAn.toFixed(2)}).`
        );
      }
    }
  }
}

/**
 * Converte um lote de arquivos GOINFRA (.xls/.xlsx) para um pacote orcalivre-goinfra v1 validado.
 * @param {Array<string | { caminho: string, nomeOriginal?: string }>} entradas
 * @param {object} opts
 */
function converterArquivosGoinfraParaPacote(entradas, opts = {}) {
  const XLSX = requireDep('xlsx');
  if (!Array.isArray(entradas) || entradas.length === 0) {
    throw new Error('Nenhum arquivo GOINFRA informado para conversão.');
  }

  const skipMin = process.env.GOINFRA_SKIP_MIN_VOLUME === '1';
  const validarVolumeMinimo = opts.validarVolumeMinimo !== undefined ? opts.validarVolumeMinimo : !skipMin;
  const validarConsistencia = opts.validarConsistencia !== undefined ? opts.validarConsistencia : true;
  const minComposicoes = opts.minComposicoes ?? 1000;
  const minInsumos = opts.minInsumos ?? 800;

  const inspecionados = [];
  for (const entrada of entradas) {
    const caminho = typeof entrada === 'string' ? entrada : entrada.caminho;
    const nome = typeof entrada === 'string'
      ? path.basename(entrada)
      : (entrada.nomeOriginal || path.basename(entrada.caminho));

    const wb = XLSX.readFile(caminho);
    const meta = inspecionarWorkbookGoinfra(wb, nome);
    if (!meta.valido) {
      throw new Error(`Trava 1 (Validação de Layout) falhou em "${nome}": ${meta.erro}`);
    }
    inspecionados.push({ wb, meta });
  }

  // Trava 2 — Coerência de data-base entre todos os arquivos do lote
  const refs = new Map();
  for (const item of inspecionados) {
    const chaveRef = `${item.meta.ano}-${String(item.meta.mes).padStart(2, '0')}`;
    if (!refs.has(chaveRef)) refs.set(chaveRef, []);
    refs.get(chaveRef).push(item.meta.arquivo);
  }
  if (refs.size > 1) {
    const detalhes = Array.from(refs.entries())
      .map(([ref, arqs]) => `${ref}: [${arqs.join(', ')}]`)
      .join(' | ');
    throw new Error(
      `Trava 2 (Coerência de Data-Base) falhou: foram enviados arquivos de competências diferentes no mesmo lote (${detalhes}).`
    );
  }

  const { mes, ano } = inspecionados[0].meta;
  const buckets = {
    semDeson: { tabelaCodigo: null, sintetico: null, analitico: null, material: null, maoObra: null },
    comDeson: { tabelaCodigo: null, sintetico: null, analitico: null, material: null, maoObra: null },
  };

  for (const { wb, meta } of inspecionados) {
    const chave = meta.desonerado ? 'comDeson' : 'semDeson';
    const b = buckets[chave];
    if (meta.tabelaCodigo) b.tabelaCodigo = meta.tabelaCodigo;

    if (meta.tipo === 'sintetico') {
      b.sintetico = parseSintetico(wb, meta, XLSX);
    } else if (meta.tipo === 'analitico') {
      b.analitico = parseAnalitico(wb, meta, XLSX);
    } else if (meta.tipo === 'material') {
      b.material = parseMaterial(wb, meta, XLSX);
    } else if (meta.tipo === 'mao_obra') {
      b.maoObra = parseMaoObra(wb, meta, XLSX);
    }
  }

  const temSem = Boolean(buckets.semDeson.sintetico || buckets.semDeson.analitico || buckets.semDeson.material || buckets.semDeson.maoObra);
  const temCom = Boolean(buckets.comDeson.sintetico || buckets.comDeson.analitico || buckets.comDeson.material || buckets.comDeson.maoObra);

  if (!temSem && !temCom) {
    throw new Error('Nenhum dado válido encontrado nos arquivos GOINFRA.');
  }

  // Exige pelo menos Sintético ou Analítico em alguma modalidade
  const temCompsSem = Boolean(buckets.semDeson.sintetico || buckets.semDeson.analitico);
  const temCompsCom = Boolean(buckets.comDeson.sintetico || buckets.comDeson.analitico);
  if (!temCompsSem && !temCompsCom) {
    throw new Error(
      'Envie ao menos o "Custo Referencial de Serviços.xls" (Sintético) ou o "Relatório de Composição do Serviço.xls" (Analítico).'
    );
  }

  // Trava 4 — Prova Real Matemática Sintético × Analítico
  if (temSem) validarProvaRealModalidade('Sem Desoneração', buckets.semDeson.sintetico, buckets.semDeson.analitico);
  if (temCom) validarProvaRealModalidade('Com Desoneração', buckets.comDeson.sintetico, buckets.comDeson.analitico);

  // Consolidar Insumos (Materiais + Mão de Obra)
  const insumosMap = new Map();
  const garantirInsumo = (item, desonerado) => {
    const chave = `${item.tipo}|${item.codigo}`;
    let reg = insumosMap.get(chave);
    if (!reg) {
      reg = {
        codigo: item.codigo,
        descricao: item.descricao,
        unidade: item.unidade || (item.tipo === 'MAO_DE_OBRA' ? 'h' : ''),
        tipo: item.tipo,
        grupo: item.grupo || null,
        salarioBase: item.salarioBase ?? null,
        encargosNaoDeson: null,
        encargosDeson: null,
        precoNaoDesonerado: null,
        precoDesonerado: null,
      };
      insumosMap.set(chave, reg);
    } else {
      if (!reg.grupo && item.grupo) reg.grupo = item.grupo;
      if (!reg.unidade && item.unidade) reg.unidade = item.unidade;
      if (reg.salarioBase === null && item.salarioBase !== null && item.salarioBase !== undefined) {
        reg.salarioBase = item.salarioBase;
      }
    }

    if (desonerado) {
      if (item.preco !== null && item.preco !== undefined) reg.precoDesonerado = item.preco;
      if (item.encargos !== null && item.encargos !== undefined) reg.encargosDeson = item.encargos;
    } else {
      if (item.preco !== null && item.preco !== undefined) reg.precoNaoDesonerado = item.preco;
      if (item.encargos !== null && item.encargos !== undefined) reg.encargosNaoDeson = item.encargos;
    }
  };

  for (const [desonerado, b] of [[false, buckets.semDeson], [true, buckets.comDeson]]) {
    if (b.material) {
      for (const m of b.material.values()) garantirInsumo(m, desonerado);
    }
    if (b.analitico) {
      for (const m of b.analitico.materiaisEncontrados.values()) garantirInsumo(m, desonerado);
      for (const mo of b.analitico.maoObraEncontrada.values()) garantirInsumo(mo, desonerado);
    }
    if (b.maoObra) {
      for (const mo of b.maoObra.values()) garantirInsumo(mo, desonerado);
    }
  }

  // Consolidar Composições + Itens Analíticos
  const composicoesMap = new Map();
  const garantirComp = (cod, dados) => {
    let comp = composicoesMap.get(cod);
    if (!comp) {
      comp = {
        codigo: cod,
        descricao: dados.descricao || '',
        unidade: dados.unidade || '',
        grupo: dados.grupo || null,
        materialNaoDeson: null,
        maoObraNaoDeson: null,
        precoNaoDesonerado: null,
        materialDeson: null,
        maoObraDeson: null,
        precoDesonerado: null,
        itensMap: new Map(),
      };
      composicoesMap.set(cod, comp);
    } else {
      if (!comp.descricao && dados.descricao) comp.descricao = dados.descricao;
      if (!comp.unidade && dados.unidade) comp.unidade = dados.unidade;
      if (!comp.grupo && dados.grupo) comp.grupo = dados.grupo;
    }
    return comp;
  };

  for (const [desonerado, b] of [[false, buckets.semDeson], [true, buckets.comDeson]]) {
    if (b.sintetico) {
      for (const [cod, sin] of b.sintetico) {
        const comp = garantirComp(cod, sin);
        if (desonerado) {
          comp.materialDeson = sin.material;
          comp.maoObraDeson = sin.maoObra;
          comp.precoDesonerado = sin.total;
        } else {
          comp.materialNaoDeson = sin.material;
          comp.maoObraNaoDeson = sin.maoObra;
          comp.precoNaoDesonerado = sin.total;
        }
      }
    }

    if (b.analitico) {
      for (const [cod, an] of b.analitico.composicoes) {
        const comp = garantirComp(cod, an);
        const matTot = (an.totaisSecao.C || 0);
        const moTot = (an.totaisSecao.B || 0);
        const precoTot = an.precoTotal ?? (matTot + moTot + (an.totaisSecao.A || 0) + (an.totaisSecao.D || 0) + (an.totaisSecao.E || 0));
        if (desonerado) {
          if (comp.materialDeson === null) comp.materialDeson = matTot;
          if (comp.maoObraDeson === null) comp.maoObraDeson = moTot;
          if (comp.precoDesonerado === null) comp.precoDesonerado = precoTot;
        } else {
          if (comp.materialNaoDeson === null) comp.materialNaoDeson = matTot;
          if (comp.maoObraNaoDeson === null) comp.maoObraNaoDeson = moTot;
          if (comp.precoNaoDesonerado === null) comp.precoNaoDesonerado = precoTot;
        }

        for (const it of an.itens) {
          const chaveItem = `${it.itemTipo}|${it.itemCodigo}`;
          let itemConsolidado = comp.itensMap.get(chaveItem);
          if (!itemConsolidado) {
            itemConsolidado = {
              itemTipo: it.itemTipo,
              itemCodigo: it.itemCodigo,
              itemDescricao: it.itemDescricao,
              unidade: it.unidade,
              coeficiente: it.coeficiente,
              salarioBase: it.salarioBase ?? null,
              encargosNaoDeson: null,
              encargosDeson: null,
              precoUnitarioNaoDeson: null,
              precoUnitarioDeson: null,
              ordem: it.ordem,
            };
            comp.itensMap.set(chaveItem, itemConsolidado);
          }
          if (desonerado) {
            if (it.precoUnitario !== null && it.precoUnitario !== undefined) itemConsolidado.precoUnitarioDeson = it.precoUnitario;
            if (it.encargos !== null && it.encargos !== undefined) itemConsolidado.encargosDeson = it.encargos;
          } else {
            if (it.precoUnitario !== null && it.precoUnitario !== undefined) itemConsolidado.precoUnitarioNaoDeson = it.precoUnitario;
            if (it.encargos !== null && it.encargos !== undefined) itemConsolidado.encargosNaoDeson = it.encargos;
          }
        }
      }
    }
  }

  const insumos = Array.from(insumosMap.values()).sort((a, b) => a.codigo.localeCompare(b.codigo));
  const composicoes = Array.from(composicoesMap.values())
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map(({ itensMap, ...resto }) => ({
      ...resto,
      itens: Array.from(itensMap.values()).sort((a, b) => a.ordem - b.ordem),
    }));

  // Trava 3 — Volume mínimo obrigatório
  if (validarVolumeMinimo) {
    const errosVol = [];
    if (composicoes.length < minComposicoes) {
      errosVol.push(`composições abaixo do mínimo (${composicoes.length}/${minComposicoes})`);
    }
    if (insumos.length < minInsumos) {
      errosVol.push(`insumos abaixo do mínimo (${insumos.length}/${minInsumos})`);
    }
    if (errosVol.length > 0) {
      throw new Error(`Trava 3 (Volume Mínimo) falhou: ${errosVol.join('; ')}.`);
    }
  }

  // Trava 5 — Consistência Desonerado × Não Desonerado (quando ambas as modalidades foram enviadas)
  if (validarConsistencia && temCompsSem && temCompsCom) {
    let paresComparados = 0;
    let diferencas = 0;

    for (const ins of insumos) {
      if (ins.tipo !== 'MAO_DE_OBRA') continue;
      if (ins.precoNaoDesonerado !== null && ins.precoDesonerado !== null) {
        paresComparados++;
        if (Math.abs(ins.precoNaoDesonerado - ins.precoDesonerado) > 0.009) diferencas++;
      }
    }
    if (paresComparados === 0) {
      for (const comp of composicoes) {
        if (comp.maoObraNaoDeson !== null && comp.maoObraDeson !== null && comp.maoObraNaoDeson > 0 && comp.maoObraDeson > 0) {
          paresComparados++;
          if (Math.abs(comp.maoObraNaoDeson - comp.maoObraDeson) > 0.009) diferencas++;
        }
      }
    }
    if (paresComparados > 0 && diferencas === 0) {
      throw new Error(
        `Trava 5 (Consistência Desonerado × Não Desonerado) falhou: os preços de Mão de Obra vieram 100% idênticos em ${paresComparados} comparações — verifique se o mesmo arquivo não foi enviado duas vezes.`
      );
    }
  }

  const pacoteBruto = {
    format: GOINFRA_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    geradoEm: new Date().toISOString(),
    origem: 'GOINFRA Obras Civis (XLS)',
    referencia: {
      mes,
      ano,
      tabelaSemDeson: buckets.semDeson.tabelaCodigo,
      tabelaComDeson: buckets.comDeson.tabelaCodigo,
      uf: 'GO',
    },
    insumos,
    composicoes,
  };

  const validacao = validarPacoteGoinfra(pacoteBruto);
  if (!validacao.valido) {
    throw new Error(`Pacote GOINFRA gerado é inválido: ${validacao.erros.slice(0, 5).join('; ')}`);
  }

  return validacao.pacoteNormalizado;
}

function salvarPacoteGoinfra(pacote, caminhoSaida, { gzip = true } = {}) {
  const destino = path.resolve(caminhoSaida);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const jsonBuf = Buffer.from(JSON.stringify(pacote), 'utf8');
  const finalBuf = gzip ? zlib.gzipSync(jsonBuf, { level: 9 }) : jsonBuf;
  fs.writeFileSync(destino, finalBuf);
  return { caminho: destino, bytes: finalBuf.length };
}

module.exports = {
  inspecionarWorkbookGoinfra,
  inspecionarArquivoGoinfra,
  converterArquivosGoinfraParaPacote,
  salvarPacoteGoinfra,
};
