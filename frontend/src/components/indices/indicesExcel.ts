// frontend/src/components/indices/indicesExcel.ts
// Exportadores Excel (.xlsx) dedicados para cada uma das 4 abas de Índices Econômicos.

import * as XLSX from 'xlsx';
import type { EmpresaPerfil } from '../../lib/api';
import { formatarDocumentoPerfil, formatarRegistroProfissional } from '../../hooks/useEmpresaPerfil';
import type {
  MatrizIndiceResponse,
  ReajusteIndicesResponse,
  ResumoIndicesResponse,
  SerieIndicesResponse,
} from '../../types/indicesEconomicos';
import { MESES_CURTOS, fmtPeriodoCurto } from './indicesUtils';

type Cell = string | number | null | undefined;

const FMT_BRL = '"R$" #,##0.00';
const FMT_PCT = '0.00"%"';
const FMT_FATOR = '0.000000';

function adicionarCabecalhoEmpresa(
  rows: Cell[][],
  titulo: string,
  subtitulo: string,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  rows.push([titulo]);
  rows.push([subtitulo]);
  const metaEmpresa = [
    empresa?.nome?.trim(),
    formatarDocumentoPerfil(empresa),
    formatarRegistroProfissional(empresa),
  ]
    .filter(Boolean)
    .join(' · ');
  if (metaEmpresa) rows.push(['Emitente', metaEmpresa]);
  rows.push(['Gerado em', new Date().toLocaleDateString('pt-BR')]);
  rows.push([]);
}

function aplicarLarguras(ws: XLSX.WorkSheet, widths: number[]) {
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function formatarColunas(
  ws: XLSX.WorkSheet,
  rIni1: number,
  rFim1: number,
  mapa: Record<number, string>,
) {
  for (let r = rIni1; r <= rFim1; r++) {
    for (const [cStr, fmt] of Object.entries(mapa)) {
      const cell = ws[XLSX.utils.encode_cell({ c: Number(cStr), r: r - 1 })] as
        | XLSX.CellObject
        | undefined;
      if (cell && cell.t === 'n') cell.z = fmt;
    }
  }
}

export function exportarPanoramaIndicesExcel(
  resumo: ResumoIndicesResponse | undefined,
  serie: SerieIndicesResponse | undefined,
  modoGrafico: 'base100' | '12m',
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();
  const aIni = serie?.anoInicio ?? 2008;
  const aFim = serie?.anoFim ?? new Date().getUTCFullYear();

  // Aba 1: Resumo KPIs
  const rKpi: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rKpi,
    'ÍNDICES ECONÔMICOS — PANORAMA E EVOLUÇÃO',
    `Período: ${aIni}–${aFim} · Fonte: Banco Central do Brasil (SGS — FGV/IBGE)`,
    empresa,
  );
  rKpi.push([
    'Índice',
    'Nome',
    'Fonte',
    'Série BCB SGS',
    'Último Mês Ref.',
    'Var. Mensal (%)',
    'Acum. Ano YTD (%)',
    'Últimos 12M (%)',
    'Nº Índice (Base 100)',
    'Tendência',
  ]);
  const iniKpi = rKpi.length + 1;
  for (const ind of resumo?.indices ?? []) {
    rKpi.push([
      ind.sigla,
      ind.nome,
      ind.fonte,
      ind.serieCodigo,
      fmtPeriodoCurto(ind.ultimoPeriodo),
      ind.variacaoMensal,
      ind.variacaoYtd,
      ind.variacao12m,
      ind.numeroIndice,
      ind.tendencia === 'subindo'
        ? 'Acelerando'
        : ind.tendencia === 'desacelerando'
          ? 'Desacelerando'
          : 'Estável',
    ]);
  }
  const wsKpi = XLSX.utils.aoa_to_sheet(rKpi);
  formatarColunas(wsKpi, iniKpi, rKpi.length, {
    5: FMT_PCT,
    6: FMT_PCT,
    7: FMT_PCT,
    8: '0.0000',
  });
  aplicarLarguras(wsKpi, [10, 18, 12, 14, 15, 15, 17, 16, 19, 14]);
  XLSX.utils.book_append_sheet(wb, wsKpi, 'Resumo KPIs');

  // Aba 2: Série Histórica
  if (serie && serie.series.length > 0) {
    const periodosSet = new Set<string>();
    const lookup = new Map<string, Map<string, number | null>>();
    for (const s of serie.series) {
      const mp = new Map<string, number | null>();
      for (const p of s.pontos) {
        periodosSet.add(p.periodo);
        mp.set(p.periodo, modoGrafico === 'base100' ? p.indiceBase100Periodo : p.variacao12m);
      }
      lookup.set(s.sigla, mp);
    }
    const periodos = [...periodosSet].sort();
    const rSerie: Cell[][] = [
      [
        'Período',
        ...serie.series.map((s) =>
          modoGrafico === 'base100' ? `${s.sigla} (Base 100)` : `${s.sigla} (12M %)`,
        ),
      ],
    ];
    for (const per of periodos) {
      rSerie.push([
        fmtPeriodoCurto(per),
        ...serie.series.map((s) => lookup.get(s.sigla)?.get(per) ?? null),
      ]);
    }
    const wsSerie = XLSX.utils.aoa_to_sheet(rSerie);
    const fmtCols: Record<number, string> = {};
    for (let i = 0; i < serie.series.length; i++) {
      fmtCols[i + 1] = modoGrafico === 'base100' ? '0.00' : FMT_PCT;
    }
    formatarColunas(wsSerie, 2, rSerie.length, fmtCols);
    aplicarLarguras(wsSerie, [13, ...serie.series.map(() => 18)]);
    XLSX.utils.book_append_sheet(wb, wsSerie, 'Série Histórica');
  }

  XLSX.writeFile(wb, `Indices_Economicos_Panorama_${aIni}_${aFim}.xlsx`);
}

