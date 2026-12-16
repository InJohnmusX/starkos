// Notificação própria do StarkOS: vidro no canto, barra de tempo, contador
// da fila e um som curtinho próprio (só se os sons estiverem ligados).
let ac = null;
function chime() {
  try {
    ac = ac || new AudioContext();
    const t0 = ac.currentTime;
    [880, 1318].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = t0 + i * 0.09;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.36);
    });
  } catch (e) {}
}
window.stark.onNotice(d => {
  document.getElementById('t').textContent = d.title || '';
  document.getElementById('x').textContent = d.text || '';
  document.getElementById('i').src = d.img || 'store-icon.png';
  const fila = document.getElementById('fila');
  fila.hidden = !d.fila;
  fila.textContent = d.fila ? '+' + d.fila : '';
  const n = document.getElementById('n');
  n.classList.toggle('semanim', !!d.reduzir);
  n.style.animation = 'none'; void n.offsetWidth; n.style.animation = '';
  const bar = document.getElementById('bar');
  bar.style.transition = 'none'; bar.style.width = '100%';
  void bar.offsetWidth;
  bar.style.transition = 'width ' + (d.dur || 4500) + 'ms linear';
  bar.style.width = '0%';
  if (d.som) chime();
});
