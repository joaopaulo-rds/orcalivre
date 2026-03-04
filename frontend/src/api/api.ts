// src/lib/api.ts
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  res => res,
  err => {
    const msg = err.response?.data?.error || 'Erro de comunicação com o servidor';
    return Promise.reject(new Error(msg));
  }
);

// ═══════════════════════════════════════════════════════════
// TIPOS
// ═══════════════════════════════════════════════════════════

export type TipoObra       = 'GALPAO' | 'CASA' | 'REFORMA' | 'EDIFICIO' | 'NAO_DEFINIDO';
export type StatusOrcamento = 'RASCUNHO' | 'APROVADO' | 'ENVIADO' | 'ARQUIVADO';
export type FonteInsumo    = 'SINAPI' | 'TCPO' | 'MANUAL' | 'COMPOSICAO';

// ─── Cliente ───────────────────────────────────────────────
export interface Cliente {
  id: string;
  nome: string;
  endereco?: string;
  email?: string;
  telefone?: string;
  celular?: string;
  tipoObra: TipoObra;
  cnpjCpf?: string;
  createdAt: string;
  updatedAt: string;
  _count?: { orcamentos: number };
}

// ─── Insumo (base SINAPI/TCPO) ─────────────────────────────
export interface Insumo {
  id: string;
  codigo: string;
  descricao: string;
  unidade: string | null;
  precoDesonerado: number | null;
  precoNaoDesonerado: number | null;
  fonte: FonteInsumo;
  estado: string | null;
  categoria: string | null;
  dataReferencia: string | null;
}

// ─── Item do orçamento (nó da árvore) ──────────────────────
export interface OrcamentoItem {
  id: string;
  orcamentoId: string;
  parentId: string | null;
  nivel: 1 | 2 | 3;
  ordem: number;
  codigo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number | null;
  precoUnitario: number | null;
  total: number | null;
  insumoId: string | null;
  insumo?: Pick<Insumo, 'codigo' | 'fonte'> | null;
  // Campos runtime (adicionados pelo frontend)
  filhos?: OrcamentoItemNode[];
}

// Nó da árvore retornado pela API /arvore
export interface OrcamentoItemNode extends OrcamentoItem {
  filhos: OrcamentoItemNode[];
}

// ─── Orçamento ─────────────────────────────────────────────
export interface Orcamento {
  id: string;
  nome: string;
  clienteId: string | null;
  cliente?: Pick<Cliente, 'id' | 'nome'> | null;
  tipoObra: TipoObra;
  estado: string | null;
  desonerado: boolean;
  bdiPercentual: number | null;
  totalSemBdi: number | null;
  totalComBdi: number | null;
  status: StatusOrcamento;
  observacoes: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { itens: number };
}

// Resposta completa de GET /orcamentos/:id
export interface OrcamentoDetalhe extends Orcamento {
  arvore: OrcamentoItemNode[];
  itens:  OrcamentoItem[];
}

// ─── Resumo financeiro ─────────────────────────────────────
export interface OrcamentoResumo {
  totais: {
    semBdi:   number;
    bdi:      number;
    comBdi:   number;
    valorBdi: number;
  };
  capitulos: Array<{
    id:        string;
    codigo:    string | null;
    descricao: string;
    total:     number;
    percentual: number;
  }>;
}

