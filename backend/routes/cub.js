'use strict';
// routes/cub.js — Calculadora CUB / Relatório 5
const express  = require('express');
const multer   = require('multer');
const pdfParse = require('pdf-parse');
const fs       = require('fs');
const path     = require('path');
const prisma   = require('../lib/prisma');
const { parseCub } = require('../src/services/cubParser');
const { autenticar, exigirAdmin } = require('./auth');
const { TIPOS_OBRA, resolverCubDataDir } = require('../lib/config');
const {
  CUB_INSUMOS_FORMAT,
  descompactarEParsearJson,
  validarPacoteCub,
  validarPacoteCubInsumos,
  validarManifestoCub,
  round2,
} = require('../lib/pacoteSchema');
const {
  garantirProjetosPadrao,
  importarTabelasCub,
  importarPacoteCubInsumos,
  exportarPacoteCub,
} = require('../lib/cubPacoteImporter');
const {
  DADOS_CUB_MANIFEST_URL,
  validarUrlDownloadGithub,
  validarUrlDadosCubGithub,
  buscarReleasesGithub,
  buscarManifestoCubGithub,
  extrairAssetsCub,
  baixarArquivoGithub,
} = require('../lib/githubReleases');
const crypto = require('crypto');
const { resolverUploadTempDir } = require('../lib/config');

const UFS_VALIDAS = new Set([
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT',
  'PA','PB','PE','PI','PR','RJ','RN','RO','RR','SC','SE','SP','TO',
]);

const PASTA_DADOS_CUB = resolverCubDataDir();

function validarUf(uf) {
  if (!uf || typeof uf !== 'string') return null;
  const upper = uf.trim().toUpperCase();
  return UFS_VALIDAS.has(upper) ? upper : null;
}

function resolverCaminhoPdfSeguro(estadoUpper, nomeArquivo) {
  const pastaEstado = path.resolve(PASTA_DADOS_CUB, estadoUpper);
  const caminho = path.resolve(pastaEstado, nomeArquivo);
  if (!caminho.startsWith(PASTA_DADOS_CUB + path.sep)) {
    throw new Error('Caminho de arquivo inválido');
  }
  return { pastaEstado, caminho };
}

// multer: armazena o PDF em memória para processar antes de salvar no disco
const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Apenas arquivos PDF são aceitos'));
  },
});

// multer: armazena arquivos de pacote CUB (.json / .json.gz) em memória
const uploadPacote = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (_req, file, cb) => {
    if (/\.(json|gz)$/i.test(file.originalname)) cb(null, true);
    else cb(new Error('Apenas arquivos .json ou .json.gz são aceitos'));
  },
});

const router = express.Router();

// ─── Helpers ─────────────────────────────────────────────────

/** Converte Decimal Prisma → number */
function toNum(d) { return parseFloat(String(d)); }

/** Converte String JSON (SQLite/Postgres) ou objeto legado para objeto seguro */
function parseJsonSeguro(val) {
  if (!val) return {};
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof val === 'object' && !Array.isArray(val) ? val : {};
}

/** Serializa objeto para armazenamento como String JSON (compatível SQLite + Postgres) */
function serializarJsonSeguro(obj) {
  if (obj == null) return null;
  if (typeof obj === 'string') return obj;
  return JSON.stringify(obj);
}

/** Valida e constrói uma Date UTC para o 1º dia do mês */
function mesAnoParaDate(mes, ano) {
  const m = parseInt(mes, 10);
  const a = parseInt(ano, 10);
  if (!m || m < 1 || m > 12 || !a || a < 2000 || a > 2100) return null;
  return new Date(Date.UTC(a, m - 1, 1));
}

// ─── GET /api/cub/projetos-padrao ────────────────────────────
// Lista todos os projetos-padrão ABNT cadastrados no banco.
router.get('/projetos-padrao', async (_req, res) => {
  try {
    const projetos = await prisma.cubProjetoPadrao.findMany({
      where:   { ativo: true },
      orderBy: { codigo: 'asc' },
      select: {
        id: true, codigo: true, nome: true,
        categoria: true, padrao: true,
        numPavimentos: true, areaProjeto: true, descricao: true,
      },
    });

    res.json(projetos.map(p => ({
      ...p,
      areaProjeto: p.areaProjeto !== null ? toNum(p.areaProjeto) : null,
    })));
  } catch (err) {
    console.error('[cub] projetos-padrao:', err);
    res.status(500).json({ error: 'Erro ao listar projetos-padrão' });
  }
});

// ─── GET /api/cub/valores ────────────────────────────────────
// Retorna todos os valores CUB de um estado/período.
// Query: estado (obrigatório), ano (obrigatório), mes (obrigatório),
//        desonerado (opcional — se omitido, retorna ambas as modalidades)
router.get('/valores', async (req, res) => {
  try {
    const { estado, ano, mes, desonerado } = req.query;

    if (!estado || !ano || !mes) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, ano, mes' });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const where = {
      estado:       estado.toUpperCase(),
      mesReferencia: mesRef,
    };
    if (desonerado !== undefined) {
      where.desonerado = desonerado === 'true';
    }

    const valores = await prisma.cubValor.findMany({
      where,
      include: { projetoPadrao: { select: { codigo: true, nome: true, categoria: true, padrao: true, areaProjeto: true } } },
      orderBy: [{ projetoPadrao: { codigo: 'asc' } }, { desonerado: 'asc' }],
    });

    res.json(valores.map(v => ({
      id:                      v.id,
      estado:                  v.estado,
      mesReferencia:           v.mesReferencia,
      desonerado:              v.desonerado,
      fonte:                   v.fonte,
      projetoPadrao:           {
        ...v.projetoPadrao,
        areaProjeto: v.projetoPadrao.areaProjeto !== null ? toNum(v.projetoPadrao.areaProjeto) : null,
      },
      materiais:               toNum(v.materiais),
      maoDeObra:               toNum(v.maoDeObra),
      despesasAdministrativas: toNum(v.despesasAdministrativas),
      equipamentos:            toNum(v.equipamentos),
      cubTotal:                toNum(v.cubTotal),
    })));
  } catch (err) {
    console.error('[cub] valores:', err);
    res.status(500).json({ error: 'Erro ao buscar valores CUB' });
  }
});

// ─── GET /api/cub/valor/:sigla ───────────────────────────────
// Retorna o CUB de um projeto específico.
// Params: :sigla (ex: R1-N)
// Query:  estado, ano, mes, desonerado (obrigatórios)
router.get('/valor/:sigla', async (req, res) => {
  try {
    const { sigla } = req.params;
    const { estado, ano, mes, desonerado } = req.query;

    if (!estado || !ano || !mes || desonerado === undefined) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, ano, mes, desonerado' });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const projeto = await prisma.cubProjetoPadrao.findUnique({
      where: { codigo: sigla.toUpperCase() },
    });
    if (!projeto) {
      return res.status(404).json({ error: `Projeto-padrão "${sigla}" não encontrado` });
    }

    const valor = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado:          estado.toUpperCase(),
          mesReferencia:   mesRef,
          projetoPadraoId: projeto.id,
          desonerado:      desonerado === 'true',
        },
      },
    });

    if (!valor) {
      return res.status(404).json({
        error: `CUB não encontrado para ${sigla} / ${estado.toUpperCase()} / ${mes}/${ano} / desonerado=${desonerado}`,
      });
    }

    res.json({
      sigla:                   projeto.codigo,
      nome:                    projeto.nome,
      estado:                  valor.estado,
      mesReferencia:           valor.mesReferencia,
      desonerado:              valor.desonerado,
      materiais:               toNum(valor.materiais),
      maoDeObra:               toNum(valor.maoDeObra),
      despesasAdministrativas: toNum(valor.despesasAdministrativas),
      equipamentos:            toNum(valor.equipamentos),
      cubTotal:                toNum(valor.cubTotal),
      areaProjeto:             projeto.areaProjeto !== null ? toNum(projeto.areaProjeto) : null,
    });
  } catch (err) {
    console.error('[cub] valor/:sigla:', err);
    res.status(500).json({ error: 'Erro ao buscar valor CUB' });
  }
});

