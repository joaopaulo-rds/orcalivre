'use strict';
// backend/lib/sinapiValidador.js — 4 Travas de Integridade Fail-Closed para SINAPI (espelho de importers/)

const { UFS } = require('./pacoteSchema');

const CODIGOS_ANCORA_SINAPI = ['370', '1379', '4721', '6111', '4783', '377', '4750'];

function normTexto(val) {
  return String(val ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normCodigoSinapi(cod) {
  return String(cod ?? '').trim().replace(/^0+/, '') || '0';
}

/**
 * Converte o valor bruto da coluna "%AS" (Atribuído São Paulo) para pontos percentuais [0, 100].
 * Planilhas reais da Caixa armazenam frações [0, 1] (ex.: 0.0392 -> 3.92, 0.4207 -> 42.07).
 * Também aceita strings percentuais ("35%", "3,92%") e números em [0, 100].
 * Textos inválidos (ex.: 'C'), vazios ou '-' retornam null.
 */
function parsePctAtribuidoSp(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed === '-') return null;
    if (trimmed.endsWith('%')) {
      const semPct = trimmed.slice(0, -1).trim().replace(',', '.');
      const num = parseFloat(semPct);
      if (!Number.isFinite(num) || num < 0 || num > 100) return null;
      return Math.round(num * 100) / 100;
    }
  }
  const num = parseFloat(String(val).replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return null;
  if (num === 0) return 0;
  if (num <= 1) return Math.round(num * 10000) / 100;
  if (num <= 100) return Math.round(num * 100) / 100;
  return null;
}

function erroLayoutCaixa(nomeAba, detalhe) {
  return new Error(
    `Layout da planilha da Caixa mudou (aba ${nomeAba}: ${detalhe}). Use o botão "Baixar SINAPI mais recente".`
  );
}

function localizarCabecalhoAbaSinapi(rows, tipoAba, nomeAba = tipoAba) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw erroLayoutCaixa(nomeAba, 'aba vazia');
  }
  const limite = Math.min(rows.length, 25);

  if (tipoAba === 'INSUMOS') {
    for (let r = 0; r < limite; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      let colClassificacao = -1;
      let colCodigo = -1;
      let colDescricao = -1;
      let colUnidade = -1;
      let colOrigem = -1;

      for (let c = 0; c < row.length; c++) {
        const txt = normTexto(row[c]);
        if (!txt) continue;
        if (colClassificacao === -1 && (txt.includes('classificacao') || txt.includes('grupo'))) colClassificacao = c;
        else if (colCodigo === -1 && (txt === 'codigo' || txt.startsWith('codigo ') || txt.includes('codigo do insumo'))) colCodigo = c;
        else if (colDescricao === -1 && txt.includes('descricao')) colDescricao = c;
        else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
        else if (colOrigem === -1 && txt.includes('origem')) colOrigem = c;
      }

      if (colCodigo === -1 || colDescricao === -1 || colUnidade === -1) continue;

      const colsUf = {};
      for (const offset of [0, -1, 1]) {
        const rr = r + offset;
        if (rr < 0 || rr >= limite || !Array.isArray(rows[rr])) continue;
        const scanRow = rows[rr];
        for (let c = 0; c < scanRow.length; c++) {
          if (c === colClassificacao || c === colCodigo || c === colDescricao || c === colUnidade || c === colOrigem) {
            continue;
          }
          const cell = String(scanRow[c] ?? '').trim().toUpperCase();
          if (UFS.includes(cell) && colsUf[cell] === undefined) {
            colsUf[cell] = c;
          }
        }
      }

      const ufsFaltantes = UFS.filter((uf) => colsUf[uf] === undefined);
      if (ufsFaltantes.length === 0) {
        return {
          linhaCabecalho: r,
          linhaDadosInicio: r + 1,
          colClassificacao,
          colCodigo,
          colDescricao,
          colUnidade,
          colOrigem,
          colsUf,
        };
      }

      if (Object.keys(colsUf).length > 0) {
        throw erroLayoutCaixa(nomeAba, `UFs ausentes no cabeçalho: ${ufsFaltantes.join(', ')}`);
      }
    }

    throw erroLayoutCaixa(nomeAba, 'não foi possível localizar as colunas Código, Descrição, Unidade e as 27 UFs');
  }

  if (tipoAba === 'COMPOSICOES') {
    for (let r = 0; r < limite; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      let colClassificacao = -1;
      let colCodigo = -1;
      let colDescricao = -1;
      let colUnidade = -1;

      for (let c = 0; c < row.length; c++) {
        const txt = normTexto(row[c]);
        if (!txt) continue;
        if (colClassificacao === -1 && (txt.includes('grupo') || txt.includes('classificacao'))) colClassificacao = c;
        else if (colCodigo === -1 && (txt === 'codigo' || txt.startsWith('codigo ') || txt.includes('codigo da composicao'))) colCodigo = c;
        else if (colDescricao === -1 && txt.includes('descricao')) colDescricao = c;
        else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
      }

      if (colCodigo === -1 || colDescricao === -1 || colUnidade === -1) continue;

      const colsUf = {};
      let offsetSubCabecalho = 0;
      for (const offset of [0, -1, 1]) {
        const rr = r + offset;
        if (rr < 0 || rr >= limite || !Array.isArray(rows[rr])) continue;
        const scanRow = rows[rr];
        let achouAlguma = false;
        for (let c = 0; c < scanRow.length; c++) {
          if (c === colClassificacao || c === colCodigo || c === colDescricao || c === colUnidade) {
            continue;
          }
          const cell = String(scanRow[c] ?? '').trim().toUpperCase();
          if (UFS.includes(cell) && colsUf[cell] === undefined) {
            colsUf[cell] = c;
            achouAlguma = true;
          }
        }
        if (achouAlguma && offset === 1) offsetSubCabecalho = 1;
      }

      const ufsFaltantes = UFS.filter((uf) => colsUf[uf] === undefined);
      if (ufsFaltantes.length === 0) {
        let linhaDadosInicio = r + 1 + offsetSubCabecalho;
        let subHeaderRow = null;
        if (linhaDadosInicio < rows.length && Array.isArray(rows[linhaDadosInicio])) {
          const proxLinhaTxt = rows[linhaDadosInicio].map((x) => normTexto(x)).join(' ');
          if (proxLinhaTxt.includes('custo') || proxLinhaTxt.includes('%as') || proxLinhaTxt.includes('% as')) {
            subHeaderRow = rows[linhaDadosInicio];
            linhaDadosInicio += 1;
          }
        }
        // Layout real da Caixa: UFs estão em r-1 e "Custo (R$) | %AS" está na própria linha r
        if (!subHeaderRow) {
          const linhaAtualTxt = row.map((x) => normTexto(x)).join(' ');
          if (linhaAtualTxt.includes('%as') || linhaAtualTxt.includes('% as') || linhaAtualTxt.includes('atribuido')) {
            subHeaderRow = row;
          }
        }

        const colsPctAs = {};
        if (subHeaderRow) {
          const ufsOrdenadas = [...UFS].sort((a, b) => colsUf[a] - colsUf[b]);
          for (let i = 0; i < ufsOrdenadas.length; i++) {
            const uf = ufsOrdenadas[i];
            const startCol = colsUf[uf];
            const endCol = i + 1 < ufsOrdenadas.length
              ? colsUf[ufsOrdenadas[i + 1]]
              : Math.min(subHeaderRow.length, startCol + 3);
            for (let c = startCol; c < endCol; c++) {
              const cellTxt = normTexto(subHeaderRow[c]);
              if (cellTxt.includes('%as') || cellTxt.includes('% as') || cellTxt.includes('atribuido')) {
                colsPctAs[uf] = c;
                break;
              }
            }
          }
        }

        return {
          linhaCabecalho: r,
          linhaDadosInicio,
          colClassificacao,
          colCodigo,
          colDescricao,
          colUnidade,
          colsUf,
          colsPctAs,
        };
      }

      if (Object.keys(colsUf).length > 0) {
        throw erroLayoutCaixa(nomeAba, `UFs ausentes no cabeçalho: ${ufsFaltantes.join(', ')}`);
      }
    }

    throw erroLayoutCaixa(nomeAba, 'não foi possível localizar as colunas Código, Descrição, Unidade e as 27 UFs');
  }

  if (tipoAba === 'ANALITICO') {
    for (let r = 0; r < limite; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      let colGrupo = -1;
      let colCompCodigo = -1;
      let colItemTipo = -1;
      let colItemCodigo = -1;
      let colDescricao = -1;
      let colUnidade = -1;
      let colCoeficiente = -1;

      for (let c = 0; c < row.length; c++) {
        const txt = normTexto(row[c]);
        if (!txt) continue;
        if (colGrupo === -1 && (txt.includes('grupo') || txt.includes('classificacao'))) colGrupo = c;
        else if (colCompCodigo === -1 && txt.includes('codigo') && txt.includes('composicao')) colCompCodigo = c;
        else if (colItemTipo === -1 && txt.includes('tipo') && txt.includes('item')) colItemTipo = c;
        else if (colItemCodigo === -1 && txt.includes('codigo') && txt.includes('item')) colItemCodigo = c;
        else if (colDescricao === -1 && txt.includes('descricao')) colDescricao = c;
        else if (colUnidade === -1 && (txt === 'unidade' || txt.startsWith('unid'))) colUnidade = c;
        else if (colCoeficiente === -1 && txt.includes('coeficiente')) colCoeficiente = c;
      }

      if (colCompCodigo === -1) {
        for (let c = 0; c < row.length; c++) {
          const txt = normTexto(row[c]);
          if (c !== colItemCodigo && (txt === 'codigo' || txt === 'cod')) {
            colCompCodigo = c;
            break;
          }
        }
      }

      if (colCompCodigo !== -1 && colItemTipo !== -1 && colItemCodigo !== -1 && colCoeficiente !== -1) {
        return {
          linhaCabecalho: r,
          linhaDadosInicio: r + 1,
          colGrupo,
          colCompCodigo,
          colItemTipo,
          colItemCodigo,
          colDescricao,
          colUnidade,
          colCoeficiente,
        };
      }
    }

    throw erroLayoutCaixa(nomeAba, 'não foi possível localizar as colunas de Código da Composição, Tipo Item, Código Item e Coeficiente');
  }

  throw new Error(`Tipo de aba SINAPI desconhecido: "${tipoAba}"`);
}

