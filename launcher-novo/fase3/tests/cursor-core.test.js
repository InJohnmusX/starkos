'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { CursorCore, BTN, CONSTANTES, posicaoSeta } = require('../src/cursor-core');

const pad = (o = {}) => ({ lx: 0, ly: 0, rx: 0, ry: 0, btn: 0, ...o });
function ligado() {
  const c = new CursorCore();
  assert.equal(c.ligar('manual').ok, true);
  c.tick(pad({}), -15); // soltou o A da Guide: próximo aperto clica
  return c;
}

test('só manual liga: auto/app/jogo/stream/foco são recusados', () => {
  const c = new CursorCore();
  for (const origem of ['auto', 'app', 'jogo', 'stream', 'foco', 'navegador', undefined, null]) {
    const r = c.ligar(origem);
    assert.equal(r.ok, false, String(origem));
    assert.equal(c.ativo, false);
    assert.equal(c.setaVisivel, false);
    assert.equal(c.badge(), '');
  }
  assert.equal(c.ligar('manual').ok, true);
  assert.equal(c.origem, 'manual');
  assert.equal(c.badge(), 'ligado');
  assert.equal(c.setaVisivel, true);
});

test('desligado não injeta nada, nem analógico no fundo nem A/X/B', () => {
  const c = new CursorCore();
  for (let i = 0; i < 100; i++) {
    assert.deepEqual(c.tick(pad({ lx: 32767, ly: 32767, btn: BTN.A | BTN.X | BTN.B }), i * 15), []);
  }
});

test('analógico: zona morta, precisão no centro, teto no fundo', () => {
  const c = ligado();
  // dentro da zona morta redonda: nada anda
  for (let i = 0; i < 50; i++) {
    assert.deepEqual(c.tick(pad({ lx: 9000, ly: 0 }), i * 15), []);
  }
  // fundo do analógico: ~26 px/tick = atravessa 1920 em ~1,1 s
  let dx = 0;
  for (let i = 0; i < 74; i++) { // 74 ticks = 1110 ms
    for (const a of c.tick(pad({ lx: 32767 }), 1000 + i * 15)) if (a.tipo === 'mover') dx += a.dx;
  }
  assert.ok(dx >= 1850 && dx <= 1950, 'dx em 1,11 s = ' + dx);
  // meia deflexão: lento e preciso (ordem de 150 px/s)
  const c2 = ligado();
  let dx2 = 0;
  for (let i = 0; i < 67; i++) { // ~1 s
    for (const a of c2.tick(pad({ lx: 16383 }), i * 15)) if (a.tipo === 'mover') dx2 += a.dx;
  }
  assert.ok(dx2 > 80 && dx2 < 260, 'dx meia deflexão 1 s = ' + dx2);
  // diagonal preserva direção e não passa do teto por eixo
  const c3 = ligado();
  let mx = 0; let my = 0;
  for (let i = 0; i < 67; i++) {
    for (const a of c3.tick(pad({ lx: 23170, ly: -23170 }), i * 15)) {
      if (a.tipo === 'mover') { mx += a.dx; my += a.dy; }
    }
  }
  assert.ok(Math.abs(mx - my) <= 2, `diagonal ${mx},${my}`);
  assert.ok(mx <= 67 * CONSTANTES.TETO_PX_TICK);
});

test('analógico gasto parado ~1 s vira novo centro (seta não anda sozinha)', () => {
  const c = ligado();
  let andou = 0;
  // deriva constante de 12000 (fora da zona morta) sem mexer:
  // no começo anda um pouco, depois recalibra e para
  for (let i = 0; i < 200; i++) {
    for (const a of c.tick(pad({ lx: 12000 }), i * 15)) if (a.tipo === 'mover') andou += a.dx;
  }
  const depois = andou;
  for (let i = 200; i < 300; i++) {
    for (const a of c.tick(pad({ lx: 12000 }), i * 15)) if (a.tipo === 'mover') andou += a.dx;
  }
  assert.equal(andou, depois, 'depois de recalibrar não anda mais');
});

test('A esquerdo e X direito, segurar arrasta, soltar solta', () => {
  const c = ligado();
  assert.deepEqual(c.tick(pad({ btn: BTN.A }), 0),
    [{ tipo: 'botao', botao: 'esquerdo', acao: 'pressionar' }]);
  assert.deepEqual(c.tick(pad({ btn: BTN.A, lx: 32767 }), 15)
    .filter(a => a.tipo === 'botao'), []); // segurado: não repete
  assert.deepEqual(c.tick(pad({}), 30),
    [{ tipo: 'botao', botao: 'esquerdo', acao: 'soltar' }]);
  assert.deepEqual(c.tick(pad({ btn: BTN.X }), 45),
    [{ tipo: 'botao', botao: 'direito', acao: 'pressionar' }]);
  assert.deepEqual(c.tick(pad({ btn: BTN.X, lx: 32767 }), 60)
    .filter(a => a.tipo === 'botao'), []); // X segurado arrasta
  assert.deepEqual(c.tick(pad({}), 75),
    [{ tipo: 'botao', botao: 'direito', acao: 'soltar' }]);
});

test('B é só voltar: uma vez por aperto, nunca clique direito', () => {
  const c = ligado();
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 0), [{ tipo: 'voltar' }]);
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 15), []); // segurar não repete
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 30), []);
  assert.deepEqual(c.tick(pad({}), 45), []); // soltar não faz nada
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 60), [{ tipo: 'voltar' }]);
  c.tick(pad({}), 75);
  // B durante arrasto com A: volta sem soltar nem prender clique
  c.tick(pad({ btn: BTN.A }), 90);
  assert.deepEqual(c.tick(pad({ btn: BTN.A | BTN.B }), 105), [{ tipo: 'voltar' }]);
  assert.deepEqual(c.tick(pad({}), 120),
    [{ tipo: 'botao', botao: 'esquerdo', acao: 'soltar' }]);
});

