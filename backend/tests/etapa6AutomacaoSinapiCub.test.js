'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const http = require('http');
const AdmZip = require('adm-zip');
const XLSX = require('xlsx');
const { execFileSync } = require('child_process');

// Banco SQLite temporário isolado ANTES de carregar lib/config e lib/prisma
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-etapa6-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');
const tmpUploadDir = path.join(tmpDir, 'uploads');
fs.mkdirSync(tmpUploadDir, { recursive: true });

process.env.APP_MODE = 'desktop';
process.env.SQLITE_DB_PATH = tmpDbPath;
process.env.DATABASE_URL = `file:${tmpDbPath.replace(/\\/g, '/')}`;
process.env.UPLOAD_TEMP_DIR = tmpUploadDir;
process.env.SINAPI_SKIP_MIN_VOLUME = '1';

const prisma = require('../lib/prisma');
const app = require('../server');
const {
  ALLOWED_DOWNLOAD_PREFIX,
  limparCacheReleases,
  validarUrlDownloadGithub,
  validarUrlRedirectGithub,
  buscarReleasesGithub,
  extrairAssetsSinapi,
  extrairAssetsCub,
} = require('../lib/githubReleases');
const {
  inferirMesAnoDeNomeArquivo,
  extrairXlsxDeZipSinapi,
} = require('../lib/sinapiZipExtractor');
const {
  SINAPI_FORMAT,
  CUB_FORMAT,
  UFS,
  descompactarEParsearJson,
  validarPacoteSinapi,
  validarPacoteCub,
} = require('../lib/pacoteSchema');

const BACKEND_DIR = path.resolve(__dirname, '..');

function requestApp(server, { method = 'GET', urlPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          const raw = buffer.toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // resposta não-JSON (ex.: gzip ou SSE)
          }
          resolve({ status: res.statusCode, headers: res.headers, buffer, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function criarMultipartBuffer(fieldName, filename, contentType, fileBuffer, extraFields = {}) {
  const boundary = `----OrcaLivreEtapa6${Date.now()}`;
  const parts = [];
  for (const [k, v] of Object.entries(extraFields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${k}"\r\n\r\n` +
          `${v}\r\n`,
        'utf8'
      )
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
        `Content-Type: ${contentType}\r\n\r\n`,
      'utf8'
    )
  );
  parts.push(fileBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

function criarWorkbookSinapiMinimoBuffer() {
  const wb = XLSX.utils.book_new();
  const cabecalho9 = Array.from({ length: 9 }, (_, i) => [`CABECALHO ${i + 1}`]);
  const cabecalho8 = Array.from({ length: 8 }, (_, i) => [`CABECALHO ${i + 1}`]);

  const headerInsumo = ['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS];
  const rowInsumoNaoDes = ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((u) => (u === 'SP' ? 110 : u === 'GO' ? 120 : 100))];
  const rowInsumoDes = ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((u) => (u === 'SP' ? 105 : u === 'GO' ? 115 : 95))];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...cabecalho9, headerInsumo, rowInsumoNaoDes]), 'ISD');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...cabecalho9, headerInsumo, rowInsumoDes]), 'ICD');

  const headerComp = ['Grupo', 'Código', 'Descrição', 'Unidade'];
  const subHeaderComp = ['', '', '', ''];
  const precosCompNaoDes = [];
  const precosCompDes = [];
  for (const uf of UFS) {
    headerComp.push(uf, null);
    subHeaderComp.push('Custo', '%AS');
    precosCompNaoDes.push(uf === 'GO' ? 85.5 : 90.0, 'C');
    precosCompDes.push(uf === 'GO' ? 75.5 : 80.0, 'C');
  }
  const rowCompNaoDes = ['SEDI', '104658', 'ALVENARIA DE VEDACAO', 'M2', ...precosCompNaoDes];
  const rowCompDes = ['SEDI', '104658', 'ALVENARIA DE VEDACAO', 'M2', ...precosCompDes];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...cabecalho8, headerComp, subHeaderComp, rowCompNaoDes]), 'CSD');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...cabecalho8, headerComp, subHeaderComp, rowCompDes]), 'CCD');

  const headerAnalitico = ['Grupo', 'Código da Composição', 'Tipo Item', 'Código Item', 'Descrição', 'Unidade', 'Coeficiente'];
  const analiticoRows = [
    ...cabecalho9,
    headerAnalitico,
    ['SEDI', '104658', null, null, 'ALVENARIA DE VEDACAO', 'M2', null],
    ['SEDI', '104658', 'INSUMO', '00000370', 'AREIA MEDIA LAVADA', 'M3', 0.08],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(analiticoRows), 'Analítico');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

