// src/lib/appConfig.tsx — Contexto de configuração do modo de execução (desktop | server)
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from './api';

export interface EmpresaLocal {
  id: string;
  nome: string;
  email: string;
  isAdmin: boolean;
}

export interface AppConfig {
  appMode: 'desktop' | 'server';
  dbProvider: 'sqlite' | 'postgresql';
  authEnabled: boolean;
  backupEnabled: boolean;
  mcpSyncEnabled?: boolean;
  empresa: EmpresaLocal | null;
}

const DEFAULT_CONFIG: AppConfig = {
  appMode: 'server',
  dbProvider: 'postgresql',
  authEnabled: true,
  backupEnabled: false,
  mcpSyncEnabled: false,
  empresa: null,
};

// Cache síncrono para helpers fora da árvore React (ex.: interceptor Axios e Relatorios)
let cachedConfig: AppConfig = DEFAULT_CONFIG;

export function isDesktopModeAtivo(): boolean {
  return cachedConfig.appMode === 'desktop' || !cachedConfig.authEnabled;
}

export function obterEmpresaLocalCache(): EmpresaLocal | null {
  return cachedConfig.empresa;
}

interface AppConfigContextValue {
  config: AppConfig;
  carregando: boolean;
  recarregarConfig: () => Promise<AppConfig>;
}

const AppConfigContext = createContext<AppConfigContextValue>({
  config: DEFAULT_CONFIG,
  carregando: true,
  recarregarConfig: async () => DEFAULT_CONFIG,
});

export function AppConfigProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [carregando, setCarregando] = useState(true);

  const recarregarConfig = useCallback(async (): Promise<AppConfig> => {
    try {
      const res = await api.get<AppConfig>('/config');
      const next = res.data ?? DEFAULT_CONFIG;
      cachedConfig = next;
      setConfig(next);
      return next;
    } catch (err) {
      console.warn('[appConfig] Não foi possível carregar /api/config, mantendo modo server:', err);
      cachedConfig = DEFAULT_CONFIG;
      setConfig(DEFAULT_CONFIG);
      return DEFAULT_CONFIG;
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    recarregarConfig();
  }, [recarregarConfig]);

  if (carregando) {
    return (
      <div style={{
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f1f5f9',
        fontFamily: "'DM Sans', sans-serif",
        color: '#475569',
        fontSize: 14,
        gap: 10,
      }}>
        <div style={{
          width: 18,
          height: 18,
          border: '2.5px solid #cbd5e1',
          borderTopColor: '#0588A6',
          borderRadius: '50%',
          animation: 'orcalivreSpin 0.8s linear infinite',
        }} />
        Carregando OrçaLivre…
        <style>{`@keyframes orcalivreSpin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <AppConfigContext.Provider value={{ config, carregando, recarregarConfig }}>
      {children}
    </AppConfigContext.Provider>
  );
}

export function useAppConfig(): AppConfigContextValue {
  return useContext(AppConfigContext);
}
