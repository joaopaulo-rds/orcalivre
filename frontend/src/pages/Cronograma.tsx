// src/pages/Cronograma.tsx
// ============================================================
// Cronograma de obras com geração automática a partir do SINAPI.
// Hierarquia: nível 1 = capítulo (gerado), nível 2 = tarefa (editável).
// ============================================================

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orcamentosApi, cronogramaApi, sinapiApi, goinfraApi } from '../lib/api';
import { formatarReferenciasBases } from '../lib/baseOrigem';
import type { Orcamento, CronogramaTarefa } from '../lib/api';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import CronogramaPrintView from '../components/cronograma/CronogramaPrintView';
import {
  exportarPdfPagina,
  imprimirPagina,
  montarNomePdfOrcamento,
  PDF_SUFIXOS,
  type PdfFormato,
} from '../lib/pdfPrint';
import { exportarCronogramaExcel } from '../components/relatorios/relatorioExcel';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';

// ─── Tipos locais ───────────────────────────────────────────

interface TarefaLocal {
  _key: string;
  id?: string;
  nivel: number;
  parentId?: string | null;
  ordem: number;
  nome: string;
  dataInicio: string;   // YYYY-MM-DD ou ''
  dataFim: string;      // YYYY-MM-DD ou ''
  duracaoDias: string;
  percentConcluido: string;
  predecessoras: string;
  equipe: string | null;
  codigoSinapi?: string | null;
  horasTotaisMO?: number | null;
  jornadaHoras?: number | null;
  numeroDisplay: string;
}

interface EquipeMembro { funcao: string; quantidade: number }

let _keySeq = 0;
function nextKey() { return `tmp_${++_keySeq}`; }

function fromApi(t: CronogramaTarefa): TarefaLocal {
  return {
    _key:             t.id,
    id:               t.id,
    nivel:            t.nivel,
    parentId:         t.parentId,
    ordem:            t.ordem,
    nome:             t.nome,
    dataInicio:       t.dataInicio  ? t.dataInicio.slice(0, 10)  : '',
    dataFim:          t.dataFim     ? t.dataFim.slice(0, 10)     : '',
    duracaoDias:      t.duracaoDias != null ? String(Math.round(t.duracaoDias)) : '',
    percentConcluido: String(t.percentConcluido ?? 0),
    predecessoras:    t.predecessoras ?? '',
    equipe:           t.equipe ?? null,
    numeroDisplay:    '',
    codigoSinapi:     t.codigoSinapi,
    horasTotaisMO:    t.horasTotaisMO,
    jornadaHoras:     t.jornadaHoras,
  };
}

function parseEquipe(raw: string | null): EquipeMembro[] {
  if (!raw) return [];
  try { return JSON.parse(raw) as EquipeMembro[]; }
  catch { return []; }
}

// ─── Helpers de Gantt ──────────────────────────────────────

interface GanttRow {
  _key: string;
  nome: string;
  nivel: number;
  parentId?: string | null;
  inicioDate: Date;
  fimDate: Date;
  percentConcluido: number;
}

function buildGanttRows(tarefas: TarefaLocal[]): GanttRow[] {
  return tarefas
    .filter(t => t.dataInicio && t.dataFim)
    .map(t => ({
      _key:             t._key,
      nome:             t.nome,
      nivel:            t.nivel,
      parentId:         t.parentId,
      inicioDate:       new Date(t.dataInicio + 'T00:00:00'),
      fimDate:          new Date(t.dataFim    + 'T00:00:00'),
      percentConcluido: Math.min(100, Math.max(0, Number(t.percentConcluido) || 0)),
    }));
}

function calcBar(row: GanttRow, minMs: number, totalMs: number) {
  const MS_DIA = 86_400_000;
  const start  = row.inicioDate.getTime() - minMs;
  const dur    = Math.max(MS_DIA, row.fimDate.getTime() - row.inicioDate.getTime() + MS_DIA);
  const left   = (start / totalMs) * 100;
  const width  = (dur   / totalMs) * 100;
  return {
    left:  `${left.toFixed(2)}%`,
    width: `${Math.min(width, 100 - left).toFixed(2)}%`,
  };
}

// ─── Numeração e predecessoras ──────────────────────────────

// Calcula número hierárquico de cada tarefa (ex: "1", "1.1", "2.3")
function calcularNumeros(lista: TarefaLocal[]): TarefaLocal[] {
  let capIdx = 0;
  const contFilhas: Record<string, number> = {};
  const numerosPorKey: Record<string, string> = {};

  return lista.map(t => {
    if (t.nivel === 1) {
      capIdx++;
      contFilhas[t._key] = 0;
      numerosPorKey[t._key] = String(capIdx);
      return { ...t, numeroDisplay: String(capIdx) };
    } else {
      const paiKey = t.parentId ?? '';
      contFilhas[paiKey] = (contFilhas[paiKey] ?? 0) + 1;
      const paiNum = numerosPorKey[paiKey] ?? '';
      const num = `${paiNum}.${contFilhas[paiKey]}`;
      numerosPorKey[t._key] = num;
      return { ...t, numeroDisplay: num };
    }
  });
}

