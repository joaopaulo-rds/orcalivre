// src/hooks/useOrcamento.ts
// ============================================================
// Hooks React Query para orçamentos, itens e insumos.
// Cada mutação invalida as queries certas para manter a UI
// sempre sincronizada sem recarregamentos manuais.
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { orcamentosApi, insumosApi } from '../lib/api';
import type { OrcamentoItem, OrcamentoItemNode, OrcamentoDetalhe, Insumo } from '../lib/api';

// ─── Query keys (centralizadas para evitar typo) ───────────
export const KEYS = {
  orcamentos:      ['orcamentos']                        as const,
  orcamento:       (id: string) => ['orcamentos', id]    as const,
  arvore:          (id: string) => ['orcamentos', id, 'arvore']  as const,
  resumo:          (id: string) => ['orcamentos', id, 'resumo']  as const,
  insumos:         (busca: string) => ['insumos', busca] as const,
};

// ═══════════════════════════════════════════════════════════
// LEITURA
// ═══════════════════════════════════════════════════════════

/** Lista todos os orçamentos (para a tela de listagem) */
export function useOrcamentos(params?: { status?: string; clienteId?: string }) {
  return useQuery({
    queryKey: KEYS.orcamentos,
    queryFn:  () => orcamentosApi.listar(params),
    staleTime: 30_000,
  });
}

/**
 * Orçamento completo com árvore hierárquica.
 * Este é o hook principal da tela de edição.
 */
export function useOrcamento(id: string) {
  return useQuery({
    queryKey: KEYS.orcamento(id),
    queryFn:  () => orcamentosApi.buscarPorId(id),
    enabled:  !!id,
    staleTime: 10_000,
  });
}

/** Árvore leve — sem metadados do cabeçalho (polling amigável) */
export function useOrcamentoArvore(id: string) {
  return useQuery({
    queryKey: KEYS.arvore(id),
    queryFn:  () => orcamentosApi.buscarArvore(id),
    enabled:  !!id,
    staleTime: 5_000,
  });
}

/** Resumo financeiro por capítulo (usado no Dashboard) */
export function useOrcamentoResumo(id: string) {
  return useQuery({
    queryKey: KEYS.resumo(id),
    queryFn:  () => orcamentosApi.buscarResumo(id),
    enabled:  !!id,
  });
}

/**
 * Busca na base de insumos SINAPI/TCPO.
 * Debounce externo recomendado (já aplicado no componente).
 */
export function useInsumos(busca: string, uf?: string, desonerado?: boolean) {
  return useQuery({
    queryKey: KEYS.insumos(busca + (uf ?? '') + (desonerado ? 'des' : 'sem')),
    queryFn:  () => insumosApi.buscar({ busca, uf, desonerado, limit: 40 }),
    enabled:  busca.length >= 2,   // só busca com 2+ caracteres
    staleTime: 60_000,             // insumos mudam raramente
    placeholderData: (prev) => prev, // mantém resultado anterior durante nova busca
  });
}

// ═══════════════════════════════════════════════════════════
// CABEÇALHO DO ORÇAMENTO
// ═══════════════════════════════════════════════════════════

/** Atualiza campos do cabeçalho (nome, BDI, status, etc.) */
export function useAtualizarOrcamento(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof orcamentosApi.atualizar>[1]) =>
      orcamentosApi.atualizar(orcamentoId, data),
    onSuccess: (updated) => {
      // Atualiza o cache do cabeçalho sem refetch completo
      qc.setQueryData(KEYS.orcamento(orcamentoId), (old: any) =>
        old ? { ...old, ...updated } : old
      );
      // Resumo precisa recalcular (BDI pode ter mudado) e lista reflete status/BDI/nome
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.orcamentos });
    },
  });
}

export function useRenumerar(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => orcamentosApi.renumerar(orcamentoId),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) }),
  });
}

// ═══════════════════════════════════════════════════════════
// ITENS — OTIMISTIC UPDATES
// ═══════════════════════════════════════════════════════════

/**
 * Edita quantidade ou preço de um item.
 * Aplica optimistic update: a UI muda imediatamente,
 * e reverte apenas se o servidor retornar erro.
 */
