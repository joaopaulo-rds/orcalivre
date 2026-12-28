// src/pages/MinhaContaPage.tsx
import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, empresaApi, type EmpresaPerfil } from '../lib/api';
import { obterToken, salvarToken, decodificarJwt } from '../lib/auth';
import { useAppConfig } from '../lib/appConfig';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { useTheme, type ThemeMode } from '../lib/theme';
import { Monitor, Moon, Sun } from 'lucide-react';
import { getDesktopBridge, type UpdateDownloadProgress } from '../lib/desktopBridge';
import {
  EMPRESA_PERFIL_QUERY_KEY,
  useEmpresaPerfil,
  aplicarMascaraCpfCnpj,
  aplicarMascaraTelefone,
} from '../hooks/useEmpresaPerfil';
import RelatorioCabecalhoClean from '../components/relatorios/RelatorioCabecalhoClean';
import { RELATORIO_CSS } from '../components/relatorios/relatorioStyles';
import McpConfigCard from '../components/McpConfigCard';

const EMAIL_LOCAL_INTERNO = 'local@orcalivre.app';
const MAX_LOGO_BYTES = 550 * 1024;
const FORMATOS_LOGO_ACEITOS = ['image/png', 'image/jpeg', 'image/webp'];

function estimarBytesDataUrl(dataUrl: string): number {
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return dataUrl.length;
  const b64 = dataUrl.slice(idx + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

function carregarImagem(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    img.src = dataUrl;
  });
}

function lerArquivoComoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Redimensiona a logo no navegador via <canvas>.
 * - Mantém transparência PNG para fontes PNG/WebP (nunca exporta WebP, garantindo
 *   compatibilidade com @react-pdf/renderer).
 * - Se exceder ~550 KB, reduz dimensões ou converte para JPEG 0.85.
 */
async function processarLogoArquivo(file: File): Promise<string> {
  if (!FORMATOS_LOGO_ACEITOS.includes(file.type)) {
    throw new Error('Formato não suportado. Envie uma imagem PNG, JPG ou WebP.');
  }
  const bruto = await lerArquivoComoDataUrl(file);
  const img = await carregarImagem(bruto);

  const renderizar = (maxW: number, maxH: number, mime: 'image/png' | 'image/jpeg', quality?: number) => {
    const escala = Math.min(1, maxW / img.width, maxH / img.height);
    const w = Math.max(1, Math.round(img.width * escala));
    const h = Math.max(1, Math.round(img.height * escala));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Navegador não suporta processamento de imagem.');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(mime, quality);
  };

  const ehJpeg = file.type === 'image/jpeg';
  let dataUrl = ehJpeg
    ? renderizar(420, 160, 'image/jpeg', 0.88)
    : renderizar(420, 160, 'image/png');

  if (estimarBytesDataUrl(dataUrl) > MAX_LOGO_BYTES) {
    dataUrl = ehJpeg
      ? renderizar(320, 120, 'image/jpeg', 0.82)
      : renderizar(300, 115, 'image/png');
  }
  if (estimarBytesDataUrl(dataUrl) > MAX_LOGO_BYTES) {
    dataUrl = renderizar(360, 140, 'image/jpeg', 0.85);
  }
  if (estimarBytesDataUrl(dataUrl) > 600 * 1024) {
    throw new Error('A imagem ainda ficou muito grande após compressão. Tente um arquivo menor.');
  }
  return dataUrl;
}

function carregarDadosIniciais() {
  const payload = decodificarJwt(obterToken());
  return { nome: payload?.nome ?? '', email: payload?.email ?? '' };
}

