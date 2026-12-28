'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { requireDep } = require('../lib/deps');
const { UFS, validarPacoteCubInsumos, validarManifestoCub } = require('../lib/schema');
const {
  validarRespostaECabecalhoCub,
  validarCompletudeCub,
  validarCompletudeInsumos,
  validarSomaParcelasCub,
  validarFaixasEProporcoesCub,
  validarFaixasInsumos,
  validarSaltoAnomaloCub,
  validarSaltoAnomaloInsumos,
  avaliarDisjuntorGeral,
} = require('../lib/cubValidador');
const { parseCubInsumosTexto } = require('../lib/cubInsumosPdfConverter');
const { converterTextoParaTabelaCub } = require('../lib/cubPdfConverter');
const {
  parseMemoriaRep006,
  parseMemoriaDesonerado78,
  parseMemoriaRep002,
} = require('../lib/cubMemoriaParser');
const {
  extrairWorkbookSinapi,
} = require('../lib/sinapiXlsxConverter');
const {
  localizarCabecalhoAbaSinapi,
  validarVolumeMinimoSinapi,
  validarConsistenciaPrecosSinapi,
} = require('../lib/sinapiValidador');

const PROJETOS_19 = [
  'R1-B', 'PP-4-B', 'R8-B', 'PIS', 'R1-N', 'PP-4-N', 'R8-N', 'R16-N',
  'R1-A', 'R8-A', 'R16-A', 'CAL-8-N', 'CSL-8-N', 'CSL-16-N',
  'CAL-8-A', 'CSL-8-A', 'CSL-16-A', 'RP1Q', 'GI',
];

function gerarTabelaCubValida(fator = 1) {
  return PROJETOS_19.map((codigo, i) => {
    const mat = Math.round((800 + i * 20) * fator * 100) / 100;
    const mo = Math.round((600 + i * 15) * fator * 100) / 100;
    const da = Math.round((80 + i * 2) * fator * 100) / 100;
    const eq = Math.round((15 + i) * fator * 100) / 100;
    return {
      codigo,
      materiais: mat,
      maoDeObra: mo,
      despesasAdministrativas: da,
      equipamentos: eq,
      cubTotal: Math.round((mat + mo + da + eq) * 100) / 100,
    };
  });
}

function gerar29InsumosValidos(fator = 1) {
  const itens = [];
  for (let c = 1; c <= 29; c++) {
    let unidade = 'un';
    let preco = 100 * fator;
    if (c === 4) { unidade = '50 kg'; preco = 33 * fator; }
    if (c === 26 || c === 27 || c === 28) { unidade = 'h c/e'; preco = 25 * fator; }
    if (c === 29) { unidade = 'dia'; preco = 15 * fator; }
    itens.push({
      codigo: c,
      unidade,
      modalidade: c >= 26 && c <= 28 ? 'COM_ENCARGOS' : 'PADRAO',
      precoMediano: Math.round(preco * 100) / 100,
    });
  }
  return itens;
}

