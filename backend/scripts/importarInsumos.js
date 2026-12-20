// src/scripts/importarInsumos.js
// ============================================================
// IMPORTADOR UNIFICADO — Planilha de Orçamento de Obras
//
// Abas suportadas com coordenadas mapeadas:
//   • INSUMO  → base de preços por estado (SINAPI/TCPO)
//   • ORÇ. BS → itens do orçamento (linha 11, colunas E-N)
//   • ISD/ISE/ICD/CSD/CCD/CSE → encargos sociais
//
// USO:
//   node src/scripts/importarInsumos.js --arquivo=./planilha.xlsx --estado=SP
//   node src/scripts/importarInsumos.js --arquivo=./planilha.xlsx --modo=orcamento
//   node src/scripts/importarInsumos.js --arquivo=./planilha.xlsx --modo=encargos
//   node src/scripts/importarInsumos.js --arquivo=./planilha.xlsx --modo=todos
// ============================================================

require('dotenv').config();
const XLSX = require('xlsx');
const path = require('path');
const prisma = require('../lib/prisma');

// ─── Args ─────────────────────────────────────────────────
const args = process.argv.slice(2).reduce((acc, arg) => {
  const [key, ...rest] = arg.replace(/^--/, '').split('=');
  acc[key] = rest.join('=');
  return acc;
}, {});

const ARQUIVO = args.arquivo || './planilha.xlsx';
const ESTADO  = (args.estado || 'SP').toUpperCase();
const MODO    = args.modo || 'insumos'; // insumos | orcamento | encargos | todos
const BATCH   = 150;

// ─────────────────────────────────────────────────────────
// MAPA FIXO: coordenadas reais da planilha (0-based)
// Coluna A=0, B=1, C=2, D=3, E=4, F=5, G=6, H=7, I=8, J=9, M=12, N=13
// ─────────────────────────────────────────────────────────
const COORDS = {

  // ── Aba ORÇ. BS ──────────────────────────────────────
  // Cabeçalho na linha 11 (índice 10 base-0), dados a partir da linha 12
  ORC_BS: {
    aba:         'ORÇ. BS',
    linhaHeader: 10,
    linhaInicio: 11,
    cols: {
      codigo:      4,   // E — Código SINAPI/composição
      descricao:   5,   // F — Descrição do serviço
      unidade:     6,   // G — Unidade (m², un, vb...)
      quantidade:  7,   // H — Quantidade
      vlUnitario:  8,   // I — Valor Unitário
      vlTotal:     9,   // J — Valor Total
      custoMat:    12,  // M — Custo de Material
      custoMao:    13,  // N — Custo de Mão de Obra
    },
  },

  // ── Aba INSUMO ───────────────────────────────────────
  INSUMO: {
    aba:         'INSUMO',
    linhaHeader: 0,  // auto-detectada
    aliases: {
      codigo:             ['CÓDIGO', 'CODIGO', 'CÓD.', 'COD', 'ID', 'CÓDIGO SINAPI'],
      descricao:          ['DESCRIÇÃO', 'DESCRICAO', 'DESCRIÇÃO DO SERVIÇO', 'ESPECIFICAÇÃO', 'ITEM'],
      unidade:            ['UNIDADE', 'UN', 'UND', 'UNID'],
      precoDesonerado:    ['PREÇO DESONERADO', 'DESONERADO', 'R$ (D)', 'VALOR D'],
      precoNaoDesonerado: ['PREÇO NÃO DESONERADO', 'NÃO DESONERADO', 'NAO DESONERADO',
                           'PREÇO', 'PRECO', 'VALOR', 'CUSTO UNITÁRIO', 'R$'],
      categoria:          ['CATEGORIA', 'GRUPO', 'TIPO', 'CLASSE'],
      fonte:              ['FONTE', 'BASE', 'ORIGEM'],
    },
  },

  // ── Abas de Encargos Sociais ─────────────────────────
  ENCARGOS: {
    abas:        ['ISD', 'ISE', 'ICD', 'CSD', 'CCD', 'CSE'],
    linhaHeader: 11,
    linhaInicio: 12,
    aliases: {
      grupo:      ['GRUPO', 'ENCARGO', 'ITEM', 'DESCRIÇÃO'],
      percentual: ['%', 'PERCENTUAL', 'TAXA', 'ALÍQUOTA'],
    },
  },
};

