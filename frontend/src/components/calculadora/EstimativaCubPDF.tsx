// src/components/calculadora/EstimativaCubPDF.tsx
// Documento PDF da estimativa paramétrica CUB — 100% clean / white-label (@react-pdf/renderer)
import {
  Document, Page, View, Text, Image, StyleSheet,
} from '@react-pdf/renderer';
import type { Cliente, EmpresaPerfil } from '../../lib/api';
import type { ProjetoPadrao, CalculadoraInput, CalculadoraResultado } from '../../types/cub';
import {
  formatarDocumentoCliente,
  formatarDocumentoPerfil,
  formatarRegistroProfissional,
  montarLinhaSecundariaEmissor,
  obterEmailComercial,
} from '../../hooks/useEmpresaPerfil';
import {
  ITENS_EXCLUIDOS_CUB,
  NORMA_CUB_REFERENCIA,
  NOTA_TECNICA_CUB_RODAPE,
} from './itensExcluidosCub';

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

// ─── Paleta 100% clean / neutra ───────────────────────────────

const C = {
  slate900: '#0f172a',
  slate700: '#334155',
  slate500: '#64748b',
  slate300: '#cbd5e1',
  slate200: '#e2e8f0',
  slate100: '#f1f5f9',
  slate50:  '#f8fafc',
  white:    '#ffffff',
};

// ─── Estilos ──────────────────────────────────────────────────

const s = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: C.slate700,
    paddingTop: 34,
    paddingBottom: 46,
    paddingHorizontal: 38,
    backgroundColor: C.white,
  },

  // ── Cabeçalho clean / white-label
  emissorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  emissorLogo: {
    maxHeight: 42,
    maxWidth: 130,
    objectFit: 'contain',
    marginRight: 12,
  },
  emissorInfo: { flex: 1 },
  emissorNome: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  emissorMeta: {
    fontSize: 7.5,
    color: C.slate500,
    marginTop: 2,
  },
  emissorDivider: {
    borderBottomWidth: 0.75,
    borderBottomColor: C.slate200,
    marginBottom: 10,
  },
  header: { marginBottom: 16 },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  docTitle: {
    fontSize: 15,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  docSubtitle: { fontSize: 8, color: C.slate500, marginTop: 2 },
  dataGeracao: { fontSize: 8, color: C.slate500, textAlign: 'right', marginTop: 4 },
  separator: { borderBottomWidth: 1, borderBottomColor: C.slate300, marginBottom: 12 },

  // ── Bloco de informações (grid 2 colunas)
  infoGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  infoBlock: {
    flex: 1,
    backgroundColor: C.slate50,
    borderWidth: 0.75,
    borderColor: C.slate200,
    borderRadius: 4,
    padding: 9,
  },
  infoLabel: { fontSize: 7, color: C.slate500, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 3 },
  infoValue: { fontSize: 9, color: C.slate900, fontFamily: 'Helvetica-Bold' },
  infoValueNormal: { fontSize: 8.5, color: C.slate700 },

  // ── Tabela de composição
  sectionTitle: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: C.slate700,
    marginBottom: 5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  table: { marginBottom: 12 },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: C.slate100,
    borderTopWidth: 0.75,
    borderTopColor: C.slate300,
    borderBottomWidth: 1,
    borderBottomColor: C.slate500,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  tableHeadCell: {
    fontSize: 7.5,
    color: C.slate900,
    fontFamily: 'Helvetica-Bold',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: C.slate200,
  },
  tableRowAlt: { backgroundColor: C.slate50 },
  tableCell: { fontSize: 8.5, color: C.slate700 },
  tableCellMono: { fontSize: 8.5, color: C.slate700, fontFamily: 'Helvetica' },

  colComponente: { flex: 2 },
  colM2:         { flex: 2, textAlign: 'right' },
  colTotal:      { flex: 2, textAlign: 'right' },
  colPct:        { flex: 1, textAlign: 'right' },

  // ── Resumo financeiro
  resumoBox: {
    backgroundColor: C.white,
    borderWidth: 0.75,
    borderColor: C.slate300,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 10,
  },
  resumoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5.5,
    paddingHorizontal: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: C.slate200,
  },
  resumoLabel: { fontSize: 8.5, color: C.slate700 },
  resumoValor: { fontSize: 8.5, color: C.slate900, fontFamily: 'Helvetica' },
  resumoTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7.5,
    paddingHorizontal: 10,
    backgroundColor: C.slate100,
    borderTopWidth: 1,
    borderTopColor: C.slate700,
  },
  resumoTotalLabel: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  resumoTotalValor: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },

  // ── Aviso neutro (8 itens excluídos — ABNT NBR 12.721)
  aviso: {
    borderWidth: 0.75,
    borderColor: C.slate300,
    backgroundColor: C.slate50,
    borderRadius: 4,
    padding: 7,
    marginBottom: 14,
  },
  avisoTitle: {
    fontSize: 7.2,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  avisoGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  avisoCol: {
    flex: 1,
    gap: 2.2,
  },
  avisoItem: {
    fontSize: 6.6,
    color: C.slate700,
    lineHeight: 1.3,
  },
  avisoItemBold: {
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
  },
  avisoText: {
    fontSize: 6.5,
    color: C.slate500,
    lineHeight: 1.3,
    marginTop: 4,
    paddingTop: 3.5,
    borderTopWidth: 0.5,
    borderTopColor: C.slate200,
  },

  // ── Bloco de 2 assinaturas
  assinaturasWrap: { marginTop: 6 },
  localData: {
    textAlign: 'center',
    fontSize: 8,
    color: C.slate500,
    marginBottom: 22,
  },
  assinaturasGrid: {
    flexDirection: 'row',
    gap: 28,
  },
  assinaturaCol: {
    flex: 1,
    alignItems: 'center',
  },
  assinaturaLinha: {
    width: '90%',
    borderBottomWidth: 0.85,
    borderBottomColor: C.slate700,
    marginBottom: 5,
    height: 12,
  },
  assinaturaCargo: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: C.slate500,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
    textAlign: 'center',
  },
  assinaturaNome: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: C.slate900,
    textAlign: 'center',
  },
  assinaturaDetalhe: {
    fontSize: 7.5,
    color: C.slate500,
    textAlign: 'center',
    marginTop: 1,
  },

  // ── Rodapé
  footer: {
    position: 'absolute',
    bottom: 22,
    left: 38,
    right: 38,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 0.5,
    borderTopColor: C.slate300,
    paddingTop: 5,
  },
  footerText: { fontSize: 7, color: C.slate500 },
});

