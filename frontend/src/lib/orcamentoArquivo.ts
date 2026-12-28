// src/lib/orcamentoArquivo.ts
// Helpers client-side para download e pré-validação de arquivos .orcalivre

import type { ArquivoOrcamento } from './api';

export const FORMATO_ORCALIVRE = 'orcalivre-orcamento';
export const VERSAO_SCHEMA_ORCALIVRE = 1;
export const MAX_ARQUIVO_ORCALIVRE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface PreviewOrcaLivre {
  nomeObra: string;
  cliente: { nome: string; cnpjCpf: string | null } | null;
  estado: string | null;
  desonerado: boolean;
  bdiPercentual: number;
  qtdCapitulos: number;
  qtdItens: number;
  qtdSinapi: number;
  qtdGoinfra: number;
  totalSemBdi: number;
  totalComBdi: number;
  qtdBasePropria: number;
  qtdCronograma: number;
  exportadoEm: string | null;
  numeroOrcamentoOriginal: string | null;
}

export function gerarNomeFallbackOrcaLivre(
  nome: string,
  numeroOrcamento?: string | null,
): string {
  const slug =
    String(nome || 'orcamento')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'orcamento';

  if (numeroOrcamento) {
    const num = String(numeroOrcamento).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 30);
    if (num) return `${slug}-${num}.orcalivre`;
  }
  return `${slug}.orcalivre`;
}

export function baixarBlobArquivo(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parsearPreviewOrcaLivre(
  textoJson: string,
): { ok: true; preview: PreviewOrcaLivre } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textoJson);
  } catch {
    return { ok: false, error: 'O arquivo selecionado não contém um JSON válido (.orcalivre).' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Arquivo inválido: estrutura principal deve ser um objeto JSON.' };
  }

  const doc = parsed as Partial<ArquivoOrcamento>;

  if (doc.formato !== FORMATO_ORCALIVRE) {
    return {
      ok: false,
      error: `Este arquivo não é um orçamento OrçaLivre válido (formato esperado: "${FORMATO_ORCALIVRE}").`,
    };
  }

  if (doc.versaoSchema !== VERSAO_SCHEMA_ORCALIVRE) {
    return {
      ok: false,
      error: `Versão de schema não suportada (${String(doc.versaoSchema)}). Atualize o OrçaLivre para abrir este arquivo.`,
    };
  }

  if (!doc.orcamento || typeof doc.orcamento !== 'object' || !String(doc.orcamento.nome || '').trim()) {
    return { ok: false, error: 'Arquivo inválido: nome do orçamento ausente.' };
  }

  if (!Array.isArray(doc.itens)) {
    return { ok: false, error: 'Arquivo inválido: lista de itens ausente ou corrompida.' };
  }

  const refIds = new Set<string>();
  let qtdCapitulos = 0;
  let qtdItens = 0;
  let qtdSinapi = 0;
  let qtdGoinfra = 0;
  let somaItens = 0;

  for (const it of doc.itens) {
    if (!it || typeof it !== 'object' || !it.refId || refIds.has(it.refId)) {
      return { ok: false, error: 'Arquivo inválido: identificadores de itens ausentes ou duplicados.' };
    }
    refIds.add(it.refId);
    if (Number(it.nivel) === 1) qtdCapitulos += 1;
    if (Number(it.nivel) === 3) {
      qtdItens += 1;
      const baseRaw = String(it.baseOrigem || it.origem || '').trim().toUpperCase();
      const codigoStr = it.codigo ? String(it.codigo).trim().toUpperCase() : '';
      const baseResolvida =
        baseRaw === 'GOINFRA'
          ? 'GOINFRA'
          : baseRaw === 'SINAPI' || baseRaw === 'TCPO'
            ? 'SINAPI'
            : baseRaw === 'PROPRIA' || baseRaw === 'BASE_PROPRIA' || codigoStr.startsWith('BP-')
              ? 'PROPRIA'
              : baseRaw === 'MANUAL'
                ? 'MANUAL'
                : codigoStr
                  ? 'SINAPI'
                  : 'MANUAL';
      if (baseResolvida === 'GOINFRA') qtdGoinfra += 1;
      else if (baseResolvida === 'SINAPI') qtdSinapi += 1;

      const tot = it.total !== null && it.total !== undefined
        ? Number(it.total)
        : Number(it.quantidade ?? 0) * Number(it.precoUnitario ?? 0);
      if (Number.isFinite(tot)) somaItens += tot;
    }
  }

  for (const it of doc.itens) {
    if (it.parentRefId && !refIds.has(it.parentRefId)) {
      return {
        ok: false,
        error: `Arquivo corrompido: referência de capítulo/grupo inexistente ("${it.parentRefId}").`,
      };
    }
  }

  const bdi = Number(doc.orcamento.bdiPercentual ?? 0);
  const bdiValido = Number.isFinite(bdi) ? bdi : 0;
  const totalSemBdi = Math.round(somaItens * 100) / 100;
  const totalComBdi = Math.round(totalSemBdi * (1 + bdiValido / 100) * 100) / 100;

  const cliente = doc.cliente && typeof doc.cliente === 'object' && String(doc.cliente.nome || '').trim()
    ? {
        nome: String(doc.cliente.nome).trim(),
        cnpjCpf: doc.cliente.cnpjCpf ? String(doc.cliente.cnpjCpf).trim() : null,
      }
    : null;

  return {
    ok: true,
    preview: {
      nomeObra: String(doc.orcamento.nome).trim(),
      cliente,
      estado: doc.orcamento.estado ? String(doc.orcamento.estado).toUpperCase() : null,
      desonerado: doc.orcamento.desonerado === undefined ? true : Boolean(doc.orcamento.desonerado),
      bdiPercentual: bdiValido,
      qtdCapitulos,
      qtdItens,
      qtdSinapi,
      qtdGoinfra,
      totalSemBdi,
      totalComBdi,
      qtdBasePropria: Array.isArray(doc.basePropria) ? doc.basePropria.length : 0,
      qtdCronograma: Array.isArray(doc.cronograma) ? doc.cronograma.length : 0,
      exportadoEm: doc.exportadoEm ?? null,
      numeroOrcamentoOriginal: doc.orcamento.numeroOrcamentoOriginal ?? null,
    },
  };
}