// Recalcula datas com base nas predecessoras definidas
function resolverDatas(lista: TarefaLocal[]): TarefaLocal[] {
  const porNumero: Record<string, TarefaLocal> = {};
  lista.forEach(t => { if (t.numeroDisplay) porNumero[t.numeroDisplay] = t; });

  const RE = /^(\d+(?:\.\d+)?)(TI|II|TT|IT)?(([+-])(\d+)d)?$/i;

  function addDias(data: string, dias: number): string {
    if (!data) return '';
    const d = new Date(data + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  }

  return lista.map(t => {
    if (t.nivel !== 2 || !t.predecessoras?.trim()) return t;
    const partes = t.predecessoras.split(',').map(p => p.trim()).filter(Boolean);
    let melhorInicio = '';

    for (const parte of partes) {
      const m = parte.match(RE);
      if (!m) continue;
      const ref = porNumero[m[1]];
      if (!ref) continue;
      const tipo = (m[2] ?? 'TI').toUpperCase();
      const lag  = parseInt(m[5] ?? '0') * (m[4] === '-' ? -1 : 1);
      let novoInicio = '';

      if (tipo === 'TI') novoInicio = addDias(ref.dataFim, lag);
      else if (tipo === 'II') novoInicio = addDias(ref.dataInicio, lag);
      else if (tipo === 'TT') {
        const fim = addDias(ref.dataFim, lag);
        const dur = parseInt(t.duracaoDias) || 0;
        const d = new Date(fim + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - dur);
        novoInicio = d.toISOString().slice(0, 10);
      }
      else if (tipo === 'IT') {
        const fim = addDias(ref.dataInicio, lag);
        const dur = parseInt(t.duracaoDias) || 0;
        const d = new Date(fim + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - dur);
        novoInicio = d.toISOString().slice(0, 10);
      }

      if (novoInicio && (!melhorInicio || novoInicio > melhorInicio)) {
        melhorInicio = novoInicio;
      }
    }

    if (!melhorInicio || melhorInicio === t.dataInicio) return t;
    const dur = parseInt(t.duracaoDias) || 0;
    const d = new Date(melhorInicio + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + dur);
    return { ...t, dataInicio: melhorInicio, dataFim: d.toISOString().slice(0, 10) };
  });
}

// ─── Componente principal ───────────────────────────────────

export default function CronogramaPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { empresa: empresaPerfil } = useEmpresaPerfil();

  const [orcamentoId,   setOrcamentoId]   = useState(() => searchParams.get('orcamentoId') ?? '');
  const [tarefas,       setTarefas]       = useState<TarefaLocal[]>([]);
  const [salvando,      setSalvando]      = useState(false);
  const [erroSalvar,    setErroSalvar]    = useState<string | null>(null);
  const [sucessoSalvar, setSucessoSalvar] = useState(false);
  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [toastExport, setToastExport] = useState<{ msg: string; tipo: 'ok' | 'erro' } | null>(null);

  // Modal de impressão / PDF do próprio Cronograma
  const [modalPrintAberto,   setModalPrintAberto]   = useState(false);
  const [printFormato,       setPrintFormato]       = useState<PdfFormato>('A4');
  const [printExpandirTodos, setPrintExpandirTodos] = useState(true);
  const [printIncluirCurvaS, setPrintIncluirCurvaS] = useState(false);
  const [exportandoPdf,      setExportandoPdf]      = useState(false);

  // Modal de geração automática
  const [modalGerar,    setModalGerar]    = useState(false);
  const [genDataInicio, setGenDataInicio] = useState(() => new Date().toISOString().slice(0, 10));
  const [genJornada,    setGenJornada]    = useState('8');
  const [gerando,       setGerando]       = useState(false);
  const [erroGerar,     setErroGerar]     = useState<string | null>(null);

  const [modalEquipe,      setModalEquipe]      = useState<TarefaLocal | null>(null);
  const [colapsadosTabela, setColapsadosTabela] = useState<Set<string>>(new Set());
  const [colapsadosGantt,  setColapsadosGantt]  = useState<Set<string>>(new Set());

  // Modal de predecessoras
  const [modalPred,        setModalPred]        = useState<TarefaLocal | null>(null);
  const [predBusca,        setPredBusca]        = useState('');
  const [predSelecionadas, setPredSelecionadas] = useState<Record<string, { tipo: string; lag: number }>>({});

  // Modal de reagendamento
  const [modalReagendar, setModalReagendar] = useState(false);
  const [novaDataInicio, setNovaDataInicio] = useState('');

  const inputNomeRef = useRef<HTMLInputElement | null>(null);

  // ── Orçamentos ────────────────────────────────────────────
  const { data: orcamentosData } = useQuery({
    queryKey: ['orcamentos-cronograma'],
    queryFn:  () => orcamentosApi.listar(),
    staleTime: 60_000,
  });
  const orcamentos: Orcamento[] = orcamentosData?.data ?? [];

  // ── Tarefas do orçamento selecionado ─────────────────────
  const { data: cronogramaData, isLoading: loadingTarefas } = useQuery({
    queryKey: ['cronograma', orcamentoId],
    queryFn:  () => cronogramaApi.listar(orcamentoId),
    enabled:  !!orcamentoId,
    staleTime: 10_000,
    refetchOnWindowFocus: false,
  });

  // ── Curva S ───────────────────────────────────────────────
  const { data: curvaSData } = useQuery({
    queryKey: ['curva-s', orcamentoId],
    queryFn:  () => cronogramaApi.curvaSData(orcamentoId!),
    enabled:  !!orcamentoId && tarefas.length > 0,
    staleTime: 30_000,
  });

  // ── Detalhe do orçamento e versão SINAPI (para PDF/Excel) ─
  const { data: orcamentoDetalhe, refetch: refetchOrcDetalhe } = useQuery({
    queryKey: ['orcamento-detalhe-crono', orcamentoId],
    queryFn:  () => orcamentosApi.buscarPorId(orcamentoId),
    enabled:  !!orcamentoId,
    staleTime: 30_000,
  });

  const { data: versaoSinapi } = useQuery({
    queryKey: ['sinapi-versao-ativa-crono'],
    queryFn:  () => sinapiApi.versaoAtiva().catch(() => null),
    staleTime: 5 * 60_000,
  });

  const { data: versaoGoinfra } = useQuery({
    queryKey: ['goinfra-versao-ativa-crono'],
    queryFn:  () => goinfraApi.versaoAtiva().catch(() => null),
    staleTime: 5 * 60_000,
  });

  function reordenar(lista: CronogramaTarefa[]): CronogramaTarefa[] {
    const grupos = lista.filter(t => t.nivel === 1).sort((a, b) => a.ordem - b.ordem);
    const resultado: CronogramaTarefa[] = [];
    for (const grupo of grupos) {
      resultado.push(grupo);
      const filhas = lista
        .filter(t => t.nivel === 2 && t.parentId === grupo.id)
        .sort((a, b) => a.ordem - b.ordem);
      resultado.push(...filhas);
    }
    const idsNoResultado = new Set(resultado.map(t => t.id));
    lista.filter(t => !idsNoResultado.has(t.id)).forEach(t => resultado.push(t));
    return resultado;
  }

  useEffect(() => {
    if (!cronogramaData) { setTarefas([]); return; }
    setTarefas(calcularNumeros(reordenar(cronogramaData).map(fromApi)).map(t => ({
      ...t,
      predecessoras: t.predecessoras?.match(/^\d+[A-Z]*$/) ? '' : (t.predecessoras ?? ''),
    })));
  }, [cronogramaData]);

  useEffect(() => {
    setErroSalvar(null);
    setSucessoSalvar(false);
    setModalPrintAberto(false);
  }, [orcamentoId]);

  function mostrarToastExport(msg: string, tipo: 'ok' | 'erro') {
    setToastExport({ msg, tipo });
    setTimeout(() => setToastExport(null), 4000);
  }

  function tarefasLocaisParaApi(lista: TarefaLocal[], idOrc: string): CronogramaTarefa[] {
    return lista.map(t => ({
      id:               t.id ?? t._key,
      orcamentoId:      idOrc,
      nome:             t.nome,
      nivel:            t.nivel,
      parentId:         t.parentId ?? null,
      ordem:            t.ordem,
      codigoSinapi:     t.codigoSinapi ?? null,
      unidade:          null,
      quantidade:       null,
      horasTotaisMO:    t.horasTotaisMO ?? null,
      jornadaHoras:     t.jornadaHoras ?? null,
      duracaoDias:      t.duracaoDias ? Number(t.duracaoDias) : null,
      dataInicio:       t.dataInicio || null,
      dataFim:          t.dataFim || null,
      percentConcluido: Number(t.percentConcluido) || 0,
      predecessoras:    t.predecessoras || null,
      equipe:           t.equipe ?? null,
    }));
  }

  function abrirModalImpressao() {
    if (!orcamentoId || tarefas.length === 0) return;
    setModalPrintAberto(true);
  }

  function expandirTudo() {
    setColapsadosTabela(new Set());
    setColapsadosGantt(new Set());
  }

  function recolherTudo() {
    const idsGrupos = new Set(tarefas.filter(t => t.nivel === 1).map(t => t._key));
    setColapsadosTabela(idsGrupos);
    setColapsadosGantt(idsGrupos);
  }

  async function handleSalvarPdfCronograma() {
    if (!orcamentoId || tarefas.length === 0 || exportandoPdf) return;
    setExportandoPdf(true);
    try {
      const detalhe = orcamentoDetalhe ?? (await refetchOrcDetalhe().catch(() => ({ data: undefined }))).data ?? null;
      const nomeArquivo = montarNomePdfOrcamento(
        detalhe ?? orcamentoSel ?? { nome: 'Cronograma' },
        PDF_SUFIXOS.cronograma,
      );
      setModalPrintAberto(false);
      const res = await exportarPdfPagina({
        nomeArquivo,
        formato: printFormato,
        orientacao: 'portrait',
      });
      if (res.ok && res.filePath) {
        mostrarToastExport(`PDF salvo em ${printFormato} retrato!`, 'ok');
      } else if (!res.ok && !res.canceled && res.error) {
        mostrarToastExport(res.error, 'erro');
      }
    } finally {
      setExportandoPdf(false);
    }
  }

  async function handleImprimirCronograma() {
    if (!orcamentoId || tarefas.length === 0) return;
    const detalhe = orcamentoDetalhe ?? orcamentoSel ?? null;
    const nomeArquivo = montarNomePdfOrcamento(
      detalhe ?? { nome: 'Cronograma' },
      PDF_SUFIXOS.cronograma,
    );
    setModalPrintAberto(false);
    await imprimirPagina({
      nomeArquivo,
      formato: printFormato,
      orientacao: 'portrait',
    });
  }

  async function handleExportarCronogramaExcel() {
    if (!orcamentoId || tarefas.length === 0 || exportandoExcel) return;
    setExportandoExcel(true);
    try {
      const detalhe = orcamentoDetalhe ?? (await refetchOrcDetalhe()).data;
      if (!detalhe) {
        mostrarToastExport('Não foi possível carregar os dados do orçamento.', 'erro');
        return;
      }
      const refs = formatarReferenciasBases({
        orc: detalhe,
        versaoSinapi: versaoSinapi ? { mes: versaoSinapi.mesReferencia, ano: versaoSinapi.anoReferencia } : null,
        versaoGoinfra: versaoGoinfra
          ? {
              mes: versaoGoinfra.mesReferencia,
              ano: versaoGoinfra.anoReferencia,
              tabelaSemDeson: versaoGoinfra.tabelaSemDeson,
              tabelaComDeson: versaoGoinfra.tabelaComDeson,
            }
          : null,
      });
      exportarCronogramaExcel(detalhe, tarefasLocaisParaApi(tarefas, orcamentoId), refs.texto, empresaPerfil);
      mostrarToastExport('Excel "Cronograma Físico-Financeiro" gerado com sucesso!', 'ok');
    } catch {
      mostrarToastExport('Erro ao gerar o Excel do cronograma.', 'erro');
    } finally {
      setExportandoExcel(false);
    }
  }

  // Inicializa collapse com todos os capítulos fechados
  useEffect(() => {
    const idsGrupos = new Set(tarefas.filter(t => t.nivel === 1).map(t => t._key));
    setColapsadosTabela(idsGrupos);
    setColapsadosGantt(idsGrupos);
  }, [tarefas.length]);

  const toggleTabela = (key: string) => setColapsadosTabela(prev => {
    const novo = new Set(prev);
    novo.has(key) ? novo.delete(key) : novo.add(key);
    return novo;
  });

  const toggleGantt = (key: string) => setColapsadosGantt(prev => {
    const novo = new Set(prev);
    novo.has(key) ? novo.delete(key) : novo.add(key);
    return novo;
  });

  // ── Edição inline ─────────────────────────────────────────
  function updateTarefa(key: string, field: keyof TarefaLocal, value: string) {
    setTarefas(prev => prev.map(t => t._key === key ? { ...t, [field]: value } : t));
  }

  function addTarefa() {
    const capitulos = tarefas.filter(t => t.nivel === 1);
    const ultimoCap = capitulos[capitulos.length - 1];
    const newTarefa: TarefaLocal = {
      _key:             nextKey(),
      nivel:            2,
      parentId:         ultimoCap?.id ?? null,
      ordem:            tarefas.length,
      nome:             '',
      dataInicio:       '',
      dataFim:          '',
      duracaoDias:      '',
      percentConcluido: '0',
      predecessoras:    '',
      equipe:           null,
      numeroDisplay:    '',
    };
    if (ultimoCap?._key) {
      setColapsadosTabela(prev => {
        const next = new Set(prev);
        next.delete(ultimoCap._key);
        return next;
      });
    }
    setTarefas(prev => calcularNumeros([...prev, newTarefa]));
    setTimeout(() => inputNomeRef.current?.focus(), 50);
  }

  async function deleteTarefa(t: TarefaLocal) {
    if (t.id) {
      try { await cronogramaApi.excluir(t.id); } catch { /* silencioso */ }
    }
    setTarefas(prev => prev.filter(x => x._key !== t._key));
  }

  // ── Salvar alterações manuais ─────────────────────────────
  async function salvar(tarefasParaSalvar?: TarefaLocal[]) {
    if (!orcamentoId) return;
    const lista = tarefasParaSalvar ?? tarefas;
    const semNome = lista.some(t => !t.nome.trim());
    if (semNome) { setErroSalvar('Preencha a descrição de todas as tarefas.'); return; }

    setSalvando(true);
    setErroSalvar(null);
    setSucessoSalvar(false);

    try {
      const payloads = lista.map(t => ({
        ...(t.id ? { id: t.id } : {}),
        nome:             t.nome,
        nivel:            t.nivel,
        parentId:         t.parentId ?? null,
        ordem:            t.ordem,
        dataInicio:       t.dataInicio || null,
        dataFim:          t.dataFim || null,
        duracaoDias:      t.duracaoDias ? Number(t.duracaoDias) : null,
        percentConcluido: t.percentConcluido ? Number(t.percentConcluido) : 0,
        predecessoras:    t.predecessoras ?? null,
        equipe:           t.equipe ?? null,
        codigoSinapi:     t.codigoSinapi ?? null,
        horasTotaisMO:    t.horasTotaisMO ?? null,
        jornadaHoras:     t.jornadaHoras ?? null,
      }));

      const salvas = await cronogramaApi.salvarLote(orcamentoId, payloads);
      setTarefas(calcularNumeros(salvas.map(fromApi)));
      setSucessoSalvar(true);
      setTimeout(() => setSucessoSalvar(false), 3000);
    } catch (err) {
      setErroSalvar(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  // ── Reagendar obra (desloca todas as datas) ───────────────
  const reagendarObra = async () => {
    if (!novaDataInicio) return;

    const filhas = tarefas.filter(t => t.nivel === 2 && t.dataInicio);
    if (filhas.length === 0) return;

    const dataAtual = filhas.reduce((min, t) =>
      t.dataInicio < min ? t.dataInicio : min, filhas[0].dataInicio
    );

    const msAtual = new Date(dataAtual + 'T00:00:00Z').getTime();
    const msNova  = new Date(novaDataInicio + 'T00:00:00Z').getTime();
    const diffDias = Math.round((msNova - msAtual) / 86400000);

    if (diffDias === 0) {
      setModalReagendar(false);
      return;
    }

    // Calcula as tarefas com novas datas
    const tarefasAtualizadas = tarefas.map(t => {
      const novoInicio = t.dataInicio ? (() => {
        const d = new Date(t.dataInicio + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + diffDias);
        return d.toISOString().slice(0, 10);
      })() : t.dataInicio;

      const novoFim = t.dataFim ? (() => {
        const d = new Date(t.dataFim + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + diffDias);
        return d.toISOString().slice(0, 10);
      })() : t.dataFim;

      return { ...t, dataInicio: novoInicio, dataFim: novoFim };
    });

    // Atualiza o state E salva com as tarefas já calculadas
    setTarefas(tarefasAtualizadas);
    setModalReagendar(false);

    // Passa as tarefas atualizadas diretamente para salvar (não depende do state)
    await salvar(tarefasAtualizadas);
  };

  // ── Ajustar equipe de uma tarefa (somente no rascunho do modal) ──
  function atualizarEquipeMembro(tarefaKey: string, index: number, delta: number) {
    const ajustar = (equipe: EquipeMembro[]) =>
      equipe.map((m, i) => i === index ? { ...m, quantidade: Math.max(1, m.quantidade + delta) } : m);

    setModalEquipe(prev => {
      if (!prev || prev._key !== tarefaKey) return prev;
      return { ...prev, equipe: JSON.stringify(ajustar(parseEquipe(prev.equipe))) };
    });
  }

  // ── Predecessoras ─────────────────────────────────────────
  const abrirModalPred = (tarefa: TarefaLocal) => {
    const RE = /^(\d+(?:\.\d+)?)(TI|II|TT|IT)?(([+-])(\d+)d)?$/i;
    const selecionadas: Record<string, { tipo: string; lag: number }> = {};
    if (tarefa.predecessoras) {
      tarefa.predecessoras.split(',').forEach(p => {
        const m = p.trim().match(RE);
        if (m) {
          selecionadas[m[1]] = {
            tipo: (m[2] ?? 'TI').toUpperCase(),
            lag:  parseInt(m[5] ?? '0') * (m[4] === '-' ? -1 : 1),
          };
        }
      });
    }
    setPredSelecionadas(selecionadas);
    setPredBusca('');
    setModalPred(tarefa);
  };

  const aplicarPredecessoras = () => {
    if (!modalPred) return;
    const predStr = Object.entries(predSelecionadas)
      .map(([num, { tipo, lag }]) => {
        const lagStr = lag !== 0 ? `${lag > 0 ? '+' : ''}${lag}d` : '';
        return `${num}${tipo}${lagStr}`;
      })
      .join(', ');
    setTarefas(prev => {
      const novas = prev.map(t =>
        t._key === modalPred._key ? { ...t, predecessoras: predStr } : t,
      );
      return resolverDatas(calcularNumeros(novas));
    });
    setModalPred(null);
  };

  // ── Gerar cronograma automático ───────────────────────────
  async function gerarCronograma() {
    const jornada = Number(genJornada);
    if (!genDataInicio) { setErroGerar('Informe a data de início.'); return; }
    if (!jornada || jornada <= 0) { setErroGerar('Jornada deve ser maior que zero.'); return; }

    setGerando(true);
    setErroGerar(null);
    try {
      await cronogramaApi.gerar(orcamentoId, { dataInicio: genDataInicio, jornadaHoras: jornada });
      await queryClient.invalidateQueries({ queryKey: ['cronograma', orcamentoId] });
      setModalGerar(false);
    } catch (err) {
      setErroGerar(err instanceof Error ? err.message : 'Erro ao gerar cronograma.');
    } finally {
      setGerando(false);
    }
  }

  // ── Gantt ─────────────────────────────────────────────────
  const ganttRows = buildGanttRows(tarefas);
  const MS_DIA    = 86_400_000;
  const minMs     = ganttRows.length > 0 ? Math.min(...ganttRows.map(r => r.inicioDate.getTime())) : 0;
  const maxMs     = ganttRows.length > 0 ? Math.max(...ganttRows.map(r => r.fimDate.getTime()))    : 0;
  const totalMs   = Math.max(1, maxMs - minMs + MS_DIA);
  const showGantt = ganttRows.length > 0;

  const orcamentoSel = orcamentos.find(o => o.id === orcamentoId);

  const versaoSinapiFmt = versaoSinapi
    ? { mes: versaoSinapi.mesReferencia ?? 0, ano: versaoSinapi.anoReferencia ?? 0 }
    : null;
  const versaoGoinfraFmt = versaoGoinfra
    ? {
        mes: versaoGoinfra.mesReferencia,
        ano: versaoGoinfra.anoReferencia,
        tabelaSemDeson: versaoGoinfra.tabelaSemDeson,
        tabelaComDeson: versaoGoinfra.tabelaComDeson,
      }
    : null;

  const toastEl = toastExport ? (
    <div style={{
      position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, padding: '10px 20px', borderRadius: 8,
      background: toastExport.tipo === 'ok' ? '#16a34a' : '#dc2626',
      color: 'white', fontSize: 13, fontWeight: 600,
      fontFamily: "'DM Sans', sans-serif",
      boxShadow: '0 4px 16px rgba(0,0,0,.2)',
      pointerEvents: 'none',
    }}>
      {toastExport.tipo === 'ok' ? '✓ ' : '✕ '}{toastExport.msg}
    </div>
  ) : null;

  // ── Render ────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <div className="crono-screen-only" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      <style>{PAGE_CSS}</style>
      {toastEl}

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span><span>›</span>
          </div>
          <div className="topbar-title">
            Cronograma{orcamentoSel ? ` — ${orcamentoSel.nome}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {erroSalvar && (
            <span style={{ fontSize: 12, color: 'var(--red-text)', maxWidth: 280 }}>{erroSalvar}</span>
          )}
          {sucessoSalvar && (
            <span style={{ fontSize: 12, color: 'var(--green-text)' }}>✓ Salvo com sucesso</span>
          )}
          <button
            className="btn btn-outline btn-sm"
            onClick={abrirModalImpressao}
            disabled={!orcamentoId || tarefas.length === 0}
            title="Imprimir ou salvar PDF do próprio Cronograma (A4 / A3 / A2 / A1 retrato)"
          >
            📄 PDF / Imprimir
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={handleExportarCronogramaExcel}
            disabled={!orcamentoId || tarefas.length === 0 || exportandoExcel}
            title="Exportar Cronograma Físico-Financeiro e Tarefas Detalhadas (.xlsx)"
          >
            {exportandoExcel ? '⏳ Gerando...' : '📊 Excel (.xlsx)'}
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => salvar()}
            disabled={!orcamentoId || salvando || tarefas.length === 0}
          >
            {salvando ? '⏳ Salvando...' : '✓ Salvar'}
          </button>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div className="crono-toolbar">
        <select value={orcamentoId} onChange={e => setOrcamentoId(e.target.value)} style={selectStyle}>
          <option value="">Selecione um orçamento...</option>
          {orcamentos.map(o => (
            <option key={o.id} value={o.id}>
              {o.numeroOrcamento ? `${o.numeroOrcamento} — ` : ''}{o.nome}
            </option>
          ))}
        </select>

        {orcamentoId && (
          <>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => { setErroGerar(null); setModalGerar(true); }}
              title="Gera o cronograma automaticamente a partir das composições SINAPI do orçamento"
            >
              ⚡ Gerar Cronograma
            </button>
            <button className="btn btn-outline btn-sm" onClick={addTarefa}>
              + Tarefa Manual
            </button>
            {tarefas.length > 0 && (
              <div style={{ display: 'inline-flex', gap: 6, marginLeft: 'auto' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={expandirTudo}
                  style={{ border: '1px solid var(--border-color)' }}
                  title="Expandir todos os capítulos na tabela e no Gantt"
                >
                  ⊞ Expandir tudo
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={recolherTudo}
                  style={{ border: '1px solid var(--border-color)' }}
                  title="Recolher todos os capítulos na tabela e no Gantt"
                >
                  ⊟ Recolher tudo
                </button>
              </div>
            )}
          </>
        )}

        {!orcamentoId && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Selecione um orçamento para gerenciar o cronograma
          </span>
        )}
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 32px' }}>

        {/* Empty — sem orçamento */}
        {!orcamentoId && (
          <div className="empty-state">
            <div style={{ fontSize: 48 }}>◉</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>Cronograma de Obra</div>
            <div style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 400 }}>
              Selecione um orçamento acima para visualizar ou gerar o cronograma de tarefas.
            </div>
          </div>
        )}

        {/* Skeleton */}
        {orcamentoId && loadingTarefas && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ width: 32 }} />
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 110 }} />
                <div className="skel" style={{ width: 110 }} />
                <div className="skel" style={{ width: 72 }} />
                <div className="skel" style={{ width: 110 }} />
                <div className="skel" style={{ width: 32 }} />
              </div>
            ))}
          </div>
        )}

        {/* Dados carregados */}
        {orcamentoId && !loadingTarefas && (
          <>
            {tarefas.length === 0 ? (
              <div className="empty-state">
                <div style={{ fontSize: 36 }}>📅</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>
                  Nenhuma tarefa cadastrada
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 380 }}>
                  Clique em <strong>⚡ Gerar Cronograma</strong> para criar automaticamente o cronograma
                  a partir das composições SINAPI do orçamento, ou use <strong>+ Tarefa Manual</strong>.
                </div>
                <button
                  className="btn btn-primary"
                  style={{ marginTop: 8 }}
                  onClick={() => { setErroGerar(null); setModalGerar(true); }}
                >
                  ⚡ Gerar Cronograma Automático
                </button>
              </div>
            ) : (
              <>
                {/* ── Cards de resumo ── */}
                {(() => {
                  const filhas  = tarefas.filter(t => t.nivel === 2);
                  const datas   = filhas.flatMap(t => [t.dataInicio, t.dataFim]).filter(Boolean) as string[];
                  const dataMin = datas.length ? datas.reduce((a, b) => a < b ? a : b) : null;
                  const dataMax = datas.length ? datas.reduce((a, b) => a > b ? a : b) : null;
                  const diasTotais = dataMin && dataMax
                    ? Math.ceil((new Date(dataMax).getTime() - new Date(dataMin).getTime()) / 86400000)
                    : null;
                  const pctMedio = filhas.length
                    ? Math.round(filhas.reduce((acc, t) => acc + (Number(t.percentConcluido) || 0), 0) / filhas.length)
                    : 0;
                  const picoEquipe = filhas.reduce((max, t) => {
                    const eq    = parseEquipe(t.equipe);
                    const total = eq.reduce((s, m) => s + m.quantidade, 0);
                    return Math.max(max, total);
                  }, 0);

                  const cards = [
                    { icon: '📅', label: 'Início da Obra',    valor: dataMin    ? fmtDate(dataMin)        : '—' },
                    { icon: '🏁', label: 'Término Previsto',  valor: dataMax    ? fmtDate(dataMax)        : '—' },
                    { icon: '⏱️', label: 'Duração Total',     valor: diasTotais ? `${diasTotais} dias`    : '—' },
                    { icon: '📋', label: 'Total de Tarefas',  valor: `${filhas.length}`                        },
                    { icon: '👷', label: 'Pico de Equipe',    valor: picoEquipe ? `${picoEquipe} pessoas` : '—' },
                    { icon: '✅', label: 'Progresso Geral',   valor: `${pctMedio}%`                            },
                  ];

                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12, margin: '16px 0 20px' }}>
                      {cards.map((c, idx) => (
                        <div key={c.label} style={{
                          background: 'linear-gradient(135deg, #013a47 0%, #025a6e 100%)',
                          borderRadius: 10, padding: '14px 16px',
                          border: '1px solid #013a47', boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                          position: 'relative'
                        }}>
                          <div style={{ fontSize: 20, marginBottom: 4 }}>{c.icon}</div>
                          <div style={{ color: '#36adc6', fontSize: 11, fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            {c.label}
                          </div>
                          <div style={{ color: '#fff', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                            {c.valor}
                            {idx === 0 && tarefas.length > 0 && (
                              <button
                                onClick={() => {
                                  const filhas = tarefas.filter(t => t.nivel === 2 && t.dataInicio);
                                  const dataAtual = filhas.length ? filhas.reduce((min, t) => t.dataInicio < min ? t.dataInicio : min, filhas[0].dataInicio) : '';
                                  setNovaDataInicio(dataAtual);
                                  setModalReagendar(true);
                                }}
                                title="Reagendar data de início da obra"
                                style={{
                                  background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 6,
                                  color: '#fff', cursor: 'pointer', fontSize: 13, padding: '2px 7px',
                                  lineHeight: 1.4
                                }}>✏️</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* ── Tabela ── */}
                <div style={{ overflowX: 'auto' }}>
                  <table className="crono-table">
                    <thead>
                      <tr>
                        <th style={{ width: 60, textAlign: 'center' }}>Nº</th>
                        <th>Descrição</th>
                        <th style={{ width: 120 }}>Início</th>
                        <th style={{ width: 120 }}>Fim</th>
                        <th style={{ width: 90, textAlign: 'center' }}>Dias</th>
                        <th style={{ width: 100, whiteSpace: 'nowrap' }}>PRED.</th>
                        <th style={{ width: 180 }}>% Concluído</th>
                        <th style={{ width: 200 }}>Equipe</th>
                        <th style={{ width: 40 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {tarefas.map((t, i) => {
                        const isGrupo = t.nivel === 1;

                        // Ocultar filhas quando o capítulo está colapsado
                        if (!isGrupo) {
                          const paiKey = tarefas.find(x => x.id === t.parentId)?._key ?? '';
                          if (colapsadosTabela.has(paiKey)) return null;
                        }

                        const pct = Math.min(100, Math.max(0, Number(t.percentConcluido) || 0));

                        return (
                          <tr key={t._key} className={isGrupo ? 'crono-row-grupo' : 'crono-row-tarefa'}>

                            {/* Nº */}
                            <td style={{ textAlign: 'center', fontSize: 12, userSelect: 'none' }}>
                              {isGrupo
                                ? <span style={{ fontWeight: 700, color: '#36adc6' }}>{t.numeroDisplay}</span>
                                : <span style={{ color: '#94a3b8', fontSize: 12 }}>{t.numeroDisplay}</span>
                              }
                            </td>

                            {/* Descrição */}
                            {isGrupo ? (
                              <td style={{ padding: '10px 12px', fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}
                                  onClick={() => toggleTabela(t._key)}>
                                <span style={{ marginRight: 8, color: '#36adc6', fontSize: 12 }}>
                                  {colapsadosTabela.has(t._key) ? '▶' : '▼'}
                                </span>
                                {t.nome}
                                {t.codigoSinapi == null && t.duracaoDias && (
                                  <span style={{ fontSize: 11, color: '#6d6a9a', marginLeft: 6 }}>
                                    ({t.duracaoDias}d)
                                  </span>
                                )}
                              </td>
                            ) : (
                              <td style={{ paddingLeft: 28 }}>
                                <input
                                  ref={i === tarefas.length - 1 && !t.id ? inputNomeRef : null}
                                  type="text"
                                  placeholder="Descrição da tarefa..."
                                  value={t.nome}
                                  onChange={e => updateTarefa(t._key, 'nome', e.target.value)}
                                  style={cellInput}
                                />
                              </td>
                            )}

                            {/* Início */}
                            <td>
                              {isGrupo ? (
                                <span className="date-badge">{fmtDate(t.dataInicio)}</span>
                              ) : (
                                <input type="date" value={t.dataInicio}
                                  onChange={e => updateTarefa(t._key, 'dataInicio', e.target.value)}
                                  style={cellInput} />
                              )}
                            </td>

                            {/* Fim */}
                            <td>
                              {isGrupo ? (
                                <span className="date-badge">{fmtDate(t.dataFim)}</span>
                              ) : (
                                <input type="date" value={t.dataFim}
                                  onChange={e => updateTarefa(t._key, 'dataFim', e.target.value)}
                                  style={cellInput} />
                              )}
                            </td>

                            {/* Dias */}
                            <td style={{ textAlign: 'center' }}>
                              {isGrupo ? (
                                <span style={{ fontSize: 12, color: '#36adc6', fontWeight: 600 }}>
                                  {t.duracaoDias || '—'}
                                </span>
                              ) : (
                                <input type="number" min="0" placeholder="—"
                                  value={t.duracaoDias}
                                  onChange={e => updateTarefa(t._key, 'duracaoDias', e.target.value)}
                                  style={{ ...cellInput, width: 60, textAlign: 'center' }} />
                              )}
                            </td>

                            {/* Predecessoras */}
                            {isGrupo ? (
                              <td />
                            ) : (
                              <td style={{ padding: '4px 8px', textAlign: 'center' }}>
                                <button
                                  onClick={() => abrirModalPred(t)}
                                  style={{
                                    background:  t.predecessoras ? '#013a47' : '#013a47',
                                    color:       t.predecessoras ? '#e2e8f0' : '#6b7280',
                                    border:      `1px solid ${t.predecessoras ? '#0588A6' : '#374151'}`,
                                    borderRadius: 5, padding: '2px 8px',
                                    cursor: 'pointer', fontSize: 11, whiteSpace: 'nowrap',
                                  }}>
                                  {t.predecessoras
                                    ? `🔗 ${t.predecessoras.split(',').length}`
                                    : '🔗'}
                                </button>
                              </td>
                            )}

                            {/* % Concluído */}
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                {!isGrupo && (
                                  <input type="number" min="0" max="100" placeholder="0"
                                    value={t.percentConcluido}
                                    onChange={e => updateTarefa(t._key, 'percentConcluido', e.target.value)}
                                    style={{ ...cellInput, width: 52, textAlign: 'center' }} />
                                )}
                                <div style={{ flex: 1, height: 6, background: isGrupo ? 'rgba(255,255,255,0.12)' : 'var(--border-color)', borderRadius: 3, overflow: 'hidden', minWidth: 40 }}>
                                  <div style={{
                                    height: '100%', width: `${pct}%`,
                                    background: pct >= 100 ? 'var(--green-600)' : 'var(--brand-500)',
                                    borderRadius: 3, transition: 'width .2s',
                                  }} />
                                </div>
                                <span style={{ fontSize: 11, color: isGrupo ? '#36adc6' : 'var(--text-muted)', minWidth: 28, textAlign: 'right' }}>
                                  {pct}%
                                </span>
                              </div>
                            </td>

                            {/* Equipe */}
                            <td>
                              {!isGrupo ? (
                                (() => {
                                  const eq           = parseEquipe(t.equipe);
                                  const totalAtual   = eq.reduce((s, m) => s + m.quantidade, 0);
                                  const totalOriginal = eq.length;
                                  const extra        = totalAtual - totalOriginal;
                                  const label        = extra > 0 ? `${totalOriginal}+${extra}` : `${totalAtual}`;
                                  const temExtra     = extra > 0;
                                  return (
                                    <button onClick={() => setModalEquipe(t)} style={{
                                      background: temExtra ? 'linear-gradient(135deg, #0588A6, #059669)' : '#0588A6',
                                      color: '#fff', border: 'none', borderRadius: 6,
                                      padding: '3px 10px', cursor: 'pointer', fontSize: 12,
                                      whiteSpace: 'nowrap', fontWeight: temExtra ? 700 : 400,
                                    }}>
                                      👥 {label}
                                    </button>
                                  );
                                })()
                              ) : (
                                <span style={{ fontSize: 11, color: '#4c4a6e' }}>—</span>
                              )}
                            </td>

                            {/* Ações */}
                            <td style={{ textAlign: 'right' }}>
                              <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => deleteTarefa(t)}
                                title="Remover tarefa"
                                style={{ color: isGrupo ? '#f87171' : 'var(--red-text)', padding: '4px 8px' }}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* ── Curva S ── */}
                {curvaSData && curvaSData.semanas.length > 0 && (
                  <div style={{ marginTop: 32 }}>
                    <div style={{
                      fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
                      letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 16,
                    }}>
                      Curva S — Avanço Financeiro Acumulado
                    </div>

                    {/* Cards de resumo */}
                    {(() => {
                      const ultima = curvaSData.semanas[curvaSData.semanas.length - 1];
                      const total  = curvaSData.totalOrcamento;
                      const fmt    = (v: number) =>
                        v >= 1_000_000 ? `R$ ${(v / 1_000_000).toFixed(2)}M`
                        : v >= 1_000    ? `R$ ${(v / 1_000).toFixed(1)}k`
                        : `R$ ${v.toFixed(0)}`;
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 20 }}>
                          <div style={{ background: 'linear-gradient(135deg, #013a47 0%, #025a6e 100%)', borderRadius: 10, padding: '14px 16px', border: '1px solid #013a47' }}>
                            <div style={{ color: '#36adc6', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Total do Orçamento</div>
                            <div style={{ color: '#fff', fontSize: 18, fontWeight: 700 }}>{fmt(total)}</div>
                          </div>
                          <div style={{ background: 'linear-gradient(135deg, #013a47 0%, #025a6e 100%)', borderRadius: 10, padding: '14px 16px', border: '1px solid #013a47' }}>
                            <div style={{ color: '#36adc6', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Planejado</div>
                            <div style={{ color: '#60a5fa', fontSize: 18, fontWeight: 700 }}>{ultima.pctPlanejado.toFixed(1)}%</div>
                            <div style={{ color: '#818cf8', fontSize: 12 }}>{fmt(ultima.planejado)}</div>
                          </div>
                          <div style={{ background: 'linear-gradient(135deg, #013a47 0%, #025a6e 100%)', borderRadius: 10, padding: '14px 16px', border: '1px solid #013a47' }}>
                            <div style={{ color: '#36adc6', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Realizado</div>
                            <div style={{ color: '#34d399', fontSize: 18, fontWeight: 700 }}>{ultima.pctRealizado.toFixed(1)}%</div>
                            <div style={{ color: '#6ee7b7', fontSize: 12 }}>{fmt(ultima.realizado)}</div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Gráfico */}
                    <div style={{
                      background: 'linear-gradient(135deg, #013a47 0%, #0f172a 100%)',
                      borderRadius: 12, padding: '20px 16px 8px',
                      border: '1px solid #025a6e',
                    }}>
                      <ResponsiveContainer width="100%" height={280}>
                        <LineChart
                          data={curvaSData.semanas}
                          margin={{ top: 4, right: 24, left: 0, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis
                            dataKey="semana"
                            tick={{ fill: '#36adc6', fontSize: 10 }}
                            tickFormatter={(v: string) => {
                              const [, m, d] = v.split('-');
                              return `${d}/${m}`;
                            }}
                            interval="preserveStartEnd"
                            stroke="#013a47"
                          />
                          <YAxis
                            tickFormatter={(v: number) => `${v.toFixed(0)}%`}
                            tick={{ fill: '#36adc6', fontSize: 10 }}
                            domain={[0, 100]}
                            stroke="#013a47"
                          />
                          <Tooltip
                            contentStyle={{
                              background: '#013a47', border: '1px solid #013a47',
                              borderRadius: 8, fontSize: 12, color: '#e0e7ff',
                            }}
                            labelFormatter={(label: string) => {
                              const [a, m, d] = label.split('-');
                              return `Semana de ${d}/${m}/${a}`;
                            }}
                            formatter={(value: number, name: string) => [
                              `${value.toFixed(1)}%`,
                              name === 'pctPlanejado' ? 'Planejado' : 'Realizado',
                            ]}
                          />
                          <Legend
                            formatter={(value: string) =>
                              value === 'pctPlanejado' ? 'Planejado' : 'Realizado'
                            }
                            wrapperStyle={{ fontSize: 12, color: '#6cc4d6' }}
                          />
                          <Line
                            type="monotone"
                            dataKey="pctPlanejado"
                            stroke="#60a5fa"
                            strokeWidth={2}
                            dot={false}
                            activeDot={{ r: 4, fill: '#60a5fa' }}
                          />
                          <Line
                            type="monotone"
                            dataKey="pctRealizado"
                            stroke="#34d399"
                            strokeWidth={2}
                            dot={false}
                            activeDot={{ r: 4, fill: '#34d399' }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* ── Gantt ── */}
                {showGantt && (
                  <div style={{ marginTop: 32 }}>
                    <div style={{
                      fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
                      letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 10,
                    }}>
                      Gantt — Linha do tempo
                    </div>

                    <div style={{
                      display: 'flex', justifyContent: 'space-between',
                      fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, paddingLeft: 210,
                    }}>
                      <span>{new Date(minMs).toLocaleDateString('pt-BR')}</span>
                      <span>{new Date(maxMs + MS_DIA).toLocaleDateString('pt-BR')}</span>
                    </div>

                    <div style={{
                      background: 'var(--bg-subtle)', border: '1px solid var(--border-color)',
                      borderRadius: 8, overflow: 'hidden',
                    }}>
                      {ganttRows.map((row, i) => {
                        const isG = row.nivel === 1;

                        // Ocultar filhas quando o capítulo está colapsado no Gantt
                        if (!isG && colapsadosGantt.has(row.parentId ?? '')) return null;

                        const bar       = calcBar(row, minMs, totalMs);
                        const barColor  = isG ? 'var(--border-strong)' : 'var(--brand-400)';
                        const fillColor = isG ? 'var(--text-muted)' : 'var(--brand-600)';
                        return (
                          <div
                            key={row._key}
                            style={{
                              display: 'flex', alignItems: 'center',
                              padding: isG ? '8px 12px' : '5px 12px 5px 24px',
                              borderBottom: i < ganttRows.length - 1 ? '1px solid var(--border-color)' : 'none',
                              background: isG ? 'var(--bg-hover)' : undefined,
                              gap: 12,
                            }}
                          >
                            <div style={{
                              width: 190, flexShrink: 0, display: 'flex', alignItems: 'center',
                              fontSize: isG ? 12 : 11,
                              fontWeight: isG ? 700 : 400,
                              color: 'var(--text-primary)',
                            }}>
                              {isG && (
                                <span
                                  onClick={() => toggleGantt(row._key)}
                                  style={{ cursor: 'pointer', color: '#36adc6', marginRight: 6, fontSize: 11, flexShrink: 0 }}
                                >
                                  {colapsadosGantt.has(row._key) ? '▶' : '▼'}
                                </span>
                              )}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {row.nome || `Tarefa ${i + 1}`}
                              </span>
                            </div>

                            <div style={{
                              flex: 1, position: 'relative', height: isG ? 20 : 16,
                              background: 'var(--border-color)', borderRadius: 4,
                            }}>
                              <div style={{
                                position: 'absolute', top: 0, height: '100%',
                                left: bar.left, width: bar.width,
                                background: barColor, borderRadius: 4, overflow: 'hidden',
                              }}>
                                {row.percentConcluido > 0 && (
                                  <div style={{
                                    position: 'absolute', top: 0, left: 0,
                                    height: '100%', width: `${row.percentConcluido}%`,
                                    background: fillColor, borderRadius: '4px 0 0 4px',
                                  }} />
                                )}
                                {row.percentConcluido > 20 && (
                                  <div style={{
                                    position: 'absolute', top: '50%', left: '50%',
                                    transform: 'translate(-50%, -50%)',
                                    fontSize: 9, fontWeight: 700, color: 'white', whiteSpace: 'nowrap',
                                  }}>
                                    {row.percentConcluido}%
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* ── Modal: Reagendar Obra ── */}
      {modalReagendar && (
        <div className="modal-overlay" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 14, overflow: 'hidden',
            width: 460, boxShadow: 'var(--shadow-modal)'
          }}>
            {/* Cabeçalho */}
            <div style={{
              background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
              padding: '18px 24px',
              display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
            }}>
              <div>
                <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                  Reagendar Obra
                </div>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>
                  Nova Data de Início
                </div>
              </div>
              <button onClick={() => setModalReagendar(false)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>✕</button>
            </div>
            <div style={{ padding: 24 }}>

            {/* Aviso informativo */}
            <div style={{
              background: 'var(--info-bg)', border: '1px solid var(--info-border)',
              borderRadius: 10, padding: '14px 16px', marginBottom: 20
            }}>
              <div style={{ color: 'var(--text-brand)', fontWeight: 700, fontSize: 13, marginBottom: 6 }}>
                ℹ️ Como funciona o reagendamento
              </div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.6 }}>
                Ao confirmar a nova data, <strong>todas as tarefas do cronograma serão deslocadas automaticamente</strong> pelo mesmo número de dias de diferença.
                <br /><br />
                As <strong>relações de predecessoras e as durações</strong> de cada tarefa serão mantidas intactas — apenas as datas de início e fim serão ajustadas.
              </div>
            </div>

            {/* Campo de data */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ color: 'var(--text-secondary)', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                Nova data de início da obra
              </label>
              <input
                type="date"
                value={novaDataInicio}
                onChange={e => setNovaDataInicio(e.target.value)}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 8,
                  border: '1.5px solid var(--input-border)', fontSize: 15,
                  background: 'var(--input-bg)', color: 'var(--input-text)', boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Botões */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setModalReagendar(false)}
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1.5px solid var(--border-strong)', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontSize: 14 }}>
                Cancelar
              </button>
              <button onClick={reagendarObra}
                style={{ background: '#0588A6', color: 'white', border: 'none', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
                ✓ Reagendar e Salvar
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Predecessoras ── */}
      {modalPred && (
        <div className="modal-overlay" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 14, overflow: 'hidden',
            width: 520, maxHeight: '85vh', display: 'flex', flexDirection: 'column',
            boxShadow: 'var(--shadow-modal)'
          }}>
            {/* Cabeçalho fixo com nome da tarefa */}
            <div style={{
              background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
              padding: '18px 24px', flexShrink: 0,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                    Predecessoras — Tarefa {modalPred.numeroDisplay}
                  </div>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 15, lineHeight: 1.4, maxWidth: 420 }}>
                    {modalPred.nome}
                  </div>
                </div>
                <button onClick={() => setModalPred(null)}
                  style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 20, cursor: 'pointer', lineHeight: 1, marginLeft: 12 }}>✕</button>
              </div>
            </div>
            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto' }}>

            {/* Barra de busca */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Buscar tarefa predecessora
              </div>
              <input
                type="text"
                placeholder="Digite o número (ex: 1.2) ou nome da tarefa..."
                value={predBusca}
                onChange={e => setPredBusca(e.target.value)}
                autoFocus
                style={{
                  width: '100%', padding: '9px 12px', borderRadius: 8,
                  border: '1.5px solid var(--input-border)', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box', background: 'var(--input-bg)', color: 'var(--input-text)',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            {/* Lista de resultados da busca */}
            <div style={{ flex: 1, overflowY: 'auto', marginBottom: 16, minHeight: 0 }}>
              {(() => {
                const busca = predBusca.toLowerCase().trim();

                const tarefasFiltradas = tarefas.filter(t => {
                  if (t._key === modalPred._key) return false;
                  if (t.nivel === 1) return false;
                  if (!busca) return false;
                  const numMatch = t.numeroDisplay.toLowerCase().startsWith(busca) ||
                                   t.numeroDisplay.toLowerCase() === busca;
                  const nomeMatch = t.nome.toLowerCase().includes(busca);
                  return numMatch || nomeMatch;
                });

                if (!busca) {
                  return (
                    <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0', fontSize: 13 }}>
                      Digite o número ou nome da tarefa para buscar
                    </div>
                  );
                }

                if (tarefasFiltradas.length === 0) {
                  return (
                    <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0', fontSize: 13 }}>
                      Nenhuma tarefa encontrada
                    </div>
                  );
                }

                return (
                  <>
                    {tarefasFiltradas.map(t => {
                      const sel = predSelecionadas[t.numeroDisplay];
                      return (
                        <div key={t._key} style={{
                          padding: '10px 12px', borderRadius: 8, marginBottom: 6, cursor: 'pointer',
                          background: sel ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                          border: `1.5px solid ${sel ? '#0588A6' : 'var(--border-color)'}`,
                        }} onClick={() => {
                          if (!sel) {
                            setPredSelecionadas(prev => ({ ...prev, [t.numeroDisplay]: { tipo: 'TI', lag: 0 } }));
                          }
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: sel ? 10 : 0 }}>
                            <input type="checkbox" checked={!!sel} readOnly
                              style={{ accentColor: '#0588A6', cursor: 'pointer' }}
                              onClick={e => {
                                e.stopPropagation();
                                if (sel) {
                                  setPredSelecionadas(prev => { const n = { ...prev }; delete n[t.numeroDisplay]; return n; });
                                } else {
                                  setPredSelecionadas(prev => ({ ...prev, [t.numeroDisplay]: { tipo: 'TI', lag: 0 } }));
                                }
                              }}
                            />
                            <span style={{ color: 'var(--text-brand)', fontWeight: 700, fontSize: 13, minWidth: 32 }}>{t.numeroDisplay}</span>
                            <span style={{ color: 'var(--text-primary)', fontSize: 13 }}>
                              {t.nome.length > 55 ? t.nome.slice(0, 55) + '…' : t.nome}
                            </span>
                          </div>
                          {sel && (
                            <div style={{ paddingLeft: 30 }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: 'uppercase' }}>Tipo de relação</div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
                                {[
                                  { value: 'TI', label: 'Término → Início (TI)' },
                                  { value: 'II', label: 'Início → Início (II)' },
                                  { value: 'TT', label: 'Término → Término (TT)' },
                                  { value: 'IT', label: 'Início → Término (IT)' },
                                ].map(op => (
                                  <label key={op.value} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)' }}>
                                    <input
                                      type="radio"
                                      name={`tipo-${t.numeroDisplay}`}
                                      value={op.value}
                                      checked={sel.tipo === op.value}
                                      onChange={() => setPredSelecionadas(prev => ({ ...prev, [t.numeroDisplay]: { ...prev[t.numeroDisplay], tipo: op.value } }))}
                                      style={{ accentColor: '#0588A6', cursor: 'pointer' }}
                                    />
                                    {op.label}
                                  </label>
                                ))}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Defasagem:</span>
                                <input
                                  type="number"
                                  value={sel.lag}
                                  onChange={e => setPredSelecionadas(prev => ({ ...prev, [t.numeroDisplay]: { ...prev[t.numeroDisplay], lag: parseInt(e.target.value) || 0 } }))}
                                  style={{
                                    width: 60, padding: '4px 8px', borderRadius: 6,
                                    border: '1.5px solid var(--input-border)', fontSize: 13, textAlign: 'center',
                                    background: 'var(--input-bg)', color: 'var(--input-text)'
                                  }}
                                />
                                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>dias (negativo = antecipação)</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>

            {/* Resumo das predecessoras selecionadas */}
            {Object.keys(predSelecionadas).length > 0 && (
              <div style={{ background: 'var(--bg-brand-soft)', border: '1px solid var(--info-border)', borderRadius: 8, padding: '8px 12px', marginBottom: 16 }}>
                <div style={{ color: 'var(--text-brand)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>Predecessoras selecionadas</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {Object.entries(predSelecionadas).map(([num, { tipo, lag }]) => {
                    const lagStr = lag !== 0 ? `${lag > 0 ? '+' : ''}${lag}d` : '';
                    return (
                      <span key={num} style={{
                        background: 'var(--bg-brand-soft-hover)', color: 'var(--text-brand-strong)', borderRadius: 99,
                        padding: '2px 10px', fontSize: 15, fontWeight: 600
                      }}>
                        {num}{tipo}{lagStr}
                        <button onClick={() => setPredSelecionadas(prev => { const n = { ...prev }; delete n[num]; return n; })}
                          style={{ background: 'none', border: 'none', color: 'var(--text-brand-strong)', cursor: 'pointer', marginLeft: 4, fontSize: 13, padding: 0 }}>×</button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Botões */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setModalPred(null)}
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1.5px solid var(--border-strong)', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontSize: 14 }}>
                Cancelar
              </button>
              <button onClick={aplicarPredecessoras}
                style={{ background: '#0588A6', color: 'white', border: 'none', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
                ✓ Aplicar e Recalcular Datas
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Equipe da Tarefa ── */}
      {modalEquipe && (
        <div className="modal-overlay" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 14, overflow: 'hidden',
            minWidth: 420, maxWidth: 500,
            boxShadow: 'var(--shadow-modal)'
          }} onClick={e => e.stopPropagation()}>
            {/* Cabeçalho */}
            <div style={{
              background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
              padding: '18px 24px',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                    Equipe da Tarefa — {modalEquipe.numeroDisplay}
                  </div>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 15, lineHeight: 1.4, maxWidth: 380 }}>
                    {modalEquipe.nome}
                  </div>
                </div>
                <button onClick={() => setModalEquipe(null)}
                  style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 20, cursor: 'pointer', lineHeight: 1, marginLeft: 12 }}>✕</button>
              </div>
            </div>
            <div style={{ padding: 24 }}>

            {/* Lista de profissionais */}
            <div style={{ marginBottom: 16 }}>
              {parseEquipe(modalEquipe.equipe).length === 0 ? (
                <div style={{ color: '#9ca3af', textAlign: 'center', padding: '20px 0', fontSize: 13 }}>
                  Nenhum profissional identificado
                </div>
              ) : (
                parseEquipe(modalEquipe.equipe).map((membro, idx) => (
                  <div key={idx} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 0', borderBottom: '1px solid var(--border-subtle)'
                  }}>
                    <span style={{ color: 'var(--text-secondary)', fontSize: 14, flex: 1 }}>{membro.funcao}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button onClick={() => atualizarEquipeMembro(modalEquipe._key, idx, -1)}
                        style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)', border: '1px solid var(--border-color)', borderRadius: 6,
                          width: 30, height: 30, cursor: 'pointer', fontSize: 18, display: 'flex',
                          alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>−</button>
                      <span style={{ color: 'var(--text-brand-strong)', fontWeight: 700, minWidth: 24, textAlign: 'center', fontSize: 16 }}>
                        {membro.quantidade}
                      </span>
                      <button onClick={() => atualizarEquipeMembro(modalEquipe._key, idx, +1)}
                        style={{ background: '#0588A6', color: 'white', border: 'none', borderRadius: 6,
                          width: 30, height: 30, cursor: 'pointer', fontSize: 18, display: 'flex',
                          alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>+</button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Duração recalculada */}
            {(() => {
              const equipe = parseEquipe(modalEquipe.equipe);
              const totalFunc = equipe.reduce((acc, f) => acc + f.quantidade, 0) || 1;
              const dias = modalEquipe.horasTotaisMO && modalEquipe.jornadaHoras
                ? Math.ceil(modalEquipe.horasTotaisMO / (modalEquipe.jornadaHoras * totalFunc))
                : modalEquipe.duracaoDias;
              return (
                <div style={{ background: 'var(--info-bg)', border: '1px solid var(--info-border)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
                  <div style={{ color: 'var(--text-brand)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>Duração recalculada</div>
                  <div style={{ color: 'var(--info-text)', fontWeight: 700, fontSize: 20 }}>{dias} dias</div>
                </div>
              );
            })()}

            {/* Botões */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setModalEquipe(null)}
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1.5px solid var(--border-strong)', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontSize: 14 }}>
                Cancelar
              </button>
              <button onClick={() => {
                if (modalEquipe) {
                  const equipe = parseEquipe(modalEquipe.equipe);
                  const totalFunc = equipe.reduce((acc, f) => acc + f.quantidade, 0) || 1;
                  const tarefa = tarefas.find(t => t._key === modalEquipe._key);
                  const novasDuracaoDias: string = tarefa?.horasTotaisMO && tarefa?.jornadaHoras
                    ? String(Math.ceil(tarefa.horasTotaisMO / (tarefa.jornadaHoras * totalFunc)))
                    : modalEquipe.duracaoDias;
                  setTarefas(prev => prev.map(t =>
                    t._key === modalEquipe._key
                      ? { ...t, equipe: modalEquipe.equipe, duracaoDias: novasDuracaoDias }
                      : t,
                  ));
                }
                setModalEquipe(null);
              }}
                style={{ background: '#0588A6', color: 'white', border: 'none', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
                ✓ Aplicar
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Gerar Cronograma ── */}
      {modalGerar && (
        <div className="modal-overlay" onClick={() => !gerando && setModalGerar(false)}>
          <div className="modal-box" style={{ padding: 0, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{
              background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
              padding: '18px 24px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
                ⚡ Gerar Cronograma Automático
              </div>
              <button onClick={() => !gerando && setModalGerar(false)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>✕</button>
            </div>
            <div style={{ padding: 24 }}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20, lineHeight: 1.5 }}>
              Calcula a duração de cada item do orçamento com base nas horas de mão de obra
              extraídas das composições SINAPI. O cronograma anterior será substituído.
            </div>

            <div className="field-group">
              <label>Data de Início da Obra</label>
              <input type="date" value={genDataInicio}
                onChange={e => setGenDataInicio(e.target.value)} style={modalInput} />
            </div>

            <div className="field-group">
              <label>Jornada de trabalho (h/dia)</label>
              <input type="number" min="1" max="24" value={genJornada}
                onChange={e => setGenJornada(e.target.value)}
                style={{ ...modalInput, width: 120 }} />
            </div>

            {erroGerar && (
              <div style={{ fontSize: 12, color: 'var(--red-text)', marginBottom: 12 }}>{erroGerar}</div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => setModalGerar(false)} disabled={gerando}>
                Cancelar
              </button>
              <button className="btn btn-primary btn-sm" onClick={gerarCronograma} disabled={gerando}>
                {gerando ? '⏳ Gerando...' : '⚡ Gerar'}
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Configurar PDF / Impressão do Cronograma ── */}
      {modalPrintAberto && (
        <div className="modal-overlay" onClick={() => !exportandoPdf && setModalPrintAberto(false)}>
          <div className="modal-box" style={{ padding: 0, overflow: 'hidden', width: 460 }} onClick={e => e.stopPropagation()}>
            <div style={{
              background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
              padding: '18px 24px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div>
                <div style={{ color: 'rgba(255,255,255,0.78)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3 }}>
                  Modo Econômico · Retrato
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
                  Imprimir / Salvar PDF — Cronograma
                </div>
              </div>
              <button
                onClick={() => !exportandoPdf && setModalPrintAberto(false)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                  Tamanho da folha (sempre Retrato)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                  {([
                    { id: 'A4' as PdfFormato, dim: '210×297 mm' },
                    { id: 'A3' as PdfFormato, dim: '297×420 mm' },
                    { id: 'A2' as PdfFormato, dim: '420×594 mm' },
                    { id: 'A1' as PdfFormato, dim: '594×841 mm' },
                  ]).map(op => {
                    const ativo = printFormato === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setPrintFormato(op.id)}
                        style={{
                          padding: '9px 6px',
                          borderRadius: 8,
                          border: ativo ? '1.5px solid #0588A6' : '1px solid var(--border-strong)',
                          background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                          color: ativo ? 'var(--text-brand-strong)' : 'var(--text-primary)',
                          cursor: 'pointer',
                          textAlign: 'center',
                          fontFamily: "'DM Sans', sans-serif",
                        }}
                      >
                        <div style={{ fontSize: 14, fontWeight: 800 }}>{op.id}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{op.dim}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                  Estado dos capítulos
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="print-cap-state"
                      checked={printExpandirTodos}
                      onChange={() => setPrintExpandirTodos(true)}
                      style={{ accentColor: '#0588A6' }}
                    />
                    Expandir todos os capítulos na impressão
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="print-cap-state"
                      checked={!printExpandirTodos}
                      onChange={() => setPrintExpandirTodos(false)}
                      style={{ accentColor: '#0588A6' }}
                    />
                    Manter como está na tela
                  </label>
                </div>
              </div>

              <label style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-subtle)',
                fontSize: 13,
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={printIncluirCurvaS}
                  onChange={e => setPrintIncluirCurvaS(e.target.checked)}
                  style={{ accentColor: '#0588A6', marginTop: 2 }}
                />
                <span>
                  Incluir <strong>Curva S</strong> abaixo do Cronograma
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Por padrão imprime apenas Planilha WBS + Gráfico de Gantt.
                  </span>
                </span>
              </label>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setModalPrintAberto(false)}
                  disabled={exportandoPdf}
                >
                  Cancelar
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={handleImprimirCronograma}
                  disabled={exportandoPdf}
                >
                  🖨 Imprimir
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleSalvarPdfCronograma}
                  disabled={exportandoPdf}
                >
                  {exportandoPdf ? '⏳ Gerando...' : `📄 Salvar PDF (${printFormato})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Layout de impressão próprio (oculto na tela, visível apenas em @media print) */}
      <CronogramaPrintView
        orcDetalhe={orcamentoDetalhe}
        orcResumo={orcamentoSel}
        versaoSinapi={versaoSinapiFmt}
        versaoGoinfra={versaoGoinfraFmt}
        empresa={empresaPerfil}
        tarefas={tarefas}
        colapsadosTabela={colapsadosTabela}
        colapsadosGantt={colapsadosGantt}
        expandirTodos={printExpandirTodos}
        incluirCurvaS={printIncluirCurvaS}
        curvaSData={curvaSData}
        tamanhoFolha={printFormato}
      />
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────

function fmtDate(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// ─── Estilos ─────────────────────────────────────────────────

const selectStyle: React.CSSProperties = {
  padding: '8px 32px 8px 12px',
  border: '1.5px solid var(--input-border)',
  borderRadius: 8,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--input-text)',
  background: 'var(--input-bg)',
  outline: 'none',
  cursor: 'pointer',
  appearance: 'none',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 10px center',
  minWidth: 260,
};

const cellInput: React.CSSProperties = {
  width: '100%',
  padding: '5px 8px',
  border: '1.5px solid transparent',
  borderRadius: 6,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--text-primary)',
  background: 'transparent',
  outline: 'none',
  transition: 'border-color .15s, background .15s',
};

const modalInput: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  border: '1.5px solid var(--input-border)',
  borderRadius: 8,
  fontSize: 14,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--input-text)',
  background: 'var(--input-bg)',
  outline: 'none',
};

const PAGE_CSS = `
  .crono-toolbar {
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
    padding: 14px 24px;
    display: flex;
    gap: 10px;
    align-items: center;
    flex-shrink: 0;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 360px;
    gap: 12px;
  }

  .crono-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  .crono-table thead tr {
    border-bottom: 2px solid #013a47;
  }

  .crono-table th {
    background: #0f0a2e !important;
    color: #36adc6 !important;
    font-size: 11px !important;
    letter-spacing: 0.08em !important;
    padding: 10px 12px !important;
    border-bottom: 2px solid #013a47 !important;
    text-align: left;
    font-weight: 600;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .crono-table td {
    padding: 6px 12px;
    vertical-align: middle;
  }

  .crono-row-grupo {
    background: linear-gradient(90deg, #013a47 0%, #025a6e 100%) !important;
    border-left: 3px solid #0588A6 !important;
    border-bottom: 1px solid #025a6e !important;
  }

  .crono-row-grupo:hover {
    background: linear-gradient(90deg, #025a6e 0%, #037a96 100%) !important;
  }

  .crono-row-tarefa {
    border-bottom: 1px solid var(--border-subtle);
    transition: background .1s;
  }

  .crono-row-tarefa:hover {
    background: rgba(5, 136, 166, 0.1) !important;
  }

  .crono-row-tarefa input:hover,
  .crono-row-tarefa input:focus {
    border-color: var(--brand-400) !important;
    background: var(--input-bg) !important;
    color: var(--input-text) !important;
  }

  .date-badge {
    font-size: 12px;
    color: #36adc6;
    white-space: nowrap;
  }

  .equipe-pill {
    display: inline-block;
    padding: 1px 7px;
    background: var(--bg-brand-soft);
    color: var(--text-brand);
    border-radius: 99px;
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 16px;
  }

  .field-group label {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .modal-overlay {
    position: fixed;
    inset: 0;
    background: var(--overlay-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }

  .modal-box {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 14px;
    padding: 28px 32px;
    width: 420px;
    max-width: 95vw;
    box-shadow: var(--shadow-modal);
  }
`;
