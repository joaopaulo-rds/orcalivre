// src/pages/Relatorios.tsx
// ============================================================
// Página de relatórios — somente leitura.
// Lista orçamentos com busca e exibe relatório completo.
// ============================================================

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { orcamentosApi, sinapiApi } from '../lib/api';
import type { Orcamento, OrcamentoDetalhe, OrcamentoItemNode, FonteInsumo } from '../lib/api';
import type { VersaoSinapi } from '../types/sinapi';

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
  if (f === 'SINAPI') return { background: '#ede9fe', color: '#6d28d9' };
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
    box-shadow: 0 0 0 3px rgba(124,58,237,.1);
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
    background: linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #7c3aed 100%);
    padding: 32px 36px 28px;
    color: white;
    position: relative;
    overflow: visible;
  }
  .rpt-header::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 90% 0%, rgba(167,139,250,.25) 0%, transparent 60%);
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
    color: #7c3aed;
  }
  .rpt-resumo-sub {
    font-size: 11px;
    color: #94a3b8;
    margin-top: 4px;
  }
  .rpt-resumo-sub.custo-m2 {
    font-size: 12px;
    color: #6d28d9;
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
    background: linear-gradient(90deg, #ede9fe 0%, #f5f3ff 100%);
    border-top: 2px solid #c4b5fd;
    border-bottom: 1px solid #ddd6fe;
  }
  .rpt-row-cap td {
    padding: 10px 12px;
    font-weight: 700;
    font-size: 12px;
    color: #4c1d95;
  }
  .rpt-cap-nome { display: flex; align-items: center; gap: 8px; }
  .rpt-cap-badge {
    width: 6px; height: 6px; border-radius: 50%;
    background: #7c3aed; flex-shrink: 0;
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
    color: #6d28d9;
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
    background: linear-gradient(135deg, #4c1d95 0%, #6d28d9 60%, #7c3aed 100%);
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
    color: #6d28d9;
    border-left: 3px solid #7c3aed;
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
    background: #ede9fe;
    font-weight: 700;
    color: #4c1d95;
    border-top: 2px solid #c4b5fd;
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
    color: #7c3aed;
  }
  .rpt-validade {
    margin-top: 12px;
    padding: 8px 12px;
    background: #ede9fe;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #4c1d95;
  }
  .rpt-doc-line {
    text-align: center;
    font-size: 10px;
    color: #94a3b8;
    padding: 16px 28px 24px;
    border-top: 1px solid #e2e8f0;
    margin: 0 28px;
  }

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
    color: #7c3aed;
    background: #ede9fe;
    padding: 1px 7px;
    border-radius: 4px;
  }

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
      background: #4c1d95 !important;
      background-color: #4c1d95 !important;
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
      background: #6d28d9 !important;
      background-color: #6d28d9 !important;
      border: 1.5px solid #a78bfa !important;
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
                          <div style={{ fontSize: 10, color: '#7c3aed', marginBottom: 2, fontFamily: "'DM Sans', sans-serif", fontWeight: 400 }}>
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

            {/* Coluna direita: BDI ocupando altura total */}
            <div className="rpt-bdi-card">
              <div className="rpt-bdi-titulo">Composição do BDI</div>
              <table className="rpt-bdi-table">
                <thead>
                  <tr>
                    <th>Componente</th>
                    <th>Sigla</th>
                    <th className="right">%</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { componente: 'Administração Central', sigla: 'AC', perc: 4.00 },
                    { componente: 'Seguro e Garantia',     sigla: 'SG', perc: 0.80 },
                    { componente: 'Risco',                 sigla: 'R',  perc: 1.27 },
                    { componente: 'Despesas Financeiras',  sigla: 'DF', perc: 1.23 },
                    { componente: 'Lucro',                 sigla: 'L',  perc: 7.40 },
                    { componente: 'PIS',                   sigla: '—',  perc: 0.65 },
                    { componente: 'COFINS',                sigla: '—',  perc: 3.00 },
                    { componente: 'ISS',                   sigla: '—',  perc: 3.00 },
                  ].map(({ componente, sigla, perc }) => (
                    <tr key={componente}>
                      <td>{componente}</td>
                      <td style={{ color: '#7c3aed', fontWeight: 600 }}>{sigla}</td>
                      <td className="right">{perc.toFixed(2).replace('.', ',')}%</td>
                    </tr>
                  ))}
                  <tr className="bdi-total">
                    <td>BDI Total</td>
                    <td>=</td>
                    <td className="right">{bdi.toFixed(2).replace('.', ',')}%</td>
                  </tr>
                </tbody>
              </table>
            </div>

          </div>

          {/* ── Barra de assinatura (100% largura) ── */}
          <div className="rpt-assinatura-bar">
            <div className="rpt-footer-box">
              <div className="rpt-footer-title">Assinatura do Responsável Técnico</div>
              <div className="rpt-assinatura-linha" />
              <div className="rpt-assinatura-nome">Eng. Nakamura · Engenheiro Civil</div>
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
  const [relatorioAberto, setRelatorioAberto] = useState<Orcamento | null>(null);
  const [detalheRel, setDetalheRel]           = useState<OrcamentoDetalhe | null>(null);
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
  async function verRelatorio(orc: Orcamento) {
    setRelatorioAberto(orc);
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
              <span className="rpt-action-title">{relatorioAberto.nome}</span>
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
            <button className="btn btn-ghost btn-sm" onClick={() => verRelatorio(relatorioAberto)}>
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }

    // Relatório completo
    const versaoFormatada = versaoSinapiRel
      ? { mes: versaoSinapiRel.mesReferencia ?? 0, ano: versaoSinapiRel.anoReferencia ?? 0 }
      : null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
        <style>{PAGE_CSS}</style>
        {toastEl}
        <RelatorioView
          orc={detalheRel!}
          versaoSinapi={versaoFormatada}
          onVoltar={voltarParaLista}
          onExportarExcel={() => exportarExcel(relatorioAberto)}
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
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc)}>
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
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc)}>
                          📄 Exportar PDF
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
