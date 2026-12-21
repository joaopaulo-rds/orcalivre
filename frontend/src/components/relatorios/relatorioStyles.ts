// src/components/relatorios/relatorioStyles.ts
// ─── CSS da página ──────────────────────────────────────────

export const PAGE_CSS = `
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
    border-color: var(--brand-400);
    box-shadow: 0 0 0 3px rgba(5,136,166,.1);
  }
  .rel-numero {
    font-family: 'DM Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    color: var(--brand-700);
    background: var(--brand-50);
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
    border-color: var(--brand-300);
    color: var(--brand-700);
  }
  .rel-btn-acao.outros:hover {
    background: var(--brand-50);
    border-color: var(--brand-400);
    color: var(--brand-800);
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
    padding: 18px 24px;
    background: linear-gradient(135deg, #025a6e 0%, #0588A6 100%);
    color: white;
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }
  .modal-header-info { flex: 1; }
  .modal-header-titulo {
    font-size: 16px;
    font-weight: 700;
    color: white;
    margin-bottom: 4px;
  }
  .modal-header-nome {
    font-size: 13px;
    color: rgba(255,255,255,0.85);
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .modal-header .rel-numero {
    background: rgba(255,255,255,0.18);
    color: white;
  }
  .modal-close {
    background: none;
    border: none;
    font-size: 18px;
    color: rgba(255,255,255,0.8);
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 6px;
    line-height: 1;
    flex-shrink: 0;
    transition: color .12s, background .12s;
  }
  .modal-close:hover { color: white; background: rgba(255,255,255,0.15); }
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
    border: 1px solid var(--brand-300);
    background: var(--brand-50);
    color: var(--brand-700);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background .12s;
  }
  .modal-btn-gerar:hover { background: var(--brand-100); }
`;

// CSS específico do relatório (isolado)
export const RELATORIO_CSS = `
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
    border-bottom: 1px solid #a3dce8;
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
    border-bottom: 1px solid #a3dce8;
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
      color: #a3dce8 !important;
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