// ─── POST /api/cub/calcular ──────────────────────────────────
// Calcula o custo estimado da obra com base no CUB + BDI.
// Body: { sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano }
router.post('/calcular', autenticar, async (req, res) => {
  try {
    const { sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano } = req.body;

    if (!sigla || !estado || area == null || areaEquivalente == null || bdi == null || desonerado == null || !mes || !ano) {
      return res.status(400).json({
        error: 'Campos obrigatórios: sigla, estado, area, areaEquivalente, bdi, desonerado, mes, ano',
      });
    }

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    const projeto = await prisma.cubProjetoPadrao.findUnique({
      where: { codigo: sigla.toUpperCase() },
    });
    if (!projeto) {
      return res.status(404).json({ error: `Projeto-padrão "${sigla}" não encontrado` });
    }

    const valor = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado:          estado.toUpperCase(),
          mesReferencia:   mesRef,
          projetoPadraoId: projeto.id,
          desonerado:      Boolean(desonerado),
        },
      },
    });
    if (!valor) {
      return res.status(404).json({
        error: `CUB não disponível para ${sigla} / ${estado.toUpperCase()} / ${mes}/${ano}`,
      });
    }

    const cubUnitario   = toNum(valor.cubTotal);
    const areaCal       = parseFloat(areaEquivalente);
    // Normaliza BDI: aceita tanto 25 (%) quanto 0.25 (fração decimal)
    // Valores < 1 são tratados como fração e convertidos para percentual
    let bdiPct = parseFloat(bdi);
    if (bdiPct > 0 && bdiPct < 1) bdiPct = bdiPct * 100;

    if (isNaN(areaCal) || areaCal <= 0) {
      return res.status(400).json({ error: 'areaEquivalente deve ser um número positivo' });
    }
    if (isNaN(bdiPct) || bdiPct < 0 || bdiPct > 100) {
      return res.status(400).json({ error: 'BDI deve estar entre 0 e 100' });
    }

    // Decompõe o CUB total nas 4 composições proporcionalmente à área
    const mat  = toNum(valor.materiais);
    const mdo  = toNum(valor.maoDeObra);
    const desp = toNum(valor.despesasAdministrativas);
    const equi = toNum(valor.equipamentos);

    const materiaisTotal  = arredondar(mat  * areaCal);
    const maoDeObraTotal  = arredondar(mdo  * areaCal);
    const despesasTotal   = arredondar(desp * areaCal);
    const equipamentosTotal = arredondar(equi * areaCal);

    const subtotal  = arredondar(cubUnitario * areaCal);
    const bdiValor  = arredondar(subtotal * bdiPct / 100);
    const total     = arredondar(subtotal + bdiValor);

    res.json({
      materiais:       materiaisTotal,
      maoDeObra:       maoDeObraTotal,
      despesasAdm:     despesasTotal,
      equipamentos:    equipamentosTotal,
      subtotal,
      bdiValor,
      total,
      cubUtilizado:    cubUnitario,
      areaEquivalente: areaCal,
    });
  } catch (err) {
    console.error('[cub] calcular:', err);
    res.status(500).json({ error: 'Erro ao calcular estimativa CUB' });
  }
});

function arredondar(n) { return Math.round(n * 100) / 100; }

// ─── POST /api/cub/salvar-resultado ──────────────────────────
// Salva uma estimativa CUB em CalculadoraResultado.
// Body: { tipoObra, estado, sigla, areaM2, cubUnitario, fatorCorrecao,
//         valorEstimado, clienteId, orcamentoId, parametros }
router.post('/salvar-resultado', autenticar, async (req, res) => {
  try {
    const {
      tipoObra, estado, sigla, areaM2, cubUnitario,
      fatorCorrecao, valorEstimado, clienteId, orcamentoId, parametros,
    } = req.body;

    if (!tipoObra || !estado || areaM2 == null || cubUnitario == null || valorEstimado == null) {
      return res.status(400).json({
        error: 'Campos obrigatórios: tipoObra, estado, areaM2, cubUnitario, valorEstimado',
      });
    }

    const estadoValido = validarUf(estado);
    if (!estadoValido) {
      return res.status(400).json({ error: 'Estado (UF) inválido' });
    }

    // Valida tipoObra (valores permitidos em lib/config.js)
    if (!TIPOS_OBRA.includes(tipoObra)) {
      return res.status(400).json({ error: `tipoObra inválido. Use: ${TIPOS_OBRA.join(', ')}` });
    }

    const empresaId = req.empresa.empresaId;
    if (clienteId) {
      const clienteCheck = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId } });
      if (!clienteCheck) return res.status(403).json({ error: 'Acesso negado a este cliente' });
    }
    if (orcamentoId) {
      const orcCheck = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId } });
      if (!orcCheck) return res.status(403).json({ error: 'Acesso negado a este orçamento' });
    }

    let projetoPadraoId = null;
    if (sigla) {
      const projeto = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: sigla.toUpperCase() } });
      projetoPadraoId = projeto?.id ?? null;
    }

    const parametrosBase = parseJsonSeguro(parametros);
    const parametrosComEmpresa = { ...parametrosBase, empresaId };

    const resultado = await prisma.calculadoraResultado.create({
      data: {
        clienteId:       clienteId ?? null,
        tipoObra,
        estado:          estadoValido,
        projetoPadraoId,
        areaM2:          parseFloat(areaM2),
        cubUnitario:     parseFloat(cubUnitario),
        fatorCorrecao:   fatorCorrecao != null ? parseFloat(fatorCorrecao) : 1,
        valorEstimado:   parseFloat(valorEstimado),
        orcamentoId:     orcamentoId ?? null,
        parametros:      serializarJsonSeguro(parametrosComEmpresa),
      },
    });

    res.status(201).json({
      ...resultado,
      parametros:    parametrosComEmpresa,
      areaM2:        toNum(resultado.areaM2),
      cubUnitario:   toNum(resultado.cubUnitario),
      fatorCorrecao: toNum(resultado.fatorCorrecao),
      valorEstimado: toNum(resultado.valorEstimado),
    });
  } catch (err) {
    // Conflito de orcamentoId único
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Este orçamento já possui uma estimativa CUB salva' });
    }
    console.error('[cub] salvar-resultado:', err);
    res.status(500).json({ error: 'Erro ao salvar resultado' });
  }
});

