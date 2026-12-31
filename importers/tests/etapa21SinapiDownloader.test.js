'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const { requireDep } = require('../lib/deps');
const { UFS, validarPacoteSinapi } = require('../lib/schema');
const {
  inferirMesAnoDeNomeArquivo,
  validarEntradaZipSegura,
  validarAssinaturaZipBuffer,
  validarIntegridadeZip,
  extrairXlsxDeZipSinapi,
} = require('../lib/sinapiZipExtractor');
const {
  validarConsistenciaPrecosSinapi,
  validarSaltoAnomaloEntrePacotesSinapi,
} = require('../lib/sinapiValidador');
const {
  CookieJar,
  formatarReferencia,
  montarUrlSinapiCaixa,
  resolverCandidatosMaisRecentes,
  validarHostPermitido,
  classificarErroHttp,
  baixarZipSinapi,
  executarDownloadEConversaoSinapi,
} = require('../lib/sinapiDownloader');

function criarFixtureSinapiXlsxBuffer() {
  const XLSX = requireDep('xlsx');
  const wb = XLSX.utils.book_new();

  const headerInsumo = [
    ...Array.from({ length: 9 }, (_, idx) => [`Linha ${idx + 1}`]),
    ['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS],
  ];
  const isdRows = [
    ...headerInsumo,
    ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((uf) => (uf === 'SP' ? 100.0 : uf === 'GO' ? 110.0 : null))],
    ['MAO DE OBRA', '00006111', 'SERVENTE COM ENCARGOS', 'H', 'C', ...UFS.map((uf) => (uf === 'SP' ? 22.0 : uf === 'GO' ? 19.5 : null))],
  ];
  const icdRows = [
    ...headerInsumo,
    ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((uf) => (uf === 'SP' ? 100.0 : uf === 'GO' ? 110.0 : null))],
    ['MAO DE OBRA', '00006111', 'SERVENTE COM ENCARGOS', 'H', 'C', ...UFS.map((uf) => (uf === 'SP' ? 18.0 : uf === 'GO' ? 16.5 : null))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(isdRows), 'ISD');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(icdRows), 'ICD');

  const rowUfs = ['Grupo', 'Código', 'Descrição', 'Unidade'];
  const rowSub = ['', '', '', ''];
  for (const uf of UFS) {
    rowUfs.push(uf, null);
    rowSub.push('Custo', '%AS');
  }
  const montarComp = (grupo, codigo, desc, unid, precos) => {
    const row = [grupo, codigo, desc, unid];
    for (const uf of UFS) {
      row.push(precos[uf] ?? null);
      row.push(null);
    }
    return row;
  };

  const csdRows = [
    ...Array.from({ length: 8 }, (_, idx) => [`Linha ${idx + 1}`]),
    rowUfs,
    rowSub,
    montarComp('SEDI', 104658, 'ALVENARIA DE VEDACAO', 'M2', { SP: 85.4, GO: 79.9 }),
  ];
  const ccdRows = [
    ...Array.from({ length: 8 }, (_, idx) => [`Linha ${idx + 1}`]),
    rowUfs,
    rowSub,
    montarComp('SEDI', 104658, 'ALVENARIA DE VEDACAO', 'M2', { SP: 75.1, GO: 70.3 }),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(csdRows), 'CSD');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ccdRows), 'CCD');

  const analiticoRows = [
    ...Array.from({ length: 9 }, (_, idx) => [`Linha ${idx + 1}`]),
    ['Grupo', 'Código da Composição', 'Tipo Item', 'Código Item', 'Descrição', 'Unidade', 'Coeficiente'],
    ['SEDI', '104658', null, null, 'ALVENARIA DE VEDACAO', 'M2', null],
    ['SEDI', '104658', 'INSUMO', '00000370', 'AREIA MEDIA LAVADA', 'M3', 0.05],
    ['SEDI', '104658', 'INSUMO', '00006111', 'SERVENTE COM ENCARGOS', 'H', 0.5],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(analiticoRows), 'Analítico');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function criarZipBuffer(entries) {
  const AdmZip = requireDep('adm-zip');
  const zip = new AdmZip();
  for (const e of entries) {
    zip.addFile(e.name, e.content);
  }
  return zip.toBuffer();
}

