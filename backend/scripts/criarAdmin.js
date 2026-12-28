// Script para criar a empresa administradora inicial
// Uso: ADMIN_PASSWORD=SuaSenhaForte node scripts/criarAdmin.js
//   ou: node scripts/criarAdmin.js --senha=SuaSenhaForte [--email=admin@orcalivre.app]

require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');

function lerArg(prefixo) {
  const arg = process.argv.find(a => a.startsWith(prefixo));
  return arg ? arg.slice(prefixo.length) : null;
}

async function criarAdmin() {
  const email = process.env.ADMIN_EMAIL || lerArg('--email=') || 'admin@orcalivre.app';
  const senha = process.env.ADMIN_PASSWORD || lerArg('--senha=');

  if (!senha || senha.length < 8) {
    console.error('Erro: informe uma senha com pelo menos 8 caracteres.');
    console.error('Uso: ADMIN_PASSWORD=SuaSenhaForte node scripts/criarAdmin.js');
    console.error('  ou: node scripts/criarAdmin.js --senha=SuaSenhaForte');
    process.exit(1);
  }

  // Verifica se já existe para não duplicar
  const existente = await prisma.empresa.findUnique({ where: { email } });
  if (existente) {
    console.log(`Admin (${email}) já existe no banco. Nada foi alterado.`);
    return;
  }

  const passwordHash = await bcrypt.hash(senha, 10);

  await prisma.empresa.create({
    data: {
      nome: 'Administrador',
      email,
      passwordHash,
      ativo: true,
      isAdmin: true,
    },
  });

  console.log(`Admin criado com sucesso! Email: ${email}`);
}

criarAdmin()
  .catch(err => {
    console.error('Erro ao criar admin:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
