// Medição/simulação do Cursor (números p/ o RELATORIO.md).
// Uso: node scripts/medir.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { CursorCore } = require('../src/cursor-core.js');

function atravessar(lx, rotulo) {
  const c = new CursorCore();
  c.ligar('manual');
  let dx = 0; let ticks = 0;
  while (dx < 1920 && ticks < 10000) {
    for (const a of c.tick({ lx, ly: 0, rx: 0, ry: 0, btn: 0 }, ticks * 15)) {
      if (a.tipo === 'mover') dx += a.dx;
    }
    ticks++;
  }
  console.log(rotulo + ': 1920 px em ' + ticks + ' ticks = '
    + (ticks * 15) + ' ms (' + Math.round(1920 / (ticks * 0.015)) + ' px/s)');
}
atravessar(32767, 'fundo do analógico');
atravessar(24576, '3/4 de deflexão   ');
atravessar(16383, 'meia deflexão     ');
atravessar(14000, 'logo fora da zona ');

// Custo do tick do núcleo (o ajudante roda a 66 ticks/s)
const c = new CursorCore();
c.ligar('manual');
const N = 200000;
const t0 = process.hrtime.bigint();
let soma = 0;
for (let i = 0; i < N; i++) {
  soma += c.tick({ lx: 20000, ly: -15000, rx: 12000, ry: 20000, btn: 0 }, i * 15).length;
}
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log('tick do núcleo: ' + (ms / N * 1000).toFixed(2) + ' µs/tick ('
  + N + ' ticks em ' + ms.toFixed(0) + ' ms; ações=' + soma + ')');
console.log('a 66 ticks/s isso é ' + (ms / N * 66).toFixed(3)
  + ' ms de CPU por segundo no lado JS (o nativo é equivalente)');
