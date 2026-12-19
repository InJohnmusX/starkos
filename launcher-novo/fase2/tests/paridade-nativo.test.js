'use strict';
/* Paridade JS <-> C#: as constantes e regras duras do ajudante
 * nativo têm que bater com o núcleo testado em simulação. O que
 * isto NÃO prova: compilar/rodar no Windows (a testar no PC). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { CONSTANTES } = require('../src/cursor-core');

const cs = fs.readFileSync(path.join(__dirname, '..', 'ajudante',
  'StarkOSNovoAjudante.cs'), 'utf8');

test('constantes do Cursor iguais nos dois lados', () => {
  for (const [nome, valor] of Object.entries(CONSTANTES)) {
    const m = cs.match(new RegExp('const int ' + nome + ' = (\\d+);'));
    assert.ok(m, 'constante ' + nome + ' não achada no C#');
    assert.equal(Number(m[1]), valor, nome);
  }
});

test('regras duras presentes no ajudante nativo', () => {
  // botão do meio pela função provada + plano B View+Menu
  assert.match(cs, /XInputGetStateEx/);
  assert.match(cs, /EntryPoint = "#100"/);
  assert.match(cs, /\(btn & 0x30\) == 0x30/);
  // Cursor só pelo comando manual; suspensão solta botões
  assert.match(cs, /cmd == "cursor\|on"/);
  assert.match(cs, /overlayMode \|\| kbdMode/);
  assert.match(cs, /SoltarBotoes\(\)/);
  // A esquerdo / B direito
  assert.match(cs, /BTN_A = 0x1000/);
  assert.match(cs, /BTN_B = 0x2000/);
  assert.match(cs, /RIGHT_DOWN/);
  // ack de estado verdadeiro + watchdog de 6 s + emergência 10 s
  assert.match(cs, /CURSOR\|on/);
  assert.match(cs, /CURSOR\|off/);
  assert.match(cs, /now - beat > 60000000/);
  assert.match(cs, /now - guideSince > 100000000/);
  // nada de shell genérico no ajudante
  assert.doesNotMatch(cs, /Process\.Start\(/);
});
