-- Base Oficial GOINFRA (Obras Civis) e preparação Multi-Base (Etapa 16 — v1.4.0)

-- AlterTable orcamentos
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "mesReferenceGoinfra" INTEGER;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "anoReferenceGoinfra" INTEGER;

-- AlterTable orcamento_itens
ALTER TABLE "orcamento_itens" ADD COLUMN IF NOT EXISTS "baseOrigem" TEXT;

-- CreateTable goinfra_atualizacoes
CREATE TABLE IF NOT EXISTS "goinfra_atualizacoes" (
    "id" TEXT NOT NULL,
    "mesReferencia" INTEGER NOT NULL,
    "anoReferencia" INTEGER NOT NULL,
    "tabelaSemDeson" TEXT,
    "tabelaComDeson" TEXT,
    "dataBase" TIMESTAMP(3) NOT NULL,
    "totalInsumos" INTEGER NOT NULL DEFAULT 0,
    "totalComposicoes" INTEGER NOT NULL DEFAULT 0,
    "ativa" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "observacoes" TEXT,
    "executadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goinfra_atualizacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable goinfra_insumos
CREATE TABLE IF NOT EXISTS "goinfra_insumos" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "grupo" TEXT,
    "salarioBase" DECIMAL(65,30),
    "encargosNaoDeson" DECIMAL(65,30),
    "encargosDeson" DECIMAL(65,30),
    "precoNaoDesonerado" DECIMAL(65,30),
    "precoDesonerado" DECIMAL(65,30),
    "mesReferencia" INTEGER NOT NULL,
    "anoReferencia" INTEGER NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "goinfra_insumos_pkey" PRIMARY KEY ("id")
);

-- CreateTable goinfra_composicoes
CREATE TABLE IF NOT EXISTS "goinfra_composicoes" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "grupo" TEXT,
    "materialNaoDeson" DECIMAL(65,30),
    "maoObraNaoDeson" DECIMAL(65,30),
    "precoNaoDesonerado" DECIMAL(65,30),
    "materialDeson" DECIMAL(65,30),
    "maoObraDeson" DECIMAL(65,30),
    "precoDesonerado" DECIMAL(65,30),
    "mesReferencia" INTEGER NOT NULL,
    "anoReferencia" INTEGER NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "goinfra_composicoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable goinfra_composicao_itens
CREATE TABLE IF NOT EXISTS "goinfra_composicao_itens" (
    "id" TEXT NOT NULL,
    "composicaoId" TEXT NOT NULL,
    "itemTipo" TEXT NOT NULL,
    "itemCodigo" TEXT NOT NULL,
    "itemDescricao" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "coeficiente" DECIMAL(65,30) NOT NULL,
    "salarioBase" DECIMAL(65,30),
    "encargosNaoDeson" DECIMAL(65,30),
    "encargosDeson" DECIMAL(65,30),
    "precoUnitarioNaoDeson" DECIMAL(65,30),
    "precoUnitarioDeson" DECIMAL(65,30),
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "goinfra_composicao_itens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "goinfra_atualizacoes_mesReferencia_anoReferencia_idx" ON "goinfra_atualizacoes"("mesReferencia", "anoReferencia");

CREATE UNIQUE INDEX IF NOT EXISTS "goinfra_insumos_codigo_mesReferencia_anoReferencia_key" ON "goinfra_insumos"("codigo", "mesReferencia", "anoReferencia");
CREATE INDEX IF NOT EXISTS "goinfra_insumos_codigo_idx" ON "goinfra_insumos"("codigo");
CREATE INDEX IF NOT EXISTS "goinfra_insumos_descricao_idx" ON "goinfra_insumos"("descricao");
CREATE INDEX IF NOT EXISTS "goinfra_insumos_tipo_idx" ON "goinfra_insumos"("tipo");
CREATE INDEX IF NOT EXISTS "goinfra_insumos_grupo_idx" ON "goinfra_insumos"("grupo");

CREATE UNIQUE INDEX IF NOT EXISTS "goinfra_composicoes_codigo_mesReferencia_anoReferencia_key" ON "goinfra_composicoes"("codigo", "mesReferencia", "anoReferencia");
CREATE INDEX IF NOT EXISTS "goinfra_composicoes_codigo_idx" ON "goinfra_composicoes"("codigo");
CREATE INDEX IF NOT EXISTS "goinfra_composicoes_descricao_idx" ON "goinfra_composicoes"("descricao");
CREATE INDEX IF NOT EXISTS "goinfra_composicoes_grupo_idx" ON "goinfra_composicoes"("grupo");

CREATE INDEX IF NOT EXISTS "goinfra_composicao_itens_composicaoId_idx" ON "goinfra_composicao_itens"("composicaoId");
CREATE INDEX IF NOT EXISTS "goinfra_composicao_itens_itemCodigo_idx" ON "goinfra_composicao_itens"("itemCodigo");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goinfra_composicao_itens_composicaoId_fkey'
  ) THEN
    ALTER TABLE "goinfra_composicao_itens"
      ADD CONSTRAINT "goinfra_composicao_itens_composicaoId_fkey"
      FOREIGN KEY ("composicaoId") REFERENCES "goinfra_composicoes"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