export default function MinhaContaPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { config, recarregarConfig } = useAppConfig();
  const { empresa: perfil } = useEmpresaPerfil();
  const { atualizacao, verificando, verificarAgora } = useAppUpdate();
  const { mode: themeMode, systemTheme, setMode: setThemeMode } = useTheme();
  const desktopBridge = getDesktopBridge();
  const inicial = carregarDadosIniciais();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const atualizacoesRef = useRef<HTMLDivElement | null>(null);

  const [progressoUpdate, setProgressoUpdate] = useState<UpdateDownloadProgress | null>(null);
  const [baixandoUpdate, setBaixandoUpdate] = useState(false);
  const [erroUpdate, setErroUpdate] = useState<string | null>(null);
  const [msgVerificacao, setMsgVerificacao] = useState<string | null>(null);

  useEffect(() => {
    if (location.hash === '#atualizacoes' && atualizacoesRef.current) {
      atualizacoesRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash]);

  useEffect(() => {
    if (!desktopBridge) return;
    return desktopBridge.onUpdateDownloadProgress((data) => {
      setProgressoUpdate(data);
      if (data.etapa === 'erro') {
        setErroUpdate(data.mensagem);
        setBaixandoUpdate(false);
      }
    });
  }, [desktopBridge]);

  async function handleVerificarAtualizacao() {
    setErroUpdate(null);
    setMsgVerificacao(null);
    const info = await verificarAgora();
    if (!info.ok || info.offline) {
      setMsgVerificacao('Não foi possível consultar o GitHub agora. Verifique sua conexão.');
    } else if (info.temAtualizacao && info.versaoMaisRecente) {
      setMsgVerificacao(`Nova versão v${info.versaoMaisRecente} encontrada!`);
    } else {
      setMsgVerificacao('Você já está usando a versão mais recente.');
    }
  }

  async function handleBaixarEInstalar() {
    if (!desktopBridge || !atualizacao?.instalador?.downloadUrl) return;
    setErroUpdate(null);
    setMsgVerificacao(null);
    setBaixandoUpdate(true);
    setProgressoUpdate({
      etapa: 'baixando',
      bytesBaixados: 0,
      totalBytes: atualizacao.instalador.tamanhoBytes,
      percentual: 0,
      mensagem: 'Preparando download…',
    });
    const res = await desktopBridge.baixarEInstalarAtualizacao(atualizacao.instalador.downloadUrl);
    if (!res.ok) {
      setErroUpdate(res.error || 'Falha ao baixar e instalar a nova versão.');
      setBaixandoUpdate(false);
    }
  }

  async function handleAbrirReleasesNavegador() {
    const url = atualizacao?.releaseUrl || 'https://github.com/joaopaulo-rds/orcalivre/releases';
    if (desktopBridge) {
      await desktopBridge.abrirUrlExterna(url).catch(() => null);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function formatarMb(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // ── Seção 1: Perfil Profissional / Dados da conta ──
  const [nome, setNome] = useState(config.authEnabled ? inicial.nome : (config.empresa?.nome ?? ''));
  const [email, setEmail] = useState(config.authEnabled ? inicial.email : (config.empresa?.email ?? ''));
  const [documento, setDocumento] = useState('');
  const [tipoDocumento, setTipoDocumento] = useState<'CPF' | 'CNPJ' | null>(null);
  const [conselhoTipo, setConselhoTipo] = useState<'CREA' | 'CAU' | 'CRT' | ''>('');
  const [conselhoNumero, setConselhoNumero] = useState('');
  const [responsavelTecnico, setResponsavelTecnico] = useState('');
  const [telefone, setTelefone] = useState('');
  const [emailComercial, setEmailComercial] = useState('');
  const [cidadeUf, setCidadeUf] = useState('');
  const [endereco, setEndereco] = useState('');
  const [logoBase64, setLogoBase64] = useState<string | null>(null);

  const [processandoLogo, setProcessandoLogo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msgDados, setMsgDados] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [arrastando, setArrastando] = useState(false);

  useEffect(() => {
    if (!perfil) return;
    setNome(perfil.nome ?? '');
    setEmail(perfil.email ?? '');
    setDocumento(perfil.documento ?? '');
    setTipoDocumento(perfil.tipoDocumento ?? null);
    setConselhoTipo(perfil.conselhoTipo ?? '');
    setConselhoNumero(perfil.conselhoNumero ?? '');
    setResponsavelTecnico(perfil.responsavelTecnico ?? '');
    setTelefone(perfil.telefone ?? '');
    const mailCom = perfil.emailComercial?.trim() ?? '';
    setEmailComercial(mailCom.toLowerCase() === EMAIL_LOCAL_INTERNO ? '' : mailCom);
    setCidadeUf(perfil.cidadeUf ?? '');
    setEndereco(perfil.endereco ?? '');
    setLogoBase64(perfil.logoBase64 ?? null);
  }, [perfil]);

  // ── Seção 2: Alterar senha (apenas modo servidor) ──
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [alterando, setAlterando] = useState(false);
  const [msgSenha, setMsgSenha] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [verAtual, setVerAtual] = useState(false);
  const [verNova, setVerNova] = useState(false);
  const [verConfirmar, setVerConfirmar] = useState(false);

  async function handleLogoFile(file: File | undefined | null) {
    if (!file) return;
    setMsgDados(null);
    setProcessandoLogo(true);
    try {
      const dataUrl = await processarLogoArquivo(file);
      setLogoBase64(dataUrl);
    } catch (err: unknown) {
      setMsgDados({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao processar a logo.',
      });
    } finally {
      setProcessandoLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleDocumentoChange(valor: string) {
    const { formatado, tipo } = aplicarMascaraCpfCnpj(valor);
    setDocumento(formatado);
    setTipoDocumento(tipo);
  }

  async function handleSalvarDados(e: React.FormEvent) {
    e.preventDefault();
    setMsgDados(null);
    setSalvando(true);
    try {
      const res = await empresaApi.atualizarPerfil({
        nome: nome.trim(),
        ...(config.authEnabled ? { email: email.trim() } : {}),
        documento: documento.trim() || null,
        tipoDocumento: documento.trim() ? tipoDocumento : null,
        conselhoTipo: conselhoTipo ? conselhoTipo : null,
        conselhoNumero: conselhoTipo ? (conselhoNumero.trim() || null) : null,
        responsavelTecnico: responsavelTecnico.trim() || null,
        telefone: telefone.trim() || null,
        emailComercial: emailComercial.trim() || null,
        cidadeUf: cidadeUf.trim() || null,
        endereco: endereco.trim() || null,
        logoBase64,
      });

      if (res.token) {
        salvarToken(res.token);
        window.dispatchEvent(new Event('token-atualizado'));
      }
      queryClient.setQueryData(EMPRESA_PERFIL_QUERY_KEY, res.empresa);
      await queryClient.invalidateQueries({ queryKey: EMPRESA_PERFIL_QUERY_KEY });
      await recarregarConfig();
      setMsgDados({ tipo: 'ok', texto: 'Perfil profissional atualizado com sucesso!' });
    } catch (err: unknown) {
      const msg = (err as Error).message ?? 'Erro ao salvar dados';
      setMsgDados({ tipo: 'erro', texto: msg });
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlterarSenha(e: React.FormEvent) {
    e.preventDefault();
    setMsgSenha(null);

    if (novaSenha.length < 6) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha deve ter no mínimo 6 caracteres' });
      return;
    }
    if (novaSenha === senhaAtual) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha deve ser diferente da senha atual.' });
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setMsgSenha({ tipo: 'erro', texto: 'A nova senha e a confirmação não coincidem' });
      return;
    }

    setAlterando(true);
    try {
      await api.put('/auth/senha', { senhaAtual, novaSenha });
      setMsgSenha({ tipo: 'ok', texto: 'Senha alterada com sucesso!' });
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
    } catch (err: unknown) {
      const msg = (err as Error).message ?? 'Erro ao alterar senha';
      setMsgSenha({ tipo: 'erro', texto: msg });
    } finally {
      setAlterando(false);
    }
  }

  // Objeto ao vivo para a pré-visualização do cabeçalho dos relatórios
  const previewEmpresa: Partial<EmpresaPerfil> = {
    nome: nome.trim() || 'Sua Empresa / Profissional',
    email: config.authEnabled ? email.trim() : '',
    documento: documento.trim() || null,
    tipoDocumento,
    conselhoTipo: conselhoTipo || null,
    conselhoNumero: conselhoTipo ? (conselhoNumero.trim() || null) : null,
    responsavelTecnico: responsavelTecnico.trim() || null,
    telefone: telefone.trim() || null,
    emailComercial: emailComercial.trim() || null,
    cidadeUf: cidadeUf.trim() || null,
    endereco: endereco.trim() || null,
    logoBase64,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{RELATORIO_CSS}</style>

      {/* ── Topbar padrão ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>OrçaLivre</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Minha Conta</div>
        </div>
        <div className="topbar-actions">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Perfil profissional e relatórios</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 1024, margin: '0 auto', width: '100%' }}>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          Personalize sua logo e seus dados profissionais. Eles serão exibidos nos relatórios impressos, PDF da Calculadora CUB e planilhas Excel — sem a marca do aplicativo.
        </p>

        {/* ── Seção 0: Aparência (Claro / Escuro / Seguir o Windows) ── */}
        <div style={cardStyle}>
          <h2 style={{ ...cardTitleStyle, marginBottom: 6 }}>Aparência</h2>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 16 }}>
            Escolha o tema visual do aplicativo. A folha A4 dos relatórios permanece sempre branca para leitura e impressão.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            {(
              [
                {
                  id: 'light' as ThemeMode,
                  label: 'Claro',
                  desc: 'Fundo claro tradicional',
                  icon: <Sun size={18} strokeWidth={2} />,
                },
                {
                  id: 'dark' as ThemeMode,
                  label: 'Escuro',
                  desc: 'Confortável em pouca luz',
                  icon: <Moon size={18} strokeWidth={2} />,
                },
                {
                  id: 'system' as ThemeMode,
                  label: 'Seguir o Windows',
                  desc: `Automático (${systemTheme === 'dark' ? 'atualmente escuro' : 'atualmente claro'})`,
                  icon: <Monitor size={18} strokeWidth={2} />,
                },
              ]
            ).map((opt) => {
              const ativo = themeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  aria-pressed={ativo}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '14px 16px',
                    borderRadius: 12,
                    border: `1.5px solid ${ativo ? '#0588A6' : 'var(--border-color)'}`,
                    background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontFamily: "'DM Sans', sans-serif",
                    transition: 'border-color .15s, background .15s',
                  }}
                >
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    flexShrink: 0,
                    background: ativo ? '#0588A6' : 'var(--bg-elevated)',
                    color: ativo ? '#ffffff' : 'var(--text-secondary)',
                    border: ativo ? 'none' : '1px solid var(--border-color)',
                  }}>
                    {opt.icon}
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: ativo ? 'var(--text-brand-strong)' : 'var(--text-primary)' }}>
                      {opt.label}
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                      {opt.desc}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Seção 1: Perfil Profissional / Dados para Relatórios ── */}
        <div style={cardStyle}>
          <h2 style={cardTitleStyle}>Perfil Profissional e Dados para Relatórios</h2>

          <form onSubmit={handleSalvarDados} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Upload de Logo */}
            <div>
              <label style={labelStyle}>Logo da empresa ou profissional (opcional)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
                  onDragLeave={() => setArrastando(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArrastando(false);
                    handleLogoFile(e.dataTransfer.files?.[0]);
                  }}
                  style={{
                    width: 240,
                    minHeight: 88,
                    padding: '12px 16px',
                    borderRadius: 10,
                    border: `1.5px dashed ${arrastando ? '#0588A6' : 'var(--border-strong)'}`,
                    background: arrastando ? 'var(--info-bg)' : 'var(--bg-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'border-color .15s, background .15s',
                  }}
                >
                  {logoBase64 ? (
                    <img
                      src={logoBase64}
                      alt="Prévia da logo"
                      style={{ maxHeight: 60, maxWidth: 200, objectFit: 'contain' }}
                    />
                  ) : (
                    <>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-brand)' }}>
                        {processandoLogo ? 'Processando imagem…' : 'Clique ou arraste sua logo'}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        PNG, JPG ou WebP (redimensionada automaticamente)
                      </span>
                    </>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => handleLogoFile(e.target.files?.[0])}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    disabled={processandoLogo}
                    onClick={() => fileInputRef.current?.click()}
                    style={btnSecondaryStyle}
                  >
                    {logoBase64 ? 'Trocar logo' : 'Selecionar imagem'}
                  </button>
                  {logoBase64 && (
                    <button
                      type="button"
                      onClick={() => setLogoBase64(null)}
                      style={{ ...btnSecondaryStyle, color: 'var(--red-text)', borderColor: 'var(--red-border)', background: 'var(--red-bg)' }}
                    >
                      Remover logo
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Grid de campos */}
            <div style={grid2Style}>
              <div>
                <label style={labelStyle}>Nome da Empresa / Profissional *</label>
                <input
                  type="text"
                  value={nome}
                  onChange={e => setNome(e.target.value)}
                  required
                  placeholder="Ex.: Silva Engenharia Ltda"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>

              <div>
                <label style={labelStyle}>
                  CNPJ ou CPF {tipoDocumento ? <span style={{ color: '#0588A6', fontWeight: 700 }}>({tipoDocumento})</span> : null}
                </label>
                <input
                  type="text"
                  value={documento}
                  onChange={e => handleDocumentoChange(e.target.value)}
                  placeholder="00.000.000/0000-00 ou 000.000.000-00"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>
            </div>

            <div style={grid2Style}>
              <div>
                <label style={labelStyle}>Registro Profissional (Conselho)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    value={conselhoTipo}
                    onChange={e => setConselhoTipo(e.target.value as 'CREA' | 'CAU' | 'CRT' | '')}
                    style={{ ...inputStyle, width: 150, flexShrink: 0 }}
                    onFocus={onFocusBrand}
                    onBlur={onBlurDefault}
                  >
                    <option value="">Não informar</option>
                    <option value="CREA">CREA</option>
                    <option value="CAU">CAU</option>
                    <option value="CRT">CRT</option>
                  </select>
                  <input
                    type="text"
                    value={conselhoNumero}
                    onChange={e => setConselhoNumero(e.target.value)}
                    disabled={!conselhoTipo}
                    placeholder={conselhoTipo === 'CAU' ? 'Ex.: A123456-7' : 'Ex.: GO 12345/D'}
                    style={{
                      ...inputStyle,
                      background: conselhoTipo ? 'var(--input-bg)' : 'var(--input-disabled-bg)',
                      color: conselhoTipo ? 'var(--input-text)' : 'var(--input-disabled-text)',
                    }}
                    onFocus={onFocusBrand}
                    onBlur={onBlurDefault}
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Responsável Técnico (opcional)</label>
                <input
                  type="text"
                  value={responsavelTecnico}
                  onChange={e => setResponsavelTecnico(e.target.value)}
                  placeholder="Ex.: João Silva"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>
            </div>

            <div style={grid2Style}>
              <div>
                <label style={labelStyle}>Telefone / WhatsApp (opcional)</label>
                <input
                  type="text"
                  value={telefone}
                  onChange={e => setTelefone(aplicarMascaraTelefone(e.target.value))}
                  placeholder="(62) 99999-9999"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>

              <div>
                <label style={labelStyle}>E-mail comercial para relatórios (opcional)</label>
                <input
                  type="email"
                  value={emailComercial}
                  onChange={e => setEmailComercial(e.target.value)}
                  placeholder="contato@suaempresa.com.br"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>
            </div>

            <div style={grid2Style}>
              <div>
                <label style={labelStyle}>Cidade / UF (opcional)</label>
                <input
                  type="text"
                  value={cidadeUf}
                  onChange={e => setCidadeUf(e.target.value)}
                  placeholder="Ex.: Goiânia - GO"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>

              <div>
                <label style={labelStyle}>Endereço comercial (opcional)</label>
                <input
                  type="text"
                  value={endereco}
                  onChange={e => setEndereco(e.target.value)}
                  placeholder="Ex.: Av. Brasil, 1000, Sala 204"
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>
            </div>

            {/* E-mail de login exibido apenas no modo servidor */}
            {config.authEnabled && (
              <div style={{ maxWidth: 440 }}>
                <label style={labelStyle}>E-mail de acesso (login) *</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  style={inputStyle}
                  onFocus={onFocusBrand}
                  onBlur={onBlurDefault}
                />
              </div>
            )}

            {msgDados && <MsgFeedback msg={msgDados} />}

            <div>
              <button type="submit" disabled={salvando || processandoLogo} style={btnPrimaryStyle(salvando || processandoLogo)}>
                {salvando ? 'Salvando…' : 'Salvar perfil profissional'}
              </button>
            </div>
          </form>
        </div>

        {/* ── Pré-visualização ao vivo do cabeçalho dos relatórios ── */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12 }}>
            <div>
              <h2 style={{ ...cardTitleStyle, marginBottom: 2 }}>
                Pré-visualização do cabeçalho dos relatórios
              </h2>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                Visualização clean em tempo real de como seus orçamentos serão impressos para o cliente.
              </p>
            </div>
            <span style={{
              fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)',
              background: 'var(--bg-subtle)', border: '1px solid var(--border-strong)',
              borderRadius: 6, padding: '3px 8px', whiteSpace: 'nowrap',
            }}>
              Ao vivo
            </span>
          </div>

          <div className="relatorio-papel-a4" style={{
            border: '1px solid #cbd5e1',
            borderRadius: 10,
            overflow: 'hidden',
            background: '#ffffff',
          }}>
            <RelatorioCabecalhoClean
              empresa={previewEmpresa}
              tituloObra="Residência Unifamiliar — Exemplo"
              tipoRelatorio="Orçamento Analítico de Obra"
              dataEmissaoIso={new Date().toISOString()}
              clienteNome="Cliente Exemplo"
              areaM2={180}
              sinapiStr="11/2026"
              numeroOrcamento="2026-0001"
            />
          </div>
        </div>

        {/* ── Seção 2: Alterar senha (apenas modo servidor) ou atalho de Backup (desktop) ── */}
        {config.authEnabled ? (
          <div style={cardStyle}>
            <h2 style={cardTitleStyle}>Alterar senha</h2>

            <form onSubmit={handleAlterarSenha} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 520 }}>
              <div>
                <label style={labelStyle}>Senha atual</label>
                <SenhaInput
                  value={senhaAtual} onChange={setSenhaAtual}
                  placeholder="••••••••"
                  ver={verAtual} onToggle={() => setVerAtual(v => !v)}
                />
              </div>

              <div>
                <label style={labelStyle}>Nova senha</label>
                <SenhaInput
                  value={novaSenha} onChange={setNovaSenha}
                  placeholder="Mínimo 6 caracteres"
                  ver={verNova} onToggle={() => setVerNova(v => !v)}
                />
              </div>

              <div>
                <label style={labelStyle}>Confirmar nova senha</label>
                <SenhaInput
                  value={confirmarSenha} onChange={setConfirmarSenha}
                  placeholder="Repita a nova senha"
                  ver={verConfirmar} onToggle={() => setVerConfirmar(v => !v)}
                />
              </div>

              {msgSenha && <MsgFeedback msg={msgSenha} />}

              <div>
                <button type="submit" disabled={alterando} style={btnPrimaryStyle(alterando)}>
                  {alterando ? 'Alterando…' : 'Alterar senha'}
                </button>
              </div>
            </form>
          </div>
        ) : config.backupEnabled ? (
          <div style={cardStyle}>
            <h2 style={{ ...cardTitleStyle, marginBottom: 8 }}>Modo Desktop Local</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 16 }}>
              Seus dados (incluindo a logo e o perfil profissional) ficam armazenados exclusivamente neste computador e acompanham automaticamente o backup em arquivo único (.db).
            </p>
            <button
              type="button"
              onClick={() => navigate('/backup')}
              style={btnPrimaryStyle(false)}
            >
              Gerenciar Backup Local
            </button>
          </div>
        ) : null}

        {/* ── Seção 3: Integração com IAs (MCP) ── */}
        <McpConfigCard />

        {/* ── Seção 4: Atualizações do OrçaLivre ── */}
        <div id="atualizacoes" ref={atualizacoesRef} style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
            <div>
              <h2 style={{ ...cardTitleStyle, marginBottom: 4 }}>Atualizações do OrçaLivre</h2>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
                Versão instalada:{' '}
                <strong style={{ color: 'var(--text-primary)', fontFamily: "'DM Mono', monospace" }}>
                  {`v${__APP_VERSION__}`}
                </strong>
                {atualizacao?.ok && atualizacao.versaoMaisRecente && (
                  <>
                    {' · '}Última disponível:{' '}
                    <strong
                      style={{
                        color: atualizacao.temAtualizacao ? 'var(--text-brand)' : 'var(--green-text)',
                        fontFamily: "'DM Mono', monospace",
                      }}
                    >
                      {`v${atualizacao.versaoMaisRecente}`}
                    </strong>
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={handleVerificarAtualizacao}
              disabled={verificando || baixandoUpdate}
              style={{
                ...btnSecondaryStyle,
                opacity: verificando || baixandoUpdate ? 0.6 : 1,
                cursor: verificando || baixandoUpdate ? 'not-allowed' : 'pointer',
              }}
            >
              {verificando ? 'Verificando…' : 'Verificar atualizações'}
            </button>
          </div>

          {atualizacao?.temAtualizacao && atualizacao.versaoMaisRecente ? (
            <div style={{
              background: 'var(--info-bg)',
              border: '1px solid var(--info-border)',
              borderRadius: 12,
              padding: '16px 18px',
            }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--info-text)', marginBottom: 6 }}>
                {`Nova versão disponível: v${atualizacao.versaoMaisRecente}`}
                {atualizacao.instalador && (
                  <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--text-secondary)', marginLeft: 8 }}>
                    {`(${formatarMb(atualizacao.instalador.tamanhoBytes)})`}
                  </span>
                )}
              </div>

              {atualizacao.notas && (
                <div style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 180,
                  overflowY: 'auto',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--info-border)',
                  borderRadius: 8,
                  padding: '10px 12px',
                  marginBottom: 14,
                }}>
                  {atualizacao.notas}
                </div>
              )}

              {progressoUpdate && (baixandoUpdate || progressoUpdate.etapa === 'instalando') && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--info-text)', fontWeight: 600, marginBottom: 6 }}>
                    <span>{progressoUpdate.mensagem}</span>
                    {progressoUpdate.etapa === 'baixando' && progressoUpdate.totalBytes > 0 && (
                      <span style={{ fontFamily: "'DM Mono', monospace" }}>
                        {`${progressoUpdate.percentual}% (${formatarMb(progressoUpdate.bytesBaixados)} / ${formatarMb(progressoUpdate.totalBytes)})`}
                      </span>
                    )}
                  </div>
                  <div style={{
                    height: 8,
                    background: 'var(--bg-brand-soft-hover)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      height: '100%',
                      width: `${Math.max(4, Math.min(100, progressoUpdate.percentual))}%`,
                      background: 'linear-gradient(90deg, #025a6e, #0588A6)',
                      transition: 'width 0.15s ease',
                    }} />
                  </div>
                </div>
              )}

              {erroUpdate && (
                <div style={{ marginBottom: 12 }}>
                  <MsgFeedback msg={{ tipo: 'erro', texto: erroUpdate }} />
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                {desktopBridge && atualizacao.instalador && (
                  <button
                    type="button"
                    onClick={handleBaixarEInstalar}
                    disabled={baixandoUpdate}
                    style={btnPrimaryStyle(baixandoUpdate)}
                  >
                    {baixandoUpdate ? 'Atualizando…' : 'Baixar e instalar nova versão'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAbrirReleasesNavegador}
                  style={btnSecondaryStyle}
                >
                  Abrir no navegador
                </button>
              </div>
              {desktopBridge && atualizacao.instalador && (
                <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 10, marginBottom: 0 }}>
                  Um backup automático de segurança do seu banco local será criado antes de abrir o instalador. Todos os seus dados serão preservados.
                </p>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {msgVerificacao ? (
                <p style={{ fontSize: 13, color: atualizacao?.offline ? 'var(--text-muted)' : 'var(--green-text)', margin: 0 }}>
                  {msgVerificacao}
                </p>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
                  O OrçaLivre verifica silenciosamente novas versões no GitHub a cada 24 horas, sem interromper seu trabalho.
                </p>
              )}
              <div>
                <button type="button" onClick={handleAbrirReleasesNavegador} style={btnSecondaryStyle}>
                  Abrir página de Releases
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Subcomponente de input de senha com toggle ─────────────
function SenhaInput({ value, onChange, placeholder, ver, onToggle }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ver: boolean;
  onToggle: () => void;
}) {
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={ver ? 'text' : 'password'}
        value={value}
        onChange={e => onChange(e.target.value)}
        required
        placeholder={placeholder}
        style={{ ...inputStyle, paddingRight: 38 }}
        onFocus={onFocusBrand}
        onBlur={onBlurDefault}
      />
      <button
        type="button"
        onClick={onToggle}
        tabIndex={-1}
        title={ver ? 'Ocultar senha' : 'Mostrar senha'}
        style={{
          position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
          background: 'none', border: 'none', cursor: 'pointer',
          fontSize: 15, color: '#9ca3af', padding: '2px 4px', lineHeight: 1,
        }}
        onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.color = '#4b5563')}
        onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.color = '#9ca3af')}
      >
        {ver ? '⊙' : '⊘'}
      </button>
    </div>
  );
}