describe('Etapa 9 — 6 Travas de Integridade CUB (Fail-Closed)', () => {
  it('Trava 1: valida Content-Type, UF, mês, ano, modalidade e cimento 50kg', () => {
    assert.equal(
      validarRespostaECabecalhoCub({
        portal: 'atual',
        contentType: 'application/pdf',
        esperado: { estado: 'GO', mes: 1, ano: 2026, desonerado: false },
        detectado: { estado: 'GO', mes: 1, ano: 2026, desonerado: false, cimento50kg: true },
        exigirCimento50kg: true,
      }).ok,
      true
    );

    const erroHtml = validarRespostaECabecalhoCub({
      portal: 'atual',
      contentType: 'text/html; charset=utf-8',
      esperado: { estado: 'GO', mes: 1, ano: 2026 },
      detectado: { estado: 'SP', mes: 2, ano: 2025, cimento50kg: false },
      exigirCimento50kg: true,
    });
    assert.equal(erroHtml.ok, false);
    assert.ok(erroHtml.erros.length >= 4);
  });

  it('Trava 2: bloqueia Relatório 5 sem âncoras e tabela de insumos incompleta ou cimento em kg', () => {
    const semAncora = gerarTabelaCubValida().filter((v) => v.codigo !== 'R1-N');
    assert.equal(validarCompletudeCub(semAncora).ok, false);
    assert.equal(validarCompletudeCub(gerarTabelaCubValida()).ok, true);

    const ins28 = gerar29InsumosValidos().filter((i) => i.codigo !== 15);
    assert.equal(validarCompletudeInsumos(ins28).ok, false);

    const cimento1kg = gerar29InsumosValidos().map((i) => (i.codigo === 4 ? { ...i, unidade: 'kg' } : i));
    const r = validarCompletudeInsumos(cimento1kg);
    assert.equal(r.ok, false);
    assert.ok(r.erros.some((e) => e.includes('50 kg')));
  });

  it('Trava 3: rejeita PDF com colunas trocadas (violação da soma das 4 parcelas)', () => {
    const ok = gerarTabelaCubValida();
    assert.equal(validarSomaParcelasCub(ok).ok, true);

    const trocado = gerarTabelaCubValida();
    trocado[0].materiais = 100; // deslocamento proposital
    const res = validarSomaParcelasCub(trocado);
    assert.equal(res.ok, false);
    assert.ok(res.erros[0].includes('diverge'));
  });

  it('Trava 4: rejeita faixas absurdas e proporção Equipamentos > Materiais', () => {
    const badCub = [
      { codigo: 'R1-N', materiais: 200, maoDeObra: 200, despesasAdministrativas: 50, equipamentos: 300, cubTotal: 750 },
      { codigo: 'GI', materiais: 100, maoDeObra: 50, despesasAdministrativas: 10, equipamentos: 5, cubTotal: 165 },
    ];
    const r = validarFaixasEProporcoesCub(badCub);
    assert.equal(r.ok, false);
    assert.ok(r.erros.some((e) => e.includes('Equipamentos')));
    assert.ok(r.erros.some((e) => e.includes('faixa plausível')));

    const badIns = [{ codigo: 4, precoMediano: 0.66 }];
    assert.equal(validarFaixasInsumos(badIns).ok, false);
  });

  it('Trava 5: bloqueia salto anômalo > ±25% no CUB e > ±60% nos insumos (ex: 50kg -> 1kg)', () => {
    const antCub = gerarTabelaCubValida(1);
    const novoOk = gerarTabelaCubValida(1.05);
    const novoSalto = gerarTabelaCubValida(1.30);
    assert.equal(validarSaltoAnomaloCub(novoOk, antCub).ok, true);
    assert.equal(validarSaltoAnomaloCub(novoSalto, antCub).ok, false);

    const antIns = gerar29InsumosValidos(1);
    const cimento1kgPreco = antIns.map((i) => (i.codigo === 4 ? { ...i, precoMediano: 0.66 } : i));
    const rIns = validarSaltoAnomaloInsumos(cimento1kgPreco, antIns);
    assert.equal(rIns.ok, false);
    assert.ok(rIns.erros[0].includes('Insumo 4'));
  });

  it('Trava 6: disjuntor geral dispara acima de 30% de falhas', () => {
    assert.equal(avaliarDisjuntorGeral({ totalEstados: 21, estadosComFalha: 6 }).disparado, false); // 28.6%
    assert.equal(avaliarDisjuntorGeral({ totalEstados: 21, estadosComFalha: 7 }).disparado, true);  // 33.3%
  });
});

