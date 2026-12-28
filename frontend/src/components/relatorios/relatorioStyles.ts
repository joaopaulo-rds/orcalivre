// src/components/relatorios/relatorioStyles.ts
// ─── CSS da página (UI do app — paleta azul-petróleo) ───────

export const PAGE_CSS = `
  .rel-search-input {
    width: 100%;
    max-width: 480px;
    padding: 9px 14px;
    border: 1px solid var(--input-border);
    border-radius: 8px;
    font-size: 13px;
    color: var(--input-text);
    background: var(--input-bg);
    outline: none;
    font-family: 'DM Sans', sans-serif;
    transition: border-color .15s, box-shadow .15s;
  }
  .rel-search-input:focus {
    border-color: var(--brand-400);
    box-shadow: 0 0 0 3px rgba(5,136,166,.15);
  }
  .rel-numero {
    font-family: 'DM Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-brand);
    background: var(--bg-brand-soft);
    padding: 2px 7px;
    border-radius: 5px;
    white-space: nowrap;
    letter-spacing: .02em;
  }
  .rel-acoes-faixa {
    background: var(--bg-subtle);
    border-bottom: 1px solid var(--border-color);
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
    border: 1px solid var(--border-color);
    border-radius: 6px;
    background: var(--bg-surface);
    font-size: 12px;
    color: var(--text-secondary);
    font-family: 'DM Sans', sans-serif;
    cursor: pointer;
    transition: background .12s, border-color .12s, color .12s;
    white-space: nowrap;
  }
  .rel-btn-acao:hover {
    background: var(--bg-hover);
    border-color: var(--border-strong);
    color: var(--text-primary);
  }
  .rel-btn-acao.outros {
    border-color: var(--info-border);
    color: var(--text-brand);
  }
  .rel-btn-acao.outros:hover {
    background: var(--bg-brand-soft);
    border-color: var(--brand-400);
    color: var(--text-brand-strong);
  }

  /* ── Aviso sutil de perfil incompleto (somente tela) ── */
  .rel-perfil-banner {
    background: var(--info-bg);
    border-bottom: 1px solid var(--info-border);
    padding: 9px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12.5px;
    color: var(--info-text);
    flex-shrink: 0;
  }
  .rel-perfil-banner-link {
    background: #0588A6;
    color: white;
    border: none;
    border-radius: 6px;
    padding: 5px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    font-family: 'DM Sans', sans-serif;
    transition: background .15s;
  }
  .rel-perfil-banner-link:hover { background: #025a6e; }

  /* ── Modal Outros Relatórios ── */
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: var(--overlay-bg);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .modal-box {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 14px;
    width: 520px;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 64px);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    box-shadow: var(--shadow-modal);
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
    border: 1px solid var(--border-color);
    background: var(--bg-surface);
    border-radius: 10px;
    padding: 14px 16px;
    display: flex;
    align-items: center;
    gap: 14px;
    transition: background .1s, border-color .1s;
  }
  .modal-card:hover { background: var(--bg-subtle); border-color: var(--border-strong); }
  .modal-card-icon { font-size: 22px; flex-shrink: 0; }
  .modal-card-info { flex: 1; }
  .modal-card-nome {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    margin-bottom: 2px;
  }
  .modal-card-desc { font-size: 12px; color: var(--text-muted); }
  .modal-btn-gerar {
    padding: 6px 14px;
    border-radius: 6px;
    border: 1px solid var(--info-border);
    background: var(--bg-brand-soft);
    color: var(--text-brand);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background .12s;
  }
  .modal-btn-gerar:hover { background: var(--bg-brand-soft-hover); }
`;

