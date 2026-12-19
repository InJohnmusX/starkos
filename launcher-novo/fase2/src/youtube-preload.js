'use strict';
/*
 * StarkOS launcher novo (Fase 1) — preload da janela do YouTube TV.
 *
 * Controle = MESMO padrão provado do launcher atual (webapp-preload.js
 * 1.42.7), sem regredir: cruzinha/analógico esquerdo → setas (repete
 * segurando: 380 ms p/ começar, depois a cada 110 ms), A → Enter,
 * B → Escape (Voltar dentro do YouTube), X → play/pause, LB/RB →
 * faixa anterior/próxima. Polling de 30 ms, só com a janela focada.
 *
 * Único acréscimo: B SEGURADO (≥800 ms) manda 'youtube:sair' e o main
 * fecha a janela voltando p/ a home — o Escape do toque curto continua
 * saindo no aperto, igual ao atual (segurar também já mandou o Voltar;
 * como a janela fecha, o Voltar extra não tem efeito visível).
 *
 * Gancho Fase 2/3 (teclado StarkOS na busca): quando um campo de texto
 * ganha/perde foco, avisa 'youtube:campo-busca' com {tipo, tag, role}
 * — NUNCA o texto digitado. Nesta fase o main só repassa o aviso;
 * quem abre o teclado é a fase 2/3. Nada abre sozinho aqui.
 */

// Núcleo puro (testável sem Electron): dado o estado dos botões e o
// relógio, devolve as teclas/ações a enviar. Mesmos tempos do atual.
function criarControlador(enviar) {
  const held = {};
  let bDesde = null;
  let bSaiu = false;
  return function passo(st, agora) {
    for (const k in st) {
      if (st[k]) {
        if (!held[k]) { held[k] = agora + 380; enviar('webapp:key', k); }
        else if (['Up', 'Down', 'Left', 'Right'].includes(k) && agora > held[k]) {
          held[k] = agora + 110; enviar('webapp:key', k);
        }
      } else delete held[k];
    }
    // B segurado = sair p/ a home (Escape do toque já foi no aperto).
    if (st.Escape) {
      if (bDesde === null) { bDesde = agora; bSaiu = false; }
      else if (!bSaiu && agora - bDesde >= 800) { bSaiu = true; enviar('youtube:sair'); }
    } else { bDesde = null; bSaiu = false; }
  };
}

function estadoDoControle(p) {
  const b = i => !!(p.buttons[i] && p.buttons[i].pressed);
  const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  return {
    Up: b(12) || ay < -0.55, Down: b(13) || ay > 0.55,
    Left: b(14) || ax < -0.55, Right: b(15) || ax > 0.55,
    Enter: b(0), Escape: b(1),
    MediaPlayPause: b(2), MediaPreviousTrack: b(4), MediaNextTrack: b(5),
  };
}

function ehCampoDeTexto(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea') return true;
  const role = el.getAttribute && el.getAttribute('role');
  if (role === 'searchbox' || role === 'textbox') return true;
  return !!(el.isContentEditable);
}

// Bootstrap só dentro do Electron (no Node dos testes, nada roda).
if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
  let ipcRenderer = null;
  try { ({ ipcRenderer } = require('electron')); } catch (e) { /* fora do Electron */ }
  if (ipcRenderer) {
    const passo = criarControlador((canal, valor) => ipcRenderer.send(canal, valor));
    setInterval(() => {
      if (!document.hasFocus()) return;
      const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
      if (!p) return;
      passo(estadoDoControle(p), performance.now());
    }, 30);

    // Gancho do teclado (Fase 2/3): só avisa foco em campo de texto.
    const avisar = tipo => e => {
      if (!ehCampoDeTexto(e.target)) return;
      ipcRenderer.send('youtube:campo-busca', {
        tipo,
        tag: e.target.tagName.toLowerCase(),
        role: (e.target.getAttribute && e.target.getAttribute('role')) || null,
      });
    };
    document.addEventListener('focusin', avisar('foco'), true);
    document.addEventListener('focusout', avisar('saiu'), true);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { criarControlador, estadoDoControle, ehCampoDeTexto };
}
