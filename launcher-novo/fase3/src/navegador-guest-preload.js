'use strict';
/*
 * Preload da aba (guest) do Navegador — mundo isolado, nada exposto
 * p/ a página. Só avisa o main:
 *  - campo de texto ganhou foco (clique A, cruzinha+A, toque) ->
 *    main abre o teclado StarkOS ao vivo. NUNCA manda o texto
 *    digitado, só o modo (texto/email/senha). É o mesmo gancho
 *    provado da busca do YouTube; o teclado gigante do Windows
 *    morre no killosk do teclado-main ao abrir.
 *  - botão direito -> menu de contexto da casca (sem menu do Windows).
 * Sem Electron (teste), nada roda.
 */
let ipcRenderer = null;
try { ({ ipcRenderer } = require('electron')); } catch (e) { /* fora do Electron */ }

function modoDoCampo(el) {
  if (!el || !el.tagName) return null;
  const tag = el.tagName.toLowerCase();
  const tipo = (el.getAttribute && el.getAttribute('type') || '').toLowerCase();
  if (tag === 'textarea' || el.isContentEditable) return 'texto';
  if (tag !== 'input') {
    const role = el.getAttribute && el.getAttribute('role');
    return (role === 'searchbox' || role === 'textbox') ? 'texto' : null;
  }
  if (tipo === 'password') return 'senha';
  if (tipo === 'email') return 'email';
  if (['', 'text', 'search', 'tel', 'url', 'number'].includes(tipo)) return 'texto';
  return null;
}

if (ipcRenderer && typeof document !== 'undefined') {
  document.addEventListener('focusin', e => {
    const modo = modoDoCampo(e.target);
    if (modo) ipcRenderer.send('navegador:campo', { modo });
  }, true);
  document.addEventListener('contextmenu', e => {
    e.preventDefault();
    ipcRenderer.send('navegador:contexto', { x: e.clientX, y: e.clientY });
  }, true);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { modoDoCampo };
}
