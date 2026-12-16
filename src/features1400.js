// ===================== StarkOS 1.40 — novidades (features1400) =====================
// Script clássico carregado DEPOIS de app.js e store.js: compartilha o escopo
// global lexical com eles (cfg, save, $, esc, toast, modal, lib, view, ...).
// Tudo fica dentro de uma IIFE pra não colidir nomes; os monkey-patches trocam
// as funções globais (declarações de função são reatribuíveis) e quem chama
// pelo nome (sndOk -> beep, optionsFor -> menuGrid, storeRefreshButtons ->
// gameButtons etc.) passa a usar a versão nova sem tocar nos outros arquivos.
// IPC novo: S.feat(nome, ...args) -> 'feat:<nome>' no main (preload expõe).
// Se o handler não existir ou der erro, feat() devolve null e a tela mostra o
// estado honesto ("sem dados"), sem quebrar nada.
(function () {
  'use strict';

  // ---------- utilidades ----------
  const feat = async (name, ...args) => {
    try { if (typeof S !== 'undefined' && S && typeof S.feat === 'function') return await S.feat(name, ...args); } catch (e) {}
    return null;
  };
  const asList = (r, keys) => {
    if (Array.isArray(r)) return r;
    if (r && typeof r === 'object') for (const k of (keys || ['list', 'items', 'results', 'data'])) if (Array.isArray(r[k])) return r[k];
    return null;
  };
  const urlOf = r => !r ? '' : typeof r === 'string' ? r : (r.url || r.link || r.path || r.file || r.href || '');
  const okOf = r => r === true || r === 'ok' || !!(r && (r.ok || r.sucesso));
  const fmtBytes = n => {
    n = +n || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(1).replace('.', ',') + ' GB';
    if (n >= 1048576) return Math.round(n / 1048576) + ' MB';
    if (n > 0) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return '';
  };
  const fmtPreco = c => c == null ? '' : c === 0 ? 'Grátis' : 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const parsePreco = v => {
    if (v == null) return null;
    if (typeof v === 'number') return Math.round(v); // já vem em centavos
    const s = String(v).trim();
    if (/gr[áa]tis/i.test(s)) return 0;
    const m = s.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const n = parseFloat(m);
    return isFinite(n) ? Math.round(n * 100) : null;
  };
  const djb2 = s => { let h = 5381; s = String(s || ''); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return 'h' + h.toString(16); };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const navBtn = (cls, label, fn) => { const b = el('button', cls + ' nav', esc(label)); b.onclick = fn; return b; };
  let cfgLoaded = false; // só salva depois que o cfg salvo foi lido (senão apaga o cfg do perfil)
  let newsOpen = false; // tela cheia de notícias aberta (rolagem só vertical)

  // ---------- padrões no cfg (persistidos com save()) ----------
  function defaults() {
    if (!cfg || typeof cfg !== 'object') return;
    if (!cfg.tema) cfg.tema = 'azul';
    if (!cfg.somTema) cfg.somTema = 'classico';
    if (!cfg.a11y || typeof cfg.a11y !== 'object') cfg.a11y = { fonte: 0, contraste: false, reduzir: false };
    if (!Array.isArray(cfg.colecoes) || !cfg.colecoes.length) cfg.colecoes = [
      { id: 'favoritos', nome: 'Favoritos', ids: [] },
      { id: 'zerados', nome: 'Zerados', ids: [] },
      { id: 'para-jogar', nome: 'Para jogar', ids: [] },
      { id: 'cooperativo', nome: 'Cooperativo', ids: [] }
    ];
    cfg.colecoes.forEach(c => { if (!Array.isArray(c.ids)) c.ids = []; });
    if (!cfg.capas || typeof cfg.capas !== 'object') cfg.capas = {};
    if (!cfg.tamanhos || typeof cfg.tamanhos !== 'object') cfg.tamanhos = {};
    if (!Array.isArray(cfg.romPastas)) cfg.romPastas = [];
    if (!Array.isArray(cfg.wishlist)) cfg.wishlist = [];
    if (!cfg.shotMeta || typeof cfg.shotMeta !== 'object') cfg.shotMeta = {};
    if (!cfg.replay || typeof cfg.replay !== 'object') cfg.replay = { on: false };
    if (!cfg.cards || typeof cfg.cards !== 'object') cfg.cards = { clima: false, noticias: false, cidade: '' };
    if (!cfg.descanso || typeof cfg.descanso !== 'object') cfg.descanso = { min: 0, suspender: false };
    if (!cfg.dlAgenda || typeof cfg.dlAgenda !== 'object') cfg.dlAgenda = { on: false, inicio: 2, fim: 6, pausados: [] };
    if (!Array.isArray(cfg.dlAgenda.pausados)) cfg.dlAgenda.pausados = [];
    if (cfg.steamAutoUpdate == null) cfg.steamAutoUpdate = false;
    if (!cfg.visitante || typeof cfg.visitante !== 'object') cfg.visitante = { perfilId: '', perfilNome: '', pinHash: '' };
    if (!cfg.limites || typeof cfg.limites !== 'object') cfg.limites = {};
    if (cfg.limiteFechar == null) cfg.limiteFechar = false;
    if (cfg.avisos == null) cfg.avisos = true;
    if (cfg.silenciarJogoFundo == null) cfg.silenciarJogoFundo = true;
    if (cfg.backupSaves == null) cfg.backupSaves = true;
    if (!cfg.jogoPrefs || typeof cfg.jogoPrefs !== 'object') cfg.jogoPrefs = {};
  }
  const salvar = () => { if (cfgLoaded) { try { save(); } catch (e) {} } };

  // ---------- 1) temas + 4) acessibilidade ----------
  function applyTemaA11y() {
    try {
      defaults();
      document.body.dataset.tema = ['azul', 'roxo', 'oled', 'claro'].includes(cfg.tema) ? cfg.tema : 'azul';
      const a = cfg.a11y || {};
      document.body.classList.toggle('a11y-fonte1', a.fonte === 1);
      document.body.classList.toggle('a11y-fonte2', a.fonte === 2);
      document.body.classList.toggle('a11y-contraste', !!a.contraste);
      document.body.classList.toggle('a11y-reduzir', !!a.reduzir);
    } catch (e) {}
  }

  // ---------- DOM defensivo (o pai já adiciona no index; se faltar, cria) ----------
  function ensureDom() {
    const headerRight = document.querySelector('header .right');
    if (!$('padBat') && headerRight) { const s = el('span', 'f14top'); s.id = 'padBat'; s.hidden = true; headerRight.insertBefore(s, $('clock')); }
    if (!$('wifiSig') && headerRight) { const s = el('span', 'f14top'); s.id = 'wifiSig'; s.hidden = true; headerRight.insertBefore(s, $('padBat') || $('clock')); }
    if (!$('extraCards')) {
      const d = el('div'); d.id = 'extraCards'; d.setAttribute('aria-label', 'Música, clima e notícias');
      const act = $('activity'); if (act && act.parentNode) act.parentNode.insertBefore(d, act.nextSibling);
    }
    if (!$('rest')) {
      const r = el('div', '', '<div class="restclock" id="restClock"></div><p>Modo descanso · aperte qualquer botão pra acordar</p>');
      r.id = 'rest'; r.hidden = true; document.body.appendChild(r);
    }
    if (!$('viewExtra')) {
      const sec = el('section', '', '<div id="extraBody"></div>'); sec.id = 'viewExtra'; sec.hidden = true;
      const main = $('main'); if (main) main.insertBefore(sec, $('hints'));
    }
    if (!$('newsView')) {
      const nv = el('div', '',
        '<div class="f14newshead"><div class="f14newstitle"><h2>Notícias</h2>' +
        '<p id="newsSub"></p></div>' +
        '<button class="pill small nav" id="newsBack">Voltar</button></div>' +
        '<div id="newsScroll"><div id="newsList"></div></div>' +
        '<div class="f14newshint">Analógico direito ou ↑ ↓ pra rolar · B pra voltar</div>');
      nv.id = 'newsView'; nv.hidden = true;
      nv.setAttribute('role', 'dialog'); nv.setAttribute('aria-label', 'Notícias');
      document.body.appendChild(nv);
      $('newsBack').onclick = () => { sndBack(); fecharNoticias(); };
      // roda do mouse: só vertical, nunca de lado (nem com Shift)
      $('newsScroll').addEventListener('wheel', e => {
        e.preventDefault();
        const passo = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * e.currentTarget.clientHeight : e.deltaY;
        e.currentTarget.scrollTop += passo;
      }, { passive: false });
    }
  }

  // ---------- 2) topo: bateria do controle + sinal do Wi-Fi ----------
  async function updTopo() {
    try {
      const bat = $('padBat'), wifi = $('wifiSig');
      if (bat) {
        let txt = '';
        try {
          const r = String(await S.padInfo() || '').split('|'); // BAT|xbox|nivel|tipo · BAT|ps|pct
          if (r[0] === 'BAT' && r[1] === 'xbox') {
            const nivel = +r[2], tipo = +r[3];
            if (tipo !== 1 && tipo !== 0 && nivel >= 0 && nivel <= 3) txt = 'Controle ' + [0, 33, 67, 100][nivel] + '%';
          } else if (r[0] === 'BAT' && r[1] === 'ps') {
            const pct = +r[2];
            if (pct >= 0) txt = 'Controle ' + Math.min(100, pct) + '%';
          }
        } catch (e) {}
        bat.textContent = txt; bat.hidden = !txt;
      }
      if (wifi) {
        let txt = '';
        const st = await feat('status');
        const sig = st && typeof st === 'object'
          ? (st.wifi && typeof st.wifi === 'object' ? st.wifi.signal : st.wifiSignal != null ? st.wifiSignal : st.signal)
          : null;
        if (sig != null && isFinite(+sig)) txt = 'Wi-Fi ' + Math.max(0, Math.min(100, Math.round(+sig))) + '%';
        wifi.textContent = txt; wifi.hidden = !txt;
      }
    } catch (e) {}
  }

  // ---------- 3) sons temáticos (monkey-patch no beep) ----------
  try {
    const origBeep = beep;
    beep = function (freqs, dur, vol, type) {
      const tema = (cfg && cfg.somTema) || 'classico';
      if (tema === 'classico' || !Array.isArray(freqs)) return origBeep(freqs, dur, vol, type);
      const t = {
        console: { f: 0.78, d: 1.35, v: 0.8, type: 'sine' },     // grave e redondo, tipo console
        suave: { f: 0.6, d: 1.6, v: 0.5, type: 'sine' },          // baixinho e macio
        retro: { f: 1.5, d: 0.75, v: 0.45, type: 'square' }       // onda quadrada, fliperama
      }[tema];
      if (!t) return origBeep(freqs, dur, vol, type);
      return origBeep(freqs.map(f => Math.max(60, f * t.f)), (dur || 0.1) * t.d, (vol || 0.15) * t.v, t.type);
    };
  } catch (e) {}

  // animação de entrada ao sair do boot/boas-vindas
  (function entradaHome() {
    let viuWelcome = false, feito = false;
    const t = setInterval(() => {
      const boot = $('boot'), wel = $('welcome');
      if (wel && !wel.hidden) viuWelcome = true;
      const bootSaiu = !boot || boot.classList.contains('out');
      const welSaiu = !wel || wel.hidden || wel.classList.contains('out');
      if (!feito && bootSaiu && welSaiu && (viuWelcome || bootSaiu)) {
        feito = true; clearInterval(t);
        document.body.classList.add('enter-home');
        setTimeout(() => document.body.classList.remove('enter-home'), 1200);
      }
    }, 200);
    setTimeout(() => clearInterval(t), 60000);
  })();

  // ---------- 6) capa manual (picHtml/artOf) ----------
  const capaDe = it => (it && cfg && cfg.capas && cfg.capas[it.id]) || '';
  try {
    const origPic = picHtml;
    picHtml = function (it) {
      const capa = capaDe(it);
      if (capa) return `<span class="letter oculta">${esc((it.name || '?')[0])}</span><img class="art" src="${esc(capa)}" alt="" decoding="async" onerror="var l=this.previousElementSibling;if(l)l.classList.remove('oculta');this.remove()">`;
      return origPic(it);
    };
  } catch (e) {}
  try {
    const origArt = artOf;
    artOf = function (it) { return capaDe(it) || origArt(it); };
  } catch (e) {}
  function refreshCapa() {
    try { tilesSig = ''; } catch (e) {}
    try { renderTiles(); } catch (e) {}
    if (view === 'biblioteca' || view === 'apps') { try { renderGrid(); } catch (e) {} }
    if (view === 'jogo' && typeof gamePageIt !== 'undefined' && gamePageIt) { try { renderGamePage(gamePageIt, true); } catch (e) {} }
  }
  async function trocarCapa(it) {
    const r = await feat('pickCover', it);
    const url = urlOf(r);
    if (!url) return toast('Nenhuma capa escolhida');
    defaults(); cfg.capas[it.id] = url; salvar(); refreshCapa();
    toast('Capa de ' + it.name + ' trocada');
  }
  async function arteOficial(it) {
    toast('Procurando a arte oficial de ' + it.name + '...');
    let url = '';
    try { url = await S.artByName(it.name); } catch (e) {}
    if (!url) return toast('Não achei arte oficial pra ' + it.name);
    modal('Arte oficial', 'Usar esta arte como capa de ' + it.name + '?', [
      { label: 'Usar esta capa', fn: () => { defaults(); cfg.capas[it.id] = url; salvar(); refreshCapa(); toast('Capa trocada'); } },
      { label: 'Cancelar' }
    ], url);
  }

  // ---------- 5) coleções ----------
  let colSel = 'todas'; // filtro da Biblioteca
  const colecaoDe = id => (cfg.colecoes || []).find(c => c.id === id);
  function menuColecoes(it) {
    defaults();
    modal('Coleções de ' + it.name, '', [
      ...cfg.colecoes.map(c => ({
        label: (c.ids.includes(it.id) ? '✓ ' : '') + c.nome,
        fn: () => {
          const i = c.ids.indexOf(it.id);
          if (i >= 0) { c.ids.splice(i, 1); toast(it.name + ' saiu de ' + c.nome); }
          else { c.ids.push(it.id); toast(it.name + ' entrou em ' + c.nome); }
          salvar();
          if (view === 'biblioteca') renderGrid();
          setTimeout(() => menuColecoes(it), 0);
        }
      })),
      { label: '+ Nova coleção', fn: async () => { const c = await criarColecao(); if (c) { c.ids.push(it.id); salvar(); toast(it.name + ' entrou em ' + c.nome); } } },
      { label: 'Voltar' }
    ]);
  }
  async function criarColecao() {
    const nome = await askText('Nome da coleção');
    if (!nome) return null;
    defaults();
    const c = { id: 'col' + Date.now().toString(36), nome: nome.slice(0, 30), ids: [] };
    cfg.colecoes.push(c); salvar();
    return c;
  }
  // botões extras que entram no menu do jogo (menuGrid/menuTile) e no da captura
  // Perfil por jogo (1.40.3): só preferência segura, sem remapear botão no jogo.
  function menuPerfilJogo(it) {
    defaults();
    const pref = cfg.jogoPrefs[it.id] = cfg.jogoPrefs[it.id] || {};
    const txt = v => v == null ? 'padrão' : v ? 'sim' : 'não';
    const ciclaPref = chave => {
      pref[chave] = pref[chave] == null ? true : pref[chave] ? false : null;
      if (pref[chave] == null) delete pref[chave];
      salvar();
      setTimeout(() => menuPerfilJogo(it), 0);
    };
    modal('Perfil de ' + it.name, 'Vale só pra este jogo, neste perfil. Não muda botão dentro do jogo.', [
      { label: 'Cursor ligado ao abrir: ' + txt(pref.cursor), fn: () => ciclaPref('cursor') },
      { label: 'Silenciar em segundo plano: ' + txt(pref.silenciar), fn: () => ciclaPref('silenciar') },
      { label: 'Voltar' }
    ]);
  }
  function botoesJogo(it) {
    defaults();
    return [
      ...(it.kind === 'game' ? [{ label: 'Perfil deste jogo...', fn: () => setTimeout(() => menuPerfilJogo(it), 0) }] : []),
      { label: 'Coleções...', fn: () => setTimeout(() => menuColecoes(it), 0) },
      { label: 'Trocar capa...', fn: () => trocarCapa(it) },
      { label: 'Buscar arte oficial', fn: () => arteOficial(it) },
      ...(capaDe(it) ? [{ label: 'Tirar a capa manual', fn: () => { delete cfg.capas[it.id]; salvar(); refreshCapa(); toast('Capa manual tirada'); } }] : [])
    ];
  }

  // ---------- interceptação do modal ----------
  // menuGrid/menuTile/menuShot montam o modal por dentro; o wrapper deles deixa
  // os botões extras em pendingMenu e o modal() os encaixa antes do "Cancelar".
  // Também serve pra: PIN do perfil visitante (modal "Perfis") e prévia do
  // papel de parede (modal "Papel de parede", item 22).
  let pendingMenu = null;
  try {
    const origModal = modal;
    modal = function (title, text, buttons, media) {
      let btns = Array.isArray(buttons) ? buttons.slice() : buttons;
      try {
        if (pendingMenu && title === pendingMenu.title && Array.isArray(btns)) {
          const extras = pendingMenu.buttons; pendingMenu = null;
          const i = btns.findIndex(b => /^(cancelar|voltar)$/i.test(b.label || ''));
          btns = i >= 0 ? [...btns.slice(0, i), ...extras, ...btns.slice(i)] : [...btns, ...extras];
        } else if (pendingMenu && title !== pendingMenu.title) {
          // outro modal abriu antes (ex.: confirmar): não vaza os extras pra ele
          if (!/^(desinstalar|fechar|excluir)/i.test(title || '')) pendingMenu = null;
        }
        if (title === 'Perfis' && Array.isArray(btns)) btns = btns.map(b => wrapVisitanteBtn(b));
        if (title === 'Papel de parede' && Array.isArray(btns)) btns = btns.map(b => wrapWallpaperBtn(b));
      } catch (e) {}
      return origModal(title, text, btns, media);
    };
  } catch (e) {}

  // 21) PIN ao trocar pro perfil visitante (trava leve, hash djb2 no cfg)
  const ehVisitante = p => !!(p && cfg && cfg.visitante && cfg.visitante.pinHash &&
    ((cfg.visitante.perfilId && p.id === cfg.visitante.perfilId) ||
     (cfg.visitante.perfilNome && p.name === cfg.visitante.perfilNome)));
  async function pedePinVisitante() {
    const pin = await askSecret('PIN do perfil visitante');
    if (pin == null) return false;
    if (djb2(pin) === cfg.visitante.pinHash) return true;
    toast('PIN errado');
    return false;
  }
  function wrapVisitanteBtn(b) {
    if (!b || !b.fn || !profs || !Array.isArray(profs.list)) return b;
    const nome = String(b.label || '').replace(/^●\s*/, '');
    const p = profs.list.find(x => x.name === nome);
    if (!p || p.id === profs.active || !ehVisitante(p)) return b;
    const fn = b.fn;
    return { ...b, fn: async () => { if (await pedePinVisitante()) fn(); } };
  }
  try {
    const origPick = pickProfile;
    pickProfile = function () {
      try {
        const p = profs && profs.list && profs.list[typeof wSel !== 'undefined' ? wSel : 0];
        if (p && p.id !== profs.active && ehVisitante(p)) {
          pedePinVisitante().then(ok => { if (ok) origPick(); });
          return;
        }
      } catch (e) {}
      return origPick();
    };
  } catch (e) {}

  // 22) prévia do papel de parede antes de aplicar (cfg é por perfil: vale só neste)
  function wrapWallpaperBtn(b) {
    if (!b || !b.fn) return b;
    const label = String(b.label || '');
    const animNome = (label.match(/^Animado:\s*(.+)$/) || [])[1];
    if (animNome && typeof ANIMS !== 'undefined') {
      const k = Object.keys(ANIMS).find(x => ANIMS[x] === animNome);
      if (!k) return b;
      return { ...b, fn: () => {
        const antes = cfg.wallpaper;
        cfg.wallpaper = { anim: k }; applyWallpaper(); // prévia ao vivo atrás do modal
        setTimeout(() => modal('Papel de parede animado', 'Prévia de "' + animNome + '" atrás desta janelinha.\nVale só pra este perfil (' + curProf().name + ').', [
          { label: 'Manter este papel', fn: () => { salvar(); toast('Papel de parede: ' + animNome); renderSetPanel(true); } },
          { label: 'Voltar ao anterior', fn: () => { cfg.wallpaper = antes; applyWallpaper(); } }
        ]), 0);
      } };
    }
    if (/foto ou vídeo/i.test(label)) {
      return { ...b, fn: async () => {
        const antes = cfg.wallpaper;
        const r = await S.pickWallpaper().catch(() => null);
        if (!r) return;
        const url = urlOf(r) || (r && r.url) || '';
        setTimeout(() => modal('Prévia do papel de parede', 'Vale só pra este perfil (' + curProf().name + ').', [
          { label: 'Usar este papel', fn: () => { cfg.wallpaper = r; salvar(); applyWallpaper(); toast('Papel de parede trocado'); renderSetPanel(true); } },
          { label: 'Cancelar', fn: async () => { cfg.wallpaper = antes; if (!antes) { try { await S.clearWallpaper(); } catch (e) {} } applyWallpaper(); } }
        ], url || undefined), 0);
      } };
    }
    return b;
  }

  try {
    const origMenuGrid = menuGrid;
    menuGrid = function (it) {
      if (batchOn) { toast('Modo seleção: aperte A pra marcar ou desmarcar'); return; }
      pendingMenu = { title: it.name, buttons: botoesJogo(it) };
      return origMenuGrid(it);
    };
  } catch (e) {}
  try {
    const origMenuTile = menuTile;
    menuTile = function (i) {
      try {
        const pinned = (cfg.pinned || [])[i - 1];
        if (pinned) pendingMenu = { title: pinned.name, buttons: botoesJogo(pinned) };
      } catch (e) {}
      const r = origMenuTile(i);
      if (!r) pendingMenu = null;
      return r;
    };
  } catch (e) {}
  try {
    const origMenuShot = menuShot;
    menuShot = function (i) {
      const u = (typeof shots !== 'undefined' && shots[i]) || '';
      pendingMenu = {
        title: /\.(webm|mp4)$/i.test(u) ? 'Vídeo' : 'Captura',
        buttons: [
          { label: 'Enviar pro celular', fn: () => shareShot(u) },
          { label: 'Dizer de qual jogo é', fn: () => setTimeout(() => associarShot(u), 0) }
        ]
      };
      return origMenuShot(i);
    };
  } catch (e) {}

  // ---------- 5) filtro de coleções + 8) seleção em lote + 9) entrada emuladores ----------
  let batchOn = false, batchSel = new Set(), batchQueueAtiva = false;
  const FIXOS = () => { try { return typeof FIXED !== 'undefined' ? FIXED : []; } catch (e) { return []; } };
  try {
    const origGridItems = gridItems;
    gridItems = function () {
      const items = origGridItems();
      if (!items || view !== 'biblioteca' || colSel === 'todas') return items;
      const c = colecaoDe(colSel);
      if (!c) { colSel = 'todas'; return items; }
      return items.filter(x => c.ids.includes(x.id));
    };
  } catch (e) {}

  function chipsBar() {
    let bar = $('f14Chips');
    if (!bar) {
      bar = el('div', 'f14chips'); bar.id = 'f14Chips';
      const grid = $('grid');
      if (grid && grid.parentNode) grid.parentNode.insertBefore(bar, grid);
      else if ($('viewGrid')) $('viewGrid').appendChild(bar);
      else document.body.appendChild(bar);
    }
    return bar;
  }
  function renderChips() {
    const bar = chipsBar();
    if (!bar) return;
    if (view !== 'biblioteca') { bar.hidden = true; return; }
    defaults();
    bar.hidden = false;
    bar.innerHTML = '';
    const chip = (label, on, fn) => {
      const b = navBtn('f14chip' + (on ? ' on' : ''), label, fn);
      bar.appendChild(b); return b;
    };
    chip('Todos', colSel === 'todas' && !batchOn, () => { colSel = 'todas'; batchOn = false; batchSel.clear(); renderGrid(); refocusChip(0); });
    cfg.colecoes.forEach((c, i) => chip(c.nome + (c.ids.length ? ' · ' + c.ids.length : ''), colSel === c.id, () => {
      colSel = colSel === c.id ? 'todas' : c.id; renderGrid(); refocusChip(i + 1);
    }));
    chip('+ Coleção', false, async () => { const c = await criarColecao(); if (c) { colSel = c.id; renderGrid(); } });
    chip(batchOn ? 'Sair da seleção' : 'Selecionar p/ desinstalar', batchOn, () => {
      batchOn = !batchOn; batchSel.clear();
      toast(batchOn ? 'Marque os jogos com A e depois aperte "Desinstalar selecionados"' : 'Seleção cancelada');
      renderGrid();
    });
    if (batchOn) {
      chip('Desinstalar selecionados (' + batchSel.size + ')', false, () => batchDesinstalar());
    }
    chip('Emuladores e ROMs', false, () => { sndOk(); openExtra('emuladores'); });
  }
  function refocusChip(i) {
    const bar = $('f14Chips');
    const b = bar && bar.querySelectorAll('.f14chip')[i];
    if (b) setFocus(b, true);
  }

  // 8) desinstalar em lote: fila chamando o desinstalar() existente, um a um.
  // Nunca apaga pasta: durante a fila, os botões "Apagar a pasta"/"Apagar tudo"
  // que o fluxo normal pode oferecer são removidos do modal.
  const stripFolderBtns = () => {
    if (!batchQueueAtiva) return;
    document.querySelectorAll('#mBtns .mbtn').forEach(b => {
      if (/apagar a pasta|apagar tudo/i.test(b.textContent)) b.remove();
    });
    const t = $('mText');
    if (t && /apagar a pasta/i.test(t.textContent) && !/em lote/i.test(t.textContent)) {
      t.textContent += '\n\n(Desinstalação em lote: a pasta não é apagada por aqui. Aperte Cancelar pra pular este jogo.)';
    }
  };
  try { new MutationObserver(stripFolderBtns).observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  function esperaModalFechar(timeoutMs) {
    return new Promise(res => {
      const t0 = Date.now();
      let viuAberto = false, fechadoDesde = 0;
      const t = setInterval(() => {
        const aberto = typeof modalOpen !== 'undefined' && modalOpen;
        if (aberto) { viuAberto = true; fechadoDesde = 0; }
        else if (viuAberto) {
          if (!fechadoDesde) fechadoDesde = Date.now();
          // espera 2,5 s fechado: o fluxo pode abrir um segundo modal (Steam/pasta)
          if (Date.now() - fechadoDesde > 2500) { clearInterval(t); return res(); }
        }
        if (Date.now() - t0 > timeoutMs) { clearInterval(t); res(); }
      }, 200);
    });
  }
  async function batchDesinstalar() {
    const items = (gridItems() || []).filter(x => batchSel.has(x.id));
    const fixos = items.filter(x => FIXOS().includes(x.id));
    const fila = items.filter(x => !FIXOS().includes(x.id));
    if (!fila.length) return toast(fixos.length ? 'Esses são fixos do StarkOS e não desinstalam' : 'Marque pelo menos um jogo primeiro');
    confirmar('Desinstalar ' + fila.length + (fila.length === 1 ? ' jogo' : ' jogos') + '?', async () => {
      batchQueueAtiva = true;
      toast('Um de cada vez: confirme cada desinstalação na tela. A pasta dos jogos nunca é apagada por aqui.');
      for (let i = 0; i < fila.length; i++) {
        toast('Desinstalando ' + (i + 1) + ' de ' + fila.length + ': ' + fila[i].name);
        try { desinstalar(fila[i]); } catch (e) {}
        await esperaModalFechar(120000);
      }
      batchQueueAtiva = false;
      batchOn = false; batchSel.clear();
      toast('Fila de desinstalação terminada');
      if (view === 'biblioteca' || view === 'apps') renderGrid();
    }, fila.map(x => '• ' + x.name).join('\n') +
      '\n\nVai um de cada vez, com a confirmação normal de cada jogo (inclusive a janela da Steam, se for o caso). Os saves ficam guardados e nenhuma pasta é apagada.');
  }

  try {
    const origRenderGrid = renderGrid;
    renderGrid = function () {
      origRenderGrid();
      try {
        renderChips();
        if (view !== 'biblioteca') return;
        const items = gridItems();
        const g = $('grid');
        if (items && !items.length && colSel !== 'todas') {
          const c = colecaoDe(colSel);
          g.innerHTML = '';
          const box = el('div', 'empty', '<h3>' + esc(c ? c.nome : 'Coleção') + ' está vazia</h3>' +
            '<p>Segure o botão de opções num jogo (ou abra o menu dele) e escolha "Coleções..." pra colocar jogos aqui.</p>');
          box.appendChild(navBtn('pill', 'Ver todos os jogos', () => { colSel = 'todas'; renderGrid(); }));
          g.appendChild(box);
        }
        if (batchOn && items) {
          g.querySelectorAll('.card').forEach(b => {
            const it = items[+b.dataset.g];
            if (!it) return;
            b.classList.add('f14batch');
            b.classList.toggle('sel', batchSel.has(it.id));
            if (!b.querySelector('.f14check')) b.appendChild(el('span', 'f14check', '✓'));
            b.onclick = () => {
              if (batchSel.has(it.id)) batchSel.delete(it.id); else batchSel.add(it.id);
              sndMove(); renderGrid();
              const nb = g.querySelector('.card[data-g="' + b.dataset.g + '"]');
              if (nb) setFocus(nb, true);
            };
          });
        }
      } catch (e) {}
    };
  } catch (e) {}

  // renderTiles/renderActivity: reaplica tema/a11y e agenda os cards extras
  try {
    const origRenderTiles = renderTiles;
    renderTiles = function () { applyTemaA11y(); ensureDom(); origRenderTiles(); scheduleCards(); };
  } catch (e) {}
  try {
    const origRenderActivity = renderActivity;
    renderActivity = function (force) { origRenderActivity(force); scheduleCards(); };
  } catch (e) {}

  // ---------- 7) conquistas Steam + 8) tamanho/verificar na página do jogo ----------
  function injetaPaginaJogo(it) {
    const box = $('gameBody');
    if (!box || view !== 'jogo') return;
    const gp = box.querySelector('.gp');
    if (!gp || gp.querySelector('.f14gp')) return;
    defaults();
    const sec = el('div', 'f14gp');
    const steamId = (String(it.id).match(/^steam:(\d+)/) || [])[1];
    const tam = cfg.tamanhos[it.id];
    sec.innerHTML =
      '<div class="gpbtns f14gpbtns"></div>' +
      (steamId ? '<div class="f14ach"><h3>Conquistas da Steam</h3><p class="muted">Carregando...</p></div>' : '');
    const btns = sec.querySelector('.f14gpbtns');
    btns.appendChild(navBtn('round wide', 'Coleções...', () => menuColecoes(it)));
    btns.appendChild(navBtn('round wide', 'Trocar capa...', () => trocarCapa(it)));
    btns.appendChild(navBtn('round wide', 'Arte oficial', () => arteOficial(it)));
    const tamBtn = navBtn('round wide', tam && tam.bytes ? 'Tamanho: ' + fmtBytes(tam.bytes) : 'Tamanho em disco', async () => {
      tamBtn.textContent = 'Medindo...';
      const r = await feat('gameSize', it);
      const bytes = typeof r === 'number' ? r : r && (r.bytes != null ? r.bytes : r.size != null ? r.size : r.gb != null ? r.gb * 1073741824 : null);
      if (bytes != null && isFinite(+bytes) && +bytes > 0) {
        cfg.tamanhos[it.id] = { bytes: +bytes, at: Date.now() }; salvar();
        tamBtn.textContent = 'Tamanho: ' + fmtBytes(+bytes);
      } else {
        tamBtn.textContent = (r && (r.text || r.txt)) || 'Tamanho em disco';
        toast('Não deu pra medir o tamanho de ' + it.name + ' agora');
      }
    });
    btns.appendChild(tamBtn);
    if (steamId) {
      btns.appendChild(navBtn('round wide', 'Verificar arquivos (Steam)', async () => {
        toast('Pedindo pra Steam verificar ' + it.name + '...');
        const r = await feat('steamVerify', it);
        toast(okOf(r) || (r && r.started) ? 'A Steam vai verificar os arquivos. Acompanhe na janela dela'
          : 'Não deu pra pedir a verificação agora');
      }));
      // conquistas: estado honesto quando não há dados
      feat('steamAchievements', it).then(r => {
        const alvo = sec.querySelector('.f14ach');
        if (!alvo || !alvo.isConnected) return;
        const list = asList(r, ['list', 'achievements', 'items']);
        if (!list || !list.length) {
          alvo.innerHTML = '<h3>Conquistas da Steam</h3><p class="muted">Sem dados de conquistas pra este jogo agora (perfil privado, jogo sem conquistas ou Steam fechada).</p>';
          return;
        }
        const nome = a => a.displayName || a.name || a.title || a.nome || 'Conquista';
        const feita = a => !!(a.unlocked || a.achieved || a.done || a.desbloqueada);
        const n = list.filter(feita).length;
        const recentes = list.filter(feita).slice(0, 6);
        const proximas = list.filter(a => !feita(a)).slice(0, 4);
        if (r && r.unlocked == null) { // só os nomes, sem saber quais abriram
          alvo.innerHTML = '<h3>Conquistas da Steam · ' + list.length + '</h3>' +
            '<p class="muted">Achei a lista de conquistas, mas não deu pra saber quais você já abriu: ' +
            list.slice(0, 6).map(a => esc(nome(a))).join(' · ') + '</p>';
          return;
        }
        alvo.innerHTML = '<h3>Conquistas da Steam · ' + n + ' de ' + list.length + '</h3>' +
          (recentes.length ? '<div class="f14achlist">' + recentes.map(a =>
            '<span class="f14achitem on">' + (a.icon ? '<img src="' + esc(a.icon) + '" alt="">' : '') + esc(nome(a)) + '</span>').join('') + '</div>' : '') +
          (proximas.length ? '<p class="muted">Faltando: ' + proximas.map(a => esc(nome(a))).join(' · ') + '</p>' : '<p class="muted">Todas desbloqueadas!</p>');
      });
    }
    const mais = gp.querySelector('.gpmais');
    if (mais) gp.insertBefore(sec, mais); else gp.appendChild(sec);
  }
  try {
    const origRenderGamePage = renderGamePage;
    renderGamePage = async function (it, keepFocusKind) {
      const r = await origRenderGamePage(it, keepFocusKind);
      try { if (it && typeof gamePageIt !== 'undefined' && gamePageIt && gamePageIt.id === it.id) injetaPaginaJogo(it); } catch (e) {}
      return r;
    };
  } catch (e) {}

  // ---------- 11) galeria filtrável + enviar pro celular ----------
  let shotFiltro = 'todos';
  const knownShots = new Set();
  let shotsInicializado = false;
  function registraShotsNovos(list) {
    if (!Array.isArray(list)) return;
    defaults();
    const nomeJogo = (typeof running !== 'undefined' && running.game && (running.title || running.name)) || '';
    let mudou = false;
    for (const u of list) {
      if (knownShots.has(u)) continue;
      knownShots.add(u);
      // captura nova com jogo aberto: associa ao jogo atual
      if (shotsInicializado && nomeJogo && !cfg.shotMeta[u]) { cfg.shotMeta[u] = nomeJogo; mudou = true; }
    }
    shotsInicializado = true;
    if (mudou) salvar();
  }
  async function shareShot(u) {
    if (!u) return;
    toast('Preparando o envio pro celular...');
    const r = await feat('shareShot', u);
    const url = urlOf(r);
    if (!url) return toast('Não deu pra compartilhar agora (confira se o PC e o celular estão no mesmo Wi-Fi)');
    modal('Enviar pro celular', 'Abra este endereço no navegador do celular (mesmo Wi-Fi do PC):\n\n' + url, [{ label: 'OK' }]);
  }
  function associarShot(u) {
    const jogos = lib ? lib.games : (cfg.pinned || []);
    if (!jogos.length) return toast('Nenhum jogo na lista ainda');
    modal('De qual jogo é esta captura?', '', [
      ...jogos.slice(0, 12).map(g => ({ label: g.name, fn: () => { defaults(); cfg.shotMeta[u] = g.name; salvar(); toast('Captura associada a ' + g.name); if (view === 'capturas') renderShots(); } })),
      { label: 'Tirar a associação', fn: () => { defaults(); delete cfg.shotMeta[u]; salvar(); if (view === 'capturas') renderShots(); } },
      { label: 'Cancelar' }
    ]);
  }
  try {
    const origRenderShots = renderShots;
    renderShots = async function () {
      const r = await origRenderShots();
      try {
        registraShotsNovos(shots);
        defaults();
        const view1 = $('viewShots'), grid = $('shotGrid');
        if (!view1 || !grid) return r;
        let bar = $('f14ShotChips');
        if (!bar) { bar = el('div', 'f14chips'); bar.id = 'f14ShotChips'; view1.insertBefore(bar, grid); }
        const jogos = [...new Set(shots.map(u => cfg.shotMeta[u]).filter(Boolean))].sort();
        bar.innerHTML = '';
        const chip = (label, val) => bar.appendChild(navBtn('f14chip' + (shotFiltro === val ? ' on' : ''), label, () => { shotFiltro = val; renderShots(); }));
        chip('Todas', 'todos');
        jogos.forEach(j => chip(j, j));
        if (shots.some(u => !cfg.shotMeta[u])) chip('Outros', '__outros');
        if (shotFiltro !== 'todos') {
          const idx = shots.map((u, i) => [u, i]).filter(([u]) =>
            shotFiltro === '__outros' ? !cfg.shotMeta[u] : cfg.shotMeta[u] === shotFiltro);
          grid.innerHTML = idx.length ? idx.map(([u, i]) =>
            '<button class="shot nav" data-s="' + i + '">' +
            (/\.(webm|mp4)$/i.test(u) ? '<video src="' + esc(u) + '" muted preload="metadata"></video><span class="play">▶</span>'
              : '<img src="' + esc(u) + '" alt="">') + '</button>').join('')
            : '<p class="muted">Nenhuma captura neste filtro.</p>';
          grid.querySelectorAll('.shot').forEach(b => b.onclick = () => openShot(+b.dataset.s));
        }
      } catch (e) {}
      return r;
    };
  } catch (e) {}

  // ---------- 10) lista de desejos ----------
  const wishDe = id => (cfg.wishlist || []).find(w => w.id === id);
  function toggleWish(g) {
    defaults();
    const id = 'steam:' + g.id;
    const i = cfg.wishlist.findIndex(w => w.id === id);
    if (i >= 0) { cfg.wishlist.splice(i, 1); toast(g.name + ' saiu da lista de desejos'); }
    else {
      cfg.wishlist.push({ id, nome: g.name, precoAlvo: null, ultimoPreco: parsePreco(g.price) });
      toast(g.name + ' entrou na lista de desejos. Eu aviso se o preço cair');
    }
    salvar();
    try { gameButtons(); } catch (e) {}
  }
  async function checkWishlist() {
    defaults();
    if (!cfg.wishlist.length || !navigator.onLine) return;
    const r = await feat('wishlistCheck', cfg.wishlist);
    const list = asList(r, ['list', 'items', 'precos', 'prices']);
    if (!list) return;
    let mudou = false;
    for (const item of list) {
      if (!item) continue;
      const w = wishDe(item.id) || cfg.wishlist.find(x => x.id === 'steam:' + item.id);
      if (!w) continue;
      const preco = parsePreco(item.priceCents != null ? item.priceCents
        : item.preco != null ? item.preco : item.price != null ? item.price : item.valor);
      if (preco == null) continue;
      if (w.ultimoPreco != null && preco < w.ultimoPreco) {
        toast('O preço de ' + w.nome + ' caiu: de ' + fmtPreco(w.ultimoPreco) + ' pra ' + fmtPreco(preco));
      } else if (w.precoAlvo != null && preco <= w.precoAlvo && (w.ultimoPreco == null || w.ultimoPreco > w.precoAlvo)) {
        toast(w.nome + ' chegou no seu preço alvo: ' + fmtPreco(preco));
      }
      if (preco !== w.ultimoPreco) { w.ultimoPreco = preco; mudou = true; }
    }
    if (mudou) salvar();
  }
  try {
    if (typeof gameButtons === 'function') {
      const origGameButtons = gameButtons;
      gameButtons = function () {
        origGameButtons();
        try {
          const g = typeof sGame !== 'undefined' && sGame, box = $('sgBtns');
          if (!g || !box || box.querySelector('[data-key="wish"]')) return;
          defaults();
          const b = navBtn('round wide', wishDe('steam:' + g.id) ? '✓ Na lista de desejos' : 'Lista de desejos', () => { sndOk(); toggleWish(g); });
          b.dataset.key = 'wish';
          box.appendChild(b);
        } catch (e) {}
      };
    }
  } catch (e) {}

  // ---------- view extra (hub, teste de controle, emuladores, desejos, PC, som) ----------
  let extraPage = 'menu';
  function openExtra(page) { extraPage = page || 'menu'; openView('extra'); }
  try {
    const origOpenView = openView;
    openView = function (v) {
      if (v !== 'extra') { const ve = $('viewExtra'); if (ve) ve.hidden = true; return origOpenView(v); }
      ensureDom();
      view = 'extra';
      ['viewJogos', 'viewGame', 'viewWeek', 'viewGrid', 'viewDownloads', 'viewShots', 'viewSearch',
       'viewFriends', 'viewSettings', 'viewStars', 'viewStore'].forEach(id => { const e = $(id); if (e) e.hidden = true; });
      document.body.classList.remove('instore');
      ['tabJogos', 'tabApps', 'tabDl', 'tabFriends'].forEach(id => { const e = $(id); if (e) e.classList.remove('on'); });
      const ve = $('viewExtra');
      ve.hidden = false;
      ve.classList.remove('enter'); void ve.offsetWidth; ve.classList.add('enter');
      renderExtra();
      try { renderHints(); } catch (e) {}
    };
  } catch (e) {}
  // navegação: cards extras entram no caminho do controle sem quebrar o resto
  try {
    const origMove = move;
    move = function (dir) {
      try {
        // notícias em tela cheia: ↑ ↓ rolam a lista; ← → não fazem nada
        // (nunca rola de lado nem o foco escapa pra home atrás)
        if (newsOpen && !(typeof modalOpen !== 'undefined' && modalOpen)) {
          if (dir === 'up' || dir === 'down') rolaNoticias(dir === 'down' ? 1 : -1);
          return;
        }
        const f = focused;
        if (f && f.closest && f.closest('#extraCards') && !(typeof modalOpen !== 'undefined' && modalOpen)) {
          const btns = [...document.querySelectorAll('#extraCards .nav')].filter(e => e.offsetParent !== null);
          const i = btns.indexOf(f);
          if (dir === 'left' && i > 0) return setFocus(btns[i - 1]);
          if (dir === 'right' && i >= 0 && i < btns.length - 1) return setFocus(btns[i + 1]);
          if (dir === 'up') return setFocus(document.querySelector('#activity .actcard') || $('btnJogar'));
          if (dir === 'down') { const st = document.querySelector('#stats .sti'); if (st && !$('stats').hidden) return setFocus(st); return; }
        }
        if (f && f.classList && f.classList.contains('actcard') && dir === 'down' &&
            !(typeof modalOpen !== 'undefined' && modalOpen)) {
          const b = document.querySelector('#extraCards .nav');
          if (b && b.offsetParent !== null) return setFocus(b);
        }
      } catch (e) {}
      return origMove(dir);
    };
  } catch (e) {}
  // LB+RB juntos salvam o replay (sem trocar de aba); o resto segue igual
  try {
    const origPress = press;
    press = function (btn) {
      try {
        // notícias em tela cheia: B volta pra home (modal/ask abertos por cima
        // continuam fechando primeiro, pelo fluxo normal); LB/RB não trocam
        // de aba com a tela de notícias aberta.
        if (newsOpen && !(typeof modalOpen !== 'undefined' && modalOpen) &&
            (!($('ask')) || $('ask').hidden)) {
          if (btn === 'b') { sndBack(); fecharNoticias(); return; }
          if (btn === 'lb' || btn === 'rb') return;
        }
        if ((btn === 'lb' || btn === 'rb') && replayState.on) {
          const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
          const p = pads[0];
          if (p && p.buttons[4] && p.buttons[4].pressed && p.buttons[5] && p.buttons[5].pressed) {
            salvarReplay();
            return; // engole LB e RB: não troca de aba
          }
        }
      } catch (e) {}
      return origPress(btn);
    };
  } catch (e) {}

  function extraHead(titulo, sub) {
    return '<div class="gridhead"><h2>' + esc(titulo) + '</h2>' +
      (extraPage !== 'menu' ? '<button class="pill small nav" id="f14Back">Voltar</button>' : '') + '</div>' +
      (sub ? '<p class="muted f14sub">' + esc(sub) + '</p>' : '');
  }
  function bindExtraBack(body) {
    const b = body.querySelector('#f14Back');
    if (b) b.onclick = () => { sndBack(); openExtra('menu'); };
  }
  function renderExtra() {
    const body = $('extraBody');
    if (!body) return;
    defaults();
    if (extraPage === 'padtest') return renderPadTest(body);
    if (extraPage === 'emuladores') return renderEmuladores(body);
    if (extraPage === 'modgow') return renderModGow(body);
    if (extraPage === 'wishlist') return renderWishlist(body);
    if (extraPage === 'pcinfo') return renderPcInfo(body);
    if (extraPage === 'audio') return renderAudio(body);
    if (extraPage === 'colecoes') return renderColecoes(body);
    body.innerHTML = extraHead('Mais do StarkOS', 'Lista de desejos, coleções, teste de controle e sobre este PC.') +
      '<div class="f14hub"></div>';
    const hub = body.querySelector('.f14hub');
    const item = (titulo, desc, fn) => {
      const b = el('button', 'f14hubitem nav', '<b>' + esc(titulo) + '</b><span>' + esc(desc) + '</span>');
      b.onclick = () => { sndOk(); fn(); };
      hub.appendChild(b);
    };
    item('Lista de desejos', cfg.wishlist.length ? cfg.wishlist.length + ' jogo(s) — aviso se o preço cair' : 'Nenhum jogo ainda (adicione pela Stark Store)', () => openExtra('wishlist'));
    item('Coleções', cfg.colecoes.map(c => c.nome).join(' · '), () => openExtra('colecoes'));
    item('Teste de controle', 'Botões, analógicos, gatilhos e vibração ao vivo', () => openExtra('padtest'));
    item('Sobre este PC', 'Processador, memória, placa de vídeo e espaço livre', () => openExtra('pcinfo'));
    setFocus(hub.querySelector('.nav'), true);
  }

  // 9) emuladores/ROMs
  async function renderEmuladores(body) {
    body.innerHTML = extraHead('Emuladores e ROMs', 'Pastas: Documentos\\Jogos StarkOS (automática)' + (cfg.romPastas.length ? ' · ' + cfg.romPastas.join(' · ') : '')) +
      '<div class="f14rowbtns"></div><div class="f14emu"><p class="muted">Procurando emuladores e ROMs...</p></div>';
    bindExtraBack(body);
    const btns = body.querySelector('.f14rowbtns');
    btns.appendChild(navBtn('pill small', 'Mod Menu — God of War', () => { sndOk(); openExtra('modgow'); }));
    btns.appendChild(navBtn('pill small', '+ Pasta de ROMs', async () => {
      const r = await feat('pickFolder');
      const path = typeof r === 'string' ? r : r && (r.path || r.folder || r.dir);
      if (!path) return toast('Nenhuma pasta escolhida');
      if (!cfg.romPastas.includes(path)) { cfg.romPastas.push(path); salvar(); }
      toast('Pasta adicionada');
      if (view === 'extra' && extraPage === 'emuladores') renderExtra();
    }));
    if (cfg.romPastas.length) btns.appendChild(navBtn('round wide small', 'Tirar uma pasta', () => {
      modal('Tirar qual pasta?', '', [
        ...cfg.romPastas.map(p => ({ label: p, fn: () => { cfg.romPastas = cfg.romPastas.filter(x => x !== p); salvar(); renderExtra(); } })),
        { label: 'Cancelar' }
      ]);
    }));
    setFocus(btns.querySelector('.nav') || body.querySelector('#f14Back'), true);
    const r = await feat('emulators', cfg.romPastas);
    const box = body.querySelector('.f14emu');
    if (!box || !box.isConnected) return;
    // formato do main: { emulators:[{name,system,path}], roms:[{name,path,system,emu}] }
    // (emu = nome do emulador sugerido). Também aceita [{name,roms:[...]}].
    let grupos = [];
    const emuPorNome = {};
    if (r && Array.isArray(r.emulators)) {
      r.emulators.forEach(e => { emuPorNome[e.name] = e; });
      const porEmu = {};
      (Array.isArray(r.roms) ? r.roms : []).forEach(rom => {
        const k = rom.emu || rom.emulator || rom.system || 'ROMs';
        (porEmu[k] = porEmu[k] || []).push(rom);
      });
      grupos = Object.entries(porEmu).map(([name, roms]) => ({ name, roms, emu: emuPorNome[name] || null }));
      // emulador instalado sem ROM na pasta também aparece (pra pessoa saber que achou)
      r.emulators.forEach(e => { if (!porEmu[e.name]) grupos.push({ name: e.name, roms: [], emu: e }); });
    } else {
      const lista = asList(r, ['list', 'items', 'roms']);
      if (lista && lista.length && Array.isArray(lista[0].roms)) grupos = lista;
      else if (lista) {
        const porEmu = {};
        lista.forEach(rom => { const k = rom.emulator || rom.emulador || 'ROMs'; (porEmu[k] = porEmu[k] || []).push(rom); });
        grupos = Object.entries(porEmu).map(([name, roms]) => ({ name, roms, emu: null }));
      }
    }
    if (!grupos.length) {
      box.innerHTML = '<p class="muted">Nenhum emulador ou ROM encontrado ainda. Jogos descompactados nos Downloads vão sozinhos pra Documentos\\Jogos StarkOS e aparecem aqui.</p>';
      return;
    }
    box.innerHTML = '';
    for (const g of grupos) {
      const roms = Array.isArray(g.roms) ? g.roms : [];
      const sec = el('div', 'f14emugroup', '<h3>' + esc(g.name || g.nome || 'Emulador') +
        (roms.length ? ' · ' + roms.length + ' ROM(s)' : '') + '</h3>');
      if (!roms.length) sec.appendChild(el('p', 'muted', 'Emulador encontrado, mas nenhuma ROM pra ele nas pastas escolhidas.'));
      const grid = el('div', 'f14romgrid');
      roms.forEach(rom => {
        const nome = typeof rom === 'string' ? rom : (rom.name || rom.nome || rom.path || 'ROM');
        const b = navBtn('f14rom', nome, async () => {
          if (b.dataset.abrindo) return; // duplo clique nao abre duas vezes
          b.dataset.abrindo = '1'; setTimeout(() => { delete b.dataset.abrindo; }, 1500);
          sndOk();
          const emuPath = (g.emu && (g.emu.path || g.emu.exe)) ||
            (rom.emu && emuPorNome[rom.emu] && emuPorNome[rom.emu].path) || '';
          if (!emuPath) return toast('Não achei o emulador pra abrir ' + nome + ' neste PC');
          toast('Abrindo ' + nome + '...');
          const rr = await feat('launchRom', { emu: emuPath, rom: rom.path || rom });
          if (!okOf(rr) && rr !== true) toast((rr && rr.msg) || ('Não deu pra abrir ' + nome));
        });
        grid.appendChild(b);
      });
      sec.appendChild(grid);
      box.appendChild(sec);
    }
  }


  // Mod Menu God of War: cheats pnach (a testar na ISO dele) + galeria de trajes
  async function renderModGow(body) {
    body.innerHTML = extraHead('Mod Menu — God of War', 'Cheats do PCSX2 sem mexer na ISO. Selo: a testar na sua versão dublada — só vira aprovado depois do seu teste. Ligar faz backup do save antes. Vale na próxima abertura do jogo.') +
      '<div class="f14rowbtns"></div><div class="f14list"><p class="muted">Carregando...</p></div>';
    bindExtraBack(body);
    const st = window.stark && stark.modGow ? await stark.modGow('estado') : null;
    const list = body.querySelector('.f14list'); if (!list || !list.isConnected) return;
    if (!st || st.erro) { list.innerHTML = '<p class="muted">Não deu pra ler o Mod Menu agora.</p>'; return; }
    let on = new Set(st.on || []);
    const btns = body.querySelector('.f14rowbtns');
    const aplicar = async () => { const r = await stark.modGow('aplicar', [...on]); toast(r && r.erro ? 'Erro: ' + r.erro : on.size ? 'Mod Menu ligado (' + on.size + ') — abra o God of War' : 'Mod Menu desligado — jogo normal'); renderExtra(); };
    btns.appendChild(navBtn('round wide small danger', 'Desligar tudo', () => { on = new Set(); aplicar(); }));
    list.innerHTML = '';
    st.cheats.forEach(c => {
      const row = el('div', 'f14listrow', '<div class="f14listtx"><b>' + esc(c.nome) + '</b><span>' + (on.has(c.id) ? 'Ligado · a testar' : 'Desligado') + '</span></div>');
      row.appendChild(navBtn('pill small', on.has(c.id) ? 'Desligar' : 'Ligar', () => { on.has(c.id) ? on.delete(c.id) : on.add(c.id); aplicar(); }));
      list.appendChild(row);
    });
    const skins = [
      ['Chef of War', 'Traje oficial do jogo — Desafio dos Deuses. Orbes azuis x3.', 'linear-gradient(135deg,#f5f5f5,#c9a227)'],
      ['Bubbles', 'Traje oficial do jogo — Desafio dos Deuses. Orbes verdes x3.', 'linear-gradient(135deg,#37b6ff,#0b5fa5)'],
      ['Tycoonius', 'Traje oficial do jogo — Desafio dos Deuses. Dano x2, orbes vermelhas x4.', 'linear-gradient(135deg,#2b2b3a,#8a6d1f)'],
      ['Dairy Bastard', 'Traje oficial do jogo — Desafio dos Deuses. Magia infinita.', 'linear-gradient(135deg,#fff,#222)'],
      ['Ares Armor', 'Traje oficial do jogo — Desafio dos Deuses. Dano x2, defesa maior.', 'linear-gradient(135deg,#7a0d0d,#2b2b2b)'],
      ['Kratos Dourado (recolor StarkOS)', 'Conceito original nosso — aplicar depende de dump de texturas no seu PC (pendente).', 'linear-gradient(135deg,#ffd700,#8a6d1f)'],
      ['Kratos Gelo (recolor StarkOS)', 'Conceito original nosso — aplicar depende de dump de texturas no seu PC (pendente).', 'linear-gradient(135deg,#bfefff,#2563eb)'],
      ['Kratos Sombra (recolor StarkOS)', 'Conceito original nosso — aplicar depende de dump de texturas no seu PC (pendente).', 'linear-gradient(135deg,#111,#4c1d95)']
    ];
    list.appendChild(el('h3', '', 'Galeria de trajes e skins'));
    list.appendChild(el('p', 'muted', 'Trajes oficiais são do próprio jogo (desbloqueiam no Desafio dos Deuses; o cheat Tesouros/extras pode ajudar — a testar). Personagem de outro jogo seria modelo 3D de outra empresa: não dá pra prometer nem baixar. Recolors são conceitos nossos, ainda não aplicados.'));
    const grid = el('div', 'f14romgrid');
    skins.forEach(([nome, desc, bg]) => {
      const card = el('div', 'f14rom', '<div style="height:90px;border-radius:10px;background:' + bg + '"></div><b>' + esc(nome) + '</b><div class="muted">' + esc(desc) + '</div>');
      grid.appendChild(card);
    });
    list.appendChild(grid);
    setFocus(btns.querySelector('.nav') || body.querySelector('#f14Back'), true);
  }

  // lista de desejos (página)
  function renderWishlist(body) {
    body.innerHTML = extraHead('Lista de desejos', 'Eu confiro os preços ao abrir o StarkOS e a cada 6 horas, e aviso se cair.') +
      '<div class="f14rowbtns"></div><div class="f14list"></div>';
    bindExtraBack(body);
    const btns = body.querySelector('.f14rowbtns');
    btns.appendChild(navBtn('pill small', 'Conferir preços agora', async () => { toast('Conferindo preços...'); await checkWishlist(); renderExtra(); }));
    const list = body.querySelector('.f14list');
    if (!cfg.wishlist.length) list.innerHTML = '<p class="muted">Nenhum jogo na lista. Na Stark Store, abra um jogo e aperte "Lista de desejos".</p>';
    cfg.wishlist.forEach(w => {
      const row = el('div', 'f14listrow',
        '<div class="f14listtx"><b>' + esc(w.nome) + '</b><span>' +
        (w.ultimoPreco != null ? 'Último preço: ' + fmtPreco(w.ultimoPreco) : 'Preço ainda não conferido') +
        (w.precoAlvo != null ? ' · alvo: ' + fmtPreco(w.precoAlvo) : '') + '</span></div>');
      row.appendChild(navBtn('round wide small', 'Preço alvo', async () => {
        const v = await askText('Preço alvo em reais (ex.: 50)', w.precoAlvo != null ? String(w.precoAlvo / 100) : '');
        if (v == null) return;
        const p = parsePreco(v);
        w.precoAlvo = p; salvar(); renderExtra();
        toast(p != null ? 'Alvo de ' + w.nome + ': ' + fmtPreco(p) : 'Preço alvo tirado');
      }));
      row.appendChild(navBtn('round wide small danger', 'Tirar', () => {
        cfg.wishlist = cfg.wishlist.filter(x => x.id !== w.id); salvar(); renderExtra();
      }));
      list.appendChild(row);
    });
    setFocus(btns.querySelector('.nav') || body.querySelector('#f14Back'), true);
  }

  // coleções (gerenciar)
  function renderColecoes(body) {
    body.innerHTML = extraHead('Coleções', 'O filtro fica na Biblioteca. Pra colocar um jogo numa coleção, abra o menu dele e escolha "Coleções...".') +
      '<div class="f14rowbtns"></div><div class="f14list"></div>';
    bindExtraBack(body);
    const btns = body.querySelector('.f14rowbtns');
    btns.appendChild(navBtn('pill small', '+ Nova coleção', async () => { if (await criarColecao()) renderExtra(); }));
    const list = body.querySelector('.f14list');
    cfg.colecoes.forEach(c => {
      const row = el('div', 'f14listrow', '<div class="f14listtx"><b>' + esc(c.nome) + '</b><span>' +
        c.ids.length + (c.ids.length === 1 ? ' jogo' : ' jogos') + '</span></div>');
      row.appendChild(navBtn('round wide small', 'Abrir na Biblioteca', () => { colSel = c.id; openView('biblioteca'); }));
      row.appendChild(navBtn('round wide small', 'Renomear', async () => {
        const n = await askText('Novo nome da coleção', c.nome);
        if (n) { c.nome = n.slice(0, 30); salvar(); renderExtra(); }
      }));
      row.appendChild(navBtn('round wide small danger', 'Apagar', () =>
        confirmar('Apagar a coleção ' + c.nome + '?', () => {
          cfg.colecoes = cfg.colecoes.filter(x => x.id !== c.id);
          if (colSel === c.id) colSel = 'todas';
          salvar(); renderExtra();
        }, 'Os jogos continuam instalados, só a coleção some.')));
      list.appendChild(row);
    });
    setFocus(btns.querySelector('.nav') || body.querySelector('#f14Back'), true);
  }

  // 18) sobre este PC
  async function renderPcInfo(body) {
    body.innerHTML = extraHead('Sobre este PC') + '<div class="f14list"><p class="muted">Lendo as informações do PC...</p></div>';
    bindExtraBack(body);
    setFocus(body.querySelector('#f14Back'), true);
    const r = await feat('pcinfo');
    const box = body.querySelector('.f14list');
    if (!box || !box.isConnected) return;
    if (!r) { box.innerHTML = '<p class="muted">Não deu pra ler as informações do PC agora.</p>'; return; }
    const linhas = [];
    if (typeof r === 'string') r.split(/\r?\n/).filter(Boolean).forEach(l => linhas.push(['', l]));
    else {
      const rotulos = { cpu: 'Processador', processador: 'Processador', cpuCores: 'Núcleos do processador',
        gpu: 'Placa de vídeo', video: 'Placa de vídeo', ram: 'Memória RAM', memoria: 'Memória RAM',
        ramGB: 'Memória RAM', ramFreeGB: 'Memória RAM livre', tempC: 'Temperatura',
        windows: 'Windows', sistema: 'Sistema', os: 'Sistema', nome: 'Nome do PC', name: 'Nome do PC',
        placaMae: 'Placa-mãe', motherboard: 'Placa-mãe', resolucao: 'Resolução', uptime: 'Ligado há' };
      for (const [k, v] of Object.entries(r)) {
        if (k === 'ok' || v == null) continue;
        if (k === 'disks' && Array.isArray(v)) {
          v.forEach(d => linhas.push(['Disco ' + (d.name || ''),
            (d.freeGB != null ? d.freeGB + ' GB livres' : '') + (d.totalGB ? ' de ' + d.totalGB + ' GB' : '')]));
          continue;
        }
        if (Array.isArray(v)) { if (v.length) linhas.push([rotulos[k] || k, v.join(' · ')]); continue; }
        if (typeof v === 'object') continue;
        const sufixo = k === 'ramGB' || k === 'ramFreeGB' ? ' GB' : k === 'tempC' ? ' °C' : '';
        linhas.push([rotulos[k] || k, String(v) + sufixo]);
      }
    }
    box.innerHTML = linhas.length ? linhas.map(([k, v]) =>
      '<div class="f14listrow"><div class="f14listtx"><b>' + esc(k || v) + '</b>' +
      (k ? '<span>' + esc(v) + '</span>' : '') + '</div></div>').join('')
      : '<p class="muted">Sem informações pra mostrar.</p>';
  }

  // 20) volume por aplicativo + saída de som
  async function renderAudio(body) {
    body.innerHTML = extraHead('Volume por aplicativo', 'Use os botões − e + de cada app. A saída de som fica nos Ajustes de Som.') +
      '<div class="f14list"><p class="muted">Procurando os apps com som...</p></div>';
    bindExtraBack(body);
    setFocus(body.querySelector('#f14Back'), true);
    const r = await feat('audioSessions');
    const box = body.querySelector('.f14list');
    if (!box || !box.isConnected) return;
    const list = asList(r, ['sessions', 'list', 'items', 'apps']);
    if (!list || !list.length) {
      box.innerHTML = '<p class="muted">Nenhum aplicativo tocando som agora (ou o Windows não deixou ler). Abra um jogo ou vídeo e volte aqui.</p>';
      return;
    }
    box.innerHTML = '';
    list.forEach(s => {
      const id = s.id != null ? s.id : s.pid != null ? s.pid : s.name;
      let vol = s.volume != null ? +s.volume : s.vol != null ? +s.vol : 100;
      if (vol <= 1) vol = Math.round(vol * 100); // aceita 0..1 ou 0..100
      vol = Math.max(0, Math.min(100, Math.round(vol)));
      const row = el('div', 'f14listrow');
      const tx = el('div', 'f14listtx', '<b>' + esc(s.name || s.nome || 'Aplicativo') + '</b>' +
        '<span class="f14volbar"><i style="width:' + vol + '%"></i></span>');
      const val = el('em', 'f14volval', vol + '%');
      const aplica = async d => {
        vol = Math.max(0, Math.min(100, vol + d));
        tx.querySelector('.f14volbar i').style.width = vol + '%';
        val.textContent = vol + '%';
        const rr = await feat('audioSet', { pid: id, volume: vol });
        if (rr === false) toast('Não deu pra mudar o volume deste app');
      };
      row.appendChild(tx);
      row.appendChild(navBtn('round small', '−', () => aplica(-5)));
      row.appendChild(val);
      row.appendChild(navBtn('round small', '+', () => aplica(5)));
      box.appendChild(row);
    });
  }
  async function menuSaidaSom() {
    toast('Procurando as saídas de som...');
    const r = await feat('audioDevices');
    const list = asList(r, ['devices', 'list', 'items']);
    if (!list || !list.length) return toast('Não achei as saídas de som agora');
    modal('Saída de som', '', [
      ...list.map(d => ({
        label: ((d.isDefault || d.default || d.padrao || d.on) ? '● ' : '') + (d.name || d.nome || 'Saída'),
        fn: async () => {
          const rr = await feat('audioDeviceSet', d.id != null ? d.id : d.name);
          toast(okOf(rr) || rr === true ? 'Saída de som trocada'
            : rr && rr.reason === 'sem-ferramenta-externa'
              ? 'O Windows não deixou trocar a saída por aqui. Troque no ícone de som do Windows'
              : 'Não deu pra trocar a saída agora');
        }
      })),
      { label: 'Cancelar' }
    ]);
  }

  // 19) teste de controle ao vivo
  let padTestT = null;
  function renderPadTest(body) {
    body.innerHTML = extraHead('Teste de controle', 'Aperte os botões e mexa nos analógicos. A luz do controle não dá pra mudar pelo navegador — só nos ajustes do próprio controle/Windows.') +
      '<div class="f14pad"><p class="muted">Procurando um controle...</p></div>' +
      '<div class="f14rowbtns"></div>';
    bindExtraBack(body);
    const btns = body.querySelector('.f14rowbtns');
    btns.appendChild(navBtn('pill small', 'Testar vibração', () => {
      const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean)[0];
      const act = p && (p.vibrationActuator || (p.hapticActuators && p.hapticActuators[0]));
      if (!act || !act.playEffect) return toast('Este controle não aceita vibração pelo navegador');
      act.playEffect('dual-rumble', { duration: 500, strongMagnitude: 1, weakMagnitude: 0.6 })
        .then(() => toast('Vibrou?')).catch(() => toast('Não deu pra vibrar agora'));
    }));
    setFocus(btns.querySelector('.nav') || body.querySelector('#f14Back'), true);
    clearInterval(padTestT);
    const nomes = ['A / ✕', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2',
      'View / Share', 'Menu / Options', 'L3', 'R3', '↑', '↓', '←', '→', 'Botão do meio'];
    const tick = () => {
      if (view !== 'extra' || extraPage !== 'padtest') { clearInterval(padTestT); padTestT = null; return; }
      const box = body.querySelector('.f14pad');
      if (!box) { clearInterval(padTestT); return; }
      const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean)[0];
      if (!p) { box.innerHTML = '<p class="muted">Nenhum controle conectado. Conecte e aperte um botão.</p>'; return; }
      const ax = i => Math.round(((p.axes[i] || 0) * 100));
      box.innerHTML =
        '<p class="f14padname">' + esc(p.id.slice(0, 60)) + '</p>' +
        '<div class="f14padbtns">' + nomes.map((n, i) => {
          const b = p.buttons[i];
          const v = b ? b.value : 0;
          return '<span class="f14padbtn' + (b && b.pressed ? ' on' : '') + '">' + esc(n) +
            ((i === 6 || i === 7) ? '<i style="width:' + Math.round(v * 100) + '%"></i>' : '') + '</span>';
        }).join('') + '</div>' +
        '<div class="f14sticks">' +
        [['Esquerdo', ax(0), ax(1)], ['Direito', ax(2), ax(3)]].map(([n, x, y]) =>
          '<div class="f14stick"><div class="f14stickarea"><i style="left:' + (50 + x / 2) + '%;top:' + (50 + y / 2) + '%"></i></div>' +
          '<span>' + n + ' · X ' + x + ' · Y ' + y + '</span></div>').join('') +
        '</div>';
    };
    tick();
    padTestT = setInterval(tick, 50);
  }

  // ---------- notícias em tela cheia (overlay próprio, rolagem só vertical) ----------
  let newsPadRaf = null, newsPadLast = 0;
  const newsDataFmt = v => {
    if (!v) return '';
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    try {
      return d.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toLocaleString(); }
  };
  const newsFonteDe = (h, padrao) => {
    if (h && (h.source || h.fonte)) return h.source || h.fonte;
    try { return new URL(h.link || h.url).hostname.replace(/^www\./, ''); } catch (e) { return padrao || 'Notícias'; }
  };
  // capa desenhada quando a matéria não tem imagem: gradiente + inicial/fonte
  function newsCapaDesenhada(fonte, titulo) {
    const cores = [['#1d4ed8', '#0ea5e9'], ['#7c3aed', '#db2777'], ['#0f766e', '#22c55e'],
      ['#b45309', '#ef4444'], ['#334155', '#64748b'], ['#9d174d', '#f59e0b']];
    let h = 0; const s = String(fonte || titulo || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const [c1, c2] = cores[h % cores.length];
    const inicial = (String(fonte || titulo || 'N').trim()[0] || 'N').toUpperCase();
    return '<div class="f14newscover" style="background:linear-gradient(135deg,' + c1 + ',' + c2 + ')">' +
      '<span class="f14newscoverletra">' + esc(inicial) + '</span>' +
      '<span class="f14newscoversrc">' + esc(fonte || 'Notícias') + '</span></div>';
  }
  function abrirNoticias(headlines, fontePadrao) {
    ensureDom();
    const nv = $('newsView'), list = $('newsList'), scroll = $('newsScroll');
    if (!nv || !list || !scroll || !headlines || !headlines.length) return;
    $('newsSub').textContent = headlines.length + (headlines.length === 1 ? ' manchete' : ' manchetes') +
      (fontePadrao ? ' · ' + fontePadrao : '');
    list.innerHTML = headlines.map(h => {
      const titulo = typeof h === 'string' ? h : (h.title || h.titulo || h.headline || '');
      const link = typeof h === 'string' ? '' : (h.link || h.url || '');
      const fonte = newsFonteDe(h, fontePadrao);
      const data = typeof h === 'string' ? '' : newsDataFmt(h.date || h.pubDate || h.data);
      const resumo = typeof h === 'string' ? '' : (h.summary || h.resumo || h.description || h.descricao || '');
      const img = typeof h === 'string' ? '' : (h.image || h.imageUrl || h.img || h.thumbnail || '');
      const imgOk = /^https?:\/\//i.test(img);
      return '<article class="f14newsitem">' +
        (imgOk ? '<img class="f14newsimg" src="' + esc(img) + '" alt="" loading="lazy" decoding="async" ' +
          'data-fonte="' + esc(fonte) + '" data-titulo="' + esc(titulo) + '">'
          : newsCapaDesenhada(fonte, titulo)) +
        '<div class="f14newsbody">' +
        '<p class="f14newsmeta">' + esc(fonte) + (data ? ' · ' + esc(data) : '') + '</p>' +
        '<h3>' + esc(titulo) + '</h3>' +
        (resumo ? '<p class="f14newsresumo">' + esc(resumo) + '</p>' : '') +
        (link ? '<p class="f14newslink" title="' + esc(link) + '">' + esc(link) + '</p>' : '') +
        '</div></article>';
    }).join('');
    // imagem que falha ao carregar vira a capa desenhada (nunca buraco quebrado)
    list.querySelectorAll('img.f14newsimg').forEach(img => {
      img.onerror = () => {
        const tmp = el('div', '', newsCapaDesenhada(img.dataset.fonte, img.dataset.titulo));
        if (img.parentNode) img.parentNode.replaceChild(tmp.firstChild, img);
      };
    });
    nv.hidden = false;
    newsOpen = true;
    document.body.classList.add('f14-news-open');
    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
    setFocus($('newsBack'), true);
    newsPadStart();
  }
  function fecharNoticias() {
    const nv = $('newsView');
    if (nv) nv.hidden = true;
    newsOpen = false;
    document.body.classList.remove('f14-news-open');
    newsPadStop();
    // foco volta pro botão "Ver notícias" da home (ou pro Jogar, se ele sumiu)
    const b = document.querySelector('#extraCards [data-f14="news"]');
    setFocus(b && b.offsetParent !== null ? b : $('btnJogar'), true);
  }
  function rolaNoticias(sinal) {
    const scroll = $('newsScroll');
    if (!scroll) return;
    const reduz = document.body.classList.contains('a11y-reduzir');
    scroll.scrollBy({ top: sinal * Math.max(180, scroll.clientHeight * 0.5), left: 0,
      behavior: reduz ? 'auto' : 'smooth' });
    scroll.scrollLeft = 0;
  }
  // analógico DIREITO rola a lista (só o eixo Y; o X é ignorado de propósito).
  // Com Cursor ligado, modal/ask aberto ou janela sem foco, não mexe em nada:
  // o controle continua sendo do Cursor/menu/teclado como sempre foi.
  function newsPadStart() {
    newsPadStop();
    newsPadLast = performance.now();
    const tick = now => {
      if (!newsOpen) { newsPadRaf = null; return; }
      newsPadRaf = requestAnimationFrame(tick);
      const dt = Math.min(50, now - newsPadLast);
      newsPadLast = now;
      try {
        if (!document.hasFocus()) return;
        if (typeof cursorMode !== 'undefined' && cursorMode) return;
        if (typeof modalOpen !== 'undefined' && modalOpen) return;
        if ($('ask') && !$('ask').hidden) return;
        const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean)[0];
        if (!p) return;
        const y = p.axes[3] || 0; // eixo Y do analógico direito
        const zona = 0.18;
        if (Math.abs(y) <= zona) return;
        const scroll = $('newsScroll');
        if (!scroll) return;
        const forca = (Math.abs(y) - zona) / (1 - zona);
        scroll.scrollTop += Math.sign(y) * forca * forca * 1.9 * dt; // até ~1900 px/s
        scroll.scrollLeft = 0;
      } catch (e) {}
    };
    newsPadRaf = requestAnimationFrame(tick);
  }
  function newsPadStop() {
    if (newsPadRaf) cancelAnimationFrame(newsPadRaf);
    newsPadRaf = null;
  }
  // teclado: PageUp/PageDown/Home/End rolam a lista (setas já vão pelo move())
  document.addEventListener('keydown', e => {
    if (!newsOpen) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (typeof modalOpen !== 'undefined' && modalOpen) return;
    const scroll = $('newsScroll');
    if (!scroll) return;
    if (e.key === 'PageDown') { e.preventDefault(); rolaNoticias(1); }
    else if (e.key === 'PageUp') { e.preventDefault(); rolaNoticias(-1); }
    else if (e.key === 'Home') { e.preventDefault(); scroll.scrollTop = 0; }
    else if (e.key === 'End') { e.preventDefault(); scroll.scrollTop = scroll.scrollHeight; }
  });

  // ---------- 13) card de música + 14) clima/notícias em #extraCards ----------
  let cardsT = null, cardsBusy = false, climaCache = { at: 0, data: null }, newsCache = { at: 0, data: null };
  function scheduleCards() {
    if (view !== 'jogos') return;
    clearTimeout(cardsT);
    cardsT = setTimeout(renderCards, 350);
  }
  async function renderCards() {
    const box = $('extraCards');
    if (!box || view !== 'jogos' || cardsBusy) return;
    cardsBusy = true;
    try {
      defaults();
      const [mus, clima, news] = await Promise.all([
        feat('musicNow'),
        cfg.cards.clima && navigator.onLine
          ? (Date.now() - climaCache.at < 1800000 ? climaCache.data
             // só guarda sucesso no cache: falha tenta de novo no próximo ciclo
             : feat('weather', cfg.cards.cidade || '').then(r => {
                 climaCache = { at: r && r.ok ? Date.now() : 0, data: r }; return r;
               }))
          : null,
        cfg.cards.noticias && navigator.onLine
          ? (Date.now() - newsCache.at < 1800000 ? newsCache.data
             : feat('news').then(r => {
                 newsCache = { at: r && r.ok ? Date.now() : 0, data: r }; return r;
               }))
          : null
      ]);
      if (view !== 'jogos') return;
      const focoKey = focused && focused.closest && focused.closest('#extraCards') ? focused.dataset.f14 : null;
      box.innerHTML = '';
      // música: sem sessão, o card some
      if (mus && (mus.title || mus.titulo || mus.name)) {
        const card = el('div', 'f14card f14music');
        card.innerHTML = (mus.cover || mus.capa ? '<img src="' + esc(mus.cover || mus.capa) + '" alt="">' : '') +
          '<div class="f14cardtx"><small>Tocando agora' + (mus.app ? ' · ' + esc(mus.app) : '') + '</small>' +
          '<b>' + esc(mus.title || mus.titulo || mus.name) + '</b>' +
          '<span>' + esc(mus.artist || mus.artista || '') + '</span></div>' +
          '<div class="f14cardbtns"></div>';
        const btns = card.querySelector('.f14cardbtns');
        const ctrl = (label, act, key) => {
          const b = navBtn('f14ctrl', label, async () => { await feat('musicControl', act); setTimeout(renderCards, 700); });
          b.dataset.f14 = key; btns.appendChild(b);
        };
        ctrl('Anterior', 'prev', 'mus-prev');
        ctrl(mus.playing === false || mus.paused ? 'Tocar' : 'Pausar', 'playpause', 'mus-play');
        ctrl('Próxima', 'next', 'mus-next');
        box.appendChild(card);
      }
      const climaTemp = clima && typeof clima === 'object'
        ? (clima.tempC != null ? clima.tempC : clima.temp != null ? clima.temp : clima.temperatura) : null;
      if (clima && (climaTemp != null || typeof clima === 'string')) {
        const temp = typeof clima === 'string' ? clima : Math.round(climaTemp) + '°';
        // local detectado: bairro, cidade quando o bairro veio; senão só a cidade
        const bairro = clima.district || clima.bairro || '';
        const cidade = clima.city || clima.cidade || cfg.cards.cidade || '';
        const local = clima.local || clima.place ||
          (bairro && cidade && bairro !== cidade ? bairro + ', ' + cidade : cidade || bairro);
        const card = el('div', 'f14card f14clima');
        card.innerHTML = '<div class="f14cardtx"><small>Clima' +
          (local ? ' · ' + esc(local) : '') + '</small>' +
          '<b>' + esc(temp) + '</b><span>' +
          esc(clima.desc || clima.condicao || clima.descricao || clima.condition || '') +
          (clima.approx || clima.locationSource === 'ip' ? ' · local aproximado pelo IP' : '') +
          '</span></div>';
        box.appendChild(card);
      } else if (cfg.cards.clima) {
        // ligado mas sem dado real: diz isso em vez de sumir/inventar temperatura
        const card = el('div', 'f14card f14clima');
        card.innerHTML = '<div class="f14cardtx"><small>Clima</small><b>Sem dados agora</b>' +
          '<span>' + (navigator.onLine
            ? 'Não deu pra buscar o clima (confira a cidade nos Ajustes)'
            : 'Sem internet pra buscar o clima') + '</span></div>';
        box.appendChild(card);
      }
      const headlines = asList(news, ['items', 'list', 'noticias', 'headlines']);
      if (headlines && headlines.length) {
        const card = el('div', 'f14card f14news');
        const titulo = h => typeof h === 'string' ? h : (h.title || h.titulo || h.headline || '');
        card.innerHTML = '<div class="f14cardtx"><small>Notícias' +
          (news && news.source ? ' · ' + esc(news.source) : '') + '</small>' +
          headlines.slice(0, 2).map(h => '<span class="f14headline">' + esc(titulo(h)) + '</span>').join('') + '</div>';
        const b = navBtn('f14ctrl', 'Ver notícias', () => abrirNoticias(headlines, news && news.source));
        b.dataset.f14 = 'news';
        card.appendChild(b);
        box.appendChild(card);
      } else if (cfg.cards.noticias) {
        const card = el('div', 'f14card f14news');
        card.innerHTML = '<div class="f14cardtx"><small>Notícias</small>' +
          '<span class="f14headline">' + (navigator.onLine
            ? 'Sem manchetes agora' : 'Sem internet pra buscar notícias') + '</span></div>';
        const b = navBtn('f14ctrl', 'Tentar de novo', () => { newsCache.at = 0; renderCards(); });
        b.dataset.f14 = 'news-retry';
        card.appendChild(b);
        box.appendChild(card);
      }
      box.hidden = !box.children.length;
      // com cards extras, a home reserva espaço e compacta (nada sobre as
      // estatísticas): a classe liga as regras em features1400.css
      document.body.classList.toggle('f14-extra-cards', !!box.children.length);
      if (focoKey) { const f = box.querySelector('[data-f14="' + focoKey + '"]'); if (f) setFocus(f, true); }
    } catch (e) {}
    cardsBusy = false;
  }

  // ---------- 12) replay dos últimos 30 s (desligado por padrão) ----------
  // Captura a tela com getDisplayMedia e grava em segmentos de 30 s (chunks de
  // 1 s). Guardar só os últimos chunks de uma gravação contínua geraria um
  // arquivo inválido (o cabeçalho fica no primeiro chunk), então o buffer é:
  // segmento anterior completo + segmento atual. Salvar usa o atual se ele já
  // tem 8 s+, senão o anterior — sempre um vídeo válido de ~8–30 s.
  const replayState = { on: false, stream: null, rec: null, chunks: [], segT0: 0, prev: null, mime: '', salvando: false, ultimoSave: 0 };
  async function replayStart(avisar, manterCfg) {
    if (replayState.on) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      if (avisar) toast('Replay indisponível: este StarkOS não consegue capturar a tela');
      return false;
    }
    let stream = null;
    for (const opts of [{ video: { frameRate: 30 }, audio: true }, { video: true, audio: true }, { video: true }]) {
      try { stream = await navigator.mediaDevices.getDisplayMedia(opts); break; } catch (e) {}
    }
    if (!stream) {
      if (avisar) toast('Não deu pra capturar a tela pro replay (o Windows não deixou). Replay desligado');
      else if (manterCfg) toast('O replay não ligou sozinho (a captura da tela precisa de permissão). Ligue nos Ajustes quando quiser');
      if (!manterCfg) { defaults(); cfg.replay.on = false; salvar(); }
      return false;
    }
    replayState.stream = stream;
    replayState.mime = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || '';
    stream.getVideoTracks().forEach(tr => tr.addEventListener('ended', () => {
      if (replayState.on) { replayStop(); defaults(); cfg.replay.on = false; salvar(); toast('Replay desligado (a captura da tela parou)'); }
    }));
    replayState.on = true;
    replaySegmento();
    if (avisar) toast('Replay ligado: LB + RB juntos (ou F9) salvam os últimos 30 segundos');
    return true;
  }
  function replaySegmento() {
    if (!replayState.on || !replayState.stream) return;
    try {
      const rec = new MediaRecorder(replayState.stream,
        replayState.mime ? { mimeType: replayState.mime, videoBitsPerSecond: 12000000 } : undefined);
      replayState.rec = rec;
      replayState.chunks = [];
      replayState.segT0 = Date.now();
      rec.ondataavailable = e => {
        if (e.data && e.data.size) replayState.chunks.push(e.data);
        while (replayState.chunks.length > 35) replayState.chunks.shift();
      };
      rec.onstop = () => {
        if (replayState.chunks.length) {
          replayState.prev = new Blob(replayState.chunks, { type: replayState.mime || 'video/webm' });
        }
        if (replayState.on && !replayState.salvando) replaySegmento();
      };
      rec.start(1000);
      clearTimeout(replayState.segTimer);
      replayState.segTimer = setTimeout(() => { try { if (rec.state === 'recording') rec.stop(); } catch (e) {} }, 30000);
    } catch (e) {
      replayStop();
      defaults(); cfg.replay.on = false; salvar();
      toast('Não deu pra gravar o replay. Replay desligado');
    }
  }
  function replayStop() {
    replayState.on = false;
    clearTimeout(replayState.segTimer);
    try { if (replayState.rec && replayState.rec.state === 'recording') replayState.rec.stop(); } catch (e) {}
    try { if (replayState.stream) replayState.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    replayState.stream = null; replayState.rec = null; replayState.prev = null; replayState.chunks = [];
  }
  async function salvarReplay() {
    if (!replayState.on || replayState.salvando) return;
    if (Date.now() - replayState.ultimoSave < 3000) return; // LB e RB chegam separados
    replayState.ultimoSave = Date.now();
    replayState.salvando = true;
    try {
      let blob = null;
      const idadeSeg = Date.now() - replayState.segT0;
      if (idadeSeg >= 8000 && replayState.rec && replayState.rec.state === 'recording') {
        blob = await new Promise(res => {
          const rec = replayState.rec;
          const antes = rec.onstop;
          rec.onstop = () => {
            const b = replayState.chunks.length
              ? new Blob(replayState.chunks, { type: replayState.mime || 'video/webm' }) : replayState.prev;
            if (antes) { replayState.salvando = false; antes(); replayState.salvando = true; }
            res(b);
          };
          try { rec.stop(); } catch (e) { res(replayState.prev); }
        });
      } else blob = replayState.prev;
      if (!blob || !blob.size) { toast('Replay ainda enchendo o buffer (espera uns 10 segundos)'); return; }
      toast('Salvando o replay...');
      const buf = new Uint8Array(await blob.arrayBuffer());
      const nome = 'replay-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.webm';
      const r = await feat('saveReplay', buf, nome);
      const onde = (r && r.path) ? String(r.path).split(/[\\/]/).pop() : (r && r.name) || '';
      toast(okOf(r) || onde ? 'Replay salvo na Galeria' + (onde ? ' (' + onde + ')' : '')
        : 'Não deu pra salvar o replay agora');
    } catch (e) { toast('Não deu pra salvar o replay agora'); }
    replayState.salvando = false;
    if (replayState.on && (!replayState.rec || replayState.rec.state !== 'recording')) replaySegmento();
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'F9' && replayState.on) { e.preventDefault(); e.stopPropagation(); salvarReplay(); }
  }, true);

  // ---------- 15) modo descanso ----------
  let lastActive = Date.now(), resting = false, restClockT = null, padSig = '';
  const marcaAtividade = () => { lastActive = Date.now(); };
  function acorda() {
    if (!resting) return;
    resting = false;
    document.body.classList.remove('descansando');
    const r = $('rest'); if (r) r.hidden = true;
    clearInterval(restClockT);
    marcaAtividade();
  }
  function dorme() {
    ensureDom();
    const r = $('rest'); if (!r) return;
    resting = true;
    document.body.classList.add('descansando');
    r.hidden = false;
    const tick = () => {
      const c = $('restClock');
      if (c) c.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    };
    tick(); clearInterval(restClockT); restClockT = setInterval(tick, 1000);
    // suspender só com a opção explícita ligada. O power('sleep') de hoje é
    // ignorado pelo main (só windows/reiniciar/desligar/sair): se um dia ele
    // aceitar 'sleep', passa a suspender; até lá, só escurece a tela.
    if (cfg.descanso && cfg.descanso.suspender) {
      setTimeout(() => { if (resting) { try { S.power('sleep'); } catch (e) {} } }, 4000);
    }
  }
  ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(ev =>
    document.addEventListener(ev, e => {
      if (resting) { e.preventDefault(); e.stopPropagation(); acorda(); return; }
      marcaAtividade();
    }, true));
  setInterval(() => {
    try {
      // atividade do controle (o pollPads do app não avisa a gente)
      const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean)[0];
      if (p) {
        const sig = p.buttons.map(b => b.pressed ? '1' : '0').join('') +
          p.axes.map(a => Math.abs(a) > 0.4 ? '1' : '0').join('');
        if (sig !== padSig) {
          const tinha = padSig !== '';
          padSig = sig;
          if (tinha && /1/.test(sig)) { if (resting) acorda(); else marcaAtividade(); }
        }
      }
      defaults();
      const min = cfg.descanso && cfg.descanso.min;
      if (!min || resting || !cfgLoaded) return;
      const boot = $('boot'), wel = $('welcome'), ask = $('ask');
      if ((boot && !boot.classList.contains('out')) || (wel && !wel.hidden) || (ask && !ask.hidden)) return;
      if (typeof modalOpen !== 'undefined' && modalOpen) return;
      if (typeof running !== 'undefined' && running.game) return; // jogando não descansa
      if (!document.hasFocus()) return;
      if (Date.now() - lastActive > min * 60000) dorme(); // downloads continuam: é só a tela
    } catch (e) {}
  }, 500);

  // ---------- 16) downloads agendados + atualização Steam ----------
  let agendaAvisouSteam = false;
  async function checkAgenda() {
    defaults();
    const ag = cfg.dlAgenda;
    if (!ag.on || !Array.isArray(dls)) return;
    const h = new Date().getHours();
    const dentro = ag.inicio <= ag.fim ? (h >= ag.inicio && h < ag.fim) : (h >= ag.inicio || h < ag.fim);
    let mudou = false;
    for (const d of dls) {
      if (!d || d.kind === 'upd') continue;
      if (!dentro && d.state === 'baixando' && !ag.pausados.includes(d.id)) {
        if (d.kind === 'steam') {
          if (!agendaAvisouSteam) { agendaAvisouSteam = true; toast('Fora do horário de downloads: os da Steam pausam só na tela da Steam'); }
          continue;
        }
        ag.pausados.push(d.id); mudou = true;
        try { await dlAction(d.id, 'pause'); } catch (e) {}
      } else if (dentro && ag.pausados.includes(d.id)) {
        ag.pausados = ag.pausados.filter(x => x !== d.id); mudou = true;
        if (d.state === 'pausado' || d.state === 'erro') { try { await dlAction(d.id, 'resume'); } catch (e) {} }
      }
    }
    if (mudou) salvar();
  }
  async function checkSteamUpdates(avisarSempre) {
    defaults();
    if (!cfg.steamAutoUpdate && !avisarSempre) return;
    if (!lib || !Array.isArray(lib.games)) { // biblioteca ainda carregando: tenta de novo já já
      if (!avisarSempre) setTimeout(() => checkSteamUpdates(false), 30000);
      return;
    }
    const steam = lib.games.filter(g => String(g.id).startsWith('steam:'));
    if (!steam.length) { if (avisarSempre) toast('Nenhum jogo da Steam instalado'); return; }
    const r = await feat('steamUpdateCheck', steam.map(g => g.id));
    const list = asList(r, ['pending', 'list', 'items', 'updates']);
    if (!list) { if (avisarSempre) toast('Não deu pra conferir atualizações da Steam agora'); return; }
    if (!list.length) { if (avisarSempre) toast('Jogos da Steam em dia, sem atualização pendente'); return; }
    const nomes = list.map(x => typeof x === 'string'
      ? ((steam.find(g => g.id === x || g.id === 'steam:' + x) || {}).name || x)
      : (x.name || x.nome || x.id || 'jogo'));
    // honesto: quem baixa a atualização é a Steam; aqui a gente só avisa
    toast('Atualização pendente na Steam: ' + nomes.slice(0, 3).join(', ') +
      (nomes.length > 3 ? ' e mais ' + (nomes.length - 3) : '') + '. Abra a Steam pra baixar');
  }

  // ---------- 17) backup ----------
  async function backupExportar() {
    toast('Exportando o backup...');
    const r = await feat('backupExport', cfg);
    const onde = urlOf(r) || (r && r.name) || '';
    toast(okOf(r) || onde ? 'Backup exportado' + (onde ? ': ' + onde : '') : 'Não deu pra exportar o backup agora');
  }
  function backupImportar() {
    confirmar('Importar backup?', async () => {
      const r = await feat('backupImport');
      // o main grava os arquivos ele mesmo e pede reinício
      if (r && (r.ok || r.needsRestart)) {
        return toast('Backup importado! Feche e abra o StarkOS pra valer');
      }
      const novo = r && typeof r === 'object' ? (r.cfg && typeof r.cfg === 'object' ? r.cfg : r) : null;
      if (!novo || !Array.isArray(novo.pinned)) return toast('Nenhum backup importado (arquivo não escolhido ou inválido)');
      cfg = Object.assign({}, cfg, novo);
      defaults(); salvar(); applyTemaA11y();
      try { applyWallpaper(); } catch (e) {}
      try { tilesSig = ''; renderTiles(); renderActivity(true); } catch (e) {}
      toast('Backup importado! Se algo parecer estranho, feche e abra o StarkOS');
      renderSetPanel(true);
    }, 'As configurações atuais deste perfil (tela inicial, coleções, tema...) vão ser trocadas pelas do backup.');
  }

  // ---------- 21) limite de tempo por perfil (sessão) ----------
  let sessaoJogoS = 0, limiteAvisou90 = false, limiteAvisouFim = false, ultimoRunning = false;
  try {
    const origSetRunning = setRunning;
    setRunning = function (info) {
      const r = origSetRunning(info);
      try {
        const agora = !!(info && info.game);
        if (agora && !ultimoRunning) marcaAtividade();
        ultimoRunning = agora;
      } catch (e) {}
      return r;
    };
  } catch (e) {}
  setInterval(async () => {
    try {
      if (!cfgLoaded || typeof running === 'undefined' || !running.game) return;
      sessaoJogoS += 20;
      defaults();
      const profId = profs && profs.active;
      const limiteMin = profId ? +cfg.limites[profId] || 0 : 0;
      if (!limiteMin) return;
      const limiteS = limiteMin * 60;
      if (!limiteAvisou90 && sessaoJogoS >= limiteS * 0.9 && sessaoJogoS < limiteS) {
        limiteAvisou90 = true;
        toast('Faltam poucos minutos pro limite de tempo deste perfil (' + limiteMin + ' min)');
      }
      if (!limiteAvisouFim && sessaoJogoS >= limiteS) {
        limiteAvisouFim = true;
        if (cfg.limiteFechar) {
          toast('Limite de tempo atingido: fechando o jogo');
          try { await S.closeGame(); } catch (e) {}
        } else {
          modal('Limite de tempo atingido', 'Este perfil já jogou ' + limiteMin +
            ' min nesta sessão. Hora de dar uma pausa?', [{ label: 'Entendi' }]);
        }
      }
    } catch (e) {}
  }, 20000);

  // ---------- Ajustes: linhas nas categorias que ja existem (sem categoria duplicada) ----------
  const simNao = v => v ? 'Sim' : 'Não';
  const cicla = (atual, opcoes) => opcoes[(opcoes.indexOf(atual) + 1) % opcoes.length];
  function rowsTemaA11y() {
    const temas = { azul: 'Azul (padrão)', roxo: 'Roxo', oled: 'OLED (preto)', claro: 'Claro' };
    const sons = { classico: 'Clássico', console: 'Console', suave: 'Suave', retro: 'Retrô' };
    return [
      { t: 'Tema', d: 'A cor geral do StarkOS neste perfil', v: temas[cfg.tema] || temas.azul, fn: () => {
        cfg.tema = cicla(cfg.tema, Object.keys(temas)); salvar(); applyTemaA11y(); renderSetPanel(true);
      } },
      { t: 'Sons temáticos', d: 'O jeitinho dos barulhinhos de navegação', v: sons[cfg.somTema] || sons.classico, fn: () => {
        cfg.somTema = cicla(cfg.somTema, Object.keys(sons)); salvar(); sndOk(); renderSetPanel(true);
      } },
      { t: 'Tamanho da letra', d: 'Acessibilidade: deixa os textos maiores', v: ['Normal', 'Grande', 'Muito grande'][cfg.a11y.fonte || 0], fn: () => {
        cfg.a11y.fonte = ((cfg.a11y.fonte || 0) + 1) % 3; salvar(); applyTemaA11y(); renderSetPanel(true);
      } },
      { t: 'Contraste alto', d: 'Acessibilidade: bordas e foco mais fortes', v: simNao(cfg.a11y.contraste), fn: () => {
        cfg.a11y.contraste = !cfg.a11y.contraste; salvar(); applyTemaA11y(); renderSetPanel(true);
      } },
      { t: 'Reduzir animações', d: 'Acessibilidade: desliga os movimentos da tela', v: simNao(cfg.a11y.reduzir), fn: () => {
        cfg.a11y.reduzir = !cfg.a11y.reduzir; salvar(); applyTemaA11y(); renderSetPanel(true);
      } }
    ];
  }
  function rowsDescansoCards() {
    return [
      { t: 'Modo descanso', d: 'Escurece a tela com um relógio depois de um tempo sem usar (downloads continuam)', v: cfg.descanso.min ? cfg.descanso.min + ' min' : 'Desligado', fn: () => {
        cfg.descanso.min = cicla(cfg.descanso.min, [0, 5, 10, 20]); salvar(); marcaAtividade(); renderSetPanel(true);
      } },
      { t: 'Suspender o PC no descanso', d: 'Só se você ligar: tenta suspender o Windows ao descansar (se o Windows não aceitar, só escurece a tela)', v: simNao(cfg.descanso.suspender), fn: () => {
        cfg.descanso.suspender = !cfg.descanso.suspender; salvar(); renderSetPanel(true);
      } },
      { t: 'Card de clima na tela inicial', d: 'Mostra a temperatura junto dos cards (precisa de internet)', v: simNao(cfg.cards.clima), fn: () => {
        cfg.cards.clima = !cfg.cards.clima; salvar(); climaCache.at = 0; scheduleCards(); renderSetPanel(true);
      } },
      { t: 'Cidade do clima', d: 'Vazio = descobre pelo IP (bairro/cidade aproximados); preenchido = usa essa cidade', v: cfg.cards.cidade || 'Automática', fn: async () => {
        const c = await askText('Cidade do clima', cfg.cards.cidade || '');
        if (c != null) { cfg.cards.cidade = c; salvar(); climaCache.at = 0; scheduleCards(); renderSetPanel(true); }
      } },
      { t: 'Card de notícias na tela inicial', d: 'Manchetes junto dos cards (precisa de internet)', v: simNao(cfg.cards.noticias), fn: () => {
        cfg.cards.noticias = !cfg.cards.noticias; salvar(); newsCache.at = 0; scheduleCards(); renderSetPanel(true);
      } }
    ];
  }
  function rowsReplayAgenda() {
    const hora = h => String(h).padStart(2, '0') + 'h';
    return [
      { t: 'Replay de 30 segundos', d: 'Grava a tela em segundo plano; LB + RB juntos (ou F9) salvam os últimos 30 s na Galeria', v: simNao(cfg.replay.on), fn: async () => {
        if (cfg.replay.on) { cfg.replay.on = false; salvar(); replayStop(); toast('Replay desligado'); }
        else if (await replayStart(true)) { cfg.replay.on = true; salvar(); }
        renderSetPanel(true);
      } },
      ...(cfg.replay.on ? [{ t: 'Salvar replay agora', d: 'Testa o replay sem precisar do atalho', v: '', fn: () => salvarReplay() }] : []),
      { t: 'Downloads só num horário', d: 'Fora da janela, pausa os downloads que dá pra pausar e retoma dentro dela (os da Steam pausam só na Steam)', v: cfg.dlAgenda.on ? hora(cfg.dlAgenda.inicio) + '–' + hora(cfg.dlAgenda.fim) : 'Desligado', fn: async () => {
        cfg.dlAgenda.on = !cfg.dlAgenda.on;
        if (!cfg.dlAgenda.on && cfg.dlAgenda.pausados.length) { // desligou: retoma o que a agenda pausou
          const retomar = cfg.dlAgenda.pausados.slice();
          cfg.dlAgenda.pausados = [];
          for (const id of retomar) { try { await dlAction(id, 'resume'); } catch (e) {} }
        }
        salvar(); checkAgenda(); renderSetPanel(true);
      } },
      ...(cfg.dlAgenda.on ? [
        { t: 'Começa a baixar às', d: 'Hora em que os downloads são liberados', v: hora(cfg.dlAgenda.inicio), fn: () => {
          cfg.dlAgenda.inicio = (cfg.dlAgenda.inicio + 1) % 24; salvar(); checkAgenda(); renderSetPanel(true);
        } },
        { t: 'Para de baixar às', d: 'Hora em que os downloads pausam', v: hora(cfg.dlAgenda.fim), fn: () => {
          cfg.dlAgenda.fim = (cfg.dlAgenda.fim + 1) % 24; salvar(); checkAgenda(); renderSetPanel(true);
        } }
      ] : []),
      { t: 'Avisar atualização de jogo da Steam', d: 'Confere ao abrir e a cada 6 horas; quem baixa a atualização é a Steam', v: simNao(cfg.steamAutoUpdate), fn: () => {
        cfg.steamAutoUpdate = !cfg.steamAutoUpdate; salvar();
        if (cfg.steamAutoUpdate) checkSteamUpdates(true);
        renderSetPanel(true);
      } }
    ];
  }
  // Backup de saves (1.40.3)
  let savesCache = null, savesBusy = false;
  async function loadSaves() {
    if (savesBusy || !S.savesStatus) return;
    savesBusy = true;
    try { savesCache = await S.savesStatus(); } catch (e) { savesCache = null; }
    savesBusy = false;
    if (view === 'ajustes' && setCat === 'sistema') renderSetPanel(true);
  }
  function menuRestaurarSaves() {
    const lista = (savesCache && savesCache.backups) || [];
    if (!lista.length) return toast('Ainda não há backup de saves pra restaurar');
    modal('Restaurar saves', 'Escolha o backup. Antes de restaurar, o StarkOS guarda o estado atual num backup novo. Nada é apagado.', [
      ...lista.slice(0, 7).map(b => ({
        label: new Date(b.em).toLocaleString('pt-BR') + ' · ' + b.arquivos + ' arquivo(s) · ' + fmtBytes(b.bytes),
        fn: () => setTimeout(() => modal('Restaurar este backup?',
          'Os saves e configurações voltam para como estavam em ' + new Date(b.em).toLocaleString('pt-BR') + '. O estado atual é guardado antes, então dá pra desfazer restaurando o backup mais novo.',
          [
            { label: 'Restaurar agora', fn: async () => {
              toast('Restaurando saves...');
              const r = await S.savesRestore(b.id, true).catch(() => null);
              toast(r && r.ok ? 'Saves restaurados (' + r.restaurados + ' arquivo(s))' : 'Não deu pra restaurar agora');
              savesCache = null; loadSaves();
            } },
            { label: 'Cancelar' }
          ]), 0)
      })),
      { label: 'Voltar' }
    ]);
  }
  function rowsBackupSaves() {
    if (!savesCache) loadSaves();
    const u = savesCache && savesCache.ultimo;
    return [
      { t: 'Backup automático de saves', d: 'Copia saves e configurações dos emuladores para Documentos\\Jogos StarkOS\\Backups ao abrir e a cada 6 horas. Nunca apaga o original e nunca copia ROM nem BIOS', v: simNao(cfg.backupSaves !== false), fn: () => {
        cfg.backupSaves = cfg.backupSaves === false; salvar(); renderSetPanel(true);
        toast(cfg.backupSaves ? 'Backup automático de saves ligado' : 'Backup automático de saves desligado');
      } },
      { t: 'Último backup de saves', d: u ? new Date(u.em).toLocaleString('pt-BR') + ' · ' + u.arquivos + ' arquivo(s) · ' + fmtBytes(u.bytes) + ' · ' + savesCache.copias + ' cópia(s), ' + fmtBytes(savesCache.bytesTotal) + ' no total' : 'Nenhum backup ainda (o primeiro roda sozinho ao abrir)', v: '', fn: null },
      { t: 'Fazer backup de saves agora', d: 'Copia o que mudou desde o último backup', v: '', fn: async () => {
        toast('Fazendo backup dos saves...');
        const r = await S.savesBackup().catch(() => null);
        toast(r && r.ok ? 'Backup pronto: ' + r.arquivos + ' arquivo(s)' : 'Não deu pra fazer o backup agora');
        savesCache = null; loadSaves();
      } },
      { t: 'Restaurar backup de saves', d: 'Volta saves e configurações para um backup anterior, guardando o estado atual antes', v: '', fn: () => menuRestaurarSaves() },
      { t: 'Abrir pasta de backups', d: 'Documentos\\Jogos StarkOS\\Backups', v: '', fn: () => S.savesOpen && S.savesOpen() }
    ];
  }
  function rowsVisitante() {
    const nomeVis = cfg.visitante.perfilNome || 'nenhum';
    return [
      { t: 'Perfil visitante', d: 'Perfil protegido por PIN ao trocar pra ele (trava leve, não é segurança de verdade)', v: nomeVis, fn: async () => {
        try { profs = await S.profList(); } catch (e) {}
        if (!profs || !profs.list || profs.list.length < 2) return toast('Crie outro perfil primeiro (no avatar, em "Trocar de perfil")');
        modal('Qual é o perfil visitante?', '', [
          ...profs.list.map(p => ({ label: p.name, fn: () => {
            cfg.visitante.perfilId = p.id; cfg.visitante.perfilNome = p.name; salvar(); renderSetPanel(true);
            toast(p.name + ' é o perfil visitante. Agora defina o PIN aqui embaixo');
          } })),
          { label: 'Nenhum', fn: () => { cfg.visitante = { perfilId: '', perfilNome: '', pinHash: '' }; salvar(); renderSetPanel(true); } },
          { label: 'Cancelar' }
        ]);
      } },
      { t: 'PIN do visitante', d: cfg.visitante.pinHash ? 'PIN definido (pedido ao trocar pro perfil visitante)' : 'Sem PIN: a troca pro visitante fica livre', v: cfg.visitante.pinHash ? 'Trocar' : 'Definir', fn: async () => {
        if (!cfg.visitante.perfilId && !cfg.visitante.perfilNome) return toast('Escolha o perfil visitante primeiro');
        const pin = await askSecret('Novo PIN do visitante (só números, se quiser)');
        if (!pin) return;
        const pin2 = await askSecret('Repita o PIN');
        if (pin !== pin2) return toast('Os PINs não bateram, tente de novo');
        cfg.visitante.pinHash = djb2(pin); salvar(); renderSetPanel(true);
        toast('PIN do visitante definido');
      } },
      ...(cfg.visitante.pinHash ? [{ t: 'Tirar o PIN do visitante', d: 'A troca pro perfil visitante volta a ser livre', v: '', fn: () => {
        cfg.visitante.pinHash = ''; salvar(); renderSetPanel(true); toast('PIN tirado');
      } }] : []),
      { t: 'Limite de tempo por perfil', d: 'Avisa quando a sessão de jogo passa do limite (conta só enquanto joga)', v: '', fn: async () => {
        try { profs = await S.profList(); } catch (e) {}
        if (!profs || !profs.list) return toast('Não deu pra ler os perfis agora');
        modal('Limite de qual perfil?', '', [
          ...profs.list.map(p => ({ label: p.name + (cfg.limites[p.id] ? ' · ' + cfg.limites[p.id] + ' min' : ' · sem limite'), fn: () => {
            const opts = [0, 15, 30, 60, 90, 120, 180];
            cfg.limites[p.id] = cicla(+cfg.limites[p.id] || 0, opts);
            limiteAvisou90 = limiteAvisouFim = false;
            salvar();
            toast(cfg.limites[p.id] ? 'Limite de ' + p.name + ': ' + cfg.limites[p.id] + ' min por sessão' : p.name + ' sem limite');
            renderSetPanel(true);
          } })),
          { label: 'Cancelar' }
        ]);
      } },
      { t: 'Fechar o jogo ao atingir o limite', d: 'Só se você ligar: sem isso, só aparece o aviso', v: simNao(cfg.limiteFechar), fn: () => {
        cfg.limiteFechar = !cfg.limiteFechar; salvar(); renderSetPanel(true);
      } }
    ];
  }
  try {
    const origSetRows = setRows;
    setRows = function (cat) {
      defaults();
      const rows = origSetRows(cat) || [];
      try {
        if (cat === 'visual') {
          // 22) papel de parede é por perfil: rotula a linha que já existe
          const wp = rows.find(r => r.t === 'Papel de parede');
          if (wp) wp.d = (wp.d || '') + ' · vale só pra este perfil (' + curProf().name + '), com prévia antes de aplicar';
          rows.push(...rowsTemaA11y().filter(r => r.t !== 'Sons temáticos'), ...rowsDescansoCards());
        } else if (cat === 'som') {
          rows.push(
            rowsTemaA11y().find(r => r.t === 'Sons temáticos'),
            { t: 'Volume por aplicativo', d: 'Ajuste o som de cada app aberto', v: 'Abrir', fn: () => openExtra('audio') },
            { t: 'Saída de som', d: 'Escolha por onde o som sai (TV, fone, caixa...)', v: 'Trocar', fn: () => menuSaidaSom() }
          );
        } else if (cat === 'geral') {
          rows.push(
            { t: 'Mais do StarkOS', d: 'Lista de desejos, coleções, teste de controle e sobre este PC', v: 'Abrir', fn: () => openExtra('menu') },
            ...rowsReplayAgenda()
          );
        } else if (cat === 'sistema') {
          rows.push(
            ...rowsBackupSaves(),
            { t: 'Exportar backup', d: 'Guarda as configurações deste perfil num arquivo', v: '', fn: () => backupExportar() },
            { t: 'Importar backup', d: 'Troca as configurações deste perfil pelas de um backup', v: '', fn: () => backupImportar() },
            ...rowsVisitante()
          );
        } else if (cat === 'diag') {
          rows.push(
            { t: 'Sobre este PC', d: 'Processador, memória, placa de vídeo e espaço livre', v: '', fn: () => openExtra('pcinfo') },
            { t: 'Teste de controle', d: 'Botões, analógicos, gatilhos e vibração ao vivo', v: '', fn: () => openExtra('padtest') }
          );
        }
        if (cat === 'bluetooth') {
          const novo = rows.find(r => r.t === 'Conectar um aparelho novo');
          if (novo) {
            novo.t = 'Parear aparelho novo (pelo Windows)';
            novo.d = 'O Windows exige a tela dele pra parear: ela abre direto aqui. Deixe o aparelho em modo de pareamento';
            novo.v = 'Abrir';
          }
          rows.forEach(r => {
            if (r.v === 'Conectado') r.d = 'Pareado e conectado agora';
            else if (r.v === 'Desconectado') r.d = 'Pareado, mas não conectado (desligado ou longe)';
          });
        }
      } catch (e) {}
      return rows;
    };
  } catch (e) {}

  // ---------- início ----------
  ensureDom();
  applyTemaA11y();
  updTopo();
  setInterval(updTopo, 30000);                    // 2) bateria/Wi-Fi
  setInterval(() => { if (view === 'jogos') renderCards(); }, 20000); // 13/14) cards
  setInterval(checkAgenda, 60000);                // 16) downloads agendados
  setInterval(checkWishlist, 6 * 3600000);        // 10) preços a cada 6 h
  setInterval(() => checkSteamUpdates(false), 6 * 3600000); // 16) updates Steam
  setInterval(async () => {                       // 11) captura nova durante o jogo
    try {
      if (typeof running !== 'undefined' && running.game) registraShotsNovos(await S.shots());
    } catch (e) {}
  }, 15000);
  // o cfg salvo carrega de forma assíncrona no start() do app.js: reaplica
  // tema/a11y até o boot sair e só então libera salvar() e as checagens.
  const bootPoll = setInterval(() => {
    applyTemaA11y();
    const boot = $('boot'), wel = $('welcome');
    if ((boot && boot.classList.contains('out')) || (wel && !wel.hidden)) {
      clearInterval(bootPoll);
      if (!cfgLoaded) {
        cfgLoaded = true;
        defaults(); applyTemaA11y(); ensureDom(); updTopo(); scheduleCards();
        checkWishlist();
        checkAgenda();
        setTimeout(() => checkSteamUpdates(false), 8000); // espera a biblioteca carregar
        if (cfg.replay && cfg.replay.on) replayStart(false, true);
      }
    }
  }, 250);
  setTimeout(() => { // rede de segurança: se o boot nunca sair, não trava pra sempre
    clearInterval(bootPoll);
    if (!cfgLoaded) { cfgLoaded = true; defaults(); applyTemaA11y(); }
  }, 20000);
})();
