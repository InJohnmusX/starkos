// ===================== Stark Store =====================
const SB = () => $('storeBody');
let sAppTab = 'pad';
let sPage = 'home', sArg = null, sHist = [], sData = {}, sGame = null, sHeroT = null, sMode = 'jogos', sQuery = '';

const installedSteam = id => lib && lib.games.some(g => g.id === 'steam:' + id);
const dlOf = id => dls.find(d => d.id === id && d.state !== 'concluido');
const nrm = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const installedApp = a => lib && lib.apps.find(x => nrm(x.name) === nrm(a.name) || (nrm(a.name).length > 4 && nrm(x.name).startsWith(nrm(a.name))));
const priceTxt = g => g.price === 0 || g.price === 'Grátis' ? 'Grátis' : typeof g.price === 'number' ? 'R$ ' + (g.price / 100).toFixed(2).replace('.', ',') : (g.price || '');

function storeEnter() {
  sHist = [];
  showStore('home', null, true);
}
function storeLeave() { clearInterval(sHeroT); }
function storeBack() {
  if (!sHist.length) return false;
  sndBack();
  const p = sHist.pop();
  showStore(p.page, p.arg, true, p.focus);
  return true;
}
function storeTabs() {
  document.querySelectorAll('.stab').forEach(b => {
    b.classList.toggle('on', b.dataset.st === sPage || (sPage === 'game' && false));
    b.onclick = () => { sndOk(); sHist = []; showStore(b.dataset.st, null, true); };
  });
}
function go(page, arg) {
  sHist.push({ page: sPage, arg: sPage === 'game' ? sGame && sGame.id : null, focus: focused && focused.dataset.key });
  showStore(page, arg);
}
function loading(t) {
  SB().innerHTML = `<p class="muted sload">${t || 'Carregando a Stark Store...'}</p>
    <div class="skelhero" aria-hidden="true"><i></i><span></span><span class="curto"></span></div>
    <div class="skelgrid loja" aria-hidden="true">${'<div class="skelcard larga"><i></i><span></span></div>'.repeat(8)}</div>`;
}
function offline() {
  SB().innerHTML = emptyHtml(ICON.store, 'Não deu pra abrir a loja', 'Confira a internet e tente de novo. Seus jogos instalados continuam na tela inicial e na Biblioteca.',
    '<button class="pill nav" id="storeRetry">Tentar de novo</button>');
  const b = $('storeRetry');
  b.onclick = () => { sndOk(); sData = {}; showStore(sPage, sArg, true); };
  setFocus(b, true);
}
function lojaVazia(titulo, texto) {
  SB().innerHTML = emptyHtml(ICON.store, titulo, texto, '<button class="pill nav" id="storeRetry">Tentar de novo</button>');
  const b = $('storeRetry');
  b.onclick = () => { sndOk(); sData = {}; showStore(sPage, sArg, true); };
  setFocus(b, true);
}

async function showStore(page, arg, fromTab, focusKey) {
  clearInterval(sHeroT);
  sPage = page; sArg = arg; storeTabs();
  SB().scrollTop = 0;
  try {
    if (page === 'home') await pageHome();
    else if (page === 'all') await pageBrowse({}, 'Todos os jogos da Steam');
    else if (page === 'free') await pageBrowse({ free: 1 }, 'Grátis para jogar');
    else if (page === 'deals') await pageBrowse({ deals: 1 }, 'Ofertas');
    else if (page === 'apps') await pageApps();
    else if (page === 'search') pageSearch();
    else if (page === 'game') await pageGame(arg);
  } catch (e) { return offline(); }
  const f = focusKey && SB().querySelector(`[data-key="${focusKey}"]`);
  if (f) setFocus(f, true);
  else if (page === 'game' || page === 'search') setFocus(SB().querySelector('.nav'), true);
  else setFocus(document.querySelector(`.stab[data-st="${page}"]`), true);
}

