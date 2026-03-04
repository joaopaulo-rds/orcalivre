'use strict';
/**
 * scripts/seedInsumosTeste.js
 * Insere insumos SINAPI de teste para validar o matching automático.
 * Uso: node scripts/seedInsumosTeste.js
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const INSUMOS = [
  // ── CONCRETO / ESTRUTURA ──────────────────────────────────────────
  { codigo: '92575', descricao: 'PILAR DE CONCRETO ARMADO FCK 25 MPA', unidade: 'M3', precoDesonerado: 1650.00, categoria: 'ESTRUTURA' },
  { codigo: '92576', descricao: 'VIGA DE CONCRETO ARMADO FCK 25 MPA', unidade: 'M3', precoDesonerado: 1580.00, categoria: 'ESTRUTURA' },
  { codigo: '92577', descricao: 'LAJE DE CONCRETO ARMADO FCK 25 MPA', unidade: 'M3', precoDesonerado: 1420.00, categoria: 'ESTRUTURA' },
  { codigo: '92578', descricao: 'CONCRETO USINADO BOMBEADO FCK 25 MPA', unidade: 'M3', precoDesonerado: 520.00, categoria: 'ESTRUTURA' },
  { codigo: '92579', descricao: 'CONCRETO USINADO FCK 20 MPA', unidade: 'M3', precoDesonerado: 480.00, categoria: 'ESTRUTURA' },
  { codigo: '92580', descricao: 'CONCRETO USINADO FCK 30 MPA', unidade: 'M3', precoDesonerado: 560.00, categoria: 'ESTRUTURA' },
  { codigo: '74138', descricao: 'ACO CA-50 PARA ARMACAO DE CONCRETO', unidade: 'KG', precoDesonerado: 8.90, categoria: 'ESTRUTURA' },
  { codigo: '74139', descricao: 'ACO CA-60 PARA ARMACAO DE CONCRETO', unidade: 'KG', precoDesonerado: 9.20, categoria: 'ESTRUTURA' },

  // ── FUNDAÇÃO ──────────────────────────────────────────────────────
  { codigo: '72949', descricao: 'ESCAVACAO MANUAL DE VALA EM SOLO DE 1A CATEGORIA', unidade: 'M3', precoDesonerado: 42.00, categoria: 'FUNDACAO' },
  { codigo: '72950', descricao: 'BALDRAME DE CONCRETO ARMADO FCK 20 MPA', unidade: 'M3', precoDesonerado: 980.00, categoria: 'FUNDACAO' },
  { codigo: '72951', descricao: 'SAPATA DE CONCRETO ARMADO FCK 25 MPA', unidade: 'M3', precoDesonerado: 1100.00, categoria: 'FUNDACAO' },
  { codigo: '72952', descricao: 'RADIER DE CONCRETO ARMADO FCK 20 MPA', unidade: 'M2', precoDesonerado: 85.00, categoria: 'FUNDACAO' },
  { codigo: '72953', descricao: 'ESTACA STRAUSS DIAMETRO 30CM', unidade: 'M', precoDesonerado: 95.00, categoria: 'FUNDACAO' },

  // ── ALVENARIA ─────────────────────────────────────────────────────
  { codigo: '87871', descricao: 'ALVENARIA DE VEDACAO EM BLOCO CERAMICO 9X19X19CM', unidade: 'M2', precoDesonerado: 48.00, categoria: 'ALVENARIA' },
  { codigo: '87872', descricao: 'ALVENARIA DE VEDACAO EM TIJOLO CERAMICO 6 FUROS', unidade: 'M2', precoDesonerado: 38.00, categoria: 'ALVENARIA' },
  { codigo: '87873', descricao: 'ALVENARIA DE BLOCO DE CONCRETO 14X19X39CM', unidade: 'M2', precoDesonerado: 72.00, categoria: 'ALVENARIA' },

  // ── COBERTURA ─────────────────────────────────────────────────────
  { codigo: '74085', descricao: 'TELHA METALICA TRAPEZOIDAL GALVANIZADA E=0,5MM', unidade: 'M2', precoDesonerado: 62.00, categoria: 'COBERTURA' },
  { codigo: '74086', descricao: 'TELHAMENTO COM TELHA CERAMICA COLONIAL', unidade: 'M2', precoDesonerado: 75.00, categoria: 'COBERTURA' },
  { codigo: '74087', descricao: 'ESTRUTURA METALICA PARA COBERTURA INDUSTRIAL', unidade: 'KG', precoDesonerado: 12.50, categoria: 'COBERTURA' },
  { codigo: '74088', descricao: 'CALHA DE CHAPA GALVANIZADA N24', unidade: 'M', precoDesonerado: 48.00, categoria: 'COBERTURA' },
  { codigo: '74089', descricao: 'FORRO DE PVC LISO', unidade: 'M2', precoDesonerado: 35.00, categoria: 'COBERTURA' },
  { codigo: '74090', descricao: 'FORRO DE GESSO EM PLACA', unidade: 'M2', precoDesonerado: 42.00, categoria: 'COBERTURA' },

  // ── PISO ──────────────────────────────────────────────────────────
  { codigo: '87891', descricao: 'CONTRAPISO DE ARGAMASSA TRAÇO 1:4', unidade: 'M2', precoDesonerado: 28.00, categoria: 'PISO' },
  { codigo: '87892', descricao: 'PISO CERAMICO ESMALTADO PEI-4 45X45CM', unidade: 'M2', precoDesonerado: 55.00, categoria: 'PISO' },
  { codigo: '87893', descricao: 'PISO PORCELANATO POLIDO 60X60CM', unidade: 'M2', precoDesonerado: 95.00, categoria: 'PISO' },
  { codigo: '87894', descricao: 'PISO DE CONCRETO POLIDO INDUSTRIAL', unidade: 'M2', precoDesonerado: 38.00, categoria: 'PISO' },

  // ── REVESTIMENTO ──────────────────────────────────────────────────
  { codigo: '87301', descricao: 'CHAPISCO DE ARGAMASSA DE CIMENTO E AREIA', unidade: 'M2', precoDesonerado: 8.50, categoria: 'REVESTIMENTO' },
  { codigo: '87302', descricao: 'EMBOCO E REBOCO DE ARGAMASSA TRAÇO 1:2:8', unidade: 'M2', precoDesonerado: 22.00, categoria: 'REVESTIMENTO' },
  { codigo: '87303', descricao: 'REBOCO PROJETADO DE ARGAMASSA INDUSTRIALIZADA', unidade: 'M2', precoDesonerado: 18.00, categoria: 'REVESTIMENTO' },
  { codigo: '87304', descricao: 'MASSA CORRIDA PVA PARA PAREDES INTERNAS', unidade: 'M2', precoDesonerado: 12.00, categoria: 'REVESTIMENTO' },
  { codigo: '87305', descricao: 'PINTURA LATEX PVA DUAS DEMAOS', unidade: 'M2', precoDesonerado: 14.00, categoria: 'REVESTIMENTO' },
  { codigo: '87306', descricao: 'PINTURA ACRILICA TRES DEMAOS', unidade: 'M2', precoDesonerado: 22.00, categoria: 'REVESTIMENTO' },

  // ── ESQUADRIAS ────────────────────────────────────────────────────
  { codigo: '74220', descricao: 'PORTA DE MADEIRA SEMI-OCA 80X210CM', unidade: 'UN', precoDesonerado: 320.00, categoria: 'ESQUADRIA' },
  { codigo: '74221', descricao: 'JANELA DE ALUMINIO CORRER 120X100CM', unidade: 'UN', precoDesonerado: 480.00, categoria: 'ESQUADRIA' },
  { codigo: '74222', descricao: 'PORTA DE ACO DUPLA GALVANIZADA 200X200CM', unidade: 'UN', precoDesonerado: 1850.00, categoria: 'ESQUADRIA' },

  // ── HIDRÁULICA ────────────────────────────────────────────────────
  { codigo: '89636', descricao: 'TUBULACAO PVC SOLDAVEL AGUA FRIA DN 25MM', unidade: 'M', precoDesonerado: 14.00, categoria: 'HIDRAULICA' },
  { codigo: '89637', descricao: 'TUBULACAO PVC ESGOTO SERIE NORMAL DN 100MM', unidade: 'M', precoDesonerado: 28.00, categoria: 'HIDRAULICA' },

  // ── ELÉTRICA ──────────────────────────────────────────────────────
  { codigo: '91920', descricao: 'ELETRODUTO PVC RIGIDO ROSCAVEL 3/4 POLEGADA', unidade: 'M', precoDesonerado: 6.50, categoria: 'ELETRICA' },
  { codigo: '91921', descricao: 'CABO DE COBRE FLEXIVEL 2,5MM2 750V', unidade: 'M', precoDesonerado: 4.80, categoria: 'ELETRICA' },
  { codigo: '91922', descricao: 'QUADRO DISTRIBUICAO DE EMBUTIR 12 DISJUNTORES', unidade: 'UN', precoDesonerado: 320.00, categoria: 'ELETRICA' },

  // ── LIMPEZA / SERVIÇOS GERAIS ─────────────────────────────────────
  { codigo: '73900', descricao: 'LOCACAO DE OBRA COM GABARITO', unidade: 'M2', precoDesonerado: 5.50, categoria: 'SERVICOS_GERAIS' },
  { codigo: '73901', descricao: 'LIMPEZA FINAL DA OBRA', unidade: 'M2', precoDesonerado: 8.00, categoria: 'SERVICOS_GERAIS' },
  { codigo: '73902', descricao: 'REMOCAO E CARGA MANUAL DE ENTULHO', unidade: 'M3', precoDesonerado: 35.00, categoria: 'SERVICOS_GERAIS' },
];

async function main() {
  console.log(`\nInserindo ${INSUMOS.length} insumos de teste no Supabase...\n`);

  let inseridos = 0;
  let ignorados = 0;

  for (const ins of INSUMOS) {
    try {
      await prisma.insumo.upsert({
        where: { codigo: ins.codigo },
        update: {
          descricao:       ins.descricao,
          unidade:         ins.unidade,
          precoDesonerado: ins.precoDesonerado,
          categoria:       ins.categoria,
          estado:          'NACIONAL',
        },
        create: {
          codigo:          ins.codigo,
          descricao:       ins.descricao,
          unidade:         ins.unidade,
          precoDesonerado: ins.precoDesonerado,
          categoria:       ins.categoria,
          estado:          'NACIONAL',
          fonte:           'SINAPI',
        },
      });
      inseridos++;
      process.stdout.write(`  ✔ ${ins.codigo} — ${ins.descricao.substring(0, 50)}\n`);
    } catch (e) {
      ignorados++;
      process.stdout.write(`  ✘ ${ins.codigo} — ERRO: ${e.message}\n`);
    }
  }

  console.log(`\n────────────────────────────────────────`);
  console.log(`  Inseridos/atualizados : ${inseridos}`);
  console.log(`  Erros                 : ${ignorados}`);
  console.log(`  Total                 : ${INSUMOS.length}`);
  console.log(`────────────────────────────────────────\n`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
