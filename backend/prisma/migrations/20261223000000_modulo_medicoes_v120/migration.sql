-- Etapa 8 (v1.2.0): Módulo Boletim de Medição de Obra (Previsto x Realizado)
CREATE TABLE IF NOT EXISTS "medicoes" (
    "id" TEXT NOT NULL,
    "orcamentoId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "descricao" TEXT NOT NULL,
    "dataInicio" TIMESTAMP(3) NOT NULL,
    "dataFim" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABERTA',
    "observacoes" TEXT,
    "valorTotalMedido" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medicoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "medicao_itens" (
    "id" TEXT NOT NULL,
    "medicaoId" TEXT NOT NULL,
    "orcamentoItemId" TEXT NOT NULL,
    "quantidadeMedida" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "percentualMedido" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "valorMedido" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medicao_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "medicoes_orcamentoId_idx" ON "medicoes"("orcamentoId");
CREATE INDEX IF NOT EXISTS "medicoes_empresaId_idx" ON "medicoes"("empresaId");
CREATE UNIQUE INDEX IF NOT EXISTS "medicoes_orcamentoId_numero_key" ON "medicoes"("orcamentoId", "numero");

CREATE INDEX IF NOT EXISTS "medicao_itens_medicaoId_idx" ON "medicao_itens"("medicaoId");
CREATE INDEX IF NOT EXISTS "medicao_itens_orcamentoItemId_idx" ON "medicao_itens"("orcamentoItemId");
CREATE UNIQUE INDEX IF NOT EXISTS "medicao_itens_medicaoId_orcamentoItemId_key" ON "medicao_itens"("medicaoId", "orcamentoItemId");

DO $$ BEGIN
    ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_orcamentoId_fkey"
        FOREIGN KEY ("orcamentoId") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_empresaId_fkey"
        FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "medicao_itens" ADD CONSTRAINT "medicao_itens_medicaoId_fkey"
        FOREIGN KEY ("medicaoId") REFERENCES "medicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "medicao_itens" ADD CONSTRAINT "medicao_itens_orcamentoItemId_fkey"
        FOREIGN KEY ("orcamentoItemId") REFERENCES "orcamento_itens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
