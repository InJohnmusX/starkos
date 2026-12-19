'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { AjudanteMain } = require('../src/ajudante-main');
const { validarComando, analisarEvento, validarWhitelist } = require('../src/ajudante-protocolo');

/* Ajudante falso: responde ack como o nativo, registra comandos. */
function ajudanteFalso(opcoes = {}) {
  const proc = new EventEmitter();
  proc.comandos = [];
  proc.stdout = new EventEmitter();
  proc.stdin = {
    write(linha) {
      proc.comandos.push(linha.trim());
      if (opcoes.semAck) return true;
      const resp = {
        'ping': 'VIVO\n',
        'cursor|on': 'CURSOR|on\nEMU|1\n',
        'cursor|off': 'EMU|0\nCURSOR|off\n',
        'overlay|on': 'EMU|0\n',
        'overlay|off': 'EMU|1\n',
      }[linha.trim()];
      if (resp) setImmediate(() => proc.stdout.emit('data', resp));
      return true;
    },
  };
  proc.morto = false;
  proc.kill = () => {
    if (!proc.morto) { proc.morto = true; setImmediate(() => proc.emit('exit', -1)); }
  };
  setImmediate(() => proc.stdout.emit('data', 'PRONTO\n'));
  return proc;
}

function montar(opcoes = {}) {
  const eventos = [];
  const estados = [];
  const cloaks = [];
  const pausas = [];
  let procAtual = null;
  const mgr = new AjudanteMain({
    spawn: () => { procAtual = ajudanteFalso(opcoes); return procAtual; },
    exeAjudante: 'C:\\StarkOSNovo\\StarkOSNovoAjudante.exe',
    exeApp: 'C:\\StarkOSNovo\\StarkOS Novo.exe',
    aoEvento: e => eventos.push(e),
    aoEstadoCursor: e => estados.push(e),
    cloakWant: on => cloaks.push(on),
    pausarInterface: () => pausas.push('pausa'),
    retomarInterface: () => pausas.push('retoma'),
    seta: {
      mostrar: () => pausas.push('seta-mostra'),
      esconder: () => pausas.push('seta-esconde'),
    },
    log: () => {},
  });
  return { mgr, eventos, estados, cloaks, pausas, proc: () => procAtual };
}
const tick = () => new Promise(r => setImmediate(r));

test('protocolo: lista fechada, nada de comando livre', () => {
  for (const ok of ['ping', 'cursor|on', 'cursor|off', 'overlay|on',
    'kbd|off', 'sair', 'front|123456', 'estacionar|960|454']) {
    assert.equal(validarComando(ok), ok);
  }
  for (const mau of ['rm -rf', 'cursor|on; del', 'front|abc', 'front|',
    'estacionar|99999|0', 'shell|calc', '', null, 42, 'CURSOR|ON']) {
    assert.equal(validarComando(mau), null, String(mau));
  }
  assert.deepEqual(analisarEvento('FRENTE|42|999|0|1'),
    { tipo: 'frente', pid: 42, hwnd: '999', meu: false, cobreTela: true });
  assert.equal(analisarEvento('FRENTE|x|y'), null);
  assert.equal(analisarEvento('QUALQUER|COISA'), null);
  assert.deepEqual(analisarEvento('CURSOR|off'), { tipo: 'cursor-ack', ativo: false });
});

test('whitelist HidHide: powershell nunca, versão no caminho avisa', () => {
  assert.equal(validarWhitelist(['C:\\Windows\\powershell.exe']).ok, false);
  assert.equal(validarWhitelist(['C:\\StarkOSNovo\\StarkOSNovoAjudante.exe']).ok, true);
  const v = validarWhitelist(['C:\\StarkOSNovo\\0.2.0\\StarkOSNovoAjudante.exe']);
  assert.equal(v.ok, true);
  assert.equal(v.avisos.length, 1);
});

test('ligar só com ack: badge verdadeiro, seta aparece', async () => {
  const { mgr, pausas, proc } = montar();
  assert.equal(mgr.iniciar().ok, true);
  await tick();
  const r = await mgr.ligarCursor('manual');
  assert.equal(r.ok, true);
  assert.equal(r.ativo, true);
  assert.equal(r.badge, 'ligado');
  assert.ok(proc().comandos.includes('cursor|on'));
  assert.ok(pausas.includes('seta-mostra'));
  mgr.parar();
});