test('X/B segurados ao ligar ou retomar não vazam p/ o jogo', () => {
  const c = new CursorCore();
  c.ligar('manual');
  // X/B já segurados vindos da Guide: nada até soltar e reapertar
  assert.deepEqual(c.tick(pad({ btn: BTN.X | BTN.B }), 0), []);
  assert.deepEqual(c.tick(pad({}), 15), []);
  assert.deepEqual(c.tick(pad({ btn: BTN.X }), 30),
    [{ tipo: 'botao', botao: 'direito', acao: 'pressionar' }]);
  c.tick(pad({}), 45);
  // B que fechou a Guide continua segurado ao retomar: não volta
  c.suspender('guide');
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 60), []);
  c.retomar('guide');
  assert.deepEqual(c.tick(pad({ btn: BTN.B | BTN.X }), 75), []);
  assert.deepEqual(c.tick(pad({}), 90), []);
  assert.deepEqual(c.tick(pad({ btn: BTN.B }), 105), [{ tipo: 'voltar' }]);
});

test('suspender (Guide/teclado) solta clique, some seta, badge pausado, nada vaza', () => {
  const c = ligado();
  c.tick(pad({ btn: BTN.A | BTN.X }), 0);
  const r = c.suspender('guide');
  assert.deepEqual(r.acoes, [
    { tipo: 'botao', botao: 'esquerdo', acao: 'soltar' },
    { tipo: 'botao', botao: 'direito', acao: 'soltar' }]);
  assert.equal(c.setaVisivel, false);
  assert.equal(c.badge(), 'pausado');
  assert.equal(c.ativo, true); // intenção continua, injeção não
  for (let i = 0; i < 50; i++) {
    assert.deepEqual(c.tick(pad({ lx: 32767, btn: BTN.A | BTN.X | BTN.B }), i * 15), []);
  }
  c.retomar('guide');
  assert.equal(c.setaVisivel, true);
  assert.equal(c.badge(), 'ligado');
  // A segurado desde a Guide não vira clique ao retomar
  assert.deepEqual(c.tick(pad({ btn: BTN.A }), 1000)
    .filter(a => a.tipo === 'botao'), []);
});

test('desligar solta botões e some a seta na hora', () => {
  const c = ligado();
  c.tick(pad({ btn: BTN.A | BTN.X }), 0);
  const r = c.desligar();
  assert.equal(r.acoes.length, 2);
  assert.equal(c.ativo, false);
  assert.equal(c.setaVisivel, false);
  assert.equal(c.badge(), '');
  assert.deepEqual(c.tick(pad({ lx: 32767, btn: BTN.A }), 15), []);
});

test('botão do meio nunca vira mouse e solta clique preso', () => {
  const c = ligado();
  c.tick(pad({ btn: BTN.A }), 0);
  const acoes = c.tick(pad({ btn: BTN.A | BTN.GUIDE, lx: 32767 }), 15);
  assert.deepEqual(acoes, [{ tipo: 'botao', botao: 'esquerdo', acao: 'soltar' }]);
});

test('sem controle: suspende honesto, reconectar retoma sem religar', () => {
  const c = ligado();
  c.tick(pad({ btn: BTN.A }), 0);
  assert.deepEqual(c.tick(null, 15), []);
  assert.equal(c.badge(), 'sem controle');
  assert.equal(c.setaVisivel, false);
  c.tick(pad({}), 30);
  assert.equal(c.badge(), 'ligado');
  assert.equal(c.setaVisivel, true);
});

test('rolagem do analógico direito com espera (não dispara 66/s)', () => {
  const c = ligado();
  let rodas = 0;
  for (let i = 0; i < 67; i++) {
    for (const a of c.tick(pad({ ry: 32767 }), i * 15)) if (a.tipo === 'roda') rodas++;
  }
  assert.ok(rodas >= 15 && rodas <= 30, 'rodas em 1 s = ' + rodas);
});

test('Y só pede teclado; cruzinha/LB/RB/Menu/View não injetam no Cursor', () => {
  const c = ligado();
  assert.deepEqual(c.tick(pad({ btn: BTN.Y }), 0), [{ tipo: 'pedir-teclado' }]);
  const c2 = ligado();
  // cruzinha (0x1/0x2/0x4/0x8) é navegação da Guide/home: no
  // Cursor não move seta nem clica (quem move é o analógico)
  assert.deepEqual(c2.tick(pad({ btn: 0x0001 | 0x0002 | 0x0004 | 0x0008
    | 0x0100 | 0x0200 | 0x0010 | 0x0020 }), 0), []);
});

test('seta estaciona: dentro da tela fica, fora vai p/ centro controlado', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const dentro = posicaoSeta({ x: 500, y: 400 }, area);
  assert.deepEqual(dentro.cursor, { x: 500, y: 400 });
  assert.deepEqual(dentro.janela, { x: 496, y: 398 });
  assert.equal(dentro.estacionada, false);
  const fora = posicaoSeta({ x: 5000, y: -50 }, area);
  assert.equal(fora.estacionada, true);
  assert.deepEqual(fora.cursor, { x: 960, y: 454 });
  const canto = posicaoSeta({ x: 1919, y: 1079 }, area);
  assert.ok(canto.janela.x + 44 <= 1920 && canto.janela.y + 44 <= 1080);
  const sem = posicaoSeta(null, area);
  assert.equal(sem.estacionada, true);
});