// ─── GET /api/cub/estimativas ─────────────────────────────────
// Lista estimativas paramétricas de um cliente.
// Query: { clienteId: string }
router.get('/estimativas', autenticar, async (req, res) => {
  try {
    const { clienteId } = req.query;
    if (!clienteId) {
      return res.status(400).json({ error: 'clienteId é obrigatório' });
    }

    const empresaId = req.empresa.empresaId;
    const clienteCheck = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId } });
    if (!clienteCheck) return res.status(403).json({ error: 'Acesso negado a este cliente' });

    const registros = await prisma.calculadoraResultado.findMany({
      where:   { clienteId: String(clienteId) },
      include: { projetoPadrao: { select: { codigo: true, nome: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const resposta = registros.map(r => {
      // parametros é JSON serializado — fazemos parse seguro
      const p = parseJsonSeguro(r.parametros);
      const temParametros = Object.keys(p).length > 0;

      return {
        id:                 r.id,
        projetoPadraoSigla: r.projetoPadrao?.codigo ?? null,
        projetoPadraoNome:  r.projetoPadrao?.nome   ?? null,
        estado:             r.estado,
        mesReferencia:      typeof p.mes === 'number'     ? p.mes       : null,
        anoReferencia:      typeof p.ano === 'number'     ? p.ano       : null,
        desonerado:         typeof p.desonerado === 'boolean' ? p.desonerado : false,
        areaConstruida:     toNum(r.areaM2),
        areaEquivalente:    typeof p.areaEquivalente === 'number' ? p.areaEquivalente : null,
        bdi:                typeof p.bdi === 'number'     ? p.bdi       : null,
        cubUtilizado:       toNum(r.cubUnitario),
        subtotal:           typeof p.subtotal === 'number' ? p.subtotal  : null,
        bdiValor:           typeof p.bdiValor === 'number' ? p.bdiValor  : null,
        total:              toNum(r.valorEstimado),
        criadoEm:           r.createdAt,
        clienteId:          r.clienteId,
        parametros:         temParametros ? p : null,
      };
    });

    res.json(resposta);
  } catch (err) {
    console.error('[cub] estimativas GET:', err);
    res.status(500).json({ error: 'Erro ao buscar estimativas' });
  }
});

// ─── DELETE /api/cub/estimativas/:id ─────────────────────────
// Exclui uma estimativa paramétrica pelo id.
router.delete('/estimativas/:id', autenticar, async (req, res) => {
  try {
    const { id } = req.params;
    const empresaId = req.empresa.empresaId;

    const estimativa = await prisma.calculadoraResultado.findUnique({ where: { id } });
    if (!estimativa) {
      return res.status(404).json({ error: 'Estimativa não encontrada' });
    }

    if (estimativa.clienteId) {
      const clienteCheck = await prisma.cliente.findFirst({ where: { id: estimativa.clienteId, empresaId } });
      if (!clienteCheck) return res.status(403).json({ error: 'Acesso negado a esta estimativa' });
    } else if (estimativa.orcamentoId) {
      const orcCheck = await prisma.orcamento.findFirst({ where: { id: estimativa.orcamentoId, empresaId } });
      if (!orcCheck) return res.status(403).json({ error: 'Acesso negado a esta estimativa' });
    } else {
      const p = parseJsonSeguro(estimativa.parametros);
      if (p.empresaId !== empresaId && !req.empresa.isAdmin) {
        return res.status(403).json({ error: 'Acesso negado a esta estimativa' });
      }
    }

    await prisma.calculadoraResultado.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Estimativa não encontrada' });
    }
    console.error('[cub] estimativas DELETE:', err);
    res.status(500).json({ error: 'Erro ao excluir estimativa' });
  }
});

// ─── POST /api/cub/importar ──────────────────────────────────
// Importa valores CUB a partir do texto do Relatório 5.
// Body: { conteudo: string, estado?, mes?, ano?, desonerado? }
// Os campos opcionais sobrescrevem o que o parser detectar no texto.
router.post('/importar', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { conteudo, estado: estadoOverride, mes, ano, desonerado: desoneradoOverride } = req.body;

    if (!conteudo || typeof conteudo !== 'string' || conteudo.trim().length === 0) {
      return res.status(400).json({ error: 'Campo "conteudo" é obrigatório (texto do Relatório 5)' });
    }

    const dados = parseCub(conteudo);

    // Overrides opcionais
    if (estadoOverride) {
      const ufValida = validarUf(estadoOverride);
      if (!ufValida) return res.status(400).json({ error: 'Estado (UF) inválido' });
      dados.estado = ufValida;
    }
    if (mes && ano) {
      const d = mesAnoParaDate(mes, ano);
      if (!d) return res.status(400).json({ error: 'Mês ou ano inválidos' });
      dados.mesReferencia = d;
    }
    if (desoneradoOverride !== undefined) dados.desonerado = Boolean(desoneradoOverride);

    if (!dados.estado)        return res.status(422).json({ error: 'Estado (UF) não detectado no conteúdo' });
    const ufFinal = validarUf(dados.estado);
    if (!ufFinal)             return res.status(400).json({ error: 'Estado (UF) inválido' });
    dados.estado = ufFinal;
    if (!dados.mesReferencia) return res.status(422).json({ error: 'Mês/ano de referência não detectado' });
    if (dados.registros.length === 0) return res.status(422).json({ error: 'Nenhum dado de projeto encontrado no conteúdo' });

    await garantirProjetosPadrao(prisma);

    let inseridos = 0, atualizados = 0, ignorados = 0;
    const detalhes = [];

    for (const reg of dados.registros) {
      const projeto = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: reg.codigo } });

      if (!projeto) {
        ignorados++;
        detalhes.push({ codigo: reg.codigo, acao: 'ignorado', motivo: 'código não encontrado' });
        continue;
      }

      const chave = {
        estado:          dados.estado,
        mesReferencia:   dados.mesReferencia,
        projetoPadraoId: projeto.id,
        desonerado:      dados.desonerado,
      };

      const payload = {
        materiais:               reg.materiais,
        maoDeObra:               reg.maoDeObra,
        despesasAdministrativas: reg.despesasAdministrativas,
        equipamentos:            reg.equipamentos,
        cubTotal:                reg.cubTotal,
        fonte:                   dados.fonte,
      };

      const existente = await prisma.cubValor.findUnique({
        where: { estado_mesReferencia_projetoPadraoId_desonerado: chave },
      });

      if (existente) {
        await prisma.cubValor.update({ where: { id: existente.id }, data: payload });
        atualizados++;
        detalhes.push({ codigo: reg.codigo, acao: 'atualizado', cubTotal: reg.cubTotal });
      } else {
        await prisma.cubValor.create({ data: { ...chave, ...payload } });
        inseridos++;
        detalhes.push({ codigo: reg.codigo, acao: 'inserido', cubTotal: reg.cubTotal });
      }
    }

    res.status(200).json({
      estado:       dados.estado,
      mesReferencia: dados.mesReferencia,
      desonerado:   dados.desonerado,
      inseridos,
      atualizados,
      ignorados,
      detalhes,
    });
  } catch (err) {
    console.error('[cub] importar:', err);
    res.status(500).json({ error: 'Erro ao importar dados CUB' });
  }
});