export function useEditarItem(orcamentoId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: Partial<OrcamentoItem> }) =>
      orcamentosApi.editarItem(orcamentoId, itemId, {
        descricao: data.descricao ?? undefined,
        unidade: data.unidade ?? undefined,
        quantidade: data.quantidade ?? undefined,
        precoUnitario: data.precoUnitario ?? undefined,
        codigo: data.codigo ?? undefined,
        baseOrigem: data.baseOrigem ?? undefined,
        insumoId: data.insumoId ?? undefined,
      }),

    // ── Optimistic update ──────────────────────────────────
    onMutate: async ({ itemId, data }) => {
      await qc.cancelQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      const snapshot = qc.getQueryData(KEYS.orcamento(orcamentoId));

      qc.setQueryData(KEYS.orcamento(orcamentoId), (old: any) => {
        if (!old) return old;
        const patchItem = (nodes: any[]): any[] =>
          nodes.map(node => {
            if (node.id === itemId) {
              const q = data.quantidade    ?? node.quantidade    ?? 0;
              const p = data.precoUnitario ?? node.precoUnitario ?? 0;
              return { ...node, ...data, total: q * p };
            }
            if (node.filhos) return { ...node, filhos: patchItem(node.filhos) };
            return node;
          });

        return { ...old, arvore: patchItem(old.arvore ?? []) };
      });

      return { snapshot }; // contexto para rollback
    },

    onError: (_err, _vars, ctx: any) => {
      if (ctx?.snapshot) qc.setQueryData(KEYS.orcamento(orcamentoId), ctx.snapshot);
    },

    // Confirma com dados reais do servidor
    onSettled: () => {
      qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
    },
  });
}

/** Adiciona um item (capítulo, grupo ou linha) */
export function useAdicionarItem(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof orcamentosApi.adicionarItem>[1]) =>
      orcamentosApi.adicionarItem(orcamentoId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
    },
  });
}

/** Remove um item (e todos os seus filhos no backend) */
export function useExcluirItem(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => orcamentosApi.excluirItem(orcamentoId, itemId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
    },
  });
}

/** Vincula um insumo SINAPI a um item → preenche preço automaticamente */
export function useVincularInsumo(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, insumo, desonerado = true }: {
      itemId: string;
      insumo: Insumo;
      desonerado?: boolean;
    }) => orcamentosApi.vincularInsumo(orcamentoId, itemId, {
      insumoId: insumo.id,
      desonerado,
    }),
    onSuccess: (updatedItem, variables) => {
      qc.setQueryData<OrcamentoDetalhe>(KEYS.orcamento(orcamentoId), (old) => {
        if (!old) return old;

        // Caso 1: insumo vinculado a item nível 3 existente → patch imutável
        if (updatedItem.id === variables.itemId) {
          const patchNode = (nodes: OrcamentoItemNode[]): OrcamentoItemNode[] =>
            nodes.map(node => {
              if (node.id === updatedItem.id) {
                // Preserva filhos existentes, atualiza demais campos com dados do servidor
                return { ...node, ...updatedItem, filhos: node.filhos ?? [] };
              }
              if (node.filhos?.length) {
                return { ...node, filhos: patchNode(node.filhos) };
              }
              return node;
            });
          return { ...old, arvore: patchNode(old.arvore) };
        }

        // Caso 2: novo item criado (pai era nível 1 ou 2) → inserir no pai
        // Se o pai ainda não estiver na árvore (grupo recém-criado), o
        // insertNode não encontrará o nó — o invalidateQueries abaixo
        // fará o refetch completo para mostrar grupo + item.
        const novoNo: OrcamentoItemNode = { ...updatedItem, filhos: [] };
        const insertNode = (nodes: OrcamentoItemNode[]): OrcamentoItemNode[] =>
          nodes.map(node => {
            if (node.id === updatedItem.parentId) {
              return { ...node, filhos: [...(node.filhos ?? []), novoNo] };
            }
            if (node.filhos?.length) {
              return { ...node, filhos: insertNode(node.filhos) };
            }
            return node;
          });
        return { ...old, arvore: insertNode(old.arvore) };
      });

      // Invalida em background para confirmar consistência com o servidor
      qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
      qc.refetchQueries({ queryKey: KEYS.orcamento(orcamentoId) });
    },
  });
}

/** Reordena itens após drag & drop */
export function useReordenarItens(orcamentoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itens: Array<{ id: string; ordem: number }>) =>
      orcamentosApi.reordenarItens(orcamentoId, itens),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEYS.orcamento(orcamentoId) });
      qc.invalidateQueries({ queryKey: KEYS.resumo(orcamentoId) });
    },
  });
}
