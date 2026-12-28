// frontend/src/components/cub-historico/cubHistoricoExcel.ts
// Exportadores Excel (.xlsx) dedicados para cada uma das 6 abas do Histórico CUB & Materiais.

import * as XLSX from 'xlsx';
import type { EmpresaPerfil } from '../../lib/api';
import { formatarDocumentoPerfil, formatarRegistroProfissional } from '../../hooks/useEmpresaPerfil';
import type {
  SerieCubHistoricoResponse,
  MaterialVsMaoObraResponse,
  InsumosSerieResponse,
  InsumoRankingEstadualResponse,
  RankingEstadualCubResponse,
  ReajusteCubResponse,
  LinhaMatrizMesAno,
} from '../../types/cubHistorico';
import { MESES_CURTOS, LABELS_CATEGORIA_INSUMO, fmtPeriodoCurto } from './cubHistoricoUtils';

type Cell = string | number | null | undefined;

const FMT_BRL = '"R$" #,##0.00';
const FMT_PCT = '0.00"%"';

function adicionarCabecalhoEmpresa(rows: Cell[][], titulo: string, subtitulo: string, empresa?: Partial<EmpresaPerfil> | null) {
  rows.push([titulo]);
  rows.push([subtitulo]);
  const metaEmpresa = [
    empresa?.nome?.trim(),
    formatarDocumentoPerfil(empresa),
    formatarRegistroProfissional(empresa),
  ].filter(Boolean).join(' · ');
  if (metaEmpresa) rows.push(['Emitente', metaEmpresa]);
  rows.push(['Gerado em', new Date().toLocaleDateString('pt-BR')]);
  rows.push([]);
}

function aplicarLarguras(ws: XLSX.WorkSheet, widths: number[]) {
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function formatarColunas(ws: XLSX.WorkSheet, rIni1: number, rFim1: number, mapa: Record<number, string>) {
  for (let r = rIni1; r <= rFim1; r++) {
    for (const [cStr, fmt] of Object.entries(mapa)) {
      const cell = ws[XLSX.utils.encode_cell({ c: Number(cStr), r: r - 1 })] as XLSX.CellObject | undefined;
      if (cell && cell.t === 'n') cell.z = fmt;
    }
  }
}

function matrizParaRows(matriz: LinhaMatrizMesAno[], modo: 'valor' | 'pct'): Cell[][] {
  const rows: Cell[][] = [
    ['Ano', ...MESES_CURTOS, 'Acum. Ano (%)', 'Dez / Último (R$)', 'Parcial'],
  ];
  for (const l of matriz) {
    const row: Cell[] = [l.ano];
    for (let m = 1; m <= 12; m++) {
      const c = l.meses[m];
      if (!c) row.push(null);
      else row.push(modo === 'pct' ? c.varMensalPct : c.valor);
    }
    row.push(l.acumuladoAnoPct, l.valorDezembro, l.parcial ? 'Sim' : 'Não');
    rows.push(row);
  }
  return rows;
}

export function exportarEvolucaoExcel(
  dados: SerieCubHistoricoResponse,
  modoEscala: 'brl' | 'base100',
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();

  // Aba 1: Resumo das Séries
  const rResumo: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rResumo,
    'HISTÓRICO CUB — EVOLUÇÃO HISTÓRICA',
    `Período: ${dados.anoInicio}–${dados.anoFim} · Granularidade: ${dados.granularidade} · Escala: ${modoEscala === 'brl' ? 'R$/m²' : 'Base 100'}`,
    empresa,
  );
  rResumo.push(['Série', 'Estado', 'Projeto', 'Modalidade', 'Valor Inicial (R$/m²)', 'Valor Atual (R$/m²)', 'Var. Período (%)', 'Últimos 12m (%)']);
  const iniResumo = rResumo.length + 1;
  for (const s of dados.series) {
    rResumo.push([
      s.label,
      s.estadoNome,
      s.projeto,
      s.desonerado ? 'Com desoneração' : 'Sem desoneração',
      s.resumo.valorInicial,
      s.resumo.valorAtual,
      s.resumo.variacaoPeriodoPct,
      s.resumo.variacao12mPct,
    ]);
  }
  const wsResumo = XLSX.utils.aoa_to_sheet(rResumo);
  formatarColunas(wsResumo, iniResumo, rResumo.length, { 4: FMT_BRL, 5: FMT_BRL, 6: FMT_PCT, 7: FMT_PCT });
  aplicarLarguras(wsResumo, [22, 20, 12, 18, 18, 18, 16, 16]);
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');

  // Aba 2: Séries Temporais
  const periodosSet = new Set<string>();
  const lookup = new Map<string, Map<string, number>>();
  for (const s of dados.series) {
    const mp = new Map<string, number>();
    for (const p of s.pontos) {
      periodosSet.add(p.periodo);
      mp.set(p.periodo, modoEscala === 'brl' ? p.cubTotal : p.indiceBase100);
    }
    lookup.set(s.key, mp);
  }
  const periodos = [...periodosSet].sort();
  const rSeries: Cell[][] = [['Período', ...dados.series.map((s) => s.label)]];
  for (const per of periodos) {
    rSeries.push([per, ...dados.series.map((s) => lookup.get(s.key)?.get(per) ?? null)]);
  }
  const wsSeries = XLSX.utils.aoa_to_sheet(rSeries);
  const fmtCol: Record<number, string> = {};
  for (let i = 0; i < dados.series.length; i++) fmtCol[i + 1] = modoEscala === 'brl' ? FMT_BRL : '0.00';
  formatarColunas(wsSeries, 2, rSeries.length, fmtCol);
  aplicarLarguras(wsSeries, [14, ...dados.series.map(() => 18)]);
  XLSX.utils.book_append_sheet(wb, wsSeries, 'Série Histórica');

  XLSX.writeFile(wb, `CUB_Evolucao_${dados.anoInicio}_${dados.anoFim}.xlsx`);
}