let server;

beforeAll(async () => {
  const prismaCli = path.join(BACKEND_DIR, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(
    process.execPath,
    [prismaCli, 'db', 'push', '--schema=prisma/schema.sqlite.prisma', '--skip-generate', '--accept-data-loss'],
    {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
      stdio: 'pipe',
    }
  );
  await prisma.inicializarBanco();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
}, 30000);

afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.disconnectPrisma();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Etapa 6 — Segurança anti-SSRF e GitHub Releases', () => {
  test('validarUrlDownloadGithub aceita apenas URL oficial HTTPS e bloqueia tentativas de SSRF', () => {
    const valida = `${ALLOWED_DOWNLOAD_PREFIX}v1.0.0/orcalivre-sinapi-2026-11.json.gz`;
    expect(validarUrlDownloadGithub(valida)).toBe(valida);

    const invalidas = [
      '',
      'http://github.com/joaopaulo-rds/orcalivre/releases/download/v1.0.0/sinapi.json.gz',
      'https://evil.com/joaopaulo-rds/orcalivre/releases/download/v1.0.0/sinapi.json.gz',
      'https://github.com/outro-dono/orcalivre/releases/download/v1.0.0/sinapi.json.gz',
      'https://github.com/joaopaulo-rds/outro-repo/releases/download/v1.0.0/sinapi.json.gz',
      'https://github.com/joaopaulo-rds/orcalivre/releases/download/v1.0.0/../../evil.json.gz',
      'https://github.com/joaopaulo-rds/orcalivre/releases/download/v1.0.0/%2e%2e/evil.json.gz',
      'https://user:pass@github.com/joaopaulo-rds/orcalivre/releases/download/v1.0.0/sinapi.json.gz',
      'https://github.com:8443/joaopaulo-rds/orcalivre/releases/download/v1.0.0/sinapi.json.gz',
      'https://127.0.0.1:3001/api/backup/exportar',
      'https://169.254.169.254/latest/meta-data/',
      `${ALLOWED_DOWNLOAD_PREFIX}apenas-tag`,
    ];

    for (const url of invalidas) {
      expect(() => validarUrlDownloadGithub(url)).toThrow();
    }
  });

  test('validarUrlRedirectGithub permite apenas github.com oficial e CDN oficial do GitHub', () => {
    expect(
      validarUrlRedirectGithub('https://objects.githubusercontent.com/github-production-release-asset-2e65be/123?X-Amz-Signature=abc')
    ).toContain('objects.githubusercontent.com');
    expect(
      validarUrlRedirectGithub('https://release-assets.githubusercontent.com/asset/123')
    ).toContain('release-assets.githubusercontent.com');

    expect(() => validarUrlRedirectGithub('http://objects.githubusercontent.com/asset')).toThrow();
    expect(() => validarUrlRedirectGithub('https://attacker.example/asset')).toThrow();
    expect(() => validarUrlRedirectGithub('https://127.0.0.1/secret')).toThrow();
  });

  test('POST /api/sinapi/importar-github e /api/cub/importar-github rejeitam URLs não oficiais com HTTP 400', async () => {
    const payload = Buffer.from(JSON.stringify({ downloadUrl: 'https://evil.example/payload.json.gz' }), 'utf8');
    const headers = { 'Content-Type': 'application/json', 'Content-Length': payload.length };

    const respSinapi = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar-github',
      headers,
      body: payload,
    });
    expect(respSinapi.status).toBe(400);

    const respCub = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/importar-github',
      headers,
      body: payload,
    });
    expect(respCub.status).toBe(400);
  });

  test('extrairAssetsSinapi, extrairAssetsCub e tratamento de erro/offline/rate-limit', async () => {
    const releasesMock = [
      {
        tag_name: 'sinapi-2026-10',
        published_at: '2026-10-15T10:00:00Z',
        draft: false,
        assets: [
          {
            name: 'orcalivre-sinapi-2026-10.json.gz',
            size: 2500000,
            browser_download_url: `${ALLOWED_DOWNLOAD_PREFIX}sinapi-2026-10/orcalivre-sinapi-2026-10.json.gz`,
          },
          {
            name: 'cub-2026-10.json',
            size: 12000,
            browser_download_url: `${ALLOWED_DOWNLOAD_PREFIX}sinapi-2026-10/cub-2026-10.json`,
          },
        ],
      },
      {
        tag_name: 'sinapi-2026-11',
        published_at: '2026-11-15T10:00:00Z',
        draft: false,
        assets: [
          {
            name: 'orcalivre-sinapi-2026-11.json.gz',
            size: 2870000,
            browser_download_url: `${ALLOWED_DOWNLOAD_PREFIX}sinapi-2026-11/orcalivre-sinapi-2026-11.json.gz`,
          },
          {
            name: 'asset-externo-ignorado-2026-12.json.gz',
            size: 100,
            browser_download_url: 'https://evil.com/orcalivre-sinapi-2026-12.json.gz',
          },
          {
            name: 'orcalivre-sinapi-2026-12.json.gz',
            size: 100,
            browser_download_url: 'https://evil.com/orcalivre-sinapi-2026-12.json.gz',
          },
        ],
      },
    ];

    const sinapiAssets = extrairAssetsSinapi(releasesMock);
    expect(sinapiAssets).toHaveLength(2);
    expect(sinapiAssets[0].ano).toBe(2026);
    expect(sinapiAssets[0].mes).toBe(11);
    expect(sinapiAssets[1].mes).toBe(10);

    const cubAssets = extrairAssetsCub(releasesMock);
    expect(cubAssets).toHaveLength(1);
    expect(cubAssets[0].nome).toBe('cub-2026-10.json');
    expect(cubAssets[0].mes).toBe(10);
    expect(cubAssets[0].ano).toBe(2026);

    // Offline
    limparCacheReleases();
    await expect(
      buscarReleasesGithub({
        forcarAtualizacao: true,
        fetchImpl: async () => { throw new TypeError('fetch failed'); },
      })
    ).rejects.toMatchObject({ status: 503, offline: true });

    // Rate-limit
    limparCacheReleases();
    await expect(
      buscarReleasesGithub({
        forcarAtualizacao: true,
        fetchImpl: async () => ({ status: 429, ok: false }),
      })
    ).rejects.toMatchObject({ status: 429 });

    // Timeout / Abort
    limparCacheReleases();
    await expect(
      buscarReleasesGithub({
        forcarAtualizacao: true,
        fetchImpl: async () => {
          const e = new Error('The operation was aborted');
          e.name = 'AbortError';
          throw e;
        },
      })
    ).rejects.toMatchObject({ status: 503, offline: true });
  });
});

