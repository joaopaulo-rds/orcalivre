// src/lib/theme.tsx — Gerenciador de tema Claro / Escuro / Seguir o Windows
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getDesktopBridge } from './desktopBridge';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'orcalivre_theme';

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  systemTheme: ResolvedTheme;
  isDark: boolean;
  isPrinting: boolean;
  setMode: (next: ThemeMode) => void;
  toggleLightDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Override global síncrono de impressão para garantir isDark = false em TODOS os componentes React/Recharts
let printLightOverrideAtivo = false;
const printOverrideListeners = new Set<(active: boolean) => void>();

export function isPrintLightOverrideActive(): boolean {
  return printLightOverrideAtivo;
}

export function setPrintLightOverride(active: boolean): void {
  printLightOverrideAtivo = active;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (active) {
      root.classList.remove('dark');
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', 'light');
    }
  }
  printOverrideListeners.forEach((fn) => fn(active));
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredMode(): ThemeMode | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

function applyThemeToDom(mode: ThemeMode, resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.themeMode = mode;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', mode === 'system' ? 'light dark' : mode);
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode() ?? 'system');
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());
  const [isPrinting, setIsPrinting] = useState<boolean>(() => printLightOverrideAtivo);

  useEffect(() => {
    const listener = (active: boolean) => setIsPrinting(active);
    printOverrideListeners.add(listener);
    setIsPrinting(printLightOverrideAtivo);
    return () => {
      printOverrideListeners.delete(listener);
    };
  }, []);

  const resolvedTheme: ResolvedTheme = isPrinting ? 'light' : (mode === 'system' ? systemTheme : mode);
  const isDark = resolvedTheme === 'dark';

  // Escuta mudanças no tema do sistema operacional
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'dark' : 'light');
    };
    setSystemTheme(mq.matches ? 'dark' : 'light');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  // Aplica no DOM sempre que mode ou resolvedTheme mudarem (reaplica dark automaticamente após imprimir)
  useEffect(() => {
    if (isPrinting) {
      applyThemeToDom('light', 'light');
      return;
    }
    applyThemeToDom(mode, resolvedTheme);
  }, [mode, resolvedTheme, isPrinting]);

  // Sincroniza mudanças entre abas
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      setModeState(isThemeMode(e.newValue) ? e.newValue : 'system');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Sincroniza preferência com Electron Desktop (barra de título + Splash)
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    let cancelado = false;
    const stored = readStoredMode();

    bridge.getDesktopSettings()
      .then((settings) => {
        if (cancelado) return;
        if (!stored && isThemeMode(settings?.theme)) {
          setModeState(settings.theme);
          try {
            window.localStorage.setItem(THEME_STORAGE_KEY, settings.theme);
          } catch {
            // ignora bloqueio de storage
          }
          bridge.setNativeTheme?.(settings.theme).catch(() => null);
        } else {
          bridge.setNativeTheme?.(stored ?? 'system').catch(() => null);
        }
      })
      .catch(() => null);

    return () => {
      cancelado = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignora erro de localStorage
    }
    const resolved: ResolvedTheme = next === 'system' ? getSystemTheme() : next;
    applyThemeToDom(next, resolved);
    try {
      getDesktopBridge()?.setNativeTheme?.(next)?.catch(() => null);
    } catch {
      // ignora falha de bridge
    }
  }, []);

  const toggleLightDark = useCallback(() => {
    const next: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    setMode(next);
  }, [resolvedTheme, setMode]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolvedTheme, systemTheme, isDark, isPrinting, setMode, toggleLightDark }),
    [mode, resolvedTheme, systemTheme, isDark, isPrinting, setMode, toggleLightDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme deve ser usado dentro de <ThemeProvider>.');
  }
  return ctx;
}
