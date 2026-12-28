import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { obterToken } from '../lib/auth';
import { API_BASE_URL, sinapiApi } from '../lib/api';
import type {
  VersaoSinapi,
  ImportarPacoteSinapiResultado,
  ReleaseSinapiItem,
} from '../types/sinapi';

const ANO_ATUAL = new Date().getFullYear();

const MESES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

type ModoImport = 'pacote' | 'xlsx';
type Etapa = 'baixando' | 'validando' | 'extraindo' | 'insumos' | 'composicoes' | 'analitico';
type Estado = 'idle' | 'importando' | 'concluido' | 'erro';

interface ProgressoSSE {
  etapa: Etapa;
  percentual: number;
  mensagem: string;
}

const LABEL_ETAPA: Record<Etapa, string> = {
  baixando:    'Baixando pacote das Releases do GitHub...',
  validando:   'Validando integridade do pacote...',
  extraindo:   'Extraindo planilha do arquivo ZIP...',
  insumos:     'Importando insumos e preços...',
  composicoes: 'Importando composições...',
  analitico:   'Importando analítico...',
};

function fmtTamanhoMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} MB`;
}

function fmtMesAno(mes: number | null | undefined, ano: number | null | undefined): string {
  if (!mes || !ano) return '—';
  const nome = MESES[mes - 1] ?? String(mes).padStart(2, '0');
  return `${nome}/${ano}`;
}

function inferirMesAnoNomeArquivo(nome: string): { mes: number | null; ano: number | null } {
  const m1 = nome.match(/(?:^|[^0-9])(20\d{2})[\s_-](0?[1-9]|1[0-2])(?:[^0-9]|$)/);
  if (m1) return { ano: parseInt(m1[1], 10), mes: parseInt(m1[2], 10) };
  const m2 = nome.match(/(?:^|[^0-9])(0?[1-9]|1[0-2])[\s_-](20\d{2})(?:[^0-9]|$)/);
  if (m2) return { mes: parseInt(m2[1], 10), ano: parseInt(m2[2], 10) };
  const m3 = nome.match(/(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(?:[^0-9]|$)/);
  if (m3) return { ano: parseInt(m3[1], 10), mes: parseInt(m3[2], 10) };
  return { mes: null, ano: null };
}

function baixarBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function AdminSinapiImport() {
  const queryClient = useQueryClient();
  const [modo, setModo] = useState<ModoImport>('pacote');

  const [mes, setMes]         = useState(new Date().getMonth() + 1);
  const [ano, setAno]         = useState(ANO_ATUAL);
  const [refInferida, setRefInferida] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [drag, setDrag]       = useState(false);

  const [estado, setEstado]       = useState<Estado>('idle');
  const [progresso, setProgresso] = useState<ProgressoSSE | null>(null);
  const [resultado, setResultado] = useState<ImportarPacoteSinapiResultado | null>(null);
  const [erroMsg, setErroMsg]     = useState('');

  const [versoes, setVersoes]                     = useState<VersaoSinapi[]>([]);
  const [carregandoVersoes, setCarregandoVersoes] = useState(false);
  const [ativandoId, setAtivandoId]               = useState<string | null>(null);
  const [exportandoId, setExportandoId]           = useState<string | null>(null);
  const [feedbackVersao, setFeedbackVersao]       = useState<{ tipo: 'ok' | 'erro'; msg: string } | null>(null);

  // Estado do painel de Releases do GitHub
  const [releases, setReleases]                   = useState<ReleaseSinapiItem[]>([]);
  const [versaoInstalada, setVersaoInstalada]     = useState<{ mes: number | null; ano: number | null } | null>(null);
  const [carregandoReleases, setCarregandoReleases] = useState(false);
  const [erroReleases, setErroReleases]           = useState<string | null>(null);
  const [mostrarAnteriores, setMostrarAnteriores] = useState(false);
  const [baixandoUrl, setBaixandoUrl]             = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const carregarVersoes = useCallback(async () => {
    setCarregandoVersoes(true);
    try {
      const data = await sinapiApi.versoes();
      setVersoes(data);
    } catch { /* silencioso */ } finally {
      setCarregandoVersoes(false);
    }
  }, []);

  const carregarReleases = useCallback(async (refresh = false) => {
    setCarregandoReleases(true);
    setErroReleases(null);
    try {
      const data = await sinapiApi.releasesDisponiveis(refresh);
      setReleases(data.releases ?? []);
      setVersaoInstalada(data.versaoInstalada ?? null);
    } catch (err: unknown) {
      setReleases([]);
      setErroReleases(
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar as Releases do GitHub. Você ainda pode importar um arquivo localmente abaixo.'
      );
    } finally {
      setCarregandoReleases(false);
    }
  }, []);

  useEffect(() => {
    carregarVersoes();
    carregarReleases(false);
  }, [carregarVersoes, carregarReleases]);

  function invalidarQueriesSinapi() {
    queryClient.invalidateQueries({ queryKey: ['sinapi'] });
  }

  function trocarModo(novoModo: ModoImport) {
    if (estado === 'importando') return;
    setModo(novoModo);
    setArquivo(null);
    setRefInferida(null);
    setErroMsg('');
    if (inputRef.current) inputRef.current.value = '';
  }

  // ── Upload do arquivo ──────────────────────────────────────
  function handleArquivo(f: File | null) {
    if (!f) return;
    if (modo === 'pacote') {
      if (!/\.(json|gz)$/i.test(f.name)) {
        setErroMsg('Selecione um pacote .json.gz ou .json gerado pelo OrçaLivre.');
        return;
      }
      setRefInferida(null);
    } else {
      if (!/\.(zip|xlsx|xls)$/i.test(f.name)) {
        setErroMsg('Aceitos apenas arquivos .zip, .xlsx ou .xls da Caixa.');
        return;
      }
      const inf = inferirMesAnoNomeArquivo(f.name);
      if (inf.mes && inf.ano) {
        setMes(inf.mes);
        setAno(inf.ano);
        setRefInferida(`Referência detectada automaticamente pelo nome do arquivo: ${fmtMesAno(inf.mes, inf.ano)}`);
      } else {
        setRefInferida(null);
      }
    }
    setErroMsg('');
    setArquivo(f);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDrag(false);
    handleArquivo(e.dataTransfer.files[0] ?? null);
  }

  // ── Consumidor genérico SSE ────────────────────────────────
  async function consumirSSE(response: Response) {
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
          setRefInferida(null);
          if (inputRef.current) inputRef.current.value = '';
          invalidarQueriesSinapi();
          carregarVersoes();
          carregarReleases(false);
        } else if (evento === 'erro') {
          setErroMsg((dados as { mensagem: string }).mensagem);
          setEstado('erro');
        }
      }
    }
  }

  // ── Baixar e importar das Releases do GitHub (SSE) ─────────
  async function handleBaixarGithub(release: ReleaseSinapiItem) {
    if (estado === 'importando') return;

    setEstado('importando');
    setBaixandoUrl(release.downloadUrl);
    setProgresso({
      etapa: 'baixando',
      percentual: 1,
      mensagem: `Iniciando download de ${release.nome}...`,
    });
    setResultado(null);
    setErroMsg('');

    try {
      const token = obterToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const response = await fetch(`${API_BASE_URL}/sinapi/importar-github`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ downloadUrl: release.downloadUrl }),
      });

      await consumirSSE(response);
    } catch (err: unknown) {
      setErroMsg((err as Error).message ?? 'Erro ao baixar pacote SINAPI do GitHub.');
      setEstado('erro');
    } finally {
      setBaixandoUrl(null);
    }
  }

  // ── Ativar versão inativa ──────────────────────────────────
  async function handleAtivarVersao(v: VersaoSinapi) {
    setAtivandoId(v.id);
    setFeedbackVersao(null);
    try {
      await sinapiApi.ativarVersao(v.id);
      const label = `${String(v.mesReferencia ?? 0).padStart(2, '0')}/${v.anoReferencia ?? ''}`;
      setFeedbackVersao({ tipo: 'ok', msg: `Versão ${label} ativada com sucesso.` });
      invalidarQueriesSinapi();
      await carregarVersoes();
      await carregarReleases(false);
    } catch (err: unknown) {
      setFeedbackVersao({ tipo: 'erro', msg: (err as Error).message ?? 'Erro ao ativar versão.' });
    } finally {
      setAtivandoId(null);
    }
  }

  // ── Exportar pacote pronto localmente (.json.gz) ───────────
  async function handleExportarPacote(v: VersaoSinapi) {
    setExportandoId(v.id);
    setFeedbackVersao(null);
    try {
      const { blob, filename } = await sinapiApi.exportarPacote(v.id);
      const nomeFallback = `orcalivre-sinapi-${v.anoReferencia ?? ANO_ATUAL}-${String(v.mesReferencia ?? 1).padStart(2, '0')}.json.gz`;
      const finalName = filename || nomeFallback;
      baixarBlob(blob, finalName);
      setFeedbackVersao({
        tipo: 'ok',
        msg: `Pacote "${finalName}" salvo localmente na sua pasta de downloads.`,
      });
    } catch (err: unknown) {
      setFeedbackVersao({
        tipo: 'erro',
        msg: (err as Error).message ?? 'Erro ao exportar pacote SINAPI.',
      });
    } finally {
      setExportandoId(null);
    }
  }

  // ── Iniciar importação via upload (SSE) ────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!arquivo) {
      setErroMsg(
        modo === 'pacote'
          ? 'Selecione um pacote .json.gz ou .json.'
          : 'Selecione um arquivo .zip, .xlsx ou .xls da Caixa.'
      );
      return;
    }

    setEstado('importando');
    setProgresso({
      etapa: arquivo.name.toLowerCase().endsWith('.zip') ? 'extraindo' : 'insumos',
      percentual: 0,
      mensagem: 'Enviando arquivo...',
    });
    setResultado(null);
    setErroMsg('');

    const form = new FormData();
    form.append('arquivo', arquivo);
    if (modo === 'xlsx') {
      form.append('mes', String(mes));
      form.append('ano', String(ano));
    }

    const token = obterToken();
    const endpoint = modo === 'pacote'
      ? `${API_BASE_URL}/sinapi/importar-pacote?stream=true`
      : `${API_BASE_URL}/sinapi/importar`;

    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: form,
      });

      await consumirSSE(response);
    } catch (err: unknown) {
      setErroMsg((err as Error).message ?? 'Erro ao conectar com o servidor');
      setEstado('erro');
    }
  }

  const pct = progresso?.percentual ?? 0;
  const maisRecente = releases[0] ?? null;
  const anteriores = releases.slice(1);
  const ativaLocal = versaoInstalada ?? (() => {
    const v = versoes.find(item => item.ativa);
    return v ? { mes: v.mesReferencia, ano: v.anoReferencia } : null;
  })();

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
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>GitHub Releases · .json.gz · .zip/.xlsx Caixa</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 1024, margin: '0 auto', width: '100%' }}>
        {/* ── Card principal em destaque — Releases do GitHub ── */}
        <div style={{
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid var(--info-border)',
          marginBottom: 22,
          background: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-card)',
        }}>
          <div style={{
            padding: '18px 22px',
            background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
            color: 'white',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.7, opacity: 0.85, marginBottom: 3 }}>
                Atualização Automática · Sem Terminal
              </div>
              <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                Baixar SINAPI das Releases do GitHub
              </h2>
            </div>
            <button
              type="button"
              onClick={() => carregarReleases(true)}
              disabled={carregandoReleases || estado === 'importando'}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.4)',
                background: 'rgba(255,255,255,0.14)',
                color: 'white',
                fontSize: 12,
                fontWeight: 600,
                cursor: carregandoReleases || estado === 'importando' ? 'not-allowed' : 'pointer',
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              {carregandoReleases ? 'Verificando...' : '↺ Verificar'}
            </button>
          </div>

          <div style={{ padding: '20px 22px' }}>
            {carregandoReleases && releases.length === 0 && !erroReleases ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Consultando versões disponíveis no GitHub...
              </div>
            ) : erroReleases ? (
              <div style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--amber-bg)',
                border: '1px solid var(--amber-border)',
                color: 'var(--amber-text)',
                fontSize: 13,
                lineHeight: 1.5,
              }}>
                <strong>Modo offline ou indisponível:</strong> {erroReleases}
                <div style={{ marginTop: 4, fontSize: 12, opacity: 0.9 }}>
                  Você continua podendo importar um pacote <code>.json.gz</code> ou arquivo <code>.zip/.xlsx</code> da Caixa manualmente abaixo.
                </div>
              </div>
            ) : !maisRecente ? (
              <div style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-secondary)',
                fontSize: 13,
              }}>
                Nenhum pacote SINAPI foi encontrado nas Releases públicas do GitHub no momento. Use o upload manual abaixo ou tente verificar novamente mais tarde.
              </div>
            ) : (
              <>
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                        Disponível no GitHub
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-brand-strong)', marginTop: 2 }}>
                        {fmtMesAno(maisRecente.mes, maisRecente.ano)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {fmtTamanhoMB(maisRecente.tamanhoBytes)} · Release <code>{maisRecente.tag}</code>
                      </div>
                    </div>

                    <div style={{ width: 1, height: 42, background: 'var(--border-color)' }} />

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                        Instalada neste PC
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: ativaLocal ? 'var(--green-text)' : 'var(--text-faint)', marginTop: 3 }}>
                        {ativaLocal ? fmtMesAno(ativaLocal.mes, ativaLocal.ano) : 'Nenhuma ainda'}
                      </div>
                      {maisRecente.jaImportada && (
                        <span style={{
                          display: 'inline-block',
                          marginTop: 3,
                          padding: '1px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 600,
                          background: 'var(--green-bg)',
                          color: 'var(--green-text)',
                          border: '1px solid var(--green-border)',
                        }}>
                          ✓ Já importada
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={estado === 'importando'}
                    onClick={() => handleBaixarGithub(maisRecente)}
                    style={{
                      padding: '12px 22px',
                      borderRadius: 10,
                      border: 'none',
                      background: estado === 'importando' ? '#6cc4d6' : '#0588A6',
                      color: 'white',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                      whiteSpace: 'nowrap',
                      fontFamily: "'DM Sans', sans-serif",
                      transition: 'background 0.15s',
                    }}
                    onMouseEnter={e => {
                      if (estado !== 'importando') e.currentTarget.style.background = '#025a6e';
                    }}
                    onMouseLeave={e => {
                      if (estado !== 'importando') e.currentTarget.style.background = '#0588A6';
                    }}
                  >
                    {baixandoUrl === maisRecente.downloadUrl
                      ? '⏳ Baixando e importando...'
                      : maisRecente.jaImportada
                        ? '↺ Rebaixar SINAPI mais recente'
                        : '↓ Baixar SINAPI mais recente'}
                  </button>
                </div>

                {anteriores.length > 0 && (
                  <div style={{ marginTop: 14, borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                    <button
                      type="button"
                      onClick={() => setMostrarAnteriores(prev => !prev)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: 'var(--text-brand)',
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontFamily: "'DM Sans', sans-serif",
                      }}
                    >
                      {mostrarAnteriores ? '▾' : '▸'} Versões anteriores disponíveis ({anteriores.length})
                    </button>

                    {mostrarAnteriores && (
                      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {anteriores.map(rel => (
                          <div
                            key={rel.downloadUrl}
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '8px 12px',
                              borderRadius: 8,
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border-color)',
                              fontSize: 13,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <strong style={{ color: 'var(--text-primary)' }}>{fmtMesAno(rel.mes, rel.ano)}</strong>
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {fmtTamanhoMB(rel.tamanhoBytes)} · {rel.tag}
                              </span>
                              {rel.jaImportada && (
                                <span style={{
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  background: 'var(--green-bg)',
                                  color: 'var(--green-text)',
                                  border: '1px solid var(--green-border)',
                                }}>
                                  Instalada
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={estado === 'importando'}
                              onClick={() => handleBaixarGithub(rel)}
                              style={{
                                padding: '5px 12px',
                                borderRadius: 7,
                                border: '1px solid var(--text-brand)',
                                background: 'var(--bg-surface)',
                                color: 'var(--text-brand-strong)',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                                fontFamily: "'DM Sans', sans-serif",
                              }}
                            >
                              {baixandoUrl === rel.downloadUrl ? 'Baixando...' : 'Baixar'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* ── Painel de progresso SSE (logo abaixo do card principal) ── */}
        {(estado === 'importando' || estado === 'concluido' || estado === 'erro') && (
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
            padding: 22, marginBottom: 22, boxShadow: 'var(--shadow-card)',
          }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 14px 0' }}>
              {estado === 'concluido' ? 'Importação concluída!' :
               estado === 'erro'      ? 'Erro na importação' :
               'Progresso da importação'}
            </h2>

            {estado !== 'erro' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {estado === 'concluido' ? 'Concluído' :
                     progresso ? LABEL_ETAPA[progresso.etapa] ?? progresso.mensagem : ''}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-brand)' }}>
                    {estado === 'concluido' ? '100%' : `${pct}%`}
                  </span>
                </div>
                <div style={{
                  height: 10, borderRadius: 999, background: 'var(--bg-subtle)',
                  overflow: 'hidden', marginBottom: 12,
                }}>
                  <div style={{
                    height: '100%', borderRadius: 999,
                    background: estado === 'concluido' ? '#16a34a' : '#0588A6',
                    width: `${estado === 'concluido' ? 100 : pct}%`,
                    transition: 'width 0.3s ease',
                  }} />
                </div>

                <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                  {(['baixando', 'insumos', 'composicoes', 'analitico'] as Etapa[]).map(etapa => {
                    const completa = estado === 'concluido' ||
                      (etapa === 'baixando'    && pct >= 15) ||
                      (etapa === 'insumos'     && pct >= 45) ||
                      (etapa === 'composicoes' && pct >= 78) ||
                      (etapa === 'analitico'   && pct >= 100);
                    const ativa = (
                      progresso?.etapa === etapa ||
                      (etapa === 'baixando' && (progresso?.etapa === 'validando' || progresso?.etapa === 'extraindo'))
                    ) && estado === 'importando';
                    const rotulo = etapa === 'baixando' ? 'Download / Preparo'
                      : etapa === 'insumos' ? 'Insumos'
                      : etapa === 'composicoes' ? 'Composições'
                      : 'Analítico';
                    return (
                      <div key={etapa} style={{
                        flex: 1, minWidth: 110, padding: '8px 10px', borderRadius: 8, fontSize: 11, fontWeight: 600,
                        textAlign: 'center',
                        background: completa ? 'var(--green-bg)' : ativa ? 'var(--info-bg)' : 'var(--bg-subtle)',
                        color: completa ? 'var(--green-text)' : ativa ? 'var(--info-text)' : 'var(--text-faint)',
                        border: `1px solid ${completa ? 'var(--green-border)' : ativa ? 'var(--info-border)' : 'var(--border-color)'}`,
                      }}>
                        {completa ? '✓ ' : ativa ? '⏳ ' : ''}
                        {rotulo}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {estado === 'importando' && progresso && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: "'DM Mono', monospace" }}>
                {progresso.mensagem}
              </div>
            )}

            {estado === 'concluido' && resultado && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                {[
                  { label: 'Referência', valor: `${String(resultado.mes).padStart(2, '0')}/${resultado.ano}` },
                  { label: 'Insumos', valor: resultado.totalInsumos.toLocaleString('pt-BR') },
                  { label: 'Composições', valor: resultado.totalComposicoes.toLocaleString('pt-BR') },
                  { label: 'Preços', valor: (resultado.totalPrecos ?? 0).toLocaleString('pt-BR') },
                  { label: 'Tempo', valor: `${((resultado.duracaoMs ?? 0) / 1000).toFixed(1)}s` },
                ].map(item => (
                  <div key={item.label} style={{
                    padding: '12px 10px', borderRadius: 10,
                    background: 'var(--green-bg)', border: '1px solid var(--green-border)',
                    textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--green-text)' }}>{item.valor}</div>
                    <div style={{ fontSize: 11, color: 'var(--green-text)', opacity: 0.9, marginTop: 2 }}>{item.label}</div>
                  </div>
                ))}
              </div>
            )}

            {estado === 'erro' && (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 8,
                padding: '12px 14px', borderRadius: 8, fontSize: 13,
                background: 'var(--red-bg)', border: '1px solid var(--red-border)', color: 'var(--red-text)',
              }}>
                <span style={{ flexShrink: 0 }}>⚠</span>
                <div>
                  <strong>Falha na importação:</strong> {erroMsg}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Formulário manual com abas ── */}
        <div style={{
          background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
          marginBottom: 22, boxShadow: 'var(--shadow-card)', overflow: 'hidden',
        }}>
          {/* Abas */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', padding: '0 24px', flexWrap: 'wrap' }}>
            {([
              { id: 'pacote' as ModoImport, label: 'Pacote Local (.json.gz)' },
              { id: 'xlsx'   as ModoImport, label: 'Planilha Caixa (.zip / .xlsx)' },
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
                    color: ativa ? 'var(--text-brand-strong)' : 'var(--text-muted)',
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
            {modo === 'pacote' ? (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                padding: '12px 16px', borderRadius: 10,
                background: 'var(--info-bg)', border: '1px solid var(--info-border)',
              }}>
                <span style={{ fontSize: 13, color: 'var(--info-text)', lineHeight: 1.5 }}>
                  <strong>Importação local offline:</strong> selecione um pacote no formato aberto <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>orcalivre-sinapi</code> (<code>.json.gz</code> ou <code>.json</code>) para gravar em lote em segundos no SQLite ou PostgreSQL.
                </span>
              </div>
            ) : (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                padding: '12px 16px', borderRadius: 10,
                background: 'var(--amber-bg)', border: '1px solid var(--amber-border)',
              }}>
                <span style={{ fontSize: 13, color: 'var(--amber-text)', lineHeight: 1.5 }}>
                  <strong>Direto da Caixa (sem extrair):</strong> envie o arquivo <code>.zip</code> oficial ou a planilha <code>SINAPI_Referência_*.xlsx</code>. Mês e ano são sugeridos automaticamente pelo nome do arquivo.
                </span>
              </div>
            )}

            {/* Drag-and-drop */}
            <div>
              <label style={labelStyle}>
                {modo === 'pacote' ? 'Arquivo do Pacote (.json.gz ou .json)' : 'Arquivo oficial da Caixa (.zip, .xlsx ou .xls)'}
              </label>
              <div
                onDragOver={e => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={handleDrop}
                onClick={() => estado !== 'importando' && inputRef.current?.click()}
                style={{
                  border: `2px dashed ${drag ? '#0588A6' : arquivo ? '#36adc6' : 'var(--border-strong)'}`,
                  borderRadius: 12, padding: '26px 20px', textAlign: 'center',
                  cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                  background: drag || arquivo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                  transition: 'all 0.15s',
                }}
              >
                {arquivo ? (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-brand-strong)' }}>{arquivo.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      {fmtTamanhoMB(arquivo.size)} — clique para trocar
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      Arraste o arquivo aqui ou clique para selecionar
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>
                      {modo === 'pacote'
                        ? 'Arquivos .json.gz ou .json (até 100 MB)'
                        : 'Arquivos .zip, .xlsx ou .xls da Caixa (até 100 MB)'}
                    </div>
                  </>
                )}
              </div>
              <input
                ref={inputRef}
                type="file"
                accept={modo === 'pacote' ? '.json,.gz,application/json,application/gzip' : '.zip,.xlsx,.xls,application/zip'}
                style={{ display: 'none' }}
                onChange={e => handleArquivo(e.target.files?.[0] ?? null)}
              />
            </div>

            {/* Mês + Ano (somente modo Planilha Caixa) */}
            {modo === 'xlsx' && (
              <div>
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
                {refInferida && (
                  <div style={{ fontSize: 12, color: 'var(--text-brand)', marginTop: 6 }}>
                    ✓ {refInferida}
                  </div>
                )}
              </div>
            )}

            {erroMsg && estado !== 'importando' && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '10px 14px', borderRadius: 8, fontSize: 13,
                background: 'var(--red-bg)', border: '1px solid var(--red-border)', color: 'var(--red-text)',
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
                  background: estado === 'importando' || !arquivo ? '#6cc4d6' : '#0588A6',
                  color: 'white', border: 'none', borderRadius: 9,
                  fontSize: 14, fontWeight: 700,
                  cursor: estado === 'importando' || !arquivo ? 'not-allowed' : 'pointer',
                  transition: 'background 0.15s', fontFamily: "'DM Sans', sans-serif",
                }}
              >
                {estado === 'importando'
                  ? '⏳ Importando...'
                  : modo === 'pacote'
                    ? 'Importar Pacote SINAPI'
                    : 'Importar Arquivo da Caixa'}
              </button>
            </div>
          </form>
        </div>

        {/* ── Versões importadas ── */}
        <div style={{
          background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
          padding: 24, boxShadow: 'var(--shadow-card)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Versões SINAPI importadas
            </h2>
            <button
              type="button"
              onClick={carregarVersoes}
              disabled={carregandoVersoes}
              style={{
                padding: '4px 12px', borderRadius: 7,
                border: '1px solid var(--border-color)', background: 'var(--bg-subtle)',
                color: 'var(--text-muted)', fontSize: 12, fontWeight: 600,
                cursor: carregandoVersoes ? 'not-allowed' : 'pointer',
              }}
            >
              {carregandoVersoes ? '⏳' : '↺'} Atualizar
            </button>
          </div>

          {feedbackVersao && (
            <div style={{
              padding: '9px 12px', borderRadius: 8, fontSize: 12, marginBottom: 12,
              background: feedbackVersao.tipo === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
              border: `1px solid ${feedbackVersao.tipo === 'ok' ? 'var(--green-border)' : 'var(--red-border)'}`,
              color: feedbackVersao.tipo === 'ok' ? 'var(--green-text)' : 'var(--red-text)',
            }}>
              {feedbackVersao.msg}
            </div>
          )}

          {carregandoVersoes && versoes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-faint)', fontSize: 13 }}>
              Carregando...
            </div>
          ) : versoes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-faint)', fontSize: 13 }}>
              Nenhuma versão importada ainda.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    {['Versão', 'Importado em', 'Insumos', 'Composições', 'Status', 'Ações'].map(h => (
                      <th key={h} style={{
                        padding: '8px 12px', textAlign: 'left',
                        fontSize: 11, fontWeight: 600, color: 'var(--text-faint)',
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
                      <tr key={v.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '10px 12px', fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>
                          {mesLabel}/{anoLabel}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>{data}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>
                          {v.totalInsumos != null ? v.totalInsumos.toLocaleString('pt-BR') : '—'}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>
                          {v.totalComposicoes != null ? v.totalComposicoes.toLocaleString('pt-BR') : '—'}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          {v.ativa ? (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                              background: 'var(--green-bg)', color: 'var(--green-text)', border: '1px solid var(--green-border)',
                            }}>
                              ● Ativa
                            </span>
                          ) : (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600,
                              background: 'var(--bg-subtle)', color: 'var(--text-faint)', border: '1px solid var(--border-color)',
                            }}>
                              ○ Inativa
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {!v.ativa && v.status === 'SUCESSO' && (
                              <button
                                type="button"
                                disabled={ativandoId !== null}
                                onClick={() => handleAtivarVersao(v)}
                                style={{
                                  padding: '4px 10px', borderRadius: 6,
                                  border: '1px solid var(--info-border)', background: 'var(--info-bg)',
                                  color: 'var(--info-text)', fontSize: 11, fontWeight: 700,
                                  cursor: ativandoId !== null ? 'not-allowed' : 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {ativandoId === v.id ? 'Ativando...' : 'Ativar'}
                              </button>
                            )}
                            {v.status === 'SUCESSO' ? (
                              <button
                                type="button"
                                disabled={exportandoId !== null}
                                onClick={() => handleExportarPacote(v)}
                                style={{
                                  padding: '4px 10px', borderRadius: 6,
                                  border: '1px solid var(--border-strong)', background: 'var(--bg-surface)',
                                  color: 'var(--text-secondary)', fontSize: 11, fontWeight: 600,
                                  cursor: exportandoId !== null ? 'not-allowed' : 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {exportandoId === v.id ? 'Exportando...' : '↓ Exportar pacote (.json.gz)'}
                              </button>
                            ) : (
                              <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>—</span>
                            )}
                          </div>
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
  display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6,
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px',
  border: '1.5px solid var(--input-border)', borderRadius: 9,
  fontSize: 14, color: 'var(--input-text)', outline: 'none',
  boxSizing: 'border-box', fontFamily: "'DM Sans', sans-serif",
  background: 'var(--input-bg)',
};
