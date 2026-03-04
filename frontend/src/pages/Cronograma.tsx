// src/pages/Cronograma.tsx
// ============================================================
// Página de cronograma de obras — tabela editável de tarefas
// + diagrama de Gantt simplificado (CSS puro, sem libs externas).
// Renderizada dentro do AppShell (sidebar inclusa via main.tsx).
// ============================================================

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { orcamentosApi, cronogramaApi } from '../lib/api';
import type { Orcamento, CronogramaTarefa } from '../lib/api';

// ─── Estado local de cada tarefa (antes de salvar) ─────────

interface TarefaLocal {
  _key: string;           // chave React (id do backend ou tempKey)
  id?: string;            // undefined = nova, ainda não salva
  nome: string;
  inicio: string;         // YYYY-MM-DD ou ''
  termino: string;        // YYYY-MM-DD ou ''
  duracaoDias: string;    // string para o <input type="number">
  percentualConcluido: string; // string para o <input type="number">
  predecessoras: string;
  ordem: number;
}

let _keySeq = 0;
function nextKey() { return `tmp_${++_keySeq}`; }

function fromApi(t: CronogramaTarefa): TarefaLocal {
  return {
    _key:                 t.id,
    id:                   t.id,
    nome:                 t.nome,
    inicio:               t.inicio  ? t.inicio.slice(0, 10)  : '',
    termino:              t.termino ? t.termino.slice(0, 10) : '',
    duracaoDias:          t.duracaoDias         != null ? String(t.duracaoDias)         : '',
    percentualConcluido:  t.percentualConcluido != null ? String(t.percentualConcluido) : '',
    predecessoras:        t.predecessoras ?? '',
    ordem:                t.ordem,
  };
}

// ─── Helpers de Gantt ──────────────────────────────────────

interface GanttRow {
  _key: string;
  nome: string;
  inicioDate: Date;
  terminoDate: Date;
  percentualConcluido: string;
}

function buildGanttRows(tarefas: TarefaLocal[]): GanttRow[] {
  return tarefas
    .filter(t => t.inicio && t.termino)
    .map(t => ({
      _key:                t._key,
      nome:                t.nome,
      inicioDate:          new Date(t.inicio  + 'T00:00:00'),
      terminoDate:         new Date(t.termino + 'T00:00:00'),
      percentualConcluido: t.percentualConcluido,
    }));
}

function calcBar(
  row: GanttRow,
  minMs: number,
  totalMs: number,
): { left: string; width: string } {
  const start = row.inicioDate.getTime() - minMs;
  const dur   = Math.max(
    1000 * 60 * 60 * 24, // mínimo 1 dia
    row.terminoDate.getTime() - row.inicioDate.getTime() + 1000 * 60 * 60 * 24,
  );
  const left  = (start  / totalMs) * 100;
  const width = (dur    / totalMs) * 100;
  return {
    left:  `${left.toFixed(2)}%`,
    width: `${Math.min(width, 100 - left).toFixed(2)}%`,
  };
}

// ─── Componente principal ───────────────────────────────────

