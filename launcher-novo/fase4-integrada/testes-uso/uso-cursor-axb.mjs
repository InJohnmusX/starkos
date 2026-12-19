// Simulação de uso do Cursor só com cruzinha/A/X/B (+ analógico),
// como o João usa: mapa do 1.42.7 mantido em 2026-12-19 —
// A = clique esquerdo, X = clique direito, B = voltar (Alt+←).
// Prova o núcleo JS (espelho do ajudante C#); o clique de verdade
// no Windows é a testar no PC dele. Uso: node uso-cursor-axb.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { CursorCore, BTN } = require('../src/cursor-core.js');

let passou = 0; let falhou = 0;
function ok(nome, cond, detalhe = '') {
  if (cond) { passou++; console.log('  ok  ' + nome); }
  else { falhou++; console.log('FALHA ' + nome + ' ' + detalhe); }
}
const pad = (o = {}) => ({ lx: 0, ly: 0, rx: 0, ry: 0, btn: 0, ...o });
const CRUZ = { cima: 0x0001, baixo: 0x0002, esq: 0x0004, dir: 0x0008 };
let t = 0;
const tick = (c, o) => c.tick(pad(o), (t += 15));
const tipos = acoes => acoes.map(a => a.tipo + (a.botao ? ':' + a.botao + ':' + a.acao : '')).join(',');

const c = new CursorCore();
console.log('== Desligado: cruzinha/A/X/B/analógico não injetam nada ==');
ok('auto não liga (só manual)', c.ligar('auto').ok === false && !c.ativo);
for (const [nome, btn] of Object.entries({ ...CRUZ, A: BTN.A, X: BTN.X, B: BTN.B })) {
  ok('desligado: ' + nome + ' = nada', tick(c, { btn, lx: 32767 }).length === 0);
}
ok('badge vazio e seta some', c.badge() === '' && !c.setaVisivel);

console.log('== Liga manual pela Guide (A segurado não clica) ==');
ok('manual liga', c.ligar('manual').ok && c.badge() === 'ligado' && c.setaVisivel);
ok('A/X/B segurados da Guide = nada',
  tick(c, { btn: BTN.A | BTN.X | BTN.B }).length === 0);
tick(c, {});

console.log('== Cruzinha no Cursor: não move nem clica ==');
for (const [nome, btn] of Object.entries(CRUZ)) {
  ok('cruzinha ' + nome + ' = nada', tick(c, { btn }).length === 0);
}

console.log('== A clica esquerdo, X clica direito, B volta ==');
ok('A desce = esquerdo', tipos(tick(c, { btn: BTN.A })) === 'botao:esquerdo:pressionar');
ok('A segurado + analógico = arrasta (move, sem repetir clique)',
  tipos(tick(c, { btn: BTN.A, lx: 32767 })) === 'mover');
ok('A solta = solta esquerdo', tipos(tick(c, {})) === 'botao:esquerdo:soltar');
ok('X desce = direito', tipos(tick(c, { btn: BTN.X })) === 'botao:direito:pressionar');
ok('X segurado + analógico = arrasta direito',
  tipos(tick(c, { btn: BTN.X, lx: 32767 })) === 'mover');
ok('X solta = solta direito', tipos(tick(c, {})) === 'botao:direito:soltar');
ok('B desce = voltar (nunca direito)', tipos(tick(c, { btn: BTN.B })) === 'voltar');
ok('B segurado não repete', tick(c, { btn: BTN.B }).length === 0);
ok('B solta = nada', tick(c, {}).length === 0);
ok('B de novo = voltar de novo', tipos(tick(c, { btn: BTN.B })) === 'voltar');
tick(c, {});

console.log('== Guide por cima: suspende, B fecha sem vazar, retoma ==');
tick(c, { btn: BTN.X }); // direito preso
const susp = c.suspender('guide');
ok('suspender solta o direito preso',
  tipos(susp.acoes) === 'botao:direito:soltar' && c.badge() === 'pausado' && !c.setaVisivel);
ok('suspenso: A/X/B/analógico = nada p/ o jogo',
  tick(c, { btn: BTN.A | BTN.X | BTN.B, lx: 32767 }).length === 0);
c.retomar('guide');
ok('B/X ainda segurados ao fechar a Guide = nada',
  tick(c, { btn: BTN.B | BTN.X }).length === 0);
tick(c, {});
ok('depois de soltar, B volta normal', tipos(tick(c, { btn: BTN.B })) === 'voltar');
tick(c, {});

console.log('== Desligar: solta tudo, some a seta, nada injeta ==');
tick(c, { btn: BTN.A | BTN.X });
const off = c.desligar();
ok('desligar solta esquerdo+direito', off.acoes.length === 2 && !c.ativo && !c.setaVisivel);
ok('desligado de novo: A/X/B = nada',
  tick(c, { btn: BTN.A | BTN.X | BTN.B, lx: 32767 }).length === 0);

console.log(`uso-cursor-axb: ${passou} passou, ${falhou} falhou`);
process.exit(falhou ? 1 : 0);
