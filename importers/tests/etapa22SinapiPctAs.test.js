'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { requireDep } = require('../lib/deps');
const { SINAPI_FORMAT, UFS, validarPacoteSinapi } = require('../lib/schema');
const { parsePctAtribuidoSp, localizarCabecalhoAbaSinapi } = require('../lib/sinapiValidador');
const { extrairWorkbookSinapi } = require('../lib/sinapiXlsxConverter');

function criarAbasInsumosAnalitico(wb, XLSX) {
  const headerIns = ['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS];
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([headerIns, ['MAT', '00000370', 'AREIA', 'M3', 'CR', ...UFS.map(() => 100)]]),
    'ISD'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([headerIns, ['MAT', '00000370', 'AREIA', 'M3', 'CR', ...UFS.map(() => 95)]]),
    'ICD'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Grupo', 'Código da Composição', 'Tipo Item', 'Código Item', 'Descrição', 'Unidade', 'Coeficiente'],
      ['SEDI', '104658', null, null, 'ALVENARIA', 'M2', null],
      ['SEDI', '104658', 'INSUMO', '00000370', 'AREIA', 'M3', 0.1],
    ]),
    'Analítico'
  );
}

describe('Etapa 22 — %AS (Percentual Atribuído de SP) SINAPI', () => {
  it('parsePctAtribuidoSp converte frações [0,1], strings % e inteiros e descarta inválidos', () => {
    assert.equal(parsePctAtribuidoSp(0), 0);
    assert.equal(parsePctAtribuidoSp(0.0392), 3.92);
    assert.equal(parsePctAtribuidoSp(0.4207), 42.07);
    assert.equal(parsePctAtribuidoSp(1), 100);
    assert.equal(parsePctAtribuidoSp('35%'), 35);
    assert.equal(parsePctAtribuidoSp('12,5%'), 12.5);
    assert.equal(parsePctAtribuidoSp(35), 35);
    assert.equal(parsePctAtribuidoSp(null), null);
    assert.equal(parsePctAtribuidoSp(undefined), null);
    assert.equal(parsePctAtribuidoSp(''), null);
    assert.equal(parsePctAtribuidoSp('-'), null);
    assert.equal(parsePctAtribuidoSp('C'), null);
    assert.equal(parsePctAtribuidoSp(-0.5), null);
    assert.equal(parsePctAtribuidoSp(150), null);
  });

  it('extrai %AS no layout real da Caixa (UFs na linha 8, Custo/%AS na linha 9, valores 0..1)', () => {
    const XLSX = requireDep('xlsx');
    const wb = XLSX.utils.book_new();
    criarAbasInsumosAnalitico(wb, XLSX);

    const linhasTopo = Array.from({ length: 8 }, (_, i) => [`Info Caixa ${i}`]);
    const linhaUfs = [null, null, null, null, ...UFS.flatMap((uf) => [uf, null])];
    const linhaSub = ['Grupo', 'Código da Composição', 'Descrição', 'Unidade', ...UFS.flatMap(() => ['Custo (R$)', '%AS'])];
    const dadosNd = UFS.flatMap((uf, idx) => [100 + idx, uf === 'GO' ? 0.3512 : uf === 'SP' ? 0 : uf === 'TO' ? 0.4207 : 0.05]);
    const dadosDs = UFS.flatMap((uf, idx) => [90 + idx, uf === 'GO' ? 0.38 : uf === 'SP' ? 0 : uf === 'TO' ? 0.45 : 0.04]);

    const rowsCsd = [...linhasTopo, linhaUfs, linhaSub, ['SEDI', '104658', 'ALVENARIA', 'M2', ...dadosNd]];
    const rowsCcd = [...linhasTopo, linhaUfs, linhaSub, ['SEDI', '104658', 'ALVENARIA', 'M2', ...dadosDs]];

    const cab = localizarCabecalhoAbaSinapi(rowsCsd, 'COMPOSICOES', 'CSD');
    assert.equal(Object.keys(cab.colsPctAs).length, 27);
    assert.equal(cab.colsPctAs.TO, 4 + 26 * 2 + 1);

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsCsd), 'CSD');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsCcd), 'CCD');

    const pkg = extrairWorkbookSinapi(wb, { mes: 11, ano: 2026, validarVolumeMinimo: false });
    const comp = pkg.composicoes[0];
    assert.equal(comp.pctAtribuidoSp.naoDesonerado.GO, 35.12);
    assert.equal(comp.pctAtribuidoSp.naoDesonerado.SP, 0);
    assert.equal(comp.pctAtribuidoSp.naoDesonerado.TO, 42.07);
    assert.equal(comp.pctAtribuidoSp.desonerado.GO, 38);
    assert.equal(comp.pctAtribuidoSp.desonerado.TO, 45);
  });

  it('extrai %AS no layout sintético de 2 linhas (UFs em r, Custo/%AS em r+1)', () => {
    const XLSX = requireDep('xlsx');
    const wb = XLSX.utils.book_new();
    criarAbasInsumosAnalitico(wb, XLSX);

    const hComp = ['Grupo', 'Código', 'Descrição', 'Unidade', ...UFS.flatMap((uf) => [uf, null])];
    const sComp = ['', '', '', '', ...UFS.flatMap(() => ['Custo', '%AS'])];
    const dNd = UFS.flatMap((uf) => [80, uf === 'GO' ? 0.25 : 0]);
    const dDs = UFS.flatMap((uf) => [70, uf === 'GO' ? 0.28 : 0]);

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([hComp, sComp, ['SEDI', '104658', 'ALVENARIA', 'M2', ...dNd]]), 'CSD');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([hComp, sComp, ['SEDI', '104658', 'ALVENARIA', 'M2', ...dDs]]), 'CCD');

    const pkg = extrairWorkbookSinapi(wb, { mes: 11, ano: 2026, validarVolumeMinimo: false });
    assert.equal(pkg.composicoes[0].pctAtribuidoSp.naoDesonerado.GO, 25);
    assert.equal(pkg.composicoes[0].pctAtribuidoSp.desonerado.GO, 28);
  });

  it('mantém retrocompatibilidade no layout legado sem subcoluna %AS', () => {
    const XLSX = requireDep('xlsx');
    const wb = XLSX.utils.book_new();
    criarAbasInsumosAnalitico(wb, XLSX);

    const hComp = ['Grupo', 'Código', 'Descrição', 'Unidade', ...UFS];
    const rowsCsd = [hComp, ['SEDI', '104658', 'ALVENARIA', 'M2', ...UFS.map(() => 85)]];
    const rowsCcd = [hComp, ['SEDI', '104658', 'ALVENARIA', 'M2', ...UFS.map(() => 75)]];

    const cab = localizarCabecalhoAbaSinapi(rowsCsd, 'COMPOSICOES', 'CSD');
    assert.deepEqual(cab.colsPctAs, {});

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsCsd), 'CSD');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsCcd), 'CCD');

    const pkg = extrairWorkbookSinapi(wb, { mes: 11, ano: 2026, validarVolumeMinimo: false });
    assert.equal(pkg.composicoes[0].pctAtribuidoSp, undefined);
  });

  it('validarPacoteSinapi aceita pacote antigo sem %AS, aceita válido e rejeita fora de [0, 100]', () => {
    const base = {
      format: SINAPI_FORMAT,
      schemaVersion: 1,
      referencia: { mes: 11, ano: 2026 },
      insumos: [],
      composicoes: [
        {
          codigoSinapi: '104658',
          descricao: 'ALVENARIA',
          unidade: 'M2',
          precos: { naoDesonerado: { GO: 100 }, desonerado: { GO: 90 } },
          itens: [],
        },
      ],
    };

    const rAntigo = validarPacoteSinapi(base);
    assert.equal(rAntigo.valido, true);
    assert.equal(rAntigo.pacoteNormalizado.composicoes[0].pctAtribuidoSp, undefined);

    const comPct = {
      ...base,
      composicoes: [
        {
          ...base.composicoes[0],
          pctAtribuidoSp: { naoDesonerado: { GO: 35.125 }, desonerado: { GO: 0 } },
        },
      ],
    };
    const rValido = validarPacoteSinapi(comPct);
    assert.equal(rValido.valido, true);
    assert.equal(rValido.pacoteNormalizado.composicoes[0].pctAtribuidoSp.naoDesonerado.GO, 35.13);
    assert.equal(rValido.pacoteNormalizado.composicoes[0].pctAtribuidoSp.desonerado.GO, 0);

    const invalido = {
      ...base,
      composicoes: [
        {
          ...base.composicoes[0],
          pctAtribuidoSp: { naoDesonerado: { GO: 120 }, desonerado: {} },
        },
      ],
    };
    const rInvalido = validarPacoteSinapi(invalido);
    assert.equal(rInvalido.valido, false);
    assert.ok(rInvalido.erros.some((e) => e.includes('%AS inválido')));
  });
});
