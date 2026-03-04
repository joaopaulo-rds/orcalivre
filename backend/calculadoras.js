/**
 * calculadoras.js
 * Serviço de Estimativa Paramétrica - Backend Node.js
 *
 * Tradução fiel das fórmulas VBA dos módulos:
 *   - orc_auto / estimar        → calcularCasa()
 *   - MULT_PAV_RESIDENCIAL      → calcularEdificio()
 *   - cubo_galpao               → calcularGalpao()
 *   - Form_reforma              → calcularReforma()
 */

// ─────────────────────────────────────────────────────────────
// CONSTANTES DE ÁREA POR CÔMODO (extraídas do VBA)
// ─────────────────────────────────────────────────────────────
const AREAS_PADRAO = {
  dorm:      { simples: 16, alto: 25 },   // m² por dormitório
  banho:     { simples: 4.5, alto: 10 },  // m² por banheiro
  sala:      { simples: 16, alto: 32 },
  cozinha:   { simples: 16, alto: 24 },
  jantar:    { simples: 12, alto: 18 },
  gourmet:   { simples: 18, alto: 36 },
  jogos:     { simples: 20, alto: 20 },
  escritorio:{ simples: 16, alto: 20.8 }, // 16 * 1.3
  cinema:    { simples: 30, alto: 30 },
  closet:    8,                            // por dormitório
};