// ─── Utilitário paginação ──────────────────────────────────
export interface PaginatedResponse<T> {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// ═══════════════════════════════════════════════════════════
// API — CLIENTES
// ═══════════════════════════════════════════════════════════
export const clientesApi = {
  listar: (params?: { page?: number; busca?: string; tipoObra?: string }) =>
    api.get<PaginatedResponse<Cliente>>('/clientes', { params }).then(r => r.data),
  buscarPorId: (id: string) =>
    api.get<Cliente>(`/clientes/${id}`).then(r => r.data),
  criar: (data: Omit<Cliente, 'id' | 'createdAt' | 'updatedAt' | '_count'>) =>
    api.post<Cliente>('/clientes', data).then(r => r.data),
  atualizar: (id: string, data: Partial<Cliente>) =>
    api.put<Cliente>(`/clientes/${id}`, data).then(r => r.data),
  excluir: (id: string) =>
    api.delete(`/clientes/${id}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — INSUMOS
// ═══════════════════════════════════════════════════════════
export const insumosApi = {
  buscar: (params: { busca?: string; estado?: string; fonte?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Insumo>>('/insumos', { params }).then(r => r.data),

  buscarPorId: (id: string) =>
    api.get<Insumo>(`/insumos/${id}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — ORÇAMENTOS
// ═══════════════════════════════════════════════════════════
export const orcamentosApi = {
  // Cabeçalho
  listar: (params?: { status?: string; clienteId?: string }) =>
    api.get<{ data: Orcamento[] }>('/orcamentos', { params }).then(r => r.data),

  buscarPorId: (id: string) =>
    api.get<OrcamentoDetalhe>(`/orcamentos/${id}`).then(r => r.data),

  criar: (data: Pick<Orcamento, 'nome' | 'tipoObra'> & Partial<Orcamento>) =>
    api.post<Orcamento>('/orcamentos', data).then(r => r.data),

  atualizar: (id: string, data: Partial<Orcamento>) =>
    api.put<Orcamento>(`/orcamentos/${id}`, data).then(r => r.data),

  excluir: (id: string) =>
    api.delete(`/orcamentos/${id}`).then(r => r.data),

  // Árvore hierárquica (endpoint leve)
  buscarArvore: (id: string) =>
    api.get<{ arvore: OrcamentoItemNode[]; total: number }>(`/orcamentos/${id}/arvore`).then(r => r.data),

  // Resumo financeiro por capítulo
  buscarResumo: (id: string) =>
    api.get<OrcamentoResumo>(`/orcamentos/${id}/resumo`).then(r => r.data),

  // Renumerar códigos
  renumerar: (id: string) =>
    api.post(`/orcamentos/${id}/renumerar`).then(r => r.data),

  // ─── Itens ─────────────────────────────────────────────
  adicionarItem: (orcamentoId: string, data: {
    nivel: 1 | 2 | 3;
    descricao: string;
    parentId?: string;
    codigo?: string;
    unidade?: string;
    quantidade?: number;
    precoUnitario?: number;
    insumoId?: string;
  }) =>
    api.post<OrcamentoItem>(`/orcamentos/${orcamentoId}/itens`, data).then(r => r.data),

  editarItem: (orcamentoId: string, itemId: string, data: {
    descricao?: string;
    unidade?: string;
    quantidade?: number;
    precoUnitario?: number;
    codigo?: string;
    insumoId?: string;
  }) =>
    api.put<OrcamentoItem>(`/orcamentos/${orcamentoId}/itens/${itemId}`, data).then(r => r.data),

  excluirItem: (orcamentoId: string, itemId: string) =>
    api.delete(`/orcamentos/${orcamentoId}/itens/${itemId}`).then(r => r.data),

  reordenarItens: (orcamentoId: string, itens: Array<{ id: string; ordem: number }>) =>
    api.post(`/orcamentos/${orcamentoId}/itens/reordenar`, { itens }).then(r => r.data),

  vincularInsumo: (orcamentoId: string, itemId: string, data: { insumoId: string; desonerado?: boolean }) =>
    api.post<OrcamentoItem>(`/orcamentos/${orcamentoId}/itens/${itemId}/vincular-insumo`, data).then(r => r.data),

  adicionarItenslote: (orcamentoId: string, itens: Array<{
    tempId?: string; parentTempId?: string;
    nivel: number; descricao: string;
    codigo?: string; unidade?: string;
    quantidade?: number; precoUnitario?: number;
  }>) =>
    api.post(`/orcamentos/${orcamentoId}/itens/lote`, { itens }).then(r => r.data),
};
