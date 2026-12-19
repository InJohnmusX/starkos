'use strict';
/* Testes da Guide (Fase 2): gesto, prefs, notícias pt-BR,
 * notificações, sistema Windows (executor falso), janela overlay
 * (BrowserWindow falso) e rotas do adaptador. Nada toca no PC. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  AREAS, decidirToque, MaquinaGesto, normalizarPrefs,
  ehPortugues, noticiasJogos, Notificacoes, Sistema,
} = require('../src/guide');
const { criarGuide } = require('../src/guide-main');
const { Adaptador } = require('../src/adapter');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));

test('dock tem as 14 áreas pedidas, na ordem', () => {
  assert.deepEqual(AREAS.map(a => a.rotulo), [
    'Início', 'Alternador', 'Notificações', 'Downloads', 'Música',
    'Som', 'Microfone', 'Acessórios', 'Perfil', 'Rede',
    'Transmissão', 'Acessibilidade', 'Energia', 'Cursor',
  ]);
});

test('gesto: curto abre/fecha, segurar ~1s home, duplo com PiP', () => {
  assert.equal(decidirToque({ duracaoMs: 120 }), 'curto');
  assert.equal(decidirToque({ duracaoMs: 999 }), 'curto');
  assert.equal(decidirToque({ duracaoMs: 1000 }), 'home');
  assert.equal(decidirToque({ duracaoMs: 1500 }), 'home');
  assert.equal(decidirToque({ duracaoMs: 100, pipAberto: true, desdeUltimoCurtoMs: 300 }), 'duplo');
  assert.equal(decidirToque({ duracaoMs: 100, pipAberto: true, desdeUltimoCurtoMs: 900 }), 'aguardar');
});

test('máquina do gesto: fontes duplicadas viram um gesto só', async () => {
  const gestos = [];
  let agora = 0;
  const timers = [];
  const m = new MaquinaGesto({
    aoGesto: g => gestos.push(g),
    agora: () => agora,
    setTimeout: (fn, ms) => { const t = { fn, ms, vivo: true }; timers.push(t); return t; },
    clearTimeout: t => { if (t) t.vivo = false; },
  });
  m.desceu(); m.desceu(); // XInput + Gamepad do mesmo aperto
  agora = 150; m.subiu(); m.subiu();
  assert.deepEqual(gestos, ['curto']);
  // segurar: timer de 1000ms dispara home uma vez
  agora = 2000; m.desceu();
  const t = timers.find(x => x.vivo && x.ms === 1000);
  agora = 3000; t.fn();
  agora = 3400; m.subiu();
  assert.deepEqual(gestos, ['curto', 'home']);
  m.destruir();
});

test('prefs: migração amigos/captura, pelo menos 1 visível', () => {
  const p = normalizarPrefs({
    ordem: ['amigos', 'inicio', 'captura', 'lixo'],
    ocultos: AREAS.map(a => a.id),
  });
  assert.equal(p.ordem[0], 'transmissao');
  assert.equal(p.ordem.filter(id => id === 'transmissao').length, 1);
  assert.equal(p.ordem.length, 14);
  assert.ok(p.ocultos.length < p.ordem.length);
  assert.equal(normalizarPrefs(null).ordem.length, 14);
});

test('notícia em inglês fica fora; pt-BR entra', () => {
  assert.equal(ehPortugues('Nova atualização chegou para o seu jogo com melhorias'), true);
  assert.equal(ehPortugues('New update now available with fixes and improvements for players'), false);
  assert.equal(ehPortugues('Season 2'), false);
});

test('noticiasJogos: filtra, ordena, dedupe, capa do jogo', async () => {
  const fetchJson = async url => {
    assert.match(url, /l=brazilian/);
    return { appnews: { newsitems: [
      { title: 'Nova temporada chegou ao jogo',
        contents: '[b]Evento[/b] novo disponível para você com recompensas e melhorias no jogo.',
        date: 2000, url: 'https://exemplo/1' },
      { title: 'Patch notes and fixes',
        contents: 'This update has improvements for players and new event rewards.',
        date: 3000, url: 'https://exemplo/2' },
      { title: 'Nova temporada chegou ao jogo',
        contents: 'Evento novo disponível para você.',
        date: 2000, url: 'https://exemplo/3' },
      { title: 'Correção de erros e melhorias',
        contents: 'Atualização de hoje corrige problemas e melhora o desempenho do jogo para todos.',
        date: 2500, url: 'https://exemplo/4' },
    ] } };
  };
  const ns = await noticiasJogos({
    fetchJson, jogos: [{ appid: '252950', nome: 'Rocket League', capa: 'capa.jpg' }],
  });
  assert.equal(ns.length, 2);
  assert.equal(ns[0].titulo, 'Correção de erros e melhorias');
  assert.equal(ns[0].jogo, 'Rocket League');
  assert.equal(ns[0].capa_jogo, 'capa.jpg');
  assert.ok(!ns.some(n => /Patch/.test(n.titulo)));
});

test('notificações: salva, dedupe rápido, marca lidas', () => {
  const dir = tmp();
  let agora = 1000;
  const n = new Notificacoes(dir, { agora: () => agora });
  n.adicionar({ titulo: 'Download pronto', texto: 'Rocket League' });
  n.adicionar({ titulo: 'Download pronto', texto: 'Rocket League' });
  assert.equal(n.listar().length, 1);
  assert.equal(n.naoLidas(), 1);
  const relida = new Notificacoes(dir, { agora: () => agora });
  assert.equal(relida.listar().length, 1);
  relida.marcarLidas();
  assert.equal(relida.naoLidas(), 0);
});

test('sistema: rede Wi-Fi via netsh (falso), energia só win32', async () => {
  const chamadas = [];
  const sistema = new Sistema({
    plataforma: 'win32',
    executar: async (cmd, args) => {
      chamadas.push([cmd, ...args].join(' '));
      if (cmd === 'netsh') return { ok: true, stdout:
        '    State                  : connected\r\n'
        + '    SSID                   : CasaDoJoao\r\n'
        + '    Signal                 : 82%\r\n' };
      return { ok: true, stdout: '' };
    },
  });
  const rede = await sistema.rede();
  assert.equal(rede.conectado_ssid, 'CasaDoJoao');
  assert.equal(rede.redes[0].sinal, 82);
  const e = await sistema.energia({ acao: 'reboot' });
  assert.equal(e.ok, true);
  assert.ok(chamadas.includes('shutdown.exe /r /t 5'));
  assert.equal((await sistema.energia({ acao: 'explodir' })).ok, false);
  const linux = new Sistema({ plataforma: 'linux', executar: async () => ({ ok: true, stdout: '' }) });
  assert.equal((await linux.energia({ acao: 'poweroff' })).ok, false);
});

test('som/microfone sem ajudante: honesto, sem fingir', async () => {
  const sistema = new Sistema({ plataforma: 'win32' });
  for (const r of [await sistema.volumeGeral(), await sistema.microfone(),
    await sistema.volumeApps(), await sistema.bateriaControle()]) {
    assert.equal(r.ok, false);
    assert.equal(r.codigo, 'ajudante-nao-ligado');
  }
  const comAjudante = new Sistema({
    plataforma: 'win32',
    ajudante: {
      volumeGeral: async () => ({ ok: true, volume: 40, mudo: false }),
      definirVolume: async c => ({ ok: true, volume: c.volume, mudo: !!c.mudo }),
      microfone: async () => ({ ok: true, disponivel: true, volume: 70, mudo: false }),
    },
  });
  assert.equal((await comAjudante.volumeGeral()).volume, 40);
  assert.equal((await comAjudante.volumeGeral({ volume: 55 })).volume, 55);
  assert.equal((await comAjudante.microfone()).disponivel, true);
});

/* BrowserWindow falso p/ a janela overlay */
function janelaFalsa() {
  const ouvintes = {};
  return class {
    constructor(opts) {
      this.opts = opts; this.visivel = false; this.focada = false;
      this.destruida = false; this.enviados = [];
      this.webContents = { send: (c, m) => this.enviados.push([c, m]) };
    }
    setAlwaysOnTop() {} setMenu() {} loadFile() {}
    setBounds() {} setOpacity() {}
    show() { this.visivel = true; }
    hide() { this.visivel = false; this.focada = false; }
    focus() { this.focada = true; }
    isFocused() { return this.focada; }
    isVisible() { return this.visivel; }
    isDestroyed() { return this.destruida; }
    on(ev, fn) { ouvintes[ev] = fn; }
    close() { // shell chamou window.close(): main intercepta
      let prevenido = false;
      if (ouvintes.close) ouvintes.close({ preventDefault: () => { prevenido = true; } });
      if (!prevenido) { this.destruida = true; if (ouvintes.closed) ouvintes.closed(); }
    }
  };
}

