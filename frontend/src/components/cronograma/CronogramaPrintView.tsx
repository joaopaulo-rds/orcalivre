// src/components/cronograma/CronogramaPrintView.tsx
// Layout de impressão unificado padrão MS Project (Tabela WBS + Gráfico de Gantt LADO A LADO na MESMA LINHA).
// Econômico de tinta, fundo 100% branco, suporta folhas A4, A3, A2 e A1 sempre em modo Retrato.

import type { EmpresaPerfil, Orcamento, OrcamentoDetalhe } from '../../lib/api';
import type { PdfFormato } from '../../lib/pdfPrint';
import RelatorioCabecalhoClean from '../relatorios/RelatorioCabecalhoClean';
import { RELATORIO_CSS } from '../relatorios/relatorioStyles';
import { formatarRodapeClean, type VersaoSinapiSimples, type VersaoGoinfraSimples } from '../relatorios/relatorioUtils';
import { formatarReferenciasBases } from '../../lib/baseOrigem';

export interface TarefaCronoPrintItem {
  _key: string;
  id?: string;
  nivel: number;
  parentId?: string | null;
  nome: string;
  dataInicio: string;
  dataFim: string;
  duracaoDias: string;
  percentConcluido: string;
  predecessoras: string;
  equipe: string | null;
  numeroDisplay: string;
}

export interface CurvaSPrintData {
  totalOrcamento: number;
  semanas: Array<{
    semana: string;
    planejado: number;
    realizado: number;
    pctPlanejado: number;
    pctRealizado: number;
  }>;
}

export interface CronogramaPrintViewProps {
  orcDetalhe?: OrcamentoDetalhe | null;
  orcResumo?: Orcamento | null;
  versaoSinapi: VersaoSinapiSimples | null;
  versaoGoinfra?: VersaoGoinfraSimples | null;
  empresa?: EmpresaPerfil | null;
  tarefas: TarefaCronoPrintItem[];
  colapsadosTabela: Set<string>;
  colapsadosGantt: Set<string>;
  expandirTodos: boolean;
  incluirCurvaS: boolean;
  curvaSData?: CurvaSPrintData | null;
  tamanhoFolha: PdfFormato;
}

interface EquipeMembro {
  funcao: string;
  quantidade: number;
}

interface MesTimeline {
  key: string;
  label: string;
  leftPct: number;
  widthPct: number;
}

const MESES_ABR = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MS_DIA = 86_400_000;

function parseEquipe(raw: string | null): EquipeMembro[] {
  if (!raw) return [];
  try {
    return JSON.parse(raw) as EquipeMembro[];
  } catch {
    return [];
  }
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function fmtDateCurta2(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y.slice(-2)}`;
}

function gerarTimelineMeses(minIso: string | null, maxIso: string | null): {
  startMs: number;
  endMs: number;
  totalMs: number;
  meses: MesTimeline[];
} {
  if (!minIso || !maxIso) {
    return { startMs: 0, endMs: MS_DIA, totalMs: MS_DIA, meses: [] };
  }
  const dMin = new Date(`${minIso.slice(0, 10)}T00:00:00`);
  const dMax = new Date(`${maxIso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dMin.getTime()) || Number.isNaN(dMax.getTime())) {
    return { startMs: 0, endMs: MS_DIA, totalMs: MS_DIA, meses: [] };
  }

  const start = new Date(dMin.getFullYear(), dMin.getMonth(), 1);
  const endExcl = new Date(dMax.getFullYear(), dMax.getMonth() + 1, 1);
  const startMs = start.getTime();
  const endMs = Math.max(startMs + MS_DIA, endExcl.getTime());
  const totalMs = endMs - startMs;

  const meses: MesTimeline[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor.getTime() < endMs) {
    const mStart = cursor.getTime();
    const prox = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const mEnd = Math.min(prox.getTime(), endMs);
    meses.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      label: `${MESES_ABR[cursor.getMonth()]}/${String(cursor.getFullYear()).slice(-2)}`,
      leftPct: ((mStart - startMs) / totalMs) * 100,
      widthPct: ((mEnd - mStart) / totalMs) * 100,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return { startMs, endMs, totalMs, meses };
}

