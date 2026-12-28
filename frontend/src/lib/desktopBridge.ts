// src/lib/desktopBridge.ts — Tipagem segura para a bridge Electron (window.orcalivreDesktop)

export interface DesktopSettings {
  autoBackupEnabled: boolean;
  autoBackupRetention: 5 | 10 | 15;
  autoBackupDir: string;
  theme?: 'light' | 'dark' | 'system';
  mcpReadOnly?: boolean;
  defaultAutoBackupDir?: string;
  userDataDir?: string;
}

export interface McpConfigInfo {
  readOnly: boolean;
  mcpScriptPath: string;
  dbPath: string;
  configJson: string;
  claudeConfigPath: string;
  claudeConfigurado: boolean;
  scriptExiste: boolean;
}

export interface McpConfigureClaudeResult {
  ok: boolean;
  configPath?: string;
  backupCriado?: string | null;
  servidoresConfigurados?: string[];
  error?: string;
}

export interface McpTestConnectionResult {
  ok: boolean;
  serverInfo?: { name?: string; version?: string };
  totalTools?: number;
  tools?: string[];
  readOnly?: boolean;
  latenciaMs?: number;
  error?: string;
}

export interface AutoBackupItem {
  nome: string;
  caminho: string;
  tamanhoBytes: number;
  criadaEm: string;
}

export interface UpdateDownloadProgress {
  etapa: 'baixando' | 'backup' | 'instalando' | 'erro';
  bytesBaixados: number;
  totalBytes: number;
  percentual: number;
  mensagem: string;
}

export type PdfFormato = 'A4' | 'A3' | 'A2' | 'A1';
export type PdfOrientacao = 'portrait' | 'landscape';

export interface ExportarPdfOptions {
  nomeArquivo: string;
  formato?: PdfFormato;
  orientacao?: PdfOrientacao;
  margemMm?: number;
  margemBaseMm?: number;
  rodapeTexto?: string;
}

export interface ExportarPdfResult {
  ok: boolean;
  canceled: boolean;
  filePath?: string;
  tamanhoBytes?: number;
  error?: string;
  fallbackBrowser?: boolean;
}

export interface OrcaLivreDesktopBridge {
  isDesktop: true;
  platform: string;
  getAppVersion: () => Promise<string>;
  getDesktopSettings: () => Promise<DesktopSettings>;
  saveDesktopSettings: (partial: Partial<Pick<DesktopSettings, 'autoBackupEnabled' | 'autoBackupRetention' | 'autoBackupDir' | 'theme' | 'mcpReadOnly'>>) => Promise<DesktopSettings>;
  setNativeTheme: (mode: 'light' | 'dark' | 'system') => Promise<{ ok: boolean; theme: 'light' | 'dark' | 'system'; shouldUseDarkColors: boolean }>;
  escolherPastaBackup: () => Promise<{ canceled: boolean; caminho: string | null }>;
  abrirPasta: (caminho: string) => Promise<{ ok: boolean }>;
  listarBackupsAutomaticos: () => Promise<AutoBackupItem[]>;
  abrirUrlExterna: (url: string) => Promise<{ ok: boolean }>;
  exportarPdfPagina?: (opts: ExportarPdfOptions) => Promise<ExportarPdfResult>;
  getMcpConfig: (opts?: { readOnly?: boolean }) => Promise<McpConfigInfo>;
  configurarClaudeDesktop: (opts?: { readOnly?: boolean }) => Promise<McpConfigureClaudeResult>;
  testarConexaoMcp: (opts?: { readOnly?: boolean }) => Promise<McpTestConnectionResult>;
  baixarEInstalarAtualizacao: (downloadUrl: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateDownloadProgress: (cb: (data: UpdateDownloadProgress) => void) => () => void;
}

declare global {
  interface Window {
    orcalivreDesktop?: OrcaLivreDesktopBridge;
  }
}

export function getDesktopBridge(): OrcaLivreDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.orcalivreDesktop?.isDesktop ? window.orcalivreDesktop : null;
}
