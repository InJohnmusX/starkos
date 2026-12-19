'use strict';
/* Integração Fase 4: árbitro + invisível + main/package ligados. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const path = require('path');
const { criarArbitro } = require('../src/arbitro-foco');
const { InvisivelMain } = require('../src/invisivel-main');
const { validarComando } = require('../src/invisivel-protocolo');
const raiz = path.join(__dirname, '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');

test('árbitro: Guide+Win+D mantém Guide; sem Guide devolve jogo; UAC ninguém puxa', () => {
  const a = criarArbitro({ agora: () => 1000 });
  assert.equal(a.decidir('win-d', { guideAberta: true, jogoAberto: true }).acao, 'manter-guide');
  assert.equal(a.decidir('win-d', { jogoAberto: true }).acao, 'trazer-jogo');
  assert.equal(a.decidir({ tipo: 'app-fechou' }, { uacNaFrente: true }).acao, 'manter-uac');
  assert.equal(a.decidir({ tipo: 'uac-saiu' }, {}).acao, 'trazer-home');
});
test('protocolo: overlay válido, resto fechado', () => {
  assert.equal(validarComando('overlay|600'), 'overlay|600');
  assert.equal(validarComando('overlay|0'), 'overlay|0');
  assert.equal(validarComando('overlay|-1'), null);
  assert.equal(validarComando('reg|HKLM|x'), null);
});
test('UAC: já 0 não pede admin; mudou -> parar restaura elevado', () => {
  let elevados = [];
  const m = new InvisivelMain({ plataforma: 'win32', exe: 'X.exe', pastaEstado: 'C:\\dados',
    spawn: () => { throw new Error('nao'); }, spawnElevado: (e, a) => elevados.push(a),
    lerUacAtual: () => 0, hwndCasa: '9', pidLauncher: 1 });
  assert.equal(m.uacNormal().codigo, 'ja-era-0'); assert.equal(elevados.length, 0);
  const m2 = new InvisivelMain({ plataforma: 'win32', exe: 'X.exe', pastaEstado: 'C:\\dados',
    spawn: () => { throw new Error('nao'); }, spawnElevado: (e, a) => elevados.push(a),
    lerUacAtual: () => 1, hwndCasa: '9', pidLauncher: 1 });
  assert.equal(m2.uacNormal().ok, true);
  m2.parar();
  assert.deepEqual(elevados.map(a => a[0]), ['--uac-normal', '--uac-restaurar']);
});
test('main/package ligados: invisível, árbitro, esperarApp, parar restaura', () => {
  const main = ler('src/main.js');
  for (const t of ['InvisivelMain', 'criarArbitro', 'esperarApp(90', 'invisivel.parar()',
    'sincronizarOverlayInvisivel', 'uacNormal', 'aoEventoInvisivel']) assert.ok(main.includes(t), t);
  const pkg = JSON.parse(ler('package.json'));
  assert.equal(pkg.version, '0.4.0');
  assert.ok(pkg.build.files.includes('ajudante/StarkOSInvisivel.cs'));
  assert.ok(JSON.stringify(pkg.build.extraResources).includes('StarkOSInvisivel.exe'));
  assert.ok(pkg.scripts.check.includes('invisivel-main'));
});
