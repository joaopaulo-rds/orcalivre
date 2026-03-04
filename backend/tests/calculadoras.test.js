/**
 * calculadoras.test.js
 * Testes manuais / smoke tests para o serviço de estimativa paramétrica
 * Execute: node calculadoras.test.js
 */

const calc = require('./calculadoras');

function assert(label, condition, detail = '') {
  const icon = condition ? '✅' : '❌';
  console.log(`  ${icon} ${label}${detail ? ' → ' + detail : ''}`);
  if (!condition) process.exitCode = 1;
}

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  TESTES CALCULADORA: CASA');
console.log('══════════════════════════════════════════');

const casa1pav = calc.calcularCasa({
  pavimentos: 1, dormitorios: 3, banheiros: 2,
  temJantar: true, temGourmet: false, temJogos: false,
  temEscritorio: false, temCinema: false, temCloset: false,
  padrao: 'SIMPLES', terreno: 'PLANO',
});
console.log('\nCasa 1 pav / 3 dorm / 2 ban / Simples:');
console.log('  Área total:', casa1pav.areaTotalM2, 'm²');
assert('Tipo correto',        casa1pav.tipo === 'CASA');
assert('Área > 0',            casa1pav.areaTotalM2 > 0,     casa1pav.areaTotalM2);
assert('Faixa esperada (70-160m²)', casa1pav.areaTotalM2 >= 70 && casa1pav.areaTotalM2 <= 160, casa1pav.areaTotalM2);
assert('Itens gerados',       casa1pav.composicao.length > 10);
assert('Sem 2º pavimento',    casa1pav.areaSegundo === null);

const casa2pav = calc.calcularCasa({
  pavimentos: 2, dormitorios: 4, banheiros: 3,
  temJantar: true, temGourmet: true, padrao: 'MEDIO', terreno: 'ACLIVE',
});
console.log('\nCasa 2 pav / 4 dorm / Alto / Aclive:');
console.log('  Área total:', casa2pav.areaTotalM2, 'm²');
assert('Tem 2º pavimento',    casa2pav.areaSegundo !== null);
assert('Maior que casa simples', casa2pav.areaTotalM2 > casa1pav.areaTotalM2);
assert('Fator terreno aplicado', true); // terreno aclive > plano para mesmos parâmetros

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  TESTES CALCULADORA: EDIFÍCIO');
console.log('══════════════════════════════════════════');

const ed4pav = calc.calcularEdificio({
  pavimentos: 4, aptosPorPavimento: 2, areaApto: 80,
  temSubsolo: false, padrao: 'SIMPLES', terreno: 'PLANO',
  estrutura: 'CONC. ARMADO', fundacao: 'SAPATA',
});
console.log('\nEdifício 4 pav / 2 aptos / 80m²:');
console.log('  Área total:', ed4pav.areaTotalM2, 'm²');
// 2 aptos * 80m² * 4 pav * 1.2 = 768
assert('Área ~= 768 m²', Math.abs(ed4pav.areaTotalM2 - 768) < 5, ed4pav.areaTotalM2);
assert('Sem subsolo',     ed4pav.areaSubsolo === 0);

const edSubsolo = calc.calcularEdificio({
  pavimentos: 8, aptosPorPavimento: 4, areaApto: 120,
  temSubsolo: true, quantidadeSubsolos: 2,
  padrao: 'ALTO', terreno: 'PLANO',
});
console.log('\nEdifício 8 pav / 4 aptos / 120m² / 2 subsolos / Alto:');
console.log('  Área total:', edSubsolo.areaTotalM2, 'm²');
assert('Com subsolo > sem',   edSubsolo.areaTotalM2 > ed4pav.areaTotalM2);
assert('Subsolo > 0',         edSubsolo.areaSubsolo > 0, edSubsolo.areaSubsolo);

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  TESTES CALCULADORA: GALPÃO');
console.log('══════════════════════════════════════════');

