'use strict';
/**
 * backend/lib/cubHistoricoCalc.js
 *
 * Funções puras e determinísticas de cálculo analítico para o dashboard
 * "Histórico CUB & Materiais" (/api/cub-historico).
 *
 * Reutilizadas pelas rotas e testadas unitariamente.
 */

const NOMES_UFS = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
  BR: 'Média Brasil',
};

const UFS_HISTORICO = new Set(Object.keys(NOMES_UFS));
const MODALIDADES_MAO_OBRA = new Set(['SEM_ENCARGOS', 'COM_ENCARGOS', 'DESONERADO']);

function toNum(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v) {
  return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

function round4(v) {
  return Math.round((Number(v) + Number.EPSILON) * 10000) / 10000;
}

function round6(v) {
  return Math.round((Number(v) + Number.EPSILON) * 1000000) / 1000000;
}

function utcAnoMes(dateLike) {
  const d = new Date(dateLike);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
}

function fmtPeriodo(ano, mes) {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

function chaveMesAbsoluto(ano, mes) {
  return ano * 12 + mes;
}

function ehInsumoMaoDeObra(codigoInsumo) {
  const cod = Number(codigoInsumo);
  return Number.isInteger(cod) && cod >= 26 && cod <= 28;
}

/**
 * Regra crítica da Etapa 9:
 *   - Itens 1..25 (Materiais) e 29 (Betoneira) usam sempre modalidade = 'PADRAO'
 *   - Itens 26..28 (Pedreiro, Servente, Engenheiro) usam SEM_ENCARGOS | COM_ENCARGOS | DESONERADO
 */
function resolverModalidadeInsumo(codigoInsumo, modalidadeSolicitada) {
  if (!ehInsumoMaoDeObra(codigoInsumo)) {
    return 'PADRAO';
  }
  const mod = typeof modalidadeSolicitada === 'string' ? modalidadeSolicitada.trim().toUpperCase() : '';
  return MODALIDADES_MAO_OBRA.has(mod) ? mod : 'SEM_ENCARGOS';
}

function calcularCagr(valorInicial, valorFinal, mesesDecorridos) {
  const vi = Number(valorInicial);
  const vf = Number(valorFinal);
  const m = Number(mesesDecorridos);
  if (!Number.isFinite(vi) || !Number.isFinite(vf) || vi <= 0 || vf <= 0 || !Number.isFinite(m) || m < 12) {
    return null;
  }
  const taxa = Math.pow(vf / vi, 12 / m) - 1;
  return Number.isFinite(taxa) ? round2(taxa * 100) : null;
}

/**
 * Normaliza e enriquece uma série mensal cronológica (com possível ano anterior de folga)
 * retornando apenas os pontos dentro de [anoInicio, anoFim].
 *
 * Cada item de entrada deve ter: { ano, mes, valor, ... }
 */
function enriquecerSerieMensal(registrosOrdenados, anoInicio, anoFim, campoValor = 'cubTotal') {
  const ordenados = [...registrosOrdenados].sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

  // Mapa por mês absoluto para cálculo exato de variação mensal e 12 meses
  const porMesAbs = new Map();
  for (const r of ordenados) {
    const val = toNum(r[campoValor]);
    if (val > 0) {
      porMesAbs.set(chaveMesAbsoluto(r.ano, r.mes), val);
    }
  }

  const filtrados = ordenados.filter((r) => r.ano >= anoInicio && r.ano <= anoFim && toNum(r[campoValor]) > 0);
  if (filtrados.length === 0) return [];

  const baseValor = toNum(filtrados[0][campoValor]);

  return filtrados.map((r) => {
    const val = toNum(r[campoValor]);
    const abs = chaveMesAbsoluto(r.ano, r.mes);
    const prevMes = porMesAbs.get(abs - 1);
    const prev12m = porMesAbs.get(abs - 12);

    const varMensalPct = prevMes && prevMes > 0 ? round2(((val / prevMes) - 1) * 100) : null;
    const var12mPct = prev12m && prev12m > 0 ? round2(((val / prev12m) - 1) * 100) : null;
    const indiceBase100 = baseValor > 0 ? round2((val / baseValor) * 100) : 100;

    return {
      ...r,
      periodo: fmtPeriodo(r.ano, r.mes),
      valor: round2(val),
      varMensalPct,
      var12mPct,
      indiceBase100,
    };
  });
}

/**
 * Agrega pontos mensais já enriquecidos para 'mensal', 'anual' (média) ou 'dezembro'.
 */
function agregarGranularidade(pontosMensais, granularidade = 'mensal') {
  if (!Array.isArray(pontosMensais) || pontosMensais.length === 0) return [];
  const gran = String(granularidade || 'mensal').toLowerCase();
  if (gran === 'mensal') return pontosMensais;

  const porAno = new Map();
  for (const p of pontosMensais) {
    if (!porAno.has(p.ano)) porAno.set(p.ano, []);
    porAno.get(p.ano).push(p);
  }
  const anos = [...porAno.keys()].sort((a, b) => a - b);

  const agregados = [];
  for (const ano of anos) {
    const lista = porAno.get(ano).sort((a, b) => a.mes - b.mes);
    if (gran === 'dezembro') {
      const dez = lista.find((x) => x.mes === 12);
      const escolhido = dez || lista[lista.length - 1];
      agregados.push({
        ano,
        mes: escolhido.mes,
        periodo: String(ano),
        valor: round2(escolhido.valor),
        cubTotal: round2(escolhido.cubTotal ?? escolhido.valor),
        materiais: round2(escolhido.materiais ?? 0),
        maoDeObra: round2(escolhido.maoDeObra ?? 0),
        despesasAdministrativas: round2(escolhido.despesasAdministrativas ?? 0),
        equipamentos: round2(escolhido.equipamentos ?? 0),
        parcial: escolhido.mes < 12,
        var12mPct: escolhido.var12mPct ?? null,
      });
    } else {
      // Média anual
      const n = lista.length;
      const soma = (k) => lista.reduce((acc, item) => acc + toNum(item[k]), 0);
      const mediaVal = soma('valor') / n;
      agregados.push({
        ano,
        mes: lista[lista.length - 1].mes,
        periodo: String(ano),
        valor: round2(mediaVal),
        cubTotal: round2(mediaVal),
        materiais: round2(soma('materiais') / n),
        maoDeObra: round2(soma('maoDeObra') / n),
        despesasAdministrativas: round2(soma('despesasAdministrativas') / n),
        equipamentos: round2(soma('equipamentos') / n),
        parcial: n < 12,
        qtdMeses: n,
      });
    }
  }

  const baseValor = agregados[0].valor;
  return agregados.map((item, idx) => {
    const prev = idx > 0 ? agregados[idx - 1].valor : null;
    const varMensalPct = prev && prev > 0 ? round2(((item.valor / prev) - 1) * 100) : null;
    return {
      ...item,
      varMensalPct,
      var12mPct: item.var12mPct !== undefined ? item.var12mPct : varMensalPct,
      indiceBase100: baseValor > 0 ? round2((item.valor / baseValor) * 100) : 100,
    };
  });
}

/**
 * Calcula KPIs, Variação Anual e Matriz Mês×Ano sobre registros mensais (com possível ano anterior de folga).
 */
function calcularKpisEMatriz(registrosComFolga, anoInicio, anoFim, campoValor = 'cubTotal') {
  const ordenados = [...registrosComFolga]
    .filter((r) => toNum(r[campoValor]) > 0)
    .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

  const enriquecidos = enriquecerSerieMensal(ordenados, anoInicio, anoFim, campoValor);
  if (enriquecidos.length === 0) {
    return {
      kpis: {
        valorAtual: null,
        valorInicial: null,
        variacaoPeriodoPct: null,
        variacao12mPct: null,
        cagrAnualPct: null,
        maiorAltaMensal: null,
        maiorAltaAnual: null,
      },
      variacaoAnual: [],
      matrizMesAno: [],
    };
  }

  // Mapa completo (incluindo ano anterior de folga) para achar dezembro do ano anterior
  const porAnoMes = new Map();
  for (const r of ordenados) {
    if (!porAnoMes.has(r.ano)) porAnoMes.set(r.ano, new Map());
    porAnoMes.get(r.ano).set(r.mes, toNum(r[campoValor]));
  }

  // Agrupar enriquecidos por ano
  const porAnoEnr = new Map();
  for (const p of enriquecidos) {
    if (!porAnoEnr.has(p.ano)) porAnoEnr.set(p.ano, []);
    porAnoEnr.get(p.ano).push(p);
  }

  const anos = [...porAnoEnr.keys()].sort((a, b) => a - b);
  const variacaoAnual = [];
  const matrizMesAno = [];

  for (const ano of anos) {
    const lista = porAnoEnr.get(ano).sort((a, b) => a.mes - b.mes);
    const ultimo = lista[lista.length - 1];
    const primeiro = lista[0];
    const dezAnterior = porAnoMes.get(ano - 1)?.get(12) ?? null;

    let acumuladoAnoPct = null;
    if (dezAnterior && dezAnterior > 0) {
      acumuladoAnoPct = round2(((ultimo.valor / dezAnterior) - 1) * 100);
    } else if (lista.length >= 2 && primeiro.valor > 0) {
      acumuladoAnoPct = round2(((ultimo.valor / primeiro.valor) - 1) * 100);
    }

    const parcial = ultimo.mes < 12;
    const dezAtual = porAnoMes.get(ano)?.get(12) ?? null;

    variacaoAnual.push({
      ano,
      variacaoPct: acumuladoAnoPct,
      valorFinal: round2(ultimo.valor),
      mesFinal: ultimo.mes,
      parcial,
    });

    const mesesObj = {};
    for (let m = 1; m <= 12; m++) mesesObj[m] = null;
    for (const p of lista) {
      mesesObj[p.mes] = {
        valor: round2(p.valor),
        varMensalPct: p.varMensalPct,
      };
    }

    matrizMesAno.push({
      ano,
      meses: mesesObj,
      acumuladoAnoPct,
      valorDezembro: dezAtual !== null ? round2(dezAtual) : round2(ultimo.valor),
      parcial,
    });
  }

  const primeiro = enriquecidos[0];
  const ultimo = enriquecidos[enriquecidos.length - 1];
  const mesesDecorridos = chaveMesAbsoluto(ultimo.ano, ultimo.mes) - chaveMesAbsoluto(primeiro.ano, primeiro.mes);
  const variacaoPeriodoPct = primeiro.valor > 0 ? round2(((ultimo.valor / primeiro.valor) - 1) * 100) : null;
  const cagrAnualPct = calcularCagr(primeiro.valor, ultimo.valor, mesesDecorridos);

  let maiorAltaMensal = null;
  for (const p of enriquecidos) {
    if (p.varMensalPct === null) continue;
    if (!maiorAltaMensal || p.varMensalPct > maiorAltaMensal.valorPct) {
      maiorAltaMensal = { valorPct: p.varMensalPct, mes: p.mes, ano: p.ano };
    }
  }

  let maiorAltaAnual = null;
  for (const va of variacaoAnual) {
    if (va.variacaoPct === null) continue;
    if (!maiorAltaAnual || va.variacaoPct > maiorAltaAnual.valorPct) {
      maiorAltaAnual = { valorPct: va.variacaoPct, ano: va.ano, parcial: va.parcial };
    }
  }

  return {
    kpis: {
      valorAtual: { valor: round2(ultimo.valor), mes: ultimo.mes, ano: ultimo.ano },
      valorInicial: { valor: round2(primeiro.valor), mes: primeiro.mes, ano: primeiro.ano },
      variacaoPeriodoPct,
      variacao12mPct: ultimo.var12mPct,
      cagrAnualPct,
      maiorAltaMensal,
      maiorAltaAnual,
    },
    variacaoAnual,
    matrizMesAno,
  };
}

/**
 * Calcula série enriquecida Material × Mão de Obra, pontos de virada automáticos
 * e ciclos contínuos de liderança.
 */
function calcularMaterialVsMaoObra(registrosBrutos) {
  const validos = [...registrosBrutos]
    .filter((r) => {
      if (r.possuiComposicao === false) return false;
      const tot = toNum(r.cubTotal);
      const mat = toNum(r.materiais);
      const mo = toNum(r.maoDeObra);
      return tot > 0 && mat > 0 && mo > 0;
    })
    .sort((a, b) => (a.ano - b.ano) || (a.mes - b.mes));

  if (validos.length === 0) {
    return {
      serie: [],
      viradas: [],
      ciclos: [],
      resumo: {
        liderAtual: null,
        mediaHistorica: null,
        maiorPicoMaterial: null,
        maiorPicoMaoObra: null,
        totalViradas: 0,
      },
    };
  }

  const serie = validos.map((r) => {
    const mat = toNum(r.materiais);
    const mo = toNum(r.maoDeObra);
    const da = toNum(r.despesasAdministrativas ?? r.despAdm);
    const eq = toNum(r.equipamentos);
    const tot = toNum(r.cubTotal);

    const pctMaterial = round2((mat / tot) * 100);
    const pctMaoObra = round2((mo / tot) * 100);
    const pctDespAdm = round2((da / tot) * 100);
    const pctEquipamentos = round2((eq / tot) * 100);
    const diffReais = round2(mat - mo);
    const diffPontosPercentuais = round2(pctMaterial - pctMaoObra);
    const razaoMatMo = round4(mat / mo);
    const lider = mat >= mo ? 'MATERIAL' : 'MAO_DE_OBRA';
    const vantagemRelativaPct =
      mat >= mo
        ? round2(((mat / mo) - 1) * 100)
        : round2(-(((mo / mat) - 1) * 100));

    return {
      periodo: fmtPeriodo(r.ano, r.mes),
      ano: r.ano,
      mes: r.mes,
      cubTotal: round2(tot),
      materiais: round2(mat),
      maoDeObra: round2(mo),
      despAdm: round2(da),
      equipamentos: round2(eq),
      pctMaterial,
      pctMaoObra,
      pctDespAdm,
      pctEquipamentos,
      diffReais,
      diffPontosPercentuais,
      vantagemRelativaPct,
      razaoMatMo,
      lider,
    };
  });

  // Detecção automática de viradas
  const viradas = [];
  for (let i = 1; i < serie.length; i++) {
    const ant = serie[i - 1];
    const atu = serie[i];
    if (ant.lider !== atu.lider) {
      viradas.push({
        periodo: atu.periodo,
        ano: atu.ano,
        mes: atu.mes,
        de: ant.lider,
        para: atu.lider,
        materiais: atu.materiais,
        maoDeObra: atu.maoDeObra,
        pctMaterial: atu.pctMaterial,
        pctMaoObra: atu.pctMaoObra,
        vantagemRelativaPct: atu.vantagemRelativaPct,
      });
    }
  }

  // Agrupamento automático de ciclos contínuos
  const ciclos = [];
  let grupoAtual = [serie[0]];
  for (let i = 1; i < serie.length; i++) {
    if (serie[i].lider === grupoAtual[0].lider) {
      grupoAtual.push(serie[i]);
    } else {
      ciclos.push(fecharCiclo(grupoAtual, ciclos.length + 1));
      grupoAtual = [serie[i]];
    }
  }
  ciclos.push(fecharCiclo(grupoAtual, ciclos.length + 1));

  // Médias e picos
  const n = serie.length;
  const media = (fn) => round2(serie.reduce((acc, s) => acc + fn(s), 0) / n);

  let maiorPicoMaterial = null;
  let maiorPicoMaoObra = null;
  for (const s of serie) {
    if (s.lider === 'MATERIAL') {
      if (!maiorPicoMaterial || s.vantagemRelativaPct > maiorPicoMaterial.vantagemPct) {
        maiorPicoMaterial = {
          periodo: s.periodo,
          ano: s.ano,
          mes: s.mes,
          vantagemPct: s.vantagemRelativaPct,
          diffReais: s.diffReais,
          diffPp: s.diffPontosPercentuais,
        };
      }
    } else {
      const mag = Math.abs(s.vantagemRelativaPct);
      if (!maiorPicoMaoObra || mag > maiorPicoMaoObra.vantagemPct) {
        maiorPicoMaoObra = {
          periodo: s.periodo,
          ano: s.ano,
          mes: s.mes,
          vantagemPct: round2(mag),
          diffReais: round2(Math.abs(s.diffReais)),
          diffPp: round2(Math.abs(s.diffPontosPercentuais)),
        };
      }
    }
  }

  const ultimo = serie[serie.length - 1];
  return {
    serie,
    viradas,
    ciclos,
    resumo: {
      liderAtual: {
        periodo: ultimo.periodo,
        ano: ultimo.ano,
        mes: ultimo.mes,
        lider: ultimo.lider,
        vantagemPct: round2(Math.abs(ultimo.vantagemRelativaPct)),
        diffReais: round2(Math.abs(ultimo.diffReais)),
        diffPp: round2(Math.abs(ultimo.diffPontosPercentuais)),
        pctMaterial: ultimo.pctMaterial,
        pctMaoObra: ultimo.pctMaoObra,
      },
      mediaHistorica: {
        pctMaterial: media((s) => s.pctMaterial),
        pctMaoObra: media((s) => s.pctMaoObra),
        pctDespAdm: media((s) => s.pctDespAdm),
        pctEquipamentos: media((s) => s.pctEquipamentos),
      },
      maiorPicoMaterial,
      maiorPicoMaoObra,
      totalViradas: viradas.length,
    },
  };
}

function fecharCiclo(pontos, numero) {
  const primeiro = pontos[0];
  const ultimo = pontos[pontos.length - 1];
  const lider = primeiro.lider;
  const magnitudes = pontos.map((p) => Math.abs(p.vantagemRelativaPct));
  const vantagemMediaPct = round2(magnitudes.reduce((a, b) => a + b, 0) / pontos.length);

  let pico = pontos[0];
  let picoMag = Math.abs(pico.vantagemRelativaPct);
  for (let i = 1; i < pontos.length; i++) {
    const m = Math.abs(pontos[i].vantagemRelativaPct);
    if (m > picoMag) {
      picoMag = m;
      pico = pontos[i];
    }
  }

  return {
    numero,
    inicioPeriodo: primeiro.periodo,
    fimPeriodo: ultimo.periodo,
    inicioAno: primeiro.ano,
    inicioMes: primeiro.mes,
    fimAno: ultimo.ano,
    fimMes: ultimo.mes,
    lider,
    duracaoMeses: pontos.length,
    vantagemMediaPct,
    picoVantagemPct: round2(picoMag),
    picoPeriodo: pico.periodo,
    picoDiffReais: round2(Math.abs(pico.diffReais)),
    picoDiffPp: round2(Math.abs(pico.diffPontosPercentuais)),
  };
}

/**
 * Calcula reajuste de um valor monetário entre dois CUBs oficiais.
 */
function calcularReajusteCub(valorOriginal, cubOrigem, cubDestino, mesesDecorridos) {
  const vo = Number(valorOriginal);
  const co = Number(cubOrigem);
  const cd = Number(cubDestino);
  const fatorRaw = cd / co;
  const valorCorrigido = round2(vo * fatorRaw);
  const diferencaReais = round2(valorCorrigido - vo);
  const variacaoPct = round2((fatorRaw - 1) * 100);
  const cagrAnualPct = mesesDecorridos >= 12 ? calcularCagr(co, cd, mesesDecorridos) : null;

  return {
    valorOriginal: round2(vo),
    valorCorrigido,
    diferencaReais,
    fator: round6(fatorRaw),
    variacaoPct,
    mesesDecorridos,
    cagrAnualPct,
  };
}

module.exports = {
  NOMES_UFS,
  UFS_HISTORICO,
  MODALIDADES_MAO_OBRA,
  toNum,
  round2,
  round4,
  round6,
  utcAnoMes,
  fmtPeriodo,
  chaveMesAbsoluto,
  ehInsumoMaoDeObra,
  resolverModalidadeInsumo,
  calcularCagr,
  enriquecerSerieMensal,
  agregarGranularidade,
  calcularKpisEMatriz,
  calcularMaterialVsMaoObra,
  calcularReajusteCub,
};
