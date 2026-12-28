/**
 * numerarOrcamentosExistentes.js
 * Numera retroativamente todos os orçamentos que ainda não têm numeroOrcamento.
 * Formato: YYYY-XXXX (ex: 2026-0001)
 * O sequencial reinicia em 0001 a cada ano novo.
 * Ao final, atualiza a tabela ContadorOrcamento com o último sequencial por ano.
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // 1. Buscar todos os orçamentos SEM número, ordenados do mais antigo ao mais novo
  const orcamentos = await prisma.orcamento.findMany({
    where: { numeroOrcamento: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, nome: true, createdAt: true },
  });

  if (orcamentos.length === 0) {
    console.log('✅ Nenhum orçamento sem número encontrado. Nada a fazer.');
    await prisma.$disconnect();
    return;
  }

  console.log(`📋 ${orcamentos.length} orçamento(s) sem número encontrado(s). Iniciando numeração...\n`);

  // 2. Buscar contadores existentes para não sobrescrever sequenciais já em uso
  const contadoresExistentes = await prisma.contadorOrcamento.findMany();
  const contadores = {}; // { ano: ultimoSequencial }
  for (const c of contadoresExistentes) {
    contadores[c.ano] = c.ultimoSequencial;
  }

  // 3. Gerar número para cada orçamento
  const atualizacoes = [];

  for (const orc of orcamentos) {
    const ano = new Date(orc.createdAt).getFullYear();

    // Incrementa o sequencial do ano
    if (!contadores[ano]) contadores[ano] = 0;
    contadores[ano] += 1;

    const sequencial = String(contadores[ano]).padStart(4, '0');
    const numero = `${ano}-${sequencial}`;

    atualizacoes.push({ id: orc.id, numero, nome: orc.nome, ano });
  }

  // 4. Salvar números no banco (em lote, um a um para evitar conflito de unique)
  let numerados = 0;
  for (const { id, numero, nome } of atualizacoes) {
    await prisma.orcamento.update({
      where: { id },
      data: { numeroOrcamento: numero },
    });
    console.log(`  ✓ ${numero}  →  ${nome}`);
    numerados++;
  }

  // 5. Atualizar ou criar ContadorOrcamento para cada ano processado
  console.log('\n📊 Atualizando contadores por ano...');
  for (const [anoStr, ultimoSequencial] of Object.entries(contadores)) {
    const ano = Number(anoStr);
    await prisma.contadorOrcamento.upsert({
      where: { ano },
      update: { ultimoSequencial },
      create: { ano, ultimoSequencial },
    });
    console.log(`  ✓ Ano ${ano}: último sequencial = ${ultimoSequencial} (próximo será ${ano}-${String(ultimoSequencial + 1).padStart(4, '0')})`);
  }

  console.log(`\n✅ Concluído! ${numerados} orçamento(s) numerado(s).`);
}

main()
  .catch(err => {
    console.error('❌ Erro ao numerar orçamentos:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
