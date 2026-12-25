// frontend/src/components/cub-historico/cubHistoricoUtils.ts
// Utilitários de formatação, cores, rótulos e heatmaps do Histórico CUB & Materiais.

import type { CategoriaInsumoCub, ModalidadeMaoObraCub } from '../../types/cubHistorico';

export const MESES_CURTOS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const NOMES_UFS: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas',
  BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo',
  GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
  PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina',
  SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins', BR: 'Média Brasil',
};

// Paleta oficial OrçaLivre (azul-petróleo primeiro, sem roxo/índigo/blue-600)
export const CORES_SERIES = [
  '#0588A6',
  '#d97706',
  '#16a34a',
  '#025a6e',
  '#dc2626',
  '#64748b',
];

export const CORES_SERIES_DARK = [
  '#0598b8',
  '#f59e0b',
  '#22c55e',
  '#36adc6',
  '#f87171',
  '#94a3b8',
];

export function getCoresSeries(isDark: boolean): string[] {
  return isDark ? CORES_SERIES_DARK : CORES_SERIES;
}

export const COR_MATERIAL = '#0588A6';
export const COR_MAO_OBRA = '#d97706';
export const COR_DESP_ADM = '#64748b';
export const COR_EQUIP = '#16a34a';

export const LABELS_CATEGORIA_INSUMO: Record<CategoriaInsumoCub, string> = {
  MATERIAL: 'Materiais',
  MAO_DE_OBRA: 'Mão de Obra',
  DESPESA_ADMIN: 'Desp. Adm.',
  EQUIPAMENTO: 'Equipamento',
};

export const LABELS_MODALIDADE_MO: Record<ModalidadeMaoObraCub, string> = {
  SEM_ENCARGOS: 'Sem encargos (salário-hora puro)',
  COM_ENCARGOS: 'Com encargos (sem desoneração)',
  DESONERADO: 'Com encargos (desonerado)',
};

