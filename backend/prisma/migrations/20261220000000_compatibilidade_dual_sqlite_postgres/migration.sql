-- Compatibilidade Dual SQLite + PostgreSQL
-- Converte enums nativos e colunas JSONB para TEXT preservando os dados existentes.

-- clientes.tipoObra
ALTER TABLE "clientes" ALTER COLUMN "tipoObra" DROP DEFAULT;
ALTER TABLE "clientes" ALTER COLUMN "tipoObra" TYPE TEXT USING "tipoObra"::TEXT;
ALTER TABLE "clientes" ALTER COLUMN "tipoObra" SET DEFAULT 'NAO_DEFINIDO';

-- insumos.fonte
ALTER TABLE "insumos" ALTER COLUMN "fonte" DROP DEFAULT;
ALTER TABLE "insumos" ALTER COLUMN "fonte" TYPE TEXT USING "fonte"::TEXT;
ALTER TABLE "insumos" ALTER COLUMN "fonte" SET DEFAULT 'SINAPI';

-- orcamentos.tipoObra e status
ALTER TABLE "orcamentos" ALTER COLUMN "tipoObra" DROP DEFAULT;
ALTER TABLE "orcamentos" ALTER COLUMN "tipoObra" TYPE TEXT USING "tipoObra"::TEXT;
ALTER TABLE "orcamentos" ALTER COLUMN "tipoObra" SET DEFAULT 'NAO_DEFINIDO';

ALTER TABLE "orcamentos" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "orcamentos" ALTER COLUMN "status" TYPE TEXT USING "status"::TEXT;
ALTER TABLE "orcamentos" ALTER COLUMN "status" SET DEFAULT 'RASCUNHO';

-- parametros_calculo
ALTER TABLE "parametros_calculo" ALTER COLUMN "tipoObra" TYPE TEXT USING "tipoObra"::TEXT;
ALTER TABLE "parametros_calculo" ALTER COLUMN "servicosSelecionados" TYPE TEXT USING "servicosSelecionados"::TEXT;
ALTER TABLE "parametros_calculo" ALTER COLUMN "jsonParams" TYPE TEXT USING "jsonParams"::TEXT;

-- encargos_sociais
ALTER TABLE "encargos_sociais" ALTER COLUMN "tipo" TYPE TEXT USING "tipo"::TEXT;

-- calculadora_resultados
ALTER TABLE "calculadora_resultados" ALTER COLUMN "tipoObra" TYPE TEXT USING "tipoObra"::TEXT;
ALTER TABLE "calculadora_resultados" ALTER COLUMN "parametros" TYPE TEXT USING "parametros"::TEXT;

-- Remove os tipos enum antigos do PostgreSQL
DROP TYPE IF EXISTS "TipoObra";
DROP TYPE IF EXISTS "StatusOrcamento";
DROP TYPE IF EXISTS "FonteInsumo";
DROP TYPE IF EXISTS "TipoEncargo";
