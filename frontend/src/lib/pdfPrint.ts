// src/lib/pdfPrint.ts
// Helper centralizado de nomenclatura, reset de tema dark e exportação PDF (Electron A4/A3/A2/A1 ou fallback navegador).

import type { AbaHistoricoCub } from '../types/cubHistorico';
import type { AbaIndicesEconomicos } from '../types/indicesEconomicos';
import { getDesktopBridge, type ExportarPdfResult, type PdfFormato, type PdfOrientacao } from './desktopBridge';
import { setPrintLightOverride } from './theme';

export type { PdfFormato, PdfOrientacao, ExportarPdfResult };

export const PDF_FORMATS_MM: Readonly<Record<PdfFormato, { w: number; h: number }>> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A2: { w: 420, h: 594 },
  A1: { w: 594, h: 841 },
};

export const PDF_SUFIXOS = {
  orcamentoAnalitico: 'OrcamentoAnalitico',
  resumoPorCapitulo: 'ResumoPorCapitulo',
  curvaAbc: 'CurvaABC',
  curvaAbcMateriais: 'CurvaABCMateriais',
  materialMaoObra: 'MaterialxMaodeObra',
  composicoesAbertas: 'ComposicoesAbertas',
  cronogramaFisicoFinanceiro: 'CronogramaFisicoFinanceiro',
  cronograma: 'Cronograma',
  dashboard: 'Dashboard',
  boletimMedicao: (numero: number): string => `BoletimMedicao${numero}`,
} as const;

const MAPA_ABAS_HISTORICO_CUB: Readonly<Record<AbaHistoricoCub, string>> = {
  evolucao: 'EvolucaoHistorica',
  inflacao: 'InflacaoMesAno',
  'mat-mo': 'MaterialxMaodeObra',
  insumos: 'MateriaisInsumos',
  ranking: 'RankingEstadual',
  reajuste: 'ReajustePeloCUB',
};

const MAPA_ABAS_INDICES: Readonly<Record<AbaIndicesEconomicos, string>> = {
  panorama: 'Panorama',
  'comparativo-cub': 'ComparativoCUB',
  matriz: 'MatrizSazonalidade',
  reajuste: 'Reajuste',
};

const DYNAMIC_STYLE_ID = 'ol-dynamic-page-size';

export function sanitizarPascalCase(texto: string): string {
  const semAcentos = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[/\\:*?"<>|]/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();

  if (!semAcentos) return '';

  return semAcentos
    .split(/\s+/)
    .filter(Boolean)
    .map((palavra) => {
      if (palavra.length > 1 && palavra === palavra.toUpperCase()) {
        return palavra;
      }
      return palavra.charAt(0).toUpperCase() + palavra.slice(1).toLowerCase();
    })
    .join('');
}

export function montarNomePdfOrcamento(
  orc: { cliente?: { nome?: string | null } | string | null; nome?: string | null } | null | undefined,
  sufixoRelatorio: string,
): string {
  const nomeCliente =
    typeof orc?.cliente === 'string'
      ? orc.cliente
      : orc?.cliente?.nome ?? null;
  const baseBruta = nomeCliente?.trim() || orc?.nome?.trim() || 'Orcamento';
  const base = sanitizarPascalCase(baseBruta) || 'Orcamento';
  return `${base}-${sufixoRelatorio}`;
}

export function montarNomePdfHistoricoCub(uf: string, aba: AbaHistoricoCub): string {
  const ufLimpa = (uf || 'BR').toUpperCase().replace(/[^A-Z]/g, '') || 'BR';
  const sufixoAba = MAPA_ABAS_HISTORICO_CUB[aba] ?? 'Historico';
  return `HistoricoCUB-${ufLimpa}-${sufixoAba}`;
}

export function montarNomePdfIndicesEconomicos(aba: AbaIndicesEconomicos): string {
  const sufixoAba = MAPA_ABAS_INDICES[aba] ?? 'Panorama';
  return `IndicesEconomicos-${sufixoAba}`;
}

interface PreparacaoOptions {
  nomeArquivo: string;
  formato: PdfFormato;
  orientacao: PdfOrientacao;
  margemMm?: number;
  margemBaseMm?: number;
}

function aguardarEstabilizacaoImpressao(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.setTimeout(() => {
          requestAnimationFrame(() => resolve());
        }, 120);
      });
    });
  });
}

