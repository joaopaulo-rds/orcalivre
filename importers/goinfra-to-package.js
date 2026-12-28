#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const {
  inspecionarArquivoGoinfra,
  converterArquivosGoinfraParaPacote,
  salvarPacoteGoinfra,
} = require('./lib/goinfraXlsConverter');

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

  if ((!args.dir && !args.arquivos) || args.help) {
    console.log(
      'Uso:\n' +
      '  node importers/goinfra-to-package.js --dir=<pasta-com-xls> [--saida=pacote.json.gz] [--sem-gzip]\n' +
      '  node importers/goinfra-to-package.js --arquivos=a.xls,b.xls,... [--saida=pacote.json.gz] [--sem-gzip]'
    );
    process.exit(args.help ? 0 : 1);
  }

  let caminhos = [];
  if (args.dir) {
    const dirAbs = path.resolve(args.dir);
    const entries = fs.readdirSync(dirAbs)
      .filter((f) => /\.(xls|xlsx)$/i.test(f))
      .map((f) => path.join(dirAbs, f));

    // Ignora automaticamente arquivos que não sejam de Obras Civis quando lidos de uma pasta mista
    for (const c of entries) {
      const info = inspecionarArquivoGoinfra(c);
      if (info.valido) {
        caminhos.push(c);
      } else {
        console.warn(`⚠️  Ignorado "${path.basename(c)}": ${info.erro}`);
      }
    }
  } else {
    caminhos = String(args.arquivos)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => path.resolve(s));
  }

  if (caminhos.length === 0) {
    throw new Error('Nenhum arquivo GOINFRA de Obras Civis válido encontrado.');
  }

  const inicio = Date.now();
  const gzip = !args['sem-gzip'];

  console.log(`📦 Convertendo ${caminhos.length} arquivo(s) GOINFRA...`);
  const pacote = converterArquivosGoinfraParaPacote(caminhos);

  const refStr = `${pacote.referencia.ano}-${String(pacote.referencia.mes).padStart(2, '0')}`;
  const saidaPadrao = path.resolve(
    process.cwd(),
    `orcalivre-goinfra-${refStr}.${gzip ? 'json.gz' : 'json'}`
  );
  const { caminho, bytes } = salvarPacoteGoinfra(pacote, args.saida || saidaPadrao, { gzip });

  const totalItensAnalitico = pacote.composicoes.reduce((acc, c) => acc + c.itens.length, 0);
  const duracaoSeg = ((Date.now() - inicio) / 1000).toFixed(1);

  console.log('✅ Pacote GOINFRA gerado com sucesso!');
  console.log(`   Referência:  ${refStr} (Sem: ${pacote.referencia.tabelaSemDeson || '—'} | Com: ${pacote.referencia.tabelaComDeson || '—'})`);
  console.log(`   Insumos:     ${pacote.insumos.length.toLocaleString('pt-BR')}`);
  console.log(`   Composições: ${pacote.composicoes.length.toLocaleString('pt-BR')}`);
  console.log(`   Analítico:   ${totalItensAnalitico.toLocaleString('pt-BR')} itens`);
  console.log(`   Arquivo:     ${caminho} (${(bytes / 1024).toFixed(1)} KB)`);
  console.log(`   Tempo:       ${duracaoSeg}s`);
}

try {
  main();
} catch (err) {
  console.error('❌ Erro ao converter GOINFRA:', err.message);
  process.exit(1);
}
