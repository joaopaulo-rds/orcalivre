// src/hooks/useEmpresaPerfil.ts — Hook e formatadores do perfil profissional da empresa
import { useQuery } from '@tanstack/react-query';
import { empresaApi, type EmpresaPerfil } from '../lib/api';
import { useAppConfig } from '../lib/appConfig';
import { estaLogado } from '../lib/auth';

export const EMPRESA_PERFIL_QUERY_KEY = ['empresa-perfil'] as const;
const EMAIL_LOCAL_INTERNO = 'local@orcalivre.app';

export function useEmpresaPerfil() {
  const { config } = useAppConfig();
  const enabled = !config.authEnabled || estaLogado();

  const query = useQuery<EmpresaPerfil>({
    queryKey: EMPRESA_PERFIL_QUERY_KEY,
    queryFn: () => empresaApi.obterPerfil(),
    staleTime: 5 * 60 * 1000,
    enabled,
  });

  return {
    empresa: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

/** Retorna apenas e-mail comercial válido — nunca expõe local@orcalivre.app */
export function obterEmailComercial(empresa?: Partial<EmpresaPerfil> | null): string | null {
  const comercial = empresa?.emailComercial?.trim();
  if (comercial && comercial.toLowerCase() !== EMAIL_LOCAL_INTERNO) {
    return comercial;
  }
  const email = empresa?.email?.trim();
  if (email && email.toLowerCase() !== EMAIL_LOCAL_INTERNO) {
    return email;
  }
  return null;
}

/** Formata dígitos como CPF (000.000.000-00) ou CNPJ (00.000.000/0000-00) */
export function aplicarMascaraCpfCnpj(valor: string): {
  formatado: string;
  tipo: 'CPF' | 'CNPJ' | null;
} {
  const digitos = valor.replace(/\D/g, '').slice(0, 14);
  if (!digitos) return { formatado: '', tipo: null };

  if (digitos.length <= 11) {
    const p1 = digitos.slice(0, 3);
    const p2 = digitos.slice(3, 6);
    const p3 = digitos.slice(6, 9);
    const p4 = digitos.slice(9, 11);
    let formatado = p1;
    if (p2) formatado += `.${p2}`;
    if (p3) formatado += `.${p3}`;
    if (p4) formatado += `-${p4}`;
    return { formatado, tipo: 'CPF' };
  }

  const p1 = digitos.slice(0, 2);
  const p2 = digitos.slice(2, 5);
  const p3 = digitos.slice(5, 8);
  const p4 = digitos.slice(8, 12);
  const p5 = digitos.slice(12, 14);
  let formatado = p1;
  if (p2) formatado += `.${p2}`;
  if (p3) formatado += `.${p3}`;
  if (p4) formatado += `/${p4}`;
  if (p5) formatado += `-${p5}`;
  return { formatado, tipo: 'CNPJ' };
}

/** Formata telefone brasileiro (10 ou 11 dígitos) */
export function aplicarMascaraTelefone(valor: string): string {
  const d = valor.replace(/\D/g, '').slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Formata documento do emissor com rótulo CNPJ ou CPF sem duplicar prefixo */
export function formatarDocumentoPerfil(empresa?: Partial<EmpresaPerfil> | null): string | null {
  const bruto = empresa?.documento?.trim();
  if (!bruto) return null;
  if (/^(CNPJ|CPF)\b/i.test(bruto)) return bruto;

  const digitos = bruto.replace(/\D/g, '');
  let tipo = empresa?.tipoDocumento ?? null;
  if (!tipo) {
    if (digitos.length === 14) tipo = 'CNPJ';
    else if (digitos.length === 11) tipo = 'CPF';
  }
  return tipo ? `${tipo} ${bruto}` : bruto;
}

/** Formata documento do cliente (CPF/CNPJ) */
export function formatarDocumentoCliente(cnpjCpf?: string | null): string | null {
  const bruto = cnpjCpf?.trim();
  if (!bruto) return null;
  if (/^(CNPJ|CPF)\b/i.test(bruto)) return bruto;
  const digitos = bruto.replace(/\D/g, '');
  if (digitos.length === 14) return `CNPJ ${bruto}`;
  if (digitos.length === 11) return `CPF ${bruto}`;
  return `CPF/CNPJ: ${bruto}`;
}

/** Formata registro profissional (ex.: "CREA-GO 12345/D" ou "CAU A123456-7") sem duplicar sigla */
export function formatarRegistroProfissional(empresa?: Partial<EmpresaPerfil> | null): string | null {
  const tipo = empresa?.conselhoTipo?.trim();
  const num = empresa?.conselhoNumero?.trim();
  if (!tipo && !num) return null;
  if (!num) return null;
  if (!tipo) return num;
  if (num.toUpperCase().startsWith(tipo.toUpperCase())) return num;
  if (/^[A-Z]{2}\s+\S+/i.test(num) && tipo.toUpperCase() === 'CREA') {
    const [uf, ...rest] = num.split(/\s+/);
    return `${tipo}-${uf.toUpperCase()} ${rest.join(' ')}`;
  }
  return `${tipo} ${num}`;
}

/** Monta linha secundária do emissor com os campos preenchidos separados por · */
export function montarLinhaSecundariaEmissor(empresa?: Partial<EmpresaPerfil> | null): string {
  const partes = [
    formatarDocumentoPerfil(empresa),
    formatarRegistroProfissional(empresa),
    empresa?.telefone?.trim() || null,
    obterEmailComercial(empresa),
  ].filter((p): p is string => Boolean(p));

  return partes.join(' · ');
}

/** Retorna true quando ainda não há logo, documento nem registro profissional */
export function perfilProfissionalIncompleto(empresa?: Partial<EmpresaPerfil> | null): boolean {
  if (!empresa) return true;
  return !empresa.logoBase64 && !empresa.documento?.trim() && !empresa.conselhoNumero?.trim();
}
