'use strict';
// lib/pacoteSchema.js — Validação e leitura de pacotes abertos v1 (SINAPI e CUB)
// Módulo autossuficiente dentro de backend/ para independência em Docker/Electron.
const zlib = require('zlib');

const SINAPI_FORMAT = 'orcalivre-sinapi';
const CUB_FORMAT = 'orcalivre-cub';
const CUB_INSUMOS_FORMAT = 'orcalivre-cub-insumos';
const CUB_MANIFEST_FORMAT = 'orcalivre-cub-manifest';
const GOINFRA_FORMAT = 'orcalivre-goinfra';
const SINAPI_FORMATS_ACEITOS = new Set([SINAPI_FORMAT, 'obrasmais-sinapi']);
const CUB_FORMATS_ACEITOS = new Set([CUB_FORMAT, 'obrasmais-cub']);
const CUB_INSUMOS_FORMATS_ACEITOS = new Set([CUB_INSUMOS_FORMAT]);
const GOINFRA_FORMATS_ACEITOS = new Set([GOINFRA_FORMAT]);
const GOINFRA_TIPOS_INSUMO = ['MATERIAL', 'MAO_DE_OBRA'];
const GOINFRA_TIPOS_INSUMO_SET = new Set(GOINFRA_TIPOS_INSUMO);
const GOINFRA_TIPOS_ITEM = ['MAO_DE_OBRA', 'MATERIAL', 'COMPOSICAO'];
const GOINFRA_TIPOS_ITEM_SET = new Set(GOINFRA_TIPOS_ITEM);
const SCHEMA_VERSION = 1;

const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN',
  'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
];

const UFS_SET = new Set(UFS);
const UFS_CUB = [...UFS, 'BR'];
const UFS_CUB_SET = new Set(UFS_CUB);

const MODALIDADES_CUB_INSUMO = ['PADRAO', 'SEM_ENCARGOS', 'COM_ENCARGOS', 'DESONERADO'];
const MODALIDADES_CUB_INSUMO_SET = new Set(MODALIDADES_CUB_INSUMO);
const CODIGOS_MAO_DE_OBRA_INSUMO = new Set([26, 27, 28]);

function round2(n) {
  return Math.round(n * 100) / 100;
}

function isObjetoSimples(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Detecta magic bytes gzip (0x1f 0x8b), descompacta se necessário e faz JSON.parse.
 */
function descompactarEParsearJson(buffer) {
  if (!buffer || buffer.length === 0) {
    throw new Error('Arquivo vazio');
  }
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const ehGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;

  let texto;
  try {
    texto = ehGzip ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
  } catch (err) {
    throw new Error(`Falha ao descompactar arquivo gzip: ${err.message}`);
  }

  try {
    return JSON.parse(texto);
  } catch (err) {
    throw new Error(`JSON inválido no pacote: ${err.message}`);
  }
}

function validarMapaPrecosPorUf(mapa, contexto, erros) {
  if (mapa === undefined || mapa === null) return {};
  if (!isObjetoSimples(mapa)) {
    erros.push(`${contexto}: deve ser um objeto { UF: preco }`);
    return {};
  }
  const limpo = {};
  for (const [ufRaw, precoRaw] of Object.entries(mapa)) {
    const uf = String(ufRaw).trim().toUpperCase();
    if (!UFS_SET.has(uf)) {
      erros.push(`${contexto}: UF inválida "${ufRaw}"`);
      continue;
    }
    if (precoRaw === null || precoRaw === undefined) continue;
    const preco = Number(precoRaw);
    if (!Number.isFinite(preco) || preco < 0) {
      erros.push(`${contexto}.${uf}: preço inválido (${String(precoRaw)})`);
      continue;
    }
    limpo[uf] = preco;
  }
  return limpo;
}

function validarMapaPctPorUf(mapa, contexto, erros) {
  if (mapa === undefined || mapa === null) return {};
  if (!isObjetoSimples(mapa)) {
    erros.push(`${contexto}: deve ser um objeto { UF: percentual }`);
    return {};
  }
  const limpo = {};
  for (const [ufRaw, pctRaw] of Object.entries(mapa)) {
    const uf = String(ufRaw).trim().toUpperCase();
    if (!UFS_SET.has(uf)) {
      erros.push(`${contexto}: UF inválida "${ufRaw}"`);
      continue;
    }
    if (pctRaw === null || pctRaw === undefined) continue;
    const pct = Number(pctRaw);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      erros.push(`${contexto}.${uf}: percentual %AS inválido (${String(pctRaw)}) — esperado 0 a 100`);
      continue;
    }
    limpo[uf] = round2(pct);
  }
  return limpo;
}

