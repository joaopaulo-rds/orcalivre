// Funções de autenticação — armazenamento de token e dados da empresa

import { api } from './api';

const TOKEN_KEY = 'orcalivre_token';

export interface JwtPayload {
  empresaId?: string;
  nome?: string;
  email?: string;
  isAdmin?: boolean;
  exp?: number;
  iat?: number;
}

export function decodificarJwt(token: string | null): JwtPayload | null {
  if (!token) return null;
  try {
    const partePayload = token.split('.')[1];
    if (!partePayload) return null;
    const base64 = partePayload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
    const json = new TextDecoder('utf-8').decode(bytes);
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}

export function salvarToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function obterToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function removerToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('obrasmais_token');
}

export function estaLogado(): boolean {
  const payload = decodificarJwt(obterToken());
  if (!payload) return false;
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    removerToken();
    return false;
  }
  return true;
}

export async function obterEmpresa(): Promise<{ id: string; nome: string; email: string; criadoEm: string }> {
  const token = obterToken();
  const res = await api.get('/auth/me', token ? {
    headers: { Authorization: `Bearer ${token}` },
  } : undefined);
  return res.data;
}
