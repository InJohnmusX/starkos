'use strict';
/*
 * StarkOS Launcher Novo — Fase 2, mão do teclado (camada de tela).
 * Monta o painel da 1.5.1 sobre o núcleo puro (teclado-core.js):
 * redesenha só o foco quando a grade não mudou (sem piscar, sem custo
 * por passo), sons WebAudio locais (sem processo/rede por tecla),
 * Gamepad API + teclado físico como fontes do mesmo dispatch.
 * Sobre app/jogo quem manda os botões é o ajudante (eventos PAD) —
 * ver teclado-main.js; aqui o polling é p/ uso dentro da home/demo.
 */
(function (raiz) {
const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Sons: mesmos tipos/frequências da shell (SONS_NAV 1.4.3) + digitar/
// espaço/apagar do teclado. Falha de áudio nunca trava a navegação.
const SONS = { mover: [340, 385, .07, .25], aba: [242, 484, .22, .27],
  confirmar: [363, 545, .16, .29], voltar: [286, 187, .11, .25],
  erro: [105, 83, .18, .27], limite: [132, 116, .06, .14],
  digitar: [520, 580, .05, .22], espaco: [300, 330, .06, .2],
  apagar: [260, 210, .06, .2] };
function criarSom() {
  let ctx = null, master = null, ultimo = 0, falhouEm = 0;
  function garantir() {
    try {
      if (!ctx) {
        if (Date.now() - falhouEm < 30000) return null;
        const AC = raiz.AudioContext || raiz.webkitAudioContext;
        if (!AC) { falhouEm = Date.now(); return null; }
        ctx = new AC({ latencyHint: 'interactive' });
        master = ctx.createGain(); master.gain.value = 1;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      return ctx;
    } catch (e) { falhouEm = Date.now(); return null; }
  }
  function nota(f0, f1, dur, vol, atraso = 0) {
    const t = ctx.currentTime + .012 + atraso;
    for (const [mult, ganho] of [[1, vol], [2, vol * .20]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = mult === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f0 * mult, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1 * mult), t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(ganho, t + .008);
      g.gain.exponentialRampToValueAtTime(ganho * .1108, t + dur);
      g.gain.exponentialRampToValueAtTime(.0001, t + dur + .03);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .035);
    }
  }
  return function som(tipo) {
    try {
      const agora = performance.now();
      const freio = tipo === 'mover' ? 40 : tipo === 'limite' ? 200 : 0;
      if (freio && agora - ultimo < freio) return;
      ultimo = agora;
      if (!garantir() || ctx.state !== 'running') return;
      if (tipo === 'confirmar') { nota(363, 363, .07, .27); nota(484, 545, .10, .29, .06); }
      else if (tipo === 'aba') { nota(242, 323, .10, .25); nota(484, 484, .13, .27, .09); }
      else { const c = SONS[tipo] || SONS.mover; nota(c[0], c[1], c[2], c[3]); }
    } catch (e) { /* mudo, mas navega */ }
  };
}

function montarTeclado(raizEl, tec, opts = {}) {
  raizEl.innerHTML =
    '<div class="painel"><div id="tecTopo"><h2 id="tecTitulo"></h2>'
    + '<button id="tecDitado" type="button"></button></div>'
    + '<p id="tecSub"></p><div id="campo"></div>'
    + '<div id="tecSugestoes" class="tecSugestoes"></div>'
    + '<div id="tecEstado"></div><div class="teclas" id="teclas"></div>'
    + '<div id="tecDicas"></div><div id="tecPopup"></div></div>';
  const $ = id => raizEl.querySelector('#' + id);
  $('tecTitulo').textContent = opts.titulo || 'Teclado';
  $('tecSub').textContent = opts.sub || '';
  let assinatura = '';

  function campoHtml() {
    const est = tec.estado;
    const mostra = Array.from(tec.campoTexto());
    if (!mostra.length)
      return '<span class="tecCursor"></span><span class="tecPlaceholder">Digite…</span>';
    if (est.selecionado)
      return '<span class="tecSelecionado">' + esc(mostra.join('')) + '</span>'
        + '<span class="tecCursor"></span>';
    const antes = mostra.slice(0, est.cursor).join('');
    const depois = mostra.slice(est.cursor).join('');
    return esc(antes) + '<span class="tecCursor"></span>' + esc(depois);
  }
  function desenha() {
    const est = tec.estado;
    raizEl.classList.toggle('aberto', !est.fechado);
    $('campo').innerHTML = campoHtml();
    $('campo').classList.toggle('longo', Array.from(est.valor).length > 42);
    $('tecEstado').textContent = tec.estadoTexto();
    const ditado = $('tecDitado');
    ditado.innerHTML = '🎙 Ditado <span class="tecBadge">'
      + esc(tec.rotulos.view) + '</span>';
    ditado.onclick = () => { tec.apertar('VIEW', 'mouse'); desenha(); };
    const grade = tec.grade(), barra = tec.barraItens();
    const nova = [est.camada, est.modo, est.maiuscula, est.emojiCat,
      est.emojiInicio, barra.join('|'),
      est.popup ? est.popup.opcoes.join('') : '', grade.length].join('~');
    const teclasEl = $('teclas');
    teclasEl.className = 'teclas' + (est.modo === 'pin' ? ' pin' : '');
    if (assinatura === nova && teclasEl.children.length === grade.length) {
      [...teclasEl.children].forEach((el, i) =>
        el.classList.toggle('sel', est.sugSel < 0 && i === est.sel));
      [...$('tecSugestoes').children].forEach((el, i) =>
        el.classList.toggle('sel', i === est.sugSel));
      if (est.popup) [...$('tecPopup').children].forEach((el, i) =>
        el.classList.toggle('sel', i === est.popup.sel));
      return;
    }
    assinatura = nova;
    $('tecDicas').textContent = tec.dicasTexto();
    const sugEl = $('tecSugestoes');
    sugEl.style.display = tec.barraVisivel() ? 'flex' : 'none';
    sugEl.innerHTML = barra.map((s, i) =>
      `<div class="tecChip ${i === est.sugSel ? 'sel' : ''}">${esc(s)}</div>`).join('');
    [...sugEl.children].forEach((el, i) => {
      el.onclick = () => { est.sugSel = i; tec.apertar('A', 'mouse'); desenha(); };
    });
    teclasEl.innerHTML = grade.map((k, i) =>
      `<div class="tecla ${k.classe} ${k.larg > 1 ? 'larga' : ''} `
      + `${est.sugSel < 0 && i === est.sel ? 'sel' : ''}" `
      + `style="grid-column:${k.col + 1}/span ${k.larg};grid-row:${k.linha + 1}/span ${k.alt}">`
      + `${k.badge ? `<span class="tecBadge">${esc(k.badge)}</span>` : ''}`
      + `${esc(tec.rotuloTecla(k))}</div>`).join('');
    [...teclasEl.children].forEach((el, i) => {
      el.onmousedown = () => {
        est.sugSel = -1; est.sel = i; est.linhaAtual = grade[i].linha;
        tec.apertar('A', 'mouse'); desenha();
      };
      el.onmouseup = el.onmouseleave = () => tec.soltar('A', 'mouse');
    });
    const popEl = $('tecPopup');
    if (est.popup) {
      popEl.style.display = 'flex';
      popEl.style.left = `calc(4vw + ${est.popup.col} * (92vw / 11))`;
      popEl.innerHTML = est.popup.opcoes.map((o, i) =>
        `<div class="tecChip ${i === est.popup.sel ? 'sel' : ''}">${esc(o)}</div>`).join('');
      [...popEl.children].forEach((el, i) => {
        el.onclick = () => { est.popup.sel = i; tec.apertar('A', 'mouse'); desenha(); };
      });
    } else { popEl.style.display = 'none'; popEl.innerHTML = ''; }
  }
  desenha();
  return { desenha };
}

// Polling do Gamepad API (dentro da home; sobre app quem manda é o
// ajudante). Mapeamento padrão: A0 B1 X2 Y3 LB4 RB5 LT6 RT7 View8
// Menu9 L3 10 cruzinha 12-15. Analógico esquerdo também anda (28%).
function ligarGamepad(tec, desenha, opts = {}) {
  const MAPA = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB',
    6: 'LT', 7: 'RT', 8: 'VIEW', 9: 'MENU', 10: 'L3',
    12: 'cima', 13: 'baixo', 14: 'esquerda', 15: 'direita' };
  let prev = [], prevDir = null, vivo = true;
  const intervalo = opts.intervaloMs || 30;   // padrão provado do launcher
  const timer = setInterval(() => {
    if (!vivo || tec.estado.fechado) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find(p => p && p.connected);
    if (!pad) return;
    let mexeu = false;
    pad.buttons.forEach((b, i) => {
      const nome = MAPA[i]; if (!nome) return;
      const apertado = b.pressed || b.value > .5;
      if (apertado && !prev[i]) { tec.apertar(nome, 'pad'); mexeu = true; }
      if (!apertado && prev[i]) { tec.soltar(nome, 'pad'); mexeu = true; }
      prev[i] = apertado;
    });
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    let dir = null;
    if (Math.max(Math.abs(ax), Math.abs(ay)) >= .28)
      dir = Math.abs(ax) >= Math.abs(ay)
        ? (ax > 0 ? 'direita' : 'esquerda') : (ay > 0 ? 'baixo' : 'cima');
    const cruzinha = prev[12] || prev[13] || prev[14] || prev[15];
    if (!cruzinha && dir !== prevDir) {
      if (prevDir) tec.soltar(prevDir, 'analogico');
      if (dir) tec.apertar(dir, 'analogico');
      prevDir = dir; mexeu = true;
    }
    if (mexeu || tec.estado.popup) desenha();
  }, intervalo);
  return () => { vivo = false; clearInterval(timer); };
}

// Teclado físico (teste/manutenção): digita no cursor, setas andam,
// Enter confirma, Esc cancela/fecha acentos, Tab cicla camada.
function ligarTeclasFisicas(tec, desenha) {
  const ouvinte = e => {
    if (tec.estado.fechado || e.ctrlKey || e.metaKey || e.altKey) return;
    const setas = { ArrowUp: 'cima', ArrowDown: 'baixo',
      ArrowLeft: 'esquerda', ArrowRight: 'direita' };
    if (setas[e.key]) { e.preventDefault(); if (!e.repeat) tec.apertar(setas[e.key], 'tecla'); }
    else if (e.key === 'Enter') { e.preventDefault(); tec.apertar('MENU', 'tecla'); }
    else if (e.key === 'Escape') { e.preventDefault(); tec.apertar('B', 'tecla'); }
    else if (e.key === 'Backspace') { e.preventDefault(); tec.apagar(); }
    else if (e.key === 'Delete') { e.preventDefault(); tec.apagarFrente(); }
    else if (e.key === 'Tab') { e.preventDefault(); tec.ciclarCamada(); }
    else if (e.key.length === 1) { e.preventDefault(); tec.inserir(e.key, true); }
    else return;
    desenha();
  };
  const solta = e => {
    const setas = { ArrowUp: 'cima', ArrowDown: 'baixo',
      ArrowLeft: 'esquerda', ArrowRight: 'direita' };
    if (setas[e.key]) tec.soltar(setas[e.key], 'tecla');
  };
  addEventListener('keydown', ouvinte);
  addEventListener('keyup', solta);
  return () => { removeEventListener('keydown', ouvinte); removeEventListener('keyup', solta); };
}

raiz.StarkTecladoUI = { montarTeclado, ligarGamepad, ligarTeclasFisicas, criarSom, SONS };
})(typeof self !== 'undefined' ? self : this);