// ---------- cartões ----------
function card(g) {
  const off = g.discount ? `<b class="off">-${g.discount}%</b>` : '';
  const old = g.old ? `<s>${esc(g.old)}</s>` : '';
  return `<button class="scard nav" data-gid="${esc(g.id)}" data-key="g${esc(g.id)}">
    <div class="simg"><img src="${esc(g.img)}" alt="" data-fb=""></div>
    <div class="sname">${esc(g.name)}</div>
    <div class="sprice">${off}${old}<span>${esc(priceTxt(g))}</span></div></button>`;
}
// imagem reserva quando a principal não existe
function fixImgs(root) {
  root.querySelectorAll('img[data-fb]').forEach(i => {
    const fb = i.dataset.fb; i.removeAttribute('data-fb');
    const card = i.closest('[data-gid]'), gid = card && card.dataset.gid;
    const fail = async () => {
      i.onerror = null;
      if (fb) { i.src = fb; i.onerror = () => { i.onerror = null; real(); }; return; }
      real();
    };
    // a Steam mudou o endereço das imagens de alguns jogos: pergunta o endereço certo
    const real = async () => { const u = gid && await ST.get('img', gid); if (u) i.src = u; else i.style.visibility = 'hidden'; };
    if (i.complete && i.naturalWidth === 0 && i.src) fail(); else i.onerror = fail;
  });
}
function bindCards(root) {
  fixImgs(root);
  root.querySelectorAll('.scard[data-gid]').forEach(b => b.onclick = () => { sndOk(); go('game', b.dataset.gid); });
}
function row(title, items) {
  if (!items || !items.length) return '';
  return `<h3 class="srowt">${esc(title)}</h3><div class="srow">${items.slice(0, 20).map(card).join('')}</div>`;
}

// ---------- Descobrir ----------
async function pageHome() {
  loading();
  if (!sData.featured) sData.featured = await ST.get('featured');
  if (!sData.free) sData.free = await ST.get('free');
  const f = sData.featured;
  if (!f) return offline();
  if (!(f.top || []).length && !(f.deals || []).length && !(sData.free || []).length) return lojaVazia('A loja está vazia agora', 'Não chegou nenhum jogo da Steam. Confira a internet e tente de novo.');
  const heroes = (f.top || []).slice(0, 6);
  SB().innerHTML = `
    <div class="shero" id="sHero"></div>
    ${row('Mais vendidos', f.top)}${row('Ofertas', f.deals)}${row('Grátis para jogar', sData.free)}${row('Lançamentos', f.news)}`;
  bindCards(SB());
  let hi = 0;
  const paint = () => {
    const g = heroes[hi % heroes.length]; if (!g) return;
    const h = $('sHero'); if (!h) return;
    const hadFocus = focused && focused.id === 'sHeroBtn';
    h.innerHTML = `<img class="shbg" src="https://cdn.cloudflare.steamstatic.com/steam/apps/${g.id}/library_hero.jpg" alt="" data-fb="${esc(g.img)}">
      <div class="shtxt"><div class="shkick">Em destaque</div><div class="shname">${esc(g.name)}</div>
      <div class="shprice">${g.discount ? `<b class="off">-${g.discount}%</b>` : ''}${esc(priceTxt(g))}</div>
      <button class="pill nav" id="sHeroBtn" data-key="hero">Ver detalhes</button>
      <div class="dots">${heroes.map((_, k) => `<i class="${k === hi % heroes.length ? 'on' : ''}"></i>`).join('')}</div></div>`;
    fixImgs(h);
    $('sHeroBtn').onclick = () => { sndOk(); go('game', g.id); };
    if (hadFocus) setFocus($('sHeroBtn'), true);
  };
  paint();
  sHeroT = setInterval(() => { hi++; paint(); }, 8000);
}
// lista completa, carregando mais conforme o jogador desce
let sBrowse = null;
async function pageBrowse(opts, title) {
  loading();
  sBrowse = { opts, start: 0, items: [], total: 0, title };
  const r = await ST.get('browse', Object.assign({ start: 0 }, opts));
  if (!r) return offline();
  if (!r.items || !r.items.length) return lojaVazia('Nada por aqui agora', 'Não achei jogos nessa lista. Tente de novo daqui a pouco.');
  sBrowse.items = r.items; sBrowse.total = r.total; sBrowse.start = r.items.length;
  SB().innerHTML = `<h3 class="srowt">${esc(title)} <small class="muted">${r.total.toLocaleString('pt-BR')} jogos</small></h3><div class="sgrid" id="sAll">${r.items.map(card).join('')}</div><div class="smore"><button class="pill nav" id="sMore" data-key="more">Carregar mais</button></div>`;
  bindCards(SB());
  $('sMore').onclick = moreBrowse;
  $('sMore').hidden = sBrowse.start >= sBrowse.total;
}
async function moreBrowse() {
  const b = sBrowse; if (!b) return;
  sndOk(); $('sMore').textContent = 'Carregando...';
  const r = await ST.get('browse', Object.assign({ start: b.start }, b.opts));
  if (!r || !r.items.length) { $('sMore').hidden = true; return; }
  b.start += r.items.length;
  const box = $('sAll'), tmp = document.createElement('div');
  tmp.innerHTML = r.items.map(card).join('');
  const first = tmp.firstElementChild;
  while (tmp.firstChild) box.appendChild(tmp.firstChild);
  bindCards(box);
  $('sMore').textContent = 'Carregar mais'; $('sMore').hidden = b.start >= b.total;
  if (first) setFocus(first, true);
}
async function pageList(kind, title) {
  loading();
  if (kind === 'free') { if (!sData.free) sData.free = await ST.get('free'); }
  else if (!sData.featured) sData.featured = await ST.get('featured');
  const items = kind === 'free' ? sData.free : sData.featured && sData.featured.deals;
  if (!items) return offline();
  SB().innerHTML = `<h3 class="srowt">${esc(title)}</h3><div class="sgrid">${items.map(card).join('')}</div>`;
  bindCards(SB());
}

