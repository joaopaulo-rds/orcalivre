const prisma = require('../lib/prisma');

async function main() {
  // Buscar o insumo "Bloco de vedação de concreto celular 15x30x60"
  const insumo = await prisma.insumo.findFirst({
    where: { descricao: { contains: 'BLOCO DE VEDACAO DE CONCRETO CELULAR 15', mode: 'insensitive' } },
    include: {
      precos: {
        where: { uf: 'GO' },
        take: 1,
      }
    }
  });
  console.log('Insumo encontrado:', insumo?.descricao);
  console.log('Preço GO:', insumo?.precos?.[0]?.precoUnitario ?? 'SEM PREÇO');

  if (insumo) {
    const precoSP = await prisma.insumoPreco.findFirst({
      where: { insumoId: insumo.id, uf: 'SP' }
    });
    console.log('Preço SP (fallback):', precoSP?.precoUnitario ?? 'SEM PREÇO');
  }

  await prisma.$disconnect();
}

main();
