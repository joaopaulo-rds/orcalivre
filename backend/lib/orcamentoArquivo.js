'use strict';
// lib/orcamentoArquivo.js — Especificação, montagem e validação do formato .orcalivre

const { TIPOS_OBRA } = require('./config');
const { normalizarBaseOrigem, resolverBaseOrigemItem } = require('./baseOrigem');

const FORMATO_ARQUIVO = 'orcalivre-orcamento';
const VERSAO_SCHEMA = 1;
const MAX_ARQUIVO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ITENS = 50000;
const MAX_BDI_JSON_BYTES = 5120;

const ESTADOS_BR_VALIDOS = new Set([
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN',
  'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]);

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toIsoOrNull(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function limparTexto(valor, maxLen = 4000) {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

/**
 * Gera o nome padrão `<nome-sanitizado>-<numero>.orcalivre`.
 */
function gerarNomeArquivoOrcamento(nome, numeroOrcamento) {
  const slug = String(nome || 'orcamento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'orcamento';

  if (numeroOrcamento) {
    const num = String(numeroOrcamento)
      .replace(/[^a-zA-Z0-9-]/g, '')
      .slice(0, 30);
    if (num) return `${slug}-${num}.orcalivre`;
  }
  return `${slug}.orcalivre`;
}

function inferirOrigemItem(item) {
  if (item.nivel !== 3) return null;
  return resolverBaseOrigemItem(item);
}

/**
 * Monta o payload estruturado `.orcalivre` (versaoSchema: 1).
 */
function montarArquivoOrcamento({ orcamento, cliente = null, itens = [], basePropria = [], cronograma = [] }) {
  const itensOrdenados = [...itens].sort((a, b) => {
    if (a.nivel !== b.nivel) return a.nivel - b.nivel;
    return (a.ordem ?? 0) - (b.ordem ?? 0);
  });

  const mapaItemRef = new Map();
  itensOrdenados.forEach((item, idx) => {
    mapaItemRef.set(item.id, `item-${idx + 1}`);
  });

  const itensExportados = itensOrdenados.map((item) => {
    const baseResolvida = inferirOrigemItem(item);
    return {
      refId: mapaItemRef.get(item.id),
      parentRefId: item.parentId ? (mapaItemRef.get(item.parentId) ?? null) : null,
      ordem: Number(item.ordem ?? 0),
      nivel: Number(item.nivel),
      codigo: item.codigo ?? null,
      baseOrigem: baseResolvida,
      origem: baseResolvida,
      descricao: String(item.descricao || ''),
      unidade: item.unidade ?? null,
      quantidade: toNumberOrNull(item.quantidade),
      precoUnitario: toNumberOrNull(item.precoUnitario),
      total: toNumberOrNull(item.total),
    };
  });

  const basePropriaExportada = (basePropria || []).map((comp) => ({
    codigoOriginal: String(comp.codigo || ''),
    descricao: String(comp.descricao || ''),
    unidade: String(comp.unidade || ''),
    precoUnitario: Number(comp.precoUnitario ?? 0),
    observacoes: comp.observacoes ?? null,
    insumos: (comp.insumos || []).map((ins) => ({
      codigo: ins.codigo ?? null,
      tipo: String(ins.tipo || 'MATERIAL'),
      descricao: String(ins.descricao || ''),
      unidade: String(ins.unidade || ''),
      coeficiente: Number(ins.coeficiente ?? 1),
      precoUnitario: Number(ins.precoUnitario ?? 0),
    })),
  }));

  const cronogramaOrdenado = [...(cronograma || [])].sort((a, b) => {
    if (a.nivel !== b.nivel) return a.nivel - b.nivel;
    return (a.ordem ?? 0) - (b.ordem ?? 0);
  });

  const mapaTarefaRef = new Map();
  cronogramaOrdenado.forEach((t, idx) => {
    mapaTarefaRef.set(t.id, `tarefa-${idx + 1}`);
  });

  const cronogramaExportado = cronogramaOrdenado.map((t) => ({
    refId: mapaTarefaRef.get(t.id),
    parentRefId: t.parentId ? (mapaTarefaRef.get(t.parentId) ?? null) : null,
    ordem: Number(t.ordem ?? 0),
    nivel: Number(t.nivel),
    nome: String(t.nome || ''),
    codigoSinapi: t.codigoSinapi ?? null,
    unidade: t.unidade ?? null,
    quantidade: toNumberOrNull(t.quantidade),
    horasTotaisMO: toNumberOrNull(t.horasTotaisMO),
    jornadaHoras: toNumberOrNull(t.jornadaHoras),
    duracaoDias: toNumberOrNull(t.duracaoDias),
    dataInicio: toIsoOrNull(t.dataInicio),
    dataFim: toIsoOrNull(t.dataFim),
    percentualConcluido: Number(t.percentConcluido ?? 0),
    predecessoras: t.predecessoras ?? null,
    equipeJson: t.equipe ?? null,
  }));

  const totalSemBdi = toNumberOrNull(orcamento.totalSemBdi) ?? 0;
  const totalComBdi = toNumberOrNull(orcamento.totalComBdi) ?? 0;

  return {
    formato: FORMATO_ARQUIVO,
    versaoSchema: VERSAO_SCHEMA,
    exportadoEm: new Date().toISOString(),
    orcamento: {
      nome: String(orcamento.nome || ''),
      tipoObra: orcamento.tipoObra || 'NAO_DEFINIDO',
      estado: orcamento.estado ?? null,
      desonerado: Boolean(orcamento.desonerado),
      bdiPercentual: toNumberOrNull(orcamento.bdiPercentual),
      bdiDetalhesJson: orcamento.bdiDetalhesJson ?? null,
      areaM2: toNumberOrNull(orcamento.areaM2),
      enderecoObra: orcamento.enderecoObra ?? null,
      mesReferenceSinapi: orcamento.mesReferenceSinapi ?? null,
      anoReferenceSinapi: orcamento.anoReferenceSinapi ?? null,
      mesReferenceGoinfra: orcamento.mesReferenceGoinfra ?? null,
      anoReferenceGoinfra: orcamento.anoReferenceGoinfra ?? null,
      observacoes: orcamento.observacoes ?? null,
      validadeDias: orcamento.validadeDias ?? 30,
      condicoesPagamento: orcamento.condicoesPagamento ?? null,
      prazoExecucao: orcamento.prazoExecucao ?? null,
      numeroOrcamentoOriginal: orcamento.numeroOrcamento ?? null,
      totalSemBdi,
      totalComBdi,
    },
    cliente: cliente
      ? {
          nome: String(cliente.nome || ''),
          cnpjCpf: cliente.cnpjCpf ?? null,
          email: cliente.email ?? null,
          telefone: cliente.telefone ?? null,
          celular: cliente.celular ?? null,
          endereco: cliente.endereco ?? null,
          tipoObra: cliente.tipoObra || 'NAO_DEFINIDO',
        }
      : null,
    itens: itensExportados,
    basePropria: basePropriaExportada,
    cronograma: cronogramaExportado,
  };
}

function validarNumeroOpcional(valor, nomeCampo) {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: true, value: null };
  }
  if (typeof valor !== 'number' && typeof valor !== 'string') {
    return { ok: false, error: `Campo "${nomeCampo}" deve ser numérico.` };
  }
  const n = Number(valor);
  if (!Number.isFinite(n)) {
    return { ok: false, error: `Campo "${nomeCampo}" contém um valor numérico inválido.` };
  }
  return { ok: true, value: n };
}

function validarInteiroOpcional(valor, min, max, nomeCampo) {
  const num = validarNumeroOpcional(valor, nomeCampo);
  if (!num.ok) return num;
  if (num.value === null) return { ok: true, value: null };
  if (!Number.isInteger(num.value) || num.value < min || num.value > max) {
    return { ok: false, error: `Campo "${nomeCampo}" deve ser um número inteiro entre ${min} e ${max}.` };
  }
  return { ok: true, value: num.value };
}

function validarDataOpcional(valor, nomeCampo) {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: true, value: null };
  }
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) {
    return { ok: false, error: `Campo "${nomeCampo}" contém uma data inválida.` };
  }
  return { ok: true, value: d };
}

