// src/pages/Dashboard.tsx
// ============================================================
// Dashboard de análise de orçamento.
// Seleciona um orçamento via modal e exibe:
//   - Cards financeiros (valores do endpoint /dashboard/:id)
//   - Tabela Material × Mão de Obra (mesma lógica de Relatorios.tsx)
//   - Composições Abertas (accordion idêntico ao de Relatorios.tsx)
//     com resolverHierarquia, renderNodos e estados Set<string>
// ============================================================

import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { orcamentosApi, dashboardApi, sinapiApi } from '../lib/api';
import type {
  Orcamento,
  DashboardStats,
  DashboardCapitulo,
  DashboardItem,
  CurvaAbcItem,
} from '../lib/api';

// ─── Mesma lista de Relatorios.tsx ───────────────────────────

const PALAVRAS_MAO_DE_OBRA = [
  'SERVENTE', 'PEDREIRO', 'CARPINTEIRO', 'ENCANADOR',
  'ELETRICISTA', 'PINTOR', 'ARMADOR',
  'HORISTA', 'ENCARGOS COMPLEMENTARES',
  'OPERADOR', 'OFICIAL', 'AJUDANTE', 'MOTORISTA', 'VIGIA',
  'MESTRE', 'ENCARREGADO', 'TÉCNICO', 'ENGENHEIRO', 'TOPÓGRAFO', 'AUXILIAR',
  'CALDEIREIRO', 'MONTADOR', 'SOLDADOR', 'SERRALHEIRO',
  'IMPERMEABILIZADOR', 'AZULEJISTA', 'GESSEIRO', 'MARMORISTA',
  'VIDRACEIRO', 'JARDINEIRO',
];

// ─── Interfaces idênticas às de Relatorios.tsx ───────────────

interface NodoHierarquia {
  codigo:         string;
  descricao:      string;
  unidade:        string;
  coeficiente:    number;
  quantidadeReal: number;
  precoUnitario:  number;
  custoTotal:     number;
  tipo:           'INSUMO' | 'COMPOSICAO';
  tipoClassificado: 'MATERIAL' | 'MAO_DE_OBRA';
  filhos:         NodoHierarquia[];
}

interface ItemAberto {
  itemId:         string;
  codigo:         string;
  descricao:      string;
  unidade:        string;
  quantidade:     number;
  precoUnitario:  number;
  totalOrcamento: number;
  hierarquia:     NodoHierarquia[];
}

interface CapituloAberto {
  numero:         string;
  nome:           string;
  itens:          ItemAberto[];
  totalOrcamento: number;
}

// ─── resolverHierarquia — cópia exata de Relatorios.tsx ──────

async function resolverHierarquia(
  codigo: string,
  quantidadeParent: number,
  uf: string,
  desonerado: boolean,
  profundidade = 0,
  visitados: Set<string> = new Set(),
): Promise<NodoHierarquia[]> {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  let comp;
  try {
    comp = await sinapiApi.detalheComposicao(codigo, uf || undefined, desonerado);
  } catch {
    return [];
  }

  const resultado: NodoHierarquia[] = [];

  for (const it of comp.itens ?? []) {
    const coef      = Number(it.coeficiente);
    const qtdFilho  = coef * quantidadeParent;
    const preco     = Number(it.precoUnitario ?? 0);
    const descUpper = it.itemDescricao.toUpperCase();
    const tipoClass: 'MATERIAL' | 'MAO_DE_OBRA' =
      PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p)) ? 'MAO_DE_OBRA' : 'MATERIAL';

    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: qtdFilho * preco,
        tipo: 'INSUMO', tipoClassificado: tipoClass, filhos: [],
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      const filhos = await resolverHierarquia(
        it.itemCodigo, qtdFilho, uf, desonerado, profundidade + 1, new Set(visitados),
      );
      const custoFilhos = filhos.reduce((s, f) => s + f.custoTotal, 0);
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: custoFilhos || qtdFilho * preco,
        tipo: 'COMPOSICAO', tipoClassificado: tipoClass, filhos,
      });
    }
  }

  return resultado;
}

// ─── TIPO_COR — cópia exata de Relatorios.tsx ────────────────

const TIPO_COR: Record<string, string> = {
  MATERIAL:    '#16a34a',
  MAO_DE_OBRA: '#1d4ed8',
  EQUIPAMENTO: '#d97706',
};

// ─── renderNodos — cópia exata de Relatorios.tsx ─────────────

