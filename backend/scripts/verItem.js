const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function ver() {
  const item = await prisma.orcamentoItem.findFirst({
    where: { nivel: 3, precoUnitario: { not: null } },
    select: {
      id: true, descricao: true, codigo: true, nivel: true,
      quantidade: true, precoUnitario: true, precoTotal: true,
      unidade: true
    }
  });
  console.log(JSON.stringify(item, null, 2));
  await prisma.$disconnect();
}
ver().catch(console.error);
