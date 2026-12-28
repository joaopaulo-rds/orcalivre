'use strict';
/**
 * src/services/cubParser.js
 *
 * Parseia o texto do Relatório 5 — Composição CUB/m²
 * obtido do site cub.org.br ou gerado pelo Sinduscon estadual.
 *
 * Formato esperado (separador pode ser espaço ou tabulação):
 *
 *   Relatório 5 - Composição CUB/m² (Valores em R$/m²)
 *   Janeiro/2026
 *   M.Obra com Encargos Sociais
 *   Sinduscon-GO
 *
 *   Projetos-Padrão Residenciais - Baixo
 *   Item    R1-B    PP-4-B   R8-B   PIS
 *   Materiais  1.034,14  1.041,53  988,70  698,11
 *   Mão de Obra  1.049,40  880,91  828,35  715,04
 *   Despesas Administrativas  121,02  32,18  28,95  30,01
 *   Equipamentos  4,17  4,03  4,22  2,11
 *   Total  2.208,73  1.958,65  1.850,22  1.445,27
 *
 * Retorna:
 *   {
 *     estado:        string | null,      // UF, ex: "GO"
 *     mesReferencia: Date | null,        // ex: Date('2026-01-01')
 *     desonerado:    boolean,
 *     fonte:         string,             // sempre "CBIC"
 *     registros:     Array<{
 *       codigo:                  string,  // ex: "R1-B"
 *       materiais:               number,
 *       maoDeObra:               number,
 *       despesasAdministrativas: number,
 *       equipamentos:            number,
 *       cubTotal:                number,
 *     }>
 *   }
 */

// ─── Mapeamento mês PT → número ─────────────────────────────
const MESES_PT = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4,
  maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

/**
 * Remove acentos e normaliza para minúsculas.
 * "Março" → "marco",  "Junho" → "junho"
 */
function normalizar(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Converte número em formato BRL para float.
 * "1.034,14" → 1034.14
 * "988,70"   →  988.70
 */
function parseBRL(str) {
  return parseFloat(str.replace(/\./g, '').replace(',', '.'));
}

/**
 * Extrai todos os valores numéricos em formato BRL de uma linha.
 * Captura: dígitos opcionalmente agrupados por ponto + vírgula + 2 dígitos.
 * Ex: "Materiais  1.034,14  988,70" → [1034.14, 988.70]
 */
function extractValues(line) {
  const matches = line.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g);
  return matches ? matches.map(parseBRL) : [];
}

/**
 * Regex que captura cada código ABNT individualmente, suportando tanto
 * o formato texto (separados por espaço) quanto PDF (concatenados).
 *
 * Padrões cobertos:
 *   R\d+-[A-Z]          → R1-B, R8-N, R16-A
 *   [A-Z]{2,3}-\d+-[A-Z] → PP-4-B, CAL-8-N, CSL-16-A
 *   [A-Z]{2,4}\d*[A-Z]? → RP1Q, PIS, GI
 */
const CODIGO_RE = /R\d+-[A-Z]|[A-Z]{2,3}-\d+-[A-Z]|[A-Z]{2,4}\d*[A-Z]?/g;

/**
 * Extrai os códigos de projeto da linha "Item R1-B PP-4-B ..." ou
 * da linha compactada "ItemR1-BPP-4-B..." gerada por extração de PDF.
 */
function extractCodes(line) {
  const semItem = line.replace(/^Item\s*/i, '').trim();
  // Formato txt: tokens separados por espaço → split direto
  if (/\s/.test(semItem)) {
    return semItem.split(/\s+/).filter(Boolean);
  }
  // Formato PDF: tokens concatenados → extrai pelo padrão de código ABNT
  CODIGO_RE.lastIndex = 0;
  return semItem.match(CODIGO_RE) || [];
}

// ─── Detectores de cabeçalho ─────────────────────────────────

const UFS_VALIDAS_CUB = new Set([
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT',
  'PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO',
]);