function validarPacoteSinapi(pkg) {
  const erros = [];
  if (!isObjetoSimples(pkg)) {
    return { valido: false, erros: ['Pacote deve ser um objeto JSON válido'], pacoteNormalizado: null };
  }
  if (!SINAPI_FORMATS_ACEITOS.has(pkg.format)) {
    erros.push(`format inválido: esperado "${SINAPI_FORMAT}", recebido "${String(pkg.format)}"`);
  }
  if (pkg.schemaVersion !== SCHEMA_VERSION) {
    erros.push(`schemaVersion não suportada: esperado ${SCHEMA_VERSION}, recebido ${String(pkg.schemaVersion)}`);
  }

  const ref = isObjetoSimples(pkg.referencia) ? pkg.referencia : null;
  const mes = ref ? Number(ref.mes) : NaN;
  const ano = ref ? Number(ref.ano) : NaN;
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    erros.push('referencia.mes deve ser um inteiro entre 1 e 12');
  }
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    erros.push('referencia.ano deve ser um inteiro entre 2000 e 2100');
  }

  const insumosRaw = pkg.insumos;
  const composicoesRaw = pkg.composicoes;
  if (!Array.isArray(insumosRaw)) {
    erros.push('insumos deve ser um array');
  }
  if (!Array.isArray(composicoesRaw)) {
    erros.push('composicoes deve ser um array');
  }

  const insumos = [];
  if (Array.isArray(insumosRaw)) {
    for (let i = 0; i < insumosRaw.length; i++) {
      const ins = insumosRaw[i];
      if (!isObjetoSimples(ins)) {
        erros.push(`insumos[${i}]: item inválido`);
        continue;
      }
      const codigo = ins.codigo != null ? String(ins.codigo).trim() : '';
      if (!codigo) {
        erros.push(`insumos[${i}].codigo é obrigatório`);
        continue;
      }
      const precosObj = isObjetoSimples(ins.precos) ? ins.precos : {};
      insumos.push({
        codigo,
        descricao: ins.descricao != null ? String(ins.descricao).trim() : '',
        unidade: ins.unidade != null ? String(ins.unidade).trim() : '',
        classificacao: ins.classificacao != null ? String(ins.classificacao).trim() || null : null,
        origemPreco: ins.origemPreco != null ? String(ins.origemPreco).trim() || null : null,
        precos: {
          naoDesonerado: validarMapaPrecosPorUf(precosObj.naoDesonerado, `insumos[${i}].precos.naoDesonerado`, erros),
          desonerado: validarMapaPrecosPorUf(precosObj.desonerado, `insumos[${i}].precos.desonerado`, erros),
        },
      });
    }
  }

  const composicoes = [];
  if (Array.isArray(composicoesRaw)) {
    for (let i = 0; i < composicoesRaw.length; i++) {
      const comp = composicoesRaw[i];
      if (!isObjetoSimples(comp)) {
        erros.push(`composicoes[${i}]: item inválido`);
        continue;
      }
      const codigoSinapi = comp.codigoSinapi != null ? String(comp.codigoSinapi).trim() : '';
      if (!codigoSinapi) {
        erros.push(`composicoes[${i}].codigoSinapi é obrigatório`);
        continue;
      }
      const precosObj = isObjetoSimples(comp.precos) ? comp.precos : {};
      const itens = [];
      if (comp.itens !== undefined && comp.itens !== null) {
        if (!Array.isArray(comp.itens)) {
          erros.push(`composicoes[${i}].itens deve ser um array`);
        } else {
          for (let j = 0; j < comp.itens.length; j++) {
            const it = comp.itens[j];
            if (!isObjetoSimples(it)) {
              erros.push(`composicoes[${i}].itens[${j}]: item inválido`);
              continue;
            }
            const itemCodigo = it.itemCodigo != null ? String(it.itemCodigo).trim() : '';
            const itemTipo = it.itemTipo != null ? String(it.itemTipo).trim() : '';
            const coeficiente = Number(it.coeficiente);
            if (!itemCodigo || !itemTipo || !Number.isFinite(coeficiente) || coeficiente < 0) {
              erros.push(`composicoes[${i}].itens[${j}]: itemCodigo, itemTipo e coeficiente (>= 0) são obrigatórios`);
              continue;
            }
            itens.push({
              itemCodigo,
              itemTipo,
              itemDescricao: it.itemDescricao != null ? String(it.itemDescricao).trim() : '',
              unidade: it.unidade != null ? String(it.unidade).trim() : '',
              coeficiente,
            });
          }
        }
      }

      let pctAtribuidoSp = null;
      if (comp.pctAtribuidoSp !== undefined && comp.pctAtribuidoSp !== null) {
        if (!isObjetoSimples(comp.pctAtribuidoSp)) {
          erros.push(`composicoes[${i}].pctAtribuidoSp deve ser um objeto { naoDesonerado, desonerado }`);
        } else {
          const pctNaoDes = validarMapaPctPorUf(
            comp.pctAtribuidoSp.naoDesonerado,
            `composicoes[${i}].pctAtribuidoSp.naoDesonerado`,
            erros
          );
          const pctDes = validarMapaPctPorUf(
            comp.pctAtribuidoSp.desonerado,
            `composicoes[${i}].pctAtribuidoSp.desonerado`,
            erros
          );
          if (Object.keys(pctNaoDes).length > 0 || Object.keys(pctDes).length > 0) {
            pctAtribuidoSp = { naoDesonerado: pctNaoDes, desonerado: pctDes };
          }
        }
      }

      composicoes.push({
        codigoSinapi,
        descricao: comp.descricao != null ? String(comp.descricao).trim() : '',
        unidade: comp.unidade != null ? String(comp.unidade).trim() : '',
        classificacao: comp.classificacao != null ? String(comp.classificacao).trim() || null : null,
        precos: {
          naoDesonerado: validarMapaPrecosPorUf(precosObj.naoDesonerado, `composicoes[${i}].precos.naoDesonerado`, erros),
          desonerado: validarMapaPrecosPorUf(precosObj.desonerado, `composicoes[${i}].precos.desonerado`, erros),
        },
        ...(pctAtribuidoSp ? { pctAtribuidoSp } : {}),
        itens,
      });
    }
  }

  if (Array.isArray(insumosRaw) && Array.isArray(composicoesRaw) && insumos.length === 0 && composicoes.length === 0) {
    erros.push('Pacote SINAPI deve conter pelo menos 1 insumo ou 1 composição');
  }

  const ufsInformadas = Array.isArray(pkg.ufs)
    ? pkg.ufs.map((u) => String(u).trim().toUpperCase()).filter((u) => UFS_SET.has(u))
    : [...UFS];

  if (erros.length > 0) {
    return { valido: false, erros, pacoteNormalizado: null };
  }

  return {
    valido: true,
    erros: [],
    pacoteNormalizado: {
      format: SINAPI_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: typeof pkg.geradoEm === 'string' ? pkg.geradoEm : new Date().toISOString(),
      origem: typeof pkg.origem === 'string' ? pkg.origem : 'SINAPI Caixa',
      referencia: { mes, ano },
      ufs: ufsInformadas.length > 0 ? ufsInformadas : [...UFS],
      insumos,
      composicoes,
    },
  };
}

