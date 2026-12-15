// Teclado na tela: digitação AO VIVO — cada letra aparece na hora no campo/chat do app ou jogo
// (o foco fica lá atrás; este teclado só recebe os botões do controle). Abrindo num campo que já
// tem texto, o texto vem selecionado (azul, igual ao Edge do Xbox): X apaga tudo, a primeira
// letra escreve por cima, apagar limpa a seleção e B fecha sem apagar nada.
// Em jogo (collect): o jogo fica parado atrás do teclado, o texto fica aqui e só entra no chat ao enviar.
const S = window.stark;
const ROWS = [['1','2','3','4','5','6','7','8','9','0'], ['q','w','e','r','t','y','u','i','o','p'], ['a','s','d','f','g','h','j','k','l','ç'], ['⇧','z','x','c','v','b','n','m','?','!'], ['@','.',',','espaço','apagar','enviar']];
let shift = false, r = 1, c = 0, typed = '', selected = false, collect = false;
const label = k => k.length === 1 && shift ? k.toUpperCase() : k;
function draw() {
  document.getElementById('rows').innerHTML = ROWS.map((row, i) => `<div class="r">${row.map((k, j) => {
    const cls = 'key' + (k === 'espaço' ? ' w4' : k.length > 1 && k !== '⇧' ? ' w2' : '') + (k === 'enviar' ? ' go' : '') + (k === '⇧' && shift ? ' on' : '') + (i === r && j === c ? ' f' : '');
    return `<button class="${cls}">${label(k)}</button>`;
  }).join('')}</div>`).join('');
  const txt = document.getElementById('txt');
  const mostra = typed.slice(-60);
  txt.innerHTML = selected && mostra ? `<span class="sel">${mostra.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>` : '';
  if (!selected) txt.textContent = mostra;
  document.getElementById('hint').textContent = selected
    ? 'X apaga tudo · A escreve por cima · B fecha sem apagar'
    : collect
      ? 'Jogo parado · escreva aqui · Start volta pro jogo e digita no chat · B volta sem enviar'
      : 'A escreve · X apaga · Y espaço · Start envia · B fecha';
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
// escreve na hora no app/jogo; com o texto antigo selecionado, a primeira letra escreve por cima
function write(t) {
  if (selected) { S.kbdKey('all'); typed = t; selected = false; } else typed += t;
  S.kbdType(t); beep(900);
}
// X/Quadrado e a tecla apagar: com seleção apaga TUDO que estava no campo; sem seleção, uma letra
function back() {
  if (selected) { S.kbdKey('all'); S.kbdKey('back'); typed = ''; selected = false; }
  else { typed = typed.slice(0, -1); S.kbdKey('back'); }
  beep(600); draw();
}
function send() { typed = ''; selected = false; beep(1300); S.kbdSend(); } // enviar = Enter ao vivo lá no campo/chat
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
S.onKbdOpen(d => { typed = String((d && d.text) || ''); selected = !!(d && d.selected && typed); collect = !!(d && d.collect); shift = false; r = 1; c = 0; draw(); });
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
