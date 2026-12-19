'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { InvisivelMain, MORTO_MS } = require('../src/invisivel-main');
const { validarComando, analisarEvento } = require('../src/invisivel-protocolo');

/* Relógio e agenda falsos: avança o tempo na mão. */
function relogio() {
  const r = { t: 1000000, fila: [] };
  r.agora = () => r.t;
  r.agendar = (fn, ms) => { const x = { fn, em: r.t + ms }; r.fila.push(x); return x; };
  r.cancelar = x => { r.fila = r.fila.filter(y => y !== x); };
  r.andar = ms => {
    const fim = r.t + ms;
    for (;;) {
      r.fila.sort((a, b) => a.em - b.em);
      const x = r.fila[0];
      if (!x || x.em > fim) break;
      r.fila.shift(); r.t = x.em; x.fn();
    }
    r.t = fim;
  };
  return r;
}
/* Ajudante falso: responde PRONTO/VIVO como o C#, guarda comandos. */
function spawner(opc = {}) {
  const s = { procs: [], chamadas: [] };
  s.spawn = (exe, args) => {
    s.chamadas.push([exe, ...args]);
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    p.comandos = [];
    p.mudo = !!opc.mudo;
    p.stdin = { write(l) { p.comandos.push(l.trim()); if (l.trim() === 'ping' && !p.mudo) p.stdout.emit('data', 'VIVO\n'); return true; } };
    p.kill = () => { p.morto = true; p.emit('exit', -1); };
    p.falar = l => p.stdout.emit('data', l + '\n');
    if (args[0] !== '--restaurar') s.procs.push(p);
    return p;
  };
  return s;
}
function novo(r, s, extra = {}) {
  return new InvisivelMain({ spawn: s.spawn, exe: 'C:\\StarkOS\\StarkOSInvisivel.exe', pidLauncher: 4242,
    hwndCasa: '133700', pastaEstado: 'C:\\dados', meusPids: [4242, 4243], plataforma: 'win32',
    agora: r.agora, agendar: r.agendar, cancelar: r.cancelar, ...extra });
}

test('lista fechada: só passa o que o C# também aceita', () => {
  for (const c of ['ping', 'ligar', 'desligar', 'voltar', 'sair', 'casa|133700', 'meu|4242', 'espera|60|jogo',
    'espera|1|app', 'espera|180|app', 'app|999|app', 'segurar|5', 'segurar|120', 'tecla_win|on', 'tecla_win|off']) {
    assert.equal(validarComando(c), c, c);
  }
  for (const c of ['espera|0|app', 'espera|181|jogo', 'espera|10|navegador', 'casa|0', 'casa|-1', 'casa|abc',
    'meu|2147483648', 'segurar|4', 'segurar|121', 'app|1|', 'tecla_win|talvez', 'ligar|x', 'reg|HKLM',
    'taskkill explorer', 'ping\nsair', '', null, 42]) {
    assert.equal(validarComando(c), null, String(c));
  }
});

test('eventos do C# viram objetos', () => {
  assert.deepEqual(analisarEvento('ESTADO|barra=0|avisos=0|fundo=preto|gamebar=0|foco=alarmes'),
    { tipo: 'estado', barra: '0', avisos: '0', fundo: 'preto', gamebar: '0', foco: 'alarmes' });
  assert.deepEqual(analisarEvento('APP|888|80|jogo'), { tipo: 'app', pid: 888, hwnd: '80', categoria: 'jogo' });
  assert.deepEqual(analisarEvento('FECHOU|888|80'), { tipo: 'fechou', pid: 888, hwnd: '80' });
  assert.deepEqual(analisarEvento('FOCO|casa|app-fechou'), { tipo: 'foco', quem: 'casa', motivo: 'app-fechou' });
  assert.equal(analisarEvento('FRENTE_ESTRANHA|steamwebhelper').processo, 'steamwebhelper');
  assert.equal(analisarEvento('RESTAURADO|launcher-morreu').motivo, 'launcher-morreu');
  assert.equal(analisarEvento('qualquer coisa'), null);
});