function validarPacoteCub(pkg) {
  const erros = [];
  if (!isObjetoSimples(pkg)) {
    return { valido: false, erros: ['Pacote deve ser um objeto JSON válido'], pacoteNormalizado: null };
  }
  if (!CUB_FORMATS_ACEITOS.has(pkg.format)) {
    erros.push(`format inválido: esperado "${CUB_FORMAT}", recebido "${String(pkg.format)}"`);
  }
  if (pkg.schemaVersion !== SCHEMA_VERSION) {
    erros.push(`schemaVersion não suportada: esperado ${SCHEMA_VERSION}, recebido ${String(pkg.schemaVersion)}`);
  }
  if (!Array.isArray(pkg.tabelas) || pkg.tabelas.length === 0) {
    erros.push('tabelas deve ser um array não-vazio');
    return { valido: false, erros, pacoteNormalizado: null };
  }

  const tabelas = [];
  for (let i = 0; i < pkg.tabelas.length; i++) {
    const tab = pkg.tabelas[i];
    if (!isObjetoSimples(tab)) {
      erros.push(`tabelas[${i}]: item inválido`);
      continue;
    }
    const estado = tab.estado != null ? String(tab.estado).trim().toUpperCase() : '';
    if (!UFS_CUB_SET.has(estado)) {
      erros.push(`tabelas[${i}].estado inválido: "${String(tab.estado)}"`);
    }
    const mes = Number(tab.mes);
    const ano = Number(tab.ano);
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
      erros.push(`tabelas[${i}].mes deve ser um inteiro entre 1 e 12`);
    }
    if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
      erros.push(`tabelas[${i}].ano deve ser um inteiro entre 2000 e 2100`);
    }
    if (typeof tab.desonerado !== 'boolean') {
      erros.push(`tabelas[${i}].desonerado deve ser boolean`);
    }
    const tabPossuiComposicao = tab.possuiComposicao !== undefined ? Boolean(tab.possuiComposicao) : true;
    if (!Array.isArray(tab.valores) || tab.valores.length === 0) {
      erros.push(`tabelas[${i}].valores deve ser um array não-vazio`);
      continue;
    }

    const valores = [];
    for (let j = 0; j < tab.valores.length; j++) {
      const val = tab.valores[j];
      if (!isObjetoSimples(val)) {
        erros.push(`tabelas[${i}].valores[${j}]: item inválido`);
        continue;
      }
      const codigo = val.codigo != null ? String(val.codigo).trim().toUpperCase() : '';
      if (!codigo) {
        erros.push(`tabelas[${i}].valores[${j}].codigo é obrigatório`);
        continue;
      }
      const possuiComposicao = val.possuiComposicao !== undefined
        ? Boolean(val.possuiComposicao)
        : tabPossuiComposicao;

      const materiais = val.materiais !== undefined && val.materiais !== null ? Number(val.materiais) : 0;
      const maoDeObra = val.maoDeObra !== undefined && val.maoDeObra !== null ? Number(val.maoDeObra) : 0;
      const despesasAdministrativas = val.despesasAdministrativas !== undefined && val.despesasAdministrativas !== null ? Number(val.despesasAdministrativas) : 0;
      const equipamentos = val.equipamentos !== undefined && val.equipamentos !== null ? Number(val.equipamentos) : 0;

      for (const [campo, num] of [
        ['materiais', materiais],
        ['maoDeObra', maoDeObra],
        ['despesasAdministrativas', despesasAdministrativas],
        ['equipamentos', equipamentos],
      ]) {
        if (!Number.isFinite(num) || num < 0) {
          erros.push(`tabelas[${i}].valores[${j}].${campo} deve ser um número >= 0`);
        }
      }

      const soma = round2(
        (Number.isFinite(materiais) ? materiais : 0) +
        (Number.isFinite(maoDeObra) ? maoDeObra : 0) +
        (Number.isFinite(despesasAdministrativas) ? despesasAdministrativas : 0) +
        (Number.isFinite(equipamentos) ? equipamentos : 0)
      );

      let cubTotal = soma;
      if (val.cubTotal !== undefined && val.cubTotal !== null && val.cubTotal !== '') {
        const parsedTotal = Number(val.cubTotal);
        if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
          erros.push(`tabelas[${i}].valores[${j}].cubTotal deve ser um número >= 0`);
        } else {
          cubTotal = round2(parsedTotal);
        }
      }

      if (!possuiComposicao && cubTotal <= 0) {
        erros.push(`tabelas[${i}].valores[${j}].cubTotal deve ser > 0 quando possuiComposicao=false`);
      }

      valores.push({
        codigo,
        materiais: Number.isFinite(materiais) ? round2(materiais) : 0,
        maoDeObra: Number.isFinite(maoDeObra) ? round2(maoDeObra) : 0,
        despesasAdministrativas: Number.isFinite(despesasAdministrativas) ? round2(despesasAdministrativas) : 0,
        equipamentos: Number.isFinite(equipamentos) ? round2(equipamentos) : 0,
        cubTotal,
        possuiComposicao,
      });
    }

    tabelas.push({
      estado,
      mes,
      ano,
      desonerado: Boolean(tab.desonerado),
      possuiComposicao: tabPossuiComposicao,
      fonte: typeof tab.fonte === 'string' && tab.fonte.trim() ? tab.fonte.trim() : 'CBIC',
      valores,
    });
  }

  if (erros.length > 0) {
    return { valido: false, erros, pacoteNormalizado: null };
  }

  return {
    valido: true,
    erros: [],
    pacoteNormalizado: {
      format: CUB_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: typeof pkg.geradoEm === 'string' ? pkg.geradoEm : new Date().toISOString(),
      origem: typeof pkg.origem === 'string' ? pkg.origem : 'CBIC / Sinduscon',
      tabelas,
    },
  };
}

