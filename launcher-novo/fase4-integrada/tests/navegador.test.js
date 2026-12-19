'use strict';
/* Fase 3 mão-navegador: núcleo puro + main com fakes + adaptador. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const core = require('../src/navegador-core');
const guest = require('../src/navegador-guest');
const { criarNavegador } = require('../src/navegador-main');
const { modoDoCampo } = require('../src/navegador-guest-preload');
const { Adaptador } = require('../src/adapter');

test('endereço: domínio vira https, texto vira busca Google, perigoso bloqueia', () => {
  assert.equal(core.normalizarEntrada('exemplo.com.br/x').url, 'https://exemplo.com.br/x');
  assert.equal(core.normalizarEntrada('localhost:8080/a').url, 'http://localhost:8080/a');
  assert.match(core.normalizarEntrada('receita de bolo').url,
    /^https:\/\/www\.google\.com\/search\?q=receita%20de%20bolo$/);
  assert.equal(core.normalizarEntrada('javascript:alert(1)').tipo, 'bloqueado');
  assert.equal(core.normalizarEntrada('file:///C:/Windows').tipo, 'bloqueado');
  assert.equal(core.normalizarEntrada('').url, core.PAGINA_INICIAL);
  assert.equal(core.urlSegura('https://a.com'), true);
  assert.equal(core.urlSegura('javascript:x'), false);
});

test('abas: LB/RB gira, fechar ativa cai na vizinha, nunca zero abas', () => {
  const abas = core.criarAbas(['https://a.com', 'https://b.com']);
  assert.equal(abas.ativa().url, 'https://a.com');
  assert.equal(abas.vizinha(1).url, 'https://b.com');
  assert.equal(abas.vizinha(1).url, 'https://a.com'); // girou
  assert.equal(abas.vizinha(-1).url, 'https://b.com');
  abas.fechar(abas.ativa().id);
  assert.equal(abas.lista().length, 1);
  abas.fechar(abas.ativa().id);
  assert.equal(abas.lista().length, 1);
  assert.equal(abas.ativa().url, core.PAGINA_INICIAL);
});

test('favoritos/histórico: dedupe, limite, início fora', () => {
  const fav = core.criarColecao(3);
  assert.equal(fav.alternar('https://a.com', 'A').favorito, true);
  assert.equal(fav.alternar('https://a.com', 'A').favorito, false);
  assert.equal(fav.alternar(core.PAGINA_INICIAL).ok, false);
  const hist = core.criarColecao(2);
  hist.registrar('https://a.com'); hist.registrar('https://b.com');
  hist.registrar('https://a.com');
  assert.deepEqual(hist.lista().map(i => i.url),
    ['https://a.com', 'https://b.com']);
});

test('cursor: zona morta, aceleração, magnetismo só devagar, limites', () => {
  const lim = { largura: 1920, altura: 1080 };
  const parado = core.passoCursor({ x: 960, y: 540 }, { lx: 0.05, ly: 0 }, 16, lim, null);
  assert.equal(parado.x, 960);
  const devagar = core.passoCursor({ x: 960, y: 540 }, { lx: 0.3, ly: 0 }, 16, lim, null);
  const fundo = core.passoCursor({ x: 960, y: 540 }, { lx: 1, ly: 0 }, 16, lim, null);
  assert.ok(devagar.x > 960 && fundo.x > devagar.x + 10,
    `devagar=${devagar.x} fundo=${fundo.x}`);
  const grudado = core.passoCursor({ x: 900, y: 540 }, { lx: 0, ly: 0 }, 16, lim,
    { x: 960, y: 540 });
  assert.equal(grudado.grudado, true);
  assert.ok(grudado.x > 900 && grudado.x < 960); // puxa sem teleporte
  const escapa = core.passoCursor({ x: 900, y: 540 }, { lx: 1, ly: 0 }, 16, lim,
    { x: 960, y: 540 });
  assert.equal(escapa.grudado, false); // empurrando forte, João manda
  const borda = core.passoCursor({ x: 1919, y: 540 }, { lx: 1, ly: 0 }, 50, lim, null);
  assert.equal(borda.x, 1919);
});

test('rolagem analógico direito com zona morta', () => {
  assert.equal(core.passoRolagem({ rx: 0, ry: 0.1 }, 16).dy, 0);
  assert.ok(core.passoRolagem({ rx: 0, ry: 1 }, 16).dy > 15);
  assert.ok(core.passoRolagem({ rx: 0, ry: -1 }, 16).dy < -15);
});

test('espacial: vizinho na direção, alinhado vence perto desalinhado', () => {
  const atual = { x: 100, y: 100, largura: 100, altura: 50 };
  const direita = { x: 400, y: 100, largura: 100, altura: 50 };
  const direitaBaixo = { x: 260, y: 500, largura: 100, altura: 50 };
  const esquerda = { x: 0, y: 100, largura: 50, altura: 50 };
  assert.equal(core.escolherEspacial(atual,
    [direitaBaixo, direita, esquerda], 'direita'), direita);
  assert.equal(core.escolherEspacial(atual, [direita], 'esquerda'), null);
  const semFoco = core.escolherEspacial(null, [direitaBaixo, direita], 'baixo');
  assert.equal(semFoco, direita);
});

test('leitor pad: borda, repetição cruzinha 380/110, LT analógico', () => {
  const ler = core.criarLeitorPad();
  const pad = botoes => ({
    buttons: Array.from({ length: 17 }, (_, i) => botoes[i] || { pressed: false, value: 0 }),
    axes: [0, 0, 0, 0],
  });
  const baixo = pad({ 13: { pressed: true, value: 1 } });
  assert.deepEqual(ler(baixo, 0).map(e => e.fase), ['apertou']);
  assert.deepEqual(ler(baixo, 200), []);
  assert.deepEqual(ler(baixo, 400).map(e => e.fase), ['repetiu']);
  assert.deepEqual(ler(baixo, 520).map(e => e.fase), ['repetiu']);
  assert.deepEqual(ler(pad({}), 600).map(e => e.fase), ['soltou']);
  const lt = pad({ 6: { pressed: false, value: 0.8 } });
  assert.deepEqual(ler(lt, 700).map(e => e.botao), ['lt']);
});

test('vídeo tela cheia: LT/RT ±10s com teto, A pausa/toca, fora nada', () => {
  const v = { tempo: 95, duracao: 100, pausado: false, telaCheia: true };
  assert.equal(core.passoVideo(v, 'rt').tempo, 99,
    'RT pousa 1s antes do fim (não encerra/reinicia)');
  assert.equal(core.passoVideo(v, 'lt').tempo, 85);
  assert.equal(core.passoVideo(v, 'a').acao, 'pausar');
  assert.equal(core.passoVideo({ ...v, pausado: true }, 'a').acao, 'tocar');
  assert.equal(core.passoVideo({ ...v, telaCheia: false }, 'rt'), null);
});

test('bloqueador: anúncio/rastreio cai, site do João não, popup sem gesto some', () => {
  assert.equal(core.decidirBloqueio(
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
    'https://site.com/', 'script').bloquear, true);
  assert.equal(core.decidirBloqueio(
    'https://site.com/app.js', 'https://site.com/', 'script').bloquear, false);
  assert.equal(core.decidirBloqueio(
    'https://site.com/', 'https://outro.com/', 'mainFrame').bloquear, false);
  assert.equal(core.decidirBloqueio(
    'https://cdn.site.com/banner/ad.js', 'https://site.com/', 'script').bloquear, true);
  assert.equal(core.decidirPopup('https://exemplo.com', false).acao, 'bloquear');
  assert.equal(core.decidirPopup('https://exemplo.com', true).acao, 'nova-aba');
  assert.equal(core.decidirPopup('https://popads.net/x', true).acao, 'bloquear');
  assert.equal(core.decidirPopup('javascript:x', true).acao, 'bloquear');
});

test('mídia: tipo, nome seguro, classificação de alvo/campo', () => {
  assert.equal(core.tipoMidia('https://a.com/foto.JPG?x=1'), 'foto');
  assert.equal(core.tipoMidia('https://a.com/v', 'video/mp4'), 'video');
  assert.equal(core.tipoMidia('https://a.com/pagina'), null);
  assert.equal(core.nomeArquivoMidia('https://a.com/minha foto!.png', 'foto'),
    'minha foto!.png'.replace('!', '!'));
  assert.match(core.nomeArquivoMidia('https://a.com/sem-ext', 'video', 0),
    /^video-\d+\.mp4$/);
  assert.deepEqual(core.classificarAlvo({ tag: 'input', tipo: 'password' }),
    { tipo: 'texto', modo: 'senha' });
  assert.equal(core.classificarAlvo({ tag: 'img', src: 'x' }).tipo, 'foto');
  assert.equal(modoDoCampo({ tagName: 'INPUT', getAttribute: () => 'email' }), 'email');
  assert.equal(modoDoCampo({ tagName: 'INPUT', getAttribute: () => 'checkbox' }), null);
  assert.ok(guest.CSS_TEMA.includes('color-scheme: dark'));
  assert.ok(guest.EXP_CANDIDATOS.includes('data-stark-idx'));
});

/* ----- main com fakes ----- */
function montarMain(extra = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-main-'));
  const eventos = [];
  const comandosTeclado = [];
  class JanelaFalsa {
    constructor(opts) {
      this.opts = opts; this.enviados = [];
      this.webContents = {
        id: 1, send: (c, ev) => this.enviados.push([c, ev]),
        on: () => {}, once: () => {},
      };
    }
    isDestroyed() { return false; }
    setMenu() {} loadFile() {} show() {} focus() {}
    on(ev, fn) { this['on_' + ev] = fn; }
    close() { if (this.on_closed) this.on_closed(); }
  }
  const handlers = {};
  const ouvintes = {};
  const sessao = {
    ua: null, setUserAgent(ua) { this.ua = ua; },
    webRequest: { onBeforeRequest(filtro, fn) { this.fn = fn; } },
    setPermissionRequestHandler(fn) { this.permissao = fn; },
    setPermissionCheckHandler(fn) { this.check = fn; },
    on(ev, fn) { ouvintes['sessao:' + ev] = fn; },
  };
  const nav = criarNavegador({
    BrowserWindow: JanelaFalsa,
    ipcMain: {
      handle: (c, fn) => { handlers[c] = fn; },
      on: (c, fn) => { ouvintes[c] = fn; },
    },
    sessao, pastaDados: tmp, telaCheia: false,
    teclado: {
      aberto: false,
      estado() { return { aberto: this.aberto }; },
      async abrir(opts) {
        comandosTeclado.push(opts); this.aberto = true;
        return { ok: true, aberto: true };
      },
    },
    aoFechar: () => eventos.push('fechou'),
    aoPapelParede: async (tipo, caminho) => ({ ok: true, tipo, caminho }),
    fetchImpl: async () => ({
      ok: true, status: 200,
      headers: { get: () => 'image/png' },
      arrayBuffer: async () => Buffer.from([137, 80, 78, 71]),
    }),
    ...extra,
  });
  nav.registrarIpc();
  return { nav, tmp, eventos, comandosTeclado, handlers, ouvintes, sessao };
}

