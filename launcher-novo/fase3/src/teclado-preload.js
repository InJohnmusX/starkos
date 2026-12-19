'use strict';
/* Ponte da janela do teclado (Fase 2): só os canais do teclado,
 * sem Node nem ipcRenderer cru na página. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tecladoPonte', {
  onAbrir: fn => ipcRenderer.on('teclado:abrir', (_e, d) => fn(d || {})),
  onPad: fn => ipcRenderer.on('teclado:pad',
    (_e, botao, apertado) => fn(botao, !!apertado)),
  digitar: t => ipcRenderer.invoke('teclado:digitar', String(t)),
  apagar: n => ipcRenderer.invoke('teclado:apagar', n || 1),
  apagarTudo: () => ipcRenderer.invoke('teclado:apagar-tudo'),
  especial: nome => ipcRenderer.invoke('teclado:especial', String(nome)),
  fechar: enviar => ipcRenderer.invoke('teclado:fechar', !!enviar),
});
