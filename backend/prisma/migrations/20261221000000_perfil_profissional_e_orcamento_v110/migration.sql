-- Etapa 2 (v1.1.0): Perfil Profissional da Empresa + Campos Estendidos de Orçamento
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "documento" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "tipoDocumento" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "conselhoTipo" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "conselhoNumero" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "responsavelTecnico" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "telefone" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "emailComercial" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "cidadeUf" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "endereco" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "logoBase64" TEXT;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "bdiDetalhesJson" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "validadeDias" INTEGER DEFAULT 30;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "condicoesPagamento" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "prazoExecucao" TEXT;
