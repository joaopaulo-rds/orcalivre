// src/components/relatorios/cronogramaFisicoFinanceiro.ts
// Cálculo puro do Cronograma Físico-Financeiro mensal com datas em UTC
// e reconciliação exata de centavos contra o total com BDI do orçamento.

import type { CronogramaTarefa, OrcamentoDetalhe, OrcamentoItemNode } from '../../lib/api';

const MS_DIA = 86_400_000;
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export interface MesCronograma {
  key: string;             // "YYYY-MM"
  indice: number;          // 1-based ("Mês 1")
  ano: number;
  mes: number;             // 1..12
  labelLongo: string;      // ex: "Mês 1 — Jan/2027"
  labelCurto: string;      // ex: "M1 · Jan/27"
  inicioUtcMs: number;
  fimExclusivoUtcMs: number;
}

export interface CelulaMesCapitulo {
  mesKey: string;
  valor: number;
  percentualCapitulo: number; // 0..100
  percentualObra: number;     // 0..100
}

export interface CapituloFisicoFinanceiro {
  id: string;
  numero: string;
  nome: string;
  totalComBdi: number;
  pesoObra: number; // 0..100
  meses: CelulaMesCapitulo[];
  dataInicio: string | null;
  dataFim: string | null;
}

export interface PontoCurvaSMensal {
  mesKey: string;
  labelCurto: string;
  labelLongo: string;
  planejadoMensal: number;
  realizadoMensal: number;
  planejadoAcum: number;
  realizadoAcum: number;
  pctPlanejado: number; // 0..100
  pctRealizado: number; // 0..100
}

export interface TarefaCronogramaDetalhada {
  id: string;
  wbs: string;
  nivel: number;
  nome: string;
  dataInicio: string | null;
  dataFim: string | null;
  duracaoDias: number | null;
  horasTotaisMO: number | null;
  equipeTexto: string;
  predecessoras: string;
  percentConcluido: number;
  valorComBdi: number;
}

export interface ResultadoCronogramaFisicoFinanceiro {
  status: 'ok' | 'vazio' | 'sem_datas';
  motivo?: string;
  totalSemBdi: number;
  bdiPercentual: number;
  totalComBdi: number;
  dataInicioObra: string | null;
  dataFimObra: string | null;
  duracaoTotalDias: number;
  totalMeses: number;
  meses: MesCronograma[];
  capitulos: CapituloFisicoFinanceiro[];
  totaisMensais: Array<{ mesKey: string; valor: number; percentual: number }>;
  totaisAcumulados: Array<{ mesKey: string; valor: number; percentual: number }>;
  curvaSMensal: PontoCurvaSMensal[];
  percentualRealizadoGeral: number;
  valorRealizadoGeral: number;
  tarefasDetalhadas: TarefaCronogramaDetalhada[];
  valorAjustadoProporcionalmente: boolean;
}

// ─── Helpers puros ──────────────────────────────────────────

export function parseIsoUtcMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

export function msParaIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function formatarDataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function normalizarTexto(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^\s*\d+(?:\.\d+)*\s*[-–·.]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function normalizarCodigo(s: string | null | undefined): string {
  return String(s ?? '').trim().toUpperCase();
}

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function formatarEquipeTexto(equipeRaw: string | null | undefined): string {
  if (!equipeRaw) return '—';
  try {
    const parsed: unknown = JSON.parse(equipeRaw);
    if (!Array.isArray(parsed) || parsed.length === 0) return '—';
    const partes = parsed
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const obj = item as { funcao?: unknown; quantidade?: unknown };
        const funcao = typeof obj.funcao === 'string' ? obj.funcao.trim() : '';
        const qtd = Number(obj.quantidade ?? 0);
        if (!funcao) return null;
        return qtd > 0 ? `${funcao} (${qtd})` : funcao;
      })
      .filter((p): p is string => Boolean(p));
    return partes.length > 0 ? partes.join(', ') : '—';
  } catch {
    return '—';
  }
}

