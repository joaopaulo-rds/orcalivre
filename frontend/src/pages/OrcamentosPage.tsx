// src/pages/OrcamentosPage.tsx
// ============================================================
// Lista de orçamentos — renderizada dentro do AppShell.
// Sidebar e CSS base são fornecidos pelo AppShell.
// ============================================================

import { useState, useCallback, useId } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pdf } from '@react-pdf/renderer';
import { orcamentosApi, clientesApi, cubApi } from '../lib/api';
import type { Orcamento, StatusOrcamento, TipoObra, EstimativaCub, EstimativaParametrosCub, Cliente } from '../lib/api';
import EstimativaCubPDF from '../components/calculadora/EstimativaCubPDF';
import type { ProjetoPadrao, CalculadoraResultado, CalculadoraInput } from '../types/cub';

// ─── Constantes ────────────────────────────────────────────

const ESTADOS_BR = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA',
  'MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN',
  'RO','RR','RS','SC','SE','SP','TO',
];

const TIPOS_OBRA: Array<{ value: TipoObra; label: string }> = [
  { value: 'NAO_DEFINIDO', label: 'Não definido' },
  { value: 'CASA',         label: 'Casa'         },
  { value: 'EDIFICIO',     label: 'Edifício'     },
  { value: 'GALPAO',       label: 'Galpão'       },
  { value: 'REFORMA',      label: 'Reforma'      },
];

const STATUS_CONFIG: Record<StatusOrcamento, { label: string; cls: string }> = {
  RASCUNHO:  { label: 'Rascunho',  cls: 'status-rascunho' },
  APROVADO:  { label: 'Aprovado',  cls: 'status-aprovado' },
  ENVIADO:   { label: 'Enviado',   cls: 'status-enviado'  },
  ARQUIVADO: { label: 'Arquivado', cls: 'status-arquivado'},
};

const TIPO_LABEL: Record<TipoObra, string> = {
  CASA:        'Casa',
  EDIFICIO:    'Edifício',
  GALPAO:      'Galpão',
  REFORMA:     'Reforma',
  NAO_DEFINIDO:'—',
};

// ─── Formatadores ──────────────────────────────────────────

function fmtBRL(v: number | null): string {
  if (v === null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}

function fmtN(v: number, decimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  }).format(v);
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

// ─── Toast ─────────────────────────────────────────────────

type ToastType = 'success' | 'error' | 'info';
interface ToastMsg { id: number; msg: string; type: ToastType }

function useToast() {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const add = useCallback((msg: string, type: ToastType = 'info') => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }, []);
  return { toasts, add };
}

// ─── Modal "Novo Orçamento" ────────────────────────────────

interface ModalProps {
  onClose:   () => void;
  onSuccess: (id: string) => void;
  addToast:  (msg: string, type: ToastType) => void;
}