export function exportarComparativoCubExcel(
  serie: SerieIndicesResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();
  const uf = serie.cub?.estado ?? 'BR';
  const proj = serie.cub?.projeto ?? 'R1-N';

  // Aba 1: Spreads vs CUB
  const rSpread: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rSpread,
    `COMPARATIVO CUB ${uf} (${proj}) × ÍNDICES ECONÔMICOS`,
    `Período: ${serie.anoInicio}–${serie.anoFim} · Modalidade CUB: ${serie.cub?.desonerado ? 'Com desoneração' : 'Sem desoneração'}`,
    empresa,
  );
  rSpread.push([
    'Índice',
    'Início Interseção',
    'Fim Interseção',
    `CUB ${uf} Acum. (%)`,
    'Índice Acum. (%)',
    'Spread (p.p.)',
  ]);
  const iniS = rSpread.length + 1;
  for (const sp of serie.spreads) {
    rSpread.push([
      sp.sigla,
      fmtPeriodoCurto(sp.periodoInicio),
      fmtPeriodoCurto(sp.periodoFim),
      sp.cubAcumuladoPct,
      sp.indiceAcumuladoPct,
      sp.spreadPp,
    ]);
  }
  const wsSpread = XLSX.utils.aoa_to_sheet(rSpread);
  formatarColunas(wsSpread, iniS, rSpread.length, {
    3: FMT_PCT,
    4: FMT_PCT,
    5: '0.00',
  });
  aplicarLarguras(wsSpread, [12, 16, 16, 18, 17, 15]);
  XLSX.utils.book_append_sheet(wb, wsSpread, 'Spreads vs CUB');

  // Aba 2: Série Comparativa (Base 100 e 12M)
  const periodosSet = new Set<string>();
  const cubMap = new Map<string, { b100: number; v12m: number | null; val: number }>();
  if (serie.cub) {
    for (const p of serie.cub.pontos) {
      periodosSet.add(p.periodo);
      cubMap.set(p.periodo, { b100: p.indiceBase100Periodo, v12m: p.var12mPct, val: p.cubTotal });
    }
  }
  const indMaps = new Map<string, Map<string, { b100: number; v12m: number | null }>>();
  for (const s of serie.series) {
    const mp = new Map<string, { b100: number; v12m: number | null }>();
    for (const p of s.pontos) {
      periodosSet.add(p.periodo);
      mp.set(p.periodo, { b100: p.indiceBase100Periodo, v12m: p.variacao12m });
    }
    indMaps.set(s.sigla, mp);
  }
  const periodos = [...periodosSet].sort();
  const rComp: Cell[][] = [
    [
      'Período',
      `CUB ${uf} (R$/m²)`,
      `CUB ${uf} (Base 100)`,
      ...serie.series.map((s) => `${s.sigla} (Base 100)`),
      `CUB ${uf} (12M %)`,
      ...serie.series.map((s) => `${s.sigla} (12M %)`),
    ],
  ];
  for (const per of periodos) {
    const c = cubMap.get(per);
    rComp.push([
      fmtPeriodoCurto(per),
      c?.val ?? null,
      c?.b100 ?? null,
      ...serie.series.map((s) => indMaps.get(s.sigla)?.get(per)?.b100 ?? null),
      c?.v12m ?? null,
      ...serie.series.map((s) => indMaps.get(s.sigla)?.get(per)?.v12m ?? null),
    ]);
  }
  const wsComp = XLSX.utils.aoa_to_sheet(rComp);
  const fmtComp: Record<number, string> = { 1: FMT_BRL, 2: '0.00' };
  const nInd = serie.series.length;
  for (let i = 0; i < nInd; i++) fmtComp[3 + i] = '0.00';
  fmtComp[3 + nInd] = FMT_PCT;
  for (let i = 0; i < nInd; i++) fmtComp[4 + nInd + i] = FMT_PCT;
  formatarColunas(wsComp, 2, rComp.length, fmtComp);
  aplicarLarguras(wsComp, [12, 16, 16, ...Array(nInd).fill(15), 15, ...Array(nInd).fill(14)]);
  XLSX.utils.book_append_sheet(wb, wsComp, 'Série Comparativa');

  XLSX.writeFile(wb, `Indices_vs_CUB_${uf}_${proj}.xlsx`);
}