function coletarItensOrcamentoPorCapitulo(orc: OrcamentoDetalhe): {
  itens: Array<{
    id: string;
    capNorm: string;
    codigoNorm: string;
    descNorm: string;
    valorSemBdi: number;
  }>;
  somaItensSemBdi: number;
} {
  const resultado: Array<{
    id: string;
    capNorm: string;
    codigoNorm: string;
    descNorm: string;
    valorSemBdi: number;
  }> = [];

  const coletarNivel3 = (node: OrcamentoItemNode): OrcamentoItemNode[] => {
    if (node.nivel === 3) return [node];
    return (node.filhos ?? []).flatMap(coletarNivel3);
  };

  if (Array.isArray(orc.arvore) && orc.arvore.length > 0) {
    for (const cap of orc.arvore) {
      const capNorm = normalizarTexto(cap.descricao);
      for (const it of coletarNivel3(cap)) {
        const valor =
          Number(it.total ?? 0) ||
          Number(it.quantidade ?? 0) * Number(it.precoUnitario ?? 0);
        resultado.push({
          id: it.id,
          capNorm,
          codigoNorm: normalizarCodigo(it.codigo),
          descNorm: normalizarTexto(it.descricao),
          valorSemBdi: valor > 0 ? valor : 0,
        });
      }
    }
  } else if (Array.isArray(orc.itens) && orc.itens.length > 0) {
    const mapCapNome = new Map<string, string>();
    const mapParent = new Map<string, string | null>();
    for (const it of orc.itens) {
      mapParent.set(it.id, it.parentId);
      if (it.nivel === 1) mapCapNome.set(it.id, normalizarTexto(it.descricao));
    }
    const buscarCapNorm = (parentId: string | null): string => {
      let cur = parentId;
      let guard = 0;
      while (cur && guard < 10) {
        if (mapCapNome.has(cur)) return mapCapNome.get(cur) ?? '';
        cur = mapParent.get(cur) ?? null;
        guard++;
      }
      return '';
    };
    for (const it of orc.itens) {
      if (it.nivel !== 3) continue;
      const valor =
        Number(it.total ?? 0) ||
        Number(it.quantidade ?? 0) * Number(it.precoUnitario ?? 0);
      resultado.push({
        id: it.id,
        capNorm: buscarCapNorm(it.parentId),
        codigoNorm: normalizarCodigo(it.codigo),
        descNorm: normalizarTexto(it.descricao),
        valorSemBdi: valor > 0 ? valor : 0,
      });
    }
  }

  const somaItensSemBdi = resultado.reduce((s, x) => s + x.valorSemBdi, 0);
  return { itens: resultado, somaItensSemBdi };
}

function gerarMesesEntre(minStartMs: number, maxEndExclusiveMs: number): MesCronograma[] {
  const startDate = new Date(minStartMs);
  const lastInclusiveDate = new Date(Math.max(minStartMs, maxEndExclusiveMs - 1));

  let ano = startDate.getUTCFullYear();
  let mes = startDate.getUTCMonth(); // 0..11
  const fimAno = lastInclusiveDate.getUTCFullYear();
  const fimMes = lastInclusiveDate.getUTCMonth();

  const meses: MesCronograma[] = [];
  let idx = 1;
  while (ano < fimAno || (ano === fimAno && mes <= fimMes)) {
    const inicioUtcMs = Date.UTC(ano, mes, 1);
    const fimExclusivoUtcMs = Date.UTC(ano, mes + 1, 1);
    const mesNum = mes + 1;
    const mesNome = MESES_CURTOS[mes] ?? String(mesNum);
    const ano2 = String(ano).slice(-2);
    meses.push({
      key: `${ano}-${String(mesNum).padStart(2, '0')}`,
      indice: idx,
      ano,
      mes: mesNum,
      labelLongo: `Mês ${idx} — ${mesNome}/${ano}`,
      labelCurto: `M${idx} · ${mesNome}/${ano2}`,
      inicioUtcMs,
      fimExclusivoUtcMs,
    });
    idx++;
    mes++;
    if (mes > 11) {
      mes = 0;
      ano++;
    }
    // Guarda de segurança contra datas absurdas (máximo 20 anos)
    if (meses.length >= 240) break;
  }
  return meses;
}