// ─── POST /api/cub/upload-pdf ────────────────────────────────
// Recebe um arquivo PDF (Relatório 5), extrai o texto, faz upsert no banco
// e salva o arquivo em dados-cub/ESTADO/.
// Form-data: arquivo (PDF), estado, mes, ano, desonerado
router.post('/upload-pdf', autenticar, exigirAdmin, upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Arquivo PDF é obrigatório (campo "arquivo")' });
    }

    const { estado: estadoOverride, mes, ano, desonerado: desoneradoStr } = req.body;
    if (estadoOverride && !validarUf(estadoOverride)) {
      return res.status(400).json({ error: 'Estado (UF) inválido' });
    }

    // Extrai texto do buffer PDF
    const pdfData = await pdfParse(req.file.buffer);
    const texto   = pdfData.text;

    if (!texto || texto.trim().length === 0) {
      return res.status(422).json({ error: 'Não foi possível extrair texto do PDF' });
    }

    const dados = parseCub(texto);

    // Captura valores detectados pelo parser antes de aplicar overrides
    const estadoDetectado     = dados.estado;
    const desoneradoDetectado = dados.desonerado;
    const mesRefDetectado     = dados.mesReferencia;

    // Verifica divergência entre o conteúdo do PDF e os metadados informados pelo admin
    const forcarImportacao = req.body.forcarImportacao === 'true';
    if (!forcarImportacao && estadoOverride) {
      const desoneradoInformado = desoneradoStr === 'true';
      const divergencias = [];

      if (estadoDetectado && estadoDetectado !== estadoOverride.toUpperCase()) {
        divergencias.push('estado');
      }
      if (desoneradoDetectado !== undefined && desoneradoDetectado !== desoneradoInformado) {
        divergencias.push('desonerado');
      }

      if (divergencias.length > 0) {
        const modDetectada  = desoneradoDetectado ? 'Com desoneração' : 'Sem desoneração';
        const modInformada  = desoneradoInformado  ? 'Com desoneração' : 'Sem desoneração';
        const mesDetectado  = mesRefDetectado ? mesRefDetectado.getUTCMonth() + 1      : parseInt(mes, 10);
        const anoDetectado  = mesRefDetectado ? mesRefDetectado.getUTCFullYear()       : parseInt(ano, 10);

        return res.status(409).json({
          divergencia: true,
          detectado:   { estado: estadoDetectado, desonerado: desoneradoDetectado, mes: mesDetectado, ano: anoDetectado },
          informado:   { estado: estadoOverride.toUpperCase(), desonerado: desoneradoInformado, mes: parseInt(mes, 10), ano: parseInt(ano, 10) },
          mensagem:    `O PDF contém dados de ${estadoDetectado} / ${modDetectada}, mas você selecionou ${estadoOverride.toUpperCase()} / ${modInformada}.`,
        });
      }
    }

    // Overrides opcionais (mesmos do endpoint /importar)
    if (estadoOverride) dados.estado = validarUf(estadoOverride);
    if (mes && ano) {
      const d = mesAnoParaDate(mes, ano);
      if (!d) return res.status(400).json({ error: 'Mês ou ano inválidos' });
      dados.mesReferencia = d;
    }
    if (desoneradoStr !== undefined) dados.desonerado = desoneradoStr === 'true';

    if (!dados.estado)        return res.status(422).json({ error: 'Estado (UF) não detectado no PDF' });
    const ufPdfValida = validarUf(dados.estado);
    if (!ufPdfValida)         return res.status(400).json({ error: 'Estado (UF) inválido' });
    dados.estado = ufPdfValida;
    if (!dados.mesReferencia) return res.status(422).json({ error: 'Mês/ano de referência não detectado no PDF' });
    if (dados.registros.length === 0) return res.status(422).json({ error: 'Nenhum dado de projeto encontrado no PDF' });

    await garantirProjetosPadrao(prisma);

    // Upsert — mesmo padrão do endpoint /importar
    let inseridos = 0, atualizados = 0, ignorados = 0;
    const detalhes = [];

    for (const reg of dados.registros) {
      const projeto = await prisma.cubProjetoPadrao.findUnique({ where: { codigo: reg.codigo } });

      if (!projeto) {
        ignorados++;
        detalhes.push({ codigo: reg.codigo, acao: 'ignorado', motivo: 'código não encontrado' });
        continue;
      }

      const chave = {
        estado:          dados.estado,
        mesReferencia:   dados.mesReferencia,
        projetoPadraoId: projeto.id,
        desonerado:      dados.desonerado,
      };

      const payload = {
        materiais:               reg.materiais,
        maoDeObra:               reg.maoDeObra,
        despesasAdministrativas: reg.despesasAdministrativas,
        equipamentos:            reg.equipamentos,
        cubTotal:                reg.cubTotal,
        fonte:                   dados.fonte,
      };

      const existente = await prisma.cubValor.findUnique({
        where: { estado_mesReferencia_projetoPadraoId_desonerado: chave },
      });

      if (existente) {
        await prisma.cubValor.update({ where: { id: existente.id }, data: payload });
        atualizados++;
        detalhes.push({ codigo: reg.codigo, acao: 'atualizado', cubTotal: reg.cubTotal });
      } else {
        await prisma.cubValor.create({ data: { ...chave, ...payload } });
        inseridos++;
        detalhes.push({ codigo: reg.codigo, acao: 'inserido', cubTotal: reg.cubTotal });
      }
    }

    // Salva o PDF no disco apenas após upsert bem-sucedido
    const mesRef    = dados.mesReferencia;
    const anoNum    = mesRef.getUTCFullYear();
    const mesNum    = String(mesRef.getUTCMonth() + 1).padStart(2, '0');
    const modalidade = dados.desonerado ? 'com-desoneracao' : 'sem-desoneracao';
    const nomeArquivo = `${anoNum}-${mesNum}-${dados.estado}-${modalidade}.pdf`;

    const { pastaEstado: pastaBase, caminho: caminhoArquivo } = resolverCaminhoPdfSeguro(dados.estado, nomeArquivo);
    fs.mkdirSync(pastaBase, { recursive: true });
    fs.writeFileSync(caminhoArquivo, req.file.buffer);

    res.status(200).json({
      estado:        dados.estado,
      mesReferencia: dados.mesReferencia,
      desonerado:    dados.desonerado,
      inseridos,
      atualizados,
      ignorados,
      detalhes,
      arquivoSalvo:  nomeArquivo,
    });
  } catch (err) {
    console.error('[cub] upload-pdf:', err);
    // Erro específico do fileFilter do multer
    if (err.message === 'Apenas arquivos PDF são aceitos') {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Erro ao processar PDF' });
  }
});

