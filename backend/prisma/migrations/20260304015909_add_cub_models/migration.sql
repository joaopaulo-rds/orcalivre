-- CreateTable
CREATE TABLE "cub_projetos_padrao" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "padrao" TEXT,
    "numPavimentos" INTEGER,
    "areaProjeto" DECIMAL(10,2),
    "descricao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cub_projetos_padrao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cub_valores" (
    "id" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "mesReferencia" TIMESTAMP(3) NOT NULL,
    "projetoPadraoId" TEXT NOT NULL,
    "materiais" DECIMAL(10,2) NOT NULL,
    "maoDeObra" DECIMAL(10,2) NOT NULL,
    "despesasAdministrativas" DECIMAL(10,2) NOT NULL,
    "equipamentos" DECIMAL(10,2) NOT NULL,
    "cubTotal" DECIMAL(10,2) NOT NULL,
    "fonte" TEXT NOT NULL DEFAULT 'CBIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cub_valores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculadora_resultados" (
    "id" TEXT NOT NULL,
    "tipoObra" "TipoObra" NOT NULL,
    "estado" TEXT NOT NULL,
    "projetoPadraoId" TEXT,
    "areaM2" DECIMAL(10,2) NOT NULL,
    "cubUnitario" DECIMAL(10,2) NOT NULL,
    "fatorCorrecao" DECIMAL(6,4) NOT NULL DEFAULT 1,
    "valorEstimado" DECIMAL(14,2) NOT NULL,
    "orcamentoId" TEXT,
    "parametros" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calculadora_resultados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cub_projetos_padrao_codigo_key" ON "cub_projetos_padrao"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "cub_valores_estado_mesReferencia_projetoPadraoId_key" ON "cub_valores"("estado", "mesReferencia", "projetoPadraoId");

-- CreateIndex
CREATE UNIQUE INDEX "calculadora_resultados_orcamentoId_key" ON "calculadora_resultados"("orcamentoId");

-- AddForeignKey
ALTER TABLE "cub_valores" ADD CONSTRAINT "cub_valores_projetoPadraoId_fkey" FOREIGN KEY ("projetoPadraoId") REFERENCES "cub_projetos_padrao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calculadora_resultados" ADD CONSTRAINT "calculadora_resultados_projetoPadraoId_fkey" FOREIGN KEY ("projetoPadraoId") REFERENCES "cub_projetos_padrao"("id") ON DELETE SET NULL ON UPDATE CASCADE;