test('janela Guide: abre transparente, B/close esconde e reutiliza', async () => {
  const eventos = [];
  const guide = criarGuide({
    BrowserWindow: janelaFalsa(),
    screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    arquivoShell: 'index.html', preload: 'preload.js',
    aoAbrir: () => eventos.push('abrir'),
    aoFechar: () => eventos.push('fechar'),
    setTimeout: fn => { fn(); return 0; }, // fade imediato no teste
    setInterval: () => 0, clearInterval: () => {},
  });
  guide.abrir('jogo');
  const win = guide.janela();
  assert.equal(win.opts.transparent, true);
  assert.equal(win.opts.skipTaskbar, true);
  assert.equal(guide.estado().aberta, true);
  win.close(); // B na shell -> window.close() -> esconde, não destrói
  assert.equal(guide.estado().aberta, false);
  assert.equal(win.destruida, false);
  guide.abrir('jogo'); // reutiliza a mesma janela
  assert.equal(guide.janela(), win);
  assert.deepEqual(eventos, ['abrir', 'fechar', 'abrir']);
  guide.destruir();
});

test('vigia: Guide sem foco >2s fecha e devolve o controle', () => {
  let agora = 0; let tick = null; const eventos = [];
  const guide = criarGuide({
    BrowserWindow: janelaFalsa(),
    screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    arquivoShell: 'index.html', preload: 'preload.js',
    aoFechar: ({ motivo }) => eventos.push(motivo),
    agora: () => agora,
    setTimeout: fn => { fn(); return 0; },
    setInterval: fn => { tick = fn; return 1; }, clearInterval: () => {},
  });
  guide.abrir('jogo');
  guide.janela().focada = false; // jogo roubou o foco
  agora = 100; tick();
  agora = 1500; tick();
  assert.equal(guide.estado().aberta, true);
  agora = 2200; tick();
  assert.equal(guide.estado().aberta, false);
  assert.deepEqual(eventos, ['sem-foco']);
  guide.destruir();
});