export function exportarMatrizIndiceExcel(
  matriz: MatrizIndiceResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();

  // Aba 1: Matriz Mês × Ano
  const rMat: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rMat,
    `MATRIZ MÊS × ANO — ${matriz.nome}`,
    `Fonte: ${matriz.fonte} (SGS ${matriz.serieCodigo}) · Variação mensal (%) e acumulado anual`,
    empresa,
  );
  rMat.push(['Ano', ...MESES_CURTOS, 'Acum. Ano (%)', 'Parcial']);
  const iniMat = rMat.length + 1;
  for (const linha of [...matriz.matrizMesAno].reverse()) {
    const row: Cell[] = [linha.ano];
    for (let m = 1; m <= 12; m++) {
      row.push(linha.meses[m]?.variacaoMensal ?? null);
    }
    row.push(linha.acumuladoAnoPct, linha.parcial ? 'Sim' : 'Não');
    rMat.push(row);
  }
  const wsMat = XLSX.utils.aoa_to_sheet(rMat);
  const fmtCols: Record<number, string> = { 13: FMT_PCT };
  for (let c = 1; c <= 12; c++) fmtCols[c] = FMT_PCT;
  formatarColunas(wsMat, iniMat, rMat.length, fmtCols);
  aplicarLarguras(wsMat, [8, ...Array(12).fill(10), 15, 9]);
  XLSX.utils.book_append_sheet(wb, wsMat, 'Matriz Mês×Ano');

  // Aba 2: Sazonalidade
  const rSaz: Cell[][] = [
    ['Mês', 'Média Mensal (%)', 'Mediana (%)', 'Mínimo (%)', 'Máximo (%)', 'Qtd. Anos'],
  ];
  for (const s of matriz.sazonalidade) {
    rSaz.push([
      s.mesLabel,
      s.mediaMensalPct,
      s.medianaMensalPct,
      s.minMensalPct,
      s.maxMensalPct,
      s.qtdAnos,
    ]);
  }
  const wsSaz = XLSX.utils.aoa_to_sheet(rSaz);
  formatarColunas(wsSaz, 2, rSaz.length, {
    1: FMT_PCT,
    2: FMT_PCT,
    3: FMT_PCT,
    4: FMT_PCT,
  });
  aplicarLarguras(wsSaz, [10, 17, 14, 14, 14, 12]);
  XLSX.utils.book_append_sheet(wb, wsSaz, 'Sazonalidade');

  // Aba 3: Estatísticas
  const est = matriz.estatisticas;
  const rEst: Cell[][] = [
    ['Indicador', 'Valor', 'Referência'],
    ['Média Mensal (%)', est.mediaMensalPct, '—'],
    ['Média Anual (%)', est.mediaAnualPct, 'Anos completos'],
    ['Acumulado no Período (%)', est.acumuladoPeriodoPct, '—'],
    [
      'Recorde de Alta Mensal (%)',
      est.recordeAltaMensal?.variacaoPct ?? null,
      est.recordeAltaMensal ? fmtPeriodoCurto(est.recordeAltaMensal.periodo) : '—',
    ],
    [
      'Recorde de Baixa Mensal (%)',
      est.recordeBaixaMensal?.variacaoPct ?? null,
      est.recordeBaixaMensal ? fmtPeriodoCurto(est.recordeBaixaMensal.periodo) : '—',
    ],
    [
      'Recorde de Alta Anual (%)',
      est.recordeAltaAnual?.variacaoPct ?? null,
      est.recordeAltaAnual ? `${est.recordeAltaAnual.ano}${est.recordeAltaAnual.parcial ? '*' : ''}` : '—',
    ],
    [
      'Recorde de Baixa Anual (%)',
      est.recordeBaixaAnual?.variacaoPct ?? null,
      est.recordeBaixaAnual ? `${est.recordeBaixaAnual.ano}${est.recordeBaixaAnual.parcial ? '*' : ''}` : '—',
    ],
    [
      'Mês Mais Inflacionário (%)',
      est.mesMaisInflacionario?.mediaMensalPct ?? null,
      est.mesMaisInflacionario?.mesLabel ?? '—',
    ],
    [
      'Mês Menos Inflacionário (%)',
      est.mesMenosInflacionario?.mediaMensalPct ?? null,
      est.mesMenosInflacionario?.mesLabel ?? '—',
    ],
  ];
  const wsEst = XLSX.utils.aoa_to_sheet(rEst);
  formatarColunas(wsEst, 2, rEst.length, { 1: FMT_PCT });
  aplicarLarguras(wsEst, [28, 16, 18]);
  XLSX.utils.book_append_sheet(wb, wsEst, 'Estatísticas');

  XLSX.writeFile(wb, `Indice_${matriz.sigla}_Matriz.xlsx`);
}

