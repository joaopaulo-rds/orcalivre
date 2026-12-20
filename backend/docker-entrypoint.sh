#!/bin/sh
set -e

echo "[OrçaLivre] Sincronizando schema no PostgreSQL..."
npx --no-install prisma db push --schema=prisma/schema.prisma --skip-generate

echo "[OrçaLivre] Garantindo projetos-padrão ABNT NBR 12721..."
node src/scripts/seedProjetosPadrao.js

echo "[OrçaLivre] Iniciando servidor API..."
exec node server.js