// Metadados das abas de encargo
const ENCARGO_META = {
  ISD: { desonerado: false, tipo: 'HORISTA',    descr: 'Insumo Sem Desoneração'           },
  ISE: { desonerado: false, tipo: 'MENSALISTA', descr: 'Insumo Sem Desoneração (Mensal)'  },
  ICD: { desonerado: true,  tipo: 'HORISTA',    descr: 'Insumo Com Desoneração'            },
  CSD: { desonerado: false, tipo: 'CONTRATADO', descr: 'Composição Sem Desoneração'        },
  CCD: { desonerado: true,  tipo: 'CONTRATADO', descr: 'Composição Com Desoneração'        },
  CSE: { desonerado: false, tipo: 'MENSALISTA', descr: 'Composição Sem Desoneração (Mens)' },
};

// ─── Utilitários ──────────────────────────────────────────

function abrirPlanilha(caminho) {
  console.log(`\n📂 Abrindo: ${caminho}`);
  try {
    return XLSX.readFile(path.resolve(caminho), {
      cellDates: true, cellNF: false, cellText: false,
    });
  } catch (err) {
    console.error(`❌ Erro ao abrir planilha: ${err.message}`);
    process.exit(1);
  }
}

function lerAba(workbook, nomeAba) {
  const nomes = workbook.SheetNames;
  const nome  = nomes.find(n => n === nomeAba)
             || nomes.find(n => n.trim().toUpperCase() === nomeAba.toUpperCase())
             || null;
  if (!nome) {
    console.warn(`  ⚠️  Aba "${nomeAba}" não encontrada. Disponíveis: ${nomes.join(', ')}`);
    return null;
  }
  return {
    nome,
    dados: XLSX.utils.sheet_to_json(workbook.Sheets[nome], {
      header: 1, defval: null, blankrows: false,
    }),
  };
}

function detectarColunas(headers, aliases) {
  const mapa = {};
  const norm = headers.map(h => (h || '').toString().trim().toUpperCase());
  for (const [campo, lista] of Object.entries(aliases)) {
    for (const alias of lista) {
      const idx = norm.indexOf(alias.toUpperCase());
      if (idx !== -1) { mapa[campo] = idx; break; }
    }
  }
  return mapa;
}

function parseMoeda(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  const n = parseFloat(
    val.toString().replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.')
  );
  return isNaN(n) ? null : n;
}

function parseNum(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return val;
  const n = parseFloat(val.toString().replace(',', '.'));
  return isNaN(n) ? null : n;
}

function detectarFonte(codigo) {
  if (!codigo) return 'MANUAL';
  const s = codigo.toString().trim();
  if (/^\d{5,7}$/.test(s))   return 'SINAPI';
  if (/^[SC]-?\d+/i.test(s)) return 'TCPO';
  if (/^COMP/i.test(s))      return 'COMPOSICAO';
  return 'MANUAL';
}

async function processarLote(lote, fn) {
  const res  = await Promise.allSettled(lote.map(fn));
  const errs = res.filter(r => r.status === 'rejected');
  if (errs.length) {
    errs.slice(0, 3).forEach(e => console.error('\n    ⚠', e.reason?.message));
  }
  return { ok: lote.length - errs.length, erros: errs.length };
}

// ─────────────────────────────────────────────────────────
// IMPORTADOR 1 — Aba INSUMO → tabela `insumos`
// ─────────────────────────────────────────────────────────
async function importarInsumos(workbook) {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  📦  IMPORTANDO BASE DE INSUMOS');
  console.log('══════════════════════════════════════════════════');

  const aba = lerAba(workbook, COORDS.INSUMO.aba);
  if (!aba) return;

  const { dados } = aba;

  // Auto-detectar linha de header (linha com mais células preenchidas)
  let linhaHeader = 0, melhorScore = 0;
  for (let i = 0; i < Math.min(15, dados.length); i++) {
    const score = (dados[i] || []).filter(c => c !== null).length;
    if (score > melhorScore) { melhorScore = score; linhaHeader = i; }
  }

  const headers = dados[linhaHeader] || [];
  const colunas = detectarColunas(headers, COORDS.INSUMO.aliases);

  console.log(`\n  📋 Aba: ${aba.nome}  |  Header: linha ${linhaHeader + 1}`);
  console.log('  🔍 Colunas detectadas:');
  for (const [c, i] of Object.entries(colunas)) {
    console.log(`     ${c.padEnd(22)} → col ${i} ("${headers[i]}")`);
  }

  if (!colunas.codigo || !colunas.descricao) {
    console.error('\n  ❌ Colunas obrigatórias não encontradas (código / descrição).');
    console.error('     Headers lidos:', headers.slice(0, 12).join(' | '));
    return;
  }

  const dataRef = new Date();
  let totalOk = 0, totalErr = 0, lote = [];

  for (let i = linhaHeader + 1; i < dados.length; i++) {
    const row      = dados[i];
    const codigo   = row[colunas.codigo]?.toString().trim();
    const descricao = row[colunas.descricao]?.toString().trim();
    if (!codigo || !descricao || descricao.length < 3) continue;

    lote.push({
      codigo,
      descricao,
      unidade:            colunas.unidade             ? row[colunas.unidade]?.toString().trim() || null : null,
      precoDesonerado:    colunas.precoDesonerado     ? parseMoeda(row[colunas.precoDesonerado])         : null,
      precoNaoDesonerado: colunas.precoNaoDesonerado  ? parseMoeda(row[colunas.precoNaoDesonerado])      : null,
      fonte:              detectarFonte(codigo),
      estado:             ESTADO,
      categoria:          colunas.categoria           ? row[colunas.categoria]?.toString().trim() || null : null,
      dataReferencia:     dataRef,
    });

    if (lote.length >= BATCH) {
      const r = await processarLote(lote, item =>
        prisma.insumo.upsert({
          where: { codigo: item.codigo },
          update: { ...item, updatedAt: new Date() },
          create: item,
        })
      );
      totalOk += r.ok; totalErr += r.erros;
      process.stdout.write(`\r  ✅ ${totalOk} insumos importados...`);
      lote = [];
    }
  }
  if (lote.length) {
    const r = await processarLote(lote, item =>
      prisma.insumo.upsert({
        where: { codigo: item.codigo },
        update: { ...item, updatedAt: new Date() },
        create: item,
      })
    );
    totalOk += r.ok; totalErr += r.erros;
  }

  await prisma.sinapiAtualizacao.create({
    data: {
      estado: ESTADO, dataReferencia: dataRef,
      totalInsumos: totalOk,
      status: totalErr === 0 ? 'SUCESSO' : 'ERRO',
      log: `INSUMO → ${totalOk} ok, ${totalErr} erros.`,
    },
  });

  console.log(`\n\n  📊 Resultado: ${totalOk} importados | ${totalErr} erros`);
}