// ---------- Página do jogo ----------
async function pageGame(id) {
  loading();
  const g = await ST.get('app', id);
  if (!g) return offline();
  sGame = g;
  SB().innerHTML = `
    <div class="sgame">
      <img class="sgbg" src="${esc(g.hero)}" alt="" data-fb="${esc(g.bg || g.header)}">
      <div class="sgshade"></div>
      <div class="sgmain">
        <img class="sghead" src="${esc(g.header)}" alt="">
        <h1>${esc(g.name)}</h1>
        <div class="sgmeta">${esc(g.genres)}${g.dev ? ' · ' + esc(g.dev) : ''}${g.date ? ' · ' + esc(g.date) : ''}</div>
        <div class="sgprice">${g.discount ? `<b class="off">-${g.discount}%</b><s>${esc(g.old)}</s>` : ''}<span>${esc(g.price)}</span></div>
        <div class="sgbtns" id="sgBtns"></div>
        <p class="sgdesc">${esc(g.desc)}</p>
        <div class="shots">${g.shots.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>
      </div>
    </div>`;
  fixImgs(SB());
  gameButtons();
}
function gameButtons() {
  const g = sGame, box = $('sgBtns');
  if (!g || !box) return;
  const keep = focused && focused.dataset.key;
  const d = dlOf('steam:' + g.id);
  let html = '';
  if (installedSteam(g.id)) html = `<button class="pill nav" data-key="play">Jogar</button>`;
  else if (d) html = `<button class="pill nav" data-key="watch">${d.state === 'aguardando' ? 'Confirmar na Steam' : 'Baixando ' + (d.percent || 0) + '%'}</button>`;
  else if (g.soon) html = `<button class="pill nav" data-key="buy">Ver na loja da Steam</button>`;
  else if (g.free) html = `<button class="pill nav" data-key="get">Baixar</button>`;
  else html = `<button class="pill nav" data-key="buy">Comprar · ${esc(g.price)}</button><button class="round wide nav" data-key="get">Já comprei: baixar</button>`;
  box.innerHTML = html;
  box.querySelectorAll('[data-key]').forEach(b => b.onclick = () => {
    sndOk();
    const k = b.dataset.key;
    if (k === 'play') { const it = lib.games.find(x => x.id === 'steam:' + g.id); if (it) launch(it); }
    else if (k === 'watch') showDlScreen('steam:' + g.id);
    else if (k === 'buy') { ST.openWeb('steamstore', 'https://store.steampowered.com/app/' + g.id); toast('Entre na sua conta da Steam pra comprar. Depois volte e aperte "Já comprei: baixar"'); }
    else if (k === 'get') { ST.dlSteam({ id: g.id, name: g.name, img: g.header }).then(() => showDlScreen('steam:' + g.id)); }
  });
  if (keep) { const f = box.querySelector(`[data-key="${keep}"]`); if (f) setFocus(f, true); else if (focused && !focused.isConnected) setFocus(box.querySelector('.nav'), true); }
}