export function exportarInflacaoMatrizExcel(
  dados: SerieCubHistoricoResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();

  const rAnual: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rAnual,
    'HISTÓRICO CUB — INFLAÇÃO ANUAL',
    `Período: ${dados.anoInicio}–${dados.anoFim}`,
    empresa,
  );
  rAnual.push(['Ano', 'Variação Acumulada (%)', 'Valor Final (R$/m²)', 'Último Mês', 'Parcial']);
  const iniAnual = rAnual.length + 1;
  for (const v of dados.variacaoAnual) {
    rAnual.push([v.ano, v.variacaoPct, v.valorFinal, MESES_CURTOS[v.mesFinal - 1] ?? v.mesFinal, v.parcial ? 'Sim' : 'Não']);
  }
  const wsAnual = XLSX.utils.aoa_to_sheet(rAnual);
  formatarColunas(wsAnual, iniAnual, rAnual.length, { 1: FMT_PCT, 2: FMT_BRL });
  aplicarLarguras(wsAnual, [10, 22, 18, 12, 10]);
  XLSX.utils.book_append_sheet(wb, wsAnual, 'Inflação Anual');

  const rMatVal = matrizParaRows(dados.matrizMesAno, 'valor');
  const wsMatVal = XLSX.utils.aoa_to_sheet(rMatVal);
  const fmtVal: Record<number, string> = { 13: FMT_PCT, 14: FMT_BRL };
  for (let c = 1; c <= 12; c++) fmtVal[c] = FMT_BRL;
  formatarColunas(wsMatVal, 2, rMatVal.length, fmtVal);
  aplicarLarguras(wsMatVal, [8, ...Array(12).fill(13), 14, 16, 10]);
  XLSX.utils.book_append_sheet(wb, wsMatVal, 'Matriz R$');

  const rMatPct = matrizParaRows(dados.matrizMesAno, 'pct');
  const wsMatPct = XLSX.utils.aoa_to_sheet(rMatPct);
  const fmtPct: Record<number, string> = { 13: FMT_PCT, 14: FMT_BRL };
  for (let c = 1; c <= 12; c++) fmtPct[c] = FMT_PCT;
  formatarColunas(wsMatPct, 2, rMatPct.length, fmtPct);
  aplicarLarguras(wsMatPct, [8, ...Array(12).fill(10), 14, 16, 10]);
  XLSX.utils.book_append_sheet(wb, wsMatPct, 'Matriz Var %');

  XLSX.writeFile(wb, `CUB_Inflacao_Matriz_${dados.anoInicio}_${dados.anoFim}.xlsx`);
}

