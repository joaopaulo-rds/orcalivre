#!/bin/sh
set -e

echo "[ObrasMais] Sincronizando schema no PostgreSQL..."
npx prisma db push --schema=prisma/schema.prisma --skip-generate

echo "[ObrasMais] Garantindo projetos-padrão ABNT NBR 12721..."
node src/scripts/seedProjetosPadrao.js

echo "[ObrasMais] Iniciando servidor API..."
exec node server.js
