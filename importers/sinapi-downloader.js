#!/usr/bin/env node
'use strict';
// importers/sinapi-downloader.js — CLI de download e conversão automática do SINAPI (Caixa -> .json.gz)
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_TIMEOUT_MS,
  executarDownloadEConversaoSinapi,
} = require('./lib/sinapiDownloader');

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

function gravarRelatorio(caminho, dados) {
  if (!caminho) return;
  try {
    const abs = path.resolve(caminho);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(dados, null, 2), 'utf8');
  } catch (err) {
    console.warn(`⚠️ Não foi possível gravar relatório em ${caminho}: ${err.message}`);
  }
}

function exibirAjuda() {
  console.log(
    'Uso:\n' +
      '  node importers/sinapi-downloader.js --mais-recente [opções]\n' +
      '  node importers/sinapi-downloader.js --mes=11 --ano=2026 [opções]\n\n' +
      'Opções:\n' +
      '  --mes=MM                    Mês específico (1 a 12)\n' +
      '  --ano=AAAA                  Ano específico (2000 a 2100)\n' +
      '  --mais-recente              Testa mês atual e volta meses anteriores em caso de 404\n' +
      '  --tentar-meses=N            Quantos meses tentar no modo --mais-recente (padrão: 2)\n' +
      '  --out-dir=DIR               Diretório de saída (padrão: importers/out)\n' +
      '  --saida=CAMINHO             Caminho exato do arquivo .json.gz / .json de saída\n' +
      '  --cache-dir=DIR             Diretório de cache dos ZIPs (padrão: importers/.cache/sinapi)\n' +
      '  --sem-cache                 Ignora cache local e baixa novamente\n' +
      '  --sem-gzip                  Gera JSON sem compactação\n' +
      '  --ja-publicados=A,B         Lista CSV de competências AAAA-MM já publicadas\n' +
      '  --forcar                    Ignora --ja-publicados e reprocessa a competência\n' +
      '  --base-anterior=CAMINHO     Pacote .json/.json.gz anterior para a Trava 4 (salto anômalo)\n' +
      '  --limite-salto=0.30         Limite mediano da Trava 4 (padrão: 0.30 = ±30%)\n' +
      '  --timeout=60000             Timeout por tentativa em ms (padrão: 60000)\n' +
      '  --relatorio=CAMINHO.json    Caminho do relatório JSON de execução\n'
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h) {
    exibirAjuda();
    process.exitCode = 0;
    return;
  }

  const outDir = args['out-dir']
    ? path.resolve(args['out-dir'])
    : path.resolve(__dirname, 'out');
  const cacheDir = args['cache-dir']
    ? path.resolve(args['cache-dir'])
    : path.resolve(__dirname, '.cache', 'sinapi');
  const relatorioPath = args.relatorio
    ? path.resolve(args.relatorio)
    : path.join(outDir, 'relatorio-sinapi.json');

  const inicio = Date.now();
  const mes = args.mes !== undefined ? parseInt(args.mes, 10) : undefined;
  const ano = args.ano !== undefined ? parseInt(args.ano, 10) : undefined;
  const maisRecente = Boolean(args['mais-recente'] || (mes === undefined && ano === undefined));

  try {
    const resultado = await executarDownloadEConversaoSinapi({
      mes,
      ano,
      maisRecente,
      tentarMeses: args['tentar-meses'] ? parseInt(args['tentar-meses'], 10) : 2,
      outDir,
      saida: args.saida || null,
      cacheDir,
      usarCache: !args['sem-cache'],
      gzip: !args['sem-gzip'],
      jaPublicados: args['ja-publicados'] || '',
      forcar: Boolean(args.forcar),
      baseAnteriorPath: args['base-anterior'] || null,
      limiteSalto: args['limite-salto'] ? parseFloat(args['limite-salto']) : 0.30,
      timeoutMs: args.timeout ? parseInt(args.timeout, 10) : DEFAULT_TIMEOUT_MS,
      log: (msg) => console.log(`[SINAPI] ${msg}`),
    });

    const duracaoSeg = Number(((Date.now() - inicio) / 1000).toFixed(1));
    const relatorio = { ...resultado, duracaoSeg };
    gravarRelatorio(relatorioPath, relatorio);

    if (resultado.status === 'sucesso') {
      console.log('✅ Pacote SINAPI baixado e convertido com sucesso!');
      console.log(`   Referência:  ${resultado.referencia.ref}`);
      console.log(`   Origem ZIP:  ${resultado.origemZip} (${(resultado.bytesZip / 1024 / 1024).toFixed(2)} MB)`);
      console.log(`   Insumos:     ${resultado.stats.insumos.toLocaleString('pt-BR')} (${resultado.stats.precosInsumo.toLocaleString('pt-BR')} preços)`);
      console.log(`   Composições: ${resultado.stats.composicoes.toLocaleString('pt-BR')} (${resultado.stats.precosComposicao.toLocaleString('pt-BR')} preços)`);
      console.log(`   Analítico:   ${resultado.stats.analitico.toLocaleString('pt-BR')} itens`);
      console.log(`   Arquivo:     ${resultado.caminhoPacote} (${(resultado.bytesPacote / 1024 / 1024).toFixed(2)} MB)`);
      console.log(`   Tempo:       ${duracaoSeg}s`);
    } else if (resultado.status === 'ja_publicado') {
      console.log(`ℹ️ ${resultado.motivo}`);
    } else {
      console.log(`ℹ️ ${resultado.motivo}`);
    }

    process.exitCode = 0;
  } catch (err) {
    const duracaoSeg = Number(((Date.now() - inicio) / 1000).toFixed(1));
    const relatorio = {
      status: 'erro',
      codigoErro: err.code || 'ERRO',
      motivo: err.message,
      referencia: err.referencia || null,
      tentativas: err.tentativas || [],
      duracaoSeg,
      executadoEm: new Date().toISOString(),
    };
    gravarRelatorio(relatorioPath, relatorio);

    console.error(`❌ Erro [${relatorio.codigoErro}]: ${err.message}`);
    process.exitCode = 1;
  }
}

main();