// ─── CSS específico dos relatórios (100% CLEAN / WHITE-LABEL) ─
export const RELATORIO_CSS = `
  .rpt-wrap {
    max-width: 960px;
    margin: 0 auto;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    box-shadow: 0 2px 18px rgba(15,23,42,.06);
    overflow: hidden;
    font-family: 'DM Sans', sans-serif;
  }

  /* ── Cabeçalho clean / white-label ── */
  .rpt-header-clean {
    background: #ffffff;
    padding: 28px 32px 22px;
    color: #0f172a;
    border-bottom: 1px solid #e2e8f0;
  }
  .rpt-emissor-row {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .rpt-clean-logo {
    max-height: 54px;
    max-width: 180px;
    width: auto;
    height: auto;
    object-fit: contain;
    flex-shrink: 0;
  }
  .rpt-emissor-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .rpt-emissor-nome {
    font-size: 17px;
    font-weight: 700;
    color: #0f172a;
    letter-spacing: -0.02em;
    line-height: 1.25;
  }
  .rpt-emissor-meta {
    font-size: 11px;
    color: #475569;
    line-height: 1.4;
  }
  .rpt-emissor-endereco {
    font-size: 10.5px;
    color: #64748b;
    line-height: 1.35;
  }
  .rpt-header-divider {
    height: 1px;
    background: #e2e8f0;
    margin: 16px 0;
  }
  .rpt-title {
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #0f172a;
    margin-bottom: 3px;
  }
  .rpt-subtitle {
    font-size: 12px;
    color: #64748b;
    margin-bottom: 16px;
  }
  .rpt-meta-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
  }
  .rpt-meta-card {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 8px 11px;
  }
  .rpt-meta-label {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #64748b;
    margin-bottom: 3px;
  }
  .rpt-meta-value {
    font-size: 12px;
    font-weight: 700;
    color: #0f172a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rpt-meta-mono {
    font-family: 'DM Mono', monospace;
    letter-spacing: .02em;
  }

  /* ── Resumo executivo ── */
  .rpt-resumo {
    display: grid;
    gap: 0;
    border-bottom: 1px solid #e2e8f0;
    background: #ffffff;
  }
  .rpt-resumo-card {
    padding: 16px 20px;
    border-right: 1px solid #e2e8f0;
    background: #ffffff;
  }
  .rpt-resumo-card:last-child { border-right: none; }
  .rpt-resumo-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #64748b;
    margin-bottom: 5px;
  }
  .rpt-resumo-value {
    font-size: 17px;
    font-weight: 700;
    color: #0f172a;
    font-family: 'DM Mono', monospace;
    letter-spacing: -0.02em;
  }
  .rpt-resumo-value.destaque {
    font-size: 19px;
    color: #0f172a;
  }
  .rpt-resumo-sub {
    font-size: 11px;
    color: #64748b;
    margin-top: 3px;
  }
  .rpt-resumo-sub.custo-m2 {
    font-size: 12px;
    color: #334155;
    font-weight: 600;
  }

  /* ── Tabela principal ── */
  .rpt-table-wrap {
    padding: 22px 28px;
  }
  .rpt-section-title {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .08em;
    color: #475569;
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
  .rpt-table col.col-codigo  { width: 88px; }
  .rpt-table col.col-base    { width: 64px; }
  .rpt-table col.col-desc    { /* auto */ }
  .rpt-table col.col-un      { width: 44px; }
  .rpt-table col.col-qtd     { width: 72px; }
  .rpt-table col.col-preco   { width: 108px; }
  .rpt-table col.col-total   { width: 114px; }
  .rpt-table thead tr {
    background: #f1f5f9;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }
  .rpt-table thead th {
    padding: 9px 11px;
    text-align: left;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .06em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    color: #0f172a;
  }
  .rpt-table thead th.right { text-align: right; }
  .rpt-table td { overflow: hidden; }

  /* Linha de capítulo */
  .rpt-row-cap {
    background: #f1f5f9;
    border-top: 1.5px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
  }
  .rpt-row-cap td {
    padding: 9px 11px;
    font-weight: 700;
    font-size: 12px;
    color: #0f172a;
  }
  .rpt-cap-nome { display: flex; align-items: center; gap: 8px; }
  .rpt-cap-badge {
    width: 6px; height: 6px; border-radius: 50%;
    background: #475569; flex-shrink: 0;
  }

  /* Linha de item */
  .rpt-row-item {
    border-bottom: 1px solid #f1f5f9;
  }
  .rpt-row-item:hover { background: #f8fafc; }
  .rpt-row-item td { padding: 8px 11px; color: #334155; vertical-align: top; }

  /* Linha subtotal do capítulo */
  .rpt-row-subtotal td {
    padding: 7px 11px;
    background: #f8fafc;
    border-top: 1px solid #e2e8f0;
    border-bottom: 1.5px solid #cbd5e1;
    font-size: 11px;
    font-weight: 600;
    color: #334155;
    text-align: right;
  }
  .rpt-row-subtotal td.left-label { text-align: left; color: #64748b; }

  /* Linha vazio */
  .rpt-row-vazio td {
    padding: 9px 11px;
    color: #94a3b8;
    font-style: italic;
    font-size: 12px;
    background: #fafafa;
    border-bottom: 1px solid #f1f5f9;
  }

  /* Badge de fonte */
  .rpt-badge {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 4px;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: .03em;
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

  /* ── Caixa de total geral (clean, econômica para impressão) ── */
  .rpt-total-box {
    background: #f8fafc;
    border: 1px solid #94a3b8;
    border-left: 4px solid #334155;
    border-radius: 8px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    color: #0f172a;
  }
  .rpt-total-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #475569;
    margin-bottom: 3px;
  }
  .rpt-total-sub {
    font-size: 11px;
    color: #64748b;
    line-height: 1.45;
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
    font-weight: 800;
    letter-spacing: -0.02em;
    font-family: 'DM Mono', monospace;
    color: #0f172a;
    white-space: nowrap;
    text-align: center;
  }
  .rpt-total-rodape {
    border-top: 1px solid #cbd5e1;
    padding-top: 8px;
    text-align: center;
  }
  .rpt-total-m2 {
    font-size: 12px;
    font-weight: 600;
    color: #334155;
    font-family: 'DM Mono', monospace;
  }

  /* ── Composição do BDI ── */
  .rpt-bdi-wrap { padding: 0 28px 24px; }
  .rpt-bdi-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
  }
  .rpt-bdi-titulo {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #1e293b;
    border-left: 3px solid #475569;
    padding-left: 8px;
    margin-bottom: 12px;
  }
  .rpt-bdi-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .rpt-bdi-table th {
    padding: 7px 12px;
    text-align: left;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .06em;
    text-transform: uppercase;
    background: #f8fafc;
    border-bottom: 1.5px solid #cbd5e1;
    color: #475569;
  }
  .rpt-bdi-table th.right { text-align: right; }
  .rpt-bdi-table td {
    padding: 8px 12px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
  }
  .rpt-bdi-table td.right { text-align: right; font-family: 'DM Mono', monospace; }
  .rpt-bdi-table tr.bdi-total td {
    background: #f1f5f9;
    font-weight: 700;
    color: #0f172a;
    border-top: 1.5px solid #64748b;
    border-bottom: none;
  }

  /* ── Observações ── */
  .rpt-assinatura-bar {
    margin: 0 28px 16px;
  }
  .rpt-footer-box {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 14px 18px;
    background: #f8fafc;
  }
  .rpt-footer-box.obs { flex: 1; }
  .rpt-footer-title {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #475569;
    margin-bottom: 10px;
  }
  .rpt-obs-lista {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .rpt-obs-lista li {
    font-size: 11px;
    color: #475569;
    padding-left: 13px;
    position: relative;
    line-height: 1.4;
  }
  .rpt-obs-lista li::before {
    content: '•';
    position: absolute;
    left: 0;
    color: #64748b;
  }
  .rpt-validade {
    margin-top: 10px;
    padding: 7px 11px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #1e293b;
  }

  /* ── Bloco de 2 assinaturas (Opção A) ── */
  .rpt-assinaturas-wrap {
    margin: 22px 28px 16px;
    padding-top: 12px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rpt-assinaturas-local-data {
    text-align: center;
    font-size: 11.5px;
    color: #475569;
    margin-bottom: 36px;
  }
  .rpt-assinaturas-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 36px;
    align-items: start;
  }
  .rpt-assinatura-col {
    text-align: center;
  }
  .rpt-assinatura-linha {
    border-bottom: 1px solid #334155;
    width: 88%;
    margin: 0 auto 8px;
    height: 18px;
  }
  .rpt-assinatura-cargo {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: #64748b;
    margin-bottom: 3px;
  }
  .rpt-assinatura-nome {
    font-size: 12px;
    font-weight: 700;
    color: #0f172a;
    line-height: 1.3;
  }
  .rpt-assinatura-detalhe {
    font-size: 10.5px;
    color: #475569;
    line-height: 1.35;
    margin-top: 1px;
  }
  .rpt-assinatura-contato {
    font-size: 10px;
    color: #64748b;
    line-height: 1.35;
    margin-top: 2px;
  }

  .rpt-doc-line {
    text-align: center;
    font-size: 10px;
    color: #64748b;
    padding: 14px 28px 22px;
    border-top: 1px solid #e2e8f0;
    margin: 0 28px;
  }

  /* ── Container de rolagem (fora da impressão — UI do app) ── */
  .rpt-scroll-container {
    background: var(--bg-app);
  }

  /* ── Badge de cache ── */
  .rpt-cache-badge {
    background: var(--green-bg);
    border-bottom: 1px solid var(--green-border);
    padding: 5px 24px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--green-text);
    font-family: 'DM Sans', sans-serif;
    flex-shrink: 0;
  }
  .rpt-cache-recalcular {
    background: none;
    border: 1px solid var(--green-border);
    border-radius: 5px;
    color: var(--green-text);
    font-size: 11px;
    padding: 2px 8px;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    transition: background .12s;
  }
  .rpt-cache-recalcular:hover { background: var(--green-bg); }

  /* ── Barra de ações (fora da impressão — UI do app) ── */
  .rpt-action-bar {
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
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
    color: var(--text-primary);
  }
  .rpt-action-numero {
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-brand);
    background: var(--bg-brand-soft);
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
    padding: 12px 14px;
  }
  .rpt-abc-card-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .08em;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .rpt-abc-card-value {
    font-size: 15px;
    font-weight: 700;
    font-family: 'DM Mono', monospace;
    margin-bottom: 2px;
  }
  .rpt-abc-card-sub {
    font-size: 11.5px;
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
    letter-spacing: .1em;
    text-transform: uppercase;
    color: #64748b;
    text-align: center;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
  }

  /* ── Tabela Resumo por Capítulo / Curva ABC / M×MO ── */
  .rpt-resumo-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
  }
  .rpt-resumo-table thead tr {
    background: #f1f5f9;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }
  .rpt-resumo-table thead th {
    padding: 9px 12px;
    text-align: left;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .06em;
    text-transform: uppercase;
    white-space: nowrap;
    color: #0f172a;
  }
  .rpt-resumo-table thead th.right { text-align: right; }
  .rpt-resumo-table tbody td {
    padding: 10px 12px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
    vertical-align: middle;
  }
  .rpt-resumo-table tbody tr:hover td { background: #f8fafc; }
  .rpt-resumo-table tbody tr.cap-total td {
    padding: 10px 12px;
    background: #f1f5f9;
    color: #0f172a;
    font-weight: 700;
    border-top: 2px solid #334155;
    border-bottom: 1px solid #cbd5e1;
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
    background: #475569;
    border-radius: 4px;
  }

  /* ── Composições Abertas (accordion) ── */
  .rpt-ca-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    table-layout: fixed;
  }
  .rpt-ca-table thead tr {
    background: #f1f5f9;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }
  .rpt-ca-table thead th {
    padding: 9px 11px;
    text-align: left;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .06em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    color: #0f172a;
  }
  .rpt-ca-table thead th.right { text-align: right; }

  /* Linha de capítulo (nível 1) */
  .rpt-ca-row-cap {
    background: #f1f5f9;
    border-left: 3px solid #475569;
    cursor: pointer;
    transition: background .1s;
  }
  .rpt-ca-row-cap:hover { background: #e2e8f0; }
  .rpt-ca-row-cap td {
    padding: 8px 11px;
    font-weight: 700;
    font-size: 12px;
    color: #0f172a;
    border-top: 1.5px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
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
    padding: 8px 11px;
    font-size: 12px;
    color: #334155;
    border-bottom: 1px solid #e2e8f0;
    overflow: hidden;
  }

  /* Linha de insumo (nível 3) */
  .rpt-ca-row-ins td {
    padding: 6px 11px 6px 28px;
    font-size: 11px;
    color: #475569;
    border-bottom: 1px solid #f1f5f9;
    background: #ffffff;
    overflow: hidden;
  }
  .rpt-ca-row-ins:hover td { background: #f8fafc; }

  /* Linha de subcomposição (nível 3+, expansível) */
  .rpt-ca-row-subcomp td {
    padding: 6px 11px;
    font-size: 11px;
    color: #1e293b;
    border-bottom: 1px solid #e2e8f0;
    background: #f8fafc;
    overflow: hidden;
  }
  .rpt-ca-row-subcomp:hover td { background: #f1f5f9; }

  /* Linha sem analítico */
  .rpt-ca-row-semanalit td {
    padding: 6px 11px 6px 28px;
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
    color: #475569;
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

  /* ── Impressão Clean (zero borda preta, margens mínimas) ── */
  @media print {
    .no-print { display: none !important; }
    nav.sidebar { display: none !important; }
    .topbar { display: none !important; }

    *, *::before, *::after {
      box-shadow: none !important;
      text-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, html.dark, body, html.dark body {
      height: auto !important;
      overflow: visible !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #0f172a !important;
    }
    .app {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
    }
    .main {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
      padding: 0 !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
    }
    .rpt-print-root,
    .rpt-scroll-container {
      display: block !important;
      height: auto !important;
      overflow: visible !important;
      padding: 0 !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
    }

    .rpt-wrap {
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
    }

    .rpt-header-clean {
      background: #ffffff !important;
      padding: 6px 8px 10px !important;
      border-bottom: 1px solid #cbd5e1 !important;
    }
    .rpt-clean-logo {
      max-height: 44px !important;
      max-width: 160px !important;
    }
    .rpt-title { font-size: 16px !important; color: #0f172a !important; }
    .rpt-subtitle { margin-bottom: 8px !important; }
    .rpt-meta-grid {
      display: grid !important;
      grid-template-columns: repeat(5, 1fr) !important;
      gap: 6px !important;
    }
    .rpt-meta-card {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 4px !important;
      padding: 5px 7px !important;
    }
    .rpt-meta-label { font-size: 7pt !important; color: #64748b !important; }
    .rpt-meta-value {
      font-size: 8.5pt !important;
      color: #0f172a !important;
      white-space: normal !important;
      overflow: visible !important;
      text-overflow: clip !important;
    }

    .rpt-resumo-card { padding: 8px 10px !important; }
    .rpt-resumo-value { font-size: 13px !important; }
    .rpt-resumo-value.destaque { font-size: 15px !important; }

    .rpt-table-wrap { padding: 8px 8px !important; }
    .rpt-table { font-size: 9.5px !important; }
    .rpt-table thead tr,
    .rpt-resumo-table thead tr,
    .rpt-ca-table thead tr {
      background: #f1f5f9 !important;
      border-top: 1px solid #94a3b8 !important;
      border-bottom: 1.5px solid #64748b !important;
    }
    .rpt-table thead th,
    .rpt-resumo-table thead th,
    .rpt-ca-table thead th {
      padding: 5px 6px !important;
      font-size: 7.5px !important;
      color: #0f172a !important;
    }
    .rpt-row-item td { padding: 4px 6px !important; }
    .rpt-row-cap td { padding: 5px 6px !important; }
    .rpt-resumo-table { font-size: 9.5px !important; }
    .rpt-resumo-table tbody td { padding: 5px 7px !important; }
    .rpt-resumo-table tbody tr.cap-total td {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border-top: 1.5px solid #334155 !important;
    }
    .rpt-bar-fill { background: #475569 !important; }

    thead { display: table-header-group !important; }

    .rpt-rodape-grid { margin: 0 8px 10px !important; gap: 8px !important; }
    .rpt-assinatura-bar { margin: 0 8px 10px !important; }
    .rpt-assinaturas-wrap { margin: 14px 8px 10px !important; }
    .rpt-assinaturas-local-data { margin-bottom: 24px !important; }
    .rpt-doc-line { margin: 0 8px !important; padding: 8px 8px 10px !important; }
    .rpt-bdi-card { padding: 10px !important; }
    .rpt-bdi-table { font-size: 9.5px !important; }
    .rpt-total-value { font-size: 18px !important; }

    .rpt-row-cap,
    .rpt-rodape-grid,
    .rpt-rodape-col-esq,
    .rpt-footer-box.obs,
    .rpt-assinatura-bar,
    .rpt-assinaturas-wrap {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .rpt-abc-cards { gap: 6px !important; margin-bottom: 8px !important; }
    .rpt-abc-card {
      padding: 6px 8px !important;
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-left: 3px solid #475569 !important;
      border-radius: 5px !important;
    }
    .rpt-abc-card-label { color: #475569 !important; font-size: 7pt !important; }
    .rpt-abc-card-value { font-size: 11px !important; color: #0f172a !important; }
    .rpt-abc-card-sub { color: #334155 !important; font-size: 8pt !important; }
    .rpt-abc-badge {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border: 1px solid #64748b !important;
      width: 18px !important;
      height: 18px !important;
      font-size: 7.5pt !important;
    }
    .rpt-abc-sep td { padding: 3px 6px !important; font-size: 7pt !important; }
    .rpt-abc-table {
      width: 100% !important;
      table-layout: fixed !important;
      font-size: 7.8pt !important;
    }
    .rpt-abc-table thead th {
      padding: 4px 4px !important;
      font-size: 6.8pt !important;
    }
    .rpt-abc-table tbody td {
      padding: 2.5px 4px !important;
      line-height: 1.25 !important;
      word-break: break-word !important;
    }

    /* Composições Abertas — expandir tudo ao imprimir */
    .rpt-ca-row-item,
    .rpt-ca-row-ins,
    .rpt-ca-row-subcomp,
    .rpt-ca-row-semanalit { display: table-row !important; }
    .rpt-ca-icon,
    .rpt-ca-btn-controles { display: none !important; }
    .rpt-ca-row-cap td { padding: 4px 6px !important; font-size: 8.5px !important; }
    .rpt-ca-row-item td { padding: 3px 6px !important; font-size: 8.5px !important; }
    .rpt-ca-row-ins td { padding: 2.5px 6px 2.5px 14px !important; font-size: 7.5px !important; }
    .rpt-ca-row-semanalit td { padding: 2.5px 6px 2.5px 14px !important; font-size: 7.5px !important; }
  }
`;