const FATOR_CIRCULACAO = 1.12;  // 12% de circulação/espessura de paredes
const FATOR_SUBSOLO    = 1.2;   // fator adicional para subsolo/garagem
const AREA_ESCADA_PAV  = 6.8;   // m² por pavimento de escada

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function round(value, decimals = 0) {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function parseNum(val, fallback = 0) {
  const n = parseFloat(val);
  return isNaN(n) ? fallback : n;
}

// ─────────────────────────────────────────────────────────────
// 1. CALCULADORA CASA RESIDENCIAL (unifamiliar)
//    Origem VBA: orc_auto / estimar (CommandButton1_Click e Label58_Click)
// ─────────────────────────────────────────────────────────────
/**
 * @param {Object} params
 * @param {number}  params.pavimentos        - 1, 2 ou 3
 * @param {number}  params.dormitorios       - qtd de dormitórios
 * @param {number}  params.banheiros         - qtd de banheiros
 * @param {boolean} params.temJantar
 * @param {boolean} params.temGourmet
 * @param {boolean} params.temJogos
 * @param {boolean} params.temEscritorio
 * @param {boolean} params.temCinema
 * @param {boolean} params.temCloset
 * @param {'SIMPLES'|'MEDIO'|'ALTO'} params.padrao - padrão de acabamento
 * @param {'PLANO'|'ACLIVE'|'DECLIVE'} params.terreno
 * @returns {{ areaTotalM2, areaTerrea, areaSegundo, areaTerceiro, itens[] }}
 */
function calcularCasa(params) {
  const {
    pavimentos = 1,
    dormitorios = 3,
    banheiros = 2,
    temJantar = true,
    temGourmet = false,
    temJogos = false,
    temEscritorio = false,
    temCinema = false,
    temCloset = false,
    padrao = 'SIMPLES',
    terreno = 'PLANO',
  } = params;

  const pav  = parseNum(pavimentos, 1);
  const dorm = parseNum(dormitorios, 3);
  const ban  = parseNum(banheiros, 2);

  const isAlto = padrao === 'ALTO';
  const A = isAlto ? AREAS_PADRAO : AREAS_PADRAO; // referência
  const dormM2 = isAlto ? A.dorm.alto  : A.dorm.simples;
  const banM2  = isAlto ? A.banho.alto : A.banho.simples;
  const janM2  = temJantar    ? (isAlto ? A.jantar.alto   : A.jantar.simples)    : 0;
  const gouM2  = temGourmet   ? (isAlto ? A.gourmet.alto  : A.gourmet.simples)   : 0;
  const jogM2  = temJogos     ? A.jogos.simples                                   : 0;
  const escM2  = temEscritorio? (isAlto ? A.escritorio.alto : A.escritorio.simples): 0;
  const cinM2  = temCinema    ? A.cinema.simples                                   : 0;
  const cloM2  = temCloset    ? A.closet * dorm                                    : 0;
  const cozM2  = isAlto ? A.cozinha.alto  : A.cozinha.simples;
  const salM2  = isAlto ? A.sala.alto     : A.sala.simples;

  const escada = pav * AREA_ESCADA_PAV - AREA_ESCADA_PAV;

  let areaTerrea   = 0;
  let areaSegundo  = null;
  let areaTerceiro = null;
  let areaTotal    = 0;

  // ── Fórmulas exatamente como no VBA ──
  if (pav === 1) {
    areaTerrea = round(
      (dorm * dormM2 + ban * banM2 + janM2 + gouM2 + jogM2 + escM2 + cinM2 + cozM2 + salM2 + cloM2)
      * FATOR_CIRCULACAO
    );
    areaTotal = areaTerrea;
  } else if (pav === 2) {
    areaTerrea  = round((banM2 + janM2 + gouM2 + jogM2 + escM2 + cinM2 + cozM2 + salM2 + escada) * FATOR_CIRCULACAO);
    areaSegundo = round((dorm * dormM2 + (ban - 1) * banM2 + cloM2) * FATOR_CIRCULACAO);
    areaTotal   = round((areaTerrea + areaSegundo) * FATOR_CIRCULACAO);
  } else if (pav === 3) {
    const baseTotal = (dorm * dormM2 + ban * banM2 + janM2 + gouM2 + jogM2 + escM2 + cinM2 + cozM2 + salM2 + cloM2) * FATOR_CIRCULACAO;
    areaTerrea   = round(baseTotal / 3);
    areaSegundo  = round(baseTotal / 3);
    areaTerceiro = round(baseTotal / 3);
    areaTotal    = round((areaTerrea + areaSegundo + areaTerceiro) * FATOR_SUBSOLO);
  }

  // Ajuste de terreno (acrescenta 5% em aclive/declive p/ fundação)
  const fatorTerreno = terreno !== 'PLANO' ? 1.05 : 1.0;

  return {
    tipo: 'CASA',
    padrao,
    terreno,
    pavimentos: pav,
    areaTotalM2: round(areaTotal * fatorTerreno),
    areaTerrea,
    areaSegundo,
    areaTerceiro,
    composicao: gerarItensCasa({ padrao, areaTotalM2: round(areaTotal * fatorTerreno), pavimentos: pav, terreno }),
  };
}

// ─────────────────────────────────────────────────────────────
// 2. CALCULADORA EDIFÍCIO MULTIFAMILIAR
//    Origem VBA: MULT_PAV_RESIDENCIAL
//    Fórmula-chave: area_total = (aptos_por_pav * area_apto) * pavimentos * 1.2
// ─────────────────────────────────────────────────────────────
/**
 * @param {Object} params
 * @param {number} params.pavimentos
 * @param {number} params.aptosPorPavimento
 * @param {number} params.areaApto           - m² por apartamento (informado ou estimado)
 * @param {boolean} params.temSubsolo
 * @param {number}  params.quantidadeSubsolos - 0, 1, 2 ou 3
 * @param {'SIMPLES'|'MEDIO'|'ALTO'} params.padrao
 * @param {'PLANO'|'ACLIVE'|'DECLIVE'} params.terreno
 * @param {'CONC. ARMADO'|'METALICA'} params.estrutura
 * @param {'SAPATA'|'SAPATA CORRIDA'|'BLOCO SOBRE ESTACAS'|'RADIER'} params.fundacao
 */
function calcularEdificio(params) {
  const {
    pavimentos      = 4,
    aptosPorPavimento = 2,
    areaApto        = 70,
    temSubsolo      = false,
    quantidadeSubsolos = 0,
    padrao          = 'SIMPLES',
    terreno         = 'PLANO',
    estrutura       = 'CONC. ARMADO',
    fundacao        = 'SAPATA',
  } = params;

  const pav     = parseNum(pavimentos, 4);
  const aptos   = parseNum(aptosPorPavimento, 2);
  const areaApt = parseNum(areaApto, 70);

  // Fórmula VBA: soma_area = ComboBox4 * TextBox4 → TextBox5 = soma_area * 1.2
  const areaPorPavimento = aptos * areaApt;
  const areaBruta        = round(areaPorPavimento * pav * FATOR_SUBSOLO);

  // Subsolo adiciona 30m² de rampa + área de garagem por apt
  const areaSubsolo = temSubsolo
    ? round(quantidadeSubsolos * (aptos * 15 + 30))
    : 0;

  const areaTotal = areaBruta + areaSubsolo;

  const fatorTerreno = terreno !== 'PLANO' ? 1.05 : 1.0;

  return {
    tipo: 'EDIFICIO',
    padrao,
    terreno,
    pavimentos: pav,
    aptosPorPavimento: aptos,
    areaAptM2: areaApt,
    areaTotalM2: round(areaTotal * fatorTerreno),
    areaPavimento: areaPorPavimento,
    areaSubsolo,
    estrutura,
    fundacao,
    composicao: gerarItensEdificio({
      padrao,
      areaTotalM2: round(areaTotal * fatorTerreno),
      pavimentos: pav,
      aptos,
      estrutura,
      fundacao,
      terreno,
    }),
  };
}

// ─────────────────────────────────────────────────────────────
// 3. CALCULADORA GALPÃO INDUSTRIAL
//    Origem VBA: cubo_galpao
//    TextBox5 = área principal, TextBox6 = mezanino (L*C), TextBox7 = total
// ─────────────────────────────────────────────────────────────
/**
 * @param {Object} params
 * @param {number} params.comprimento         - comprimento do galpão (m)
 * @param {number} params.largura             - largura do galpão (m)
 * @param {number} params.peDireito           - pé-direito (m) - usado p/ coberta e pilares
 * @param {number} params.larguraMezanino     - largura do mezanino (m), 0 = sem mezanino
 * @param {number} params.comprimentoMezanino - comprimento do mezanino (m)
 * @param {'ARCO TRELIÇADO'|'FINK TRELIÇADO'|'1 ÁGUA TRELIÇADO'} params.tipoCoberta
 * @param {'TELHA METÁLICA 0,50'|'TERMOACUSTICA EPS 30MM'|'FIBROCIMENTO 8MM'|'FIBROCIMENTO 6MM'} params.tipoCobertaMaterial
 * @param {'PILAR TRELIÇADO'|'PILAR PERFIL DE AÇO'|'PILAR DE CONCRETO'} params.tipoPilar
 * @param {'PISO POLIDO 12CM'|'PISO POLIDO 15CM'|'PISO POLIDO 20CM'} params.tipoPiso
 * @param {'NÃO'|'5 TON'|'10 TON'|'15 TON'|'20 TON'|'25 TON'} params.ponteRolante
 * @param {'TOTAL EM ALVENARIA'|'2,5M ALV. REST. METÁLICO'|'TOTAL METÁLICO'|'SEM FECHAMENTO'} params.tipoFechamento
 * @param {'PLANO'|'ACLIVE'|'DECLIVE'} params.terreno
 * @param {'SAPATA'|'BLOCO SOBRE ESTACAS'} params.fundacao
 */
function calcularGalpao(params) {
  const {
    comprimento          = 30,
    largura              = 15,
    peDireito            = 6,
    larguraMezanino      = 0,
    comprimentoMezanino  = 0,
    tipoCoberta          = 'FINK TRELIÇADO',
    tipoCobertaMaterial  = 'TELHA METÁLICA 0,50',
    tipoPilar            = 'PILAR TRELIÇADO',
    tipoPiso             = 'PISO POLIDO 12CM',
    ponteRolante         = 'NÃO',
    tipoFechamento       = 'TOTAL EM ALVENARIA',
    terreno              = 'PLANO',
    fundacao             = 'SAPATA',
  } = params;

  const comp  = parseNum(comprimento, 30);
  const larg  = parseNum(largura, 15);
  const pe    = parseNum(peDireito, 6);
  const largM = parseNum(larguraMezanino, 0);
  const compM = parseNum(comprimentoMezanino, 0);

  // Fórmula VBA: TextBox5 = área principal, TextBox6 = mezanino, TextBox7 = total
  const areaPrincipal = comp * larg;
  const areaMezanino  = largM * compM;
  const areaTotal     = areaPrincipal + areaMezanino;

  // Área de coberta com inclinação (fator depende do tipo)
  const fatorCoberta = tipoCoberta === 'ARCO TRELIÇADO' ? 1.15
                     : tipoCoberta === '1 ÁGUA TRELIÇADO' ? 1.08
                     : 1.12; // FINK
  const areaCoberta  = round(areaPrincipal * fatorCoberta);

  // Perímetro para fechamento lateral
  const perimetro     = 2 * (comp + larg);
  const alturaFechamento = tipoFechamento.includes('2,5M') ? 2.5 : pe;
  const areaFechamento   = tipoFechamento !== 'SEM FECHAMENTO'
    ? round(perimetro * alturaFechamento)
    : 0;

  // Quantidade de pilares (a cada 5m de comprimento + 2 extras laterais)
  const numPilares = (Math.ceil(comp / 5) + 1) * 2;

  const fatorTerreno = terreno !== 'PLANO' ? 1.05 : 1.0;

  return {
    tipo: 'GALPAO',
    terreno,
    comprimento: comp,
    largura: larg,
    peDireito: pe,
    areaPrincipalM2: areaPrincipal,
    areaMezaninoM2: areaMezanino,
    areaTotalM2: round(areaTotal * fatorTerreno),
    areaCobertaM2: areaCoberta,
    areaFechamentoM2: areaFechamento,
    numPilares,
    tipoCoberta,
    tipoCobertaMaterial,
    tipoPilar,
    tipoPiso,
    ponteRolante,
    tipoFechamento,
    fundacao,
    composicao: gerarItensGalpao({
      areaPrincipalM2: areaPrincipal,
      areaMezaninoM2: areaMezanino,
      areaTotalM2: round(areaTotal * fatorTerreno),
      areaCobertaM2: areaCoberta,
      areaFechamentoM2: areaFechamento,
      numPilares,
      comp,
      larg,
      pe,
      tipoPiso,
      tipoCoberta,
      tipoCobertaMaterial,
      tipoPilar,
      ponteRolante,
      tipoFechamento,
      fundacao,
      terreno,
    }),
  };
}

// ─────────────────────────────────────────────────────────────
// 4. CALCULADORA REFORMA
//    Origem VBA: Form_reforma
// ─────────────────────────────────────────────────────────────
/**
 * @param {Object} params
 * @param {number}  params.areaConstruidaM2
 * @param {boolean} params.reforma_revestimentos
 * @param {boolean} params.reforma_hidraulica
 * @param {boolean} params.reforma_eletrica
 * @param {boolean} params.reforma_esquadrias
 * @param {boolean} params.reforma_fachada
 * @param {boolean} params.reforma_telhado
 * @param {number}  params.areaFachada   - se reforma_fachada = true
 * @param {number}  params.areaCobertura - se reforma_telhado = true
 * @param {'SIMPLES'|'MEDIO'|'ALTO'} params.padrao
 */
function calcularReforma(params) {
  const {
    areaConstruidaM2       = 100,
    reforma_revestimentos  = true,
    reforma_hidraulica     = false,
    reforma_eletrica       = false,
    reforma_esquadrias     = false,
    reforma_fachada        = false,
    reforma_telhado        = false,
    areaFachada            = 0,
    areaCobertura          = 0,
    padrao                 = 'SIMPLES',
  } = params;

  const area = parseNum(areaConstruidaM2, 100);

  const itens = [];

  if (reforma_revestimentos) {
    const m2Piso    = area;
    const m2Parede  = round(area * 2.6); // altura média 2.6m, perímetro ~= área/10*2.6*2
    itens.push(
      { grupo: 'REVESTIMENTOS', descricao: 'Demolição e remoção de revestimento existente',         unidade: 'm²', quantidade: round(m2Piso + m2Parede) },
      { grupo: 'REVESTIMENTOS', descricao: 'Chapisco e reboco de paredes',                           unidade: 'm²', quantidade: m2Parede },
      { grupo: 'REVESTIMENTOS', descricao: `Revestimento de piso (padrão ${padrao})`,                unidade: 'm²', quantidade: m2Piso },
      { grupo: 'REVESTIMENTOS', descricao: `Revestimento de parede (padrão ${padrao})`,              unidade: 'm²', quantidade: m2Parede },
      { grupo: 'REVESTIMENTOS', descricao: 'Pintura de paredes e teto (2 demãos)',                   unidade: 'm²', quantidade: round(m2Parede + area) },
    );
  }

  if (reforma_hidraulica) {
    itens.push(
      { grupo: 'HIDRÁULICA', descricao: 'Remoção de tubulações existentes',          unidade: 'vb', quantidade: 1 },
      { grupo: 'HIDRÁULICA', descricao: 'Tubulação de água fria (PVC)',               unidade: 'm',  quantidade: round(area * 0.4) },
      { grupo: 'HIDRÁULICA', descricao: 'Tubulação de esgoto (PVC)',                  unidade: 'm',  quantidade: round(area * 0.3) },
      { grupo: 'HIDRÁULICA', descricao: 'Louças e metais sanitários',                 unidade: 'cj', quantidade: Math.max(1, Math.floor(area / 50)) },
    );
  }

  if (reforma_eletrica) {
    itens.push(
      { grupo: 'ELÉTRICA', descricao: 'Remoção de fiação e canaletas existentes',   unidade: 'vb', quantidade: 1 },
      { grupo: 'ELÉTRICA', descricao: 'Eletrodutos e fiação',                         unidade: 'm',  quantidade: round(area * 0.8) },
      { grupo: 'ELÉTRICA', descricao: 'Quadro de distribuição',                       unidade: 'un', quantidade: 1 },
      { grupo: 'ELÉTRICA', descricao: 'Tomadas, interruptores e pontos de luz',       unidade: 'un', quantidade: round(area / 5) },
    );
  }

  if (reforma_esquadrias) {
    itens.push(
      { grupo: 'ESQUADRIAS', descricao: 'Remoção de portas e janelas existentes',   unidade: 'un', quantidade: Math.round(area / 20) },
      { grupo: 'ESQUADRIAS', descricao: `Portas internas (padrão ${padrao})`,        unidade: 'un', quantidade: Math.round(area / 20) },
      { grupo: 'ESQUADRIAS', descricao: `Janelas (padrão ${padrao})`,                unidade: 'un', quantidade: Math.round(area / 25) },
    );
  }

  if (reforma_fachada && parseNum(areaFachada) > 0) {
    const af = parseNum(areaFachada);
    itens.push(
      { grupo: 'FACHADA', descricao: 'Limpeza e preparo de fachada',                unidade: 'm²', quantidade: af },
      { grupo: 'FACHADA', descricao: `Revestimento de fachada (padrão ${padrao})`,  unidade: 'm²', quantidade: af },
      { grupo: 'FACHADA', descricao: 'Pintura de fachada',                           unidade: 'm²', quantidade: af },
    );
  }

  if (reforma_telhado && parseNum(areaCobertura) > 0) {
    const ac = parseNum(areaCobertura);
    itens.push(
      { grupo: 'COBERTURA', descricao: 'Remoção de telhamento existente',            unidade: 'm²', quantidade: ac },
      { grupo: 'COBERTURA', descricao: 'Substituição de madeiramento (rufos)',        unidade: 'm²', quantidade: round(ac * 0.2) },
      { grupo: 'COBERTURA', descricao: 'Telhas cerâmicas / metálicas',               unidade: 'm²', quantidade: ac },
      { grupo: 'COBERTURA', descricao: 'Calhas e rufos',                              unidade: 'm',  quantidade: round(Math.sqrt(ac) * 4) },
    );
  }

  return {
    tipo: 'REFORMA',
    padrao,
    areaConstruidaM2: area,
    itens,
    totalItens: itens.length,
  };
}

// ─────────────────────────────────────────────────────────────
// GERADORES DE ITENS DE ORÇAMENTO
// ─────────────────────────────────────────────────────────────

function gerarItensCasa({ padrao, areaTotalM2, pavimentos, terreno }) {
  const area = areaTotalM2;
  const fatorPadrao = padrao === 'ALTO' ? 1.3 : padrao === 'MEDIO' ? 1.15 : 1.0;
  const fatorTerreno = terreno !== 'PLANO' ? 1.1 : 1.0;

  return [
    // SERVIÇOS INICIAIS
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Limpeza e preparo do terreno',                unidade: 'm²', quantidade: round(area * 1.5 * fatorTerreno) },
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Locação da obra',                              unidade: 'm²', quantidade: area },
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Ligações provisórias (água e energia)',        unidade: 'vb', quantidade: 1 },

    // FUNDAÇÃO
    { grupo: '2. FUNDAÇÃO',             descricao: 'Escavação manual de valas para fundação',     unidade: 'm³', quantidade: round(area * 0.12 * fatorTerreno) },
    { grupo: '2. FUNDAÇÃO',             descricao: 'Baldrame de concreto armado',                  unidade: 'm³', quantidade: round(area * 0.05) },

    // ESTRUTURA
    { grupo: '3. ESTRUTURA',            descricao: 'Pilares de concreto armado',                   unidade: 'm³', quantidade: round(area * 0.028 * fatorPadrao) },
    { grupo: '3. ESTRUTURA',            descricao: 'Vigas de concreto armado',                     unidade: 'm³', quantidade: round(area * 0.035 * fatorPadrao) },
    { grupo: '3. ESTRUTURA',            descricao: 'Laje de concreto armado',                      unidade: 'm²', quantidade: area },

    // ALVENARIA
    { grupo: '4. ALVENARIA',            descricao: 'Alvenaria de vedação (blocos cerâmicos)',      unidade: 'm²', quantidade: round(area * 1.1) },

    // COBERTURA
    { grupo: '5. COBERTURA',            descricao: 'Estrutura de madeira para telhado',            unidade: 'm²', quantidade: round(area * 1.25) },
    { grupo: '5. COBERTURA',            descricao: padrao === 'ALTO' ? 'Telha cerâmica colonial' : 'Telha cerâmica capa/canal',
                                                                                                    unidade: 'm²', quantidade: round(area * 1.3) },
    { grupo: '5. COBERTURA',            descricao: 'Calhas e rufos',                               unidade: 'm',  quantidade: round(Math.sqrt(area) * 4) },

    // REVESTIMENTOS
    { grupo: '6. REVESTIMENTOS',        descricao: 'Chapisco de paredes',                          unidade: 'm²', quantidade: round(area * 2.4) },
    { grupo: '6. REVESTIMENTOS',        descricao: 'Reboco de paredes',                            unidade: 'm²', quantidade: round(area * 2.4) },
    { grupo: '6. REVESTIMENTOS',        descricao: `Revestimento de piso (padrão ${padrao})`,      unidade: 'm²', quantidade: area },
    { grupo: '6. REVESTIMENTOS',        descricao: `Revestimento de parede molhada (padrão ${padrao})`, unidade: 'm²', quantidade: round(area * 0.35) },
    { grupo: '6. REVESTIMENTOS',        descricao: 'Massa corrida e pintura interna (2 demãos)',   unidade: 'm²', quantidade: round(area * 3.2) },

    // ESQUADRIAS
    { grupo: '7. ESQUADRIAS',           descricao: `Portas internas (padrão ${padrao})`,           unidade: 'un', quantidade: Math.round(area / 12) },
    { grupo: '7. ESQUADRIAS',           descricao: `Janelas de alumínio (padrão ${padrao})`,       unidade: 'm²', quantidade: round(area * 0.15 * fatorPadrao) },

    // INSTALAÇÕES
    { grupo: '8. INSTALAÇÕES ELÉTRICAS', descricao: 'Eletrodutos e fiação',                       unidade: 'm',  quantidade: round(area * 0.9) },
    { grupo: '8. INSTALAÇÕES ELÉTRICAS', descricao: 'Quadro de distribuição',                     unidade: 'un', quantidade: pavimentos },
    { grupo: '8. INSTALAÇÕES ELÉTRICAS', descricao: 'Pontos elétricos (tomadas/interruptores)',   unidade: 'un', quantidade: round(area / 4.5) },
    { grupo: '9. INSTALAÇÕES HIDRÁULICAS', descricao: 'Tubulação de água fria (PVC)',             unidade: 'm',  quantidade: round(area * 0.5) },
    { grupo: '9. INSTALAÇÕES HIDRÁULICAS', descricao: 'Tubulação de esgoto (PVC)',                unidade: 'm',  quantidade: round(area * 0.4) },
    { grupo: '9. INSTALAÇÕES HIDRÁULICAS', descricao: 'Louças sanitárias e metais',               unidade: 'cj', quantidade: Math.max(1, Math.floor(area / 40)) },

    // COMPLEMENTARES
    { grupo: '10. COMPLEMENTARES',      descricao: 'Limpeza final da obra',                        unidade: 'm²', quantidade: area },
  ];
}

function gerarItensEdificio({ padrao, areaTotalM2, pavimentos, aptos, estrutura, fundacao, terreno }) {
  const area = areaTotalM2;
  const fatorPadrao  = padrao === 'ALTO' ? 1.35 : padrao === 'MEDIO' ? 1.18 : 1.0;
  const fatorTerreno = terreno !== 'PLANO' ? 1.12 : 1.0;

  return [
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Limpeza e terraplanagem do terreno',             unidade: 'm²', quantidade: round(area * 0.5 * fatorTerreno) },
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Tapume e instalações provisórias',               unidade: 'vb', quantidade: 1 },

    { grupo: '2. FUNDAÇÃO',             descricao: fundacao,                                           unidade: 'un', quantidade: round(area * 0.02 * fatorTerreno) },
    { grupo: '2. FUNDAÇÃO',             descricao: 'Vigas baldrame',                                  unidade: 'm³', quantidade: round(area * 0.04) },

    { grupo: '3. ESTRUTURA',            descricao: estrutura === 'METALICA' ? 'Estrutura metálica' : 'Estrutura de concreto armado (pilares, vigas, lajes)',
                                                                                                        unidade: 'm³', quantidade: round(area * 0.07 * fatorPadrao) },

    { grupo: '4. ALVENARIA',            descricao: 'Alvenaria de vedação',                            unidade: 'm²', quantidade: round(area * 1.15) },

    { grupo: '5. COBERTURA',            descricao: 'Laje impermeabilizada de cobertura',              unidade: 'm²', quantidade: round(area / pavimentos) },

    { grupo: '6. REVESTIMENTOS',        descricao: `Revestimentos internos (padrão ${padrao})`,       unidade: 'm²', quantidade: round(area * 3.0 * fatorPadrao) },

    { grupo: '7. ESQUADRIAS',           descricao: `Portas e janelas (padrão ${padrao})`,             unidade: 'm²', quantidade: round(area * 0.18 * fatorPadrao) },

    { grupo: '8. INSTALAÇÕES ELÉTRICAS', descricao: 'Projeto e instalação elétrica completa',        unidade: 'm²', quantidade: area },
    { grupo: '9. INSTALAÇÕES HIDRÁULICAS', descricao: 'Projeto e instalação hidrossanitária',        unidade: 'm²', quantidade: area },

    { grupo: '10. ELEVADORES',          descricao: pavimentos >= 4 ? `Elevador (${pavimentos} paradas)` : 'Escadas e corrimões',
                                                                                                        unidade: 'un', quantidade: Math.ceil(aptos / 4) },

    { grupo: '11. COMPLEMENTARES',      descricao: 'Área comum / paisagismo / portaria',             unidade: 'vb', quantidade: 1 },
  ];
}

function gerarItensGalpao({
  areaPrincipalM2, areaMezaninoM2, areaTotalM2, areaCobertaM2, areaFechamentoM2,
  numPilares, comp, larg, pe, tipoPiso, tipoCoberta, tipoCobertaMaterial,
  tipoPilar, ponteRolante, tipoFechamento, fundacao, terreno,
}) {
  const fatorTerreno = terreno !== 'PLANO' ? 1.1 : 1.0;
  const itens = [
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Limpeza, terraplanagem e compactação',          unidade: 'm²', quantidade: round(areaPrincipalM2 * 1.2 * fatorTerreno) },
    { grupo: '1. SERVIÇOS INICIAIS',    descricao: 'Locação da obra',                               unidade: 'm²', quantidade: areaPrincipalM2 },

    { grupo: '2. FUNDAÇÃO',             descricao: fundacao === 'BLOCO SOBRE ESTACAS' ? 'Estacas e blocos de coroamento' : 'Sapatas isoladas de concreto armado',
                                                                                                      unidade: 'un', quantidade: numPilares },

    { grupo: '3. ESTRUTURA - PILARES',  descricao: tipoPilar,                                        unidade: 'un', quantidade: numPilares },
    { grupo: '3. ESTRUTURA - TESOURAS', descricao: tipoCoberta,                                      unidade: 'un', quantidade: Math.ceil(comp / 5) + 1 },

    { grupo: '4. COBERTURA',            descricao: tipoCobertaMaterial,                              unidade: 'm²', quantidade: areaCobertaM2 },
    { grupo: '4. COBERTURA',            descricao: 'Calhas e rufos',                                 unidade: 'm',  quantidade: round((comp + larg) * 2) },
    { grupo: '4. COBERTURA',            descricao: 'Lanternim de ventilação',                        unidade: 'm',  quantidade: round(comp * 0.3) },

    { grupo: '5. PISO',                 descricao: tipoPiso,                                         unidade: 'm²', quantidade: areaPrincipalM2 },
  ];

  // Fechamento lateral
  if (tipoFechamento !== 'SEM FECHAMENTO') {
    itens.push(
      { grupo: '6. FECHAMENTO',          descricao: tipoFechamento,                                  unidade: 'm²', quantidade: areaFechamentoM2 },
    );
  }

  // Mezanino
  if (areaMezaninoM2 > 0) {
    itens.push(
      { grupo: '7. MEZANINO',            descricao: 'Estrutura de mezanino em aço',                 unidade: 'm²', quantidade: areaMezaninoM2 },
      { grupo: '7. MEZANINO',            descricao: 'Piso de mezanino (chapa xadrez ou concreto)',  unidade: 'm²', quantidade: areaMezaninoM2 },
      { grupo: '7. MEZANINO',            descricao: 'Guarda-corpo metálico',                        unidade: 'm',  quantidade: round(Math.sqrt(areaMezaninoM2) * 4 * 0.5) },
    );
  }

  // Ponte rolante
  if (ponteRolante !== 'NÃO') {
    itens.push(
      { grupo: '8. PONTE ROLANTE',       descricao: `Ponte rolante ${ponteRolante} (fornecimento e instalação)`, unidade: 'un', quantidade: 1 },
      { grupo: '8. PONTE ROLANTE',       descricao: 'Trilhos e fixação de ponte rolante',           unidade: 'm',  quantidade: comp },
    );
  }

  // Instalações
  itens.push(
    { grupo: '9. INSTALAÇÕES',          descricao: 'Instalação elétrica industrial',                unidade: 'm²', quantidade: areaTotalM2 },
    { grupo: '9. INSTALAÇÕES',          descricao: 'Sanitários (vestiário/banheiro)',                unidade: 'vb', quantidade: 1 },
    { grupo: '10. COMPLEMENTARES',      descricao: 'Portão de acesso de veículos',                  unidade: 'un', quantidade: 1 },
    { grupo: '10. COMPLEMENTARES',      descricao: 'Limpeza final da obra',                          unidade: 'm²', quantidade: areaTotalM2 },
  );

  return itens;
}

// ─────────────────────────────────────────────────────────────
// ROTEADOR / PONTO DE ENTRADA (para uso via Express.js)
// ─────────────────────────────────────────────────────────────

/**
 * Handler genérico para POST /api/calculadoras/estimar
 * Body: { tipo: 'CASA'|'EDIFICIO'|'GALPAO'|'REFORMA', params: { ... } }
 */
function calcular({ tipo, params = {} }) {
  switch ((tipo || '').toUpperCase()) {
    case 'CASA':
      return calcularCasa(params);
    case 'EDIFICIO':
    case 'EDIFICIO_MULTIFAMILIAR':
    case 'EDIFICIO_RESIDENCIAL':
      return calcularEdificio(params);
    case 'GALPAO':
    case 'GALPÃO':
      return calcularGalpao(params);
    case 'REFORMA':
      return calcularReforma(params);
    default:
      throw new Error(`Tipo de calculadora desconhecido: "${tipo}". Use CASA, EDIFICIO, GALPAO ou REFORMA.`);
  }
}

// ─────────────────────────────────────────────────────────────
// VALIDAÇÃO DE INPUTS
// ─────────────────────────────────────────────────────────────

const SCHEMAS = {
  CASA: {
    required: ['pavimentos', 'dormitorios', 'banheiros', 'padrao'],
    numeric:  ['pavimentos', 'dormitorios', 'banheiros'],
    enums: {
      padrao:   ['SIMPLES', 'MEDIO', 'ALTO'],
      terreno:  ['PLANO', 'ACLIVE', 'DECLIVE'],
    },
    ranges: {
      pavimentos:   [1, 3],
      dormitorios:  [1, 10],
      banheiros:    [1, 8],
    },
  },
  GALPAO: {
    required: ['comprimento', 'largura', 'peDireito'],
    numeric:  ['comprimento', 'largura', 'peDireito'],
    ranges: {
      comprimento: [5, 500],
      largura:     [5, 200],
      peDireito:   [3, 25],
    },
  },
};

function validarParams(tipo, params) {
  const schema = SCHEMAS[tipo.toUpperCase()];
  if (!schema) return []; // sem schema = sem validação rígida

  const erros = [];

  for (const campo of (schema.required || [])) {
    if (params[campo] === undefined || params[campo] === null || params[campo] === '') {
      erros.push(`Campo obrigatório ausente: "${campo}"`);
    }
  }

  for (const campo of (schema.numeric || [])) {
    if (params[campo] !== undefined && isNaN(parseFloat(params[campo]))) {
      erros.push(`"${campo}" deve ser numérico`);
    }
  }

  for (const [campo, [min, max]] of Object.entries(schema.ranges || {})) {
    const val = parseFloat(params[campo]);
    if (!isNaN(val) && (val < min || val > max)) {
      erros.push(`"${campo}" deve estar entre ${min} e ${max}`);
    }
  }

  for (const [campo, valores] of Object.entries(schema.enums || {})) {
    if (params[campo] && !valores.includes(params[campo])) {
      erros.push(`"${campo}" inválido. Valores aceitos: ${valores.join(', ')}`);
    }
  }

  return erros;
}

// ─────────────────────────────────────────────────────────────
// ROTAS EXPRESS (adicione ao seu server.js / routes/calculadoras.js)
// ─────────────────────────────────────────────────────────────
/*
  Exemplo de uso no server.js:

  const express = require('express');
  const router = express.Router();
  const calc = require('./calculadoras');

  router.post('/estimar', (req, res) => {
    const { tipo, params } = req.body;
    try {
      const erros = calc.validarParams(tipo, params || {});
      if (erros.length > 0) {
        return res.status(400).json({ success: false, errors: erros });
      }
      const resultado = calc.calcular({ tipo, params });
      res.json({ success: true, data: resultado });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  module.exports = router;

  // No server.js principal:
  // app.use('/api/calculadoras', require('./routes/calculadoras'));
*/

// ─────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────

module.exports = {
  calcular,
  calcularCasa,
  calcularEdificio,
  calcularGalpao,
  calcularReforma,
  validarParams,
  // constantes úteis para o frontend (via /api/calculadoras/config)
  AREAS_PADRAO,
  OPCOES: {
    padrao:              ['SIMPLES', 'MEDIO', 'ALTO'],
    terreno:             ['PLANO', 'ACLIVE', 'DECLIVE'],
    tipoCoberta:         ['ARCO TRELIÇADO', 'FINK TRELIÇADO', '1 ÁGUA TRELIÇADO'],
    tipoCobertaMaterial: ['TELHA METÁLICA 0,50', 'TERMOACUSTICA EPS 30MM', 'FIBROCIMENTO 8MM', 'FIBROCIMENTO 6MM'],
    tipoPilar:           ['PILAR TRELIÇADO', 'PILAR PERFIL DE AÇO', 'PILAR DE CONCRETO'],
    tipoPiso:            ['PISO POLIDO 12CM', 'PISO POLIDO 15CM', 'PISO POLIDO 20CM', 'PISO POLIDO 22CM', 'PISO POLIDO 16CM REFORÇADO'],
    ponteRolante:        ['NÃO', '5 TON', '10 TON', '15 TON', '20 TON', '25 TON'],
    tipoFechamento:      ['TOTAL EM ALVENARIA', '2,5M ALV. REST. METÁLICO', 'TOTAL METÁLICO', 'SEM FECHAMENTO'],
    fundacaoGalpao:      ['SAPATA', 'BLOCO SOBRE ESTACAS'],
    fundacaoCasa:        ['SAPATA', 'SAPATA CORRIDA', 'BLOCO SOBRE ESTACAS', 'RADIER'],
    subsoloEdificio:     ['NÃO', '1 SUB-SOLO GARAGEM', '2 SUB-SOLO GARAGEM', '3 SUB-SOLO GARAGEM'],
    estruturaEdificio:   ['CONC. ARMADO', 'METALICA'],
  },
};