export function exportarMaterialVsMoExcel(
  dados: MaterialVsMaoObraResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();

  // Aba 1: Série Mensal
  const rSerie: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rSerie,
    'HISTÓRICO CUB — MATERIAL × MÃO DE OBRA',
    `${dados.estado} (${dados.estadoNome}) · ${dados.projeto} · ${dados.desonerado ? 'Com desoneração' : 'Sem desoneração'} · ${dados.anoInicio}–${dados.anoFim}`,
    empresa,
  );
  rSerie.push([
    'Período', 'CUB Total (R$)', 'Material (R$)', 'Material (%)',
    'Mão de Obra (R$)', 'Mão de Obra (%)', 'Desp. Adm. (R$)', 'Equip. (R$)',
    'Dif. R$ (Mat - MO)', 'Dif. p.p.', 'Vantagem Rel. (%)', 'Razão Mat/MO', 'Líder',
  ]);
  const iniSerie = rSerie.length + 1;
  for (const s of dados.serie) {
    rSerie.push([
      fmtPeriodoCurto(s.periodo),
      s.cubTotal,
      s.materiais,
      s.pctMaterial,
      s.maoDeObra,
      s.pctMaoObra,
      s.despAdm,
      s.equipamentos,
      s.diffReais,
      s.diffPontosPercentuais,
      s.vantagemRelativaPct,
      s.razaoMatMo,
      s.lider === 'MATERIAL' ? 'Material' : 'Mão de Obra',
    ]);
  }
  const wsSerie = XLSX.utils.aoa_to_sheet(rSerie);
  formatarColunas(wsSerie, iniSerie, rSerie.length, {
    1: FMT_BRL, 2: FMT_BRL, 3: FMT_PCT, 4: FMT_BRL, 5: FMT_PCT,
    6: FMT_BRL, 7: FMT_BRL, 8: FMT_BRL, 9: '0.00', 10: FMT_PCT, 11: '0.0000',
  });
  aplicarLarguras(wsSerie, [12, 14, 14, 12, 15, 13, 14, 12, 16, 10, 15, 12, 14]);
  XLSX.utils.book_append_sheet(wb, wsSerie, 'Série Mensal');

  // Aba 2: Ciclos Históricos
  const rCiclos: Cell[][] = [
    ['#', 'Início', 'Fim', 'Líder', 'Duração (meses)', 'Vantagem Média (%)', 'Pico (%)', 'Mês do Pico', 'Pico Dif. (R$)', 'Pico Dif. (p.p.)'],
  ];
  for (const c of dados.ciclos) {
    rCiclos.push([
      c.numero,
      fmtPeriodoCurto(c.inicioPeriodo),
      fmtPeriodoCurto(c.fimPeriodo),
      c.lider === 'MATERIAL' ? 'Material' : 'Mão de Obra',
      c.duracaoMeses,
      c.vantagemMediaPct,
      c.picoVantagemPct,
      fmtPeriodoCurto(c.picoPeriodo),
      c.picoDiffReais,
      c.picoDiffPp,
    ]);
  }
  const wsCiclos = XLSX.utils.aoa_to_sheet(rCiclos);
  formatarColunas(wsCiclos, 2, rCiclos.length, { 5: FMT_PCT, 6: FMT_PCT, 8: FMT_BRL, 9: '0.00' });
  aplicarLarguras(wsCiclos, [6, 12, 12, 15, 16, 18, 12, 12, 14, 14]);
  XLSX.utils.book_append_sheet(wb, wsCiclos, 'Ciclos Históricos');

  // Aba 3: Viradas
  const rViradas: Cell[][] = [['Mês da Virada', 'De', 'Para', 'Material (R$)', 'Material (%)', 'Mão de Obra (R$)', 'Mão de Obra (%)']];
  for (const v of dados.viradas) {
    rViradas.push([
      fmtPeriodoCurto(v.periodo),
      v.de === 'MATERIAL' ? 'Material' : 'Mão de Obra',
      v.para === 'MATERIAL' ? 'Material' : 'Mão de Obra',
      v.materiais,
      v.pctMaterial,
      v.maoDeObra,
      v.pctMaoObra,
    ]);
  }
  const wsViradas = XLSX.utils.aoa_to_sheet(rViradas);
  formatarColunas(wsViradas, 2, rViradas.length, { 3: FMT_BRL, 4: FMT_PCT, 5: FMT_BRL, 6: FMT_PCT });
  aplicarLarguras(wsViradas, [14, 14, 14, 14, 12, 15, 14]);
  XLSX.utils.book_append_sheet(wb, wsViradas, 'Viradas');

  XLSX.writeFile(wb, `CUB_Material_vs_MO_${dados.estado}_${dados.projeto}_${dados.anoInicio}_${dados.anoFim}.xlsx`);
}

