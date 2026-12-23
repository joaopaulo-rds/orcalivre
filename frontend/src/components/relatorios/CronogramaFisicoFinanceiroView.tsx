// src/components/relatorios/CronogramaFisicoFinanceiroView.tsx
// Relatório imprimível A4 paisagem — Cronograma Físico-Financeiro 100% clean / white-label.

import { useMemo } from 'react';
import type { CronogramaTarefa, EmpresaPerfil, OrcamentoDetalhe } from '../../lib/api';
import RelatorioCabecalhoClean from './RelatorioCabecalhoClean';
import RelatorioAssinaturas from './RelatorioAssinaturas';
import {
  calcularCronogramaFisicoFinanceiro,
  formatarDataBr,
  type PontoCurvaSMensal,
} from './cronogramaFisicoFinanceiro';
import { exportarCronogramaExcel } from './relatorioExcel';
import { RELATORIO_CSS } from './relatorioStyles';
import {
  fmtBRL,
  formatarRodapeClean,
  pluralizar,
  type VersaoSinapiSimples,
} from './relatorioUtils';

export interface CronogramaFisicoFinanceiroViewProps {
  orc: OrcamentoDetalhe;
  tarefas: CronogramaTarefa[];
  versaoSinapi: VersaoSinapiSimples | null;
  empresa?: EmpresaPerfil | null;
  onVoltar: () => void;
  onIrParaCronograma?: () => void;
  onNotificar?: (msg: string, tipo: 'ok' | 'erro') => void;
}

const CFF_CSS = `
  .rpt-wrap-landscape {
    max-width: 1240px;
  }
  .rpt-cff-scroll {
    overflow-x: auto;
  }
  .rpt-cff-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    table-layout: auto;
  }
  .rpt-cff-table thead tr {
    background: #f1f5f9;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }
  .rpt-cff-table thead th {
    padding: 8px 7px;
    text-align: left;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: .04em;
    text-transform: uppercase;
    color: #0f172a;
    white-space: nowrap;
  }
  .rpt-cff-table thead th.right { text-align: right; }
  .rpt-cff-table thead th.center { text-align: center; }
  .rpt-cff-mes-sub {
    display: block;
    font-size: 8.5px;
    font-weight: 500;
    color: #64748b;
    text-transform: none;
    letter-spacing: 0;
    margin-top: 1px;
  }
  .rpt-cff-table tbody td {
    padding: 7px 7px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
    vertical-align: middle;
  }
  .rpt-cff-table tbody tr:hover td {
    background: #f8fafc;
  }
  .rpt-cff-cell-val {
    font-family: 'DM Mono', monospace;
    font-size: 10.5px;
    font-weight: 600;
    color: #0f172a;
    white-space: nowrap;
    text-align: right;
  }
  .rpt-cff-cell-pct {
    font-family: 'DM Mono', monospace;
    font-size: 9px;
    color: #64748b;
    white-space: nowrap;
    text-align: right;
    margin-top: 1px;
  }
  .rpt-cff-zero {
    text-align: center;
    color: #cbd5e1;
    font-size: 11px;
  }
  .rpt-cff-total-mensal td {
    background: #f1f5f9 !important;
    border-top: 2px solid #334155 !important;
    border-bottom: 1px solid #cbd5e1 !important;
    font-weight: 700;
    color: #0f172a;
    padding: 8px 7px !important;
  }
  .rpt-cff-total-acum td {
    background: #e2e8f0 !important;
    border-top: 1px solid #64748b !important;
    border-bottom: 2px solid #0f172a !important;
    font-weight: 700;
    color: #0f172a;
    padding: 8px 7px !important;
  }
  .rpt-cff-curva-box {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 14px 18px 12px;
    background: #ffffff;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rpt-cff-legend {
    display: flex;
    gap: 20px;
    justify-content: center;
    margin-top: 8px;
    font-size: 11px;
    color: #475569;
  }
  .rpt-cff-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .rpt-cff-empty {
    max-width: 520px;
    margin: 48px auto;
    padding: 36px 28px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  @media print {
    @page {
      size: A4 landscape;
      margin: 10mm;
    }
    .rpt-wrap-landscape {
      max-width: 100% !important;
      width: 100% !important;
    }
    .rpt-cff-scroll {
      overflow: visible !important;
    }
    .rpt-cff-table {
      font-size: 7.5pt !important;
    }
    .rpt-cff-table thead th {
      padding: 5px 4px !important;
      font-size: 6.5pt !important;
    }
    .rpt-cff-mes-sub {
      font-size: 6pt !important;
    }
    .rpt-cff-table tbody td {
      padding: 4px 4px !important;
    }
    .rpt-cff-cell-val {
      font-size: 7pt !important;
    }
    .rpt-cff-cell-pct {
      font-size: 6pt !important;
    }
    .rpt-cff-total-mensal td,
    .rpt-cff-total-acum td {
      padding: 5px 4px !important;
    }
    .rpt-cff-curva-box {
      padding: 10px 12px 8px !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
  }
`;

