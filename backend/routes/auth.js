const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const prisma = require('../lib/prisma');

const router = express.Router();

// ─────────────────────────────────────────────
// HELPER — gera JWT
// ─────────────────────────────────────────────
function gerarToken(empresa) {
  return jwt.sign(
    { empresaId: empresa.id, email: empresa.email, nome: empresa.nome },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ─────────────────────────────────────────────
// MIDDLEWARE — valida JWT e injeta req.empresa
// Exportado para uso em outras rotas protegidas
// ─────────────────────────────────────────────
async function autenticar(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.empresa = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido ou expirado' });
  }
}

// ─────────────────────────────────────────────
// POST /api/auth/login
// ─────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { email, senha } = req.body;
    if (!email || !senha) {
      return res.status(400).json({ error: 'Email e senha são obrigatórios' });
    }

    const empresa = await prisma.empresa.findUnique({ where: { email } });
    if (!empresa) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }
    if (!empresa.ativo) {
      return res.status(401).json({ error: 'Conta desativada' });
    }

    const senhaValida = await bcrypt.compare(senha, empresa.passwordHash);
    if (!senhaValida) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }

    const token = gerarToken(empresa);
    return res.json({
      token,
      empresa: { id: empresa.id, nome: empresa.nome, email: empresa.email },
    });
  } catch (err) {
    console.error('[auth/login]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// POST /api/auth/convite/criar
// Protegida — requer JWT com isAdmin: true
// ─────────────────────────────────────────────
router.post('/convite/criar', async (req, res) => {
  // Valida token admin
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido' });
  }
  let payload;
  try {
    payload = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado' });
  }
  if (!payload.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito a administradores' });
  }

  try {
    const { email, nomeEmpresa } = req.body;
    if (!email || !nomeEmpresa) {
      return res.status(400).json({ error: 'Email e nomeEmpresa são obrigatórios' });
    }

    // Verifica se já existe empresa com esse email
    const existe = await prisma.empresa.findUnique({ where: { email } });
    if (existe) {
      return res.status(400).json({ error: 'Já existe uma empresa cadastrada com este email' });
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 dias

    const convite = await prisma.convite.create({
      data: { email, token, expiresAt },
    });

    return res.status(201).json({
      conviteId: convite.id,
      email: convite.email,
      token: convite.token,
      link: `/cadastro?token=${convite.token}`,
    });
  } catch (err) {
    console.error('[auth/convite/criar]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// POST /api/auth/cadastro
// Cria empresa a partir de um convite válido
// ─────────────────────────────────────────────
router.post('/cadastro', async (req, res) => {
  try {
    const { token, nome, senha } = req.body;
    if (!token || !nome || !senha) {
      return res.status(400).json({ error: 'token, nome e senha são obrigatórios' });
    }

    const convite = await prisma.convite.findUnique({ where: { token } });
    if (!convite) {
      return res.status(400).json({ error: 'Convite inválido' });
    }
    if (convite.usado) {
      return res.status(400).json({ error: 'Convite já utilizado' });
    }
    if (new Date() > convite.expiresAt) {
      return res.status(400).json({ error: 'Convite expirado' });
    }

    const passwordHash = await bcrypt.hash(senha, 10);

    const empresa = await prisma.empresa.create({
      data: {
        nome,
        email: convite.email,
        passwordHash,
      },
    });

    // Marca convite como usado
    await prisma.convite.update({
      where: { id: convite.id },
      data: { usado: true },
    });

    const jwtToken = gerarToken(empresa);
    return res.status(201).json({
      token: jwtToken,
      empresa: { id: empresa.id, nome: empresa.nome, email: empresa.email },
    });
  } catch (err) {
    console.error('[auth/cadastro]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// GET /api/auth/me
// Retorna dados da empresa autenticada
// ─────────────────────────────────────────────
router.get('/me', autenticar, async (req, res) => {
  try {
    const empresa = await prisma.empresa.findUnique({
      where: { id: req.empresa.empresaId },
      select: { id: true, nome: true, email: true, criadoEm: true },
    });
    if (!empresa) {
      return res.status(404).json({ error: 'Empresa não encontrada' });
    }
    return res.json(empresa);
  } catch (err) {
    console.error('[auth/me]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

module.exports = router;
module.exports.autenticar = autenticar;
