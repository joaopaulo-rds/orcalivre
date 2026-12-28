'use strict';
// desktop/preload.js — Bridge mínima e segura entre main process e renderer
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('orcalivreDesktop', {
  isDesktop: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('desktop:get-app-version'),
  getDesktopSettings: () => ipcRenderer.invoke('desktop:get-settings'),
  saveDesktopSettings: (partial) => ipcRenderer.invoke('desktop:save-settings', partial),
  setNativeTheme: (mode) => ipcRenderer.invoke('desktop:set-native-theme', mode),
  escolherPastaBackup: () => ipcRenderer.invoke('desktop:escolher-pasta-backup'),
  abrirPasta: (caminho) => ipcRenderer.invoke('desktop:abrir-pasta', caminho),
  listarBackupsAutomaticos: () => ipcRenderer.invoke('desktop:listar-backups-automaticos'),
  abrirUrlExterna: (url) => ipcRenderer.invoke('desktop:abrir-url-externa', url),
  exportarPdfPagina: (opts) => ipcRenderer.invoke('desktop:exportar-pdf-pagina', opts),
  getMcpConfig: (opts) => ipcRenderer.invoke('desktop:get-mcp-config', opts),
  configurarClaudeDesktop: (opts) => ipcRenderer.invoke('desktop:configurar-claude-desktop', opts),
  testarConexaoMcp: (opts) => ipcRenderer.invoke('desktop:testar-conexao-mcp', opts),
  baixarEInstalarAtualizacao: (downloadUrl) =>
    ipcRenderer.invoke('desktop:baixar-e-instalar-atualizacao', downloadUrl),
  onUpdateDownloadProgress: (cb) => {
    const listener = (_evt, data) => cb(data);
    ipcRenderer.on('desktop:update-download-progress', listener);
    return () => ipcRenderer.removeListener('desktop:update-download-progress', listener);
  },
});