test('main: abre janela própria, sessão bloqueia anúncio e nega permissão', async () => {
  const { nav, sessao } = montarMain();
  assert.equal(nav.abrir().ok, true);
  assert.equal(nav.janela.opts.webPreferences.webviewTag, true);
  assert.equal(nav.janela.opts.webPreferences.nodeIntegration, false);
  assert.ok(!/Electron/.test(sessao.ua));
  let cancelado = null;
  sessao.webRequest.fn(
    { url: 'https://doubleclick.net/x.js', referrer: 'https://site.com/', resourceType: 'script' },
    r => { cancelado = r; });
  assert.equal(cancelado.cancel, true);
  assert.equal(nav.estado().bloqueados, 1);
  let permissao = null;
  sessao.permissao(null, 'media', r => { permissao = r; });
  assert.equal(permissao, false);
  await nav.rota('/api/navegador/config', { bloqueador: false });
  sessao.webRequest.fn(
    { url: 'https://doubleclick.net/x.js', referrer: 'https://site.com/', resourceType: 'script' },
    r => { cancelado = r; });
  assert.deepEqual(cancelado, {}); // kill switch respeitado
});

test('main: popup sem gesto bloqueia, com clique A vira aba', async () => {
  const { nav, handlers } = montarMain();
  nav.abrir();
  const guestFalso = {
    id: 9, isDestroyed: () => false, on: () => {},
    setWindowOpenHandler(fn) { this.handler = fn; },
    sendInputEvent(ev) { this.ultimo = ev; },
  };
  nav.configurarGuest(guestFalso);
  assert.deepEqual(guestFalso.handler({ url: 'https://exemplo.com' }),
    { action: 'deny' });
  assert.equal(nav.janela.enviados.filter(e => e[1].tipo === 'nova-aba').length, 0);
  const daCasca = { sender: nav.janela.webContents };
  await handlers['navegador:clicar'](daCasca, { guestId: 9, x: 10, y: 10, fase: 'down' });
  assert.equal(guestFalso.ultimo.type, 'mouseDown');
  guestFalso.handler({ url: 'https://exemplo.com' });
  assert.equal(nav.janela.enviados.filter(e => e[1].tipo === 'nova-aba').length, 1);
  // IPC de fora da casca é recusado
  const fora = await handlers['navegador:clicar'](
    { sender: {} }, { guestId: 9, x: 0, y: 0, fase: 'down' });
  assert.equal(fora.ok, false);
});

