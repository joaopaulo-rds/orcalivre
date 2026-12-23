// src/lib/desktopBridge.ts — Tipagem segura para a bridge Electron (window.orcalivreDesktop)

export interface DesktopSettings {
  autoBackupEnabled: boolean;
  autoBackupRetention: 5 | 10 | 15;
  autoBackupDir: string;
  theme?: 'light' | 'dark' | 'system';
  defaultAutoBackupDir?: string;
  userDataDir?: string;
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

export interface OrcaLivreDesktopBridge {
  isDesktop: true;
  platform: string;
  getAppVersion: () => Promise<string>;
  getDesktopSettings: () => Promise<DesktopSettings>;
  saveDesktopSettings: (partial: Partial<Pick<DesktopSettings, 'autoBackupEnabled' | 'autoBackupRetention' | 'autoBackupDir' | 'theme'>>) => Promise<DesktopSettings>;
  setNativeTheme: (mode: 'light' | 'dark' | 'system') => Promise<{ ok: boolean; theme: 'light' | 'dark' | 'system'; shouldUseDarkColors: boolean }>;
  escolherPastaBackup: () => Promise<{ canceled: boolean; caminho: string | null }>;
  abrirPasta: (caminho: string) => Promise<{ ok: boolean }>;
  listarBackupsAutomaticos: () => Promise<AutoBackupItem[]>;
  abrirUrlExterna: (url: string) => Promise<{ ok: boolean }>;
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
