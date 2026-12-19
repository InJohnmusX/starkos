'use strict';
/* Testes do teclado Fase 2 — do jeito do João: ler o código E usar
 * cada tela só com cruzinha/A/B (+ atalhos). Números no RELATORIO.md. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarTeclado, modoInferido } = require('../renderer/teclado-core');
const { criarTecladoMain, criarIsolamento } = require('../src/teclado-main');

// relógio falso determinístico p/ segurar/repetir
function relogio() {
  let agora = 0, seq = 0; const timers = new Map();
  const agendar = (fn, ms, repete) => {
    const id = ++seq; timers.set(id, { fn, em: agora + ms, repete }); return id;
  };
  return {
    agora: () => agora,
    setTimeout: (fn, ms) => agendar(fn, ms, 0),
    setInterval: (fn, ms) => agendar(fn, ms, ms),
    clearTimeout: id => timers.delete(id),
    clearInterval: id => timers.delete(id),
    avancar(ms) {
      const fim = agora + ms;
      for (;;) {
        let prox = null;
        for (const [id, t] of timers)
          if (t.em <= fim && (!prox || t.em < prox.t.em)) prox = { id, t };
        if (!prox) break;
        agora = prox.t.em;
        if (prox.t.repete) prox.t.em += prox.t.repete;
        else timers.delete(prox.id);
        prox.t.fn();
      }
      agora = fim;
    },
  };
}
function novo(opts = {}) {
  const rel = relogio(); const sons = []; const eventos = [];
  const tec = criarTeclado({ som: t => sons.push(t),
    agora: rel.agora, setTimeout: rel.setTimeout,
    setInterval: rel.setInterval, clearTimeout: rel.clearTimeout,
    clearInterval: rel.clearInterval,
    aoDigitar: t => eventos.push(['digitar', t]),
    aoApagar: n => eventos.push(['apagar', n]),
    aoApagarTudo: () => eventos.push(['apagarTudo']),
    aoTeclaEspecial: n => eventos.push(['especial', n]),
    ...opts });
  return { tec, rel, sons, eventos };
}
// anda SÓ com a cruzinha até a tecla alvo; devolve nº de passos
function irAte(tec, alvo) {
  let passos = 0;
  for (let i = 0; i < 80; i++) {
    const est = tec.estado;
    if (est.sugSel >= 0) { tec.toque('baixo'); passos++; continue; }
    const focada = tec.focada();
    if (focada && focada.t === alvo) return passos;
    const destino = tec.grade().find(k => k.t === alvo);
    assert.ok(destino, 'tecla existe na camada: ' + alvo);
    if (est.linhaAtual !== destino.linha) {
      // caminho vertical mais curto sem cair na barra de sugestões:
      // desce se destino abaixo; sobe só se não passar da fileira 0
      const desce = destino.linha > est.linhaAtual;
      tec.toque(desce ? 'baixo' : 'cima');
    } else {
      const naLinha = tec.grade().filter(k =>
        k.linha <= est.linhaAtual && est.linhaAtual < k.linha + k.alt)
        .sort((a, b) => a.col - b.col);
      let d = naLinha.indexOf(destino) - naLinha.indexOf(focada);
      if (d > naLinha.length / 2) d -= naLinha.length;
      if (d < -naLinha.length / 2) d += naLinha.length;
      tec.toque(d > 0 ? 'direita' : 'esquerda');
    }
    passos++;
  }
  assert.fail('não chegou em ' + alvo);
}
function digitarPalavra(tec, palavra) {
  let passos = 0;
  for (const letra of palavra) {
    if (letra === ' ') { tec.toque('Y'); passos++; continue; }
    passos += irAte(tec, letra); tec.toque('A'); passos++;
  }
  return passos;
}

test('grade letras: 10 colunas QWERTY com ç + coluna de ação', () => {
  const { tec } = novo();
  const g = tec.grade();
  const fileiras = [0, 1, 2, 3].map(li =>
    g.filter(k => k.linha === li && k.col < 10).map(k => k.t).join(''));
  assert.deepEqual(fileiras,
    ['1234567890', 'qwertyuiop', 'asdfghjklç', '⇧zxcvbnm,.']);
  const apagar = g.find(k => k.acao === 'apagar');
  assert.equal(apagar.col, 10); assert.equal(apagar.alt, 2);
  assert.equal(apagar.badge, 'X');
  assert.equal(g.find(k => k.acao === 'espaco').badge, 'Y');
  assert.equal(g.find(k => k.acao === 'enter').badge, 'Menu');
  assert.equal(g.find(k => k.acao === 'cursor-').badge, 'LB');
  assert.equal(g.find(k => k.acao === 'cursor+').badge, 'RB');
  assert.equal(g.find(k => k.acao === 'camada').badge, 'LT');
  assert.equal(g.find(k => k.acao === 'shift').badge, 'RT');
});

test('digitar "starkos" só com cruzinha/A, Menu confirma', () => {
  let confirmado = null;
  const { tec, sons } = novo({ aoConfirmar: v => { confirmado = v; } });
  const passos = digitarPalavra(tec, 'starkos');
  assert.equal(tec.estado.valor, 'starkos');
  tec.toque('MENU');
  assert.equal(confirmado, 'starkos');
  assert.ok(sons.includes('digitar') && sons.includes('confirmar'));
  console.log('    passos cruzinha/A p/ "starkos":', passos);
});

test('frase com espaço (Y) e ç: "você ç" via acento segurado', () => {
  const { tec, rel } = novo();
  digitarPalavra(tec, 'voc');
  irAte(tec, 'e');
  // segurar A no MESMO aperto que insere a vogal abre os acentos
  tec.apertar('A'); rel.avancar(500); tec.soltar('A');
  assert.ok(tec.estado.popup, 'popup de acentos abriu');
  assert.deepEqual(tec.estado.popup.opcoes, ['é', 'è', 'ê', 'ë']);
  tec.toque('direita'); tec.toque('direita'); tec.toque('A');
  assert.equal(tec.estado.valor, 'você');
  tec.toque('Y'); digitarPalavra(tec, 'ç');
  assert.equal(tec.estado.valor, 'você ç');
});

test('wrap: esquerda na 1ª coluna cai na ação; cima na 1ª fileira vai p/ sugestões e volta', () => {
  const { tec } = novo();
  irAte(tec, '1'); tec.toque('esquerda');
  assert.equal(tec.focada().acao, 'apagar');       // wrap na fileira
  tec.toque('direita'); assert.equal(tec.focada().t, '1');
  tec.toque('cima');                                // barra de sugestões
  assert.ok(tec.estado.sugSel >= 0);
  tec.toque('baixo'); assert.equal(tec.estado.sugSel, -1);
  assert.equal(tec.estado.linhaAtual, 0);
});

test('sugestões 3–5 e aplicar com cima+direita+A', () => {
  const { tec } = novo();
  assert.ok(tec.estado.sugestoes.length >= 3
    && tec.estado.sugestoes.length <= 5);
  digitarPalavra(tec, 'jog');
  assert.ok(tec.estado.sugestoes.length >= 3);
  assert.ok(tec.estado.sugestoes.some(s => s.startsWith('jog')));
  irAte(tec, '1'); tec.toque('cima');              // foco na barra
  const escolhida = tec.estado.sugestoes[tec.estado.sugSel];
  tec.toque('A');
  assert.equal(tec.estado.valor, escolhida + ' ');
});

test('LT cicla Letras→Símbolos→Emojis→Letras; emoji insere', () => {
  const { tec } = novo();
  tec.toque('LT'); assert.equal(tec.estado.camada, 1);
  assert.equal(tec.grade().filter(k => k.linha === 0 && k.col < 10)
    .map(k => k.t).join(''), '!@#$%^&*()');
  tec.toque('LT'); assert.equal(tec.estado.camada, 2);
  assert.equal(tec.barraItens().length, 8);         // categorias
  tec.toque('A');                                   // 1º emoji da grade
  assert.ok(Array.from(tec.estado.valor).length >= 1);
  tec.toque('LT'); assert.equal(tec.estado.camada, 0);
});

test('RT: toque = próxima maiúscula, segurar = fixa, toque solta', () => {
  const { tec, rel } = novo();
  tec.toque('RT'); assert.equal(tec.estado.maiuscula, 1);
  digitarPalavra(tec, 'a'); assert.equal(tec.estado.valor, 'A');
  assert.equal(tec.estado.maiuscula, 0);
  tec.apertar('RT'); rel.avancar(500); tec.soltar('RT');
  assert.equal(tec.estado.maiuscula, 2);
  digitarPalavra(tec, 'bc'); assert.equal(tec.estado.valor, 'ABC');
  tec.toque('RT'); assert.equal(tec.estado.maiuscula, 0);
});

test('X apaga 1; segurar X apaga contínuo e depois palavra', () => {
  const { tec, rel } = novo({ valor: 'ola mundo' });
  tec.toque('X'); assert.equal(tec.estado.valor, 'ola mund');
  tec.apertar('X'); rel.avancar(450 + 90 * 3); tec.soltar('X');
  const depois = tec.estado.valor;
  assert.ok(depois.length < 'ola mund'.length - 2,
    'segurar apagou vários: ' + JSON.stringify(depois));
  const { tec: t2, rel: r2 } = novo({ valor: 'uma frase longa aqui' });
  t2.apertar('X'); r2.avancar(450 + 90 * 12); t2.soltar('X');
  assert.ok(t2.estado.valor.length <= 'uma frase'.length,
    'depois de 8 repetições apaga palavra: ' + JSON.stringify(t2.estado.valor));
});

test('LB/RB movem cursor do texto; inserir no meio', () => {
  const { tec } = novo({ valor: 'starkos' });
  tec.toque('LB'); tec.toque('LB');
  assert.equal(tec.estado.cursor, 5);
  digitarPalavra(tec, 'x');
  assert.equal(tec.estado.valor, 'starkxos');
  tec.toque('RB'); assert.equal(tec.estado.cursor, 7);
});

test('cruzinha segurada repete sem delay (passo imediato + aceleração)', () => {
  const { tec, rel } = novo();
  const inicio = tec.focada().t;
  tec.apertar('direita');
  assert.notEqual(tec.focada().t, inicio);          // imediato
  const aposUm = tec.estado.sel;
  rel.avancar(240);                                  // 1ª repetição
  assert.notEqual(tec.estado.sel, aposUm);
  const antes = tec.estado.sel;
  rel.avancar(90 + 80 + 70 + 60);                    // acelera 90→45
  assert.notEqual(tec.estado.sel, antes);
  tec.soltar('direita');
  const parado = tec.estado.sel;
  rel.avancar(1000); assert.equal(tec.estado.sel, parado);
});

test('B cancela sem confirmar; B no popup fecha só os acentos', () => {
  let cancelou = 0, confirmou = 0;
  const { tec, rel } = novo({ aoCancelar: () => cancelou++,
    aoConfirmar: () => confirmou++ });
  digitarPalavra(tec, 'a');
  tec.apertar('A'); rel.avancar(500); tec.soltar('A');
  assert.ok(tec.estado.popup);
  tec.toque('B');
  assert.equal(tec.estado.popup, null);
  assert.equal(cancelou, 0); assert.equal(tec.estado.fechado, false);
  tec.toque('B');
  assert.equal(cancelou, 1); assert.equal(confirmou, 0);
});

test('modo email: base @ .com _ -, sem sugestões, sem emojis', () => {
  const { tec } = novo({ modo: 'email' });
  assert.deepEqual(tec.estado.sugestoes, []);
  const base = tec.grade().filter(k => k.linha === 4).map(k => k.t);
  assert.ok(base.includes('@') && base.includes('.com')
    && base.includes('_') && base.includes('-'));
  tec.toque('LT'); assert.equal(tec.estado.camada, 1);
  tec.toque('LT'); assert.equal(tec.estado.camada, 0);   // nunca 2
  digitarPalavra(tec, 'joao'); irAte(tec, '@'); tec.toque('A');
  assert.equal(tec.estado.valor, 'joao@');
});

test('modo senha: mascarada, sem sugestões/histórico/emojis', () => {
  const { tec } = novo({ modo: 'senha', recentes: ['segredo'] });
  digitarPalavra(tec, 'abc123');
  assert.equal(tec.campoTexto(), '••••••');
  assert.deepEqual(tec.estado.sugestoes, []);
  tec.toque('LT'); tec.toque('LT');
  assert.notEqual(tec.estado.camada, 2);
  tec.toque('MENU');
  assert.deepEqual(tec.recentes(), ['segredo']);    // não gravou a senha
});

test('modo PIN: grade 3×4, só números, Menu confirma', () => {
  let confirmado = null;
  const { tec } = novo({ modo: 'pin', aoConfirmar: v => { confirmado = v; } });
  assert.equal(tec.grade().length, 12);
  digitarPalavra(tec, '1234');
  tec.inserir('a');                                  // letra não entra
  assert.equal(tec.estado.valor, '1234');
  assert.equal(tec.campoTexto(), '••••');
  tec.toque('LT'); assert.equal(tec.estado.camada, 0);
  tec.toque('MENU'); assert.equal(confirmado, '1234');
});

test('modoInferido: PIN/senha/email/texto', () => {
  assert.equal(modoInferido('PIN de joao', '', true), 'pin');
  assert.equal(modoInferido('Senha', '', true), 'senha');
  assert.equal(modoInferido('Entrar', 'seu e-mail', false), 'email');
  assert.equal(modoInferido('Buscar', '', false), 'texto');
});

test('ao vivo (navegador/streaming): letra a letra, selecionado, B não apaga', () => {
  const { tec, eventos } = novo({ aoVivo: true, valor: 'texto velho',
    selecionado: true });
  digitarPalavra(tec, 'oi');
  assert.deepEqual(eventos.slice(0, 3),
    [['apagarTudo'], ['digitar', 'o'], ['digitar', 'i']]);
  tec.toque('X');
  assert.deepEqual(eventos.at(-1), ['apagar', 1]);
  tec.toque('MENU');
  assert.deepEqual(eventos.at(-1), ['especial', 'enter']);
  const b = novo({ aoVivo: true, valor: 'fica', selecionado: true });
  b.tec.toque('B');
  assert.deepEqual(b.eventos, []);                   // B não apaga nada
  const x = novo({ aoVivo: true, valor: 'apaga tudo', selecionado: true });
  x.tec.toque('X');
  assert.deepEqual(x.eventos, [['apagarTudo']]);     // X com seleção = tudo
});

test('isolamento: motivos somam, ordem em fila, sem HidHide é honesto', async () => {
  const chamadas = [];
  const hidApi = { cloakWant: on => chamadas.push(on),
    status: () => ({ available: true, ready: true, motivo: '' }) };
  const iso = criarIsolamento({ hidApi });
  await iso.pedir('guide', true);
  await iso.pedir('teclado', true);
  await iso.pedir('teclado', false);                 // Guide segura
  assert.deepEqual(chamadas, [true, true, true]);
  await iso.pedir('guide', false);
  assert.equal(chamadas.at(-1), false);
  const sem = criarIsolamento({});
  const r = await sem.rota({ ativo: true, motivo: 'teclado' });
  assert.equal(r.codigo, 'sem-hidhide'); assert.equal(r.ativo, true);
});

test('main: janela não-focável/clique-atravessa, cloak abre/fecha, digitação ao vivo', async () => {
  const cmds = []; const cloaks = [];
  class JanelaFake {
    constructor(opts) { this.opts = opts; JanelaFake.ultima = this;
      this.webContents = { isLoading: () => false,
        send: (c, d) => { this.enviado = [c, d]; }, once: () => {} }; }
    isDestroyed() { return false; }
    setAlwaysOnTop() {} setIgnoreMouseEvents(v) { this.ignoraMouse = v; }
    loadFile() {} showInactive() { this.mostrou = true; } hide() {}
  }
  const tec = criarTecladoMain({
    BrowserWindow: JanelaFake,
    screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    hidApi: { cloakWant: on => cloaks.push(on),
      status: () => ({ available: true, ready: true, motivo: '' }) },
    sendCmd: c => { cmds.push(c); return true; },
    html: 'teclado.html', preload: 'preload.js',
  });
  await tec.abrir({ textoInicial: 'oi', selecionado: true, deCampo: true });
  const j = JanelaFake.ultima;
  assert.equal(j.opts.focusable, false);
  assert.equal(j.opts.skipTaskbar, true);
  assert.equal(j.ignoraMouse, true);
  assert.equal(j.mostrou, true);
  assert.deepEqual(cloaks, [true]);
  assert.ok(cmds.includes('kbd|on') && cmds.includes('killosk'));
  tec.digitar('á');
  assert.equal(cmds.at(-1),
    'type|' + Buffer.from('á', 'utf8').toString('base64'));
  tec.apagar(2);
  assert.deepEqual(cmds.slice(-2), ['key|back', 'key|back']);
  await tec.fechar(true);
  assert.ok(cmds.includes('key|enter') && cmds.includes('kbd|off'));
  assert.equal(cloaks.at(-1), false);
  // rota universal alterna; isolamento pela rota da shell
  await tec.rota('/api/teclado-universal', {});
  assert.equal(tec.estado().aberto, true);
  await tec.rota('/api/teclado-universal', {});
  assert.equal(tec.estado().aberto, false);
  const iso = await tec.rota('/api/isolamento', { ativo: true, motivo: 'guide' });
  assert.equal(iso.ativo, true); assert.equal(cloaks.at(-1), true);
});