test('main: campo focado abre teclado StarkOS (modo senha), sem repetir', async () => {
  const { nav, ouvintes, comandosTeclado } = montarMain();
  nav.abrir();
  const guestFalso = { id: 9, isDestroyed: () => false, on: () => {},
    setWindowOpenHandler() {} };
  nav.configurarGuest(guestFalso);
  ouvintes['navegador:campo']({ sender: guestFalso }, { modo: 'senha' });
  await new Promise(r => setImmediate(r));
  assert.equal(comandosTeclado.length, 1);
  assert.equal(comandosTeclado[0].modo, 'senha');
  assert.equal(comandosTeclado[0].deCampo, true);
  assert.deepEqual(nav.estado().suspenso, ['teclado']);
  ouvintes['navegador:campo']({ sender: guestFalso }, { modo: 'texto' });
  await new Promise(r => setImmediate(r));
  assert.equal(comandosTeclado.length, 1); // já aberto: não reseta
  ouvintes['navegador:campo']({ sender: {} }, { modo: 'texto' });
  await new Promise(r => setImmediate(r));
  assert.equal(comandosTeclado.length, 1); // guest desconhecido: nada
});

test('main: Start baixa p/ Galeria, papel de fundo valida pasta, blob honesto', async () => {
  const { nav } = montarMain();
  const r = await nav.baixarMidia({ url: 'https://a.com/foto.png', tipo: 'foto', comoPapel: true });
  assert.equal(r.ok, true);
  assert.ok(fs.existsSync(r.caminho));
  assert.equal(r.papel.ok, true);
  const galeria = await nav.rota('/api/galeria');
  assert.equal(galeria.itens.length, 1);
  assert.equal(galeria.itens[0].tipo, 'imagem');
  const fora = await nav.aplicarPapel('foto', '/etc/hosts');
  assert.equal(fora.ok, false);
  const blob = await nav.baixarMidia({ url: 'blob:https://a.com/x', tipo: 'video' });
  assert.equal(blob.ok, false);
  assert.equal(blob.codigo, 'blob');
});

