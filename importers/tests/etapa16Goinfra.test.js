'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const { requireDep } = require('../lib/deps');
const { GOINFRA_FORMAT, validarPacoteGoinfra } = require('../lib/schema');
const {
  inspecionarArquivoGoinfra,
  converterArquivosGoinfraParaPacote,
  salvarPacoteGoinfra,
} = require('../lib/goinfraXlsConverter');

const DIR_REAL_GOINFRA = 'F:\\Documents\\00-goinfra-OrçaLivre';
const ARQUIVOS_REAIS_AGO = [
  'Custo Referencial de Serviços.xls',
  'Custo Referencial de Serviços-2xls.xls',
  'Material.xls',
  'Material-2.xls',
  'Relatório de Composição do Serviço.xls',
  'Relatório de Composição do Serviço-2.xls',
];
const TEM_XLS_GOINFRA_REAIS = ARQUIVOS_REAIS_AGO.every((f) =>
  fs.existsSync(path.join(DIR_REAL_GOINFRA, f))
);

function escreverXlsFixture(caminho, rows, customCells = null) {
  const XLSX = requireDep('xlsx');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  if (customCells) {
    for (const [ref, def] of Object.entries(customCells)) {
      ws[ref] = def;
    }
  }
  XLSX.utils.book_append_sheet(wb, ws, 'Relatório');
  XLSX.writeFile(wb, caminho);
}

function criarFixtureSintetico({ tabela = 'T349', desonLabel = 'SEM DESONERAÇÃO', mes = '08', ano = '2026', mat = 10, mo = 20, total = 30 }) {
  return [
    ['GOINFRA - Agência Goiana de Infraestrutura e Transportes'],
    [],
    ['Custo Referencial de Serviços'],
    [],
    ['Tabela de Preços:', `TABELA DE CUSTOS DE OBRAS CIVIS - ${tabela} - AGOSTO/${ano} - ${desonLabel}`, `Data Base: 01/${mes}/${ano}`],
    [],
    ['Código Auxiliar', 'Serviço', 'Unidade', 'Material', 'Mão-de-obra', 'Total'],
    ['164', 'SERVIÇOS PRELIMINARES', null, null, null, null],
    ['020000', 'SERVIÇOS PRELIMINARES', 'S/U', 0, 0, 0],
    ['020100', 'DEMOLIÇÃO MANUAL DE ALVENARIA', 'm2', mat, mo, total],
  ];
}

function criarFixtureAnalitico({ tabela = 'T349', desonLabel = 'SEM DESONERAÇÃO', mes = '08', ano = '2026', salHora = 20, precoMat = 10, totB = 20, totC = 10, total = 30 }) {
  return [
    ['GOINFRA - Agência Goiana de Infraestrutura e Transportes'],
    [],
    ['Relatório de Composição do Serviço'],
    [],
    [`Tabela de preços: ${tabela.replace('T', '')} - TABELA DE CUSTOS DE OBRAS CIVIS - ${tabela} - AGOSTO/${ano} - ${desonLabel}`, null, `Data base: 01/${mes}/${ano}`],
    ['Serviço: 020100 - DEMOLIÇÃO MANUAL DE ALVENARIA', null, 'Unidade: m2'],
    [],
    ['Código Auxiliar', '(B) Mãos-de-obra', 'Eq. Salarial', 'Sal/Hora', 'Encargos(%)', 'Consumo', 'Custo Horário'],
    ['0004', 'PEDREIRO', 12.26, salHora, 151.38, 1.0, totB],
    ['(B) Total:', totB],
    [],
    ['Código Auxiliar', '(C) Materiais', 'Unidade', 'Valor unitário', 'Consumo', 'Valor total'],
    ['0110', 'ÁCIDO MURIÁTICO', 'l', precoMat, 1.0, totC],
    ['(C) Total:', totC],
    [],
    ['Custo direto total (A) + (B) + (C) + (D) + (E)', total],
    ['BDI: 0,00%', 0],
    ['Preço unitário total', total],
  ];
}

function criarFixtureMaterial({ tabela = 'T349', desonLabel = 'SEM DESONERAÇÃO', mes = '08', ano = '2026', preco = 10 }) {
  return [
    ['GOINFRA - Agência Goiana de Infraestrutura e Transportes'],
    [],
    ['Custo Referencial de Materiais (sem Bonificação)'],
    [],
    ['Tabela:', `${tabela.replace('T', '')} - TABELA DE CUSTOS DE OBRAS CIVIS - ${tabela} - AGOSTO/${ano} - ${desonLabel}`, `Data base: 01/${mes}/${ano}`],
    [],
    ['01 - MATERIAL BÁSICO'],
    ['Código Auxiliar', 'Descrição do Material', 'Unidade', 'Custo Unitário'],
    [110, 'ÁCIDO MURIÁTICO', 'l', preco],
  ];
}

