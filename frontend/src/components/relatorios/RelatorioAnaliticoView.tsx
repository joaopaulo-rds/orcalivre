// src/components/relatorios/RelatorioAnaliticoView.tsx
import { useState } from 'react';
import { Fragment } from 'react';
import OrcaLivreLogo from '../OrcaLivreLogo';
import {
  getNomeResponsavel,
  fmtBRL,
  fmtData,
  fmtDataLonga,
  getItensNivel3,
  subtotalCapitulo,
  badgeFonte,
  corBadgeFonte,
  type RelatorioProps,
} from './relatorioUtils';
import { RELATORIO_CSS } from './relatorioStyles';

export default function RelatorioAnaliticoView({ orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading }: RelatorioProps) {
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
              <OrcaLivreLogo size={38} />
              <div>
                <div className="rpt-logo-text">OrçaLivre · Sistema de Orçamento de Obras</div>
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
                    <Fragment key={`cap-${cap.id}`}>
                      {/* Linha do capítulo */}
                      <tr className="rpt-row-cap">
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
                    </Fragment>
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
            Documento gerado pelo sistema OrçaLivre v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}
