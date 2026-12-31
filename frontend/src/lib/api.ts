// src/lib/api.ts
import axios from 'axios';
import type { BaseOrigem } from './baseOrigem';
export type { BaseOrigem };

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  (import.meta.env.PROD ? '/api' : 'http://localhost:3001/api');

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('orcalivre_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  res => res,
  async err => {
    const status = err.response?.status as number | undefined;
    const msg = (err.response?.data?.error as string | undefined) || 'Erro de comunicação com o servidor';
    const url = String(err.config?.url || '');
    const ehAuthPublico = url.includes('/auth/login') || url.includes('/auth/cadastro') || url.includes('/config');

    // Não redireciona para /login em modo desktop (usa cache síncrono se já carregado)
    const { isDesktopModeAtivo } = await import('./appConfig');
    const emDesktop = isDesktopModeAtivo();

    if (
      !emDesktop &&
      (
        (status === 401 && !ehAuthPublico) ||
        (status === 403 && !ehAuthPublico && msg.toLowerCase().includes('bloqueada'))
      )
    ) {
      localStorage.removeItem('orcalivre_token');
      localStorage.removeItem('obrasmais_token');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    if (err instanceof Error) {
      err.message = msg;
      return Promise.reject(err);
    }
    const customErr = Object.assign(new Error(msg), { response: err.response });
    return Promise.reject(customErr);
  }
);

// ═══════════════════════════════════════════════════════════
// TIPOS
// ═══════════════════════════════════════════════════════════

export type TipoObra       = 'GALPAO' | 'CASA' | 'REFORMA' | 'EDIFICIO' | 'NAO_DEFINIDO';
export type StatusOrcamento = 'RASCUNHO' | 'ENVIADO' | 'APROVADO' | 'EM_OBRA' | 'RECUSADO';
export type FonteInsumo    = 'SINAPI' | 'TCPO' | 'MANUAL' | 'COMPOSICAO';

export type ContadoresStatusOrcamento = {
  TODOS: number;
  RASCUNHO: number;
  ENVIADO: number;
  APROVADO: number;
  EM_OBRA: number;
  RECUSADO: number;
};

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
  // Campo achatado retornado pela API quando uf é informada
  precoUnitario: string | null;
  uf?: string | null;
  fonte: FonteInsumo;
  estado?: string | null;
  classificacao: string | null;
  origemPreco?: string | null;
  // Campos legados (mantidos para compatibilidade com código existente)
  precoDesonerado?: number | null;
  precoNaoDesonerado?: number | null;
}

