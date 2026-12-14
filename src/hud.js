// Desempenho ao vivo, pequeno, no canto da tela
const $ = id => document.getElementById(id);
window.stark.onStatus(line => {
  const p = line.split('|');
  if (p[0] !== 'PERF') return;
  $('c').textContent = p[1] + '%'; $('r').textContent = p[2] + '%'; $('g').textContent = p[3] === '-' ? '--' : p[3] + '%';
});
const clock = () => { $('t').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
clock(); setInterval(clock, 10000);
