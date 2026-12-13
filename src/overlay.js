// Menu que aparece por cima do jogo (botão do meio do controle)
const S = window.stark;
const btns = [...document.querySelectorAll('.b')];
let idx = 0, ps = false, busy = false;

function beep(f1, f2, vol) {
  try {
    const ac = beep.ac || (beep.ac = new AudioContext());
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.1);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12);
  } catch (e) {}
}
function focusBtn(i, silent) {
  idx = (i + btns.length) % btns.length;
  btns.forEach((b, k) => b.classList.toggle('focus', k === idx));
  btns[idx].focus();
  if (!silent) beep(1250, 0, 0.12);
}
function act(a) {
  if (busy) return; busy = true; setTimeout(() => busy = false, 400);
  if (a === 'close' && !btns[2].dataset.sure) { btns[2].dataset.sure = '1'; btns[2].textContent = 'Tem certeza? Aperte de novo pra fechar'; beep(500, 800, 0.16); return; }
  beep(700, 1300, 0.18);
  S.overlayAction(a);
}
function reset() { btns[2].textContent = 'Fechar o jogo'; delete btns[2].dataset.sure; focusBtn(0, true); }
btns.forEach((b, k) => { b.onclick = () => act(b.dataset.a); b.onmouseenter = () => { document.body.classList.remove('pad'); focusBtn(k, true); }; });

function hints() {
  const A = ps ? ['✕', '#3b6fd8'] : ['A', '#2f9e44'], B = ps ? ['○', '#d6336c'] : ['B', '#d6336c'];
  document.getElementById('hints').innerHTML = `<span><b style="background:${A[1]}">${A[0]}</b>Escolher</span><span><b style="background:${B[1]}">${B[0]}</b>Voltar ao jogo</span>`;
}
S.onOverlayInfo(info => {
  document.getElementById('title').textContent = (info && info.title) || 'Jogo aberto';
  reset(); hints();
});

document.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') focusBtn(idx + 1);
  else if (e.key === 'ArrowUp') focusBtn(idx - 1);
  else if (e.key === 'Enter' || e.key === ' ') act(btns[idx].dataset.a);
  else if (e.key === 'Escape' || e.key === 'Backspace') act('resume');
  else return;
  e.preventDefault();
});

const held = {};
setInterval(() => {
  if (!document.hasFocus()) return;
  const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
  if (!p) return;
  const isPs = /054c|playstation|dualsense|dualshock|wireless controller/i.test(p.id);
  if (isPs !== ps) { ps = isPs; hints(); }
  const b = i => p.buttons[i] && p.buttons[i].pressed, ay = p.axes[1] || 0;
  const st = { up: b(12) || ay < -0.55, down: b(13) || ay > 0.55, a: b(0), b: b(1) };
  const now = performance.now();
  for (const k in st) {
    if (st[k]) {
      if (!held[k] || ((k === 'up' || k === 'down') && now > held[k])) {
        held[k] = now + (held[k] ? 120 : 380);
        document.body.classList.add('pad');
        if (k === 'up') focusBtn(idx - 1); else if (k === 'down') focusBtn(idx + 1);
        else if (k === 'a' && held[k]) act(btns[idx].dataset.a); else if (k === 'b') act('resume');
      }
    } else delete held[k];
  }
}, 33);
reset(); hints();
