// hooks/useRelatorioCache.ts
// Cache de relatórios no localStorage com invalidação automática por updatedAt.

interface CacheEntry<T> {
  geradoEm: string;            // ISO — quando este cache foi salvo
  orcamentoUpdatedAt: string;  // ISO — updatedAt do orçamento no momento do save
  dados: T;
}

/**
 * Hook de cache para relatórios.
 *
 * Chave localStorage: `rpt-cache-${tipo}-${orcamentoId}`
 * Cache é considerado válido somente se `orcamentoUpdatedAt` bater com o atual.
 * Todos os erros de localStorage são capturados silenciosamente.
 */
export function useRelatorioCache<T>(
  tipo: string,
  orcamentoId: string,
  orcamentoUpdatedAt: string,
) {
  const key = `rpt-cache-${tipo}-${orcamentoId}`;

  function getCache(): { dados: T; geradoEm: string } | null {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const entry = JSON.parse(raw) as CacheEntry<T>;
      if (entry.orcamentoUpdatedAt !== orcamentoUpdatedAt) return null;
      return { dados: entry.dados, geradoEm: entry.geradoEm };
    } catch {
      return null;
    }
  }

  function setCache(dados: T): void {
    try {
      const entry: CacheEntry<T> = {
        geradoEm: new Date().toISOString(),
        orcamentoUpdatedAt,
        dados,
      };
      localStorage.setItem(key, JSON.stringify(entry));
    } catch {
      // localStorage pode falhar em modo privado ou quando limite de espaço é atingido
    }
  }

  function clearCache(): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }

  return { getCache, setCache, clearCache };
}
