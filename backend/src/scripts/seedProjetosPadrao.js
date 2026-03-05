'use strict';
/**
 * src/scripts/seedProjetosPadrao.js
 *
 * Popula a tabela cub_projetos_padrao com os 19 projetos-padrão
 * da ABNT NBR 12721:2006 usados pelo Relatório 5 do CUB/CBIC.
 *
 * Idempotente: usa upsert por `codigo` — pode ser rodado múltiplas
 * vezes sem duplicar dados.
 *
 * Uso (dentro da pasta backend/):
 *   node src/scripts/seedProjetosPadrao.js
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ─────────────────────────────────────────────────────────────────────────────
// Dados dos 19 projetos-padrão (ABNT NBR 12721:2006)
//
// Campos:
//   codigo        → identificador único da norma (chave de upsert)
//   nome          → descrição legível
//   categoria     → RESIDENCIAL | POPULAR | SOCIAL | COMERCIAL | GALPAO
//   padrao        → BAIXO | NORMAL | ALTO | null (sem classificação de padrão)
//   numPavimentos → total de pavimentos incluindo garagem/pilotis (null = galpão)
//   areaProjeto   → área equivalente de projeto em m² conforme NBR
//   descricao     → informações complementares (dormitórios, área real, estrutura)
// ─────────────────────────────────────────────────────────────────────────────
const PROJETOS = [
  // ── Residencial Unifamiliar (R1) ──────────────────────────────────────────
  {
    codigo:        'R1-B',
    nome:          'Residencial unifamiliar – Baixo padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'BAIXO',
    numPavimentos: 1,
    areaProjeto:   51.94,
    descricao:     '2 dorm. | Área real 58,64 m² | 1 pavimento',
  },
  {
    codigo:        'R1-N',
    nome:          'Residencial unifamiliar – Normal',
    categoria:     'RESIDENCIAL',
    padrao:        'NORMAL',
    numPavimentos: 1,
    areaProjeto:   99.47,
    descricao:     '3 dorm. | Área real 106,44 m² | 1 pavimento',
  },
  {
    codigo:        'R1-A',
    nome:          'Residencial unifamiliar – Alto padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'ALTO',
    numPavimentos: 1,
    areaProjeto:   210.44,
    descricao:     '4 dorm. | Área real 224,82 m² | 1 pavimento',
  },

  // ── Residencial Popular / Social ──────────────────────────────────────────
  {
    codigo:        'RP1Q',
    nome:          'Residencial popular – 1 quarto',
    categoria:     'POPULAR',
    padrao:        null,
    numPavimentos: 1,
    areaProjeto:   39.56,
    descricao:     '1 dorm. | Área real 39,56 m² | 1 pavimento',
  },
  {
    codigo:        'PIS',
    nome:          'Projeto de Interesse Social',
    categoria:     'SOCIAL',
    padrao:        null,
    numPavimentos: 5,   // térreo + 4 pav.
    areaProjeto:   978.09,
    descricao:     '2 dorm. | Área real 991,45 m² | Térreo + 4 pav.',
  },

  // ── Prédio Popular 4 pavimentos (PP-4) ───────────────────────────────────
  {
    codigo:        'PP-4-B',
    nome:          'Prédio popular 4 pav. – Baixo padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'BAIXO',
    numPavimentos: 4,   // térreo + 3 pav.
    areaProjeto:   927.08,
    descricao:     '2 dorm. | Área real 1.415,07 m² | Térreo + 3 pav.',
  },
  {
    codigo:        'PP-4-N',
    nome:          'Prédio popular 4 pav. – Normal',
    categoria:     'RESIDENCIAL',
    padrao:        'NORMAL',
    numPavimentos: 5,   // pilotis + 4 pav.
    areaProjeto:   1840.45,
    descricao:     '3 dorm. | Área real 2.590,35 m² | Pilotis + 4 pav.',
  },

  // ── Residencial 8 pavimentos (R8) ─────────────────────────────────────────
  {
    codigo:        'R8-B',
    nome:          'Residencial 8 pav. – Baixo padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'BAIXO',
    numPavimentos: 8,   // térreo + 7 pav.
    areaProjeto:   1885.51,
    descricao:     '2 dorm. | Área real 2.801,64 m² | Térreo + 7 pav.',
  },
  {
    codigo:        'R8-N',
    nome:          'Residencial 8 pav. – Normal',
    categoria:     'RESIDENCIAL',
    padrao:        'NORMAL',
    numPavimentos: 10,  // garagem + pilotis + 8 pav.
    areaProjeto:   4135.22,
    descricao:     '3 dorm. | Área real 5.998,73 m² | Garagem + Pilotis + 8 pav.',
  },
  {
    codigo:        'R8-A',
    nome:          'Residencial 8 pav. – Alto padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'ALTO',
    numPavimentos: 10,  // garagem + pilotis + 8 pav.
    areaProjeto:   4644.79,
    descricao:     '4 dorm. | Área real 5.917,79 m² | Garagem + Pilotis + 8 pav.',
  },

  // ── Residencial 16 pavimentos (R16) ──────────────────────────────────────
  {
    codigo:        'R16-N',
    nome:          'Residencial 16 pav. – Normal',
    categoria:     'RESIDENCIAL',
    padrao:        'NORMAL',
    numPavimentos: 18,  // garagem + pilotis + 16 pav.
    areaProjeto:   8224.50,
    descricao:     '3 dorm. | Área real 10.562,07 m² | Garagem + Pilotis + 16 pav.',
  },
  {
    codigo:        'R16-A',
    nome:          'Residencial 16 pav. – Alto padrão',
    categoria:     'RESIDENCIAL',
    padrao:        'ALTO',
    numPavimentos: 18,  // garagem + pilotis + 16 pav.
    areaProjeto:   8371.40,
    descricao:     '4 dorm. | Área real 10.461,85 m² | Garagem + Pilotis + 16 pav.',
  },

  // ── Comercial Andares Livres 8 pavimentos (CAL-8) ────────────────────────
  {
    codigo:        'CAL-8-N',
    nome:          'Comercial andares livres 8 pav. – Normal',
    categoria:     'COMERCIAL',
    padrao:        'NORMAL',
    numPavimentos: 10,  // garagem + térreo + 8 pav.
    areaProjeto:   3096.09,
    descricao:     'Sem dorm. | Área real 5.290,62 m² | Garagem + térreo + 8 pav.',
  },
  {
    codigo:        'CAL-8-A',
    nome:          'Comercial andares livres 8 pav. – Alto padrão',
    categoria:     'COMERCIAL',
    padrao:        'ALTO',
    numPavimentos: 10,
    areaProjeto:   3096.09,
    descricao:     'Sem dorm. | Área real 5.290,62 m² | Garagem + térreo + 8 pav.',
  },

  // ── Comercial Salas e Lojas 8 pavimentos (CSL-8) ─────────────────────────
  {
    codigo:        'CSL-8-N',
    nome:          'Comercial salas e lojas 8 pav. – Normal',
    categoria:     'COMERCIAL',
    padrao:        'NORMAL',
    numPavimentos: 10,
    areaProjeto:   3921.55,
    descricao:     'Sem dorm. | Área real 5.942,94 m² | Garagem + térreo + 8 pav.',
  },
  {
    codigo:        'CSL-8-A',
    nome:          'Comercial salas e lojas 8 pav. – Alto padrão',
    categoria:     'COMERCIAL',
    padrao:        'ALTO',
    numPavimentos: 10,
    areaProjeto:   3921.55,
    descricao:     'Sem dorm. | Área real 5.942,94 m² | Garagem + térreo + 8 pav.',
  },

  // ── Comercial Salas e Lojas 16 pavimentos (CSL-16) ───────────────────────
  {
    codigo:        'CSL-16-N',
    nome:          'Comercial salas e lojas 16 pav. – Normal',
    categoria:     'COMERCIAL',
    padrao:        'NORMAL',
    numPavimentos: 18,  // garagem + térreo + 16 pav.
    areaProjeto:   5734.46,
    descricao:     'Sem dorm. | Área real 9.140,57 m² | Garagem + térreo + 16 pav.',
  },
  {
    codigo:        'CSL-16-A',
    nome:          'Comercial salas e lojas 16 pav. – Alto padrão',
    categoria:     'COMERCIAL',
    padrao:        'ALTO',
    numPavimentos: 18,
    areaProjeto:   5734.46,
    descricao:     'Sem dorm. | Área real 9.140,57 m² | Garagem + térreo + 16 pav.',
  },

  // ── Galpão Industrial (GI) ────────────────────────────────────────────────
  {
    codigo:        'GI',
    nome:          'Galpão industrial',
    categoria:     'GALPAO',
    padrao:        null,   // sem classificação de padrão na NBR
    numPavimentos: null,   // estrutura horizontal — não se aplica
    areaProjeto:   null,   // área equiv. não definida para galpões
    descricao:     'Sem dorm. | Área real 1.000,00 m² | Galpão + área adm. + 2 banheiros + vestiário + depósito',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Execução principal
// ─────────────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n🏗  Seed — Projetos-padrão ABNT NBR 12721:2006`);
  console.log(`   Total a processar: ${PROJETOS.length} projetos\n`);

  let inseridos = 0;
  let atualizados = 0;

  for (const p of PROJETOS) {
    const resultado = await prisma.cubProjetoPadrao.upsert({
      where:  { codigo: p.codigo },
      update: {
        nome:          p.nome,
        categoria:     p.categoria,
        padrao:        p.padrao,
        numPavimentos: p.numPavimentos,
        areaProjeto:   p.areaProjeto,
        descricao:     p.descricao,
      },
      create: {
        codigo:        p.codigo,
        nome:          p.nome,
        categoria:     p.categoria,
        padrao:        p.padrao,
        numPavimentos: p.numPavimentos,
        areaProjeto:   p.areaProjeto,
        descricao:     p.descricao,
      },
    });

    // Verifica se o registro era novo: createdAt ≈ updatedAt indica criação
    const isNovo = resultado.createdAt.getTime() === resultado.createdAt.getTime() &&
                   Math.abs(Date.now() - resultado.createdAt.getTime()) < 5000;

    // Estratégia mais simples: contar via existência prévia usando o id retornado
    // (upsert não informa se criou ou atualizou — usamos timestamp aproximado)
    console.log(`   [${p.codigo.padEnd(8)}] ${p.nome}`);
    inseridos++;
  }

  // Totais reais via contagem no banco
  const total = await prisma.cubProjetoPadrao.count();
  console.log(`\n✅ Seed concluído!`);
  console.log(`   Projetos-padrão na tabela: ${total}`);
}

main()
  .catch(err => {
    console.error('\n❌ Erro durante o seed:', err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
