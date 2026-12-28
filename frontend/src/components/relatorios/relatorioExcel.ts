// src/components/relatorios/relatorioExcel.ts
// Geradores dedicados de Excel (.xlsx) para os 6 relatórios + Planilha de Cotação
// + Cronograma Físico-Financeiro (2 abas: Físico-Financeiro e Tarefas Detalhadas).

import * as XLSX from 'xlsx';
import type { CronogramaTarefa, EmpresaPerfil, OrcamentoDetalhe } from '../../lib/api';
import {
  formatarDocumentoPerfil,
  formatarRegistroProfissional,
  obterEmailComercial,
} from '../../hooks/useEmpresaPerfil';
import { getCprbPercentual, parseBdiDetalhes } from '../../lib/bdi';
import {
  badgeOrigemItem,
  getItensNivel3,
  subtotalCapitulo,
  type DadosAbertasCache,
  type DadosMmoCache,
  type MaterialAgrupado,
  type NodoHierarquia,
} from './relatorioUtils';
import { formatarLabelBase, type BaseOrigem } from '../../lib/baseOrigem';
import {
  calcularCronogramaFisicoFinanceiro,
  formatarDataBr,
} from './cronogramaFisicoFinanceiro';

// ─── Formatos numéricos OOXML (compatíveis Excel e LibreOffice) ───

const FMT_BRL = '"R$" #,##0.00';
const FMT_PCT = '0.00%';
const FMT_QTD = '#,##0.####';
const FMT_COEF = '0.000000';
const FMT_INT = '#,##0';

type CellPrimitive = string | number | boolean | null | undefined;
type SheetRow = CellPrimitive[];

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function round4(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function round6(v: number): number {
  return Math.round((v + Number.EPSILON) * 1_000_000) / 1_000_000;
}

function setCellFormat(ws: XLSX.WorkSheet, colIdx0: number, rowIdx1: number, z: string): void {
  const addr = XLSX.utils.encode_cell({ c: colIdx0, r: rowIdx1 - 1 });
  const cell = ws[addr] as XLSX.CellObject | undefined;
  if (cell && cell.t === 'n') {
    cell.z = z;
  }
}

function aplicarFormatosFaixa(
  ws: XLSX.WorkSheet,
  startRow1: number,
  endRow1: number,
  formatos: Record<number, string>,
): void {
  for (let r = startRow1; r <= endRow1; r++) {
    for (const [colStr, z] of Object.entries(formatos)) {
      setCellFormat(ws, Number(colStr), r, z);
    }
  }
}

function setFormulaCell(
  ws: XLSX.WorkSheet,
  colIdx0: number,
  rowIdx1: number,
  formula: string,
  z: string,
  cachedValue: number | string = 0,
): void {
  const addr = XLSX.utils.encode_cell({ c: colIdx0, r: rowIdx1 - 1 });
  const cell: XLSX.CellObject =
    typeof cachedValue === 'string'
      ? { t: 's', f: formula, v: cachedValue, z }
      : { t: 'n', f: formula, v: cachedValue, z };
  ws[addr] = cell;
  expandirRange(ws, colIdx0, rowIdx1 - 1);
}

function expandirRange(ws: XLSX.WorkSheet, c: number, r: number): void {
  const cur = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : { s: { c: 0, r: 0 }, e: { c: 0, r: 0 } };
  if (c < cur.s.c) cur.s.c = c;
  if (r < cur.s.r) cur.s.r = r;
  if (c > cur.e.c) cur.e.c = c;
  if (r > cur.e.r) cur.e.r = r;
  ws['!ref'] = XLSX.utils.encode_range(cur);
}

function colLetter(colIdx0: number): string {
  return XLSX.utils.encode_col(colIdx0);
}

function montarLinhasCabecalhoEmpresa(
  tituloRelatorio: string,
  orc: OrcamentoDetalhe,
  versaoSinapiStr: string,
  empresa?: Partial<EmpresaPerfil> | null,
): SheetRow[] {
  const hoje = new Date().toLocaleDateString('pt-BR');
  const linhas: SheetRow[] = [[tituloRelatorio.toUpperCase()], []];

  const emissorNome = empresa?.nome?.trim();
  const docEmissor = formatarDocumentoPerfil(empresa);
  const registroEmissor = formatarRegistroProfissional(empresa);
  const respTec = empresa?.responsavelTecnico?.trim();
  const contato = [empresa?.telefone?.trim(), obterEmailComercial(empresa)].filter(Boolean).join(' · ');
  const localidade = [empresa?.endereco?.trim(), empresa?.cidadeUf?.trim()].filter(Boolean).join(' · ');

  const temEmissor = Boolean(emissorNome || docEmissor || registroEmissor || respTec || contato || localidade);
  if (emissorNome) linhas.push(['Empresa / Profissional', emissorNome]);
  if (docEmissor) linhas.push(['Documento', docEmissor]);
  if (registroEmissor) linhas.push(['Registro Profissional', registroEmissor]);
  if (respTec) linhas.push(['Responsável Técnico', respTec]);
  if (contato) linhas.push(['Contato', contato]);
  if (localidade) linhas.push(['Endereço / Cidade', localidade]);
  if (temEmissor) linhas.push([]);

  linhas.push(['Nº do Orçamento', orc.numeroOrcamento ?? '—']);
  linhas.push(['Obra / Orçamento', orc.nome]);
  linhas.push(['Cliente', orc.cliente?.nome ?? '—']);
  linhas.push(['Estado / Modalidade', `${orc.estado ?? '—'} · ${orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}`]);
  const refLabel = versaoSinapiStr.includes('GOINFRA') && versaoSinapiStr.includes('·')
    ? 'Bases de Referência'
    : versaoSinapiStr.includes('GOINFRA')
      ? 'Base de Referência'
      : 'Versão SINAPI';
  linhas.push([refLabel, versaoSinapiStr || '—']);
  linhas.push(['Data de Emissão', hoje]);
  linhas.push([]);

  return linhas;
}

export function gerarNomeArquivoExcel(prefixo: string, orc: OrcamentoDetalhe): string {
  const nomeSlug = orc.nome
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 30);
  const numero = (orc.numeroOrcamento ?? 'SN').replace(/[^a-zA-Z0-9-]/g, '');
  return `${prefixo}_${numero}_${nomeSlug}.xlsx`;
}