function iniciarServidor(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

describe('Etapa 21 — URL, competências e helpers do downloader SINAPI', () => {
  it('monta URL oficial da Caixa e rejeita meses/anos inválidos', () => {
    assert.equal(formatarReferencia(2026, 1), '2026-01');
    assert.equal(formatarReferencia(2026, 11), '2026-11');
    assert.equal(
      montarUrlSinapiCaixa(2026, 11),
      'https://www.caixa.gov.br/Downloads/sinapi-relatorios-mensais/SINAPI-2026-11-formato-xlsx.zip'
    );
    assert.throws(() => montarUrlSinapiCaixa(2026, 0), /Mês inválido/);
    assert.throws(() => montarUrlSinapiCaixa(2026, 13), /Mês inválido/);
    assert.throws(() => montarUrlSinapiCaixa(1999, 5), /Ano inválido/);
  });

  it('resolve candidatos mais recentes incluindo virada de ano (Jan -> Dez)', () => {
    const cands = resolverCandidatosMaisRecentes(new Date('2027-01-15T12:00:00Z'), 3);
    assert.deepEqual(cands, [
      { ano: 2027, mes: 1, ref: '2027-01' },
      { ano: 2026, mes: 12, ref: '2026-12' },
      { ano: 2026, mes: 11, ref: '2026-11' },
    ]);
  });

  it('CookieJar armazena e detecta mudança de cookies', () => {
    const jar = new CookieJar();
    const h1 = new Headers();
    h1.append('set-cookie', 'session=abc; Path=/; HttpOnly');
    h1.append('set-cookie', 'ak_bmsc=xyz; Domain=.caixa.gov.br');
    assert.equal(jar.atualizarDeHeaders(h1), true);
    assert.equal(jar.toHeader(), 'session=abc; ak_bmsc=xyz');
    assert.equal(jar.atualizarDeHeaders(h1), false);
  });

  it('valida hosts permitidos e classifica erros HTTP/WAF', () => {
    assert.ok(validarHostPermitido('https://www.caixa.gov.br/Downloads/x.zip'));
    assert.throws(() => validarHostPermitido('http://www.caixa.gov.br/Downloads/x.zip'), /inseguro/);
    assert.throws(() => validarHostPermitido('https://evil.example.com/x.zip'), /não autorizado/);

    assert.equal(classificarErroHttp(404, 'text/html', '').code, 'HTTP_404');
    assert.equal(classificarErroHttp(403, 'text/html', 'Access Denied').code, 'BLOQUEADO_HTTP_403');
    assert.equal(
      classificarErroHttp(200, 'text/html', '<html>Access Denied Reference #18.123</html>').code,
      'BLOQUEADO_WAF_HTML'
    );
    assert.equal(
      classificarErroHttp(200, 'text/html', '<html>Página não encontrada</html>').code,
      'HTTP_404'
    );
    assert.equal(classificarErroHttp(200, 'application/octet-stream', 'lixo').code, 'CONTEUDO_NAO_ZIP');
  });

  it('Trava 3 aceita equipamentos pesados > R$ 1M e rejeita valores > R$ 50M ou negativos', () => {
    const baseComEquipamento = (valorSp) => ({
      insumos: [
        { codigo: '44469', precos: { naoDesonerado: { SP: valorSp }, desonerado: { SP: valorSp } } },
        { codigo: '00006111', precos: { naoDesonerado: { SP: 22.0 }, desonerado: { SP: 18.0 } } },
      ],
      composicoes: [],
    });

    assert.equal(validarConsistenciaPrecosSinapi(baseComEquipamento(11000000)).ok, true);
    const acimaLimite = validarConsistenciaPrecosSinapi(baseComEquipamento(60000000));
    assert.equal(acimaLimite.ok, false);
    assert.ok(acimaLimite.erros.some((e) => e.includes('50000000')));

    const negativo = validarConsistenciaPrecosSinapi(baseComEquipamento(-1));
    assert.equal(negativo.ok, false);
    assert.ok(negativo.erros.some((e) => e.includes('fora da faixa')));
  });
});

describe('Etapa 21 — Validação de integridade ZIP e proteção Zip Slip', () => {
  it('rejeita caminhos Zip Slip e valida assinatura PK\\x03\\x04', () => {
    const base = os.tmpdir();
    assert.throws(() => validarEntradaZipSegura('../evil.xlsx', base), /Zip Slip/);
    assert.throws(() => validarEntradaZipSegura('/etc/passwd', base), /absoluto/);
    assert.throws(() => validarEntradaZipSegura('C:\\Windows\\evil.xlsx', base), /absoluto/);
    assert.throws(() => validarEntradaZipSegura('ok\0evil.xlsx', base), /nulo/);

    assert.equal(validarAssinaturaZipBuffer(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])), true);
    assert.equal(validarAssinaturaZipBuffer(Buffer.from('<html>')), false);
    assert.deepEqual(inferirMesAnoDeNomeArquivo('SINAPI_Referência_2026_11.xlsx'), { ano: 2026, mes: 11 });
  });

  it('valida ZIP válido e rejeita HTML disfarçado, ZIP truncado e ZIP sem XLSX', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-zip-val-'));
    try {
      const xlsxBuf = criarFixtureSinapiXlsxBuffer();
      const zipOkPath = path.join(tmpDir, 'SINAPI-2026-11-formato-xlsx.zip');
      fs.writeFileSync(
        zipOkPath,
        criarZipBuffer([{ name: 'SINAPI_Referência_2026_11.xlsx', content: xlsxBuf }])
      );

      const valOk = validarIntegridadeZip(zipOkPath);
      assert.ok(valOk.bytes > 0);
      const extraido = extrairXlsxDeZipSinapi(zipOkPath, path.join(tmpDir, 'ext'));
      assert.equal(extraido.mesInferido, 11);
      assert.equal(extraido.anoInferido, 2026);
      assert.ok(fs.existsSync(extraido.xlsxPath));

      const htmlPath = path.join(tmpDir, 'html.zip');
      fs.writeFileSync(htmlPath, '<html><body>Access Denied</body></html>', 'utf8');
      assert.throws(() => validarIntegridadeZip(htmlPath), (err) => err.code === 'ZIP_CORROMPIDO');

      const truncPath = path.join(tmpDir, 'trunc.zip');
      fs.writeFileSync(truncPath, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00]));
      assert.throws(() => validarIntegridadeZip(truncPath), (err) => err.code === 'ZIP_CORROMPIDO');

      const semXlsxPath = path.join(tmpDir, 'sem-xlsx.zip');
      fs.writeFileSync(semXlsxPath, criarZipBuffer([{ name: 'leia-me.txt', content: Buffer.from('oi') }]));
      assert.throws(() => validarIntegridadeZip(semXlsxPath), (err) => err.code === 'ZIP_CORROMPIDO');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Etapa 21 — Download HTTP (cookies, redirects, WAF, timeout, cache) e conversão', () => {
  it('envia headers de navegador, persiste cookies em redirect 302 e reutiliza cache válido', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-dl-ok-'));
    const xlsxBuf = criarFixtureSinapiXlsxBuffer();
    const zipBuf = criarZipBuffer([{ name: 'SINAPI_Referência_2026_11.xlsx', content: xlsxBuf }]);
    const requests = [];

    const srv = await iniciarServidor((req, res) => {
      requests.push({ url: req.url, headers: req.headers });
      if (req.url === '/SINAPI-2026-11-formato-xlsx.zip') {
        if (!String(req.headers.cookie || '').includes('sess=ok123')) {
          res.writeHead(302, {
            'Set-Cookie': 'sess=ok123; Path=/',
            Location: '/SINAPI-2026-11-formato-xlsx.zip',
          });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(zipBuf);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      const destino = path.join(tmpDir, 'cache.zip');
      const r1 = await baixarZipSinapi(`${srv.baseUrl}/SINAPI-2026-11-formato-xlsx.zip`, destino, {
        allowedHosts: ['127.0.0.1'],
        allowHttpLocalhost: true,
      });
      assert.equal(r1.origem, 'download');
      assert.equal(r1.redirecionamentos, 1);
      assert.equal(requests.length, 2);
      assert.match(requests[0].headers['user-agent'] || '', /Mozilla\/5\.0/);
      assert.match(requests[1].headers.cookie || '', /sess=ok123/);

      // Segunda chamada deve reutilizar cache sem nenhuma requisição HTTP
      const r2 = await baixarZipSinapi(`${srv.baseUrl}/SINAPI-2026-11-formato-xlsx.zip`, destino, {
        allowedHosts: ['127.0.0.1'],
        allowHttpLocalhost: true,
      });
      assert.equal(r2.origem, 'cache');
      assert.equal(requests.length, 2);

      // Cache corrompido deve ser descartado e rebaixado
      fs.writeFileSync(destino, 'corrompido');
      const r3 = await baixarZipSinapi(`${srv.baseUrl}/SINAPI-2026-11-formato-xlsx.zip`, destino, {
        allowedHosts: ['127.0.0.1'],
        allowHttpLocalhost: true,
      });
      assert.equal(r3.origem, 'download');
      assert.equal(requests.length, 4);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detecta loop de redirecionamento, excesso de redirects e host não autorizado', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-dl-loop-'));
    const srv = await iniciarServidor((req, res) => {
      if (req.url === '/loop') {
        res.writeHead(302, { Location: '/loop' });
        res.end();
        return;
      }
      if (req.url.startsWith('/chain/')) {
        const n = parseInt(req.url.split('/').pop(), 10);
        res.writeHead(302, { Location: `/chain/${n + 1}` });
        res.end();
        return;
      }
      if (req.url === '/external') {
        res.writeHead(302, { Location: 'https://evil.example.com/x.zip' });
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      await assert.rejects(
        () =>
          baixarZipSinapi(`${srv.baseUrl}/loop`, path.join(tmpDir, 'a.zip'), {
            allowedHosts: ['127.0.0.1'],
            allowHttpLocalhost: true,
          }),
        (err) => err.code === 'LOOP_REDIRECIONAMENTO'
      );

      await assert.rejects(
        () =>
          baixarZipSinapi(`${srv.baseUrl}/chain/0`, path.join(tmpDir, 'b.zip'), {
            allowedHosts: ['127.0.0.1'],
            allowHttpLocalhost: true,
            maxRedirects: 3,
          }),
        (err) => err.code === 'LOOP_REDIRECIONAMENTO'
      );

      await assert.rejects(
        () =>
          baixarZipSinapi(`${srv.baseUrl}/external`, path.join(tmpDir, 'c.zip'), {
            allowedHosts: ['127.0.0.1'],
            allowHttpLocalhost: true,
          }),
        (err) => err.code === 'HOST_NAO_AUTORIZADO'
      );
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('classifica 403, WAF HTML (200), 404 e timeout sem gravar arquivo inválido', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-dl-err-'));
    const srv = await iniciarServidor((req, res) => {
      if (req.url === '/403') {
        res.writeHead(403, { 'Content-Type': 'text/html' });
        res.end('<html>Access Denied</html>');
        return;
      }
      if (req.url === '/waf200') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><h1>Access Denied</h1><p>Reference #18.99</p></html>');
        return;
      }
      if (req.url === '/404') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('Not found');
        return;
      }
      if (req.url === '/slow') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/zip' });
            res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
          }
        }, 500);
        return;
      }
      res.writeHead(500);
      res.end();
    });

    try {
      for (const caso of [
        { path: '/403', code: 'BLOQUEADO_HTTP_403', file: 'e403.zip' },
        { path: '/waf200', code: 'BLOQUEADO_WAF_HTML', file: 'waf.zip' },
        { path: '/404', code: 'HTTP_404', file: 'e404.zip' },
        { path: '/slow', code: 'TIMEOUT', file: 'slow.zip', timeoutMs: 120 },
      ]) {
        const dest = path.join(tmpDir, caso.file);
        await assert.rejects(
          () =>
            baixarZipSinapi(`${srv.baseUrl}${caso.path}`, dest, {
              allowedHosts: ['127.0.0.1'],
              allowHttpLocalhost: true,
              timeoutMs: caso.timeoutMs || 5000,
            }),
          (err) => err.code === caso.code
        );
        assert.equal(fs.existsSync(dest), false, `${caso.file} não deve ser gravado`);
        assert.equal(fs.existsSync(`${dest}.part`), false, `${caso.file}.part deve ser limpo`);
      }
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('executarDownloadEConversaoSinapi: fallback 404 -> mês anterior, pula já publicado e valida Trava 4', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-e2e-'));
    const xlsxBuf = criarFixtureSinapiXlsxBuffer();
    const zipBuf = criarZipBuffer([{ name: 'SINAPI_Referência_2026_11.xlsx', content: xlsxBuf }]);

    const srv = await iniciarServidor((req, res) => {
      if (req.url === '/SINAPI-2026-12-formato-xlsx.zip') {
        res.writeHead(404);
        res.end('nao publicado');
        return;
      }
      if (req.url === '/SINAPI-2026-11-formato-xlsx.zip') {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(zipBuf);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      const outDir = path.join(tmpDir, 'out');
      const cacheDir = path.join(tmpDir, 'cache');

      // 1) --mais-recente: 2026-12 (404) -> 2026-11 (sucesso)
      const res = await executarDownloadEConversaoSinapi({
        maisRecente: true,
        tentarMeses: 2,
        dataReferencia: new Date('2026-12-20T12:00:00Z'),
        baseUrl: srv.baseUrl,
        warmupUrl: null,
        outDir,
        cacheDir,
        allowedHosts: ['127.0.0.1'],
        allowHttpLocalhost: true,
        validarVolumeMinimo: false,
      });

      assert.equal(res.status, 'sucesso');
      assert.equal(res.referencia.ref, '2026-11');
      assert.ok(fs.existsSync(res.caminhoPacote));
      const pacote = JSON.parse(zlib.gunzipSync(fs.readFileSync(res.caminhoPacote)).toString('utf8'));
      assert.equal(validarPacoteSinapi(pacote).valido, true);

      // 2) já publicado -> pula
      const resPub = await executarDownloadEConversaoSinapi({
        maisRecente: true,
        tentarMeses: 2,
        dataReferencia: new Date('2026-12-20T12:00:00Z'),
        baseUrl: srv.baseUrl,
        warmupUrl: null,
        outDir,
        cacheDir,
        jaPublicados: ['2026-11'],
        allowedHosts: ['127.0.0.1'],
        allowHttpLocalhost: true,
        validarVolumeMinimo: false,
      });
      assert.equal(resPub.status, 'ja_publicado');

      // 3) Trava 4 pacote vs. pacote (salto dentro e fora de ±30%)
      const antOk = {
        referencia: { mes: 10, ano: 2026 },
        insumos: [
          { codigo: '00000370', precos: { naoDesonerado: { SP: 95.0 } } },
          { codigo: '00006111', precos: { naoDesonerado: { SP: 21.0 } } },
        ],
      };
      const antRuim = {
        referencia: { mes: 10, ano: 2026 },
        insumos: [
          { codigo: '00000370', precos: { naoDesonerado: { SP: 50.0 } } },
          { codigo: '00006111', precos: { naoDesonerado: { SP: 10.0 } } },
        ],
      };
      assert.equal(validarSaltoAnomaloEntrePacotesSinapi(antOk, pacote).ok, true);
      assert.equal(validarSaltoAnomaloEntrePacotesSinapi(antRuim, pacote).ok, false);

      const baseRuimPath = path.join(tmpDir, 'base-ruim.json.gz');
      fs.writeFileSync(baseRuimPath, zlib.gzipSync(Buffer.from(JSON.stringify(antRuim), 'utf8')));

      await assert.rejects(
        () =>
          executarDownloadEConversaoSinapi({
            mes: 11,
            ano: 2026,
            baseUrl: srv.baseUrl,
            warmupUrl: null,
            outDir,
            cacheDir,
            baseAnteriorPath: baseRuimPath,
            allowedHosts: ['127.0.0.1'],
            allowHttpLocalhost: true,
            validarVolumeMinimo: false,
          }),
        (err) => err.code === 'TRAVA_INTEGRIDADE'
      );
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
