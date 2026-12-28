'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const { requireDep } = require('../lib/deps');
const {
  UFS,
  SINAPI_FORMAT,
  CUB_FORMAT,
  validarPacoteSinapi,
  validarPacoteCub,
} = require('../lib/schema');
const {
  converterTextoParaTabelaCub,
  converterPdfParaTabelaCub,
  converterArquivosCubParaPacote,
  salvarPacoteCub,
} = require('../lib/cubPdfConverter');
const {
  converterXlsxParaPacoteSinapi,
  salvarPacoteSinapi,
  detectarReferenciaPorNome,
} = require('../lib/sinapiXlsxConverter');

const PASTA_DADOS_CUB = path.resolve(__dirname, '..', '..', 'backend', 'dados-cub');

function criarHeaderInsumo(linhasAntes = 9) {
  return [
    ...Array.from({ length: linhasAntes }, (_, idx) => [`Linha cabeçalho ${idx + 1}`]),
    ['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS],
  ];
}

function criarHeaderComposicao(linhasAntes = 8) {
  const rowUfs = ['Grupo', 'Código', 'Descrição', 'Unidade'];
  const rowSub = ['', '', '', ''];
  for (const uf of UFS) {
    rowUfs.push(uf, null);
    rowSub.push('Custo', '%AS');
  }
  return [
    ...Array.from({ length: linhasAntes }, (_, idx) => [`Linha cabeçalho ${idx + 1}`]),
    rowUfs,
    rowSub,
  ];
}

function criarHeaderAnalitico(linhasAntes = 9) {
  return [
    ...Array.from({ length: linhasAntes }, (_, idx) => [`Linha cabeçalho ${idx + 1}`]),
    ['Grupo', 'Código da Composição', 'Tipo Item', 'Código Item', 'Descrição', 'Unidade', 'Coeficiente'],
  ];
}

function criarFixtureSinapiXlsx(caminhoSaida) {
  const XLSX = requireDep('xlsx');
  const wb = XLSX.utils.book_new();

  // ISD (não desonerado)
  const isdRows = [
    ...criarHeaderInsumo(9),
    ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((uf) => (uf === 'SP' ? 100.5 : uf === 'GO' ? 110.2 : null))],
    ['MAO DE OBRA', '00006111', 'SERVENTE COM ENCARGOS', 'H', 'C', ...UFS.map((uf) => (uf === 'SP' ? 22.0 : uf === 'GO' ? 19.5 : null))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(isdRows), 'ISD');

  // ICD (desonerado)
  const icdRows = [
    ...criarHeaderInsumo(9),
    ['MATERIAL', '00000370', 'AREIA MEDIA LAVADA', 'M3', 'CR', ...UFS.map((uf) => (uf === 'SP' ? 100.5 : uf === 'GO' ? 110.2 : null))],
    ['MAO DE OBRA', '00006111', 'SERVENTE COM ENCARGOS', 'H', 'C', ...UFS.map((uf) => (uf === 'SP' ? 18.0 : uf === 'GO' ? 16.5 : null))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(icdRows), 'ICD');

  // ISE (sem encargos — NÃO deve sobrescrever ISD!)
  const iseRows = [
    ...criarHeaderInsumo(9),
    ['MAO DE OBRA', '00006111', 'SERVENTE SEM ENCARGOS', 'H', 'C', ...UFS.map(() => 9.99)],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(iseRows), 'ISE');

  // CSD (não desonerado)
  const montarLinhaComp = (grupo, desc, unid, precos) => {
    const row = [grupo, 0, desc, unid];
    for (const uf of UFS) {
      row.push(precos[uf] ?? null);
      row.push(null); // %AS
    }
    return row;
  };

  const csdRows = [
    ...criarHeaderComposicao(8),
    montarLinhaComp('SEDI', 'ALVENARIA DE VEDACAO', 'M2', { SP: 85.4, GO: 79.9 }),
  ];
  const wsCsd = XLSX.utils.aoa_to_sheet(csdRows);
  wsCsd['B11'] = { t: 'n', v: 0, f: 'HYPERLINK("https://www.caixa.gov.br",104658)' };
  XLSX.utils.book_append_sheet(wb, wsCsd, 'CSD');

  const ccdRows = [
    ...criarHeaderComposicao(8),
    montarLinhaComp('SEDI', 'ALVENARIA DE VEDACAO', 'M2', { SP: 75.1, GO: 70.3 }),
  ];
  const wsCcd = XLSX.utils.aoa_to_sheet(ccdRows);
  wsCcd['B11'] = { t: 'n', v: 0, f: 'HYPERLINK("https://www.caixa.gov.br",104658)' };
  XLSX.utils.book_append_sheet(wb, wsCcd, 'CCD');

  // CSE (sem encargos — NÃO deve sobrescrever CSD!)
  const cseRows = [
    ...criarHeaderComposicao(8),
    montarLinhaComp('SEDI', 'ALVENARIA SEM ENCARGOS', 'M2', { SP: 1.23, GO: 1.23 }),
  ];
  const wsCse = XLSX.utils.aoa_to_sheet(cseRows);
  wsCse['B11'] = { t: 'n', v: 0, f: 'HYPERLINK("https://www.caixa.gov.br",104658)' };
  XLSX.utils.book_append_sheet(wb, wsCse, 'CSE');

  // Analítico
  const analiticoRows = [
    ...criarHeaderAnalitico(9),
    ['SEDI', '104658', null, null, 'ALVENARIA DE VEDACAO', 'M2', null],
    ['SEDI', '104658', 'INSUMO', '00000370', 'AREIA MEDIA LAVADA', 'M3', 0.05],
    ['SEDI', '104658', 'INSUMO', '00006111', 'SERVENTE COM ENCARGOS', 'H', 0.5],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(analiticoRows), 'Analítico');

  XLSX.writeFile(wb, caminhoSaida);
}

const ARQUIVOS_CUB_REAIS = [
  { arquivo: 'DF/2026-01-DF-com-desoneracao.pdf', estado: 'DF', desonerado: true },
  { arquivo: 'DF/2026-01-DF-sem-desoneracao.pdf', estado: 'DF', desonerado: false },
  { arquivo: 'GO/2026-01-GO-com-desoneracao.pdf', estado: 'GO', desonerado: true },
  { arquivo: 'GO/2026-01-GO-sem-desoneracao.pdf', estado: 'GO', desonerado: false },
];
const TEM_PDFS_CUB_REAIS = ARQUIVOS_CUB_REAIS.every((c) =>
  fs.existsSync(path.join(PASTA_DADOS_CUB, c.arquivo))
);

describe('Conversor CUB (fixture determinístico + PDFs reais opcionais)', () => {
  it('converte arquivo TXT no formato Relatório 5 CBIC/Sinduscon para pacote orcalivre-cub v1', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-cub-txt-'));
    const txtPath = path.join(tmpDir, 'relatorio5-go.txt');
    const outJson = path.join(tmpDir, 'cub.json');
    try {
      const conteudo = [
        'Sinduscon-GO',
        'Janeiro/2026',
        'Encargos Sociais Não Desonerados',
        'Item R1-B R1-N',
        'Materiais 1.034,14 1.250,00',
        'Mão de obra 1.049,40 1.150,00',
        'Despesas Administrativas 121,02 140,00',
        'Equipamentos 4,17 10,00',
        'Total 2.208,73 2.550,00',
      ].join('\n');
      fs.writeFileSync(txtPath, conteudo, 'utf8');

      const tabela = converterTextoParaTabelaCub(conteudo);
      assert.equal(tabela.estado, 'GO');
      assert.equal(tabela.mes, 1);
      assert.equal(tabela.ano, 2026);
      assert.equal(tabela.desonerado, false);
      assert.equal(tabela.valores.length, 2);

      const pacote = await converterArquivosCubParaPacote(tmpDir);
      assert.equal(pacote.format, CUB_FORMAT);
      assert.equal(pacote.tabelas.length, 1);
      assert.equal(validarPacoteCub(pacote).valido, true);

      const saved = salvarPacoteCub(pacote, outJson);
      assert.ok(saved.bytes > 0);
      const lido = JSON.parse(fs.readFileSync(outJson, 'utf8'));
      assert.equal(validarPacoteCub(lido).valido, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detecta DF e GO corretamente nos 4 PDFs reais sem overrides', { skip: !TEM_PDFS_CUB_REAIS }, async () => {
    for (const caso of ARQUIVOS_CUB_REAIS) {
      const caminho = path.join(PASTA_DADOS_CUB, caso.arquivo);
      assert.ok(fs.existsSync(caminho), `PDF real não encontrado: ${caminho}`);

      const tabela = await converterPdfParaTabelaCub(caminho);
      assert.equal(tabela.estado, caso.estado, `UF incorreta para ${caso.arquivo}`);
      assert.equal(tabela.mes, 1);
      assert.equal(tabela.ano, 2026);
      assert.equal(tabela.desonerado, caso.desonerado);
      assert.equal(tabela.valores.length, 19, `Esperado 19 projetos ABNT em ${caso.arquivo}`);

      for (const v of tabela.valores) {
        const soma = v.materiais + v.maoDeObra + v.despesasAdministrativas + v.equipamentos;
        assert.ok(
          Math.abs(soma - v.cubTotal) <= 0.05,
          `${caso.arquivo} ${v.codigo}: soma=${soma.toFixed(2)} != total=${v.cubTotal.toFixed(2)}`
        );
      }
    }
  });

  it('consolida o diretório dados-cub em um pacote orcalivre-cub v1 válido', { skip: !TEM_PDFS_CUB_REAIS }, async () => {
    const pacote = await converterArquivosCubParaPacote(PASTA_DADOS_CUB);
    assert.equal(pacote.format, CUB_FORMAT);
    assert.equal(pacote.schemaVersion, 1);
    assert.equal(pacote.tabelas.length, 4);

    const totalValores = pacote.tabelas.reduce((acc, t) => acc + t.valores.length, 0);
    assert.equal(totalValores, 76);

    const validacao = validarPacoteCub(pacote);
    assert.equal(validacao.valido, true, validacao.erros.join('; '));

    const tmpJson = path.join(os.tmpdir(), `orcalivre-cub-test-${Date.now()}.json`);
    try {
      const saved = salvarPacoteCub(pacote, tmpJson);
      assert.ok(saved.bytes > 0);
      const lido = JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
      assert.equal(validarPacoteCub(lido).valido, true);
    } finally {
      if (fs.existsSync(tmpJson)) fs.unlinkSync(tmpJson);
    }
  });
});

describe('Conversor SINAPI (XLSX → .json.gz)', () => {
  it('detecta mês e ano pelo nome do arquivo', () => {
    assert.deepEqual(detectarReferenciaPorNome('SINAPI_Referência_2026_01.xlsx'), { ano: 2026, mes: 1 });
    assert.deepEqual(detectarReferenciaPorNome('sinapi-02-2026.xlsx'), { ano: 2026, mes: 2 });
  });

  it('extrai HYPERLINK, preserva ISD/CSD contra ISE/CSE e gera .json.gz válido', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orcalivre-sinapi-test-'));
    const xlsxPath = path.join(tmpDir, 'SINAPI_Referência_2026_01.xlsx');
    const gzPath = path.join(tmpDir, 'pacote.sinapi.json.gz');

    try {
      criarFixtureSinapiXlsx(xlsxPath);
      const pacote = converterXlsxParaPacoteSinapi(xlsxPath, { validarVolumeMinimo: false });

      assert.equal(pacote.format, SINAPI_FORMAT);
      assert.equal(pacote.schemaVersion, 1);
      assert.deepEqual(pacote.referencia, { mes: 1, ano: 2026 });
      assert.equal(pacote.insumos.length, 2);
      assert.equal(pacote.composicoes.length, 1);

      const servente = pacote.insumos.find((i) => i.codigo === '00006111');
      assert.ok(servente);
      assert.equal(servente.precos.naoDesonerado.SP, 22.0, 'ISE não pode sobrescrever ISD');
      assert.equal(servente.precos.desonerado.SP, 18.0);
      assert.equal(servente.precos.naoDesonerado.GO, 19.5);
      assert.equal(servente.precos.desonerado.GO, 16.5);

      const alvenaria = pacote.composicoes[0];
      assert.equal(alvenaria.codigoSinapi, '104658', 'Deve extrair código da fórmula HYPERLINK');
      assert.equal(alvenaria.precos.naoDesonerado.SP, 85.4, 'CSE não pode sobrescrever CSD');
      assert.equal(alvenaria.precos.desonerado.SP, 75.1);
      assert.equal(alvenaria.itens.length, 2);

      salvarPacoteSinapi(pacote, gzPath, { gzip: true });
      const raw = zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8');
      const reparsed = JSON.parse(raw);
      const validacao = validarPacoteSinapi(reparsed);
      assert.equal(validacao.valido, true, validacao.erros.join('; '));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Validação de schema (casos negativos)', () => {
  it('rejeita pacote SINAPI inválido', () => {
    const res = validarPacoteSinapi({ format: 'errado', schemaVersion: 2, referencia: { mes: 13, ano: 1990 }, insumos: [], composicoes: [] });
    assert.equal(res.valido, false);
    assert.ok(res.erros.length >= 4);
  });

  it('rejeita pacote SINAPI com UF inválida e preço negativo', () => {
    const res = validarPacoteSinapi({
      format: SINAPI_FORMAT,
      schemaVersion: 1,
      referencia: { mes: 1, ano: 2026 },
      insumos: [
        { codigo: '1', descricao: 'X', unidade: 'UN', precos: { naoDesonerado: { XX: 10, SP: -5 }, desonerado: {} } },
      ],
      composicoes: [],
    });
    assert.equal(res.valido, false);
    assert.ok(res.erros.some((e) => e.includes('UF inválida')));
    assert.ok(res.erros.some((e) => e.includes('preço inválido')));
  });

  it('rejeita pacote CUB com tabela inválida', () => {
    const res = validarPacoteCub({
      format: CUB_FORMAT,
      schemaVersion: 1,
      tabelas: [
        {
          estado: 'ZZ',
          mes: 0,
          ano: 2026,
          desonerado: 'nao',
          valores: [{ codigo: 'R1-B', materiais: -1, maoDeObra: 10, despesasAdministrativas: 0, equipamentos: 0 }],
        },
      ],
    });
    assert.equal(res.valido, false);
    assert.ok(res.erros.length >= 4);
  });
});