function validarPacoteCubInsumos(pkg) {
  const erros = [];
  if (!isObjetoSimples(pkg)) {
    return { valido: false, erros: ['Pacote deve ser um objeto JSON válido'], pacoteNormalizado: null };
  }
  if (!CUB_INSUMOS_FORMATS_ACEITOS.has(pkg.format)) {
    erros.push(`format inválido: esperado "${CUB_INSUMOS_FORMAT}", recebido "${String(pkg.format)}"`);
  }
  if (pkg.schemaVersion !== SCHEMA_VERSION) {
    erros.push(`schemaVersion não suportada: esperado ${SCHEMA_VERSION}, recebido ${String(pkg.schemaVersion)}`);
  }
  if (!Array.isArray(pkg.tabelas) || pkg.tabelas.length === 0) {
    erros.push('tabelas deve ser um array não-vazio');
    return { valido: false, erros, pacoteNormalizado: null };
  }

  const tabelas = [];
  for (let i = 0; i < pkg.tabelas.length; i++) {
    const tab = pkg.tabelas[i];
    if (!isObjetoSimples(tab)) {
      erros.push(`tabelas[${i}]: item inválido`);
      continue;
    }
    const estado = tab.estado != null ? String(tab.estado).trim().toUpperCase() : '';
    if (!UFS_CUB_SET.has(estado)) {
      erros.push(`tabelas[${i}].estado inválido: "${String(tab.estado)}"`);
    }
    const mes = Number(tab.mes);
    const ano = Number(tab.ano);
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
      erros.push(`tabelas[${i}].mes deve ser um inteiro entre 1 e 12`);
    }
    if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
      erros.push(`tabelas[${i}].ano deve ser um inteiro entre 2000 e 2100`);
    }
    if (!Array.isArray(tab.itens) || tab.itens.length === 0) {
      erros.push(`tabelas[${i}].itens deve ser um array não-vazio`);
      continue;
    }

    const itens = [];
    for (let j = 0; j < tab.itens.length; j++) {
      const it = tab.itens[j];
      if (!isObjetoSimples(it)) {
        erros.push(`tabelas[${i}].itens[${j}]: item inválido`);
        continue;
      }
      const codigo = Number(it.codigo);
      if (!Number.isInteger(codigo) || codigo < 1 || codigo > 29) {
        erros.push(`tabelas[${i}].itens[${j}].codigo deve ser um inteiro entre 1 e 29`);
        continue;
      }
      const modalidade = it.modalidade != null ? String(it.modalidade).trim().toUpperCase() : '';
      if (!MODALIDADES_CUB_INSUMO_SET.has(modalidade)) {
        erros.push(`tabelas[${i}].itens[${j}].modalidade inválida: "${String(it.modalidade)}"`);
        continue;
      }
      if (CODIGOS_MAO_DE_OBRA_INSUMO.has(codigo)) {
        if (modalidade === 'PADRAO') {
          erros.push(`tabelas[${i}].itens[${j}]: item ${codigo} (MO/Adm) não pode usar modalidade PADRAO`);
          continue;
        }
      } else if (modalidade !== 'PADRAO') {
        erros.push(`tabelas[${i}].itens[${j}]: item ${codigo} deve usar modalidade PADRAO (recebido ${modalidade})`);
        continue;
      }

      const precoMediano = Number(it.precoMediano);
      if (!Number.isFinite(precoMediano) || precoMediano <= 0) {
        erros.push(`tabelas[${i}].itens[${j}].precoMediano deve ser um número > 0`);
        continue;
      }

      itens.push({
        codigo,
        modalidade,
        precoMediano: round2(precoMediano),
      });
    }

    tabelas.push({
      estado,
      mes,
      ano,
      fonte: typeof tab.fonte === 'string' && tab.fonte.trim() ? tab.fonte.trim() : 'CBIC',
      itens,
    });
  }

  if (erros.length > 0) {
    return { valido: false, erros, pacoteNormalizado: null };
  }

  return {
    valido: true,
    erros: [],
    pacoteNormalizado: {
      format: CUB_INSUMOS_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: typeof pkg.geradoEm === 'string' ? pkg.geradoEm : new Date().toISOString(),
      origem: typeof pkg.origem === 'string' ? pkg.origem : 'CBIC / Sinduscon',
      tabelas,
    },
  };
}