function aplicarPreparacaoImpressao({
  nomeArquivo,
  formato,
  orientacao,
  margemMm = 7,
  margemBaseMm = 12,
}: PreparacaoOptions): () => void {
  const titleAnterior = document.title;
  document.title = nomeArquivo;

  const html = document.documentElement;
  const prevPaper = html.dataset.printPaper;
  const prevOrientacao = html.dataset.printOrientacao;
  html.dataset.printPaper = formato;
  html.dataset.printOrientacao = orientacao;

  setPrintLightOverride(true);

  const dim = PDF_FORMATS_MM[formato] ?? PDF_FORMATS_MM.A4;
  const widthMm = orientacao === 'landscape' ? dim.h : dim.w;
  const heightMm = orientacao === 'landscape' ? dim.w : dim.h;

  const existente = document.getElementById(DYNAMIC_STYLE_ID);
  if (existente) existente.remove();

  // Injetado no final do document.body para prevalecer sobre <style> dos componentes dentro de #root
  const styleEl = document.createElement('style');
  styleEl.id = DYNAMIC_STYLE_ID;
  styleEl.textContent = `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: ${margemMm}mm ${margemMm}mm ${margemBaseMm}mm ${margemMm}mm; } }`;
  document.body.appendChild(styleEl);

  let restaurado = false;
  return () => {
    if (restaurado) return;
    restaurado = true;
    document.title = titleAnterior;
    if (prevPaper === undefined) {
      delete html.dataset.printPaper;
    } else {
      html.dataset.printPaper = prevPaper;
    }
    if (prevOrientacao === undefined) {
      delete html.dataset.printOrientacao;
    } else {
      html.dataset.printOrientacao = prevOrientacao;
    }
    styleEl.remove();
    setPrintLightOverride(false);
  };
}

export async function imprimirPagina(opts: {
  nomeArquivo: string;
  formato?: PdfFormato;
  orientacao?: PdfOrientacao;
  margemMm?: number;
  margemBaseMm?: number;
}): Promise<void> {
  const restaurar = aplicarPreparacaoImpressao({
    nomeArquivo: opts.nomeArquivo,
    formato: opts.formato ?? 'A4',
    orientacao: opts.orientacao ?? 'portrait',
    margemMm: opts.margemMm ?? 7,
    margemBaseMm: opts.margemBaseMm ?? 12,
  });

  await aguardarEstabilizacaoImpressao();

  let timeoutId: number | undefined;
  const onAfterPrint = () => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    window.removeEventListener('afterprint', onAfterPrint);
    restaurar();
  };
  window.addEventListener('afterprint', onAfterPrint);
  // Fallback de segurança caso o navegador não dispare afterprint
  timeoutId = window.setTimeout(onAfterPrint, 60_000);

  try {
    window.print();
  } catch {
    onAfterPrint();
  }
}

export async function exportarPdfPagina(opts: {
  nomeArquivo: string;
  formato?: PdfFormato;
  orientacao?: PdfOrientacao;
  margemMm?: number;
  margemBaseMm?: number;
  rodapeTexto?: string;
}): Promise<ExportarPdfResult> {
  const formato = opts.formato ?? 'A4';
  const orientacao = opts.orientacao ?? 'portrait';
  const margemMm = opts.margemMm ?? 7;
  const margemBaseMm = opts.margemBaseMm ?? 12;
  const rodapeTexto = opts.rodapeTexto ?? opts.nomeArquivo.replace(/-/g, ' · ');
  const bridge = getDesktopBridge();

  if (bridge?.exportarPdfPagina) {
    const restaurar = aplicarPreparacaoImpressao({
      nomeArquivo: opts.nomeArquivo,
      formato,
      orientacao,
      margemMm,
      margemBaseMm,
    });
    try {
      await aguardarEstabilizacaoImpressao();
      return await bridge.exportarPdfPagina({
        nomeArquivo: opts.nomeArquivo,
        formato,
        orientacao,
        margemMm,
        margemBaseMm,
        rodapeTexto,
      });
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        error: err instanceof Error ? err.message : 'Erro ao exportar PDF.',
      };
    } finally {
      restaurar();
    }
  }

  await imprimirPagina({
    nomeArquivo: opts.nomeArquivo,
    formato,
    orientacao,
    margemMm,
    margemBaseMm,
  });
  return { ok: true, canceled: false, fallbackBrowser: true };
}

let guardCtrlPInstalado = false;

export function instalarGuardCtrlP(): void {
  if (typeof window === 'undefined' || guardCtrlPInstalado) return;
  guardCtrlPInstalado = true;

  window.addEventListener('beforeprint', () => {
    setPrintLightOverride(true);
  });
  window.addEventListener('afterprint', () => {
    setPrintLightOverride(false);
  });
}
