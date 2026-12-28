// src/components/relatorios/MaterialVsMaoDeObraView.tsx
import { useState, useEffect, useRef } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import { dashboardApi } from '../../lib/api';
import { formatarReferenciasBases } from '../../lib/baseOrigem';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import {
  fmtBRL,
  fmtDataCache,
  formatarRodapeClean,
  pluralizar,
  type CapituloDistribuicao,
  type DadosMmoCache,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelMaterialMaoObra } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export default function MaterialVsMaoDeObraView({
  orc, versaoSinapi, versaoGoinfra, empresa, onVoltar, onExportarExcel: _onExportarExcel, excelLoading, onNotificar,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<DadosMmoCache>('material-mao-obra-v9', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [dados, setDados] = useState<DadosMmoCache | null>(null);
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const refs = formatarReferenciasBases({ orc, versaoSinapi, versaoGoinfra });
  const sinapiStr = refs.texto;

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
    setStatus('loading');
    try {
      const dash = await dashboardApi.stats(orc.id);
      if (cancelRef.current) { setStatus('idle'); return; }

      const capitulos: CapituloDistribuicao[] = dash.materialVsMaoDeObra.map((c, idx) => {
        const totalMaterial = Number(c.totalMaterial ?? 0);
        const totalMaoObra = Number(c.totalMaoDeObra ?? 0);
        const totalEquipamento = Number(c.totalEquipamento ?? 0);
        const totalNaoClassificado = Number(c.totalNaoClassificado ?? 0);
        const total = Number(c.total ?? (totalMaterial + totalMaoObra + totalEquipamento + totalNaoClassificado));
        return {
          numero: c.numero ?? String(idx + 1),
          nome: c.nome,
          totalMaterial,
          totalMaoObra,
          totalEquipamento,
          totalNaoClassificado,
          total,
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
    } catch {
      if (!cancelRef.current) {
        onNotificar?.('Erro ao calcular Material vs Mão de Obra.', 'erro');
        setDados({
          capitulos: [],
          totalMaterial: 0,
          totalMaoObra: 0,
          totalEquipamento: 0,
          totalNaoClassificado: 0,
          totalGeral: 0,
        });
        setStatus('done');
      }
    }
  }

  function recalcular() {
    cache.clearCache();
    setCacheInfo(null);
    cancelRef.current = false;
    runAnalisar();
  }

  // ── Tela de progresso ────────────────────────────────────────
  if (status === 'loading') {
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
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 10, color: 'var(--text-primary)' }}>
              Analisando composições (SINAPI, GOINFRA e Base Própria)...
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Calculando distribuição no servidor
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
          onClick={() => {
            if (!dados) return;
            try {
              gerarExcelMaterialMaoObra(orc, dados, sinapiStr, empresa);
              onNotificar?.('Excel "Material vs Mão de Obra" gerado com sucesso!', 'ok');
            } catch {
              onNotificar?.('Erro ao gerar o Excel. Tente novamente.', 'erro');
            }
          }}
          disabled={excelLoading || !dados}
          style={{ padding: '4px 10px', opacity: excelLoading || !dados ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={async () => {
            const res = await exportarPdfPagina({
              nomeArquivo: montarNomePdfOrcamento(orc, PDF_SUFIXOS.materialMaoObra),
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
            tipoRelatorio="Material vs Mão de Obra"
            dataEmissaoIso={hoje}
            clienteNome={orc.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            referenciaLabel={refs.label}
            numeroOrcamento={orc.numeroOrcamento}
          />

          {/* Cards de resumo — paleta neutra limpa */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: `repeat(${temNaoClass ? 4 : 3}, 1fr)` }}>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #334155' }}>
              <div className="rpt-resumo-label">Total Material</div>
              <div className="rpt-resumo-value" style={{ color: '#0f172a' }}>{fmtBRL(totalMaterial)}</div>
              <div className="rpt-resumo-sub">{percMat.toFixed(1)}% do total geral</div>
            </div>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #64748b' }}>
              <div className="rpt-resumo-label">Total Mão de Obra</div>
              <div className="rpt-resumo-value" style={{ color: '#334155' }}>{fmtBRL(totalMaoObra)}</div>
              <div className="rpt-resumo-sub">{percMdo.toFixed(1)}% do total geral</div>
            </div>
            {temNaoClass && (
              <div className="rpt-resumo-card" style={{ borderTop: '3px solid #cbd5e1' }}>
                <div className="rpt-resumo-label">Não Classificado</div>
                <div className="rpt-resumo-value" style={{ color: '#475569' }}>{fmtBRL(totalNaoClassificado)}</div>
                <div className="rpt-resumo-sub">{percNao.toFixed(1)}% do total geral</div>
              </div>
            )}
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #0f172a', background: '#f8fafc' }}>
              <div className="rpt-resumo-label" style={{ color: '#475569' }}>Total Geral Analisado</div>
              <div className="rpt-resumo-value" style={{ color: '#0f172a' }}>{fmtBRL(totalGeral)}</div>
              <div className="rpt-resumo-sub" style={{ color: '#64748b' }}>
                {pluralizar(capitulos.filter(c => c.total > 0).length, 'capítulo', 'capítulos')} com dados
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
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#0f172a', fontWeight: 600 }}>
                        {fmtBRL(cap.totalMaterial)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#64748b', fontSize: 11 }}>
                        {pM.toFixed(0)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155', fontWeight: 600 }}>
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
                        {wM > 0 && <div style={{ width: `${wM}%`, background: '#334155', transition: 'width .3s' }} title={`Material: ${fmtBRL(cap.totalMaterial)}`} />}
                        {wO > 0 && <div style={{ width: `${wO}%`, background: '#64748b', transition: 'width .3s' }} title={`Mão de Obra: ${fmtBRL(cap.totalMaoObra)}`} />}
                        {wE > 0 && <div style={{ width: `${wE}%`, background: '#94a3b8', transition: 'width .3s' }} title={`Equipamentos: ${fmtBRL(cap.totalEquipamento)}`} />}
                        {wN > 0 && <div style={{ width: `${wN}%`, background: '#cbd5e1', transition: 'width .3s' }} title={`Não Classificado: ${fmtBRL(cap.totalNaoClassificado)}`} />}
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
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#334155', flexShrink: 0 }} />
                Material
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#64748b', flexShrink: 0 }} />
                Mão de Obra
              </div>
              {temEquip && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#94a3b8', flexShrink: 0 }} />
                  Equipamentos
                </div>
              )}
              {temNaoClass && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#cbd5e1', flexShrink: 0 }} />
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
                  {pluralizar(capitulos.length, 'capítulo', 'capítulos')}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · {refs.usaGoinfra ? refs.texto : `SINAPI ${sinapiStr}`}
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
                <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: 8 }} />
              )}
            </div>
          </div>

          {/* Observações */}
          <div className="rpt-assinatura-bar">
            <div className="rpt-footer-box obs">
              <div className="rpt-footer-title">Observações</div>
              <ul className="rpt-obs-lista">
                <li>Custos estimados com base nos insumos de cada composição (SINAPI, GOINFRA e Base Própria), resolvidos recursivamente.</li>
                <li>Insumos de mão de obra são separados automaticamente conforme a base oficial ou descrição técnica.</li>
                <li>Itens manuais sem vínculo de base aparecem em Não Classificado.</li>
                <li>
                  {refs.usaGoinfra ? `Referência ${refs.texto}` : `Base SINAPI ${sinapiStr}`} ({orc.estado ?? 'BR'}), modalidade{' '}
                  {orc.desonerado ? 'Com desoneração' : 'Sem desoneração'}.
                </li>
              </ul>
            </div>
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
