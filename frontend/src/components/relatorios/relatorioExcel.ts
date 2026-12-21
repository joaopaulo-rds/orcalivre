// src/components/relatorios/relatorioExcel.ts
import * as XLSX from 'xlsx';
import type { OrcamentoDetalhe, EmpresaPerfil } from '../../lib/api';
import {
  formatarDocumentoPerfil,
  formatarRegistroProfissional,
  obterEmailComercial,
} from '../../hooks/useEmpresaPerfil';
import {
  fmtBRL,
  getItensNivel3,
  subtotalCapitulo,
  badgeFonte,
  type MaterialAgrupado,
  type DadosMmoCache,
  type DadosAbertasCache,
  type NodoHierarquia,
} from './relatorioUtils';

export function gerarExcel(
  orc: OrcamentoDetalhe,
  versaoSinapiStr: string,
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = XLSX.utils.book_new();
  const arvore = orc.arvore ?? [];

  // Cálculos financeiros
  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi         = Number(orc.bdiPercentual ?? 0);
  const valorBdi    = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const areaM2      = orc.areaM2 ? Number(orc.areaM2) : null;
  const custoM2     = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;
  const hoje        = new Date().toLocaleDateString('pt-BR');

  // ── Aba 1: Resumo ──────────────────────────────────────────
  const linhasEmissor: (string | number)[][] = [];
  if (empresa?.nome?.trim()) {
    linhasEmissor.push(['Empresa / Profissional', empresa.nome.trim()]);
  }
  const docEmissor = formatarDocumentoPerfil(empresa);
  if (docEmissor) {
    linhasEmissor.push(['Documento', docEmissor]);
  }
  const registroEmissor = formatarRegistroProfissional(empresa);
  if (registroEmissor) {
    linhasEmissor.push(['Registro Profissional', registroEmissor]);
  }
  if (empresa?.responsavelTecnico?.trim()) {
    linhasEmissor.push(['Responsável Técnico', empresa.responsavelTecnico.trim()]);
  }
  const contatoEmissor = [empresa?.telefone?.trim(), obterEmailComercial(empresa)]
    .filter(Boolean)
    .join(' · ');
  if (contatoEmissor) {
    linhasEmissor.push(['Contato', contatoEmissor]);
  }

  const resumoData: (string | number)[][] = [
    ['RESUMO DO ORÇAMENTO'],
    [],
    ...(linhasEmissor.length > 0 ? [...linhasEmissor, []] : []),
    ['Nº do Orçamento', orc.numeroOrcamento ?? '—'],
    ['Nome',            orc.nome],
    ['Cliente',         orc.cliente?.nome ?? '—'],
    ['Data de Emissão', hoje],
    ['Versão SINAPI',   versaoSinapiStr],
    ['Modalidade',      orc.desonerado ? 'Com desoneração' : 'Sem desoneração'],
    ['Estado',          orc.estado ?? '—'],
    ...(areaM2 ? [['Área (m²)', areaM2]] as (string | number)[][] : []),
    [],
    ['VALORES'],
    ['Total sem BDI (R$)',  fmtBRL(totalSemBdi)],
    ['BDI (%)',             `${bdi.toFixed(2).replace('.', ',')}%`],
    ['Valor BDI (R$)',      fmtBRL(valorBdi)],
    ['Total com BDI (R$)',  fmtBRL(totalComBdi)],
    ...(custoM2 ? [['Custo/m² (R$)', fmtBRL(custoM2)]] as (string | number)[][] : []),
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(resumoData);

  // Larguras da aba Resumo
  ws1['!cols'] = [{ wch: 24 }, { wch: 44 }];

  // Estilo da célula título
  const valoresRowIdx = resumoData.findIndex(r => r[0] === 'VALORES');
  if (ws1['A1']) ws1['A1'].s = { font: { bold: true, sz: 14 } };
  if (valoresRowIdx >= 0 && ws1[`A${valoresRowIdx + 1}`]) {
    ws1[`A${valoresRowIdx + 1}`].s = { font: { bold: true } };
  }

  XLSX.utils.book_append_sheet(wb, ws1, 'Resumo');

  // ── Aba 2: Planilha Orçamentária ───────────────────────────
  type Row = (string | number | null)[];
  const planilhaRows: Row[] = [
    ['CÓDIGO', 'BASE', 'DESCRIÇÃO', 'UN', 'QTD', 'PREÇO UNIT. (R$)', 'TOTAL (R$)'],
  ];

  // Índices de linhas de capítulo e de total geral (para estilo pós-criação)
  const capRowIndexes: number[] = [];
  const itemRowIndexes: number[] = [];

  for (const cap of arvore) {
    const itens    = getItensNivel3(cap);
    const subtotal = itens.reduce((acc, item) => acc + Number(item.total ?? 0), 0);

    // Linha do capítulo
    capRowIndexes.push(planilhaRows.length);
    planilhaRows.push([
      cap.codigo ?? '',
      '',
      `${cap.codigo ? cap.codigo + ' · ' : ''}${cap.descricao}`,
      '',
      '',
      '',
      fmtBRL(subtotal),
    ]);

    // Itens
    for (const item of itens) {
      itemRowIndexes.push(planilhaRows.length);
      planilhaRows.push([
        item.codigo ?? '',
        badgeFonte(item.insumo?.fonte),
        item.descricao ?? '',
        item.unidade ?? '',
        item.quantidade != null ? Number(item.quantidade) : '',
        item.precoUnitario != null ? fmtBRL(Number(item.precoUnitario)) : '',
        item.total != null ? fmtBRL(Number(item.total)) : '',
      ]);
    }
  }

  // Linha de total geral
  const totalRowIndex = planilhaRows.length;
  planilhaRows.push([
    '', '', 'TOTAL GERAL DO ORÇAMENTO (com BDI)', '', '', '', fmtBRL(totalComBdi),
  ]);

  const ws2 = XLSX.utils.aoa_to_sheet(planilhaRows);

  // Larguras das colunas
  ws2['!cols'] = [
    { wch: 12 },  // CÓDIGO
    { wch: 10 },  // BASE
    { wch: 60 },  // DESCRIÇÃO
    { wch: 8  },  // UN
    { wch: 12 },  // QTD
    { wch: 18 },  // PREÇO UNIT.
    { wch: 18 },  // TOTAL
  ];

  // Estilo do cabeçalho (linha 0 → linha Excel 1) — clean neutro
  const cabecalhoCols = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  for (const col of cabecalhoCols) {
    const cell = ws2[`${col}1`];
    if (cell) cell.s = {
      font:      { bold: true, color: { rgb: '0F172A' } },
      fill:      { fgColor: { rgb: 'F1F5F9' } },
      alignment: { horizontal: col === 'C' ? 'left' : 'center' },
    };
  }

  // Estilo das linhas de capítulo (cinza claro neutro, negrito)
  for (const rowIdx of capRowIndexes) {
    const excelRow = rowIdx + 1; // aoa_to_sheet: linha 1-indexed
    for (const col of cabecalhoCols) {
      const addr = `${col}${excelRow}`;
      if (!ws2[addr]) ws2[addr] = { t: 's', v: '' };
      ws2[addr].s = {
        font: { bold: true, color: { rgb: '0F172A' } },
        fill: { fgColor: { rgb: 'F1F5F9' } },
      };
    }
  }

  // Estilo da linha de total geral (grafite escuro neutro, texto branco)
  const totalExcelRow = totalRowIndex + 1;
  for (const col of cabecalhoCols) {
    const addr = `${col}${totalExcelRow}`;
    if (!ws2[addr]) ws2[addr] = { t: 's', v: '' };
    ws2[addr].s = {
      font: { bold: true, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '334155' } },
    };
  }

  XLSX.utils.book_append_sheet(wb, ws2, 'Planilha Orçamentária');

  // ── Download ───────────────────────────────────────────────
  const nomeSlug = orc.nome
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 30);
  const numero   = (orc.numeroOrcamento ?? 'SN').replace(/[^a-zA-Z0-9-]/g, '');
  const fileName = `Orcamento_${numero}_${nomeSlug}.xlsx`;

  XLSX.writeFile(wb, fileName);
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

