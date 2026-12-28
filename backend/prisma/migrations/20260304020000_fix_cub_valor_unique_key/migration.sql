-- AlterTable: adiciona coluna desonerado em cub_valores
-- Linhas existentes recebem false (sem desoneração) como padrão de migração
ALTER TABLE "cub_valores" ADD COLUMN "desonerado" BOOLEAN NOT NULL DEFAULT false;

-- DropIndex: remove constraint única antiga (estado + mês + projeto)
DROP INDEX "cub_valores_estado_mesReferencia_projetoPadraoId_key";

-- CreateIndex: nova constraint única incluindo desonerado
CREATE UNIQUE INDEX "cub_valores_estado_mesReferencia_projetoPadraoId_desonerado_key" ON "cub_valores"("estado", "mesReferencia", "projetoPadraoId", "desonerado");
