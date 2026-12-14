// Teclado na tela: escreve direto no jogo ou app que está na frente
const S = window.stark;
const ROWS = [['1','2','3','4','5','6','7','8','9','0'], ['q','w','e','r','t','y','u','i','o','p'], ['a','s','d','f','g','h','j','k','l','ç'], ['⇧','z','x','c','v','b','n','m','?','!'], ['@','.',',','espaço','apagar','enviar']];
let shift = false, r = 1, c = 0, typed = '';
const label = k => k.length === 1 && shift ? k.toUpperCase() : k;
function draw() {
  document.getElementById('rows').innerHTML = ROWS.map((row, i) => `<div class="r">${row.map((k, j) => {
    const cls = 'key' + (k === 'espaço' ? ' w4' : k.length > 1 && k !== '⇧' ? ' w2' : '') + (k === 'enviar' ? ' go' : '') + (k === '⇧' && shift ? ' on' : '') + (i === r && j === c ? ' f' : '');
    return `<button class="${cls}">${label(k)}</button>`;
  }).join('')}</div>`).join('');
  document.getElementById('txt').textContent = typed.slice(-60);
}
function beep(f) { try { const a = beep.a || (beep.a = new AudioContext()), t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.08); } catch (e) {} }
function press() {
  const k = ROWS[r][c];
  if (k === '⇧') shift = !shift;
  else if (k === 'apagar') back();
  else if (k === 'espaço') write(' ');
  else if (k === 'enviar') return send();
  else { write(label(k)); if (shift) shift = false; }
  draw();
}
// o texto fica aqui; ao enviar, o StarkOS volta pro jogo e escreve tudo de uma vez
function write(t) { typed += t; beep(900); }
function back() { typed = typed.slice(0, -1); beep(600); draw(); }
function send() { const t = typed; typed = ''; beep(1300); S.kbdSend(t); }
function mv(dr, dc) {
  r = (r + dr + ROWS.length) % ROWS.length;
  c = Math.min(ROWS[r].length - 1, Math.max(0, dc ? (c + dc + ROWS[r].length) % ROWS[r].length : Math.round(c * ROWS[r].length / ROWS[(r - dr + ROWS.length) % ROWS.length].length)));
  beep(1250); draw();
}
S.onPad(k => {
  if (k === 'up') mv(-1, 0); else if (k === 'down') mv(1, 0); else if (k === 'left') mv(0, -1); else if (k === 'right') mv(0, 1);
  else if (k === 'a') press(); else if (k === 'x') back(); else if (k === 'y') { write(' '); draw(); }
  else if (k === 'start') send(); else if (k === 'b') S.kbdClose();
  else if (k === 'lb') { shift = !shift; draw(); }
});
S.onKbdOpen(() => { typed = ''; shift = false; r = 1; c = 0; draw(); });
draw();

// o teclado sempre cabe inteiro na janela (em TVs com zoom ele ficava cortado em cima)
function fit() {
  const k = document.querySelector('.k'); if (!k) return;
  k.style.zoom = 1;
  const h = k.getBoundingClientRect().height + 24, w = k.getBoundingClientRect().width + 24;
  const z = Math.min(1, innerHeight / h, innerWidth / w);
  k.style.zoom = z < 1 ? z.toFixed(3) : 1;
}
addEventListener('resize', fit); S.onKbdOpen(() => setTimeout(fit, 30)); setTimeout(fit, 50);