// ─── GET /api/cub/arquivo-pdf ────────────────────────────────
// Serve o arquivo PDF de um relatório importado.
// Query: estado, mes, ano, desonerado (todos obrigatórios)
router.get('/arquivo-pdf', (req, res) => {
  const { estado, mes, ano, desonerado } = req.query;

  if (!estado || !mes || !ano || desonerado === undefined) {
    return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, mes, ano, desonerado' });
  }

  const estadoUpper = validarUf(String(estado));
  if (!estadoUpper) {
    return res.status(400).json({ error: 'Estado (UF) inválido' });
  }

  const mesRef = mesAnoParaDate(mes, ano);
  if (!mesRef) {
    return res.status(400).json({ error: 'Mês ou ano inválidos' });
  }

  const desoneradoStr = String(desonerado);
  if (desoneradoStr !== 'true' && desoneradoStr !== 'false') {
    return res.status(400).json({ error: 'Parâmetro "desonerado" deve ser true ou false' });
  }

  const modalidade = desoneradoStr === 'true' ? 'com-desoneracao' : 'sem-desoneracao';
  const anoNum     = mesRef.getUTCFullYear();
  const mesNum     = mesRef.getUTCMonth() + 1;
  const mesComZero = String(mesNum).padStart(2, '0');
  const mesSemZero = String(mesNum);

  let candidatos;
  try {
    // Tenta as duas variações de formato do mês (com e sem zero à esquerda)
    candidatos = [
      resolverCaminhoPdfSeguro(estadoUpper, `${anoNum}-${mesComZero}-${estadoUpper}-${modalidade}.pdf`).caminho,
      resolverCaminhoPdfSeguro(estadoUpper, `${anoNum}-${mesSemZero}-${estadoUpper}-${modalidade}.pdf`).caminho,
    ];
  } catch {
    return res.status(400).json({ error: 'Parâmetros de arquivo inválidos' });
  }

  const encontrado = candidatos.find(c => fs.existsSync(c));

  if (!encontrado) {
    return res.status(404).json({ error: 'Arquivo PDF não encontrado' });
  }

  const nomeArquivo = path.basename(encontrado);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${nomeArquivo}"`);
  res.sendFile(encontrado, err => {
    if (err && !res.headersSent) {
      console.error('[cub] arquivo-pdf sendFile error:', err);
      res.status(500).json({ error: 'Erro ao enviar arquivo PDF' });
    }
  });
});

// ─── DELETE /api/cub/registros ───────────────────────────────
// Deleta todos os CubValor de uma combinação estado+período+modalidade e o arquivo PDF.
// Query: estado, mes, ano, desonerado (todos obrigatórios)
router.delete('/registros', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { estado, mes, ano, desonerado } = req.query;

    if (!estado || !mes || !ano || desonerado === undefined) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios: estado, mes, ano, desonerado' });
    }

    const estadoUpper = validarUf(String(estado));
    if (!estadoUpper) return res.status(400).json({ error: 'Estado (UF) inválido' });

    const mesRef = mesAnoParaDate(mes, ano);
    if (!mesRef) return res.status(400).json({ error: 'Mês ou ano inválidos' });

    const desoneradoStr = String(desonerado);
    if (desoneradoStr !== 'true' && desoneradoStr !== 'false') {
      return res.status(400).json({ error: 'Parâmetro "desonerado" deve ser true ou false' });
    }
    const desoneradoBool = desoneradoStr === 'true';

    // Remove registros do banco
    const resultado = await prisma.cubValor.deleteMany({
      where: { estado: estadoUpper, mesReferencia: mesRef, desonerado: desoneradoBool },
    });

    // Remove arquivo PDF se existir
    const modalidade  = desoneradoBool ? 'com-desoneracao' : 'sem-desoneracao';
    const anoNum      = mesRef.getUTCFullYear();
    const mesStr      = String(mesRef.getUTCMonth() + 1).padStart(2, '0');
    const nomeArquivo = `${anoNum}-${mesStr}-${estadoUpper}-${modalidade}.pdf`;
    const { caminho } = resolverCaminhoPdfSeguro(estadoUpper, nomeArquivo);

    let arquivoDeletado = false;
    if (fs.existsSync(caminho)) {
      fs.unlinkSync(caminho);
      arquivoDeletado = true;
    }

    res.json({ deletados: resultado.count, arquivoDeletado });
  } catch (err) {
    console.error('[cub] deletar-registros:', err);
    res.status(500).json({ error: 'Erro ao deletar registros' });
  }
});

// ─── POST /api/cub/importar-pacote ───────────────────────────
// Importa um pacote aberto orcalivre-cub v1 (.json ou .json.gz) em segundos.
// Suporta multipart (campo "arquivo") ou JSON direto no corpo.
router.post(
  '/importar-pacote',
  autenticar,
  exigirAdmin,
  (req, res, next) => {
    if (req.is('multipart/form-data')) {
      uploadPacote.single('arquivo')(req, res, (err) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'Erro no upload do pacote CUB' });
        }
        next();
      });
    } else {
      next();
    }
  },
  async (req, res) => {
    try {
      let pacoteBruto;
      if (req.file) {
        pacoteBruto = descompactarEParsearJson(req.file.buffer);
      } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        pacoteBruto = req.body;
      } else {
        return res.status(400).json({
          error: 'Envie um pacote (.json ou .json.gz) no campo "arquivo" ou no corpo JSON.',
        });
      }

      if (pacoteBruto && pacoteBruto.format === CUB_INSUMOS_FORMAT) {
        const validacaoIns = validarPacoteCubInsumos(pacoteBruto);
        if (!validacaoIns.valido) {
          return res.status(400).json({
            error: `Pacote de insumos CUB inválido: ${validacaoIns.erros.slice(0, 5).join('; ')}`,
            erros: validacaoIns.erros,
          });
        }
        const resumoIns = await importarPacoteCubInsumos(prisma, validacaoIns.pacoteNormalizado.tabelas);
        return res.status(200).json({ format: CUB_INSUMOS_FORMAT, ...resumoIns });
      }

      const validacao = validarPacoteCub(pacoteBruto);
      if (!validacao.valido) {
        return res.status(400).json({
          error: `Pacote CUB inválido: ${validacao.erros.slice(0, 5).join('; ')}`,
          erros: validacao.erros,
        });
      }

      const resumo = await importarTabelasCub(prisma, validacao.pacoteNormalizado.tabelas);
      res.status(200).json(resumo);
    } catch (err) {
      console.error('[cub] importar-pacote:', err);
      res.status(400).json({ error: err.message || 'Erro ao importar pacote CUB' });
    }
  }
);