export function exportarReajusteIndicesExcel(
  reajuste: ReajusteIndicesResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();
  const sub = `Período: ${fmtPeriodoCurto(reajuste.periodoInicio)} a ${fmtPeriodoCurto(reajuste.periodoFim)} (${reajuste.mesesDecorridos} meses)` +
    (reajuste.orcamento ? ` · Orçamento: ${reajuste.orcamento.numeroOrcamento ? `${reajuste.orcamento.numeroOrcamento} — ` : ''}${reajuste.orcamento.nome}` : '');

  // Aba 1: Reajuste Comparativo
  const rComp: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rComp,
    'CALCULADORA DE REAJUSTE — ÍNDICES ECONÔMICOS',
    sub,
    empresa,
  );
  rComp.push([
    'Índice',
    'Fonte',
    'Série SGS',
    'Valor Original (R$)',
    'Índice Início',
    'Índice Fim',
    'Fator',
    'Variação (%)',
    'Diferença (R$)',
    'Valor Corrigido (R$)',
    'CAGR (% a.a.)',
  ]);
  const iniC = rComp.length + 1;
  for (const r of reajuste.resultados) {
    if (!r.disponivel) {
      rComp.push([r.sigla, r.fonte, r.serieCodigo, reajuste.valorOriginal, null, null, null, null, null, null, null]);
      continue;
    }
    rComp.push([
      r.sigla,
      r.fonte,
      r.serieCodigo,
      r.valorOriginal,
      r.indiceInicio,
      r.indiceFim,
      r.fator,
      r.variacaoPct,
      r.diferencaReais,
      r.valorCorrigido,
      r.cagrAnualPct,
    ]);
  }
  const wsComp = XLSX.utils.aoa_to_sheet(rComp);
  formatarColunas(wsComp, iniC, rComp.length, {
    3: FMT_BRL,
    4: FMT_FATOR,
    5: FMT_FATOR,
    6: FMT_FATOR,
    7: FMT_PCT,
    8: FMT_BRL,
    9: FMT_BRL,
    10: FMT_PCT,
  });
  aplicarLarguras(wsComp, [10, 12, 11, 18, 14, 14, 12, 14, 16, 19, 14]);
  XLSX.utils.book_append_sheet(wb, wsComp, 'Reajuste Comparativo');

  // Aba 2: Memória de Cálculo
  const rMem: Cell[][] = reajuste.memoriaCalculo.split('\n').map((linha) => [linha]);
  const wsMem = XLSX.utils.aoa_to_sheet(rMem);
  aplicarLarguras(wsMem, [110]);
  XLSX.utils.book_append_sheet(wb, wsMem, 'Memória de Cálculo');

  XLSX.writeFile(wb, `Reajuste_Indices_${reajuste.periodoInicio}_${reajuste.periodoFim}.xlsx`);
}
