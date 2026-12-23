'use strict';
const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ALLOWED_DOWNLOAD_PREFIX,
  getDefaultSettings,
  getSettingsPath,
  lerSettings,
  salvarSettings,
  validarUrlExternaGithub,
  validarUrlInstaladorExe,
  validarUrlRedirectGithub,
  caminhoPermitidoParaAbrir,
  listarBackupsNaPasta,
} = require('../lib/desktopHelpers');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-desktop-helpers-'));
after(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('desktopHelpers — settings', () => {
  it('retorna defaults quando desktop-settings.json não existe ou está corrompido', () => {
    const dir = path.join(tmpRoot, 's1');
    const defaults = getDefaultSettings(dir);
    assert.deepEqual(lerSettings(dir), defaults);

    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getSettingsPath(dir), '{json-invalido', 'utf8');
    assert.deepEqual(lerSettings(dir), defaults);
  });

  it('salva e valida preferências incluindo retenção e pasta personalizada', () => {
    const dir = path.join(tmpRoot, 's2');
    const customDir = path.join(tmpRoot, 'custom-backups');

    const salvo = salvarSettings(dir, {
      autoBackupEnabled: false,
      autoBackupRetention: 10,
      autoBackupDir: customDir,
      theme: 'dark',
    });
    assert.equal(salvo.autoBackupEnabled, false);
    assert.equal(salvo.autoBackupRetention, 10);
    assert.equal(salvo.autoBackupDir, path.resolve(customDir));
    assert.equal(salvo.theme, 'dark');
    assert.equal(fs.existsSync(customDir), true);

    assert.deepEqual(lerSettings(dir), salvo);

    assert.throws(() => salvarSettings(dir, { autoBackupRetention: 7 }), /Retenção inválida/);
    assert.throws(() => salvarSettings(dir, { theme: 'roxo' }), /Tema inválido/);
    assert.throws(() => salvarSettings(dir, { autoBackupDir: 'C:\\bad\0path' }), /inválido/);
  });

  it('sanitiza valores inválidos ao ler settings existentes', () => {
    const dir = path.join(tmpRoot, 's3');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      getSettingsPath(dir),
      JSON.stringify({ autoBackupEnabled: 'sim', autoBackupRetention: 99, autoBackupDir: '', theme: 'roxo' }),
      'utf8'
    );
    const defaults = getDefaultSettings(dir);
    assert.deepEqual(lerSettings(dir), defaults);
  });
});

describe('desktopHelpers — validação de URLs e redirects', () => {
  it('validarUrlExternaGithub aceita apenas repositório oficial HTTPS', () => {
    assert.equal(
      validarUrlExternaGithub('https://github.com/joaopaulo-rds/orcalivre'),
      'https://github.com/joaopaulo-rds/orcalivre'
    );
    assert.equal(
      validarUrlExternaGithub('https://github.com/joaopaulo-rds/orcalivre/releases/tag/v1.1.0'),
      'https://github.com/joaopaulo-rds/orcalivre/releases/tag/v1.1.0'
    );

    const invalidas = [
      '',
      'http://github.com/joaopaulo-rds/orcalivre/releases',
      'https://evil.com/joaopaulo-rds/orcalivre/releases',
      'https://github.com/outro-dono/orcalivre/releases',
      'https://github.com/joaopaulo-rds/orcalivre-evil/releases',
      'https://user:pass@github.com/joaopaulo-rds/orcalivre',
      'https://github.com:8443/joaopaulo-rds/orcalivre',
      'https://github.com/joaopaulo-rds/orcalivre/../outro',
    ];
    for (const u of invalidas) {
      assert.throws(() => validarUrlExternaGithub(u), `Deveria bloquear: ${u}`);
    }
  });

  it('validarUrlInstaladorExe exige prefixo oficial de download e extensão .exe', () => {
    const ok = `${ALLOWED_DOWNLOAD_PREFIX}v1.1.0/OrcaLivre-Setup-1.1.0.exe`;
    assert.equal(validarUrlInstaladorExe(ok), ok);

    const invalidas = [
      `${ALLOWED_DOWNLOAD_PREFIX}v1.1.0/orcalivre-sinapi-2026-11.json.gz`,
      `${ALLOWED_DOWNLOAD_PREFIX}v1.1.0/arquivo.msi`,
      `${ALLOWED_DOWNLOAD_PREFIX}so-uma-parte.exe`,
      'https://evil.com/OrcaLivre-Setup-1.1.0.exe',
      'http://github.com/joaopaulo-rds/orcalivre/releases/download/v1.1.0/OrcaLivre-Setup-1.1.0.exe',
      'https://github.com/joaopaulo-rds/orcalivre/releases/download/v1.1.0/%2e%2e/evil.exe',
    ];
    for (const u of invalidas) {
      assert.throws(() => validarUrlInstaladorExe(u), `Deveria bloquear: ${u}`);
    }
  });

  it('validarUrlRedirectGithub permite apenas CDNs oficiais HTTPS do GitHub', () => {
    const cdn = 'https://objects.githubusercontent.com/github-production-release-asset/12345';
    assert.equal(validarUrlRedirectGithub(cdn), cdn);
    assert.equal(
      validarUrlRedirectGithub('https://release-assets.githubusercontent.com/abc'),
      'https://release-assets.githubusercontent.com/abc'
    );
    assert.throws(() => validarUrlRedirectGithub('https://evil.com/file.exe'));
    assert.throws(() => validarUrlRedirectGithub('http://objects.githubusercontent.com/file.exe'));
  });
});

describe('desktopHelpers — pastas e listagem de backups', () => {
  it('caminhoPermitidoParaAbrir autoriza apenas userDataDir ou autoBackupDir', () => {
    const userData = path.join(tmpRoot, 'userdata');
    const backupDir = path.join(tmpRoot, 'backups');
    const outro = path.join(tmpRoot, 'outro');

    assert.equal(caminhoPermitidoParaAbrir(userData, userData, backupDir), path.resolve(userData));
    assert.equal(caminhoPermitidoParaAbrir(backupDir, userData, backupDir), path.resolve(backupDir));
    assert.throws(() => caminhoPermitidoParaAbrir(outro, userData, backupDir));
  });

  it('listarBackupsNaPasta filtra apenas orcalivre-auto-*.db e ordena mais recente primeiro', () => {
    const dir = path.join(tmpRoot, 'lista-backups');
    fs.mkdirSync(dir, { recursive: true });

    const antigo = path.join(dir, 'orcalivre-auto-2026-12-01_10-00.db');
    const recente = path.join(dir, 'orcalivre-auto-2026-12-20_18-30.db');
    const ignorado = path.join(dir, 'notas.txt');

    fs.writeFileSync(antigo, 'a'.repeat(100));
    fs.writeFileSync(recente, 'b'.repeat(200));
    fs.writeFileSync(ignorado, 'ignorar');

    fs.utimesSync(antigo, new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T10:00:00Z'));
    fs.utimesSync(recente, new Date('2026-12-20T18:30:00Z'), new Date('2026-12-20T18:30:00Z'));

    const lista = listarBackupsNaPasta(dir);
    assert.equal(lista.length, 2);
    assert.equal(lista[0].nome, 'orcalivre-auto-2026-12-20_18-30.db');
    assert.equal(lista[0].tamanhoBytes, 200);
    assert.equal(lista[1].nome, 'orcalivre-auto-2026-12-01_10-00.db');
    assert.equal('mtimeMs' in lista[0], false);
  });
});
