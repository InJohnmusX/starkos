// Aviso especial de estrela nova / subida de nível: mesmo vidro das
// notificações do StarkOS, animação e som diferentes pra cada nível.
// Respeita sons desligados e reduzir animações (vêm no payload do main).
const S = window.stark;
const $ = id => document.getElementById(id);
function tone(freqs, gap, dur, vol, type) {
  try {
    const a = tone.a || (tone.a = new AudioContext()), t0 = a.currentTime;
    freqs.forEach((f, i) => {
      const t = t0 + i * gap, o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
    });
  } catch (e) {}
}
const SOUNDS = {
  branca: () => tone([1318, 1760], 0.09, 0.35, 0.12),
  azul: () => tone([988, 1318, 1760], 0.08, 0.4, 0.14, 'triangle'),
  dourada: () => tone([784, 988, 1175, 1568, 2093], 0.07, 0.55, 0.14, 'triangle'),
  supernova: () => { tone([523, 659, 784, 1047, 1319, 1568, 2093], 0.065, 0.7, 0.16, 'triangle'); tone([131, 196], 0.2, 0.9, 0.12, 'sawtooth'); },
  nivel: () => tone([659, 880, 1109, 1319, 1760], 0.08, 0.6, 0.15, 'triangle')
};
function burst(card, color) {
  for (let i = 0; i < 26; i++) {
    const p = document.createElement('i'); p.className = 'boom';
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 160;
    p.style.background = i % 3 ? color : '#fff';
    p.style.setProperty('--x', Math.cos(a) * d + 'px'); p.style.setProperty('--y', Math.sin(a) * d * 0.5 + 'px');
    p.style.animation = `fly ${0.8 + Math.random() * 0.6}s ease-out ${0.2 + Math.random() * 0.3}s forwards`;
    card.appendChild(p); setTimeout(() => p.remove(), 2000);
  }
}
let hideT;
S.onEstrela(o => {
  const c = $('c'), nivel = o.kind === 'nivel';
  c.className = 'card ' + (nivel ? 'nivel dourada' : o.t) + (o.reduzir ? ' semanim' : '');
  $('ic').innerHTML = nivel ? String(o.level || '')
    : o.icon ? `<img src="${o.icon}" width="56" height="56" style="border-radius:10px" alt="">` : starSvg(o.t, 62);
  $('k').textContent = nivel ? '★ ' + o.tierName : (o.complete ? '★ ' : '') + o.tierName + ' · +' + o.points;
  $('n').textContent = o.name;
  $('d').textContent = (o.game ? o.game + ' — ' : '') + (o.desc || '');
  const lvbar = $('lvbar'), lvfill = $('lvfill');
  lvbar.hidden = !nivel;
  if (nivel) {
    lvfill.style.transition = 'none'; lvfill.style.width = '0%';
    void lvfill.offsetWidth;
    lvfill.style.transition = '';
    lvfill.style.width = Math.max(4, Math.min(100, Math.round((o.into || 0) / (o.need || 100) * 100))) + '%';
  }
  const dur = o.dur || (nivel || o.t === 'supernova' || o.complete ? 6500 : 5200);
  const bar = $('bar');
  bar.style.transition = 'none'; bar.style.width = '100%';
  void c.offsetWidth;
  c.classList.add('show');
  bar.style.transition = 'width ' + dur + 'ms linear'; bar.style.width = '0%';
  if (o.som !== false) (nivel ? SOUNDS.nivel : SOUNDS[o.t] || SOUNDS.branca)();
  if (!o.reduzir && (nivel || o.t === 'supernova' || o.complete)) burst(c, nivel ? '#ffd23f' : '#ff6bd6');
  else if (!o.reduzir && o.t === 'dourada') burst(c, '#ffd23f');
  clearTimeout(hideT);
  hideT = setTimeout(() => { c.classList.remove('show'); if (!o.reduzir) c.classList.add('hide'); }, Math.max(1000, dur - 700));
});