test('main: favoritos/histórico/abas persistem em navegador.json', async () => {
  const { nav, tmp, handlers } = montarMain();
  nav.abrir();
  const daCasca = { sender: nav.janela.webContents };
  await handlers['navegador:salvar'](daCasca, {
    favoritos: [{ url: 'https://a.com', titulo: 'A' }],
    historico: [{ url: 'https://b.com', titulo: 'B' }],
    abas: ['https://a.com', 'javascript:x'],
  });
  const guardado = JSON.parse(fs.readFileSync(path.join(tmp, 'navegador.json'), 'utf8'));
  assert.equal(guardado.favoritos[0].url, 'https://a.com');
  assert.deepEqual(guardado.abas, ['https://a.com']); // perigosa fora
});

test('adaptador: tile Navegador, launch, rotas e papel de fundo', async () => {
  const { nav, tmp } = montarMain();
  const adaptador = new Adaptador({
    pastaDados: tmp, navegador: nav,
    scanOpcoes: { raizSteam: path.join(tmp, 'sem'), dirsAtalhos: [],
      startAppsJson: '[]', pastaJogosStark: path.join(tmp, 'sem2') },
    abrirExterno: async () => {}, abrirItem: async () => ({ ok: true }),
    fetchJsonClima: async () => null, fetchJsonLoja: async () => null,
  });
  const dash = await adaptador.api('/api/dashboard');
  assert.ok(dash.apps_biblioteca.some(a => a.app === 'navegador'),
    'tile Navegador na home');
  const launch = await adaptador.api('/api/launch', { app: 'navegador' });
  assert.equal(launch.ok, true);
  const estado = await adaptador.api('/api/navegador/estado');
  assert.equal(estado.aberto, true);
  const foto = await nav.baixarMidia({ url: 'https://a.com/f.png', tipo: 'foto' });
  const papel = await adaptador.api('/api/home-config',
    { papel_parede: { tipo: 'foto', caminho: foto.caminho } });
  assert.equal(papel.ok, true);
  const extras = await adaptador.api('/api/home-extras');
  assert.equal(extras.aparencia.papel_parede.caminho, foto.caminho);
  const papelFora = await adaptador.api('/api/home-config',
    { papel_parede: { tipo: 'foto', caminho: '/etc/hosts' } });
  assert.equal(papelFora.ok, false);
  const galeria = await adaptador.api('/api/galeria');
  assert.equal(galeria.itens.length, 1);
});
