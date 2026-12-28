// src/pages/Dashboard.tsx
// ============================================================
// Dashboard de análise de orçamento.
// Seleciona um orçamento via modal e exibe:
//   - Cards financeiros (valores do endpoint /dashboard/:id)
//   - Tabela Material × Mão de Obra (mesma lógica de Relatorios.tsx)
//   - Composições Abertas (accordion idêntico ao de Relatorios.tsx)
//     com resolverHierarquia, renderNodos e estados Set<string>
// ============================================================

import { Fragment, useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { orcamentosApi, dashboardApi, sinapiApi, goinfraApi } from '../lib/api';
import { formatarReferenciasBases, formatarLabelBase, corBadgeBaseLimpa, type BaseOrigem } from '../lib/baseOrigem';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import RelatorioCabecalhoClean from '../components/relatorios/RelatorioCabecalhoClean';
import { RELATORIO_CSS } from '../components/relatorios/relatorioStyles';
import { formatarRodapeClean } from '../components/relatorios/relatorioUtils';
import {
  exportarPdfPagina,
  imprimirPagina,
  montarNomePdfOrcamento,
  PDF_SUFIXOS,
} from '../lib/pdfPrint';
import type {
  Orcamento,
  DashboardStats,
  DashboardCapitulo,
  DashboardItem,
  DashboardNodoHierarquia,
  CurvaAbcItem,
} from '../lib/api';

// ─── Mesma lista de Relatorios.tsx ───────────────────────────

const PALAVRAS_MAO_DE_OBRA = [
  'SERVENTE', 'PEDREIRO', 'CARPINTEIRO', 'ENCANADOR',
  'ELETRICISTA', 'PINTOR', 'ARMADOR',
  'HORISTA', 'ENCARGOS COMPLEMENTARES',
  'OPERADOR', 'OFICIAL', 'AJUDANTE', 'MOTORISTA', 'VIGIA',
  'MESTRE', 'ENCARREGADO', 'TÉCNICO', 'ENGENHEIRO', 'TOPÓGRAFO', 'AUXILIAR',
  'CALDEIREIRO', 'MONTADOR', 'SOLDADOR', 'SERRALHEIRO',
  'IMPERMEABILIZADOR', 'AZULEJISTA', 'GESSEIRO', 'MARMORISTA',
  'VIDRACEIRO', 'JARDINEIRO',
];

// ─── Interfaces idênticas às de Relatorios.tsx ───────────────

type NodoHierarquia = DashboardNodoHierarquia;

interface ItemAberto {
  itemId:         string;
  codigo:         string;
  baseOrigem?:    BaseOrigem;
  descricao:      string;
  unidade:        string;
  quantidade:     number;
  precoUnitario:  number;
  totalOrcamento: number;
  hierarquia:     NodoHierarquia[];
}

interface CapituloAberto {
  numero:         string;
  nome:           string;
  itens:          ItemAberto[];
  totalOrcamento: number;
}

// ─── TIPO_COR — cópia exata de Relatorios.tsx ────────────────

const TIPO_COR: Record<string, string> = {
  MATERIAL:    '#16a34a',
  MAO_DE_OBRA: '#1d4ed8',
  EQUIPAMENTO: '#d97706',
};

// ─── renderNodos — cópia exata de Relatorios.tsx ─────────────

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
          <td style={{ color: 'var(--text-secondary)', lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: 'var(--text-muted)' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-secondary)' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-secondary)' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: 'var(--text-primary)' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
    } else {
      // COMPOSICAO — linha clicável com ▶/▼ se tiver filhos
      const subAberto = subCompAbertos.has(key);
      const temFilhos = nodo.filhos.length > 0;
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
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: 'var(--text-brand)' }}>
            {nodo.codigo}
          </td>
          <td style={{ color: 'var(--text-primary)', fontWeight: 600, lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: 'var(--text-muted)' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-brand)' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-brand)' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: 'var(--text-brand)' }}>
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

// ─── Helpers ────────────────────────────────────────────────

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

// ─── CSS ────────────────────────────────────────────────────