export function exportarInsumosExcel(
  dados: InsumosSerieResponse,
  rankingEstadual?: InsumoRankingEstadualResponse | null,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();

  // Aba 1: Série Insumos
  const periodosSet = new Set<string>();
  const lookup = new Map<string, Map<string, { preco: number; base100: number }>>();
  for (const s of dados.series) {
    const mp = new Map<string, { preco: number; base100: number }>();
    for (const p of s.pontos) {
      periodosSet.add(p.periodo);
      mp.set(p.periodo, { preco: p.precoMediano, base100: p.indiceBase100 });
    }
    lookup.set(s.key, mp);
  }
  const periodos = [...periodosSet].sort();
  const rSerie: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rSerie,
    'HISTÓRICO CUB — MATERIAIS & INSUMOS (29 ITENS)',
    `Período: ${dados.anoInicio}–${dados.anoFim} · Estado Principal: ${dados.estadoPrincipal} · Modalidade MO: ${dados.modalidadeMaoObra}`,
    empresa,
  );
  rSerie.push(['Período', ...dados.series.map((s) => `${s.label} (R$)`)]);
  const iniSerie = rSerie.length + 1;
  for (const per of periodos) {
    rSerie.push([per, ...dados.series.map((s) => lookup.get(s.key)?.get(per)?.preco ?? null)]);
  }
  const wsSerie = XLSX.utils.aoa_to_sheet(rSerie);
  const fmtCol: Record<number, string> = {};
  for (let i = 0; i < dados.series.length; i++) fmtCol[i + 1] = FMT_BRL;
  formatarColunas(wsSerie, iniSerie, rSerie.length, fmtCol);
  aplicarLarguras(wsSerie, [12, ...dados.series.map(() => 24)]);
  XLSX.utils.book_append_sheet(wb, wsSerie, 'Série Insumos');

  // Aba 2: Ranking 29 Insumos
  const rRank: Cell[][] = [
    ['Código', 'Insumo', 'Unid.', 'Categoria', 'Preço Inicial (R$)', 'Mês Inicial', 'Preço Final (R$)', 'Mês Final', 'Var. Total (%)', 'CAGR (% a.a.)'],
  ];
  for (const item of dados.rankingInflacao29) {
    rRank.push([
      item.codigo,
      item.nomeCurto,
      item.unidade,
      LABELS_CATEGORIA_INSUMO[item.categoria] ?? item.categoria,
      item.precoInicial,
      fmtPeriodoCurto(item.periodoInicial),
      item.precoFinal,
      fmtPeriodoCurto(item.periodoFinal),
      item.variacaoPct,
      item.cagrAnualPct,
    ]);
  }
  const wsRank = XLSX.utils.aoa_to_sheet(rRank);
  formatarColunas(wsRank, 2, rRank.length, { 4: FMT_BRL, 6: FMT_BRL, 8: FMT_PCT, 9: FMT_PCT });
  aplicarLarguras(wsRank, [8, 30, 8, 14, 16, 12, 16, 12, 14, 14]);
  XLSX.utils.book_append_sheet(wb, wsRank, 'Ranking 29 Insumos');

  // Aba 3: Matriz Mês×Ano do insumo principal
  if (dados.matrizPrincipal.length > 0) {
    const rMat = matrizParaRows(dados.matrizPrincipal, 'valor');
    const wsMat = XLSX.utils.aoa_to_sheet(rMat);
    const fmtMat: Record<number, string> = { 13: FMT_PCT, 14: FMT_BRL };
    for (let c = 1; c <= 12; c++) fmtMat[c] = FMT_BRL;
    formatarColunas(wsMat, 2, rMat.length, fmtMat);
    aplicarLarguras(wsMat, [8, ...Array(12).fill(12), 14, 16, 10]);
    XLSX.utils.book_append_sheet(wb, wsMat, 'Matriz Mês×Ano');
  }

  // Aba 4: Ranking Estadual do insumo
  if (rankingEstadual && rankingEstadual.ranking.length > 0) {
    const rEst: Cell[][] = [
      [`Ranking Estadual — ${rankingEstadual.insumo.nomeCurto} (${rankingEstadual.insumo.unidade}) · ${rankingEstadual.mes}/${rankingEstadual.ano}`],
      ['Posição', 'UF', 'Estado', 'Preço Mediano (R$)', 'Dif. vs Brasil (%)', 'Var. 12m (%)'],
    ];
    for (const r of rankingEstadual.ranking) {
      rEst.push([r.posicao, r.estado, r.estadoNome, r.precoMediano, r.diffMediaBrasilPct, r.variacao12mPct]);
    }
    const wsEst = XLSX.utils.aoa_to_sheet(rEst);
    formatarColunas(wsEst, 3, rEst.length, { 3: FMT_BRL, 4: FMT_PCT, 5: FMT_PCT });
    aplicarLarguras(wsEst, [10, 6, 22, 18, 16, 14]);
    XLSX.utils.book_append_sheet(wb, wsEst, 'Ranking Estadual');
  }

  XLSX.writeFile(wb, `CUB_Insumos_${dados.estadoPrincipal}_${dados.anoInicio}_${dados.anoFim}.xlsx`);
}