describe('Etapa 9 — Parsers CUB (PDF 29 Insumos + Memoria XML)', () => {
  it('parseCubInsumosTexto extrai todos os 29 insumos incluindo linhas quebradas 11–14', () => {
    const textoReal = [
      'CUB/m²',
      'Relatório 1 - Preços medianos',
      'Janeiro/2026',
      'M.Obra com Encargos Sociais',
      'Cimento 50kg',
      'Sinduscon-GO',
      'Materiais',
      '1Chapa compensado plastificado 18 mm 2,20 x 1,10 mm²71,790,60%0,60%2,87%',
      '2Aço CA-50 ø 10 mmkg5,790,00%0,00%-12,93%',
      '3Concreto fck=25 MPa abatimento 5±1cm,.br. 1 e 2 pré-dosadom³600,000,91%0,91%12,60%',
      '4Cimento CP-32 II50kg33,000,00%0,00%6,45%',
      '5Areia médiam³150,00-6,25%-6,25%0,00%',
      '6Brita n° 02m³170,000,00%0,00%13,33%',
      '7Bloco cerâmico para alvenaria de vedação 9 cm x 19 cm x 19 cmun1,10-2,22%-2,22%15,79%',
      '8Bloco de concreto sem função estrutural 19 x 19 x 39 cmun5,20-0,95%-0,95%4,00%',
      '9Telha fibrocimento ondulada 6 mm 2,44 x 1,10 mm²64,001,48%1,48%28,72%',
      '10Porta interna semi-oca para pintura 0,60 x 2,10 mun230,002,22%2,22%18,01%',
      '11Esquadria de correr tamanho 2,00 x 1,40 m, em 4 folhas (2 de correr), sem',
      'básculas, em alumínio anodizado cor natural, perfis da linha 25',
      'm²597,00-0,08%-0,08%28,11%',
      '12Janela de correr tamanho 1,20 m x 1,20 m em 2 folhas, em perfil de chapa',
      'de ferro dobrada n° 20, com tratamento em fundo anticorrosivo',
      'm²375,00-3,23%-3,23%0,00%',
      '13Fechadura para porta interna, tráfego moderado, tipo IV (55 mm), em ferro,',
      'acabamento cromado',
      'un91,001,12%1,12%-27,20%',
      '14Placa cerâmica (azulejo) de dimensão ~30 cm x 40 cm, PEI II, cor clara,',
      'imitando pedras naturais',
      'm²45,004,65%4,65%0,00%',
      '15Bancada de pia de mármore branco 2,00 m x 0,60 x 0,02 mun750,000,86%0,86%50,00%',
      '16Placa de gesso liso 0,60 x 0,60 mm²18,360,00%0,00%4,02%',
      '17Vidro liso transparente 4 mm colocado com massam²80,005,09%5,09%14,29%',
      '18Tinta látex PVAl8,271,66%1,66%6,03%',
      '19Emulsão asfáltica impermeabilizantekg16,900,00%0,00%17,36%',
      '20Fio de cobre antichama, isolamento 750 V, # 2,5 mm²m1,891,34%1,34%5,00%',
      '21Disjuntor tripolar 70 Aun121,00-1,24%-1,24%0,83%',
      '22Bacia sanitária branca com caixa acopladaun420,002,85%2,85%12,00%',
      '23Registro de pressão cromado ø 1/2"un48,00-0,34%-0,34%2,35%',
      '24Tubo de ferro galvanizado com costura ø 2 1/2"m87,79-0,15%-0,15%-20,19%',
      '25Tubo de PVC-R rígido reforçado para esgoto ø 150 mmm36,38-4,11%-4,11%1,79%',
      'Mão de Obra',
      '26Pedreiroh c/e31,940,00%0,00%11,68%',
      '27Serventeh c/e21,080,00%0,00%19,74%',
      'Despesas Administrativas',
      '28Engenheiroh73,180,00%0,00%7,32%',
      'Equipamentos',
      '29Locação de betoneira 320 ldia15,000,00%0,00%0,00%',
    ].join('\n');

    const parsed = parseCubInsumosTexto(textoReal);
    assert.equal(parsed.estado, 'GO');
    assert.equal(parsed.mes, 1);
    assert.equal(parsed.ano, 2026);
    assert.equal(parsed.modalidade, 'COM_ENCARGOS');
    assert.equal(parsed.cimento50kg, true);
    assert.equal(parsed.itens.length, 29);
    assert.equal(validarCompletudeInsumos(parsed.itens).ok, true);

    const byCod = new Map(parsed.itens.map((i) => [i.codigo, i]));
    assert.equal(byCod.get(4).unidade, '50 kg');
    assert.equal(byCod.get(4).precoMediano, 33.0);
    assert.equal(byCod.get(11).precoMediano, 597.0);
    assert.equal(byCod.get(26).precoMediano, 31.94);
    assert.equal(byCod.get(29).precoMediano, 15.0);
  });

  it('detecta UF e Mês/Ano para PB, PI, RJ e SC em cubPdfConverter e cubInsumosPdfConverter', () => {
    const casos = [
      { uf: 'PB', sinduscon: 'Sinduscon-João PessoaPágina 1/1', periodo: 'Outubro/2026', mes: 10, ano: 2026 },
      { uf: 'PI', sinduscon: 'Sinduscon-TeresinaPágina 1/1', periodo: 'Junho/2026', mes: 6, ano: 2026 },
      { uf: 'RJ', sinduscon: 'Sinduscon-RioPágina 1/1', periodo: 'Outubro/2026', mes: 10, ano: 2026 },
      {
        uf: 'SC',
        sinduscon: 'Sinduscon Grande Florianópolis-SCPágina 1/1',
        periodo: 'CUB/m² dados de Setembro/2026, para ser usado em Outubro/2026',
        mes: 10,
        ano: 2026,
      },
    ];

    for (const c of casos) {
      const textoCub = [
        'CUB/m²',
        'Relatório 5 - Composição CUB/m² (Valores em R$/m²)',
        c.periodo,
        'M.Obra com Encargos Sociais',
        c.sinduscon,
        'Data de emissão: 23/12/2026 17:30',
        'Item R1-B',
        'Materiais 1.000,00',
        'Mão de Obra 800,00',
        'Despesas Administrativas 100,00',
        'Equipamentos 10,00',
        'Total 1.910,00',
      ].join('\n');

      const resCub = converterTextoParaTabelaCub(textoCub);
      assert.equal(resCub.estado, c.uf, `cubPdfConverter estado para ${c.uf}`);
      assert.equal(resCub.mes, c.mes, `cubPdfConverter mes para ${c.uf}`);
      assert.equal(resCub.ano, c.ano, `cubPdfConverter ano para ${c.uf}`);

      const textoIns = [
        'CUB/m²',
        'Relatório 1 - Preços médios',
        c.periodo,
        'M.Obra sem Encargos Sociais',
        'Cimento 50kg',
        c.sinduscon.replace('Página 1/1', 'Data de emissão: 23/12/2026 17:30'),
        'Materiais',
        '1Chapa compensado plastificado 18 mm 2,20 x 1,10 mm²71,790,60%0,60%2,87%',
      ].join('\n');

      const resIns = parseCubInsumosTexto(textoIns);
      assert.equal(resIns.estado, c.uf, `cubInsumosPdfConverter estado para ${c.uf}`);
      assert.equal(resIns.mes, c.mes, `cubInsumosPdfConverter mes para ${c.uf}`);
      assert.equal(resIns.ano, c.ano, `cubInsumosPdfConverter ano para ${c.uf}`);
    }
  });

  it('parseCubInsumosTexto extrai item 10 quando o código vem isolado na linha (BA, PE, SC)', () => {
    const textoIsolado = [
      'CUB/m²',
      'Relatório 1 - Preços médios',
      'Outubro/2026',
      'M.Obra sem Encargos Sociais',
      'Cimento 50kg',
      'Sinduscon-BAData de emissão: 23/12/2026 17:30',
      'Materiais',
      '1Chapa compensado plastificado 18 mm 2,20 x 1,10 mm²71,790,60%0,60%2,87%',
      '2Aço CA-50 ø 10 mmkg5,790,00%0,00%-12,93%',
      '3Concreto fck=25 MPa abatimento 5±1cm,.br. 1 e 2 pré-dosadom³600,000,91%0,91%12,60%',
      '4Cimento CP-32 II50kg33,000,00%0,00%6,45%',
      '5Areia médiam³150,00-6,25%-6,25%0,00%',
      '6Brita n° 02m³170,000,00%0,00%13,33%',
      '7Bloco cerâmico para alvenaria de vedação 9 cm x 19 cm x 19 cmun1,10-2,22%-2,22%15,79%',
      '8Bloco de concreto sem função estrutural 19 x 19 x 39 cmun5,20-0,95%-0,95%4,00%',
      '9Telha fibrocimento ondulada 6 mm 2,44 x 1,10 mm²41,34-4,23%1,12%3,74%',
      '10',
      'Porta interna semi-oca para pintura 0,60 x 2,10 m',
      'un190,500,00%15,60%26,33%',
      '11Esquadria de correr tamanho 2,00 x 1,40 m, em 4 folhas (2 de correr), sem',
      'básculas, em alumínio anodizado cor natural, perfis da linha 25',
      'm²597,00-0,08%-0,08%28,11%',
      '12Janela de correr tamanho 1,20 m x 1,20 m em 2 folhas, em perfil de chapa',
      'de ferro dobrada n° 20, com tratamento em fundo anticorrosivo',
      'm²375,00-3,23%-3,23%0,00%',
      '13Fechadura para porta interna, tráfego moderado, tipo IV (55 mm), em ferro,',
      'acabamento cromado',
      'un91,001,12%1,12%-27,20%',
      '14Placa cerâmica (azulejo) de dimensão ~30 cm x 40 cm, PEI II, cor clara,',
      'imitando pedras naturais',
      'm²45,004,65%4,65%0,00%',
      '15Bancada de pia de mármore branco 2,00 m x 0,60 x 0,02 mun750,000,86%0,86%50,00%',
      '16Placa de gesso liso 0,60 x 0,60 mm²18,360,00%0,00%4,02%',
      '17Vidro liso transparente 4 mm colocado com massam²80,005,09%5,09%14,29%',
      '18Tinta látex PVAl8,271,66%1,66%6,03%',
      '19Emulsão asfáltica impermeabilizantekg16,900,00%0,00%17,36%',
      '20Fio de cobre antichama, isolamento 750 V, # 2,5 mm²m1,891,34%1,34%5,00%',
      '21Disjuntor tripolar 70 Aun121,00-1,24%-1,24%0,83%',
      '22Bacia sanitária branca com caixa acopladaun420,002,85%2,85%12,00%',
      '23Registro de pressão cromado ø 1/2"un48,00-0,34%-0,34%2,35%',
      '24Tubo de ferro galvanizado com costura ø 2 1/2"m87,79-0,15%-0,15%-20,19%',
      '25Tubo de PVC-R rígido reforçado para esgoto ø 150 mmm36,38-4,11%-4,11%1,79%',
      'Mão de Obra',
      '26Pedreiroh s/e15,970,00%0,00%11,68%',
      '27Serventeh s/e10,540,00%0,00%19,74%',
      'Despesas Administrativas',
      '28Engenheiroh73,180,00%0,00%7,32%',
      'Equipamentos',
      '29Locação de betoneira 320 ldia15,000,00%0,00%0,00%',
    ].join('\n');

    const parsed = parseCubInsumosTexto(textoIsolado);
    assert.equal(parsed.estado, 'BA');
    assert.equal(parsed.itens.length, 29);
    assert.equal(validarCompletudeInsumos(parsed.itens).ok, true);
    const item10 = parsed.itens.find((i) => i.codigo === 10);
    assert.ok(item10);
    assert.equal(item10.unidade, 'un');
    assert.equal(item10.precoMediano, 190.5);
  });

  it('parsers de memoria.cub.org.br (rep_006, desonerado e rep_002)', () => {
    const xml6 = `<?xml version="1.0"?><root><node type="html" target_id="periodo"><![CDATA[&nbsp;-&nbsp;Janeiro/2014]]></node>` +
      `<node type="text" target_id="1_1" value="396,57" /><node type="text" target_id="2_1" value="506,81" />` +
      `<node type="text" target_id="3_1" value="82,30" /><node type="text" target_id="4_1" value="3,04" />` +
      `<node type="text" target_id="tt_1" value="988,72" /></root>`;
    const r6 = parseMemoriaRep006(xml6, { estado: 'GO', mes: 1, ano: 2014 });
    assert.equal(r6.valores.length, 1);
    assert.equal(r6.valores[0].codigo, 'R1-B');
    assert.equal(r6.valores[0].cubTotal, 988.72);
    assert.equal(r6.possuiComposicao, true);

    const xml78 = `<root><node type="html" target_id="dados"><![CDATA[
      <h2>(NBR 12.721:2006) - Janeiro/2014</h2>
      <table><tr><th>PROJETOS - PADRÃO RESIDENCIAIS</th></tr></table>
      <table class="bordasimples"><tr><td>PADRÃO BAIXO</td></tr><tr><td>R-1</td><td>945,24</td></tr><tr><td>PIS</td><td>621,41</td></tr></table>
      <table class="bordasimples"><tr><td>PADRÃO NORMAL</td></tr><tr><td>R-8</td><td>944,40</td></tr></table>
      <table class="bordasimples"><tr><td>COMERCIAIS</td></tr><tr><td>PADRÃO NORMAL</td></tr><tr><td>CAL-8</td><td>1.083,78</td></tr></table>
    ]]></node></root>`;
    const r78 = parseMemoriaDesonerado78(xml78, { estado: 'GO', mes: 1, ano: 2014 });
    assert.equal(r78.possuiComposicao, false);
    assert.equal(r78.desonerado, true);
    assert.ok(r78.valores.some((v) => v.codigo === 'R1-B' && v.cubTotal === 945.24));
    assert.ok(r78.valores.some((v) => v.codigo === 'R8-N' && v.cubTotal === 944.40));

    const xml2 = `<root><node type="html" target_id="dados"><![CDATA[
      <tr class="rowdados row_even"><td>4</td><td>Cimento</td><td><div id="code_4">50kg</div></td><td><span id="e_atu_23,90">23,90</span></td></tr>
      <tr class="rowdados row_odd"><td>26</td><td>Pedreiro</td><td><div id="code_26">h c/e</div></td><td><span id="e_atu_15,18">15,18</span></td></tr>
    ]]></node></root>`;
    const r2 = parseMemoriaRep002(xml2, { estado: 'GO', mes: 1, ano: 2014, modalidade: 'COM_ENCARGOS' });
    assert.equal(r2.cimento50kg, true);
    assert.equal(r2.itens.length, 2);
    assert.equal(r2.itens[0].precoMediano, 23.9);
  });

  it('valida schemas orcalivre-cub-insumos e orcalivre-cub-manifest', () => {
    const pkgIns = {
      format: 'orcalivre-cub-insumos',
      schemaVersion: 1,
      tabelas: [
        {
          estado: 'GO',
          mes: 1,
          ano: 2026,
          itens: [
            { codigo: 4, modalidade: 'PADRAO', precoMediano: 33.0 },
            { codigo: 26, modalidade: 'COM_ENCARGOS', precoMediano: 31.94 },
          ],
        },
      ],
    };
    assert.equal(validarPacoteCubInsumos(pkgIns).valido, true);

    const pkgInsInvalido = {
      format: 'orcalivre-cub-insumos',
      schemaVersion: 1,
      tabelas: [
        {
          estado: 'GO',
          mes: 1,
          ano: 2026,
          itens: [
            { codigo: 4, modalidade: 'COM_ENCARGOS', precoMediano: 33.0 },
            { codigo: 26, modalidade: 'PADRAO', precoMediano: 31.94 },
          ],
        },
      ],
    };
    assert.equal(validarPacoteCubInsumos(pkgInsInvalido).valido, false);

    const manifest = {
      format: 'orcalivre-cub-manifest',
      schemaVersion: 1,
      ultimaAtualizacao: '2026-12-23T12:00:00Z',
      ultimoMesGlobal: '2026-11',
      ultimoMesPorUf: { GO: '2026-11', BR: '2026-11' },
      pacotes: {
        cubHistorico: {
          arquivo: 'orcalivre-cub-historico.json.gz',
          url: 'https://github.com/joaopaulo-rds/orcalivre/releases/download/dados-cub/orcalivre-cub-historico.json.gz',
          tamanhoBytes: 12345,
          sha256: 'a'.repeat(64),
          tipo: 'historico',
        },
        insumosHistorico: null,
        cubAnuais: [],
        insumosAnuais: [],
      },
    };
    assert.equal(validarManifestoCub(manifest).valido, true);
  });
});

