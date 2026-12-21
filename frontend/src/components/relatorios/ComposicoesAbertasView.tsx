// src/components/relatorios/ComposicoesAbertasView.tsx
import { Fragment, useState, useEffect, useRef } from 'react';
import OrcaLivreLogo from '../OrcaLivreLogo';
import { useRelatorioCache } from '../../hooks/useRelatorioCache';
import {
  getNomeResponsavel,
  fmtBRL,
  fmtData,
  fmtDataLonga,
  fmtDataCache,
  getItensNivel3,
  PALAVRAS_MAO_DE_OBRA,
  TIPO_COR,
  resolverHierarquia,
  type NodoHierarquia,
  type ItemAberto,
  type CapituloAberto,
  type DadosAbertasCache,
  type ResumoPorCapituloProps,
} from './relatorioUtils';
import { gerarExcelComposicoesAbertas } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';

function renderNodos(
  nodos: NodoHierarquia[],
  visivel: boolean,
  prefixKey: string,
  depth: number,
  subCompAbertos: Set<string>,
  toggleSubComp: (key: string) => void,
): React.ReactElement[] {
  const rows: React.ReactElement[] = [];
  const indentBase = 12 + depth * 14;

  for (let i = 0; i < nodos.length; i++) {
    const nodo = nodos[i];
    const key  = `${prefixKey}-${i}`;

    if (nodo.tipo === 'INSUMO') {
      const cor = TIPO_COR[nodo.tipoClassificado] ?? TIPO_COR.MATERIAL;
      rows.push(
        <tr key={key} className="rpt-ca-row-ins" style={{ display: visivel ? 'table-row' : 'none' }}>
          <td style={{ paddingLeft: indentBase }} />
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#64748b' }}>
            <span style={{ color: cor, marginRight: 4, fontSize: 10 }}>●</span>
            {nodo.codigo}
          </td>
          <td style={{ color: '#334155', lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
    } else {
      // COMPOSICAO — linha clicável com ▶/▼ se tiver filhos
      const subAberto  = subCompAbertos.has(key);
      const temFilhos  = nodo.filhos.length > 0;
      rows.push(
        <tr
          key={key}
          className="rpt-ca-row-subcomp"
          style={{ display: visivel ? 'table-row' : 'none', cursor: temFilhos ? 'pointer' : 'default' }}
          onClick={temFilhos ? () => toggleSubComp(key) : undefined}
        >
          <td style={{ paddingLeft: indentBase }}>
            {temFilhos && <span className="rpt-ca-icon">{subAberto ? '▼' : '▶'}</span>}
          </td>
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#037a96' }}>
            {nodo.codigo}
          </td>
          <td style={{ color: '#013a47', fontWeight: 600, lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#037a96' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#037a96' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
      if (temFilhos) {
        rows.push(...renderNodos(
          nodo.filhos, visivel && subAberto, key, depth + 1, subCompAbertos, toggleSubComp,
        ));
      }
    }
  }

  return rows;
}

export default function ComposicoesAbertasView({
  orc, versaoSinapi, onVoltar, onExportarExcel, excelLoading,
}: ResumoPorCapituloProps) {
  const cache = useRelatorioCache<DadosAbertasCache>('composicoes-abertas-v3', orc.id, orc.updatedAt);
  const [status, setStatus]     = useState<'idle' | 'loading' | 'done'>('idle');
  const [dados, setDados]       = useState<DadosAbertasCache | null>(null);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [cacheInfo, setCacheInfo] = useState<{ geradoEm: string } | null>(null);
  const cancelRef = useRef(false);

  const hoje      = new Date().toISOString();
  const arvore    = orc.arvore ?? [];
  const areaM2    = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  const totalSemBdi = Number(orc.totalSemBdi ?? 0);
  const bdi         = Number(orc.bdiPercentual ?? 0);
  const valorBdi    = totalSemBdi * (bdi / 100);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || (totalSemBdi + valorBdi);
  const custoM2     = areaM2 && areaM2 > 0 ? totalComBdi / areaM2 : null;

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
    const itens3 = arvore.flatMap(getItensNivel3);
    setStatus('loading');
    setProgresso({ atual: 0, total: itens3.length, descricao: '' });

    const uf         = orc.estado ?? '';
    const desonerado = orc.desonerado;

    const mapaCapitulo = new Map<string, ItemAberto[]>();

    for (let i = 0; i < itens3.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const item = itens3[i];
      setProgresso({ atual: i + 1, total: itens3.length, descricao: item.descricao });

      // Localizar capítulo pai
      let capId = '';
      for (const cap of arvore) {
        if (getItensNivel3(cap).some(it => it.id === item.id)) { capId = cap.id; break; }
      }
      if (!capId) continue;
      if (!mapaCapitulo.has(capId)) mapaCapitulo.set(capId, []);

      const totalReal = Number(item.total ?? 0) || (Number(item.quantidade ?? 0) * Number(item.precoUnitario ?? 0));
      const qtdItem   = Number(item.quantidade ?? 0);

      // Item manual (sem código SINAPI) — sem hierarquia analítica
      if (!item.codigo) {
        mapaCapitulo.get(capId)!.push({
          itemId: item.id, codigo: '', descricao: item.descricao ?? '',
          unidade: item.unidade ?? '', quantidade: qtdItem,
          precoUnitario: Number(item.precoUnitario ?? 0), totalOrcamento: totalReal,
          hierarquia: [],
        });
        continue;
      }

      // Busca hierárquica preservando subcomposições como nodos expansíveis
      const hierarquia = await resolverHierarquia(item.codigo, qtdItem, uf, desonerado);
      if (cancelRef.current) { setStatus('idle'); return; }

      // Se o código não é composição (insumo direto), criar nodo raiz sintético
      const hierarquiaFinal: NodoHierarquia[] = hierarquia.length === 0 ? [{
        codigo: item.codigo, descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', coeficiente: 1, quantidadeReal: qtdItem,
        precoUnitario: Number(item.precoUnitario ?? 0), custoTotal: totalReal,
        tipo: 'INSUMO',
        tipoClassificado: PALAVRAS_MAO_DE_OBRA.some(p => (item.descricao ?? '').toUpperCase().includes(p))
          ? 'MAO_DE_OBRA' : 'MATERIAL',
        filhos: [],
      }] : hierarquia;

      mapaCapitulo.get(capId)!.push({
        itemId: item.id, codigo: item.codigo, descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', quantidade: qtdItem,
        precoUnitario: Number(item.precoUnitario ?? 0), totalOrcamento: totalReal,
        hierarquia: hierarquiaFinal,
      });
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    const capitulos: CapituloAberto[] = arvore.map((cap, idx) => {
      const itens = mapaCapitulo.get(cap.id) ?? [];
      return {
        numero: cap.codigo ?? String(idx + 1),
        nome: cap.descricao,
        itens,
        totalOrcamento: itens.reduce((s, it) => s + it.totalOrcamento, 0),
      };
    });

    const resultado: DadosAbertasCache = { capitulos };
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

  // ── Estado do accordion ────────────────────────────────────
  const [capitulosAbertos, setCapitulosAbertos] = useState<Set<string>>(new Set());
  const [itensAbertos, setItensAbertos]         = useState<Set<string>>(new Set());
  const [subCompAbertos, setSubCompAbertos]     = useState<Set<string>>(new Set());

  const toggleCapitulo = (id: string) => {
    setCapitulosAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleItem = (id: string) => {
    setItensAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSubComp = (key: string) => {
    setSubCompAbertos(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const capitulos = dados?.capitulos ?? [];

  const expandirTudo = () => {
    setCapitulosAbertos(new Set(capitulos.map(c => c.numero)));
    setItensAbertos(new Set(capitulos.flatMap(c => c.itens.map(it => it.itemId))));
  };

  const recolherTudo = () => {
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Tela de progresso ──────────────────────────────────────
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
            <span className="rpt-action-title">Composições Abertas</span>
            <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', maxWidth: 480, width: '100%', padding: '0 24px' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 16, color: '#1e293b' }}>
              Carregando composições...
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
              {progresso.atual} / {progresso.total} itens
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

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS}</style>

      {/* Barra de ações */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Composições Abertas · {orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => { if (dados) gerarExcelComposicoesAbertas(orc, dados); }}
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
              Composições Abertas · Emitido em {fmtDataLonga(hoje)}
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

          {/* Tabela accordion */}
          <div className="rpt-table-wrap">

            {/* Botões de controle */}
            <div className="rpt-ca-btn-controles no-print">
              <button className="rpt-ca-btn" onClick={expandirTudo}>⊞ Expandir tudo</button>
              <button className="rpt-ca-btn" onClick={recolherTudo}>⊟ Recolher tudo</button>
            </div>

            <table className="rpt-ca-table">
              <colgroup>
                <col style={{ width: 28  }} /> {/* ícone */}
                <col style={{ width: 86  }} /> {/* código */}
                <col />                         {/* descrição */}
                <col style={{ width: 44  }} /> {/* UN */}
                <col style={{ width: 80  }} /> {/* QTD/COEF */}
                <col style={{ width: 100 }} /> {/* R$/UN */}
                <col style={{ width: 104 }} /> {/* TOTAL */}
              </colgroup>
              <thead>
                <tr>
                  <th />
                  <th>Código</th>
                  <th>Descrição</th>
                  <th>Un</th>
                  <th className="right">Qtd / Coef.</th>
                  <th className="right">R$/Un</th>
                  <th className="right">Total</th>
                </tr>
              </thead>
              <tbody>
                {capitulos.map(cap => {
                  const capAberto = capitulosAbertos.has(cap.numero);
                  return (
                    <Fragment key={`cap-${cap.numero}`}>
                      {/* ── Linha de capítulo (nível 1) ── */}
                      <tr
                        className="rpt-ca-row-cap"
                        onClick={() => toggleCapitulo(cap.numero)}
                      >
                        <td>
                          <span className="rpt-ca-icon">{capAberto ? '▼' : '▶'}</span>
                        </td>
                        <td colSpan={5} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {cap.numero} · {cap.nome}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", whiteSpace: 'nowrap' }}>
                          {fmtBRL(cap.totalOrcamento)}
                        </td>
                      </tr>

                      {/* ── Linhas de item (nível 2) ── */}
                      {cap.itens.map(item => {
                        const itemAberto = itensAbertos.has(item.itemId);
                        return (
                          <Fragment key={`item-${item.itemId}`}>
                            <tr
                              className="rpt-ca-row-item"
                              style={{ display: capAberto ? 'table-row' : 'none' }}
                              onClick={() => toggleItem(item.itemId)}
                            >
                              <td style={{ paddingLeft: 18 }}>
                                <span className="rpt-ca-icon">{itemAberto ? '▼' : '▶'}</span>
                              </td>
                              <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                                {item.codigo || '—'}
                              </td>
                              <td style={{ color: '#1e293b', fontWeight: 600, lineHeight: 1.3 }}>
                                {item.descricao}
                              </td>
                              <td style={{ color: '#64748b' }}>{item.unidade || '—'}</td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                {item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                {fmtBRL(item.precoUnitario)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#013a47' }}>
                                {fmtBRL(item.totalOrcamento)}
                              </td>
                            </tr>

                            {/* ── Nodos hierárquicos (nível 3+) ── */}
                            {item.hierarquia.length === 0 ? (
                              <tr
                                key={`semanalit-${item.itemId}`}
                                className="rpt-ca-row-semanalit"
                                style={{ display: capAberto && itemAberto ? 'table-row' : 'none' }}
                              >
                                <td colSpan={7}>
                                  Composição analítica não disponível para este item
                                </td>
                              </tr>
                            ) : (
                              renderNodos(
                                item.hierarquia,
                                capAberto && itemAberto,
                                item.itemId,
                                0,
                                subCompAbertos,
                                toggleSubComp,
                              )
                            )}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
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
