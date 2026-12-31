-- Percentual Atribuído de SP (%AS) nas composições SINAPI (Etapa 22 — v1.5.0)
ALTER TABLE "composicao_precos" ADD COLUMN IF NOT EXISTS "pctAtribuidoSp" DECIMAL(65,30);
