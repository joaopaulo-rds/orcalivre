const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const prisma = require('../lib/prisma');
const config = require('../lib/config');

const router = express.Router();

// ─────────────────────────────────────────────
// PERFIL PROFISSIONAL — constantes e sanitização
// ─────────────────────────────────────────────
const EMAIL_LOCAL_INTERNO = 'local@orcalivre.app';
const CONSELHOS_VALIDOS = new Set(['CREA', 'CAU', 'CRT']);
const TIPOS_DOC_VALIDOS = new Set(['CNPJ', 'CPF']);
const LOGO_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const LOGO_MAX_BYTES = 600 * 1024;

const EMPRESA_PERFIL_SELECT = {
  id: true,
  nome: true,
  email: true,
  isAdmin: true,
  criadoEm: true,
  documento: true,
  tipoDocumento: true,
  conselhoTipo: true,
  conselhoNumero: true,
  responsavelTecnico: true,
  telefone: true,
  emailComercial: true,
  cidadeUf: true,
  endereco: true,
  logoBase64: true,
};

function limparTexto(valor, maxLen, campo) {
  if (valor === undefined) return { omit: true };
  if (valor === null) return { valor: null };
  if (typeof valor !== 'string') {
    return { erro: `Campo "${campo}" deve ser um texto.` };
  }
  const trimmed = valor.trim();
  if (!trimmed) return { valor: null };
  if (trimmed.length > maxLen) {
    return { erro: `Campo "${campo}" deve ter no máximo ${maxLen} caracteres.` };
  }
  return { valor: trimmed };
}

function validarLogoBase64(valor) {
  if (valor === undefined) return { omit: true };
  if (valor === null || valor === '') return { valor: null };
  if (typeof valor !== 'string') {
    return { erro: 'Logo inválida.' };
  }
  const trimmed = valor.trim();
  if (!trimmed) return { valor: null };
  if (!LOGO_DATA_URL_RE.test(trimmed)) {
    return { erro: 'Formato de logo inválido. Use PNG, JPEG ou WebP em Data URL.' };
  }
  const commaIdx = trimmed.indexOf(',');
  const base64Payload = trimmed.slice(commaIdx + 1);
  const padding = base64Payload.endsWith('==') ? 2 : base64Payload.endsWith('=') ? 1 : 0;
  const approxBytes = Math.floor((base64Payload.length * 3) / 4) - padding;
  if (approxBytes > LOGO_MAX_BYTES) {
    return { erro: 'A logo excede o limite máximo de 600 KB.' };
  }
  return { valor: trimmed };
}

// ─────────────────────────────────────────────
// MODO DESKTOP — auto-empresa local em cache
// ─────────────────────────────────────────────
let empresaLocalCache = null;

function limparCacheEmpresaLocal() {
  empresaLocalCache = null;
}

async function garantirEmpresaLocal() {
  if (empresaLocalCache) return empresaLocalCache;

  let empresa = await prisma.empresa.findFirst({
    where: { ativo: true },
    orderBy: [{ isAdmin: 'desc' }, { criadoEm: 'asc' }],
    select: { id: true, nome: true, email: true, ativo: true, isAdmin: true },
  });

  if (!empresa) {
    const senhaAleatoria = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(senhaAleatoria, 10);
    empresa = await prisma.empresa.create({
      data: {
        nome: 'Minha Construtora',
        email: 'local@orcalivre.app',
        passwordHash,
        ativo: true,
        isAdmin: true,
      },
      select: { id: true, nome: true, email: true, ativo: true, isAdmin: true },
    });
  }

  empresaLocalCache = {
    id: empresa.id,
    nome: empresa.nome,
    email: empresa.email,
    isAdmin: true,
  };
  return empresaLocalCache;
}