const PAGE_CSS = `
  .dash-section-title {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #94a3b8;
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dash-section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--border-color);
  }

  /* ── Cards financeiros ── */
  .dash-card {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .dash-card-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .8px;
    color: var(--text-muted);
  }
  .dash-card-value {
    font-size: 20px;
    font-weight: 700;
    font-family: 'DM Mono', monospace;
    color: var(--text-primary);
    letter-spacing: -.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dash-card-hint { font-size: 11px; color: var(--text-faint); }
  .dash-card.destaque {
    background: linear-gradient(135deg, #013a47 0%, #037a96 60%, #0588A6 100%);
    border-color: transparent;
  }
  .dash-card.destaque .dash-card-label { color: rgba(255,255,255,.65); }
  .dash-card.destaque .dash-card-value { color: white; font-size: 22px; }

  /* ── Modal ── */
  .dash-modal-overlay {
    position: fixed; inset: 0; background: var(--overlay-bg);
    z-index: 1000; display: flex; align-items: center;
    justify-content: center; padding: 16px;
  }
  .dash-modal-box {
    background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: 14px; width: 660px;
    max-width: 100%; max-height: 80vh; overflow: hidden;
    display: flex; flex-direction: column;
    box-shadow: var(--shadow-modal);
  }
  .dash-modal-header {
    padding: 18px 24px;
    background: linear-gradient(135deg, #025a6e 0%, #0588A6 100%);
    display: flex; align-items: center; gap: 10px;
  }
  .dash-modal-titulo { flex: 1; font-size: 16px; font-weight: 700; color: white; }
  .dash-modal-close {
    background: none; border: none; font-size: 18px; color: rgba(255,255,255,0.8);
    cursor: pointer; padding: 4px 8px; border-radius: 6px; line-height: 1;
    transition: color .12s, background .12s;
  }
  .dash-modal-close:hover { color: white; background: rgba(255,255,255,0.15); }
  .dash-modal-search {
    width: 100%; box-sizing: border-box; padding: 9px 14px;
    border: 1px solid var(--input-border); border-radius: 8px; font-size: 13px;
    background: var(--input-bg); color: var(--input-text); font-family: 'DM Sans', sans-serif; outline: none;
    transition: border-color .15s, box-shadow .15s;
  }
  .dash-modal-search:focus { border-color: #36adc6; box-shadow: 0 0 0 3px rgba(5,136,166,.12); }
  .dash-modal-body {
    flex: 1; overflow-y: auto; padding: 12px 24px 24px;
    display: flex; flex-direction: column; gap: 10px;
  }
  .dash-modal-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .dash-modal-table thead tr { background: var(--bg-subtle); }
  .dash-modal-table thead th {
    padding: 8px 12px; text-align: left; font-size: 10px; font-weight: 700;
    letter-spacing: .8px; text-transform: uppercase; color: var(--text-muted);
    border-bottom: 2px solid var(--border-color); white-space: nowrap;
  }
  .dash-modal-table tbody tr {
    border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: background .1s;
  }
  .dash-modal-table tbody tr:hover { background: var(--bg-brand-soft); }
  .dash-modal-table tbody td { padding: 10px 12px; color: var(--text-secondary); }

  /* ── Tabela Material × Mão de Obra (rpt-resumo-table) ── */
  .rpt-resumo-table {
    width: 100%; border-collapse: collapse; font-size: 12px;
  }
  .rpt-resumo-table thead tr { background: #013a47; color: white; }
  .rpt-resumo-table thead th {
    padding: 10px 12px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase; white-space: nowrap;
    color: white;
  }
  .rpt-resumo-table thead th.right { text-align: right; }
  .rpt-resumo-table tbody td {
    padding: 8px 12px; border-bottom: 1px solid var(--border-subtle);
  }
  .rpt-resumo-table tbody tr:hover td { background: var(--bg-hover); }
  .rpt-resumo-table tbody tr.cap-total td {
    padding: 9px 12px; background: var(--bg-subtle); border-top: 2px solid var(--border-strong);
    font-weight: 700; color: var(--text-primary);
  }

  /* ── Accordion composições abertas (rpt-ca-*) ── */
  .rpt-ca-table {
    width: 100%; border-collapse: collapse; font-size: 12px; table-layout: fixed;
  }
  .rpt-ca-table thead tr { background: #1e293b; color: white; }
  .rpt-ca-table thead th {
    padding: 10px 12px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase;
    white-space: nowrap; overflow: hidden; color: white;
  }
  .rpt-ca-table thead th.right { text-align: right; }

  /* Linha de capítulo (nível 1) */
  .rpt-ca-row-cap {
    background: var(--row-cap-bg); border-left: 4px solid #0588A6;
    cursor: pointer; transition: background .1s;
  }
  .rpt-ca-row-cap:hover { background: var(--row-cap-hover); }
  .rpt-ca-row-cap td {
    padding: 9px 12px; font-weight: 700; font-size: 12px; color: var(--text-brand-strong);
    border-top: 2px solid var(--row-cap-border); border-bottom: 1px solid var(--row-cap-border); overflow: hidden;
  }

  /* Linha de item (nível 2) */
  .rpt-ca-row-item { background: var(--bg-subtle); cursor: pointer; transition: background .1s; }
  .rpt-ca-row-item:hover { background: var(--bg-hover); }
  .rpt-ca-row-item td {
    padding: 8px 12px; font-size: 12px; color: var(--text-secondary);
    border-bottom: 1px solid var(--border-color); overflow: hidden;
  }

  /* Linha de insumo (nível 3) */
  .rpt-ca-row-ins td {
    padding: 7px 12px 7px 28px; font-size: 11px; color: var(--text-secondary);
    border-bottom: 1px solid var(--border-subtle); background: var(--bg-surface); overflow: hidden;
  }
  .rpt-ca-row-ins:hover td { background: var(--bg-hover); }

  /* Linha de subcomposição (nível 3+, expansível) */
  .rpt-ca-row-subcomp td {
    padding: 7px 12px; font-size: 11px; color: var(--text-brand-strong);
    border-bottom: 1px solid var(--border-color); background: var(--bg-brand-soft); overflow: hidden;
  }
  .rpt-ca-row-subcomp:hover td { background: var(--bg-brand-soft-hover); }

  /* Linha sem analítico */
  .rpt-ca-row-semanalit td {
    padding: 7px 12px 7px 28px; color: var(--text-faint); font-style: italic;
    font-size: 11px; background: var(--bg-subtle); border-bottom: 1px solid var(--border-subtle);
  }

  /* Ícone de expansão */
  .rpt-ca-icon {
    display: inline-flex; align-items: center; justify-content: center;
    width: 18px; height: 18px; font-size: 9px;
    color: var(--text-brand); flex-shrink: 0; transition: transform .15s;
  }

  /* Botões de controle */
  .rpt-ca-btn-controles { display: flex; gap: 6px; margin-bottom: 12px; }
  .rpt-ca-btn {
    padding: 4px 10px; border: 1px solid var(--border-color); border-radius: 6px;
    background: var(--bg-elevated); font-size: 11px; color: var(--text-secondary);
    font-family: 'DM Sans', sans-serif; cursor: pointer;
    transition: background .1s, border-color .1s;
  }
  .rpt-ca-btn:hover { background: var(--bg-hover); border-color: var(--border-strong); }

  /* Barra de progresso */
  .dash-progress-bar {
    background: var(--bg-subtle); border-radius: 8px; height: 8px;
    overflow: hidden; margin-bottom: 10px;
  }
  .dash-progress-fill {
    height: 100%; background: linear-gradient(90deg, #0588A6, #36adc6);
    transition: width 0.2s ease;
  }

  /* ── Card Curva ABC ── */
  .dash-abc-card {
    border-radius: 12px; padding: 18px 20px;
    display: flex; flex-direction: column; gap: 4px; min-width: 0;
  }
  .dash-abc-label {
    font-size: 9px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 1px; color: inherit; opacity: .65; margin-bottom: 2px;
  }
  .dash-abc-classe {
    font-size: 28px; font-weight: 800; letter-spacing: -.5px; line-height: 1;
  }
  .dash-abc-pct {
    font-size: 15px; font-weight: 700; font-family: 'DM Mono', monospace;
    margin-top: 2px;
  }
  .dash-abc-qtd { font-size: 11px; opacity: .75; }
  .dash-abc-desc { font-size: 10px; opacity: .6; margin-top: 4px; font-style: italic; }

  /* ── Tabela Curva ABC ── */
  .abc-table {
    width: 100%; border-collapse: collapse; font-size: 12px;
  }
  .abc-table thead tr { background: #1e293b; color: white; }
  .abc-table thead th {
    padding: 10px 10px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase; white-space: nowrap;
    overflow: hidden; color: white;
  }
  .abc-table thead th.right { text-align: right; }
  .abc-table tbody tr { border-bottom: 1px solid var(--border-subtle); }
  .abc-table tbody tr:hover td { background: var(--bg-hover); }
  .abc-table tbody td { padding: 7px 10px; color: var(--text-secondary); }
  .abc-badge {
    display: inline-block; padding: 2px 7px; border-radius: 4px;
    font-size: 10px; font-weight: 700; letter-spacing: .5px;
  }
  .abc-badge-A { background: var(--red-bg); color: var(--red-text); }
  .abc-badge-B { background: var(--amber-bg); color: var(--amber-text); }
  .abc-badge-C { background: var(--green-bg); color: var(--green-text); }

  .dash-print-header,
  .dash-print-footer,
  .dash-abc-print-only {
    display: none;
  }

  /* ── Impressão Clean e Econômica (A4 / A3 / A2 Retrato — Empilhado 100%) ── */
  @media print {
    html, html.dark, body, html.dark body,
    .app, .main, .dash-root {
      width: 100% !important;
      max-width: none !important;
      height: auto !important;
      overflow: visible !important;
      display: block !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #0f172a !important;
      box-shadow: none !important;
      border: none !important;
    }
    .topbar, .dash-faixa-orcamento, .dash-modal-overlay, .no-print,
    .rpt-ca-btn-controles, .rpt-ca-icon, .dash-hide-ca-on-print,
    .dash-abc-screen-only {
      display: none !important;
    }
    .dash-abc-print-only {
      display: table !important;
      width: 100% !important;
      table-layout: fixed !important;
    }
    .dash-print-header {
      display: block !important;
      margin-bottom: 10px !important;
    }
    .dash-print-footer {
      display: block !important;
      margin-top: 12px !important;
    }
    .dash-content {
      display: block !important;
      width: 100% !important;
      max-width: none !important;
      overflow: visible !important;
      padding: 0 !important;
    }
    .dash-content > div {
      margin-bottom: 12px !important;
    }
    .dash-kpis-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 8px !important;
    }
    .dash-card {
      background: #ffffff !important;
      border: 1px solid #cbd5e1 !important;
      padding: 9px 11px !important;
      border-radius: 6px !important;
      box-shadow: none !important;
      overflow: visible !important;
    }
    .dash-card.destaque {
      background: #f8fafc !important;
      border: 1.5px solid #334155 !important;
    }
    .dash-card.destaque .dash-card-label {
      color: #475569 !important;
    }
    .dash-card.destaque .dash-card-value {
      color: #0f172a !important;
      font-size: 14px !important;
    }
    .dash-card-value {
      font-size: 13px !important;
      color: #0f172a !important;
      overflow: visible !important;
      text-overflow: clip !important;
      white-space: nowrap !important;
    }
    .dash-abc-card {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-left: 3px solid #475569 !important;
      color: #0f172a !important;
      padding: 8px 11px !important;
      border-radius: 6px !important;
    }
    .dash-abc-label,
    .dash-abc-qtd,
    .dash-abc-desc {
      color: #475569 !important;
    }
    .dash-abc-classe {
      font-size: 15px !important;
      color: #0f172a !important;
    }
    .dash-abc-pct {
      font-size: 12px !important;
      color: #0f172a !important;
    }
    /* Proibido 2 colunas lado a lado no PDF — empilhar 100% largura */
    .dash-tables-row {
      display: block !important;
    }
    .dash-tables-row > div {
      flex: none !important;
      width: 100% !important;
      max-width: 100% !important;
      margin-bottom: 14px !important;
      overflow: visible !important;
    }
    .dash-mvmo-table-wrap {
      overflow: visible !important;
      border-radius: 6px !important;
      border: 1px solid #cbd5e1 !important;
    }
    .dash-mvmo-cap {
      white-space: normal !important;
      word-break: break-word !important;
    }
    .dash-mvmo-table {
      width: 100% !important;
      table-layout: fixed !important;
    }
    .dash-mvmo-table col.dm-col-num { width: 4.5% !important; }
    .dash-mvmo-table col.dm-col-cap { width: 39.5% !important; }
    .dash-mvmo-table col.dm-col-val { width: 14% !important; }
    .dash-mvmo-table col.dm-col-pct { width: 7% !important; }
    .dash-mvmo-table th,
    .dash-mvmo-table td {
      overflow: hidden !important;
    }
    .dash-mvmo-table thead th.dm-th-cap {
      width: auto !important;
      white-space: normal !important;
    }
    .dash-abc-scroll {
      max-height: none !important;
      overflow: visible !important;
    }
    .rpt-resumo-table,
    .abc-table {
      width: 100% !important;
    }
    .rpt-resumo-table thead tr,
    .abc-table thead tr,
    .rpt-ca-table thead tr {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border-top: 1px solid #94a3b8 !important;
      border-bottom: 1.5px solid #64748b !important;
    }
    .rpt-resumo-table thead th,
    .abc-table thead th,
    .rpt-ca-table thead th {
      color: #0f172a !important;
      padding: 4.5px 6px !important;
      font-size: 6.8pt !important;
    }
    .rpt-resumo-table tbody td,
    .abc-table tbody td {
      color: #0f172a !important;
      padding: 3.5px 6px !important;
      font-size: 7.2pt !important;
      border-color: #e2e8f0 !important;
      line-height: 1.25 !important;
    }
    .abc-badge-A, .abc-badge-B, .abc-badge-C {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border: 1px solid #64748b !important;
    }
    .dash-ca-wrap .rpt-ca-row-item,
    .dash-ca-wrap .rpt-ca-row-ins,
    .dash-ca-wrap .rpt-ca-row-subcomp,
    .dash-ca-wrap .rpt-ca-row-semanalit {
      display: table-row !important;
    }
    .dash-ca-wrap .rpt-ca-row-cap {
      background: #f1f5f9 !important;
      border-left-color: #475569 !important;
    }
    .dash-ca-wrap .rpt-ca-row-cap td {
      color: #0f172a !important;
      border-color: #cbd5e1 !important;
      padding: 4px 6px !important;
      font-size: 7.5pt !important;
    }
    .dash-ca-wrap .rpt-ca-row-item td,
    .dash-ca-wrap .rpt-ca-row-subcomp td {
      background: #f8fafc !important;
      color: #0f172a !important;
      padding: 3.5px 6px !important;
      font-size: 7pt !important;
    }
    .dash-ca-wrap .rpt-ca-row-ins td {
      background: #ffffff !important;
      color: #334155 !important;
      padding: 3px 6px 3px 16px !important;
      font-size: 6.5pt !important;
    }

    html[data-print-paper="A3"] .rpt-resumo-table tbody td,
    html[data-print-paper="A3"] .abc-table tbody td { font-size: 8.6pt !important; padding: 4.5px 7px !important; }
    html[data-print-paper="A3"] .rpt-resumo-table thead th,
    html[data-print-paper="A3"] .abc-table thead th { font-size: 7.8pt !important; }
    html[data-print-paper="A3"] .dash-card-value { font-size: 16px !important; }
    html[data-print-paper="A3"] .dash-card.destaque .dash-card-value { font-size: 17px !important; }

    html[data-print-paper="A2"] .rpt-resumo-table tbody td,
    html[data-print-paper="A2"] .abc-table tbody td { font-size: 10.2pt !important; padding: 6px 9px !important; }
    html[data-print-paper="A2"] .rpt-resumo-table thead th,
    html[data-print-paper="A2"] .abc-table thead th { font-size: 9pt !important; }
    html[data-print-paper="A2"] .dash-card-value { font-size: 19px !important; }
    html[data-print-paper="A2"] .dash-card.destaque .dash-card-value { font-size: 20px !important; }
  }
`;

