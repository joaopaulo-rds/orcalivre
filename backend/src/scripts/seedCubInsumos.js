'use strict';
/**
 * src/scripts/seedCubInsumos.js
 *
 * Popula a tabela cub_insumos com os 29 insumos do Lote Básico
 * da ABNT NBR 12721:2006 (Relatório 1 — Preços medianos/médios do CUB/CBIC).
 *
 * Idempotente: usa upsert por `codigo` (1..29).
 *
 * Uso (dentro da pasta backend/):
 *   node src/scripts/seedCubInsumos.js
 */

require('dotenv').config();
const prisma = require('../../lib/prisma');

const CUB_INSUMOS = [
  // ── Materiais (1–25) ─────────────────────────────────────────────────────
  {
    codigo: 1,
    nomeCurto: 'Compensado plastificado 18mm',
    descricaoCompleta: 'Chapa compensado plastificado 18 mm 2,20 x 1,10 m',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 2,
    nomeCurto: 'Aço CA-50 10mm',
    descricaoCompleta: 'Aço CA-50 ø 10 mm',
    unidade: 'kg',
    categoria: 'MATERIAL',
  },
  {
    codigo: 3,
    nomeCurto: 'Concreto fck=25 MPa',
    descricaoCompleta: 'Concreto fck=25 MPa abatimento 5±1cm, br. 1 e 2 pré-dosado',
    unidade: 'm³',
    categoria: 'MATERIAL',
  },
  {
    codigo: 4,
    nomeCurto: 'Cimento CP-32 II (50kg)',
    descricaoCompleta: 'Cimento CP-32 II (saco 50 kg)',
    unidade: '50 kg',
    categoria: 'MATERIAL',
  },
  {
    codigo: 5,
    nomeCurto: 'Areia média',
    descricaoCompleta: 'Areia média',
    unidade: 'm³',
    categoria: 'MATERIAL',
  },
  {
    codigo: 6,
    nomeCurto: 'Brita nº 02',
    descricaoCompleta: 'Brita nº 02',
    unidade: 'm³',
    categoria: 'MATERIAL',
  },
  {
    codigo: 7,
    nomeCurto: 'Bloco cerâmico 9x19x19',
    descricaoCompleta: 'Bloco cerâmico para alvenaria de vedação 9 cm x 19 cm x 19 cm',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 8,
    nomeCurto: 'Bloco de concreto 19x19x39',
    descricaoCompleta: 'Bloco de concreto sem função estrutural 19 x 19 x 39 cm',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 9,
    nomeCurto: 'Telha fibrocimento 6mm',
    descricaoCompleta: 'Telha fibrocimento ondulada 6 mm 2,44 x 1,10 m',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 10,
    nomeCurto: 'Porta interna 0,60x2,10m',
    descricaoCompleta: 'Porta interna semi-oca para pintura 0,60 x 2,10 m',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 11,
    nomeCurto: 'Esquadria alumínio 2,00x1,40m',
    descricaoCompleta: 'Esquadria de correr tamanho 2,00 x 1,40 m, em 4 folhas (2 de correr), sem básculas, em alumínio anodizado cor natural, perfis da linha 25',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 12,
    nomeCurto: 'Janela ferro 1,20x1,20m',
    descricaoCompleta: 'Janela de correr tamanho 1,20 m x 1,20 m em 2 folhas, em perfil de chapa de ferro dobrada nº 20, com tratamento em fundo anticorrosivo',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 13,
    nomeCurto: 'Fechadura porta interna IV',
    descricaoCompleta: 'Fechadura para porta interna, tráfego moderado, tipo IV (55 mm), em ferro, acabamento cromado',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 14,
    nomeCurto: 'Placa cerâmica 30x40 PEI II',
    descricaoCompleta: 'Placa cerâmica (azulejo) de dimensão ~30 cm x 40 cm, PEI II, cor clara, imitando pedras naturais',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 15,
    nomeCurto: 'Bancada pia mármore 2,00m',
    descricaoCompleta: 'Bancada de pia de mármore branco 2,00 m x 0,60 x 0,02 m',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 16,
    nomeCurto: 'Placa de gesso liso',
    descricaoCompleta: 'Placa de gesso liso 0,60 x 0,60 m',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 17,
    nomeCurto: 'Vidro liso 4mm',
    descricaoCompleta: 'Vidro liso transparente 4 mm colocado com massa',
    unidade: 'm²',
    categoria: 'MATERIAL',
  },
  {
    codigo: 18,
    nomeCurto: 'Tinta látex PVA',
    descricaoCompleta: 'Tinta látex PVA',
    unidade: 'l',
    categoria: 'MATERIAL',
  },
  {
    codigo: 19,
    nomeCurto: 'Emulsão asfáltica',
    descricaoCompleta: 'Emulsão asfáltica impermeabilizante',
    unidade: 'kg',
    categoria: 'MATERIAL',
  },
  {
    codigo: 20,
    nomeCurto: 'Fio de cobre 2,5mm²',
    descricaoCompleta: 'Fio de cobre antichama, isolamento 750 V, # 2,5 mm²',
    unidade: 'm',
    categoria: 'MATERIAL',
  },
  {
    codigo: 21,
    nomeCurto: 'Disjuntor tripolar 70A',
    descricaoCompleta: 'Disjuntor tripolar 70 A',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 22,
    nomeCurto: 'Bacia sanitária c/ caixa',
    descricaoCompleta: 'Bacia sanitária branca com caixa acoplada',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 23,
    nomeCurto: 'Registro pressão 1/2"',
    descricaoCompleta: 'Registro de pressão cromado ø 1/2"',
    unidade: 'un',
    categoria: 'MATERIAL',
  },
  {
    codigo: 24,
    nomeCurto: 'Tubo ferro galv. 2 1/2"',
    descricaoCompleta: 'Tubo de ferro galvanizado com costura ø 2 1/2"',
    unidade: 'm',
    categoria: 'MATERIAL',
  },
  {
    codigo: 25,
    nomeCurto: 'Tubo PVC esgoto 150mm',
    descricaoCompleta: 'Tubo de PVC-R rígido reforçado para esgoto ø 150 mm',
    unidade: 'm',
    categoria: 'MATERIAL',
  },
  // ── Mão de Obra (26–27) ──────────────────────────────────────────────────
  {
    codigo: 26,
    nomeCurto: 'Pedreiro',
    descricaoCompleta: 'Pedreiro',
    unidade: 'h',
    categoria: 'MAO_DE_OBRA',
  },
  {
    codigo: 27,
    nomeCurto: 'Servente',
    descricaoCompleta: 'Servente',
    unidade: 'h',
    categoria: 'MAO_DE_OBRA',
  },
  // ── Despesas Administrativas (28) ────────────────────────────────────────
  {
    codigo: 28,
    nomeCurto: 'Engenheiro',
    descricaoCompleta: 'Engenheiro',
    unidade: 'h',
    categoria: 'DESPESA_ADMIN',
  },
  // ── Equipamentos (29) ────────────────────────────────────────────────────
  {
    codigo: 29,
    nomeCurto: 'Betoneira 320 l (locação)',
    descricaoCompleta: 'Locação de betoneira 320 l',
    unidade: 'dia',
    categoria: 'EQUIPAMENTO',
  },
];

