'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

// Banco SQLite temporário isolado ANTES de carregar lib/config e lib/prisma
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa7-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
const tmpAutoBackupDir = path.join(tmpDir, 'backups-auto');
const tmpSettingsPath = path.join(tmpDir, 'desktop-settings.json');
fs.mkdirSync(tmpAutoBackupDir, { recursive: true });
fs.writeFileSync(
  tmpSettingsPath,
  JSON.stringify({
    autoBackupEnabled: true,
    autoBackupRetention: 5,
    autoBackupDir: tmpAutoBackupDir,
  }),
  'utf8'
);

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.DESKTOP_SETTINGS_PATH = tmpSettingsPath;

const prisma = require('../lib/prisma');
const app = require('../server');
const { version: BACKEND_VERSION } = require('../package.json');
const {
  ALLOWED_DOWNLOAD_PREFIX,
  limparCacheAtualizacaoApp,
  compararVersoesSemver,
  validarUrlInstaladorGithub,
  buscarUltimaReleaseApp,
} = require('../lib/githubReleases');

function requestApp(server, { method = 'GET', urlPath, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // resposta não JSON
          }
          resolve({ status: res.statusCode, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('Etapa 7 — Desktop Confiável (Auto-Backup, Versão e Atualizações)', () => {
  let instancia;

  beforeAll(async () => {
    instancia = await app.iniciarServidor({ port: 0, host: '127.0.0.1' });
  });

  afterAll(async () => {
    if (instancia?.close) {
      await instancia.close();
    } else {
      await prisma.disconnectPrisma();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    limparCacheAtualizacaoApp();
  });

  test('GET /health e GET /api/config retornam versão dinâmica do package.json', async () => {
    const pkgVersion = require('../package.json').version;
    expect(BACKEND_VERSION).toBe(pkgVersion);

    const health = await requestApp(instancia.server, { urlPath: '/health' });
    expect(health.status).toBe(200);
    expect(health.json.status).toBe('ok');
    expect(health.json.version).toBe(pkgVersion);

    const cfg = await requestApp(instancia.server, { urlPath: '/api/config' });
    expect(cfg.status).toBe(200);
    expect(cfg.json.version).toBe(pkgVersion);
  });

  test('compararVersoesSemver e validarUrlInstaladorGithub (anti-SSRF)', () => {
    expect(compararVersoesSemver('1.2.0', '1.1.0')).toBe(1);
    expect(compararVersoesSemver('v1.1.1', '1.1.0')).toBe(1);
    expect(compararVersoesSemver('1.1.0', '1.1.0')).toBe(0);
    expect(compararVersoesSemver('1.0.9', '1.1.0')).toBe(-1);
    expect(compararVersoesSemver('1.2.0', '1.2.0-beta.1')).toBe(1);
    expect(compararVersoesSemver('1.2.0-beta.1', '1.2.0')).toBe(-1);

    const urlOk = `${ALLOWED_DOWNLOAD_PREFIX}v1.2.0/OrcaLivre-Setup-1.2.0.exe`;
    expect(validarUrlInstaladorGithub(urlOk)).toBe(urlOk);

    expect(() =>
      validarUrlInstaladorGithub(`${ALLOWED_DOWNLOAD_PREFIX}v1.2.0/orcalivre-sinapi-2026-11.json.gz`)
    ).toThrow(/\.exe/i);
    expect(() =>
      validarUrlInstaladorGithub('https://evil.com/joaopaulo-rds/orcalivre/releases/download/v1.2.0/OrcaLivre-Setup-1.2.0.exe')
    ).toThrow();
    expect(() =>
      validarUrlInstaladorGithub('http://github.com/joaopaulo-rds/orcalivre/releases/download/v1.2.0/OrcaLivre-Setup-1.2.0.exe')
    ).toThrow();
  });

  test('buscarUltimaReleaseApp detecta nova versão, versão atualizada e modo offline silencioso', async () => {
    const releaseFutura = {
      tag_name: 'v1.2.0',
      name: 'OrçaLivre v1.2.0',
      body: 'Novidades: Boletim de Medição e Modo Dark.',
      published_at: '2027-01-10T12:00:00Z',
      html_url: 'https://github.com/joaopaulo-rds/orcalivre/releases/tag/v1.2.0',
      assets: [
        {
          name: 'OrcaLivre-Setup-1.2.0.exe',
          size: 85 * 1024 * 1024,
          browser_download_url: `${ALLOWED_DOWNLOAD_PREFIX}v1.2.0/OrcaLivre-Setup-1.2.0.exe`,
        },
      ],
    };

    const resNova = await buscarUltimaReleaseApp({
      versaoAtual: '1.1.0',
      forcarAtualizacao: true,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => releaseFutura }),
    });
    expect(resNova.ok).toBe(true);
    expect(resNova.temAtualizacao).toBe(true);
    expect(resNova.versaoMaisRecente).toBe('1.2.0');
    expect(resNova.instalador?.nome).toBe('OrcaLivre-Setup-1.2.0.exe');

    const resIgual = await buscarUltimaReleaseApp({
      versaoAtual: '1.2.0',
      forcarAtualizacao: true,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => releaseFutura }),
    });
    expect(resIgual.ok).toBe(true);
    expect(resIgual.temAtualizacao).toBe(false);

    const resOffline = await buscarUltimaReleaseApp({
      versaoAtual: '1.1.0',
      forcarAtualizacao: true,
      fetchImpl: async () => {
        throw new Error('ENOTFOUND');
      },
    });
    expect(resOffline.ok).toBe(false);
    expect(resOffline.offline).toBe(true);
    expect(resOffline.temAtualizacao).toBe(false);
  });

  test('GET /api/config/atualizacao responde sempre HTTP 200 mesmo offline', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = async () => {
      throw new Error('Sem internet');
    };
    try {
      const res = await requestApp(instancia.server, {
        urlPath: '/api/config/atualizacao?forcar=1&versaoAtual=1.1.0',
      });
      expect(res.status).toBe(200);
      expect(res.json.ok).toBe(false);
      expect(res.json.offline).toBe(true);
      expect(res.json.temAtualizacao).toBe(false);
    } finally {
      global.fetch = fetchOriginal;
    }
  });

  test('Auto-backup: cria snapshot, pula sem alterações, respeita rotação e restaura preservando origem', async () => {
    // 1. Cria um cliente para estar no backup
    const cli1 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/clientes',
      body: { nome: 'Cliente Antes Backup', tipoObra: 'CASA' },
    });
    expect(cli1.status).toBe(201);

    // 2. Executa primeiro backup automático
    const b1 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/backup/executar-automatico',
      body: { destinoDir: tmpAutoBackupDir, retencao: 2 },
    });
    expect(b1.status).toBe(200);
    expect(b1.json.ok).toBe(true);
    expect(b1.json.executado).toBe(true);
    expect(b1.json.arquivo).toMatch(/^orcalivre-auto-/);
    expect(fs.existsSync(path.join(tmpAutoBackupDir, b1.json.arquivo))).toBe(true);

    // 3. Sem alterações e sem forcar → deve pular
    const futuro = new Date(Date.now() + 10_000);
    fs.utimesSync(path.join(tmpAutoBackupDir, b1.json.arquivo), futuro, futuro);
    const bSkip = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/backup/executar-automatico',
      body: { destinoDir: tmpAutoBackupDir, retencao: 2, forcar: false },
    });
    expect(bSkip.status).toBe(200);
    expect(bSkip.json.executado).toBe(false);
    expect(bSkip.json.motivo).toBe('sem_alteracoes');

    // 4. Testa rotação com retencao=2 (cria arquivos antigos simulados + 1 backup forçado)
    fs.writeFileSync(path.join(tmpAutoBackupDir, 'orcalivre-auto-2025-01-01_10-00.db'), 'SQLite format 3\0' + 'x'.repeat(120));
    fs.utimesSync(
      path.join(tmpAutoBackupDir, 'orcalivre-auto-2025-01-01_10-00.db'),
      new Date('2025-01-01T10:00:00Z'),
      new Date('2025-01-01T10:00:00Z')
    );
    fs.writeFileSync(path.join(tmpAutoBackupDir, 'orcalivre-auto-2025-01-02_10-00.db'), 'SQLite format 3\0' + 'x'.repeat(120));
    fs.utimesSync(
      path.join(tmpAutoBackupDir, 'orcalivre-auto-2025-01-02_10-00.db'),
      new Date('2025-01-02T10:00:00Z'),
      new Date('2025-01-02T10:00:00Z')
    );

    const b2 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/backup/executar-automatico',
      body: { destinoDir: tmpAutoBackupDir, retencao: 2, forcar: true },
    });
    expect(b2.status).toBe(200);
    expect(b2.json.executado).toBe(true);
    expect(b2.json.totalMantidos).toBe(2);
    expect(fs.existsSync(path.join(tmpAutoBackupDir, 'orcalivre-auto-2025-01-01_10-00.db'))).toBe(false);

    // 5. Cria segundo cliente após o backup, depois restaura b2 e valida rollback de estado + origem preservada
    const cli2 = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/clientes',
      body: { nome: 'Cliente Depois Backup', tipoObra: 'REFORMA' },
    });
    expect(cli2.status).toBe(201);

    const restInvalid = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/backup/restaurar-automatico',
      body: { nomeArquivo: '../test.db' },
    });
    expect(restInvalid.status).toBe(400);

    const restOk = await requestApp(instancia.server, {
      method: 'POST',
      urlPath: '/api/backup/restaurar-automatico',
      body: { nomeArquivo: b2.json.arquivo },
    });
    expect(restOk.status).toBe(200);
    expect(restOk.json.ok).toBe(true);
    expect(fs.existsSync(path.join(tmpAutoBackupDir, b2.json.arquivo))).toBe(true);

    const listaDepois = await requestApp(instancia.server, { urlPath: '/api/clientes' });
    expect(listaDepois.status).toBe(200);
    const nomes = (listaDepois.json.data || listaDepois.json.clientes || []).map((c) => c.nome);
    expect(nomes).toContain('Cliente Antes Backup');
    expect(nomes).not.toContain('Cliente Depois Backup');
  });
});