// ─────────────────────────────────────────────────────────
// IMPORTADOR 2 — Aba ORÇ. BS → tabela `orcamento_itens`
// ─────────────────────────────────────────────────────────
async function importarOrcamento(workbook, orcamentoIdParam = null) {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  📋  IMPORTANDO ORÇ. BS → ITENS DO ORÇAMENTO');
  console.log('══════════════════════════════════════════════════');

  const C   = COORDS.ORC_BS;
  const aba = lerAba(workbook, C.aba);
  if (!aba) return;

  const { dados } = aba;

  // Criar orçamento de destino se não informado
  let orcamentoId = orcamentoIdParam;
  if (!orcamentoId) {
    const orc = await prisma.orcamento.create({
      data: { nome: 'Importado da Planilha', status: 'RASCUNHO', tipoObra: 'NAO_DEFINIDO' },
    });
    orcamentoId = orc.id;
    console.log(`\n  🆕 Orçamento criado: ${orcamentoId}`);
  }

  let ordem = 0, capituloId = null, grupoId = null;
  let totalCaps = 0, totalGrupos = 0, totalItens = 0;

  for (let i = C.linhaInicio; i < dados.length; i++) {
    const row = dados[i];
    if (!row || row.every(c => c === null)) continue;

    const codigo    = row[C.cols.codigo]?.toString().trim() || null;
    const descricao = row[C.cols.descricao]?.toString().trim();
    if (!descricao || descricao.length < 2) continue;

    const quantidade  = parseNum(row[C.cols.quantidade]);
    const vlUnitario  = parseMoeda(row[C.cols.vlUnitario]);
    const vlTotal     = parseMoeda(row[C.cols.vlTotal]);
    const unidade     = row[C.cols.unidade]?.toString().trim() || null;

    // ── Detectar nível hierárquico ─────────────────────────
    // Nível 1 (Capítulo): sem código E sem quantidade E texto em MAIÚSCULAS
    // Nível 2 (Grupo):    sem código E sem quantidade E texto misto
    // Nível 3 (Item):     tem código OU tem quantidade
    const textoMaiusculo = descricao === descricao.toUpperCase() && descricao.length > 3;
    const temDados       = codigo || quantidade || vlUnitario;

    let nivel;
    if (!temDados && textoMaiusculo)  nivel = 1; // Capítulo
    else if (!temDados)               nivel = 2; // Grupo / subtítulo
    else                              nivel = 3; // Item de orçamento

    if (nivel === 1) {
      const cap = await prisma.orcamentoItem.create({
        data: { orcamentoId, parentId: null, nivel: 1, ordem: ordem++, descricao, codigo: null },
      });
      capituloId = cap.id; grupoId = null; totalCaps++;

    } else if (nivel === 2) {
      const grp = await prisma.orcamentoItem.create({
        data: { orcamentoId, parentId: capituloId, nivel: 2, ordem: ordem++, descricao, codigo: null },
      });
      grupoId = grp.id; totalGrupos++;

    } else {
      const total = vlTotal ?? (quantidade && vlUnitario ? quantidade * vlUnitario : null);
      await prisma.orcamentoItem.create({
        data: {
          orcamentoId,
          parentId:     grupoId ?? capituloId,
          nivel:        3,
          ordem:        ordem++,
          codigo,
          descricao,
          unidade,
          quantidade,
          precoUnitario: vlUnitario,
          total,
        },
      });
      totalItens++;
    }
  }

  // Atualizar total do orçamento
  const totais = await prisma.orcamentoItem.aggregate({
    where:  { orcamentoId, nivel: 3 },
    _sum:   { total: true },
  });
  await prisma.orcamento.update({
    where:  { id: orcamentoId },
    data:   { totalSemBdi: totais._sum.total ?? 0 },
  });

  console.log(`\n  📊 Resultado:`);
  console.log(`     Capítulos : ${totalCaps}`);
  console.log(`     Grupos    : ${totalGrupos}`);
  console.log(`     Itens     : ${totalItens}`);
  console.log(`     Orçamento : ${orcamentoId}`);
  return orcamentoId;
}

