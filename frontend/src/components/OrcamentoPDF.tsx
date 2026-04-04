// src/components/OrcamentoPDF.tsx
// ============================================================
// Documento PDF do orçamento — gerado client-side via
// @react-pdf/renderer. Usa apenas os primitivos da lib:
// Document, Page, View, Text, StyleSheet.
// NÃO usa hooks, contexto React nem imports de OrcamentoPage.
// ============================================================

import { Document, Page, View, Text, StyleSheet } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import type { Orcamento, OrcamentoItemNode } from '../lib/api';

// ─── Paleta de cores (espelha as variáveis CSS do app) ──────
const C = {
  purple900: '#013a47',
  purple800: '#3b0764',
  purple700: '#037a96',
  purple600: '#0588A6',
  purple400: '#36adc6',
  purple100: '#d0eef4',
  slate900:  '#0f172a',
  slate700:  '#334155',
  slate600:  '#475569',
  slate400:  '#94a3b8',
  slate300:  '#cbd5e1',
  slate100:  '#f1f5f9',
  white:     '#ffffff',
};

// ─── Estilos ────────────────────────────────────────────────
const S = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: C.slate700,
    backgroundColor: C.white,
    paddingTop: 36,
    paddingBottom: 36,
    paddingHorizontal: 32,
  },

  // Cabeçalho
  headerWrap: { marginBottom: 16 },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: C.purple600,
    marginBottom: 6,
  },
  headerMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 10,
  },
  headerMetaItem: { fontSize: 8, color: C.slate600 },
  headerMetaLabel: { fontFamily: 'Helvetica-Bold', color: C.slate900 },
  separator: {
    borderBottomWidth: 1.5,
    borderBottomColor: C.purple700,
    marginBottom: 12,
  },

  // Tabela
  tableWrap: { flex: 1 },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: C.slate900,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 3,
    marginBottom: 1,
  },
  thText: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    color: C.slate400,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },

  // Linhas
  rowCap: {
    flexDirection: 'row',
    backgroundColor: C.purple900,
    paddingVertical: 5,
    paddingHorizontal: 6,
    marginBottom: 1,
  },
  rowCapText: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    color: C.white,
    letterSpacing: 0.3,
  },
  rowGrupo: {
    flexDirection: 'row',
    backgroundColor: C.slate100,
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginBottom: 1,
  },
  rowGrupoText: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    color: C.slate700,
  },
  rowItem: {
    flexDirection: 'row',
    backgroundColor: C.white,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: C.slate300,
  },
  rowItemText: { fontSize: 8, color: C.slate700 },

  // Células (larguras fixas)
  colCodigo:    { width: 60 },
  colDescricao: { flex: 1 },
  colUn:        { width: 28, textAlign: 'center' },
  colQtd:       { width: 44, textAlign: 'right' },
  colPreco:     { width: 68, textAlign: 'right' },
  colTotal:     { width: 72, textAlign: 'right' },

  // Rodapé financeiro
  footer: {
    marginTop: 16,
    borderTopWidth: 1.5,
    borderTopColor: C.purple700,
    paddingTop: 8,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: 3,
    gap: 12,
  },
  footerLabel: { fontSize: 8, color: C.slate600, minWidth: 120, textAlign: 'right' },
  footerValue: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9,
    color: C.slate900,
    minWidth: 80,
    textAlign: 'right',
  },
  footerTotal: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 11,
    color: C.purple600,
    minWidth: 80,
    textAlign: 'right',
  },
  footerLabelTotal: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9,
    color: C.slate900,
    minWidth: 120,
    textAlign: 'right',
  },
});

// ─── Helpers de formatação ──────────────────────────────────
function fmtN(v: number | null | undefined): string {
  if (v == null) return '—';
  return Number(v).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  return `R$ ${fmtN(v)}`;
}

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

const STATUS_LABEL: Record<string, string> = {
  RASCUNHO:  'Rascunho',
  APROVADO:  'Aprovado',
  ENVIADO:   'Enviado',
  ARQUIVADO: 'Arquivado',
};

// ─── Flatten da árvore (sem depender de OrcamentoPage) ──────
type FlatRow = OrcamentoItemNode & { depth: number };

function flatten(nodes: OrcamentoItemNode[], d = 0): FlatRow[] {
  const result: FlatRow[] = [];
  for (const node of nodes) {
    result.push({ ...node, depth: d });
    if (node.filhos?.length) {
      result.push(...flatten(node.filhos, d + 1));
    }
  }
  return result;
}

// ─── Célula da tabela ───────────────────────────────────────
function Cel({
  style,
  textStyle,
  children,
}: {
  style: Style;
  textStyle: Style;
  children: string;
}) {
  return (
    <View style={style}>
      <Text style={textStyle}>{children}</Text>
    </View>
  );
}

// ─── Props ──────────────────────────────────────────────────
interface Props {
  orc: Orcamento;
  arvore: OrcamentoItemNode[];
  totalAtual: number;
  bdi: number;
  totalComBdi: number;
}