function derivarIntervaloUtc(t: CronogramaTarefa): { startMs: number; endExclusiveMs: number; dias: number } | null {
  const startMs = parseIsoUtcMs(t.dataInicio);
  if (startMs === null) return null;

  const endMs = parseIsoUtcMs(t.dataFim);
  if (endMs !== null) {
    const endExclusiveMs = endMs > startMs ? endMs : startMs + MS_DIA;
    return {
      startMs,
      endExclusiveMs,
      dias: Math.max(1, Math.round((endExclusiveMs - startMs) / MS_DIA)),
    };
  }

  const dur = Number(t.duracaoDias ?? 0);
  if (dur > 0) {
    const dias = Math.max(1, Math.round(dur));
    return {
      startMs,
      endExclusiveMs: startMs + dias * MS_DIA,
      dias,
    };
  }

  return null;
}

// ─── Função principal ───────────────────────────────────────

export function calcularCronogramaFisicoFinanceiro(
  orc: OrcamentoDetalhe,
  tarefas: CronogramaTarefa[],
): ResultadoCronogramaFisicoFinanceiro {
  const { itens: itensOrc, somaItensSemBdi } = coletarItensOrcamentoPorCapitulo(orc);
  const totalSemBdi = Number(orc.totalSemBdi ?? 0) || somaItensSemBdi;
  const bdiPercentual = Number(orc.bdiPercentual ?? 0);
  const totalComBdi = Number(orc.totalComBdi ?? 0) || totalSemBdi * (1 + bdiPercentual / 100);
  const fatorItemParaComBdi =
    somaItensSemBdi > 0 ? totalComBdi / somaItensSemBdi : 1 + bdiPercentual / 100;

  const resultadoBase = (
    status: 'vazio' | 'sem_datas',
    motivo: string,
    tarefasDetalhadas: TarefaCronogramaDetalhada[] = [],
  ): ResultadoCronogramaFisicoFinanceiro => ({
    status,
    motivo,
    totalSemBdi: round2(totalSemBdi),
    bdiPercentual,
    totalComBdi: round2(totalComBdi),
    dataInicioObra: null,
    dataFimObra: null,
    duracaoTotalDias: 0,
    totalMeses: 0,
    meses: [],
    capitulos: [],
    totaisMensais: [],
    totaisAcumulados: [],
    curvaSMensal: [],
    percentualRealizadoGeral: 0,
    valorRealizadoGeral: 0,
    tarefasDetalhadas,
    valorAjustadoProporcionalmente: false,
  });

  if (!tarefas || tarefas.length === 0) {
    return resultadoBase('vazio', 'Este orçamento ainda não possui cronograma gerado.');
  }

  // Organiza em blocos hierárquicos (capítulo nível 1 -> filhas nível 2)
  interface BlocoCap {
    id: string;
    numero: string;
    nome: string;
    capNorm: string;
    grupoOriginal: CronogramaTarefa | null;
    filhas: CronogramaTarefa[];
  }

  const grupos = tarefas.filter(t => t.nivel === 1).sort((a, b) => a.ordem - b.ordem);
  const idsGrupos = new Set(grupos.map(g => g.id));
  const blocos: BlocoCap[] = [];

  for (let i = 0; i < grupos.length; i++) {
    const g = grupos[i];
    const filhas = tarefas
      .filter(t => t.nivel === 2 && t.parentId === g.id)
      .sort((a, b) => a.ordem - b.ordem);
    blocos.push({
      id: g.id,
      numero: String(blocos.length + 1).padStart(2, '0'),
      nome: g.nome || `Capítulo ${blocos.length + 1}`,
      capNorm: normalizarTexto(g.nome),
      grupoOriginal: g,
      filhas,
    });
  }

  const orfas = tarefas
    .filter(t => t.nivel === 2 && (!t.parentId || !idsGrupos.has(t.parentId)))
    .sort((a, b) => a.ordem - b.ordem);
  if (orfas.length > 0) {
    blocos.push({
      id: '__orfas__',
      numero: String(blocos.length + 1).padStart(2, '0'),
      nome: 'Atividades Gerais',
      capNorm: normalizarTexto('Atividades Gerais'),
      grupoOriginal: null,
      filhas: orfas,
    });
  }

  // Tarefas executáveis (nível 2; se um capítulo nível 1 não tiver filhas, usa o próprio capítulo)
  interface TarefaExec {
    blocoIdx: number;
    tarefa: CronogramaTarefa;
    wbs: string;
    intervalo: { startMs: number; endExclusiveMs: number; dias: number } | null;
    valorComBdi: number;
    percentConcluido: number;
  }

  const executaveis: TarefaExec[] = [];
  for (let b = 0; b < blocos.length; b++) {
    const bloco = blocos[b];
    const numBase = String(b + 1);
    if (bloco.filhas.length > 0) {
      bloco.filhas.forEach((f, idx) => {
        executaveis.push({
          blocoIdx: b,
          tarefa: f,
          wbs: `${numBase}.${idx + 1}`,
          intervalo: derivarIntervaloUtc(f),
          valorComBdi: 0,
          percentConcluido: Math.min(100, Math.max(0, Number(f.percentConcluido) || 0)),
        });
      });
    } else if (bloco.grupoOriginal) {
      executaveis.push({
        blocoIdx: b,
        tarefa: bloco.grupoOriginal,
        wbs: numBase,
        intervalo: derivarIntervaloUtc(bloco.grupoOriginal),
        valorComBdi: 0,
        percentConcluido: Math.min(100, Math.max(0, Number(bloco.grupoOriginal.percentConcluido) || 0)),
      });
    }
  }

  const datadas = executaveis.filter(e => e.intervalo !== null);
  if (datadas.length === 0) {
    const detalhadasSemDatas = construirTarefasDetalhadas(blocos, executaveis);
    return resultadoBase(
      'sem_datas',
      'As tarefas do cronograma não possuem datas válidas de início e término.',
      detalhadasSemDatas,
    );
  }

  // ── Pareamento financeiro (sem reutilizar itens do orçamento) ──
  const consumidos = new Set<string>();
  const tentarParear = (
    pred: (it: (typeof itensOrc)[number]) => boolean,
    exec: TarefaExec,
  ): boolean => {
    const encontrado = itensOrc.find(it => !consumidos.has(it.id) && pred(it));
    if (!encontrado) return false;
    consumidos.add(encontrado.id);
    exec.valorComBdi = encontrado.valorSemBdi * fatorItemParaComBdi;
    return true;
  };

  for (const exec of executaveis) {
    const capNorm = blocos[exec.blocoIdx].capNorm;
    const codNorm = normalizarCodigo(exec.tarefa.codigoSinapi);
    const descNorm = normalizarTexto(exec.tarefa.nome);

    if (
      capNorm && codNorm && descNorm &&
      tentarParear(it => it.capNorm === capNorm && it.codigoNorm === codNorm && it.descNorm === descNorm, exec)
    ) continue;
    if (
      capNorm && codNorm &&
      tentarParear(it => it.capNorm === capNorm && it.codigoNorm === codNorm, exec)
    ) continue;
    if (
      capNorm && descNorm &&
      tentarParear(it => it.capNorm === capNorm && it.descNorm === descNorm, exec)
    ) continue;
    if (
      codNorm && descNorm &&
      tentarParear(it => it.codigoNorm === codNorm && it.descNorm === descNorm, exec)
    ) continue;
    if (
      codNorm &&
      tentarParear(it => it.codigoNorm === codNorm, exec)
    ) continue;
    if (descNorm) {
      tentarParear(it => it.descNorm === descNorm, exec);
    }
  }

  // Distribui itens residuais não pareados dentro do mesmo capítulo
  const sobrasPorCap = new Map<string, number>();
  for (const it of itensOrc) {
    if (consumidos.has(it.id) || !it.capNorm) continue;
    sobrasPorCap.set(it.capNorm, (sobrasPorCap.get(it.capNorm) ?? 0) + it.valorSemBdi * fatorItemParaComBdi);
  }
  for (let b = 0; b < blocos.length; b++) {
    const capNorm = blocos[b].capNorm;
    const residual = sobrasPorCap.get(capNorm) ?? 0;
    if (residual <= 0) continue;
    const alvos = datadas.filter(e => e.blocoIdx === b);
    if (alvos.length === 0) continue;
    const somaBase = alvos.reduce((s, e) => s + e.valorComBdi, 0);
    if (somaBase > 0) {
      for (const a of alvos) {
        a.valorComBdi += residual * (a.valorComBdi / somaBase);
      }
    } else {
      const somaDias = alvos.reduce((s, e) => s + (e.intervalo?.dias ?? 1), 0);
      for (const a of alvos) {
        a.valorComBdi += residual * ((a.intervalo?.dias ?? 1) / somaDias);
      }
    }
  }

  // Zera valor de tarefas sem data se não contribuem para distribuição mensal
  const somaAtribuidaAntes = datadas.reduce((s, e) => s + e.valorComBdi, 0);
  const valorAjustadoProporcionalmente =
    totalComBdi > 0 && Math.abs(somaAtribuidaAntes - totalComBdi) > 0.05;

  if (totalComBdi > 0 && Math.abs(somaAtribuidaAntes - totalComBdi) > 0.0001) {
    if (somaAtribuidaAntes > 0) {
      const escala = totalComBdi / somaAtribuidaAntes;
      for (const e of datadas) {
        e.valorComBdi *= escala;
      }
    } else {
      const somaDias = datadas.reduce((s, e) => s + (e.intervalo?.dias ?? 1), 0);
      for (const e of datadas) {
        e.valorComBdi = totalComBdi * ((e.intervalo?.dias ?? 1) / somaDias);
      }
    }
  }

  // Intervalo global da obra
  const minStartMs = Math.min(...datadas.map(e => e.intervalo!.startMs));
  const maxEndExclusiveMs = Math.max(...datadas.map(e => e.intervalo!.endExclusiveMs));
  const meses = gerarMesesEntre(minStartMs, maxEndExclusiveMs);

  // Acúmulo bruto por [blocoIdx][mesIdx]
  const numBlocos = blocos.length;
  const numMeses = meses.length;
  const rawValor: number[][] = Array.from({ length: numBlocos }, () => Array(numMeses).fill(0));
  const rawRealizadoMes: number[] = Array(numMeses).fill(0);

  for (const e of datadas) {
    const iv = e.intervalo!;
    const fracRealizado = e.percentConcluido / 100;
    for (let m = 0; m < numMeses; m++) {
      const mes = meses[m];
      const ovStart = Math.max(iv.startMs, mes.inicioUtcMs);
      const ovEnd = Math.min(iv.endExclusiveMs, mes.fimExclusivoUtcMs);
      if (ovEnd <= ovStart) continue;
      const diasSobrepostos = (ovEnd - ovStart) / MS_DIA;
      const parcela = e.valorComBdi * (diasSobrepostos / iv.dias);
      rawValor[e.blocoIdx][m] += parcela;
      rawRealizadoMes[m] += parcela * fracRealizado;
    }
  }

  // ── Reconciliação exata em centavos ──
  const totalAlvoCentavos = Math.round(totalComBdi * 100);
  const rawCapTotals = rawValor.map(row => row.reduce((s, v) => s + v, 0));
  const capCentavos = rawCapTotals.map(v => Math.round(v * 100));

  if (totalAlvoCentavos > 0) {
    const diffTotal = totalAlvoCentavos - capCentavos.reduce((s, c) => s + c, 0);
    if (diffTotal !== 0) {
      let ultimoCapComValor = -1;
      for (let c = numBlocos - 1; c >= 0; c--) {
        if (rawCapTotals[c] > 0) {
          ultimoCapComValor = c;
          break;
        }
      }
      if (ultimoCapComValor >= 0) {
        capCentavos[ultimoCapComValor] += diffTotal;
      }
    }
  }

  const cellCentavos: number[][] = Array.from({ length: numBlocos }, () => Array(numMeses).fill(0));
  for (let c = 0; c < numBlocos; c++) {
    let ultimoMesComValor = -1;
    let somaLinha = 0;
    for (let m = 0; m < numMeses; m++) {
      if (rawValor[c][m] > 0) {
        const val = Math.round(rawValor[c][m] * 100);
        cellCentavos[c][m] = val;
        somaLinha += val;
        ultimoMesComValor = m;
      }
    }
    if (ultimoMesComValor >= 0) {
      const diffLinha = capCentavos[c] - somaLinha;
      if (diffLinha !== 0) {
        cellCentavos[c][ultimoMesComValor] += diffLinha;
      }
    }
  }

  // Monta capítulos (mantém apenas capítulos com tarefas ou valor > 0)
  const capitulos: CapituloFisicoFinanceiro[] = [];
  for (let c = 0; c < numBlocos; c++) {
    const bloco = blocos[c];
    const execsCap = executaveis.filter(e => e.blocoIdx === c && e.intervalo !== null);
    const totalCapCent = capCentavos[c];
    if (execsCap.length === 0 && totalCapCent === 0) continue;

    const totalCap = totalCapCent / 100;
    const dataInicioCap = execsCap.length > 0
      ? msParaIsoDate(Math.min(...execsCap.map(e => e.intervalo!.startMs)))
      : (bloco.grupoOriginal?.dataInicio ? bloco.grupoOriginal.dataInicio.slice(0, 10) : null);
    const dataFimCap = execsCap.length > 0
      ? msParaIsoDate(Math.max(...execsCap.map(e => e.intervalo!.endExclusiveMs)))
      : (bloco.grupoOriginal?.dataFim ? bloco.grupoOriginal.dataFim.slice(0, 10) : null);

    const celulas: CelulaMesCapitulo[] = meses.map((mes, m) => {
      const valor = cellCentavos[c][m] / 100;
      const percentualCapitulo = totalCapCent > 0 ? round2((cellCentavos[c][m] / totalCapCent) * 100) : 0;
      const percentualObra = totalAlvoCentavos > 0 ? round2((cellCentavos[c][m] / totalAlvoCentavos) * 100) : 0;
      return {
        mesKey: mes.key,
        valor,
        percentualCapitulo,
        percentualObra,
      };
    });

    capitulos.push({
      id: bloco.id,
      numero: String(capitulos.length + 1).padStart(2, '0'),
      nome: bloco.nome,
      totalComBdi: totalCap,
      pesoObra: totalAlvoCentavos > 0 ? round2((totalCapCent / totalAlvoCentavos) * 100) : 0,
      meses: celulas,
      dataInicio: dataInicioCap,
      dataFim: dataFimCap,
    });
  }

  // Totais mensais e acumulados em centavos (zero erro acumulado)
  const totaisMensaisCent: number[] = Array(numMeses).fill(0);
  for (let m = 0; m < numMeses; m++) {
    let somaCol = 0;
    for (let c = 0; c < numBlocos; c++) somaCol += cellCentavos[c][m];
    totaisMensaisCent[m] = somaCol;
  }

  const totaisMensais = meses.map((mes, m) => ({
    mesKey: mes.key,
    valor: totaisMensaisCent[m] / 100,
    percentual: totalAlvoCentavos > 0 ? round2((totaisMensaisCent[m] / totalAlvoCentavos) * 100) : 0,
  }));

  let acumCent = 0;
  let acumRealizadoCent = 0;
  const totaisAcumulados: Array<{ mesKey: string; valor: number; percentual: number }> = [];
  const curvaSMensal: PontoCurvaSMensal[] = [];

  for (let m = 0; m < numMeses; m++) {
    acumCent += totaisMensaisCent[m];
    const realMesCent = Math.round(rawRealizadoMes[m] * 100);
    acumRealizadoCent += realMesCent;

    const isUltimo = m === numMeses - 1;
    const pctAcumPlan =
      totalAlvoCentavos > 0
        ? isUltimo && acumCent === totalAlvoCentavos
          ? 100
          : Math.min(100, round2((acumCent / totalAlvoCentavos) * 100))
        : 0;
    const pctAcumReal =
      totalAlvoCentavos > 0
        ? Math.min(100, round2((acumRealizadoCent / totalAlvoCentavos) * 100))
        : 0;

    totaisAcumulados.push({
      mesKey: meses[m].key,
      valor: acumCent / 100,
      percentual: pctAcumPlan,
    });

    curvaSMensal.push({
      mesKey: meses[m].key,
      labelCurto: meses[m].labelCurto,
      labelLongo: meses[m].labelLongo,
      planejadoMensal: totaisMensaisCent[m] / 100,
      realizadoMensal: realMesCent / 100,
      planejadoAcum: acumCent / 100,
      realizadoAcum: acumRealizadoCent / 100,
      pctPlanejado: pctAcumPlan,
      pctRealizado: pctAcumReal,
    });
  }

  const valorRealizadoGeral = round2(acumRealizadoCent / 100);
  const percentualRealizadoGeral =
    totalAlvoCentavos > 0
      ? Math.min(100, round2((acumRealizadoCent / totalAlvoCentavos) * 100))
      : 0;

  const tarefasDetalhadas = construirTarefasDetalhadas(blocos, executaveis);

  return {
    status: 'ok',
    totalSemBdi: round2(totalSemBdi),
    bdiPercentual,
    totalComBdi: totalAlvoCentavos / 100,
    dataInicioObra: msParaIsoDate(minStartMs),
    dataFimObra: msParaIsoDate(maxEndExclusiveMs),
    duracaoTotalDias: Math.max(1, Math.round((maxEndExclusiveMs - minStartMs) / MS_DIA)),
    totalMeses: numMeses,
    meses,
    capitulos,
    totaisMensais,
    totaisAcumulados,
    curvaSMensal,
    percentualRealizadoGeral,
    valorRealizadoGeral,
    tarefasDetalhadas,
    valorAjustadoProporcionalmente,
  };
}

