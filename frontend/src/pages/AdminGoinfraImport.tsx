// pages/AdminGoinfraImport.tsx — Importação e gestão de versões GOINFRA Obras Civis (GitHub Releases, .json.gz e .xls)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { obterToken } from '../lib/auth';
import { API_BASE_URL, goinfraApi } from '../lib/api';
import type {
  VersaoGoinfra,
  ImportarPacoteGoinfraResultado,
  ReleaseGoinfraItem,
  InspecaoLoteGoinfraResponse,
} from '../types/goinfra';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

type ModoImport = 'pacote' | 'xls';
type Etapa = 'baixando' | 'validando' | 'insumos' | 'composicoes' | 'analitico';
type Estado = 'idle' | 'importando' | 'concluido' | 'erro';

interface ProgressoSSE {
  etapa: Etapa;
  percentual: number;
  mensagem: string;
}

const LABEL_ETAPA: Record<Etapa, string> = {
  baixando: 'Baixando pacote das Releases do GitHub...',
  validando: 'Validando integridade com as 5 travas...',
  insumos: 'Importando insumos (Materiais e MO)...',
  composicoes: 'Importando composições GOINFRA...',
  analitico: 'Importando detalhamento analítico...',
};

const LABEL_TIPO_XLS: Record<string, string> = {
  sintetico: 'Sintético',
  analitico: 'Analítico',
  material: 'Material',
  mao_obra: 'Mão de Obra',
};