// ─── Props ────────────────────────────────────────────────────

interface Props {
  resultado:          CalculadoraResultado;
  projetoSelecionado: ProjetoPadrao;
  input:              CalculadoraInput;
  cliente:            Cliente | null;
  empresa?:           EmpresaPerfil | null;
}

// ─── Componente ───────────────────────────────────────────────

export default function EstimativaCubPDF({
  resultado, projetoSelecionado, input, cliente, empresa,
}: Props) {
  const {
    materiais, maoDeObra, despesasAdm, equipamentos,
    subtotal, bdiValor, total, cubUtilizado, areaEquivalente,
  } = resultado;

  const hoje    = new Date();
  const dataStr = fmtData(hoje);
  const periodo = `${MESES[input.mes - 1]}/${input.ano}`;

  const areaEqSegura = areaEquivalente > 0 ? areaEquivalente : 0;
  const areaSegura = input.area > 0 ? input.area : 0;

  const linhasComp = [
    { label: 'Materiais',     val: materiais,    pct: subtotal > 0 ? (materiais    / subtotal) * 100 : 0 },
    { label: 'Mão de obra',   val: maoDeObra,   pct: subtotal > 0 ? (maoDeObra   / subtotal) * 100 : 0 },
    { label: 'Despesas adm.', val: despesasAdm,  pct: subtotal > 0 ? (despesasAdm  / subtotal) * 100 : 0 },
    { label: 'Equipamentos',  val: equipamentos, pct: subtotal > 0 ? (equipamentos / subtotal) * 100 : 0 },
  ];

  // Emissor (white-label)
  const nomeEmissor = empresa?.nome?.trim() || null;
  const linhaSecundaria = montarLinhaSecundariaEmissor(empresa);
  const logoValida = Boolean(
    empresa?.logoBase64 &&
    (empresa.logoBase64.startsWith('data:image/png;base64,') ||
      empresa.logoBase64.startsWith('data:image/jpeg;base64,')),
  );
  const temBlocoEmissor = Boolean(logoValida || nomeEmissor || linhaSecundaria);

  // Dados das assinaturas
  const cidadeUf = empresa?.cidadeUf?.trim() || null;
  const localData = cidadeUf ? `${cidadeUf}, ${dataStr}` : dataStr;
  const respTecnico = empresa?.responsavelTecnico?.trim() || null;
  const nomePrincipalResp = respTecnico || nomeEmissor || 'Responsável Técnico';
  const registro = formatarRegistroProfissional(empresa);
  const docEmissor = formatarDocumentoPerfil(empresa);
  const telefone = empresa?.telefone?.trim() || null;
  const emailComercial = obterEmailComercial(empresa);
  const linhaRazaoDoc =
    respTecnico && nomeEmissor && respTecnico.toLowerCase() !== nomeEmissor.toLowerCase()
      ? [nomeEmissor, docEmissor].filter(Boolean).join(' · ')
      : docEmissor || '';
  const linhaContato = [telefone, emailComercial].filter(Boolean).join(' · ');
  const docCliente = formatarDocumentoCliente(cliente?.cnpjCpf);

  return (
    <Document>
      <Page size="A4" style={s.page}>

        {/* Bloco Emissor (white-label) */}
        {temBlocoEmissor && (
          <>
            <View style={s.emissorRow}>
              {logoValida && (
                <Image src={empresa!.logoBase64!} style={s.emissorLogo} />
              )}
              <View style={s.emissorInfo}>
                {nomeEmissor && <Text style={s.emissorNome}>{nomeEmissor}</Text>}
                {linhaSecundaria ? (
                  <Text style={s.emissorMeta}>{linhaSecundaria}</Text>
                ) : null}
              </View>
            </View>
            <View style={s.emissorDivider} />
          </>
        )}

        {/* Cabeçalho do documento */}
        <View style={s.header}>
          <View style={s.headerTop}>
            <View>
              <Text style={s.docTitle}>Estimativa Paramétrica CUB</Text>
              <Text style={s.docSubtitle}>ABNT NBR 12721 — Custo Unitário Básico de Construção</Text>
            </View>
            <Text style={s.dataGeracao}>Emitido em: {dataStr}</Text>
          </View>
          <View style={s.separator} />
        </View>

        {/* Grid: Cliente + Parâmetros */}
        <View style={s.infoGrid}>
          <View style={s.infoBlock}>
            <Text style={s.infoLabel}>Cliente</Text>
            {cliente ? (
              <>
                <Text style={s.infoValue}>{cliente.nome}</Text>
                {cliente.endereco && (
                  <Text style={[s.infoValueNormal, { marginTop: 3 }]}>{cliente.endereco}</Text>
                )}
                {docCliente && (
                  <Text style={[s.infoValueNormal, { marginTop: 2 }]}>{docCliente}</Text>
                )}
              </>
            ) : (
              <Text style={s.infoValueNormal}>Estimativa avulsa (sem cliente)</Text>
            )}
          </View>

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
        <View style={[s.resumoRow, { backgroundColor: C.slate50, borderWidth: 0.75, borderColor: C.slate300, borderRadius: 4, marginBottom: 10 }]}>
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
          <View style={s.tableHead}>
            <Text style={[s.tableHeadCell, s.colComponente]}>Componente</Text>
            <Text style={[s.tableHeadCell, s.colM2]}>CUB/m²</Text>
            <Text style={[s.tableHeadCell, s.colTotal]}>Total (R$)</Text>
            <Text style={[s.tableHeadCell, s.colPct]}>%</Text>
          </View>

          {linhasComp.map((l, i) => (
            <View key={l.label} style={[s.tableRow, i % 2 === 1 ? s.tableRowAlt : {}]}>
              <Text style={[s.tableCell, s.colComponente]}>{l.label}</Text>
              <Text style={[s.tableCellMono, s.colM2]}>
                {areaEqSegura > 0 ? `${fmtBRL(l.val / areaEqSegura)}/m²` : '—'}
              </Text>
              <Text style={[s.tableCellMono, s.colTotal]}>{fmtBRL(l.val)}</Text>
              <Text style={[s.tableCell, s.colPct]}>{fmtN(l.pct, 1)}%</Text>
            </View>
          ))}

          <View style={[s.tableRow, { backgroundColor: C.slate100 }]}>
            <Text style={[s.tableCell, s.colComponente, { fontFamily: 'Helvetica-Bold', color: C.slate900 }]}>
              Custo direto
            </Text>
            <Text style={[s.tableCellMono, s.colM2]}>
              {fmtBRL(cubUtilizado)}/m²
            </Text>
            <Text style={[s.tableCellMono, s.colTotal, { fontFamily: 'Helvetica-Bold', color: C.slate900 }]}>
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
            <Text style={[s.resumoValor, { color: C.slate700 }]}>{fmtBRL(bdiValor)}</Text>
          </View>
          <View style={s.resumoTotalRow}>
            <Text style={s.resumoTotalLabel}>Estimativa total com BDI</Text>
            <Text style={s.resumoTotalValor}>{fmtBRL(total)}</Text>
          </View>
        </View>

        {/* Custo/m² final */}
        <View style={[s.resumoRow, { backgroundColor: C.slate50, borderWidth: 0.75, borderColor: C.slate200, borderRadius: 4, marginBottom: 12 }]}>
          <Text style={s.resumoLabel}>Custo por m² construído (com BDI)</Text>
          <Text style={[s.resumoValor, { fontFamily: 'Helvetica-Bold' }]}>
            {areaSegura > 0 ? `${fmtBRL(total / areaSegura)}/m²` : '—'}
          </Text>
        </View>

        {/* Nota técnica compacta: 8 itens excluídos do CUB (ABNT NBR 12.721) */}
        <View style={s.aviso} wrap={false}>
          <Text style={s.avisoTitle}>
            ITENS NÃO INCLUÍDOS NO CUB ({NORMA_CUB_REFERENCIA})
          </Text>
          <View style={s.avisoGrid}>
            <View style={s.avisoCol}>
              {ITENS_EXCLUIDOS_CUB.slice(0, 4).map((item) => (
                <Text key={item.numero} style={s.avisoItem}>
                  <Text style={s.avisoItemBold}>{item.numero}. {item.titulo}: </Text>
                  {item.resumoPdf}
                </Text>
              ))}
            </View>
            <View style={s.avisoCol}>
              {ITENS_EXCLUIDOS_CUB.slice(4, 8).map((item) => (
                <Text key={item.numero} style={s.avisoItem}>
                  <Text style={s.avisoItemBold}>{item.numero}. {item.titulo}: </Text>
                  {item.resumoPdf}
                </Text>
              ))}
            </View>
          </View>
          <Text style={s.avisoText}>{NOTA_TECNICA_CUB_RODAPE}</Text>
        </View>

        {/* Bloco de 2 assinaturas */}
        <View style={s.assinaturasWrap} wrap={false}>
          <Text style={s.localData}>{localData}</Text>
          <View style={s.assinaturasGrid}>
            <View style={s.assinaturaCol}>
              <View style={s.assinaturaLinha} />
              <Text style={s.assinaturaCargo}>Responsável Técnico / Contratada</Text>
              <Text style={s.assinaturaNome}>{nomePrincipalResp}</Text>
              {registro && <Text style={s.assinaturaDetalhe}>{registro}</Text>}
              {linhaRazaoDoc && <Text style={s.assinaturaDetalhe}>{linhaRazaoDoc}</Text>}
              {linhaContato && <Text style={s.assinaturaDetalhe}>{linhaContato}</Text>}
            </View>
            <View style={s.assinaturaCol}>
              <View style={s.assinaturaLinha} />
              <Text style={s.assinaturaCargo}>De acordo — Cliente / Contratante</Text>
              <Text style={s.assinaturaNome}>{cliente?.nome?.trim() || 'Cliente / Contratante'}</Text>
              {docCliente && <Text style={s.assinaturaDetalhe}>{docCliente}</Text>}
            </View>
          </View>
        </View>

        {/* Rodapé neutro */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>
            {nomeEmissor || 'Estimativa Paramétrica CUB — ABNT NBR 12721'}
          </Text>
          <Text style={s.footerText}>Emitido em {dataStr}</Text>
        </View>

      </Page>
    </Document>
  );
}
