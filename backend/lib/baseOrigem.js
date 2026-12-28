'use strict';
// lib/baseOrigem.js — Helper central de normalização e resolução de base de origem de itens do orçamento

const BASES_ORIGEM_VALIDAS = ['SINAPI', 'GOINFRA', 'PROPRIA', 'MANUAL', 'TCPO'];

function normalizarBaseOrigem(valor) {
  if (valor === undefined || valor === null) return null;
  const limpo = String(valor).trim().toUpperCase();
  if (!limpo) return null;
  if (limpo === 'PROPRIO' || limpo === 'PRÓPRIA' || limpo === 'PRÓPRIO' || limpo === 'BASE_PROPRIA' || limpo === 'BASE PRÓPRIA') return 'PROPRIA';
  if (limpo === 'COMPOSICAO' || limpo === 'COMPOSIÇÃO') return 'SINAPI';
  return BASES_ORIGEM_VALIDAS.includes(limpo) ? limpo : null;
}

/**
 * Resolve de forma determinística a base de origem de um OrcamentoItem:
 * 1. Campo explícito `baseOrigem` (se válido)
 * 2. Prefixo `BP-` no código → 'PROPRIA'
 * 3. `item.insumo.fonte` (se válido)
 * 4. Código preenchido → 'SINAPI' (compatibilidade legada)
 * 5. Caso contrário → 'MANUAL'
 */
function resolverBaseOrigemItem(item) {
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

module.exports = {
  BASES_ORIGEM_VALIDAS,
  normalizarBaseOrigem,
  resolverBaseOrigemItem,
};
