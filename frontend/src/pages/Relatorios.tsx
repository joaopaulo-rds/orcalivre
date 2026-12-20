// src/pages/Relatorios.tsx
// ============================================================
// Página de relatórios — somente leitura.
// Lista orçamentos com busca e exibe relatório completo.
// ============================================================

import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { orcamentosApi, sinapiApi } from '../lib/api';
import type { Orcamento, OrcamentoDetalhe, OrcamentoItemNode, FonteInsumo } from '../lib/api';
import type { VersaoSinapi } from '../types/sinapi';
import { useRelatorioCache } from '../hooks/useRelatorioCache';
import { decodificarJwt, obterToken } from '../lib/auth';
import { obterEmpresaLocalCache } from '../lib/appConfig';

function getNomeResponsavel(): string {
  return decodificarJwt(obterToken())?.nome || obterEmpresaLocalCache()?.nome || 'Responsável Técnico';
}

// ─── Helpers ────────────────────────────────────────────────

// Coerção explícita para Number garante formatação correta mesmo
// quando a API retorna Decimal do Prisma serializado como string.
function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  const n = Number(v);
  if (isNaN(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function fmtDataLonga(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
}

function fmtDataCache(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

// Retorna todos os itens nível 3 descendentes de um nó
function getItensNivel3(node: OrcamentoItemNode): OrcamentoItemNode[] {
  if (node.nivel === 3) return [node];
  return node.filhos.flatMap(getItensNivel3);
}

function subtotalCapitulo(cap: OrcamentoItemNode): number {
  // Number() explícito evita concatenação de string quando item.total é Decimal do Prisma
  return getItensNivel3(cap).reduce((acc, item) => acc + Number(item.total ?? 0), 0);
}

function badgeFonte(fonte: FonteInsumo | undefined | null): string {
  if (!fonte) return 'MANUAL';
  if (fonte === 'COMPOSICAO') return 'SINAPI';
  return fonte;
}

function corBadgeFonte(fonte: FonteInsumo | undefined | null): React.CSSProperties {
  const f = badgeFonte(fonte);
  if (f === 'SINAPI') return { background: '#d0eef4', color: '#037a96' };
  if (f === 'TCPO')   return { background: '#dbeafe', color: '#1d4ed8' };
  return { background: '#f1f5f9', color: '#475569' };
}

// ─── Exportação Excel ───────────────────────────────────────

function gerarExcel(orc: OrcamentoDetalhe, versaoSinapiStr: string): void {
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
  const resumoData: (string | number)[][] = [
    ['RESUMO DO ORÇAMENTO'],
    [],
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
  ws1['!cols'] = [{ wch: 22 }, { wch: 40 }];

  // Estilo da célula título
  if (ws1['A1']) ws1['A1'].s = { font: { bold: true, sz: 14 } };
  if (ws1['A12']) ws1['A12'].s = { font: { bold: true } };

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

  // Estilo do cabeçalho (linha 0 → linha Excel 1)
  const cabecalhoCols = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  for (const col of cabecalhoCols) {
    const cell = ws2[`${col}1`];
    if (cell) cell.s = {
      font:      { bold: true, color: { rgb: 'FFFFFF' } },
      fill:      { fgColor: { rgb: '1E293B' } },
      alignment: { horizontal: col === 'C' ? 'left' : 'center' },
    };
  }

  // Estilo das linhas de capítulo (fundo roxo claro, negrito)
  for (const rowIdx of capRowIndexes) {
    const excelRow = rowIdx + 1; // aoa_to_sheet: linha 1-indexed
    for (const col of cabecalhoCols) {
      const addr = `${col}${excelRow}`;
      if (!ws2[addr]) ws2[addr] = { t: 's', v: '' };
      ws2[addr].s = {
        font: { bold: true, color: { rgb: '4C1D95' } },
        fill: { fgColor: { rgb: 'EDE9FE' } },
      };
    }
  }

  // Estilo da linha de total geral (fundo roxo escuro, texto branco)
  const totalExcelRow = totalRowIndex + 1;
  for (const col of cabecalhoCols) {
    const addr = `${col}${totalExcelRow}`;
    if (!ws2[addr]) ws2[addr] = { t: 's', v: '' };
    ws2[addr].s = {
      font: { bold: true, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '4C1D95' } },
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

function gerarNomeArquivoExcel(prefixo: string, orc: OrcamentoDetalhe): string {
  const nomeSlug = orc.nome
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 30);
  const numero = (orc.numeroOrcamento ?? 'SN').replace(/[^a-zA-Z0-9-]/g, '');
  return `${prefixo}_${numero}_${nomeSlug}.xlsx`;
}

function gerarExcelResumoCapitulo(orc: OrcamentoDetalhe): void {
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

function gerarExcelCurvaAbc(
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

function gerarExcelCurvaAbcMateriais(orc: OrcamentoDetalhe, materiais: MaterialAgrupado[]): void {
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

function gerarExcelMaterialMaoObra(orc: OrcamentoDetalhe, dados: DadosMmoCache): void {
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

function gerarExcelComposicoesAbertas(orc: OrcamentoDetalhe, dados: DadosAbertasCache): void {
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

// ─── CSS da página ──────────────────────────────────────────

const PAGE_CSS = `
  .rel-search-input {
    width: 100%;
    max-width: 480px;
    padding: 9px 14px;
    border: 1px solid var(--slate-200);
    border-radius: 8px;
    font-size: 13px;
    color: var(--slate-800);
    background: white;
    outline: none;
    font-family: 'DM Sans', sans-serif;
    transition: border-color .15s, box-shadow .15s;
  }
  .rel-search-input:focus {
    border-color: var(--purple-400);
    box-shadow: 0 0 0 3px rgba(5,136,166,.1);
  }
  .rel-numero {
    font-family: 'DM Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    color: var(--purple-700);
    background: var(--purple-50);
    padding: 2px 7px;
    border-radius: 5px;
    white-space: nowrap;
    letter-spacing: .02em;
  }
  .rel-acoes-faixa {
    background: var(--slate-50);
    border-bottom: 1px solid var(--slate-100);
    padding: 5px 12px;
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .rel-btn-acao {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 10px;
    border: 1px solid var(--slate-200);
    border-radius: 6px;
    background: white;
    font-size: 12px;
    color: var(--slate-600);
    font-family: 'DM Sans', sans-serif;
    cursor: pointer;
    transition: background .12s, border-color .12s, color .12s;
    white-space: nowrap;
  }
  .rel-btn-acao:hover {
    background: var(--slate-100);
    border-color: var(--slate-300);
    color: var(--slate-800);
  }
  .rel-btn-acao.outros {
    border-color: var(--purple-300);
    color: var(--purple-700);
  }
  .rel-btn-acao.outros:hover {
    background: var(--purple-50);
    border-color: var(--purple-400);
    color: var(--purple-800);
  }

  /* ── Modal Outros Relatórios ── */
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,.5);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .modal-box {
    background: white;
    border-radius: 14px;
    width: 520px;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 64px);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    box-shadow: 0 20px 60px rgba(0,0,0,.25);
  }
  .modal-header {
    padding: 20px 24px 16px;
    border-bottom: 1px solid var(--slate-100);
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }
  .modal-header-info { flex: 1; }
  .modal-header-titulo {
    font-size: 16px;
    font-weight: 700;
    color: var(--slate-900);
    margin-bottom: 6px;
  }
  .modal-header-nome {
    font-size: 13px;
    color: var(--slate-600);
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .modal-close {
    background: none;
    border: none;
    font-size: 18px;
    color: var(--slate-400);
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 6px;
    line-height: 1;
    flex-shrink: 0;
    transition: color .12s, background .12s;
  }
  .modal-close:hover { color: var(--slate-700); background: var(--slate-100); }
  .modal-body {
    flex: 1;
    overflow-y: auto;
    padding: 16px 24px 24px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .modal-card {
    border: 1px solid var(--slate-200);
    border-radius: 10px;
    padding: 14px 16px;
    display: flex;
    align-items: center;
    gap: 14px;
    transition: background .1s, border-color .1s;
  }
  .modal-card:hover { background: var(--slate-50); border-color: var(--slate-300); }
  .modal-card-icon { font-size: 22px; flex-shrink: 0; }
  .modal-card-info { flex: 1; }
  .modal-card-nome {
    font-size: 13px;
    font-weight: 600;
    color: var(--slate-800);
    margin-bottom: 2px;
  }
  .modal-card-desc { font-size: 12px; color: var(--slate-500); }
  .modal-btn-gerar {
    padding: 6px 14px;
    border-radius: 6px;
    border: 1px solid var(--purple-300);
    background: var(--purple-50);
    color: var(--purple-700);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background .12s;
  }
  .modal-btn-gerar:hover { background: var(--purple-100); }
`;

// CSS específico do relatório (isolado)
const RELATORIO_CSS = `
  .rpt-wrap {
    max-width: 960px;
    margin: 0 auto;
    background: white;
    border-radius: 12px;
    box-shadow: 0 4px 32px rgba(0,0,0,.10);
    overflow: hidden;
    font-family: 'DM Sans', sans-serif;
  }

  /* ── Cabeçalho ── */
  .rpt-header {
    background: linear-gradient(135deg, #013a47 0%, #037a96 50%, #0588A6 100%);
    padding: 32px 36px 28px;
    color: white;
    position: relative;
    overflow: visible;
  }
  .rpt-header::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 90% 0%, rgba(54,173,198,.25) 0%, transparent 60%);
  }
  .rpt-logo-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 20px;
    position: relative;
  }
  .rpt-logo-icon {
    width: 38px;
    height: 38px;
    background: rgba(255,255,255,.15);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    border: 1px solid rgba(255,255,255,.2);
    flex-shrink: 0;
  }
  .rpt-logo-text {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -.3px;
    color: rgba(255,255,255,.9);
  }
  .rpt-logo-sub {
    font-size: 11px;
    color: rgba(255,255,255,.55);
    margin-top: 1px;
  }
  .rpt-title {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -.5px;
    margin-bottom: 4px;
    position: relative;
  }
  .rpt-subtitle {
    font-size: 13px;
    color: rgba(255,255,255,.65);
    margin-bottom: 24px;
    position: relative;
  }
  .rpt-meta-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 10px;
    position: relative;
  }
  .rpt-meta-card {
    background: rgba(255,255,255,.10);
    border: 1px solid rgba(255,255,255,.15);
    border-radius: 8px;
    padding: 10px 14px;
    backdrop-filter: blur(4px);
  }
  .rpt-meta-label {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: rgba(255,255,255,.55);
    margin-bottom: 4px;
  }
  .rpt-meta-value {
    font-size: 13px;
    font-weight: 600;
    color: white;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ── Resumo executivo ── */
  .rpt-resumo {
    display: grid;
    gap: 0;
    border-bottom: 1px solid #e2e8f0;
  }
  /* grid-template-columns definido via inline style (4 ou 5 colunas) */
  .rpt-resumo-card {
    padding: 20px 22px;
    border-right: 1px solid #e2e8f0;
    background: white;
  }
  .rpt-resumo-card:last-child { border-right: none; }
  .rpt-resumo-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .8px;
    color: #94a3b8;
    margin-bottom: 6px;
  }
  .rpt-resumo-value {
    font-size: 18px;
    font-weight: 700;
    color: #1e293b;
    font-family: 'DM Mono', monospace;
    letter-spacing: -.5px;
  }
  .rpt-resumo-value.destaque {
    font-size: 22px;
    color: #0588A6;
  }
  .rpt-resumo-sub {
    font-size: 11px;
    color: #94a3b8;
    margin-top: 4px;
  }
  .rpt-resumo-sub.custo-m2 {
    font-size: 12px;
    color: #037a96;
    font-weight: 600;
  }

  /* ── Tabela principal ── */
  .rpt-table-wrap {
    padding: 24px 28px;
  }
  .rpt-section-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #94a3b8;
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .rpt-section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #e2e8f0;
  }
  .rpt-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    table-layout: fixed;
  }
  /* Larguras fixas — DESCRIÇÃO ocupa o restante automaticamente */
  .rpt-table col.col-codigo  { width: 88px;  }
  .rpt-table col.col-base    { width: 62px;  }
  .rpt-table col.col-desc    { /* auto */    }
  .rpt-table col.col-un      { width: 44px;  }
  .rpt-table col.col-qtd     { width: 72px;  }
  .rpt-table col.col-preco   { width: 108px; }
  .rpt-table col.col-total   { width: 112px; }
  .rpt-table thead tr {
    background: #1e293b;
    color: white;
  }
  .rpt-table thead th {
    padding: 10px 12px;
    text-align: left;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .8px;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
  }
  .rpt-table thead th.right { text-align: right; }
  .rpt-table td { overflow: hidden; }

  /* Linha de capítulo */
  .rpt-row-cap {
    background: linear-gradient(90deg, #d0eef4 0%, #e8f7fa 100%);
    border-top: 2px solid #6cc4d6;
    border-bottom: 1px solid #ddd6fe;
  }
  .rpt-row-cap td {
    padding: 10px 12px;
    font-weight: 700;
    font-size: 12px;
    color: #013a47;
  }
  .rpt-cap-nome { display: flex; align-items: center; gap: 8px; }
  .rpt-cap-badge {
    width: 6px; height: 6px; border-radius: 50%;
    background: #0588A6; flex-shrink: 0;
  }

  /* Linha de item */
  .rpt-row-item {
    border-bottom: 1px solid #f1f5f9;
    transition: background .1s;
  }
  .rpt-row-item:hover { background: #fafafa; }
  .rpt-row-item td { padding: 9px 12px; color: #334155; vertical-align: top; }

  /* Linha subtotal do capítulo */
  .rpt-row-subtotal td {
    padding: 7px 12px;
    background: #f8fafc;
    border-top: 1px solid #e2e8f0;
    border-bottom: 2px solid #e2e8f0;
    font-size: 11px;
    font-weight: 600;
    color: #037a96;
    text-align: right;
  }
  .rpt-row-subtotal td.left-label { text-align: left; color: #94a3b8; }

  /* Linha vazio */
  .rpt-row-vazio td {
    padding: 10px 12px;
    color: #94a3b8;
    font-style: italic;
    font-size: 12px;
    background: #fafafa;
    border-bottom: 1px solid #f1f5f9;
  }

  /* Badge de fonte */
  .rpt-badge {
    display: inline-block;
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .3px;
    white-space: nowrap;
  }

  /* ── Grid do rodapé: esquerda (total + obs) | direita (BDI) ── */
  .rpt-rodape-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin: 0 28px 16px;
    align-items: stretch;
  }
  .rpt-rodape-col-esq {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  /* ── Caixa de total geral ── */
  .rpt-total-box {
    background: linear-gradient(135deg, #013a47 0%, #037a96 60%, #0588A6 100%);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    color: white;
  }
  .rpt-total-topo { /* cabeçalho */ }
  .rpt-total-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: rgba(255,255,255,.75);
    margin-bottom: 4px;
  }
  .rpt-total-sub {
    font-size: 11px;
    color: rgba(255,255,255,.55);
    line-height: 1.5;
  }
  .rpt-total-centro {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1;
    padding: 12px 0 6px;
  }
  .rpt-total-value {
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -1px;
    font-family: 'DM Mono', monospace;
    white-space: nowrap;
    text-align: center;
  }
  .rpt-total-rodape {
    border-top: 1px solid rgba(255,255,255,.2);
    padding-top: 8px;
    text-align: center;
  }
  .rpt-total-m2 {
    font-size: 12px;
    font-weight: 600;
    color: rgba(255,255,255,.8);
    font-family: 'DM Mono', monospace;
  }

  /* ── Composição do BDI ── */
  .rpt-bdi-wrap { padding: 0 28px 28px; }
  .rpt-bdi-card {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
  }
  .rpt-bdi-titulo {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #037a96;
    border-left: 3px solid #0588A6;
    padding-left: 8px;
    margin-bottom: 14px;
  }
  .rpt-bdi-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .rpt-bdi-table th {
    padding: 8px 14px;
    text-align: left;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .8px;
    text-transform: uppercase;
    background: #f8fafc;
    border-bottom: 2px solid #e2e8f0;
    color: #64748b;
  }
  .rpt-bdi-table th.right { text-align: right; }
  .rpt-bdi-table td {
    padding: 8px 14px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
  }
  .rpt-bdi-table td.right { text-align: right; font-family: 'DM Mono', monospace; }
  .rpt-bdi-table tr.bdi-total td {
    background: #d0eef4;
    font-weight: 700;
    color: #013a47;
    border-top: 2px solid #6cc4d6;
    border-bottom: none;
  }

  /* ── Barra de assinatura (100% largura) ── */
  .rpt-assinatura-bar {
    margin: 0 28px 32px;
  }
  .rpt-footer-box {
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 14px 20px;
    background: #f8fafc;
  }
  .rpt-footer-box.obs { flex: 1; }
  .rpt-footer-title {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .8px;
    color: #94a3b8;
    margin-bottom: 12px;
  }
  .rpt-assinatura-linha {
    border-bottom: 1.5px solid #334155;
    margin-bottom: 6px;
    height: 20px;
  }
  .rpt-assinatura-nome {
    font-size: 12px;
    font-weight: 600;
    color: #334155;
    text-align: center;
  }
  .rpt-obs-lista {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .rpt-obs-lista li {
    font-size: 11px;
    color: #475569;
    padding-left: 14px;
    position: relative;
  }
  .rpt-obs-lista li::before {
    content: '•';
    position: absolute;
    left: 0;
    color: #0588A6;
  }
  .rpt-validade {
    margin-top: 12px;
    padding: 8px 12px;
    background: #d0eef4;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #013a47;
  }
  .rpt-doc-line {
    text-align: center;
    font-size: 10px;
    color: #94a3b8;
    padding: 16px 28px 24px;
    border-top: 1px solid #e2e8f0;
    margin: 0 28px;
  }

  /* ── Badge de cache ── */
  .rpt-cache-badge {
    background: #f0fdf4;
    border-bottom: 1px solid #bbf7d0;
    padding: 5px 24px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: #15803d;
    font-family: 'DM Sans', sans-serif;
    flex-shrink: 0;
  }
  .rpt-cache-recalcular {
    background: none;
    border: 1px solid #86efac;
    border-radius: 5px;
    color: #16a34a;
    font-size: 11px;
    padding: 2px 8px;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    transition: background .12s;
  }
  .rpt-cache-recalcular:hover { background: #dcfce7; }

  /* ── Barra de ações (fora da impressão) ── */
  .rpt-action-bar {
    background: white;
    border-bottom: 1px solid #e2e8f0;
    padding: 10px 24px;
    display: flex;
    align-items: center;
    gap: 12px;
    flex-shrink: 0;
  }
  .rpt-action-center {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .rpt-action-title {
    font-size: 14px;
    font-weight: 700;
    color: #1e293b;
  }
  .rpt-action-numero {
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    font-weight: 600;
    color: #0588A6;
    background: #d0eef4;
    padding: 1px 7px;
    border-radius: 4px;
  }

  /* ── Curva ABC ── */
  .rpt-abc-cards {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin-bottom: 16px;
  }
  .rpt-abc-card {
    border-radius: 8px;
    padding: 12px 16px;
  }
  .rpt-abc-card-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .rpt-abc-card-value {
    font-size: 16px;
    font-weight: 700;
    font-family: 'DM Mono', monospace;
    margin-bottom: 2px;
  }
  .rpt-abc-card-sub {
    font-size: 12px;
    font-weight: 600;
  }
  .rpt-abc-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 700;
    color: white;
    flex-shrink: 0;
  }
  .rpt-abc-sep td {
    padding: 5px 14px;
    background: #f1f5f9;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: #94a3b8;
    text-align: center;
    border-top: 1px solid #e2e8f0;
    border-bottom: 1px solid #e2e8f0;
  }

  /* ── Tabela Resumo por Capítulo ── */
  .rpt-resumo-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  .rpt-resumo-table thead tr {
    background: #1e293b;
    color: white;
  }
  .rpt-resumo-table thead th {
    padding: 10px 14px;
    text-align: left;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .8px;
    text-transform: uppercase;
    white-space: nowrap;
    color: white;
  }
  .rpt-resumo-table thead th.right { text-align: right; }
  .rpt-resumo-table tbody td {
    padding: 12px 14px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
    vertical-align: middle;
  }
  .rpt-resumo-table tbody tr:hover td { background: #fafafa; }
  .rpt-resumo-table tbody tr.cap-total td {
    padding: 12px 14px;
    background: #1e293b;
    color: white;
    font-weight: 700;
    border-top: 2px solid #334155;
    border-bottom: none;
  }
  .rpt-bar-bg {
    width: 100%;
    height: 8px;
    background: #e2e8f0;
    border-radius: 4px;
    overflow: hidden;
    min-width: 80px;
  }
  .rpt-bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #0588A6, #36adc6);
    border-radius: 4px;
  }

  /* ── Composições Abertas (accordion) ── */
  .rpt-ca-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    table-layout: fixed;
  }
  .rpt-ca-table thead tr { background: #1e293b; color: white; }
  .rpt-ca-table thead th {
    padding: 10px 12px;
    text-align: left;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .8px;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    color: white;
  }
  .rpt-ca-table thead th.right { text-align: right; }

  /* Linha de capítulo (nível 1) */
  .rpt-ca-row-cap {
    background: #e8f7fa;
    border-left: 4px solid #0588A6;
    cursor: pointer;
    transition: background .1s;
  }
  .rpt-ca-row-cap:hover { background: #d0eef4; }
  .rpt-ca-row-cap td {
    padding: 9px 12px;
    font-weight: 700;
    font-size: 12px;
    color: #013a47;
    border-top: 2px solid #6cc4d6;
    border-bottom: 1px solid #ddd6fe;
    overflow: hidden;
  }

  /* Linha de item (nível 2) */
  .rpt-ca-row-item {
    background: #f8fafc;
    cursor: pointer;
    transition: background .1s;
  }
  .rpt-ca-row-item:hover { background: #f1f5f9; }
  .rpt-ca-row-item td {
    padding: 8px 12px;
    font-size: 12px;
    color: #334155;
    border-bottom: 1px solid #e2e8f0;
    overflow: hidden;
  }

  /* Linha de insumo (nível 3) */
  .rpt-ca-row-ins td {
    padding: 7px 12px 7px 28px;
    font-size: 11px;
    color: #475569;
    border-bottom: 1px solid #f1f5f9;
    background: white;
    overflow: hidden;
  }
  .rpt-ca-row-ins:hover td { background: #fafafa; }

  /* Linha de subcomposição (nível 3+, expansível) */
  .rpt-ca-row-subcomp td {
    padding: 7px 12px;
    font-size: 11px;
    color: #013a47;
    border-bottom: 1px solid #d0eef4;
    background: #faf5ff;
    overflow: hidden;
  }
  .rpt-ca-row-subcomp:hover td { background: #f3effe; }

  /* Linha sem analítico */
  .rpt-ca-row-semanalit td {
    padding: 7px 12px 7px 28px;
    color: #94a3b8;
    font-style: italic;
    font-size: 11px;
    background: #fafafa;
    border-bottom: 1px solid #f1f5f9;
  }

  /* Ícone de expansão */
  .rpt-ca-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    font-size: 9px;
    color: #0588A6;
    flex-shrink: 0;
    transition: transform .15s;
  }

  /* Botões de controle */
  .rpt-ca-btn-controles {
    display: flex;
    gap: 6px;
    margin-bottom: 12px;
  }
  .rpt-ca-btn {
    padding: 4px 10px;
    border: 1px solid var(--slate-200);
    border-radius: 6px;
    background: white;
    font-size: 11px;
    color: var(--slate-600);
    font-family: 'DM Sans', sans-serif;
    cursor: pointer;
    transition: background .1s, border-color .1s;
  }
  .rpt-ca-btn:hover { background: var(--slate-50); border-color: var(--slate-300); }

  /* ── Impressão ── */
  @media print {
    /* ── 1. Ocultar elementos da UI ── */
    .no-print { display: none !important; }
    nav.sidebar { display: none !important; }
    .topbar { display: none !important; }

    /* ── 2. Quebrar os containers com altura fixa / overflow:hidden ──
       .app  → height:100vh; overflow:hidden  (AppShell.tsx linha 138)
       .main → overflow-y:auto               (AppShell.tsx linha 164)  */
    html, body {
      height: auto !important;
      overflow: visible !important;
      background: white !important;
    }
    .app {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
    }
    .main {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
      padding: 0 !important;
    }

    /* ── 3. Containers internos do RelatorioView ── */
    .rpt-print-root {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
    }
    .rpt-scroll-container {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
      padding: 0 !important;
    }

    /* ── 4. O relatório em si — largura total A4 ── */
    .rpt-wrap {
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      overflow: visible !important;
    }

    /* ── 5. Cabeçalho roxo e cards de metadados ──
       Usa background-color sólido (não gradiente) pois gradientes
       não imprimem de forma confiável no Chrome mesmo com color-adjust.
       backdrop-filter deve ser removido pois não funciona em print. */
    .rpt-header {
      background: #013a47 !important;
      background-color: #013a47 !important;
      background-image: none !important;
      padding: 16px 18px 14px !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-header::before { display: none !important; }
    .rpt-logo-text, .rpt-logo-sub, .rpt-title, .rpt-subtitle {
      color: white !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-title  { font-size: 18px !important; }
    .rpt-meta-grid {
      display: grid !important;
      grid-template-columns: repeat(5, 1fr) !important;
      gap: 6px !important;
    }
    .rpt-meta-card {
      display: block !important;
      background: #037a96 !important;
      background-color: #037a96 !important;
      border: 1.5px solid #36adc6 !important;
      border-radius: 6px !important;
      padding: 7px 10px !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-meta-label {
      display: block !important;
      color: #ddd6fe !important;
      font-size: 7pt !important;
      font-weight: 600 !important;
      text-transform: uppercase !important;
      letter-spacing: .5px !important;
      margin-bottom: 2px !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-meta-value {
      display: block !important;
      color: #ffffff !important;
      font-size: 9pt !important;
      font-weight: 700 !important;
      white-space: normal !important;
      overflow: visible !important;
      text-overflow: clip !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ── 6. Ajuste de tamanhos para caber em A4 ── */

    /* Resumo executivo: reduzir padding */
    .rpt-resumo-card { padding: 12px 14px !important; }
    .rpt-resumo-value { font-size: 14px !important; }
    .rpt-resumo-value.destaque { font-size: 16px !important; }

    /* Tabela principal: fonte menor */
    .rpt-table-wrap { padding: 16px 18px !important; }
    .rpt-table { font-size: 10px !important; }
    /* Thead: fundo escuro mas não preto, para distinguir do browser header */
    .rpt-table thead tr {
      background: #334155 !important;
      background-color: #334155 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-table thead th {
      padding: 7px 8px !important;
      font-size: 8px !important;
      color: white !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-table td { padding: 0 !important; }
    .rpt-row-item td { padding: 6px 8px !important; }
    .rpt-row-cap td  { padding: 7px 8px !important; }

    /* Cabeçalho da tabela repetido em cada página */
    thead { display: table-header-group !important; }

    /* Rodapé e assinatura */
    .rpt-rodape-grid { margin: 0 18px 12px !important; gap: 10px !important; }
    .rpt-assinatura-bar { margin: 0 18px 16px !important; }
    .rpt-bdi-card { padding: 14px !important; }
    .rpt-bdi-table { font-size: 10px !important; }
    .rpt-total-value { font-size: 18px !important; }

    /* ── 7. Controle de quebra de página ── */
    .rpt-row-cap         { page-break-inside: avoid !important; break-inside: avoid !important; }
    .rpt-rodape-grid     { page-break-inside: avoid !important; break-inside: avoid !important; }
    .rpt-rodape-col-esq  { page-break-inside: avoid !important; break-inside: avoid !important; }
    .rpt-footer-box.obs  { page-break-inside: avoid !important; break-inside: avoid !important; overflow: visible !important; height: auto !important; }
    .rpt-assinatura-bar  { page-break-inside: avoid !important; break-inside: avoid !important; }

    /* ── Curva ABC (impressão) ── */
    .rpt-abc-cards { gap: 6px !important; margin-bottom: 10px !important; }
    .rpt-abc-card {
      padding: 8px 10px !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-abc-card-value { font-size: 12px !important; }
    .rpt-abc-badge {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-abc-sep td {
      padding: 4px 8px !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ── Tabela Resumo por Capítulo (impressão) ── */
    .rpt-resumo-table { font-size: 10px !important; }
    .rpt-resumo-table thead tr {
      background: #334155 !important;
      background-color: #334155 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-resumo-table thead th {
      padding: 7px 8px !important;
      font-size: 8px !important;
      color: white !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-resumo-table tbody td { padding: 8px 10px !important; }
    .rpt-resumo-table tbody tr.cap-total td {
      background: #1e293b !important;
      background-color: #1e293b !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-bar-fill {
      background: #0588A6 !important;
      background-color: #0588A6 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ── Composições Abertas (impressão) ── */
    /* Forçar todos os níveis visíveis na impressão */
    .rpt-ca-row-item,
    .rpt-ca-row-ins,
    .rpt-ca-row-subcomp,
    .rpt-ca-row-semanalit { display: table-row !important; }
    /* Esconder ícones e botões de controle */
    .rpt-ca-icon { display: none !important; }
    .rpt-ca-btn-controles { display: none !important; }
    /* Thead escuro (compatível com impressão) */
    .rpt-ca-table thead tr {
      background: #334155 !important;
      background-color: #334155 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-ca-table thead th {
      font-size: 8px !important;
      padding: 6px 8px !important;
      color: white !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    /* Linha de capítulo */
    .rpt-ca-row-cap {
      background: #d0eef4 !important;
      background-color: #d0eef4 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .rpt-ca-row-cap td { padding: 6px 8px !important; font-size: 10px !important; }
    /* Linhas de item e insumo */
    .rpt-ca-row-item td { padding: 5px 8px !important; font-size: 10px !important; }
    .rpt-ca-row-ins td { padding: 4px 8px 4px 16px !important; font-size: 9px !important; }
    .rpt-ca-row-semanalit td { padding: 4px 8px 4px 16px !important; font-size: 9px !important; }

    /* ── 8. Cores exatas na impressão ── */
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page {
      size: A4 portrait;
      margin: 12mm 10mm 18mm 10mm;
    }

  }
`;

// ─── Componente visual do relatório ─────────────────────────

interface RelatorioProps {
  orc: OrcamentoDetalhe;
  versaoSinapi: { mes: number; ano: number } | null;
  onVoltar: () => void;
  onExportarExcel: () => void;
  excelLoading: boolean;
}

function RelatorioView({ orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading }: RelatorioProps) {
  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];

  // Cálculos financeiros (Number() explícito para Prisma Decimal)
  const totalSemBdi  = Number(orc.totalSemBdi ?? 0);
  const bdi          = Number(orc.bdiPercentual ?? 0);
  const valorBdi     = totalSemBdi * (bdi / 100);
  const totalComBdi  = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const areaM2       = orc.areaM2 ? Number(orc.areaM2) : null;
  const custoM2      = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;

  // Contagens
  const totalItens = arvore.flatMap(getItensNivel3).length;
  const sinapiStr  = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações — fora da impressão */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={onExportarExcel}
          disabled={excelLoading}
          style={{ padding: '4px 10px', opacity: excelLoading ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            // Instrução: no diálogo de impressão do Chrome, desmarque
            // "Cabeçalhos e rodapés" para remover o título da página impresso pelo browser.
            window.print();
          }}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Área rolável do relatório */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* ── Cabeçalho roxo ── */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              Orçamento Analítico de Obra · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* ── Resumo executivo ── */}
          <div
            className="rpt-resumo"
            style={{ gridTemplateColumns: `repeat(${custoM2 ? 5 : 4}, 1fr)` }}
          >
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total sem BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(totalSemBdi)}</div>
              <div className="rpt-resumo-sub">
                {arvore.length} cap. · {totalItens} iten{totalItens !== 1 ? 's' : ''}
              </div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">BDI</div>
              <div className="rpt-resumo-value">{bdi.toFixed(2).replace('.', ',')}%</div>
              <div className="rpt-resumo-sub">{orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Valor BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(valorBdi)}</div>
              <div className="rpt-resumo-sub">Incidência sobre custo direto</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total com BDI</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(totalComBdi)}</div>
              <div className="rpt-resumo-sub">Valor final da proposta</div>
            </div>
            {custoM2 && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Custo/m²</div>
                <div className="rpt-resumo-value destaque">{fmtBRL(custoM2)}</div>
                <div className="rpt-resumo-sub">{areaM2?.toLocaleString('pt-BR')} m² de área</div>
              </div>
            )}
          </div>

          {/* ── Tabela principal ── */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Composição do Orçamento</div>
            <table className="rpt-table">
              <colgroup>
                <col className="col-codigo" />
                <col className="col-base" />
                <col className="col-desc" />
                <col className="col-un" />
                <col className="col-qtd" />
                <col className="col-preco" />
                <col className="col-total" />
              </colgroup>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Base</th>
                  <th>Descrição</th>
                  <th>Un</th>
                  <th className="right">Qtd</th>
                  <th className="right">Preço Unit.</th>
                  <th className="right">Total</th>
                </tr>
              </thead>
              <tbody>
                {arvore.map(cap => {
                  const itens    = getItensNivel3(cap);
                  const subtotal = subtotalCapitulo(cap);
                  const percCap  = totalSemBdi > 0 ? (subtotal / totalSemBdi * 100) : 0;

                  return (
                    <>
                      {/* Linha do capítulo */}
                      <tr key={`cap-${cap.id}`} className="rpt-row-cap">
                        <td colSpan={6}>
                          <div className="rpt-cap-nome">
                            <span className="rpt-cap-badge" />
                            <span>{cap.codigo ? `${cap.codigo} · ` : ''}{cap.descricao}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontSize: 12, whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: 10, color: '#0588A6', marginBottom: 2, fontFamily: "'DM Sans', sans-serif", fontWeight: 400 }}>
                            {itens.length} iten{itens.length !== 1 ? 's' : ''} · {percCap.toFixed(1)}% do total
                          </div>
                          {fmtBRL(subtotal)}
                        </td>
                      </tr>

                      {/* Itens do capítulo */}
                      {itens.length === 0 ? (
                        <tr key={`vazio-${cap.id}`} className="rpt-row-vazio">
                          <td colSpan={7}>Sem itens lançados neste capítulo</td>
                        </tr>
                      ) : (
                        itens.map(item => (
                          <tr key={item.id} className="rpt-row-item">
                            <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                              {item.codigo ?? '—'}
                            </td>
                            <td>
                              <span
                                className="rpt-badge"
                                style={corBadgeFonte(item.insumo?.fonte)}
                              >
                                {badgeFonte(item.insumo?.fonte)}
                              </span>
                            </td>
                            <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{item.descricao}</td>
                            <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                              {item.unidade ?? '—'}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                              {item.quantidade != null
                                ? item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
                                : '—'}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                              {fmtBRL(item.precoUnitario)}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                              {fmtBRL(item.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ── Rodapé: grid 2 colunas (esq: total+obs | dir: BDI) ── */}
          <div className="rpt-rodape-grid">

            {/* Coluna esquerda: total geral + observações */}
            <div className="rpt-rodape-col-esq">

              {/* Card roxo do total geral */}
              <div className="rpt-total-box">
                <div className="rpt-total-topo">
                  <div className="rpt-total-label">
                    Total Geral do Orçamento (com BDI {bdi.toFixed(2).replace('.', ',')}%)
                  </div>
                  <div className="rpt-total-sub">
                    {arvore.length} capítulo{arvore.length !== 1 ? 's' : ''} · {totalItens} iten{totalItens !== 1 ? 's' : ''}
                    {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
                  </div>
                </div>
                <div className="rpt-total-centro">
                  <div className="rpt-total-value">{fmtBRL(totalComBdi)}</div>
                </div>
                {custoM2 ? (
                  <div className="rpt-total-rodape">
                    <div className="rpt-total-m2">Custo/m²: {fmtBRL(custoM2)}</div>
                  </div>
                ) : (
                  <div style={{ borderTop: '1px solid rgba(255,255,255,.2)', paddingTop: 8 }} />
                )}
              </div>

              {/* Card de observações */}
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações</div>
                <ul className="rpt-obs-lista">
                  <li>
                    Orçamento elaborado com base na tabela SINAPI {sinapiStr}{' '}
                    ({orc.estado ?? 'BR'}), modalidade {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                  </li>
                  <li>BDI de {bdi.toFixed(2).replace('.', ',')}% calculado conforme metodologia TCU.</li>
                  <li>Preços sujeitos a reajuste conforme variação do INCC.</li>
                  <li>Quantitativos baseados em projeto fornecido pelo cliente.</li>
                  <li>Não inclui custos de projeto, regularização ou licenças.</li>
                </ul>
                <div className="rpt-validade">
                  Validade desta proposta: 30 dias a partir da data de emissão.
                </div>
              </div>

            </div>

            {/* Coluna direita: Resumo do BDI aplicado */}
            <div className="rpt-bdi-card">
              <div className="rpt-bdi-titulo">Resumo do BDI Aplicado</div>
              <table className="rpt-bdi-table">
                <thead>
                  <tr>
                    <th>Descrição</th>
                    <th className="right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Custo Direto (sem BDI)</td>
                    <td className="right">{fmtBRL(totalSemBdi)}</td>
                  </tr>
                  <tr>
                    <td>Percentual de BDI aplicado</td>
                    <td className="right" style={{ color: '#0588A6', fontWeight: 600 }}>
                      {bdi.toFixed(2).replace('.', ',')}%
                    </td>
                  </tr>
                  <tr>
                    <td>Valor do BDI</td>
                    <td className="right">{fmtBRL(valorBdi)}</td>
                  </tr>
                  <tr className="bdi-total">
                    <td>Total com BDI</td>
                    <td className="right">{fmtBRL(totalComBdi)}</td>
                  </tr>
                </tbody>
              </table>
              <div style={{ fontSize: 10, color: '#64748b', marginTop: 10, lineHeight: 1.45 }}>
                O percentual global acima reflete o BDI configurado neste orçamento (metodologia TCU). O detalhamento por parcela (AC, SG, R, DF, L e tributos) pode ser parametrizado futuramente.
              </div>
            </div>

          </div>

          {/* ── Barra de assinatura (100% largura) ── */}
          <div className="rpt-assinatura-bar">
            <div className="rpt-footer-box">
              <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
              <div className="rpt-assinatura-linha" />
              <div className="rpt-assinatura-nome">{getNomeResponsavel()}</div>
            </div>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Resumo por Capítulo ─────────────────────────────────────

interface ResumoPorCapituloProps {
  orc: OrcamentoDetalhe;
  versaoSinapi: { mes: number; ano: number } | null;
  onVoltar: () => void;
  onExportarExcel: () => void;
  excelLoading: boolean;
  onRecalcular?: () => void;
}

function ResumoPorCapituloView({ orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading, onRecalcular }: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<{ ok: true }>('resumo-capitulo', orc.id, orc.updatedAt);
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);

  useEffect(() => {
    const c = cache.getCache();
    if (c) { setCacheInfo({ geradoEm: c.geradoEm }); }
    else    { cache.setCache({ ok: true }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function recalcular() { cache.clearCache(); onRecalcular?.(); }

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];

  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi         = Number(orc.bdiPercentual ?? 0);
  const valorBdi    = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const areaM2      = orc.areaM2 ? Number(orc.areaM2) : null;
  const custoM2     = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;

  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  const capitulos = arvore.map((cap, idx) => {
    const subtotal = subtotalCapitulo(cap);
    const perc     = totalSemBdi > 0 ? (subtotal / totalSemBdi * 100) : 0;
    return { cap, idx, subtotal, perc };
  });

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Resumo por Capítulo</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => gerarExcelResumoCapitulo(orc)}
          disabled={excelLoading}
          style={{ padding: '4px 10px', opacity: excelLoading ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Badge de cache */}
      {cacheInfo && (
        <div className="rpt-cache-badge no-print">
          ⚡ Carregado do cache · gerado em {fmtDataCache(cacheInfo.geradoEm)}
          <button className="rpt-cache-recalcular" onClick={recalcular}>🔄 Recalcular</button>
        </div>
      )}

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* Cabeçalho roxo */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              Resumo por Capítulo · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Resumo executivo */}
          <div
            className="rpt-resumo"
            style={{ gridTemplateColumns: `repeat(${custoM2 ? 5 : 4}, 1fr)` }}
          >
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total sem BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(totalSemBdi)}</div>
              <div className="rpt-resumo-sub">{arvore.length} capítulo{arvore.length !== 1 ? 's' : ''}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">BDI</div>
              <div className="rpt-resumo-value">{bdi.toFixed(2).replace('.', ',')}%</div>
              <div className="rpt-resumo-sub">{orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Valor BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(valorBdi)}</div>
              <div className="rpt-resumo-sub">Incidência sobre custo direto</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total com BDI</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(totalComBdi)}</div>
              <div className="rpt-resumo-sub">Valor final da proposta</div>
            </div>
            {custoM2 && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Custo/m²</div>
                <div className="rpt-resumo-value destaque">{fmtBRL(custoM2)}</div>
                <div className="rpt-resumo-sub">{areaM2?.toLocaleString('pt-BR')} m² de área</div>
              </div>
            )}
          </div>

          {/* Tabela de capítulos */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Distribuição por Capítulo</div>
            <table className="rpt-resumo-table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>Nº</th>
                  <th>Capítulo</th>
                  <th className="right" style={{ width: 150 }}>Total (R$)</th>
                  <th className="right" style={{ width: 90 }}>% do Total</th>
                  <th style={{ width: 160 }}>Participação</th>
                </tr>
              </thead>
              <tbody>
                {capitulos.map(({ cap, idx, subtotal, perc }) => (
                  <tr key={cap.id}>
                    <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 12 }}>
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="rpt-cap-badge" />
                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{cap.descricao}</span>
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                      {fmtBRL(subtotal)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96', fontWeight: 600 }}>
                      {perc.toFixed(1)}%
                    </td>
                    <td>
                      <div className="rpt-bar-bg">
                        <div className="rpt-bar-fill" style={{ width: `${perc}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
                {capitulos.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#94a3b8', padding: '20px 14px', fontStyle: 'italic' }}>
                      Nenhum capítulo encontrado
                    </td>
                  </tr>
                )}
                <tr className="cap-total">
                  <td colSpan={2}>TOTAL GERAL</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalSemBdi)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Caixa de total geral */}
          <div style={{ padding: '0 28px 28px' }}>
            <div className="rpt-total-box">
              <div className="rpt-total-topo">
                <div className="rpt-total-label">
                  Total Geral do Orçamento (com BDI {bdi.toFixed(2).replace('.', ',')}%)
                </div>
                <div className="rpt-total-sub">
                  {arvore.length} capítulo{arvore.length !== 1 ? 's' : ''}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
                </div>
              </div>
              <div className="rpt-total-centro">
                <div className="rpt-total-value">{fmtBRL(totalComBdi)}</div>
              </div>
              {custoM2 ? (
                <div className="rpt-total-rodape">
                  <div className="rpt-total-m2">Custo/m²: {fmtBRL(custoM2)}</div>
                </div>
              ) : (
                <div style={{ borderTop: '1px solid rgba(255,255,255,.2)', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações + Assinatura */}
          <div className="rpt-assinatura-bar">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações</div>
                <ul className="rpt-obs-lista">
                  <li>
                    Orçamento elaborado com base na tabela SINAPI {sinapiStr}{' '}
                    ({orc.estado ?? 'BR'}), modalidade {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                  </li>
                  <li>BDI de {bdi.toFixed(2).replace('.', ',')}% calculado conforme metodologia TCU.</li>
                  <li>Preços sujeitos a reajuste conforme variação do INCC.</li>
                  <li>Quantitativos baseados em projeto fornecido pelo cliente.</li>
                  <li>Não inclui custos de projeto, regularização ou licenças.</li>
                </ul>
                <div className="rpt-validade">
                  Validade desta proposta: 30 dias a partir da data de emissão.
                </div>
              </div>
              <div className="rpt-footer-box">
                <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
                <div className="rpt-assinatura-linha" />
                <div className="rpt-assinatura-nome">{getNomeResponsavel()}</div>
              </div>
            </div>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Curva ABC do Orçamento ──────────────────────────────────

interface CurvaAbcProps extends ResumoPorCapituloProps {
  tituloSecao?: string;
  subtituloSecao?: string;
  observacaoEspecifica?: string;
  filtrarItens?: (item: OrcamentoItemNode) => boolean;
}

function CurvaAbcView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading, onRecalcular,
  tituloSecao = 'Curva ABC do Orçamento',
  subtituloSecao,
  observacaoEspecifica,
  filtrarItens,
}: CurvaAbcProps) {
  const cache = useRelatorioCache<{ ok: true }>('curva-abc', orc.id, orc.updatedAt);
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);

  useEffect(() => {
    const c = cache.getCache();
    if (c) { setCacheInfo({ geradoEm: c.geradoEm }); }
    else    { cache.setCache({ ok: true }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function recalcular() { cache.clearCache(); onRecalcular?.(); }

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];

  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi         = Number(orc.bdiPercentual ?? 0);
  const valorBdi    = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const areaM2      = orc.areaM2 ? Number(orc.areaM2) : null;
  const custoM2     = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;

  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  // Lógica ABC — ordena por valor total decrescente e classifica
  const todosItens = arvore.flatMap(getItensNivel3).filter(filtrarItens ?? (() => true));
  const itensOrdenados = todosItens
    .map(item => ({
      ...item,
      totalCalc: Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0),
    }))
    .sort((a, b) => b.totalCalc - a.totalCalc);

  // totalBase: usa totalSemBdi do orçamento; fallback para soma dos itens calculados
  const totalBase = totalSemBdi > 0
    ? totalSemBdi
    : itensOrdenados.reduce((s, i) => s + i.totalCalc, 0);

  let acumulado = 0;
  type ItemAbc = (typeof itensOrdenados)[number] & {
    pos: number;
    perc: number;
    acumulado: number;
    classe: 'A' | 'B' | 'C';
  };
  const itensAbc: ItemAbc[] = itensOrdenados.map((item, i) => {
    const perc = totalBase > 0 ? (item.totalCalc / totalBase * 100) : 0;
    const acumuladoAntes = acumulado;
    acumulado += perc;
    let classe: 'A' | 'B' | 'C';
    if (acumuladoAntes < 80) classe = 'A';
    else if (acumuladoAntes < 95) classe = 'B';
    else classe = 'C';
    return { ...item, pos: i + 1, perc, acumulado, classe };
  });

  // Estatísticas por classe
  const statsAbc = (['A', 'B', 'C'] as const).map(cls => {
    const items = itensAbc.filter(i => i.classe === cls);
    const total = items.reduce((s, i) => s + i.totalCalc, 0);
    const perc  = totalBase > 0 ? total / totalBase * 100 : 0;
    return { cls, count: items.length, total, perc };
  });

  const classeConfig = {
    A: { bg: '#fef2f2', border: '#fecaca', cor: '#dc2626', label: 'Classe A', desc: 'Alto impacto — aprox. 80% do valor total' },
    B: { bg: '#fffbeb', border: '#fde68a', cor: '#d97706', label: 'Classe B', desc: 'Médio impacto — faixa de 80% a 95%' },
    C: { bg: '#f0fdf4', border: '#bbf7d0', cor: '#16a34a', label: 'Classe C', desc: 'Baixo impacto — acima de 95% acumulado' },
  };

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">{tituloSecao}</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => gerarExcelCurvaAbc(orc, itensAbc, totalBase)}
          disabled={excelLoading}
          style={{ padding: '4px 10px', opacity: excelLoading ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Badge de cache */}
      {cacheInfo && (
        <div className="rpt-cache-badge no-print">
          ⚡ Carregado do cache · gerado em {fmtDataCache(cacheInfo.geradoEm)}
          <button className="rpt-cache-recalcular" onClick={recalcular}>🔄 Recalcular</button>
        </div>
      )}

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* Cabeçalho roxo */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              {tituloSecao} · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Resumo executivo */}
          <div
            className="rpt-resumo"
            style={{ gridTemplateColumns: `repeat(${custoM2 ? 5 : 4}, 1fr)` }}
          >
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total sem BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(totalSemBdi)}</div>
              <div className="rpt-resumo-sub">{itensAbc.length} iten{itensAbc.length !== 1 ? 's' : ''}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">BDI</div>
              <div className="rpt-resumo-value">{bdi.toFixed(2).replace('.', ',')}%</div>
              <div className="rpt-resumo-sub">{orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Valor BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(valorBdi)}</div>
              <div className="rpt-resumo-sub">Incidência sobre custo direto</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total com BDI</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(totalComBdi)}</div>
              <div className="rpt-resumo-sub">Valor final da proposta</div>
            </div>
            {custoM2 && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Custo/m²</div>
                <div className="rpt-resumo-value destaque">{fmtBRL(custoM2)}</div>
                <div className="rpt-resumo-sub">{areaM2?.toLocaleString('pt-BR')} m² de área</div>
              </div>
            )}
          </div>

          {/* Tabela ABC */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">{tituloSecao}</div>
            {subtituloSecao && (
              <div style={{ fontSize: 11, color: '#64748b', marginBottom: 12, marginTop: -6 }}>
                {subtituloSecao}
              </div>
            )}

            {/* Cards de resumo por classe */}
            <div className="rpt-abc-cards">
              {statsAbc.map(({ cls, count, perc }) => {
                const cfg = classeConfig[cls];
                return (
                  <div
                    key={cls}
                    className="rpt-abc-card"
                    style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}
                  >
                    <div className="rpt-abc-card-label" style={{ color: cfg.cor }}>{cfg.label}</div>
                    <div className="rpt-abc-card-value" style={{ color: cfg.cor }}>
                      {perc.toFixed(1)}% do valor
                    </div>
                    <div className="rpt-abc-card-sub" style={{ color: cfg.cor }}>
                      {count} iten{count !== 1 ? 's' : ''}
                    </div>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{cfg.desc}</div>
                  </div>
                );
              })}
            </div>

            <table className="rpt-resumo-table" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: 40 }} />
                <col style={{ width: 70 }} />
                <col />
                <col style={{ width: 45 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 55 }} />
                <col style={{ width: 65 }} />
                <col style={{ width: 55 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Pos.</th>
                  <th>Código</th>
                  <th>Descrição</th>
                  <th>Un</th>
                  <th className="right">Qtd</th>
                  <th className="right">Preço Unit.</th>
                  <th className="right">Total (R$)</th>
                  <th className="right">%</th>
                  <th className="right">% Acum.</th>
                  <th>Classe</th>
                </tr>
              </thead>
              <tbody>
                {itensAbc.flatMap((item, i) => {
                  const prevClasse = i > 0 ? itensAbc[i - 1].classe : null;
                  const showSep = prevClasse !== null && prevClasse !== item.classe;
                  const cfg = classeConfig[item.classe];
                  const rows: JSX.Element[] = [];
                  if (showSep) {
                    rows.push(
                      <tr key={`sep-${item.id}`} className="rpt-abc-sep">
                        <td colSpan={10}>— CLASSE {item.classe} —</td>
                      </tr>
                    );
                  }
                  rows.push(
                    <tr key={item.id}>
                      <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        {String(item.pos).padStart(2, '0')}
                      </td>
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                        {item.codigo ?? '—'}
                      </td>
                      <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{item.descricao}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{item.unidade ?? '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {item.quantidade != null
                          ? Number(item.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 4 })
                          : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {fmtBRL(item.precoUnitario)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {fmtBRL(item.totalCalc)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
                        {item.perc.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {item.acumulado.toFixed(1)}%
                      </td>
                      <td>
                        <span className="rpt-abc-badge" style={{ background: cfg.cor }}>
                          {item.classe}
                        </span>
                      </td>
                    </tr>
                  );
                  return rows;
                })}
                {itensAbc.length === 0 && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', color: '#94a3b8', padding: '20px 14px', fontStyle: 'italic' }}>
                      Nenhum item encontrado
                    </td>
                  </tr>
                )}
                <tr className="cap-total">
                  <td colSpan={6}>TOTAL GERAL</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalBase)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Caixa de total geral */}
          <div style={{ padding: '0 28px 28px' }}>
            <div className="rpt-total-box">
              <div className="rpt-total-topo">
                <div className="rpt-total-label">
                  Total Geral do Orçamento (com BDI {bdi.toFixed(2).replace('.', ',')}%)
                </div>
                <div className="rpt-total-sub">
                  {itensAbc.length} iten{itensAbc.length !== 1 ? 's' : ''} · {arvore.length} capítulo{arvore.length !== 1 ? 's' : ''}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
                </div>
              </div>
              <div className="rpt-total-centro">
                <div className="rpt-total-value">{fmtBRL(totalComBdi)}</div>
              </div>
              {custoM2 ? (
                <div className="rpt-total-rodape">
                  <div className="rpt-total-m2">Custo/m²: {fmtBRL(custoM2)}</div>
                </div>
              ) : (
                <div style={{ borderTop: '1px solid rgba(255,255,255,.2)', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações + Assinatura */}
          <div className="rpt-assinatura-bar">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações</div>
                <ul className="rpt-obs-lista">
                  {observacaoEspecifica && <li>{observacaoEspecifica}</li>}
                  <li>Itens classe A representam aprox. 80% do custo — recebem controle prioritário de preços e quantitativos.</li>
                  <li>Itens classe B compõem a faixa de 80% a 95% do custo total.</li>
                  <li>Itens classe C são de menor impacto financeiro individual (acima de 95% acumulado).</li>
                  <li>
                    Base SINAPI {sinapiStr} ({orc.estado ?? 'BR'}), modalidade{' '}
                    {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                  </li>
                </ul>
              </div>
              <div className="rpt-footer-box">
                <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
                <div className="rpt-assinatura-linha" />
                <div className="rpt-assinatura-nome">{getNomeResponsavel()}</div>
              </div>
            </div>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Curva ABC dos Materiais ──────────────────────────────────

const PALAVRAS_MAO_DE_OBRA = [
  // Ofícios básicos
  'SERVENTE', 'PEDREIRO', 'CARPINTEIRO', 'ENCANADOR',
  'ELETRICISTA', 'PINTOR', 'ARMADOR',
  // Trabalhadores por regime / encargos
  'HORISTA', 'ENCARGOS COMPLEMENTARES',
  // Funções de operação e supervisão
  'OPERADOR', 'OFICIAL', 'AJUDANTE', 'MOTORISTA', 'VIGIA',
  'MESTRE', 'ENCARREGADO', 'TÉCNICO', 'ENGENHEIRO', 'TOPÓGRAFO', 'AUXILIAR',
  // Ofícios especializados
  'CALDEIREIRO', 'MONTADOR', 'SOLDADOR', 'SERRALHEIRO',
  'IMPERMEABILIZADOR', 'AZULEJISTA', 'GESSEIRO', 'MARMORISTA',
  'VIDRACEIRO', 'JARDINEIRO',
];

function isDescricaoMaterial(desc: string): boolean {
  const upper = desc.toUpperCase();
  return !PALAVRAS_MAO_DE_OBRA.some(p => upper.includes(p));
}

// Insumo já resolvido com quantidade real (coeficientes acumulados × qtd do orçamento)
interface InsumoResolvido {
  itemCodigo: string;
  itemDescricao: string;
  unidade: string;
  quantidade: number;    // quantidade real = produto de todos os coeficientes até este nível
  precoUnitario: number; // preço unitário do insumo na UF solicitada
}

/**
 * Busca recursiva de insumos dentro de uma composição SINAPI.
 * Desce em subcomposições (itemTipo === 'COMPOSICAO') até profundidade máxima 4.
 * O set `visitados` previne loops em referências cíclicas.
 * Cada ramo recebe uma cópia do set para não bloquear irmãos.
 */
async function resolverInsumosRecursivo(
  codigo: string,
  quantidadeParent: number,
  uf: string,
  desonerado: boolean,
  profundidade = 0,
  visitados: Set<string> = new Set(),
): Promise<InsumoResolvido[]> {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  let comp;
  try {
    comp = await sinapiApi.detalheComposicao(codigo, uf || undefined, desonerado);
  } catch {
    return [];
  }

  const resultado: InsumoResolvido[] = [];

  for (const it of comp.itens ?? []) {
    const coef     = Number(it.coeficiente);
    const qtdFilho = coef * quantidadeParent;

    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        itemCodigo:    it.itemCodigo,
        itemDescricao: it.itemDescricao,
        unidade:       it.unidade,
        quantidade:    qtdFilho,
        precoUnitario: Number(it.precoUnitario ?? 0),
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      // Cópia do set para não bloquear ramos irmãos
      const filhos = await resolverInsumosRecursivo(
        it.itemCodigo,
        qtdFilho,
        uf,
        desonerado,
        profundidade + 1,
        new Set(visitados),
      );
      resultado.push(...filhos);
    }
  }

  return resultado;
}

interface MaterialAgrupado {
  codigoInsumo: string;
  descricao: string;
  unidade: string;
  quantidadeTotal: number;
  custoTotal: number;
  precoUnitarioMedio: number; // custoTotal / quantidadeTotal (preço médio ponderado)
  percentual: number;
  percentualAcumulado: number;
  classe: 'A' | 'B' | 'C';
}

function CurvaAbcMateriaisView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<MaterialAgrupado[]>('curva-abc-materiais-v5', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [materiais, setMateriais] = useState<MaterialAgrupado[]>([]);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  const classeConfig = {
    A: { bg: '#fef2f2', border: '#fecaca', cor: '#dc2626', label: 'Classe A', desc: 'Alto impacto — aprox. 80% do custo de materiais' },
    B: { bg: '#fffbeb', border: '#fde68a', cor: '#d97706', label: 'Classe B', desc: 'Médio impacto — faixa de 80% a 95%' },
    C: { bg: '#f0fdf4', border: '#bbf7d0', cor: '#16a34a', label: 'Classe C', desc: 'Baixo impacto — acima de 95% acumulado' },
  };

  useEffect(() => {
    const c = cache.getCache();
    if (c) {
      setMateriais(c.dados);
      setCacheInfo({ geradoEm: c.geradoEm });
      setStatus('done');
    } else {
      cancelRef.current = false;
      runAnalisar();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAnalisar() {
    const itens3 = arvore.flatMap(getItensNivel3).filter(it => it.codigo);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const mapa = new Map<string, { descricao: string; unidade: string; quantidadeTotal: number; custoTotal: number }>();
    const uf          = orc.estado ?? '';
    const desonerado  = orc.desonerado;

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      const qtdItem  = Number(item.quantidade ?? 0);
      const totalReal = Number(item.total ?? 0) || (qtdItem * Number(item.precoUnitario ?? 0));

      // Resolve todos os insumos folha de forma recursiva (desce em subcomposições)
      const insumos = await resolverInsumosRecursivo(item.codigo!, qtdItem, uf, desonerado);

      if (insumos.length === 0) {
        // Sem analítico → tratar item inteiro como material se não for mão de obra
        if (!isDescricaoMaterial(item.descricao ?? '')) continue;
        const codigo = item.codigo!;
        const entry = mapa.get(codigo);
        if (entry) {
          entry.quantidadeTotal += qtdItem;
          entry.custoTotal      += totalReal;
        } else {
          mapa.set(codigo, {
            descricao:       item.descricao ?? '',
            unidade:         item.unidade ?? '',
            quantidadeTotal: qtdItem,
            custoTotal:      totalReal,
          });
        }
        continue;
      }

      // Filtrar insumos materiais
      const insumosMat = insumos.filter(ins => isDescricaoMaterial(ins.itemDescricao));
      if (insumosMat.length === 0) continue;

      // Calcular custos pelo analítico para obter proporções
      const custoMatAnalitico  = insumosMat.reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
      const custoTotalAnalitico = insumos.reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);

      // Valor real de material deste item (proporcional ao analítico, ou total se só há materiais)
      const propMat      = custoTotalAnalitico > 0 ? custoMatAnalitico / custoTotalAnalitico : 1;
      const valorMatReal = totalReal * propMat;

      // Distribuir valorMatReal entre os insumos materiais pelo peso de cada um
      // Para insumos sem preço, usa quantidade como peso (fallback)
      const pesoTotal = custoMatAnalitico > 0
        ? custoMatAnalitico
        : insumosMat.reduce((s, ins) => s + ins.quantidade, 0);

      for (const ins of insumosMat) {
        if (cancelRef.current) { setStatus('idle'); return; }
        const pesoIns   = custoMatAnalitico > 0
          ? ins.quantidade * (Number(ins.precoUnitario) || 0)
          : ins.quantidade;
        const custoIns  = pesoTotal > 0 ? valorMatReal * (pesoIns / pesoTotal) : 0;
        const entry = mapa.get(ins.itemCodigo);
        if (entry) {
          entry.quantidadeTotal += ins.quantidade;
          entry.custoTotal      += custoIns;
        } else {
          mapa.set(ins.itemCodigo, {
            descricao:       ins.itemDescricao,
            unidade:         ins.unidade,
            quantidadeTotal: ins.quantidade,
            custoTotal:      custoIns,
          });
        }
      }
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    // Ordenar por custoTotal desc e classificar ABC
    const sorted = Array.from(mapa.entries())
      .map(([codigoInsumo, v]) => ({ codigoInsumo, ...v }))
      .sort((a, b) => b.custoTotal - a.custoTotal);

    const totalMat = sorted.reduce((s, m) => s + m.custoTotal, 0);
    let acum = 0;
    const resultado: MaterialAgrupado[] = sorted.map(m => {
      const percentual        = totalMat > 0 ? (m.custoTotal / totalMat) * 100 : 0;
      const acumAntes         = acum;
      acum                   += percentual;
      const classe: 'A' | 'B' | 'C' = acumAntes < 80 ? 'A' : acumAntes < 95 ? 'B' : 'C';
      const precoUnitarioMedio = m.quantidadeTotal > 0 ? m.custoTotal / m.quantidadeTotal : 0;
      return { ...m, precoUnitarioMedio, percentual, percentualAcumulado: acum, classe };
    });

    setMateriais(resultado);
    setStatus('done');
    cache.setCache(resultado);
    setCacheInfo({ geradoEm: new Date().toISOString() });
  }

  function recalcular() {
    cache.clearCache();
    setCacheInfo(null);
    cancelRef.current = false;
    runAnalisar();
  }

  // ── Tela de progresso ────────────────────────────────────────
  if (status === 'loading') {
    const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;
    return (
      <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <style>{RELATORIO_CSS}</style>
        <div className="rpt-action-bar no-print">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { cancelRef.current = true; onVoltar(); }}
            style={{ padding: '4px 10px' }}
          >
            ← Cancelar
          </button>
          <div className="rpt-action-center">
            <span className="rpt-action-title">Curva ABC dos Materiais</span>
            <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: '#1e293b' }}>
              Analisando composições SINAPI...
            </div>
            <div style={{ background: '#f1f5f9', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 12 }}>
              <div style={{
                height: '100%',
                background: 'linear-gradient(90deg, #0588A6, #36adc6)',
                width: `${pct}%`,
                transition: 'width 0.2s ease',
              }} />
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>
              {progresso.atual} / {progresso.total} composições
            </div>
            <div style={{
              fontSize: 12, color: '#94a3b8', maxWidth: 440, margin: '0 auto',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {progresso.descricao || '—'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Idle (flash de 1 frame antes do useEffect) ───────────────
  if (status === 'idle') {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <style>{RELATORIO_CSS}</style>
      </div>
    );
  }

  // ── Resultado ────────────────────────────────────────────────
  const totalMateriais = materiais.reduce((s, m) => s + m.custoTotal, 0);
  const statsAbc = (['A', 'B', 'C'] as const).map(cls => {
    const items = materiais.filter(m => m.classe === cls);
    const total = items.reduce((s, m) => s + m.custoTotal, 0);
    const perc  = totalMateriais > 0 ? total / totalMateriais * 100 : 0;
    return { cls, count: items.length, total, perc };
  });
  const custoM2mat = areaM2 && areaM2 > 0 ? totalMateriais / areaM2 : null;

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Curva ABC dos Materiais</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => gerarExcelCurvaAbcMateriais(orc, materiais)}
          disabled={excelLoading || materiais.length === 0}
          style={{ padding: '4px 10px', opacity: excelLoading || materiais.length === 0 ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Badge de cache */}
      {cacheInfo && (
        <div className="rpt-cache-badge no-print">
          ⚡ Carregado do cache · gerado em {fmtDataCache(cacheInfo.geradoEm)}
          <button className="rpt-cache-recalcular" onClick={recalcular}>🔄 Recalcular</button>
        </div>
      )}

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* Cabeçalho roxo */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              Curva ABC dos Materiais · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Resumo executivo */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: `repeat(${custoM2mat ? 4 : 3}, 1fr)` }}>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total de Materiais</div>
              <div className="rpt-resumo-value">{fmtBRL(totalMateriais)}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Insumos Únicos</div>
              <div className="rpt-resumo-value">{materiais.length}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Itens Classe A</div>
              <div className="rpt-resumo-value">{statsAbc[0].count}</div>
            </div>
            {custoM2mat && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Material/m²</div>
                <div className="rpt-resumo-value">{fmtBRL(custoM2mat)}</div>
              </div>
            )}
          </div>

          {/* Tabela ABC de materiais */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Curva ABC dos Materiais</div>
            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 12, marginTop: -6 }}>
              Custo proporcional ao total do serviço · Mão de obra excluída por descrição SINAPI
            </div>

            {/* Cards por classe */}
            <div className="rpt-abc-cards">
              {statsAbc.map(({ cls, count, perc }) => {
                const cfg = classeConfig[cls];
                return (
                  <div key={cls} className="rpt-abc-card" style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}>
                    <div className="rpt-abc-card-label" style={{ color: cfg.cor }}>{cfg.label}</div>
                    <div className="rpt-abc-card-value" style={{ color: cfg.cor }}>{perc.toFixed(1)}% do custo</div>
                    <div className="rpt-abc-card-sub" style={{ color: cfg.cor }}>{count} insumo{count !== 1 ? 's' : ''}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{cfg.desc}</div>
                  </div>
                );
              })}
            </div>

            <table className="rpt-resumo-table" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: 40 }} />
                <col style={{ width: 70 }} />
                <col />
                <col style={{ width: 45 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 55 }} />
                <col style={{ width: 65 }} />
                <col style={{ width: 55 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Pos.</th>
                  <th>Código</th>
                  <th>Descrição (Material)</th>
                  <th>Un</th>
                  <th className="right">Qtd Total</th>
                  <th className="right">Preço Unit.</th>
                  <th className="right">Custo Total (R$)</th>
                  <th className="right">%</th>
                  <th className="right">% Acum.</th>
                  <th>Classe</th>
                </tr>
              </thead>
              <tbody>
                {materiais.flatMap((mat, i) => {
                  const prevClasse = i > 0 ? materiais[i - 1].classe : null;
                  const showSep    = prevClasse !== null && prevClasse !== mat.classe;
                  const cfg        = classeConfig[mat.classe];
                  const rows: JSX.Element[] = [];
                  if (showSep) {
                    rows.push(
                      <tr key={`sep-${mat.codigoInsumo}`} className="rpt-abc-sep">
                        <td colSpan={10}>— CLASSE {mat.classe} —</td>
                      </tr>
                    );
                  }
                  rows.push(
                    <tr key={mat.codigoInsumo}>
                      <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        {String(i + 1).padStart(2, '0')}
                      </td>
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                        {mat.codigoInsumo}
                      </td>
                      <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{mat.descricao}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{mat.unidade || '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {mat.quantidadeTotal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {mat.precoUnitarioMedio > 0 ? fmtBRL(mat.precoUnitarioMedio) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {fmtBRL(mat.custoTotal)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
                        {mat.percentual.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {mat.percentualAcumulado.toFixed(1)}%
                      </td>
                      <td>
                        <span className="rpt-abc-badge" style={{ background: cfg.cor }}>
                          {mat.classe}
                        </span>
                      </td>
                    </tr>
                  );
                  return rows;
                })}
                {materiais.length === 0 && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', color: '#94a3b8', padding: '20px 14px', fontStyle: 'italic' }}>
                      Nenhum material encontrado — verifique se os itens possuem código SINAPI
                    </td>
                  </tr>
                )}
                <tr className="cap-total">
                  <td colSpan={5}>TOTAL MATERIAIS</td>
                  <td />
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMateriais)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Caixa de total */}
          <div style={{ padding: '0 28px 28px' }}>
            <div className="rpt-total-box">
              <div className="rpt-total-topo">
                <div className="rpt-total-label">Total de Materiais do Orçamento</div>
                <div className="rpt-total-sub">
                  {materiais.length} insumo{materiais.length !== 1 ? 's' : ''} · {arvore.length} capítulo{arvore.length !== 1 ? 's' : ''}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
                </div>
              </div>
              <div className="rpt-total-centro">
                <div className="rpt-total-value">{fmtBRL(totalMateriais)}</div>
              </div>
              {custoM2mat ? (
                <div className="rpt-total-rodape">
                  <div className="rpt-total-m2">Material/m²: {fmtBRL(custoM2mat)}</div>
                </div>
              ) : (
                <div style={{ borderTop: '1px solid rgba(255,255,255,.2)', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações + Assinatura */}
          <div className="rpt-assinatura-bar">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações</div>
                <ul className="rpt-obs-lista">
                  <li>Custo de materiais estimado proporcionalmente ao custo total de cada composição SINAPI.</li>
                  <li>Itens classe A representam aprox. 80% do custo de materiais — prioridade no controle de compras.</li>
                  <li>Mão de obra excluída com base nas descrições dos insumos SINAPI.</li>
                  <li>
                    Base SINAPI {sinapiStr} ({orc.estado ?? 'BR'}), modalidade{' '}
                    {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                  </li>
                </ul>
              </div>
              <div className="rpt-footer-box">
                <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
                <div className="rpt-assinatura-linha" />
                <div className="rpt-assinatura-nome">{getNomeResponsavel()}</div>
              </div>
            </div>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Material vs Mão de Obra ──────────────────────────────────

interface CapituloDistribuicao {
  numero: string;
  nome: string;
  totalMaterial: number;
  totalMaoObra: number;
  totalEquipamento: number;
  totalNaoClassificado: number;
  total: number;
}

interface DadosMmoCache {
  capitulos: CapituloDistribuicao[];
  totalMaterial: number;
  totalMaoObra: number;
  totalEquipamento: number;
  totalNaoClassificado: number;
  totalGeral: number;
}

function MaterialVsMaoDeObraView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<DadosMmoCache>('material-mao-obra-v8', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [dados, setDados] = useState<DadosMmoCache | null>(null);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  useEffect(() => {
    const c = cache.getCache();
    if (c) {
      setDados(c.dados);
      setCacheInfo({ geradoEm: c.geradoEm });
      setStatus('done');
    } else {
      cancelRef.current = false;
      runAnalisar();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAnalisar() {
    // Todos os itens nível 3, incluindo os sem código SINAPI
    const itens3 = arvore.flatMap(getItensNivel3);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const uf         = orc.estado ?? '';
    const desonerado = orc.desonerado;

    // mapa: capituloId → acumuladores
    const mapaCapitulo = new Map<string, {
      mat: number; mdo: number; eqp: number; nao: number;
    }>();

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      // Descobrir capítulo pai (nível 1) deste item
      let capId = '';
      for (const cap of arvore) {
        if (getItensNivel3(cap).some(it => it.id === item.id)) {
          capId = cap.id;
          break;
        }
      }
      if (!capId) continue;

      if (!mapaCapitulo.has(capId)) {
        mapaCapitulo.set(capId, { mat: 0, mdo: 0, eqp: 0, nao: 0 });
      }

      const entry   = mapaCapitulo.get(capId)!;
      const totalReal = Number(item.total ?? 0) || (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));

      // Item sem código SINAPI (manual) → não classificado
      if (!item.codigo) {
        entry.nao += totalReal;
        continue;
      }

      const qtdItem = Number(item.quantidade ?? 0);
      const insumos = await resolverInsumosRecursivo(item.codigo, qtdItem, uf, desonerado);

      if (cancelRef.current) { setStatus('idle'); return; }

      if (insumos.length === 0) {
        // Sem analítico → insumo direto SINAPI; classificar pela descrição do próprio item
        const descUpper = (item.descricao ?? '').toUpperCase();
        if (PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p))) {
          entry.mdo += totalReal;
        } else {
          entry.mat += totalReal;
        }
      } else {
        // Usar analítico apenas para determinar a proporção mat/mdo
        // O valor real distribuído é sempre item.total do orçamento
        const custoMat = insumos
          .filter(ins => isDescricaoMaterial(ins.itemDescricao))
          .reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
        const custoMdo = insumos
          .filter(ins => !isDescricaoMaterial(ins.itemDescricao))
          .reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
        const custoTotalAnalitico = custoMat + custoMdo;

        if (custoTotalAnalitico > 0) {
          // Distribuir o valor real do orçamento proporcionalmente
          entry.mat += totalReal * (custoMat / custoTotalAnalitico);
          entry.mdo += totalReal * (custoMdo / custoTotalAnalitico);
        } else {
          // Analítico sem preços — classificar pela descrição do item
          const descUpper = (item.descricao ?? '').toUpperCase();
          if (PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p))) {
            entry.mdo += totalReal;
          } else {
            entry.mat += totalReal;
          }
        }
      }
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    // Percorre TODOS os capítulos nível 1 da árvore para preservar ordem
    const capitulos: CapituloDistribuicao[] = arvore.map((cap, idx) => {
      const e = mapaCapitulo.get(cap.id);
      return {
        numero:               cap.codigo ?? String(idx + 1),
        nome:                 cap.descricao,
        totalMaterial:        e?.mat ?? 0,
        totalMaoObra:         e?.mdo ?? 0,
        totalEquipamento:     e?.eqp ?? 0,
        totalNaoClassificado: e?.nao ?? 0,
        total:                e ? e.mat + e.mdo + e.eqp + e.nao : 0,
      };
    });

    const totalMaterial        = capitulos.reduce((s, c) => s + c.totalMaterial, 0);
    const totalMaoObra         = capitulos.reduce((s, c) => s + c.totalMaoObra, 0);
    const totalEquipamento     = capitulos.reduce((s, c) => s + c.totalEquipamento, 0);
    const totalNaoClassificado = capitulos.reduce((s, c) => s + c.totalNaoClassificado, 0);
    const totalGeral           = totalMaterial + totalMaoObra + totalEquipamento + totalNaoClassificado;

    const resultado: DadosMmoCache = {
      capitulos, totalMaterial, totalMaoObra, totalEquipamento, totalNaoClassificado, totalGeral,
    };
    setDados(resultado);
    setStatus('done');
    cache.setCache(resultado);
    setCacheInfo({ geradoEm: new Date().toISOString() });
  }

  function recalcular() {
    cache.clearCache();
    setCacheInfo(null);
    cancelRef.current = false;
    runAnalisar();
  }

  // ── Tela de progresso ────────────────────────────────────────
  if (status === 'loading') {
    const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;
    return (
      <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <style>{RELATORIO_CSS}</style>
        <div className="rpt-action-bar no-print">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { cancelRef.current = true; onVoltar(); }}
            style={{ padding: '4px 10px' }}
          >
            ← Cancelar
          </button>
          <div className="rpt-action-center">
            <span className="rpt-action-title">Material vs Mão de Obra</span>
            <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: '#1e293b' }}>
              Analisando composições SINAPI...
            </div>
            <div style={{ background: '#f1f5f9', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 12 }}>
              <div style={{
                height: '100%',
                background: 'linear-gradient(90deg, #0588A6, #36adc6)',
                width: `${pct}%`,
                transition: 'width 0.2s ease',
              }} />
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>
              {progresso.atual} / {progresso.total} composições
            </div>
            <div style={{
              fontSize: 12, color: '#94a3b8', maxWidth: 440, margin: '0 auto',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {progresso.descricao || '—'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Idle ─────────────────────────────────────────────────────
  if (status === 'idle' || !dados) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <style>{RELATORIO_CSS}</style>
      </div>
    );
  }

  // ── Resultado ────────────────────────────────────────────────
  const { capitulos, totalMaterial, totalMaoObra, totalEquipamento, totalNaoClassificado, totalGeral } = dados;
  const percMat = totalGeral > 0 ? (totalMaterial        / totalGeral) * 100 : 0;
  const percMdo = totalGeral > 0 ? (totalMaoObra         / totalGeral) * 100 : 0;
  const percEqp = totalGeral > 0 ? (totalEquipamento     / totalGeral) * 100 : 0;
  const percNao = totalGeral > 0 ? (totalNaoClassificado / totalGeral) * 100 : 0;
  const temEquip    = totalEquipamento     > 0;
  const temNaoClass = totalNaoClassificado > 0;
  const maiorTotal  = Math.max(...capitulos.map(c => c.total), 1);
  const custoM2mmo  = areaM2 && areaM2 > 0 ? totalGeral / areaM2 : null;

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Material vs Mão de Obra</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => { if (dados) gerarExcelMaterialMaoObra(orc, dados); }}
          disabled={excelLoading || !dados}
          style={{ padding: '4px 10px', opacity: excelLoading || !dados ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Badge de cache */}
      {cacheInfo && (
        <div className="rpt-cache-badge no-print">
          ⚡ Carregado do cache · gerado em {fmtDataCache(cacheInfo.geradoEm)}
          <button className="rpt-cache-recalcular" onClick={recalcular}>🔄 Recalcular</button>
        </div>
      )}

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* Cabeçalho roxo */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              Material vs Mão de Obra · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Cards de resumo — 3 fixos + 1 condicional se houver não classificado */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: `repeat(${temNaoClass ? 4 : 3}, 1fr)` }}>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #0588A6' }}>
              <div className="rpt-resumo-label">Total Material</div>
              <div className="rpt-resumo-value" style={{ color: '#0588A6' }}>{fmtBRL(totalMaterial)}</div>
              <div className="rpt-resumo-sub">{percMat.toFixed(1)}% do total geral</div>
            </div>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #1d4ed8' }}>
              <div className="rpt-resumo-label">Total Mão de Obra</div>
              <div className="rpt-resumo-value" style={{ color: '#1d4ed8' }}>{fmtBRL(totalMaoObra)}</div>
              <div className="rpt-resumo-sub">{percMdo.toFixed(1)}% do total geral</div>
            </div>
            {temNaoClass && (
              <div className="rpt-resumo-card" style={{ borderTop: '3px solid #334155' }}>
                <div className="rpt-resumo-label">Não Classificado</div>
                <div className="rpt-resumo-value" style={{ color: '#334155' }}>{fmtBRL(totalNaoClassificado)}</div>
                <div className="rpt-resumo-sub">{percNao.toFixed(1)}% do total geral</div>
              </div>
            )}
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #1e0a4e', background: '#1e0a4e' }}>
              <div className="rpt-resumo-label" style={{ color: 'rgba(255,255,255,.7)' }}>Total Geral Analisado</div>
              <div className="rpt-resumo-value" style={{ color: '#fff' }}>{fmtBRL(totalGeral)}</div>
              <div className="rpt-resumo-sub" style={{ color: 'rgba(255,255,255,.5)' }}>
                {capitulos.filter(c => c.total > 0).length} capítulo{capitulos.filter(c => c.total > 0).length !== 1 ? 's' : ''} com dados
              </div>
            </div>
          </div>

          {/* Tabela por capítulo */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Distribuição por Capítulo</div>
            <table className="rpt-resumo-table" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: 36 }} />
                <col />
                <col style={{ width: 110 }} />
                <col style={{ width: 48 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 48 }} />
                {temEquip     && <col style={{ width: 110 }} />}
                {temEquip     && <col style={{ width: 48 }} />}
                {temNaoClass  && <col style={{ width: 110 }} />}
                {temNaoClass  && <col style={{ width: 48 }} />}
                <col style={{ width: 118 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Capítulo</th>
                  <th className="right">Material (R$)</th>
                  <th className="right">%</th>
                  <th className="right">Mão de Obra (R$)</th>
                  <th className="right">%</th>
                  {temEquip    && <th className="right">Equipamentos (R$)</th>}
                  {temEquip    && <th className="right">%</th>}
                  {temNaoClass && <th className="right">Não Classif. (R$)</th>}
                  {temNaoClass && <th className="right">%</th>}
                  <th className="right">Total (R$)</th>
                </tr>
              </thead>
              <tbody>
                {capitulos.map((cap, idx) => {
                  const pM = cap.total > 0 ? (cap.totalMaterial        / cap.total) * 100 : 0;
                  const pO = cap.total > 0 ? (cap.totalMaoObra         / cap.total) * 100 : 0;
                  const pE = cap.total > 0 ? (cap.totalEquipamento     / cap.total) * 100 : 0;
                  const pN = cap.total > 0 ? (cap.totalNaoClassificado / cap.total) * 100 : 0;
                  return (
                    <tr key={idx}>
                      <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{cap.nome}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#0588A6', fontWeight: 600 }}>
                        {fmtBRL(cap.totalMaterial)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                        {pM.toFixed(0)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#1d4ed8', fontWeight: 600 }}>
                        {fmtBRL(cap.totalMaoObra)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                        {pO.toFixed(0)}%
                      </td>
                      {temEquip && (
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#64748b', fontWeight: 600 }}>
                          {fmtBRL(cap.totalEquipamento)}
                        </td>
                      )}
                      {temEquip && (
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                          {pE.toFixed(0)}%
                        </td>
                      )}
                      {temNaoClass && (
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155', fontWeight: 600 }}>
                          {fmtBRL(cap.totalNaoClassificado)}
                        </td>
                      )}
                      {temNaoClass && (
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                          {pN.toFixed(0)}%
                        </td>
                      )}
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#334155' }}>
                        {fmtBRL(cap.total)}
                      </td>
                    </tr>
                  );
                })}
                {capitulos.length === 0 && (
                  <tr>
                    <td
                      colSpan={6 + (temEquip ? 2 : 0) + (temNaoClass ? 2 : 0) + 1}
                      style={{ textAlign: 'center', color: '#94a3b8', padding: '20px 14px', fontStyle: 'italic' }}
                    >
                      Nenhum capítulo encontrado
                    </td>
                  </tr>
                )}
                <tr className="cap-total">
                  <td colSpan={2}>TOTAL GERAL</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMaterial)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{percMat.toFixed(0)}%</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMaoObra)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{percMdo.toFixed(0)}%</td>
                  {temEquip    && <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalEquipamento)}</td>}
                  {temEquip    && <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{percEqp.toFixed(0)}%</td>}
                  {temNaoClass && <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalNaoClassificado)}</td>}
                  {temNaoClass && <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{percNao.toFixed(0)}%</td>}
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalGeral)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Gráfico de barras empilhadas */}
          <div className="rpt-table-wrap" style={{ marginTop: 0 }}>
            <div className="rpt-section-title">Distribuição Visual</div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {capitulos.filter(c => c.total > 0).map((cap, idx) => {
                const larguraTotalPct = (cap.total / maiorTotal) * 100;
                const wM = (cap.totalMaterial        / cap.total) * larguraTotalPct;
                const wO = (cap.totalMaoObra         / cap.total) * larguraTotalPct;
                const wE = (cap.totalEquipamento     / cap.total) * larguraTotalPct;
                const wN = (cap.totalNaoClassificado / cap.total) * larguraTotalPct;
                return (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 140, flexShrink: 0,
                      fontSize: 11, color: '#475569', textAlign: 'right',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }} title={cap.nome}>
                      {cap.nome}
                    </div>
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ flex: 1, display: 'flex', height: 20, borderRadius: 4, overflow: 'hidden', background: '#f1f5f9' }}>
                        {wM > 0 && <div style={{ width: `${wM}%`, background: '#0588A6', transition: 'width .3s' }} title={`Material: ${fmtBRL(cap.totalMaterial)}`} />}
                        {wO > 0 && <div style={{ width: `${wO}%`, background: '#1d4ed8', transition: 'width .3s' }} title={`Mão de Obra: ${fmtBRL(cap.totalMaoObra)}`} />}
                        {wE > 0 && <div style={{ width: `${wE}%`, background: '#64748b', transition: 'width .3s' }} title={`Equipamentos: ${fmtBRL(cap.totalEquipamento)}`} />}
                        {wN > 0 && <div style={{ width: `${wN}%`, background: '#334155', transition: 'width .3s' }} title={`Não Classificado: ${fmtBRL(cap.totalNaoClassificado)}`} />}
                      </div>
                      <div style={{ fontSize: 11, color: '#475569', whiteSpace: 'nowrap', fontFamily: "'DM Mono', monospace", width: 100, textAlign: 'right' }}>
                        {fmtBRL(cap.total)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Legenda */}
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', fontSize: 12, color: '#475569', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#0588A6', flexShrink: 0 }} />
                Material
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#1d4ed8', flexShrink: 0 }} />
                Mão de Obra
              </div>
              {temEquip && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#64748b', flexShrink: 0 }} />
                  Equipamentos
                </div>
              )}
              {temNaoClass && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#334155', flexShrink: 0 }} />
                  Não Classificado
                </div>
              )}
            </div>
          </div>

          {/* Caixa de total */}
          <div style={{ padding: '0 28px 28px' }}>
            <div className="rpt-total-box">
              <div className="rpt-total-topo">
                <div className="rpt-total-label">Total Geral Analisado</div>
                <div className="rpt-total-sub">
                  {capitulos.length} capítulo{capitulos.length !== 1 ? 's' : ''}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
                </div>
              </div>
              <div className="rpt-total-centro">
                <div className="rpt-total-value">{fmtBRL(totalGeral)}</div>
              </div>
              {custoM2mmo ? (
                <div className="rpt-total-rodape">
                  <div className="rpt-total-m2">Custo/m²: {fmtBRL(custoM2mmo)}</div>
                </div>
              ) : (
                <div style={{ borderTop: '1px solid rgba(255,255,255,.2)', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações + Assinatura */}
          <div className="rpt-assinatura-bar">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações</div>
                <ul className="rpt-obs-lista">
                  <li>Custos estimados com base nos insumos SINAPI de cada composição, resolvidos recursivamente.</li>
                  <li>Insumos com descrição contendo termos de mão de obra são classificados como Mão de Obra.</li>
                  <li>Composições sem insumos resolvidos são tratadas como Equipamentos.</li>
                  <li>
                    Base SINAPI {sinapiStr} ({orc.estado ?? 'BR'}), modalidade{' '}
                    {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                  </li>
                </ul>
              </div>
              <div className="rpt-footer-box">
                <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
                <div className="rpt-assinatura-linha" />
                <div className="rpt-assinatura-nome">{getNomeResponsavel()}</div>
              </div>
            </div>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Composições Abertas ─────────────────────────────────────

interface NodoHierarquia {
  codigo: string;
  descricao: string;
  unidade: string;
  coeficiente: number;
  quantidadeReal: number;
  precoUnitario: number;
  custoTotal: number;
  tipo: 'INSUMO' | 'COMPOSICAO';
  tipoClassificado: 'MATERIAL' | 'MAO_DE_OBRA';
  filhos: NodoHierarquia[];
}

interface ItemAberto {
  itemId: string;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  precoUnitario: number;
  totalOrcamento: number;
  hierarquia: NodoHierarquia[];
}

interface CapituloAberto {
  numero: string;
  nome: string;
  itens: ItemAberto[];
  totalOrcamento: number;
}

interface DadosAbertasCache {
  capitulos: CapituloAberto[];
}

/**
 * Busca o analítico de uma composição e retorna uma árvore hierárquica,
 * preservando subcomposições como nodos expansíveis (tipo === 'COMPOSICAO').
 */
async function resolverHierarquia(
  codigo: string,
  quantidadeParent: number,
  uf: string,
  desonerado: boolean,
  profundidade = 0,
  visitados: Set<string> = new Set(),
): Promise<NodoHierarquia[]> {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  let comp;
  try {
    comp = await sinapiApi.detalheComposicao(codigo, uf || undefined, desonerado);
  } catch {
    return [];
  }

  const resultado: NodoHierarquia[] = [];

  for (const it of comp.itens ?? []) {
    const coef       = Number(it.coeficiente);
    const qtdFilho   = coef * quantidadeParent;
    const preco      = Number(it.precoUnitario ?? 0);
    const descUpper  = it.itemDescricao.toUpperCase();
    const tipoClass: 'MATERIAL' | 'MAO_DE_OBRA' =
      PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p)) ? 'MAO_DE_OBRA' : 'MATERIAL';

    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: qtdFilho * preco,
        tipo: 'INSUMO', tipoClassificado: tipoClass, filhos: [],
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      const filhos = await resolverHierarquia(
        it.itemCodigo, qtdFilho, uf, desonerado, profundidade + 1, new Set(visitados),
      );
      const custoFilhos = filhos.reduce((s, f) => s + f.custoTotal, 0);
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: custoFilhos || qtdFilho * preco,
        tipo: 'COMPOSICAO', tipoClassificado: tipoClass, filhos,
      });
    }
  }

  return resultado;
}

const TIPO_COR: Record<string, string> = {
  MATERIAL:    '#16a34a',
  MAO_DE_OBRA: '#1d4ed8',
  EQUIPAMENTO: '#d97706',
};

/**
 * Renderiza recursivamente os nodos da hierarquia como linhas de tabela.
 * Retorna um array flat de <tr> para inserção em um <tbody>.
 */
function renderNodos(
  nodos: NodoHierarquia[],
  visivel: boolean,
  prefixKey: string,
  depth: number,
  subCompAbertos: Set<string>,
  toggleSubComp: (key: string) => void,
): React.ReactElement[] {
  const rows: React.ReactElement[] = [];
  const indentBase = 12 + depth * 14;

  for (let i = 0; i < nodos.length; i++) {
    const nodo = nodos[i];
    const key  = `${prefixKey}-${i}`;

    if (nodo.tipo === 'INSUMO') {
      const cor = TIPO_COR[nodo.tipoClassificado] ?? TIPO_COR.MATERIAL;
      rows.push(
        <tr key={key} className="rpt-ca-row-ins" style={{ display: visivel ? 'table-row' : 'none' }}>
          <td style={{ paddingLeft: indentBase }} />
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#64748b' }}>
            <span style={{ color: cor, marginRight: 4, fontSize: 10 }}>●</span>
            {nodo.codigo}
          </td>
          <td style={{ color: '#334155', lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
    } else {
      // COMPOSICAO — linha clicável com ▶/▼ se tiver filhos
      const subAberto  = subCompAbertos.has(key);
      const temFilhos  = nodo.filhos.length > 0;
      rows.push(
        <tr
          key={key}
          className="rpt-ca-row-subcomp"
          style={{ display: visivel ? 'table-row' : 'none', cursor: temFilhos ? 'pointer' : 'default' }}
          onClick={temFilhos ? () => toggleSubComp(key) : undefined}
        >
          <td style={{ paddingLeft: indentBase }}>
            {temFilhos && <span className="rpt-ca-icon">{subAberto ? '▼' : '▶'}</span>}
          </td>
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#037a96' }}>
            {nodo.codigo}
          </td>
          <td style={{ color: '#013a47', fontWeight: 600, lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#037a96' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
      if (temFilhos) {
        rows.push(...renderNodos(
          nodo.filhos, visivel && subAberto, key, depth + 1, subCompAbertos, toggleSubComp,
        ));
      }
    }
  }

  return rows;
}

function ComposicoesAbertasView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<DadosAbertasCache>('composicoes-abertas-v3', orc.id, orc.updatedAt);
  const [status, setStatus]     = useState<'idle' | 'loading' | 'done'>('idle');
  const [dados, setDados]       = useState<DadosAbertasCache | null>(null);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje      = new Date().toISOString();
  const arvore    = orc.arvore ?? [];
  const areaM2    = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi         = Number(orc.bdiPercentual ?? 0);
  const valorBdi    = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const custoM2     = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;

  useEffect(() => {
    const c = cache.getCache();
    if (c) {
      setDados(c.dados);
      setCacheInfo({ geradoEm: c.geradoEm });
      setStatus('done');
    } else {
      cancelRef.current = false;
      runAnalisar();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAnalisar() {
    const itens3 = arvore.flatMap(getItensNivel3);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const uf         = orc.estado ?? '';
    const desonerado = orc.desonerado;

    const mapaCapitulo = new Map<string, ItemAberto[]>();

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      // Localizar capítulo pai
      let capId = '';
      for (const cap of arvore) {
        if (getItensNivel3(cap).some(it => it.id === item.id)) { capId = cap.id; break; }
      }
      if (!capId) continue;
      if (!mapaCapitulo.has(capId)) mapaCapitulo.set(capId, []);

      const totalReal = Number(item.total ?? 0) || (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));
      const qtdItem   = Number(item.quantidade ?? 0);

      // Item manual (sem código SINAPI) — sem hierarquia analítica
      if (!item.codigo) {
        mapaCapitulo.get(capId)!.push({
          itemId: item.id, codigo: '', descricao: item.descricao ?? '',
          unidade: item.unidade ?? '', quantidade: qtdItem,
          precoUnitario: Number(item.precoUnitario ?? 0), totalOrcamento: totalReal,
          hierarquia: [],
        });
        continue;
      }

      // Busca hierárquica preservando subcomposições como nodos expansíveis
      const hierarquia = await resolverHierarquia(item.codigo, qtdItem, uf, desonerado);
      if (cancelRef.current) { setStatus('idle'); return; }

      // Se o código não é composição (insumo direto), criar nodo raiz sintético
      const hierarquiaFinal: NodoHierarquia[] = hierarquia.length === 0 ? [{
        codigo: item.codigo, descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', coeficiente: 1, quantidadeReal: qtdItem,
        precoUnitario: Number(item.precoUnitario ?? 0), custoTotal: totalReal,
        tipo: 'INSUMO',
        tipoClassificado: PALAVRAS_MAO_DE_OBRA.some(p => (item.descricao ?? '').toUpperCase().includes(p))
          ? 'MAO_DE_OBRA' : 'MATERIAL',
        filhos: [],
      }] : hierarquia;

      mapaCapitulo.get(capId)!.push({
        itemId: item.id, codigo: item.codigo, descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', quantidade: qtdItem,
        precoUnitario: Number(item.precoUnitario ?? 0), totalOrcamento: totalReal,
        hierarquia: hierarquiaFinal,
      });
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    const capitulos: CapituloAberto[] = arvore.map((cap, idx) => {
      const itens = mapaCapitulo.get(cap.id) ?? [];
      return {
        numero: cap.codigo ?? String(idx + 1),
        nome: cap.descricao,
        itens,
        totalOrcamento: itens.reduce((s, it) => s + it.totalOrcamento, 0),
      };
    });

    const resultado: DadosAbertasCache = { capitulos };
    setDados(resultado);
    setStatus('done');
    cache.setCache(resultado);
    setCacheInfo({ geradoEm: new Date().toISOString() });
  }

  function recalcular() {
    cache.clearCache();
    setCacheInfo(null);
    cancelRef.current = false;
    runAnalisar();
  }

  // ── Estado do accordion ────────────────────────────────────
  const [capitulosAbertos, setCapitulosAbertos] = useState<Set<string>>(new Set());
  const [itensAbertos, setItensAbertos]         = useState<Set<string>>(new Set());
  const [subCompAbertos, setSubCompAbertos]     = useState<Set<string>>(new Set());

  const toggleCapitulo = (id: string) => {
    setCapitulosAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleItem = (id: string) => {
    setItensAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSubComp = (key: string) => {
    setSubCompAbertos(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const capitulos = dados?.capitulos ?? [];

  const expandirTudo = () => {
    setCapitulosAbertos(new Set(capitulos.map(c => c.numero)));
    setItensAbertos(new Set(capitulos.flatMap(c => c.itens.map(it => it.itemId))));
  };

  const recolherTudo = () => {
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Tela de progresso ──────────────────────────────────────
  if (status === 'loading') {
    const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;
    return (
      <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <style>{RELATORIO_CSS}</style>
        <div className="rpt-action-bar no-print">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { cancelRef.current = true; onVoltar(); }}
            style={{ padding: '4px 10px' }}
          >
            ← Cancelar
          </button>
          <div className="rpt-action-center">
            <span className="rpt-action-title">Composições Abertas</span>
            <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: '#1e293b' }}>
              Carregando composições...
            </div>
            <div style={{ background: '#f1f5f9', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 12 }}>
              <div style={{
                height: '100%',
                background: 'linear-gradient(90deg, #0588A6, #36adc6)',
                width: `${pct}%`,
                transition: 'width 0.2s ease',
              }} />
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>
              {progresso.atual} / {progresso.total} itens
            </div>
            <div style={{
              fontSize: 12, color: '#94a3b8', maxWidth: 440, margin: '0 auto',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {progresso.descricao || '—'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Composições Abertas · {orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => { if (dados) gerarExcelComposicoesAbertas(orc, dados); }}
          disabled={excelLoading || !dados}
          style={{ padding: '4px 10px', opacity: excelLoading || !dados ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Dica: no diálogo do Chrome, desmarque 'Cabeçalhos e rodapés'"
        >
          📄 PDF
        </button>
      </div>

      {/* Badge de cache */}
      {cacheInfo && (
        <div className="rpt-cache-badge no-print">
          ⚡ Carregado do cache · gerado em {fmtDataCache(cacheInfo.geradoEm)}
          <button className="rpt-cache-recalcular" onClick={recalcular}>🔄 Recalcular</button>
        </div>
      )}

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap">

          {/* Cabeçalho roxo */}
          <div className="rpt-header">
            <div className="rpt-logo-row">
              <div className="rpt-logo-icon">🏗</div>
              <div>
                <div className="rpt-logo-text">ObrasMais · Sistema de Orçamento de Obras</div>
                <div className="rpt-logo-sub">Documento gerado automaticamente</div>
              </div>
            </div>
            <div className="rpt-title">{orc.nome}</div>
            <div className="rpt-subtitle">
              Composições Abertas · Emitido em {fmtDataLonga(hoje)}
            </div>
            <div className="rpt-meta-grid">
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Cliente</div>
                <div className="rpt-meta-value">{orc.cliente?.nome ?? '—'}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Área da Obra</div>
                <div className="rpt-meta-value">
                  {areaM2 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
                </div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Data de Emissão</div>
                <div className="rpt-meta-value">{fmtData(hoje)}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Versão SINAPI</div>
                <div className="rpt-meta-value">{sinapiStr}</div>
              </div>
              <div className="rpt-meta-card">
                <div className="rpt-meta-label">Nº do Orçamento</div>
                <div className="rpt-meta-value" style={{ fontFamily: 'monospace', letterSpacing: '.5px' }}>
                  {orc.numeroOrcamento ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Resumo executivo */}
          <div
            className="rpt-resumo"
            style={{ gridTemplateColumns: `repeat(${custoM2 ? 5 : 4}, 1fr)` }}
          >
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total sem BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(totalSemBdi)}</div>
              <div className="rpt-resumo-sub">{arvore.length} capítulo{arvore.length !== 1 ? 's' : ''}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">BDI</div>
              <div className="rpt-resumo-value">{bdi.toFixed(2).replace('.', ',')}%</div>
              <div className="rpt-resumo-sub">{orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Valor BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(valorBdi)}</div>
              <div className="rpt-resumo-sub">Incidência sobre custo direto</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total com BDI</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(totalComBdi)}</div>
              <div className="rpt-resumo-sub">Valor final da proposta</div>
            </div>
            {custoM2 && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Custo/m²</div>
                <div className="rpt-resumo-value destaque">{fmtBRL(custoM2)}</div>
                <div className="rpt-resumo-sub">{areaM2?.toLocaleString('pt-BR')} m² de área</div>
              </div>
            )}
          </div>

          {/* Tabela accordion */}
          <div className="rpt-table-wrap">

            {/* Botões de controle */}
            <div className="rpt-ca-btn-controles no-print">
              <button className="rpt-ca-btn" onClick={expandirTudo}>⊞ Expandir tudo</button>
              <button className="rpt-ca-btn" onClick={recolherTudo}>⊟ Recolher tudo</button>
            </div>

            <table className="rpt-ca-table">
              <colgroup>
                <col style={{ width: 28  }} /> {/* ícone */}
                <col style={{ width: 86  }} /> {/* código */}
                <col />                         {/* descrição */}
                <col style={{ width: 44  }} /> {/* UN */}
                <col style={{ width: 80  }} /> {/* QTD/COEF */}
                <col style={{ width: 100 }} /> {/* R$/UN */}
                <col style={{ width: 104 }} /> {/* TOTAL */}
              </colgroup>
              <thead>
                <tr>
                  <th />
                  <th>Código</th>
                  <th>Descrição</th>
                  <th>Un</th>
                  <th className="right">Qtd / Coef.</th>
                  <th className="right">R$/Un</th>
                  <th className="right">Total</th>
                </tr>
              </thead>
              <tbody>
                {capitulos.map(cap => {
                  const capAberto = capitulosAbertos.has(cap.numero);
                  return (
                    <>
                      {/* ── Linha de capítulo (nível 1) ── */}
                      <tr
                        key={`cap-${cap.numero}`}
                        className="rpt-ca-row-cap"
                        onClick={() => toggleCapitulo(cap.numero)}
                      >
                        <td>
                          <span className="rpt-ca-icon">{capAberto ? '▼' : '▶'}</span>
                        </td>
                        <td colSpan={5} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {cap.numero} · {cap.nome}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", whiteSpace: 'nowrap' }}>
                          {fmtBRL(cap.totalOrcamento)}
                        </td>
                      </tr>

                      {/* ── Linhas de item (nível 2) ── */}
                      {cap.itens.map(item => {
                        const itemAberto = itensAbertos.has(item.itemId);
                        return (
                          <>
                            <tr
                              key={`item-${item.itemId}`}
                              className="rpt-ca-row-item"
                              style={{ display: capAberto ? 'table-row' : 'none' }}
                              onClick={() => toggleItem(item.itemId)}
                            >
                              <td style={{ paddingLeft: 18 }}>
                                <span className="rpt-ca-icon">{itemAberto ? '▼' : '▶'}</span>
                              </td>
                              <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                                {item.codigo || '—'}
                              </td>
                              <td style={{ color: '#1e293b', fontWeight: 600, lineHeight: 1.3 }}>
                                {item.descricao}
                              </td>
                              <td style={{ color: '#64748b' }}>{item.unidade || '—'}</td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                {item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                {fmtBRL(item.precoUnitario)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#013a47' }}>
                                {fmtBRL(item.totalOrcamento)}
                              </td>
                            </tr>

                            {/* ── Nodos hierárquicos (nível 3+) ── */}
                            {item.hierarquia.length === 0 ? (
                              <tr
                                key={`semanalit-${item.itemId}`}
                                className="rpt-ca-row-semanalit"
                                style={{ display: capAberto && itemAberto ? 'table-row' : 'none' }}
                              >
                                <td colSpan={7}>
                                  Composição analítica não disponível para este item
                                </td>
                              </tr>
                            ) : (
                              renderNodos(
                                item.hierarquia,
                                capAberto && itemAberto,
                                item.itemId,
                                0,
                                subCompAbertos,
                                toggleSubComp,
                              )
                            )}
                          </>
                        );
                      })}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Linha final */}
          <div className="rpt-doc-line">
            Documento gerado pelo sistema ObrasMais v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Componente principal ───────────────────────────────────

export default function RelatoriosPage() {
  // ── Busca com debounce ────────────────────────────────────
  const [buscaInput, setBuscaInput]         = useState('');
  const [buscaDebounced, setBuscaDebounced] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setBuscaDebounced(buscaInput.trim()), 400);
    return () => clearTimeout(t);
  }, [buscaInput]);

  // ── Estado: lista vs relatório aberto ────────────────────
  const [relatorioAberto, setRelatorioAberto] = useState<{ orcamento: Orcamento; tipo: string; autoPrint?: boolean } | null>(null);
  const [detalheRel, setDetalheRel]           = useState<OrcamentoDetalhe | null>(null);
  const [modalOutrosRels, setModalOutrosRels] = useState<Orcamento | null>(null);
  const [versaoSinapiRel, setVersaoSinapiRel] = useState<VersaoSinapi | null>(null);
  const [loadingRel, setLoadingRel]           = useState(false);
  const [erroRel, setErroRel]                 = useState<string | null>(null);
  const [excelLoading, setExcelLoading]       = useState<string | null>(null); // id do orçamento sendo exportado
  const [toast, setToast]                     = useState<{ msg: string; tipo: 'ok' | 'erro' } | null>(null);

  // ── Dados da lista ────────────────────────────────────────
  const { data, isLoading, isError } = useQuery({
    queryKey: ['relatorios-orcamentos', buscaDebounced],
    queryFn: () => orcamentosApi.listar({ busca: buscaDebounced || undefined }),
    staleTime: 30_000,
  });

  const orcamentos: Orcamento[] = data?.data ?? [];

  // ── Abrir relatório ───────────────────────────────────────
  async function verRelatorio(orc: Orcamento, tipo = 'analitico', autoPrint = false) {
    setRelatorioAberto({ orcamento: orc, tipo, autoPrint });
    setDetalheRel(null);
    setErroRel(null);
    setLoadingRel(true);
    try {
      const [detalhe, versao] = await Promise.all([
        orcamentosApi.buscarPorId(orc.id),
        sinapiApi.versaoAtiva().catch(() => null),
      ]);
      setDetalheRel(detalhe);
      setVersaoSinapiRel(versao);
    } catch {
      setErroRel('Não foi possível carregar os dados do relatório.');
    } finally {
      setLoadingRel(false);
    }
  }

  useEffect(() => {
    if (relatorioAberto?.autoPrint && detalheRel && !loadingRel) {
      setRelatorioAberto(prev => (prev ? { ...prev, autoPrint: false } : null));
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [relatorioAberto?.autoPrint, detalheRel, loadingRel]);

  function abrirRelatorio(orc: Orcamento, tipo: string) {
    setModalOutrosRels(null);
    verRelatorio(orc, tipo);
  }

  function mostrarToast(msg: string, tipo: 'ok' | 'erro') {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 5000);
  }

  function voltarParaLista() {
    setRelatorioAberto(null);
    setDetalheRel(null);
    setErroRel(null);
  }

  async function exportarExcel(orc: Orcamento) {
    if (excelLoading) return;
    setExcelLoading(orc.id);
    try {
      const [detalhe, versao] = await Promise.all([
        orcamentosApi.buscarPorId(orc.id),
        sinapiApi.versaoAtiva().catch(() => null),
      ]);
      const versaoStr = versao
        ? `${String(versao.mesReferencia ?? 0).padStart(2, '0')}/${versao.anoReferencia ?? 0}`
        : '—';
      gerarExcel(detalhe, versaoStr);
      mostrarToast('Arquivo Excel gerado com sucesso!', 'ok');
    } catch {
      mostrarToast('Erro ao gerar o arquivo Excel. Tente novamente.', 'erro');
    } finally {
      setExcelLoading(null);
    }
  }

  // ── Toast inline — compartilhado entre todos os estados ──
  const toastEl = toast ? (
    <div style={{
      position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, padding: '10px 20px', borderRadius: 8,
      background: toast.tipo === 'ok' ? '#16a34a' : '#dc2626',
      color: 'white', fontSize: 13, fontWeight: 600,
      fontFamily: "'DM Sans', sans-serif",
      boxShadow: '0 4px 16px rgba(0,0,0,.2)',
      pointerEvents: 'none',
    }}>
      {toast.tipo === 'ok' ? '✓ ' : '✕ '}{toast.msg}
    </div>
  ) : null;

  // ─────────────────────────────────────────────────────────
  // ESTADO: relatório aberto
  // ─────────────────────────────────────────────────────────
  if (relatorioAberto) {
    // Loading
    if (loadingRel || (!detalheRel && !erroRel)) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
            <div className="rpt-action-center">
              <span className="rpt-action-title">{relatorioAberto.orcamento.nome}</span>
            </div>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--slate-500)', fontSize: 14 }}>
            <div style={{
              width: 20, height: 20, border: '2px solid var(--purple-300)',
              borderTopColor: 'var(--purple-600)', borderRadius: '50%',
              animation: 'spin 0.7s linear infinite',
            }} />
            Carregando relatório...
          </div>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      );
    }

    // Erro
    if (erroRel) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 32 }}>⚠</div>
            <div style={{ color: 'var(--red-600)', fontSize: 14 }}>{erroRel}</div>
            <button className="btn btn-ghost btn-sm" onClick={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}>
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }

    // Relatório completo — switch por tipo
    const versaoFormatada = versaoSinapiRel
      ? { mes: versaoSinapiRel.mesReferencia ?? 0, ano: versaoSinapiRel.anoReferencia ?? 0 }
      : null;

    const tipoLabels: Record<string, string> = {
      'resumo-capitulo':     'Resumo por Capítulo',
      'curva-abc':           'Curva ABC do Orçamento',
      'curva-abc-materiais': 'Curva ABC dos Materiais',
      'material-mao-obra':   'Material vs Mão de Obra',
      'composicoes-abertas': 'Composições Abertas',
    };

    if (relatorioAberto.tipo === 'resumo-capitulo') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <ResumoPorCapituloView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onRecalcular={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'curva-abc') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <CurvaAbcView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onRecalcular={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'curva-abc-materiais') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <CurvaAbcMateriaisView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'material-mao-obra') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <MaterialVsMaoDeObraView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'composicoes-abertas') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <ComposicoesAbertasView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo !== 'analitico') {
      const tipoLabel = tipoLabels[relatorioAberto.tipo] ?? relatorioAberto.tipo;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
            <div className="rpt-action-center">
              <span className="rpt-action-title">{relatorioAberto.orcamento.nome}</span>
              {relatorioAberto.orcamento.numeroOrcamento && (
                <span className="rpt-action-numero">{relatorioAberto.orcamento.numeroOrcamento}</span>
              )}
            </div>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, fontSize: 14 }}>
            <div style={{ fontSize: 40 }}>🚧</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--slate-700)' }}>{tipoLabel}</div>
            <div style={{ fontSize: 13, color: 'var(--slate-400)' }}>Relatório em construção</div>
          </div>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
        <style>{PAGE_CSS}</style>
        {toastEl}
        <RelatorioView
          orc={detalheRel!}
          versaoSinapi={versaoFormatada}
          onVoltar={voltarParaLista}
          onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
          excelLoading={!!excelLoading}
        />
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────
  // ESTADO: lista de orçamentos
  // ─────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{PAGE_CSS}</style>
      {toastEl}

      {/* ── Modal: Outros Relatórios ── */}
      {modalOutrosRels && (
        <div className="modal-overlay" onClick={() => setModalOutrosRels(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-info">
                <div className="modal-header-titulo">Relatórios Disponíveis</div>
                <div className="modal-header-nome">
                  <span>{modalOutrosRels.nome}</span>
                  {modalOutrosRels.numeroOrcamento && (
                    <span className="rel-numero">{modalOutrosRels.numeroOrcamento}</span>
                  )}
                </div>
              </div>
              <button className="modal-close" onClick={() => setModalOutrosRels(null)}>✕</button>
            </div>
            <div className="modal-body">
              {([
                { icon: '📋', nome: 'Resumo por Capítulo',      desc: 'Visão geral dos capítulos com valores e participação percentual', tipo: 'resumo-capitulo' },
                { icon: '📊', nome: 'Curva ABC do Orçamento',   desc: 'Itens ordenados por valor com classificação A, B e C',            tipo: 'curva-abc' },
                { icon: '📦', nome: 'Curva ABC dos Materiais',  desc: 'Ranking dos insumos de material por impacto no custo',            tipo: 'curva-abc-materiais' },
                { icon: '⚖️', nome: 'Material vs Mão de Obra', desc: 'Separação de custos por categoria por capítulo',                  tipo: 'material-mao-obra' },
                { icon: '🔍', nome: 'Composições Abertas',      desc: 'Detalhamento analítico completo de cada item',                    tipo: 'composicoes-abertas' },
              ] as { icon: string; nome: string; desc: string; tipo: string }[]).map(rel => (
                <div key={rel.tipo} className="modal-card">
                  <span className="modal-card-icon">{rel.icon}</span>
                  <div className="modal-card-info">
                    <div className="modal-card-nome">{rel.nome}</div>
                    <div className="modal-card-desc">{rel.desc}</div>
                  </div>
                  <button
                    className="modal-btn-gerar"
                    onClick={() => abrirRelatorio(modalOutrosRels, rel.tipo)}
                  >
                    Gerar →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Relatórios</div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--slate-500)' }}>
          {!isLoading && `${orcamentos.length} orçamento${orcamentos.length !== 1 ? 's' : ''}`}
        </div>
      </div>

      {/* ── Barra de busca ── */}
      <div style={{
        background: 'white',
        borderBottom: '1px solid var(--slate-200)',
        padding: '12px 24px',
        flexShrink: 0,
      }}>
        <input
          type="text"
          className="rel-search-input"
          placeholder="Buscar por Nº, nome ou cliente..."
          value={buscaInput}
          onChange={e => setBuscaInput(e.target.value)}
        />
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 24px' }}>

        {/* Loading skeleton */}
        {isLoading && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ width: 90 }} />
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 120 }} />
                <div className="skel" style={{ width: 80 }} />
                <div className="skel" style={{ width: 100 }} />
              </div>
            ))}
          </div>
        )}

        {/* Erro */}
        {isError && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--red-600)', fontSize: 14 }}>
            Erro ao carregar orçamentos. Verifique se o servidor está rodando.
          </div>
        )}

        {/* Vazio */}
        {!isLoading && !isError && orcamentos.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 12 }}>
            <div style={{ fontSize: 40 }}>◻</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--slate-600)' }}>
              {buscaDebounced ? 'Nenhum orçamento encontrado' : 'Nenhum orçamento cadastrado'}
            </div>
          </div>
        )}

        {/* Tabela */}
        {!isLoading && !isError && orcamentos.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--slate-50)', borderBottom: '2px solid var(--slate-200)' }}>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--slate-500)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap', width: 110 }}>
                  Nº Orça.
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--slate-500)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Nome
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--slate-500)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Cliente
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--slate-500)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                  Data Mod.
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, fontSize: 11, color: 'var(--slate-500)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                  Total com BDI
                </th>
              </tr>
            </thead>
            <tbody>
              {orcamentos.map(orc => (
                <>
                  {/* Linha de dados */}
                  <tr key={`row-${orc.id}`} style={{ borderBottom: '1px solid var(--slate-100)' }}>
                    <td style={{ padding: '11px 12px' }}>
                      <span className="rel-numero">{orc.numeroOrcamento ?? '—'}</span>
                    </td>
                    <td style={{ padding: '11px 12px', fontWeight: 600, color: 'var(--slate-800)' }}>
                      {orc.nome}
                    </td>
                    <td style={{ padding: '11px 12px', color: 'var(--slate-600)' }}>
                      {orc.cliente?.nome ?? <span style={{ color: 'var(--slate-400)' }}>—</span>}
                    </td>
                    <td style={{ padding: '11px 12px', color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>
                      {fmtData(orc.updatedAt)}
                    </td>
                    <td style={{
                      padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap',
                      fontFamily: "'DM Mono', monospace", fontWeight: 600,
                      color: (orc.totalComBdi ?? orc.totalSemBdi) ? 'var(--slate-800)' : 'var(--slate-400)',
                    }}>
                      {fmtBRL(orc.totalComBdi ?? orc.totalSemBdi)}
                    </td>
                  </tr>

                  {/* Faixa de ações */}
                  <tr key={`acoes-${orc.id}`}>
                    <td colSpan={5} style={{ padding: 0 }}>
                      <div className="rel-acoes-faixa">
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc, 'analitico')}>
                          👁 Ver Relatório
                        </button>
                        <button
                          className="rel-btn-acao"
                          onClick={() => exportarExcel(orc)}
                          disabled={!!excelLoading}
                          style={{ opacity: excelLoading === orc.id ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
                        >
                          {excelLoading === orc.id ? '⏳ Gerando...' : '📊 Exportar Excel'}
                        </button>
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc, 'analitico', true)}>
                          📄 Exportar PDF
                        </button>
                        <button className="rel-btn-acao outros" onClick={() => setModalOutrosRels(orc)}>
                          📋 Outros Relatórios
                        </button>
                      </div>
                    </td>
                  </tr>
                </>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
