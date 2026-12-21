// src/components/calculadora/EstimativaCubPDF.tsx
// Documento PDF da estimativa paramétrica CUB — @react-pdf/renderer
import React from 'react';
import {
  Document, Page, View, Text, StyleSheet,
} from '@react-pdf/renderer';
import type { Cliente } from '../../lib/api';
import type { ProjetoPadrao, CalculadoraInput, CalculadoraResultado } from '../../types/cub';

// ─── Helpers ──────────────────────────────────────────────────

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', minimumFractionDigits: 2,
  }).format(v);
}

function fmtN(v: number, dec = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: dec, maximumFractionDigits: dec,
  }).format(v);
}

function fmtData(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

// ─── Paleta ───────────────────────────────────────────────────

const C = {
  slate900: '#0f172a',
  slate700: '#334155',
  slate500: '#64748b',
  slate300: '#cbd5e1',
  slate100: '#f1f5f9',
  amber600: '#d97706',
  white:    '#ffffff',
};

// ─── Estilos ──────────────────────────────────────────────────

const s = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: C.slate700,
    paddingTop: 40,
    paddingBottom: 48,
    paddingHorizontal: 40,
    backgroundColor: C.white,
  },

  // ── Cabeçalho do documento
  header: { marginBottom: 20 },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  docTitle: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  docSubtitle: { fontSize: 8, color: C.slate500, marginTop: 2 },
  dataGeracao: { fontSize: 8, color: C.slate500, textAlign: 'right', marginTop: 4 },
  separator: { borderBottomWidth: 1.5, borderBottomColor: C.slate700, marginBottom: 14 },

  // ── Bloco de informações (grid 2 colunas)
  infoGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  infoBlock: {
    flex: 1,
    backgroundColor: C.slate100,
    borderRadius: 4,
    padding: 10,
  },
  infoLabel: { fontSize: 7, color: C.slate500, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  infoValue: { fontSize: 9, color: C.slate900, fontFamily: 'Helvetica-Bold' },
  infoValueNormal: { fontSize: 9, color: C.slate700 },

  // ── Tabela de composição
  sectionTitle: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  table: { marginBottom: 14 },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: C.slate900,
    borderRadius: 3,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  tableHeadCell: {
    fontSize: 8,
    color: C.white,
    fontFamily: 'Helvetica-Bold',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: C.slate300,
  },
  tableRowAlt: { backgroundColor: C.slate100 },
  tableCell: { fontSize: 9, color: C.slate700 },
  tableCellMono: { fontSize: 9, color: C.slate700, fontFamily: 'Helvetica' },

  // Colunas da tabela composição
  colComponente: { flex: 2 },
  colM2:         { flex: 2, textAlign: 'right' },
  colTotal:      { flex: 2, textAlign: 'right' },
  colPct:        { flex: 1, textAlign: 'right' },

  // ── Resumo financeiro
  resumoBox: {
    backgroundColor: C.slate100,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 14,
  },
  resumoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: C.slate300,
  },
  resumoLabel: { fontSize: 9, color: C.slate700 },
  resumoValor: { fontSize: 9, color: C.slate900, fontFamily: 'Helvetica' },
  resumoTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: C.slate100,
    borderTopWidth: 1.5,
    borderTopColor: C.slate700,
  },
  resumoTotalLabel: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  resumoTotalValor: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },

  // ── Aviso
  aviso: {
    borderWidth: 0.5,
    borderColor: '#fbbf24',
    backgroundColor: '#fffbeb',
    borderRadius: 4,
    padding: 8,
    marginBottom: 14,
  },
  avisoText: { fontSize: 7.5, color: '#92400e', lineHeight: 1.5 },

  // ── Rodapé
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 40,
    right: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 0.5,
    borderTopColor: C.slate300,
    paddingTop: 6,
  },
  footerText: { fontSize: 7, color: C.slate500 },
});

// ─── Props ────────────────────────────────────────────────────

interface Props {
  resultado:          CalculadoraResultado;
  projetoSelecionado: ProjetoPadrao;
  input:              CalculadoraInput;
  cliente:            Cliente | null;
}