function apenasModoServidor(req, res, next) {
  if (config.isDesktopMode()) {
    return res.status(403).json({ error: 'Recurso disponível apenas no modo servidor' });
  }
  next();
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const cadastroLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Muitas tentativas de cadastro. Tente novamente em 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ─────────────────────────────────────────────
// HELPER — gera JWT
// ─────────────────────────────────────────────
function gerarToken(empresa) {
  return jwt.sign(
    { empresaId: empresa.id, email: empresa.email, nome: empresa.nome, isAdmin: empresa.isAdmin },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ─────────────────────────────────────────────
// MIDDLEWARE — valida JWT e injeta req.empresa
// Exportado para uso em outras rotas protegidas
// ─────────────────────────────────────────────
async function autenticar(req, res, next) {
  if (config.isDesktopMode()) {
    try {
      const empresa = await garantirEmpresaLocal();
      req.empresa = {
        empresaId: empresa.id,
        nome: empresa.nome,
        email: empresa.email,
        isAdmin: true,
      };
      return next();
    } catch (err) {
      console.error('[auth/desktop]', err);
      return res.status(500).json({ error: 'Erro ao inicializar empresa local' });
    }
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const empresa = await prisma.empresa.findUnique({
      where: { id: payload.empresaId },
      select: { id: true, nome: true, email: true, ativo: true, isAdmin: true },
    });
    if (!empresa) {
      return res.status(401).json({ error: 'Sessão inválida' });
    }
    if (!empresa.ativo) {
      return res.status(403).json({ error: 'Conta bloqueada. Entre em contato com o administrador.' });
    }
    req.empresa = {
      ...payload,
      empresaId: empresa.id,
      nome: empresa.nome,
      email: empresa.email,
      isAdmin: empresa.isAdmin,
    };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido ou expirado' });
  }
}

function exigirAdmin(req, res, next) {
  if (!req.empresa || !req.empresa.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito a administradores' });
  }
  next();
}

// ─────────────────────────────────────────────
// POST /api/auth/login
// ─────────────────────────────────────────────
router.post('/login', loginLimiter, async (req, res) => {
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
      return res.status(403).json({ error: 'Conta bloqueada. Entre em contato com o administrador.' });
    }

    const senhaValida = await bcrypt.compare(senha, empresa.passwordHash);
    if (!senhaValida) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }

    const token = gerarToken(empresa);
    return res.json({
      token,
      empresa: { id: empresa.id, nome: empresa.nome, email: empresa.email, isAdmin: empresa.isAdmin },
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
router.post('/convite/criar', apenasModoServidor, autenticar, exigirAdmin, async (req, res) => {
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
router.post('/cadastro', apenasModoServidor, cadastroLimiter, async (req, res) => {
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

    const empresa = await prisma.$transaction(async (tx) => {
      const claimed = await tx.convite.updateMany({
        where: { id: convite.id, usado: false, expiresAt: { gt: new Date() } },
        data: { usado: true },
      });
      if (claimed.count === 0) {
        const erro = new Error('Convite já utilizado ou expirado');
        erro.code = 'CONVITE_JA_USADO';
        throw erro;
      }

      return tx.empresa.create({
        data: {
          nome,
          email: convite.email,
          passwordHash,
        },
      });
    });

    const jwtToken = gerarToken(empresa);
    return res.status(201).json({
      token: jwtToken,
      empresa: { id: empresa.id, nome: empresa.nome, email: empresa.email },
    });
  } catch (err) {
    if (err.code === 'CONVITE_JA_USADO') {
      return res.status(400).json({ error: 'Convite já utilizado ou expirado' });
    }
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Já existe uma empresa cadastrada com este email' });
    }
    console.error('[auth/cadastro]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// GET /api/auth/convites
// Lista todos os convites — requer isAdmin
// ─────────────────────────────────────────────
router.get('/convites', apenasModoServidor, autenticar, exigirAdmin, async (req, res) => {
  try {
    const convites = await prisma.convite.findMany({
      orderBy: { criadoEm: 'desc' },
    });
    return res.json(convites);
  } catch (err) {
    console.error('[auth/convites]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// GET /api/auth/empresas
// Lista todas as empresas não-admin — requer isAdmin
// ─────────────────────────────────────────────
router.get('/empresas', apenasModoServidor, autenticar, exigirAdmin, async (req, res) => {
  try {
    const empresas = await prisma.empresa.findMany({
      where: { isAdmin: false },
      orderBy: { criadoEm: 'desc' },
      select: { id: true, nome: true, email: true, ativo: true, criadoEm: true },
    });
    return res.json(empresas);
  } catch (err) {
    console.error('[auth/empresas]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/auth/empresas/:id/status
// Ativa ou bloqueia uma empresa — requer isAdmin
// ─────────────────────────────────────────────
router.put('/empresas/:id/status', apenasModoServidor, autenticar, exigirAdmin, async (req, res) => {
  try {
    const { ativo } = req.body;
    if (typeof ativo !== 'boolean') {
      return res.status(400).json({ error: 'Campo ativo (boolean) é obrigatório' });
    }

    const empresa = await prisma.empresa.update({
      where: { id: req.params.id },
      data: { ativo },
      select: { id: true, nome: true, email: true, ativo: true },
    });
    return res.json(empresa);
  } catch (err) {
    console.error('[auth/empresas/:id/status]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// GET /api/auth/me
// Retorna dados completos do perfil da empresa autenticada
// ─────────────────────────────────────────────
router.get('/me', autenticar, async (req, res) => {
  try {
    const empresa = await prisma.empresa.findUnique({
      where: { id: req.empresa.empresaId },
      select: EMPRESA_PERFIL_SELECT,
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

// ─────────────────────────────────────────────
// PUT /api/auth/me
// Atualiza dados da conta e perfil profissional para relatórios
// ─────────────────────────────────────────────
router.put('/me', autenticar, async (req, res) => {
  try {
    const body = req.body || {};
    const desktop = config.isDesktopMode();

    const empresaAtual = await prisma.empresa.findUnique({
      where: { id: req.empresa.empresaId },
      select: { id: true, email: true, conselhoTipo: true, tipoDocumento: true },
    });
    if (!empresaAtual) {
      return res.status(404).json({ error: 'Empresa não encontrada' });
    }

    const nomeRes = limparTexto(body.nome, 160, 'nome');
    if (nomeRes.erro) return res.status(400).json({ error: nomeRes.erro });
    if (nomeRes.omit || !nomeRes.valor) {
      return res.status(400).json({ error: 'Nome da empresa / profissional é obrigatório.' });
    }

    let emailFinal = empresaAtual.email;
    if (!desktop) {
      const emailRes = limparTexto(body.email, 160, 'email');
      if (emailRes.erro) return res.status(400).json({ error: emailRes.erro });
      if (emailRes.omit || !emailRes.valor) {
        return res.status(400).json({ error: 'Nome e email são obrigatórios' });
      }
      emailFinal = emailRes.valor;
    } else if (body.email !== undefined) {
      const emailRes = limparTexto(body.email, 160, 'email');
      if (emailRes.erro) return res.status(400).json({ error: emailRes.erro });
      if (emailRes.valor) {
        emailFinal = emailRes.valor;
      }
    }

    if (emailFinal !== empresaAtual.email) {
      const outra = await prisma.empresa.findFirst({
        where: { email: emailFinal, id: { not: req.empresa.empresaId } },
      });
      if (outra) {
        return res.status(400).json({ error: 'Este email já está em uso por outra conta' });
      }
    }

    const dataUpdate = {
      nome: nomeRes.valor,
      email: emailFinal,
    };

    // Campos de texto simples do perfil profissional
    const camposTexto = [
      ['documento', 30],
      ['conselhoNumero', 60],
      ['responsavelTecnico', 160],
      ['telefone', 40],
      ['emailComercial', 160],
      ['cidadeUf', 100],
      ['endereco', 250],
    ];
    for (const [campo, maxLen] of camposTexto) {
      const r = limparTexto(body[campo], maxLen, campo);
      if (r.erro) return res.status(400).json({ error: r.erro });
      if (!r.omit) {
        dataUpdate[campo] = r.valor;
      }
    }

    // Nunca expor nem persistir o e-mail interno local como e-mail comercial
    if (
      dataUpdate.emailComercial &&
      dataUpdate.emailComercial.toLowerCase() === EMAIL_LOCAL_INTERNO
    ) {
      dataUpdate.emailComercial = null;
    }

    // tipoDocumento (CPF | CNPJ | null) — infere pelos dígitos quando omitido
    if (body.tipoDocumento !== undefined) {
      if (body.tipoDocumento === null || String(body.tipoDocumento).trim() === '') {
        dataUpdate.tipoDocumento = null;
      } else {
        const tipoNorm = String(body.tipoDocumento).trim().toUpperCase();
        if (!TIPOS_DOC_VALIDOS.has(tipoNorm)) {
          return res.status(400).json({ error: 'tipoDocumento inválido. Use "CPF" ou "CNPJ".' });
        }
        dataUpdate.tipoDocumento = tipoNorm;
      }
    } else if (dataUpdate.documento !== undefined) {
      if (!dataUpdate.documento) {
        dataUpdate.tipoDocumento = null;
      } else {
        const digitos = dataUpdate.documento.replace(/\D/g, '');
        if (digitos.length === 11) dataUpdate.tipoDocumento = 'CPF';
        else if (digitos.length === 14) dataUpdate.tipoDocumento = 'CNPJ';
      }
    }

    // conselhoTipo (CREA | CAU | CRT | null)
    if (body.conselhoTipo !== undefined) {
      if (body.conselhoTipo === null || String(body.conselhoTipo).trim() === '') {
        dataUpdate.conselhoTipo = null;
        dataUpdate.conselhoNumero = null;
      } else {
        const consNorm = String(body.conselhoTipo).trim().toUpperCase();
        if (!CONSELHOS_VALIDOS.has(consNorm)) {
          return res.status(400).json({ error: 'Tipo de conselho inválido. Use "CREA", "CAU" ou "CRT".' });
        }
        dataUpdate.conselhoTipo = consNorm;
      }
    }

    // logoBase64
    const logoRes = validarLogoBase64(body.logoBase64);
    if (logoRes.erro) return res.status(400).json({ error: logoRes.erro });
    if (!logoRes.omit) {
      dataUpdate.logoBase64 = logoRes.valor;
    }

    const empresa = await prisma.empresa.update({
      where: { id: req.empresa.empresaId },
      data: dataUpdate,
      select: EMPRESA_PERFIL_SELECT,
    });

    if (desktop) {
      limparCacheEmpresaLocal();
      return res.json({
        token: null,
        empresa: { ...empresa, isAdmin: true },
      });
    }

    const token = gerarToken(empresa);
    return res.json({
      token,
      empresa,
    });
  } catch (err) {
    console.error('[auth/me PUT]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// ─────────────────────────────────────────────
// PUT /api/auth/senha
// Altera a senha da empresa autenticada
// ─────────────────────────────────────────────
router.put('/senha', apenasModoServidor, autenticar, async (req, res) => {
  try {
    const { senhaAtual, novaSenha } = req.body;
    if (!senhaAtual || !novaSenha) {
      return res.status(400).json({ error: 'senhaAtual e novaSenha são obrigatórios' });
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id: req.empresa.empresaId },
    });
    if (!empresa) {
      return res.status(404).json({ error: 'Empresa não encontrada' });
    }

    const senhaValida = await bcrypt.compare(senhaAtual, empresa.passwordHash);
    if (!senhaValida) {
      return res.status(400).json({ error: 'Senha atual incorreta' });
    }

    const passwordHash = await bcrypt.hash(novaSenha, 10);
    await prisma.empresa.update({
      where: { id: req.empresa.empresaId },
      data: { passwordHash },
    });

    return res.json({ message: 'Senha alterada com sucesso' });
  } catch (err) {
    console.error('[auth/senha]', err);
    return res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

module.exports = router;
module.exports.autenticar = autenticar;
module.exports.exigirAdmin = exigirAdmin;
module.exports.garantirEmpresaLocal = garantirEmpresaLocal;
module.exports.limparCacheEmpresaLocal = limparCacheEmpresaLocal;
