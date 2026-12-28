// src/lib/baseOrigem.ts
// Helpers centrais para identificação, exibição e formatação multi-base (SINAPI + GOINFRA + Base Própria)
import type React from 'react';

export type BaseOrigem = 'SINAPI' | 'GOINFRA' | 'PROPRIA' | 'MANUAL' | 'TCPO';

const BASES_VALIDAS = new Set<BaseOrigem>(['SINAPI', 'GOINFRA', 'PROPRIA', 'MANUAL', 'TCPO']);

export function normalizarBaseOrigem(valor: string | null | undefined): BaseOrigem | null {
  if (valor === undefined || valor === null) return null;
  const limpo = String(valor).trim().toUpperCase();
  if (!limpo) return null;
  if (limpo === 'PROPRIO' || limpo === 'PRÓPRIA' || limpo === 'PRÓPRIO') return 'PROPRIA';
  if (limpo === 'COMPOSICAO' || limpo === 'COMPOSIÇÃO') return 'SINAPI';
  return BASES_VALIDAS.has(limpo as BaseOrigem) ? (limpo as BaseOrigem) : null;
}

export interface ItemOrigemLike {
  baseOrigem?: string | null;
  codigo?: string | null;
  insumo?: { fonte?: string | null } | null;
  nivel?: number;
  filhos?: ItemOrigemLike[];
}

/**
 * Resolve de forma determinística a base de origem de um item do orçamento:
 * 1. `baseOrigem` explícito
 * 2. Prefixo `BP-` → 'PROPRIA'
 * 3. `insumo.fonte`
 * 4. Código presente → 'SINAPI' (compatibilidade legada)
 * 5. Caso contrário → 'MANUAL'
 */
export function resolverBaseOrigemItem(item: ItemOrigemLike | null | undefined): BaseOrigem {
  const explicita = normalizarBaseOrigem(item?.baseOrigem);
  if (explicita) return explicita;

  const codigo = item?.codigo != null ? String(item.codigo).trim() : '';
  if (codigo && codigo.toUpperCase().startsWith('BP-')) {
    return 'PROPRIA';
  }

  const fonteInsumo = normalizarBaseOrigem(item?.insumo?.fonte);
  if (fonteInsumo) return fonteInsumo;

  if (codigo) return 'SINAPI';
  return 'MANUAL';
}

export function formatarLabelBase(base: BaseOrigem | string | null | undefined): string {
  const norm = normalizarBaseOrigem(base);
  if (norm === 'PROPRIA') return 'PRÓPRIA';
  if (norm) return norm;
  return 'MANUAL';
}

