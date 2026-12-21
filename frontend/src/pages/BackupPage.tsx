// src/pages/BackupPage.tsx — Backup e restauração do banco local SQLite (modo desktop)
import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { backupApi } from '../lib/api';
import type { BackupInfo } from '../lib/api';
import { useAppConfig } from '../lib/appConfig';

function formatarBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatarNomeBackup(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `orcalivre-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}.db`;
}

export default function BackupPage() {
  const qc = useQueryClient();
  const { recarregarConfig } = useAppConfig();
  const inputRef = useRef<HTMLInputElement>(null);

  const [exportando, setExportando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const { data: info, isLoading, isError, error, refetch } = useQuery<BackupInfo>({
    queryKey: ['backup', 'info'],
    queryFn: () => backupApi.info(),
  });

  async function handleExportar() {
    setFeedback(null);
    setExportando(true);
    try {
      const blob = await backupApi.exportar();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = formatarNomeBackup();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback({ tipo: 'ok', texto: 'Backup exportado com sucesso!' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar backup';
      setFeedback({ tipo: 'erro', texto: msg });
    } finally {
      setExportando(false);
    }
  }

  async function handleRestaurar() {
    if (!arquivoSelecionado || !confirmado) return;
    setFeedback(null);
    setRestaurando(true);
    try {
      const res = await backupApi.restaurar(arquivoSelecionado);
      qc.clear();
      await recarregarConfig();
      await refetch();
      setArquivoSelecionado(null);
      setConfirmado(false);
      if (inputRef.current) inputRef.current.value = '';
      setFeedback({ tipo: 'ok', texto: res.mensagem || 'Backup restaurado com sucesso!' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao restaurar backup';
      setFeedback({ tipo: 'erro', texto: msg });
    } finally {
      setRestaurando(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Administração</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Backup Local</div>
        </div>
        <div className="topbar-actions">
          <span style={{ fontSize: 12, color: '#64748b' }}>Banco SQLite</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 780, width: '100%' }}>
        <p style={{ fontSize: 13, color: '#64748b', marginBottom: 20 }}>
          Exporte uma cópia completa do seu banco de dados local (clientes, orçamentos, cronogramas, base própria, SINAPI e CUB) ou restaure um backup anterior.
        </p>

      {/* Feedback */}
      {feedback && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 16px',
          borderRadius: 10,
          marginBottom: 20,
          fontSize: 13,
          fontWeight: 500,
          background: feedback.tipo === 'ok' ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${feedback.tipo === 'ok' ? '#bbf7d0' : '#fca5a5'}`,
          color: feedback.tipo === 'ok' ? '#15803d' : '#dc2626',
        }}>
          <span>{feedback.tipo === 'ok' ? '✓' : '⚠'}</span>
          {feedback.texto}
        </div>
      )}

      {/* Card 1: Resumo do Banco Local */}
      <div style={cardStyle}>
        <h2 style={cardTitleStyle}>Banco de dados atual</h2>
        {isLoading ? (
          <p style={{ fontSize: 13, color: '#64748b' }}>Carregando informações do banco…</p>
        ) : isError ? (
          <p style={{ fontSize: 13, color: '#dc2626' }}>
            {error instanceof Error ? error.message : 'Erro ao ler informações do banco local'}
          </p>
        ) : info ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 18 }}>
              <InfoPill label="Arquivo" value={info.arquivo} mono />
              <InfoPill label="Tamanho" value={formatarBytes(info.tamanhoBytes)} mono />
              <InfoPill label="Última modificação" value={formatarDataHora(info.ultimaModificacao)} />
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
              gap: 10,
            }}>
              <CountBox label="Clientes" value={info.contagens.clientes} />
              <CountBox label="Orçamentos" value={info.contagens.orcamentos} />
              <CountBox label="Base Própria" value={info.contagens.basePropria} />
              <CountBox label="Composições SINAPI" value={info.contagens.sinapiComposicoes} />
              <CountBox label="Insumos SINAPI" value={info.contagens.sinapiInsumos} />
              <CountBox label="Registros CUB" value={info.contagens.cubValores} />
            </div>
          </>
        ) : null}
      </div>

      {/* Card 2: Exportar Backup */}
      <div style={cardStyle}>
        <h2 style={cardTitleStyle}>Exportar Backup (.db)</h2>
        <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.5, marginBottom: 16 }}>
          Gera um snapshot consistente do banco SQLite mesmo com o aplicativo em uso. Guarde o arquivo em um local seguro (pendrive, Google Drive ou HD externo).
        </p>
        <button
          type="button"
          onClick={handleExportar}
          disabled={exportando || restaurando}
          style={btnPrimary(exportando || restaurando)}
        >
          {exportando ? 'Gerando backup…' : '⬇ Baixar backup (.db)'}
        </button>
      </div>

      {/* Card 3: Restaurar Backup */}
      <div style={cardStyle}>
        <h2 style={cardTitleStyle}>Restaurar Backup (.db)</h2>
        <div style={{
          padding: '12px 14px',
          borderRadius: 9,
          background: '#fffbeb',
          border: '1px solid #fde68a',
          color: '#92400e',
          fontSize: 12.5,
          lineHeight: 1.5,
          marginBottom: 16,
        }}>
          <strong>Atenção:</strong> restaurar um backup substitui todos os dados atuais pelo conteúdo do arquivo selecionado. Antes da troca, uma cópia de segurança automática (<code>.pre-restore.bak</code>) é criada e restaurada caso o arquivo seja inválido.
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".db,.sqlite,.sqlite3"
          disabled={restaurando}
          onChange={e => {
            const file = e.target.files?.[0] ?? null;
            setArquivoSelecionado(file);
            setConfirmado(false);
            setFeedback(null);
          }}
          style={{
            display: 'block',
            width: '100%',
            padding: '10px 12px',
            border: '1.5px dashed #cbd5e1',
            borderRadius: 9,
            background: '#f8fafc',
            fontSize: 13,
            color: '#334155',
            marginBottom: 14,
            cursor: 'pointer',
          }}
        />

        {arquivoSelecionado && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 12.5, color: '#334155', marginBottom: 10 }}>
              Arquivo selecionado: <strong>{arquivoSelecionado.name}</strong> ({formatarBytes(arquivoSelecionado.size)})
            </p>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={confirmado}
                onChange={e => setConfirmado(e.target.checked)}
                disabled={restaurando}
              />
              Entendo que os dados atuais serão substituídos pelo arquivo selecionado.
            </label>
          </div>
        )}

        <button
          type="button"
          onClick={handleRestaurar}
          disabled={!arquivoSelecionado || !confirmado || restaurando || exportando}
          style={{
            padding: '10px 20px',
            background: !arquivoSelecionado || !confirmado || restaurando ? '#94a3b8' : '#dc2626',
            color: 'white',
            border: 'none',
            borderRadius: 9,
            fontSize: 13,
            fontWeight: 700,
            cursor: !arquivoSelecionado || !confirmado || restaurando ? 'not-allowed' : 'pointer',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          {restaurando ? 'Restaurando…' : 'Restaurar backup'}
        </button>
      </div>
      </div>
    </div>
  );
}

function InfoPill({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{
      padding: '8px 12px',
      borderRadius: 8,
      background: '#f8fafc',
      border: '1px solid #e2e8f0',
    }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: '#94a3b8' }}>
        {label}
      </div>
      <div style={{
        fontSize: 13,
        fontWeight: 600,
        color: '#1e293b',
        marginTop: 2,
        fontFamily: mono ? "'DM Mono', monospace" : 'inherit',
      }}>
        {value}
      </div>
    </div>
  );
}

function CountBox({ label, value }: { label: string; value: number }) {
  return (
    <div style={{
      padding: '10px 12px',
      borderRadius: 8,
      background: '#e8f7fa',
      border: '1px solid #d0eef4',
    }}>
      <div style={{ fontSize: 18, fontWeight: 800, color: '#025a6e', fontFamily: "'DM Mono', monospace" }}>
        {value.toLocaleString('pt-BR')}
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#037a96', marginTop: 2 }}>
        {label}
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'white',
  borderRadius: 16,
  border: '1px solid #e2e8f0',
  padding: '22px 24px',
  marginBottom: 18,
  boxShadow: '0 1px 4px rgba(0,0,0,.04)',
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  color: '#1e293b',
  marginBottom: 12,
};

function btnPrimary(disabled: boolean): React.CSSProperties {
  return {
    padding: '10px 20px',
    background: disabled ? '#36adc6' : '#0588A6',
    color: 'white',
    border: 'none',
    borderRadius: 9,
    fontSize: 13,
    fontWeight: 700,
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontFamily: "'DM Sans', sans-serif",
  };
}
