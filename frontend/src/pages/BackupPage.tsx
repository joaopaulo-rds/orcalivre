// src/pages/BackupPage.tsx — Backup manual e automático rotativo do banco local SQLite (modo desktop)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { backupApi } from '../lib/api';
import type { BackupInfo } from '../lib/api';
import { useAppConfig } from '../lib/appConfig';
import {
  getDesktopBridge,
  type DesktopSettings,
  type AutoBackupItem,
} from '../lib/desktopBridge';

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const desktopBridge = getDesktopBridge();

  const [exportando, setExportando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  // Estado do Backup Automático (disponível no app Electron)
  const [settings, setSettings] = useState<DesktopSettings | null>(null);
  const [backupsAuto, setBackupsAuto] = useState<AutoBackupItem[]>([]);
  const [salvandoSettings, setSalvandoSettings] = useState(false);
  const [executandoAuto, setExecutandoAuto] = useState(false);
  const [backupParaRestaurar, setBackupParaRestaurar] = useState<AutoBackupItem | null>(null);

  const { data: info, isLoading, isError, error, refetch } = useQuery<BackupInfo>({
    queryKey: ['backup', 'info'],
    queryFn: () => backupApi.info(),
  });

  const carregarAutoBackup = useCallback(async () => {
    if (!desktopBridge) return;
    try {
      const [cfg, lista] = await Promise.all([
        desktopBridge.getDesktopSettings(),
        desktopBridge.listarBackupsAutomaticos(),
      ]);
      setSettings(cfg);
      setBackupsAuto(lista);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao ler configurações de backup automático.';
      setFeedback({ tipo: 'erro', texto: msg });
    }
  }, [desktopBridge]);

  useEffect(() => {
    carregarAutoBackup();
  }, [carregarAutoBackup]);

  async function atualizarPreferencia(partial: Partial<Pick<DesktopSettings, 'autoBackupEnabled' | 'autoBackupRetention' | 'autoBackupDir'>>) {
    if (!desktopBridge) return;
    setFeedback(null);
    setSalvandoSettings(true);
    try {
      const novo = await desktopBridge.saveDesktopSettings(partial);
      setSettings(prev => ({ ...prev, ...novo }));
      const lista = await desktopBridge.listarBackupsAutomaticos();
      setBackupsAuto(lista);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar preferências de backup automático.';
      setFeedback({ tipo: 'erro', texto: msg });
    } finally {
      setSalvandoSettings(false);
    }
  }

  async function handleAlterarPasta() {
    if (!desktopBridge) return;
    const res = await desktopBridge.escolherPastaBackup();
    if (!res.canceled && res.caminho) {
      await atualizarPreferencia({ autoBackupDir: res.caminho });
      setFeedback({ tipo: 'ok', texto: 'Pasta de backups automáticos atualizada!' });
    }
  }

  async function handleAbrirPasta() {
    if (!desktopBridge || !settings?.autoBackupDir) return;
    try {
      await desktopBridge.abrirPasta(settings.autoBackupDir);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível abrir a pasta de backup.';
      setFeedback({ tipo: 'erro', texto: msg });
    }
  }

  async function handleExecutarAutoAgora() {
    setFeedback(null);
    setExecutandoAuto(true);
    try {
      const res = await backupApi.executarAutomatico({
        ...(settings?.autoBackupDir ? { destinoDir: settings.autoBackupDir } : {}),
        ...(settings?.autoBackupRetention ? { retencao: settings.autoBackupRetention } : {}),
        forcar: true,
      });
      await carregarAutoBackup();
      setFeedback({
        tipo: 'ok',
        texto: res.arquivo
          ? `Backup automático criado: ${res.arquivo}`
          : 'Backup automático executado com sucesso!',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar backup automático.';
      setFeedback({ tipo: 'erro', texto: msg });
    } finally {
      setExecutandoAuto(false);
    }
  }

  function abrirConfirmacaoRestaurarAuto(item: AutoBackupItem) {
    setBackupParaRestaurar(item);
    dialogRef.current?.showModal();
  }

  function fecharConfirmacaoRestaurarAuto() {
    dialogRef.current?.close();
    setBackupParaRestaurar(null);
  }

  async function confirmarRestauracaoAuto() {
    if (!backupParaRestaurar) return;
    const nomeArquivo = backupParaRestaurar.nome;
    fecharConfirmacaoRestaurarAuto();
    setFeedback(null);
    setRestaurando(true);
    try {
      const res = await backupApi.restaurarAutomatico(nomeArquivo);
      qc.clear();
      await recarregarConfig();
      await refetch();
      await carregarAutoBackup();
      setFeedback({ tipo: 'ok', texto: res.mensagem || 'Backup automático restaurado com sucesso!' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao restaurar backup automático.';
      setFeedback({ tipo: 'erro', texto: msg });
    } finally {
      setRestaurando(false);
    }
  }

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
      await carregarAutoBackup();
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
      <style>{BACKUP_PAGE_CSS}</style>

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
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Banco SQLite</span>
        </div>
      </div>

      <div style={{ padding: '24px 28px', maxWidth: 1024, margin: '0 auto', width: '100%' }}>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          Exporte uma cópia completa do seu banco de dados local (clientes, orçamentos, cronogramas, base própria, SINAPI e CUB), configure o backup automático rotativo ou restaure um backup anterior.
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
            background: feedback.tipo === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
            border: `1px solid ${feedback.tipo === 'ok' ? 'var(--green-border)' : 'var(--red-border)'}`,
            color: feedback.tipo === 'ok' ? 'var(--green-text)' : 'var(--red-text)',
          }}>
            <span>{feedback.tipo === 'ok' ? '✓' : '⚠'}</span>
            {feedback.texto}
          </div>
        )}

        {/* Card 1: Resumo do Banco Local */}
        <div style={cardStyle}>
          <h2 style={cardTitleStyle}>Banco de dados atual</h2>
          {isLoading ? (
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Carregando informações do banco…</p>
          ) : isError ? (
            <p style={{ fontSize: 13, color: 'var(--red-text)' }}>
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
                <CountBox label="Composições GOINFRA" value={info.contagens.composicoesGoinfra ?? 0} />
                <CountBox label="Insumos GOINFRA" value={info.contagens.insumosGoinfra ?? 0} />
                <CountBox label="Registros CUB" value={info.contagens.cubValores} />
                <CountBox label="Índices Econômicos" value={info.contagens.indicesEconomicos ?? 0} />
              </div>
            </>
          ) : null}
        </div>

        {/* Card 2: Backup Automático Rotativo */}
        <div style={cardStyle}>
          <h2 style={cardTitleStyle}>Backup Automático</h2>
          {desktopBridge && settings ? (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 18 }}>
                <label className="ol-switch-label" htmlFor="auto-backup-switch">
                  <input
                    id="auto-backup-switch"
                    className="ol-switch-input"
                    type="checkbox"
                    role="switch"
                    checked={settings.autoBackupEnabled}
                    disabled={salvandoSettings}
                    onChange={e => atualizarPreferencia({ autoBackupEnabled: e.target.checked })}
                    {...({ switch: '' } as Record<string, string>)}
                  />
                  <span>
                    <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--text-primary)' }}>
                      Fazer backup automático ao fechar o aplicativo
                    </strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Cria uma cópia consistente silenciosa somente quando houver alterações no banco.
                    </span>
                  </span>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label htmlFor="auto-backup-retention" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Manter:
                  </label>
                  <select
                    id="auto-backup-retention"
                    value={settings.autoBackupRetention}
                    disabled={salvandoSettings}
                    onChange={e => atualizarPreferencia({ autoBackupRetention: Number(e.target.value) as 5 | 10 | 15 })}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--input-border)',
                      fontSize: 13,
                      color: 'var(--input-text)',
                      background: 'var(--input-bg)',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    <option value={5}>Últimos 5</option>
                    <option value={10}>Últimos 10</option>
                    <option value={15}>Últimos 15</option>
                  </select>
                </div>
              </div>

              <div style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
                marginBottom: 16,
              }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-faint)', marginBottom: 4 }}>
                  Pasta de destino
                </div>
                <div style={{
                  fontSize: 12.5,
                  color: 'var(--text-primary)',
                  fontFamily: "'DM Mono', monospace",
                  wordBreak: 'break-all',
                  marginBottom: 10,
                }}>
                  {settings.autoBackupDir}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" onClick={handleAbrirPasta} style={btnSecondary}>
                    Abrir pasta
                  </button>
                  <button type="button" onClick={handleAlterarPasta} disabled={salvandoSettings} style={btnSecondary}>
                    Alterar pasta
                  </button>
                  <button
                    type="button"
                    onClick={handleExecutarAutoAgora}
                    disabled={executandoAuto || restaurando}
                    style={btnPrimary(executandoAuto || restaurando)}
                  >
                    {executandoAuto ? 'Gerando backup…' : 'Fazer backup agora'}
                  </button>
                </div>
                <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 10, marginBottom: 0 }}>
                  Dica: você pode apontar esta pasta para seu <strong>OneDrive</strong> ou <strong>Google Drive</strong> para sincronizar seus backups automaticamente na nuvem.
                </p>
              </div>

              <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 10 }}>
                Últimos backups automáticos ({backupsAuto.length})
              </h3>
              {backupsAuto.length === 0 ? (
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: 0 }}>
                  Nenhum backup automático encontrado ainda. Clique em <strong>Fazer backup agora</strong> ou feche o aplicativo para gerar o primeiro.
                </p>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                        <th style={{ padding: '9px 12px', fontWeight: 700 }}>Arquivo</th>
                        <th style={{ padding: '9px 12px', fontWeight: 700 }}>Data / Hora</th>
                        <th style={{ padding: '9px 12px', fontWeight: 700 }}>Tamanho</th>
                        <th style={{ padding: '9px 12px', fontWeight: 700, textAlign: 'right' }}>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backupsAuto.map(item => (
                        <tr key={item.nome} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '9px 12px', fontFamily: "'DM Mono', monospace", color: 'var(--text-primary)' }}>
                            {item.nome}
                          </td>
                          <td style={{ padding: '9px 12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                            {formatarDataHora(item.criadaEm)}
                          </td>
                          <td style={{ padding: '9px 12px', fontFamily: "'DM Mono', monospace", color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                            {formatarBytes(item.tamanhoBytes)}
                          </td>
                          <td style={{ padding: '9px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              disabled={restaurando}
                              onClick={() => abrirConfirmacaoRestaurarAuto(item)}
                              style={{
                                ...btnSecondary,
                                padding: '5px 10px',
                                fontSize: 12,
                                color: 'var(--info-text)',
                                borderColor: 'var(--info-border)',
                                background: 'var(--info-bg)',
                              }}
                            >
                              Restaurar este
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
              O backup automático rotativo ao fechar o aplicativo está disponível no instalador <strong>OrçaLivre Desktop</strong>.
              Você ainda pode exportar ou restaurar backups manualmente abaixo.
            </p>
          )}
        </div>

        {/* Card 3: Exportar Backup */}
        <div style={cardStyle}>
          <h2 style={cardTitleStyle}>Exportar Backup (.db)</h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 16 }}>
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

        {/* Card 4: Restaurar Backup Manual */}
        <div style={cardStyle}>
          <h2 style={cardTitleStyle}>Restaurar Backup (.db)</h2>
          <div style={{
            padding: '12px 14px',
            borderRadius: 9,
            background: 'var(--amber-bg)',
            border: '1px solid var(--amber-border)',
            color: 'var(--amber-text)',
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
              border: '1.5px dashed var(--border-strong)',
              borderRadius: 9,
              background: 'var(--bg-subtle)',
              fontSize: 13,
              color: 'var(--text-secondary)',
              marginBottom: 14,
              cursor: 'pointer',
            }}
          />

          {arquivoSelecionado && (
            <div style={{ marginBottom: 16 }}>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
                Arquivo selecionado: <strong>{arquivoSelecionado.name}</strong> ({formatarBytes(arquivoSelecionado.size)})
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer' }}>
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

      {/* Modal nativo <dialog> de confirmação de restauração automática */}
      <dialog
        ref={dialogRef}
        className="ol-backup-dialog"
        aria-labelledby="restore-auto-title"
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          setBackupParaRestaurar(null);
        }}
      >
        <div className="ol-backup-dialog-header">
          <h1 id="restore-auto-title" style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#fff' }}>
            Confirmar restauração
          </h1>
          <button
            type="button"
            aria-label="Fechar"
            onClick={fecharConfirmacaoRestaurarAuto}
            style={{
              background: 'rgba(255,255,255,.15)',
              border: 'none',
              color: '#fff',
              width: 28,
              height: 28,
              borderRadius: 7,
              cursor: 'pointer',
              fontSize: 16,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: '20px 22px' }}>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 14 }}>
            Deseja restaurar o backup automático abaixo? Todos os dados atuais serão substituídos (uma cópia de segurança <code>.pre-restore.bak</code> será criada antes da troca).
          </p>
          {backupParaRestaurar && (
            <div style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              borderRadius: 9,
              padding: '10px 14px',
              marginBottom: 18,
              fontSize: 12.5,
              color: 'var(--text-primary)',
            }}>
              <div style={{ fontFamily: "'DM Mono', monospace", fontWeight: 600 }}>{backupParaRestaurar.nome}</div>
              <div style={{ color: 'var(--text-muted)', marginTop: 3 }}>
                {`${formatarDataHora(backupParaRestaurar.criadaEm)} · ${formatarBytes(backupParaRestaurar.tamanhoBytes)}`}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              autoFocus
              onClick={fecharConfirmacaoRestaurarAuto}
              style={btnSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmarRestauracaoAuto}
              style={{
                padding: '9px 18px',
                background: '#dc2626',
                color: 'white',
                border: 'none',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              Confirmar restauração
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

const BACKUP_PAGE_CSS = `
  .ol-switch-label {
    display: flex;
    align-items: center;
    gap: 12px;
    cursor: pointer;
    flex: 1;
    min-width: 240px;
  }
  .ol-switch-input {
    appearance: none;
    -webkit-appearance: none;
    width: 42px;
    height: 24px;
    border-radius: 999px;
    background: var(--border-strong);
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background .15s ease;
    accent-color: #0588A6;
    margin: 0;
  }
  .ol-switch-input::before {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(0,0,0,.22);
    transition: transform .15s ease;
  }
  .ol-switch-input:checked {
    background: #0588A6;
  }
  .ol-switch-input:checked::before {
    transform: translateX(18px);
  }
  .ol-switch-input:disabled {
    opacity: .55;
    cursor: not-allowed;
  }
  .ol-switch-input:focus-visible {
    outline: 3px solid #36adc6;
    outline-offset: 2px;
  }

  .ol-backup-dialog {
    padding: 0;
    border: 1px solid var(--border-color);
    border-radius: 14px;
    width: min(460px, calc(100vw - 32px));
    background: var(--bg-surface);
    color: var(--text-primary);
    box-shadow: var(--shadow-modal);
    overflow: hidden;
    margin: auto;
    font-family: 'DM Sans', sans-serif;
  }
  .ol-backup-dialog:modal {
    overscroll-behavior: contain;
  }
  .ol-backup-dialog::backdrop {
    background: var(--overlay-bg);
    overflow: hidden;
    overscroll-behavior: contain;
  }
  .ol-backup-dialog-header {
    background: linear-gradient(135deg, #025a6e 0%, #0588A6 100%);
    padding: 15px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
`;

function InfoPill({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{
      padding: '8px 12px',
      borderRadius: 8,
      background: 'var(--bg-subtle)',
      border: '1px solid var(--border-color)',
    }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-faint)' }}>
        {label}
      </div>
      <div style={{
        fontSize: 13,
        fontWeight: 600,
        color: 'var(--text-primary)',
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
      background: 'var(--info-bg)',
      border: '1px solid var(--info-border)',
    }}>
      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-brand-strong)', fontFamily: "'DM Mono', monospace" }}>
        {value.toLocaleString('pt-BR')}
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-brand)', marginTop: 2 }}>
        {label}
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-surface)',
  borderRadius: 16,
  border: '1px solid var(--border-color)',
  padding: '22px 24px',
  marginBottom: 18,
  boxShadow: 'var(--shadow-card)',
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  color: 'var(--text-primary)',
  marginBottom: 12,
};

const btnSecondary: React.CSSProperties = {
  padding: '9px 14px',
  background: 'var(--bg-surface)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--border-strong)',
  borderRadius: 9,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: "'DM Sans', sans-serif",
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
