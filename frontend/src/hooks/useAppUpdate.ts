// src/hooks/useAppUpdate.ts — Verificação silenciosa de nova versão (cache 24h)
import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { configApi, type AtualizacaoInfo } from '../lib/api';

const UPDATE_CACHE_KEY = 'orcalivre_update_check_v1';
const UPDATE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RELEASES_FALLBACK_URL = 'https://github.com/joaopaulo-rds/orcalivre/releases';

interface CacheEntry {
  versaoAtual: string;
  salvoEm: number;
  dados: AtualizacaoInfo;
}

function criarFallbackSilencioso(versaoAtual: string): AtualizacaoInfo {
  return {
    ok: false,
    offline: true,
    versaoAtual,
    versaoMaisRecente: null,
    temAtualizacao: false,
    tagName: null,
    nomeRelease: null,
    notas: null,
    publicadaEm: null,
    releaseUrl: RELEASES_FALLBACK_URL,
    instalador: null,
  };
}

function lerCacheLocal(versaoAtual: string): AtualizacaoInfo | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed || parsed.versaoAtual !== versaoAtual || !parsed.dados) return null;
    if (Date.now() - parsed.salvoEm > UPDATE_CACHE_TTL_MS) return null;
    return parsed.dados;
  } catch {
    return null;
  }
}

function salvarCacheLocal(versaoAtual: string, dados: AtualizacaoInfo): void {
  try {
    const entry: CacheEntry = { versaoAtual, salvoEm: Date.now(), dados };
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignora falha de storage
  }
}

export function useAppUpdate() {
  const queryClient = useQueryClient();
  const [verificandoManual, setVerificandoManual] = useState(false);
  const versaoAtual = __APP_VERSION__;

  const { data: atualizacao = null, isFetching } = useQuery<AtualizacaoInfo>({
    queryKey: ['app-update', versaoAtual],
    queryFn: async () => {
      const emCache = lerCacheLocal(versaoAtual);
      if (emCache) return emCache;

      try {
        const res = await configApi.verificarAtualizacao(false, versaoAtual);
        if (res.ok) {
          salvarCacheLocal(versaoAtual, res);
        }
        return res;
      } catch {
        return criarFallbackSilencioso(versaoAtual);
      }
    },
    staleTime: UPDATE_CACHE_TTL_MS,
    gcTime: UPDATE_CACHE_TTL_MS,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const verificarAgora = useCallback(async (): Promise<AtualizacaoInfo> => {
    setVerificandoManual(true);
    try {
      const res = await configApi.verificarAtualizacao(true, versaoAtual);
      if (res.ok) {
        salvarCacheLocal(versaoAtual, res);
      }
      queryClient.setQueryData(['app-update', versaoAtual], res);
      return res;
    } catch {
      const fallback = criarFallbackSilencioso(versaoAtual);
      queryClient.setQueryData(['app-update', versaoAtual], fallback);
      return fallback;
    } finally {
      setVerificandoManual(false);
    }
  }, [queryClient, versaoAtual]);

  return {
    atualizacao,
    verificando: isFetching || verificandoManual,
    verificarAgora,
  };
}
