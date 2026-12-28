// src/components/relatorios/ResumoPorCapituloView.tsx
import { useState, useEffect } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import RelatorioObservacoes from './RelatorioObservacoes';
import { formatarReferenciasBases } from '../../lib/baseOrigem';
import {
  fmtBRL,
  fmtDataCache,
  formatarRodapeClean,
  pluralizar,
  subtotalCapitulo,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelResumoCapitulo } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export default function ResumoPorCapituloView({ orc, versaoSinapi, versaoGoinfra, empresa, onVoltar, onExportarExcel: _onExportarExcel, excelLoading, onRecalcular, onNotificar }: ResumoPorCapituloProps) {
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

  const refs = formatarReferenciasBases({ orc, versaoSinapi, versaoGoinfra });
  const sinapiStr = refs.texto;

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
          onClick={() => {
            try {
              gerarExcelResumoCapitulo(orc, sinapiStr, empresa);
              onNotificar?.('Excel "Resumo por Capítulo" gerado com sucesso!', 'ok');
            } catch {
              onNotificar?.('Erro ao gerar o Excel. Tente novamente.', 'erro');
            }
          }}
          disabled={excelLoading}
          style={{ padding: '4px 10px', opacity: excelLoading ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={async () => {
            const res = await exportarPdfPagina({
              nomeArquivo: montarNomePdfOrcamento(orc, PDF_SUFIXOS.resumoPorCapitulo),
              formato: 'A4',
              orientacao: 'portrait',
            });
            if (res.ok && res.filePath) {
              onNotificar?.('PDF salvo com sucesso!', 'ok');
            } else if (!res.ok && !res.canceled && res.error) {
              onNotificar?.(res.error, 'erro');
            }
          }}
          style={{ padding: '4px 12px' }}
          title="Salvar PDF ou imprimir em formato A4 retrato"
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
        <div className="rpt-wrap relatorio-papel-a4">

          {/* Cabeçalho clean / white-label */}
          <RelatorioCabecalhoClean
            empresa={empresa}
            tituloObra={orc.nome}
            tipoRelatorio="Resumo por Capítulo"
            dataEmissaoIso={hoje}
            clienteNome={orc.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            referenciaLabel={refs.label}
            numeroOrcamento={orc.numeroOrcamento}
          />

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
                    <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155', fontWeight: 600 }}>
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
                  {pluralizar(arvore.length, 'capítulo', 'capítulos')}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · {refs.usaGoinfra ? refs.texto : `SINAPI ${sinapiStr}`}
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
                <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações */}
          <div className="rpt-assinatura-bar">
            <RelatorioObservacoes orc={orc} sinapiStr={sinapiStr} />
          </div>

          {/* Assinaturas */}
          <RelatorioAssinaturas
            empresa={empresa}
            cliente={orc.cliente}
            dataEmissaoIso={hoje}
          />

          {/* Linha final neutra */}
          <div className="rpt-doc-line">
            {formatarRodapeClean(empresa, orc, hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}
