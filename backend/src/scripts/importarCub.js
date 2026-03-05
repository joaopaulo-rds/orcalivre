'use strict';
/**
 * src/scripts/importarCub.js
 *
 * Importa os valores do CUB a partir de um arquivo de texto (.txt)
 * ou PDF (.pdf) no formato Relatório 5 (cub.org.br / Sinduscon estadual).
 *
 * Uso (dentro da pasta backend/):
 *   node src/scripts/importarCub.js --arquivo=caminho/do/arquivo.txt
 *   node src/scripts/importarCub.js --arquivo=caminho/do/arquivo.pdf
 *
 * O script é idempotente:
 *   - Se o registro (estado + mês + projeto) já existir → atualiza
 *   - Se não existir → insere
 *   - Codes não encontrados em cub_projetos_padrao → aviso e pulo
 */

require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { parseCub }     = require('../services/cubParser');

const prisma = new PrismaClient();

// ─── Utilitário de argumentos CLI ───────────────────────────
function getArg(name) {
  const found = process.argv.find(a => a.startsWith(`--${name}=`));
  return found ? found.split('=').slice(1).join('=') : null;
}

// ─── Formatação de mês para exibição ────────────────────────
function formatarMes(date) {
  return date.toLocaleDateString('pt-BR', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

// ─── Extração de texto do PDF ────────────────────────────────
async function extrairTextoPDF(arquivoPath) {
  const pdfParse = require('pdf-parse');
  const buffer   = fs.readFileSync(arquivoPath);
  const data     = await pdfParse(buffer);
  return data.text;
}

// ─── Script principal ────────────────────────────────────────
async function main() {
  const arquivoArg = getArg('arquivo');

  if (!arquivoArg) {
    console.error('Uso: node src/scripts/importarCub.js --arquivo=caminho/do/arquivo.txt');
    process.exit(1);
  }

  const arquivoPath = path.resolve(arquivoArg);

  if (!fs.existsSync(arquivoPath)) {
    console.error(`❌ Arquivo não encontrado: ${arquivoPath}`);
    process.exit(1);
  }

  const ext = path.extname(arquivoPath).toLowerCase();

  if (ext !== '.txt' && ext !== '.pdf') {
    console.error(`❌ Formato não suportado: "${ext}". Use .txt ou .pdf`);
    process.exit(1);
  }

  console.log(`\n📄 Importando CUB`);
  console.log(`   Arquivo: ${arquivoPath}`);
  console.log(`   Formato: ${ext === '.pdf' ? 'PDF (extração automática)' : 'Texto'}\n`);

  // ── Obter texto (txt direto, pdf via pdf-parse) ───────────
  let texto;
  if (ext === '.pdf') {
    console.log('   ⏳ Extraindo texto do PDF...');
    texto = await extrairTextoPDF(arquivoPath);
    console.log('   ✓  Texto extraído\n');
  } else {
    texto = fs.readFileSync(arquivoPath, 'utf8');
  }

  // ── Parsear o texto ──────────────────────────────────────
  const dados = parseCub(texto);

  // Validações de cabeçalho
  if (!dados.estado) {
    console.error('❌ Estado (UF) não detectado.');
    console.error('   O arquivo deve conter uma linha como: "Sinduscon-GO"');
    process.exit(1);
  }
  if (!dados.mesReferencia) {
    console.error('❌ Mês/ano de referência não detectado.');
    console.error('   O arquivo deve conter uma linha como: "Janeiro/2026"');
    process.exit(1);
  }
  if (dados.registros.length === 0) {
    console.error('❌ Nenhum dado de projeto encontrado no arquivo.');
    console.error('   Verifique se o formato está correto (colunas "Item", "Total", etc.).');
    process.exit(1);
  }

  console.log(`   Estado:      ${dados.estado}`);
  console.log(`   Referência:  ${formatarMes(dados.mesReferencia)}`);
  console.log(`   Desonerado:  ${dados.desonerado ? 'Sim' : 'Não'}`);
  console.log(`   Projetos:    ${dados.registros.length} encontrados\n`);

  // ── Processar cada registro ──────────────────────────────
  let inseridos   = 0;
  let atualizados = 0;
  let ignorados   = 0;

  for (const reg of dados.registros) {

    // Buscar projeto-padrão pelo código
    const projeto = await prisma.cubProjetoPadrao.findUnique({
      where: { codigo: reg.codigo },
    });

    if (!projeto) {
      console.warn(`   ⚠  "${reg.codigo}" não encontrado em cub_projetos_padrao — ignorado.`);
      ignorados++;
      continue;
    }

    // Verificar se já existe registro para (estado + mês + projeto + desonerado)
    const existente = await prisma.cubValor.findUnique({
      where: {
        estado_mesReferencia_projetoPadraoId_desonerado: {
          estado:          dados.estado,
          mesReferencia:   dados.mesReferencia,
          projetoPadraoId: projeto.id,
          desonerado:      dados.desonerado,
        },
      },
    });

    const payload = {
      materiais:               reg.materiais,
      maoDeObra:               reg.maoDeObra,
      despesasAdministrativas: reg.despesasAdministrativas,
      equipamentos:            reg.equipamentos,
      cubTotal:                reg.cubTotal,
      fonte:                   dados.fonte,
    };

    const totalFormatado = `R$ ${reg.cubTotal.toFixed(2).replace('.', ',')}`;

    if (existente) {
      await prisma.cubValor.update({
        where: { id: existente.id },
        data:  payload,
      });
      console.log(`   ↺  ${reg.codigo.padEnd(10)} atualizado   (Total: ${totalFormatado})`);
      atualizados++;
    } else {
      await prisma.cubValor.create({
        data: {
          estado:          dados.estado,
          mesReferencia:   dados.mesReferencia,
          projetoPadraoId: projeto.id,
          desonerado:      dados.desonerado,
          ...payload,
        },
      });
      console.log(`   +  ${reg.codigo.padEnd(10)} inserido     (Total: ${totalFormatado})`);
      inseridos++;
    }
  }

  // ── Resumo final ─────────────────────────────────────────
  console.log('\n✅ Importação concluída!');
  console.log(`   Inseridos:   ${inseridos}`);
  console.log(`   Atualizados: ${atualizados}`);
  if (ignorados > 0) {
    console.log(`   Ignorados:   ${ignorados} (códigos não encontrados na base)`);
  }
}

main()
  .catch(err => {
    console.error('\n❌ Erro durante a importação:', err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
