'use strict';
// importers/lib/cubValidador.js — 6 Travas de Integridade Fail-Closed para CUB e 29 Insumos

const PROJETOS_ANCORA_CUB = ['R1-N', 'R8-N', 'PP-4-N', 'GI'];

function round2(n) {
  return Math.round(n * 100) / 100;
}

function normalizarUnidade(u) {
  return String(u || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trava 1 — Resposta e Cabeçalho
 * Valida MIME type e confere se UF, mês, ano, modalidade e unidade do cimento (50 kg)
 * detectados no conteúdo batem com a requisição esperada.
 */
function validarRespostaECabecalhoCub({
  portal = 'atual',
  contentType = '',
  esperado = {},
  detectado = {},
  exigirCimento50kg = false,
} = {}) {
  const erros = [];
  const ct = String(contentType || '').toLowerCase();

  if (portal === 'atual') {
    if (ct && !ct.includes('application/pdf')) {
      erros.push(`Content-Type inesperado no portal atual: "${contentType}" (esperado application/pdf)`);
    }
  } else if (portal === 'memoria') {
    if (ct && !ct.includes('xml') && !ct.includes('html') && !ct.includes('text/plain')) {
      erros.push(`Content-Type inesperado no portal memoria: "${contentType}" (esperado xml/html)`);
    }
  }

  if (esperado.estado && detectado.estado) {
    if (String(esperado.estado).toUpperCase() !== String(detectado.estado).toUpperCase()) {
      erros.push(`UF divergente: esperado ${esperado.estado}, detectado ${detectado.estado}`);
    }
  } else if (esperado.estado && !detectado.estado) {
    erros.push(`UF não detectada no cabeçalho (esperado ${esperado.estado})`);
  }

  if (esperado.mes != null && detectado.mes != null) {
    if (Number(esperado.mes) !== Number(detectado.mes)) {
      erros.push(`Mês divergente: esperado ${esperado.mes}, detectado ${detectado.mes}`);
    }
  } else if (esperado.mes != null && detectado.mes == null) {
    erros.push(`Mês não detectado no cabeçalho (esperado ${esperado.mes})`);
  }

  if (esperado.ano != null && detectado.ano != null) {
    if (Number(esperado.ano) !== Number(detectado.ano)) {
      erros.push(`Ano divergente: esperado ${esperado.ano}, detectado ${detectado.ano}`);
    }
  } else if (esperado.ano != null && detectado.ano == null) {
    erros.push(`Ano não detectado no cabeçalho (esperado ${esperado.ano})`);
  }

  if (esperado.desonerado !== undefined && detectado.desonerado !== undefined) {
    if (Boolean(esperado.desonerado) !== Boolean(detectado.desonerado)) {
      erros.push(`Modalidade desoneração divergente: esperado ${esperado.desonerado}, detectado ${detectado.desonerado}`);
    }
  }

  if (esperado.modalidade && detectado.modalidade) {
    if (String(esperado.modalidade).toUpperCase() !== String(detectado.modalidade).toUpperCase()) {
      erros.push(`Modalidade MO divergente: esperado ${esperado.modalidade}, detectado ${detectado.modalidade}`);
    }
  }

  if (exigirCimento50kg && detectado.cimento50kg === false) {
    erros.push('Cimento não está padronizado em 50 kg no cabeçalho do relatório');
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 2a — Completude CUB (Relatório 5 / Composição / Desonerado)
 */
function validarCompletudeCub(valores, { minProjetos = 16, ancoras = PROJETOS_ANCORA_CUB } = {}) {
  const erros = [];
  if (!Array.isArray(valores) || valores.length === 0) {
    return { ok: false, erros: ['Tabela CUB vazia (nenhum projeto encontrado)'] };
  }

  const codigos = new Set(valores.map((v) => String(v.codigo || '').trim().toUpperCase()));
  const ancorasFaltantes = ancoras.filter((a) => !codigos.has(a));
  if (ancorasFaltantes.length > 0) {
    erros.push(`Projetos-âncora ausentes: ${ancorasFaltantes.join(', ')}`);
  }

  if (valores.length < minProjetos) {
    erros.push(`Completude insuficiente: ${valores.length} projetos (mínimo exigido: ${minProjetos})`);
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 2b — Completude dos 29 Insumos + validação de unidades críticas
 */
function validarCompletudeInsumos(itens) {
  const erros = [];
  if (!Array.isArray(itens) || itens.length === 0) {
    return { ok: false, erros: ['Tabela de insumos vazia'] };
  }

  const porCodigo = new Map();
  for (const it of itens) {
    const cod = Number(it.codigo);
    if (Number.isInteger(cod)) porCodigo.set(cod, it);
  }

  const faltantes = [];
  for (let c = 1; c <= 29; c++) {
    if (!porCodigo.has(c)) faltantes.push(c);
  }
  if (faltantes.length > 0) {
    erros.push(`Insumos ausentes (${faltantes.length}): códigos ${faltantes.join(', ')}`);
  }

  // Unidades críticas (quando o parser fornece `unidade`)
  const cimento = porCodigo.get(4);
  if (cimento && cimento.unidade != null && String(cimento.unidade).trim() !== '') {
    const u = normalizarUnidade(cimento.unidade).replace(/\s+/g, '');
    if (u !== '50kg') {
      erros.push(`Unidade inválida para Cimento (item 4): "${cimento.unidade}" (esperado "50 kg")`);
    }
  }

  for (const codMo of [26, 27, 28]) {
    const itemMo = porCodigo.get(codMo);
    if (itemMo && itemMo.unidade != null && String(itemMo.unidade).trim() !== '') {
      const u = normalizarUnidade(itemMo.unidade);
      if (!u.startsWith('h')) {
        erros.push(`Unidade inválida para item ${codMo}: "${itemMo.unidade}" (esperado iniciar com "h")`);
      }
    }
  }

  const betoneira = porCodigo.get(29);
  if (betoneira && betoneira.unidade != null && String(betoneira.unidade).trim() !== '') {
    const u = normalizarUnidade(betoneira.unidade);
    if (u !== 'dia') {
      erros.push(`Unidade inválida para Betoneira (item 29): "${betoneira.unidade}" (esperado "dia")`);
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 3 — Lei Matemática das 4 Parcelas
 * Exige |materiais + maoDeObra + despesasAdministrativas + equipamentos - cubTotal| <= tolerancia
 */
function validarSomaParcelasCub(valores, { possuiComposicao = true, tolerancia = 0.05 } = {}) {
  const erros = [];
  if (!Array.isArray(valores)) {
    return { ok: false, erros: ['Valores CUB inválidos'] };
  }

  for (const v of valores) {
    const temComp = v.possuiComposicao !== undefined ? Boolean(v.possuiComposicao) : Boolean(possuiComposicao);
    if (!temComp) continue;

    const mat = Number(v.materiais);
    const mo = Number(v.maoDeObra);
    const da = Number(v.despesasAdministrativas);
    const eq = Number(v.equipamentos);
    const total = Number(v.cubTotal);

    if (![mat, mo, da, eq, total].every(Number.isFinite)) {
      erros.push(`${v.codigo}: valor numérico inválido nas parcelas do CUB`);
      continue;
    }

    const soma = round2(mat + mo + da + eq);
    const diff = Math.abs(soma - round2(total));
    if (diff > tolerancia + 1e-9) {
      erros.push(
        `${v.codigo}: soma das 4 parcelas (${soma.toFixed(2)}) diverge do CUB total (${total.toFixed(2)}), diferença ${diff.toFixed(2)} > ${tolerancia.toFixed(2)}`
      );
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 4a — Faixas e Proporções Plausíveis CUB
 */
function validarFaixasEProporcoesCub(
  valores,
  { possuiComposicao = true, minTotal = 300, maxTotal = 20000 } = {}
) {
  const erros = [];
  if (!Array.isArray(valores)) {
    return { ok: false, erros: ['Valores CUB inválidos'] };
  }

  for (const v of valores) {
    const temComp = v.possuiComposicao !== undefined ? Boolean(v.possuiComposicao) : Boolean(possuiComposicao);
    const total = Number(v.cubTotal);
    if (!Number.isFinite(total) || total <= 0) {
      erros.push(`${v.codigo}: cubTotal inválido (${v.cubTotal})`);
      continue;
    }
    if (total < minTotal || total > maxTotal) {
      erros.push(`${v.codigo}: cubTotal fora da faixa plausível [${minTotal}, ${maxTotal}]: ${total.toFixed(2)}`);
    }

    if (temComp) {
      const mat = Number(v.materiais);
      const mo = Number(v.maoDeObra);
      const da = Number(v.despesasAdministrativas);
      const eq = Number(v.equipamentos);
      if (mat < 0 || mo < 0 || da < 0 || eq < 0) {
        erros.push(`${v.codigo}: parcela negativa detectada`);
      }
      if (mat <= 0) {
        erros.push(`${v.codigo}: parcela Materiais deve ser > 0 (recebido ${mat})`);
      }
      if (mo <= 0) {
        erros.push(`${v.codigo}: parcela Mão de Obra deve ser > 0 (recebido ${mo})`);
      }
      if (eq > mat) {
        erros.push(`${v.codigo}: proporção absurda — Equipamentos (${eq.toFixed(2)}) > Materiais (${mat.toFixed(2)})`);
      }
      if (da > mat) {
        erros.push(`${v.codigo}: proporção absurda — Desp. Adm. (${da.toFixed(2)}) > Materiais (${mat.toFixed(2)})`);
      }
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 4b — Faixas Plausíveis dos 29 Insumos
 */
function validarFaixasInsumos(itens, { minPreco = 0.01, maxPreco = 50000 } = {}) {
  const erros = [];
  if (!Array.isArray(itens)) {
    return { ok: false, erros: ['Lista de insumos inválida'] };
  }

  for (const it of itens) {
    const cod = Number(it.codigo);
    const preco = Number(it.precoMediano);
    if (!Number.isFinite(preco) || preco <= 0) {
      erros.push(`Insumo ${cod}: preço mediano inválido (${it.precoMediano})`);
      continue;
    }
    if (preco < minPreco || preco > maxPreco) {
      erros.push(`Insumo ${cod}: preço fora da faixa plausível [${minPreco}, ${maxPreco}]: ${preco.toFixed(2)}`);
    }
    // Faixa específica do Cimento CP-32 II saco 50 kg (2008–2026+)
    if (cod === 4 && (preco < 5 || preco > 300)) {
      erros.push(`Insumo 4 (Cimento 50 kg): preço suspeito ${preco.toFixed(2)} (esperado entre R$ 5 e R$ 300)`);
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 5a — Detector de Salto Anômalo CUB (> ±25% em 1 mês)
 */
function validarSaltoAnomaloCub(valoresAtuais, valoresAnteriores, { maxVariacao = 0.25 } = {}) {
  const erros = [];
  if (!Array.isArray(valoresAnteriores) || valoresAnteriores.length === 0) {
    return { ok: true, erros: [] };
  }

  const mapaAnt = new Map(
    valoresAnteriores.map((v) => [String(v.codigo || '').trim().toUpperCase(), Number(v.cubTotal)])
  );

  for (const atual of valoresAtuais) {
    const cod = String(atual.codigo || '').trim().toUpperCase();
    const antTotal = mapaAnt.get(cod);
    const novoTotal = Number(atual.cubTotal);
    if (!Number.isFinite(antTotal) || antTotal <= 0 || !Number.isFinite(novoTotal)) continue;

    const varRel = Math.abs(novoTotal - antTotal) / antTotal;
    if (varRel > maxVariacao) {
      const pct = ((novoTotal - antTotal) / antTotal) * 100;
      erros.push(
        `${cod}: salto anômalo de ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% (anterior ${antTotal.toFixed(2)} → atual ${novoTotal.toFixed(2)}, limite ±${(maxVariacao * 100).toFixed(0)}%)`
      );
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 5b — Detector de Salto Anômalo nos 29 Insumos (> ±60% em 1 mês)
 */
function validarSaltoAnomaloInsumos(itensAtuais, itensAnteriores, { maxVariacao = 0.60 } = {}) {
  const erros = [];
  if (!Array.isArray(itensAnteriores) || itensAnteriores.length === 0) {
    return { ok: true, erros: [] };
  }

  const mapaAnt = new Map();
  for (const it of itensAnteriores) {
    const chave = `${Number(it.codigo)}|${String(it.modalidade || '').toUpperCase()}`;
    mapaAnt.set(chave, Number(it.precoMediano));
  }

  for (const atual of itensAtuais) {
    const cod = Number(atual.codigo);
    const mod = String(atual.modalidade || '').toUpperCase();
    let antPreco = mapaAnt.get(`${cod}|${mod}`);
    if (!Number.isFinite(antPreco)) {
      // Fallback para mesma chave ignorando modalidade quando comparando formatos brutos
      const fallback = itensAnteriores.find((x) => Number(x.codigo) === cod);
      antPreco = fallback ? Number(fallback.precoMediano) : NaN;
    }
    const novoPreco = Number(atual.precoMediano);
    if (!Number.isFinite(antPreco) || antPreco <= 0 || !Number.isFinite(novoPreco)) continue;

    const varRel = Math.abs(novoPreco - antPreco) / antPreco;
    if (varRel > maxVariacao) {
      const pct = ((novoPreco - antPreco) / antPreco) * 100;
      erros.push(
        `Insumo ${cod}: salto anômalo de ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% (anterior ${antPreco.toFixed(2)} → atual ${novoPreco.toFixed(2)}, limite ±${(maxVariacao * 100).toFixed(0)}%)`
      );
    }
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Trava 6 — Disjuntor Geral (Circuit Breaker)
 * Dispara se mais de 30% dos estados falharem na mesma execução.
 */
function avaliarDisjuntorGeral({ totalEstados, estadosComFalha, limiteTaxa = 0.30 } = {}) {
  const total = Number(totalEstados) || 0;
  const falhas = Number(estadosComFalha) || 0;
  if (total <= 0) {
    return { disparado: false, taxaFalha: 0, motivo: null };
  }
  const taxaFalha = falhas / total;
  const disparado = taxaFalha > limiteTaxa;
  return {
    disparado,
    taxaFalha: Math.round(taxaFalha * 10000) / 10000,
    motivo: disparado
      ? `Disjuntor geral disparado: ${falhas}/${total} estados falharam (${(taxaFalha * 100).toFixed(1)}% > ${(limiteTaxa * 100).toFixed(0)}%). Publicação abortada.`
      : null,
  };
}

/**
 * Validação composta (Travas 1–5) para uma tabela CUB.
 */
function validarTabelaCubCompleta(tabela, opts = {}) {
  const erros = [];
  const possuiComposicao = tabela.possuiComposicao !== undefined ? Boolean(tabela.possuiComposicao) : true;

  if (opts.resposta) {
    const t1 = validarRespostaECabecalhoCub(opts.resposta);
    if (!t1.ok) erros.push(...t1.erros.map((e) => `[Trava 1] ${e}`));
  }

  const t2 = validarCompletudeCub(tabela.valores, {
    minProjetos: opts.minProjetos ?? 16,
    ancoras: opts.ancoras ?? PROJETOS_ANCORA_CUB,
  });
  if (!t2.ok) erros.push(...t2.erros.map((e) => `[Trava 2] ${e}`));

  const t3 = validarSomaParcelasCub(tabela.valores, { possuiComposicao });
  if (!t3.ok) erros.push(...t3.erros.map((e) => `[Trava 3] ${e}`));

  const t4 = validarFaixasEProporcoesCub(tabela.valores, { possuiComposicao });
  if (!t4.ok) erros.push(...t4.erros.map((e) => `[Trava 4] ${e}`));

  if (opts.valoresAnteriores) {
    const t5 = validarSaltoAnomaloCub(tabela.valores, opts.valoresAnteriores, {
      maxVariacao: opts.maxVariacao ?? 0.25,
    });
    if (!t5.ok) erros.push(...t5.erros.map((e) => `[Trava 5] ${e}`));
  }

  return { ok: erros.length === 0, erros };
}

/**
 * Validação composta (Travas 1, 2, 4, 5) para uma tabela de 29 insumos CUB.
 */
function validarTabelaInsumosCompleta(tabela, opts = {}) {
  const erros = [];

  if (opts.resposta) {
    const t1 = validarRespostaECabecalhoCub({ ...opts.resposta, exigirCimento50kg: true });
    if (!t1.ok) erros.push(...t1.erros.map((e) => `[Trava 1] ${e}`));
  }

  const t2 = validarCompletudeInsumos(tabela.itens);
  if (!t2.ok) erros.push(...t2.erros.map((e) => `[Trava 2] ${e}`));

  const t4 = validarFaixasInsumos(tabela.itens);
  if (!t4.ok) erros.push(...t4.erros.map((e) => `[Trava 4] ${e}`));

  if (opts.itensAnteriores) {
    const t5 = validarSaltoAnomaloInsumos(tabela.itens, opts.itensAnteriores, {
      maxVariacao: opts.maxVariacao ?? 0.60,
    });
    if (!t5.ok) erros.push(...t5.erros.map((e) => `[Trava 5] ${e}`));
  }

  return { ok: erros.length === 0, erros };
}

module.exports = {
  PROJETOS_ANCORA_CUB,
  validarRespostaECabecalhoCub,
  validarCompletudeCub,
  validarCompletudeInsumos,
  validarSomaParcelasCub,
  validarFaixasEProporcoesCub,
  validarFaixasInsumos,
  validarSaltoAnomaloCub,
  validarSaltoAnomaloInsumos,
  avaliarDisjuntorGeral,
  validarTabelaCubCompleta,
  validarTabelaInsumosCompleta,
};