// ─── Modal de seleção de orçamento ──────────────────────────

interface ModalProps {
  onFechar:     () => void;
  onSelecionar: (id: string) => void;
}

function ModalSelecionarOrcamento({ onFechar, onSelecionar }: ModalProps) {
  const [busca, setBusca] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['orcamentos-dash-modal'],
    queryFn:  () => orcamentosApi.listar(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });

  const lista: Orcamento[] = data?.data ?? [];
  const buscaLower = busca.toLowerCase();
  const filtrado = busca
    ? lista.filter(o =>
        o.nome.toLowerCase().includes(buscaLower) ||
        (o.numeroOrcamento?.toLowerCase().includes(buscaLower) ?? false) ||
        (o.cliente?.nome?.toLowerCase().includes(buscaLower) ?? false)
      )
    : lista;

  return (
    <div
      className="dash-modal-overlay"
      onClick={e => { if (e.target === e.currentTarget) onFechar(); }}
    >
      <div className="dash-modal-box">
        <div className="dash-modal-header">
          <span className="dash-modal-titulo">Selecionar Orçamento</span>
          <button className="dash-modal-close" onClick={onFechar}>✕</button>
        </div>
        <div className="dash-modal-body">
          <input
            className="dash-modal-search"
            placeholder="Buscar por nome, número ou cliente..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            autoFocus
          />
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8', fontSize: 13 }}>
              Carregando...
            </div>
          ) : filtrado.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8', fontSize: 13 }}>
              Nenhum orçamento encontrado
            </div>
          ) : (
            <table className="dash-modal-table">
              <thead>
                <tr>
                  <th style={{ width: 100 }}>Nº ORÇA.</th>
                  <th>Nome do Orçamento</th>
                  <th style={{ width: 160 }}>Cliente</th>
                  <th style={{ width: 110, textAlign: 'right' }}>Data Mod.</th>
                </tr>
              </thead>
              <tbody>
                {filtrado.map(orc => (
                  <tr key={orc.id} onClick={() => { onSelecionar(orc.id); onFechar(); }}>
                    <td>
                      {orc.numeroOrcamento ? (
                        <span style={{
                          fontFamily: "'DM Mono', monospace",
                          fontSize: 11, fontWeight: 600,
                          color: '#037a96', background: '#d0eef4',
                          padding: '2px 6px', borderRadius: 4,
                        }}>
                          {orc.numeroOrcamento}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{orc.nome}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{orc.cliente?.nome ?? '—'}</td>
                    <td style={{
                      textAlign: 'right', color: '#64748b',
                      fontFamily: "'DM Mono', monospace", fontSize: 11,
                    }}>
                      {fmtData(orc.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Componente principal ────────────────────────────────────

export default function DashboardPage() {
  const { empresa: empresaPerfil } = useEmpresaPerfil();
  const [orcamentoId, setOrcamentoId] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [modalPrintAberto, setModalPrintAberto] = useState(false);
  const [printFormato, setPrintFormato] = useState<'A4' | 'A3' | 'A2'>('A4');
  const [printAbcModo, setPrintAbcModo] = useState<'top30' | 'todos'>('top30');
  const [printIncluirComposicoes, setPrintIncluirComposicoes] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [toast, setToast]             = useState<{ msg: string; tipo: 'ok' | 'erro' } | null>(null);

  const { data: versaoSinapi } = useQuery({
    queryKey: ['sinapi-versao-ativa-dash'],
    queryFn:  () => sinapiApi.versaoAtiva().catch(() => null),
    staleTime: 5 * 60_000,
  });

  const { data: versaoGoinfra } = useQuery({
    queryKey: ['goinfra-versao-ativa-dash'],
    queryFn:  () => goinfraApi.versaoAtiva().catch(() => null),
    staleTime: 5 * 60_000,
  });

  // ── Estado da análise de composições (idêntico ao Relatorios.tsx) ──────────
  const [status, setStatus]       = useState<'idle' | 'loading' | 'done'>('idle');
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [capitulos, setCapitulos] = useState<CapituloAberto[]>([]);
  const cancelRef                 = useRef(false);

  // ── Accordion (idêntico ao Relatorios.tsx) ────────────────────────────────
  const [capitulosAbertos, setCapitulosAbertos] = useState<Set<string>>(new Set());
  const [itensAbertos, setItensAbertos]         = useState<Set<string>>(new Set());
  const [subCompAbertos, setSubCompAbertos]     = useState<Set<string>>(new Set());

  // ── Query dos dados do dashboard ─────────────────────────────────────────
  const {
    data: stats,
    isLoading: loadingStats,
    isError:   isStatsError,
    error:     statsErr,
  } = useQuery<DashboardStats, Error>({
    queryKey: ['dashboard', orcamentoId],
    queryFn:  () => dashboardApi.stats(orcamentoId!),
    enabled:  !!orcamentoId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });

  // Toast em caso de erro
  useEffect(() => {
    if (isStatsError && statsErr) {
      const msg = statsErr.message || 'Erro ao carregar dados do dashboard';
      setToast({ msg, tipo: 'erro' });
      const t = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(t);
    }
  }, [isStatsError, statsErr]);

  // Quando stats chega (novo orçamento carregado), dispara a análise de composições
  useEffect(() => {
    if (!stats) return;
    cancelRef.current = false;
    setCapitulos([]);
    setStatus('idle');
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
    runAnalisarComposicoes(stats);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats?.orcamento?.id]);

  // ── runAnalisarComposicoes — usa hierarquia já resolvida em lote pelo backend ──
  function runAnalisarComposicoes(s: DashboardStats) {
    const { composicoesAbertas } = s;

    const resultado: CapituloAberto[] = composicoesAbertas.map(cap => {
      const itens: ItemAberto[] = cap.itens.map((item: DashboardItem) => {
        const totalReal = Number(item.total ?? 0) || (Number(item.quantidade) * Number(item.precoUnitario));
        const qtdItem   = Number(item.quantidade);

        if (!item.codigo) {
          return {
            itemId: item.id, codigo: '', descricao: item.descricao ?? '',
            unidade: item.unidade ?? '', quantidade: qtdItem,
            precoUnitario: Number(item.precoUnitario), totalOrcamento: totalReal,
            hierarquia: [],
          };
        }

        const hierarquia = item.hierarquia ?? [];
        const hierarquiaFinal: NodoHierarquia[] = hierarquia.length === 0 ? [{
          codigo: item.codigo, descricao: item.descricao ?? '',
          unidade: item.unidade ?? '', coeficiente: 1, quantidadeReal: qtdItem,
          precoUnitario: Number(item.precoUnitario), custoTotal: totalReal,
          tipo: 'INSUMO',
          tipoClassificado: PALAVRAS_MAO_DE_OBRA.some(p => (item.descricao ?? '').toUpperCase().includes(p))
            ? 'MAO_DE_OBRA' : 'MATERIAL',
          filhos: [],
        }] : hierarquia;

        return {
          itemId: item.id, codigo: item.codigo ?? '', baseOrigem: item.baseOrigem, descricao: item.descricao ?? '',
          unidade: item.unidade ?? '', quantidade: qtdItem,
          precoUnitario: Number(item.precoUnitario), totalOrcamento: totalReal,
          hierarquia: hierarquiaFinal,
        };
      });

      return {
        numero: cap.codigo ?? '',
        nome:   cap.descricao,
        itens,
        totalOrcamento: itens.reduce((sum, it) => sum + it.totalOrcamento, 0),
      };
    });

    setProgresso({ atual: 0, total: 0, descricao: '' });
    setCapitulos(resultado);
    setStatus('done');
  }

  // ── Toggles do accordion (idênticos ao Relatorios.tsx) ───────────────────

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

  const expandirTudo = () => {
    setCapitulosAbertos(new Set(capitulos.map(c => c.numero)));
    setItensAbertos(new Set(capitulos.flatMap(c => c.itens.map(it => it.itemId))));
  };

  const recolherTudo = () => {
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Selecionar novo orçamento ────────────────────────────────────────────

  const selecionarOrcamento = (id: string) => {
    cancelRef.current = true; // cancela análise em andamento, se houver
    setOrcamentoId(id);
    setCapitulos([]);
    setStatus('idle');
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Atalhos de dados ─────────────────────────────────────────────────────

  const fin   = stats?.financeiro;
  const orc   = stats?.orcamento;
  const mvmo  = stats?.materialVsMaoDeObra ?? [];
  const curva = stats?.curvaMateriais;

  const totalMatGeral  = mvmo.reduce((s, r) => s + r.totalMaterial,        0);
  const totalMdoGeral  = mvmo.reduce((s, r) => s + r.totalMaoDeObra,       0);
  const totalNaoGeral  = mvmo.reduce((s, r) => s + r.totalNaoClassificado, 0);
  const totalGeralMvmo = totalMatGeral + totalMdoGeral + totalNaoGeral;
  const temNaoClass    = totalNaoGeral > 0;

  // ── Progresso da análise ─────────────────────────────────────────────────
  const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;
  const refsBases = formatarReferenciasBases({
    orc: orc ?? null,
    versaoSinapi: versaoSinapi
      ? { mes: versaoSinapi.mesReferencia, ano: versaoSinapi.anoReferencia }
      : null,
    versaoGoinfra: versaoGoinfra
      ? {
          mes: versaoGoinfra.mesReferencia,
          ano: versaoGoinfra.anoReferencia,
          tabelaSemDeson: versaoGoinfra.tabelaSemDeson,
          tabelaComDeson: versaoGoinfra.tabelaComDeson,
        }
      : null,
  });
  const sinapiStr = refsBases.texto;
  const hojeIso = new Date().toISOString();

  function mostrarToast(msg: string, tipo: 'ok' | 'erro') {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 4000);
  }

  async function handleSalvarPdfDashboard() {
    if (!orc || exportandoPdf) return;
    setExportandoPdf(true);
    try {
      const nomeArquivo = montarNomePdfOrcamento(
        { cliente: orc.cliente, nome: orc.nome },
        PDF_SUFIXOS.dashboard,
      );
      setModalPrintAberto(false);
      const res = await exportarPdfPagina({
        nomeArquivo,
        formato: printFormato,
        orientacao: 'portrait',
      });
      if (res.ok && res.filePath) {
        mostrarToast(`PDF do Dashboard salvo em ${printFormato} retrato!`, 'ok');
      } else if (!res.ok && !res.canceled && res.error) {
        mostrarToast(res.error, 'erro');
      }
    } finally {
      setExportandoPdf(false);
    }
  }

  async function handleImprimirDashboard() {
    if (!orc) return;
    const nomeArquivo = montarNomePdfOrcamento(
      { cliente: orc.cliente, nome: orc.nome },
      PDF_SUFIXOS.dashboard,
    );
    setModalPrintAberto(false);
    await imprimirPagina({
      nomeArquivo,
      formato: printFormato,
      orientacao: 'portrait',
    });
  }

  return (
    <div className="dash-root" style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{RELATORIO_CSS + PAGE_CSS}</style>

      {/* Toast */}
      {toast && (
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
      )}

      {/* Modal */}
      {modalAberto && (
        <ModalSelecionarOrcamento
          onFechar={() => setModalAberto(false)}
          onSelecionar={selecionarOrcamento}
        />
      )}

      {/* Modal de configuração PDF / Impressão do Dashboard */}
      {modalPrintAberto && orc && (
        <div
          className="dash-modal-overlay"
          onClick={e => { if (e.target === e.currentTarget && !exportandoPdf) setModalPrintAberto(false); }}
        >
          <div className="dash-modal-box" style={{ width: 440 }}>
            <div className="dash-modal-header">
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.78)', marginBottom: 2 }}>
                  Modo Econômico · Retrato
                </div>
                <div className="dash-modal-titulo">Imprimir / Salvar PDF — Dashboard</div>
              </div>
              <button className="dash-modal-close" onClick={() => !exportandoPdf && setModalPrintAberto(false)}>✕</button>
            </div>
            <div className="dash-modal-body" style={{ padding: 24, gap: 18 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                  Tamanho da folha (sempre Retrato)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {([
                    { id: 'A4' as const, dim: '210×297 mm' },
                    { id: 'A3' as const, dim: '297×420 mm' },
                    { id: 'A2' as const, dim: '420×594 mm' },
                  ]).map(op => {
                    const ativo = printFormato === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setPrintFormato(op.id)}
                        style={{
                          padding: '10px 8px',
                          borderRadius: 8,
                          border: ativo ? '1.5px solid #0588A6' : '1px solid var(--border-strong)',
                          background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                          color: ativo ? 'var(--text-brand-strong)' : 'var(--text-primary)',
                          cursor: 'pointer',
                          textAlign: 'center',
                          fontFamily: "'DM Sans', sans-serif",
                        }}
                      >
                        <div style={{ fontSize: 14, fontWeight: 800 }}>{op.id}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{op.dim}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                  Curva ABC dos Materiais
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {([
                    { id: 'top30' as const, label: 'Top 30 materiais', desc: 'Compacto (1–2 folhas)' },
                    { id: 'todos' as const, label: `Todos (${curva?.itens.length ?? 0})`, desc: 'Lista completa' },
                  ]).map(op => {
                    const ativo = printAbcModo === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setPrintAbcModo(op.id)}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 8,
                          border: ativo ? '1.5px solid #0588A6' : '1px solid var(--border-strong)',
                          background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                          color: ativo ? 'var(--text-brand-strong)' : 'var(--text-primary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontFamily: "'DM Sans', sans-serif",
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{op.label}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 1 }}>{op.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-subtle)',
                fontSize: 13,
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={printIncluirComposicoes}
                  onChange={e => setPrintIncluirComposicoes(e.target.checked)}
                  style={{ accentColor: '#0588A6', marginTop: 2 }}
                />
                <span>
                  Incluir seção <strong>Composições Abertas</strong>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Desmarcado por padrão para caber compacto em 1 folha A3/A2.
                  </span>
                </span>
              </label>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setModalPrintAberto(false)}
                  disabled={exportandoPdf}
                >
                  Cancelar
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={handleImprimirDashboard}
                  disabled={exportandoPdf}
                >
                  🖨 Imprimir
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleSalvarPdfDashboard}
                  disabled={exportandoPdf}
                >
                  {exportandoPdf ? '⏳ Gerando...' : `📄 Salvar PDF (${printFormato})`}
                </button>
              </div>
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
          <div className="topbar-title">Dashboard</div>
        </div>
        <div className="topbar-actions">
          <button
            className="btn btn-outline btn-sm"
            disabled={!orcamentoId || !stats}
            onClick={() => setModalPrintAberto(true)}
            title="Imprimir ou salvar PDF do Dashboard (A4 / A3 / A2 retrato)"
          >
            📄 PDF / Imprimir
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setModalAberto(true)}
          >
            Selecionar Orçamento
          </button>
        </div>
      </div>

      {/* ── Conteúdo ── */}
      <div className="dash-content" style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* Empty state */}
        {!orcamentoId && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 400 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 56, marginBottom: 12 }}>📊</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8 }}>
                Nenhum orçamento selecionado
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 24 }}>
                Selecione um orçamento para visualizar os dados do dashboard
              </div>
              <button
                className="btn btn-primary"
                onClick={() => setModalAberto(true)}
                style={{ padding: '10px 24px', fontSize: 14 }}
              >
                Selecionar Orçamento
              </button>
            </div>
          </div>
        )}

        {orcamentoId && (
          <>
            {/* Cabeçalho white-label exclusivo de impressão */}
            {orc && (
              <div className="dash-print-header">
                <RelatorioCabecalhoClean
                  empresa={empresaPerfil}
                  tituloObra={orc.nome}
                  tipoRelatorio="Dashboard Executivo de Custos"
                  dataEmissaoIso={hojeIso}
                  clienteNome={orc.cliente}
                  areaM2={orc.areaM2}
                  sinapiStr={sinapiStr}
                  referenciaLabel={refsBases.label}
                  numeroOrcamento={orc.numeroOrcamento}
                />
              </div>
            )}

            {/* ── Faixa do orçamento selecionado ── */}
            <div className="dash-faixa-orcamento" style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)', borderRadius: 10,
            }}>
              {loadingStats && !orc ? (
                <span style={{ fontSize: 13, color: 'var(--text-faint)' }}>Carregando...</span>
              ) : orc ? (
                <>
                  <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>{orc.nome}</span>
                  {orc.numeroOrcamento && (
                    <span style={{
                      fontFamily: "'DM Mono', monospace",
                      fontSize: 12, fontWeight: 600,
                      color: 'var(--text-brand)', background: 'var(--bg-brand-soft)',
                      padding: '2px 8px', borderRadius: 5,
                    }}>
                      {orc.numeroOrcamento}
                    </span>
                  )}
                  {orc.cliente && (
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>· {orc.cliente}</span>
                  )}
                </>
              ) : null}
              <button
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: 'auto', fontSize: 12 }}
                onClick={() => setModalAberto(true)}
              >
                Trocar
              </button>
            </div>

            {/* ── Cards financeiros ── */}
            <div>
              <div className="dash-section-title">Resumo Financeiro</div>
              <div className="dash-kpis-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>

                <div className="dash-card">
                  <div className="dash-card-label">Valor sem BDI</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorSemBdi)}
                  </div>
                </div>

                <div className="dash-card">
                  <div className="dash-card-label">
                    BDI ({orc ? `${Number(orc.bdi).toFixed(2).replace('.', ',')}%` : '—'})
                  </div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorBdi)}
                  </div>
                </div>

                <div className="dash-card destaque">
                  <div className="dash-card-label">Total com BDI</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorComBdi)}
                  </div>
                </div>

                <div className="dash-card">
                  <div className="dash-card-label">Custo por m²</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin
                      ? 'Carregando...'
                      : fin?.custoPorM2 != null
                        ? fmtBRL(fin.custoPorM2)
                        : '—'
                    }
                  </div>
                  {!loadingStats && fin?.custoPorM2 == null && (
                    <div className="dash-card-hint">Área m² não cadastrada</div>
                  )}
                </div>

              </div>
            </div>

            {/* ── Cards Curva ABC dos Materiais ── */}
            <div>
              <div className="dash-section-title">
                Curva ABC dos Materiais
                <span style={{
                  fontSize: 10, fontWeight: 400, color: '#94a3b8',
                  textTransform: 'none', letterSpacing: 0, marginLeft: 6,
                }}>
                  Custo proporcional ao total do serviço · Mão de obra excluída por descrição SINAPI
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>

                {/* Classe A */}
                <div className="dash-abc-card" style={{
                  background: 'var(--red-bg)', border: '1px solid var(--red-border)', color: 'var(--red-text)',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE A</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeA.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeA.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Alto impacto — aprox. 80% do custo de materiais</div>
                </div>

                {/* Classe B */}
                <div className="dash-abc-card" style={{
                  background: 'var(--amber-bg)', border: '1px solid var(--amber-border)', color: 'var(--amber-text)',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE B</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeB.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeB.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Médio impacto — faixa de 80% a 95%</div>
                </div>

                {/* Classe C */}
                <div className="dash-abc-card" style={{
                  background: 'var(--green-bg)', border: '1px solid var(--green-border)', color: 'var(--green-text)',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE C</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeC.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeC.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Baixo impacto — acima de 95% acumulado</div>
                </div>

              </div>
            </div>

            {/* ── Tabelas lado a lado: Material × MO  +  Curva ABC ── */}
            <div className="dash-tables-row" style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>

              {/* Esquerda: Material × Mão de Obra */}
              <div style={{ flex: '0 0 65%', minWidth: 0 }}>
                <div className="dash-section-title">Material × Mão de Obra por Capítulo</div>
                <div className="dash-mvmo-table-wrap" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 12, overflowX: 'auto' }}>
                  {loadingStats && !stats ? (
                    <div style={{ height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Carregando...
                    </div>
                  ) : mvmo.length === 0 ? (
                    <div style={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <table className="rpt-resumo-table dash-mvmo-table">
                      {!temNaoClass && (
                        <colgroup>
                          <col className="dm-col-num" />
                          <col className="dm-col-cap" />
                          <col className="dm-col-val" />
                          <col className="dm-col-pct" />
                          <col className="dm-col-val" />
                          <col className="dm-col-pct" />
                          <col className="dm-col-val" />
                        </colgroup>
                      )}
                      <thead>
                        <tr>
                          <th style={{ width: 32 }}>Nº</th>
                          <th className="dm-th-cap" style={{ width: '1%', whiteSpace: 'nowrap' }}>Capítulo</th>
                          <th className="right">Material (R$)</th>
                          <th className="right" style={{ width: 40 }}>%</th>
                          <th className="right">Mão de Obra (R$)</th>
                          <th className="right" style={{ width: 40 }}>%</th>
                          {temNaoClass && <th className="right">Não Classif. (R$)</th>}
                          {temNaoClass && <th className="right" style={{ width: 40 }}>%</th>}
                          <th className="right">Total (R$)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mvmo.map((cap, idx) => {
                          const total = cap.totalMaterial + cap.totalMaoDeObra + cap.totalNaoClassificado;
                          const pM = total > 0 ? (cap.totalMaterial        / total) * 100 : 0;
                          const pO = total > 0 ? (cap.totalMaoDeObra       / total) * 100 : 0;
                          const pN = total > 0 ? (cap.totalNaoClassificado / total) * 100 : 0;
                          return (
                            <tr key={idx}>
                              <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                                {String(idx + 1).padStart(2, '0')}
                              </td>
                              <td className="dash-mvmo-cap" style={{ color: 'var(--text-primary)', lineHeight: 1.4, whiteSpace: 'nowrap' }}>{cap.nome}</td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-brand)', fontWeight: 600 }}>
                                {fmtBRL(cap.totalMaterial)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-faint)', fontSize: 11 }}>
                                {pM.toFixed(0)}%
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--blue-text)', fontWeight: 600 }}>
                                {fmtBRL(cap.totalMaoDeObra)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-faint)', fontSize: 11 }}>
                                {pO.toFixed(0)}%
                              </td>
                              {temNaoClass && (
                                <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-secondary)', fontWeight: 600 }}>
                                  {fmtBRL(cap.totalNaoClassificado)}
                                </td>
                              )}
                              {temNaoClass && (
                                <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: 'var(--text-faint)', fontSize: 11 }}>
                                  {pN.toFixed(0)}%
                                </td>
                              )}
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: 'var(--text-primary)' }}>
                                {fmtBRL(total)}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="cap-total">
                          <td colSpan={2}>TOTAL GERAL</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMatGeral)}</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                            {totalGeralMvmo > 0 ? (totalMatGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMdoGeral)}</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                            {totalGeralMvmo > 0 ? (totalMdoGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                          </td>
                          {temNaoClass && (
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalNaoGeral)}</td>
                          )}
                          {temNaoClass && (
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                              {totalGeralMvmo > 0 ? (totalNaoGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                            </td>
                          )}
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalGeralMvmo)}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Direita: Curva ABC dos Materiais */}
              <div style={{ flex: '0 0 35%', minWidth: 0, overflow: 'hidden' }}>
                <div className="dash-section-title">Curva ABC dos Materiais — Itens</div>
                <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 12, overflow: 'hidden' }}>
                  {loadingStats && !stats ? (
                    <div style={{ height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontSize: 13 }}>
                      Carregando...
                    </div>
                  ) : !curva || curva.itens.length === 0 ? (
                    <div style={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <>
                      <div className="dash-abc-scroll" style={{ maxHeight: 739, overflowY: 'auto', overflowX: 'hidden' }}>
                        <table className="abc-table dash-abc-screen-only" style={{ tableLayout: 'fixed', width: '100%' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '28px', whiteSpace: 'nowrap' }}>CL.</th>
                              <th style={{ width: '52px', whiteSpace: 'nowrap' }}>CÓDIGO</th>
                              <th colSpan={5}>DESCRIÇÃO / DETALHES</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(curva.itens as CurvaAbcItem[]).map((it, idx) => {
                              const badgeBg    = it.classe === 'A' ? 'var(--red-bg)' : it.classe === 'B' ? 'var(--amber-bg)' : 'var(--green-bg)';
                              const badgeColor = it.classe === 'A' ? 'var(--red-text)' : it.classe === 'B' ? 'var(--amber-text)' : 'var(--green-text)';
                              const sepBorder  = '2px solid var(--border-color)';
                              return (
                                <Fragment key={`${it.baseOrigem ?? 'SINAPI'}-${it.codigo}-${idx}`}>
                                  <tr style={{ background: 'var(--bg-surface)' }}>
                                    <td rowSpan={2} style={{
                                      textAlign: 'center', verticalAlign: 'middle',
                                      width: '1%', whiteSpace: 'nowrap',
                                      padding: '4px 8px', fontSize: '13px',
                                      background: badgeBg, color: badgeColor, fontWeight: 'bold',
                                    }}>
                                      {it.classe}
                                    </td>
                                    <td rowSpan={2} style={{
                                      textAlign: 'center', verticalAlign: 'middle',
                                      width: '1%', whiteSpace: 'nowrap',
                                      fontWeight: 'bold', fontSize: '12px',
                                      color: 'var(--text-muted)', padding: '4px 8px',
                                    }}>
                                      <div>{it.codigo}</div>
                                      {it.baseOrigem && it.baseOrigem !== 'SINAPI' && (
                                        <span style={{ ...corBadgeBaseLimpa(it.baseOrigem), fontSize: 8.5, padding: '0.5px 4px', borderRadius: 3, display: 'inline-block', marginTop: 2 }}>
                                          {formatarLabelBase(it.baseOrigem)}
                                        </span>
                                      )}
                                    </td>
                                    <td colSpan={5} style={{ fontSize: '12px', padding: '6px 8px 2px 8px', color: 'var(--text-primary)' }}>
                                      {it.descricao}
                                    </td>
                                  </tr>
                                  <tr style={{ background: 'var(--bg-subtle)' }}>
                                    <td style={{ fontSize: '12px', width: '1%', color: 'var(--text-muted)', whiteSpace: 'nowrap', padding: '2px 8px 6px 8px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.unidade}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', fontWeight: 'bold', color: 'var(--text-primary)', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {fmtBRL(it.precoUnitario)}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', fontWeight: 'bold', color: 'var(--text-brand)', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {fmtBRL(it.valorTotal)}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.percentual.toFixed(1)}%
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', color: 'var(--text-muted)', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.percentualAcumulado.toFixed(1)}%
                                    </td>
                                  </tr>
                                </Fragment>
                              );
                            })}
                          </tbody>
                        </table>

                        {/* Tabela dedicada de 1 linha por item para PDF/Impressão (100% largura, zero sobreposição) */}
                        <table className="abc-table dash-abc-print-only">
                          <colgroup>
                            <col style={{ width: '4.5%' }} />
                            <col style={{ width: '4.5%' }} />
                            <col style={{ width: '8%' }} />
                            <col style={{ width: '38%' }} />
                            <col style={{ width: '5%' }} />
                            <col style={{ width: '12%' }} />
                            <col style={{ width: '13%' }} />
                            <col style={{ width: '7%' }} />
                            <col style={{ width: '8%' }} />
                          </colgroup>
                          <thead>
                            <tr>
                              <th style={{ textAlign: 'center' }}>Pos.</th>
                              <th style={{ textAlign: 'center' }}>Cl.</th>
                              <th>Código</th>
                              <th>Descrição do Material</th>
                              <th style={{ textAlign: 'center' }}>Un</th>
                              <th className="right">Preço Unit.</th>
                              <th className="right">Valor Total</th>
                              <th className="right">%</th>
                              <th className="right">% Acum.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(printAbcModo === 'top30' ? curva.itens.slice(0, 30) : curva.itens).map((it: CurvaAbcItem, idx: number) => (
                              <tr key={`print-${it.baseOrigem ?? 'SINAPI'}-${it.codigo}-${idx}`}>
                                <td style={{ textAlign: 'center', color: '#64748b' }}>{String(idx + 1).padStart(2, '0')}</td>
                                <td style={{ textAlign: 'center' }}>
                                  <span className={`abc-badge abc-badge-${it.classe}`}>{it.classe}</span>
                                </td>
                                <td style={{ color: '#475569' }}>{it.codigo}</td>
                                <td style={{ color: '#0f172a', wordBreak: 'break-word' }}>{it.descricao}</td>
                                <td style={{ textAlign: 'center', color: '#475569' }}>{it.unidade}</td>
                                <td style={{ textAlign: 'right' }}>{fmtBRL(it.precoUnitario)}</td>
                                <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtBRL(it.valorTotal)}</td>
                                <td style={{ textAlign: 'right' }}>{it.percentual.toFixed(1)}%</td>
                                <td style={{ textAlign: 'right', color: '#475569' }}>{it.percentualAcumulado.toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div style={{
                        padding: '8px 12px', borderTop: '1px solid var(--border-subtle)',
                        fontSize: 11, color: 'var(--text-muted)', background: 'var(--bg-subtle)',
                      }}>
                        <span className="no-print">
                          {curva.itens.length} insumo{curva.itens.length !== 1 ? 's' : ''} ·{' '}
                        </span>
                        <span className="dash-print-footer" style={{ display: 'none', marginTop: 0 }}>
                          {printAbcModo === 'top30' && curva.itens.length > 30
                            ? `Exibindo Top 30 de ${curva.itens.length} materiais · `
                            : `${curva.itens.length} insumo${curva.itens.length !== 1 ? 's' : ''} · `}
                        </span>
                        Total: {fmtBRL(curva.resumo.totalValor)}
                      </div>
                    </>
                  )}
                </div>
              </div>

            </div>

            {/* ── Composições Abertas (idêntico ao Relatorios.tsx) ── */}
            <div className={`dash-ca-wrap${printIncluirComposicoes ? '' : ' dash-hide-ca-on-print'}`} style={{ paddingBottom: 24 }}>
              <div className="dash-section-title">Composições Abertas</div>
              <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 12, overflow: 'hidden' }}>

                {/* Loading state — barra de progresso */}
                {status === 'loading' && (
                  <div style={{ padding: '20px 24px' }}>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 12, color: 'var(--text-primary)' }}>
                      Carregando composições SINAPI...
                    </div>
                    <div className="dash-progress-bar">
                      <div className="dash-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                      {progresso.atual} / {progresso.total} itens
                    </div>
                    <div style={{
                      fontSize: 11, color: '#94a3b8',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {progresso.descricao || '—'}
                    </div>
                  </div>
                )}

                {/* Tabela accordion — idêntica ao Relatorios.tsx */}
                {status === 'done' && (
                  capitulos.length === 0 ? (
                    <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <div style={{ padding: '16px 16px 0' }}>
                      {/* Botões de controle */}
                      <div className="rpt-ca-btn-controles">
                        <button className="rpt-ca-btn" onClick={expandirTudo}>⊞ Expandir tudo</button>
                        <button className="rpt-ca-btn" onClick={recolherTudo}>⊟ Recolher tudo</button>
                      </div>

                      <table className="rpt-ca-table">
                        <colgroup>
                          <col style={{ width: 28  }} />
                          <col style={{ width: 86  }} />
                          <col />
                          <col style={{ width: 44  }} />
                          <col style={{ width: 80  }} />
                          <col style={{ width: 100 }} />
                          <col style={{ width: 104 }} />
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
                              <Fragment key={`cap-${cap.numero}`}>
                                {/* Linha de capítulo (nível 1) */}
                                <tr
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

                                {/* Linhas de item (nível 2) */}
                                {cap.itens.map(item => {
                                  const itemAberto = itensAbertos.has(item.itemId);
                                  return (
                                    <Fragment key={`item-${item.itemId}`}>
                                      <tr
                                        className="rpt-ca-row-item"
                                        style={{ display: capAberto ? 'table-row' : 'none' }}
                                        onClick={() => toggleItem(item.itemId)}
                                      >
                                        <td style={{ paddingLeft: 18 }}>
                                          <span className="rpt-ca-icon">{itemAberto ? '▼' : '▶'}</span>
                                        </td>
                                        <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10.5, color: '#64748b' }}>
                                          <div>{item.codigo || '—'}</div>
                                          {item.baseOrigem && (
                                            <span style={{ ...corBadgeBaseLimpa(item.baseOrigem), fontSize: 7.5, padding: '0.5px 4px', borderRadius: 3, display: 'inline-block', marginTop: 1 }}>
                                              {formatarLabelBase(item.baseOrigem)}
                                            </span>
                                          )}
                                        </td>
                                        <td style={{ color: 'var(--text-primary)', fontWeight: 600, lineHeight: 1.3 }}>
                                          {item.descricao}
                                        </td>
                                        <td style={{ color: 'var(--text-muted)' }}>{item.unidade || '—'}</td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                          {item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                                        </td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                          {fmtBRL(item.precoUnitario)}
                                        </td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: 'var(--text-brand-strong)' }}>
                                          {fmtBRL(item.totalOrcamento)}
                                        </td>
                                      </tr>

                                      {/* Nodos hierárquicos (nível 3+) */}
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
                                    </Fragment>
                                  );
                                })}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {/* Idle — aguardando dados */}
                {status === 'idle' && !loadingStats && (
                  <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                    Aguardando dados...
                  </div>
                )}

              </div>
            </div>

            {orc && (
              <div className="dash-print-footer rpt-doc-line">
                {formatarRodapeClean(empresaPerfil, { numeroOrcamento: orc.numeroOrcamento }, hojeIso)}
              </div>
            )}

          </>
        )}
      </div>
    </div>
  );
}