export function fmtBRL(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function fmtNum(v: number | null | undefined, casas = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

export function fmtPct(v: number | null | undefined, comSinal = false, casas = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sinal = comSinal && v > 0 ? '+' : '';
  return `${sinal}${v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })}%`;
}

export function fmtMesAno(ano: number | null | undefined, mes: number | null | undefined): string {
  if (!ano || !mes) return '—';
  return `${MESES_CURTOS[mes - 1] ?? mes}/${ano}`;
}

export function fmtPeriodoCurto(periodo: string | null | undefined): string {
  if (!periodo) return '—';
  const [ano, mes] = periodo.split('-');
  if (!mes) return ano;
  const m = parseInt(mes, 10);
  if (!m || m < 1 || m > 12) return periodo;
  return `${MESES_CURTOS[m - 1]}/${ano}`;
}

export function fmtPeriodoEixo(periodo: string): string {
  const parts = periodo.split('-');
  if (parts.length === 1) return parts[0];
  const m = parseInt(parts[1], 10);
  return `${MESES_CURTOS[m - 1] ?? parts[1]}/${parts[0].slice(-2)}`;
}

export interface ChartTheme {
  grid: string;
  axis: string;
  axisLine: string;
  text: string;
  refLine: string;
  cursorFill: string;
  tooltipBg: string;
  tooltipBorder: string;
}

export function getChartTheme(isDark: boolean): ChartTheme {
  if (isDark) {
    return {
      grid: '#243044',
      axis: '#94a3b8',
      axisLine: '#334155',
      text: '#cbd5e1',
      refLine: '#475569',
      cursorFill: 'rgba(148, 163, 184, 0.08)',
      tooltipBg: '#1e293b',
      tooltipBorder: '#334155',
    };
  }
  return {
    grid: '#e2e8f0',
    axis: '#64748b',
    axisLine: '#cbd5e1',
    text: '#334155',
    refLine: '#64748b',
    cursorFill: 'rgba(15, 23, 42, 0.04)',
    tooltipBg: '#ffffff',
    tooltipBorder: '#e2e8f0',
  };
}

/** Cor suave de fundo e texto para células de variação percentual em heatmaps. */
export function estiloHeatmapPct(pct: number | null | undefined, isDark = false): { bg: string; fg: string } {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return { bg: 'transparent', fg: isDark ? '#64748b' : '#94a3b8' };
  }
  if (isDark) {
    if (pct < -0.5) return { bg: 'rgba(22, 163, 74, 0.30)', fg: '#86efac' };
    if (pct < 0) return { bg: 'rgba(22, 163, 74, 0.16)', fg: '#4ade80' };
    if (pct === 0) return { bg: '#162032', fg: '#94a3b8' };
    if (pct <= 0.4) return { bg: 'rgba(5, 136, 166, 0.22)', fg: '#6cc4d6' };
    if (pct <= 0.8) return { bg: 'rgba(5, 136, 166, 0.36)', fg: '#a3dce8' };
    if (pct <= 1.5) return { bg: 'rgba(217, 119, 6, 0.28)', fg: '#fcd34d' };
    if (pct <= 2.5) return { bg: 'rgba(234, 88, 12, 0.32)', fg: '#fdba74' };
    return { bg: 'rgba(220, 38, 38, 0.34)', fg: '#fca5a5' };
  }
  if (pct < -0.5) return { bg: '#dcfce7', fg: '#166534' };
  if (pct < 0) return { bg: '#f0fdf4', fg: '#15803d' };
  if (pct === 0) return { bg: '#f8fafc', fg: '#475569' };
  if (pct <= 0.4) return { bg: '#e8f7fa', fg: '#025a6e' };
  if (pct <= 0.8) return { bg: '#d0eef4', fg: '#024d5e' };
  if (pct <= 1.5) return { bg: '#fef3c7', fg: '#92400e' };
  if (pct <= 2.5) return { bg: '#fed7aa', fg: '#9a3412' };
  return { bg: '#fecaca', fg: '#991b1b' };
}

/** Cor suave proporcional para células de valor R$ em heatmaps. */
export function estiloHeatmapValor(valor: number | null | undefined, min: number, max: number, isDark = false): { bg: string; fg: string } {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) {
    return { bg: 'transparent', fg: isDark ? '#64748b' : '#94a3b8' };
  }
  if (max <= min) return { bg: isDark ? '#162032' : '#f8fafc', fg: isDark ? '#e2e8f0' : '#0f172a' };
  const t = Math.max(0, Math.min(1, (valor - min) / (max - min)));
  if (isDark) {
    if (t < 0.2) return { bg: '#162032', fg: '#cbd5e1' };
    if (t < 0.4) return { bg: 'rgba(5, 136, 166, 0.20)', fg: '#a3dce8' };
    if (t < 0.6) return { bg: 'rgba(5, 136, 166, 0.34)', fg: '#d0eef4' };
    if (t < 0.8) return { bg: 'rgba(5, 136, 166, 0.50)', fg: '#e8f7fa' };
    return { bg: 'rgba(54, 173, 198, 0.62)', fg: '#ffffff' };
  }
  if (t < 0.2) return { bg: '#f8fafc', fg: '#334155' };
  if (t < 0.4) return { bg: '#e8f7fa', fg: '#025a6e' };
  if (t < 0.6) return { bg: '#d0eef4', fg: '#024d5e' };
  if (t < 0.8) return { bg: '#a3dce8', fg: '#013a47' };
  return { bg: '#6cc4d6', fg: '#013a47' };
}

export interface RechartsTooltipPayloadItem<T = Record<string, unknown>> {
  name?: string;
  value?: number | string | null;
  color?: string;
  dataKey?: string;
  payload?: T;
}

export interface RechartsTooltipProps<T = Record<string, unknown>> {
  active?: boolean;
  label?: string | number;
  payload?: RechartsTooltipPayloadItem<T>[];
}
