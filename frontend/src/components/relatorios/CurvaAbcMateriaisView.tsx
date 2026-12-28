// src/components/relatorios/CurvaAbcMateriaisView.tsx
import { useState, useEffect, useRef } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import { dashboardApi } from '../../lib/api';
import { formatarReferenciasBases, formatarLabelBase, corBadgeBaseLimpa } from '../../lib/baseOrigem';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import {
  fmtBRL,
  fmtDataCache,
  formatarRodapeClean,
  pluralizar,
  type MaterialAgrupado,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelCurvaAbcMateriais } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export default function CurvaAbcMateriaisView({
  orc, versaoSinapi, versaoGoinfra, empresa, onVoltar, onExportarExcel: _onExportarExcel, excelLoading, onNotificar,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<MaterialAgrupado[]>('curva-abc-materiais-v6', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [materiais, setMateriais] = useState<MaterialAgrupado[]>([]);
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const refs = formatarReferenciasBases({ orc, versaoSinapi, versaoGoinfra });
  const sinapiStr = refs.texto;

  const classeConfig = {
    A: { bg: '#fef2f2', border: '#fecaca', cor: '#dc2626', label: 'Classe A', desc: 'Alto impacto — aprox. 80% do custo de materiais' },
    B: { bg: '#fffbeb', border: '#fde68a', cor: '#d97706', label: 'Classe B', desc: 'Médio impacto — faixa de 80% a 95%' },
    C: { bg: '#f0fdf4', border: '#bbf7d0', cor: '#16a34a', label: 'Classe C', desc: 'Baixo impacto — acima de 95% acumulado' },
  };

  useEffect(() => {
    const c = cache.getCache();
    if (c) {
      setMateriais(c.dados);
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

      const resultado: MaterialAgrupado[] = dash.curvaMateriais.itens.map(it => {
        const qtd = Number(it.quantidadeTotal ?? 0);
        const custo = Number(it.valorTotal ?? 0);
        const precoUnitarioMedio = qtd > 0 ? custo / qtd : Number(it.precoUnitario ?? 0);
        return {
          codigoInsumo: it.codigo,
          baseOrigem: it.baseOrigem,
          descricao: it.descricao,
          unidade: it.unidade,
          quantidadeTotal: qtd,
          custoTotal: custo,
          precoUnitarioMedio,
          percentual: Number(it.percentual ?? 0),
          percentualAcumulado: Number(it.percentualAcumulado ?? 0),
          classe: it.classe,
        };
      });

      setMateriais(resultado);
      setStatus('done');
      cache.setCache(resultado);
      setCacheInfo({ geradoEm: new Date().toISOString() });
    } catch {
      if (!cancelRef.current) {
        onNotificar?.('Erro ao calcular a Curva ABC dos Materiais.', 'erro');
        setMateriais([]);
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
            <span className="rpt-action-title">Curva ABC dos Materiais</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 10, color: 'var(--text-primary)' }}>
              Consolidando materiais (SINAPI, GOINFRA e Base Própria)...
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Processando composições em lote no servidor
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Idle (flash de 1 frame antes do useEffect) ───────────────
  if (status === 'idle') {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <style>{RELATORIO_CSS}</style>
      </div>
    );
  }

  // ── Resultado ────────────────────────────────────────────────
  const totalMateriais = materiais.reduce((s, m) => s + m.custoTotal, 0);
  const statsAbc = (['A', 'B', 'C'] as const).map(cls => {
    const items = materiais.filter(m => m.classe === cls);
    const total = items.reduce((s, m) => s + m.custoTotal, 0);
    const perc  = totalMateriais > 0 ? total / totalMateriais * 100 : 0;
    return { cls, count: items.length, total, perc };
  });
  const custoM2mat = areaM2 && areaM2 > 0 ? totalMateriais / areaM2 : null;

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Curva ABC dos Materiais</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => {
            try {
              gerarExcelCurvaAbcMateriais(orc, materiais, sinapiStr, empresa);
              onNotificar?.('Excel "Curva ABC dos Materiais + Planilha de Cotação" gerado com sucesso!', 'ok');
            } catch {
              onNotificar?.('Erro ao gerar o Excel. Tente novamente.', 'erro');
            }
          }}
          disabled={excelLoading || materiais.length === 0}
          style={{ padding: '4px 10px', opacity: excelLoading || materiais.length === 0 ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
          title="Exportar Curva ABC dos Materiais + Planilha de Cotação (.xlsx)"
        >
          {excelLoading ? '⏳ Gerando...' : '📊 Excel + Cotação'}
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={async () => {
            const res = await exportarPdfPagina({
              nomeArquivo: montarNomePdfOrcamento(orc, PDF_SUFIXOS.curvaAbcMateriais),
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
            tipoRelatorio="Curva ABC dos Materiais"
            dataEmissaoIso={hoje}
            clienteNome={orc.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            referenciaLabel={refs.label}
            numeroOrcamento={orc.numeroOrcamento}
          />

          {/* Resumo executivo */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: `repeat(${custoM2mat ? 4 : 3}, 1fr)` }}>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total de Materiais</div>
              <div className="rpt-resumo-value">{fmtBRL(totalMateriais)}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Insumos Únicos</div>
              <div className="rpt-resumo-value">{materiais.length}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Itens Classe A</div>
              <div className="rpt-resumo-value">{statsAbc[0].count}</div>
            </div>
            {custoM2mat && (
              <div className="rpt-resumo-card">
                <div className="rpt-resumo-label">Material/m²</div>
                <div className="rpt-resumo-value">{fmtBRL(custoM2mat)}</div>
              </div>
            )}
          </div>

          {/* Tabela ABC de materiais */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Curva ABC dos Materiais</div>
            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 12, marginTop: -6 }}>
              Custo proporcional ao total do serviço · Mão de obra excluída (SINAPI, GOINFRA e Base Própria)
            </div>

            {/* Cards por classe */}
            <div className="rpt-abc-cards">
              {statsAbc.map(({ cls, count, perc }) => {
                const cfg = classeConfig[cls];
                return (
                  <div key={cls} className="rpt-abc-card" style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}>
                    <div className="rpt-abc-card-label" style={{ color: cfg.cor }}>{cfg.label}</div>
                    <div className="rpt-abc-card-value" style={{ color: cfg.cor }}>{perc.toFixed(1)}% do custo</div>
                    <div className="rpt-abc-card-sub" style={{ color: cfg.cor }}>{count} insumo{count !== 1 ? 's' : ''}</div>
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
                  <th>Descrição (Material)</th>
                  <th>Un</th>
                  <th className="right">Qtd Total</th>
                  <th className="right">Preço Unit.</th>
                  <th className="right">Custo Total (R$)</th>
                  <th className="right">%</th>
                  <th className="right">% Acum.</th>
                  <th style={{ textAlign: 'center' }}>Cl.</th>
                </tr>
              </thead>
              <tbody>
                {materiais.flatMap((mat, i) => {
                  const prevClasse = i > 0 ? materiais[i - 1].classe : null;
                  const showSep    = prevClasse !== null && prevClasse !== mat.classe;
                  const cfg        = classeConfig[mat.classe];
                  const rows: JSX.Element[] = [];
                  const chaveUnica = `${mat.baseOrigem ?? 'SINAPI'}-${mat.codigoInsumo}-${i}`;
                  if (showSep) {
                    rows.push(
                      <tr key={`sep-${chaveUnica}`} className="rpt-abc-sep">
                        <td colSpan={10}>— CLASSE {mat.classe} —</td>
                      </tr>
                    );
                  }
                  rows.push(
                    <tr key={chaveUnica}>
                      <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        {String(i + 1).padStart(2, '0')}
                      </td>
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10.5, color: '#64748b' }}>
                        <div>{mat.codigoInsumo}</div>
                        {mat.baseOrigem && mat.baseOrigem !== 'SINAPI' && (
                          <span
                            className="rpt-badge"
                            style={{ ...corBadgeBaseLimpa(mat.baseOrigem), fontSize: 7.5, padding: '0.5px 4px', marginTop: 1, display: 'inline-block' }}
                          >
                            {formatarLabelBase(mat.baseOrigem)}
                          </span>
                        )}
                      </td>
                      <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{mat.descricao}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{mat.unidade || '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {mat.quantidadeTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {mat.precoUnitarioMedio > 0 ? fmtBRL(mat.precoUnitarioMedio) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {fmtBRL(mat.custoTotal)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155' }}>
                        {mat.percentual.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
                        {mat.percentualAcumulado.toFixed(1)}%
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="rpt-abc-badge" style={{ background: cfg.cor }}>
                          {mat.classe}
                        </span>
                      </td>
                    </tr>
                  );
                  return rows;
                })}
                {materiais.length === 0 && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', color: '#94a3b8', padding: '20px 14px', fontStyle: 'italic' }}>
                      Nenhum material encontrado — verifique se os itens possuem código SINAPI
                    </td>
                  </tr>
                )}
                <tr className="cap-total">
                  <td colSpan={5}>TOTAL MATERIAIS</td>
                  <td />
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMateriais)}</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>100,0%</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Caixa de total */}
          <div style={{ padding: '0 28px 28px' }}>
            <div className="rpt-total-box">
              <div className="rpt-total-topo">
                <div className="rpt-total-label">Total de Materiais do Orçamento</div>
                <div className="rpt-total-sub">
                  {pluralizar(materiais.length, 'insumo', 'insumos')} · {pluralizar(arvore.length, 'capítulo', 'capítulos')}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · {refs.usaGoinfra ? refs.texto : `SINAPI ${sinapiStr}`}
                </div>
              </div>
              <div className="rpt-total-centro">
                <div className="rpt-total-value">{fmtBRL(totalMateriais)}</div>
              </div>
              {custoM2mat ? (
                <div className="rpt-total-rodape">
                  <div className="rpt-total-m2">Material/m²: {fmtBRL(custoM2mat)}</div>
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
                <li>Custo de materiais estimado proporcionalmente ao custo total de cada composição (SINAPI, GOINFRA e Base Própria).</li>
                <li>Itens classe A representam aprox. 80% do custo de materiais — prioridade no controle de compras.</li>
                <li>Mão de obra excluída com base na classificação oficial das composições.</li>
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