export function gerarExcelResumoCapitulo(orc: OrcamentoDetalhe): void {
  const wb = XLSX.utils.book_new();
  const arvore = orc.arvore ?? [];
  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const rows: (string | number)[][] = [
    ['CAPÍTULO', 'DESCRIÇÃO', 'TOTAL SEM BDI (R$)', 'PARTICIPAÇÃO (%)'],
  ];
  arvore.forEach((cap, idx) => {
    const subtotal = subtotalCapitulo(cap);
    const perc = totalSemBdi > 0 ? (subtotal / totalSemBdi) * 100 : 0;
    rows.push([
      cap.codigo ?? String(idx + 1).padStart(2, '0'),
      cap.descricao,
      Math.round(subtotal * 100) / 100,
      Math.round(perc * 100) / 100,
    ]);
  });
  rows.push(['', 'TOTAL GERAL SEM BDI', Math.round(totalSemBdi * 100) / 100, 100]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 52 }, { wch: 22 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Resumo por Capítulo');
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Resumo_Capitulos', orc));
}

export function gerarExcelCurvaAbc(
  orc: OrcamentoDetalhe,
  itens: Array<{ pos: number; codigo: string | null; descricao: string; unidade: string | null; quantidade: number | null; precoUnitario: number | null; totalCalc: number; perc: number; acumulado: number; classe: string }>,
  totalBase: number,
): void {
  const wb = XLSX.utils.book_new();
  const rows: (string | number)[][] = [
    ['POS.', 'CÓDIGO', 'DESCRIÇÃO', 'UN', 'QTD', 'PREÇO UNIT. (R$)', 'TOTAL (R$)', '%', '% ACUM.', 'CLASSE'],
  ];
  for (const item of itens) {
    rows.push([
      item.pos,
      item.codigo ?? '',
      item.descricao ?? '',
      item.unidade ?? '',
      item.quantidade != null ? Number(item.quantidade) : '',
      item.precoUnitario != null ? Math.round(Number(item.precoUnitario) * 100) / 100 : '',
      Math.round(item.totalCalc * 100) / 100,
      Math.round(item.perc * 100) / 100,
      Math.round(item.acumulado * 100) / 100,
      item.classe,
    ]);
  }
  rows.push(['', '', 'TOTAL GERAL', '', '', '', Math.round(totalBase * 100) / 100, 100, 100, '']);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 7 }, { wch: 14 }, { wch: 55 }, { wch: 8 }, { wch: 12 }, { wch: 18 }, { wch: 18 }, { wch: 10 }, { wch: 12 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Curva ABC');
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Curva_ABC', orc));
}

export function gerarExcelCurvaAbcMateriais(orc: OrcamentoDetalhe, materiais: MaterialAgrupado[]): void {
  const wb = XLSX.utils.book_new();
  const rows: (string | number)[][] = [
    ['POS.', 'CÓDIGO INSUMO', 'DESCRIÇÃO', 'UN', 'QTD TOTAL', 'PREÇO MÉDIO (R$)', 'TOTAL (R$)', '%', '% ACUM.', 'CLASSE'],
  ];
  materiais.forEach((m, i) => {
    rows.push([
      i + 1,
      m.codigoInsumo,
      m.descricao,
      m.unidade,
      Math.round(m.quantidadeTotal * 10000) / 10000,
      Math.round(m.precoUnitarioMedio * 100) / 100,
      Math.round(m.custoTotal * 100) / 100,
      Math.round(m.percentual * 100) / 100,
      Math.round(m.percentualAcumulado * 100) / 100,
      m.classe,
    ]);
  });
  const totalMat = materiais.reduce((s, m) => s + m.custoTotal, 0);
  rows.push(['', '', 'TOTAL MATERIAIS', '', '', '', Math.round(totalMat * 100) / 100, 100, 100, '']);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 7 }, { wch: 16 }, { wch: 55 }, { wch: 8 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 10 }, { wch: 12 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Curva ABC Materiais');
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Curva_ABC_Materiais', orc));
}

export function gerarExcelMaterialMaoObra(orc: OrcamentoDetalhe, dados: DadosMmoCache): void {
  const wb = XLSX.utils.book_new();
  const rows: (string | number)[][] = [
    ['CAPÍTULO', 'DESCRIÇÃO', 'MATERIAL (R$)', 'MÃO DE OBRA (R$)', 'EQUIPAMENTOS (R$)', 'NÃO CLASSIFICADO (R$)', 'TOTAL (R$)'],
  ];
  for (const cap of dados.capitulos) {
    rows.push([
      cap.numero,
      cap.nome,
      Math.round(cap.totalMaterial * 100) / 100,
      Math.round(cap.totalMaoObra * 100) / 100,
      Math.round(cap.totalEquipamento * 100) / 100,
      Math.round(cap.totalNaoClassificado * 100) / 100,
      Math.round(cap.total * 100) / 100,
    ]);
  }
  rows.push([
    '', 'TOTAL GERAL',
    Math.round(dados.totalMaterial * 100) / 100,
    Math.round(dados.totalMaoObra * 100) / 100,
    Math.round(dados.totalEquipamento * 100) / 100,
    Math.round(dados.totalNaoClassificado * 100) / 100,
    Math.round(dados.totalGeral * 100) / 100,
  ]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 48 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Material vs MO');
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Material_vs_MO', orc));
}

export function gerarExcelComposicoesAbertas(orc: OrcamentoDetalhe, dados: DadosAbertasCache): void {
  const wb = XLSX.utils.book_new();
  const rows: (string | number)[][] = [
    ['NÍVEL', 'TIPO', 'CÓDIGO', 'DESCRIÇÃO', 'UN', 'QTD / COEF.', 'R$/UN', 'TOTAL (R$)'],
  ];
  const appendNodos = (nodos: NodoHierarquia[], depth: number) => {
    for (const nodo of nodos) {
      rows.push([
        '  '.repeat(depth + 2) + (nodo.tipo === 'COMPOSICAO' ? 'Subcomp.' : 'Insumo'),
        nodo.tipoClassificado,
        nodo.codigo,
        nodo.descricao,
        nodo.unidade,
        Math.round(nodo.coeficiente * 1000000) / 1000000,
        Math.round(nodo.precoUnitario * 100) / 100,
        Math.round(nodo.custoTotal * 100) / 100,
      ]);
      if (nodo.filhos.length > 0) appendNodos(nodo.filhos, depth + 1);
    }
  };
  for (const cap of dados.capitulos) {
    rows.push(['Capítulo', '', cap.numero, cap.nome, '', '', '', Math.round(cap.totalOrcamento * 100) / 100]);
    for (const item of cap.itens) {
      rows.push([
        '  Item', '', item.codigo, item.descricao, item.unidade,
        Math.round(item.quantidade * 10000) / 10000,
        Math.round(item.precoUnitario * 100) / 100,
        Math.round(item.totalOrcamento * 100) / 100,
      ]);
      appendNodos(item.hierarquia, 0);
    }
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 56 }, { wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Composições Abertas');
  XLSX.writeFile(wb, gerarNomeArquivoExcel('Composicoes_Abertas', orc));
}
