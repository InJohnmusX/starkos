#!/usr/bin/env node
// Testes do módulo main + preload sem Electron de verdade (fakes).
// Rodar: node testes/teste-main.mjs   (exit != 0 se algo falhar)
import { createRequire } from 'node:module';
import assert from 'node:assert';
const require = createRequire(import.meta.url);
const yt = require('../../src/youtube-main.js');
const preload = require('../../src/youtube-preload.js');

let passaram = 0;
const ok = (nome, fn) => Promise.resolve().then(fn).then(
  () => { passaram++; console.log('ok -', nome); },
  e => { console.error('FALHOU -', nome, '\n ', e.message); process.exitCode = 1; });

// ---------- fakes de Electron ----------
function fakeJanelaFactory(respostaDiag) {
  const criadas = [];
  class FakeJanela {
    constructor(opts) {
      this.opts = opts; this._handlers = {}; this._wcHandlers = {};
      this.destruida = false; this.url = 'about:blank';
      this.ua = null; this.injetados = []; this.removidos = [];
      this.teclas = []; this.fechou = false;
      const self = this;
      this.webContents = {
        setUserAgent: ua => { self.ua = ua; },
        setWindowOpenHandler: fn => { self._openHandler = fn; },
        on: (ev, fn) => { self._wcHandlers[ev] = fn; },
        getURL: () => self.url,
        insertCSS: async css => { const k = 'chave-' + (self.injetados.length + 1);
          self.injetados.push({ k, css }); return k; },
        removeInsertedCSS: async k => { self.removidos.push(k); },
        executeJavaScript: async () => respostaDiag,
        sendInputEvent: ev => self.teclas.push(ev),
      };
      criadas.push(this);
    }
    setMenu() {} show() {} focus() {}
    loadURL(u) { this.url = u; }
    on(ev, fn) { this._handlers[ev] = fn; }
    isDestroyed() { return this.destruida; }
    close() { this.fechou = true; this.destruida = true;
      if (this._handlers.closed) this._handlers.closed(); }
    emitirWc(ev, ...args) { if (this._wcHandlers[ev]) this._wcHandlers[ev](...args); }
  }
  return { FakeJanela, criadas };
}

const diagAplicado = {
  host: 'www.youtube.com', caminho: '/tv',
  contagens: { 'ytlr-app': 1, 'ytlr-guide-entry-renderer': 11,
               'ytlr-button': 14, 'ytlr-menu-item': 3,
               'ytlr-thumbnail-details': 3, ':focus': 1 },
  foco: { tag: 'ytlr-button', color: 'rgb(255, 255, 255)',
          backgroundImage: 'linear-gradient(135deg, rgb(255, 46, 136), rgb(255, 23, 68))' },
  fundoApp: { tag: 'ytlr-app',
          backgroundImage: 'radial-gradient(...), linear-gradient(150deg, rgb(27, 6, 48), rgb(255, 46, 136))' },
  fundoCorpo: null, marca: '"STARKOS"',
};

await ok('abrir: janela com UA de TV, URL /tv, preload e partição do perfil', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela, partition: 'persist:perfil-joao' });
  c.abrir();
  const j = criadas[0];
  assert.equal(j.url, 'https://www.youtube.com/tv');
  assert.ok(j.ua.includes('Cobalt') && j.ua.includes('Google_ATV'), 'UA de TV');
  assert.equal(j.opts.webPreferences.partition, 'persist:perfil-joao');
  assert.ok(j.opts.webPreferences.preload.endsWith('youtube-preload.js'));
  assert.equal(j.opts.webPreferences.nodeIntegration, false);
  assert.equal(j.opts.backgroundColor, '#160a1c'); // sem fundo preto (foto aprovada)
  assert.equal(j.opts.title, 'YouTube'); // sem marca dentro
});