/** Estilo clean/white-label neutro para impressão e relatórios */
export function corBadgeBaseLimpa(base: BaseOrigem | string | null | undefined): React.CSSProperties {
  const norm = normalizarBaseOrigem(base) ?? 'MANUAL';
  if (norm === 'GOINFRA') {
    return { background: '#fef9ec', color: '#78350f', border: '1px solid #d9b86c' };
  }
  if (norm === 'PROPRIA') {
    return { background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0' };
  }
  if (norm === 'SINAPI' || norm === 'TCPO') {
    return { background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' };
  }
  return { background: '#f8fafc', color: '#475569', border: '1px solid #e2e8f0' };
}

export interface VersaoRefSimples {
  mes?: number | null;
  ano?: number | null;
  mesReferencia?: number | null;
  anoReferencia?: number | null;
  tabelaSemDeson?: string | null;
  tabelaComDeson?: string | null;
}

export interface OrcamentoRefLike {
  desonerado?: boolean;
  mesReferenceSinapi?: number | null;
  anoReferenceSinapi?: number | null;
  mesReferenceGoinfra?: number | null;
  anoReferenceGoinfra?: number | null;
  usaSinapi?: boolean;
  usaGoinfra?: boolean;
  arvore?: ItemOrigemLike[];
  itens?: ItemOrigemLike[];
}

function coletarItensNivel3(nos: ItemOrigemLike[] | undefined): ItemOrigemLike[] {
  if (!nos || nos.length === 0) return [];
  const res: ItemOrigemLike[] = [];
  for (const no of nos) {
    if (no.nivel === 3) {
      res.push(no);
    } else if (no.filhos && no.filhos.length > 0) {
      res.push(...coletarItensNivel3(no.filhos));
    }
  }
  return res;
}

function fmtMesAno(mes?: number | null, ano?: number | null): string {
  if (!mes || !ano) return '';
  return `${String(mes).padStart(2, '0')}/${ano}`;
}

export interface ReferenciasBasesFormatadas {
  label: string;
  texto: string;
  sinapiStr: string;
  goinfraStr: string;
  usaSinapi: boolean;
  usaGoinfra: boolean;
}

/**
 * Formata inteligentemente o rótulo e o texto de referência das bases usadas no orçamento:
 * - Apenas GOINFRA: `GOINFRA 08/2026 (T349)`
 * - Misto: `SINAPI 11/2026 · GOINFRA 08/2026`
 * - Apenas SINAPI (ou vazio): `11/2026` (label: `Versão SINAPI`)
 */
export function formatarReferenciasBases({
  orc,
  versaoSinapi,
  versaoGoinfra,
}: {
  orc?: OrcamentoRefLike | null;
  versaoSinapi?: VersaoRefSimples | null;
  versaoGoinfra?: VersaoRefSimples | null;
}): ReferenciasBasesFormatadas {
  const itensN3 = orc?.itens && orc.itens.length > 0
    ? orc.itens.filter((i) => i.nivel === 3)
    : coletarItensNivel3(orc?.arvore);

  const usaSinapiCalculado = itensN3.some((i) => {
    const b = resolverBaseOrigemItem(i);
    return b === 'SINAPI' || b === 'TCPO';
  });
  const usaGoinfraCalculado = itensN3.some((i) => resolverBaseOrigemItem(i) === 'GOINFRA');

  const usaSinapi = orc?.usaSinapi !== undefined ? Boolean(orc.usaSinapi) : usaSinapiCalculado;
  const usaGoinfra = orc?.usaGoinfra !== undefined
    ? Boolean(orc.usaGoinfra)
    : (usaGoinfraCalculado || Boolean(orc?.mesReferenceGoinfra && orc?.anoReferenceGoinfra));

  const sinMes = orc?.mesReferenceSinapi ?? versaoSinapi?.mes ?? versaoSinapi?.mesReferencia ?? null;
  const sinAno = orc?.anoReferenceSinapi ?? versaoSinapi?.ano ?? versaoSinapi?.anoReferencia ?? null;
  const sinapiStr = fmtMesAno(sinMes, sinAno);

  const goMes = orc?.mesReferenceGoinfra ?? versaoGoinfra?.mes ?? versaoGoinfra?.mesReferencia ?? null;
  const goAno = orc?.anoReferenceGoinfra ?? versaoGoinfra?.ano ?? versaoGoinfra?.anoReferencia ?? null;
  const goMesAno = fmtMesAno(goMes, goAno);

  let tabelaGoinfra = '';
  const vGoMes = versaoGoinfra?.mes ?? versaoGoinfra?.mesReferencia ?? null;
  const vGoAno = versaoGoinfra?.ano ?? versaoGoinfra?.anoReferencia ?? null;
  if (goMes && goAno && vGoMes === goMes && vGoAno === goAno) {
    const tab = orc?.desonerado ? versaoGoinfra?.tabelaComDeson : versaoGoinfra?.tabelaSemDeson;
    if (tab) tabelaGoinfra = ` (${tab})`;
  }
  const goinfraStr = goMesAno ? `${goMesAno}${tabelaGoinfra}` : '';

  if (usaGoinfra && usaSinapi) {
    const partes = [
      sinapiStr ? `SINAPI ${sinapiStr}` : 'SINAPI',
      goinfraStr ? `GOINFRA ${goinfraStr}` : 'GOINFRA',
    ];
    return {
      label: 'Bases de Referência',
      texto: partes.join(' · '),
      sinapiStr: sinapiStr || '—',
      goinfraStr: goinfraStr || '—',
      usaSinapi,
      usaGoinfra,
    };
  }

  if (usaGoinfra && !usaSinapi) {
    return {
      label: 'Base de Referência',
      texto: goinfraStr ? `GOINFRA ${goinfraStr}` : 'GOINFRA',
      sinapiStr: sinapiStr || '—',
      goinfraStr: goinfraStr || '—',
      usaSinapi,
      usaGoinfra,
    };
  }

  return {
    label: 'Versão SINAPI',
    texto: sinapiStr || '—',
    sinapiStr: sinapiStr || '—',
    goinfraStr: goinfraStr || '—',
    usaSinapi,
    usaGoinfra,
  };
}
