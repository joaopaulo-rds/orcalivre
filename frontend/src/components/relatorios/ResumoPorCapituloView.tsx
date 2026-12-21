// src/components/relatorios/ResumoPorCapituloView.tsx
import { useState, useEffect } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import OrcaLivreLogo from '../OrcaLivreLogo';
import {
  getNomeResponsavel,
  fmtBRL,
  fmtData,
  fmtDataLonga,
  fmtDataCache,
  getItensNivel3,
  subtotalCapitulo,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelResumoCapitulo } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';

export default function ResumoPorCapituloView({ orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading, onRecalcular }: ResumoPorCapituloProps) {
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
              <OrcaLivreLogo size={38} />
              <div>
                <div className="rpt-logo-text">OrçaLivre · Sistema de Orçamento de Obras</div>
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
            Documento gerado pelo sistema OrçaLivre v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}