function CurvaSEconomicaSvg({ curvaS }: { curvaS: CurvaSPrintData }) {
  const W = 900;
  const H = 200;
  const padL = 48;
  const padR = 24;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const pts = curvaS.semanas;
  if (pts.length === 0) return null;

  const n = pts.length;
  const xPos = (i: number) => padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yPos = (pct: number) => padT + plotH - (Math.min(100, Math.max(0, pct)) / 100) * plotH;

  const pathPlan = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.pctPlanejado).toFixed(1)}`)
    .join(' ');
  const pathReal = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.pctRealizado).toFixed(1)}`)
    .join(' ');

  const stepLabel = n > 10 ? Math.ceil(n / 10) : 1;

  return (
    <div className="cpv-curva-box">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', maxHeight: 220 }} role="img" aria-label="Curva S">
        {[0, 25, 50, 75, 100].map(pct => {
          const y = yPos(pct);
          return (
            <g key={pct}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke={pct === 0 ? '#94a3b8' : '#e2e8f0'}
                strokeWidth={pct === 0 ? 1.1 : 0.8}
              />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize={9.5} fill="#475569">
                {pct}%
              </text>
            </g>
          );
        })}

        <path d={pathPlan} fill="none" stroke="#0f172a" strokeWidth={2} strokeLinejoin="round" />
        <path d={pathReal} fill="none" stroke="#64748b" strokeWidth={1.8} strokeDasharray="5 3" strokeLinejoin="round" />

        {pts.map((p, i) => {
          const show = i === 0 || i === n - 1 || i % stepLabel === 0;
          if (!show) return null;
          const [, m, d] = p.semana.split('-');
          return (
            <text
              key={`${p.semana}-${i}`}
              x={xPos(i)}
              y={H - padB + 15}
              textAnchor="middle"
              fontSize={9}
              fill="#475569"
            >
              {`${d}/${m}`}
            </text>
          );
        })}
      </svg>

      <div className="cpv-curva-legend">
        <span className="cpv-curva-legend-item">
          <svg width={22} height={6} aria-hidden="true">
            <line x1={0} y1={3} x2={22} y2={3} stroke="#0f172a" strokeWidth={2} />
          </svg>
          Planejado acumulado (%)
        </span>
        <span className="cpv-curva-legend-item">
          <svg width={22} height={6} aria-hidden="true">
            <line x1={0} y1={3} x2={22} y2={3} stroke="#64748b" strokeWidth={1.8} strokeDasharray="5 3" />
          </svg>
          Realizado acumulado (%)
        </span>
      </div>
    </div>
  );
}