describe('Etapa 9 — Travas de Integridade SINAPI (1, 2 e 3)', () => {
  it('Trava 1: detecta cabeçalho deslocado (linha 14) e rejeita aba com UF faltando', () => {
    const XLSX = requireDep('xlsx');
    const wb = XLSX.utils.book_new();
    const linhasExtras = Array.from({ length: 13 }, (_, i) => [`Info ${i}`]);
    const headerIns = ['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS];
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([...linhasExtras, headerIns, ['MAT', '00000370', 'AREIA', 'M3', 'CR', ...UFS.map(() => 100)]]),
      'ISD'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([...linhasExtras, headerIns, ['MAT', '00000370', 'AREIA', 'M3', 'CR', ...UFS.map(() => 95)]]),
      'ICD'
    );

    const hComp = ['Grupo', 'Código', 'Descrição', 'Unidade'];
    const sComp = ['', '', '', ''];
    for (const uf of UFS) { hComp.push(uf, null); sComp.push('Custo', '%AS'); }
    const pNd = UFS.flatMap(() => [80, 'C']);
    const pDs = UFS.flatMap(() => [70, 'C']);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...linhasExtras, hComp, sComp, ['SEDI', '104658', 'ALV', 'M2', ...pNd]]), 'CSD');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...linhasExtras, hComp, sComp, ['SEDI', '104658', 'ALV', 'M2', ...pDs]]), 'CCD');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Grupo', 'Código da Composição', 'Tipo Item', 'Código Item', 'Descrição', 'Unidade', 'Coeficiente'],
        ['SEDI', '104658', null, null, 'ALV', 'M2', null],
        ['SEDI', '104658', 'INSUMO', '00000370', 'AREIA', 'M3', 0.1],
      ]),
      'Analítico'
    );

    const pkg = extrairWorkbookSinapi(wb, { mes: 1, ano: 2026, validarVolumeMinimo: false });
    assert.equal(pkg.insumos[0].precos.naoDesonerado.SP, 100);
    assert.equal(pkg.insumos[0].precos.desonerado.SP, 95);

    // UF faltando (sem TO) → bloqueia explicitamente!
    const rowsSemTo = [['Classificação', 'Código', 'Descrição', 'Unidade', 'Origem', ...UFS.filter((u) => u !== 'TO')]];
    assert.throws(
      () => localizarCabecalhoAbaSinapi(rowsSemTo, 'INSUMOS', 'ISD'),
      /Layout da planilha da Caixa mudou/i
    );
  });

  it('Trava 2 e 3: bloqueia volume insuficiente e preços desonerado/não-desonerado idênticos', () => {
    const pequeno = {
      insumos: [
        { codigo: '00000370', precos: { naoDesonerado: { SP: 100 }, desonerado: { SP: 100 } } },
      ],
      composicoes: [],
    };
    const rVol = validarVolumeMinimoSinapi(pequeno);
    assert.equal(rVol.ok, false);
    assert.ok(rVol.erros.length >= 3);

    const rCons = validarConsistenciaPrecosSinapi(pequeno);
    assert.equal(rCons.ok, false);
    assert.ok(rCons.erros.some((e) => e.includes('idênticos')));
  });
});
