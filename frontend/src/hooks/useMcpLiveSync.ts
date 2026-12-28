// src/hooks/useMcpLiveSync.ts
// Escuta eventos SSE de /api/config/eventos-sync no modo Desktop/SQLite
// e invalida automaticamente as queries React Query quando o servidor MCP
// realiza alterações no banco local (sem precisar apertar F5).
import { useEffect, useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '../lib/api';
import { useAppConfig } from '../lib/appConfig';

export interface McpSyncEventPayload {
  id?: string;
  timestamp?: string;
  entidade?: string;
  orcamentoId?: string | null;
  acao?: string;
  resumo?: string;
}

function limparCacheRelatorios(orcamentoId: string) {
  try {
    const sufixo = `-${orcamentoId}`;
    const paraRemover: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('rpt-cache-') && k.endsWith(sufixo)) {
        paraRemover.push(k);
      }
    }
    for (const k of paraRemover) {
      localStorage.removeItem(k);
    }
  } catch {
    // localStorage pode estar indisponível em contextos restritos
  }
}

export function useMcpLiveSync(): { toastSync: string | null } {
  const { config } = useAppConfig();
  const queryClient = useQueryClient();
  const [toastSync, setToastSync] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!config.mcpSyncEnabled || typeof EventSource === 'undefined') {
      return;
    }

    const base = API_BASE_URL.replace(/\/+$/, '');
    const url = `${base}/config/eventos-sync`;
    const source = new EventSource(url);

    const handleSync = (evt: MessageEvent) => {
      let payload: McpSyncEventPayload = {};
      try {
        payload = JSON.parse(evt.data);
      } catch {
        payload = {};
      }

      const orcId = payload.orcamentoId || null;

      // Invalidação ampla por domínio para manter qualquer tela aberta 100% atualizada
      queryClient.invalidateQueries({ queryKey: ['orcamentos'] });
      queryClient.invalidateQueries({ queryKey: ['relatorios-orcamentos'] });
      queryClient.invalidateQueries({ queryKey: ['orcamentos-cronograma'] });
      queryClient.invalidateQueries({ queryKey: ['orcamentos-dash-modal'] });

      if (payload.entidade === 'clientes' || payload.entidade === 'orcamento') {
        queryClient.invalidateQueries({ queryKey: ['clientes'] });
      }
      if (payload.entidade === 'base_propria') {
        queryClient.invalidateQueries({ queryKey: ['base-propria'] });
      }
      if (orcId) {
        queryClient.invalidateQueries({ queryKey: ['orcamentos', orcId] });
        queryClient.invalidateQueries({ queryKey: ['orcamentos', orcId, 'arvore'] });
        queryClient.invalidateQueries({ queryKey: ['orcamentos', orcId, 'resumo'] });
        queryClient.invalidateQueries({ queryKey: ['cronograma', orcId] });
        queryClient.invalidateQueries({ queryKey: ['curva-s', orcId] });
        queryClient.invalidateQueries({ queryKey: ['dashboard', orcId] });
        queryClient.invalidateQueries({ queryKey: ['orcamento-detalhe-crono', orcId] });
        limparCacheRelatorios(orcId);
      } else {
        queryClient.invalidateQueries({ queryKey: ['cronograma'] });
        queryClient.invalidateQueries({ queryKey: ['curva-s'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }

      const msg = payload.resumo?.trim() || 'Orçamento atualizado via IA (MCP)';
      setToastSync(msg);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setToastSync(null);
        timerRef.current = null;
      }, 4000);
    };

    source.addEventListener('mcp-sync', handleSync as EventListener);

    return () => {
      source.removeEventListener('mcp-sync', handleSync as EventListener);
      source.close();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [config.mcpSyncEnabled, queryClient]);

  return { toastSync };
}
