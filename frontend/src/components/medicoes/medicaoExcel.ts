// src/components/medicoes/medicaoExcel.ts
// Gerador Excel (.xlsx) do Boletim de Medição de Obra (2 abas: Resumo Medição + Boletim Detalhado).

import * as XLSX from 'xlsx';
import type { EmpresaPerfil, MedicaoDetalheResponse } from '../../lib/api';
import {
  formatarDocumentoPerfil,
  formatarRegistroProfissional,
  obterEmailComercial,
} from '../../hooks/useEmpresaPerfil';
import { formatarLabelBase } from '../../lib/baseOrigem';

const FMT_BRL = '"R$" #,##0.00';
const FMT_PCT = '0.00%';
const FMT_QTD = '#,##0.####';

type CellPrimitive = string | number | boolean | null | undefined;
type SheetRow = CellPrimitive[];

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function round4(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function fmtDataCurta(iso: string): string {
  const s = iso.slice(0, 10);
  const [ano, mes, dia] = s.split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function setCellFormat(ws: XLSX.WorkSheet, colIdx0: number, rowIdx1: number, z: string): void {
  const addr = XLSX.utils.encode_cell({ c: colIdx0, r: rowIdx1 - 1 });
  const cell = ws[addr] as XLSX.CellObject | undefined;
  if (cell && cell.t === 'n') {
    cell.z = z;
  }
}

function aplicarFormatosFaixa(
  ws: XLSX.WorkSheet,
  startRow1: number,
  endRow1: number,
  formatos: Record<number, string>,
): void {
  for (let r = startRow1; r <= endRow1; r++) {
    for (const [colStr, z] of Object.entries(formatos)) {
      setCellFormat(ws, Number(colStr), r, z);
    }
  }
}

export function gerarNomeArquivoMedicaoExcel(detalhe: MedicaoDetalheResponse): string {
  const numOrc = (detalhe.orcamento.numeroOrcamento ?? 'SN').replace(/[^a-zA-Z0-9-]/g, '');
  const nomeSlug = detalhe.orcamento.nome
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 28);
  const numMed = String(detalhe.medicao.numero).padStart(2, '0');
  return `Boletim_Medicao_${numMed}_${numOrc}_${nomeSlug}.xlsx`;
}

export function exportarBoletimMedicaoExcel(
  detalhe: MedicaoDetalheResponse,
  versaoSinapiStr: string,
  empresa?: Partial<EmpresaPerfil> | null,
): void {
  const wb = XLSX.utils.book_new();
  const { medicao, orcamento, resumo, capitulos } = detalhe;
  const periodoStr = `${fmtDataCurta(medicao.dataInicio)} a ${fmtDataCurta(medicao.dataFim)}`;
  const statusStr = medicao.status === 'FECHADA' ? 'Fechada' : 'Aberta (prévia)';

  // ── Aba 1: Resumo Medição ────────────────────────────────────────────
  const resumoRows: SheetRow[] = [
    [`BOLETIM DE MEDIÇÃO — ${medicao.numero}ª MEDIÇÃO`],
    [],
  ];

  const emissorNome = empresa?.nome?.trim();
  const docEmissor = formatarDocumentoPerfil(empresa);
  const registroEmissor = formatarRegistroProfissional(empresa);
  const respTec = empresa?.responsavelTecnico?.trim();
  const contato = [empresa?.telefone?.trim(), obterEmailComercial(empresa)].filter(Boolean).join(' · ');
  const localidade = [empresa?.endereco?.trim(), empresa?.cidadeUf?.trim()].filter(Boolean).join(' · ');

  const temEmissor = Boolean(emissorNome || docEmissor || registroEmissor || respTec || contato || localidade);
  if (emissorNome) resumoRows.push(['Empresa / Profissional', emissorNome]);
  if (docEmissor) resumoRows.push(['Documento', docEmissor]);
  if (registroEmissor) resumoRows.push(['Registro Profissional', registroEmissor]);
  if (respTec) resumoRows.push(['Responsável Técnico', respTec]);
  if (contato) resumoRows.push(['Contato', contato]);
  if (localidade) resumoRows.push(['Endereço / Cidade', localidade]);
  if (temEmissor) resumoRows.push([]);

  resumoRows.push(['Nº do Orçamento', orcamento.numeroOrcamento ?? '—']);
  resumoRows.push(['Obra / Orçamento', orcamento.nome]);
  resumoRows.push(['Cliente', orcamento.cliente?.nome ?? '—']);
  resumoRows.push(['Estado / Modalidade', `${orcamento.estado ?? '—'} · ${orcamento.desonerado ? 'Com desoneração' : 'Sem desoneração'}`]);
  const refLabel = versaoSinapiStr.includes('GOINFRA') && versaoSinapiStr.includes('·')
    ? 'Bases de Referência'
    : versaoSinapiStr.includes('GOINFRA')
      ? 'Base de Referência'
      : 'Versão SINAPI';
  resumoRows.push([refLabel, versaoSinapiStr || '—']);
  resumoRows.push(['Medição', `${medicao.numero}ª — ${medicao.descricao}`]);
  resumoRows.push(['Período', periodoStr]);
  resumoRows.push(['Status da Medição', statusStr]);
  resumoRows.push([]);

  resumoRows.push(['RESUMO FINANCEIRO', 'VALOR (R$)', '% DO ORÇAMENTO']);
  const rOrc = resumoRows.push(['Valor Total Orçado (c/ BDI)', round2(resumo.valorTotalOrcado), resumo.valorTotalOrcado > 0 ? 1 : 0]);
  const rAnt = resumoRows.push(['Acumulado Anterior', round2(resumo.acumuladoAnteriorValor), resumo.acumuladoAnteriorPct / 100]);
  const rSemBdi = resumoRows.push(['Medido nesta Medição (Sem BDI)', round2(resumo.medidoAtualSemBdi), null]);
  const rBdi = resumoRows.push([`BDI (${resumo.bdiPercentual.toFixed(2)}%)`, round2(resumo.medidoAtualBdiValor), null]);
  const rAtual = resumoRows.push(['Medido nesta Medição (a Receber c/ BDI)', round2(resumo.medidoAtualValor), resumo.medidoAtualPct / 100]);
  const rAcum = resumoRows.push(['Acumulado Total', round2(resumo.acumuladoTotalValor), resumo.acumuladoTotalPct / 100]);
  const rSaldo = resumoRows.push(['Saldo a Executar', round2(resumo.saldoValor), resumo.saldoPct / 100]);

  resumoRows.push([]);
  resumoRows.push([
    'Nº',
    'CAPÍTULO / ETAPA',
    'ORÇADO (c/ BDI)',
    'ACUM. ANTERIOR (R$)',
    'ACUM. ANT. (%)',
    'MEDIDO ATUAL (R$)',
    'MEDIDO ATUAL (%)',
    'ACUM. TOTAL (%)',
    'SALDO (R$)',
  ]);

  const capStartRow = resumoRows.length + 1;
  for (const cap of capitulos) {
    resumoRows.push([
      cap.codigo,
      cap.descricao,
      round2(cap.valorOrcadoComBdi),
      round2(cap.acumuladoAnteriorValor),
      cap.acumuladoAnteriorPct / 100,
      round2(cap.medidoAtualValor),
      cap.medidoAtualPct / 100,
      cap.acumuladoTotalPct / 100,
      round2(cap.saldoValor),
    ]);
  }
  const capEndRow = resumoRows.length;

  const rCapTotal = resumoRows.push([
    '',
    'TOTAL GERAL',
    round2(resumo.valorTotalOrcado),
    round2(resumo.acumuladoAnteriorValor),
    resumo.acumuladoAnteriorPct / 100,
    round2(resumo.medidoAtualValor),
    resumo.medidoAtualPct / 100,
    resumo.acumuladoTotalPct / 100,
    round2(resumo.saldoValor),
  ]);

  if (medicao.observacoes?.trim()) {
    resumoRows.push([]);
    resumoRows.push(['OBSERVAÇÕES DA MEDIÇÃO', medicao.observacoes.trim()]);
  }

  const wsResumo = XLSX.utils.aoa_to_sheet(resumoRows);
  for (const r of [rOrc, rAnt, rSemBdi, rBdi, rAtual, rAcum, rSaldo]) {
    setCellFormat(wsResumo, 1, r, FMT_BRL);
    setCellFormat(wsResumo, 2, r, FMT_PCT);
  }
  if (capEndRow >= capStartRow) {
    aplicarFormatosFaixa(wsResumo, capStartRow, capEndRow, {
      2: FMT_BRL,
      3: FMT_BRL,
      4: FMT_PCT,
      5: FMT_BRL,
      6: FMT_PCT,
      7: FMT_PCT,
      8: FMT_BRL,
    });
  }
  aplicarFormatosFaixa(wsResumo, rCapTotal, rCapTotal, {
    2: FMT_BRL,
    3: FMT_BRL,
    4: FMT_PCT,
    5: FMT_BRL,
    6: FMT_PCT,
    7: FMT_PCT,
    8: FMT_BRL,
  });

  wsResumo['!cols'] = [
    { wch: 24 },
    { wch: 42 },
    { wch: 18 },
    { wch: 20 },
    { wch: 14 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 18 },
  ];

  // ── Aba 2: Boletim Detalhado ─────────────────────────────────────────
  const detRows: SheetRow[] = [
    [
      'Código',
      'Base',
      'Descrição',
      'Unid.',
      'Qtd. Orçada',
      'Preço Unit. (c/ BDI)',
      'Valor Orçado (R$)',
      'Acum. Ant. (Qtd.)',
      'Acum. Ant. (%)',
      'Medido Atual (Qtd.)',
      'Medido Atual (%)',
      'Valor a Receber (R$)',
      'Acum. Total (%)',
      'Saldo (Qtd.)',
      'Saldo (R$)',
    ],
  ];

  const formatosPorLinha: Array<{ row: number; tipo: 'cap' | 'item' | 'total' }> = [];

  for (const cap of capitulos) {
    const rCap = detRows.push([
      cap.codigo,
      '',
      cap.descricao,
      '',
      null,
      null,
      round2(cap.valorOrcadoComBdi),
      null,
      cap.acumuladoAnteriorPct / 100,
      null,
      cap.medidoAtualPct / 100,
      round2(cap.medidoAtualValor),
      cap.acumuladoTotalPct / 100,
      null,
      round2(cap.saldoValor),
    ]);
    formatosPorLinha.push({ row: rCap, tipo: 'cap' });

    for (const it of cap.itens) {
      const rIt = detRows.push([
        it.codigo,
        formatarLabelBase(it.baseOrigem),
        it.descricao,
        it.unidade,
        round4(it.quantidadeOrcada),
        round2(it.precoUnitarioComBdi),
        round2(it.valorOrcadoComBdi),
        round4(it.acumuladoAnteriorQtd),
        it.acumuladoAnteriorPct / 100,
        round4(it.quantidadeMedida),
        it.percentualMedido / 100,
        round2(it.valorMedido),
        it.acumuladoTotalPct / 100,
        round4(it.saldoQtd),
        round2(it.saldoValor),
      ]);
      formatosPorLinha.push({ row: rIt, tipo: 'item' });
    }
  }

  const rTotalDet = detRows.push([
    '',
    '',
    'TOTAL GERAL DA MEDIÇÃO',
    '',
    null,
    null,
    round2(resumo.valorTotalOrcado),
    null,
    resumo.acumuladoAnteriorPct / 100,
    null,
    resumo.medidoAtualPct / 100,
    round2(resumo.medidoAtualValor),
    resumo.acumuladoTotalPct / 100,
    null,
    round2(resumo.saldoValor),
  ]);
  formatosPorLinha.push({ row: rTotalDet, tipo: 'total' });

  const wsDet = XLSX.utils.aoa_to_sheet(detRows);
  for (const info of formatosPorLinha) {
    const fmts: Record<number, string> = {
      6: FMT_BRL,
      8: FMT_PCT,
      10: FMT_PCT,
      11: FMT_BRL,
      12: FMT_PCT,
      14: FMT_BRL,
    };
    if (info.tipo === 'item') {
      fmts[4] = FMT_QTD;
      fmts[5] = FMT_BRL;
      fmts[7] = FMT_QTD;
      fmts[9] = FMT_QTD;
      fmts[13] = FMT_QTD;
    }
    aplicarFormatosFaixa(wsDet, info.row, info.row, fmts);
  }

  wsDet['!cols'] = [
    { wch: 13 },
    { wch: 10 },
    { wch: 48 },
    { wch: 7 },
    { wch: 13 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 13 },
    { wch: 17 },
    { wch: 13 },
    { wch: 13 },
    { wch: 16 },
  ];

  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo Medição');
  XLSX.utils.book_append_sheet(wb, wsDet, 'Boletim Detalhado');

  XLSX.writeFile(wb, gerarNomeArquivoMedicaoExcel(detalhe));
}
