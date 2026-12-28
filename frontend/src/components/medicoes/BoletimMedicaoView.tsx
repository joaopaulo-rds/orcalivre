// src/components/medicoes/BoletimMedicaoView.tsx
// Relatório imprimível A4 paisagem — Boletim de Medição de Obra 100% clean / white-label.

import type { EmpresaPerfil, MedicaoDetalheResponse } from '../../lib/api';
import RelatorioCabecalhoClean from '../relatorios/RelatorioCabecalhoClean';
import RelatorioAssinaturas from '../relatorios/RelatorioAssinaturas';
import { RELATORIO_CSS } from '../relatorios/relatorioStyles';
import {
  fmtBRL,
  formatarRodapeClean,
  type VersaoSinapiSimples,
  type VersaoGoinfraSimples,
} from '../relatorios/relatorioUtils';
import {
  formatarReferenciasBases,
  formatarLabelBase,
  corBadgeBaseLimpa,
} from '../../lib/baseOrigem';
import { exportarBoletimMedicaoExcel } from './medicaoExcel';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../../lib/pdfPrint';

export interface BoletimMedicaoViewProps {
  detalhe: MedicaoDetalheResponse;
  versaoSinapi: VersaoSinapiSimples | null;
  versaoGoinfra?: VersaoGoinfraSimples | null;
  empresa?: EmpresaPerfil | null;
  onVoltar: () => void;
  onNotificar?: (msg: string, tipo: 'ok' | 'erro') => void;
  seletorExtra?: React.ReactNode;
}

