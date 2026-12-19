'use strict';
/*
 * Ponte da casca do Navegador (renderer/navegador.html) com o main.
 * Mínima: estado, salvar favoritos/histórico/abas, clique/rolagem/
 * tecla na aba ativa, teclado StarkOS, baixar mídia, papel de
 * parede, fechar. Sem Node, sem ipcRenderer cru.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('navegadorPonte', {
  estado: () => ipcRenderer.invoke('navegador:estado'),
  salvar: dados => ipcRenderer.invoke('navegador:salvar', dados),
  config: dados => ipcRenderer.invoke('navegador:config', dados),
  clicar: dados => ipcRenderer.invoke('navegador:clicar', dados),
  rolar: dados => ipcRenderer.invoke('navegador:rolar', dados),
  tecla: dados => ipcRenderer.invoke('navegador:tecla', dados),
  teclado: dados => ipcRenderer.invoke('navegador:teclado', dados),
  baixarMidia: dados => ipcRenderer.invoke('navegador:baixar-midia', dados),
  papelParede: dados => ipcRenderer.invoke('navegador:papel-parede', dados),
  copiar: texto => ipcRenderer.invoke('navegador:copiar', texto),
  fechar: () => ipcRenderer.invoke('navegador:fechar'),
  onEvento: fn => {
    if (typeof fn !== 'function') return () => {};
    const ouvinte = (_e, evento) => { try { fn(evento); } catch (err) { /* casca decide */ } };
    ipcRenderer.on('navegador:evento', ouvinte);
    return () => ipcRenderer.removeListener('navegador:evento', ouvinte);
  },
});