function construirTarefasDetalhadas(
  blocos: Array<{
    id: string;
    numero: string;
    nome: string;
    grupoOriginal: CronogramaTarefa | null;
    filhas: CronogramaTarefa[];
  }>,
  executaveis: Array<{
    blocoIdx: number;
    tarefa: CronogramaTarefa;
    wbs: string;
    intervalo: { startMs: number; endExclusiveMs: number; dias: number } | null;
    valorComBdi: number;
    percentConcluido: number;
  }>,
): TarefaCronogramaDetalhada[] {
  const out: TarefaCronogramaDetalhada[] = [];
  for (let b = 0; b < blocos.length; b++) {
    const bloco = blocos[b];
    const execsCap = executaveis.filter(e => e.blocoIdx === b);
    const numBase = String(b + 1);

    if (bloco.filhas.length > 0 && bloco.grupoOriginal) {
      const somaValor = execsCap.reduce((s, e) => s + e.valorComBdi, 0);
      const pctCap = somaValor > 0
        ? round2(execsCap.reduce((s, e) => s + e.valorComBdi * e.percentConcluido, 0) / somaValor)
        : execsCap.length > 0
          ? round2(execsCap.reduce((s, e) => s + e.percentConcluido, 0) / execsCap.length)
          : 0;
      out.push({
        id: bloco.id,
        wbs: numBase,
        nivel: 1,
        nome: bloco.nome,
        dataInicio: bloco.grupoOriginal.dataInicio ? bloco.grupoOriginal.dataInicio.slice(0, 10) : null,
        dataFim: bloco.grupoOriginal.dataFim ? bloco.grupoOriginal.dataFim.slice(0, 10) : null,
        duracaoDias: bloco.grupoOriginal.duracaoDias != null ? Math.round(bloco.grupoOriginal.duracaoDias) : null,
        horasTotaisMO: bloco.grupoOriginal.horasTotaisMO != null ? Number(bloco.grupoOriginal.horasTotaisMO) : null,
        equipeTexto: '—',
        predecessoras: bloco.grupoOriginal.predecessoras ?? '',
        percentConcluido: pctCap,
        valorComBdi: round2(somaValor),
      });
    }

    for (const e of execsCap) {
      const t = e.tarefa;
      out.push({
        id: t.id,
        wbs: e.wbs,
        nivel: t.nivel,
        nome: t.nome,
        dataInicio: t.dataInicio ? t.dataInicio.slice(0, 10) : null,
        dataFim: t.dataFim ? t.dataFim.slice(0, 10) : null,
        duracaoDias: t.duracaoDias != null ? Math.round(t.duracaoDias) : (e.intervalo?.dias ?? null),
        horasTotaisMO: t.horasTotaisMO != null ? round2(Number(t.horasTotaisMO)) : null,
        equipeTexto: formatarEquipeTexto(t.equipe),
        predecessoras: t.predecessoras ?? '',
        percentConcluido: round2(e.percentConcluido),
        valorComBdi: round2(e.valorComBdi),
      });
    }
  }
  return out;
}
