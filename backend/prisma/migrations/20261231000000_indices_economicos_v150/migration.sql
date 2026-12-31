-- Base de Índices Econômicos (INCC-M, INCC-DI, IPCA, IGP-M) (Etapa 19 — v1.5.0)

-- CreateTable indices_economicos
CREATE TABLE IF NOT EXISTS "indices_economicos" (
    "id" TEXT NOT NULL,
    "sigla" TEXT NOT NULL,
    "serieCodigo" INTEGER NOT NULL,
    "mesReferencia" TIMESTAMP(3) NOT NULL,
    "variacaoMensal" DECIMAL(65,30) NOT NULL,
    "numeroIndice" DECIMAL(65,30) NOT NULL,
    "variacaoYtd" DECIMAL(65,30) NOT NULL,
    "variacao12m" DECIMAL(65,30),
    "fonte" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "indices_economicos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "indices_economicos_sigla_mesReferencia_key" ON "indices_economicos"("sigla", "mesReferencia");
CREATE INDEX IF NOT EXISTS "indices_economicos_sigla_mesReferencia_idx" ON "indices_economicos"("sigla", "mesReferencia");
