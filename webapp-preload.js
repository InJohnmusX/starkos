// Apps de TV (YouTube): o controle vira as setas, Enter e Voltar
const { ipcRenderer } = require('electron');
const held = {};
setInterval(() => {
  if (!document.hasFocus()) return;
  const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
  if (!p) return;
  const b = i => p.buttons[i] && p.buttons[i].pressed;
  const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  const st = {
    Up: b(12) || ay < -0.55, Down: b(13) || ay > 0.55, Left: b(14) || ax < -0.55, Right: b(15) || ax > 0.55,
    Enter: b(0), Escape: b(1), MediaPlayPause: b(2), MediaPreviousTrack: b(4), MediaNextTrack: b(5)
  };
  const now = performance.now();
  for (const k in st) {
    if (st[k]) {
      if (!held[k]) { held[k] = now + 380; ipcRenderer.send('webapp:key', k); }
      else if (['Up', 'Down', 'Left', 'Right'].includes(k) && now > held[k]) { held[k] = now + 110; ipcRenderer.send('webapp:key', k); }
    } else delete held[k];
  }
}, 30);