// ---------- Apps ----------
async function pageApps(list, title) {
  loading();
  const all = list || (sData.apps = sData.apps || await ST.get('apps'));
  if (!all) return offline();
  if (!all.length) return lojaVazia('Nenhum aplicativo agora', 'A lista de aplicativos não chegou. Confira a internet e tente de novo.');
  const apps = all.filter(a => sAppTab === 'pad' ? a.pad : !a.pad);
  SB().innerHTML = `<div class="gridhead"><h3 class="srowt">${esc(title || 'Aplicativos')}</h3>
    <button class="stab nav ${sAppTab === 'pad' ? 'on' : ''}" data-apptab="pad" data-key="tpad">Funcionam com controle</button>
    <button class="stab nav ${sAppTab === 'mouse' ? 'on' : ''}" data-apptab="mouse" data-key="tmouse">Mouse e teclado</button>
    <button class="pill small nav" id="sMoreApps" data-key="moreapps">Buscar outros apps</button></div>
    <p class="muted stip">${sAppTab === 'pad' ? 'Estes apps foram feitos pra usar com controle de videogame.' : 'Estes funcionam melhor com mouse e teclado. No StarkOS dá pra usar o controle como mouse.'}</p>
    <div class="sapps">${apps.map(a => `
    <button class="sapp nav" data-appid="${esc(a.id)}" data-key="a${esc(a.id)}">
      <div class="saico">${a.icon && a.icon.startsWith('data:') ? `<img src="${a.icon}" alt="">` : `<span>${esc(a.name[0])}</span>`}</div>
      <div class="saname">${esc(a.name)}</div><div class="sastate"></div></button>`).join('')}</div>`;
  $('sMoreApps').onclick = () => { sndOk(); sMode = 'apps'; go('search'); };
  SB().querySelectorAll('[data-apptab]').forEach(b => b.onclick = () => { sndOk(); sAppTab = b.dataset.apptab; pageApps().then(() => setFocus(SB().querySelector(`[data-apptab="${sAppTab}"]`), true)); });
  SB().querySelectorAll('.sapp').forEach(b => {
    const a = apps.find(x => x.id === b.dataset.appid);
    b.onclick = () => appClick(a);
    if (a.icon && !a.icon.startsWith('data:')) ST.icon(a.icon).then(d => { if (d) { a.icon = d; const ic = b.querySelector('.saico'); if (ic) ic.innerHTML = `<img src="${d}" alt="">`; } });
  });
  appStates();
}
function appStates() {
  SB().querySelectorAll('.sapp').forEach(b => {
    const id = b.dataset.appid, d = dlOf('app:' + id), name = b.querySelector('.saname').textContent;
    const st = b.querySelector('.sastate');
    st.textContent = d ? (d.state === 'pausado' ? 'Pausado' : d.state === 'na fila' ? 'Na fila' : d.state === 'erro' ? 'Erro' : d.state === 'instalando' ? 'Instalando...' : 'Baixando ' + (d.percent || 0) + '%')
      : installedApp({ name }) ? 'Instalado' : 'Instalar';
    st.classList.toggle('ok', !d && st.textContent === 'Instalado');
  });
}
function appClick(a) {
  sndOk();
  const inst = installedApp(a), d = dlOf('app:' + a.id);
  if (d) return showDlScreen(d.id);
  if (inst) return launch(inst);
  ST.dlApp({ id: a.id, name: a.name, icon: a.icon && a.icon.startsWith('data:') ? a.icon : null }).then(() => showDlScreen('app:' + a.id));
}

