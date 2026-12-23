-- Etapa 9 (v1.2.0): Base Histórica CUB & 29 Insumos (2008–2026+)
ALTER TABLE "cub_valores" ADD COLUMN IF NOT EXISTS "possuiComposicao" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "cub_valores_estado_projetoPadraoId_desonerado_mesReferencia_idx"
    ON "cub_valores"("estado", "projetoPadraoId", "desonerado", "mesReferencia");
CREATE INDEX IF NOT EXISTS "cub_valores_mesReferencia_projetoPadraoId_desonerado_idx"
    ON "cub_valores"("mesReferencia", "projetoPadraoId", "desonerado");

CREATE TABLE IF NOT EXISTS "cub_insumos" (
    "id" TEXT NOT NULL,
    "codigo" INTEGER NOT NULL,
    "nomeCurto" TEXT NOT NULL,
    "descricaoCompleta" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cub_insumos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cub_insumos_codigo_key" ON "cub_insumos"("codigo");

CREATE TABLE IF NOT EXISTS "cub_insumo_precos" (
    "id" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "mesReferencia" TIMESTAMP(3) NOT NULL,
    "insumoId" TEXT NOT NULL,
    "modalidade" TEXT NOT NULL,
    "precoMediano" DECIMAL(65,30) NOT NULL,
    "fonte" TEXT NOT NULL DEFAULT 'CBIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cub_insumo_precos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cub_insumo_precos_estado_mesReferencia_insumoId_modalidade_key"
    ON "cub_insumo_precos"("estado", "mesReferencia", "insumoId", "modalidade");
CREATE INDEX IF NOT EXISTS "cub_insumo_precos_estado_insumoId_modalidade_mesReferencia_idx"
    ON "cub_insumo_precos"("estado", "insumoId", "modalidade", "mesReferencia");
CREATE INDEX IF NOT EXISTS "cub_insumo_precos_mesReferencia_insumoId_modalidade_idx"
    ON "cub_insumo_precos"("mesReferencia", "insumoId", "modalidade");

DO $$ BEGIN
    ALTER TABLE "cub_insumo_precos" ADD CONSTRAINT "cub_insumo_precos_insumoId_fkey"
        FOREIGN KEY ("insumoId") REFERENCES "cub_insumos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
