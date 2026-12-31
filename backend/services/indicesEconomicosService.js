'use strict';
// services/indicesEconomicosService.js — Coletor oficial BCB SGS, motor matemático e consultas (INCC-M, INCC-DI, IPCA, IGP-M)
const prisma = require('../lib/prisma');
const {
  NOMES_UFS,
  UFS_HISTORICO,
  toNum,
  round2,
  round4,
  round6,
  utcAnoMes,
  fmtPeriodo,
  chaveMesAbsoluto,
  calcularCagr,
  enriquecerSerieMensal,
} = require('../lib/cubHistoricoCalc');
const { criarErro } = require('./domainError');

// ─── Catálogo Oficial Verificado (BCB SGS) ───────────────────
// ATENÇÃO: NUNCA inverter 7456 (INCC-M) e 192 (INCC-DI)!
const INDICES_CONFIG = {
  'INCC-M': {
    sigla: 'INCC-M',
    nome: 'INCC-M (FGV)',
    descricao: 'Índice Nacional de Custo da Construção — Mercado (dia 21 a 20)',
    serieCodigo: 7456,
    fonte: 'BCB/FGV',
  },
  'INCC-DI': {
    sigla: 'INCC-DI',
    nome: 'INCC-DI (FGV)',
    descricao: 'Índice Nacional de Custo da Construção — Disponibilidade Interna (mês civil)',
    serieCodigo: 192,
    fonte: 'BCB/FGV',
  },
  IPCA: {
    sigla: 'IPCA',
    nome: 'IPCA (IBGE)',
    descricao: 'Índice Nacional de Preços ao Consumidor Amplo (inflação oficial)',
    serieCodigo: 433,
    fonte: 'BCB/IBGE',
  },
  'IGP-M': {
    sigla: 'IGP-M',
    nome: 'IGP-M (FGV)',
    descricao: 'Índice Geral de Preços — Mercado (contratos e reajustes)',
    serieCodigo: 189,
    fonte: 'BCB/FGV',
  },
};

const ORDEM_INDICES = ['INCC-M', 'INCC-DI', 'IPCA', 'IGP-M'];
const ANO_INICIO_PADRAO = 2008;
const MESES_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const BACKOFF_PADRAO_MS = [400, 1000];
const REGRA_VARIACAO_MIN = -50;
const REGRA_VARIACAO_MAX = 100;

let sincronizacaoEmAndamento = false;

// ─── Helpers internos ────────────────────────────────────────

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatarDataBr(ano, mes, dia) {
  return `${pad2(dia)}/${pad2(mes)}/${ano}`;
}

function parseAno(val, fallback) {
  const n = parseInt(val, 10);
  if (Number.isInteger(n) && n >= 1990 && n <= 2100) return n;
  return fallback;
}

function parseMes(val, fallback) {
  const n = parseInt(val, 10);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return fallback;
}

function parseBool(val, fallback = false) {
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return fallback;
}

function normalizarSigla(raw) {
  if (typeof raw !== 'string') return null;
  const limpo = raw.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(INDICES_CONFIG, limpo) ? limpo : null;
}

function resolverListaSiglas(raw) {
  if (!raw) return [...ORDEM_INDICES];
  const arr = Array.isArray(raw) ? raw : String(raw).split(',');
  const vistos = new Set();
  const saida = [];
  for (const item of arr) {
    const s = normalizarSigla(item);
    if (!s || vistos.has(s)) continue;
    vistos.add(s);
    saida.push(s);
  }
  return saida;
}

