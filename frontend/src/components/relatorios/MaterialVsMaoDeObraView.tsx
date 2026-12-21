// src/components/relatorios/MaterialVsMaoDeObraView.tsx
import { useState, useEffect, useRef } from 'react';
import OrcaLivreLogo from '../OrcaLivreLogo';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import {
  getNomeResponsavel,
  fmtBRL,
  fmtData,
  fmtDataLonga,
  fmtDataCache,
  getItensNivel3,
  isDescricaoMaterial,
  PALAVRAS_MAO_DE_OBRA,
  resolverInsumosRecursivo,
  type CapituloDistribuicao,
  type DadosMmoCache,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelMaterialMaoObra } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';

export default function MaterialVsMaoDeObraView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<DadosMmoCache>('material-mao-obra-v8', orc.id, orc.updatedAt);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [dados, setDados] = useState<DadosMmoCache | null>(null);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje = new Date().toISOString();
  const arvore = orc.arvore ?? [];
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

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
    // Todos os itens nível 3, incluindo os sem código SINAPI
    const itens3 = arvore.flatMap(getItensNivel3);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const uf         = orc.estado ?? '';
    const desonerado = orc.desonerado;

    // mapa: capituloId → acumuladores
    const mapaCapitulo = new Map<string, {
      mat: number; mdo: number; eqp: number; nao: number;
    }>();

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      // Descobrir capítulo pai (nível 1) deste item
      let capId = '';
      for (const cap of arvore) {
        if (getItensNivel3(cap).some(it => it.id === item.id)) {
          capId = cap.id;
          break;
        }
      }
      if (!capId) continue;

      if (!mapaCapitulo.has(capId)) {
        mapaCapitulo.set(capId, { mat: 0, mdo: 0, eqp: 0, nao: 0 });
      }

      const entry   = mapaCapitulo.get(capId)!;
      const totalReal = Number(item.total ?? 0) || (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));

      // Item sem código SINAPI (manual) → não classificado
      if (!item.codigo) {
        entry.nao += totalReal;
        continue;
      }

      const qtdItem = Number(item.quantidade ?? 0);
      const insumos = await resolverInsumosRecursivo(item.codigo, qtdItem, uf, desonerado);

      if (cancelRef.current) { setStatus('idle'); return; }

      if (insumos.length === 0) {
        // Sem analítico → insumo direto SINAPI; classificar pela descrição do próprio item
        const descUpper = (item.descricao ?? '').toUpperCase();
        if (PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p))) {
          entry.mdo += totalReal;
        } else {
          entry.mat += totalReal;
        }
      } else {
        // Usar analítico apenas para determinar a proporção mat/mdo
        // O valor real distribuído é sempre item.total do orçamento
        const custoMat = insumos
          .filter(ins => isDescricaoMaterial(ins.itemDescricao))
          .reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
        const custoMdo = insumos
          .filter(ins => !isDescricaoMaterial(ins.itemDescricao))
          .reduce((s, ins) => s + ins.quantidade * (Number(ins.precoUnitario) || 0), 0);
        const custoTotalAnalitico = custoMat + custoMdo;

        if (custoTotalAnalitico > 0) {
          // Distribuir o valor real do orçamento proporcionalmente
          entry.mat += totalReal * (custoMat / custoTotalAnalitico);
          entry.mdo += totalReal * (custoMdo / custoTotalAnalitico);
        } else {
          // Analítico sem preços — classificar pela descrição do item
          const descUpper = (item.descricao ?? '').toUpperCase();
          if (PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p))) {
            entry.mdo += totalReal;
          } else {
            entry.mat += totalReal;
          }
        }
      }
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    // Percorre TODOS os capítulos nível 1 da árvore para preservar ordem
    const capitulos: CapituloDistribuicao[] = arvore.map((cap, idx) => {
      const e = mapaCapitulo.get(cap.id);
      return {
        numero:               cap.codigo ?? String(idx + 1),
        nome:                 cap.descricao,
        totalMaterial:        e?.mat ?? 0,
        totalMaoObra:         e?.mdo ?? 0,
        totalEquipamento:     e?.eqp ?? 0,
        totalNaoClassificado: e?.nao ?? 0,
        total:                e ? e.mat + e.mdo + e.eqp + e.nao : 0,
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
            <span className="rpt-action-title">Material vs Mão de Obra</span>
            <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: '#1e293b' }}>
              Analisando composições SINAPI...
            </div>
            <div style={{ background: '#f1f5f9', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 12 }}>
              <div style={{
                height: '100%',
                background: 'linear-gradient(90deg, #0588A6, #36adc6)',
                width: `${pct}%`,
                transition: 'width 0.2s ease',
              }} />
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>
              {progresso.atual} / {progresso.total} composições
            </div>
            <div style={{
              fontSize: 12, color: '#94a3b8', maxWidth: 440, margin: '0 auto',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {progresso.descricao || '—'}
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
          onClick={() => { if (dados) gerarExcelMaterialMaoObra(orc, dados); }}
          disabled={excelLoading || !dados}
          style={{ padding: '4px 10px', opacity: excelLoading || !dados ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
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
              Material vs Mão de Obra · Emitido em {fmtDataLonga(hoje)}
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

          {/* Cards de resumo — 3 fixos + 1 condicional se houver não classificado */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: `repeat(${temNaoClass ? 4 : 3}, 1fr)` }}>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #0588A6' }}>
              <div className="rpt-resumo-label">Total Material</div>
              <div className="rpt-resumo-value" style={{ color: '#0588A6' }}>{fmtBRL(totalMaterial)}</div>
              <div className="rpt-resumo-sub">{percMat.toFixed(1)}% do total geral</div>
            </div>
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #1d4ed8' }}>
              <div className="rpt-resumo-label">Total Mão de Obra</div>
              <div className="rpt-resumo-value" style={{ color: '#1d4ed8' }}>{fmtBRL(totalMaoObra)}</div>
              <div className="rpt-resumo-sub">{percMdo.toFixed(1)}% do total geral</div>
            </div>
            {temNaoClass && (
              <div className="rpt-resumo-card" style={{ borderTop: '3px solid #334155' }}>
                <div className="rpt-resumo-label">Não Classificado</div>
                <div className="rpt-resumo-value" style={{ color: '#334155' }}>{fmtBRL(totalNaoClassificado)}</div>
                <div className="rpt-resumo-sub">{percNao.toFixed(1)}% do total geral</div>
              </div>
            )}
            <div className="rpt-resumo-card" style={{ borderTop: '3px solid #1e0a4e', background: '#1e0a4e' }}>
              <div className="rpt-resumo-label" style={{ color: 'rgba(255,255,255,.7)' }}>Total Geral Analisado</div>
              <div className="rpt-resumo-value" style={{ color: '#fff' }}>{fmtBRL(totalGeral)}</div>
              <div className="rpt-resumo-sub" style={{ color: 'rgba(255,255,255,.5)' }}>
                {capitulos.filter(c => c.total > 0).length} capítulo{capitulos.filter(c => c.total > 0).length !== 1 ? 's' : ''} com dados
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
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#0588A6', fontWeight: 600 }}>
                        {fmtBRL(cap.totalMaterial)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                        {pM.toFixed(0)}%
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#1d4ed8', fontWeight: 600 }}>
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
                        {wM > 0 && <div style={{ width: `${wM}%`, background: '#0588A6', transition: 'width .3s' }} title={`Material: ${fmtBRL(cap.totalMaterial)}`} />}
                        {wO > 0 && <div style={{ width: `${wO}%`, background: '#1d4ed8', transition: 'width .3s' }} title={`Mão de Obra: ${fmtBRL(cap.totalMaoObra)}`} />}
                        {wE > 0 && <div style={{ width: `${wE}%`, background: '#64748b', transition: 'width .3s' }} title={`Equipamentos: ${fmtBRL(cap.totalEquipamento)}`} />}
                        {wN > 0 && <div style={{ width: `${wN}%`, background: '#334155', transition: 'width .3s' }} title={`Não Classificado: ${fmtBRL(cap.totalNaoClassificado)}`} />}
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
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#0588A6', flexShrink: 0 }} />
                Material
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: 2, background: '#1d4ed8', flexShrink: 0 }} />
                Mão de Obra
              </div>
              {temEquip && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#64748b', flexShrink: 0 }} />
                  Equipamentos
                </div>
              )}
              {temNaoClass && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 2, background: '#334155', flexShrink: 0 }} />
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
                  {capitulos.length} capítulo{capitulos.length !== 1 ? 's' : ''}
                  {areaM2 ? ` · ${areaM2.toLocaleString('pt-BR')} m²` : ''} · SINAPI {sinapiStr}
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
                  <li>Custos estimados com base nos insumos SINAPI de cada composição, resolvidos recursivamente.</li>
                  <li>Insumos com descrição contendo termos de mão de obra são classificados como Mão de Obra.</li>
                  <li>Composições sem insumos resolvidos são tratadas como Equipamentos.</li>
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
