// src/components/relatorios/CurvaAbcMateriaisView.tsx
import { useState, useEffect, useRef } from 'react';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import {
  fmtBRL,
  fmtDataCache,
  formatarRodapeClean,
  pluralizar,
  getItensNivel3,
  isDescricaoMaterial,
  resolverInsumosRecursivo,
  type MaterialAgrupado,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelCurvaAbcMateriais } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';

export default function CurvaAbcMateriaisView({
  orc, versaoSinapi, empresa, onVoltar, onExportarExcel: _onExportarExcel, excelLoading, onNotificar,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<MaterialAgrupado[]>('curva-abc-materiais-v5', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [materiais, setMateriais] = useState<MaterialAgrupado[]>([]);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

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
    const itens3 = arvore.flatMap(getItensNivel3).filter(it => it.codigo);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const mapa = new Map<string, { descricao: string; unidade: string; quantidadeTotal: number; custoTotal: number }>();
    const uf          = orc.estado ?? '';
    const desonerado  = orc.desonerado;

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      const qtdItem  = Number(item.quantidade ?? 0);
      const totalReal = Number(item.total ?? 0) || (qtdItem * Number(item.precoUnitario ?? 0));

      // Resolve todos os insumos folha de forma recursiva (desce em subcomposições)
      const insumos = await resolverInsumosRecursivo(item.codigo!, qtdItem, uf, desonerado);

      if (insumos.length === 0) {
        // Sem analítico → tratar item inteiro como material se não for mão de obra
        if (!isDescricaoMaterial(item.descricao ?? '')) continue;
        const codigo = item.codigo!;
        const entry = mapa.get(codigo);
        if (entry) {
          entry.quantidadeTotal += qtdItem;
          entry.custoTotal      += totalReal;
        } else {
          mapa.set(codigo, {
            descricao:       item.descricao ?? '',
            unidade:         item.unidade ?? '',
            quantidadeTotal: qtdItem,
            custoTotal:      totalReal,
          });
        }
        continue;
      }

      // Filtrar insumos materiais
      const insumosMat = insumos.filter(ins => isDescricaoMaterial(ins.itemDescricao));
      if (insumosMat.length === 0) continue;

      // Calcular custos pelo analítico para obter proporções
      const custoMatAnalitico  = insumosMat.reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
      const custoTotalAnalitico = insumos.reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);

      // Valor real de material deste item (proporcional ao analítico, ou total se só há materiais)
      const propMat      = custoTotalAnalitico > 0 ? custoMatAnalitico / custoTotalAnalitico : 1;
      const valorMatReal = totalReal * propMat;

      // Distribuir valorMatReal entre os insumos materiais pelo peso de cada um
      // Para insumos sem preço, usa quantidade como peso (fallback)
      const pesoTotal = custoMatAnalitico > 0
        ? custoMatAnalitico
        : insumosMat.reduce((s, ins) => s + ins.quantidade, 0);

      for (const ins of insumosMat) {
        if (cancelRef.current) { setStatus('idle'); return; }
        const pesoIns   = custoMatAnalitico > 0
          ? ins.quantidade * (Number(ins.precoUnitario) || 0)
          : ins.quantidade;
        const custoIns  = pesoTotal > 0 ? valorMatReal * (pesoIns / pesoTotal) : 0;
        const entry = mapa.get(ins.itemCodigo);
        if (entry) {
          entry.quantidadeTotal += ins.quantidade;
          entry.custoTotal      += custoIns;
        } else {
          mapa.set(ins.itemCodigo, {
            descricao:       ins.itemDescricao,
            unidade:         ins.unidade,
            quantidadeTotal: ins.quantidade,
            custoTotal:      custoIns,
          });
        }
      }
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    // Ordenar por custoTotal desc e classificar ABC
    const sorted = Array.from(mapa.entries())
      .map(([codigoInsumo, v]) => ({ codigoInsumo, ...v }))
      .sort((a, b) => b.custoTotal - a.custoTotal);

    const totalMat = sorted.reduce((s, m) => s + m.custoTotal, 0);
    let acum = 0;
    const resultado: MaterialAgrupado[] = sorted.map(m => {
      const percentual        = totalMat > 0 ? (m.custoTotal / totalMat) * 100 : 0;
      const acumAntes         = acum;
      acum                   += percentual;
      const classe: 'A' | 'B' | 'C' = acumAntes < 80 ? 'A' : acumAntes < 95 ? 'B' : 'C';
      const precoUnitarioMedio = m.quantidadeTotal > 0 ? m.custoTotal / m.quantidadeTotal : 0;
      return { ...m, precoUnitarioMedio, percentual, percentualAcumulado: acum, classe };
    });

    setMateriais(resultado);
    setStatus('done');
    cache.setCache(resultado);
    setCacheInfo({ geradoEm: new Date().toISOString() });
  }

  function recalcular() {
    cache.clearCache();
    setCacheInfo(null);
    cancelRef.current = false;
    runAnalisar();
  }

  // ── Tela de progresso ────────────────────────────────────────
  if (status === 'loading') {
    const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;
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
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: 'var(--text-primary)' }}>
              Analisando composições SINAPI...
            </div>
            <div style={{ background: 'var(--bg-subtle)', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 12 }}>
              <div style={{
                height: '100%',
                background: 'linear-gradient(90deg, #0588A6, #36adc6)',
                width: `${pct}%`,
                transition: 'width 0.2s ease',
              }} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 6 }}>
              {progresso.atual} / {progresso.total} composições
            </div>
            <div style={{
              fontSize: 12, color: 'var(--text-faint)', maxWidth: 440, margin: '0 auto',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {progresso.descricao || '—'}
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
              Custo proporcional ao total do serviço · Mão de obra excluída por descrição SINAPI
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
                  <th>Descrição (Material)</th>
                  <th>Un</th>
                  <th className="right">Qtd Total</th>
                  <th className="right">Preço Unit.</th>
                  <th className="right">Custo Total (R$)</th>
                  <th className="right">%</th>
                  <th className="right">% Acum.</th>
                  <th>Classe</th>
                </tr>
              </thead>
              <tbody>
                {materiais.flatMap((mat, i) => {
                  const prevClasse = i > 0 ? materiais[i - 1].classe : null;
                  const showSep    = prevClasse !== null && prevClasse !== mat.classe;
                  const cfg        = classeConfig[mat.classe];
                  const rows: JSX.Element[] = [];
                  if (showSep) {
                    rows.push(
                      <tr key={`sep-${mat.codigoInsumo}`} className="rpt-abc-sep">
                        <td colSpan={10}>— CLASSE {mat.classe} —</td>
                      </tr>
                    );
                  }
                  rows.push(
                    <tr key={mat.codigoInsumo}>
                      <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        {String(i + 1).padStart(2, '0')}
                      </td>
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                        {mat.codigoInsumo}
                      </td>
                      <td style={{ color: '#1e293b', lineHeight: 1.4 }}>{mat.descricao}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{mat.unidade || '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
                        {mat.quantidadeTotal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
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
                      <td>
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
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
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
                <li>Custo de materiais estimado proporcionalmente ao custo total de cada composição SINAPI.</li>
                <li>Itens classe A representam aprox. 80% do custo de materiais — prioridade no controle de compras.</li>
                <li>Mão de obra excluída com base nas descrições dos insumos SINAPI.</li>
                <li>
                  Base SINAPI {sinapiStr} ({orc.estado ?? 'BR'}), modalidade{' '}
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