function formatarMoedaBr(valor) {
  return Number(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatarPctBr(valor, casas = 2) {
  return Number(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

function calcularMediana(valores) {
  if (!Array.isArray(valores) || valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return round2(ordenados[meio]);
  return round2((ordenados[meio - 1] + ordenados[meio]) / 2);
}

function sleepPadrao(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseNumeroBcb(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const limpo = raw.trim();
  if (!limpo) return NaN;
  let normalizado = limpo;
  if (limpo.includes(',') && limpo.includes('.')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (limpo.includes(',')) {
    normalizado = limpo.replace(',', '.');
  }
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalizado)) return NaN;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : NaN;
}

function normalizarRegistroDb(row) {
  const { ano, mes } = utcAnoMes(row.mesReferencia);
  return {
    id: row.id,
    sigla: row.sigla,
    serieCodigo: row.serieCodigo,
    ano,
    mes,
    periodo: fmtPeriodo(ano, mes),
    mesReferencia: row.mesReferencia,
    variacaoMensal: toNum(row.variacaoMensal),
    numeroIndice: toNum(row.numeroIndice),
    variacaoYtd: toNum(row.variacaoYtd),
    variacao12m: row.variacao12m === null || row.variacao12m === undefined ? null : toNum(row.variacao12m),
    fonte: row.fonte,
    updatedAt: row.updatedAt,
  };
}

function erroPareceOffline(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  return (
    err?.name === 'AbortError' ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(code)
  );
}

// ─── Funções puras (exportadas para testes unitários) ───────

/**
 * Divide [anoInicio, anoFim] em janelas de até 10 anos calendário para respeitar
 * os limites da API BCB SGS.
 */
function gerarJanelasConsultaBcb(anoInicio = ANO_INICIO_PADRAO, dataReferenciaFim = new Date()) {
  const ref = dataReferenciaFim instanceof Date ? dataReferenciaFim : new Date(dataReferenciaFim);
  const anoFim = ref.getUTCFullYear();
  const mesFim = ref.getUTCMonth() + 1;
  const diaFim = ref.getUTCDate();
  const aIni = parseAno(anoInicio, ANO_INICIO_PADRAO);

  if (aIni > anoFim) {
    return [];
  }

  const janelas = [];
  for (let inicio = aIni; inicio <= anoFim; inicio += 10) {
    const fim = Math.min(inicio + 9, anoFim);
    const dataInicial = formatarDataBr(inicio, 1, 1);
    const dataFinal = fim === anoFim
      ? formatarDataBr(anoFim, mesFim, diaFim)
      : formatarDataBr(fim, 12, 31);

    janelas.push({
      dataInicial,
      dataFinal,
      anoInicio: inicio,
      anoFim: fim,
    });
  }
  return janelas;
}

function montarUrlBcbSgs(serieCodigo, dataInicial, dataFinal) {
  const codigo = Number(serieCodigo);
  if (!Number.isInteger(codigo) || codigo <= 0) {
    throw criarErro(400, `Código de série BCB inválido: ${serieCodigo}`);
  }
  return (
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados` +
    `?formato=json&dataInicial=${encodeURIComponent(dataInicial)}&dataFinal=${encodeURIComponent(dataFinal)}`
  );
}

/**
 * Valida a estrutura e integridade numérica do JSON retornado pelo BCB SGS.
 * Deduplica por (ano, mes) mantendo a última ocorrência e ordena cronologicamente.
 */
function parsearEValidarPayloadBcb(payload) {
  if (!Array.isArray(payload)) {
    throw criarErro(502, 'Resposta inválida da API do Banco Central (esperado array JSON).');
  }

  const porMes = new Map();

  for (let i = 0; i < payload.length; i++) {
    const item = payload[i];
    if (!item || typeof item !== 'object') {
      throw criarErro(502, `Registro inválido no payload do Banco Central (posição ${i}).`);
    }

    const dataRaw = typeof item.data === 'string' ? item.data.trim() : '';
    const match = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) {
      throw criarErro(502, `Data inválida no payload do Banco Central: "${dataRaw}".`);
    }

    const dia = parseInt(match[1], 10);
    const mes = parseInt(match[2], 10);
    const ano = parseInt(match[3], 10);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12 || ano < 1990 || ano > 2100) {
      throw criarErro(502, `Competência fora da faixa no payload do Banco Central: "${dataRaw}".`);
    }

    const variacaoMensal = parseNumeroBcb(item.valor);
    if (!Number.isFinite(variacaoMensal)) {
      throw criarErro(502, `Valor numérico inválido no payload do Banco Central em ${dataRaw}: "${item.valor}".`);
    }
    if (variacaoMensal < REGRA_VARIACAO_MIN || variacaoMensal > REGRA_VARIACAO_MAX) {
      throw criarErro(
        502,
        `Variação mensal fora da faixa sanitária (${REGRA_VARIACAO_MIN}% a ${REGRA_VARIACAO_MAX}%) em ${dataRaw}: ${variacaoMensal}%.`
      );
    }

    const chave = `${ano}-${pad2(mes)}`;
    porMes.set(chave, {
      ano,
      mes,
      mesReferencia: new Date(Date.UTC(ano, mes - 1, 1)),
      variacaoMensal,
    });
  }

  return [...porMes.values()].sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
}

/**
 * Encadeia a série mensal em:
 *   - numeroIndice (Base 100 contínua)
 *   - variacaoYtd (acumulado no ano calendário, resetado em janeiro)
 *   - variacao12m (acumulado móvel de 12 meses consecutivos; null se houver lacuna ou < 12 meses)
 */
function calcularSerieEncadeada(pontosOrdenados) {
  if (!Array.isArray(pontosOrdenados) || pontosOrdenados.length === 0) return [];

  const ordenados = [...pontosOrdenados].sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
  const mapaMensal = new Map();
  for (const p of ordenados) {
    mapaMensal.set(chaveMesAbsoluto(p.ano, p.mes), toNum(p.variacaoMensal));
  }

  let indice = 100;
  let anoAtual = null;
  let fatorAno = 1;

  return ordenados.map((p) => {
    const v = toNum(p.variacaoMensal);
    const fatorMes = 1 + v / 100;
    indice *= fatorMes;

    if (p.ano !== anoAtual) {
      anoAtual = p.ano;
      fatorAno = 1;
    }
    fatorAno *= fatorMes;

    const abs = chaveMesAbsoluto(p.ano, p.mes);
    let completo12m = true;
    let fator12m = 1;
    for (let k = 0; k < 12; k++) {
      const vm = mapaMensal.get(abs - k);
      if (vm === undefined) {
        completo12m = false;
        break;
      }
      fator12m *= (1 + vm / 100);
    }

    const mesReferencia = p.mesReferencia instanceof Date
      ? p.mesReferencia
      : new Date(Date.UTC(p.ano, p.mes - 1, 1));

    return {
      ano: p.ano,
      mes: p.mes,
      mesReferencia,
      variacaoMensal: round4(v),
      numeroIndice: round6(indice),
      variacaoYtd: round4((fatorAno - 1) * 100),
      variacao12m: completo12m ? round4((fator12m - 1) * 100) : null,
    };
  });
}

/**
 * Determina aceleração/tendência comparando os 2 últimos meses disponíveis.
 */
function calcularTendencia(registrosOrdenados) {
  if (!Array.isArray(registrosOrdenados) || registrosOrdenados.length < 2) {
    return {
      tendencia: 'estavel',
      deltaMensalPp: null,
      delta12mPp: null,
    };
  }

  const anterior = registrosOrdenados[registrosOrdenados.length - 2];
  const ultimo = registrosOrdenados[registrosOrdenados.length - 1];

  const deltaMensalPp = round2(toNum(ultimo.variacaoMensal) - toNum(anterior.variacaoMensal));
  const tem12m =
    ultimo.variacao12m !== null &&
    ultimo.variacao12m !== undefined &&
    anterior.variacao12m !== null &&
    anterior.variacao12m !== undefined;

  const delta12mPp = tem12m
    ? round2(toNum(ultimo.variacao12m) - toNum(anterior.variacao12m))
    : null;

  const ref = delta12mPp !== null ? delta12mPp : deltaMensalPp;
  let tendencia = 'estavel';
  if (ref >= 0.05) tendencia = 'subindo';
  else if (ref <= -0.05) tendencia = 'desacelerando';

  return {
    tendencia,
    deltaMensalPp,
    delta12mPp,
  };
}

/**
 * Monta Matriz Mês × Ano, Sazonalidade mensal (média/mediana/mín/máx) e estatísticas consolidadas.
 */
function calcularMatrizESazonalidade(registrosOrdenados, { anoInicio, anoFim } = {}) {
  const todos = [...(registrosOrdenados || [])].sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
  const aIni = anoInicio !== undefined && anoInicio !== null ? parseAno(anoInicio, 1990) : 1990;
  const aFim = anoFim !== undefined && anoFim !== null ? parseAno(anoFim, 2100) : 2100;

  const filtrados = todos.filter((r) => r.ano >= aIni && r.ano <= aFim);
  if (filtrados.length === 0) {
    return {
      matrizMesAno: [],
      sazonalidade: MESES_LABELS.map((mesLabel, i) => ({
        mes: i + 1,
        mesLabel,
        mediaMensalPct: null,
        medianaMensalPct: null,
        minMensalPct: null,
        maxMensalPct: null,
        qtdAnos: 0,
      })),
      estatisticas: {
        mediaMensalPct: null,
        mediaAnualPct: null,
        acumuladoPeriodoPct: null,
        recordeAltaMensal: null,
        recordeBaixaMensal: null,
        recordeAltaAnual: null,
        recordeBaixaAnual: null,
        mesMaisInflacionario: null,
        mesMenosInflacionario: null,
      },
    };
  }

  const porAno = new Map();
  const porMes = Array.from({ length: 12 }, () => []);

  let recordeAltaMensal = null;
  let recordeBaixaMensal = null;
  let somaMensal = 0;

  for (const r of filtrados) {
    const v = toNum(r.variacaoMensal);
    const idx = toNum(r.numeroIndice);
    somaMensal += v;

    if (!porAno.has(r.ano)) porAno.set(r.ano, []);
    porAno.get(r.ano).push(r);

    if (r.mes >= 1 && r.mes <= 12) {
      porMes[r.mes - 1].push(v);
    }

    if (!recordeAltaMensal || v > recordeAltaMensal.variacaoPct) {
      recordeAltaMensal = { ano: r.ano, mes: r.mes, periodo: fmtPeriodo(r.ano, r.mes), variacaoPct: round2(v) };
    }
    if (!recordeBaixaMensal || v < recordeBaixaMensal.variacaoPct) {
      recordeBaixaMensal = { ano: r.ano, mes: r.mes, periodo: fmtPeriodo(r.ano, r.mes), variacaoPct: round2(v) };
    }
  }

  const anos = [...porAno.keys()].sort((a, b) => a - b);
  const matrizMesAno = [];
  let recordeAltaAnual = null;
  let recordeBaixaAnual = null;
  const acumuladosAnosCompletos = [];

  for (const ano of anos) {
    const lista = porAno.get(ano).sort((a, b) => a.mes - b.mes);
    const mesesObj = {};
    for (let m = 1; m <= 12; m++) mesesObj[m] = null;

    let fatorAno = 1;
    for (const r of lista) {
      const v = toNum(r.variacaoMensal);
      fatorAno *= (1 + v / 100);
      mesesObj[r.mes] = {
        variacaoMensal: round2(v),
        numeroIndice: round4(toNum(r.numeroIndice)),
      };
    }

    const acumuladoAnoPct = round2((fatorAno - 1) * 100);
    const parcial = lista.length < 12;

    if (!parcial) {
      acumuladosAnosCompletos.push(acumuladoAnoPct);
    }

    if (!recordeAltaAnual || acumuladoAnoPct > recordeAltaAnual.variacaoPct) {
      recordeAltaAnual = { ano, variacaoPct: acumuladoAnoPct, parcial };
    }
    if (!recordeBaixaAnual || acumuladoAnoPct < recordeBaixaAnual.variacaoPct) {
      recordeBaixaAnual = { ano, variacaoPct: acumuladoAnoPct, parcial };
    }

    matrizMesAno.push({
      ano,
      meses: mesesObj,
      acumuladoAnoPct,
      parcial,
      qtdMeses: lista.length,
    });
  }

  const sazonalidade = MESES_LABELS.map((mesLabel, i) => {
    const vals = porMes[i];
    if (vals.length === 0) {
      return {
        mes: i + 1,
        mesLabel,
        mediaMensalPct: null,
        medianaMensalPct: null,
        minMensalPct: null,
        maxMensalPct: null,
        qtdAnos: 0,
      };
    }
    const media = vals.reduce((acc, x) => acc + x, 0) / vals.length;
    return {
      mes: i + 1,
      mesLabel,
      mediaMensalPct: round2(media),
      medianaMensalPct: calcularMediana(vals),
      minMensalPct: round2(Math.min(...vals)),
      maxMensalPct: round2(Math.max(...vals)),
      qtdAnos: vals.length,
    };
  });

  const sazonValidos = sazonalidade.filter((s) => s.mediaMensalPct !== null);
  let mesMaisInflacionario = null;
  let mesMenosInflacionario = null;
  for (const s of sazonValidos) {
    if (!mesMaisInflacionario || s.mediaMensalPct > mesMaisInflacionario.mediaMensalPct) {
      mesMaisInflacionario = { mes: s.mes, mesLabel: s.mesLabel, mediaMensalPct: s.mediaMensalPct };
    }
    if (!mesMenosInflacionario || s.mediaMensalPct < mesMenosInflacionario.mediaMensalPct) {
      mesMenosInflacionario = { mes: s.mes, mesLabel: s.mesLabel, mediaMensalPct: s.mediaMensalPct };
    }
  }

  // Acumulado composto exato do período filtrado
  let fatorPeriodo = 1;
  for (const r of filtrados) {
    fatorPeriodo *= (1 + toNum(r.variacaoMensal) / 100);
  }
  const acumuladoPeriodoPct = round2((fatorPeriodo - 1) * 100);
  const mediaMensalPct = round2(somaMensal / filtrados.length);
  const mediaAnualPct = acumuladosAnosCompletos.length > 0
    ? round2(acumuladosAnosCompletos.reduce((a, b) => a + b, 0) / acumuladosAnosCompletos.length)
    : round2((Math.pow(1 + mediaMensalPct / 100, 12) - 1) * 100);

  return {
    matrizMesAno,
    sazonalidade,
    estatisticas: {
      mediaMensalPct,
      mediaAnualPct,
      acumuladoPeriodoPct,
      recordeAltaMensal,
      recordeBaixaMensal,
      recordeAltaAnual,
      recordeBaixaAnual,
      mesMaisInflacionario,
      mesMenosInflacionario,
    },
  };
}

/**
 * Calcula o reajuste monetário comparando os índices lado a lado e gera
 * memória de cálculo em texto pronta para copiar.
 */
function calcularReajustePorIndices({
  valorOriginal,
  pontosPorSigla = {},
  mesInicio,
  anoInicio,
  mesFim,
  anoFim,
  siglas = ORDEM_INDICES,
  orcamento = null,
}) {
  const vo = round2(Number(valorOriginal));
  const periodoInicio = fmtPeriodo(anoInicio, mesInicio);
  const periodoFim = fmtPeriodo(anoFim, mesFim);
  const mesesDecorridos = chaveMesAbsoluto(anoFim, mesFim) - chaveMesAbsoluto(anoInicio, mesInicio);
  const listaSiglas = resolverListaSiglas(siglas);
  const resultados = [];

  for (const sigla of listaSiglas) {
    const cfg = INDICES_CONFIG[sigla];
    const par = pontosPorSigla[sigla] || {};
    const pIni = par.inicio || null;
    const pFim = par.fim || null;

    if (!pIni || !pFim || toNum(pIni.numeroIndice) <= 0 || toNum(pFim.numeroIndice) <= 0) {
      resultados.push({
        sigla: cfg.sigla,
        nome: cfg.nome,
        serieCodigo: cfg.serieCodigo,
        fonte: cfg.fonte,
        disponivel: false,
        motivo: `Dados indisponíveis para ${cfg.sigla} no período ${periodoInicio} a ${periodoFim}.`,
      });
      continue;
    }

    const idxIni = toNum(pIni.numeroIndice);
    const idxFim = toNum(pFim.numeroIndice);
    const fatorRaw = idxFim / idxIni;
    const valorCorrigido = round2(vo * fatorRaw);
    const diferencaReais = round2(valorCorrigido - vo);
    const variacaoPct = round2((fatorRaw - 1) * 100);
    const fator = round6(fatorRaw);
    const cagrAnualPct = mesesDecorridos >= 12 ? calcularCagr(idxIni, idxFim, mesesDecorridos) : null;

    resultados.push({
      sigla: cfg.sigla,
      nome: cfg.nome,
      serieCodigo: cfg.serieCodigo,
      fonte: cfg.fonte,
      disponivel: true,
      valorOriginal: vo,
      valorCorrigido,
      diferencaReais,
      variacaoPct,
      fator,
      cagrAnualPct,
      indiceInicio: round6(idxIni),
      indiceFim: round6(idxFim),
      periodoInicio,
      periodoFim,
      mesesDecorridos,
      formula: `R$ ${formatarMoedaBr(vo)} × (${idxFim.toFixed(6).replace('.', ',')} ÷ ${idxIni.toFixed(6).replace('.', ',')}) = R$ ${formatarMoedaBr(valorCorrigido)}`,
    });
  }

  const linhas = [
    'MEMÓRIA DE CÁLCULO — REAJUSTE POR ÍNDICES ECONÔMICOS',
    `Período: ${pad2(mesInicio)}/${anoInicio} a ${pad2(mesFim)}/${anoFim} (${mesesDecorridos} ${mesesDecorridos === 1 ? 'mês' : 'meses'})`,
    `Valor Original: R$ ${formatarMoedaBr(vo)}`,
  ];

  if (orcamento) {
    const refOrc = orcamento.numeroOrcamento ? `${orcamento.numeroOrcamento} — ${orcamento.nome}` : orcamento.nome;
    linhas.push(`Orçamento: ${refOrc}`);
    if (orcamento.cliente?.nome) {
      linhas.push(`Cliente: ${orcamento.cliente.nome}`);
    }
  }

  linhas.push('');
  for (const r of resultados) {
    if (!r.disponivel) {
      linhas.push(`- ${r.sigla}: ${r.motivo}`);
      continue;
    }
    const sinal = r.diferencaReais >= 0 ? '+' : '';
    const sinalPct = r.variacaoPct >= 0 ? '+' : '';
    linhas.push(
      `- ${r.sigla} (${r.fonte}, SGS ${r.serieCodigo}): R$ ${formatarMoedaBr(r.valorCorrigido)} ` +
      `(${sinalPct}${formatarPctBr(r.variacaoPct)}% | ${sinal}R$ ${formatarMoedaBr(r.diferencaReais)} | fator ${r.fator.toFixed(6).replace('.', ',')})`
    );
    linhas.push(`  Cálculo: ${r.formula}`);
  }

  return {
    valorOriginal: vo,
    periodoInicio,
    periodoFim,
    mesInicio,
    anoInicio,
    mesFim,
    anoFim,
    mesesDecorridos,
    orcamento: orcamento
      ? {
          id: orcamento.id,
          nome: orcamento.nome,
          numeroOrcamento: orcamento.numeroOrcamento || null,
          clienteNome: orcamento.cliente?.nome || null,
        }
      : null,
    resultados,
    memoriaCalculo: linhas.join('\n'),
  };
}

// ─── Coletor BCB SGS com resiliência ─────────────────────────

async function consultarJanelaBcb(
  url,
  {
    fetchImpl = global.fetch,
    timeoutMs = 15000,
    maxTentativas = 3,
    sleepImpl = sleepPadrao,
  } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw criarErro(503, 'Cliente HTTP indisponível para consultar a API do Banco Central.');
  }

  let ultimoErro = null;

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'OrcaLivre-App',
        },
        signal: controller.signal,
      });

      if (response.status === 404) {
        const text = await response.text().catch(() => '');
        const lower = text.toLowerCase();
        if (lower.includes('não encontrados') || lower.includes('nao encontrados') || lower.includes('value') === false && text.trim() === '') {
          return [];
        }
        try {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed) && parsed.length === 0) return [];
          if (parsed && typeof parsed === 'object' && /n[ãa]o encontrados/i.test(String(parsed.error?.message || parsed.detail || parsed.message || ''))) {
            return [];
          }
        } catch {
          // segue para erro
        }
        throw criarErro(502, `API do Banco Central retornou HTTP 404 para a série solicitada.`);
      }

      if (response.status === 429 || response.status >= 500) {
        ultimoErro = criarErro(503, `API do Banco Central temporariamente indisponível (HTTP ${response.status}).`);
        if (tentativa < maxTentativas) {
          const espera = BACKOFF_PADRAO_MS[Math.min(tentativa - 1, BACKOFF_PADRAO_MS.length - 1)];
          await sleepImpl(espera);
          continue;
        }
        throw ultimoErro;
      }

      if (!response.ok) {
        throw criarErro(502, `Erro ao consultar API do Banco Central (HTTP ${response.status}).`);
      }

      return await response.json();
    } catch (err) {
      ultimoErro = err;
      const retentavel = err?.status === 503 || erroPareceOffline(err);
      if (retentavel && tentativa < maxTentativas) {
        const espera = BACKOFF_PADRAO_MS[Math.min(tentativa - 1, BACKOFF_PADRAO_MS.length - 1)];
        await sleepImpl(espera);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw ultimoErro || criarErro(503, 'Falha ao consultar API do Banco Central.');
}

async function sincronizarIndicesBcb({
  siglas,
  anoInicio = ANO_INICIO_PADRAO,
  fetchImpl = global.fetch,
  sleepImpl = sleepPadrao,
  delayEntreChamadasMs = 150,
  timeoutMs = 15000,
  dataReferenciaFim = new Date(),
} = {}) {
  if (sincronizacaoEmAndamento) {
    throw criarErro(409, 'Já existe uma sincronização de índices em andamento. Aguarde alguns instantes.');
  }

  const listaSiglas = resolverListaSiglas(siglas);
  if (listaSiglas.length === 0) {
    throw criarErro(400, 'Nenhum índice econômico válido informado. Use INCC-M, INCC-DI, IPCA ou IGP-M.');
  }

  const janelas = gerarJanelasConsultaBcb(anoInicio, dataReferenciaFim);
  if (janelas.length === 0) {
    throw criarErro(400, `Ano inicial inválido para sincronização: ${anoInicio}.`);
  }

  sincronizacaoEmAndamento = true;
  const resultados = [];
  const erros = [];
  let totalRegistrosSalvos = 0;

  try {
    let primeiraRequisicao = true;

    for (const sigla of listaSiglas) {
      const cfg = INDICES_CONFIG[sigla];
      try {
        const brutoConsolidado = [];

        for (const janela of janelas) {
          if (!primeiraRequisicao && delayEntreChamadasMs > 0) {
            await sleepImpl(delayEntreChamadasMs);
          }
          primeiraRequisicao = false;

          const url = montarUrlBcbSgs(cfg.serieCodigo, janela.dataInicial, janela.dataFinal);
          const payload = await consultarJanelaBcb(url, { fetchImpl, timeoutMs, sleepImpl });
          const validadosJanela = parsearEValidarPayloadBcb(payload);
          brutoConsolidado.push(...validadosJanela);
        }

        // Deduplica entre janelas e ordena
        const porMes = new Map();
        for (const p of brutoConsolidado) {
          porMes.set(`${p.ano}-${pad2(p.mes)}`, p);
        }
        const pontosUnicos = [...porMes.values()].sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

        if (pontosUnicos.length === 0) {
          throw criarErro(502, `Nenhum registro válido retornado pelo Banco Central para ${cfg.sigla}.`);
        }

        const encadeados = calcularSerieEncadeada(pontosUnicos);
        const registrosParaGravar = encadeados.map((p) => ({
          sigla: cfg.sigla,
          serieCodigo: cfg.serieCodigo,
          mesReferencia: p.mesReferencia,
          variacaoMensal: p.variacaoMensal,
          numeroIndice: p.numeroIndice,
          variacaoYtd: p.variacaoYtd,
          variacao12m: p.variacao12m,
          fonte: cfg.fonte,
        }));

        await prisma.$transaction(async (tx) => {
          await tx.indiceEconomico.deleteMany({ where: { sigla: cfg.sigla } });
          await tx.indiceEconomico.createMany({ data: registrosParaGravar });
        });

        totalRegistrosSalvos += registrosParaGravar.length;
        const prim = encadeados[0];
        const ult = encadeados[encadeados.length - 1];

        resultados.push({
          sigla: cfg.sigla,
          serieCodigo: cfg.serieCodigo,
          fonte: cfg.fonte,
          ok: true,
          totalMeses: registrosParaGravar.length,
          primeiroPeriodo: fmtPeriodo(prim.ano, prim.mes),
          ultimoPeriodo: fmtPeriodo(ult.ano, ult.mes),
        });
      } catch (err) {
        const offline = erroPareceOffline(err);
        const mensagem = err?.message || `Falha ao sincronizar ${cfg.sigla}.`;
        erros.push({
          sigla: cfg.sigla,
          serieCodigo: cfg.serieCodigo,
          offline,
          erro: mensagem,
        });
        resultados.push({
          sigla: cfg.sigla,
          serieCodigo: cfg.serieCodigo,
          fonte: cfg.fonte,
          ok: false,
          offline,
          erro: mensagem,
        });
      }
    }

    const sincronizados = resultados.filter((r) => r.ok).length;
    const status = await obterStatusIndices();

    if (sincronizados === 0) {
      const todosOffline = erros.length > 0 && erros.every((e) => e.offline);
      return {
        ok: false,
        offline: todosOffline,
        parcial: false,
        sincronizados: 0,
        totalRegistrosSalvos: 0,
        mensagem: todosOffline
          ? 'Sem conexão com a API do Banco Central. Os dados locais existentes foram mantidos intactos.'
          : 'Não foi possível atualizar os índices no Banco Central. Os dados locais existentes foram mantidos intactos.',
        erros,
        resultados,
        status,
      };
    }

    return {
      ok: true,
      offline: false,
      parcial: erros.length > 0,
      sincronizados,
      totalRegistrosSalvos,
      mensagem:
        erros.length > 0
          ? `${sincronizados} índice(s) atualizado(s); ${erros.length} falhou(aram) e manteve(ram) os dados locais.`
          : `${sincronizados} índice(s) sincronizado(s) com sucesso (${totalRegistrosSalvos} registros).`,
      erros,
      resultados,
      status,
    };
  } finally {
    sincronizacaoEmAndamento = false;
  }
}

// ─── Serviços de Consulta ────────────────────────────────────

async function obterStatusIndices() {
  const [agg, ultimos] = await Promise.all([
    prisma.indiceEconomico.groupBy({
      by: ['sigla'],
      _count: { id: true },
      _min: { mesReferencia: true },
      _max: { mesReferencia: true, updatedAt: true },
    }),
    Promise.all(
      ORDEM_INDICES.map((sigla) =>
        prisma.indiceEconomico.findFirst({
          where: { sigla },
          orderBy: { mesReferencia: 'desc' },
        })
      )
    ),
  ]);

  const aggMap = new Map(agg.map((a) => [a.sigla, a]));
  const ultMap = new Map();
  for (const u of ultimos) {
    if (u) ultMap.set(u.sigla, normalizarRegistroDb(u));
  }

  let totalRegistros = 0;
  let ultimaSincronizacao = null;

  const indices = ORDEM_INDICES.map((sigla) => {
    const cfg = INDICES_CONFIG[sigla];
    const info = aggMap.get(sigla);
    const ultimo = ultMap.get(sigla) || null;
    const qtd = info?._count?.id || 0;
    totalRegistros += qtd;

    const updatedAt = info?._max?.updatedAt ? new Date(info._max.updatedAt) : null;
    if (updatedAt && (!ultimaSincronizacao || updatedAt > ultimaSincronizacao)) {
      ultimaSincronizacao = updatedAt;
    }

    const minP = info?._min?.mesReferencia ? utcAnoMes(info._min.mesReferencia) : null;
    const maxP = info?._max?.mesReferencia ? utcAnoMes(info._max.mesReferencia) : null;

    return {
      sigla: cfg.sigla,
      nome: cfg.nome,
      descricao: cfg.descricao,
      serieCodigo: cfg.serieCodigo,
      fonte: cfg.fonte,
      totalMeses: qtd,
      primeiroPeriodo: minP ? fmtPeriodo(minP.ano, minP.mes) : null,
      ultimoPeriodo: maxP ? fmtPeriodo(maxP.ano, maxP.mes) : null,
      ultimaVariacaoMensal: ultimo ? round2(ultimo.variacaoMensal) : null,
      ultimaVariacao12m: ultimo?.variacao12m !== null && ultimo?.variacao12m !== undefined ? round2(ultimo.variacao12m) : null,
      atualizadoEm: updatedAt ? updatedAt.toISOString() : null,
    };
  });

  return {
    possuiDados: totalRegistros > 0,
    totalRegistros,
    ultimaSincronizacao: ultimaSincronizacao ? ultimaSincronizacao.toISOString() : null,
    indices,
  };
}

async function obterResumoIndices() {
  const todos = await prisma.indiceEconomico.findMany({
    orderBy: [{ sigla: 'asc' }, { mesReferencia: 'asc' }],
  });

  const porSigla = new Map(ORDEM_INDICES.map((s) => [s, []]));
  for (const row of todos) {
    if (porSigla.has(row.sigla)) {
      porSigla.get(row.sigla).push(normalizarRegistroDb(row));
    }
  }

  let ultimaSincronizacao = null;

  const indices = ORDEM_INDICES.map((sigla) => {
    const cfg = INDICES_CONFIG[sigla];
    const lista = porSigla.get(sigla) || [];
    if (lista.length === 0) {
      return {
        sigla: cfg.sigla,
        nome: cfg.nome,
        descricao: cfg.descricao,
        serieCodigo: cfg.serieCodigo,
        fonte: cfg.fonte,
        totalMeses: 0,
        ultimoPeriodo: null,
        variacaoMensal: null,
        variacaoYtd: null,
        variacao12m: null,
        numeroIndice: null,
        tendencia: 'estavel',
        deltaMensalPp: null,
        delta12mPp: null,
      };
    }

    const ult = lista[lista.length - 1];
    const tend = calcularTendencia(lista);
    const up = ult.updatedAt ? new Date(ult.updatedAt) : null;
    if (up && (!ultimaSincronizacao || up > ultimaSincronizacao)) {
      ultimaSincronizacao = up;
    }

    return {
      sigla: cfg.sigla,
      nome: cfg.nome,
      descricao: cfg.descricao,
      serieCodigo: cfg.serieCodigo,
      fonte: cfg.fonte,
      totalMeses: lista.length,
      ultimoPeriodo: ult.periodo,
      ultimoMes: ult.mes,
      ultimoAno: ult.ano,
      variacaoMensal: round2(ult.variacaoMensal),
      variacaoYtd: round2(ult.variacaoYtd),
      variacao12m: ult.variacao12m !== null ? round2(ult.variacao12m) : null,
      numeroIndice: round4(ult.numeroIndice),
      tendencia: tend.tendencia,
      deltaMensalPp: tend.deltaMensalPp,
      delta12mPp: tend.delta12mPp,
    };
  });

  return {
    possuiDados: todos.length > 0,
    ultimaSincronizacao: ultimaSincronizacao ? ultimaSincronizacao.toISOString() : null,
    indices,
  };
}

function normalizarLinhaCubLocal(row) {
  const { ano, mes } = utcAnoMes(row.mesReferencia);
  return {
    estado: row.estado,
    ano,
    mes,
    desonerado: Boolean(row.desonerado),
    cubTotal: toNum(row.cubTotal),
  };
}

async function buscarSerieCubEstadualParaSobreposicao(estado, projetoCodigo, desonerado, dtIni, dtFim) {
  const uf = typeof estado === 'string' ? estado.trim().toUpperCase() : '';
  if (!uf || !UFS_HISTORICO.has(uf)) {
    throw criarErro(400, `Estado (UF) inválido para sobreposição CUB: "${estado}".`);
  }

  const codProj = String(projetoCodigo || 'R1-N').trim().toUpperCase();
  const proj = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: codProj } });
  if (!proj) {
    throw criarErro(404, `Projeto-padrão CUB "${codProj}" não encontrado.`);
  }

  let linhas;
  if (uf === 'BR') {
    const oficiais = await prisma.cubValor.findMany({
      where: {
        estado: 'BR',
        projetoPadraoId: proj.id,
        desonerado,
        mesReferencia: { gte: dtIni, lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    });
    if (oficiais.length > 0) {
      linhas = oficiais.map(normalizarLinhaCubLocal);
    } else {
      const todosEstados = await prisma.cubValor.findMany({
        where: {
          estado: { not: 'BR' },
          projetoPadraoId: proj.id,
          desonerado,
          mesReferencia: { gte: dtIni, lte: dtFim },
        },
        orderBy: { mesReferencia: 'asc' },
      });
      const porMes = new Map();
      for (const r of todosEstados) {
        const l = normalizarLinhaCubLocal(r);
        const k = fmtPeriodo(l.ano, l.mes);
        if (!porMes.has(k)) porMes.set(k, []);
        if (l.cubTotal > 0) porMes.get(k).push(l);
      }
      linhas = [...porMes.values()]
        .filter((g) => g.length > 0)
        .map((g) => ({
          estado: 'BR',
          ano: g[0].ano,
          mes: g[0].mes,
          desonerado,
          cubTotal: round2(g.reduce((a, x) => a + x.cubTotal, 0) / g.length),
        }))
        .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));
    }
  } else {
    const rows = await prisma.cubValor.findMany({
      where: {
        estado: uf,
        projetoPadraoId: proj.id,
        desonerado,
        mesReferencia: { gte: dtIni, lte: dtFim },
      },
      orderBy: { mesReferencia: 'asc' },
    });
    linhas = rows.map(normalizarLinhaCubLocal);
  }

  return {
    estado: uf,
    estadoNome: NOMES_UFS[uf] || uf,
    projeto: proj.codigo,
    projetoNome: proj.nome,
    desonerado,
    linhas,
  };
}

async function obterSerieHistorica({
  siglas,
  anoInicio,
  anoFim,
  periodo,
  incluirCub,
  cubEstado,
  cubProjeto = 'R1-N',
  cubDesonerado = false,
} = {}) {
  const listaSiglas = resolverListaSiglas(siglas);
  if (listaSiglas.length === 0) {
    throw criarErro(400, 'Nenhum índice econômico válido informado.');
  }

  const ultimoGlobal = await prisma.indiceEconomico.findFirst({
    orderBy: { mesReferencia: 'desc' },
    select: { mesReferencia: true },
  });
  const anoMaxRef = ultimoGlobal ? utcAnoMes(ultimoGlobal.mesReferencia).ano : new Date().getUTCFullYear();
  const mesMaxRef = ultimoGlobal ? utcAnoMes(ultimoGlobal.mesReferencia).mes : new Date().getUTCMonth() + 1;

  let aIni = parseAno(anoInicio, ANO_INICIO_PADRAO);
  let aFim = Math.max(aIni, parseAno(anoFim, anoMaxRef));
  let dtIniFiltro = new Date(Date.UTC(aIni, 0, 1));
  const dtFimFiltro = new Date(Date.UTC(aFim, 11, 31, 23, 59, 59, 999));

  const periodoNorm = typeof periodo === 'string' ? periodo.trim().toUpperCase() : '';
  if (periodoNorm === '2A' || periodoNorm === '5A' || periodoNorm === '10A') {
    const anos = parseInt(periodoNorm, 10);
    const totalMeses = anos * 12 - 1;
    const absFim = chaveMesAbsoluto(anoMaxRef, mesMaxRef);
    const absIni = absFim - totalMeses;
    aIni = Math.floor((absIni - 1) / 12);
    const mesIni = ((absIni - 1) % 12) + 1;
    aFim = anoMaxRef;
    dtIniFiltro = new Date(Date.UTC(aIni, mesIni - 1, 1));
  } else if (periodoNorm === 'DESDE_2008') {
    aIni = ANO_INICIO_PADRAO;
    aFim = anoMaxRef;
    dtIniFiltro = new Date(Date.UTC(ANO_INICIO_PADRAO, 0, 1));
  }

  const dtIniConsulta = new Date(Date.UTC(aIni - 1, 0, 1));
  const rows = await prisma.indiceEconomico.findMany({
    where: {
      sigla: { in: listaSiglas },
      mesReferencia: { gte: dtIniConsulta, lte: dtFimFiltro },
    },
    orderBy: [{ sigla: 'asc' }, { mesReferencia: 'asc' }],
  });

  const porSigla = new Map(listaSiglas.map((s) => [s, []]));
  for (const r of rows) {
    if (porSigla.has(r.sigla)) {
      porSigla.get(r.sigla).push(normalizarRegistroDb(r));
    }
  }

  const querCub = parseBool(incluirCub, false) || Boolean(cubEstado && String(cubEstado).trim());
  let cubObj = null;
  let cubPontosEnriquecidos = [];
  if (querCub) {
    const ufCub = cubEstado && String(cubEstado).trim() ? String(cubEstado).trim().toUpperCase() : 'GO';
    const desonBool = parseBool(cubDesonerado, false);
    cubObj = await buscarSerieCubEstadualParaSobreposicao(ufCub, cubProjeto, desonBool, dtIniConsulta, dtFimFiltro);
    cubPontosEnriquecidos = enriquecerSerieMensal(cubObj.linhas, aIni, aFim, 'cubTotal')
      .filter((p) => {
        const dt = new Date(Date.UTC(p.ano, p.mes - 1, 1));
        return dt >= dtIniFiltro && dt <= dtFimFiltro;
      });
  }

  const series = [];
  for (const sigla of listaSiglas) {
    const cfg = INDICES_CONFIG[sigla];
    const filtrados = (porSigla.get(sigla) || []).filter(
      (p) => p.mesReferencia >= dtIniFiltro && p.mesReferencia <= dtFimFiltro
    );
    const baseIndice = filtrados.length > 0 ? toNum(filtrados[0].numeroIndice) : null;

    const pontos = filtrados.map((p) => ({
      periodo: p.periodo,
      ano: p.ano,
      mes: p.mes,
      variacaoMensal: round2(p.variacaoMensal),
      variacaoYtd: round2(p.variacaoYtd),
      variacao12m: p.variacao12m !== null ? round2(p.variacao12m) : null,
      numeroIndice: round4(p.numeroIndice),
      indiceBase100Periodo: baseIndice && baseIndice > 0 ? round2((p.numeroIndice / baseIndice) * 100) : 100,
    }));

    const prim = pontos[0] || null;
    const ult = pontos[pontos.length - 1] || null;
    const acumuladoPeriodoPct = prim && ult ? round2(ult.indiceBase100Periodo - 100) : null;

    series.push({
      sigla: cfg.sigla,
      nome: cfg.nome,
      serieCodigo: cfg.serieCodigo,
      fonte: cfg.fonte,
      pontos,
      resumo: {
        primeiroPeriodo: prim?.periodo || null,
        ultimoPeriodo: ult?.periodo || null,
        acumuladoPeriodoPct,
        ultimaVariacaoMensal: ult?.variacaoMensal ?? null,
        ultimaVariacao12m: ult?.variacao12m ?? null,
      },
    });
  }

  let cub = null;
  let spreads = [];
  if (cubObj) {
    const baseCub = cubPontosEnriquecidos.length > 0 ? toNum(cubPontosEnriquecidos[0].cubTotal) : null;
    const pontosCub = cubPontosEnriquecidos.map((p) => ({
      periodo: p.periodo,
      ano: p.ano,
      mes: p.mes,
      cubTotal: round2(p.cubTotal),
      varMensalPct: p.varMensalPct,
      var12mPct: p.var12mPct,
      indiceBase100Periodo: baseCub && baseCub > 0 ? round2((p.cubTotal / baseCub) * 100) : 100,
    }));

    const primCub = pontosCub[0] || null;
    const ultCub = pontosCub[pontosCub.length - 1] || null;
    const cubAcumuladoPct = primCub && ultCub ? round2(ultCub.indiceBase100Periodo - 100) : null;

    const cubPorPeriodo = new Map(pontosCub.map((p) => [p.periodo, p]));

    cub = {
      estado: cubObj.estado,
      estadoNome: cubObj.estadoNome,
      projeto: cubObj.projeto,
      projetoNome: cubObj.projetoNome,
      desonerado: cubObj.desonerado,
      pontos: pontosCub,
      resumo: {
        primeiroPeriodo: primCub?.periodo || null,
        ultimoPeriodo: ultCub?.periodo || null,
        valorInicial: primCub?.cubTotal ?? null,
        valorAtual: ultCub?.cubTotal ?? null,
        acumuladoPeriodoPct: cubAcumuladoPct,
        ultimaVariacao12m: ultCub?.var12mPct ?? null,
      },
    };

    // Calcula spreads usando a interseção exata de meses entre CUB e cada índice
    spreads = series.map((s) => {
      const comuns = s.pontos.filter((p) => cubPorPeriodo.has(p.periodo));
      if (comuns.length === 0) {
        return {
          sigla: s.sigla,
          nome: s.nome,
          periodoInicio: null,
          periodoFim: null,
          cubAcumuladoPct: null,
          indiceAcumuladoPct: null,
          spreadPp: null,
        };
      }
      const pIni = comuns[0];
      const pFim = comuns[comuns.length - 1];
      const cIni = cubPorPeriodo.get(pIni.periodo);
      const cFim = cubPorPeriodo.get(pFim.periodo);

      const indAc = pIni.numeroIndice > 0 ? round2(((pFim.numeroIndice / pIni.numeroIndice) - 1) * 100) : null;
      const cubAc = cIni.cubTotal > 0 ? round2(((cFim.cubTotal / cIni.cubTotal) - 1) * 100) : null;
      const spreadPp = cubAc !== null && indAc !== null ? round2(cubAc - indAc) : null;

      return {
        sigla: s.sigla,
        nome: s.nome,
        periodoInicio: pIni.periodo,
        periodoFim: pFim.periodo,
        cubAcumuladoPct: cubAc,
        indiceAcumuladoPct: indAc,
        spreadPp,
      };
    });
  }

  return {
    anoInicio: aIni,
    anoFim: aFim,
    periodo: periodoNorm || null,
    series,
    cub,
    spreads,
  };
}

async function obterMatrizIndice({ sigla = 'INCC-M', anoInicio, anoFim } = {}) {
  const s = normalizarSigla(sigla);
  if (!s) {
    throw criarErro(400, `Índice inválido: "${sigla}". Use INCC-M, INCC-DI, IPCA ou IGP-M.`);
  }

  const cfg = INDICES_CONFIG[s];
  const rows = await prisma.indiceEconomico.findMany({
    where: { sigla: cfg.sigla },
    orderBy: { mesReferencia: 'asc' },
  });
  const normalizados = rows.map(normalizarRegistroDb);

  const aIni = anoInicio ? parseAno(anoInicio, ANO_INICIO_PADRAO) : undefined;
  const aFim = anoFim ? parseAno(anoFim, new Date().getUTCFullYear()) : undefined;
  const calculo = calcularMatrizESazonalidade(normalizados, { anoInicio: aIni, anoFim: aFim });

  return {
    sigla: cfg.sigla,
    nome: cfg.nome,
    descricao: cfg.descricao,
    serieCodigo: cfg.serieCodigo,
    fonte: cfg.fonte,
    totalMeses: normalizados.length,
    ...calculo,
  };
}

async function calcularReajusteMonetario({
  valorOriginal,
  orcamentoId,
  empresaId,
  mesInicio,
  anoInicio,
  mesFim,
  anoFim,
  siglas,
} = {}) {
  let orcamento = null;
  let vo = valorOriginal !== undefined && valorOriginal !== null && valorOriginal !== ''
    ? Number(valorOriginal)
    : null;
  let mIni = mesInicio !== undefined && mesInicio !== null && mesInicio !== '' ? parseInt(mesInicio, 10) : null;
  let aIni = anoInicio !== undefined && anoInicio !== null && anoInicio !== '' ? parseInt(anoInicio, 10) : null;
  let mFim = mesFim !== undefined && mesFim !== null && mesFim !== '' ? parseInt(mesFim, 10) : null;
  let aFim = anoFim !== undefined && anoFim !== null && anoFim !== '' ? parseInt(anoFim, 10) : null;

  if (orcamentoId) {
    orcamento = await prisma.orcamento.findFirst({
      where: {
        id: String(orcamentoId),
        empresaId,
      },
      include: {
        cliente: { select: { id: true, nome: true } },
      },
    });
    if (!orcamento) {
      throw criarErro(404, 'Orçamento não encontrado.');
    }

    if (vo === null) {
      vo = toNum(orcamento.totalComBdi) || toNum(orcamento.totalSemBdi);
    }
    if (mIni === null || aIni === null) {
      if (orcamento.mesReferenceSinapi && orcamento.anoReferenceSinapi) {
        mIni = mIni ?? orcamento.mesReferenceSinapi;
        aIni = aIni ?? orcamento.anoReferenceSinapi;
      } else if (orcamento.mesReferenceGoinfra && orcamento.anoReferenceGoinfra) {
        mIni = mIni ?? orcamento.mesReferenceGoinfra;
        aIni = aIni ?? orcamento.anoReferenceGoinfra;
      } else {
        const criado = utcAnoMes(orcamento.createdAt);
        mIni = mIni ?? criado.mes;
        aIni = aIni ?? criado.ano;
      }
    }
  }

  if (vo === null || !Number.isFinite(vo) || vo <= 0) {
    throw criarErro(400, 'Informe um valor original maior que zero.');
  }

  if (mFim === null || aFim === null) {
    const maisRecente = await prisma.indiceEconomico.findFirst({
      orderBy: { mesReferencia: 'desc' },
      select: { mesReferencia: true },
    });
    if (!maisRecente) {
      throw criarErro(404, 'Nenhum índice econômico sincronizado no banco local.');
    }
    const ult = utcAnoMes(maisRecente.mesReferencia);
    mFim = mFim ?? ult.mes;
    aFim = aFim ?? ult.ano;
  }

  if (
    !Number.isInteger(mIni) || mIni < 1 || mIni > 12 ||
    !Number.isInteger(aIni) || aIni < 1990 || aIni > 2100 ||
    !Number.isInteger(mFim) || mFim < 1 || mFim > 12 ||
    !Number.isInteger(aFim) || aFim < 1990 || aFim > 2100
  ) {
    throw criarErro(400, 'Mês/ano de início e fim inválidos.');
  }

  if (chaveMesAbsoluto(aFim, mFim) < chaveMesAbsoluto(aIni, mIni)) {
    throw criarErro(400, 'A competência final deve ser igual ou posterior à competência inicial.');
  }

  const listaSiglas = resolverListaSiglas(siglas);
  if (listaSiglas.length === 0) {
    throw criarErro(400, 'Nenhum índice econômico válido informado.');
  }

  const dtIni = new Date(Date.UTC(aIni, mIni - 1, 1));
  const dtFim = new Date(Date.UTC(aFim, mFim - 1, 1));

  const registros = await prisma.indiceEconomico.findMany({
    where: {
      sigla: { in: listaSiglas },
      mesReferencia: { in: [dtIni, dtFim] },
    },
  });

  const pontosPorSigla = {};
  for (const s of listaSiglas) pontosPorSigla[s] = { inicio: null, fim: null };

  for (const r of registros) {
    const norm = normalizarRegistroDb(r);
    if (!pontosPorSigla[norm.sigla]) continue;
    if (norm.ano === aIni && norm.mes === mIni) pontosPorSigla[norm.sigla].inicio = norm;
    if (norm.ano === aFim && norm.mes === mFim) pontosPorSigla[norm.sigla].fim = norm;
  }

  return calcularReajustePorIndices({
    valorOriginal: vo,
    pontosPorSigla,
    mesInicio: mIni,
    anoInicio: aIni,
    mesFim: mFim,
    anoFim: aFim,
    siglas: listaSiglas,
    orcamento,
  });
}

module.exports = {
  INDICES_CONFIG,
  ORDEM_INDICES,
  ANO_INICIO_PADRAO,
  MESES_LABELS,
  gerarJanelasConsultaBcb,
  montarUrlBcbSgs,
  parsearEValidarPayloadBcb,
  calcularSerieEncadeada,
  calcularTendencia,
  calcularMatrizESazonalidade,
  calcularReajustePorIndices,
  consultarJanelaBcb,
  sincronizarIndicesBcb,
  obterStatusIndices,
  obterResumoIndices,
  obterSerieHistorica,
  obterMatrizIndice,
  calcularReajusteMonetario,
};
