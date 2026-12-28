-- Criar tabela de empresas
CREATE TABLE IF NOT EXISTS empresas (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT true,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Criar tabela de convites
CREATE TABLE IF NOT EXISTS convites (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  usado BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Adicionar empresaId em clientes
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS "empresaId" TEXT REFERENCES empresas(id);

-- Adicionar empresaId em orcamentos
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS "empresaId" TEXT REFERENCES empresas(id);