function fmtTamanho(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} MB`;
}

function fmtMesAno(mes: number | null | undefined, ano: number | null | undefined): string {
  if (!mes || !ano) return '—';
  const nome = MESES[mes - 1] ?? String(mes).padStart(2, '0');
  return `${nome}/${ano}`;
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

export default function AdminGoinfraImport() {
  const queryClient = useQueryClient();
  const [modo, setModo] = useState<ModoImport>('xls');

  const [arquivoPacote, setArquivoPacote] = useState<File | null>(null);
  const [arquivosXls, setArquivosXls] = useState<File[]>([]);
  const [inspecao, setInspecao] = useState<InspecaoLoteGoinfraResponse | null>(null);
  const [inspecionando, setInspecionando] = useState(false);
  const [drag, setDrag] = useState(false);

  const [estado, setEstado] = useState<Estado>('idle');
  const [progresso, setProgresso] = useState<ProgressoSSE | null>(null);
  const [resultado, setResultado] = useState<ImportarPacoteGoinfraResultado | null>(null);
  const [erroMsg, setErroMsg] = useState('');

  const [versoes, setVersoes] = useState<VersaoGoinfra[]>([]);
  const [carregandoVersoes, setCarregandoVersoes] = useState(false);
  const [ativandoId, setAtivandoId] = useState<string | null>(null);
  const [exportandoId, setExportandoId] = useState<string | null>(null);
  const [feedbackVersao, setFeedbackVersao] = useState<{ tipo: 'ok' | 'erro'; msg: string } | null>(null);

  const [releases, setReleases] = useState<ReleaseGoinfraItem[]>([]);
  const [versaoInstalada, setVersaoInstalada] = useState<{
    mes: number;
    ano: number;
    tabelaSemDeson: string | null;
    tabelaComDeson: string | null;
  } | null>(null);
  const [carregandoReleases, setCarregandoReleases] = useState(false);
  const [erroReleases, setErroReleases] = useState<string | null>(null);
  const [mostrarAnteriores, setMostrarAnteriores] = useState(false);
  const [baixandoUrl, setBaixandoUrl] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const carregarVersoes = useCallback(async () => {
    setCarregandoVersoes(true);
    try {
      const data = await goinfraApi.versoes();
      setVersoes(data);
    } catch { /* silencioso */ } finally {
      setCarregandoVersoes(false);
    }
  }, []);

  const carregarReleases = useCallback(async (refresh = false) => {
    setCarregandoReleases(true);
    setErroReleases(null);
    try {
      const data = await goinfraApi.releasesDisponiveis(refresh);
      setReleases(data.releases ?? []);
      setVersaoInstalada(data.versaoInstalada ?? null);
    } catch (err: unknown) {
      setReleases([]);
      setErroReleases(
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar as Releases do GitHub. Você ainda pode importar localmente abaixo.'
      );
    } finally {
      setCarregandoReleases(false);
    }
  }, []);

  useEffect(() => {
    carregarVersoes();
    carregarReleases(false);
  }, [carregarVersoes, carregarReleases]);

  function invalidarQueriesGoinfra() {
    queryClient.invalidateQueries({ queryKey: ['goinfra'] });
  }

  function trocarModo(novoModo: ModoImport) {
    if (estado === 'importando') return;
    setModo(novoModo);
    setArquivoPacote(null);
    setArquivosXls([]);
    setInspecao(null);
    setErroMsg('');
    if (inputRef.current) inputRef.current.value = '';
  }

  const inspecionarLoteXls = useCallback(async (files: File[]) => {
    if (files.length === 0) {
      setInspecao(null);
      return;
    }
    setInspecionando(true);
    setErroMsg('');
    try {
      const res = await goinfraApi.inspecionarXls(files);
      setInspecao(res);
    } catch (err: unknown) {
      setInspecao(null);
      setErroMsg(err instanceof Error ? err.message : 'Erro ao inspecionar planilhas GOINFRA.');
    } finally {
      setInspecionando(false);
    }
  }, []);

  function handleSelecionarPacote(f: File | null) {
    if (!f) return;
    if (!/\.(json|gz)$/i.test(f.name)) {
      setErroMsg('Selecione um pacote .json.gz ou .json gerado pelo OrçaLivre.');
      return;
    }
    setErroMsg('');
    setArquivoPacote(f);
  }

  function handleAdicionarXls(fileList: FileList | File[]) {
    const novos = Array.from(fileList).filter((f) => /\.(xls|xlsx)$/i.test(f.name));
    if (novos.length === 0) {
      setErroMsg('Apenas planilhas .xls ou .xlsx da GOINFRA são aceitas.');
      return;
    }
    const combinados = [...arquivosXls];
    for (const f of novos) {
      const jaExiste = combinados.some((ex) => ex.name === f.name && ex.size === f.size);
      if (!jaExiste) combinados.push(f);
    }
    const limitados = combinados.slice(0, 12);
    setArquivosXls(limitados);
    if (inputRef.current) inputRef.current.value = '';
    inspecionarLoteXls(limitados);
  }

  function handleRemoverXls(nome: string) {
    const restantes = arquivosXls.filter((f) => f.name !== nome);
    setArquivosXls(restantes);
    inspecionarLoteXls(restantes);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDrag(false);
    if (estado === 'importando') return;
    if (modo === 'pacote') {
      handleSelecionarPacote(e.dataTransfer.files[0] ?? null);
    } else {
      handleAdicionarXls(e.dataTransfer.files);
    }
  }

  async function consumirSSE(response: Response) {
    if (!response.ok || !response.body) {
      const json = await response.json().catch(() => ({ error: 'Erro desconhecido' }));
      throw new Error(json.error ?? `HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const partes = buffer.split('\n\n');
      buffer = partes.pop() ?? '';

      for (const parte of partes) {
        const eventoMatch = parte.match(/^event: (\w+)/m);
        const dataMatch = parte.match(/^data: (.+)/m);
        if (!eventoMatch || !dataMatch) continue;

        const evento = eventoMatch[1];
        const dados = JSON.parse(dataMatch[1]);

        if (evento === 'progresso') {
          setProgresso(dados as ProgressoSSE);
        } else if (evento === 'concluido') {
          setResultado(dados as ImportarPacoteGoinfraResultado);
          setEstado('concluido');
          setArquivoPacote(null);
          setArquivosXls([]);
          setInspecao(null);
          if (inputRef.current) inputRef.current.value = '';
          invalidarQueriesGoinfra();
          carregarVersoes();
          carregarReleases(false);
        } else if (evento === 'erro') {
          setErroMsg((dados as { mensagem: string }).mensagem);
          setEstado('erro');
        }
      }
    }
  }

  async function handleBaixarGithub(release: ReleaseGoinfraItem) {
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

      const response = await fetch(`${API_BASE_URL}/goinfra/importar-github`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ downloadUrl: release.downloadUrl }),
      });
      await consumirSSE(response);
    } catch (err: unknown) {
      setErroMsg((err as Error).message ?? 'Erro ao baixar pacote GOINFRA do GitHub.');
      setEstado('erro');
    } finally {
      setBaixandoUrl(null);
    }
  }

  async function handleAtivarVersao(v: VersaoGoinfra) {
    setAtivandoId(v.id);
    setFeedbackVersao(null);
    try {
      await goinfraApi.ativarVersao(v.id);
      const label = `${String(v.mesReferencia).padStart(2, '0')}/${v.anoReferencia}`;
      setFeedbackVersao({ tipo: 'ok', msg: `Versão GOINFRA ${label} ativada com sucesso.` });
      invalidarQueriesGoinfra();
      await carregarVersoes();
      await carregarReleases(false);
    } catch (err: unknown) {
      setFeedbackVersao({ tipo: 'erro', msg: (err as Error).message ?? 'Erro ao ativar versão.' });
    } finally {
      setAtivandoId(null);
    }
  }

  async function handleExportarPacote(v: VersaoGoinfra) {
    setExportandoId(v.id);
    setFeedbackVersao(null);
    try {
      const { blob, filename } = await goinfraApi.exportarPacote(v.id);
      const fallback = `orcalivre-goinfra-${v.anoReferencia}-${String(v.mesReferencia).padStart(2, '0')}.json.gz`;
      const finalName = filename || fallback;
      baixarBlob(blob, finalName);
      setFeedbackVersao({
        tipo: 'ok',
        msg: `Pacote "${finalName}" salvo localmente na sua pasta de downloads.`,
      });
    } catch (err: unknown) {
      setFeedbackVersao({
        tipo: 'erro',
        msg: (err as Error).message ?? 'Erro ao exportar pacote GOINFRA.',
      });
    } finally {
      setExportandoId(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (modo === 'pacote' && !arquivoPacote) {
      setErroMsg('Selecione um pacote .json.gz ou .json.');
      return;
    }
    if (modo === 'xls' && arquivosXls.length === 0) {
      setErroMsg('Selecione as planilhas .xls da GOINFRA.');
      return;
    }

    setEstado('importando');
    setProgresso({
      etapa: 'validando',
      percentual: 2,
      mensagem: modo === 'pacote' ? 'Enviando pacote GOINFRA...' : 'Enviando planilhas GOINFRA...',
    });
    setResultado(null);
    setErroMsg('');

    const form = new FormData();
    if (modo === 'pacote' && arquivoPacote) {
      form.append('arquivo', arquivoPacote);
    } else {
      for (const f of arquivosXls) {
        form.append('arquivos', f);
      }
    }

    const token = obterToken();
    const endpoint = modo === 'pacote'
      ? `${API_BASE_URL}/goinfra/importar-pacote?stream=true`
      : `${API_BASE_URL}/goinfra/importar-xls`;

    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(endpoint, { method: 'POST', headers, body: form });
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
    const v = versoes.find((item) => item.ativa);
    return v ? { mes: v.mesReferencia, ano: v.anoReferencia, tabelaSemDeson: v.tabelaSemDeson, tabelaComDeson: v.tabelaComDeson } : null;
  })();

  const podeEnviar = modo === 'pacote'
    ? Boolean(arquivoPacote)
    : (arquivosXls.length > 0 && !inspecionando && Boolean(inspecao?.prontoParaImportar));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Administração</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Importar GOINFRA</div>
        </div>
        <div className="topbar-actions">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Obras Civis (GO) · GitHub Releases · .json.gz · .xls</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 1024, margin: '0 auto', width: '100%' }}>
        {/* Card principal — Releases do GitHub */}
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
                Baixar GOINFRA das Releases do GitHub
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
                Consultando pacotes GOINFRA disponíveis no GitHub...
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
                  Você continua podendo importar as planilhas <code>.xls</code> da GOINFRA ou um pacote <code>.json.gz</code> localmente abaixo.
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
                Nenhum pacote GOINFRA publicado nas Releases do GitHub ainda. Use a aba <strong>Planilhas GOINFRA (.xls)</strong> abaixo para importar diretamente.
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
                        {fmtTamanho(maisRecente.tamanhoBytes)} · Release <code>{maisRecente.tag}</code>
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
                    }}
                  >
                    {baixandoUrl === maisRecente.downloadUrl
                      ? '⏳ Baixando e importando...'
                      : maisRecente.jaImportada
                        ? '↺ Rebaixar GOINFRA mais recente'
                        : '↓ Baixar GOINFRA mais recente'}
                  </button>
                </div>

                {anteriores.length > 0 && (
                  <div style={{ marginTop: 14, borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                    <button
                      type="button"
                      onClick={() => setMostrarAnteriores((p) => !p)}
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
                        {anteriores.map((rel) => (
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
                                {fmtTamanho(rel.tamanhoBytes)} · {rel.tag}
                              </span>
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

        {/* Painel de progresso SSE */}
        {(estado === 'importando' || estado === 'concluido' || estado === 'erro') && (
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
            padding: 22, marginBottom: 22, boxShadow: 'var(--shadow-card)',
          }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 14px 0' }}>
              {estado === 'concluido' ? 'Importação GOINFRA concluída!' :
               estado === 'erro'      ? 'Erro na importação GOINFRA' :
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
                  { label: 'Tabelas', valor: [resultado.tabelaSemDeson, resultado.tabelaComDeson].filter(Boolean).join('/') || '—' },
                  { label: 'Insumos', valor: resultado.totalInsumos.toLocaleString('pt-BR') },
                  { label: 'Composições', valor: resultado.totalComposicoes.toLocaleString('pt-BR') },
                  { label: 'Analítico', valor: resultado.totalAnalitico.toLocaleString('pt-BR') },
                  { label: 'Tempo', valor: `${((resultado.duracaoMs ?? 0) / 1000).toFixed(1)}s` },
                ].map((item) => (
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
                <div><strong>Falha na importação:</strong> {erroMsg}</div>
              </div>
            )}
          </div>
        )}

        {/* Formulário manual com abas */}
        <div style={{
          background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
          marginBottom: 22, boxShadow: 'var(--shadow-card)', overflow: 'hidden',
        }}>
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', padding: '0 24px', flexWrap: 'wrap' }}>
            {([
              { id: 'pacote' as ModoImport, label: 'Pacote Local (.json.gz)' },
              { id: 'xls'    as ModoImport, label: 'Planilhas GOINFRA (.xls)' },
            ]).map((aba) => {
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
                padding: '12px 16px', borderRadius: 10,
                background: 'var(--info-bg)', border: '1px solid var(--info-border)',
                fontSize: 13, color: 'var(--info-text)', lineHeight: 1.5,
              }}>
                <strong>Importação local offline:</strong> selecione um pacote <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>orcalivre-goinfra</code> (<code>.json.gz</code> ou <code>.json</code>) para gravar em lote sem internet.
              </div>
            ) : (
              <div style={{
                padding: '12px 16px', borderRadius: 10,
                background: 'var(--amber-bg)', border: '1px solid var(--amber-border)',
                fontSize: 13, color: 'var(--amber-text)', lineHeight: 1.5,
              }}>
                <strong>Envie os arquivos <code>.xls</code> de Obras Civis juntos:</strong> arraste de uma vez os arquivos <em>Custo Referencial de Serviços.xls</em>, <em>Material.xls</em> e <em>Relatório de Composição do Serviço.xls</em> (Sem e/ou Com Desoneração). O sistema detecta automaticamente cada tabela, data-base e executa as 5 travas de integridade antes de gravar.
              </div>
            )}

            {/* Drag-and-drop */}
            <div>
              <label style={labelStyle}>
                {modo === 'pacote'
                  ? 'Arquivo do Pacote (.json.gz ou .json)'
                  : 'Planilhas oficiais GOINFRA Obras Civis (.xls ou .xlsx — seleção múltipla)'}
              </label>
              <div
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={handleDrop}
                onClick={() => estado !== 'importando' && inputRef.current?.click()}
                style={{
                  border: `2px dashed ${drag ? '#0588A6' : (arquivoPacote || arquivosXls.length > 0) ? '#36adc6' : 'var(--border-strong)'}`,
                  borderRadius: 12, padding: '26px 20px', textAlign: 'center',
                  cursor: estado === 'importando' ? 'not-allowed' : 'pointer',
                  background: drag || arquivoPacote || arquivosXls.length > 0 ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                  transition: 'all 0.15s',
                }}
              >
                {modo === 'pacote' && arquivoPacote ? (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-brand-strong)' }}>{arquivoPacote.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      {fmtTamanho(arquivoPacote.size)} — clique para trocar
                    </div>
                  </>
                ) : modo === 'xls' && arquivosXls.length > 0 ? (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-brand-strong)' }}>
                      {arquivosXls.length} planilha(s) selecionada(s)
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      Clique ou arraste para adicionar mais arquivos (até 12)
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {modo === 'pacote'
                        ? 'Arraste o pacote aqui ou clique para selecionar'
                        : 'Arraste os arquivos .xls da GOINFRA aqui ou clique para selecionar'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>
                      {modo === 'pacote'
                        ? 'Arquivos .json.gz ou .json (até 50 MB)'
                        : 'Arquivos .xls ou .xlsx (até 12 arquivos)'}
                    </div>
                  </>
                )}
              </div>
              <input
                ref={inputRef}
                type="file"
                multiple={modo === 'xls'}
                accept={modo === 'pacote' ? '.json,.gz,application/json,application/gzip' : '.xls,.xlsx'}
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (modo === 'pacote') {
                    handleSelecionarPacote(e.target.files?.[0] ?? null);
                  } else if (e.target.files) {
                    handleAdicionarXls(e.target.files);
                  }
                }}
              />
            </div>

            {/* Preview da inspeção automática de .xls */}
            {modo === 'xls' && inspecionando && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Analisando conteúdo das planilhas GOINFRA...
              </div>
            )}

            {modo === 'xls' && inspecao && !inspecionando && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Resumo por modalidade */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                  {([
                    { label: 'Sem Desoneração', resumo: inspecao.semDeson },
                    { label: 'Com Desoneração', resumo: inspecao.comDeson },
                  ]).map(({ label, resumo }) => (
                    <div
                      key={label}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        background: resumo ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                        border: `1px solid ${resumo ? 'var(--info-border)' : 'var(--border-color)'}`,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                        {resumo?.tabelaCodigo ? `${resumo.tabelaCodigo} · ` : ''}{label}
                      </div>
                      {resumo ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                          <StatusChip label="Sintético" ok={resumo.sintetico} />
                          <StatusChip label="Analítico" ok={resumo.analitico} />
                          <StatusChip label="Material" ok={resumo.material} />
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Nenhum arquivo enviado para esta modalidade</div>
                      )}
                    </div>
                  ))}
                </div>

                {inspecao.referencia && (
                  <div style={{ fontSize: 12.5, color: 'var(--green-text)', fontWeight: 600 }}>
                    ✓ Data-base detectada e coerente em todo o lote: {fmtMesAno(inspecao.referencia.mes, inspecao.referencia.ano)}
                  </div>
                )}

                {inspecao.datasDivergentes && (
                  <div style={{
                    padding: '10px 14px', borderRadius: 8, fontSize: 12.5,
                    background: 'var(--red-bg)', border: '1px solid var(--red-border)', color: 'var(--red-text)',
                  }}>
                    ⚠ Foram detectadas datas-base diferentes entre os arquivos. Remova os arquivos de outra competência antes de importar.
                  </div>
                )}

                {/* Lista de arquivos detectados */}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: 10, overflow: 'hidden' }}>
                  {inspecao.arquivos.map((arq) => (
                    <div
                      key={arq.arquivo}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 12px',
                        borderBottom: '1px solid var(--border-subtle)',
                        fontSize: 12.5,
                        background: arq.valido ? 'var(--bg-surface)' : 'var(--red-bg)',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, color: arq.valido ? 'var(--text-primary)' : 'var(--red-text)', wordBreak: 'break-word' }}>
                          {arq.valido ? '✓ ' : '✗ '}{arq.arquivo}
                        </div>
                        <div style={{ fontSize: 11.5, color: arq.valido ? 'var(--text-muted)' : 'var(--red-text)', marginTop: 2 }}>
                          {arq.valido
                            ? `${arq.tabelaCodigo ?? 'Obras Civis'} · ${LABEL_TIPO_XLS[arq.tipo ?? ''] ?? arq.tipo} · ${arq.desonerado ? 'Com desoneração' : 'Sem desoneração'} · ${String(arq.mes).padStart(2, '0')}/${arq.ano}`
                            : arq.erro}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={estado === 'importando'}
                        onClick={() => handleRemoverXls(arq.arquivo)}
                        style={{
                          padding: '3px 9px', borderRadius: 6,
                          border: '1px solid var(--border-strong)', background: 'var(--bg-surface)',
                          color: 'var(--text-secondary)', fontSize: 11.5, cursor: 'pointer',
                        }}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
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

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="submit"
                disabled={estado === 'importando' || !podeEnviar}
                style={{
                  padding: '11px 24px',
                  background: estado === 'importando' || !podeEnviar ? '#6cc4d6' : '#0588A6',
                  color: 'white', border: 'none', borderRadius: 9,
                  fontSize: 14, fontWeight: 700,
                  cursor: estado === 'importando' || !podeEnviar ? 'not-allowed' : 'pointer',
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                {estado === 'importando'
                  ? '⏳ Importando...'
                  : modo === 'pacote'
                    ? 'Importar Pacote GOINFRA'
                    : 'Importar Planilhas GOINFRA'}
              </button>
              {modo === 'xls' && arquivosXls.length > 0 && estado !== 'importando' && (
                <button
                  type="button"
                  onClick={() => { setArquivosXls([]); setInspecao(null); setErroMsg(''); }}
                  style={{
                    padding: '10px 16px',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 9, fontSize: 13, fontWeight: 600,
                    cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
                  }}
                >
                  Limpar seleção
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Tabela de versões importadas */}
        <div style={{
          background: 'var(--bg-surface)', borderRadius: 16, border: '1px solid var(--border-color)',
          padding: 24, boxShadow: 'var(--shadow-card)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Versões GOINFRA importadas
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
              Nenhuma versão GOINFRA importada ainda.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    {['Versão', 'Tabelas', 'Importado em', 'Insumos', 'Composições', 'Status', 'Ações'].map((h) => (
                      <th key={h} style={{
                        padding: '8px 12px', textAlign: 'left',
                        fontSize: 11, fontWeight: 600, color: 'var(--text-faint)',
                        textTransform: 'uppercase', letterSpacing: 0.4,
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {versoes.map((v) => {
                    const labelRef = `${String(v.mesReferencia).padStart(2, '0')}/${v.anoReferencia}`;
                    const tabs = [v.tabelaSemDeson, v.tabelaComDeson].filter(Boolean).join(' / ') || '—';
                    const data = new Date(v.executadoEm).toLocaleString('pt-BR', {
                      day: '2-digit', month: '2-digit', year: '2-digit',
                      hour: '2-digit', minute: '2-digit',
                    });
                    return (
                      <tr key={v.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '10px 12px', fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>
                          {labelRef}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>
                          {tabs}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>{data}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>
                          {v.totalInsumos.toLocaleString('pt-BR')}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>
                          {v.totalComposicoes.toLocaleString('pt-BR')}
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

function StatusChip({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '2px 8px',
      borderRadius: 999,
      fontWeight: 600,
      background: ok ? 'var(--green-bg)' : 'var(--bg-surface)',
      color: ok ? 'var(--green-text)' : 'var(--text-faint)',
      border: `1px solid ${ok ? 'var(--green-border)' : 'var(--border-color)'}`,
    }}>
      {ok ? '✓' : '○'} {label}
    </span>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6,
};
