// src/components/relatorios/CurvaAbcView.tsx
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
  type CurvaAbcProps,
} from './relatorioUtils';
import { gerarExcelCurvaAbc } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';

export default function CurvaAbcView({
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
              <OrcaLivreLogo size={38} />
              <div>
                <div className="rpt-logo-text">OrçaLivre · Sistema de Orçamento de Obras</div>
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
            Documento gerado pelo sistema OrçaLivre v1.0 · {fmtDataLonga(hoje)}
          </div>

        </div>
      </div>
    </div>
  );
}