function validarRefAnoMes(val) {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val);
}

function validarEntradaPacoteManifesto(entry, ctx, erros) {
  if (!isObjetoSimples(entry)) {
    erros.push(`${ctx}: deve ser um objeto`);
    return null;
  }
  const arquivo = typeof entry.arquivo === 'string' ? entry.arquivo.trim() : '';
  const url = typeof entry.url === 'string' ? entry.url.trim() : '';
  const tamanhoBytes = Number(entry.tamanhoBytes);
  const sha256 = typeof entry.sha256 === 'string' ? entry.sha256.trim().toLowerCase() : null;
  if (!arquivo) erros.push(`${ctx}.arquivo é obrigatório`);
  if (!url) erros.push(`${ctx}.url é obrigatório`);
  if (!Number.isFinite(tamanhoBytes) || tamanhoBytes < 0) erros.push(`${ctx}.tamanhoBytes inválido`);
  if (sha256 !== null && !/^[a-f0-9]{64}$/.test(sha256)) erros.push(`${ctx}.sha256 inválido`);
  return {
    arquivo,
    url,
    tamanhoBytes: Number.isFinite(tamanhoBytes) ? tamanhoBytes : 0,
    sha256,
    tipo: typeof entry.tipo === 'string' ? entry.tipo : 'historico',
    ...(entry.ano !== undefined ? { ano: Number(entry.ano) } : {}),
  };
}

