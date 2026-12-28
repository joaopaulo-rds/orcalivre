#!/usr/bin/env node
'use strict';
const path = require('path');
const { converterXlsxParaPacoteSinapi, salvarPacoteSinapi } = require('./lib/sinapiXlsxConverter');

function parseArgs(argv) {
  const args = {};
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const semPrefixo = raw.slice(2);
    const idx = semPrefixo.indexOf('=');
    if (idx === -1) {
      args[semPrefixo] = true;
    } else {
      args[semPrefixo.slice(0, idx)] = semPrefixo.slice(idx + 1);
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const arquivo = args.arquivo || args.entrada;

  if (!arquivo || args.help) {
    console.log(
      'Uso:\n' +
      '  node importers/sinapi-to-package.js --arquivo=SINAPI_Referencia_2026_01.xlsx [--mes=1] [--ano=2026] [--saida=pacote.sinapi.json.gz] [--sem-gzip]'
    );
    process.exit(args.help ? 0 : 1);
  }

  const inicio = Date.now();
  const mes = args.mes ? parseInt(args.mes, 10) : undefined;
  const ano = args.ano ? parseInt(args.ano, 10) : undefined;
  const gzip = !args['sem-gzip'];

  console.log(`📦 Convertendo planilha SINAPI: ${arquivo}`);
  const pacote = converterXlsxParaPacoteSinapi(arquivo, { mes, ano });

  const refStr = `${pacote.referencia.ano}-${String(pacote.referencia.mes).padStart(2, '0')}`;
  const saidaPadrao = path.resolve(
    process.cwd(),
    `orcalivre-sinapi-${refStr}.${gzip ? 'json.gz' : 'json'}`
  );
  const { caminho, bytes } = salvarPacoteSinapi(pacote, args.saida || saidaPadrao, { gzip });

  const totalPrecosInsumo = pacote.insumos.reduce(
    (acc, i) => acc + Object.keys(i.precos.naoDesonerado).length + Object.keys(i.precos.desonerado).length,
    0
  );
  const totalPrecosComp = pacote.composicoes.reduce(
    (acc, c) => acc + Object.keys(c.precos.naoDesonerado).length + Object.keys(c.precos.desonerado).length,
    0
  );
  const totalAnalitico = pacote.composicoes.reduce((acc, c) => acc + c.itens.length, 0);
  const duracaoSeg = ((Date.now() - inicio) / 1000).toFixed(1);

  console.log('✅ Pacote SINAPI gerado com sucesso!');
  console.log(`   Referência:  ${refStr}`);
  console.log(`   Insumos:     ${pacote.insumos.length.toLocaleString('pt-BR')} (${totalPrecosInsumo.toLocaleString('pt-BR')} preços)`);
  console.log(`   Composições: ${pacote.composicoes.length.toLocaleString('pt-BR')} (${totalPrecosComp.toLocaleString('pt-BR')} preços)`);
  console.log(`   Analítico:   ${totalAnalitico.toLocaleString('pt-BR')} itens`);
  console.log(`   Arquivo:     ${caminho} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`   Tempo:       ${duracaoSeg}s`);
}

try {
  main();
} catch (err) {
  console.error('❌ Erro ao converter SINAPI:', err.message);
  process.exit(1);
}
