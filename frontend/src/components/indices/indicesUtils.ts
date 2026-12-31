// frontend/src/components/indices/indicesUtils.ts
// Utilitários de formatação, cores, tendências e atalhos para Índices Econômicos.

import type {
  PeriodoAtalhoIndice,
  SiglaIndice,
  TendenciaIndice,
} from '../../types/indicesEconomicos';

export {
  MESES_CURTOS,
  MESES_LONGOS,
  NOMES_UFS,
  fmtBRL,
  fmtNum,
  fmtPct,
  fmtPeriodoCurto,
  fmtPeriodoEixo,
  getChartTheme,
  estiloHeatmapPct,
  type RechartsTooltipProps,
} from '../cub-historico/cubHistoricoUtils';

export const ORDEM_SIGLAS: SiglaIndice[] = ['INCC-M', 'INCC-DI', 'IPCA', 'IGP-M'];

export const ATALHOS_PERIODO: Array<{ id: PeriodoAtalhoIndice; label: string }> = [
  { id: '2A', label: '2A' },
  { id: '5A', label: '5A' },
  { id: '10A', label: '10A' },
  { id: 'DESDE_2008', label: 'Desde 2008' },
];

export const CORES_INDICE_LIGHT: Record<SiglaIndice | 'CUB', string> = {
  'INCC-M': '#0588A6',
  'INCC-DI': '#025a6e',
  IPCA: '#d97706',
  'IGP-M': '#dc2626',
  CUB: '#16a34a',
};

export const CORES_INDICE_DARK: Record<SiglaIndice | 'CUB', string> = {
  'INCC-M': '#0598b8',
  'INCC-DI': '#36adc6',
  IPCA: '#f59e0b',
  'IGP-M': '#f87171',
  CUB: '#22c55e',
};

export function getCorIndice(sigla: SiglaIndice | 'CUB', isDark: boolean): string {
  return isDark ? CORES_INDICE_DARK[sigla] : CORES_INDICE_LIGHT[sigla];
}

export function infoTendencia(t: TendenciaIndice): {
  label: string;
  seta: string;
  bg: string;
  fg: string;
  border: string;
} {
  if (t === 'subindo') {
    return {
      label: 'Acelerando',
      seta: '▲',
      bg: 'var(--amber-bg)',
      fg: 'var(--amber-text)',
      border: 'var(--amber-border)',
    };
  }
  if (t === 'desacelerando') {
    return {
      label: 'Desacelerando',
      seta: '▼',
      bg: 'var(--green-bg)',
      fg: 'var(--green-text)',
      border: 'var(--green-border)',
    };
  }
  return {
    label: 'Estável',
    seta: '•',
    bg: 'var(--bg-subtle)',
    fg: 'var(--text-muted)',
    border: 'var(--border-color)',
  };
}

export function fmtDataSync(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const data = dt.toLocaleDateString('pt-BR');
  const hora = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${data} às ${hora}`;
}

export function fmtPp(v: number | null | undefined, comSinal = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sinal = comSinal && v > 0 ? '+' : '';
  return `${sinal}${v.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} p.p.`;
}