function validarManifestoCub(manifest) {
  const erros = [];
  if (!isObjetoSimples(manifest)) {
    return { valido: false, erros: ['Manifesto deve ser um objeto JSON válido'], manifestoNormalizado: null };
  }
  if (manifest.format !== CUB_MANIFEST_FORMAT) {
    erros.push(`format inválido: esperado "${CUB_MANIFEST_FORMAT}", recebido "${String(manifest.format)}"`);
  }
  if (manifest.schemaVersion !== SCHEMA_VERSION) {
    erros.push(`schemaVersion não suportada: esperado ${SCHEMA_VERSION}, recebido ${String(manifest.schemaVersion)}`);
  }
  if (typeof manifest.ultimaAtualizacao !== 'string' || !manifest.ultimaAtualizacao.trim()) {
    erros.push('ultimaAtualizacao é obrigatória');
  }
  if (manifest.ultimoMesGlobal !== null && manifest.ultimoMesGlobal !== undefined && !validarRefAnoMes(manifest.ultimoMesGlobal)) {
    erros.push(`ultimoMesGlobal inválido: esperado AAAA-MM, recebido "${String(manifest.ultimoMesGlobal)}"`);
  }
  const ultimoMesPorUf = {};
  if (isObjetoSimples(manifest.ultimoMesPorUf)) {
    for (const [ufRaw, ref] of Object.entries(manifest.ultimoMesPorUf)) {
      const uf = String(ufRaw).trim().toUpperCase();
      if (!UFS_CUB_SET.has(uf) || !validarRefAnoMes(ref)) {
        erros.push(`ultimoMesPorUf.${ufRaw}: entrada inválida (${String(ref)})`);
      } else {
        ultimoMesPorUf[uf] = ref;
      }
    }
  } else {
    erros.push('ultimoMesPorUf deve ser um objeto');
  }

  const pacotesRaw = isObjetoSimples(manifest.pacotes) ? manifest.pacotes : null;
  if (!pacotesRaw) {
    erros.push('pacotes deve ser um objeto');
    return { valido: false, erros, manifestoNormalizado: null };
  }

  const cubHistorico = pacotesRaw.cubHistorico
    ? validarEntradaPacoteManifesto(pacotesRaw.cubHistorico, 'pacotes.cubHistorico', erros)
    : null;
  const insumosHistorico = pacotesRaw.insumosHistorico
    ? validarEntradaPacoteManifesto(pacotesRaw.insumosHistorico, 'pacotes.insumosHistorico', erros)
    : null;

  const cubAnuais = [];
  if (Array.isArray(pacotesRaw.cubAnuais)) {
    pacotesRaw.cubAnuais.forEach((p, i) => {
      const v = validarEntradaPacoteManifesto(p, `pacotes.cubAnuais[${i}]`, erros);
      if (v) cubAnuais.push(v);
    });
  }
  const insumosAnuais = [];
  if (Array.isArray(pacotesRaw.insumosAnuais)) {
    pacotesRaw.insumosAnuais.forEach((p, i) => {
      const v = validarEntradaPacoteManifesto(p, `pacotes.insumosAnuais[${i}]`, erros);
      if (v) insumosAnuais.push(v);
    });
  }

  if (erros.length > 0) {
    return { valido: false, erros, manifestoNormalizado: null };
  }

  return {
    valido: true,
    erros: [],
    manifestoNormalizado: {
      format: CUB_MANIFEST_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      ultimaAtualizacao: manifest.ultimaAtualizacao,
      ultimoMesGlobal: manifest.ultimoMesGlobal || null,
      ultimoMesPorUf,
      pacotes: {
        cubHistorico,
        insumosHistorico,
        cubAnuais,
        insumosAnuais,
      },
    },
  };
}

function numeroOpcionalNaoNegativo(val, campo, erros) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    erros.push(`${campo}: deve ser um número >= 0 (recebido ${String(val)})`);
    return null;
  }
  return n;
}