function validarVolumeMinimoSinapi(
  pacote,
  { minInsumos = 3000, minComposicoes = 5000, minAnalitico = 20000, minAncoras = 2 } = {}
) {
  const erros = [];
  const totalInsumos = Array.isArray(pacote?.insumos) ? pacote.insumos.length : 0;
  const totalComposicoes = Array.isArray(pacote?.composicoes) ? pacote.composicoes.length : 0;
  const totalAnalitico = Array.isArray(pacote?.composicoes)
    ? pacote.composicoes.reduce((acc, c) => acc + (Array.isArray(c.itens) ? c.itens.length : 0), 0)
    : 0;

  if (totalInsumos < minInsumos) {
    erros.push(`Quantidade de insumos abaixo do mínimo: ${totalInsumos} (mínimo ${minInsumos})`);
  }
  if (totalComposicoes < minComposicoes) {
    erros.push(`Quantidade de composições abaixo do mínimo: ${totalComposicoes} (mínimo ${minComposicoes})`);
  }
  if (totalAnalitico < minAnalitico) {
    erros.push(`Quantidade de itens analíticos abaixo do mínimo: ${totalAnalitico} (mínimo ${minAnalitico})`);
  }

  const codigosInsumo = new Set(
    (pacote?.insumos || []).map((i) => normCodigoSinapi(i.codigo))
  );
  const ancorasEncontradas = CODIGOS_ANCORA_SINAPI.filter((a) => codigosInsumo.has(a));
  if (ancorasEncontradas.length < minAncoras) {
    erros.push(
      `Códigos-âncora SINAPI insuficientes: ${ancorasEncontradas.length} encontrados (mínimo ${minAncoras})`
    );
  }

  return { ok: erros.length === 0, erros, stats: { totalInsumos, totalComposicoes, totalAnalitico, ancorasEncontradas } };
}