// ─── Item do orçamento (nó da árvore) ──────────────────────
export interface OrcamentoItem {
  id: string;
  orcamentoId: string;
  parentId: string | null;
  nivel: 1 | 2 | 3;
  ordem: number;
  codigo: string | null;
  baseOrigem?: BaseOrigem | null;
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

export interface EmpresaPerfil {
  id: string;
  nome: string;
  email: string;
  isAdmin?: boolean;
  criadoEm?: string;
  documento?: string | null;
  tipoDocumento?: 'CNPJ' | 'CPF' | null;
  conselhoTipo?: 'CREA' | 'CAU' | 'CRT' | null;
  conselhoNumero?: string | null;
  responsavelTecnico?: string | null;
  telefone?: string | null;
  emailComercial?: string | null;
  cidadeUf?: string | null;
  endereco?: string | null;
  logoBase64?: string | null;
}

export interface EmpresaPerfilUpdate {
  nome: string;
  email?: string;
  documento?: string | null;
  tipoDocumento?: 'CNPJ' | 'CPF' | null;
  conselhoTipo?: 'CREA' | 'CAU' | 'CRT' | null;
  conselhoNumero?: string | null;
  responsavelTecnico?: string | null;
  telefone?: string | null;
  emailComercial?: string | null;
  cidadeUf?: string | null;
  endereco?: string | null;
  logoBase64?: string | null;
}

export const empresaApi = {
  obterPerfil: () => api.get<EmpresaPerfil>('/auth/me').then(r => r.data),
  atualizarPerfil: (data: EmpresaPerfilUpdate) =>
    api.put<{ token: string | null; empresa: EmpresaPerfil }>('/auth/me', data).then(r => r.data),
};

// ─── Orçamento ─────────────────────────────────────────────
export interface Orcamento {
  id: string;
  nome: string;
  clienteId: string | null;
  cliente?: (Pick<Cliente, 'id' | 'nome'> & Partial<Pick<Cliente, 'cnpjCpf' | 'endereco' | 'email' | 'telefone' | 'celular'>>) | null;
  tipoObra: TipoObra;
  estado: string | null;
  desonerado: boolean;
  bdiPercentual: number | null;
  bdiDetalhesJson?: string | null;
  totalSemBdi: number | null;
  totalComBdi: number | null;
  status: StatusOrcamento;
  observacoes: string | null;
  validadeDias?: number | null;
  condicoesPagamento?: string | null;
  prazoExecucao?: string | null;
  enderecoObra?: string | null;
  areaM2?: string | null;
  numeroOrcamento?: string | null;
  mesReferenceSinapi?: number | null;
  anoReferenceSinapi?: number | null;
  mesReferenceGoinfra?: number | null;
  anoReferenceGoinfra?: number | null;
  createdAt: string;
  updatedAt: string;
  _count?: { itens: number };
}

// ─── Atualização de preços SINAPI ──────────────────────────
export interface AtualizacaoPrecosSinapiPreview {
  versaoAtual: { mes: number | null; ano: number | null };
  versaoNova:  { mes: number | null; ano: number | null };
  itens: Array<{
    id:                string;
    descricao:         string;
    codigoSinapi:      string;
    quantidade:        number | null;
    precoAtual:        number;
    precoNovo:         number;
    diferenca:         number;
    percentualMudanca: number;
  }>;
  totalAtual:     number;
  totalNovo:      number;
  diferencaTotal: number;
}

// ─── Atualização de preços GOINFRA ─────────────────────────
export interface AtualizacaoPrecosGoinfraPreview {
  versaoAtual: { mes: number | null; ano: number | null };
  versaoNova: {
    mes: number | null;
    ano: number | null;
    tabelaSemDeson?: string | null;
    tabelaComDeson?: string | null;
  };
  itens: Array<{
    id: string;
    descricao: string;
    codigoGoinfra: string;
    quantidade: number | null;
    precoAtual: number;
    precoNovo: number;
    diferenca: number;
    percentualMudanca: number;
  }>;
  totalAtual: number;
  totalNovo: number;
  diferencaTotal: number;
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
  listar: (params?: { page?: number; limit?: number; busca?: string; tipoObra?: string }) =>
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
  buscar: (params: { busca?: string; uf?: string; desonerado?: boolean; fonte?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Insumo>>('/insumos', { params }).then(r => r.data),

  buscarPorId: (id: string) =>
    api.get<Insumo>(`/insumos/${id}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — ORÇAMENTOS
// ═══════════════════════════════════════════════════════════
export const orcamentosApi = {
  // Cabeçalho
  listar: (params?: { status?: string; clienteId?: string; busca?: string }) =>
    api.get<{ data: Orcamento[]; contadoresStatus?: ContadoresStatusOrcamento }>('/orcamentos', { params }).then(r => r.data),

  buscarPorId: (id: string) =>
    api.get<OrcamentoDetalhe>(`/orcamentos/${id}`).then(r => r.data),

  criar: (data: Pick<Orcamento, 'nome' | 'tipoObra'> & Partial<Orcamento>) =>
    api.post<Orcamento>('/orcamentos', data).then(r => r.data),

  atualizar: (id: string, data: Partial<Orcamento>) =>
    api.put<Orcamento>(`/orcamentos/${id}`, data).then(r => r.data),

  excluir: (id: string) =>
    api.delete(`/orcamentos/${id}`).then(r => r.data),

  // Duplicar orçamento completo em transação no backend
  duplicar: (id: string) =>
    api.post<Orcamento>(`/orcamentos/${id}/duplicar`).then(r => r.data),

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
    baseOrigem?: BaseOrigem;
    unidade?: string;
    quantidade?: number;
    precoUnitario?: number;
    insumoId?: string;
    ordem?: number;
  }) =>
    api.post<OrcamentoItem>(`/orcamentos/${orcamentoId}/itens`, data).then(r => r.data),

  editarItem: (orcamentoId: string, itemId: string, data: {
    descricao?: string;
    unidade?: string;
    quantidade?: number;
    precoUnitario?: number;
    codigo?: string;
    baseOrigem?: BaseOrigem;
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

  adicionarItensLote: async (id: string, itens: unknown[]) => {
    const { data } = await api.post(`/orcamentos/${id}/itens/lote`, { itens });
    return data;
  },

  // Preview das mudanças de preço SINAPI (sem aplicar)
  previewAtualizacaoSinapi: (id: string) =>
    api.post<AtualizacaoPrecosSinapiPreview>(`/orcamentos/${id}/atualizar-precos-sinapi`, {})
      .then(r => r.data),

  // Aplica as atualizações de preço SINAPI no orçamento
  confirmarAtualizacaoSinapi: (id: string) =>
    api.post<{ sucesso: boolean; itensAtualizados: number }>(
      `/orcamentos/${id}/atualizar-precos-sinapi`,
      { confirmar: true },
    ).then(r => r.data),

  // Preview das mudanças de preço GOINFRA (sem aplicar)
  previewAtualizacaoGoinfra: (id: string) =>
    api.post<AtualizacaoPrecosGoinfraPreview>(`/orcamentos/${id}/atualizar-precos-goinfra`, {})
      .then(r => r.data),

  // Aplica as atualizações de preço GOINFRA no orçamento
  confirmarAtualizacaoGoinfra: (id: string) =>
    api.post<{ sucesso: boolean; itensAtualizados: number }>(
      `/orcamentos/${id}/atualizar-precos-goinfra`,
      { confirmar: true },
    ).then(r => r.data),

  // Exporta orçamento completo e editável no formato .orcalivre
  exportarArquivo: async (id: string): Promise<{ blob: Blob; filename: string | null }> => {
    const res = await api.get<Blob>(`/orcamentos/${id}/exportar-arquivo`, {
      responseType: 'blob',
    });
    const disposition = String(res.headers?.['content-disposition'] || '');
    const match = disposition.match(/filename="?([^";]+)"?/i);
    return {
      blob: res.data,
      filename: match ? match[1] : null,
    };
  },

  // Importa orçamento editável (.orcalivre) via multipart/form-data
  importarArquivo: async (params: {
    arquivo: File;
    modoCliente: 'criar' | 'vincular' | 'nenhum';
    clienteId?: string | null;
    nomeOrcamento?: string;
  }): Promise<ImportarArquivoOrcamentoResultado> => {
    const form = new FormData();
    form.append('arquivo', params.arquivo);
    form.append('modoCliente', params.modoCliente);
    if (params.clienteId) form.append('clienteId', params.clienteId);
    if (params.nomeOrcamento) form.append('nomeOrcamento', params.nomeOrcamento);
    const { data } = await api.post<ImportarArquivoOrcamentoResultado>(
      '/orcamentos/importar-arquivo',
      form,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return data;
  },
};

export interface ArquivoOrcamento {
  formato: 'orcalivre-orcamento';
  versaoSchema: 1;
  exportadoEm?: string;
  orcamento: {
    nome: string;
    tipoObra?: TipoObra;
    estado?: string | null;
    desonerado?: boolean;
    bdiPercentual?: number | null;
    bdiDetalhesJson?: string | null;
    areaM2?: number | null;
    enderecoObra?: string | null;
    mesReferenceSinapi?: number | null;
    anoReferenceSinapi?: number | null;
    mesReferenceGoinfra?: number | null;
    anoReferenceGoinfra?: number | null;
    observacoes?: string | null;
    validadeDias?: number | null;
    condicoesPagamento?: string | null;
    prazoExecucao?: string | null;
    numeroOrcamentoOriginal?: string | null;
    totalSemBdi?: number | null;
    totalComBdi?: number | null;
  };
  cliente?: {
    nome: string;
    cnpjCpf?: string | null;
    email?: string | null;
    telefone?: string | null;
    celular?: string | null;
    endereco?: string | null;
    tipoObra?: TipoObra;
  } | null;
  itens: Array<{
    refId: string;
    parentRefId: string | null;
    ordem: number;
    nivel: 1 | 2 | 3;
    codigo?: string | null;
    baseOrigem?: string | null;
    origem?: string | null;
    descricao: string;
    unidade?: string | null;
    quantidade?: number | null;
    precoUnitario?: number | null;
    total?: number | null;
  }>;
  basePropria?: Array<{
    codigoOriginal: string;
    descricao: string;
    unidade: string;
    precoUnitario: number;
    observacoes?: string | null;
    insumos?: Array<{
      codigo?: string | null;
      tipo?: string;
      descricao: string;
      unidade: string;
      coeficiente: number;
      precoUnitario: number;
    }>;
  }>;
  cronograma?: Array<{
    refId?: string;
    parentRefId?: string | null;
    ordem: number;
    nivel: 1 | 2;
    nome: string;
    dataInicio?: string | null;
    dataFim?: string | null;
    duracaoDias?: number | null;
    horasTotaisMO?: number | null;
    equipeJson?: string | null;
    predecessoras?: string | null;
    percentualConcluido?: number;
  }>;
}

export interface ImportarArquivoOrcamentoResultado {
  orcamento: Orcamento;
  resumo: {
    capitulos: number;
    itens: number;
    composicoesPropriasCriadas: number;
    tarefasCronograma: number;
    mapaCodigosBasePropria: Record<string, string>;
    clienteCriado: boolean;
  };
}

// ═══════════════════════════════════════════════════════════
// API — BDI (Fórmula Oficial TCU — Acórdão 2622/2013)
// ═══════════════════════════════════════════════════════════
export interface BdiCalculoPayload {
  ac: number;
  s: number;
  r: number;
  g: number;
  df: number;
  l: number;
  pis?: number;
  cofins?: number;
  iss?: number;
  cprb?: number;
  tributos?: number;
}

export interface BdiReferenciaPerfil extends BdiCalculoPayload {
  label: string;
  descricao: string;
  pis: number;
  cofins: number;
  iss: number;
  cprb: number;
  tributos: number;
  bdi: number;
  bdiComCprb: number;
  faixas: {
    ac: { min: number; medio: number; max: number };
    sg: { min: number; medio: number; max: number };
    r: { min: number; medio: number; max: number };
    df: { min: number; medio: number; max: number };
    l: { min: number; medio: number; max: number };
    bdi: { min: number; medio: number; max: number };
  };
}

export const bdiApi = {
  calcular: (payload: BdiCalculoPayload) =>
    api.post<{
      bdi: number;
      detalhamento: Required<BdiCalculoPayload>;
      formula: string;
      resultado: string;
    }>('/bdi/calcular', payload).then(r => r.data),

  referencias: () =>
    api.get<Record<string, BdiReferenciaPerfil>>('/bdi/referencias').then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// TIPOS — CRONOGRAMA
// ═══════════════════════════════════════════════════════════

export interface CronogramaTarefa {
  id: string;
  orcamentoId: string;
  nome: string;
  nivel: number;              // 1 = capítulo/grupo, 2 = tarefa
  parentId: string | null;
  ordem: number;
  codigoSinapi: string | null;
  unidade: string | null;
  quantidade: number | null;
  horasTotaisMO: number | null;
  jornadaHoras: number | null;
  duracaoDias: number | null;
  dataInicio: string | null;
  dataFim: string | null;
  percentConcluido: number;
  predecessoras: string | null;
  equipe: string | null;      // JSON: [{funcao: string, quantidade: number}]
}

// ═══════════════════════════════════════════════════════════
// API — CRONOGRAMA
// ═══════════════════════════════════════════════════════════
export const cronogramaApi = {
  listar: (orcamentoId: string) =>
    api.get<CronogramaTarefa[]>(`/cronograma/${orcamentoId}`).then(r => r.data),

  gerar: (orcamentoId: string, data: { dataInicio: string; jornadaHoras: number }) =>
    api.post<{ ok: boolean; total: number; tarefas: CronogramaTarefa[] }>(
      `/cronograma/gerar/${orcamentoId}`,
      data,
    ).then(r => r.data),

  criar: (data: {
    orcamentoId: string;
    nome: string;
    nivel?: number;
    parentId?: string | null;
    ordem?: number;
    dataInicio?: string | null;
    dataFim?: string | null;
    duracaoDias?: number | null;
    percentConcluido?: number;
    predecessoras?: string | null;
    equipe?: string | null;
    codigoSinapi?: string | null;
    horasTotaisMO?: number | null;
    jornadaHoras?: number | null;
  }) =>
    api.post<CronogramaTarefa>('/cronograma', data).then(r => r.data),

  atualizar: (id: string, data: {
    nome?: string;
    nivel?: number;
    parentId?: string | null;
    ordem?: number;
    dataInicio?: string | null;
    dataFim?: string | null;
    duracaoDias?: number | null;
    percentConcluido?: number;
    predecessoras?: string | null;
    equipe?: string | null;
    codigoSinapi?: string | null;
    horasTotaisMO?: number | null;
    jornadaHoras?: number | null;
  }) =>
    api.put<CronogramaTarefa>(`/cronograma/${id}`, data).then(r => r.data),

  excluir: (id: string) =>
    api.delete(`/cronograma/${id}`).then(r => r.data),

  salvarLote: (orcamentoId: string, tarefas: Array<{
    id?: string;
    nome: string;
    nivel?: number;
    parentId?: string | null;
    ordem?: number;
    dataInicio?: string | null;
    dataFim?: string | null;
    duracaoDias?: number | null;
    percentConcluido?: number;
    predecessoras?: string | null;
    equipe?: string | null;
    codigoSinapi?: string | null;
    horasTotaisMO?: number | null;
    jornadaHoras?: number | null;
  }>) =>
    api.put<CronogramaTarefa[]>(`/cronograma/lote/${orcamentoId}`, { tarefas }).then(r => r.data),

  curvaSData: async (orcamentoId: string) => {
    const res = await api.get(`/cronograma/${orcamentoId}/curva-s`);
    return res.data as {
      semanas: {
        semana: string;
        planejado: number;
        realizado: number;
        pctPlanejado: number;
        pctRealizado: number;
      }[];
      totalOrcamento: number;
    };
  },
};

// ═══════════════════════════════════════════════════════════
// TIPOS — CUB (Calculadora Paramétrica)
// ═══════════════════════════════════════════════════════════
import type {
  ProjetoPadrao,
  CubValor,
  CubValorComProjeto,
  EstadoDisponivel,
  EstadosDisponiveisPaginadoResponse,
  CalculadoraInput,
  CalculadoraResultado,
  ImportarCubPayload,
  ImportarCubResultado,
  CubManualPayload,
  ImportarPacoteCubResultado,
  PacoteCubV1,
  ReleaseCubItem,
  ReleasesCubResponse,
  StatusBaseHistoricaCub,
  SincronizacaoCubProgresso,
  SincronizacaoCubResultado,
} from '../types/cub';

// Re-exporta os tipos para que consumidores possam importar tudo de api.ts
export type {
  ProjetoPadrao,
  CubValor,
  CubValorComProjeto,
  EstadoDisponivel,
  EstadosDisponiveisPaginadoResponse,
  CalculadoraInput,
  CalculadoraResultado,
  ImportarCubPayload,
  ImportarCubResultado,
  CubManualPayload,
  ImportarPacoteCubResultado,
  PacoteCubV1,
  ReleaseCubItem,
  ReleasesCubResponse,
  StatusBaseHistoricaCub,
  SincronizacaoCubProgresso,
  SincronizacaoCubResultado,
};

// ═══════════════════════════════════════════════════════════
// API — CUB
// ═══════════════════════════════════════════════════════════

/** Mapeia a resposta bruta da API para o formato ProjetoPadrao do frontend */
function mapProjetoPadrao(raw: {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  padrao: string | null;
  numPavimentos: number | null;
  areaProjeto: number | null;
  descricao: string | null;
}): ProjetoPadrao {
  return {
    id:              raw.id,
    codigo:          raw.codigo,
    nome:            raw.nome,
    tipo:            raw.categoria,
    padrao:          raw.padrao,
    descricao:       raw.descricao,
    areaEquivalente: raw.areaProjeto,
    pavimentos:      raw.numPavimentos,
  };
}

export const cubApi = {
  /** Lista todos os projetos-padrão ABNT cadastrados */
  getProjetosPadrao: async (): Promise<ProjetoPadrao[]> => {
    const raw = await api.get<Array<{
      id: string; codigo: string; nome: string; categoria: string;
      padrao: string | null; numPavimentos: number | null;
      areaProjeto: number | null; descricao: string | null;
    }>>('/cub/projetos-padrao').then(r => r.data);
    return raw.map(mapProjetoPadrao);
  },

  /** Lista estados e períodos com dados CUB importados */
  getEstadosDisponiveis: (): Promise<EstadoDisponivel[]> =>
    api.get<EstadoDisponivel[]>('/cub/estados-disponiveis').then(r => r.data),

  /** Lista paginada e filtrável de estados/períodos/modalidades (Admin CUB) */
  getEstadosDisponiveisPaginado: (params?: {
    estado?: string;
    ano?: number | '';
    desonerado?: '' | 'true' | 'false';
    page?: number;
    limit?: number;
  }): Promise<EstadosDisponiveisPaginadoResponse> =>
    api.get<EstadosDisponiveisPaginadoResponse>('/cub/estados-disponiveis', {
      params: {
        paginado: 'true',
        ...(params?.estado ? { estado: params.estado } : {}),
        ...(params?.ano ? { ano: params.ano } : {}),
        ...(params?.desonerado === 'true' || params?.desonerado === 'false'
          ? { desonerado: params.desonerado }
          : {}),
        page: params?.page ?? 1,
        limit: params?.limit ?? 25,
      },
    }).then(r => r.data),

  /** Retorna todos os valores CUB de um estado/período */
  getCubValores: (estado: string, ano: number, mes: number, desonerado?: boolean): Promise<CubValorComProjeto[]> =>
    api.get<CubValorComProjeto[]>('/cub/valores', {
      params: { estado, ano, mes, ...(desonerado !== undefined && { desonerado }) },
    }).then(r => r.data),

  /** Calcula o custo estimado com BDI usando o CUB do período */
  calcularOrcamentoParametrico: (input: CalculadoraInput): Promise<CalculadoraResultado> =>
    api.post<CalculadoraResultado>('/cub/calcular', input).then(r => r.data),

  /** Importa o texto do Relatório 5 CUB para o banco via API */
  importarRelatorioCub: (dados: ImportarCubPayload): Promise<ImportarCubResultado> =>
    api.post<ImportarCubResultado>('/cub/importar', dados).then(r => r.data),

  /** Monta a URL para servir o PDF de um relatório importado */
  cubPdfUrl: (estado: string, mes: number, ano: number, desonerado: boolean): string => {
    return `${API_BASE_URL}/cub/arquivo-pdf?estado=${estado}&mes=${mes}&ano=${ano}&desonerado=${String(desonerado)}`;
  },

  /** Deleta todos os registros CUB de um estado+período+modalidade e o arquivo PDF */
  deletarRegistrosCub: (estado: string, mes: number, ano: number, desonerado: boolean): Promise<{ deletados: number; arquivoDeletado: boolean }> =>
    api.delete<{ deletados: number; arquivoDeletado: boolean }>('/cub/registros', {
      params: { estado, mes, ano, desonerado },
    }).then(r => r.data),

  /** Envia um arquivo PDF do Relatório 5 para importação */
  uploadPdfCub: (formData: FormData): Promise<ImportarCubResultado> =>
    api.post<ImportarCubResultado>('/cub/upload-pdf', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),

  /** Importa um pacote aberto orcalivre-cub v1 (.json ou .json.gz) */
  importarPacoteCub: (arquivo: File): Promise<ImportarPacoteCubResultado> => {
    const fd = new FormData();
    fd.append('arquivo', arquivo);
    return api.post<ImportarPacoteCubResultado>('/cub/importar-pacote', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data);
  },

  /** Salva valores CUB cadastrados ou editados manualmente */
  salvarCubManual: (payload: CubManualPayload): Promise<{
    estado: string;
    mes: number;
    ano: number;
    desonerado: boolean;
    inseridos: number;
    atualizados: number;
    ignorados: number;
  }> =>
    api.post('/cub/manual', payload).then(r => r.data),

  /** Exporta os valores CUB do banco no formato aberto orcalivre-cub v1 */
  exportarPacoteCub: (params?: { estado?: string; mes?: number; ano?: number; desonerado?: boolean }): Promise<PacoteCubV1> =>
    api.get<PacoteCubV1>('/cub/exportar-pacote', { params }).then(r => r.data),

  /** Exporta os valores CUB como arquivo blob preservando o nome sugerido pelo servidor (cub-AAAA-MM.json) */
  exportarPacoteCubArquivo: async (params?: { estado?: string; mes?: number; ano?: number; desonerado?: boolean }): Promise<{ blob: Blob; filename: string | null }> => {
    const res = await api.get<Blob>('/cub/exportar-pacote', { params, responseType: 'blob' });
    const disposition = String(res.headers?.['content-disposition'] || '');
    const match = disposition.match(/filename="?([^";]+)"?/i);
    return {
      blob: res.data,
      filename: match ? match[1] : null,
    };
  },

  /** Lista pacotes CUB disponíveis nas Releases oficiais do GitHub */
  releasesDisponiveis: (refresh = false): Promise<ReleasesCubResponse> =>
    api.get<ReleasesCubResponse>('/cub/releases-disponiveis', {
      params: refresh ? { refresh: 'true' } : undefined,
    }).then(r => r.data),

  /** Baixa e importa um pacote CUB oficial diretamente das Releases do GitHub */
  importarGithub: (downloadUrl: string): Promise<ImportarPacoteCubResultado> =>
    api.post<ImportarPacoteCubResultado>('/cub/importar-github', { downloadUrl }).then(r => r.data),

  /** Consulta cobertura local e disponibilidade de atualização da Base Histórica CUB (2008–Atual) */
  statusBaseHistorica: (refresh = false): Promise<StatusBaseHistoricaCub> =>
    api.get<StatusBaseHistoricaCub>('/cub/status-base-historica', {
      params: refresh ? { refresh: 'true' } : undefined,
    }).then(r => r.data),

  /** Sincroniza a Base Histórica CUB & 29 Insumos via SSE */
  sincronizarBaseHistorica: async (opts: {
    modo?: 'auto' | 'completo' | 'incremental';
    onProgress?: (p: SincronizacaoCubProgresso) => void;
  } = {}): Promise<SincronizacaoCubResultado> => {
    const token = localStorage.getItem('orcalivre_token');
    const res = await fetch(`${API_BASE_URL}/cub/sincronizar-github`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ modo: opts.modo ?? 'auto' }),
    });

    if (!res.ok) {
      let msg = `Erro HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch { /* ignora */ }
      throw new Error(msg);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('Resposta SSE sem stream legível.');

    const decoder = new TextDecoder();
    let buffer = '';
    let resultadoFinal: SincronizacaoCubResultado | null = null;
    let erroSse: string | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocos = buffer.split('\n\n');
      buffer = blocos.pop() ?? '';

      for (const bloco of blocos) {
        const linhas = bloco.split('\n');
        let evento = 'message';
        let dataStr = '';
        for (const linha of linhas) {
          if (linha.startsWith('event:')) evento = linha.slice(6).trim();
          else if (linha.startsWith('data:')) dataStr += linha.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (evento === 'progresso') opts.onProgress?.(parsed as SincronizacaoCubProgresso);
          else if (evento === 'concluido') resultadoFinal = parsed as SincronizacaoCubResultado;
          else if (evento === 'erro') erroSse = parsed?.mensagem || 'Erro durante a sincronização CUB.';
        } catch { /* ignora linha inválida */ }
      }
    }

    if (erroSse) throw new Error(erroSse);
    if (!resultadoFinal) throw new Error('Sincronização encerrada sem confirmação de conclusão.');
    return resultadoFinal;
  },

  /** Salva uma estimativa CUB no banco */
  salvarResultadoCub: (payload: {
    tipoObra:      string;
    estado:        string;
    sigla:         string;
    areaM2:        number;
    cubUnitario:   number;
    fatorCorrecao: number;
    valorEstimado: number;
    clienteId?:    string | null;
    orcamentoId?:  string | null;
    parametros?:   Record<string, unknown>;
  }): Promise<{ id: string }> =>
    api.post<{ id: string }>('/cub/salvar-resultado', payload).then(r => r.data),

  /** Lista estimativas paramétricas de um cliente */
  listarEstimativasCub: (clienteId: string): Promise<EstimativaCub[]> =>
    api.get<EstimativaCub[]>('/cub/estimativas', { params: { clienteId } }).then(r => r.data),

  /** Exclui uma estimativa paramétrica */
  deletarEstimativaCub: (id: string): Promise<{ ok: boolean }> =>
    api.delete<{ ok: boolean }>(`/cub/estimativas/${id}`).then(r => r.data),
};

// ─── Tipos das estimativas paramétricas CUB ────────────────────────────────

/** Dados armazenados no campo parametros da estimativa */
export interface EstimativaParametrosCub {
  clienteNome?:      string | null;
  clienteEndereco?:  string | null;
  clienteCnpjCpf?:   string | null;
  projetoPadraoNome?: string | null;
  bdi:               number;
  desonerado:        boolean;
  mes:               number;
  ano:               number;
  areaEquivalente:   number;
  materiais:         number;
  maoDeObra:         number;
  despesasAdm:       number;
  equipamentos:      number;
  subtotal:          number;
  bdiValor:          number;
}

/** Estimativa paramétrica retornada pelo GET /api/cub/estimativas */
export interface EstimativaCub {
  id:                 string;
  projetoPadraoSigla: string | null;
  projetoPadraoNome:  string | null;
  estado:             string;
  mesReferencia:      number | null;
  anoReferencia:      number | null;
  desonerado:         boolean;
  areaConstruida:     number;
  areaEquivalente:    number | null;
  bdi:                number | null;
  cubUtilizado:       number;
  subtotal:           number | null;
  bdiValor:           number | null;
  total:              number;
  criadoEm:           string;
  clienteId:          string | null;
  parametros:         EstimativaParametrosCub | null;
}

// ─── SINAPI — Insumos, Composições e Versões ─────────────────────────────────

import type {
  Insumo as InsumoSinapi,
  Composicao,
  ComparativoUfSinapi,
  VersaoSinapi,
  StatsSinapi,
  RespostaPaginada,
  ReleasesSinapiResponse,
} from '../types/sinapi'

export interface BuscarInsumosParams {
  busca?: string
  uf?: string
  desonerado?: boolean
  fonte?: string
  naoContem?: string
  page?: number
  limit?: number
}

export interface BuscarComposicoesParams {
  busca?: string
  uf?: string
  desonerado?: boolean
  grupo?: string
  naoContem?: string
  page?: number
  limit?: number
}

export const sinapiApi = {
  async buscarInsumos(params: BuscarInsumosParams): Promise<RespostaPaginada<InsumoSinapi>> {
    const { data } = await api.get<RespostaPaginada<InsumoSinapi>>('/insumos', {
      params: {
        ...params,
        desonerado: params.desonerado !== undefined ? String(params.desonerado) : undefined,
      },
    })
    return data
  },

  async buscarInsumoPorCodigo(codigo: string, uf?: string, desonerado?: boolean): Promise<InsumoSinapi | null> {
    try {
      const { data } = await api.get<InsumoSinapi>(`/insumos/por-codigo/${codigo}`, {
        params: {
          uf,
          desonerado: desonerado !== undefined ? String(desonerado) : undefined,
        },
      })
      return data
    } catch {
      return null
    }
  },

  async buscarComposicoes(params: BuscarComposicoesParams): Promise<RespostaPaginada<Composicao>> {
    const { data } = await api.get<RespostaPaginada<Composicao>>('/composicoes', {
      params: {
        ...params,
        desonerado: params.desonerado !== undefined ? String(params.desonerado) : undefined,
      },
    })
    return data
  },

  async detalheComposicao(codigo: string, uf?: string, desonerado?: boolean): Promise<Composicao> {
    const { data } = await api.get<Composicao>(`/composicoes/${codigo}`, {
      params: {
        uf,
        desonerado: desonerado !== undefined ? String(desonerado) : undefined,
      },
    })
    return data
  },

  async comparativoUfComposicao(codigo: string, uf?: string, desonerado?: boolean): Promise<ComparativoUfSinapi> {
    const { data } = await api.get<ComparativoUfSinapi>(
      `/composicoes/${encodeURIComponent(codigo)}/comparativo-uf`,
      {
        params: {
          uf,
          desonerado: desonerado !== undefined ? String(desonerado) : undefined,
        },
      }
    )
    return data
  },

  async comparativoUfInsumo(codigo: string, uf?: string, desonerado?: boolean): Promise<ComparativoUfSinapi> {
    const { data } = await api.get<ComparativoUfSinapi>(
      `/insumos/${encodeURIComponent(codigo)}/comparativo-uf`,
      {
        params: {
          uf,
          desonerado: desonerado !== undefined ? String(desonerado) : undefined,
        },
      }
    )
    return data
  },

  async buscarGrupos(): Promise<string[]> {
    const { data } = await api.get<string[]>('/composicoes/grupos')
    return data
  },

  async stats(): Promise<StatsSinapi> {
    const { data } = await api.get<StatsSinapi>('/sinapi/stats')
    return data
  },

  async versaoAtiva(): Promise<VersaoSinapi | null> {
    const { data } = await api.get<VersaoSinapi | { ativa: null }>('/sinapi/versao/ativa')
    if (!data || !('id' in data) || !data.id) return null
    return data
  },

  async versoes(): Promise<VersaoSinapi[]> {
    const { data } = await api.get<VersaoSinapi[]>('/sinapi/versoes')
    return data
  },

  async ativarVersao(id: string): Promise<{ message: string; versao: VersaoSinapi }> {
    const { data } = await api.put<{ message: string; versao: VersaoSinapi }>(`/sinapi/versoes/${id}/ativar`)
    return data
  },

  async releasesDisponiveis(refresh = false): Promise<ReleasesSinapiResponse> {
    const { data } = await api.get<ReleasesSinapiResponse>('/sinapi/releases-disponiveis', {
      params: refresh ? { refresh: 'true' } : undefined,
    })
    return data
  },

  async exportarPacote(versaoId: string): Promise<{ blob: Blob; filename: string | null }> {
    const res = await api.get<Blob>(`/sinapi/versoes/${versaoId}/exportar-pacote`, {
      responseType: 'blob',
    })
    const disposition = String(res.headers?.['content-disposition'] || '')
    const match = disposition.match(/filename="?([^";]+)"?/i)
    return {
      blob: res.data,
      filename: match ? match[1] : null,
    }
  },
}

// ─── GOINFRA — Insumos, Composições e Versões ────────────────────────────────

import type {
  GoinfraInsumo,
  GoinfraComposicao,
  GoinfraComposicaoDetalhe,
  GoinfraGrupos,
  VersaoGoinfra,
  StatsGoinfra,
  ReleasesGoinfraResponse,
  InspecaoLoteGoinfraResponse,
} from '../types/goinfra';

export interface BuscarGoinfraComposicoesParams {
  busca?: string;
  naoContem?: string;
  grupo?: string;
  desonerado?: boolean;
  page?: number;
  limit?: number;
}

export interface BuscarGoinfraInsumosParams {
  busca?: string;
  naoContem?: string;
  tipo?: 'TODOS' | 'MATERIAL' | 'MAO_DE_OBRA';
  grupo?: string;
  desonerado?: boolean;
  page?: number;
  limit?: number;
}

export const goinfraApi = {
  async buscarComposicoes(params: BuscarGoinfraComposicoesParams): Promise<RespostaPaginada<GoinfraComposicao>> {
    const { data } = await api.get<RespostaPaginada<GoinfraComposicao>>('/goinfra/composicoes', {
      params: {
        ...params,
        desonerado: params.desonerado !== undefined ? String(params.desonerado) : undefined,
      },
    });
    return data;
  },

  async detalheComposicao(codigo: string, desonerado?: boolean): Promise<GoinfraComposicaoDetalhe> {
    const { data } = await api.get<GoinfraComposicaoDetalhe>(`/goinfra/composicoes/${encodeURIComponent(codigo)}`, {
      params: {
        desonerado: desonerado !== undefined ? String(desonerado) : undefined,
      },
    });
    return data;
  },

  async buscarInsumos(params: BuscarGoinfraInsumosParams): Promise<RespostaPaginada<GoinfraInsumo>> {
    const { data } = await api.get<RespostaPaginada<GoinfraInsumo>>('/goinfra/insumos', {
      params: {
        busca: params.busca,
        naoContem: params.naoContem,
        tipo: params.tipo && params.tipo !== 'TODOS' ? params.tipo : undefined,
        grupo: params.grupo,
        desonerado: params.desonerado !== undefined ? String(params.desonerado) : undefined,
        page: params.page,
        limit: params.limit,
      },
    });
    return data;
  },

  async buscarGrupos(): Promise<GoinfraGrupos> {
    const { data } = await api.get<GoinfraGrupos>('/goinfra/grupos');
    return data;
  },

  async stats(): Promise<StatsGoinfra> {
    const { data } = await api.get<StatsGoinfra>('/goinfra/stats');
    return data;
  },

  async versaoAtiva(): Promise<VersaoGoinfra | null> {
    const { data } = await api.get<VersaoGoinfra | { ativa: null }>('/goinfra/versao/ativa');
    if (!data || !('id' in data) || !data.id) return null;
    return data;
  },

  async versoes(): Promise<VersaoGoinfra[]> {
    const { data } = await api.get<VersaoGoinfra[]>('/goinfra/versoes');
    return data;
  },

  async ativarVersao(id: string): Promise<{ message: string; versao: VersaoGoinfra }> {
    const { data } = await api.put<{ message: string; versao: VersaoGoinfra }>(`/goinfra/versoes/${id}/ativar`);
    return data;
  },

  async releasesDisponiveis(refresh = false): Promise<ReleasesGoinfraResponse> {
    const { data } = await api.get<ReleasesGoinfraResponse>('/goinfra/releases-disponiveis', {
      params: refresh ? { refresh: 'true' } : undefined,
    });
    return data;
  },

  async exportarPacote(versaoId: string): Promise<{ blob: Blob; filename: string | null }> {
    const res = await api.get<Blob>(`/goinfra/versoes/${versaoId}/exportar-pacote`, {
      responseType: 'blob',
    });
    const disposition = String(res.headers?.['content-disposition'] || '');
    const match = disposition.match(/filename="?([^";]+)"?/i);
    return {
      blob: res.data,
      filename: match ? match[1] : null,
    };
  },