function NovoOrcamentoModal({ onClose, onSuccess, addToast }: ModalProps) {
  const qc = useQueryClient();
  const formId = useId();

  const [nome,      setNome]      = useState('');
  const [clienteId, setClienteId] = useState('');
  const [estado,    setEstado]    = useState('');
  const [tipoObra,  setTipoObra]  = useState<TipoObra>('NAO_DEFINIDO');
  const [nomeErro,  setNomeErro]  = useState('');

  const { data: clientesData, isLoading: loadingClientes } = useQuery({
    queryKey: ['clientes-modal-orc'],
    queryFn:  () => clientesApi.listar({ page: 1 }),
  });
  const clientes = clientesData?.data ?? [];

  const criar = useMutation({
    mutationFn: (d: Parameters<typeof orcamentosApi.criar>[0]) =>
      orcamentosApi.criar(d),
    onSuccess: (orc) => {
      qc.invalidateQueries({ queryKey: ['orcamentos'] });
      addToast(`Orçamento "${orc.nome}" criado com sucesso`, 'success');
      onSuccess(orc.id);
    },
    onError: (e: Error) => addToast(e.message, 'error'),
  });

  const handleSubmit = useCallback(() => {
    const nomeTrim = nome.trim();
    if (!nomeTrim) { setNomeErro('Nome é obrigatório'); return; }
    setNomeErro('');
    criar.mutate({
      nome:      nomeTrim,
      tipoObra,
      clienteId: clienteId || null,
      estado:    estado    || null,
    } as Parameters<typeof orcamentosApi.criar>[0]);
  }, [nome, tipoObra, clienteId, estado, criar]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-supra">NOVO ORÇAMENTO</div>
            <h2 className="modal-title">Criar orçamento</h2>
          </div>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <div className="field-group">
            <label htmlFor={`${formId}-nome`} className="field-label">
              Nome do orçamento <span className="required-star">*</span>
            </label>
            <input
              id={`${formId}-nome`}
              className={`field-input ${nomeErro ? 'field-input-error' : ''}`}
              type="text"
              placeholder="Ex: CASA 01 — João Silva"
              value={nome}
              onChange={e => { setNome(e.target.value); if (nomeErro) setNomeErro(''); }}
              autoFocus
            />
            {nomeErro && <span className="field-error">{nomeErro}</span>}
          </div>

          <div className="field-group">
            <label htmlFor={`${formId}-tipo`} className="field-label">Tipo de Obra</label>
            <select
              id={`${formId}-tipo`}
              className="field-input"
              value={tipoObra}
              onChange={e => setTipoObra(e.target.value as TipoObra)}
            >
              {TIPOS_OBRA.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={`${formId}-cliente`} className="field-label">Cliente (opcional)</label>
            <select
              id={`${formId}-cliente`}
              className="field-input"
              value={clienteId}
              onChange={e => setClienteId(e.target.value)}
              disabled={loadingClientes}
            >
              <option value="">— Sem cliente —</option>
              {clientes.map(c => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={`${formId}-estado`} className="field-label">Estado UF (opcional)</label>
            <select
              id={`${formId}-estado`}
              className="field-input"
              value={estado}
              onChange={e => setEstado(e.target.value)}
            >
              <option value="">— Selecione —</option>
              {ESTADOS_BR.map(uf => (
                <option key={uf} value={uf}>{uf}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={criar.isPending}>
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={criar.isPending}
          >
            {criar.isPending ? 'Criando…' : '+ Criar Orçamento'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Helpers para reconstrução do PDF a partir de EstimativaCub ──────────────

const MESES_ABBR = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function buildResultado(est: EstimativaCub): CalculadoraResultado | null {
  const p = est.parametros;
  if (!p) return null;
  return {
    materiais:      p.materiais,
    maoDeObra:      p.maoDeObra,
    despesasAdm:    p.despesasAdm,
    equipamentos:   p.equipamentos,
    subtotal:       p.subtotal,
    bdiValor:       p.bdiValor,
    total:          est.total,
    cubUtilizado:   est.cubUtilizado,
    areaEquivalente: p.areaEquivalente,
  };
}

function buildInput(est: EstimativaCub): CalculadoraInput | null {
  const p = est.parametros;
  if (!p || est.mesReferencia === null || est.anoReferencia === null) return null;
  return {
    sigla:           est.projetoPadraoSigla ?? '',
    estado:          est.estado,
    area:            est.areaConstruida,
    areaEquivalente: p.areaEquivalente,
    bdi:             p.bdi,
    desonerado:      p.desonerado,
    mes:             p.mes,
    ano:             p.ano,
  };
}

function buildProjeto(est: EstimativaCub): ProjetoPadrao | null {
  if (!est.projetoPadraoSigla) return null;
  return {
    id:       '',
    codigo:   est.projetoPadraoSigla,
    nome:     est.parametros?.projetoPadraoNome ?? est.projetoPadraoNome ?? est.projetoPadraoSigla,
    tipo:     'RESIDENCIAL',
    padrao:   null,
    descricao: null,
  };
}

function buildCliente(est: EstimativaCub): Cliente | null {
  const p = est.parametros;
  if (!p?.clienteNome) return null;
  return {
    id:        est.clienteId ?? '',
    nome:      p.clienteNome,
    endereco:  p.clienteEndereco ?? undefined,
    cnpjCpf:   p.clienteCnpjCpf  ?? undefined,
    tipoObra:  'NAO_DEFINIDO',
    createdAt: '',
    updatedAt: '',
  };
}

// ─── Seção de Estimativas Paramétricas CUB ────────────────────────────────────

interface SecaoEstimativasProps {
  clienteId: string;
  addToast:  (msg: string, type: ToastType) => void;
}

function SecaoEstimativasCub({ clienteId, addToast }: SecaoEstimativasProps) {
  const qc = useQueryClient();
  const [deletandoId,  setDeletandoId]  = useState<string | null>(null);
  const [confirmId,    setConfirmId]    = useState<string | null>(null);
  const [pdfGerandoId, setPdfGerandoId] = useState<string | null>(null);

  const { data: estimativas = [], isLoading } = useQuery({
    queryKey: ['cub-estimativas', clienteId],
    queryFn:  () => cubApi.listarEstimativasCub(clienteId),
    staleTime: 30_000,
  });

  async function handleDownloadPdf(est: EstimativaCub) {
    const resultado = buildResultado(est);
    const input     = buildInput(est);
    const projeto   = buildProjeto(est);
    if (!resultado || !input || !projeto) return;
    const cliente = buildCliente(est);
    const nomeArq = `estimativa_cub_${est.projetoPadraoSigla ?? 'CUB'}_${est.estado}.pdf`;
    setPdfGerandoId(est.id);
    try {
      const blob = await pdf(
        <EstimativaCubPDF resultado={resultado} projetoSelecionado={projeto} input={input} cliente={cliente} />
      ).toBlob();
      const url  = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href     = url;
      link.download = nomeArq;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      addToast(e instanceof Error ? e.message : 'Erro ao gerar PDF', 'error');
    } finally {
      setPdfGerandoId(null);
    }
  }

  async function handleExcluir(id: string) {
    setDeletandoId(id);
    try {
      await cubApi.deletarEstimativaCub(id);
      qc.invalidateQueries({ queryKey: ['cub-estimativas', clienteId] });
      addToast('Estimativa excluída', 'success');
    } catch (e: unknown) {
      addToast(e instanceof Error ? e.message : 'Erro ao excluir', 'error');
    } finally {
      setDeletandoId(null);
      setConfirmId(null);
    }
  }

  return (
    <>
      <style>{CUB_CSS}</style>
      <div className="cub-section">
        <div className="cub-header">
          <h2 className="cub-title">Estimativas Paramétricas (CUB)</h2>
          {isLoading && <span className="cub-loading">carregando…</span>}
        </div>

        {!isLoading && estimativas.length === 0 && (
          <div className="cub-empty">
            Nenhuma estimativa paramétrica salva para este cliente.
          </div>
        )}

        {estimativas.length > 0 && (
          <div className="orc-table-wrap">
            <table className="orc-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th style={{ minWidth: 160 }}>Projeto-padrão</th>
                  <th className="right">Área</th>
                  <th className="right">CUB (R$/m²)</th>
                  <th className="right">Total estimado</th>
                  <th style={{ whiteSpace: 'nowrap', minWidth: 120 }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {estimativas.map(est => {
                  const periodo = (est.mesReferencia !== null && est.anoReferencia !== null)
                    ? `${MESES_ABBR[est.mesReferencia - 1]}/${est.anoReferencia}`
                    : '—';
                  const pdfOk = buildResultado(est) !== null && buildInput(est) !== null && buildProjeto(est) !== null;

                  return (
                    <tr key={est.id} className="cub-row">
                      <td className="cub-td">
                        {new Date(est.criadoEm).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="cub-td">
                        <div className="cub-projeto-wrap">
                          <span className="cub-sigla">{est.projetoPadraoSigla ?? '—'}</span>
                          {est.projetoPadraoNome && (
                            <span className="cub-nome-projeto">{est.projetoPadraoNome}</span>
                          )}
                          <span className="cub-estado-periodo">{est.estado} / {periodo}</span>
                        </div>
                      </td>
                      <td className="cub-td right">
                        <span className="cub-area">
                          {fmtN(est.areaConstruida)} m²
                          {est.areaEquivalente !== null && (
                            <> → {fmtN(est.areaEquivalente)} m²</>
                          )}
                        </span>
                      </td>
                      <td className="cub-td right cub-mono">{fmtBRL(est.cubUtilizado)}</td>
                      <td className="cub-td right">
                        <div className="cub-total-wrap">
                          <span className="cub-mono cub-total">{fmtBRL(est.total)}</span>
                          {est.bdi !== null && (
                            <span className="cub-bdi-sub">BDI {fmtN(est.bdi, 1)}%</span>
                          )}
                        </div>
                      </td>
                      <td className="cub-td">
                        <div className="cub-actions">
                          <button
                            type="button"
                            disabled={!pdfOk || pdfGerandoId === est.id}
                            className="cub-btn cub-btn-pdf"
                            title={pdfOk ? 'Baixar PDF' : 'Dados incompletos'}
                            onClick={() => handleDownloadPdf(est)}
                          >
                            {pdfGerandoId === est.id ? '…' : '⬇ PDF'}
                          </button>
                          <button
                            type="button"
                            className="cub-btn cub-btn-del"
                            disabled={deletandoId === est.id}
                            onClick={() => setConfirmId(est.id)}
                            title="Excluir estimativa"
                          >
                            {deletandoId === est.id ? '…' : 'Excluir'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de confirmação de exclusão */}
      {confirmId !== null && (
        <div className="modal-overlay" onClick={() => setConfirmId(null)}>
          <div className="modal-box" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header" style={{ background: '#7f1d1d' }}>
              <h2 className="modal-title">Confirmar exclusão</h2>
              <button className="modal-close-btn" onClick={() => setConfirmId(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 14, color: '#334155' }}>
                Esta estimativa será excluída permanentemente. Esta ação não pode ser desfeita.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setConfirmId(null)}
                disabled={deletandoId !== null}>
                Cancelar
              </button>
              <button
                className="btn"
                style={{ background: '#dc2626', color: 'white' }}
                onClick={() => handleExcluir(confirmId)}
                disabled={deletandoId !== null}
              >
                {deletandoId !== null ? 'Excluindo…' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Skeleton de loading ───────────────────────────────────

function TableSkeleton() {
  return (
    <div className="skeleton-wrap">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skeleton-row">
          <div className="skel" style={{ width: '30%' }} />
          <div className="skel" style={{ width: '18%' }} />
          <div className="skel" style={{ width: '10%' }} />
          <div className="skel" style={{ width: '12%' }} />
          <div className="skel" style={{ width: '14%' }} />
          <div className="skel" style={{ width: '10%' }} />
        </div>
      ))}
    </div>
  );
}

// ─── Página principal ──────────────────────────────────────

export default function OrcamentosPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toasts, add: addToast } = useToast();
  const [showModal, setShowModal] = useState(false);

  // Filtro por cliente (vindo de /clientes → "Ver orçamentos")
  const filtroClienteId   = searchParams.get('clienteId')   ?? undefined;
  const filtroClienteNome = searchParams.get('clienteNome') ?? undefined;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['orcamentos', filtroClienteId],
    queryFn:  () => orcamentosApi.listar(filtroClienteId ? { clienteId: filtroClienteId } : undefined),
    staleTime: 30_000,
  });

  const orcamentos: Orcamento[] = data?.data ?? [];

  const handleRowClick = useCallback((id: string) => {
    navigate(`/orcamentos/${id}`);
  }, [navigate]);

  const handleModalSuccess = useCallback((id: string) => {
    setShowModal(false);
    navigate(`/orcamentos/${id}`);
  }, [navigate]);

  return (
    <>
      <style>{PAGE_CSS}</style>

      {/* Topbar — position:sticky herdado do AppShell CSS */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>ObrasMais</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Orçamentos</div>
          {/* Banner de filtro por cliente */}
          {filtroClienteNome && (
            <div className="orc-filter-tag">
              <span>Cliente: <strong>{filtroClienteNome}</strong></span>
              <button
                className="orc-filter-clear"
                onClick={() => setSearchParams({})}
                title="Limpar filtro"
              >
                ✕
              </button>
            </div>
          )}
        </div>
        <div className="topbar-actions">
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            + Novo Orçamento
          </button>
        </div>
      </div>

      {/* Conteúdo — sem overflow próprio, scroll via AppShell .main */}
      <div className="orc-content">
        {isLoading && <TableSkeleton />}

        {isError && (
          <div className="orc-empty">
            <div className="orc-empty-icon">⚠️</div>
            <div className="orc-empty-title">Erro ao carregar orçamentos</div>
            <div className="orc-empty-sub">Verifique a conexão com o servidor</div>
            <button className="btn btn-outline" onClick={() => refetch()}>
              Tentar novamente
            </button>
          </div>
        )}

        {!isLoading && !isError && orcamentos.length === 0 && (
          <div className="orc-empty">
            <div className="orc-empty-icon">📋</div>
            <div className="orc-empty-title">Nenhum orçamento ainda</div>
            <div className="orc-empty-sub">
              Crie o primeiro orçamento para começar a estimar sua obra
            </div>
            <button className="btn btn-primary" onClick={() => setShowModal(true)}>
              + Criar primeiro orçamento
            </button>
          </div>
        )}

        {!isLoading && !isError && orcamentos.length > 0 && (
          <div className="orc-table-wrap">
            <table className="orc-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Cliente</th>
                  <th>Tipo</th>
                  <th>Data</th>
                  <th className="right">Total com BDI</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orcamentos.map(orc => {
                  const st = STATUS_CONFIG[orc.status] ?? STATUS_CONFIG.RASCUNHO;
                  return (
                    <tr
                      key={orc.id}
                      className="orc-row"
                      onClick={() => handleRowClick(orc.id)}
                    >
                      <td>
                        <div className="orc-td">
                          <span className="orc-nome">{orc.nome}</span>
                          {orc._count && orc._count.itens > 0 && (
                            <span className="orc-itens-badge">{orc._count.itens} itens</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="orc-td orc-cliente">
                          {orc.cliente?.nome ?? <span className="orc-empty-cell">—</span>}
                        </div>
                      </td>
                      <td>
                        <div className="orc-td orc-tipo">{TIPO_LABEL[orc.tipoObra]}</div>
                      </td>
                      <td>
                        <div className="orc-td orc-data">{fmtDate(orc.createdAt)}</div>
                      </td>
                      <td>
                        <div className="orc-td orc-total right">{fmtBRL(orc.totalComBdi)}</div>
                      </td>
                      <td>
                        <div className="orc-td">
                          <span className={`status-badge ${st.cls}`}>
                            <span className="status-dot" />
                            {st.label}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Estimativas Paramétricas CUB — só quando filtrando por cliente */}
      {filtroClienteId && (
        <SecaoEstimativasCub
          clienteId={filtroClienteId}
          addToast={addToast}
        />
      )}

      {/* Toast */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-icon">
              {t.type === 'success' ? '✓' : t.type === 'error' ? '✕' : 'ℹ'}
            </span>
            {t.msg}
          </div>
        ))}
      </div>

      {/* Modal criação */}
      {showModal && (
        <NovoOrcamentoModal
          onClose={() => setShowModal(false)}
          onSuccess={handleModalSuccess}
          addToast={addToast}
        />
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS específico desta página (sidebar/topbar/btn vêm do AppShell)
// ═══════════════════════════════════════════════════════════
const PAGE_CSS = `
  /* ── Área de conteúdo ── */
  .orc-content { padding:24px; }

  /* ── Tag de filtro por cliente (na topbar) ── */
  .orc-filter-tag { display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:20px; font-size:12px; background:var(--purple-100); color:var(--purple-700); border:1px solid var(--purple-300); white-space:nowrap; }
  .orc-filter-clear { background:none; border:none; cursor:pointer; color:var(--purple-500); font-size:12px; padding:0 2px; line-height:1; border-radius:3px; }
  .orc-filter-clear:hover { color:var(--purple-800); }

  /* ── Tabela de orçamentos ── */
  .orc-table-wrap { background:white; border-radius:12px; border:1px solid var(--slate-200); overflow-x:auto; box-shadow:0 1px 4px rgba(15,23,42,.06); }
  .orc-table { width:100%; border-collapse:collapse; font-size:13px; }
  .orc-table thead { background:var(--slate-900); }
  .orc-table th { padding:10px 16px; text-align:left; font-size:10px; font-weight:600; color:var(--slate-400); text-transform:uppercase; letter-spacing:.8px; white-space:nowrap; border-bottom:2px solid var(--purple-700); }
  .orc-table th.right { text-align:right; }
  .orc-row { border-bottom:1px solid var(--slate-100); cursor:pointer; transition:background .1s; }
  .orc-row:hover { background:var(--purple-50); }
  .orc-row:last-child { border-bottom:none; }
  .orc-td { padding:12px 16px; display:flex; align-items:center; gap:8px; }
  .orc-td.right { justify-content:flex-end; }
  .orc-nome { font-weight:600; color:var(--slate-800); }
  .orc-itens-badge { font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px; background:var(--purple-100); color:var(--purple-600); }
  .orc-cliente { color:var(--slate-600); }
  .orc-tipo    { color:var(--slate-500); font-size:12px; }
  .orc-data    { color:var(--slate-500); font-family:'DM Mono',monospace; font-size:12px; }
  .orc-total   { font-family:'DM Mono',monospace; font-weight:600; color:var(--slate-800); }
  .orc-empty-cell { color:var(--slate-300); }

  /* ── Estado vazio / erro ── */
  .orc-empty { display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:400px; gap:12px; text-align:center; }
  .orc-empty-icon  { font-size:48px; }
  .orc-empty-title { font-size:18px; font-weight:700; color:var(--slate-800); }
  .orc-empty-sub   { font-size:13px; color:var(--slate-500); margin-bottom:8px; }

  /* ── Modal ── */
  .modal-overlay { position:fixed; inset:0; z-index:200; background:rgba(15,23,42,.55); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:20px; }
  .modal-box { background:white; border-radius:16px; width:100%; max-width:460px; box-shadow:0 20px 60px rgba(0,0,0,.25); display:flex; flex-direction:column; overflow:hidden; }
  .modal-header { background:linear-gradient(135deg,var(--purple-900),var(--purple-800)); padding:20px 24px; display:flex; align-items:flex-start; justify-content:space-between; }
  .modal-supra  { font-size:10px; font-weight:600; color:var(--purple-300); letter-spacing:1px; text-transform:uppercase; margin-bottom:4px; }
  .modal-title  { font-size:18px; font-weight:700; color:white; }
  .modal-close-btn { width:30px; height:30px; border-radius:8px; border:none; background:rgba(255,255,255,.1); color:white; cursor:pointer; font-size:14px; display:flex; align-items:center; justify-content:center; transition:background .1s; flex-shrink:0; }
  .modal-close-btn:hover { background:rgba(255,255,255,.2); }
  .modal-body   { padding:24px; display:flex; flex-direction:column; gap:16px; }
  .modal-footer { padding:16px 24px; border-top:1px solid var(--slate-200); display:flex; justify-content:flex-end; gap:8px; background:var(--slate-50); }
  .field-group  { display:flex; flex-direction:column; gap:6px; }
  .field-label  { font-size:12px; font-weight:600; color:var(--slate-600); text-transform:uppercase; letter-spacing:.5px; }
  .required-star { color:var(--red-600); }
  .field-input  { padding:9px 12px; border:1.5px solid var(--slate-200); border-radius:8px; font-size:13px; font-family:'DM Sans',sans-serif; outline:none; transition:border-color .15s; color:var(--slate-800); background:white; }
  .field-input:focus { border-color:var(--purple-400); box-shadow:0 0 0 3px rgba(124,58,237,.1); }
  .field-input-error { border-color:var(--red-600); }
  .field-input-error:focus { box-shadow:0 0 0 3px rgba(220,38,38,.1); }
  .field-error  { font-size:12px; color:var(--red-600); }
`;

const CUB_CSS = `
  /* ── Seção CUB ── */
  .cub-section { padding:0 24px 32px; }
  .cub-header  { display:flex; align-items:center; gap:12px; padding:24px 0 12px; border-top:1px solid var(--slate-200); margin-top:8px; }
  .cub-title   { font-size:16px; font-weight:700; color:var(--slate-800); }
  .cub-loading { font-size:12px; color:var(--slate-400); }
  .cub-empty   { padding:20px 0; font-size:13px; color:var(--slate-400); font-style:italic; }

  /* ── Linhas da tabela CUB (herda orc-table-wrap / orc-table) ── */
  .cub-row { border-bottom:1px solid var(--slate-100); }
  .cub-row:last-child { border-bottom:none; }
  .cub-td  { padding:10px 16px; font-size:13px; color:var(--slate-700); vertical-align:middle; }
  .cub-td.right { text-align:right; }

  /* ── Célula Projeto-padrão ── */
  .cub-projeto-wrap   { display:flex; flex-direction:column; gap:2px; }
  .cub-sigla          { font-weight:700; font-size:13px; color:var(--blue-700,#1d4ed8); }
  .cub-nome-projeto   { font-size:11px; color:var(--slate-500); }
  .cub-estado-periodo { font-size:11px; color:var(--slate-400); }

  /* ── Área construída → equivalente ── */
  .cub-area { font-family:'DM Mono',monospace; white-space:nowrap; }

  /* ── Total + BDI ── */
  .cub-total-wrap { display:flex; flex-direction:column; align-items:flex-end; gap:2px; }
  .cub-mono  { font-family:'DM Mono',monospace; }
  .cub-total { font-weight:700; color:var(--slate-900); }
  .cub-bdi-sub { font-size:11px; color:var(--slate-400); }

  /* ── Botões de ação ── */
  .cub-actions { display:flex; align-items:center; gap:6px; }
  .cub-btn { padding:4px 10px; border-radius:6px; border:none; font-size:11px; font-weight:600; cursor:pointer; transition:opacity .15s; white-space:nowrap; }
  .cub-btn:disabled { opacity:.4; cursor:not-allowed; }
  .cub-btn-pdf { background:var(--blue-50,#eff6ff); color:var(--blue-700,#1d4ed8); border:1px solid var(--blue-200,#bfdbfe); }
  .cub-btn-pdf:hover:not(:disabled) { background:var(--blue-100,#dbeafe); }
  .cub-btn-del { background:#fff5f5; color:#b91c1c; border:1px solid #fecaca; }
  .cub-btn-del:hover:not(:disabled) { background:#fee2e2; }
`;
