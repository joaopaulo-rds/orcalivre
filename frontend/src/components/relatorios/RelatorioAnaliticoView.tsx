// src/components/relatorios/RelatorioAnaliticoView.tsx
import { Fragment } from 'react';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import RelatorioObservacoes from './RelatorioObservacoes';
import { formatarPctBr, getCprbPercentual, parseBdiDetalhes } from '../../lib/bdi';
import { formatarReferenciasBases } from '../../lib/baseOrigem';
import {
  fmtBRL,
  formatarRodapeClean,
  pluralizar,
  getItensNivel3,
  subtotalCapitulo,
  badgeOrigemItem,
  corBadgeOrigemItem,
  type RelatorioProps,
} from './relatorioUtils';
import { RELATORIO_CSS } from './relatorioStyles';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export default function RelatorioAnaliticoView({ orc, versaoSinapi, versaoGoinfra, empresa, onVoltar, onExportarExcel, excelLoading, onNotificar }: RelatorioProps) {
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
  const refs = formatarReferenciasBases({ orc, versaoSinapi, versaoGoinfra });
  const sinapiStr = refs.texto;
  const bdiDetalhes = parseBdiDetalhes(orc.bdiDetalhesJson);
  const cprbVal = bdiDetalhes ? getCprbPercentual(bdiDetalhes.cprb) : 0;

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
          onClick={async () => {
            const res = await exportarPdfPagina({
              nomeArquivo: montarNomePdfOrcamento(orc, PDF_SUFIXOS.orcamentoAnalitico),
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

      {/* Área rolável do relatório */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap relatorio-papel-a4">

          {/* ── Cabeçalho clean / white-label ── */}
          <RelatorioCabecalhoClean
            empresa={empresa}
            tituloObra={orc.nome}
            tipoRelatorio="Orçamento Analítico de Obra"
            dataEmissaoIso={hoje}
            clienteNome={orc.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            referenciaLabel={refs.label}
            numeroOrcamento={orc.numeroOrcamento}
          />

          {/* ── Resumo executivo ── */}
          <div
            className="rpt-resumo"
            style={{ gridTemplateColumns: `repeat(${custoM2 ? 5 : 4}, 1fr)` }}
          >
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total sem BDI</div>
              <div className="rpt-resumo-value">{fmtBRL(totalSemBdi)}</div>
              <div className="rpt-resumo-sub">
                {arvore.length} cap. · {pluralizar(totalItens, 'item', 'itens')}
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
                          <div style={{ fontSize: 10, color: '#64748b', marginBottom: 2, fontFamily: "'DM Sans', sans-serif", fontWeight: 400 }}>
                            {pluralizar(itens.length, 'item', 'itens')} · {percCap.toFixed(1)}% do total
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
                                style={corBadgeOrigemItem(item)}
                              >
                                {badgeOrigemItem(item)}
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

              {/* Card clean do total geral */}
              <div className="rpt-total-box">
                <div className="rpt-total-topo">
                  <div className="rpt-total-label">
                    Total Geral do Orçamento (com BDI {bdi.toFixed(2).replace('.', ',')}%)
                  </div>
                  <div className="rpt-total-sub">
                    {pluralizar(arvore.length, 'capítulo', 'capítulos')} · {pluralizar(totalItens, 'item', 'itens')}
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

              {/* Card de observações */}
              <RelatorioObservacoes orc={orc} sinapiStr={sinapiStr} />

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
                  {bdiDetalhes && (
                    <>
                      <tr>
                        <td>Administração Central (AC)</td>
                        <td className="right">{formatarPctBr(bdiDetalhes.ac)}</td>
                      </tr>
                      <tr>
                        <td>Seguro e Garantia (S+G)</td>
                        <td className="right">{formatarPctBr(bdiDetalhes.s + bdiDetalhes.g)}</td>
                      </tr>
                      <tr>
                        <td>Risco (R)</td>
                        <td className="right">{formatarPctBr(bdiDetalhes.r)}</td>
                      </tr>
                      <tr>
                        <td>Despesas Financeiras (DF)</td>
                        <td className="right">{formatarPctBr(bdiDetalhes.df)}</td>
                      </tr>
                      <tr>
                        <td>Lucro (L)</td>
                        <td className="right">{formatarPctBr(bdiDetalhes.l)}</td>
                      </tr>
                      <tr>
                        <td>
                          Tributos (PIS {formatarPctBr(bdiDetalhes.pis)} · COFINS {formatarPctBr(bdiDetalhes.cofins)} · ISS {formatarPctBr(bdiDetalhes.iss)}
                          {cprbVal > 0 ? ` · CPRB ${formatarPctBr(cprbVal)}` : ''})
                        </td>
                        <td className="right">{formatarPctBr(bdiDetalhes.tributos)}</td>
                      </tr>
                      <tr style={{ background: '#f8fafc', fontWeight: 600 }}>
                        <td>BDI Calculado (TCU)</td>
                        <td className="right">{bdi.toFixed(2).replace('.', ',')}%</td>
                      </tr>
                    </>
                  )}
                  <tr>
                    <td>Custo Direto (sem BDI)</td>
                    <td className="right">{fmtBRL(totalSemBdi)}</td>
                  </tr>
                  {!bdiDetalhes && (
                    <tr>
                      <td>Percentual de BDI aplicado</td>
                      <td className="right" style={{ color: '#0f172a', fontWeight: 600 }}>
                        {bdi.toFixed(2).replace('.', ',')}%
                      </td>
                    </tr>
                  )}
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
            </div>

          </div>

          {/* ── Bloco de 2 assinaturas (clean / white-label) ── */}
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