test('rota da shell sem manual:true não liga (trava anti-auto)', async () => {
  const { mgr, proc } = montar();
  mgr.iniciar(); await tick();
  for (const dados of [{ acao: 'ligar' }, { acao: 'ligar', manual: false },
    { acao: 'ligar', origem: 'navegador' }]) {
    const r = await mgr.rotaCursor(dados);
    assert.equal(r.ok, false);
    assert.equal(r.ativo, false);
  }
  assert.ok(!proc().comandos.includes('cursor|on'));
  const r = await mgr.rotaCursor({ acao: 'ligar', manual: true });
  assert.equal(r.ok, true);
  assert.equal(r.origem, 'manual');
  mgr.parar();
});

test('sem ack do ajudante: não diz ligado, manda desligar', async () => {
  const { mgr, proc } = montar({ semAck: true });
  mgr.iniciar(); await tick();
  // encurta a espera do ack p/ o teste não demorar 1,5 s
  mgr._esperarAckOrig = mgr._esperarAck;
  const rPromise = mgr.ligarCursor('manual');
  await tick();
  // simula o timeout vencendo
  const pend = mgr._ackPendente;
  assert.ok(pend);
  mgr.cancelar(pend.timer);
  mgr._ackPendente = null;
  pend.resolve(false);
  const r = await rPromise;
  assert.equal(r.ok, false);
  assert.equal(r.ativo, false);
  assert.equal(r.badge, '');
  assert.ok(proc().comandos.includes('cursor|off'));
  mgr.parar();
});

test('desligar some a seta já e confirma no ajudante', async () => {
  const { mgr, pausas } = montar();
  mgr.iniciar(); await tick();
  await mgr.ligarCursor('manual');
  pausas.length = 0;
  const r = await mgr.desligarCursor();
  assert.equal(r.ok, true);
  assert.equal(r.confirmado, true);
  assert.equal(r.ativo, false);
  assert.equal(pausas[0], 'seta-esconde');
  mgr.parar();
});

test('Guide aberta suspende + cloak; fechar retoma e solta cloak', async () => {
  const { mgr, cloaks, proc } = montar();
  mgr.iniciar(); await tick();
  await mgr.ligarCursor('manual');
  mgr.definirGuideAberta(true);
  assert.equal(mgr.estadoCursor().badge, 'pausado');
  assert.equal(mgr.estadoCursor().seta_visivel, false);
  assert.deepEqual(cloaks, [true]);
  mgr.definirGuideAberta(false);
  assert.equal(mgr.estadoCursor().badge, 'ligado');
  assert.deepEqual(cloaks, [true, false]);
  assert.ok(proc().comandos.includes('overlay|on'));
  assert.ok(proc().comandos.includes('overlay|off'));
  mgr.parar();
});

test('ajudante morreu: Cursor desligado de verdade e NÃO religa sozinho', async () => {
  const { mgr, eventos } = montar();
  mgr.iniciar(); await tick();
  await mgr.ligarCursor('manual');
  assert.equal(mgr.estadoCursor().ativo, true);
  mgr.proc.kill();
  await tick(); await tick();
  assert.equal(mgr.estadoCursor().ativo, false);
  assert.equal(mgr.estadoCursor().badge, '');
  assert.ok(eventos.some(e => e.tipo === 'ajudante-morreu'));
  mgr.parar();
});

test('interface pausa com jogo externo e retoma na home, sem piscar', async () => {
  const { mgr, pausas, proc } = montar();
  mgr.iniciar(); await tick();
  proc().stdout.emit('data', 'FRENTE|42|999|0|1\n');
  proc().stdout.emit('data', 'FRENTE|43|1000|0|1\n'); // outro externo: sem piscar
  proc().stdout.emit('data', 'FRENTE|1|111|1|0\n');
  assert.deepEqual(pausas.filter(p => p === 'pausa' || p === 'retoma'),
    ['pausa', 'retoma']);
  mgr.parar();
});

test('parar solta cloak e desliga Cursor', async () => {
  const { mgr, cloaks } = montar();
  mgr.iniciar(); await tick();
  await mgr.ligarCursor('manual');
  mgr.definirGuideAberta(true);
  mgr.parar();
  assert.equal(cloaks[cloaks.length - 1], false);
  assert.equal(mgr.estadoCursor().ativo, false);
});