export function exportarRankingEstadualExcel(
  dados: RankingEstadualCubResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();
  const rows: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rows,
    'HISTÓRICO CUB — RANKING ESTADUAL',
    `Referência: ${dados.mes}/${dados.ano} · Projeto: ${dados.projeto} · ${dados.desonerado ? 'Com desoneração' : 'Sem desoneração'}`,
    empresa,
  );
  rows.push(['Posição', 'UF', 'Estado', 'CUB Total (R$/m²)', 'Dif. vs Brasil (%)', 'Var. 12m (%)', 'Material (R$)', 'Mão de Obra (R$)', 'Desp. Adm. (R$)', 'Equip. (R$)']);
  const ini = rows.length + 1;
  for (const r of dados.ranking) {
    rows.push([
      r.posicao,
      r.estado,
      r.estadoNome,
      r.cubTotal,
      r.diffMediaBrasilPct,
      r.variacao12mPct,
      r.possuiComposicao ? r.materiais : null,
      r.possuiComposicao ? r.maoDeObra : null,
      r.possuiComposicao ? r.despAdm : null,
      r.possuiComposicao ? r.equipamentos : null,
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  formatarColunas(ws, ini, rows.length, {
    3: FMT_BRL, 4: FMT_PCT, 5: FMT_PCT, 6: FMT_BRL, 7: FMT_BRL, 8: FMT_BRL, 9: FMT_BRL,
  });
  aplicarLarguras(ws, [9, 6, 20, 17, 16, 13, 14, 15, 14, 12]);
  XLSX.utils.book_append_sheet(wb, ws, 'Ranking Estadual');
  XLSX.writeFile(wb, `CUB_Ranking_${dados.projeto}_${dados.ano}_${String(dados.mes ?? 0).padStart(2, '0')}.xlsx`);
}

export function exportarReajusteExcel(
  dados: ReajusteCubResponse,
  empresa?: Partial<EmpresaPerfil> | null,
) {
  const wb = XLSX.utils.book_new();
  const rows: Cell[][] = [];
  adicionarCabecalhoEmpresa(
    rows,
    'MEMÓRIA DE CÁLCULO — REAJUSTE PELO CUB',
    `${dados.estado} (${dados.estadoNome}) · Projeto ${dados.projeto} · ${dados.desonerado ? 'Com desoneração' : 'Sem desoneração'}`,
    empresa,
  );
  rows.push(['Parâmetro', 'Valor']);
  rows.push(['Valor Original (R$)', dados.valorOriginal]);
  rows.push(['Período de Origem', `${String(dados.origem.mes).padStart(2, '0')}/${dados.origem.ano}`]);
  rows.push(['CUB de Origem (R$/m²)', dados.origem.cubTotal]);
  rows.push(['Período de Destino', `${String(dados.destino.mes).padStart(2, '0')}/${dados.destino.ano}`]);
  rows.push(['CUB de Destino (R$/m²)', dados.destino.cubTotal]);
  rows.push(['Meses Decorridos', dados.mesesDecorridos]);
  rows.push(['Fator Multiplicador', dados.fator]);
  rows.push(['Variação Acumulada (%)', dados.variacaoPct]);
  rows.push(['CAGR (% ao ano)', dados.cagrAnualPct]);
  rows.push(['Diferença (R$)', dados.diferencaReais]);
  rows.push(['Valor Corrigido (R$)', dados.valorCorrigido]);
  rows.push([]);
  rows.push(['Fórmula', dados.formula]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const offset = empresa?.nome ? 6 : 5;
  formatarColunas(ws, offset + 1, offset + 12, { 1: '0.00' });
  const cellOrig = ws[XLSX.utils.encode_cell({ c: 1, r: offset })] as XLSX.CellObject | undefined;
  const cellCubO = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 2 })] as XLSX.CellObject | undefined;
  const cellCubD = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 4 })] as XLSX.CellObject | undefined;
  const cellFator = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 6 })] as XLSX.CellObject | undefined;
  const cellVar = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 7 })] as XLSX.CellObject | undefined;
  const cellCagr = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 8 })] as XLSX.CellObject | undefined;
  const cellDiff = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 9 })] as XLSX.CellObject | undefined;
  const cellCorr = ws[XLSX.utils.encode_cell({ c: 1, r: offset + 10 })] as XLSX.CellObject | undefined;
  if (cellOrig?.t === 'n') cellOrig.z = FMT_BRL;
  if (cellCubO?.t === 'n') cellCubO.z = FMT_BRL;
  if (cellCubD?.t === 'n') cellCubD.z = FMT_BRL;
  if (cellFator?.t === 'n') cellFator.z = '0.000000';
  if (cellVar?.t === 'n') cellVar.z = FMT_PCT;
  if (cellCagr?.t === 'n') cellCagr.z = FMT_PCT;
  if (cellDiff?.t === 'n') cellDiff.z = FMT_BRL;
  if (cellCorr?.t === 'n') cellCorr.z = FMT_BRL;

  aplicarLarguras(ws, [26, 48]);
  XLSX.utils.book_append_sheet(wb, ws, 'Reajuste CUB');
  XLSX.writeFile(wb, `Reajuste_CUB_${dados.estado}_${dados.projeto}_${dados.origem.ano}_${dados.destino.ano}.xlsx`);
}