function validarConsistenciaPrecosSinapi(
  pacote,
  { maxSemPrecoPct = 0.50, maxPreco = 50000000 } = {}
) {
  const erros = [];

  const checarColecao = (itens, rotulo) => {
    if (!Array.isArray(itens) || itens.length === 0) return;

    let semPreco = 0;
    let paresComparados = 0;
    let diferencas = 0;

    for (const item of itens) {
      const nd = item.precos?.naoDesonerado || {};
      const ds = item.precos?.desonerado || {};
      const ufsNd = Object.keys(nd);

      let temPrecoValido = false;
      for (const [uf, preco] of [...Object.entries(nd), ...Object.entries(ds)]) {
        const val = Number(preco);
        if (!Number.isFinite(val) || val < 0 || val > maxPreco) {
          erros.push(`${rotulo} ${item.codigo || item.codigoSinapi} (${uf}): preço fora da faixa [0, ${maxPreco}]: ${preco}`);
          if (erros.length >= 20) return;
        } else if (val > 0) {
          temPrecoValido = true;
        }
      }

      if (!temPrecoValido) semPreco++;

      const ufsComuns = ufsNd.filter((uf) => uf in ds && Number(nd[uf]) > 0 && Number(ds[uf]) > 0);
      for (const uf of ufsComuns) {
        paresComparados++;
        if (Math.abs(Number(nd[uf]) - Number(ds[uf])) > 0.009) {
          diferencas++;
        }
      }
    }

    const fracSemPreco = semPreco / itens.length;
    if (fracSemPreco > maxSemPrecoPct) {
      erros.push(
        `${rotulo}: ${(fracSemPreco * 100).toFixed(1)}% dos registros estão sem preço válido (máximo ${(maxSemPrecoPct * 100).toFixed(0)}%)`
      );
    }

    if (paresComparados > 0 && diferencas === 0) {
      erros.push(
        `${rotulo}: preços Não Desonerado e Desonerado vieram 100% idênticos (${paresComparados} pares) — possível erro de leitura de abas`
      );
    }
  };

  checarColecao(pacote?.insumos, 'Insumos');
  if (erros.length < 20) {
    checarColecao(pacote?.composicoes, 'Composições');
  }

  return { ok: erros.length === 0, erros };
}