test('fora do Windows e sem janela da home: não sobe nada', () => {
  const r = relogio(), s = spawner();
  assert.equal(novo(r, s, { plataforma: 'linux' }).iniciar().codigo, 'fora-do-windows');
  assert.equal(novo(r, s, { hwndCasa: '0' }).iniciar().codigo, 'sem-janela-da-home');
  assert.equal(s.chamadas.length, 0);
});

test('sobe com pid/hwnd/pasta, registra os próprios pids e liga ao ficar PRONTO', () => {
  const r = relogio(), s = spawner(); const m = novo(r, s);
  m.esperarApp(30, 'jogo'); // antes de subir: fica na fila
  assert.equal(m.iniciar().ok, true);
  assert.deepEqual(s.chamadas[0], ['C:\\StarkOS\\StarkOSInvisivel.exe', '4242', '133700', 'C:\\dados']);
  const p = s.procs[0];
  assert.deepEqual(p.comandos, []); // nada antes do PRONTO
  p.falar('PRONTO');
  assert.deepEqual(p.comandos, ['meu|4242', 'meu|4243', 'ligar', 'espera|30|jogo']);
  p.falar('ESTADO|barra=0|avisos=0|fundo=preto|gamebar=0|foco=alarmes');
  assert.equal(m.situacao().ligado, true);
  assert.equal(m.situacao().foco, 'alarmes');
});

test('ajudante travou: mata, religa, o novo recebe ligar (herda) e o app aberto', () => {
  const r = relogio(), s = spawner(); const m = novo(r, s);
  m.iniciar(); s.procs[0].falar('PRONTO'); s.procs[0].falar('APP|888|80|jogo');
  s.procs[0].mudo = true;          // parou de responder
  r.andar(MORTO_MS + 4000);
  assert.equal(s.procs[0].morto, true);
  r.andar(1500);
  assert.equal(s.procs.length, 2, 'religou');
  s.procs[1].falar('PRONTO');
  assert.deepEqual(s.procs[1].comandos.slice(0, 4), ['meu|4242', 'meu|4243', 'ligar', 'app|888|jogo']);
});

test('morre em loop: no máximo 5 por hora, espera crescente e no fim --restaurar', () => {
  const r = relogio(), s = spawner(); const eventos = [];
  const m = novo(r, s, { aoEvento: e => eventos.push(e) });
  m.iniciar();
  const esperas = [];
  for (let i = 0; i < 6; i++) {
    const p = s.procs[s.procs.length - 1];
    const antes = r.t; p.emit('exit', 1);
    const n = s.procs.length;
    let t = 0; while (s.procs.length === n && t < 120000) { r.andar(500); t += 500; }
    if (s.procs.length > n) esperas.push(r.t - antes);
  }
  assert.equal(esperas.length, 5);
  assert.ok(esperas.every((e, i) => i === 0 || e >= esperas[i - 1]), 'espera crescente: ' + esperas);
  assert.ok(s.chamadas.some(c => c[1] === '--restaurar'), 'desistiu => restaurou o Windows normal');
  assert.ok(eventos.some(e => e.tipo === 'desistiu'));
});

test('parar: manda sair (ele restaura); sem ajudante vivo, restaura pelo arquivo', () => {
  const r = relogio(), s = spawner(); const m = novo(r, s);
  m.iniciar(); s.procs[0].falar('PRONTO');
  m.parar();
  assert.equal(s.procs[0].comandos.at(-1), 'sair');
  s.procs[0].emit('exit', 0); r.andar(120000);
  assert.equal(s.procs.length, 1, 'parar não religa');
  const s2 = spawner(); const m2 = novo(r, s2);
  m2.iniciar(); // nunca ficou PRONTO
  assert.equal(m2.parar().codigo, 'restaurado-pelo-arquivo');
  assert.deepEqual(s2.chamadas.at(-1), ['C:\\StarkOS\\StarkOSInvisivel.exe', '--restaurar', 'C:\\dados']);
});