  async inspecionarXls(arquivos: File[]): Promise<InspecaoLoteGoinfraResponse> {
    const form = new FormData();
    for (const f of arquivos) {
      form.append('arquivos', f);
    }
    const { data } = await api.post<InspecaoLoteGoinfraResponse>('/goinfra/inspecionar-xls', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
};

// ═══════════════════════════════════════════════════════════
// TIPOS — DASHBOARD
// ═══════════════════════════════════════════════════════════

export interface DashboardOrcamento {
  id:              string;
  nome:            string;
  numeroOrcamento: string | null;
  bdi:             number;
  areaM2:          number | null;
  estado:          string | null;
  desonerado:      boolean;
  mesReferenceSinapi?: number | null;
  anoReferenceSinapi?: number | null;
  mesReferenceGoinfra?: number | null;
  anoReferenceGoinfra?: number | null;
  usaSinapi?:      boolean;
  usaGoinfra?:     boolean;
  createdAt:       string;
  updatedAt:       string;
  cliente:         string | null;
}

export interface DashboardFinanceiro {
  valorSemBdi:  number;
  valorBdi:     number;
  valorComBdi:  number;
  custoPorM2:   number | null;
}

export interface DashboardMaterialVsMao {
  numero?:              string;
  nome:                 string;
  totalMaterial:        number;
  totalMaoDeObra:       number;
  totalEquipamento?:    number;
  totalNaoClassificado: number;
  total?:               number;
}

export interface DashboardNodoHierarquia {
  codigo:           string;
  descricao:        string;
  unidade:          string;
  coeficiente:      number;
  quantidadeReal:   number;
  precoUnitario:    number;
  custoTotal:       number;
  tipo:             'INSUMO' | 'COMPOSICAO';
  tipoClassificado: 'MATERIAL' | 'MAO_DE_OBRA';
  filhos:           DashboardNodoHierarquia[];
}

export interface DashboardItem {
  id:            string;
  codigo:        string | null;
  baseOrigem?:   BaseOrigem;
  descricao:     string;
  unidade:       string | null;
  quantidade:    number;
  precoUnitario: number;
  total:         number;
  hierarquia?:   DashboardNodoHierarquia[];
}

export interface DashboardCapitulo {
  id:        string;
  codigo:    string | null;
  descricao: string;
  itens:     DashboardItem[];
}

export interface CurvaAbcItem {
  codigo:              string;
  baseOrigem?:         BaseOrigem;
  descricao:           string;
  unidade:             string;
  quantidadeTotal?:    number;
  precoUnitario:       number;
  valorTotal:          number;
  percentual:          number;
  percentualAcumulado: number;
  classe:              'A' | 'B' | 'C';
}

export interface CurvaAbcResumoClasse {
  percentualCusto: number;
  quantidade:      number;
}

export interface CurvaMateriais {
  itens:  CurvaAbcItem[];
  resumo: {
    totalValor: number;
    classeA:    CurvaAbcResumoClasse;
    classeB:    CurvaAbcResumoClasse;
    classeC:    CurvaAbcResumoClasse;
  };
}

export interface DashboardStats {
  orcamento:           DashboardOrcamento;
  financeiro:          DashboardFinanceiro;
  materialVsMaoDeObra: DashboardMaterialVsMao[];
  curvaMateriais:      CurvaMateriais;
  composicoesAbertas:  DashboardCapitulo[];
}

// DashboardInsumo removido — frontend usa ComposicaoInsumo de types/sinapi.ts

// ═══════════════════════════════════════════════════════════
// API — DASHBOARD
// ═══════════════════════════════════════════════════════════

export const dashboardApi = {
  stats: (orcamentoId: string): Promise<DashboardStats> =>
    api.get<DashboardStats>(`/dashboard/${orcamentoId}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — BASE PRÓPRIA
// ═══════════════════════════════════════════════════════════

export const basePropiaApi = {
  listar: (params?: { busca?: string; page?: number; limit?: number }) =>
    api.get('/base-propria', { params }).then(r => r.data),

  buscarPorId: (id: string) =>
    api.get(`/base-propria/${id}`).then(r => r.data),

  criar: (data: {
    codigo?: string;
    descricao: string;
    unidade: string;
    precoUnitario?: number;
    observacoes?: string;
    insumos?: Array<{
      codigo?: string;
      descricao: string;
      unidade: string;
      coeficiente?: number;
      precoUnitario?: number;
      tipo?: string;
    }>;
  }) => api.post('/base-propria', data).then(r => r.data),

  atualizar: (id: string, data: {
    codigo?: string;
    descricao?: string;
    unidade?: string;
    precoUnitario?: number;
    observacoes?: string;
  }) => api.put(`/base-propria/${id}`, data).then(r => r.data),

  excluir: (id: string) =>
    api.delete(`/base-propria/${id}`).then(r => r.data),

  adicionarInsumo: (composicaoId: string, data: {
    codigo?: string;
    descricao: string;
    unidade: string;
    coeficiente?: number;
    precoUnitario?: number;
    tipo?: string;
  }) => api.post(`/base-propria/${composicaoId}/insumos`, data).then(r => r.data),

  editarInsumo: (composicaoId: string, insumoId: string, data: {
    codigo?: string;
    descricao?: string;
    unidade?: string;
    coeficiente?: number;
    precoUnitario?: number;
    tipo?: string;
  }) => api.put(`/base-propria/${composicaoId}/insumos/${insumoId}`, data).then(r => r.data),

  removerInsumo: (composicaoId: string, insumoId: string) =>
    api.delete(`/base-propria/${composicaoId}/insumos/${insumoId}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — BACKUP LOCAL (SQLite / Modo Desktop)
// ═══════════════════════════════════════════════════════════

export interface BackupInfo {
  arquivo: string;
  tamanhoBytes: number;
  ultimaModificacao: string;
  contagens: {
    clientes: number;
    orcamentos: number;
    basePropria: number;
    sinapiComposicoes: number;
    sinapiInsumos: number;
    composicoesGoinfra?: number;
    insumosGoinfra?: number;
    cubValores: number;
    indicesEconomicos?: number;
  };
}

export interface ExecutarBackupAutoResultado {
  ok: boolean;
  executado: boolean;
  motivo?: string;
  arquivo?: string;
  caminho?: string;
  tamanhoBytes?: number;
  removidos?: string[];
  totalMantidos: number;
}

export interface AtualizacaoInfo {
  ok: boolean;
  offline: boolean;
  versaoAtual: string;
  versaoMaisRecente: string | null;
  temAtualizacao: boolean;
  tagName: string | null;
  nomeRelease: string | null;
  notas: string | null;
  publicadaEm: string | null;
  releaseUrl: string;
  instalador: {
    nome: string;
    tamanhoBytes: number;
    downloadUrl: string;
  } | null;
}

export const configApi = {
  verificarAtualizacao: (forcar = false, versaoAtual?: string): Promise<AtualizacaoInfo> =>
    api
      .get<AtualizacaoInfo>('/config/atualizacao', {
        params: {
          ...(forcar ? { forcar: '1' } : {}),
          ...(versaoAtual ? { versaoAtual } : {}),
        },
        timeout: 8000,
      })
      .then(r => r.data),
};

export const backupApi = {
  info: (): Promise<BackupInfo> =>
    api.get<BackupInfo>('/backup/info').then(r => r.data),

  exportar: (): Promise<Blob> =>
    api.get<Blob>('/backup/exportar', { responseType: 'blob' }).then(r => r.data),

  executarAutomatico: (payload?: {
    destinoDir?: string;
    retencao?: number;
    forcar?: boolean;
  }): Promise<ExecutarBackupAutoResultado> =>
    api.post<ExecutarBackupAutoResultado>('/backup/executar-automatico', payload ?? {}).then(r => r.data),

  restaurarAutomatico: (nomeArquivo: string): Promise<{ ok: boolean; mensagem: string; contagens: BackupInfo['contagens'] }> =>
    api.post('/backup/restaurar-automatico', { nomeArquivo }).then(r => r.data),

  restaurar: (arquivo: File): Promise<{ ok: boolean; mensagem: string; contagens: BackupInfo['contagens'] }> => {
    const form = new FormData();
    form.append('arquivo', arquivo);
    return api.post('/backup/restaurar', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data);
  },
};

// ═══════════════════════════════════════════════════════════
// API — BOLETIM DE MEDIÇÃO DE OBRA (Etapa 8 — v1.2.0)
// ═══════════════════════════════════════════════════════════

export type StatusMedicao = 'ABERTA' | 'FECHADA';

export interface MedicaoResumoItem {
  id: string;
  orcamentoId: string;
  numero: number;
  descricao: string;
  dataInicio: string;
  dataFim: string;
  status: StatusMedicao;
  observacoes: string | null;
  valorTotalMedido: number;
  qtdItensMedidos: number;
  percentualMedido: number;
  createdAt: string;
  updatedAt: string;
}

export interface MedicoesOrcamentoResponse {
  orcamento: {
    id: string;
    nome: string;
    numeroOrcamento: string | null;
    status: StatusOrcamento;
    estado: string | null;
    desonerado: boolean;
    bdiPercentual: number;
    cliente: { id: string; nome: string } | null;
  };
  medicoes: MedicaoResumoItem[];
  resumo: {
    valorTotalOrcado: number;
    valorTotalOrcadoSemBdi: number;
    bdiPercentual: number;
    totalMedidoFechado: number;
    percentualFechado: number;
    totalMedidoGeral: number;
    percentualGeral: number;
    saldoValor: number;
    saldoPercentual: number;
    temMedicaoAberta: boolean;
    medicaoAbertaId: string | null;
    proximoNumero: number;
  };
}

export interface MedicaoItemDetalhe {
  orcamentoItemId: string;
  codigo: string;
  baseOrigem?: BaseOrigem;
  descricao: string;
  unidade: string;
  ordem: number;
  quantidadeOrcada: number;
  precoUnitarioSemBdi: number;
  precoUnitarioComBdi: number;
  valorOrcadoSemBdi: number;
  valorOrcadoComBdi: number;
  acumuladoAnteriorQtd: number;
  acumuladoAnteriorPct: number;
  acumuladoAnteriorValor: number;
  quantidadeMedida: number;
  percentualMedido: number;
  valorMedidoSemBdi: number;
  valorMedido: number;
  acumuladoTotalQtd: number;
  acumuladoTotalPct: number;
  acumuladoTotalValor: number;
  saldoQtd: number;
  saldoValor: number;
  saldoPct: number;
  excedeOrcado: boolean;
}

export interface MedicaoCapituloDetalhe {
  id: string;
  codigo: string;
  descricao: string;
  ordem: number;
  valorOrcadoSemBdi: number;
  valorOrcadoComBdi: number;
  acumuladoAnteriorValor: number;
  acumuladoAnteriorPct: number;
  medidoAtualSemBdi: number;
  medidoAtualValor: number;
  medidoAtualPct: number;
  acumuladoTotalValor: number;
  acumuladoTotalPct: number;
  saldoValor: number;
  saldoPct: number;
  itens: MedicaoItemDetalhe[];
}

export interface MedicaoResumoDetalhe {
  valorTotalOrcadoSemBdi: number;
  valorTotalOrcado: number;
  bdiPercentual: number;
  acumuladoAnteriorValor: number;
  acumuladoAnteriorPct: number;
  medidoAtualSemBdi: number;
  medidoAtualBdiValor: number;
  medidoAtualValor: number;
  medidoAtualPct: number;
  acumuladoTotalValor: number;
  acumuladoTotalPct: number;
  saldoValor: number;
  saldoPct: number;
  totalItensMedidos: number;
}

export interface MedicaoDetalheResponse {
  medicao: {
    id: string;
    orcamentoId: string;
    empresaId: string;
    numero: number;
    descricao: string;
    dataInicio: string;
    dataFim: string;
    status: StatusMedicao;
    observacoes: string | null;
    valorTotalMedido: number;
    createdAt: string;
    updatedAt: string;
  };
  orcamento: {
    id: string;
    nome: string;
    numeroOrcamento: string | null;
    estado: string | null;
    desonerado: boolean;
    bdiPercentual: number;
    areaM2: string | null;
    status: StatusOrcamento;
    mesReferenceSinapi: number | null;
    anoReferenceSinapi: number | null;
    mesReferenceGoinfra?: number | null;
    anoReferenceGoinfra?: number | null;
    cliente: {
      id: string;
      nome: string;
      cnpjCpf?: string | null;
      endereco?: string | null;
      email?: string | null;
      telefone?: string | null;
      celular?: string | null;
    } | null;
  };
  resumo: MedicaoResumoDetalhe;
  capitulos: MedicaoCapituloDetalhe[];
  ehUltima: boolean;
  temCronograma: boolean;
  possuiAditivo: boolean;
}

export interface SalvarMedicaoItensPayload {
  itens: Array<{
    orcamentoItemId: string;
    quantidadeMedida?: number;
    percentualMedido?: number;
  }>;
  permitirAditivo?: boolean;
  observacoes?: string | null;
}

export interface FecharMedicaoResponse {
  ok: boolean;
  medicao: MedicaoDetalheResponse['medicao'];
  cronogramaSincronizado: {
    tarefasAtualizadas: number;
    capitulosAtualizados: number;
  };
}

export const medicoesApi = {
  listarPorOrcamento: (orcamentoId: string): Promise<MedicoesOrcamentoResponse> =>
    api.get<MedicoesOrcamentoResponse>(`/medicoes/orcamento/${orcamentoId}`).then(r => r.data),

  criar: (payload: {
    orcamentoId: string;
    descricao?: string;
    dataInicio: string;
    dataFim: string;
    observacoes?: string | null;
  }): Promise<MedicaoDetalheResponse['medicao']> =>
    api.post<MedicaoDetalheResponse['medicao']>('/medicoes', payload).then(r => r.data),

  buscarPorId: (id: string): Promise<MedicaoDetalheResponse> =>
    api.get<MedicaoDetalheResponse>(`/medicoes/${id}`).then(r => r.data),

  atualizar: (id: string, payload: {
    descricao?: string;
    dataInicio?: string;
    dataFim?: string;
    observacoes?: string | null;
  }): Promise<MedicaoDetalheResponse['medicao']> =>
    api.put<MedicaoDetalheResponse['medicao']>(`/medicoes/${id}`, payload).then(r => r.data),

  salvarItens: (id: string, payload: SalvarMedicaoItensPayload): Promise<MedicaoDetalheResponse> =>
    api.put<MedicaoDetalheResponse>(`/medicoes/${id}/itens`, payload).then(r => r.data),

  fechar: (id: string, payload?: {
    sincronizarCronograma?: boolean;
    observacoes?: string | null;
  }): Promise<FecharMedicaoResponse> =>
    api.post<FecharMedicaoResponse>(`/medicoes/${id}/fechar`, payload ?? {}).then(r => r.data),

  excluir: (id: string): Promise<{ ok: boolean }> =>
    api.delete<{ ok: boolean }>(`/medicoes/${id}`).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — HISTÓRICO CUB & MATERIAIS (Etapa 10 — v1.2.0)
// ═══════════════════════════════════════════════════════════

import type {
  FiltrosCubHistoricoResponse,
  SerieCubHistoricoResponse,
  MaterialVsMaoObraResponse,
  RankingEstadualCubResponse,
  InsumosSerieResponse,
  InsumoRankingEstadualResponse,
  ReajusteCubPayload,
  ReajusteCubResponse,
  GranularidadeCub,
  FiltroDesoneradoCub,
  ModalidadeMaoObraCub,
} from '../types/cubHistorico';

export type {
  FiltrosCubHistoricoResponse,
  SerieCubHistoricoResponse,
  MaterialVsMaoObraResponse,
  RankingEstadualCubResponse,
  InsumosSerieResponse,
  InsumoRankingEstadualResponse,
  ReajusteCubPayload,
  ReajusteCubResponse,
};

export const cubHistoricoApi = {
  getFiltros: (): Promise<FiltrosCubHistoricoResponse> =>
    api.get<FiltrosCubHistoricoResponse>('/cub-historico/filtros').then(r => r.data),

  getSerie: (params: {
    estados: string[];
    projetos: string[];
    desonerado: FiltroDesoneradoCub;
    anoInicio: number;
    anoFim: number;
    granularidade: GranularidadeCub;
  }): Promise<SerieCubHistoricoResponse> =>
    api.get<SerieCubHistoricoResponse>('/cub-historico/serie', {
      params: {
        estados: params.estados.join(','),
        projetos: params.projetos.join(','),
        desonerado: params.desonerado,
        anoInicio: params.anoInicio,
        anoFim: params.anoFim,
        granularidade: params.granularidade,
      },
    }).then(r => r.data),

  getMaterialVsMaoObra: (params: {
    estado: string;
    projeto: string;
    desonerado: boolean;
    anoInicio: number;
    anoFim: number;
  }): Promise<MaterialVsMaoObraResponse> =>
    api.get<MaterialVsMaoObraResponse>('/cub-historico/material-vs-mao-obra', {
      params: {
        ...params,
        desonerado: String(params.desonerado),
      },
    }).then(r => r.data),

  getRanking: (params: {
    mes?: number | null;
    ano?: number | null;
    projeto: string;
    desonerado: boolean;
  }): Promise<RankingEstadualCubResponse> =>
    api.get<RankingEstadualCubResponse>('/cub-historico/ranking', {
      params: {
        ...(params.mes && params.ano ? { mes: params.mes, ano: params.ano } : {}),
        projeto: params.projeto,
        desonerado: String(params.desonerado),
      },
    }).then(r => r.data),

  getInsumosSerie: (params: {
    insumos: number[];
    estados: string[];
    modalidade: ModalidadeMaoObraCub;
    anoInicio: number;
    anoFim: number;
  }): Promise<InsumosSerieResponse> =>
    api.get<InsumosSerieResponse>('/cub-historico/insumos/serie', {
      params: {
        insumos: params.insumos.join(','),
        estados: params.estados.join(','),
        modalidade: params.modalidade,
        anoInicio: params.anoInicio,
        anoFim: params.anoFim,
      },
    }).then(r => r.data),

  getInsumosRankingEstadual: (params: {
    insumoCodigo: number;
    mes?: number | null;
    ano?: number | null;
    modalidade: ModalidadeMaoObraCub;
  }): Promise<InsumoRankingEstadualResponse> =>
    api.get<InsumoRankingEstadualResponse>('/cub-historico/insumos/ranking-estadual', {
      params: {
        insumoCodigo: params.insumoCodigo,
        ...(params.mes && params.ano ? { mes: params.mes, ano: params.ano } : {}),
        modalidade: params.modalidade,
      },
    }).then(r => r.data),

  calcularReajuste: (payload: ReajusteCubPayload): Promise<ReajusteCubResponse> =>
    api.post<ReajusteCubResponse>('/cub-historico/reajuste', payload).then(r => r.data),
};

// ═══════════════════════════════════════════════════════════
// API — ÍNDICES ECONÔMICOS (Etapa 20 — v1.5.0)
// ═══════════════════════════════════════════════════════════

import type {
  SiglaIndice,
  PeriodoAtalhoIndice,
  StatusIndicesResponse,
  SincronizarIndicesResponse,
  ResumoIndicesResponse,
  SerieIndicesResponse,
  MatrizIndiceResponse,
  ReajusteIndicesPayload,
  ReajusteIndicesResponse,
} from '../types/indicesEconomicos';

export type {
  SiglaIndice,
  PeriodoAtalhoIndice,
  StatusIndicesResponse,
  SincronizarIndicesResponse,
  ResumoIndicesResponse,
  SerieIndicesResponse,
  MatrizIndiceResponse,
  ReajusteIndicesPayload,
  ReajusteIndicesResponse,
};

export const indicesApi = {
  getStatus: (): Promise<StatusIndicesResponse> =>
    api.get<StatusIndicesResponse>('/indices/status').then(r => r.data),

  sincronizar: async (payload?: {
    siglas?: SiglaIndice[];
    anoInicio?: number;
  }): Promise<SincronizarIndicesResponse> => {
    try {
      const { data } = await api.post<SincronizarIndicesResponse>('/indices/sincronizar', payload ?? {});
      return data;
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const respData = err.response?.data as { mensagem?: string; error?: string } | undefined;
        if (respData?.mensagem) {
          throw new Error(String(respData.mensagem));
        }
        if (respData?.error) {
          throw new Error(String(respData.error));
        }
      }
      throw err;
    }
  },

  getResumo: (): Promise<ResumoIndicesResponse> =>
    api.get<ResumoIndicesResponse>('/indices/resumo').then(r => r.data),

  getSerie: (params: {
    siglas?: SiglaIndice[];
    anoInicio?: number;
    anoFim?: number;
    periodo?: PeriodoAtalhoIndice;
    incluirCub?: boolean;
    cubEstado?: string;
    cubProjeto?: string;
    cubDesonerado?: boolean;
  }): Promise<SerieIndicesResponse> =>
    api.get<SerieIndicesResponse>('/indices/serie', {
      params: {
        ...(params.siglas?.length ? { siglas: params.siglas.join(',') } : {}),
        ...(params.anoInicio !== undefined ? { anoInicio: params.anoInicio } : {}),
        ...(params.anoFim !== undefined ? { anoFim: params.anoFim } : {}),
        ...(params.periodo ? { periodo: params.periodo } : {}),
        ...(params.incluirCub !== undefined ? { incluirCub: String(params.incluirCub) } : {}),
        ...(params.cubEstado ? { cubEstado: params.cubEstado } : {}),
        ...(params.cubProjeto ? { cubProjeto: params.cubProjeto } : {}),
        ...(params.cubDesonerado !== undefined ? { cubDesonerado: String(params.cubDesonerado) } : {}),
      },
    }).then(r => r.data),

  getMatriz: (params: {
    sigla: SiglaIndice;
    anoInicio?: number;
    anoFim?: number;
  }): Promise<MatrizIndiceResponse> =>
    api.get<MatrizIndiceResponse>('/indices/matriz', {
      params: {
        sigla: params.sigla,
        ...(params.anoInicio !== undefined ? { anoInicio: params.anoInicio } : {}),
        ...(params.anoFim !== undefined ? { anoFim: params.anoFim } : {}),
      },
    }).then(r => r.data),

  calcularReajuste: (payload: ReajusteIndicesPayload): Promise<ReajusteIndicesResponse> =>
    api.post<ReajusteIndicesResponse>('/indices/reajuste', payload).then(r => r.data),
};