describe('Etapa 6 — Extração segura de ZIP oficial da Caixa', () => {
  test('inferirMesAnoDeNomeArquivo reconhece formatos comuns da Caixa', () => {
    expect(inferirMesAnoDeNomeArquivo('SINAPI_Referência_2026_11.xlsx')).toEqual({ mes: 11, ano: 2026 });
    expect(inferirMesAnoDeNomeArquivo('SINAPI-2026-09-formato-xlsx.zip')).toEqual({ mes: 9, ano: 2026 });
    expect(inferirMesAnoDeNomeArquivo('SINAPI_202608.xlsx')).toEqual({ mes: 8, ano: 2026 });
    expect(inferirMesAnoDeNomeArquivo('SINAPI_07_2026.xlsx')).toEqual({ mes: 7, ano: 2026 });
  });

  test('extrairXlsxDeZipSinapi extrai planilha com acento, bloqueia Zip Slip, limite de tamanho e ZIP sem XLSX', () => {
    const pasta = fs.mkdtempSync(path.join(tmpDir, 'zip-test-'));

    // 1. ZIP válido com nome acentuado
    const zipOkPath = path.join(pasta, 'SINAPI-2026-11-formato-xlsx.zip');
    const zipOk = new AdmZip();
    zipOk.addFile('README.txt', Buffer.from('arquivo auxiliar'));
    zipOk.addFile('SINAPI_Referência_2026_11.xlsx', Buffer.from('conteudo-xlsx-fake'));
    zipOk.writeZip(zipOkPath);

    const extraido = extrairXlsxDeZipSinapi(zipOkPath, pasta, { nomeOriginalZip: 'SINAPI-2026-11-formato-xlsx.zip' });
    expect(fs.existsSync(extraido.xlsxPath)).toBe(true);
    expect(extraido.mesInferido).toBe(11);
    expect(extraido.anoInferido).toBe(2026);
    expect(extraido.originalEntryName).toContain('SINAPI_');
    fs.unlinkSync(extraido.xlsxPath);

    // 2. Proteção Zip Slip (força entryName malicioso, pois adm-zip sanitiza no addFile)
    const zipSlipPath = path.join(pasta, 'slip.zip');
    const zipSlip = new AdmZip();
    zipSlip.addFile('SINAPI_Referencia_2026_11.xlsx', Buffer.from('ok'));
    zipSlip.addFile('evil.txt', Buffer.from('malicioso'));
    const evilEntry = zipSlip.getEntry('evil.txt');
    evilEntry.entryName = '../../evil.txt';
    zipSlip.writeZip(zipSlipPath);
    // Se o adm-zip mantiver o traversal no header, extrairXlsxDeZipSinapi bloqueia
    // e também garantimos validação direta em validarEntradaZipSegura:
    const { validarEntradaZipSegura } = require('../lib/sinapiZipExtractor');
    expect(() => validarEntradaZipSegura('../../evil.txt', pasta)).toThrow(/Zip Slip/i);
    expect(() => validarEntradaZipSegura('..\\evil.txt', pasta)).toThrow(/Zip Slip/i);
    expect(() => validarEntradaZipSegura('/etc/passwd', pasta)).toThrow(/Zip Slip/i);
    expect(() => validarEntradaZipSegura('C:\\Windows\\system32\\cmd.exe', pasta)).toThrow(/Zip Slip/i);
    // Verifica se o buffer gravado pelo adm-zip manteve traversal
    const zipSlipCheck = new AdmZip(zipSlipPath);
    if (zipSlipCheck.getEntries().some((e) => e.entryName.includes('..'))) {
      expect(() => extrairXlsxDeZipSinapi(zipSlipPath, pasta)).toThrow(/Zip Slip/i);
    }

    // 3. Proteção limite de tamanho (zip bomb)
    expect(() => extrairXlsxDeZipSinapi(zipOkPath, pasta, { maxUncompressedBytes: 5 })).toThrow(/limite/i);

    // 4. ZIP sem planilha .xlsx
    const zipSemXlsxPath = path.join(pasta, 'vazio.zip');
    const zipSemXlsx = new AdmZip();
    zipSemXlsx.addFile('leia-me.txt', Buffer.from('sem planilha'));
    zipSemXlsx.writeZip(zipSemXlsxPath);
    expect(() => extrairXlsxDeZipSinapi(zipSemXlsxPath, pasta)).toThrow(/Baixar SINAPI mais recente/i);
  });

  test('POST /api/sinapi/importar aceita .zip real da Caixa via SSE e infere mês/ano', async () => {
    const xlsxBuf = criarWorkbookSinapiMinimoBuffer();
    const zip = new AdmZip();
    zip.addFile('SINAPI_Referência_2026_11.xlsx', xlsxBuf);
    const zipBuf = zip.toBuffer();

    const mp = criarMultipartBuffer('arquivo', 'SINAPI-2026-11-formato-xlsx.zip', 'application/zip', zipBuf);
    const resp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar',
      headers: {
        'Content-Type': mp.contentType,
        'Content-Length': mp.body.length,
      },
      body: mp.body,
    });

    expect(resp.status).toBe(200);
    expect(resp.raw).toContain('event: concluido');
    expect(resp.raw).toContain('"mes":11');
    expect(resp.raw).toContain('"ano":2026');
    expect(resp.raw).toContain('"totalInsumos":1');
    expect(resp.raw).toContain('"totalComposicoes":1');
  });
});