export default function CronogramaPage() {
  const [orcamentoId,     setOrcamentoId]     = useState('');
  const [tarefas,         setTarefas]         = useState<TarefaLocal[]>([]);
  const [salvando,        setSalvando]        = useState(false);
  const [erroSalvar,      setErroSalvar]      = useState<string | null>(null);
  const [sucessoSalvar,   setSucessoSalvar]   = useState(false);

  // ── Lista de orçamentos para o select ────────────────────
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
    staleTime: 15_000,
  });

  // Sincroniza estado local quando API retorna dados
  useEffect(() => {
    setTarefas(cronogramaData ? cronogramaData.data.map(fromApi) : []);
  }, [cronogramaData]);

  // Limpa erros ao trocar de orçamento
  useEffect(() => {
    setErroSalvar(null);
    setSucessoSalvar(false);
  }, [orcamentoId]);

  // ── Helpers de edição inline ──────────────────────────────
  function updateTarefa(key: string, field: keyof TarefaLocal, value: string) {
    setTarefas(prev =>
      prev.map(t => t._key === key ? { ...t, [field]: value } : t),
    );
  }

  function addTarefa() {
    setTarefas(prev => [
      ...prev,
      {
        _key:                nextKey(),
        nome:                '',
        inicio:              '',
        termino:             '',
        duracaoDias:         '',
        percentualConcluido: '0',
        predecessoras:       '',
        ordem:               prev.length,
      },
    ]);
  }

  async function deleteTarefa(t: TarefaLocal) {
    if (t.id) {
      try { await cronogramaApi.excluir(t.id); } catch { /* silencioso */ }
    }
    setTarefas(prev => prev.filter(x => x._key !== t._key));
  }

  // ── Salvar todas as tarefas ───────────────────────────────
  async function salvar() {
    if (!orcamentoId) return;

    // Validação: todas precisam de nome
    const semNome = tarefas.some(t => !t.nome.trim());
    if (semNome) {
      setErroSalvar('Preencha a descrição de todas as tarefas.');
      return;
    }

    setSalvando(true);
    setErroSalvar(null);
    setSucessoSalvar(false);

    try {
      const updated: TarefaLocal[] = [];
      for (let i = 0; i < tarefas.length; i++) {
        const t = tarefas[i];
        const payload = {
          nome:                t.nome.trim(),
          inicio:              t.inicio  || null,
          termino:             t.termino || null,
          duracaoDias:         t.duracaoDias         !== '' ? Number(t.duracaoDias)         : null,
          percentualConcluido: t.percentualConcluido !== '' ? Number(t.percentualConcluido) : null,
          predecessoras:       t.predecessoras || null,
          ordem:               i,
        };

        if (t.id) {
          const res = await cronogramaApi.atualizar(t.id, payload);
          updated.push(fromApi(res));
        } else {
          const res = await cronogramaApi.criar({ orcamentoId, ...payload });
          updated.push(fromApi(res));
        }
      }
      setTarefas(updated);
      setSucessoSalvar(true);
      setTimeout(() => setSucessoSalvar(false), 3000);
    } catch (err) {
      setErroSalvar(err instanceof Error ? err.message : 'Erro ao salvar cronograma.');
    } finally {
      setSalvando(false);
    }
  }

  // ── Gantt ─────────────────────────────────────────────────
  const ganttRows = buildGanttRows(tarefas);
  const minMs     = ganttRows.length > 0
    ? Math.min(...ganttRows.map(r => r.inicioDate.getTime()))
    : 0;
  const maxMs     = ganttRows.length > 0
    ? Math.max(...ganttRows.map(r => r.terminoDate.getTime()))
    : 0;
  const totalMs   = Math.max(1, maxMs - minMs + 1000 * 60 * 60 * 24);
  const showGantt = ganttRows.length > 0;

  const orcamentoSelecionado = orcamentos.find(o => o.id === orcamentoId);

  // ── Render ────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Principal</span>
            <span>›</span>
          </div>
          <div className="topbar-title">
            Cronograma{orcamentoSelecionado ? ` — ${orcamentoSelecionado.nome}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {erroSalvar && (
            <span style={{ fontSize: 12, color: 'var(--red-600)', maxWidth: 280 }}>{erroSalvar}</span>
          )}
          {sucessoSalvar && (
            <span style={{ fontSize: 12, color: 'var(--green-600)' }}>✓ Salvo com sucesso</span>
          )}
          <button
            className="btn btn-primary btn-sm"
            onClick={salvar}
            disabled={!orcamentoId || salvando || tarefas.length === 0}
          >
            {salvando ? '⏳ Salvando...' : '✓ Salvar Cronograma'}
          </button>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div style={{
        background: 'white',
        borderBottom: '1px solid var(--slate-200)',
        padding: '14px 24px',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        flexShrink: 0,
      }}>
        <select
          value={orcamentoId}
          onChange={e => setOrcamentoId(e.target.value)}
          style={selectStyle}
        >
          <option value="">Selecione um orçamento...</option>
          {orcamentos.map(o => (
            <option key={o.id} value={o.id}>{o.nome}</option>
          ))}
        </select>

        <button
          className="btn btn-outline btn-sm"
          onClick={addTarefa}
          disabled={!orcamentoId}
        >
          + Adicionar Tarefa
        </button>

        {!orcamentoId && (
          <span style={{ fontSize: 12, color: 'var(--slate-400)' }}>
            Selecione um orçamento para gerenciar o cronograma
          </span>
        )}
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 24px' }}>

        {/* Empty state — nenhum orçamento selecionado */}
        {!orcamentoId && (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', minHeight: 360, gap: 12,
          }}>
            <div style={{ fontSize: 48 }}>◉</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--slate-700)' }}>
              Cronograma de Obra
            </div>
            <div style={{ fontSize: 14, color: 'var(--slate-500)', textAlign: 'center', maxWidth: 400 }}>
              Selecione um orçamento acima para visualizar e editar o cronograma de tarefas da obra.
            </div>
          </div>
        )}

        {/* Loading skeleton */}
        {orcamentoId && loadingTarefas && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ width: 32 }} />
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 110 }} />
                <div className="skel" style={{ width: 110 }} />
                <div className="skel" style={{ width: 80 }} />
                <div className="skel" style={{ width: 100 }} />
                <div className="skel" style={{ width: 32 }} />
              </div>
            ))}
          </div>
        )}

        {/* Orçamento selecionado e dados carregados */}
        {orcamentoId && !loadingTarefas && (
          <>
            {/* Empty state — orçamento sem tarefas */}
            {tarefas.length === 0 ? (
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', minHeight: 280, gap: 10, paddingTop: 24,
              }}>
                <div style={{ fontSize: 36 }}>◉</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--slate-600)' }}>
                  Nenhuma tarefa cadastrada
                </div>
                <div style={{ fontSize: 13, color: 'var(--slate-500)' }}>
                  Clique em "+ Adicionar Tarefa" para começar.
                </div>
              </div>
            ) : (
              <>
                {/* ── Tabela de tarefas ── */}
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--slate-50)', borderBottom: '1px solid var(--slate-200)' }}>
                      {[
                        { label: 'Nº',              align: 'center', w: 40  },
                        { label: 'Descrição',        align: 'left',   w: undefined },
                        { label: 'Início',           align: 'left',   w: 130 },
                        { label: 'Fim',              align: 'left',   w: 130 },
                        { label: 'Duração (dias)',   align: 'center', w: 110 },
                        { label: '% Concluído',      align: 'left',   w: 200 },
                        { label: '',                 align: 'right',  w: 48  },
                      ].map((col, i) => (
                        <th
                          key={i}
                          style={{
                            padding: '10px 12px',
                            textAlign: col.align as 'left' | 'right' | 'center',
                            fontWeight: 600, fontSize: 11,
                            color: 'var(--slate-500)',
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                            whiteSpace: 'nowrap',
                            width: col.w,
                          }}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tarefas.map((t, i) => (
                      <tr
                        key={t._key}
                        style={{ borderBottom: '1px solid var(--slate-100)', transition: 'background .1s' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--slate-50)')}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}
                      >
                        {/* Nº */}
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: 'var(--slate-400)', fontSize: 12, userSelect: 'none' }}>
                          {i + 1}
                        </td>

                        {/* Descrição */}
                        <td style={{ padding: '8px 12px' }}>
                          <input
                            type="text"
                            placeholder="Descrição da tarefa..."
                            value={t.nome}
                            onChange={e => updateTarefa(t._key, 'nome', e.target.value)}
                            style={cellInputStyle}
                          />
                        </td>

                        {/* Início */}
                        <td style={{ padding: '8px 12px' }}>
                          <input
                            type="date"
                            value={t.inicio}
                            onChange={e => updateTarefa(t._key, 'inicio', e.target.value)}
                            style={cellInputStyle}
                          />
                        </td>

                        {/* Fim */}
                        <td style={{ padding: '8px 12px' }}>
                          <input
                            type="date"
                            value={t.termino}
                            onChange={e => updateTarefa(t._key, 'termino', e.target.value)}
                            style={cellInputStyle}
                          />
                        </td>

                        {/* Duração */}
                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                          <input
                            type="number"
                            min="0"
                            placeholder="—"
                            value={t.duracaoDias}
                            onChange={e => updateTarefa(t._key, 'duracaoDias', e.target.value)}
                            style={{ ...cellInputStyle, width: 72, textAlign: 'center' }}
                          />
                        </td>

                        {/* % Concluído */}
                        <td style={{ padding: '8px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              placeholder="0"
                              value={t.percentualConcluido}
                              onChange={e => updateTarefa(t._key, 'percentualConcluido', e.target.value)}
                              style={{ ...cellInputStyle, width: 60, textAlign: 'center' }}
                            />
                            {/* Barra de progresso inline */}
                            <div style={{ flex: 1, height: 6, background: 'var(--slate-200)', borderRadius: 3, overflow: 'hidden', minWidth: 48 }}>
                              <div style={{
                                height: '100%',
                                width: `${Math.min(100, Math.max(0, Number(t.percentualConcluido) || 0))}%`,
                                background: Number(t.percentualConcluido) >= 100
                                  ? 'var(--green-600)'
                                  : 'var(--purple-500)',
                                borderRadius: 3,
                                transition: 'width .2s',
                              }} />
                            </div>
                            <span style={{ fontSize: 11, color: 'var(--slate-500)', minWidth: 30, textAlign: 'right' }}>
                              {Number(t.percentualConcluido) || 0}%
                            </span>
                          </div>
                        </td>

                        {/* Excluir */}
                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => deleteTarefa(t)}
                            title="Remover tarefa"
                            style={{ color: 'var(--red-600)', padding: '4px 8px' }}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* ── Gantt CSS ── */}
                {showGantt && (
                  <div style={{ marginTop: 32 }}>
                    <div style={{
                      fontSize: 11, fontWeight: 600, color: 'var(--slate-500)',
                      letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 10,
                    }}>
                      Gantt — Linha do tempo
                    </div>

                    {/* Labels de data (início / fim) */}
                    <div style={{
                      display: 'flex', justifyContent: 'space-between',
                      fontSize: 11, color: 'var(--slate-400)', marginBottom: 4, paddingLeft: 192,
                    }}>
                      <span>{new Date(minMs).toLocaleDateString('pt-BR')}</span>
                      <span>{new Date(maxMs + 1000 * 60 * 60 * 24).toLocaleDateString('pt-BR')}</span>
                    </div>

                    <div style={{
                      background: 'var(--slate-50)',
                      border: '1px solid var(--slate-200)',
                      borderRadius: 8,
                      overflow: 'hidden',
                    }}>
                      {ganttRows.map((row, i) => {
                        const bar = calcBar(row, minMs, totalMs);
                        const pct = Math.min(100, Math.max(0, Number(row.percentualConcluido) || 0));
                        return (
                          <div
                            key={row._key}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              padding: '7px 12px',
                              borderBottom: i < ganttRows.length - 1 ? '1px solid var(--slate-200)' : 'none',
                              gap: 12,
                            }}
                          >
                            {/* Nome da tarefa */}
                            <div style={{
                              width: 180, flexShrink: 0,
                              fontSize: 12, color: 'var(--slate-700)',
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                              {row.nome || `Tarefa ${i + 1}`}
                            </div>

                            {/* Barra */}
                            <div style={{
                              flex: 1,
                              position: 'relative',
                              height: 22,
                              background: 'var(--slate-200)',
                              borderRadius: 4,
                            }}>
                              {/* Barra total */}
                              <div style={{
                                position: 'absolute',
                                top: 0, height: '100%',
                                left: bar.left,
                                width: bar.width,
                                background: 'var(--purple-400)',
                                borderRadius: 4,
                                overflow: 'hidden',
                              }}>
                                {/* Preenchimento de progresso */}
                                {pct > 0 && (
                                  <div style={{
                                    position: 'absolute',
                                    top: 0, left: 0,
                                    height: '100%',
                                    width: `${pct}%`,
                                    background: 'var(--purple-600)',
                                    borderRadius: '4px 0 0 4px',
                                  }} />
                                )}
                                {/* Label de % dentro da barra */}
                                {pct > 15 && (
                                  <div style={{
                                    position: 'absolute',
                                    top: '50%', left: '50%',
                                    transform: 'translate(-50%, -50%)',
                                    fontSize: 10, fontWeight: 700, color: 'white',
                                    whiteSpace: 'nowrap',
                                  }}>
                                    {pct}%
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
    </div>
  );
}

// ─── Estilos compartilhados ─────────────────────────────────

const selectStyle: React.CSSProperties = {
  padding: '8px 32px 8px 12px',
  border: '1.5px solid var(--slate-200)',
  borderRadius: 8,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--slate-700)',
  background: 'white',
  outline: 'none',
  cursor: 'pointer',
  appearance: 'none',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 10px center',
  minWidth: 240,
};

const cellInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '5px 8px',
  border: '1.5px solid transparent',
  borderRadius: 6,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--slate-800)',
  background: 'transparent',
  outline: 'none',
  transition: 'border-color .15s, background .15s',
};
