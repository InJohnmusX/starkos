'use strict';
/* Integração Fase 2: contratos entre as quatro mãos.
 * Guide <-> Cursor/teclado/ajudante, isolamento com motivos,
 * Cursor some com teclado/Guide, sendCmd/hidApi, leitura de
 * polling sem efeito colateral, shell sem bloqueio EM_BREVE. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { Adaptador } = require('../src/adapter');
const { AjudanteMain } = require('../src/ajudante-main');
const { criarTecladoMain, criarIsolamento } = require('../src/teclado-main');
const { validarComando, analisarEvento } = require('../src/ajudante-protocolo');

const tick = () => new Promise(r => setImmediate(r));

function procFalso() {
  const proc = new EventEmitter();
  proc.comandos = [];
  proc.stdout = new EventEmitter();
  proc.stdin = {
    write(linha) {
      proc.comandos.push(linha.trim());
      const resp = {
        ping: 'VIVO\n',
        'cursor|on': 'CURSOR|on\nEMU|1\n',
        'cursor|off': 'EMU|0\nCURSOR|off\n',
        'overlay|on': 'EMU|0\n', 'overlay|off': 'EMU|1\n',
        'kbd|on': 'EMU|0\n', 'kbd|off': 'EMU|1\n',
      }[linha.trim()];
      if (resp) setImmediate(() => proc.stdout.emit('data', resp));
      return true;
    },
  };
  proc.kill = () => setImmediate(() => proc.emit('exit', -1));
  setImmediate(() => proc.stdout.emit('data', 'PRONTO\n'));
  return proc;
}

class JanelaFalsa {
  constructor(op) { this.op = op; this.visivel = false; this.enviados = [];
    this.webContents = { send: (c, ...a) => this.enviados.push([c, ...a]),
      isLoading: () => false, once: () => {} }; }
  isDestroyed() { return false; }
  setAlwaysOnTop() {} setIgnoreMouseEvents() {} loadFile() {}
  showInactive() { this.visivel = true; } hide() { this.visivel = false; }
}

async function montar() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'stark-fase2-'));
  let proc = null;
  const cloaks = [];
  const hidApi = {
    cloakWant: on => cloaks.push(on),
    status: () => ({ available: true, ready: true, motivo: '' }),
    cloakOffNow: async () => {},
  };
  const isolamento = criarIsolamento({ hidApi, log: () => {} });
  let ajudante = null; let teclado = null; let guideAberta = false;
  // Mesma sincronização do main: overlay (motivo != teclado)
  // suspende o Cursor; teclado tem dono próprio.
  const sincronizar = () => {
    if (!ajudante || !teclado) return;
    const motivos = teclado.isolamento.estado().motivos;
    ajudante.definirGuideAberta(motivos.some(m => m !== 'teclado'));
  };
  teclado = criarTecladoMain({
    BrowserWindow: JanelaFalsa,
    screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    ipcMain: { handle: () => {} },
    isolamento,
    sendCmd: linha => (ajudante ? ajudante.enviarComando(linha) : false),
    guideAberto: () => guideAberta,
    aoMudarCursor: () => {
      if (ajudante) ajudante.definirTecladoAberto(teclado.estado().aberto);
    },
    log: () => {},
  });
  ajudante = new AjudanteMain({
    spawn: () => { proc = procFalso(); return proc; },
    exeAjudante: 'C:\\StarkOSNovo\\ajudante\\StarkOSNovoAjudante.exe',
    exeApp: 'C:\\StarkOSNovo\\StarkOS Novo.exe',
    cloakWant: () => {},
    log: () => {},
  });
  ajudante.iniciar();
  await tick(); await tick();
  const adaptador = new Adaptador({
    pastaDados: pasta, teclado, ajudante,
    aoMudarIsolamento: sincronizar,
    guide: { estado: () => ({ aberta: guideAberta }) },
  });
  return { adaptador, ajudante, teclado, isolamento, cloaks,
    proc: () => proc, setGuide: v => { guideAberta = v; }, sincronizar };
}

test('protocolo integrado: comandos do teclado na lista fechada', () => {
  const b64 = Buffer.from('olá ç', 'utf8').toString('base64');
  for (const ok of ['killosk', 'kbdprev', 'kbdfocus', 'kbdback',
    'key|enter', 'key|back', 'key|all', 'key|left', 'key|right',
    'key|delete', 'type|' + b64, 'gamerestore-type|' + b64]) {
    assert.equal(validarComando(ok), ok);
  }
  for (const mau of ['type|texto livre', 'key|f4', 'key|alt-f4',
    'type|' + 'A'.repeat(9000), 'killosk; calc', 'kbdprev|x']) {
    assert.equal(validarComando(mau), null, mau);
  }
  assert.deepEqual(analisarEvento('GUIDE|up'),
    { tipo: 'guide', sobreApp: false, fase: 'subiu' });
  assert.deepEqual(analisarEvento('COMBO'),
    { tipo: 'guide', sobreApp: true, fase: 'desceu' });
  assert.deepEqual(analisarEvento('PAD|lt'),
    { tipo: 'pad', botao: 'lt', apertado: true });
  assert.deepEqual(analisarEvento('PAD|x|up'),
    { tipo: 'pad', botao: 'x', apertado: false });
  assert.equal(analisarEvento('PAD|home'), null);
});

test('fluxo: Cursor manual -> teclado suspende -> Guide segura -> volta', async () => {
  const m = await montar();
  // Sem manual:true não liga (trava anti-auto)
  let r = await m.adaptador.api('/api/cursor', { acao: 'ligar' });
  assert.equal(r.ok, false); assert.equal(r.ativo, false);
  // Manual pela Guide: liga com ack, estado verdadeiro no menu
  r = await m.adaptador.api('/api/cursor', { acao: 'ligar', manual: true });
  assert.equal(r.ok, true); assert.equal(r.ativo, true);
  assert.equal(r.badge, 'ligado');
  const menu = await m.adaptador.api('/api/menu-estado');
  assert.equal(menu.cursor.ativo, true);
  assert.equal(menu.cursor.suspenso, false);

  // Teclado sobre o app: sendCmd na ordem, motivo teclado, Cursor
  // suspenso (seta some), cloak ligado
  r = await m.adaptador.api('/api/teclado-app', { modo: 'texto' });
  assert.equal(r.ok, true); assert.equal(r.aberto, true);
  const cmds = m.proc().comandos;
  for (const c of ['kbdprev', 'killosk', 'kbd|on']) assert.ok(cmds.includes(c), c);
  assert.deepEqual(m.isolamento.estado().motivos, ['teclado']);
  assert.equal(m.cloaks.at(-1), true);
  let cur = m.ajudante.estadoCursor();
  assert.equal(cur.ativo, true); assert.equal(cur.suspenso, true);
  assert.equal(cur.suspenso_dono, 'teclado'); assert.equal(cur.badge, 'pausado');
  assert.equal(cur.seta_visivel, false);

  // Digitar ao vivo vai letra a letra pelo ajudante
  m.teclado.digitar('ç');
  assert.ok(m.proc().comandos.includes(
    'type|' + Buffer.from('ç', 'utf8').toString('base64')));

  // Guide abre por cima (motivo shell da shell): fechar o teclado
  // NÃO solta cloak nem retoma o Cursor
  await m.adaptador.api('/api/isolamento', { ativo: true, motivo: '' });
  assert.deepEqual(m.isolamento.estado().motivos.sort(), ['shell', 'teclado']);
  await m.teclado.fechar(false);
  assert.deepEqual(m.isolamento.estado().motivos, ['shell']);
  assert.equal(m.cloaks.at(-1), true);
  cur = m.ajudante.estadoCursor();
  assert.equal(cur.suspenso, true); assert.equal(cur.suspenso_dono, 'guide');

  // Guide fecha: cloak solta, Cursor volta (ainda ligado manual)
  await m.adaptador.api('/api/isolamento', { ativo: false, motivo: '' });
  assert.deepEqual(m.isolamento.estado().motivos, []);
  assert.equal(m.cloaks.at(-1), false);
  cur = m.ajudante.estadoCursor();
  assert.equal(cur.ativo, true); assert.equal(cur.suspenso, false);
  assert.equal(cur.badge, 'ligado');

  // Desligar de verdade
  r = await m.adaptador.api('/api/cursor', { acao: 'desligar' });
  assert.equal(r.ativo, false);
  m.ajudante.parar();
});

test('leitura de polling não abre teclado nem solta isolamento', async () => {
  const m = await montar();
  await m.adaptador.api('/api/isolamento', { ativo: true, motivo: 'guide' });
  const leitura = await m.adaptador.api('/api/teclado-web');
  assert.deepEqual(leitura, { ok: true, aberto: false });
  const iso = await m.adaptador.api('/api/isolamento');
  assert.equal(iso.ok, true);
  assert.deepEqual(iso.motivos, ['guide']); // continua segurando
  const ev = await m.adaptador.api('/api/isolamento/eventos');
  assert.deepEqual(ev, { ok: true, eventos: [] });
  m.ajudante.parar();
});

test('teclado-web confirmar/cancelar da shell antiga', async () => {
  const m = await montar();
  await m.adaptador.api('/api/teclado-web', { texto: '', selecionado: false });
  assert.equal(m.teclado.estado().aberto, true);
  const r = await m.adaptador.api('/api/teclado-web',
    { acao: 'confirmar', texto: 'busca', enviar: true });
  assert.equal(r.ok, true);
  assert.ok(m.proc().comandos.includes(
    'type|' + Buffer.from('busca', 'utf8').toString('base64')));
  assert.ok(m.proc().comandos.includes('key|enter'));
  assert.equal(m.teclado.estado().aberto, false);
  m.ajudante.parar();
});

test('shell integrada: rotas ligadas sem EM_BREVE, X = direito, B volta', () => {
  const shell = fs.readFileSync(
    path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const breve = shell.slice(shell.indexOf('const EM_BREVE_FASE1'),
    shell.indexOf('const EM_BREVE_PADRAO_SEGURO'));
  for (const rota of ['/api/cursor', '/api/teclado-web',
    '/api/teclado-app', '/api/teclado-universal']) {
    assert.ok(!breve.includes(rota), rota + ' não pode estar bloqueada');
  }
  assert.ok(shell.includes('X clique direito'));
  assert.ok(shell.includes('B volta'));
  assert.ok(!shell.includes('B clique direito'),
    'B não pode ser anunciado como clique direito');
  assert.ok(!shell.includes('B é clique direito'));
  assert.ok(shell.includes('guide-botao'));
});

test('ajudante C#: comandos do teclado e Guide+teclado somam', () => {
  const cs = fs.readFileSync(path.join(__dirname, '..', 'ajudante',
    'StarkOSNovoAjudante.cs'), 'utf8');
  for (const trecho of ['"type|"', '"gamerestore-type|"', '"key|"',
    '"kbdprev"', '"kbdfocus"', '"killosk"', '"GUIDE|up"', '"PAD|lt"',
    '"PAD|x|up"']) {
    assert.ok(cs.includes(trecho), trecho);
  }
  assert.ok(!cs.includes('overlayMode = true; kbdMode = false'),
    'abrir Guide não pode apagar o teclado aberto');
});

test('main integrado: fiação Guide/teclado/Cursor/HidHide presente', () => {
  const main = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  for (const trecho of ['criarTecladoMain', 'hidhide.init',
    'ajudante.enviarComando', 'definirTecladoAberto',
    'sincronizarOverlayCursor', "isolamento.pedir('guide'",
    'teclado.enviarPad', 'aoCampoBusca', 'desligarTudo']) {
    assert.ok(main.includes(trecho), trecho);
  }
});