// ─── Componente ───────────────────────────────────────────────

export default function EstimativaCubPDF({
  resultado, projetoSelecionado, input, cliente,
}: Props) {
  const {
    materiais, maoDeObra, despesasAdm, equipamentos,
    subtotal, bdiValor, total, cubUtilizado, areaEquivalente,
  } = resultado;

  const hoje    = new Date();
  const dataStr = fmtData(hoje);
  const periodo = `${MESES[input.mes - 1]}/${input.ano}`;

  const linhasComp = [
    { label: 'Materiais',     val: materiais,    pct: subtotal > 0 ? (materiais    / subtotal) * 100 : 0 },
    { label: 'Mão de obra',   val: maoDeObra,   pct: subtotal > 0 ? (maoDeObra   / subtotal) * 100 : 0 },
    { label: 'Despesas adm.', val: despesasAdm,  pct: subtotal > 0 ? (despesasAdm  / subtotal) * 100 : 0 },
    { label: 'Equipamentos',  val: equipamentos, pct: subtotal > 0 ? (equipamentos / subtotal) * 100 : 0 },
  ];

  return (
    <Document>
      <Page size="A4" style={s.page}>

        {/* Cabeçalho */}
        <View style={s.header}>
          <View style={s.headerTop}>
            <View>
              <Text style={s.docTitle}>Estimativa Paramétrica CUB</Text>
              <Text style={s.docSubtitle}>ABNT NBR 12721 — Custo Unitário Básico de Construção</Text>
            </View>
            <Text style={s.dataGeracao}>Gerado em: {dataStr}</Text>
          </View>
          <View style={s.separator} />
        </View>

        {/* Grid: Cliente + Parâmetros */}
        <View style={s.infoGrid}>
          {/* Bloco cliente */}
          <View style={s.infoBlock}>
            <Text style={s.infoLabel}>Cliente</Text>
            {cliente ? (
              <>
                <Text style={s.infoValue}>{cliente.nome}</Text>
                {cliente.endereco && (
                  <Text style={[s.infoValueNormal, { marginTop: 3 }]}>{cliente.endereco}</Text>
                )}
                {cliente.cnpjCpf && (
                  <Text style={[s.infoValueNormal, { marginTop: 2 }]}>CPF/CNPJ: {cliente.cnpjCpf}</Text>
                )}
              </>
            ) : (
              <Text style={s.infoValueNormal}>Estimativa avulsa (sem cliente)</Text>
            )}
          </View>

          {/* Bloco parâmetros */}
          <View style={s.infoBlock}>
            <Text style={s.infoLabel}>Parâmetros do cálculo</Text>
            <Text style={s.infoValue}>{projetoSelecionado.codigo} — {projetoSelecionado.nome}</Text>
            <Text style={[s.infoValueNormal, { marginTop: 3 }]}>
              Área construída: {fmtN(input.area)} m²  →  Área equivalente: {fmtN(areaEquivalente)} m²
            </Text>
            <Text style={[s.infoValueNormal, { marginTop: 2 }]}>
              Estado: {input.estado}  ·  Referência: {periodo}
            </Text>
            <Text style={[s.infoValueNormal, { marginTop: 2 }]}>
              BDI: {fmtN(input.bdi, 1)}%  ·  {input.desonerado ? 'Com desoneração' : 'Sem desoneração'}
            </Text>
          </View>
        </View>

        {/* CUB utilizado */}
        <View style={[s.resumoRow, { backgroundColor: C.slate100, borderWidth: 0.5, borderColor: C.slate300, borderRadius: 4, marginBottom: 10 }]}>
          <Text style={[s.resumoLabel, { fontFamily: 'Helvetica-Bold', color: C.slate900 }]}>
            CUB/m² utilizado ({periodo})
          </Text>
          <Text style={[s.resumoValor, { color: C.slate900, fontFamily: 'Helvetica-Bold' }]}>
            {fmtBRL(cubUtilizado)}/m²
          </Text>
        </View>

        {/* Tabela de composições */}
        <Text style={s.sectionTitle}>Composição do custo direto</Text>
        <View style={s.table}>
          {/* Cabeçalho */}
          <View style={s.tableHead}>
            <Text style={[s.tableHeadCell, s.colComponente]}>Componente</Text>
            <Text style={[s.tableHeadCell, s.colM2]}>CUB/m²</Text>
            <Text style={[s.tableHeadCell, s.colTotal]}>Total (R$)</Text>
            <Text style={[s.tableHeadCell, s.colPct]}>%</Text>
          </View>

          {/* Linhas */}
          {linhasComp.map((l, i) => (
            <View key={l.label} style={[s.tableRow, i % 2 === 1 ? s.tableRowAlt : {}]}>
              <Text style={[s.tableCell, s.colComponente]}>{l.label}</Text>
              <Text style={[s.tableCellMono, s.colM2]}>
                {fmtBRL(l.val / areaEquivalente)}/m²
              </Text>
              <Text style={[s.tableCellMono, s.colTotal]}>{fmtBRL(l.val)}</Text>
              <Text style={[s.tableCell, s.colPct]}>{fmtN(l.pct, 1)}%</Text>
            </View>
          ))}

          {/* Linha subtotal */}
          <View style={[s.tableRow, { backgroundColor: C.slate100 }]}>
            <Text style={[s.tableCell, s.colComponente, { fontFamily: 'Helvetica-Bold' }]}>
              Custo direto
            </Text>
            <Text style={[s.tableCellMono, s.colM2]}>
              {fmtBRL(cubUtilizado)}/m²
            </Text>
            <Text style={[s.tableCellMono, s.colTotal, { fontFamily: 'Helvetica-Bold' }]}>
              {fmtBRL(subtotal)}
            </Text>
            <Text style={[s.tableCell, s.colPct]}>100%</Text>
          </View>
        </View>

        {/* Resumo financeiro */}
        <Text style={s.sectionTitle}>Resumo financeiro</Text>
        <View style={s.resumoBox}>
          <View style={s.resumoRow}>
            <Text style={s.resumoLabel}>Custo direto (sem BDI)</Text>
            <Text style={s.resumoValor}>{fmtBRL(subtotal)}</Text>
          </View>
          <View style={s.resumoRow}>
            <Text style={s.resumoLabel}>BDI ({fmtN(input.bdi, 1)}%)</Text>
            <Text style={[s.resumoValor, { color: C.amber600 }]}>{fmtBRL(bdiValor)}</Text>
          </View>
          <View style={s.resumoTotalRow}>
            <Text style={s.resumoTotalLabel}>Estimativa total com BDI</Text>
            <Text style={s.resumoTotalValor}>{fmtBRL(total)}</Text>
          </View>
        </View>

        {/* Custo/m² final */}
        <View style={[s.resumoRow, { backgroundColor: C.slate100, borderRadius: 4, marginBottom: 14 }]}>
          <Text style={s.resumoLabel}>Custo por m² construído (com BDI)</Text>
          <Text style={[s.resumoValor, { fontFamily: 'Helvetica-Bold' }]}>
            {fmtBRL(total / input.area)}/m²
          </Text>
        </View>

        {/* Aviso metodológico */}
        <View style={s.aviso}>
          <Text style={s.avisoText}>
            AVISO: Esta estimativa é baseada no CUB ABNT NBR 12721 e NÃO inclui: projeto arquitetônico e
            complementares, terreno, instalações especiais, fundações especiais, elevadores, urbanização,
            paisagismo, impostos sobre serviços (ISS) ou demais itens não considerados no projeto-padrão
            selecionado. Utilize como referência paramétrica inicial. Para orçamento detalhado, consulte um
            profissional habilitado.
          </Text>
        </View>

        {/* Rodapé */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>OrçaLivre — Calculadora Paramétrica CUB</Text>
          <Text style={s.footerText}>Gerado em {dataStr}</Text>
        </View>

      </Page>
    </Document>
  );
}