// ─── POST /api/cub/manual ────────────────────────────────────
// Cadastro/edição manual de valores CUB por UF, mês/ano e modalidade.
// Body: { estado, mes, ano, desonerado, fonte?, valores: [{ codigo, materiais, maoDeObra, despesasAdministrativas, equipamentos, cubTotal? }] }
router.post('/manual', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { estado, mes, ano, desonerado, fonte, valores } = req.body;

    const estadoValido = validarUf(estado);
    if (!estadoValido) {
      return res.status(400).json({ error: 'Estado (UF) inválido' });
    }

    const mesNum = parseInt(mes, 10);
    const anoNum = parseInt(ano, 10);
    if (!mesAnoParaDate(mesNum, anoNum)) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }

    if (typeof desonerado !== 'boolean') {
      return res.status(400).json({ error: 'Campo "desonerado" deve ser boolean' });
    }

    if (!Array.isArray(valores) || valores.length === 0) {
      return res.status(400).json({ error: 'Informe pelo menos um projeto-padrão com valores CUB' });
    }

    const valoresNormalizados = [];
    for (let i = 0; i < valores.length; i++) {
      const item = valores[i];
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ error: `Item inválido na posição ${i}` });
      }
      const codigo = item.codigo ? String(item.codigo).trim().toUpperCase() : '';
      if (!codigo) {
        return res.status(400).json({ error: `Código do projeto-padrão é obrigatório na posição ${i}` });
      }

      const materiais = Number(item.materiais ?? 0);
      const maoDeObra = Number(item.maoDeObra ?? 0);
      const despesasAdministrativas = Number(item.despesasAdministrativas ?? 0);
      const equipamentos = Number(item.equipamentos ?? 0);

      for (const [campo, num] of [
        ['materiais', materiais],
        ['maoDeObra', maoDeObra],
        ['despesasAdministrativas', despesasAdministrativas],
        ['equipamentos', equipamentos],
      ]) {
        if (!Number.isFinite(num) || num < 0) {
          return res.status(400).json({ error: `${codigo}: "${campo}" deve ser um número >= 0` });
        }
      }

      const soma = round2(materiais + maoDeObra + despesasAdministrativas + equipamentos);
      let cubTotal = soma;
      if (soma === 0 && item.cubTotal !== undefined && item.cubTotal !== null && item.cubTotal !== '') {
        const totalInformado = Number(item.cubTotal);
        if (!Number.isFinite(totalInformado) || totalInformado < 0) {
          return res.status(400).json({ error: `${codigo}: "cubTotal" deve ser um número >= 0` });
        }
        cubTotal = round2(totalInformado);
      }

      if (cubTotal === 0) continue;

      valoresNormalizados.push({
        codigo,
        materiais: round2(materiais),
        maoDeObra: round2(maoDeObra),
        despesasAdministrativas: round2(despesasAdministrativas),
        equipamentos: round2(equipamentos),
        cubTotal,
      });
    }

    if (valoresNormalizados.length === 0) {
      return res.status(400).json({ error: 'Preencha ao menos um valor maior que zero' });
    }

    const resumo = await importarTabelasCub(prisma, [
      {
        estado: estadoValido,
        mes: mesNum,
        ano: anoNum,
        desonerado,
        fonte: typeof fonte === 'string' && fonte.trim() ? fonte.trim() : 'MANUAL',
        valores: valoresNormalizados,
      },
    ]);

    res.status(200).json({
      estado: estadoValido,
      mes: mesNum,
      ano: anoNum,
      desonerado,
      inseridos: resumo.inseridos,
      atualizados: resumo.atualizados,
      ignorados: resumo.ignorados,
    });
  } catch (err) {
    console.error('[cub] manual:', err);
    res.status(500).json({ error: 'Erro ao salvar valores CUB manuais' });
  }
});

// ─── GET /api/cub/releases-disponiveis ───────────────────────
// Consulta pacotes CUB publicados nas Releases oficiais do GitHub.
router.get('/releases-disponiveis', autenticar, async (req, res) => {
  try {
    const forcarAtualizacao = req.query.refresh === 'true';
    const [releasesBrutas, periodosDb] = await Promise.all([
      buscarReleasesGithub({ forcarAtualizacao }),
      prisma.cubValor.groupBy({ by: ['mesReferencia'] }),
    ]);

    const periodosSet = new Set(
      periodosDb.map((g) => {
        const d = new Date(g.mesReferencia);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      })
    );

    const assets = extrairAssetsCub(releasesBrutas).map((asset) => {
      const chave = asset.ano && asset.mes
        ? `${asset.ano}-${String(asset.mes).padStart(2, '0')}`
        : null;
      return {
        ...asset,
        jaImportada: chave ? periodosSet.has(chave) : false,
      };
    });

    res.json({ releases: assets });
  } catch (err) {
    console.error('[cub] releases-disponiveis:', err.message);
    res.status(err.status || 503).json({
      error: err.message || 'Não foi possível consultar as Releases do GitHub.',
      offline: Boolean(err.offline),
      releases: [],
    });
  }
});

