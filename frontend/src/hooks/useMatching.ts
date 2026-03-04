// src/hooks/useMatching.ts
// ============================================================
// Hooks React Query para o motor de matching automático SINAPI.
//
// Fluxo típico:
//   1. useParearItens()         → pareia lote vindo do CalculadoraWizard
//   2. useBuscaLivre()          → sugestões para re-pareamento manual
//   3. usePareiarManual()       → confirma escolha manual do usuário
//   4. useSalvarMatchingOrcamento() → persiste no banco e atualiza o orçamento
//   5. useMatchingStats()       → exibe painel de qualidade do matching
// ============================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { matchingApi } from '../lib/api';
import type { EstimativaItem, MatchResultado } from '../lib/api';

// ─── Query keys ────────────────────────────────────────────
export const MATCHING_KEYS = {
  buscaLivre: (query: string, limit?: number) =>
    ['matching', 'busca-livre', query, limit ?? 10] as const,
  stats: (orcamentoId: string) =>
    ['matching', 'stats', orcamentoId] as const,
};

// ═══════════════════════════════════════════════════════════
// useParearItens
// ═══════════════════════════════════════════════════════════

/**
 * Pareia automaticamente um lote de itens com a base SINAPI.
 *
 * @example
 * const { mutate, data, isPending } = useParearItens();
 * mutate({ itens: wizardItens });
 * // data.data.resultados → array de MatchResultado
 * // data.data.stats      → taxaPareamento, valorTotalEstimado…
 */
export function useParearItens() {
  return useMutation({
    mutationFn: ({
      itens,
      options,
    }: {
      itens: EstimativaItem[];
      options?: { topN?: number; minScore?: number };
    }) => matchingApi.parear(itens, options),
  });
}

// ═══════════════════════════════════════════════════════════
// useBuscaLivre
// ═══════════════════════════════════════════════════════════

/**
 * Busca textual na base SINAPI para re-pareamento manual.
 * Só dispara quando `query` tiver 2+ caracteres.
 * Aplique debounce externo para evitar requisições excessivas.
 *
 * @example
 * const { data, isFetching } = useBuscaLivre(debouncedQuery, 8);
 * // data.data → BuscaLivreResultado[]
 */
export function useBuscaLivre(query: string, limit = 10) {
  return useQuery({
    queryKey: MATCHING_KEYS.buscaLivre(query, limit),
    queryFn:  () => matchingApi.buscaLivre(query, limit),
    enabled:  query.trim().length >= 2,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

// ═══════════════════════════════════════════════════════════
// usePareiarManual
// ═══════════════════════════════════════════════════════════

/**
 * Confirma um pareamento manual: o usuário escolhe um insumo
 * específico para substituir o sugerido automaticamente.
 * O resultado substitui o MatchResultado original no estado local
 * do componente antes de chamar useSalvarMatchingOrcamento.
 *
 * @example
 * const { mutate } = usePareiarManual();
 * mutate({ item, insumoId: insumoEscolhido.id });
 */
export function usePareiarManual() {
  return useMutation({
    mutationFn: ({ item, insumoId }: { item: EstimativaItem; insumoId: string }) =>
      matchingApi.pareiarManual(item, insumoId),
  });
}

// ═══════════════════════════════════════════════════════════
// useSalvarMatchingOrcamento
// ═══════════════════════════════════════════════════════════

/**
 * Persiste os resultados revisados no banco e invalida o cache
 * do orçamento para que a tabela de itens recarregue.
 *
 * @param orcamentoId  UUID do orçamento de destino
 *
 * @example
 * const { mutate, isPending } = useSalvarMatchingOrcamento(orcamentoId);
 * mutate({ resultados, substituirExistentes: true });
 */
export function useSalvarMatchingOrcamento(orcamentoId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({
      resultados,
      substituirExistentes,
    }: {
      resultados: MatchResultado[];
      substituirExistentes?: boolean;
    }) => matchingApi.salvarOrcamento(orcamentoId, resultados, substituirExistentes),

    onSuccess: () => {
      // Recarrega itens + resumo financeiro
      qc.invalidateQueries({ queryKey: ['orcamentos', orcamentoId] });
      qc.invalidateQueries({ queryKey: ['orcamentos', orcamentoId, 'resumo'] });
      // Invalida stats de matching (reflete novos dados)
      qc.invalidateQueries({ queryKey: MATCHING_KEYS.stats(orcamentoId) });
    },
  });
}

// ═══════════════════════════════════════════════════════════
// useMatchingStats
// ═══════════════════════════════════════════════════════════

/**
 * Estatísticas de pareamento de um orçamento já salvo no banco.
 * Usado no painel de qualidade: taxa de pareamento, scores, valor total.
 *
 * @example
 * const { data } = useMatchingStats(orcamentoId);
 * // data.data?.taxaPareamento → ex: 87.5
 */
export function useMatchingStats(orcamentoId: string) {
  return useQuery({
    queryKey: MATCHING_KEYS.stats(orcamentoId),
    queryFn:  () => matchingApi.stats(orcamentoId),
    enabled:  !!orcamentoId,
    staleTime: 30_000,
  });
}
