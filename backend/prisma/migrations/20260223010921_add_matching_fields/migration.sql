-- CreateEnum
CREATE TYPE "TipoObra" AS ENUM ('GALPAO', 'CASA', 'REFORMA', 'EDIFICIO', 'NAO_DEFINIDO');

-- CreateEnum
CREATE TYPE "StatusOrcamento" AS ENUM ('RASCUNHO', 'APROVADO', 'ENVIADO', 'ARQUIVADO');

-- CreateEnum
CREATE TYPE "FonteInsumo" AS ENUM ('SINAPI', 'TCPO', 'MANUAL', 'COMPOSICAO');

-- CreateEnum
CREATE TYPE "TipoEncargo" AS ENUM ('HORISTA', 'MENSALISTA', 'CONTRATADO');

-- CreateTable
CREATE TABLE "clientes" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "endereco" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "celular" TEXT,
    "tipoObra" "TipoObra" NOT NULL DEFAULT 'NAO_DEFINIDO',
    "cnpjCpf" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insumos" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "precoDesonerado" DECIMAL(12,4),
    "precoNaoDesonerado" DECIMAL(12,4),
    "fonte" "FonteInsumo" NOT NULL DEFAULT 'SINAPI',
    "estado" TEXT,
    "dataReferencia" TIMESTAMP(3),
    "categoria" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "insumos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orcamentos" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT,
    "nome" TEXT NOT NULL,
    "tipoObra" "TipoObra" NOT NULL DEFAULT 'NAO_DEFINIDO',
    "estado" TEXT,
    "desonerado" BOOLEAN NOT NULL DEFAULT true,
    "bdiPercentual" DECIMAL(6,4),
    "totalSemBdi" DECIMAL(14,2),
    "totalComBdi" DECIMAL(14,2),
    "status" "StatusOrcamento" NOT NULL DEFAULT 'RASCUNHO',
    "observacoes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orcamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orcamento_itens" (
    "id" TEXT NOT NULL,
    "orcamentoId" TEXT NOT NULL,
    "parentId" TEXT,
    "nivel" INTEGER NOT NULL DEFAULT 3,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "codigo" TEXT,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(14,4),
    "precoUnitario" DECIMAL(14,4),
    "total" DECIMAL(14,2),
    "insumoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "confiancaMatch" TEXT,
    "scoreMatch" DECIMAL(5,4),
    "pareadoAuto" BOOLEAN NOT NULL DEFAULT false,
    "origemWizard" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "orcamento_itens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametros_calculo" (
    "id" TEXT NOT NULL,
    "orcamentoId" TEXT NOT NULL,
    "tipoObra" "TipoObra" NOT NULL,
    "areaTotal" DECIMAL(10,2),
    "peDirecto" DECIMAL(6,2),
    "tipoCobertura" TEXT,
    "tipoPiso" TEXT,
    "numPavimentos" INTEGER,
    "padrao" TEXT,
    "servicosSelecionados" JSONB,
    "custoEstimadoM2" DECIMAL(10,2),
    "jsonParams" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parametros_calculo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encargos_sociais" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "percentual" DECIMAL(6,4) NOT NULL,
    "tipo" "TipoEncargo" NOT NULL,
    "desonerado" BOOLEAN NOT NULL DEFAULT true,
    "grupo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "encargos_sociais_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "config_bdi" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "administracaoCentral" DECIMAL(6,4) NOT NULL,
    "seguroRisco" DECIMAL(6,4) NOT NULL,
    "garantia" DECIMAL(6,4) NOT NULL,
    "despesasFinanceiras" DECIMAL(6,4) NOT NULL,
    "lucro" DECIMAL(6,4) NOT NULL,
    "bdiCalculado" DECIMAL(6,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "config_bdi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cronograma_tarefas" (
    "id" TEXT NOT NULL,
    "orcamentoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "duracaoDias" INTEGER,
    "predecessoras" TEXT,
    "inicio" TIMESTAMP(3),
    "termino" TIMESTAMP(3),
    "percentualConcluido" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cronograma_tarefas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sinapi_atualizacoes" (
    "id" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "dataReferencia" TIMESTAMP(3) NOT NULL,
    "totalInsumos" INTEGER,
    "status" TEXT NOT NULL,
    "log" TEXT,
    "executadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sinapi_atualizacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "insumos_codigo_key" ON "insumos"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "parametros_calculo_orcamentoId_key" ON "parametros_calculo"("orcamentoId");

-- AddForeignKey
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orcamento_itens" ADD CONSTRAINT "orcamento_itens_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orcamento_itens" ADD CONSTRAINT "orcamento_itens_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "orcamento_itens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orcamento_itens" ADD CONSTRAINT "orcamento_itens_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parametros_calculo" ADD CONSTRAINT "parametros_calculo_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cronograma_tarefas" ADD CONSTRAINT "cronograma_tarefas_orcamentoId_fkey" FOREIGN KEY ("orcamentoId") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
