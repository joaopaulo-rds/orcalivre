const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function limpar() {
  const tarefas = await prisma.cronogramaTarefa.findMany({
    where: { predecessoras: { not: null } }
  });

  const RE_INVALIDA = /^(\d+[A-Za-z]*([+-]\d+d)?|\.\d+[A-Za-z]*([+-]\d+d)?)$/;
  let corrigidas = 0;

  for (const t of tarefas) {
    if (!t.predecessoras) continue;
    const partes = t.predecessoras.split(',').map(p => p.trim()).filter(Boolean);
    const validas = partes.filter(p => !RE_INVALIDA.test(p));
    const novasPred = validas.join(', ') || null;

    if (novasPred !== t.predecessoras) {
      await prisma.cronogramaTarefa.update({
        where: { id: t.id },
        data: { predecessoras: novasPred }
      });
      console.log('Corrigida:', t.nome?.substring(0, 40), '|', t.predecessoras, '->', novasPred);
      corrigidas++;
    }
  }

  console.log('Total corrigidas:', corrigidas);
  await prisma.$disconnect();
}

limpar().catch(console.error);