function validarPacoteGoinfra(pkg) {
  const erros = [];
  if (!isObjetoSimples(pkg)) {
    return { valido: false, erros: ['Pacote deve ser um objeto JSON válido'], pacoteNormalizado: null };
  }
  if (!GOINFRA_FORMATS_ACEITOS.has(pkg.format)) {
    erros.push(`format inválido: esperado "${GOINFRA_FORMAT}", recebido "${String(pkg.format)}"`);
  }
  if (pkg.schemaVersion !== SCHEMA_VERSION) {
    erros.push(`schemaVersion não suportada: esperado ${SCHEMA_VERSION}, recebido ${String(pkg.schemaVersion)}`);
  }

  const ref = isObjetoSimples(pkg.referencia) ? pkg.referencia : null;
  const mes = ref ? Number(ref.mes) : NaN;
  const ano = ref ? Number(ref.ano) : NaN;
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    erros.push('referencia.mes deve ser um inteiro entre 1 e 12');
  }
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    erros.push('referencia.ano deve ser um inteiro entre 2000 e 2100');
  }

  const tabelaSemDeson = ref && ref.tabelaSemDeson != null && String(ref.tabelaSemDeson).trim()
    ? String(ref.tabelaSemDeson).trim()
    : null;
  const tabelaComDeson = ref && ref.tabelaComDeson != null && String(ref.tabelaComDeson).trim()
    ? String(ref.tabelaComDeson).trim()
    : null;

  const insumosRaw = pkg.insumos;
  const composicoesRaw = pkg.composicoes;
  if (!Array.isArray(insumosRaw)) {
    erros.push('insumos deve ser um array');
  }
  if (!Array.isArray(composicoesRaw)) {
    erros.push('composicoes deve ser um array');
  }

  const insumos = [];
  if (Array.isArray(insumosRaw)) {
    for (let i = 0; i < insumosRaw.length; i++) {
      const ins = insumosRaw[i];
      if (!isObjetoSimples(ins)) {
        erros.push(`insumos[${i}]: item inválido`);
        continue;
      }
      const codigo = ins.codigo != null ? String(ins.codigo).trim() : '';
      if (!codigo) {
        erros.push(`insumos[${i}].codigo é obrigatório`);
        continue;
      }
      const tipo = ins.tipo != null ? String(ins.tipo).trim().toUpperCase() : '';
      if (!GOINFRA_TIPOS_INSUMO_SET.has(tipo)) {
        erros.push(`insumos[${i}].tipo inválido: "${String(ins.tipo)}" (esperado MATERIAL ou MAO_DE_OBRA)`);
        continue;
      }
      insumos.push({
        codigo,
        descricao: ins.descricao != null ? String(ins.descricao).trim() : '',
        unidade: ins.unidade != null ? String(ins.unidade).trim() : '',
        tipo,
        grupo: ins.grupo != null && String(ins.grupo).trim() ? String(ins.grupo).trim() : null,
        salarioBase: numeroOpcionalNaoNegativo(ins.salarioBase, `insumos[${i}].salarioBase`, erros),
        encargosNaoDeson: numeroOpcionalNaoNegativo(ins.encargosNaoDeson, `insumos[${i}].encargosNaoDeson`, erros),
        encargosDeson: numeroOpcionalNaoNegativo(ins.encargosDeson, `insumos[${i}].encargosDeson`, erros),
        precoNaoDesonerado: numeroOpcionalNaoNegativo(ins.precoNaoDesonerado, `insumos[${i}].precoNaoDesonerado`, erros),
        precoDesonerado: numeroOpcionalNaoNegativo(ins.precoDesonerado, `insumos[${i}].precoDesonerado`, erros),
      });
    }
  }

  const composicoes = [];
  if (Array.isArray(composicoesRaw)) {
    for (let i = 0; i < composicoesRaw.length; i++) {
      const comp = composicoesRaw[i];
      if (!isObjetoSimples(comp)) {
        erros.push(`composicoes[${i}]: item inválido`);
        continue;
      }
      const codigo = comp.codigo != null ? String(comp.codigo).trim() : '';
      if (!codigo) {
        erros.push(`composicoes[${i}].codigo é obrigatório`);
        continue;
      }
      const itens = [];
      if (comp.itens !== undefined && comp.itens !== null) {
        if (!Array.isArray(comp.itens)) {
          erros.push(`composicoes[${i}].itens deve ser um array`);
        } else {
          for (let j = 0; j < comp.itens.length; j++) {
            const it = comp.itens[j];
            if (!isObjetoSimples(it)) {
              erros.push(`composicoes[${i}].itens[${j}]: item inválido`);
              continue;
            }
            const itemTipo = it.itemTipo != null ? String(it.itemTipo).trim().toUpperCase() : '';
            const itemCodigo = it.itemCodigo != null ? String(it.itemCodigo).trim() : '';
            const coeficiente = Number(it.coeficiente);
            if (!GOINFRA_TIPOS_ITEM_SET.has(itemTipo) || !itemCodigo || !Number.isFinite(coeficiente) || coeficiente < 0) {
              erros.push(`composicoes[${i}].itens[${j}]: itemTipo (${GOINFRA_TIPOS_ITEM.join('|')}), itemCodigo e coeficiente (>= 0) são obrigatórios`);
              continue;
            }
            const ordemRaw = it.ordem !== undefined && it.ordem !== null ? Number(it.ordem) : j;
            itens.push({
              itemTipo,
              itemCodigo,
              itemDescricao: it.itemDescricao != null ? String(it.itemDescricao).trim() : '',
              unidade: it.unidade != null ? String(it.unidade).trim() : '',
              coeficiente,
              salarioBase: numeroOpcionalNaoNegativo(it.salarioBase, `composicoes[${i}].itens[${j}].salarioBase`, erros),
              encargosNaoDeson: numeroOpcionalNaoNegativo(it.encargosNaoDeson, `composicoes[${i}].itens[${j}].encargosNaoDeson`, erros),
              encargosDeson: numeroOpcionalNaoNegativo(it.encargosDeson, `composicoes[${i}].itens[${j}].encargosDeson`, erros),
              precoUnitarioNaoDeson: numeroOpcionalNaoNegativo(it.precoUnitarioNaoDeson, `composicoes[${i}].itens[${j}].precoUnitarioNaoDeson`, erros),
              precoUnitarioDeson: numeroOpcionalNaoNegativo(it.precoUnitarioDeson, `composicoes[${i}].itens[${j}].precoUnitarioDeson`, erros),
              ordem: Number.isInteger(ordemRaw) && ordemRaw >= 0 ? ordemRaw : j,
            });
          }
        }
      }

      composicoes.push({
        codigo,
        descricao: comp.descricao != null ? String(comp.descricao).trim() : '',
        unidade: comp.unidade != null ? String(comp.unidade).trim() : '',
        grupo: comp.grupo != null && String(comp.grupo).trim() ? String(comp.grupo).trim() : null,
        materialNaoDeson: numeroOpcionalNaoNegativo(comp.materialNaoDeson, `composicoes[${i}].materialNaoDeson`, erros),
        maoObraNaoDeson: numeroOpcionalNaoNegativo(comp.maoObraNaoDeson, `composicoes[${i}].maoObraNaoDeson`, erros),
        precoNaoDesonerado: numeroOpcionalNaoNegativo(comp.precoNaoDesonerado, `composicoes[${i}].precoNaoDesonerado`, erros),
        materialDeson: numeroOpcionalNaoNegativo(comp.materialDeson, `composicoes[${i}].materialDeson`, erros),
        maoObraDeson: numeroOpcionalNaoNegativo(comp.maoObraDeson, `composicoes[${i}].maoObraDeson`, erros),
        precoDesonerado: numeroOpcionalNaoNegativo(comp.precoDesonerado, `composicoes[${i}].precoDesonerado`, erros),
        itens,
      });
    }
  }

  if (Array.isArray(insumosRaw) && Array.isArray(composicoesRaw) && insumos.length === 0 && composicoes.length === 0) {
    erros.push('Pacote GOINFRA deve conter pelo menos 1 insumo ou 1 composição');
  }

  if (erros.length > 0) {
    return { valido: false, erros, pacoteNormalizado: null };
  }

  return {
    valido: true,
    erros: [],
    pacoteNormalizado: {
      format: GOINFRA_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      geradoEm: typeof pkg.geradoEm === 'string' ? pkg.geradoEm : new Date().toISOString(),
      origem: typeof pkg.origem === 'string' ? pkg.origem : 'GOINFRA Obras Civis',
      referencia: {
        mes,
        ano,
        tabelaSemDeson,
        tabelaComDeson,
        uf: 'GO',
      },
      insumos,
      composicoes,
    },
  };
}

module.exports = {
  SINAPI_FORMAT,
  CUB_FORMAT,
  CUB_INSUMOS_FORMAT,
  CUB_MANIFEST_FORMAT,
  GOINFRA_FORMAT,
  GOINFRA_TIPOS_INSUMO,
  GOINFRA_TIPOS_ITEM,
  SCHEMA_VERSION,
  UFS,
  UFS_SET,
  UFS_CUB,
  UFS_CUB_SET,
  MODALIDADES_CUB_INSUMO,
  MODALIDADES_CUB_INSUMO_SET,
  CODIGOS_MAO_DE_OBRA_INSUMO,
  round2,
  descompactarEParsearJson,
  validarPacoteSinapi,
  validarPacoteCub,
  validarPacoteCubInsumos,
  validarManifestoCub,
  validarPacoteGoinfra,
};