// ---------- Buscar (com teclado na tela) ----------
const KEYS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKLÇ', 'ZXCVBNM'];
function pageSearch() {
  SB().innerHTML = `
    <div class="ssearch">
      <div class="sleft">
        <div class="smode"><button class="stab nav ${sMode === 'jogos' ? 'on' : ''}" data-mode="jogos" data-key="mj">Jogos</button><button class="stab nav ${sMode === 'apps' ? 'on' : ''}" data-mode="apps" data-key="ma">Apps</button></div>
        <input id="sq" placeholder="Digite o nome..." value="${esc(sQuery)}" autocomplete="off">
        <div class="kb">${KEYS.map(r => `<div>${[...r].map(c => `<button class="key nav" data-k="${c}" data-key="k${c}">${c}</button>`).join('')}</div>`).join('')}
          <div><button class="key wide nav" data-k=" " data-key="kspace">Espaço</button><button class="key wide nav" data-k="del" data-key="kdel">Apagar</button><button class="key wide go nav" data-k="go" data-key="kgo">Buscar</button></div>
        </div>
      </div>
      <div class="sres" id="sRes"><p class="muted">${sMode === 'apps' ? 'Ache qualquer aplicativo pelo nome.' : 'Ache qualquer jogo da Steam pelo nome.'}</p></div>
    </div>`;
  const q = $('sq');
  q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } };
  q.oninput = () => { sQuery = q.value; };
  SB().querySelectorAll('.key').forEach(b => b.onclick = () => {
    const k = b.dataset.k; sndMove();
    if (k === 'del') sQuery = sQuery.slice(0, -1); else if (k === 'go') return doSearch(); else sQuery += k.toLowerCase();
    q.value = sQuery;
  });
  SB().querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { sMode = b.dataset.mode; sndOk(); pageSearch(); setFocus(SB().querySelector(`[data-mode="${sMode}"]`), true); });
  if (sQuery) doSearch(true);
}
async function doSearch(silent) {
  const term = sQuery.trim(); if (!term) return;
  if (!silent) sndOk();
  const box = $('sRes'); if (!box) return;
  box.innerHTML = '<p class="muted">Buscando...</p>' + skelGrid(6);
  if (sMode === 'apps') {
    const r = await ST.get('appsearch', term);
    if (!r || !r.length) { box.innerHTML = emptyHtml(ICON.store, 'Nada encontrado', 'Nenhum aplicativo com esse nome. Confira a escrita ou tente um nome mais curto.'); return; }
    box.innerHTML = `<div class="sapps small">${r.map(a => `<button class="sapp nav" data-appid="${esc(a.id)}" data-key="a${esc(a.id)}"><div class="saico"><span>${esc(a.name[0])}</span></div><div class="saname">${esc(a.name)}</div><div class="sastate"></div></button>`).join('')}</div>`;
    box.querySelectorAll('.sapp').forEach(b => { const a = r.find(x => x.id === b.dataset.appid); b.onclick = () => appClick(a); });
    appStates();
  } else {
    const res = await ST.get('search', { term, start: 0 });
    const r = res && res.items;
    if (!r || !r.length) { box.innerHTML = emptyHtml(ICON.store, 'Nada encontrado na Steam', /minecraft/i.test(term) ? 'O Minecraft normal não é vendido na Steam: instale o "Minecraft Launcher" em Apps.' : 'Confira a escrita ou tente um nome mais curto.'); return; }
    box.innerHTML = `${/minecraft/i.test(term) ? '<p class="muted">O Minecraft normal não é vendido na Steam: instale o "Minecraft Launcher" na aba Apps.</p>' : ''}<div class="sgrid two">${r.map(card).join('')}</div>`;
    bindCards(box);
  }
}

function storeRefreshButtons() {
  if (view !== 'store') return;
  if (sPage === 'game') gameButtons();
  if (sPage === 'apps' || sPage === 'search') appStates();
}