test('atualizar manda segurar antes de sair; comandos do resto do launcher', () => {
  const r = relogio(), s = spawner(); const m = novo(r, s);
  m.iniciar(); const p = s.procs[0]; p.falar('PRONTO'); p.comandos.length = 0;
  m.abrirApp(777, 'app'); m.esperarApp(60, 'jogo'); m.voltar(); m.teclaWindows(false); m.trocarCasa('999'); m.atualizar(45);
  assert.deepEqual(p.comandos, ['app|777|app', 'espera|60|jogo', 'voltar', 'tecla_win|off', 'casa|999', 'segurar|45']);
  assert.equal(m.abrirApp(-1, 'app'), false); // inválido nunca sai
  assert.equal(m.atualizar(3), false);
  assert.equal(p.comandos.length, 6);
});

test('atualizando: ajudante sai (assumido pelo novo) e este lado não religa outro', () => {
  const r = relogio(), s = spawner(); const m = novo(r, s);
  m.iniciar(); s.procs[0].falar('PRONTO');
  m.atualizar(30);
  s.procs[0].falar('ASSUMIDO'); s.procs[0].emit('exit', 0);
  r.andar(120000);
  assert.equal(s.procs.length, 1);
  assert.ok(!s.chamadas.some(c => c[1] === '--restaurar'), 'nem restaura (o novo herdou)');
});

/* Regras que não podem voltar, conferidas no código do C#. */
test('C#: nunca mata Explorer, nunca desliga UAC; HKLM só no one-shot elevado do Sim/Não, nunca suspende/lê jogo, não grava papel no perfil', () => {
  const fs = require('fs'); const path = require('path');
  const cs = fs.readFileSync(path.join(__dirname, '..', 'ajudante', 'StarkOSInvisivel.cs'), 'utf8');
  const codigo = cs.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  for (const proibido of [/taskkill/i, /\.Kill\(/, /EnableLUA/, /ConsentPromptBehavior/,
/SuspendThread|NtSuspendProcess|DebugActiveProcess/, /ReadProcessMemory|OpenProcess/,
    /AutoRestartShell/, /Process\.Start\(/, /Process\.GetProcessById/, /\.Handle\b/]) {
    assert.ok(!proibido.test(codigo), 'achou ' + proibido);
  }
  /* Decisão do João (19/12): Sim/Não clicável igual 1.42.7 =
     PromptOnSecureDesktop=0 em HKLM, SÓ no one-shot elevado
     --uac-normal/--uac-restaurar, original guardado antes e
     devolvido igual. HKCU seria inerte (Windows lê HKLM). */
  assert.ok(/--uac-normal/.test(codigo) && /--uac-restaurar/.test(codigo), 'one-shot elevado existe');
  assert.ok(/Registry\.LocalMachine\.CreateSubKey\(sub\)/.test(codigo), 'HKLM no one-shot');
  assert.ok(/uac-original\.txt/.test(codigo), 'original guardado em arquivo');
  assert.ok(!/w\.Reg\(K_UAC, "PromptOnSecureDesktop", "0"\)/.test(codigo), 'não grava HKCU inerte ao ligar');
  assert.ok(/case "overlay":/.test(codigo), 'árbitro: overlay Guide/teclado no C#');
  // SPI_SETDESKWALLPAPER (0x14) sempre sem SPIF_UPDATEINIFILE (bit 1)
  const papel = codigo.match(/SPISet\(0x14[^;]*;/g) || [];
  assert.ok(papel.length > 0 && papel.every(l => /,\s*2\);$/.test(l)), 'papel de parede só com SPIF_SENDCHANGE');
  // área de trabalho sem gravar no perfil
  assert.ok(/SPIRect\(0x2F, 0, ref r, 2\)/.test(codigo));
  // registro só HKCU
  assert.ok(/if \(!chave\.StartsWith\(@"HKCU\\"\)\) return null;/.test(codigo));
  // a marca de versão que a ferramenta de compilar confere
  assert.ok(cs.includes('"StarkOSInvisivel 1"'));
});