test('rotas da Guide no adaptador (fixtures, sem PC)', async () => {
  const dados = tmp();
  const chamadas = [];
  const adaptador = new Adaptador({
    pastaDados: dados, plataforma: 'win32',
    scanOpcoes: { dirsAtalhos: [], startAppsJson: '[]' },
    abrirExterno: async url => chamadas.push(url),
    executar: async (cmd, args) => ({ ok: true, stdout:
      cmd === 'netsh' ? '    SSID : Casa\r\n    Signal : 70%\r\n' : '' }),
    youtube: { abrir: () => {}, fechar: () => chamadas.push('yt-fechar'),
      diagnostico: async () => ({ aplicado: false, estado: 'fechado' }) },
    fetchJsonNoticias: async () => ({ appnews: { newsitems: [
      { title: 'Evento novo no jogo para você',
        contents: 'Atualização com melhorias e recompensas disponível agora.',
        date: 123, url: '' }] } }),
  });
  await adaptador.api('/api/conta', { acao: 'criar', gamertag: 'joao', nome_exibicao: 'João' });
  adaptador.abertos = [{ id: 'app:youtube', nome: 'YouTube', tipo: 'app', app: 'youtube' },
    { id: 'steam:1', nome: 'Jogo Exemplo' }];

  const estado = await adaptador.api('/api/menu-estado');
  assert.equal(estado.ok, true);
  assert.equal(estado.abertos.length, 2);
  assert.equal(estado.perfil, 'João');
  assert.equal(estado.captura_disponivel, false);

  // fechar jogo sem ajudante: honesto, continua na lista
  const naoFechou = await adaptador.api('/api/fechar-jogo', { id: 'steam:1' });
  assert.equal(naoFechou.fechou, false);
  assert.equal(adaptador.abertos.length, 2);
  // YouTube é nosso: fecha de verdade
  const fechou = await adaptador.api('/api/fechar-jogo', { id: 'app:youtube' });
  assert.equal(fechou.fechou, true);
  assert.ok(chamadas.includes('yt-fechar'));
  assert.equal(adaptador.abertos.length, 1);

  const notif = await adaptador.api('/api/notificacoes',
    { acao: 'adicionar', titulo: 'Download pronto', texto: 'Jogo Exemplo' });
  assert.equal(notif.nao_lidas, 1);
  const dash = await adaptador.api('/api/dashboard');
  assert.equal(dash.notificacoes.length, 1);

  const rede = await adaptador.api('/api/rede');
  assert.equal(rede.conectado_ssid, 'Casa');
  const vol = await adaptador.api('/api/volume-geral');
  assert.equal(vol.codigo, 'ajudante-nao-ligado');
  const social = await adaptador.api('/api/social', { acao: 'transmitir' });
  assert.equal(social.ok, false);
  const rascunho = await adaptador.api('/api/social',
    { acao: 'convite-rascunho', nome: 'Amigo' });
  assert.equal(rascunho.convites.length, 1);
  const cursor = await adaptador.api('/api/cursor');
  assert.equal(cursor.ativo, false);
  const janela = await adaptador.api('/api/menu-janela', { acao: 'fechar' });
  assert.equal(janela.ok, true);
});
