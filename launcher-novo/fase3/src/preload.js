'use strict';
/*
 * Ponte da shell 1.5.1 com o processo principal (Fase 1).
 * A shell troca o fetch("/api/...") por window.starkNovo.api(rota, dados),
 * com o mesmo formato de chamada/resposta. Nada além disso é exposto:
 * sem Node, sem ipcRenderer cru, sem acesso a arquivo.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('starkNovo', {
  api: (rota, dados, timeoutMs) => {
    if (typeof rota !== 'string' || !rota.startsWith('/api/')) {
      return Promise.resolve({ ok: false, erro: 'rota inválida' });
    }
    return ipcRenderer.invoke('stark-novo:api', rota, dados ?? null, timeoutMs)
      .catch(e => ({ ok: false, erro: 'o StarkOS Novo não respondeu: ' + (e && e.message ? e.message : e) }));
  },
  // Binários (capa/foto ao vivo) pelo protocolo próprio do main,
  // que só serve arquivo permitido (src/recursos.js).
  urlRecurso: rota => {
    const r = String(rota || '');
    return r.startsWith('/api/') ? 'stark-novo://recurso' + r : '';
  },
  // Guide ligada (Fase 2); eventos do ajudante (isolamento/input
  // evdev) ainda não: cruzinha anda pela Gamepad API.
  capacidades: { eventos: false, guide: true },
  // Eventos do main p/ a tela (ex.: fila de downloads mudou).
  onEvento: fn => {
    if (typeof fn !== 'function') return () => {};
    const ouvinte = (_e, evento) => { try { fn(evento); } catch (err) { /* tela decide */ } };
    ipcRenderer.on('stark-novo:evento', ouvinte);
    return () => ipcRenderer.removeListener('stark-novo:evento', ouvinte);
  },
  versao: '0.2.0-fase2-guide',
});