describe('Etapa 6 — Round-trip de exportação e reimportação SINAPI e CUB', () => {
  test('exporta versão SINAPI como .json.gz, limpa banco e reimporta sem perda de registros', async () => {
    const pkgOriginal = {
      format: SINAPI_FORMAT,
      schemaVersion: 1,
      referencia: { mes: 10, ano: 2026 },
      insumos: [
        {
          codigo: '00000370',
          descricao: 'AREIA MEDIA LAVADA',
          unidade: 'M3',
          classificacao: 'MATERIAL',
          origemPreco: 'CR',
          precos: {
            naoDesonerado: { SP: 112.5, GO: 121.0 },
            desonerado: { SP: 108.0, GO: 116.5 },
          },
        },
      ],
      composicoes: [
        {
          codigoSinapi: '104658',
          descricao: 'ALVENARIA DE VEDACAO',
          unidade: 'M2',
          classificacao: 'SEDI',
          precos: {
            naoDesonerado: { SP: 89.0, GO: 84.5 },
            desonerado: { SP: 79.0, GO: 74.5 },
          },
          itens: [
            {
              itemCodigo: '00000370',
              itemTipo: 'INSUMO',
              itemDescricao: 'AREIA MEDIA LAVADA',
              unidade: 'M3',
              coeficiente: 0.08,
            },
          ],
        },
      ],
    };

    const bodyImp = Buffer.from(JSON.stringify(pkgOriginal), 'utf8');
    const respImp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar-pacote',
      headers: { 'Content-Type': 'application/json', 'Content-Length': bodyImp.length },
      body: bodyImp,
    });
    expect(respImp.status).toBe(200);

    const versao = await prisma.sinapiAtualizacao.findFirst({
      where: { mesReferencia: 10, anoReferencia: 2026 },
    });
    expect(versao).toBeTruthy();

    // Exportar pacote .json.gz
    const respExport = await requestApp(server, {
      method: 'GET',
      urlPath: `/api/sinapi/versoes/${versao.id}/exportar-pacote`,
    });
    expect(respExport.status).toBe(200);
    expect(respExport.headers['content-type']).toContain('gzip');
    expect(respExport.headers['content-disposition']).toContain('orcalivre-sinapi-2026-10.json.gz');

    const parsed = descompactarEParsearJson(respExport.buffer);
    const validacao = validarPacoteSinapi(parsed);
    expect(validacao.valido).toBe(true);
    expect(parsed.referencia).toEqual({ mes: 10, ano: 2026 });
    expect(parsed.insumos).toHaveLength(1);
    expect(parsed.composicoes).toHaveLength(1);
    expect(parsed.composicoes[0].itens).toHaveLength(1);

    // Limpar todas as tabelas SINAPI
    await prisma.composicaoInsumo.deleteMany();
    await prisma.composicaoPreco.deleteMany();
    await prisma.composicao.deleteMany();
    await prisma.insumoPreco.deleteMany();
    await prisma.insumo.deleteMany();
    await prisma.sinapiAtualizacao.deleteMany();

    // Reimportar o arquivo .json.gz exportado
    const mp = criarMultipartBuffer(
      'arquivo',
      'orcalivre-sinapi-2026-10.json.gz',
      'application/gzip',
      respExport.buffer
    );
    const respReimp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/sinapi/importar-pacote',
      headers: { 'Content-Type': mp.contentType, 'Content-Length': mp.body.length },
      body: mp.body,
    });
    expect(respReimp.status).toBe(200);
    expect(respReimp.json.totalInsumos).toBe(1);
    expect(respReimp.json.totalComposicoes).toBe(1);
    expect(respReimp.json.totalAnalitico).toBe(1);

    const insGo = await prisma.insumo.findUnique({
      where: { codigo: '00000370' },
      include: { precos: { where: { uf: 'GO', desonerado: false } } },
    });
    expect(Number(insGo.precos[0].precoUnitario)).toBe(121.0);
  });

  test('GET /api/cub/exportar-pacote retorna filename cub-AAAA-MM.json e pacote válido', async () => {
    const pacoteCub = {
      format: CUB_FORMAT,
      schemaVersion: 1,
      geradoEm: '2026-11-15T12:00:00.000Z',
      origem: 'Teste Etapa 6',
      tabelas: [
        {
          estado: 'GO',
          mes: 11,
          ano: 2026,
          desonerado: false,
          fonte: 'CBIC',
          valores: [
            { codigo: 'R1-N', materiais: 1300.0, maoDeObra: 1100.0, despesasAdministrativas: 120.0, equipamentos: 30.0 },
          ],
        },
      ],
    };

    const body = Buffer.from(JSON.stringify(pacoteCub), 'utf8');
    const respImp = await requestApp(server, {
      method: 'POST',
      urlPath: '/api/cub/importar-pacote',
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length },
      body,
    });
    expect(respImp.status).toBe(200);

    const respExp = await requestApp(server, {
      method: 'GET',
      urlPath: '/api/cub/exportar-pacote?estado=GO&mes=11&ano=2026&desonerado=false',
    });
    expect(respExp.status).toBe(200);
    expect(respExp.headers['content-disposition']).toContain('cub-2026-11.json');
    expect(validarPacoteCub(respExp.json).valido).toBe(true);
  });
});
