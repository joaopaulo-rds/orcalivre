// Funções de autenticação — armazenamento de token e dados da empresa

import { api } from './api';

const TOKEN_KEY = 'obrasmais_token';

export function salvarToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function obterToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function removerToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function estaLogado(): boolean {
  return obterToken() !== null;
}

export async function obterEmpresa(): Promise<{ id: string; nome: string; email: string; criadoEm: string }> {
  const token = obterToken();
  const res = await api.get('/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
}