function CurvaSSvgClean({ pontos }: { pontos: PontoCurvaSMensal[] }) {
  const W = 880;
  const H = 210;
  const padL = 48;
  const padR = 24;
  const padT = 18;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (pontos.length === 0) return null;

  // Ponto inicial (origem 0%) para curva S começar do zero
  const serie = [
    { label: 'Início', pctPlan: 0, pctReal: 0 },
    ...pontos.map(p => ({ label: p.labelCurto, pctPlan: p.pctPlanejado, pctReal: p.pctRealizado })),
  ];
  const n = serie.length;
  const xPos = (i: number) => padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yPos = (pct: number) => padT + plotH - (Math.min(100, Math.max(0, pct)) / 100) * plotH;

  const pathPlan = serie
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.pctPlan).toFixed(1)}`)
    .join(' ');
  const pathReal = serie
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.pctReal).toFixed(1)}`)
    .join(' ');

  const gridYs = [0, 25, 50, 75, 100];
  const maxLabels = 12;
  const stepLabel = n > maxLabels ? Math.ceil(n / maxLabels) : 1;

  return (
    <div className="rpt-cff-curva-box">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ display: 'block', maxHeight: 220 }}
        role="img"
        aria-label="Curva S — Avanço Físico-Financeiro Acumulado"
      >
        {/* Grade horizontal */}
        {gridYs.map(pct => {
          const y = yPos(pct);
          return (
            <g key={pct}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke={pct === 0 ? '#94a3b8' : '#e2e8f0'}
                strokeWidth={pct === 0 ? 1.2 : 1}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="#64748b"
                fontFamily="DM Mono, monospace"
              >
                {pct}%
              </text>
            </g>
          );
        })}

        {/* Linhas */}
        <path d={pathPlan} fill="none" stroke="#0f172a" strokeWidth={2.2} strokeLinejoin="round" />
        <path
          d={pathReal}
          fill="none"
          stroke="#64748b"
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinejoin="round"
        />

        {/* Pontos e rótulos */}
        {serie.map((p, i) => {
          const x = xPos(i);
          const yPlan = yPos(p.pctPlan);
          const yReal = yPos(p.pctReal);
          const showLabel = i === 0 || i === n - 1 || i % stepLabel === 0;
          return (
            <g key={`${p.label}-${i}`}>
              <circle cx={x} cy={yPlan} r={3} fill="#0f172a" />
              <circle cx={x} cy={yReal} r={2.5} fill="#64748b" />
              {i > 0 && n <= 10 && (
                <text
                  x={x}
                  y={Math.max(12, yPlan - 7)}
                  textAnchor="middle"
                  fontSize={8.5}
                  fill="#0f172a"
                  fontFamily="DM Mono, monospace"
                >
                  {p.pctPlan.toFixed(0)}%
                </text>
              )}
              {showLabel && (
                <text
                  x={x}
                  y={H - padB + 16}
                  textAnchor="middle"
                  fontSize={9}
                  fill="#475569"
                  fontFamily="DM Sans, sans-serif"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="rpt-cff-legend">
        <span className="rpt-cff-legend-item">
          <svg width={24} height={6} aria-hidden="true">
            <line x1={0} y1={3} x2={24} y2={3} stroke="#0f172a" strokeWidth={2.2} />
          </svg>
          Planejado acumulado (%)
        </span>
        <span className="rpt-cff-legend-item">
          <svg width={24} height={6} aria-hidden="true">
            <line x1={0} y1={3} x2={24} y2={3} stroke="#64748b" strokeWidth={2} strokeDasharray="5 3" />
          </svg>
          Realizado acumulado (%)
        </span>
      </div>
    </div>
  );
}

export default function CronogramaFisicoFinanceiroView({
  orc,
  tarefas,
  versaoSinapi,
  empresa,
  onVoltar,
  onIrParaCronograma,
  onNotificar,
}: CronogramaFisicoFinanceiroViewProps) {
  const hoje = new Date().toISOString();
  const areaM2 = orc.areaM2 ? Number(orc.areaM2) : null;
  const sinapiStr = versaoSinapi
    ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
    : '—';

  const dados = useMemo(
    () => calcularCronogramaFisicoFinanceiro(orc, tarefas),
    [orc, tarefas],
  );

  function handleExportarExcel() {
    if (dados.status !== 'ok') return;
    try {
      exportarCronogramaExcel(orc, tarefas, sinapiStr, empresa);
      onNotificar?.('Excel "Cronograma Físico-Financeiro" gerado com sucesso!', 'ok');
    } catch {
      onNotificar?.('Erro ao gerar o Excel do cronograma. Tente novamente.', 'erro');
    }
  }

  // Caso de borda: cronograma vazio ou sem datas válidas
  if (dados.status !== 'ok') {
    return (
      <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <style>{RELATORIO_CSS + CFF_CSS}</style>
        <div className="rpt-action-bar no-print">
          <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
            ← Voltar
          </button>
          <div className="rpt-action-center">
            <span className="rpt-action-title">Cronograma Físico-Financeiro</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{orc.nome}</span>
            {orc.numeroOrcamento && (
              <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
            )}
          </div>
          <button className="btn btn-ghost btn-sm" disabled style={{ padding: '4px 10px', opacity: 0.5 }}>
            📊 Excel (.xlsx)
          </button>
          <button className="btn btn-primary btn-sm" disabled style={{ padding: '4px 12px', opacity: 0.5 }}>
            📄 PDF / Imprimir
          </button>
        </div>

        <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
          <div className="rpt-cff-empty">
            <div style={{ fontSize: 36 }}>📅</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              {dados.status === 'vazio'
                ? 'Cronograma ainda não gerado'
                : 'Tarefas sem datas definidas'}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              {dados.motivo}
              {dados.status === 'vazio'
                ? ' Gere ou cadastre as tarefas na página de Cronograma para visualizar a distribuição mensal e exportar em PDF/Excel.'
                : ' Defina datas de início e término para as tarefas na página de Cronograma para liberar o relatório Físico-Financeiro.'}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button className="btn btn-ghost btn-sm" onClick={onVoltar}>
                ← Voltar
              </button>
              {onIrParaCronograma && (
                <button className="btn btn-primary btn-sm" onClick={onIrParaCronograma}>
                  Abrir Cronograma →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS + CFF_CSS}</style>

      {/* Barra de ações (não impressa) */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">Cronograma Físico-Financeiro</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orc.nome}</span>
          {orc.numeroOrcamento && (
            <span className="rpt-action-numero">{orc.numeroOrcamento}</span>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={handleExportarExcel}
          style={{ padding: '4px 10px' }}
          title="Exportar Físico-Financeiro e Tarefas Detalhadas (.xlsx)"
        >
          📊 Excel (.xlsx)
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => window.print()}
          style={{ padding: '4px 12px' }}
          title="Imprimir ou salvar em PDF no formato A4 paisagem"
        >
          📄 PDF / Imprimir
        </button>
      </div>

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap rpt-wrap-landscape relatorio-papel-a4">

          {/* Cabeçalho clean / white-label */}
          <RelatorioCabecalhoClean
            empresa={empresa}
            tituloObra={orc.nome}
            tipoRelatorio="Cronograma Físico-Financeiro"
            dataEmissaoIso={hoje}
            clienteNome={orc.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            numeroOrcamento={orc.numeroOrcamento}
          />

          {/* Resumo de prazos e valores */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Total com BDI</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(dados.totalComBdi)}</div>
              <div className="rpt-resumo-sub">
                BDI {dados.bdiPercentual.toFixed(2).replace('.', ',')}% · {pluralizar(dados.capitulos.length, 'capítulo', 'capítulos')}
              </div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Início Previsto</div>
              <div className="rpt-resumo-value">{formatarDataBr(dados.dataInicioObra)}</div>
              <div className="rpt-resumo-sub">Marco inicial</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Término Previsto</div>
              <div className="rpt-resumo-value">{formatarDataBr(dados.dataFimObra)}</div>
              <div className="rpt-resumo-sub">Previsão de conclusão</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Duração Total</div>
              <div className="rpt-resumo-value">{pluralizar(dados.duracaoTotalDias, 'dia', 'dias')}</div>
              <div className="rpt-resumo-sub">{pluralizar(dados.totalMeses, 'mês', 'meses')}</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Avanço Realizado</div>
              <div className="rpt-resumo-value">{dados.percentualRealizadoGeral.toFixed(1).replace('.', ',')}%</div>
              <div className="rpt-resumo-sub">{fmtBRL(dados.valorRealizadoGeral)}</div>
            </div>
          </div>

          {/* Seção 1 — Tabela Físico-Financeira */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Distribuição Físico-Financeira Mensal por Capítulo</div>
            <div className="rpt-cff-scroll">
              <table className="rpt-cff-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>Nº</th>
                    <th style={{ minWidth: 165 }}>Etapa / Capítulo</th>
                    <th className="right" style={{ minWidth: 96 }}>Total (R$)</th>
                    <th className="right" style={{ width: 52 }}>Peso</th>
                    {dados.meses.map(mes => (
                      <th key={mes.key} className="center" style={{ minWidth: 82 }}>
                        Mês {mes.indice}
                        <span className="rpt-cff-mes-sub">
                          {mes.labelCurto.replace(/^M\d+\s*·\s*/, '')}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dados.capitulos.map(cap => (
                    <tr key={cap.id}>
                      <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#64748b' }}>
                        {cap.numero}
                      </td>
                      <td style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.3 }}>
                        {cap.nome}
                      </td>
                      <td className="rpt-cff-cell-val">{fmtBRL(cap.totalComBdi)}</td>
                      <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#475569' }}>
                        {cap.pesoObra.toFixed(1).replace('.', ',')}%
                      </td>
                      {cap.meses.map(cel => (
                        <td key={cel.mesKey}>
                          {cel.valor > 0 ? (
                            <>
                              <div className="rpt-cff-cell-val">{fmtBRL(cel.valor)}</div>
                              <div className="rpt-cff-cell-pct">
                                {cel.percentualCapitulo.toFixed(1).replace('.', ',')}%
                              </div>
                            </>
                          ) : (
                            <div className="rpt-cff-zero">—</div>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}

                  {/* Total Mensal */}
                  <tr className="rpt-cff-total-mensal">
                    <td colSpan={2}>TOTAL MENSAL</td>
                    <td className="rpt-cff-cell-val">{fmtBRL(dados.totalComBdi)}</td>
                    <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                      {dados.totalComBdi > 0 ? '100,0%' : '0,0%'}
                    </td>
                    {dados.totaisMensais.map(tm => (
                      <td key={`tm-${tm.mesKey}`}>
                        <div className="rpt-cff-cell-val">{fmtBRL(tm.valor)}</div>
                        <div className="rpt-cff-cell-pct" style={{ color: '#334155', fontWeight: 600 }}>
                          {tm.percentual.toFixed(1).replace('.', ',')}%
                        </div>
                      </td>
                    ))}
                  </tr>

                  {/* Total Acumulado */}
                  <tr className="rpt-cff-total-acum">
                    <td colSpan={2}>TOTAL ACUMULADO</td>
                    <td className="rpt-cff-cell-val">{fmtBRL(dados.totalComBdi)}</td>
                    <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                      {dados.totalComBdi > 0 ? '100,0%' : '0,0%'}
                    </td>
                    {dados.totaisAcumulados.map(ta => (
                      <td key={`ta-${ta.mesKey}`}>
                        <div className="rpt-cff-cell-val">{fmtBRL(ta.valor)}</div>
                        <div className="rpt-cff-cell-pct" style={{ color: '#0f172a', fontWeight: 700 }}>
                          {ta.percentual.toFixed(1).replace('.', ',')}%
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Seção 2 — Curva S Compacta */}
          <div className="rpt-table-wrap" style={{ paddingTop: 0 }}>
            <div className="rpt-section-title">Curva S — Avanço Financeiro Acumulado</div>
            <CurvaSSvgClean pontos={dados.curvaSMensal} />
          </div>

          {/* Observações */}
          <div className="rpt-assinatura-bar">
            <div className="rpt-footer-box obs">
              <div className="rpt-footer-title">Notas Técnicas</div>
              <ul className="rpt-obs-lista">
                <li>
                  Os valores exibidos já incluem BDI de {dados.bdiPercentual.toFixed(2).replace('.', ',')}% e são distribuídos
                  proporcionalmente aos dias corridos de execução de cada tarefa dentro do respectivo mês calendário.
                </li>
                <li>
                  Eventuais diferenças de arredondamento de centavos são ajustadas automaticamente na última parcela de cada etapa,
                  garantindo fechamento em 100,0% do valor total do orçamento.
                </li>
                {dados.valorAjustadoProporcionalmente && (
                  <li>
                    Como parte das tarefas foi criada ou alterada manualmente sem vínculo direto com códigos do orçamento, os valores
                    foram conciliados proporcionalmente para fechar exatamente o total com BDI.
                  </li>
                )}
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