await ok('dom-ready injeta o CSS por tags ytlr-* (não por classe)', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela });
  c.abrir();
  criadas[0].emitirWc('dom-ready');
  await new Promise(r => setImmediate(r));
  assert.equal(criadas[0].injetados.length, 1);
  const css = criadas[0].injetados[0].css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(css.includes('ytlr-guide-entry-renderer'), 'tag da guia');
  assert.ok(css.includes('ytlr-button:focus'), 'foco real');
  assert.ok(!css.includes('[class*="ytlr"]'), 'sem o seletor antigo que casava 0');
  assert.ok(!/display\s*:\s*none/.test(css), 'não esconde nada (não é bloqueador)');
  assert.equal(c.estado().cssInjetado, true);
});

await ok('kill switch: desligar remove o CSS e diagnóstico diz desligado', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela });
  c.abrir();
  criadas[0].emitirWc('dom-ready');
  await new Promise(r => setImmediate(r));
  const d = await c.definirTema(false);
  assert.deepEqual(criadas[0].removidos, ['chave-1']);
  assert.equal(d.aplicado, false);
  assert.equal(d.estado, 'desligado');
  // religar injeta de novo sem recarregar
  const d2 = await c.definirTema(true);
  assert.equal(criadas[0].injetados.length, 2);
  assert.equal(d2.aplicado, true);
});

await ok('diagnóstico honesto: aplicado só com alvo real + prova visual', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela });
  c.abrir();
  criadas[0].emitirWc('dom-ready');
  await new Promise(r => setImmediate(r));
  const d = await c.diagnostico();
  assert.equal(d.aplicado, true);
  assert.equal(d.alvos, 26); // 1 + 11 + 14, contagens da sonda real
  // sem alvos (página mudou/carregando): NÃO diz aplicado
  const semAlvos = { ...diagAplicado, contagens: { 'ytlr-app': 0,
    'ytlr-guide-entry-renderer': 0, 'ytlr-button': 0, ':focus': 0 } };
  assert.equal(yt.avaliarDiagnostico(semAlvos, { temaLigado: true, cssInjetado: true }).estado, 'sem-alvos');
  // alvos mas sem gradiente (CSS não pegou): NÃO diz aplicado
  const semProva = { ...diagAplicado, foco: { tag: 'ytlr-button', backgroundImage: 'none' },
                     fundoApp: { backgroundImage: 'none' }, marca: 'none' };
  const r = yt.avaliarDiagnostico(semProva, { temaLigado: true, cssInjetado: true });
  assert.equal(r.aplicado, false); assert.equal(r.estado, 'sem-prova-visual');
  // página sem resposta / janela fechada
  assert.equal(yt.avaliarDiagnostico(null, { temaLigado: true, cssInjetado: true }).aplicado, false);
});

await ok('teclas: whitelist do launcher atual, resto ignorado', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela });
  c.abrir();
  assert.equal(c.tecla('Down'), true);
  assert.equal(c.tecla('Enter'), true);
  assert.equal(c.tecla('Escape'), true);
  assert.equal(c.tecla('F12'), false);
  assert.equal(c.tecla('a'), false);
  assert.deepEqual(criadas[0].teclas.map(t => t.keyCode + ':' + t.type),
    ['Down:keyDown', 'Down:keyUp', 'Enter:keyDown', 'Enter:keyUp', 'Escape:keyDown', 'Escape:keyUp']);
});

await ok('navegação: só YouTube/Google dentro da janela', async () => {
  assert.equal(yt.urlPermitida('https://www.youtube.com/tv'), true);
  assert.equal(yt.urlPermitida('https://accounts.google.com/signin'), true);
  assert.equal(yt.urlPermitida('https://exemplo.com/'), false);
  assert.equal(yt.urlPermitida('http://www.youtube.com/tv'), false);
  assert.equal(yt.urlPermitida('file:///etc/passwd'), false);
});