// ── Subcomponente de feedback ──────────────────────────────
function MsgFeedback({ msg }: { msg: { tipo: 'ok' | 'erro'; texto: string } }) {
  const ok = msg.tipo === 'ok';
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '10px 14px', borderRadius: 8, fontSize: 13,
      background: ok ? 'var(--green-bg)' : 'var(--red-bg)',
      border: `1px solid ${ok ? 'var(--green-border)' : 'var(--red-border)'}`,
      color: ok ? 'var(--green-text)' : 'var(--red-text)',
    }}>
      <span>{ok ? '✓' : '⚠'}</span>
      {msg.texto}
    </div>
  );
}

// ── Estilos reutilizáveis ──────────────────────────────────
function onFocusBrand(e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) {
  e.target.style.borderColor = '#0588A6';
}

function onBlurDefault(e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) {
  e.target.style.borderColor = 'var(--input-border)';
}

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-surface)',
  borderRadius: 16,
  border: '1px solid var(--border-color)',
  padding: '24px',
  marginBottom: 20,
  boxShadow: 'var(--shadow-card)',
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  color: 'var(--text-primary)',
  marginBottom: 18,
};

const grid2Style: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: 16,
};

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: 'var(--text-secondary)', marginBottom: 6,
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px',
  border: '1.5px solid var(--input-border)', borderRadius: 9,
  fontSize: 14, color: 'var(--input-text)', background: 'var(--input-bg)',
  outline: 'none', boxSizing: 'border-box', transition: 'border-color 0.15s',
  fontFamily: "'DM Sans', sans-serif",
};

const btnSecondaryStyle: React.CSSProperties = {
  padding: '8px 14px',
  background: 'var(--bg-elevated)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--border-strong)',
  borderRadius: 8,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: "'DM Sans', sans-serif",
};

function btnPrimaryStyle(disabled: boolean): React.CSSProperties {
  return {
    padding: '10px 20px',
    background: disabled ? '#36adc6' : '#0588A6',
    color: 'white',
    border: 'none',
    borderRadius: 9,
    fontSize: 13,
    fontWeight: 700,
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'background 0.15s',
    fontFamily: "'DM Sans', sans-serif",
  };
}