function fmtDataCurta(iso: string): string {
  const s = iso.slice(0, 10);
  const [ano, mes, dia] = s.split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function fmtPct(v: number, casas = 2): string {
  return `${v.toFixed(casas).replace('.', ',')}%`;
}

function fmtQtd(v: number): string {
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
}

const BM_CSS = `
  .rpt-wrap-landscape {
    max-width: 1240px;
  }
  .rpt-bm-periodo {
    margin: 0 36px 18px;
    padding: 9px 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    font-size: 12px;
    color: #334155;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .rpt-bm-status {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .05em;
    padding: 2px 8px;
    border-radius: 999px;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    color: #0f172a;
  }
  .rpt-bm-scroll {
    overflow-x: auto;
  }
  .rpt-bm-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }
  .rpt-bm-table thead tr {
    background: #f1f5f9;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #94a3b8;
  }
  .rpt-bm-table thead th {
    padding: 8px 7px;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: .04em;
    text-transform: uppercase;
    text-align: left;
    color: #0f172a;
    white-space: nowrap;
  }
  .rpt-bm-table thead th.right,
  .rpt-bm-table tbody td.right {
    text-align: right;
  }
  .rpt-bm-table thead th.center,
  .rpt-bm-table tbody td.center {
    text-align: center;
  }
  .rpt-bm-table tbody td {
    padding: 6px 7px;
    border-bottom: 1px solid #f1f5f9;
    color: #334155;
    vertical-align: middle;
  }
  .rpt-bm-cap td {
    background: #f1f5f9;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
    font-weight: 700;
    color: #0f172a;
    padding: 7px 7px;
  }
  .rpt-bm-mono {
    font-family: 'DM Mono', monospace;
    font-size: 10.5px;
    white-space: nowrap;
  }
  .rpt-bm-sub {
    display: block;
    font-family: 'DM Mono', monospace;
    font-size: 9px;
    color: #64748b;
    margin-top: 1px;
  }
  .rpt-bm-total td {
    background: #e2e8f0;
    border-top: 2px solid #0f172a;
    border-bottom: 2px solid #0f172a;
    font-weight: 700;
    color: #0f172a;
    padding: 9px 7px;
  }
  .rpt-bm-aditivo {
    display: inline-block;
    margin-left: 6px;
    font-size: 9px;
    font-weight: 700;
    color: #475569;
    border: 1px solid #94a3b8;
    background: #f8fafc;
    border-radius: 4px;
    padding: 1px 5px;
  }

  @media print {
    html, html.dark, body, .app, .main, .rpt-print-root, .rpt-scroll-container, .rpt-wrap {
      background: #ffffff !important;
      background-color: #ffffff !important;
      box-shadow: none !important;
      border: none !important;
    }
    .rpt-wrap-landscape {
      max-width: 100% !important;
      width: 100% !important;
    }
    .rpt-bm-periodo {
      margin: 0 0 10pt !important;
      padding: 6pt 10pt !important;
    }
    .rpt-bm-scroll {
      overflow: visible !important;
    }
    .rpt-bm-table {
      font-size: 7.5pt !important;
    }
    .rpt-bm-table thead th {
      padding: 5px 4px !important;
      font-size: 6.5pt !important;
    }
    .rpt-bm-table tbody td {
      padding: 4px 4px !important;
    }
    .rpt-bm-mono {
      font-size: 7pt !important;
    }
    .rpt-bm-sub {
      font-size: 6pt !important;
    }
  }
`;

export default function BoletimMedicaoView({
  detalhe,
  versaoSinapi,
  versaoGoinfra,
  empresa,
  onVoltar,
  onNotificar,
  seletorExtra,
}: BoletimMedicaoViewProps) {
  const { medicao, orcamento, resumo, capitulos } = detalhe;
  const hoje = new Date().toISOString();
  const areaM2 = orcamento.areaM2 ? Number(orcamento.areaM2) : null;
  const usaGoinfra = capitulos.some(c => c.itens.some(i => i.baseOrigem === 'GOINFRA'));
  const usaSinapi = capitulos.some(c => c.itens.some(i => !i.baseOrigem || i.baseOrigem === 'SINAPI' || i.baseOrigem === 'TCPO'));
  const refs = formatarReferenciasBases({
    orc: {
      desonerado: orcamento.desonerado,
      mesReferenceSinapi: orcamento.mesReferenceSinapi,
      anoReferenceSinapi: orcamento.anoReferenceSinapi,
      mesReferenceGoinfra: orcamento.mesReferenceGoinfra,
      anoReferenceGoinfra: orcamento.anoReferenceGoinfra,
      usaSinapi,
      usaGoinfra,
    },
    versaoSinapi,
    versaoGoinfra,
  });
  const sinapiStr = refs.texto;

  const periodoStr = `${fmtDataCurta(medicao.dataInicio)} a ${fmtDataCurta(medicao.dataFim)}`;

  function handleExportarExcel() {
    try {
      exportarBoletimMedicaoExcel(detalhe, sinapiStr, empresa);
      onNotificar?.('Excel do Boletim de Medição gerado com sucesso!', 'ok');
    } catch {
      onNotificar?.('Erro ao gerar o Excel do Boletim de Medição.', 'erro');
    }
  }

  return (
    <div className="rpt-print-root" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
      <style>{RELATORIO_CSS + BM_CSS}</style>

      {/* Barra de ações (não impressa) */}
      <div className="rpt-action-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={onVoltar} style={{ padding: '4px 10px' }}>
          ← Voltar
        </button>
        <div className="rpt-action-center">
          <span className="rpt-action-title">
            Boletim de Medição — {medicao.numero}ª Medição
          </span>
          <span style={{ fontSize: 12, color: '#64748b' }}>{orcamento.nome}</span>
          {orcamento.numeroOrcamento && (
            <span className="rpt-action-numero">{orcamento.numeroOrcamento}</span>
          )}
        </div>
        {seletorExtra}
        <button
          className="btn btn-ghost btn-sm"
          onClick={handleExportarExcel}
          style={{ padding: '4px 10px' }}
          title="Exportar Boletim de Medição (.xlsx)"
        >
          📊 Excel (.xlsx)
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={async () => {
            const res = await exportarPdfPagina({
              nomeArquivo: montarNomePdfOrcamento(orcamento, PDF_SUFIXOS.boletimMedicao(medicao.numero)),
              formato: 'A4',
              orientacao: 'landscape',
            });
            if (res.ok && res.filePath) {
              onNotificar?.('PDF do Boletim de Medição salvo com sucesso!', 'ok');
            } else if (!res.ok && !res.canceled && res.error) {
              onNotificar?.(res.error, 'erro');
            }
          }}
          style={{ padding: '4px 12px' }}
          title="Salvar PDF ou imprimir no formato A4 paisagem"
        >
          📄 PDF / Imprimir
        </button>
      </div>

      {/* Área rolável */}
      <div className="rpt-scroll-container" style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <div className="rpt-wrap rpt-wrap-landscape relatorio-papel-a4">
          <RelatorioCabecalhoClean
            empresa={empresa}
            tituloObra={orcamento.nome}
            tipoRelatorio={`Boletim de Medição — ${medicao.numero}ª Medição (${periodoStr})`}
            dataEmissaoIso={hoje}
            clienteNome={orcamento.cliente?.nome}
            areaM2={areaM2}
            sinapiStr={sinapiStr}
            referenciaLabel={refs.label}
            numeroOrcamento={orcamento.numeroOrcamento}
          />

          <div className="rpt-bm-periodo">
            <span>
              <strong>Período de referência:</strong> De {fmtDataCurta(medicao.dataInicio)} a{' '}
              {fmtDataCurta(medicao.dataFim)} · <strong>Descrição:</strong> {medicao.descricao}
            </span>
            <span className="rpt-bm-status">
              {medicao.status === 'FECHADA' ? 'Fechada' : 'Prévia em aberto'}
            </span>
          </div>

          {/* 4 Cards Resumo Clean */}
          <div className="rpt-resumo" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Valor Total Orçado</div>
              <div className="rpt-resumo-value">{fmtBRL(resumo.valorTotalOrcado)}</div>
              <div className="rpt-resumo-sub">
                Custo direto {fmtBRL(resumo.valorTotalOrcadoSemBdi)} · BDI {fmtPct(resumo.bdiPercentual)}
              </div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Acumulado Anterior</div>
              <div className="rpt-resumo-value">{fmtBRL(resumo.acumuladoAnteriorValor)}</div>
              <div className="rpt-resumo-sub">{fmtPct(resumo.acumuladoAnteriorPct)} do orçamento</div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Medido nesta Medição (a Receber)</div>
              <div className="rpt-resumo-value destaque">{fmtBRL(resumo.medidoAtualValor)}</div>
              <div className="rpt-resumo-sub">
                {fmtPct(resumo.medidoAtualPct)} · Sem BDI {fmtBRL(resumo.medidoAtualSemBdi)}
                {resumo.bdiPercentual > 0 ? ` + BDI ${fmtBRL(resumo.medidoAtualBdiValor)}` : ''}
              </div>
            </div>
            <div className="rpt-resumo-card">
              <div className="rpt-resumo-label">Saldo a Executar</div>
              <div className="rpt-resumo-value">{fmtBRL(resumo.saldoValor)}</div>
              <div className="rpt-resumo-sub">
                {fmtPct(resumo.saldoPct)} restante · Acum. {fmtPct(resumo.acumuladoTotalPct)}
              </div>
            </div>
          </div>

          {/* Planilha do Boletim */}
          <div className="rpt-table-wrap">
            <div className="rpt-section-title">Demonstrativo de Serviços Medidos (Previsto × Realizado)</div>
            <div className="rpt-bm-scroll">
              <table className="rpt-bm-table">
                <thead>
                  <tr>
                    <th style={{ width: 68 }}>Código</th>
                    <th>Descrição</th>
                    <th className="center" style={{ width: 48 }}>Unid.</th>
                    <th className="right" style={{ width: 76 }}>Qtd. Orç.</th>
                    <th className="right" style={{ width: 88 }}>Acum. Ant. (%)</th>
                    <th className="right" style={{ width: 108 }}>Medido Atual</th>
                    <th className="right" style={{ width: 106 }}>Valor a Receber</th>
                    <th className="right" style={{ width: 106 }}>Saldo (R$)</th>
                  </tr>
                </thead>
                <tbody>
                  {capitulos.map(cap => (
                    <FragmentCapitulo key={cap.id} cap={cap} />
                  ))}

                  <tr className="rpt-bm-total">
                    <td colSpan={4}>TOTAL DA MEDIÇÃO ({medicao.numero}ª)</td>
                    <td className="right rpt-bm-mono">{fmtPct(resumo.acumuladoAnteriorPct)}</td>
                    <td className="right rpt-bm-mono">{fmtPct(resumo.medidoAtualPct)}</td>
                    <td className="right rpt-bm-mono">{fmtBRL(resumo.medidoAtualValor)}</td>
                    <td className="right rpt-bm-mono">{fmtBRL(resumo.saldoValor)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {medicao.observacoes?.trim() && (
            <div className="rpt-assinatura-bar">
              <div className="rpt-footer-box obs">
                <div className="rpt-footer-title">Observações da Medição</div>
                <ul className="rpt-obs-lista">
                  {medicao.observacoes
                    .split('\n')
                    .map(l => l.trim())
                    .filter(Boolean)
                    .map((linha, idx) => (
                      <li key={idx}>{linha}</li>
                    ))}
                </ul>
              </div>
            </div>
          )}

          <RelatorioAssinaturas
            empresa={empresa}
            cliente={orcamento.cliente}
            dataEmissaoIso={hoje}
          />

          <div className="rpt-doc-line">
            {formatarRodapeClean(empresa, orcamento, hoje)}
          </div>
        </div>
      </div>
    </div>
  );
}

function FragmentCapitulo({
  cap,
}: {
  cap: MedicaoDetalheResponse['capitulos'][number];
}) {
  return (
    <>
      <tr className="rpt-bm-cap">
        <td className="rpt-bm-mono">{cap.codigo}</td>
        <td colSpan={3}>{cap.descricao}</td>
        <td className="right rpt-bm-mono">{fmtPct(cap.acumuladoAnteriorPct)}</td>
        <td className="right rpt-bm-mono">{fmtPct(cap.medidoAtualPct)}</td>
        <td className="right rpt-bm-mono">{fmtBRL(cap.medidoAtualValor)}</td>
        <td className="right rpt-bm-mono">{fmtBRL(cap.saldoValor)}</td>
      </tr>
      {cap.itens.map(it => (
        <tr key={it.orcamentoItemId}>
          <td className="rpt-bm-mono" style={{ color: '#64748b' }}>
            <div>{it.codigo || '—'}</div>
            {it.baseOrigem && (
              <span
                className="rpt-badge"
                style={{ ...corBadgeBaseLimpa(it.baseOrigem), fontSize: 7.5, padding: '0.5px 4px', display: 'inline-block', marginTop: 1 }}
              >
                {formatarLabelBase(it.baseOrigem)}
              </span>
            )}
          </td>
          <td style={{ color: '#0f172a', lineHeight: 1.3 }}>
            {it.descricao}
            {it.excedeOrcado && (
              <span className="rpt-bm-aditivo">
                Aditivo ({fmtPct(it.acumuladoTotalPct, 1)})
              </span>
            )}
          </td>
          <td className="center" style={{ color: '#64748b' }}>{it.unidade || '—'}</td>
          <td className="right rpt-bm-mono">{fmtQtd(it.quantidadeOrcada)}</td>
          <td className="right">
            <span className="rpt-bm-mono">{fmtPct(it.acumuladoAnteriorPct)}</span>
            <span className="rpt-bm-sub">{fmtBRL(it.acumuladoAnteriorValor)}</span>
          </td>
          <td className="right">
            <span className="rpt-bm-mono">{fmtQtd(it.quantidadeMedida)}</span>
            <span className="rpt-bm-sub">{fmtPct(it.percentualMedido)}</span>
          </td>
          <td className="right rpt-bm-mono" style={{ fontWeight: it.valorMedido > 0 ? 700 : 400, color: it.valorMedido > 0 ? '#0f172a' : '#94a3b8' }}>
            {fmtBRL(it.valorMedido)}
          </td>
          <td className="right">
            <span className="rpt-bm-mono">{fmtBRL(it.saldoValor)}</span>
            <span className="rpt-bm-sub">{fmtPct(it.saldoPct)}</span>
          </td>
        </tr>
      ))}
    </>
  );
}
