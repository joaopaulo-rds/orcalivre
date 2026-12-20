'use strict';
// desktop/preload.js — Bridge mínima e segura entre main process e renderer
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('obrasmaisDesktop', {
  isDesktop: true,
  platform: process.platform,
});
