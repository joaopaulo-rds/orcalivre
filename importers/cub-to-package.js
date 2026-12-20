#!/usr/bin/env node
'use strict';
const path = require('path');
const { converterArquivosCubParaPacote, salvarPacoteCub } = require('./lib/cubPdfConverter');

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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const entrada = args.entrada || args.arquivo;

  if (!entrada || args.help) {
    console.log(
      'Uso:\n' +
      '  node importers/cub-to-package.js --entrada=backend/dados-cub [--saida=cub.json] [--gzip]\n' +
      '  node importers/cub-to-package.js --arquivo=relatorio5.pdf [--estado=GO] [--mes=1] [--ano=2026] [--desonerado=false] [--saida=cub.json]'
    );
    process.exit(args.help ? 0 : 1);
  }

  const overrides = {};
  if (args.estado) overrides.estado = args.estado;
  if (args.mes) overrides.mes = parseInt(args.mes, 10);
  if (args.ano) overrides.ano = parseInt(args.ano, 10);
  if (args.desonerado !== undefined) overrides.desonerado = String(args.desonerado) === 'true';
  if (args.fonte) overrides.fonte = args.fonte;

  const gzip = Boolean(args.gzip);
  const inicio = Date.now();

  console.log(`📦 Convertendo Relatório 5 CUB: ${entrada}`);
  const pacote = await converterArquivosCubParaPacote(entrada, overrides);

  const saidaPadrao = path.resolve(process.cwd(), gzip ? 'cub.json.gz' : 'cub.json');
  const { caminho, bytes } = salvarPacoteCub(pacote, args.saida || saidaPadrao, { gzip });
  const totalValores = pacote.tabelas.reduce((acc, t) => acc + t.valores.length, 0);
  const duracaoSeg = ((Date.now() - inicio) / 1000).toFixed(2);

  console.log('✅ Pacote CUB gerado com sucesso!');
  console.log(`   Tabelas: ${pacote.tabelas.length}`);
  console.log(`   Valores: ${totalValores}`);
  for (const t of pacote.tabelas) {
    const mod = t.desonerado ? 'COM desoneração' : 'SEM desoneração';
    console.log(`   - ${t.estado} ${String(t.mes).padStart(2, '0')}/${t.ano} (${mod}): ${t.valores.length} projetos`);
  }
  console.log(`   Arquivo: ${caminho} (${(bytes / 1024).toFixed(1)} KB)`);
  console.log(`   Tempo:   ${duracaoSeg}s`);
}

main().catch((err) => {
  console.error('❌ Erro ao converter CUB:', err.message);
  process.exit(1);
});