const PRINT_VIEW_CSS = `
  .crono-print-only {
    display: none;
  }

  @media print {
    .crono-screen-only {
      display: none !important;
    }
    .crono-print-only {
      display: block !important;
      background: #ffffff !important;
      color: #0f172a !important;
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      font-family: 'DM Sans', 'Segoe UI', Arial, sans-serif !important;
    }

    .cpv-resumo-grid {
      display: grid !important;
      grid-template-columns: repeat(6, 1fr) !important;
      gap: 6px !important;
      padding: 6px 0 6px !important;
    }
    .cpv-resumo-card {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 4px !important;
      padding: 4px 7px !important;
    }
    .cpv-resumo-label {
      font-size: 6pt !important;
      font-weight: 700 !important;
      text-transform: uppercase !important;
      letter-spacing: 0.04em !important;
      color: #64748b !important;
      margin-bottom: 1px !important;
    }
    .cpv-resumo-val {
      font-size: 8.5pt !important;
      font-weight: 700 !important;
      color: #0f172a !important;
      font-variant-numeric: tabular-nums !important;
    }

    .cpv-section {
      padding: 4px 0 6px !important;
      width: 100% !important;
    }
    .cpv-section-title {
      font-size: 7.5pt !important;
      font-weight: 700 !important;
      text-transform: uppercase !important;
      letter-spacing: 0.05em !important;
      color: #334155 !important;
      border-bottom: 1px solid #cbd5e1 !important;
      padding-bottom: 2px !important;
      margin-bottom: 5px !important;
    }

    /* Tabela unificada MS Project (WBS + Gantt LADO A LADO na mesma linha) */
    .cpv-unified-table {
      width: 100% !important;
      border-collapse: collapse !important;
      table-layout: fixed !important;
      font-size: 6.2pt !important;
      border: 1px solid #94a3b8 !important;
    }
    .cpv-unified-table thead {
      display: table-header-group !important;
    }
    .cpv-unified-table thead tr {
      background: #f1f5f9 !important;
      border-bottom: 1.5px solid #475569 !important;
    }
    .cpv-unified-table th {
      padding: 3px 3px !important;
      text-align: left !important;
      font-size: 5.8pt !important;
      font-weight: 700 !important;
      text-transform: uppercase !important;
      color: #0f172a !important;
      border-right: 1px solid #cbd5e1 !important;
      white-space: nowrap !important;
      overflow: hidden !important;
    }
    .cpv-unified-table th.center,
    .cpv-unified-table td.center {
      text-align: center !important;
    }
    .cpv-unified-table th.cpv-gantt-th {
      padding: 0 !important;
      border-right: none !important;
      vertical-align: middle !important;
    }
    .cpv-timeline-header {
      position: relative !important;
      width: 100% !important;
      height: 16px !important;
      background: #f1f5f9 !important;
    }
    .cpv-timeline-mes {
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      border-left: 1px solid #cbd5e1 !important;
      font-size: 5.4pt !important;
      font-weight: 700 !important;
      color: #0f172a !important;
      text-transform: none !important;
      overflow: hidden !important;
      white-space: nowrap !important;
    }
    .cpv-timeline-mes:first-child {
      border-left: none !important;
    }

    .cpv-unified-table tbody tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .cpv-unified-table td {
      padding: 2px 3px !important;
      border-bottom: 1px solid #e2e8f0 !important;
      border-right: 1px solid #e2e8f0 !important;
      color: #1e293b !important;
      vertical-align: middle !important;
      line-height: 1.18 !important;
      font-variant-numeric: tabular-nums !important;
    }
    .cpv-unified-table td.cpv-desc-cell {
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      white-space: nowrap !important;
    }
    .cpv-row-cap td {
      background: #f1f5f9 !important;
      font-weight: 700 !important;
      color: #0f172a !important;
      border-top: 1px solid #94a3b8 !important;
      border-bottom: 1px solid #cbd5e1 !important;
    }

    .cpv-gantt-cell {
      padding: 0 !important;
      border-right: none !important;
      position: relative !important;
      height: 13px !important;
      background: #ffffff !important;
    }
    .cpv-row-cap .cpv-gantt-cell {
      background: #f8fafc !important;
    }
    .cpv-gantt-track {
      position: relative !important;
      width: 100% !important;
      height: 100% !important;
      min-height: 13px !important;
    }
    .cpv-gantt-gridline {
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
      width: 1px !important;
      background: #e2e8f0 !important;
    }
    .cpv-gantt-bar-cap {
      position: absolute !important;
      top: 50% !important;
      transform: translateY(-50%) !important;
      height: 7px !important;
      background: #e2e8f0 !important;
      border: 1px solid #334155 !important;
      border-radius: 1px !important;
      overflow: hidden !important;
    }
    .cpv-gantt-bar-cap-fill {
      height: 100% !important;
      background: #94a3b8 !important;
    }
    .cpv-gantt-bar-sub {
      position: absolute !important;
      top: 50% !important;
      transform: translateY(-50%) !important;
      height: 6px !important;
      background: #ffffff !important;
      border: 1px solid #64748b !important;
      border-radius: 1px !important;
      overflow: hidden !important;
    }
    .cpv-gantt-bar-sub-fill {
      height: 100% !important;
      background: #94a3b8 !important;
    }
    .cpv-gantt-pct {
      position: absolute !important;
      top: 50% !important;
      transform: translateY(-50%) !important;
      font-size: 4.8pt !important;
      font-weight: 700 !important;
      color: #0f172a !important;
      white-space: nowrap !important;
    }

    /* Curva S opcional */
    .cpv-curva-box {
      border: 1px solid #cbd5e1 !important;
      border-radius: 4px !important;
      padding: 8px 10px !important;
      background: #ffffff !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .cpv-curva-legend {
      display: flex !important;
      justify-content: center !important;
      gap: 20px !important;
      margin-top: 6px !important;
      font-size: 7.5pt !important;
      color: #334155 !important;
    }
    .cpv-curva-legend-item {
      display: inline-flex !important;
      align-items: center !important;
      gap: 6px !important;
    }

    /* Densidade compacta automática quando há muitas tarefas */
    .cpv-unified-table.cpv-compact td {
      padding: 1.5px 3px !important;
    }
    .cpv-unified-table.cpv-compact .cpv-gantt-cell,
    .cpv-unified-table.cpv-compact .cpv-gantt-track {
      height: 10.5px !important;
      min-height: 10.5px !important;
    }

    /* Escala proporcional para folhas A3 / A2 / A1 (sempre Retrato) */
    html[data-print-paper="A3"] .cpv-unified-table { font-size: 7.2pt !important; }
    html[data-print-paper="A3"] .cpv-unified-table th { font-size: 6.5pt !important; padding: 4px 4px !important; }
    html[data-print-paper="A3"] .cpv-timeline-header { height: 20px !important; }
    html[data-print-paper="A3"] .cpv-timeline-mes { font-size: 6.4pt !important; }
    html[data-print-paper="A3"] .cpv-unified-table td { padding: 2.5px 4px !important; }
    html[data-print-paper="A3"] .cpv-gantt-cell,
    html[data-print-paper="A3"] .cpv-gantt-track { height: 15px !important; min-height: 15px !important; }
    html[data-print-paper="A3"] .cpv-gantt-bar-cap { height: 9px !important; }
    html[data-print-paper="A3"] .cpv-gantt-bar-sub { height: 8px !important; }
    html[data-print-paper="A3"] .cpv-gantt-pct { font-size: 5.8pt !important; }
    html[data-print-paper="A3"] .cpv-resumo-val { font-size: 9.5pt !important; }

    html[data-print-paper="A2"] .cpv-unified-table { font-size: 8.6pt !important; }
    html[data-print-paper="A2"] .cpv-unified-table th { font-size: 7.6pt !important; padding: 5px 5px !important; }
    html[data-print-paper="A2"] .cpv-timeline-header { height: 24px !important; }
    html[data-print-paper="A2"] .cpv-timeline-mes { font-size: 7.4pt !important; }
    html[data-print-paper="A2"] .cpv-unified-table td { padding: 3px 5px !important; }
    html[data-print-paper="A2"] .cpv-gantt-cell,
    html[data-print-paper="A2"] .cpv-gantt-track { height: 17px !important; min-height: 17px !important; }
    html[data-print-paper="A2"] .cpv-unified-table.cpv-compact td { padding: 1.8px 5px !important; }
    html[data-print-paper="A2"] .cpv-unified-table.cpv-compact .cpv-gantt-cell,
    html[data-print-paper="A2"] .cpv-unified-table.cpv-compact .cpv-gantt-track { height: 13px !important; min-height: 13px !important; }
    html[data-print-paper="A2"] .cpv-gantt-bar-cap { height: 10px !important; }
    html[data-print-paper="A2"] .cpv-gantt-bar-sub { height: 8.5px !important; }
    html[data-print-paper="A2"] .cpv-gantt-pct { font-size: 6.6pt !important; }
    html[data-print-paper="A2"] .cpv-resumo-val { font-size: 11pt !important; }

    html[data-print-paper="A1"] .cpv-unified-table { font-size: 10.2pt !important; }
    html[data-print-paper="A1"] .cpv-unified-table th { font-size: 9pt !important; padding: 6px 6px !important; }
    html[data-print-paper="A1"] .cpv-timeline-header { height: 28px !important; }
    html[data-print-paper="A1"] .cpv-timeline-mes { font-size: 8.6pt !important; }
    html[data-print-paper="A1"] .cpv-unified-table td { padding: 4px 6px !important; }
    html[data-print-paper="A1"] .cpv-gantt-cell,
    html[data-print-paper="A1"] .cpv-gantt-track { height: 20px !important; min-height: 20px !important; }
    html[data-print-paper="A1"] .cpv-unified-table.cpv-compact td { padding: 2.5px 6px !important; }
    html[data-print-paper="A1"] .cpv-unified-table.cpv-compact .cpv-gantt-cell,
    html[data-print-paper="A1"] .cpv-unified-table.cpv-compact .cpv-gantt-track { height: 16px !important; min-height: 16px !important; }
    html[data-print-paper="A1"] .cpv-gantt-bar-cap { height: 12px !important; }
    html[data-print-paper="A1"] .cpv-gantt-bar-sub { height: 10px !important; }
    html[data-print-paper="A1"] .cpv-gantt-pct { font-size: 7.8pt !important; }
    html[data-print-paper="A1"] .cpv-resumo-val { font-size: 13pt !important; }
  }
`;