// ─────────────────────────────────────────────────────────
// IMPORTADOR 3 — Abas de Encargos → tabela `encargos_sociais`
// ─────────────────────────────────────────────────────────
async function importarEncargos(workbook) {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  ⚖️   IMPORTANDO ENCARGOS SOCIAIS (ISD/ISE/ICD/CSD/CCD/CSE)');
  console.log('══════════════════════════════════════════════════\n');

  await prisma.encargoSocial.deleteMany(); // limpar antes de reimportar
  let totalGlobal = 0;

  for (const nomeAba of COORDS.ENCARGOS.abas) {
    const aba = lerAba(workbook, nomeAba);
    if (!aba) continue;

    const meta    = ENCARGO_META[nomeAba];
    const { dados } = aba;

    // Detectar linha de header pela presença de '%'
    let linhaH = COORDS.ENCARGOS.linhaHeader;
    for (let i = 0; i < Math.min(20, dados.length); i++) {
      if ((dados[i] || []).some(c => c?.toString().includes('%') ||
          c?.toString().toUpperCase().includes('PERCENTUAL'))) {
        linhaH = i; break;
      }
    }

    const headers = dados[linhaH] || [];
    const colunas = detectarColunas(headers, COORDS.ENCARGOS.aliases);
    const colPerc  = colunas.percentual ?? headers.findIndex(h => h?.toString().includes('%'));
    const colGrupo = colunas.grupo ?? 0;

    const lote = [];
    for (let i = linhaH + 1; i < dados.length; i++) {
      const row  = dados[i];
      const nome = row?.[colGrupo]?.toString().trim();
      const perc = colPerc >= 0 ? parseMoeda(row?.[colPerc]) : null;
      if (!nome || perc === null || perc === undefined) continue;
      lote.push({ nome, percentual: perc, tipo: meta.tipo, desonerado: meta.desonerado, grupo: nomeAba });
    }

    if (lote.length) {
      await prisma.encargoSocial.createMany({ data: lote });
    }

    console.log(`  ✅ ${nomeAba.padEnd(4)} — ${meta.descr.padEnd(38)} → ${lote.length} itens`);
    totalGlobal += lote.length;
  }

  console.log(`\n  📊 Total de encargos importados: ${totalGlobal}`);
}

// ─────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────
async function main() {
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║    IMPORTADOR DE PLANILHA — OrçaLivre            ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log(`  Arquivo : ${ARQUIVO}`);
  console.log(`  Estado  : ${ESTADO}`);
  console.log(`  Modo    : ${MODO}`);

  const workbook = abrirPlanilha(ARQUIVO);
  console.log(`\n  Abas disponíveis (${workbook.SheetNames.length}): ${workbook.SheetNames.join(', ')}`);

  const inicio = Date.now();

  if (MODO === 'insumos'  || MODO === 'todos') await importarInsumos(workbook);
  if (MODO === 'orcamento'|| MODO === 'todos') await importarOrcamento(workbook, args.orcamentoId || null);
  if (MODO === 'encargos' || MODO === 'todos') await importarEncargos(workbook);

  const seg = ((Date.now() - inicio) / 1000).toFixed(1);
  console.log(`\n╔══════════════════════════════════════════════════╗`);
  console.log(`║  ✅ Importação concluída em ${seg}s`.padEnd(51) + '║');
  console.log(`╚══════════════════════════════════════════════════╝\n`);

  await prisma.$disconnect();
}

main().catch(async err => {
  console.error('\n❌ Erro fatal:', err.message);
  await prisma.$disconnect();
  process.exit(1);
});