// ─── POST /api/cub/importar-github ───────────────────────────
// Baixa um pacote CUB oficial das Releases do GitHub (anti-SSRF) e importa no banco.
router.post('/importar-github', autenticar, exigirAdmin, async (req, res) => {
  let downloadUrl;
  try {
    downloadUrl = validarUrlDownloadGithub(req.body?.downloadUrl);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  const uploadDir = resolverUploadTempDir();
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  const ext = downloadUrl.toLowerCase().endsWith('.gz') ? '.json.gz' : '.json';
  const caminhoTemp = path.join(uploadDir, `cub_gh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);

  try {
    await baixarArquivoGithub(downloadUrl, caminhoTemp, {
      maxBytes: 20 * 1024 * 1024,
    });

    const buffer = fs.readFileSync(caminhoTemp);
    const pacoteBruto = descompactarEParsearJson(buffer);
    const validacao = validarPacoteCub(pacoteBruto);
    if (!validacao.valido) {
      return res.status(400).json({
        error: `Pacote CUB inválido: ${validacao.erros.slice(0, 5).join('; ')}`,
        erros: validacao.erros,
      });
    }

    const resumo = await importarTabelasCub(prisma, validacao.pacoteNormalizado.tabelas);
    res.status(200).json(resumo);
  } catch (err) {
    console.error('[cub] importar-github:', err);
    res.status(err.status || 500).json({
      error: err.message || 'Erro ao baixar ou importar pacote CUB do GitHub.',
      offline: Boolean(err.offline),
    });
  } finally {
    if (fs.existsSync(caminhoTemp)) {
      try { fs.unlinkSync(caminhoTemp); } catch { /* ignora erro de limpeza */ }
    }
  }
});

// ─── GET /api/cub/exportar-pacote ────────────────────────────
// Exporta os valores CUB do banco no formato aberto orcalivre-cub v1.
router.get('/exportar-pacote', autenticar, exigirAdmin, async (req, res) => {
  try {
    const { estado, mes, ano, desonerado } = req.query;
    if (estado && !validarUf(String(estado))) {
      return res.status(400).json({ error: 'Estado (UF) inválido' });
    }
    if ((mes || ano) && !mesAnoParaDate(mes, ano)) {
      return res.status(400).json({ error: 'Mês ou ano inválidos' });
    }
    const pacote = await exportarPacoteCub(prisma, { estado, mes, ano, desonerado });

    let anoArquivo = ano ? parseInt(ano, 10) : null;
    let mesArquivo = mes ? parseInt(mes, 10) : null;
    if ((!anoArquivo || !mesArquivo) && pacote.tabelas.length > 0) {
      const maisRecente = [...pacote.tabelas].sort((a, b) => (b.ano - a.ano) || (b.mes - a.mes))[0];
      anoArquivo = maisRecente.ano;
      mesArquivo = maisRecente.mes;
    }
    if (!anoArquivo || !mesArquivo) {
      const agora = new Date();
      anoArquivo = agora.getUTCFullYear();
      mesArquivo = agora.getUTCMonth() + 1;
    }
    const nomeArquivo = `cub-${anoArquivo}-${String(mesArquivo).padStart(2, '0')}.json`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
    res.send(JSON.stringify(pacote, null, 2));
  } catch (err) {
    console.error('[cub] exportar-pacote:', err);
    res.status(500).json({ error: 'Erro ao exportar pacote CUB' });
  }
});

// ─── GET /api/cub/status-base-historica ──────────────────────
// Retorna cobertura local (CUB e 29 Insumos) + verifica silenciosamente o manifesto na Release dados-cub.
function fmtDateAnoMes(d) {
  if (!d) return null;
  const dt = new Date(d);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

let sincronizacaoCubEmAndamento = false;

function enviarSseCub(res, evento, dados) {
  res.write(`event: ${evento}\n`);
  res.write(`data: ${JSON.stringify(dados)}\n\n`);
}

function verificarSha256Arquivo(caminho, sha256Esperado) {
  if (!sha256Esperado) return true;
  const buf = fs.readFileSync(caminho);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  return hash.toLowerCase() === sha256Esperado.toLowerCase();
}

router.get('/status-base-historica', autenticar, async (req, res) => {
  try {
    const forcarRefresh = req.query.refresh === 'true';

    const [
      totalCub,
      totalInsumos,
      aggCub,
      aggInsumos,
      ufsCubGroups,
      ufsInsumosGroups,
      manifestoResp,
    ] = await Promise.all([
      prisma.cubValor.count(),
      prisma.cubInsumoPreco.count(),
      prisma.cubValor.aggregate({ _min: { mesReferencia: true }, _max: { mesReferencia: true } }),
      prisma.cubInsumoPreco.aggregate({ _min: { mesReferencia: true }, _max: { mesReferencia: true } }),
      prisma.cubValor.groupBy({ by: ['estado'] }),
      prisma.cubInsumoPreco.groupBy({ by: ['estado'] }),
      buscarManifestoCubGithub({ forcarAtualizacao: forcarRefresh }),
    ]);

    const primeiroMesCub = fmtDateAnoMes(aggCub._min.mesReferencia);
    const ultimoMesCub = fmtDateAnoMes(aggCub._max.mesReferencia);
    const primeiroMesIns = fmtDateAnoMes(aggInsumos._min.mesReferencia);
    const ultimoMesIns = fmtDateAnoMes(aggInsumos._max.mesReferencia);

    const primeiroMes = [primeiroMesCub, primeiroMesIns].filter(Boolean).sort()[0] || null;
    const ultimoMesLocal = [ultimoMesCub, ultimoMesIns].filter(Boolean).sort().slice(-1)[0] || null;

    const possuiHistorico = Boolean(totalCub >= 1000 && totalInsumos >= 1000);
    const validMan = manifestoResp.ok ? validarManifestoCub(manifestoResp.manifesto) : { valido: false };
    const manifesto = validMan.valido ? validMan.manifestoNormalizado : null;

    const ultimoMesRemoto = manifesto?.ultimoMesGlobal || null;
    const haAtualizacaoDisponivel = Boolean(
      manifesto &&
      ultimoMesRemoto &&
      (!possuiHistorico || !ultimoMesLocal || ultimoMesRemoto > ultimoMesLocal)
    );

    const tipoSyncRecomendado = possuiHistorico ? 'incremental' : 'completo';

    res.json({
      local: {
        totalCub,
        totalInsumos,
        totalUfsCub: ufsCubGroups.length,
        totalUfsInsumos: ufsInsumosGroups.length,
        primeiroMes,
        ultimoMes: ultimoMesLocal,
        ultimoMesCub,
        ultimoMesInsumos: ultimoMesIns,
      },
      remoto: {
        disponivel: Boolean(manifesto),
        offline: Boolean(manifestoResp.offline),
        ultimaAtualizacao: manifesto?.ultimaAtualizacao || null,
        ultimoMesGlobal: ultimoMesRemoto,
        pacotes: manifesto?.pacotes || null,
      },
      possuiHistorico,
      haAtualizacaoDisponivel,
      tipoSyncRecomendado,
    });
  } catch (err) {
    console.error('[cub] status-base-historica:', err);
    res.status(500).json({ error: 'Erro ao consultar status da base histórica CUB' });
  }
});

// ─── POST /api/cub/sincronizar-github ────────────────────────
// Sincronização 1-clique (SSE) com a Release fixa `dados-cub`.
// Baixa pacotes completos na 1ª vez (~4 MB) ou apenas incrementais anuais (~150 KB) nas próximas.
router.post('/sincronizar-github', autenticar, exigirAdmin, async (req, res) => {
  if (sincronizacaoCubEmAndamento) {
    return res.status(409).json({ error: 'Já existe uma sincronização CUB em andamento. Aguarde a conclusão.' });
  }

  sincronizacaoCubEmAndamento = true;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const uploadDir = resolverUploadTempDir();
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  const arquivosTemp = [];

  try {
    enviarSseCub(res, 'progresso', {
      etapa: 'manifesto',
      percentual: 3,
      mensagem: 'Consultando manifesto oficial da base histórica CUB...',
    });

    const manifestResp = await buscarManifestoCubGithub({ forcarAtualizacao: true });
    if (!manifestResp.ok || !manifestResp.manifesto) {
      throw new Error('Não foi possível acessar a base histórica CUB no GitHub. Verifique sua conexão com a internet.');
    }

    const validMan = validarManifestoCub(manifestResp.manifesto);
    if (!validMan.valido) {
      throw new Error(`Manifesto CUB inválido: ${validMan.erros.slice(0, 3).join('; ')}`);
    }
    const manifesto = validMan.manifestoNormalizado;

    const modoReq = req.body?.modo || 'auto';
    const [totalCub, totalInsumos, aggCub] = await Promise.all([
      prisma.cubValor.count(),
      prisma.cubInsumoPreco.count(),
      prisma.cubValor.aggregate({ _max: { mesReferencia: true } }),
    ]);

    const temHistoricoLocal = totalCub >= 1000 && totalInsumos >= 1000;
    const usarCompleto = modoReq === 'completo' || !temHistoricoLocal;

    const anoAtual = new Date().getUTCFullYear();
    const anoMaxLocal = aggCub._max.mesReferencia
      ? new Date(aggCub._max.mesReferencia).getUTCFullYear()
      : anoAtual;

    let pacotesCub = [];
    let pacotesIns = [];

    if (usarCompleto) {
      if (manifesto.pacotes.cubHistorico) pacotesCub = [manifesto.pacotes.cubHistorico];
      if (manifesto.pacotes.insumosHistorico) pacotesIns = [manifesto.pacotes.insumosHistorico];
    } else {
      const anoCorte = Math.min(anoMaxLocal, anoAtual);
      pacotesCub = (manifesto.pacotes.cubAnuais || []).filter((p) => Number(p.ano) >= anoCorte);
      pacotesIns = (manifesto.pacotes.insumosAnuais || []).filter((p) => Number(p.ano) >= anoCorte);
      if (pacotesCub.length === 0 && manifesto.pacotes.cubHistorico) pacotesCub = [manifesto.pacotes.cubHistorico];
      if (pacotesIns.length === 0 && manifesto.pacotes.insumosHistorico) pacotesIns = [manifesto.pacotes.insumosHistorico];
    }

    const resultado = {
      modo: usarCompleto ? 'completo' : 'incremental',
      cub: { tabelas: 0, inseridos: 0, atualizados: 0, ignorados: 0 },
      insumos: { tabelas: 0, inseridos: 0, atualizados: 0, ignorados: 0 },
      ultimoMesGlobal: manifesto.ultimoMesGlobal,
    };

    // 1. Baixar e importar CUB
    for (let i = 0; i < pacotesCub.length; i++) {
      const meta = pacotesCub[i];
      const urlValidada = validarUrlDadosCubGithub(meta.url);
      const tmpPath = path.join(uploadDir, `sync_cub_${Date.now()}_${i}_${crypto.randomBytes(3).toString('hex')}.json.gz`);
      arquivosTemp.push(tmpPath);

      enviarSseCub(res, 'progresso', {
        etapa: 'baixando-cub',
        percentual: 10,
        mensagem: `Baixando ${meta.arquivo}...`,
      });
      await baixarArquivoGithub(urlValidada, tmpPath, { maxBytes: 50 * 1024 * 1024 });

      if (!verificarSha256Arquivo(tmpPath, meta.sha256)) {
        throw new Error(`Falha na verificação de integridade SHA-256 de ${meta.arquivo}`);
      }

      const bruto = descompactarEParsearJson(fs.readFileSync(tmpPath));
      const val = validarPacoteCub(bruto);
      if (!val.valido) {
        throw new Error(`Pacote ${meta.arquivo} inválido: ${val.erros.slice(0, 3).join('; ')}`);
      }

      const resImp = await importarTabelasCub(prisma, val.pacoteNormalizado.tabelas, {
        onProgress: (pct, msg) => {
          enviarSseCub(res, 'progresso', {
            etapa: 'importando-cub',
            percentual: 20 + Math.round((pct / 100) * 35),
            mensagem: msg,
          });
        },
      });
      resultado.cub.tabelas += resImp.totalTabelas;
      resultado.cub.inseridos += resImp.inseridos;
      resultado.cub.atualizados += resImp.atualizados;
      resultado.cub.ignorados += resImp.ignorados;
    }

    // 2. Baixar e importar 29 Insumos
    for (let i = 0; i < pacotesIns.length; i++) {
      const meta = pacotesIns[i];
      const urlValidada = validarUrlDadosCubGithub(meta.url);
      const tmpPath = path.join(uploadDir, `sync_ins_${Date.now()}_${i}_${crypto.randomBytes(3).toString('hex')}.json.gz`);
      arquivosTemp.push(tmpPath);

      enviarSseCub(res, 'progresso', {
        etapa: 'baixando-insumos',
        percentual: 58,
        mensagem: `Baixando ${meta.arquivo}...`,
      });
      await baixarArquivoGithub(urlValidada, tmpPath, { maxBytes: 50 * 1024 * 1024 });

      if (!verificarSha256Arquivo(tmpPath, meta.sha256)) {
        throw new Error(`Falha na verificação de integridade SHA-256 de ${meta.arquivo}`);
      }

      const bruto = descompactarEParsearJson(fs.readFileSync(tmpPath));
      const val = validarPacoteCubInsumos(bruto);
      if (!val.valido) {
        throw new Error(`Pacote ${meta.arquivo} inválido: ${val.erros.slice(0, 3).join('; ')}`);
      }

      const resImp = await importarPacoteCubInsumos(prisma, val.pacoteNormalizado.tabelas, {
        onProgress: (pct, msg) => {
          enviarSseCub(res, 'progresso', {
            etapa: 'importando-insumos',
            percentual: 65 + Math.round((pct / 100) * 33),
            mensagem: msg,
          });
        },
      });
      resultado.insumos.tabelas += resImp.totalTabelas;
      resultado.insumos.inseridos += resImp.inseridos;
      resultado.insumos.atualizados += resImp.atualizados;
      resultado.insumos.ignorados += resImp.ignorados;
    }

    enviarSseCub(res, 'progresso', {
      etapa: 'concluido',
      percentual: 100,
      mensagem: 'Base histórica CUB & 29 Insumos sincronizada com sucesso!',
    });
    enviarSseCub(res, 'concluido', resultado);
    res.end();
  } catch (err) {
    console.error('[cub] sincronizar-github:', err);
    enviarSseCub(res, 'erro', {
      mensagem: err.message || 'Erro ao sincronizar base histórica CUB.',
    });
    res.end();
  } finally {
    sincronizacaoCubEmAndamento = false;
    for (const f of arquivosTemp) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch { /* ignora erro de limpeza */ }
      }
    }
  }
});

// ─── GET /api/cub/estados-disponiveis ────────────────────────
// Lista estados e períodos que têm dados importados no banco.
// Quando ?paginado=true, retorna resposta paginada e filtrável (Admin CUB).
// Sem ?paginado=true, mantém retorno em array para compatibilidade com a Calculadora CUB.
router.get('/estados-disponiveis', async (req, res) => {
  try {
    // Agrupa por estado + mesReferencia + desonerado
    const grupos = await prisma.cubValor.groupBy({
      by:      ['estado', 'mesReferencia', 'desonerado'],
      _count:  { id: true },
      orderBy: [{ estado: 'asc' }, { mesReferencia: 'desc' }],
    });

    const mapeados = grupos.map(g => ({
      estado:        g.estado,
      mesReferencia: g.mesReferencia,
      desonerado:    g.desonerado,
      totalProjetos: g._count.id,
    }));

    if (String(req.query.paginado || '').toLowerCase() !== 'true') {
      return res.json(mapeados);
    }

    const estadosSet = new Set();
    const anosSet = new Set();
    for (const item of mapeados) {
      estadosSet.add(item.estado);
      const ano = new Date(item.mesReferencia).getUTCFullYear();
      if (Number.isInteger(ano)) anosSet.add(ano);
    }
    const estadosDisponiveis = Array.from(estadosSet).sort((a, b) => a.localeCompare(b));
    const anosDisponiveis = Array.from(anosSet).sort((a, b) => b - a);

    const estadoFiltro = typeof req.query.estado === 'string' ? req.query.estado.trim().toUpperCase() : '';
    const anoFiltroRaw = typeof req.query.ano === 'string' ? req.query.ano.trim() : '';
    const anoFiltroNum = /^\d{4}$/.test(anoFiltroRaw) ? Number(anoFiltroRaw) : null;
    const desonFiltroRaw = typeof req.query.desonerado === 'string' ? req.query.desonerado.trim().toLowerCase() : '';
    const desonFiltro = desonFiltroRaw === 'true' ? true : desonFiltroRaw === 'false' ? false : null;

    const filtrados = mapeados.filter(item => {
      if (estadoFiltro && /^[A-Z]{2}$/.test(estadoFiltro) && item.estado !== estadoFiltro) {
        return false;
      }
      if (anoFiltroNum !== null && new Date(item.mesReferencia).getUTCFullYear() !== anoFiltroNum) {
        return false;
      }
      if (desonFiltro !== null && item.desonerado !== desonFiltro) {
        return false;
      }
      return true;
    });

    const limitRaw = parseInt(String(req.query.limit ?? '25'), 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 25;
    const total = filtrados.length;
    const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

    const pageRaw = parseInt(String(req.query.page ?? '1'), 10);
    const page = Number.isFinite(pageRaw) ? Math.min(totalPages, Math.max(1, pageRaw)) : 1;
    const start = (page - 1) * limit;
    const itens = filtrados.slice(start, start + limit);

    return res.json({
      itens,
      total,
      page,
      limit,
      totalPages,
      estadosDisponiveis,
      anosDisponiveis,
    });
  } catch (err) {
    console.error('[cub] estados-disponiveis:', err);
    res.status(500).json({ error: 'Erro ao listar estados disponíveis' });
  }
});

module.exports = router;