function calcularMediana(valores) {
  if (!Array.isArray(valores) || valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return ordenados[meio];
  return (ordenados[meio - 1] + ordenados[meio]) / 2;
}

function calcularSaltoMedianoPrecos(paresPrecos) {
  const variacoes = [];
  for (const par of paresPrecos) {
    const ant = Number(par.anterior);
    const novo = Number(par.novo);
    if (!Number.isFinite(ant) || ant <= 0 || !Number.isFinite(novo) || novo <= 0) continue;
    variacoes.push(Math.abs(novo - ant) / ant);
  }
  return {
    amostra: variacoes.length,
    medianaAbs: calcularMediana(variacoes),
  };
}

/**
 * Trava 4 — Compara preços do novo pacote SINAPI com a versão ativa no banco.
 * Bloqueia antes de gravar/ativar caso a variação mediana absoluta ultrapasse ±30%.
 */
async function validarSaltoAnomaloSinapiBanco(prisma, pacote, { maxMediana = 0.30, minAmostra = 1 } = {}) {
  const { mes, ano } = pacote.referencia;
  const versaoAtiva = await prisma.sinapiAtualizacao.findFirst({
    where: { estado: 'NACIONAL', ativa: true, status: 'SUCESSO' },
  });

  if (!versaoAtiva) {
    return { ok: true, amostra: 0, medianaAbs: 0 };
  }
  if (versaoAtiva.mesReferencia === mes && versaoAtiva.anoReferencia === ano) {
    // Reimportação da mesma competência — não bloqueia como salto mensal
    return { ok: true, amostra: 0, medianaAbs: 0 };
  }

  const ufRef = 'SP';
  const codigosAmostra = pacote.insumos.slice(0, 500).map((i) => i.codigo);
  const mapaNovo = new Map();
  for (const ins of pacote.insumos) {
    const p = ins.precos?.naoDesonerado?.[ufRef];
    if (Number.isFinite(Number(p)) && Number(p) > 0) {
      mapaNovo.set(ins.codigo, Number(p));
    }
  }

  const precosAtuais = await prisma.insumoPreco.findMany({
    where: {
      uf: ufRef,
      desonerado: false,
      insumo: { codigo: { in: codigosAmostra } },
    },
    select: {
      precoUnitario: true,
      insumo: { select: { codigo: true } },
    },
  });

  const pares = [];
  for (const reg of precosAtuais) {
    const novo = mapaNovo.get(reg.insumo.codigo);
    const anterior = reg.precoUnitario != null ? Number(reg.precoUnitario) : NaN;
    if (Number.isFinite(novo) && Number.isFinite(anterior) && anterior > 0) {
      pares.push({ codigo: reg.insumo.codigo, anterior, novo });
    }
  }

  const { amostra, medianaAbs } = calcularSaltoMedianoPrecos(pares);
  if (amostra >= minAmostra && medianaAbs > maxMediana) {
    return {
      ok: false,
      amostra,
      medianaAbs,
      erro: `Salto anômalo detectado no SINAPI (${String(mes).padStart(2, '0')}/${ano} vs. ${String(versaoAtiva.mesReferencia).padStart(2, '0')}/${versaoAtiva.anoReferencia}): variação mediana de ${(medianaAbs * 100).toFixed(1)}% em ${amostra} insumos (limite ±${(maxMediana * 100).toFixed(0)}%). Importação bloqueada para proteger a base.`,
    };
  }

  return { ok: true, amostra, medianaAbs };
}

module.exports = {
  CODIGOS_ANCORA_SINAPI,
  normTexto,
  parsePctAtribuidoSp,
  localizarCabecalhoAbaSinapi,
  validarVolumeMinimoSinapi,
  validarConsistenciaPrecosSinapi,
  calcularMediana,
  calcularSaltoMedianoPrecos,
  validarSaltoAnomaloSinapiBanco,
};
