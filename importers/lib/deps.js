'use strict';
const path = require('path');

/**
 * Carrega uma dependência npm localmente; se não estiver instalada em
 * importers/node_modules, faz fallback para backend/node_modules.
 */
function requireDep(nome) {
  try {
    return require(nome);
  } catch (err) {
    if (err.code !== 'MODULE_NOT_FOUND') throw err;
    const fallbackPath = path.resolve(__dirname, '..', '..', 'backend', 'node_modules', nome);
    return require(fallbackPath);
  }
}

module.exports = { requireDep };