async function seedCubInsumos(prismaClient = prisma, { silencioso = false } = {}) {
  if (!silencioso) {
    console.log('\n🧱 Seed — 29 Insumos do Lote Básico CUB (ABNT NBR 12721:2006)');
    console.log(`   Total a processar: ${CUB_INSUMOS.length} insumos\n`);
  }

  for (const ins of CUB_INSUMOS) {
    await prismaClient.cubInsumo.upsert({
      where: { codigo: ins.codigo },
      update: {
        nomeCurto: ins.nomeCurto,
        descricaoCompleta: ins.descricaoCompleta,
        unidade: ins.unidade,
        categoria: ins.categoria,
        ativo: true,
      },
      create: {
        codigo: ins.codigo,
        nomeCurto: ins.nomeCurto,
        descricaoCompleta: ins.descricaoCompleta,
        unidade: ins.unidade,
        categoria: ins.categoria,
        ativo: true,
      },
    });
    if (!silencioso) {
      console.log(`   [${String(ins.codigo).padStart(2, '0')}] ${ins.nomeCurto} (${ins.unidade})`);
    }
  }

  const total = await prismaClient.cubInsumo.count();
  if (!silencioso) {
    console.log(`\n✅ Seed concluído! Total na tabela cub_insumos: ${total}`);
  }
  return total;
}

if (require.main === module) {
  seedCubInsumos(prisma)
    .catch((err) => {
      console.error('\n❌ Erro durante o seed de insumos CUB:', err.message);
      process.exit(1);
    })
    .finally(() => prisma.disconnectPrisma());
}

module.exports = { CUB_INSUMOS, seedCubInsumos };