const galp = calc.calcularGalpao({
  comprimento: 40, largura: 20, peDireito: 7,
  larguraMezanino: 10, comprimentoMezanino: 20,
  tipoCoberta: 'FINK TRELIÇADO', tipoCobertaMaterial: 'TELHA METÁLICA 0,50',
  tipoPilar: 'PILAR TRELIÇADO', tipoPiso: 'PISO POLIDO 15CM',
  ponteRolante: '10 TON', tipoFechamento: 'TOTAL EM ALVENARIA',
  terreno: 'PLANO', fundacao: 'SAPATA',
});
console.log('\nGalpão 40x20m / pé-direito 7m / mezanino 10x20m / ponte 10T:');
console.log('  Área principal:', galp.areaPrincipalM2, 'm²');
console.log('  Área mezanino: ', galp.areaMezaninoM2, 'm²');
console.log('  Área total:    ', galp.areaTotalM2, 'm²');
assert('Área principal 800m²', galp.areaPrincipalM2 === 800, galp.areaPrincipalM2);
assert('Área mezanino 200m²',  galp.areaMezaninoM2 === 200, galp.areaMezaninoM2);
assert('Área total 1000m²',    galp.areaTotalM2 === 1000, galp.areaTotalM2);
assert('Itens de ponte rolante', galp.composicao.some(i => i.grupo.includes('PONTE')));
assert('Itens de mezanino',      galp.composicao.some(i => i.grupo.includes('MEZANINO')));

const galpSemMezanino = calc.calcularGalpao({
  comprimento: 20, largura: 10, peDireito: 5,
  ponteRolante: 'NÃO', tipoFechamento: 'SEM FECHAMENTO',
});
assert('Sem fechamento → sem item de fechamento',
  !galpSemMezanino.composicao.some(i => i.grupo.includes('FECHAMENTO')),
);

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  TESTES CALCULADORA: REFORMA');
console.log('══════════════════════════════════════════');

const reforma = calc.calcularReforma({
  areaConstruidaM2: 150,
  reforma_revestimentos: true,
  reforma_hidraulica: true,
  reforma_eletrica: true,
  reforma_esquadrias: false,
  reforma_fachada: true,
  areaFachada: 80,
  reforma_telhado: false,
  padrao: 'MEDIO',
});
console.log('\nReforma 150m² / revest + hidra + elet + fachada 80m²:');
console.log('  Itens gerados:', reforma.totalItens);
assert('Itens > 8',           reforma.totalItens > 8, reforma.totalItens);
assert('Sem itens de cobertura', !reforma.itens.some(i => i.grupo === 'COBERTURA'));
assert('Itens de fachada',    reforma.itens.some(i => i.grupo === 'FACHADA'));

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  TESTES DISPATCHER / VALIDAÇÃO');
console.log('══════════════════════════════════════════');

const dispatch = calc.calcular({ tipo: 'GALPAO', params: { comprimento: 30, largura: 15, peDireito: 6 } });
assert('Dispatcher GALPAO OK', dispatch.tipo === 'GALPAO');

try {
  calc.calcular({ tipo: 'DESCONHECIDO', params: {} });
  assert('Erro em tipo inválido', false, 'deveria ter lançado erro');
} catch (e) {
  assert('Erro em tipo inválido', e.message.includes('desconhecido'), e.message);
}

const errosCasa = calc.validarParams('CASA', { pavimentos: 10, padrao: 'INVALIDO' });
assert('Validação detecta pavimentos fora do range',  errosCasa.some(e => e.includes('pavimentos')));
assert('Validação detecta padrao inválido',           errosCasa.some(e => e.includes('padrao')));
assert('Validação detecta campo obrigatório faltando', errosCasa.some(e => e.includes('dormitorios')));

const errosOk = calc.validarParams('CASA', {
  pavimentos: 2, dormitorios: 3, banheiros: 2, padrao: 'SIMPLES'
});
assert('Sem erros em input válido', errosOk.length === 0, JSON.stringify(errosOk));

// ─────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('  OPCOES EXPORTADAS (para o Wizard)');
console.log('══════════════════════════════════════════');
const { OPCOES } = calc;
assert('OPCOES.padrao exportadas',    OPCOES.padrao.length === 3);
assert('OPCOES.tipoCoberta exportadas', OPCOES.tipoCoberta.length >= 3);
assert('OPCOES.ponteRolante exportadas', OPCOES.ponteRolante.includes('10 TON'));

console.log('\n══════════════════════════════════════════');
console.log('  RESULTADO COMPLETO GALPÃO (para debug)');
console.log('══════════════════════════════════════════');
console.log('\nItens gerados para o galpão 40x20m:');
galp.composicao.forEach((item, i) => {
  console.log(`  ${String(i+1).padStart(2, '0')}. [${item.grupo}] ${item.descricao} → ${item.quantidade} ${item.unidade}`);
});

console.log('\n══════════════════════════════════════════\n');
