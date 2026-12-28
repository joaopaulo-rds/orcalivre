-- AlterTable
ALTER TABLE "insumos" ADD COLUMN     "anoReferencia" INTEGER,
ADD COLUMN     "ativo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "classificacao" TEXT,
ADD COLUMN     "mesReferencia" INTEGER,
ADD COLUMN     "origemPreco" TEXT;

-- AlterTable
ALTER TABLE "sinapi_atualizacoes" ADD COLUMN     "anoReferencia" INTEGER,
ADD COLUMN     "ativa" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mesReferencia" INTEGER,
ADD COLUMN     "observacoes" TEXT,
ADD COLUMN     "totalComposicoes" INTEGER;

-- CreateTable
CREATE TABLE "insumo_precos" (
    "id" TEXT NOT NULL,
    "insumoId" TEXT NOT NULL,
    "uf" TEXT NOT NULL,
    "desonerado" BOOLEAN NOT NULL,
    "precoUnitario" DECIMAL(10,2),

    CONSTRAINT "insumo_precos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "composicoes" (
    "id" TEXT NOT NULL,
    "codigoSinapi" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "classificacao" TEXT,
    "mesReferencia" INTEGER NOT NULL,
    "anoReferencia" INTEGER NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "composicoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "composicao_precos" (
    "id" TEXT NOT NULL,
    "composicaoId" TEXT NOT NULL,
    "uf" TEXT NOT NULL,
    "desonerado" BOOLEAN NOT NULL,
    "precoUnitario" DECIMAL(10,2),

    CONSTRAINT "composicao_precos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "composicao_insumos" (
    "id" TEXT NOT NULL,
    "composicaoId" TEXT NOT NULL,
    "itemCodigo" TEXT NOT NULL,
    "itemTipo" TEXT NOT NULL,
    "itemDescricao" TEXT NOT NULL,
    "unidade" TEXT NOT NULL,
    "coeficiente" DECIMAL(10,6) NOT NULL,

    CONSTRAINT "composicao_insumos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "insumo_precos_insumoId_uf_idx" ON "insumo_precos"("insumoId", "uf");

-- CreateIndex
CREATE UNIQUE INDEX "insumo_precos_insumoId_uf_desonerado_key" ON "insumo_precos"("insumoId", "uf", "desonerado");

-- CreateIndex
CREATE INDEX "composicoes_codigoSinapi_idx" ON "composicoes"("codigoSinapi");

-- CreateIndex
CREATE INDEX "composicoes_descricao_idx" ON "composicoes"("descricao");

-- CreateIndex
CREATE UNIQUE INDEX "composicoes_codigoSinapi_mesReferencia_anoReferencia_key" ON "composicoes"("codigoSinapi", "mesReferencia", "anoReferencia");

-- CreateIndex
CREATE INDEX "composicao_precos_composicaoId_uf_idx" ON "composicao_precos"("composicaoId", "uf");

-- CreateIndex
CREATE UNIQUE INDEX "composicao_precos_composicaoId_uf_desonerado_key" ON "composicao_precos"("composicaoId", "uf", "desonerado");

-- CreateIndex
CREATE INDEX "composicao_insumos_composicaoId_idx" ON "composicao_insumos"("composicaoId");

-- CreateIndex
CREATE INDEX "insumos_codigo_idx" ON "insumos"("codigo");

-- CreateIndex
CREATE INDEX "insumos_descricao_idx" ON "insumos"("descricao");

-- AddForeignKey
ALTER TABLE "insumo_precos" ADD CONSTRAINT "insumo_precos_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "composicao_precos" ADD CONSTRAINT "composicao_precos_composicaoId_fkey" FOREIGN KEY ("composicaoId") REFERENCES "composicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "composicao_insumos" ADD CONSTRAINT "composicao_insumos_composicaoId_fkey" FOREIGN KEY ("composicaoId") REFERENCES "composicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