// ─── 1. Orçamento Analítico (2 abas) ────────────────────────

export function criarWorkbookAnalitico(
  orc: OrcamentoDetalhe,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const arvore = orc.arvore ?? [];

  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi = Number(orc.bdiPercentual ?? 0);
  const valorBdi = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || totalSemBdi + valorBdi;
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const custoM2 = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;
  const bdiDetalhes = parseBdiDetalhes(orc.bdiDetalhesJson);

  // Aba 1: Resumo
  const resumoData: SheetRow[] = [
    ...montarLinhasCabecalhoEmpresa('Resumo do Orçamento', orc, versaoSinapiStr, empresa),
  ];
  if (areaM2 && areaM2 > 0) {
    resumoData.push(['Área da Obra (m²)', areaM2]);
  }
  const idxArea = areaM2 && areaM2 > 0 ? resumoData.length : -1;

  resumoData.push([]);
  resumoData.push(['RESUMO FINANCEIRO', 'VALOR']);
  const rSemBdi = resumoData.push(['Total sem BDI (R$)', round2(totalSemBdi)]);
  const rBdiPct = resumoData.push(['BDI (%)', bdi / 100]);
  const rValorBdi = resumoData.push(['Valor do BDI (R$)', round2(valorBdi)]);
  const rComBdi = resumoData.push(['Total com BDI (R$)', round2(totalComBdi)]);
  const rCustoM2 = custoM2 ? resumoData.push(['Custo por m² (R$)', round2(custoM2)]) : -1;

  const bdiRows: number[] = [];
  if (bdiDetalhes) {
    const cprbVal = getCprbPercentual(bdiDetalhes.cprb);
    resumoData.push([]);
    resumoData.push(['DETALHAMENTO DO BDI (TCU)', 'PERCENTUAL']);
    bdiRows.push(resumoData.push(['Administração Central (AC)', bdiDetalhes.ac / 100]));
    bdiRows.push(resumoData.push(['Seguro e Garantia (S+G)', (bdiDetalhes.s + bdiDetalhes.g) / 100]));
    bdiRows.push(resumoData.push(['Risco (R)', bdiDetalhes.r / 100]));
    bdiRows.push(resumoData.push(['Despesas Financeiras (DF)', bdiDetalhes.df / 100]));
    bdiRows.push(resumoData.push(['Lucro (L)', bdiDetalhes.l / 100]));
    bdiRows.push(
      resumoData.push([
        `Tributos (PIS + COFINS + ISS${cprbVal > 0 ? ' + CPRB' : ''})`,
        bdiDetalhes.tributos / 100,
      ]),
    );
    bdiRows.push(resumoData.push(['BDI Calculado (TCU)', bdi / 100]));
  }

  const ws1 = XLSX.utils.aoa_to_sheet(resumoData);
  if (idxArea > 0) setCellFormat(ws1, 1, idxArea, FMT_QTD);
  setCellFormat(ws1, 1, rSemBdi, FMT_BRL);
  setCellFormat(ws1, 1, rBdiPct, FMT_PCT);
  setCellFormat(ws1, 1, rValorBdi, FMT_BRL);
  setCellFormat(ws1, 1, rComBdi, FMT_BRL);
  if (rCustoM2 > 0) setCellFormat(ws1, 1, rCustoM2, FMT_BRL);
  for (const r of bdiRows) setCellFormat(ws1, 1, r, FMT_PCT);
  ws1['!cols'] = [{ wch: 36 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Resumo');

  // Aba 2: Planilha Orçamentária
  const cabecalho = montarLinhasCabecalhoEmpresa('Planilha Orçamentária Analítica', orc, versaoSinapiStr, empresa);
  const rows: SheetRow[] = [
    ...cabecalho,
    ['CÓDIGO', 'BASE', 'DESCRIÇÃO', 'UN', 'QTD', 'PREÇO UNIT. (R$)', 'TOTAL (R$)'],
  ];
  const firstDataRow = rows.length + 1;

  for (const cap of arvore) {
    const itens = getItensNivel3(cap);
    const subtotal = subtotalCapitulo(cap);
    rows.push([
      cap.codigo ?? '',
      '',
      `${cap.codigo ? `${cap.codigo} · ` : ''}${cap.descricao}`,
      '',
      null,
      null,
      round2(subtotal),
    ]);

    for (const item of itens) {
      rows.push([
        item.codigo ?? '',
        badgeOrigemItem(item),
        item.descricao ?? '',
        item.unidade ?? '',
        item.quantidade != null ? round4(Number(item.quantidade)) : null,
        item.precoUnitario != null ? round2(Number(item.precoUnitario)) : null,
        item.total != null ? round2(Number(item.total)) : null,
      ]);
    }
  }

  const lastDataRow = rows.length;
  rows.push(['', '', 'SUBTOTAL (SEM BDI)', '', null, null, round2(totalSemBdi)]);
  rows.push(['', '', `BDI (${bdi.toFixed(2).replace('.', ',')}%)`, '', null, null, round2(valorBdi)]);
  rows.push(['', '', 'TOTAL GERAL DO ORÇAMENTO (COM BDI)', '', null, null, round2(totalComBdi)]);

  const ws2 = XLSX.utils.aoa_to_sheet(rows);
  if (lastDataRow >= firstDataRow) {
    aplicarFormatosFaixa(ws2, firstDataRow, lastDataRow + 3, {
      4: FMT_QTD,
      5: FMT_BRL,
      6: FMT_BRL,
    });
  } else {
    aplicarFormatosFaixa(ws2, firstDataRow, firstDataRow + 2, { 6: FMT_BRL });
  }
  ws2['!cols'] = [
    { wch: 13 },
    { wch: 10 },
    { wch: 60 },
    { wch: 8 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Planilha Orçamentária');
  return wb;
}

export function gerarExcel(
  orc: OrcamentoDetalhe,
  versaoSinapiStr: string,
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookAnalitico(orc, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Orcamento', orc));
}

// ─── 2. Resumo por Capítulo ─────────────────────────────────

export function criarWorkbookResumoCapitulo(
  orc: OrcamentoDetalhe,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const arvore = orc.arvore ?? [];
  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi = Number(orc.bdiPercentual ?? 0);
  const fatorBdi = 1 + bdi / 100;
  const totalComBdi = Number(orc.totalComBdi ?? 0) || totalSemBdi * fatorBdi;

  const cabecalho = montarLinhasCabecalhoEmpresa('Resumo por Capítulo', orc, versaoSinapiStr, empresa);
  const rows: SheetRow[] = [
    ...cabecalho,
    ['Nº', 'CAPÍTULO', 'QTD. ITENS', 'TOTAL SEM BDI (R$)', 'TOTAL COM BDI (R$)', '% PARTICIPAÇÃO'],
  ];
  const firstDataRow = rows.length + 1;
  let totalItens = 0;

  arvore.forEach((cap, idx) => {
    const itens = getItensNivel3(cap);
    const subtotal = subtotalCapitulo(cap);
    const subtotalComBdi = subtotal * fatorBdi;
    const perc = totalSemBdi > 0 ? subtotal / totalSemBdi : 0;
    totalItens += itens.length;
    rows.push([
      cap.codigo ?? String(idx + 1).padStart(2, '0'),
      cap.descricao,
      itens.length,
      round2(subtotal),
      round2(subtotalComBdi),
      perc,
    ]);
  });

  const lastDataRow = rows.length;
  rows.push(['', 'TOTAL GERAL', totalItens, round2(totalSemBdi), round2(totalComBdi), totalSemBdi > 0 ? 1 : 0]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  if (lastDataRow >= firstDataRow) {
    aplicarFormatosFaixa(ws, firstDataRow, lastDataRow + 1, {
      2: FMT_INT,
      3: FMT_BRL,
      4: FMT_BRL,
      5: FMT_PCT,
    });
  } else {
    aplicarFormatosFaixa(ws, firstDataRow, firstDataRow, {
      2: FMT_INT,
      3: FMT_BRL,
      4: FMT_BRL,
      5: FMT_PCT,
    });
  }
  ws['!cols'] = [{ wch: 10 }, { wch: 52 }, { wch: 12 }, { wch: 20 }, { wch: 20 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Resumo por Capítulo');
  return wb;
}

export function gerarExcelResumoCapitulo(
  orc: OrcamentoDetalhe,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookResumoCapitulo(orc, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Resumo_Capitulos', orc));
}

// ─── 3. Curva ABC do Orçamento ──────────────────────────────

export interface ItemCurvaAbcExcel {
  pos: number;
  codigo: string | null;
  baseOrigem?: BaseOrigem;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  precoUnitario: number | null;
  totalCalc: number;
  perc: number;
  acumulado: number;
  classe: string;
}

export function criarWorkbookCurvaAbc(
  orc: OrcamentoDetalhe,
  itens: ItemCurvaAbcExcel[],
  totalBase: number,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const cabecalho = montarLinhasCabecalhoEmpresa('Curva ABC do Orçamento', orc, versaoSinapiStr, empresa);
  const rows: SheetRow[] = [
    ...cabecalho,
    ['POS.', 'CÓDIGO', 'BASE', 'DESCRIÇÃO', 'UN', 'QTD', 'PREÇO UNIT. (R$)', 'TOTAL (R$)', '%', '% ACUMULADO', 'CLASSE'],
  ];
  const firstDataRow = rows.length + 1;

  for (const item of itens) {
    rows.push([
      item.pos,
      item.codigo ?? '',
      formatarLabelBase(item.baseOrigem),
      item.descricao ?? '',
      item.unidade ?? '',
      item.quantidade != null ? round4(Number(item.quantidade)) : null,
      item.precoUnitario != null ? round2(Number(item.precoUnitario)) : null,
      round2(item.totalCalc),
      item.perc / 100,
      item.acumulado / 100,
      item.classe,
    ]);
  }

  const lastDataRow = rows.length;
  rows.push(['', '', '', 'TOTAL GERAL', '', null, null, round2(totalBase), totalBase > 0 ? 1 : 0, totalBase > 0 ? 1 : 0, '']);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  if (lastDataRow >= firstDataRow) {
    aplicarFormatosFaixa(ws, firstDataRow, lastDataRow + 1, {
      0: FMT_INT,
      5: FMT_QTD,
      6: FMT_BRL,
      7: FMT_BRL,
      8: FMT_PCT,
      9: FMT_PCT,
    });
  } else {
    aplicarFormatosFaixa(ws, firstDataRow, firstDataRow, { 7: FMT_BRL, 8: FMT_PCT, 9: FMT_PCT });
  }
  ws['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 10 },
    { wch: 54 },
    { wch: 8 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
    { wch: 10 },
    { wch: 13 },
    { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Curva ABC Orçamento');
  return wb;
}

export function gerarExcelCurvaAbc(
  orc: OrcamentoDetalhe,
  itens: ItemCurvaAbcExcel[],
  totalBase: number,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookCurvaAbc(orc, itens, totalBase, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Curva_ABC', orc));
}

// ─── 4. Curva ABC dos Materiais + Planilha de Cotação (2 abas) ───

export function criarWorkbookCurvaAbcMateriais(
  orc: OrcamentoDetalhe,
  materiais: MaterialAgrupado[],
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const totalMat = materiais.reduce((s, m) => s + m.custoTotal, 0);

  // Aba 1: Curva ABC Materiais (com coluna BASE preservando Planilha de Cotação F:J intacta)
  const cabecalho1 = montarLinhasCabecalhoEmpresa('Curva ABC dos Materiais', orc, versaoSinapiStr, empresa);
  const rows1: SheetRow[] = [
    ...cabecalho1,
    [
      'POS.',
      'CÓDIGO',
      'BASE',
      'DESCRIÇÃO DO MATERIAL',
      'UN',
      'QTD. TOTAL',
      'PREÇO UNIT. REF. (R$)',
      'TOTAL (R$)',
      '%',
      '% ACUMULADO',
      'CLASSE',
    ],
  ];
  const firstRow1 = rows1.length + 1;

  materiais.forEach((m, i) => {
    rows1.push([
      i + 1,
      m.codigoInsumo,
      formatarLabelBase(m.baseOrigem),
      m.descricao,
      m.unidade,
      round4(m.quantidadeTotal),
      round2(m.precoUnitarioMedio),
      round2(m.custoTotal),
      m.percentual / 100,
      m.percentualAcumulado / 100,
      m.classe,
    ]);
  });

  const lastRow1 = rows1.length;
  rows1.push(['', '', '', 'TOTAL MATERIAIS', '', null, null, round2(totalMat), totalMat > 0 ? 1 : 0, totalMat > 0 ? 1 : 0, '']);

  const ws1 = XLSX.utils.aoa_to_sheet(rows1);
  if (lastRow1 >= firstRow1) {
    aplicarFormatosFaixa(ws1, firstRow1, lastRow1 + 1, {
      0: FMT_INT,
      5: FMT_QTD,
      6: FMT_BRL,
      7: FMT_BRL,
      8: FMT_PCT,
      9: FMT_PCT,
    });
  } else {
    aplicarFormatosFaixa(ws1, firstRow1, firstRow1, { 7: FMT_BRL, 8: FMT_PCT, 9: FMT_PCT });
  }
  ws1['!cols'] = [
    { wch: 7 },
    { wch: 15 },
    { wch: 10 },
    { wch: 52 },
    { wch: 8 },
    { wch: 14 },
    { wch: 20 },
    { wch: 18 },
    { wch: 10 },
    { wch: 13 },
    { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Curva ABC Materiais');

  // Aba 2: Planilha de Cotação (com fórmulas vivas MIN / Total / SUM)
  const cabecalho2 = montarLinhasCabecalhoEmpresa('Planilha de Cotação de Materiais', orc, versaoSinapiStr, empresa);
  const rows2: SheetRow[] = [
    ...cabecalho2,
    [
      'Instrução:',
      'Preencha os preços unitários dos fornecedores nas colunas F, G e H. O menor preço e o total cotado são calculados automaticamente.',
    ],
    [],
    [
      'ITEM',
      'CÓDIGO',
      'MATERIAL',
      'UNID.',
      'QTD. TOTAL',
      'PREÇO FORN. 1 (R$)',
      'PREÇO FORN. 2 (R$)',
      'PREÇO FORN. 3 (R$)',
      'MENOR PREÇO (R$)',
      'TOTAL COTADO (R$)',
    ],
  ];
  const firstDataRow = rows2.length + 1;

  materiais.forEach((m, i) => {
    rows2.push([
      i + 1,
      m.codigoInsumo,
      m.descricao,
      m.unidade,
      round4(m.quantidadeTotal),
      null, // Preço Forn. 1 — livre para preenchimento
      null, // Preço Forn. 2 — livre para preenchimento
      null, // Preço Forn. 3 — livre para preenchimento
      null, // Menor Preço — fórmula aplicada abaixo
      null, // Total Cotado — fórmula aplicada abaixo
    ]);
  });

  const lastDataRow = rows2.length;
  const totalRow1 = lastDataRow + 1;
  rows2.push(['', '', 'TOTAL GERAL COTADO', '', null, null, null, null, null, null]);

  const ws2 = XLSX.utils.aoa_to_sheet(rows2);

  for (let i = 0; i < materiais.length; i++) {
    const r = firstDataRow + i;
    setCellFormat(ws2, 0, r, FMT_INT);
    setCellFormat(ws2, 4, r, FMT_QTD);
    // Formata colunas F, G, H para moeda mesmo estando vazias (quando o fornecedor digitar)
    setFormulaCell(ws2, 8, r, `IF(COUNT(F${r}:H${r})>0,MIN(F${r}:H${r}),"")`, FMT_BRL, '');
    setFormulaCell(ws2, 9, r, `IF(I${r}="","",E${r}*I${r})`, FMT_BRL, '');
  }

  const sumFormula = materiais.length > 0 ? `SUM(J${firstDataRow}:J${lastDataRow})` : '0';
  setFormulaCell(ws2, 9, totalRow1, sumFormula, FMT_BRL, 0);

  ws2['!cols'] = [
    { wch: 7 },
    { wch: 15 },
    { wch: 50 },
    { wch: 8 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 19 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Planilha de Cotação');
  return wb;
}

export function gerarExcelCurvaAbcMateriais(
  orc: OrcamentoDetalhe,
  materiais: MaterialAgrupado[],
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookCurvaAbcMateriais(orc, materiais, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Curva_ABC_Materiais_Cotacao', orc));
}

// ─── 5. Material × Mão de Obra ──────────────────────────────

export function criarWorkbookMaterialMaoObra(
  orc: OrcamentoDetalhe,
  dados: DadosMmoCache,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const cabecalho = montarLinhasCabecalhoEmpresa('Material vs Mão de Obra', orc, versaoSinapiStr, empresa);
  const rows: SheetRow[] = [
    ...cabecalho,
    [
      'Nº',
      'CAPÍTULO',
      'MATERIAL (R$)',
      'MATERIAL (%)',
      'MÃO DE OBRA (R$)',
      'MÃO DE OBRA (%)',
      'EQUIP./OUTROS (R$)',
      'TOTAL CAPÍTULO (R$)',
    ],
  ];
  const firstDataRow = rows.length + 1;

  for (const cap of dados.capitulos) {
    const equipOutros = cap.totalEquipamento + cap.totalNaoClassificado;
    const pMat = cap.total > 0 ? cap.totalMaterial / cap.total : 0;
    const pMo = cap.total > 0 ? cap.totalMaoObra / cap.total : 0;
    rows.push([
      cap.numero,
      cap.nome,
      round2(cap.totalMaterial),
      pMat,
      round2(cap.totalMaoObra),
      pMo,
      round2(equipOutros),
      round2(cap.total),
    ]);
  }

  const lastDataRow = rows.length;
  const totalEquipOutros = dados.totalEquipamento + dados.totalNaoClassificado;
  rows.push([
    '',
    'TOTAL GERAL',
    round2(dados.totalMaterial),
    dados.totalGeral > 0 ? dados.totalMaterial / dados.totalGeral : 0,
    round2(dados.totalMaoObra),
    dados.totalGeral > 0 ? dados.totalMaoObra / dados.totalGeral : 0,
    round2(totalEquipOutros),
    round2(dados.totalGeral),
  ]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  aplicarFormatosFaixa(ws, firstDataRow, Math.max(firstDataRow, lastDataRow + 1), {
    2: FMT_BRL,
    3: FMT_PCT,
    4: FMT_BRL,
    5: FMT_PCT,
    6: FMT_BRL,
    7: FMT_BRL,
  });
  ws['!cols'] = [
    { wch: 10 },
    { wch: 46 },
    { wch: 17 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 19 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Material vs Mão de Obra');
  return wb;
}

export function gerarExcelMaterialMaoObra(
  orc: OrcamentoDetalhe,
  dados: DadosMmoCache,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookMaterialMaoObra(orc, dados, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Material_vs_MO', orc));
}

// ─── 6. Composições Abertas ─────────────────────────────────

export function criarWorkbookComposicoesAbertas(
  orc: OrcamentoDetalhe,
  dados: DadosAbertasCache,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const cabecalho = montarLinhasCabecalhoEmpresa('Composições Abertas (Analítico)', orc, versaoSinapiStr, empresa);
  const rows: SheetRow[] = [
    ...cabecalho,
    [
      'HIERARQUIA',
      'TIPO',
      'CÓDIGO',
      'DESCRIÇÃO',
      'UN',
      'COEFICIENTE',
      'CONSUMO TOTAL',
      'PREÇO UNIT. (R$)',
      'VALOR TOTAL (R$)',
    ],
  ];
  const firstDataRow = rows.length + 1;

  const appendNodos = (nodos: NodoHierarquia[], depth: number) => {
    const indent = '    '.repeat(depth + 2);
    for (const nodo of nodos) {
      const labelNivel = nodo.tipo === 'COMPOSICAO' ? `${indent}Subcomposição` : `${indent}Insumo`;
      rows.push([
        labelNivel,
        nodo.tipoClassificado === 'MAO_DE_OBRA' ? 'MÃO DE OBRA' : 'MATERIAL',
        nodo.codigo,
        nodo.descricao,
        nodo.unidade,
        round6(nodo.coeficiente),
        round4(nodo.quantidadeReal),
        round2(nodo.precoUnitario),
        round2(nodo.custoTotal),
      ]);
      if (nodo.filhos.length > 0) appendNodos(nodo.filhos, depth + 1);
    }
  };

  let totalGeral = 0;
  for (const cap of dados.capitulos) {
    totalGeral += cap.totalOrcamento;
    rows.push(['CAPÍTULO', '', cap.numero, cap.nome, '', null, null, null, round2(cap.totalOrcamento)]);
    for (const item of cap.itens) {
      rows.push([
        '  SERVIÇO',
        formatarLabelBase(item.baseOrigem),
        item.codigo,
        item.descricao,
        item.unidade,
        null,
        round4(item.quantidade),
        round2(item.precoUnitario),
        round2(item.totalOrcamento),
      ]);
      appendNodos(item.hierarquia, 0);
    }
  }

  const lastDataRow = rows.length;
  rows.push(['', '', '', 'TOTAL GERAL', '', null, null, null, round2(totalGeral)]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  aplicarFormatosFaixa(ws, firstDataRow, Math.max(firstDataRow, lastDataRow + 1), {
    5: FMT_COEF,
    6: FMT_QTD,
    7: FMT_BRL,
    8: FMT_BRL,
  });
  ws['!cols'] = [
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 56 },
    { wch: 8 },
    { wch: 14 },
    { wch: 16 },
    { wch: 17 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Composições Abertas');
  return wb;
}

export function gerarExcelComposicoesAbertas(
  orc: OrcamentoDetalhe,
  dados: DadosAbertasCache,
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookComposicoesAbertas(orc, dados, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Composicoes_Abertas', orc));
}

// ─── 7. Cronograma Físico-Financeiro (2 abas) ────────────────

export function criarWorkbookCronograma(
  orc: OrcamentoDetalhe,
  tarefas: CronogramaTarefa[],
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const cff = calcularCronogramaFisicoFinanceiro(orc, tarefas);

  // Aba 1: Físico-Financeiro (matriz capítulos × meses com % e R$)
  const cabecalho1 = montarLinhasCabecalhoEmpresa('Cronograma Físico-Financeiro', orc, versaoSinapiStr, empresa);
  if (cff.status !== 'ok') {
    const wsVazio = XLSX.utils.aoa_to_sheet([
      ...cabecalho1,
      ['Status', cff.motivo ?? 'Cronograma sem dados suficientes para distribuição mensal.'],
    ]);
    wsVazio['!cols'] = [{ wch: 24 }, { wch: 68 }];
    XLSX.utils.book_append_sheet(wb, wsVazio, 'Físico-Financeiro');
  } else {
    cabecalho1.push([
      'Período da Obra',
      `${formatarDataBr(cff.dataInicioObra)} a ${formatarDataBr(cff.dataFimObra)} (${cff.duracaoTotalDias} dias · ${cff.totalMeses} ${cff.totalMeses === 1 ? 'mês' : 'meses'})`,
    ]);
    cabecalho1.push(['Total com BDI (R$)', cff.totalComBdi]);
    cabecalho1.push([]);

    const headerRow: SheetRow = ['Nº', 'CAPÍTULO / ETAPA', 'TOTAL (R$)', 'PESO (%)'];
    for (const mes of cff.meses) {
      headerRow.push(`${mes.labelCurto} (%)`);
      headerRow.push(`${mes.labelCurto} (R$)`);
    }

    const rows1: SheetRow[] = [...cabecalho1, headerRow];
    const firstCapRow = rows1.length + 1;

    for (const cap of cff.capitulos) {
      const linha: SheetRow = [cap.numero, cap.nome, round2(cap.totalComBdi), cap.pesoObra / 100];
      for (const cel of cap.meses) {
        linha.push(cel.percentualCapitulo / 100);
        linha.push(round2(cel.valor));
      }
      rows1.push(linha);
    }

    const lastCapRow = rows1.length;
    const totalMensalRow1 = lastCapRow + 1;
    const totalAcumRow1 = lastCapRow + 2;

    const linhaTotalMensal: SheetRow = ['', 'TOTAL MENSAL', cff.totalComBdi, cff.totalComBdi > 0 ? 1 : 0];
    const linhaTotalAcum: SheetRow = ['', 'TOTAL ACUMULADO', cff.totalComBdi, cff.totalComBdi > 0 ? 1 : 0];
    for (let m = 0; m < cff.meses.length; m++) {
      linhaTotalMensal.push(cff.totaisMensais[m].percentual / 100, cff.totaisMensais[m].valor);
      linhaTotalAcum.push(cff.totaisAcumulados[m].percentual / 100, cff.totaisAcumulados[m].valor);
    }
    rows1.push(linhaTotalMensal, linhaTotalAcum);

    const ws1 = XLSX.utils.aoa_to_sheet(rows1);
    // Formata "Total com BDI" do cabeçalho
    const linhaBdiCab = cabecalho1.findIndex(r => r[0] === 'Total com BDI (R$)') + 1;
    if (linhaBdiCab > 0) setCellFormat(ws1, 1, linhaBdiCab, FMT_BRL);

    // Formata colunas de capítulos
    const formatosCap: Record<number, string> = { 2: FMT_BRL, 3: FMT_PCT };
    for (let m = 0; m < cff.meses.length; m++) {
      formatosCap[4 + m * 2] = FMT_PCT;
      formatosCap[5 + m * 2] = FMT_BRL;
    }
    if (lastCapRow >= firstCapRow) {
      aplicarFormatosFaixa(ws1, firstCapRow, lastCapRow, formatosCap);

      // Fórmulas Excel nas linhas Total Mensal e Total Acumulado
      setFormulaCell(ws1, 2, totalMensalRow1, `SUM(C${firstCapRow}:C${lastCapRow})`, FMT_BRL, cff.totalComBdi);
      setCellFormat(ws1, 3, totalMensalRow1, FMT_PCT);
      setFormulaCell(ws1, 2, totalAcumRow1, `C${totalMensalRow1}`, FMT_BRL, cff.totalComBdi);
      setCellFormat(ws1, 3, totalAcumRow1, FMT_PCT);

      for (let m = 0; m < cff.meses.length; m++) {
        const colPct = 4 + m * 2;
        const colVal = 5 + m * 2;
        const letterVal = colLetter(colVal);
        const letterPrevVal = colLetter(4 + (m - 1) * 2 + 1);

        setFormulaCell(
          ws1,
          colVal,
          totalMensalRow1,
          `SUM(${letterVal}${firstCapRow}:${letterVal}${lastCapRow})`,
          FMT_BRL,
          cff.totaisMensais[m].valor,
        );
        setFormulaCell(
          ws1,
          colPct,
          totalMensalRow1,
          `IF($C$${totalMensalRow1}>0,${letterVal}${totalMensalRow1}/$C$${totalMensalRow1},0)`,
          FMT_PCT,
          cff.totaisMensais[m].percentual / 100,
        );

        const formulaAcum = m === 0
          ? `${letterVal}${totalMensalRow1}`
          : `${letterPrevVal}${totalAcumRow1}+${letterVal}${totalMensalRow1}`;
        setFormulaCell(ws1, colVal, totalAcumRow1, formulaAcum, FMT_BRL, cff.totaisAcumulados[m].valor);
        setFormulaCell(
          ws1,
          colPct,
          totalAcumRow1,
          `IF($C$${totalMensalRow1}>0,${letterVal}${totalAcumRow1}/$C$${totalMensalRow1},0)`,
          FMT_PCT,
          cff.totaisAcumulados[m].percentual / 100,
        );
      }
    }

    const cols1: XLSX.ColInfo[] = [{ wch: 8 }, { wch: 40 }, { wch: 18 }, { wch: 11 }];
    for (let m = 0; m < cff.meses.length; m++) {
      cols1.push({ wch: 12 }, { wch: 16 });
    }
    ws1['!cols'] = cols1;
    XLSX.utils.book_append_sheet(wb, ws1, 'Físico-Financeiro');
  }

  // Aba 2: Tarefas Detalhadas
  const cabecalho2 = montarLinhasCabecalhoEmpresa('Cronograma — Tarefas Detalhadas', orc, versaoSinapiStr, empresa);
  const rows2: SheetRow[] = [
    ...cabecalho2,
    [
      'WBS',
      'NÍVEL',
      'DESCRIÇÃO',
      'INÍCIO',
      'FIM',
      'DURAÇÃO (DIAS)',
      'HORAS MO',
      'EQUIPE',
      'PREDECESSORAS',
      '% CONCLUÍDO',
      'VALOR (R$)',
    ],
  ];
  const firstTarefaRow = rows2.length + 1;

  for (const t of cff.tarefasDetalhadas) {
    rows2.push([
      t.wbs,
      t.nivel === 1 ? 'Capítulo' : 'Tarefa',
      t.nivel === 1 ? t.nome : `  ${t.nome}`,
      formatarDataBr(t.dataInicio),
      formatarDataBr(t.dataFim),
      t.duracaoDias,
      t.horasTotaisMO,
      t.equipeTexto,
      t.predecessoras || '—',
      t.percentConcluido / 100,
      round2(t.valorComBdi),
    ]);
  }

  const lastTarefaRow = rows2.length;
  rows2.push([
    '',
    '',
    'TOTAL GERAL (COM BDI)',
    formatarDataBr(cff.dataInicioObra),
    formatarDataBr(cff.dataFimObra),
    cff.duracaoTotalDias > 0 ? cff.duracaoTotalDias : null,
    null,
    '',
    '',
    cff.percentualRealizadoGeral / 100,
    round2(cff.totalComBdi),
  ]);

  const ws2 = XLSX.utils.aoa_to_sheet(rows2);
  aplicarFormatosFaixa(ws2, firstTarefaRow, Math.max(firstTarefaRow, lastTarefaRow + 1), {
    5: FMT_INT,
    6: FMT_QTD,
    9: FMT_PCT,
    10: FMT_BRL,
  });
  ws2['!cols'] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 48 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 12 },
    { wch: 28 },
    { wch: 16 },
    { wch: 13 },
    { wch: 17 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Tarefas Detalhadas');

  return wb;
}

export function exportarCronogramaExcel(
  orc: OrcamentoDetalhe,
  tarefas: CronogramaTarefa[],
  versaoSinapiStr = '—',
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = criarWorkbookCronograma(orc, tarefas, versaoSinapiStr, empresa);
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Cronograma_Fisico_Financeiro', orc));
}
