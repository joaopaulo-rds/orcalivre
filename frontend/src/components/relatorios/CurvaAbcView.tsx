// src/components/relatorios/CurvaAbcView.tsx
import { useState, useEffect } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import { formatarReferenciasBases, resolverBaseOrigemItem, formatarLabelBase } from '../../lib/baseOrigem';
import {
  fmtBRL,
  fmtDataCache,
  formatarRodapeClean,
  pluralizar,
  getItensNivel3,
  corBadgeOrigemItem,
  type CurvaAbcProps,
} from './relatorioUtils';
import { gerarExcelCurvaAbc } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export default function CurvaAbcView({
  orc, versaoSinapi, versaoGoinfra, empresa, onVoltar, onExportarExcel: _onExportarExcel, excelLoading, onRecalcular, onNotificar,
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

  const refs = formatarReferenciasBases({ orc, versaoSinapi, versaoGoinfra });
  const sinapiStr = refs.texto;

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
  type ItemAbc = Omit<(typeof itensOrdenados)[number], 'baseOrigem'> & {
    baseOrigem: ReturnType<typeof resolverBaseOrigemItem>;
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
    return { ...item, baseOrigem: resolverBaseOrigemItem(item), pos: i + 1, perc, acumulado, classe };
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
          onClick={() => {
            try {
              gerarExcelCurvaAbc(orc, itensAbc, totalBase, sinapiStr, empresa);
              onNotificar?.('Excel "Curva ABC do Orçamento" gerado com sucesso!', 'ok');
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
              nomeArquivo: montarNomePdfOrcamento(orc, PDF_SUFIXOS.curvaAbc),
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
            tipoRelatorio={tituloSecao}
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
              <div className="rpt-resumo-sub">{pluralizar(itensAbc.length, 'item', 'itens')}</div>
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
                      {pluralizar(count, 'item', 'itens')}
                    </div>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{cfg.desc}</div>
                  </div>
                );
              })}
            </div>

            <table className="rpt-resumo-table rpt-abc-table" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '4.5%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '34.5%' }} />
                <col style={{ width: '4.5%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '11.5%' }} />
                <col style={{ width: '11.5%' }} />
                <col style={{ width: '5.5%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '5%' }} />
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
                  <th style={{ textAlign: 'center' }}>Cl.</th>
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
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10.5, color: '#64748b' }}>
                        <div>{item.codigo ?? '—'}</div>
                        <span
                          className="rpt-badge"
                          style={{ ...corBadgeOrigemItem(item), fontSize: 8, padding: '1px 4px', marginTop: 2, display: 'inline-block' }}
                        >
                          {formatarLabelBase(resolverBaseOrigemItem(item))}
                        </span>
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
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155' }}>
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
                  {pluralizar(itensAbc.length, 'item', 'itens')} · {pluralizar(arvore.length, 'capítulo', 'capítulos')}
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
            <div className="rpt-footer-box obs">
              <div className="rpt-footer-title">Observações</div>
              <ul className="rpt-obs-lista">
                {observacaoEspecifica && <li>{observacaoEspecifica}</li>}
                <li>Itens classe A representam aprox. 80% do custo — recebem controle prioritário de preços e quantitativos.</li>
                <li>Itens classe B compõem a faixa de 80% a 95% do custo total.</li>
                <li>Itens classe C são de menor impacto financeiro individual (acima de 95% acumulado).</li>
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