// ─── Componente principal ───────────────────────────────────
export default function OrcamentoPDF({
  orc,
  arvore,
  totalAtual,
  bdi,
  totalComBdi,
}: Props) {
  const rows = flatten(arvore);
  const bdiValor = totalComBdi - totalAtual;

  return (
    <Document
      title={orc.nome}
      author="ObrasMais"
      subject="Orçamento de Obras"
    >
      <Page size="A4" style={S.page}>

        {/* ── Cabeçalho ─────────────────────────────────── */}
        <View style={S.headerWrap}>
          <Text style={S.headerTitle}>{orc.nome}</Text>

          <View style={S.headerMeta}>
            <Text style={S.headerMetaItem}>
              <Text style={S.headerMetaLabel}>Cliente: </Text>
              {orc.cliente?.nome ?? '— Sem cliente —'}
            </Text>
            <Text style={S.headerMetaItem}>
              <Text style={S.headerMetaLabel}>Estado: </Text>
              {orc.estado ?? '—'}
            </Text>
            <Text style={S.headerMetaItem}>
              <Text style={S.headerMetaLabel}>Data: </Text>
              {fmtData(orc.createdAt)}
            </Text>
            <Text style={S.headerMetaItem}>
              <Text style={S.headerMetaLabel}>Status: </Text>
              {STATUS_LABEL[orc.status] ?? orc.status}
            </Text>
          </View>

          <View style={S.separator} />
        </View>

        {/* ── Tabela ────────────────────────────────────── */}
        <View style={S.tableWrap}>

          {/* Cabeçalho da tabela */}
          <View style={S.tableHeader}>
            <Cel style={S.colCodigo}   textStyle={S.thText}>CÓDIGO</Cel>
            <Cel style={S.colDescricao} textStyle={S.thText}>DESCRIÇÃO</Cel>
            <Cel style={S.colUn}       textStyle={{ ...S.thText, textAlign: 'center' }}>UN</Cel>
            <Cel style={S.colQtd}      textStyle={{ ...S.thText, textAlign: 'right' }}>QTD</Cel>
            <Cel style={S.colPreco}    textStyle={{ ...S.thText, textAlign: 'right' }}>PREÇO UNIT.</Cel>
            <Cel style={S.colTotal}    textStyle={{ ...S.thText, textAlign: 'right' }}>TOTAL</Cel>
          </View>

          {/* Linhas */}
          {rows.map((row) => {
            if (row.nivel === 1) {
              return (
                <View key={row.id} style={S.rowCap} wrap={false}>
                  <View style={{ flex: 1, flexDirection: 'row' }}>
                    <Text style={{ ...S.rowCapText, width: 60 }}>
                      {row.codigo ?? ''}
                    </Text>
                    <Text style={{ ...S.rowCapText, flex: 1 }}>
                      {row.descricao}
                    </Text>
                  </View>
                </View>
              );
            }

            if (row.nivel === 2) {
              return (
                <View key={row.id} style={S.rowGrupo} wrap={false}>
                  <Cel style={S.colCodigo}    textStyle={S.rowGrupoText}>{row.codigo ?? ''}</Cel>
                  <Cel style={S.colDescricao} textStyle={S.rowGrupoText}>{row.descricao}</Cel>
                  <Cel style={S.colUn}        textStyle={{ ...S.rowGrupoText, textAlign: 'center' }}>{''}</Cel>
                  <Cel style={S.colQtd}       textStyle={{ ...S.rowGrupoText, textAlign: 'right' }}>{''}</Cel>
                  <Cel style={S.colPreco}     textStyle={{ ...S.rowGrupoText, textAlign: 'right' }}>{''}</Cel>
                  <Cel style={S.colPreco}     textStyle={{ ...S.rowGrupoText, textAlign: 'right' }}>{''}</Cel>
                </View>
              );
            }

            // nivel 3 — item
            return (
              <View key={row.id} style={S.rowItem} wrap={false}>
                <Cel style={S.colCodigo}    textStyle={S.rowItemText}>{row.codigo ?? ''}</Cel>
                <Cel style={S.colDescricao} textStyle={S.rowItemText}>{row.descricao}</Cel>
                <Cel style={S.colUn}        textStyle={{ ...S.rowItemText, textAlign: 'center' }}>{row.unidade ?? ''}</Cel>
                <Cel style={S.colQtd}       textStyle={{ ...S.rowItemText, textAlign: 'right' }}>{fmtN(row.quantidade)}</Cel>
                <Cel style={S.colPreco}     textStyle={{ ...S.rowItemText, textAlign: 'right' }}>{fmtBRL(row.precoUnitario)}</Cel>
                <Cel style={S.colTotal}     textStyle={{ ...S.rowItemText, textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>{fmtBRL(row.total)}</Cel>
              </View>
            );
          })}
        </View>

        {/* ── Rodapé financeiro ─────────────────────────── */}
        <View style={S.footer}>
          <View style={S.footerRow}>
            <Text style={S.footerLabel}>Total sem BDI</Text>
            <Text style={S.footerValue}>{fmtBRL(totalAtual)}</Text>
          </View>
          <View style={S.footerRow}>
            <Text style={S.footerLabel}>BDI ({bdi.toFixed(2)}%)</Text>
            <Text style={S.footerValue}>+ {fmtBRL(bdiValor)}</Text>
          </View>
          <View style={S.footerRow}>
            <Text style={S.footerLabelTotal}>Total com BDI</Text>
            <Text style={S.footerTotal}>{fmtBRL(totalComBdi)}</Text>
          </View>
        </View>

      </Page>
    </Document>
  );
}
