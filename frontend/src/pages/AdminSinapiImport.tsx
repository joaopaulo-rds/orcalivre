import React, { useState, useRef, useEffect } from 'react';
import { obterToken } from '../lib/auth';
import { API_BASE_URL, sinapiApi } from '../lib/api';
import type { VersaoSinapi, ImportarPacoteSinapiResultado } from '../types/sinapi';

const ANO_ATUAL = new Date().getFullYear();

const MESES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

type ModoImport = 'pacote' | 'xlsx';
type Etapa = 'insumos' | 'composicoes' | 'analitico';
type Estado = 'idle' | 'importando' | 'concluido' | 'erro';

interface ProgressoSSE {
  etapa: Etapa;
  percentual: number;
  mensagem: string;
}

const LABEL_ETAPA: Record<Etapa, string> = {
  insumos:      'Importando insumos e preços...',
  composicoes:  'Importando composições...',
  analitico:    'Importando analítico...',
};

export default function AdminSinapiImport() {
  const [modo, setModo] = useState<ModoImport>('pacote');

  const [mes, setMes]         = useState(new Date().getMonth() + 1);
  const [ano, setAno]         = useState(ANO_ATUAL);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [drag, setDrag]       = useState(false);

  const [estado, setEstado]       = useState<Estado>('idle');
  const [progresso, setProgresso] = useState<ProgressoSSE | null>(null);
  const [resultado, setResultado] = useState<ImportarPacoteSinapiResultado | null>(null);
  const [erroMsg, setErroMsg]     = useState('');

  const [versoes, setVersoes]                     = useState<VersaoSinapi[]>([]);
  const [carregandoVersoes, setCarregandoVersoes] = useState(false);
  const [ativandoId, setAtivandoId]               = useState<string | null>(null);
  const [feedbackVersao, setFeedbackVersao]       = useState<{ tipo: 'ok' | 'erro'; msg: string } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  async function carregarVersoes() {
    setCarregandoVersoes(true);
    try {
      const data = await sinapiApi.versoes();
      setVersoes(data);
    } catch { /* silencioso */ } finally {
      setCarregandoVersoes(false);
    }
  }

  useEffect(() => { carregarVersoes(); }, []);

  function trocarModo(novoModo: ModoImport) {
    if (estado === 'importando') return;
    setModo(novoModo);
    setArquivo(null);
    setErroMsg('');
    if (inputRef.current) inputRef.current.value = '';
  }

  // ── Upload do arquivo ──────────────────────────────────────
  function handleArquivo(f: File | null) {
    if (!f) return;
    if (modo === 'pacote') {
      if (!/\.(json|gz)$/i.test(f.name)) {
        setErroMsg('Selecione um pacote .json.gz ou .json gerado pelo conversor OrçaLivre.');
        return;
      }
    } else if (!/\.(xlsx|xls)$/i.test(f.name)) {
      setErroMsg('Apenas arquivos XLSX da Caixa são aceitos nesta aba.');
      return;
    }
    setErroMsg('');
    setArquivo(f);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDrag(false);
    handleArquivo(e.dataTransfer.files[0] ?? null);
  }

  // ── Ativar versão inativa ──────────────────────────────────
  async function handleAtivarVersao(v: VersaoSinapi) {
    setAtivandoId(v.id);
    setFeedbackVersao(null);
    try {
      await sinapiApi.ativarVersao(v.id);
      const label = `${String(v.mesReferencia ?? 0).padStart(2, '0')}/${v.anoReferencia ?? ''}`;
      setFeedbackVersao({ tipo: 'ok', msg: `Versão ${label} ativada com sucesso.` });
      await carregarVersoes();
    } catch (err: unknown) {
      setFeedbackVersao({ tipo: 'erro', msg: (err as Error).message ?? 'Erro ao ativar versão.' });
    } finally {
      setAtivandoId(null);
    }
  }

  // ── Iniciar importação via SSE ─────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!arquivo) {
      setErroMsg(
        modo === 'pacote'
          ? 'Selecione um pacote .json.gz ou .json.'
          : 'Selecione um arquivo XLSX.'
      );
      return;
    }

    setEstado('importando');
    setProgresso({ etapa: 'insumos', percentual: 0, mensagem: 'Enviando arquivo...' });
    setResultado(null);
    setErroMsg('');

    const form = new FormData();
    form.append('arquivo', arquivo);
    if (modo === 'xlsx') {
      form.append('mes', String(mes));
      form.append('ano', String(ano));
    }

    const baseUrl = API_BASE_URL;
    const token   = obterToken();
    const endpoint = modo === 'pacote'
      ? `${baseUrl}/sinapi/importar-pacote?stream=true`
      : `${baseUrl}/sinapi/importar`;

    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: form,
      });

      if (!response.ok || !response.body) {
        const json = await response.json().catch(() => ({ error: 'Erro desconhecido' }));
        throw new Error(json.error ?? `HTTP ${response.status}`);
      }

      const reader  = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer    = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const partes = buffer.split('\n\n');
        buffer = partes.pop() ?? '';

        for (const parte of partes) {
          const eventoMatch = parte.match(/^event: (\w+)/m);
          const dataMatch   = parte.match(/^data: (.+)/m);
          if (!eventoMatch || !dataMatch) continue;

          const evento = eventoMatch[1];
          const dados  = JSON.parse(dataMatch[1]);

          if (evento === 'progresso') {
            setProgresso(dados as ProgressoSSE);
          } else if (evento === 'concluido') {
            setResultado(dados as ImportarPacoteSinapiResultado);
            setEstado('concluido');
            setArquivo(null);
            if (inputRef.current) inputRef.current.value = '';
            carregarVersoes();
          } else if (evento === 'erro') {
            setErroMsg((dados as { mensagem: string }).mensagem);
            setEstado('erro');
          }
        }
      }
    } catch (err: unknown) {
      setErroMsg((err as Error).message ?? 'Erro ao conectar com o servidor');
      setEstado('erro');
    }
  }

  const pct = progresso?.percentual ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      {/* ── Topbar padrão ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Administração</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Importar SINAPI</div>
        </div>
        <div className="topbar-actions">
          <span style={{ fontSize: 12, color: '#64748b' }}>Pacote .json.gz · Planilha Caixa</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 760, width: '100%' }}>
        <p style={{ fontSize: 13, color: '#64748b', marginBottom: 20 }}>
          Use um pacote pronto OrçaLivre (<code>.json.gz</code>) para importação rápida ou envie a planilha oficial XLSX da Caixa.
        </p>

      {/* ── Formulário com abas ── */}
      <div style={{
        background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
        marginBottom: 20, boxShadow: '0 1px 4px rgba(0,0,0,.04)', overflow: 'hidden',
      }}>
        {/* Abas */}
        <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', padding: '0 24px' }}>
          {([
            { id: 'pacote' as ModoImport, label: '📦 Pacote OrçaLivre (.json.gz)' },
            { id: 'xlsx'   as ModoImport, label: '📊 Planilha Caixa (.xlsx)' },
          ]).map(aba => {
            const ativa = modo === aba.id;
            return (
              <button
                key={aba.id}
                type="button"
                disabled={estado === 'importando'}
                onClick={() => trocarModo(aba.id)}
                style={{
                  padding: '14px 4px', marginRight: 24, marginBottom: -1,
                  background: 'none', border: 'none',
                  borderBottom: `2px solid ${ativa ? '#0588A6' : 'transparent'}`,
                  color: ativa ? '#025a6e' : '#64748b',
                  fontSize: 13, fontWeight: ativa ? 700 : 500,
                  cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                {aba.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Banner contextual */}
          {modo === 'pacote' ? (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: '12px 16px', borderRadius: 10,
              background: '#e8f7fa', border: '1px solid #bae6fd',
            }}>
              <span style={{ fontSize: 15, flexShrink: 0 }}>⚡</span>
              <span style={{ fontSize: 13, color: '#025a6e', lineHeight: 1.5 }}>
                <strong>Importação rápida e desacoplada:</strong> pacotes no formato aberto <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>orcalivre-sinapi</code> são gravados em lote em segundos no SQLite ou PostgreSQL, sem depender do layout da planilha da Caixa.
              </span>
            </div>
          ) : (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: '12px 16px', borderRadius: 10,
              background: '#fffbeb', border: '1px solid #fde68a',
            }}>
              <span style={{ fontSize: 15, flexShrink: 0 }}>⚠</span>
              <span style={{ fontSize: 13, color: '#92400e', lineHeight: 1.5 }}>
                <strong>Fluxo avançado:</strong> importa diretamente as abas <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>ISD</code>, <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>ICD</code>, <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>CSD</code>, <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>CCD</code> e <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>Analítico</code> da Caixa usando gravação em lote.
              </span>
            </div>
          )}

          {/* Mês + Ano (somente modo XLSX — no pacote vem no JSON) */}
          {modo === 'xlsx' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div>
                <label style={labelStyle}>Mês de referência</label>
                <select
                  value={mes}
                  onChange={e => setMes(Number(e.target.value))}
                  disabled={estado === 'importando'}
                  style={inputStyle}
                >
                  {MESES.map((m, i) => (
                    <option key={i + 1} value={i + 1}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Ano de referência</label>
                <input
                  type="number"
                  value={ano}
                  onChange={e => setAno(Number(e.target.value))}
                  min={2020}
                  max={ANO_ATUAL + 1}
                  disabled={estado === 'importando'}
                  style={inputStyle}
                />
              </div>
            </div>
          )}

          {/* Drag-and-drop */}
          <div>
            <label style={labelStyle}>
              {modo === 'pacote' ? 'Arquivo do Pacote (.json.gz ou .json)' : 'Planilha oficial Caixa (.xlsx)'}
            </label>
            <div
              onDragOver={e => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={handleDrop}
              onClick={() => estado !== 'importando' && inputRef.current?.click()}
              style={{
                border: `2px dashed ${drag ? '#0588A6' : arquivo ? '#36adc6' : '#cbd5e1'}`,
                borderRadius: 12, padding: '28px 20px', textAlign: 'center',
                cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                background: drag || arquivo ? '#e8f7fa' : '#f8fafc',
                transition: 'all 0.15s',
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 8 }}>{modo === 'pacote' ? '📦' : '📂'}</div>
              {arquivo ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#025a6e' }}>{arquivo.name}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    {(arquivo.size / 1024 / 1024).toFixed(2)} MB — clique para trocar
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#334155' }}>
                    Arraste o arquivo aqui ou clique para selecionar
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    {modo === 'pacote'
                      ? 'Arquivos .json.gz ou .json (até 100 MB)'
                      : 'Somente arquivos .xlsx ou .xls (até 50 MB)'}
                  </div>
                </>
              )}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={modo === 'pacote' ? '.json,.gz,application/json,application/gzip' : '.xlsx,.xls'}
              style={{ display: 'none' }}
              onChange={e => handleArquivo(e.target.files?.[0] ?? null)}
            />
          </div>

          {erroMsg && estado !== 'importando' && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 14px', borderRadius: 8, fontSize: 13,
              background: '#fef2f2', border: '1px solid #fca5a5', color: '#dc2626',
            }}>
              <span>⚠</span> {erroMsg}
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={estado === 'importando' || !arquivo}
              style={{
                padding: '11px 24px',
                background: estado === 'importando' || !arquivo ? '#6cc4d6' : '#025a6e',
                color: 'white', border: 'none', borderRadius: 9,
                fontSize: 14, fontWeight: 700,
                cursor: estado === 'importando' || !arquivo ? 'not-allowed' : 'pointer',
                transition: 'background 0.15s', fontFamily: "'DM Sans', sans-serif",
              }}
            >
              {estado === 'importando'
                ? '⏳ Importando...'
                : modo === 'pacote'
                  ? '▶ Importar Pacote SINAPI'
                  : '▶ Importar Planilha Caixa'}
            </button>
          </div>
        </form>
      </div>

      {/* ── Painel de progresso ── */}
      {(estado === 'importando' || estado === 'concluido' || estado === 'erro') && (
        <div style={{
          background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
          padding: 24, marginBottom: 20, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
        }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>
            {estado === 'concluido' ? 'Importação concluída!' :
             estado === 'erro'      ? 'Erro na importação' :
             'Progresso da importação'}
          </h2>

          {estado !== 'erro' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  {estado === 'concluido' ? 'Concluído' :
                   progresso ? LABEL_ETAPA[progresso.etapa] : ''}
                </span>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#025a6e' }}>
                  {estado === 'concluido' ? '100%' : `${pct}%`}
                </span>
              </div>
              <div style={{
                height: 10, borderRadius: 999, background: '#f1f5f9',
                overflow: 'hidden', marginBottom: 12,
              }}>
                <div style={{
                  height: '100%', borderRadius: 999,
                  background: estado === 'concluido' ? '#16a34a' : '#0588A6',
                  width: `${estado === 'concluido' ? 100 : pct}%`,
                  transition: 'width 0.3s ease',
                }} />
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                {(['insumos', 'composicoes', 'analitico'] as Etapa[]).map(etapa => {
                  const completa = estado === 'concluido' ||
                    (etapa === 'insumos'     && pct >= 35) ||
                    (etapa === 'composicoes' && pct >= 75) ||
                    (etapa === 'analitico'   && pct >= 100);
                  const ativa = progresso?.etapa === etapa && estado === 'importando';
                  return (
                    <div key={etapa} style={{
                      flex: 1, padding: '8px 10px', borderRadius: 8, fontSize: 11, fontWeight: 600,
                      textAlign: 'center',
                      background: completa ? '#f0fdf4' : ativa ? '#e8f7fa' : '#f8fafc',
                      color: completa ? '#15803d' : ativa ? '#025a6e' : '#94a3b8',
                      border: `1px solid ${completa ? '#bbf7d0' : ativa ? '#6cc4d6' : '#e2e8f0'}`,
                    }}>
                      {completa ? '✓ ' : ativa ? '⏳ ' : ''}
                      {etapa === 'insumos' ? 'Insumos' : etapa === 'composicoes' ? 'Composições' : 'Analítico'}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {estado === 'importando' && progresso && (
            <div style={{ fontSize: 12, color: '#64748b', fontFamily: "'DM Mono', monospace" }}>
              {progresso.mensagem}
            </div>
          )}

          {estado === 'concluido' && resultado && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
              {[
                { label: 'Referência', valor: `${String(resultado.mes).padStart(2, '0')}/${resultado.ano}` },
                { label: 'Insumos', valor: resultado.totalInsumos.toLocaleString('pt-BR') },
                { label: 'Composições', valor: resultado.totalComposicoes.toLocaleString('pt-BR') },
                { label: 'Preços', valor: (resultado.totalPrecos ?? 0).toLocaleString('pt-BR') },
                { label: 'Tempo', valor: `${((resultado.duracaoMs ?? 0) / 1000).toFixed(1)}s` },
              ].map(item => (
                <div key={item.label} style={{
                  padding: '12px 10px', borderRadius: 10,
                  background: '#f0fdf4', border: '1px solid #bbf7d0',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#15803d' }}>{item.valor}</div>
                  <div style={{ fontSize: 11, color: '#166534', marginTop: 2 }}>{item.label}</div>
                </div>
              ))}
            </div>
          )}

          {estado === 'erro' && (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: 8,
              padding: '12px 14px', borderRadius: 8, fontSize: 13,
              background: '#fef2f2', border: '1px solid #fca5a5', color: '#dc2626',
            }}>
              <span style={{ flexShrink: 0 }}>⚠</span>
              <div>
                <strong>Falha na importação:</strong> {erroMsg}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Versões importadas ── */}
      <div style={{
        background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
        padding: 24, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', margin: 0 }}>
            Versões SINAPI importadas
          </h2>
          <button
            onClick={carregarVersoes}
            disabled={carregandoVersoes}
            style={{
              padding: '4px 12px', borderRadius: 7,
              border: '1px solid #e2e8f0', background: '#f8fafc',
              color: '#64748b', fontSize: 12, fontWeight: 600,
              cursor: carregandoVersoes ? 'not-allowed' : 'pointer',
            }}
          >
            {carregandoVersoes ? '⏳' : '↺'} Atualizar
          </button>
        </div>

        {feedbackVersao && (
          <div style={{
            padding: '9px 12px', borderRadius: 8, fontSize: 12, marginBottom: 12,
            background: feedbackVersao.tipo === 'ok' ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${feedbackVersao.tipo === 'ok' ? '#bbf7d0' : '#fca5a5'}`,
            color: feedbackVersao.tipo === 'ok' ? '#15803d' : '#dc2626',
          }}>
            {feedbackVersao.msg}
          </div>
        )}

        {carregandoVersoes && versoes.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: '#94a3b8', fontSize: 13 }}>
            Carregando...
          </div>
        ) : versoes.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: '#94a3b8', fontSize: 13 }}>
            Nenhuma versão importada ainda.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  {['Versão', 'Importado em', 'Insumos', 'Composições', 'Status', 'Ação'].map(h => (
                    <th key={h} style={{
                      padding: '8px 12px', textAlign: 'left',
                      fontSize: 11, fontWeight: 600, color: '#94a3b8',
                      textTransform: 'uppercase', letterSpacing: 0.4,
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {versoes.map(v => {
                  const mesLabel = v.mesReferencia ? String(v.mesReferencia).padStart(2, '0') : '??';
                  const anoLabel = v.anoReferencia ?? '????';
                  const data = new Date(v.executadoEm).toLocaleString('pt-BR', {
                    day: '2-digit', month: '2-digit', year: '2-digit',
                    hour: '2-digit', minute: '2-digit',
                  });
                  return (
                    <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                        {mesLabel}/{anoLabel}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#64748b' }}>{data}</td>
                      <td style={{ padding: '10px 12px', color: '#334155' }}>
                        {v.totalInsumos != null ? v.totalInsumos.toLocaleString('pt-BR') : '—'}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#334155' }}>
                        {v.totalComposicoes != null ? v.totalComposicoes.toLocaleString('pt-BR') : '—'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {v.ativa ? (
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                            background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0',
                          }}>
                            ● Ativa
                          </span>
                        ) : (
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600,
                            background: '#f8fafc', color: '#94a3b8', border: '1px solid #e2e8f0',
                          }}>
                            ○ Inativa
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {!v.ativa && v.status === 'SUCESSO' ? (
                          <button
                            type="button"
                            disabled={ativandoId !== null}
                            onClick={() => handleAtivarVersao(v)}
                            style={{
                              padding: '4px 10px', borderRadius: 6,
                              border: '1px solid #0588A6', background: '#e8f7fa',
                              color: '#025a6e', fontSize: 11, fontWeight: 700,
                              cursor: ativandoId !== null ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {ativandoId === v.id ? 'Ativando...' : 'Ativar'}
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: '#cbd5e1' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6,
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px',
  border: '1.5px solid #d1d5db', borderRadius: 9,
  fontSize: 14, color: '#111827', outline: 'none',
  boxSizing: 'border-box', fontFamily: "'DM Sans', sans-serif",
  background: 'white',
};