const SINDUSCON_NOME_PARA_UF = [
  ['sinduscon-rio', 'RJ'],
  ['sinduscon rio', 'RJ'],
  ['joao pessoa', 'PB'],
  ['teresina', 'PI'],
  ['florianopolis', 'SC'],
  ['sao paulo', 'SP'],
  ['porto alegre', 'RS'],
  ['curitiba', 'PR'],
  ['belo horizonte', 'MG'],
  ['salvador', 'BA'],
  ['recife', 'PE'],
  ['fortaleza', 'CE'],
  ['goiania', 'GO'],
  ['manaus', 'AM'],
  ['belem', 'PA'],
  ['vitoria', 'ES'],
  ['cuiaba', 'MT'],
  ['campo grande', 'MS'],
  ['natal', 'RN'],
  ['aracaju', 'SE'],
  ['maceio', 'AL'],
  ['sao luis', 'MA'],
  ['rio branco', 'AC'],
  ['porto velho', 'RO'],
  ['boa vista', 'RR'],
  ['palmas', 'TO'],
  ['macapa', 'AP'],
];

/**
 * Detecta a UF a partir de linhas como "Sinduscon-GO", "Sinduscon/SP",
 * nomes compostos como "Sinduscon Grande Florianópolis-SCPágina 1/1"
 * ou nomes regionais sem sigla ("Sinduscon-Rio", "Sinduscon-João Pessoa", "Sinduscon-Teresina").
 */
function detectarEstado(lines) {
  const regexDireta = /[Ss]induscon[-/\s]([A-Za-z]{2})(?:\b|(?=[Pp][áa]gina)|(?=[Dd]ata)|(?=\s|$|\||[-–—]))/g;
  for (const line of lines) {
    regexDireta.lastIndex = 0;
    let m;
    while ((m = regexDireta.exec(line)) !== null) {
      const uf = m[1].toUpperCase();
      if (UFS_VALIDAS_CUB.has(uf)) return uf;
    }
  }
  const regexComposta = /[Ss]induscon[^\n\r|]*?[-/]([A-Za-z]{2})(?:\b|(?=[Pp][áa]gina)|(?=[Dd]ata)|(?=\s|$|\||[-–—]))/g;
  for (const line of lines) {
    regexComposta.lastIndex = 0;
    let m;
    while ((m = regexComposta.exec(line)) !== null) {
      const uf = m[1].toUpperCase();
      if (UFS_VALIDAS_CUB.has(uf)) return uf;
    }
  }
  for (const line of lines) {
    const norm = normalizar(line);
    if (!norm.includes('sinduscon')) continue;
    for (const [termo, uf] of SINDUSCON_NOME_PARA_UF) {
      if (norm.includes(termo)) return uf;
    }
  }
  return null;
}

/**
 * Detecta o mês de referência a partir de linhas como "Janeiro/2026"
 * ou variações como "CUB/m² dados de Setembro/2026, para ser usado em Outubro/2026".
 * Retorna um Date apontando para o 1º do mês (UTC).
 */
function detectarMes(lines) {
  // 1ª tentativa: linha exata "Outubro/2026"
  for (const line of lines) {
    const m = line.match(/^([A-Za-zÀ-ÿ]+)\/(\d{4})$/);
    if (!m) continue;
    const nomeMes = normalizar(m[1]);
    const mes = MESES_PT[nomeMes];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return new Date(Date.UTC(ano, mes - 1, 1));
    }
  }
  // 2ª tentativa (padrão SC): "CUB/m² dados de Setembro/2026, para ser usado em Outubro/2026"
  for (const line of lines) {
    const m = line.match(/para\s+ser\s+usado\s+em\s+([A-Za-zÀ-ÿ]+)\/(\d{4})/i);
    if (!m) continue;
    const nomeMes = normalizar(m[1]);
    const mes = MESES_PT[nomeMes];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return new Date(Date.UTC(ano, mes - 1, 1));
    }
  }
  // 3ª tentativa (fallback): qualquer Mês/Ano em linha que não seja Data de emissão
  for (const line of lines) {
    if (/data\s+de\s+emiss[aã]o/i.test(line)) continue;
    const m = line.match(/\b([A-Za-zÀ-ÿ]+)\/(\d{4})\b/);
    if (!m) continue;
    const nomeMes = normalizar(m[1]);
    const mes = MESES_PT[nomeMes];
    const ano = parseInt(m[2], 10);
    if (mes && ano >= 2000 && ano <= 2100) {
      return new Date(Date.UTC(ano, mes - 1, 1));
    }
  }
  return null;
}

