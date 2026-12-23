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

/** Cor suave de fundo e texto para células de variação percentual em heatmaps. */
export function estiloHeatmapPct(pct: number | null | undefined): { bg: string; fg: string } {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return { bg: 'transparent', fg: '#94a3b8' };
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
export function estiloHeatmapValor(valor: number | null | undefined, min: number, max: number): { bg: string; fg: string } {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) {
    return { bg: 'transparent', fg: '#94a3b8' };
  }
  if (max <= min) return { bg: '#f8fafc', fg: '#0f172a' };
  const t = Math.max(0, Math.min(1, (valor - min) / (max - min)));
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