function renderNodos(
  nodos: NodoHierarquia[],
  visivel: boolean,
  prefixKey: string,
  depth: number,
  subCompAbertos: Set<string>,
  toggleSubComp: (key: string) => void,
): React.ReactElement[] {
  const rows: React.ReactElement[] = [];
  const indentBase = 12 + depth * 14;

  for (let i = 0; i < nodos.length; i++) {
    const nodo = nodos[i];
    const key  = `${prefixKey}-${i}`;

    if (nodo.tipo === 'INSUMO') {
      const cor = TIPO_COR[nodo.tipoClassificado] ?? TIPO_COR.MATERIAL;
      rows.push(
        <tr key={key} className="rpt-ca-row-ins" style={{ display: visivel ? 'table-row' : 'none' }}>
          <td style={{ paddingLeft: indentBase }} />
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#64748b' }}>
            <span style={{ color: cor, marginRight: 4, fontSize: 10 }}>●</span>
            {nodo.codigo}
          </td>
          <td style={{ color: '#334155', lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#475569' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 600, color: '#334155' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
    } else {
      // COMPOSICAO — linha clicável com ▶/▼ se tiver filhos
      const subAberto = subCompAbertos.has(key);
      const temFilhos = nodo.filhos.length > 0;
      rows.push(
        <tr
          key={key}
          className="rpt-ca-row-subcomp"
          style={{ display: visivel ? 'table-row' : 'none', cursor: temFilhos ? 'pointer' : 'default' }}
          onClick={temFilhos ? () => toggleSubComp(key) : undefined}
        >
          <td style={{ paddingLeft: indentBase }}>
            {temFilhos && <span className="rpt-ca-icon">{subAberto ? '▼' : '▶'}</span>}
          </td>
          <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6d28d9' }}>
            {nodo.codigo}
          </td>
          <td style={{ color: '#4c1d95', fontWeight: 600, lineHeight: 1.3 }}>{nodo.descricao}</td>
          <td style={{ color: '#64748b' }}>{nodo.unidade}</td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#6d28d9' }}>
            {nodo.quantidadeReal.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#6d28d9' }}>
            {fmtBRL(nodo.precoUnitario)}
          </td>
          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#6d28d9' }}>
            {fmtBRL(nodo.custoTotal)}
          </td>
        </tr>,
      );
      if (temFilhos) {
        rows.push(...renderNodos(
          nodo.filhos, visivel && subAberto, key, depth + 1, subCompAbertos, toggleSubComp,
        ));
      }
    }
  }

  return rows;
}

// ─── Helpers ────────────────────────────────────────────────

function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  const n = Number(v);
  if (isNaN(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

// ─── CSS ────────────────────────────────────────────────────

const PAGE_CSS = `
  .dash-section-title {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #94a3b8;
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dash-section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #e2e8f0;
  }

  /* ── Cards financeiros ── */
  .dash-card {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .dash-card-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .8px;
    color: #94a3b8;
  }
  .dash-card-value {
    font-size: 20px;
    font-weight: 700;
    font-family: 'DM Mono', monospace;
    color: #1e293b;
    letter-spacing: -.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dash-card-hint { font-size: 11px; color: #94a3b8; }
  .dash-card.destaque {
    background: linear-gradient(135deg, #4c1d95 0%, #6d28d9 60%, #7c3aed 100%);
    border-color: transparent;
  }
  .dash-card.destaque .dash-card-label { color: rgba(255,255,255,.65); }
  .dash-card.destaque .dash-card-value { color: white; font-size: 22px; }

  /* ── Modal ── */
  .dash-modal-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,.5);
    z-index: 1000; display: flex; align-items: center;
    justify-content: center; padding: 16px;
  }
  .dash-modal-box {
    background: white; border-radius: 14px; width: 660px;
    max-width: 100%; max-height: 80vh; overflow: hidden;
    display: flex; flex-direction: column;
    box-shadow: 0 20px 60px rgba(0,0,0,.25);
  }
  .dash-modal-header {
    padding: 20px 24px 16px; border-bottom: 1px solid #f1f5f9;
    display: flex; align-items: center; gap: 10px;
  }
  .dash-modal-titulo { flex: 1; font-size: 16px; font-weight: 700; color: #1e293b; }
  .dash-modal-close {
    background: none; border: none; font-size: 18px; color: #94a3b8;
    cursor: pointer; padding: 4px 8px; border-radius: 6px; line-height: 1;
    transition: color .12s, background .12s;
  }
  .dash-modal-close:hover { color: #475569; background: #f1f5f9; }
  .dash-modal-search {
    width: 100%; box-sizing: border-box; padding: 9px 14px;
    border: 1px solid #e2e8f0; border-radius: 8px; font-size: 13px;
    color: #1e293b; font-family: 'DM Sans', sans-serif; outline: none;
    transition: border-color .15s, box-shadow .15s;
  }
  .dash-modal-search:focus { border-color: #a78bfa; box-shadow: 0 0 0 3px rgba(124,58,237,.1); }
  .dash-modal-body {
    flex: 1; overflow-y: auto; padding: 12px 24px 24px;
    display: flex; flex-direction: column; gap: 10px;
  }
  .dash-modal-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .dash-modal-table thead tr { background: #f8fafc; }
  .dash-modal-table thead th {
    padding: 8px 12px; text-align: left; font-size: 10px; font-weight: 700;
    letter-spacing: .8px; text-transform: uppercase; color: #94a3b8;
    border-bottom: 2px solid #e2e8f0; white-space: nowrap;
  }
  .dash-modal-table tbody tr {
    border-bottom: 1px solid #f1f5f9; cursor: pointer; transition: background .1s;
  }
  .dash-modal-table tbody tr:hover { background: #f5f3ff; }
  .dash-modal-table tbody td { padding: 10px 12px; color: #334155; }

  /* ── Tabela Material × Mão de Obra (rpt-resumo-table) ── */
  .rpt-resumo-table {
    width: 100%; border-collapse: collapse; font-size: 12px;
  }
  .rpt-resumo-table thead tr { background: #1e1b4b; color: white; }
  .rpt-resumo-table thead th {
    padding: 10px 12px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase; white-space: nowrap;
    color: white;
  }
  .rpt-resumo-table thead th.right { text-align: right; }
  .rpt-resumo-table tbody td {
    padding: 8px 12px; border-bottom: 1px solid #f1f5f9;
  }
  .rpt-resumo-table tbody tr:hover td { background: #fafafa; }
  .rpt-resumo-table tbody tr.cap-total td {
    padding: 9px 12px; background: #f1f5f9; border-top: 2px solid #e2e8f0;
    font-weight: 700; color: #1e293b;
  }

  /* ── Accordion composições abertas (rpt-ca-*) — idêntico ao Relatorios.tsx ── */
  .rpt-ca-table {
    width: 100%; border-collapse: collapse; font-size: 12px; table-layout: fixed;
  }
  .rpt-ca-table thead tr { background: #1e293b; color: white; }
  .rpt-ca-table thead th {
    padding: 10px 12px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase;
    white-space: nowrap; overflow: hidden; color: white;
  }
  .rpt-ca-table thead th.right { text-align: right; }

  /* Linha de capítulo (nível 1) */
  .rpt-ca-row-cap {
    background: #f5f3ff; border-left: 4px solid #7c3aed;
    cursor: pointer; transition: background .1s;
  }
  .rpt-ca-row-cap:hover { background: #ede9fe; }
  .rpt-ca-row-cap td {
    padding: 9px 12px; font-weight: 700; font-size: 12px; color: #4c1d95;
    border-top: 2px solid #c4b5fd; border-bottom: 1px solid #ddd6fe; overflow: hidden;
  }

  /* Linha de item (nível 2) */
  .rpt-ca-row-item { background: #f8fafc; cursor: pointer; transition: background .1s; }
  .rpt-ca-row-item:hover { background: #f1f5f9; }
  .rpt-ca-row-item td {
    padding: 8px 12px; font-size: 12px; color: #334155;
    border-bottom: 1px solid #e2e8f0; overflow: hidden;
  }

  /* Linha de insumo (nível 3) */
  .rpt-ca-row-ins td {
    padding: 7px 12px 7px 28px; font-size: 11px; color: #475569;
    border-bottom: 1px solid #f1f5f9; background: white; overflow: hidden;
  }
  .rpt-ca-row-ins:hover td { background: #fafafa; }

  /* Linha de subcomposição (nível 3+, expansível) */
  .rpt-ca-row-subcomp td {
    padding: 7px 12px; font-size: 11px; color: #4c1d95;
    border-bottom: 1px solid #ede9fe; background: #faf5ff; overflow: hidden;
  }
  .rpt-ca-row-subcomp:hover td { background: #f3effe; }

  /* Linha sem analítico */
  .rpt-ca-row-semanalit td {
    padding: 7px 12px 7px 28px; color: #94a3b8; font-style: italic;
    font-size: 11px; background: #fafafa; border-bottom: 1px solid #f1f5f9;
  }

  /* Ícone de expansão */
  .rpt-ca-icon {
    display: inline-flex; align-items: center; justify-content: center;
    width: 18px; height: 18px; font-size: 9px;
    color: #7c3aed; flex-shrink: 0; transition: transform .15s;
  }

  /* Botões de controle */
  .rpt-ca-btn-controles { display: flex; gap: 6px; margin-bottom: 12px; }
  .rpt-ca-btn {
    padding: 4px 10px; border: 1px solid #e2e8f0; border-radius: 6px;
    background: white; font-size: 11px; color: #475569;
    font-family: 'DM Sans', sans-serif; cursor: pointer;
    transition: background .1s, border-color .1s;
  }
  .rpt-ca-btn:hover { background: #f8fafc; border-color: #cbd5e1; }

  /* Barra de progresso */
  .dash-progress-bar {
    background: #f1f5f9; border-radius: 8px; height: 8px;
    overflow: hidden; margin-bottom: 10px;
  }
  .dash-progress-fill {
    height: 100%; background: linear-gradient(90deg, #7c3aed, #a78bfa);
    transition: width 0.2s ease;
  }

  /* ── Card Curva ABC ── */
  .dash-abc-card {
    border-radius: 12px; padding: 18px 20px;
    display: flex; flex-direction: column; gap: 4px; min-width: 0;
  }
  .dash-abc-label {
    font-size: 9px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 1px; color: inherit; opacity: .65; margin-bottom: 2px;
  }
  .dash-abc-classe {
    font-size: 28px; font-weight: 800; letter-spacing: -.5px; line-height: 1;
  }
  .dash-abc-pct {
    font-size: 15px; font-weight: 700; font-family: 'DM Mono', monospace;
    margin-top: 2px;
  }
  .dash-abc-qtd { font-size: 11px; opacity: .75; }
  .dash-abc-desc { font-size: 10px; opacity: .6; margin-top: 4px; font-style: italic; }

  /* ── Tabela Curva ABC ── */
  .abc-table {
    width: 100%; border-collapse: collapse; font-size: 12px;
  }
  .abc-table thead tr { background: #1e293b; color: white; }
  .abc-table thead th {
    padding: 10px 10px; text-align: left; font-size: 10px; font-weight: 600;
    letter-spacing: .8px; text-transform: uppercase; white-space: nowrap;
    overflow: hidden; color: white;
  }
  .abc-table thead th.right { text-align: right; }
  .abc-table tbody tr { border-bottom: 1px solid #f1f5f9; }
  .abc-table tbody tr:hover td { background: #fafafa; }
  .abc-table tbody td { padding: 7px 10px; color: #334155; }
  .abc-badge {
    display: inline-block; padding: 2px 7px; border-radius: 4px;
    font-size: 10px; font-weight: 700; letter-spacing: .5px;
  }
  .abc-badge-A { background: #fef2f2; color: #dc2626; }
  .abc-badge-B { background: #fffbeb; color: #d97706; }
  .abc-badge-C { background: #f0fdf4; color: #16a34a; }
`;

// ─── Modal de seleção de orçamento ──────────────────────────

interface ModalProps {
  onFechar:     () => void;
  onSelecionar: (id: string) => void;
}

function ModalSelecionarOrcamento({ onFechar, onSelecionar }: ModalProps) {
  const [busca, setBusca] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['orcamentos-dash-modal'],
    queryFn:  () => orcamentosApi.listar(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });

  const lista: Orcamento[] = data?.data ?? [];
  const buscaLower = busca.toLowerCase();
  const filtrado = busca
    ? lista.filter(o =>
        o.nome.toLowerCase().includes(buscaLower) ||
        (o.numeroOrcamento?.toLowerCase().includes(buscaLower) ?? false) ||
        (o.cliente?.nome?.toLowerCase().includes(buscaLower) ?? false)
      )
    : lista;

  return (
    <div
      className="dash-modal-overlay"
      onClick={e => { if (e.target === e.currentTarget) onFechar(); }}
    >
      <div className="dash-modal-box">
        <div className="dash-modal-header">
          <span className="dash-modal-titulo">Selecionar Orçamento</span>
          <button className="dash-modal-close" onClick={onFechar}>✕</button>
        </div>
        <div className="dash-modal-body">
          <input
            className="dash-modal-search"
            placeholder="Buscar por nome, número ou cliente..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            autoFocus
          />
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8', fontSize: 13 }}>
              Carregando...
            </div>
          ) : filtrado.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8', fontSize: 13 }}>
              Nenhum orçamento encontrado
            </div>
          ) : (
            <table className="dash-modal-table">
              <thead>
                <tr>
                  <th style={{ width: 100 }}>Nº ORÇA.</th>
                  <th>Nome do Orçamento</th>
                  <th style={{ width: 160 }}>Cliente</th>
                  <th style={{ width: 110, textAlign: 'right' }}>Data Mod.</th>
                </tr>
              </thead>
              <tbody>
                {filtrado.map(orc => (
                  <tr key={orc.id} onClick={() => { onSelecionar(orc.id); onFechar(); }}>
                    <td>
                      {orc.numeroOrcamento ? (
                        <span style={{
                          fontFamily: "'DM Mono', monospace",
                          fontSize: 11, fontWeight: 600,
                          color: '#6d28d9', background: '#ede9fe',
                          padding: '2px 6px', borderRadius: 4,
                        }}>
                          {orc.numeroOrcamento}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ fontWeight: 600, color: '#1e293b' }}>{orc.nome}</td>
                    <td style={{ color: '#64748b' }}>{orc.cliente?.nome ?? '—'}</td>
                    <td style={{
                      textAlign: 'right', color: '#64748b',
                      fontFamily: "'DM Mono', monospace", fontSize: 11,
                    }}>
                      {fmtData(orc.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Componente principal ────────────────────────────────────

export default function DashboardPage() {
  const [orcamentoId, setOrcamentoId] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [toast, setToast]             = useState<{ msg: string; tipo: 'ok' | 'erro' } | null>(null);

  // ── Estado da análise de composições (idêntico ao Relatorios.tsx) ──────────
  const [status, setStatus]       = useState<'idle' | 'loading' | 'done'>('idle');
  const [progresso, setProgresso] = useState({ atual: 0, total: 0, descricao: '' });
  const [capitulos, setCapitulos] = useState<CapituloAberto[]>([]);
  const cancelRef                 = useRef(false);

  // ── Accordion (idêntico ao Relatorios.tsx) ────────────────────────────────
  const [capitulosAbertos, setCapitulosAbertos] = useState<Set<string>>(new Set());
  const [itensAbertos, setItensAbertos]         = useState<Set<string>>(new Set());
  const [subCompAbertos, setSubCompAbertos]     = useState<Set<string>>(new Set());

  // ── Query dos dados do dashboard ─────────────────────────────────────────
  const {
    data: stats,
    isLoading: loadingStats,
    isError:   isStatsError,
    error:     statsErr,
  } = useQuery<DashboardStats, Error>({
    queryKey: ['dashboard', orcamentoId],
    queryFn:  () => dashboardApi.stats(orcamentoId!),
    enabled:  !!orcamentoId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });

  // Toast em caso de erro
  useEffect(() => {
    if (isStatsError && statsErr) {
      const msg = statsErr.message || 'Erro ao carregar dados do dashboard';
      setToast({ msg, tipo: 'erro' });
      const t = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(t);
    }
  }, [isStatsError, statsErr]);

  // Quando stats chega (novo orçamento carregado), dispara a análise de composições
  useEffect(() => {
    if (!stats) return;
    cancelRef.current = false;
    setCapitulos([]);
    setStatus('idle');
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
    runAnalisarComposicoes(stats);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats?.orcamento?.id]);

  // ── runAnalisarComposicoes — cópia da lógica de Relatorios.tsx ────────────
  async function runAnalisarComposicoes(s: DashboardStats) {
    const { composicoesAbertas, orcamento: orcDash } = s;
    const uf         = orcDash.estado ?? '';
    const desonerado = orcDash.desonerado;

    // Flatten: todos os itens com a referência do capítulo
    const todosItens: Array<{ capId: string; item: DashboardItem }> =
      composicoesAbertas.flatMap(cap => cap.itens.map(item => ({ capId: cap.id, item })));

    setStatus('loading');
    setProgresso({ atual: 0, total: todosItens.length, descricao: '' });

    const mapaCapitulo = new Map<string, ItemAberto[]>();

    for (let i = 0; i < todosItens.length; i++) {
      if (cancelRef.current) { setStatus('idle'); return; }
      const { capId, item } = todosItens[i];
      setProgresso({ atual: i + 1, total: todosItens.length, descricao: item.descricao });

      if (!mapaCapitulo.has(capId)) mapaCapitulo.set(capId, []);

      const totalReal = Number(item.total ?? 0) || (Number(item.quantidade) * Number(item.precoUnitario));
      const qtdItem   = Number(item.quantidade);

      // Item manual (sem código SINAPI) — sem hierarquia analítica
      if (!item.codigo) {
        mapaCapitulo.get(capId)!.push({
          itemId: item.id, codigo: '', descricao: item.descricao ?? '',
          unidade: item.unidade ?? '', quantidade: qtdItem,
          precoUnitario: Number(item.precoUnitario), totalOrcamento: totalReal,
          hierarquia: [],
        });
        continue;
      }

      // Busca hierárquica preservando subcomposições como nodos expansíveis
      const hierarquia = await resolverHierarquia(item.codigo, qtdItem, uf, desonerado);
      if (cancelRef.current) { setStatus('idle'); return; }

      // Se não é composição (insumo direto), cria nodo raiz sintético
      const hierarquiaFinal: NodoHierarquia[] = hierarquia.length === 0 ? [{
        codigo: item.codigo, descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', coeficiente: 1, quantidadeReal: qtdItem,
        precoUnitario: Number(item.precoUnitario), custoTotal: totalReal,
        tipo: 'INSUMO',
        tipoClassificado: PALAVRAS_MAO_DE_OBRA.some(p => (item.descricao ?? '').toUpperCase().includes(p))
          ? 'MAO_DE_OBRA' : 'MATERIAL',
        filhos: [],
      }] : hierarquia;

      mapaCapitulo.get(capId)!.push({
        itemId: item.id, codigo: item.codigo ?? '', descricao: item.descricao ?? '',
        unidade: item.unidade ?? '', quantidade: qtdItem,
        precoUnitario: Number(item.precoUnitario), totalOrcamento: totalReal,
        hierarquia: hierarquiaFinal,
      });
    }

    if (cancelRef.current) { setStatus('idle'); return; }

    const resultado: CapituloAberto[] = composicoesAbertas.map(cap => {
      const itens = mapaCapitulo.get(cap.id) ?? [];
      return {
        numero: cap.codigo ?? '',
        nome:   cap.descricao,
        itens,
        totalOrcamento: itens.reduce((s, it) => s + it.totalOrcamento, 0),
      };
    });

    setCapitulos(resultado);
    setStatus('done');
  }

  // ── Toggles do accordion (idênticos ao Relatorios.tsx) ───────────────────

  const toggleCapitulo = (id: string) => {
    setCapitulosAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleItem = (id: string) => {
    setItensAbertos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSubComp = (key: string) => {
    setSubCompAbertos(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const expandirTudo = () => {
    setCapitulosAbertos(new Set(capitulos.map(c => c.numero)));
    setItensAbertos(new Set(capitulos.flatMap(c => c.itens.map(it => it.itemId))));
  };

  const recolherTudo = () => {
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Selecionar novo orçamento ────────────────────────────────────────────

  const selecionarOrcamento = (id: string) => {
    cancelRef.current = true; // cancela análise em andamento, se houver
    setOrcamentoId(id);
    setCapitulos([]);
    setStatus('idle');
    setCapitulosAbertos(new Set());
    setItensAbertos(new Set());
    setSubCompAbertos(new Set());
  };

  // ── Atalhos de dados ─────────────────────────────────────────────────────

  const fin   = stats?.financeiro;
  const orc   = stats?.orcamento;
  const mvmo  = stats?.materialVsMaoDeObra ?? [];
  const curva = stats?.curvaMateriais;

  const totalMatGeral  = mvmo.reduce((s, r) => s + r.totalMaterial,        0);
  const totalMdoGeral  = mvmo.reduce((s, r) => s + r.totalMaoDeObra,       0);
  const totalNaoGeral  = mvmo.reduce((s, r) => s + r.totalNaoClassificado, 0);
  const totalGeralMvmo = totalMatGeral + totalMdoGeral + totalNaoGeral;
  const temNaoClass    = totalNaoGeral > 0;

  // ── Progresso da análise ─────────────────────────────────────────────────
  const pct = progresso.total > 0 ? (progresso.atual / progresso.total) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{PAGE_CSS}</style>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
          zIndex: 9999, padding: '10px 20px', borderRadius: 8,
          background: toast.tipo === 'ok' ? '#16a34a' : '#dc2626',
          color: 'white', fontSize: 13, fontWeight: 600,
          fontFamily: "'DM Sans', sans-serif",
          boxShadow: '0 4px 16px rgba(0,0,0,.2)',
          pointerEvents: 'none',
        }}>
          {toast.tipo === 'ok' ? '✓ ' : '✕ '}{toast.msg}
        </div>
      )}

      {/* Modal */}
      {modalAberto && (
        <ModalSelecionarOrcamento
          onFechar={() => setModalAberto(false)}
          onSelecionar={selecionarOrcamento}
        />
      )}

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Principal</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Dashboard</div>
        </div>
        <button
          className="btn btn-primary btn-sm"
          style={{ marginLeft: 'auto', marginRight: 20 }}
          onClick={() => setModalAberto(true)}
        >
          Selecionar Orçamento
        </button>
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* Empty state */}
        {!orcamentoId && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 400 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 56, marginBottom: 12 }}>📊</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
                Nenhum orçamento selecionado
              </div>
              <div style={{ fontSize: 13, color: '#64748b', marginBottom: 24 }}>
                Selecione um orçamento para visualizar os dados do dashboard
              </div>
              <button
                className="btn btn-primary"
                onClick={() => setModalAberto(true)}
                style={{ padding: '10px 24px', fontSize: 14 }}
              >
                Selecionar Orçamento
              </button>
            </div>
          </div>
        )}

        {orcamentoId && (
          <>
            {/* ── Faixa do orçamento selecionado ── */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', background: 'white',
              border: '1px solid #e2e8f0', borderRadius: 10,
            }}>
              {loadingStats && !orc ? (
                <span style={{ fontSize: 13, color: '#94a3b8' }}>Carregando...</span>
              ) : orc ? (
                <>
                  <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>{orc.nome}</span>
                  {orc.numeroOrcamento && (
                    <span style={{
                      fontFamily: "'DM Mono', monospace",
                      fontSize: 12, fontWeight: 600,
                      color: '#6d28d9', background: '#ede9fe',
                      padding: '2px 8px', borderRadius: 5,
                    }}>
                      {orc.numeroOrcamento}
                    </span>
                  )}
                  {orc.cliente && (
                    <span style={{ fontSize: 13, color: '#64748b' }}>· {orc.cliente}</span>
                  )}
                </>
              ) : null}
              <button
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: 'auto', fontSize: 12 }}
                onClick={() => setModalAberto(true)}
              >
                Trocar
              </button>
            </div>

            {/* ── Cards financeiros ── */}
            <div>
              <div className="dash-section-title">Resumo Financeiro</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>

                <div className="dash-card">
                  <div className="dash-card-label">Valor sem BDI</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorSemBdi)}
                  </div>
                </div>

                <div className="dash-card">
                  <div className="dash-card-label">
                    BDI ({orc ? `${Number(orc.bdi).toFixed(2).replace('.', ',')}%` : '—'})
                  </div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorBdi)}
                  </div>
                </div>

                <div className="dash-card destaque">
                  <div className="dash-card-label">Total com BDI</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin ? 'Carregando...' : fmtBRL(fin?.valorComBdi)}
                  </div>
                </div>

                <div className="dash-card">
                  <div className="dash-card-label">Custo por m²</div>
                  <div className="dash-card-value">
                    {loadingStats && !fin
                      ? 'Carregando...'
                      : fin?.custoPorM2 != null
                        ? fmtBRL(fin.custoPorM2)
                        : '—'
                    }
                  </div>
                  {!loadingStats && fin?.custoPorM2 == null && (
                    <div className="dash-card-hint">Área m² não cadastrada</div>
                  )}
                </div>

              </div>
            </div>

            {/* ── Cards Curva ABC dos Materiais ── */}
            <div>
              <div className="dash-section-title">
                Curva ABC dos Materiais
                <span style={{
                  fontSize: 10, fontWeight: 400, color: '#94a3b8',
                  textTransform: 'none', letterSpacing: 0, marginLeft: 6,
                }}>
                  Custo proporcional ao total do serviço · Mão de obra excluída por descrição SINAPI
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>

                {/* Classe A */}
                <div className="dash-abc-card" style={{
                  background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE A</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeA.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeA.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Alto impacto — aprox. 80% do custo de materiais</div>
                </div>

                {/* Classe B */}
                <div className="dash-abc-card" style={{
                  background: '#fffbeb', border: '1px solid #fde68a', color: '#d97706',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE B</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeB.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeB.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Médio impacto — faixa de 80% a 95%</div>
                </div>

                {/* Classe C */}
                <div className="dash-abc-card" style={{
                  background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#16a34a',
                }}>
                  <div className="dash-abc-label">Curva ABC · Materiais</div>
                  <div className="dash-abc-classe">CLASSE C</div>
                  <div className="dash-abc-pct">
                    {loadingStats && !curva ? '—' : `${curva?.resumo.classeC.percentualCusto.toFixed(1) ?? '0'}% do custo`}
                  </div>
                  <div className="dash-abc-qtd">
                    {loadingStats && !curva ? '' : `${curva?.resumo.classeC.quantidade ?? 0} insumos`}
                  </div>
                  <div className="dash-abc-desc">Baixo impacto — acima de 95% acumulado</div>
                </div>

              </div>
            </div>

            {/* ── Tabelas lado a lado: Material × MO  +  Curva ABC ── */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>

              {/* Esquerda: Material × Mão de Obra */}
              <div style={{ flex: '0 0 65%', minWidth: 0 }}>
                <div className="dash-section-title">Material × Mão de Obra por Capítulo</div>
                <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 12, overflowX: 'auto' }}>
                  {loadingStats && !stats ? (
                    <div style={{ height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Carregando...
                    </div>
                  ) : mvmo.length === 0 ? (
                    <div style={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <table className="rpt-resumo-table">
                      <thead>
                        <tr>
                          <th style={{ width: 32 }}>Nº</th>
                          <th style={{ width: '1%', whiteSpace: 'nowrap' }}>Capítulo</th>
                          <th className="right">Material (R$)</th>
                          <th className="right" style={{ width: 40 }}>%</th>
                          <th className="right">Mão de Obra (R$)</th>
                          <th className="right" style={{ width: 40 }}>%</th>
                          {temNaoClass && <th className="right">Não Classif. (R$)</th>}
                          {temNaoClass && <th className="right" style={{ width: 40 }}>%</th>}
                          <th className="right">Total (R$)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mvmo.map((cap, idx) => {
                          const total = cap.totalMaterial + cap.totalMaoDeObra + cap.totalNaoClassificado;
                          const pM = total > 0 ? (cap.totalMaterial        / total) * 100 : 0;
                          const pO = total > 0 ? (cap.totalMaoDeObra       / total) * 100 : 0;
                          const pN = total > 0 ? (cap.totalNaoClassificado / total) * 100 : 0;
                          return (
                            <tr key={idx}>
                              <td style={{ color: '#64748b', fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                                {String(idx + 1).padStart(2, '0')}
                              </td>
                              <td style={{ color: '#1e293b', lineHeight: 1.4, whiteSpace: 'nowrap' }}>{cap.nome}</td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#7c3aed', fontWeight: 600 }}>
                                {fmtBRL(cap.totalMaterial)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                                {pM.toFixed(0)}%
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#1d4ed8', fontWeight: 600 }}>
                                {fmtBRL(cap.totalMaoDeObra)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                                {pO.toFixed(0)}%
                              </td>
                              {temNaoClass && (
                                <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#334155', fontWeight: 600 }}>
                                  {fmtBRL(cap.totalNaoClassificado)}
                                </td>
                              )}
                              {temNaoClass && (
                                <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#94a3b8', fontSize: 11 }}>
                                  {pN.toFixed(0)}%
                                </td>
                              )}
                              <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#334155' }}>
                                {fmtBRL(total)}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="cap-total">
                          <td colSpan={2}>TOTAL GERAL</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMatGeral)}</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                            {totalGeralMvmo > 0 ? (totalMatGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalMdoGeral)}</td>
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                            {totalGeralMvmo > 0 ? (totalMdoGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                          </td>
                          {temNaoClass && (
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalNaoGeral)}</td>
                          )}
                          {temNaoClass && (
                            <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                              {totalGeralMvmo > 0 ? (totalNaoGeral / totalGeralMvmo * 100).toFixed(0) : '0'}%
                            </td>
                          )}
                          <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>{fmtBRL(totalGeralMvmo)}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Direita: Curva ABC dos Materiais */}
              <div style={{ flex: '0 0 35%', minWidth: 0, overflow: 'hidden' }}>
                <div className="dash-section-title">Curva ABC dos Materiais — Itens</div>
                <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
                  {loadingStats && !stats ? (
                    <div style={{ height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Carregando...
                    </div>
                  ) : !curva || curva.itens.length === 0 ? (
                    <div style={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <>
                      <div style={{ maxHeight: 739, overflowY: 'auto', overflowX: 'hidden' }}>
                        <table className="abc-table" style={{ tableLayout: 'fixed', width: '100%' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '28px', whiteSpace: 'nowrap' }}>CL.</th>
                              <th style={{ width: '52px', whiteSpace: 'nowrap' }}>CÓDIGO</th>
                              <th colSpan={5}>DESCRIÇÃO / DETALHES</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(curva.itens as CurvaAbcItem[]).map((it, idx) => {
                              const badgeBg    = it.classe === 'A' ? '#fee2e2' : it.classe === 'B' ? '#fef3c7' : '#dcfce7';
                              const badgeColor = it.classe === 'A' ? '#dc2626' : it.classe === 'B' ? '#d97706' : '#16a34a';
                              const sepBorder  = '2px solid #e5e7eb';
                              return (
                                <>
                                  <tr key={`${idx}-a`} style={{ background: 'white' }}>
                                    <td rowSpan={2} style={{
                                      textAlign: 'center', verticalAlign: 'middle',
                                      width: '1%', whiteSpace: 'nowrap',
                                      padding: '4px 8px', fontSize: '13px',
                                      background: badgeBg, color: badgeColor, fontWeight: 'bold',
                                    }}>
                                      {it.classe}
                                    </td>
                                    <td rowSpan={2} style={{
                                      textAlign: 'center', verticalAlign: 'middle',
                                      width: '1%', whiteSpace: 'nowrap',
                                      fontWeight: 'bold', fontSize: '12px',
                                      color: '#4b5563', padding: '4px 8px',
                                    }}>
                                      {it.codigo}
                                    </td>
                                    <td colSpan={5} style={{ fontSize: '12px', padding: '6px 8px 2px 8px' }}>
                                      {it.descricao}
                                    </td>
                                  </tr>
                                  <tr key={`${idx}-b`} style={{ background: '#f9fafb' }}>
                                    <td style={{ fontSize: '12px', width: '1%', color: '#6b7280', whiteSpace: 'nowrap', padding: '2px 8px 6px 8px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.unidade}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', fontWeight: 'bold', color: '#111827', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {fmtBRL(it.precoUnitario)}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', fontWeight: 'bold', color: '#7c3aed', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {fmtBRL(it.valorTotal)}
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.percentual.toFixed(1)}%
                                    </td>
                                    <td style={{ fontSize: '12px', width: '1%', color: '#6b7280', whiteSpace: 'nowrap', padding: '2px 4px 6px 4px', borderBottom: sepBorder, textAlign: 'center', verticalAlign: 'middle' }}>
                                      {it.percentualAcumulado.toFixed(1)}%
                                    </td>
                                  </tr>
                                </>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div style={{
                        padding: '8px 12px', borderTop: '1px solid #f1f5f9',
                        fontSize: 11, color: '#64748b', background: '#f8fafc',
                      }}>
                        {curva.itens.length} insumo{curva.itens.length !== 1 ? 's' : ''} ·
                        Total: {fmtBRL(curva.resumo.totalValor)}
                      </div>
                    </>
                  )}
                </div>
              </div>

            </div>

            {/* ── Composições Abertas (idêntico ao Relatorios.tsx) ── */}
            <div style={{ paddingBottom: 24 }}>
              <div className="dash-section-title">Composições Abertas</div>
              <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>

                {/* Loading state — barra de progresso */}
                {status === 'loading' && (
                  <div style={{ padding: '20px 24px' }}>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 12, color: '#1e293b' }}>
                      Carregando composições SINAPI...
                    </div>
                    <div className="dash-progress-bar">
                      <div className="dash-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                      {progresso.atual} / {progresso.total} itens
                    </div>
                    <div style={{
                      fontSize: 11, color: '#94a3b8',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {progresso.descricao || '—'}
                    </div>
                  </div>
                )}

                {/* Tabela accordion — idêntica ao Relatorios.tsx */}
                {status === 'done' && (
                  capitulos.length === 0 ? (
                    <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                      Sem dados para exibir
                    </div>
                  ) : (
                    <div style={{ padding: '16px 16px 0' }}>
                      {/* Botões de controle */}
                      <div className="rpt-ca-btn-controles">
                        <button className="rpt-ca-btn" onClick={expandirTudo}>⊞ Expandir tudo</button>
                        <button className="rpt-ca-btn" onClick={recolherTudo}>⊟ Recolher tudo</button>
                      </div>

                      <table className="rpt-ca-table">
                        <colgroup>
                          <col style={{ width: 28  }} />
                          <col style={{ width: 86  }} />
                          <col />
                          <col style={{ width: 44  }} />
                          <col style={{ width: 80  }} />
                          <col style={{ width: 100 }} />
                          <col style={{ width: 104 }} />
                        </colgroup>
                        <thead>
                          <tr>
                            <th />
                            <th>Código</th>
                            <th>Descrição</th>
                            <th>Un</th>
                            <th className="right">Qtd / Coef.</th>
                            <th className="right">R$/Un</th>
                            <th className="right">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {capitulos.map(cap => {
                            const capAberto = capitulosAbertos.has(cap.numero);
                            return (
                              <>
                                {/* Linha de capítulo (nível 1) */}
                                <tr
                                  key={`cap-${cap.numero}`}
                                  className="rpt-ca-row-cap"
                                  onClick={() => toggleCapitulo(cap.numero)}
                                >
                                  <td>
                                    <span className="rpt-ca-icon">{capAberto ? '▼' : '▶'}</span>
                                  </td>
                                  <td colSpan={5} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {cap.numero} · {cap.nome}
                                  </td>
                                  <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", whiteSpace: 'nowrap' }}>
                                    {fmtBRL(cap.totalOrcamento)}
                                  </td>
                                </tr>

                                {/* Linhas de item (nível 2) */}
                                {cap.itens.map(item => {
                                  const itemAberto = itensAbertos.has(item.itemId);
                                  return (
                                    <>
                                      <tr
                                        key={`item-${item.itemId}`}
                                        className="rpt-ca-row-item"
                                        style={{ display: capAberto ? 'table-row' : 'none' }}
                                        onClick={() => toggleItem(item.itemId)}
                                      >
                                        <td style={{ paddingLeft: 18 }}>
                                          <span className="rpt-ca-icon">{itemAberto ? '▼' : '▶'}</span>
                                        </td>
                                        <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#64748b' }}>
                                          {item.codigo || '—'}
                                        </td>
                                        <td style={{ color: '#1e293b', fontWeight: 600, lineHeight: 1.3 }}>
                                          {item.descricao}
                                        </td>
                                        <td style={{ color: '#64748b' }}>{item.unidade || '—'}</td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                          {item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                                        </td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace" }}>
                                          {fmtBRL(item.precoUnitario)}
                                        </td>
                                        <td style={{ textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: '#4c1d95' }}>
                                          {fmtBRL(item.totalOrcamento)}
                                        </td>
                                      </tr>

                                      {/* Nodos hierárquicos (nível 3+) */}
                                      {item.hierarquia.length === 0 ? (
                                        <tr
                                          key={`semanalit-${item.itemId}`}
                                          className="rpt-ca-row-semanalit"
                                          style={{ display: capAberto && itemAberto ? 'table-row' : 'none' }}
                                        >
                                          <td colSpan={7}>
                                            Composição analítica não disponível para este item
                                          </td>
                                        </tr>
                                      ) : (
                                        renderNodos(
                                          item.hierarquia,
                                          capAberto && itemAberto,
                                          item.itemId,
                                          0,
                                          subCompAbertos,
                                          toggleSubComp,
                                        )
                                      )}
                                    </>
                                  );
                                })}
                              </>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {/* Idle — aguardando dados */}
                {status === 'idle' && !loadingStats && (
                  <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                    Aguardando dados...
                  </div>
                )}

              </div>
            </div>

          </>
        )}
      </div>
    </div>
  );
}