describe('Conversor GOINFRA (.xls → orcalivre-goinfra v1) — Fixtures Determinísticos', () => {
  it('converte Sem + Com Desoneração, preserva zeros à esquerda ("0110", "0004", "020100") e gera .json.gz válido', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-fx-'));
    try {
      const fSinS = path.join(tmpDir, 'sin-s.xls');
      const fAnS = path.join(tmpDir, 'an-s.xls');
      const fMatS = path.join(tmpDir, 'mat-s.xls');
      const fSinC = path.join(tmpDir, 'sin-c.xls');
      const fAnC = path.join(tmpDir, 'an-c.xls');
      const fMatC = path.join(tmpDir, 'mat-c.xls');

      escreverXlsFixture(fSinS, criarFixtureSintetico({ tabela: 'T349', desonLabel: 'SEM DESONERAÇÃO', mat: 10, mo: 30, total: 40 }));
      escreverXlsFixture(fAnS, criarFixtureAnalitico({ tabela: 'T349', desonLabel: 'SEM DESONERAÇÃO', salHora: 30, precoMat: 10, totB: 30, totC: 10, total: 40 }));
      escreverXlsFixture(fMatS, criarFixtureMaterial({ tabela: 'T349', desonLabel: 'SEM DESONERAÇÃO', preco: 10 }), {
        A9: { t: 'n', v: 110, z: '0000', w: '0110' },
      });

      escreverXlsFixture(fSinC, criarFixtureSintetico({ tabela: 'T348', desonLabel: 'COM DESONERAÇÃO', mat: 10, mo: 27, total: 37 }));
      escreverXlsFixture(fAnC, criarFixtureAnalitico({ tabela: 'T348', desonLabel: 'COM DESONERAÇÃO', salHora: 27, precoMat: 10, totB: 27, totC: 10, total: 37 }));
      escreverXlsFixture(fMatC, criarFixtureMaterial({ tabela: 'T348', desonLabel: 'COM DESONERAÇÃO', preco: 10 }), {
        A9: { t: 'n', v: 110, z: '0000', w: '0110' },
      });

      const pacote = converterArquivosGoinfraParaPacote(
        [fSinS, fAnS, fMatS, fSinC, fAnC, fMatC],
        { validarVolumeMinimo: false }
      );

      assert.equal(pacote.format, GOINFRA_FORMAT);
      assert.equal(pacote.schemaVersion, 1);
      assert.equal(pacote.referencia.mes, 8);
      assert.equal(pacote.referencia.ano, 2026);
      assert.equal(pacote.referencia.tabelaSemDeson, 'T349');
      assert.equal(pacote.referencia.tabelaComDeson, 'T348');

      assert.equal(pacote.composicoes.length, 1);
      assert.equal(pacote.composicoes[0].codigo, '020100');
      assert.equal(pacote.composicoes[0].grupo, 'SERVIÇOS PRELIMINARES');
      assert.equal(pacote.composicoes[0].precoNaoDesonerado, 40);
      assert.equal(pacote.composicoes[0].precoDesonerado, 37);

      const mat0110 = pacote.insumos.find((i) => i.codigo === '0110');
      assert.ok(mat0110, 'Código 0110 deve preservar zero à esquerda');
      assert.equal(mat0110.tipo, 'MATERIAL');
      assert.equal(mat0110.grupo, '01 - MATERIAL BÁSICO');

      const mo0004 = pacote.insumos.find((i) => i.codigo === '0004');
      assert.ok(mo0004, 'Código MO 0004 deve existir');
      assert.equal(mo0004.tipo, 'MAO_DE_OBRA');
      assert.equal(mo0004.precoNaoDesonerado, 30);
      assert.equal(mo0004.precoDesonerado, 27);

      const gzPath = path.join(tmpDir, 'out.json.gz');
      salvarPacoteGoinfra(pacote, gzPath, { gzip: true });
      const reparsed = JSON.parse(zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8'));
      assert.equal(validarPacoteGoinfra(reparsed).valido, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Trava 1 — bloqueia tabela que não é de Obras Civis (ex: Projetos e Consultoria)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-t1-'));
    try {
      const fProj = path.join(tmpDir, 'projetos.xls');
      escreverXlsFixture(fProj, [
        ['GOINFRA'],
        [],
        ['Custo Referencial de Serviços'],
        [],
        ['TABELA DE PROJETOS E CONSULTORIA - T332 - ABR/26', 'Data Base: 01/04/2026'],
        ['Valores com BDI - BDI: 45,04%'],
        ['Código Auxiliar', 'Serviço', 'Unidade', 'Preço Unitário'],
      ]);
      const info = inspecionarArquivoGoinfra(fProj);
      assert.equal(info.valido, false);
      assert.throws(() => converterArquivosGoinfraParaPacote([fProj], { validarVolumeMinimo: false }), /Trava 1/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Trava 2 — bloqueia lote com datas-base divergentes', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-t2-'));
    try {
      const fAgo = path.join(tmpDir, 'ago.xls');
      const fSet = path.join(tmpDir, 'set.xls');
      escreverXlsFixture(fAgo, criarFixtureSintetico({ mes: '08', ano: '2026' }));
      escreverXlsFixture(fSet, criarFixtureSintetico({ mes: '09', ano: '2026', tabela: 'T350' }));
      assert.throws(
        () => converterArquivosGoinfraParaPacote([fAgo, fSet], { validarVolumeMinimo: false }),
        /Trava 2/
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Trava 3 — bloqueia volume mínimo insuficiente', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-t3-'));
    try {
      const fSin = path.join(tmpDir, 'sin.xls');
      escreverXlsFixture(fSin, criarFixtureSintetico({}));
      assert.throws(
        () => converterArquivosGoinfraParaPacote([fSin], { validarVolumeMinimo: true }),
        /Trava 3/
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Trava 4 — bloqueia divergência matemática entre Sintético e Analítico', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-t4-'));
    try {
      const fSin = path.join(tmpDir, 'sin.xls');
      const fAn = path.join(tmpDir, 'an.xls');
      escreverXlsFixture(fSin, criarFixtureSintetico({ mat: 10, mo: 20, total: 30 }));
      escreverXlsFixture(fAn, criarFixtureAnalitico({ salHora: 25, precoMat: 10, totB: 25, totC: 10, total: 35 }));
      assert.throws(
        () => converterArquivosGoinfraParaPacote([fSin, fAn], { validarVolumeMinimo: false }),
        /Trava 4/
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Trava 5 — bloqueia Sem e Com Desoneração com preços de MO 100% idênticos', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-goinfra-t5-'));
    try {
      const fSinS = path.join(tmpDir, 'sin-s.xls');
      const fSinC = path.join(tmpDir, 'sin-c.xls');
      escreverXlsFixture(fSinS, criarFixtureSintetico({ tabela: 'T349', desonLabel: 'SEM DESONERAÇÃO', mat: 10, mo: 20, total: 30 }));
      escreverXlsFixture(fSinC, criarFixtureSintetico({ tabela: 'T348', desonLabel: 'COM DESONERAÇÃO', mat: 10, mo: 20, total: 30 }));
      assert.throws(
        () => converterArquivosGoinfraParaPacote([fSinS, fSinC], { validarVolumeMinimo: false }),
        /Trava 5/
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejeita pacote GOINFRA inválido no validarPacoteGoinfra', () => {
    const res = validarPacoteGoinfra({
      format: 'errado',
      schemaVersion: 2,
      referencia: { mes: 13, ano: 1990 },
      insumos: [{ codigo: '0110', tipo: 'INVALIDO', precoNaoDesonerado: -1 }],
      composicoes: [],
    });
    assert.equal(res.valido, false);
    assert.ok(res.erros.length >= 4);
  });
});

describe('Conversor GOINFRA — Arquivos Reais de Agosto/2026', { skip: !TEM_XLS_GOINFRA_REAIS }, () => {
  it('converte os 6 .xls reais (T349 + T348) com 0 erros nas 5 travas Fail-Closed', () => {
    const caminhos = ARQUIVOS_REAIS_AGO.map((f) => path.join(DIR_REAL_GOINFRA, f));
    const pacote = converterArquivosGoinfraParaPacote(caminhos);

    assert.equal(pacote.format, GOINFRA_FORMAT);
    assert.equal(pacote.referencia.mes, 8);
    assert.equal(pacote.referencia.ano, 2026);
    assert.equal(pacote.referencia.tabelaSemDeson, 'T349');
    assert.equal(pacote.referencia.tabelaComDeson, 'T348');

    assert.equal(pacote.composicoes.length, 1955);
    const mats = pacote.insumos.filter((i) => i.tipo === 'MATERIAL');
    const mos = pacote.insumos.filter((i) => i.tipo === 'MAO_DE_OBRA');
    assert.equal(mats.length, 1830);
    assert.equal(mos.length, 30);

    const gruposComp = new Set(pacote.composicoes.map((c) => c.grupo).filter(Boolean));
    assert.equal(gruposComp.size, 26);
    const gruposMat = new Set(mats.map((m) => m.grupo).filter(Boolean));
    assert.equal(gruposMat.size, 3);

    // Verifica preservação de zeros à esquerda e consistência T349 vs T348
    const pedreiro = mos.find((m) => m.codigo === '0004');
    assert.ok(pedreiro);
    assert.ok(pedreiro.precoNaoDesonerado > pedreiro.precoDesonerado);

    const serv020135 = pacote.composicoes.find((c) => c.codigo === '020135');
    assert.ok(serv020135);
    assert.ok(serv020135.itens.some((i) => i.itemTipo === 'MAO_DE_OBRA'));
    assert.ok(serv020135.itens.some((i) => i.itemTipo === 'MATERIAL'));
  });

  it('rejeita o arquivo ABRIL-2026 (Projetos e Consultoria — T332) pela Trava 1', () => {
    const abril = fs.readdirSync(DIR_REAL_GOINFRA).find((f) => f.includes('ABRIL'));
    assert.ok(abril, 'Arquivo ABRIL-2026 esperado no diretório de amostra');
    const info = inspecionarArquivoGoinfra(path.join(DIR_REAL_GOINFRA, abril));
    assert.equal(info.valido, false);
  });
});