function detectarCiclo(mapaPais) {
  for (const refId of mapaPais.keys()) {
    const visitados = new Set();
    let atual = refId;
    while (atual !== null && atual !== undefined) {
      if (visitados.has(atual)) return refId;
      visitados.add(atual);
      atual = mapaPais.has(atual) ? mapaPais.get(atual) : null;
    }
  }
  return null;
}

/**
 * Valida rigorosamente um payload `.orcalivre` e devolve os dados normalizados.
 */
function validarArquivoOrcamento(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Arquivo inválido: o conteúdo deve ser um objeto JSON válido.' };
  }

  if (payload.formato !== FORMATO_ARQUIVO) {
    return {
      ok: false,
      error: `Formato de arquivo inválido. Esperado "${FORMATO_ARQUIVO}".`,
    };
  }

  if (payload.versaoSchema !== VERSAO_SCHEMA) {
    return {
      ok: false,
      error: `Versão de schema não suportada (${String(payload.versaoSchema)}). Este aplicativo suporta apenas a versão ${VERSAO_SCHEMA}.`,
    };
  }

  // ── Orçamento ─────────────────────────────────────────────
  const orcRaw = payload.orcamento;
  if (!orcRaw || typeof orcRaw !== 'object' || Array.isArray(orcRaw)) {
    return { ok: false, error: 'Arquivo inválido: bloco "orcamento" ausente ou malformado.' };
  }

  const nomeOrc = typeof orcRaw.nome === 'string' ? orcRaw.nome.trim() : '';
  if (!nomeOrc) {
    return { ok: false, error: 'Arquivo inválido: nome do orçamento não pode estar vazio.' };
  }

  const tipoObraRaw = orcRaw.tipoObra ? String(orcRaw.tipoObra).trim().toUpperCase() : 'NAO_DEFINIDO';
  if (!TIPOS_OBRA.includes(tipoObraRaw)) {
    return { ok: false, error: `Tipo de obra inválido: "${tipoObraRaw}".` };
  }

  let estadoNorm = null;
  if (orcRaw.estado !== undefined && orcRaw.estado !== null && String(orcRaw.estado).trim() !== '') {
    const uf = String(orcRaw.estado).trim().toUpperCase();
    if (!ESTADOS_BR_VALIDOS.has(uf)) {
      return { ok: false, error: `UF inválida no orçamento: "${uf}".` };
    }
    estadoNorm = uf;
  }

  const bdiVal = validarNumeroOpcional(orcRaw.bdiPercentual, 'orcamento.bdiPercentual');
  if (!bdiVal.ok) return bdiVal;
  if (bdiVal.value !== null && (bdiVal.value < 0 || bdiVal.value > 200)) {
    return { ok: false, error: 'Percentual de BDI deve estar entre 0 e 200.' };
  }

  let bdiDetalhesJson = null;
  if (orcRaw.bdiDetalhesJson !== undefined && orcRaw.bdiDetalhesJson !== null && orcRaw.bdiDetalhesJson !== '') {
    if (typeof orcRaw.bdiDetalhesJson !== 'string') {
      return { ok: false, error: 'Campo "orcamento.bdiDetalhesJson" deve ser uma string JSON ou null.' };
    }
    if (Buffer.byteLength(orcRaw.bdiDetalhesJson, 'utf8') > MAX_BDI_JSON_BYTES) {
      return { ok: false, error: 'Campo "orcamento.bdiDetalhesJson" excede o limite de 5 KB.' };
    }
    try {
      const parsedBdi = JSON.parse(orcRaw.bdiDetalhesJson);
      if (!parsedBdi || typeof parsedBdi !== 'object' || Array.isArray(parsedBdi)) {
        return { ok: false, error: 'Campo "orcamento.bdiDetalhesJson" deve conter um objeto JSON válido.' };
      }
      bdiDetalhesJson = orcRaw.bdiDetalhesJson;
    } catch {
      return { ok: false, error: 'Campo "orcamento.bdiDetalhesJson" contém JSON inválido.' };
    }
  }

  const areaVal = validarNumeroOpcional(orcRaw.areaM2, 'orcamento.areaM2');
  if (!areaVal.ok) return areaVal;
  if (areaVal.value !== null && areaVal.value < 0) {
    return { ok: false, error: 'Área da obra (areaM2) não pode ser negativa.' };
  }

  const validadeVal = orcRaw.validadeDias === undefined
    ? { ok: true, value: 30 }
    : validarInteiroOpcional(orcRaw.validadeDias, 1, 3650, 'orcamento.validadeDias');
  if (!validadeVal.ok) return validadeVal;

  const mesSinapiVal = validarInteiroOpcional(orcRaw.mesReferenceSinapi, 1, 12, 'orcamento.mesReferenceSinapi');
  if (!mesSinapiVal.ok) return mesSinapiVal;

  const anoSinapiVal = validarInteiroOpcional(orcRaw.anoReferenceSinapi, 1990, 2100, 'orcamento.anoReferenceSinapi');
  if (!anoSinapiVal.ok) return anoSinapiVal;

  const mesGoinfraVal = validarInteiroOpcional(orcRaw.mesReferenceGoinfra, 1, 12, 'orcamento.mesReferenceGoinfra');
  if (!mesGoinfraVal.ok) return mesGoinfraVal;

  const anoGoinfraVal = validarInteiroOpcional(orcRaw.anoReferenceGoinfra, 1990, 2100, 'orcamento.anoReferenceGoinfra');
  if (!anoGoinfraVal.ok) return anoGoinfraVal;

  const desonerado = orcRaw.desonerado === undefined ? true : Boolean(orcRaw.desonerado);

  const orcamentoNorm = {
    nome: nomeOrc.slice(0, 300),
    tipoObra: tipoObraRaw,
    estado: estadoNorm,
    desonerado,
    bdiPercentual: bdiVal.value,
    bdiDetalhesJson,
    areaM2: areaVal.value,
    enderecoObra: limparTexto(orcRaw.enderecoObra, 500),
    mesReferenceSinapi: mesSinapiVal.value,
    anoReferenceSinapi: anoSinapiVal.value,
    mesReferenceGoinfra: mesGoinfraVal.value,
    anoReferenceGoinfra: anoGoinfraVal.value,
    observacoes: limparTexto(orcRaw.observacoes, 8000),
    validadeDias: validadeVal.value,
    condicoesPagamento: limparTexto(orcRaw.condicoesPagamento, 500),
    prazoExecucao: limparTexto(orcRaw.prazoExecucao, 200),
  };

  // ── Cliente ───────────────────────────────────────────────
  let clienteNorm = null;
  if (payload.cliente !== undefined && payload.cliente !== null) {
    if (typeof payload.cliente !== 'object' || Array.isArray(payload.cliente)) {
      return { ok: false, error: 'Arquivo inválido: bloco "cliente" deve ser um objeto ou null.' };
    }
    const nomeCli = typeof payload.cliente.nome === 'string' ? payload.cliente.nome.trim() : '';
    if (!nomeCli) {
      return { ok: false, error: 'Arquivo inválido: nome do cliente não pode estar vazio.' };
    }
    const tipoObraCli = payload.cliente.tipoObra
      ? String(payload.cliente.tipoObra).trim().toUpperCase()
      : 'NAO_DEFINIDO';
    if (!TIPOS_OBRA.includes(tipoObraCli)) {
      return { ok: false, error: `Tipo de obra do cliente inválido: "${tipoObraCli}".` };
    }
    clienteNorm = {
      nome: nomeCli.slice(0, 300),
      cnpjCpf: limparTexto(payload.cliente.cnpjCpf, 40),
      email: limparTexto(payload.cliente.email, 200),
      telefone: limparTexto(payload.cliente.telefone, 40),
      celular: limparTexto(payload.cliente.celular, 40),
      endereco: limparTexto(payload.cliente.endereco, 500),
      tipoObra: tipoObraCli,
    };
  }

  // ── Itens do Orçamento ────────────────────────────────────
  if (!Array.isArray(payload.itens)) {
    return { ok: false, error: 'Arquivo inválido: bloco "itens" deve ser um array.' };
  }
  if (payload.itens.length > MAX_ITENS) {
    return { ok: false, error: `Arquivo excede o limite máximo de ${MAX_ITENS} itens.` };
  }

  const refIdsItens = new Map(); // refId -> nivel
  const paisItens = new Map();   // refId -> parentRefId
  const itensNorm = [];

  for (let i = 0; i < payload.itens.length; i++) {
    const it = payload.itens[i];
    if (!it || typeof it !== 'object' || Array.isArray(it)) {
      return { ok: false, error: `Item #${i + 1} inválido.` };
    }
    const refId = typeof it.refId === 'string' ? it.refId.trim() : '';
    if (!refId) {
      return { ok: false, error: `Item #${i + 1} sem "refId" válido.` };
    }
    if (refIdsItens.has(refId)) {
      return { ok: false, error: `Identificador "refId" duplicado nos itens: "${refId}".` };
    }

    const parentRefId = it.parentRefId === undefined || it.parentRefId === null || it.parentRefId === ''
      ? null
      : (typeof it.parentRefId === 'string' ? it.parentRefId.trim() : Symbol('invalido'));
    if (typeof parentRefId === 'symbol') {
      return { ok: false, error: `Item "${refId}" possui "parentRefId" inválido.` };
    }

    const nivel = Number(it.nivel);
    if (!Number.isInteger(nivel) || ![1, 2, 3].includes(nivel)) {
      return { ok: false, error: `Item "${refId}" possui nível inválido (${String(it.nivel)}). Esperado 1, 2 ou 3.` };
    }

    const ordem = it.ordem === undefined ? 0 : Number(it.ordem);
    if (!Number.isInteger(ordem) || ordem < 0) {
      return { ok: false, error: `Item "${refId}" possui ordem inválida (${String(it.ordem)}).` };
    }

    const descricao = typeof it.descricao === 'string' ? it.descricao.trim() : '';
    if (!descricao) {
      return { ok: false, error: `Item "${refId}" está sem descrição.` };
    }

    const qtdVal = validarNumeroOpcional(it.quantidade, `itens[${i}].quantidade`);
    if (!qtdVal.ok) return qtdVal;

    const pUnitVal = validarNumeroOpcional(it.precoUnitario, `itens[${i}].precoUnitario`);
    if (!pUnitVal.ok) return pUnitVal;

    const totalVal = validarNumeroOpcional(it.total, `itens[${i}].total`);
    if (!totalVal.ok) return totalVal;

    const codigoLimpo = limparTexto(it.codigo, 100);
    let baseOrigemNorm = null;
    if (nivel === 3) {
      if (it.baseOrigem !== undefined && it.baseOrigem !== null && String(it.baseOrigem).trim() !== '') {
        baseOrigemNorm = normalizarBaseOrigem(it.baseOrigem);
        if (!baseOrigemNorm) {
          return { ok: false, error: `Item "${refId}" possui "baseOrigem" inválida.` };
        }
      } else {
        baseOrigemNorm = normalizarBaseOrigem(it.origem) ?? resolverBaseOrigemItem({ codigo: codigoLimpo });
      }
    }

    refIdsItens.set(refId, nivel);
    paisItens.set(refId, parentRefId);

    itensNorm.push({
      refId,
      parentRefId,
      ordem,
      nivel,
      codigo: codigoLimpo,
      baseOrigem: baseOrigemNorm,
      origem: limparTexto(it.origem, 40) ?? baseOrigemNorm,
      descricao: descricao.slice(0, 2000),
      unidade: limparTexto(it.unidade, 30),
      quantidade: qtdVal.value,
      precoUnitario: pUnitVal.value,
      total: totalVal.value,
    });
  }

  // Integridade referencial, ciclos e hierarquia dos itens
  for (const it of itensNorm) {
    if (it.parentRefId !== null) {
      if (it.parentRefId === it.refId) {
        return { ok: false, error: `Item "${it.refId}" não pode ser pai de si mesmo.` };
      }
      if (!refIdsItens.has(it.parentRefId)) {
        return { ok: false, error: `Item "${it.refId}" referencia parentRefId inexistente: "${it.parentRefId}".` };
      }
      const nivelPai = refIdsItens.get(it.parentRefId);
      if (it.nivel === 1) {
        return { ok: false, error: `Capítulo (nível 1) "${it.refId}" não pode ter parentRefId.` };
      }
      if (it.nivel === 2 && nivelPai !== 1) {
        return { ok: false, error: `Grupo (nível 2) "${it.refId}" deve ter pai de nível 1.` };
      }
      if (it.nivel === 3 && nivelPai !== 1 && nivelPai !== 2) {
        return { ok: false, error: `Item (nível 3) "${it.refId}" deve ter pai de nível 1 ou 2.` };
      }
    }
  }

  const cicloItem = detectarCiclo(paisItens);
  if (cicloItem) {
    return { ok: false, error: `Referência circular detectada na hierarquia de itens ("${cicloItem}").` };
  }

  // ── Base Própria ──────────────────────────────────────────
  const bpRaw = payload.basePropria === undefined || payload.basePropria === null ? [] : payload.basePropria;
  if (!Array.isArray(bpRaw)) {
    return { ok: false, error: 'Arquivo inválido: bloco "basePropria" deve ser um array.' };
  }

  const basePropriaNorm = [];
  for (let i = 0; i < bpRaw.length; i++) {
    const comp = bpRaw[i];
    if (!comp || typeof comp !== 'object' || Array.isArray(comp)) {
      return { ok: false, error: `Composição da Base Própria #${i + 1} inválida.` };
    }
    const codigoOriginal = typeof comp.codigoOriginal === 'string' && comp.codigoOriginal.trim()
      ? comp.codigoOriginal.trim()
      : (typeof comp.codigo === 'string' ? comp.codigo.trim() : '');
    if (!codigoOriginal) {
      return { ok: false, error: `Composição da Base Própria #${i + 1} sem código original.` };
    }
    const descricao = typeof comp.descricao === 'string' ? comp.descricao.trim() : '';
    if (!descricao) {
      return { ok: false, error: `Composição própria "${codigoOriginal}" está sem descrição.` };
    }
    const unidade = typeof comp.unidade === 'string' ? comp.unidade.trim() : '';
    if (!unidade) {
      return { ok: false, error: `Composição própria "${codigoOriginal}" está sem unidade.` };
    }
    const pUnitComp = validarNumeroOpcional(comp.precoUnitario ?? 0, `basePropria[${i}].precoUnitario`);
    if (!pUnitComp.ok) return pUnitComp;
    if ((pUnitComp.value ?? 0) < 0) {
      return { ok: false, error: `Composição própria "${codigoOriginal}" possui preço unitário negativo.` };
    }

    const insumosRaw = comp.insumos === undefined || comp.insumos === null ? [] : comp.insumos;
    if (!Array.isArray(insumosRaw)) {
      return { ok: false, error: `Insumos da composição própria "${codigoOriginal}" devem ser um array.` };
    }

    const insumosNorm = [];
    for (let j = 0; j < insumosRaw.length; j++) {
      const ins = insumosRaw[j];
      if (!ins || typeof ins !== 'object' || Array.isArray(ins)) {
        return { ok: false, error: `Insumo #${j + 1} da composição própria "${codigoOriginal}" inválido.` };
      }
      const descIns = typeof ins.descricao === 'string' ? ins.descricao.trim() : '';
      if (!descIns) {
        return { ok: false, error: `Insumo #${j + 1} da composição própria "${codigoOriginal}" sem descrição.` };
      }
      const unidIns = typeof ins.unidade === 'string' ? ins.unidade.trim() : '';
      if (!unidIns) {
        return { ok: false, error: `Insumo #${j + 1} da composição própria "${codigoOriginal}" sem unidade.` };
      }
      const coefVal = validarNumeroOpcional(ins.coeficiente ?? 1, `basePropria[${i}].insumos[${j}].coeficiente`);
      if (!coefVal.ok) return coefVal;
      const pInsVal = validarNumeroOpcional(ins.precoUnitario ?? 0, `basePropria[${i}].insumos[${j}].precoUnitario`);
      if (!pInsVal.ok) return pInsVal;

      insumosNorm.push({
        codigo: limparTexto(ins.codigo, 100),
        tipo: limparTexto(ins.tipo, 40) || 'MATERIAL',
        descricao: descIns.slice(0, 1000),
        unidade: unidIns.slice(0, 30),
        coeficiente: coefVal.value ?? 1,
        precoUnitario: pInsVal.value ?? 0,
      });
    }

    basePropriaNorm.push({
      codigoOriginal: codigoOriginal.slice(0, 100),
      descricao: descricao.slice(0, 2000),
      unidade: unidade.slice(0, 30),
      precoUnitario: pUnitComp.value ?? 0,
      observacoes: limparTexto(comp.observacoes, 2000),
      insumos: insumosNorm,
    });
  }

  // ── Cronograma ────────────────────────────────────────────
  const cronRaw = payload.cronograma === undefined || payload.cronograma === null ? [] : payload.cronograma;
  if (!Array.isArray(cronRaw)) {
    return { ok: false, error: 'Arquivo inválido: bloco "cronograma" deve ser um array.' };
  }

  const refIdsTarefas = new Set();
  const paisTarefas = new Map();
  const cronogramaNorm = [];

  for (let i = 0; i < cronRaw.length; i++) {
    const t = cronRaw[i];
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      return { ok: false, error: `Tarefa do cronograma #${i + 1} inválida.` };
    }
    const refId = typeof t.refId === 'string' && t.refId.trim()
      ? t.refId.trim()
      : `tarefa-auto-${i + 1}`;
    if (refIdsTarefas.has(refId)) {
      return { ok: false, error: `Identificador "refId" duplicado no cronograma: "${refId}".` };
    }

    const parentRefId = t.parentRefId === undefined || t.parentRefId === null || t.parentRefId === ''
      ? null
      : (typeof t.parentRefId === 'string' ? t.parentRefId.trim() : Symbol('invalido'));
    if (typeof parentRefId === 'symbol') {
      return { ok: false, error: `Tarefa "${refId}" possui "parentRefId" inválido.` };
    }

    const nome = typeof t.nome === 'string' ? t.nome.trim() : '';
    if (!nome) {
      return { ok: false, error: `Tarefa do cronograma #${i + 1} está sem nome.` };
    }

    const nivel = Number(t.nivel);
    if (!Number.isInteger(nivel) || ![1, 2].includes(nivel)) {
      return { ok: false, error: `Tarefa "${nome}" possui nível inválido (${String(t.nivel)}). Esperado 1 ou 2.` };
    }

    const ordem = t.ordem === undefined ? i : Number(t.ordem);
    if (!Number.isInteger(ordem) || ordem < 0) {
      return { ok: false, error: `Tarefa "${nome}" possui ordem inválida (${String(t.ordem)}).` };
    }

    const qtdT = validarNumeroOpcional(t.quantidade, `cronograma[${i}].quantidade`);
    if (!qtdT.ok) return qtdT;

    const horasMo = validarNumeroOpcional(t.horasTotaisMO ?? t.horasMo, `cronograma[${i}].horasTotaisMO`);
    if (!horasMo.ok) return horasMo;

    const jornada = validarNumeroOpcional(t.jornadaHoras, `cronograma[${i}].jornadaHoras`);
    if (!jornada.ok) return jornada;

    const duracao = validarNumeroOpcional(t.duracaoDias ?? t.duracao, `cronograma[${i}].duracaoDias`);
    if (!duracao.ok) return duracao;

    const pct = validarNumeroOpcional(
      t.percentConcluido ?? t.percentualConcluido ?? 0,
      `cronograma[${i}].percentualConcluido`
    );
    if (!pct.ok) return pct;

    const dataIni = validarDataOpcional(t.dataInicio, `cronograma[${i}].dataInicio`);
    if (!dataIni.ok) return dataIni;

    const dataFim = validarDataOpcional(t.dataFim, `cronograma[${i}].dataFim`);
    if (!dataFim.ok) return dataFim;

    let equipeStr = null;
    const equipeRaw = t.equipeJson !== undefined ? t.equipeJson : t.equipe;
    if (equipeRaw !== undefined && equipeRaw !== null && equipeRaw !== '') {
      if (typeof equipeRaw === 'string') {
        equipeStr = equipeRaw;
      } else if (typeof equipeRaw === 'object') {
        equipeStr = JSON.stringify(equipeRaw);
      } else {
        return { ok: false, error: `Tarefa "${nome}" possui campo "equipeJson" inválido.` };
      }
    }

    refIdsTarefas.add(refId);
    paisTarefas.set(refId, parentRefId);

    cronogramaNorm.push({
      refId,
      parentRefId,
      ordem,
      nivel,
      nome: nome.slice(0, 1000),
      codigoSinapi: limparTexto(t.codigoSinapi, 100),
      unidade: limparTexto(t.unidade, 30),
      quantidade: qtdT.value,
      horasTotaisMO: horasMo.value,
      jornadaHoras: jornada.value,
      duracaoDias: duracao.value,
      dataInicio: dataIni.value,
      dataFim: dataFim.value,
      percentConcluido: pct.value ?? 0,
      predecessoras: limparTexto(t.predecessoras, 500),
      equipe: equipeStr,
    });
  }

  for (const t of cronogramaNorm) {
    if (t.parentRefId !== null) {
      if (t.parentRefId === t.refId) {
        return { ok: false, error: `Tarefa "${t.refId}" não pode ser pai de si mesma.` };
      }
      if (!refIdsTarefas.has(t.parentRefId)) {
        return { ok: false, error: `Tarefa "${t.refId}" referencia parentRefId inexistente: "${t.parentRefId}".` };
      }
    }
  }

  const cicloTarefa = detectarCiclo(paisTarefas);
  if (cicloTarefa) {
    return { ok: false, error: `Referência circular detectada no cronograma ("${cicloTarefa}").` };
  }

  return {
    ok: true,
    dados: {
      orcamento: orcamentoNorm,
      cliente: clienteNorm,
      itens: itensNorm,
      basePropria: basePropriaNorm,
      cronograma: cronogramaNorm,
    },
  };
}

module.exports = {
  FORMATO_ARQUIVO,
  VERSAO_SCHEMA,
  MAX_ARQUIVO_BYTES,
  MAX_ITENS,
  gerarNomeArquivoOrcamento,
  montarArquivoOrcamento,
  validarArquivoOrcamento,
};
