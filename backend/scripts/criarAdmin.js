// Script temporário para criar a empresa administradora inicial
// Uso: node scripts/criarAdmin.js

require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');

async function criarAdmin() {
  const email = 'admin@obrasmais.com';

  // Verifica se já existe para não duplicar
  const existente = await prisma.empresa.findUnique({ where: { email } });
  if (existente) {
    console.log('Admin já existe no banco. Nada foi alterado.');
    return;
  }

  const passwordHash = await bcrypt.hash('admin123', 10);

  await prisma.empresa.create({
    data: {
      nome: 'Administrador',
      email,
      passwordHash,
      ativo: true,
      isAdmin: true,
    },
  });

  console.log('Admin criado com sucesso! Email: admin@obrasmais.com');
}

criarAdmin()
  .catch(err => {
    console.error('Erro ao criar admin:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
