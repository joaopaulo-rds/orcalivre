import React, { useState, useRef, useEffect } from 'react';
import { obterToken } from '../lib/auth';
import { sinapiApi } from '../lib/api';
import type { VersaoSinapi } from '../types/sinapi';

const ANO_ATUAL = new Date().getFullYear();

const MESES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

type Etapa = 'insumos' | 'composicoes' | 'analitico';
type Estado = 'idle' | 'importando' | 'concluido' | 'erro';

interface ProgressoSSE {
  etapa: Etapa;
  percentual: number;
  mensagem: string;
}

interface ConcluiidoSSE {
  totalInsumos: number;
  totalComposicoes: number;
  totalAnalitico: number;
}

const LABEL_ETAPA: Record<Etapa, string> = {
  insumos:      'Importando insumos...',
  composicoes:  'Importando composições...',
  analitico:    'Importando analítico...',
};

export default function AdminSinapiImport() {
  const [mes, setMes]       = useState(new Date().getMonth() + 1);
  const [ano, setAno]       = useState(ANO_ATUAL);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [drag, setDrag]     = useState(false);

  const [estado, setEstado]         = useState<Estado>('idle');
  const [progresso, setProgresso]   = useState<ProgressoSSE | null>(null);
  const [resultado, setResultado]   = useState<ConcluiidoSSE | null>(null);
  const [erroMsg, setErroMsg]       = useState('');

  const [versoes, setVersoes]               = useState<VersaoSinapi[]>([]);
  const [carregandoVersoes, setCarregandoVersoes] = useState(false);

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

  // ── Upload do arquivo ──────────────────────────────────────
  function handleArquivo(f: File | null) {
    if (!f) return;
    if (!f.name.match(/\.(xlsx|xls)$/i)) {
      setErroMsg('Apenas arquivos XLSX são aceitos.');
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

  // ── Iniciar importação ─────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!arquivo) { setErroMsg('Selecione um arquivo XLSX.'); return; }

    setEstado('importando');
    setProgresso({ etapa: 'insumos', percentual: 0, mensagem: 'Enviando arquivo...' });
    setResultado(null);
    setErroMsg('');

    const form = new FormData();
    form.append('arquivo', arquivo);
    form.append('mes', String(mes));
    form.append('ano', String(ano));

    const baseUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3001/api';
    const token   = obterToken();

    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(`${baseUrl}/sinapi/importar`, {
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
            setResultado(dados as ConcluiidoSSE);
            setEstado('concluido');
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
    <div style={{ padding: '32px 28px', maxWidth: 640, fontFamily: "'DM Sans', sans-serif" }}>

      {/* ── Cabeçalho ── */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#1e1b4b', margin: 0, letterSpacing: -0.5 }}>
          Importar Base SINAPI
        </h1>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
          Faça upload do arquivo XLSX oficial da Caixa Econômica Federal.
        </p>
      </div>

      {/* ── Aviso de tempo ── */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', gap: 10,
        padding: '12px 16px', borderRadius: 10, marginBottom: 24,
        background: '#fffbeb', border: '1px solid #fde68a',
      }}>
        <span style={{ fontSize: 16, flexShrink: 0 }}>⚠</span>
        <span style={{ fontSize: 13, color: '#92400e', lineHeight: 1.5 }}>
          <strong>A importação pode levar até 2 horas.</strong> Não feche esta página enquanto o processo estiver em andamento.
        </span>
      </div>

      {/* ── Formulário ── */}
      <div style={{
        background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
        padding: 24, marginBottom: 20, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
      }}>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Mês + Ano */}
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

          {/* Drag-and-drop */}
          <div>
            <label style={labelStyle}>Arquivo XLSX</label>
            <div
              onDragOver={e => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={handleDrop}
              onClick={() => estado !== 'importando' && inputRef.current?.click()}
              style={{
                border: `2px dashed ${drag ? '#0588A6' : arquivo ? '#36adc6' : '#cbd5e1'}`,
                borderRadius: 12, padding: '28px 20px', textAlign: 'center',
                cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                background: drag ? '#e8f7fa' : arquivo ? '#faf5ff' : '#f8fafc',
                transition: 'all 0.15s',
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 8 }}>📂</div>
              {arquivo ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#025a6e' }}>{arquivo.name}</div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    {(arquivo.size / 1024 / 1024).toFixed(1)} MB — clique para trocar
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#334155' }}>
                    Arraste o arquivo aqui ou clique para selecionar
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    Somente arquivos .xlsx (até 500 MB)
                  </div>
                </>
              )}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls"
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
                background: estado === 'importando' || !arquivo ? '#36adc6' : '#025a6e',
                color: 'white', border: 'none', borderRadius: 9,
                fontSize: 14, fontWeight: 700,
                cursor: estado === 'importando' || !arquivo ? 'not-allowed' : 'pointer',
                transition: 'background 0.15s', fontFamily: "'DM Sans', sans-serif",
              }}
            >
              {estado === 'importando' ? '⏳ Importando...' : '▶ Iniciar Importação'}
            </button>
          </div>
        </form>
      </div>

      {/* ── Versões importadas ── */}
      <div style={{
        background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
        padding: 24, marginBottom: 20, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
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
                  {['Versão', 'Importado em', 'Total insumos', 'Total composições', 'Status'].map(h => (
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
                  const mes  = v.mesReferencia ? String(v.mesReferencia).padStart(2, '0') : '??';
                  const ano  = v.anoReferencia ?? '????';
                  const data = new Date(v.executadoEm).toLocaleString('pt-BR', {
                    day: '2-digit', month: '2-digit', year: '2-digit',
                    hour: '2-digit', minute: '2-digit',
                  });
                  return (
                    <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                        {mes}/{ano}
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Painel de progresso ── */}
      {(estado === 'importando' || estado === 'concluido' || estado === 'erro') && (
        <div style={{
          background: 'white', borderRadius: 16, border: '1px solid #e2e8f0',
          padding: 24, boxShadow: '0 1px 4px rgba(0,0,0,.04)',
        }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>
            {estado === 'concluido' ? 'Importação concluída!' :
             estado === 'erro'      ? 'Erro na importação' :
             'Progresso da importação'}
          </h2>

          {/* Barra de progresso */}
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
                  transition: 'width 0.4s ease',
                }} />
              </div>

              {/* Indicadores de etapa */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                {(['insumos', 'composicoes', 'analitico'] as Etapa[]).map(etapa => {
                  const completa = estado === 'concluido' ||
                    (etapa === 'insumos'     && pct > 30) ||
                    (etapa === 'composicoes' && pct > 70) ||
                    (etapa === 'analitico'   && pct >= 100)
                  const ativa = progresso?.etapa === etapa && estado === 'importando'
                  return (
                    <div key={etapa} style={{
                      flex: 1, padding: '8px 10px', borderRadius: 8, fontSize: 11, fontWeight: 600,
                      textAlign: 'center',
                      background: completa ? '#f0fdf4' : ativa ? '#e8f7fa' : '#f8fafc',
                      color: completa ? '#15803d' : ativa ? '#025a6e' : '#94a3b8',
                      border: `1px solid ${completa ? '#bbf7d0' : ativa ? '#ddd6fe' : '#e2e8f0'}`,
                    }}>
                      {completa ? '✓ ' : ativa ? '⏳ ' : ''}
                      {etapa === 'insumos' ? 'Insumos' : etapa === 'composicoes' ? 'Composições' : 'Analítico'}
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* Mensagem de detalhe */}
          {estado === 'importando' && progresso && (
            <div style={{ fontSize: 12, color: '#64748b', fontFamily: "'DM Mono', monospace" }}>
              {progresso.mensagem}
            </div>
          )}

          {/* Resultado de sucesso */}
          {estado === 'concluido' && resultado && (
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12,
            }}>
              {[
                { label: 'Insumos',      valor: resultado.totalInsumos.toLocaleString('pt-BR') },
                { label: 'Composições',  valor: resultado.totalComposicoes.toLocaleString('pt-BR') },
                { label: 'Itens analítico', valor: resultado.totalAnalitico.toLocaleString('pt-BR') },
              ].map(item => (
                <div key={item.label} style={{
                  padding: '12px 14px', borderRadius: 10,
                  background: '#f0fdf4', border: '1px solid #bbf7d0',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#15803d' }}>{item.valor}</div>
                  <div style={{ fontSize: 11, color: '#166534', marginTop: 2 }}>{item.label}</div>
                </div>
              ))}
            </div>
          )}

          {/* Erro */}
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