/**
 * Detecta se o relatório é desonerado.
 * Regra: linha contém "Encargos Sociais Desonerados" → true (com desoneração).
 *        linha contém "Encargos Sociais" mas NÃO "Desonerados" → false (sem desoneração).
 * A busca usa o texto completo concatenado para cobrir variações de layout.
 */
function detectarDesonerado(lines) {
  const texto = lines.join(' ');
  return /Encargos\s+Sociais\s+Desonerados/i.test(texto);
}

// ─── Parser principal ────────────────────────────────────────

/**
 * Parseia o texto completo do Relatório 5 e retorna os dados estruturados.
 * @param {string} texto - Conteúdo do arquivo de texto.
 * @returns {{ estado, mesReferencia, desonerado, fonte, registros }}
 */
function parseCub(texto) {
  // Normaliza quebras de linha e remove linhas vazias
  const lines = texto
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  const estado       = detectarEstado(lines);
  const mesReferencia = detectarMes(lines);
  const desonerado   = detectarDesonerado(lines);

  const registros = [];
  let codigos     = [];     // códigos da seção atual (ex: ["R1-B", "PP-4-B"])
  let buffer      = {};     // acumula os 4 componentes por código

  for (const line of lines) {

    // ── Nova seção: linha começa com "Item" ──────────────────
    // Aceita tanto "Item R1-B" (txt) quanto "ItemR1-B" (PDF)
    if (/^Item/i.test(line)) {
      codigos = extractCodes(line);
      buffer  = {};
      codigos.forEach(c => { buffer[c] = {}; });
      continue;
    }

    // Fora de uma seção de dados → ignorar linha
    if (codigos.length === 0) continue;

    const vals = extractValues(line);
    if (vals.length === 0) continue;

    // ── Materiais ────────────────────────────────────────────
    if (/^materiais/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].materiais = v;
      });

    // ── Mão de Obra (aceita "mao", "mão", "m.obra" etc.) ────
    } else if (/^m[aã]o\s+de\s+obra/i.test(line) || /^m\.obra/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].maoDeObra = v;
      });

    // ── Despesas Administrativas (pode vir abreviado "Desp.") ─
    } else if (/^despesas/i.test(line) || /^desp\./i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].despesasAdministrativas = v;
      });

    // ── Equipamentos ─────────────────────────────────────────
    } else if (/^equipamentos/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].equipamentos = v;
      });

    // ── Total → fim da seção, salva registros completos ──────
    } else if (/^total/i.test(line)) {
      vals.forEach((v, i) => {
        if (codigos[i]) buffer[codigos[i]].cubTotal = v;
      });

      // Salvar apenas registros com todos os 4 componentes
      for (const codigo of codigos) {
        const d = buffer[codigo];
        if (
          d.materiais               != null &&
          d.maoDeObra               != null &&
          d.despesasAdministrativas != null &&
          d.equipamentos            != null &&
          d.cubTotal                != null
        ) {
          registros.push({
            codigo,
            materiais:               d.materiais,
            maoDeObra:               d.maoDeObra,
            despesasAdministrativas: d.despesasAdministrativas,
            equipamentos:            d.equipamentos,
            cubTotal:                d.cubTotal,
          });
        }
      }

      // Resetar para a próxima seção
      codigos = [];
      buffer  = {};
    }
  }

  return {
    estado,
    mesReferencia,
    desonerado,
    fonte: 'CBIC',
    registros,
  };
}

module.exports = { parseCub };