await ok('IPC: webapp:key, youtube:sair fecha, campo-busca repassa sem texto', async () => {
  const { FakeJanela, criadas } = fakeJanelaFactory(diagAplicado);
  let busca = null, fechou = false;
  const c = yt.criarYouTube({ BrowserWindow: FakeJanela,
    aoCampoBusca: i => { busca = i; }, aoFechar: () => { fechou = true; } });
  const ouvintes = {}, handles = {};
  const ipc = { on: (c2, fn) => { ouvintes[c2] = fn; },
                handle: (c2, fn) => { handles[c2] = fn; } };
  yt.registrarIpcYouTube(ipc, c);
  await handles['youtube:abrir'](null);
  ouvintes['webapp:key'](null, 'Right');
  assert.equal(criadas[0].teclas[0].keyCode, 'Right');
  ouvintes['youtube:campo-busca'](null, { tipo: 'foco', tag: 'input', role: 'searchbox' });
  assert.deepEqual(busca, { tipo: 'foco', tag: 'input', role: 'searchbox' });
  ouvintes['youtube:sair'](null);
  assert.equal(criadas[0].fechou, true);
  assert.equal(fechou, true);
  const d = await handles['youtube:diagnostico'](null);
  assert.equal(d.estado, 'fechado'); assert.equal(d.aplicado, false);
});

// ---------- preload: núcleo do controle ----------
await ok('preload: A=Enter, B=Escape no aperto, seta repete 380/110', async () => {
  const enviados = [];
  const passo = preload.criarControlador((canal, v) => enviados.push(canal + ':' + v));
  const nada = { Up: false, Down: false, Left: false, Right: false,
                 Enter: false, Escape: false, MediaPlayPause: false,
                 MediaPreviousTrack: false, MediaNextTrack: false };
  passo({ ...nada, Enter: true }, 0);
  passo({ ...nada, Enter: true }, 50);           // segurado: não repete Enter
  passo({ ...nada }, 100);
  passo({ ...nada, Down: true }, 200);           // 1ª seta
  passo({ ...nada, Down: true }, 500);           // ainda não (380ms)
  passo({ ...nada, Down: true }, 600);           // repete
  passo({ ...nada, Down: true }, 720);           // repete a cada 110
  passo({ ...nada }, 800);
  passo({ ...nada, Escape: true }, 900);         // B curto = Voltar
  passo({ ...nada }, 1000);
  assert.deepEqual(enviados, [
    'webapp:key:Enter', 'webapp:key:Down', 'webapp:key:Down',
    'webapp:key:Down', 'webapp:key:Escape']);
});

await ok('preload: B segurado ≥800ms sai uma vez; B curto não sai', async () => {
  const enviados = [];
  const passo = preload.criarControlador((canal, v) => enviados.push(canal + ':' + (v || '')));
  const nada = { Up: false, Down: false, Left: false, Right: false,
                 Enter: false, Escape: false, MediaPlayPause: false,
                 MediaPreviousTrack: false, MediaNextTrack: false };
  passo({ ...nada, Escape: true }, 0);
  passo({ ...nada, Escape: true }, 700);
  passo({ ...nada }, 750);
  assert.ok(!enviados.some(e => e.startsWith('youtube:sair')), 'curto não sai');
  passo({ ...nada, Escape: true }, 1000);
  passo({ ...nada, Escape: true }, 1850);
  passo({ ...nada, Escape: true }, 2000);        // continua segurado: não repete sair
  assert.equal(enviados.filter(e => e.startsWith('youtube:sair')).length, 1);
});

await ok('preload: mapa do controle e detecção de campo de texto', async () => {
  const p = { buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 || i === 13 })),
              axes: [0.9, 0] };
  const st = preload.estadoDoControle(p);
  assert.equal(st.Enter, true); assert.equal(st.Down, true);
  assert.equal(st.Right, true); assert.equal(st.Escape, false);
  assert.equal(preload.ehCampoDeTexto({ tagName: 'INPUT', getAttribute: () => 'searchbox' }), true);
  assert.equal(preload.ehCampoDeTexto({ tagName: 'YTLR-BUTTON', getAttribute: () => 'menuitem' }), false);
  assert.equal(preload.ehCampoDeTexto(null), false);
});

console.log(`\n${passaram} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}`);