export default function CronogramaPrintView({
  orcDetalhe,
  orcResumo,
  versaoSinapi,
  versaoGoinfra,
  empresa,
  tarefas,
  colapsadosTabela,
  colapsadosGantt: _colapsadosGantt,
  expandirTodos,
  incluirCurvaS,
  curvaSData,
  tamanhoFolha,
}: CronogramaPrintViewProps) {
  const hoje = new Date().toISOString();
  const tituloObra = orcDetalhe?.nome ?? orcResumo?.nome ?? 'Cronograma de Obra';
  const clienteNome = orcDetalhe?.cliente?.nome ?? orcResumo?.cliente?.nome ?? null;
  const areaM2 = orcDetalhe?.areaM2
    ? Number(orcDetalhe.areaM2)
    : orcResumo?.areaM2
      ? Number(orcResumo.areaM2)
      : null;
  const numeroOrcamento = orcDetalhe?.numeroOrcamento ?? orcResumo?.numeroOrcamento ?? null;
  const refs = formatarReferenciasBases({
    orc: orcDetalhe ?? orcResumo ?? null,
    versaoSinapi,
    versaoGoinfra,
  });
  const sinapiStr = refs.texto;

  const keyPorId = new Map<string, string>();
  for (const t of tarefas) {
    if (t.id) keyPorId.set(t.id, t._key);
  }

  const tarefasVisiveis = expandirTodos
    ? tarefas
    : tarefas.filter(t => {
        if (t.nivel === 1) return true;
        const paiKey = t.parentId ? keyPorId.get(t.parentId) ?? t.parentId : '';
        return !colapsadosTabela.has(paiKey);
      });

  const filhas = tarefas.filter(t => t.nivel === 2);
  const todasDatas = tarefas
    .flatMap(t => [t.dataInicio, t.dataFim])
    .filter(Boolean);
  const dataMin = todasDatas.length ? todasDatas.reduce((a, b) => (a < b ? a : b)) : null;
  const dataMax = todasDatas.length ? todasDatas.reduce((a, b) => (a > b ? a : b)) : null;
  const diasTotais =
    dataMin && dataMax
      ? Math.max(1, Math.ceil((new Date(`${dataMax.slice(0, 10)}T00:00:00`).getTime() - new Date(`${dataMin.slice(0, 10)}T00:00:00`).getTime()) / MS_DIA) + 1)
      : null;
  const pctMedio = filhas.length
    ? Math.round(filhas.reduce((acc, t) => acc + (Number(t.percentConcluido) || 0), 0) / filhas.length)
    : 0;
  const picoEquipe = filhas.reduce((max, t) => {
    const eq = parseEquipe(t.equipe);
    return Math.max(max, eq.reduce((s, m) => s + m.quantidade, 0));
  }, 0);

  const timeline = gerarTimelineMeses(dataMin, dataMax);
  const isCompact = tarefasVisiveis.length > 55;
  const descWidthPct = tamanhoFolha === 'A4' ? '24%' : '25%';
  const ganttWidthPct = tamanhoFolha === 'A4' ? '55.5%' : '54.5%';

  return (
    <div className="crono-print-only">
      <style>{RELATORIO_CSS + PRINT_VIEW_CSS}</style>

      <RelatorioCabecalhoClean
        empresa={empresa}
        tituloObra={tituloObra}
        tipoRelatorio={`Cronograma de Obra (WBS + Gantt) — Folha ${tamanhoFolha} Retrato`}
        dataEmissaoIso={hoje}
        clienteNome={clienteNome}
        areaM2={areaM2}
        sinapiStr={sinapiStr}
        referenciaLabel={refs.label}
        numeroOrcamento={numeroOrcamento}
      />

      <div className="cpv-resumo-grid">
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Início da Obra</div>
          <div className="cpv-resumo-val">{dataMin ? fmtDate(dataMin) : '—'}</div>
        </div>
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Término Previsto</div>
          <div className="cpv-resumo-val">{dataMax ? fmtDate(dataMax) : '—'}</div>
        </div>
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Duração Total</div>
          <div className="cpv-resumo-val">{diasTotais ? `${diasTotais} dias` : '—'}</div>
        </div>
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Total de Tarefas</div>
          <div className="cpv-resumo-val">{filhas.length}</div>
        </div>
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Pico de Equipe</div>
          <div className="cpv-resumo-val">{picoEquipe ? `${picoEquipe} prof.` : '—'}</div>
        </div>
        <div className="cpv-resumo-card">
          <div className="cpv-resumo-label">Progresso Geral</div>
          <div className="cpv-resumo-val">{pctMedio}%</div>
        </div>
      </div>

      {/* Tabela unificada MS Project: Planilha WBS + Gráfico de Gantt na mesma linha */}
      <div className="cpv-section">
        <div className="cpv-section-title">
          Planilha WBS e Gráfico de Gantt ({timeline.meses.length} {timeline.meses.length === 1 ? 'mês' : 'meses'} · modo econômico)
        </div>
        <table className={`cpv-unified-table${isCompact ? ' cpv-compact' : ''}`}>
          <colgroup>
            <col style={{ width: '3.5%' }} />
            <col style={{ width: descWidthPct }} />
            <col style={{ width: '5.5%' }} />
            <col style={{ width: '5.5%' }} />
            <col style={{ width: '3%' }} />
            <col style={{ width: '3%' }} />
            <col style={{ width: ganttWidthPct }} />
          </colgroup>
          <thead>
            <tr>
              <th className="center">Nº</th>
              <th>Descrição da Atividade</th>
              <th className="center">Início</th>
              <th className="center">Fim</th>
              <th className="center">Dias</th>
              <th className="center">%</th>
              <th className="cpv-gantt-th">
                <div className="cpv-timeline-header">
                  {timeline.meses.map((mes) => (
                    <div
                      key={mes.key}
                      className="cpv-timeline-mes"
                      style={{ left: `${mes.leftPct.toFixed(3)}%`, width: `${mes.widthPct.toFixed(3)}%` }}
                    >
                      {mes.label}
                    </div>
                  ))}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {tarefasVisiveis.map(t => {
              const isCap = t.nivel === 1;
              const pct = Math.min(100, Math.max(0, Number(t.percentConcluido) || 0));
              const hasDates = Boolean(t.dataInicio && t.dataFim && timeline.meses.length > 0);
              let leftPct = 0;
              let widthPct = 0;
              if (hasDates) {
                const startMs = new Date(`${t.dataInicio.slice(0, 10)}T00:00:00`).getTime();
                const endMs = new Date(`${t.dataFim.slice(0, 10)}T00:00:00`).getTime();
                if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
                  const durMs = Math.max(MS_DIA, endMs - startMs + MS_DIA);
                  leftPct = Math.max(0, Math.min(100, ((startMs - timeline.startMs) / timeline.totalMs) * 100));
                  widthPct = Math.max(0.6, Math.min(100 - leftPct, (durMs / timeline.totalMs) * 100));
                }
              }

              return (
                <tr key={t._key} className={isCap ? 'cpv-row-cap' : undefined}>
                  <td className="center">{t.numeroDisplay}</td>
                  <td className="cpv-desc-cell" style={{ paddingLeft: isCap ? 3 : 10 }} title={t.nome}>
                    {t.nome}
                  </td>
                  <td className="center">{fmtDateCurta2(t.dataInicio)}</td>
                  <td className="center">{fmtDateCurta2(t.dataFim)}</td>
                  <td className="center">{t.duracaoDias || '—'}</td>
                  <td className="center">{pct}%</td>
                  <td className="cpv-gantt-cell">
                    <div className="cpv-gantt-track">
                      {timeline.meses.slice(1).map(mes => (
                        <div
                          key={`gl-${mes.key}`}
                          className="cpv-gantt-gridline"
                          style={{ left: `${mes.leftPct.toFixed(3)}%` }}
                        />
                      ))}
                      {hasDates && widthPct > 0 && (
                        <>
                          <div
                            className={isCap ? 'cpv-gantt-bar-cap' : 'cpv-gantt-bar-sub'}
                            style={{ left: `${leftPct.toFixed(3)}%`, width: `${widthPct.toFixed(3)}%` }}
                          >
                            {pct > 0 && (
                              <div
                                className={isCap ? 'cpv-gantt-bar-cap-fill' : 'cpv-gantt-bar-sub-fill'}
                                style={{ width: `${pct}%` }}
                              />
                            )}
                          </div>
                          {pct > 0 && (
                            <span
                              className="cpv-gantt-pct"
                              style={
                                leftPct + widthPct < 93
                                  ? { left: `calc(${(leftPct + widthPct).toFixed(2)}% + 3px)` }
                                  : { right: `calc(${(100 - leftPct).toFixed(2)}% + 3px)` }
                              }
                            >
                              {pct}%
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Curva S (opcional) */}
      {incluirCurvaS && curvaSData && curvaSData.semanas.length > 0 && (
        <div className="cpv-section">
          <div className="cpv-section-title">Curva S — Avanço Financeiro Acumulado</div>
          <CurvaSEconomicaSvg curvaS={curvaSData} />
        </div>
      )}

      <div className="rpt-doc-line" style={{ marginTop: 10 }}>
        {formatarRodapeClean(empresa, { numeroOrcamento }, hoje)}
      </div>
    </div>
  );
}
