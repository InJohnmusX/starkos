// ===================== Stark Store =====================
const SB = () => $('storeBody');
let sAppTab = 'pad';
let sPage = 'home', sArg = null, sHist = [], sData = {}, sGame = null, sHeroT = null, sMode = 'jogos', sQuery = '';
let sFilt = { sort: '', free: 0, ctrl: 0, genre: '' }, sLight = null;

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
  sHist.push({ page: sPage, arg: sPage === 'game' ? sGame && sGame.id : sArg, focus: focused && focused.dataset.key });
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
    else if (page === 'deals') await pageDeals();
    else if (page === 'cats') pageCats();
    else if (page === 'soon') await pageBrowse({ soon: 1 }, 'Em breve — lançamentos');
    else if (page === 'wish') await pageWish();
    else if (page === 'library') pageLibrary();
    else if (page === 'apps') await pageApps();
    else if (page === 'search') pageSearch();
    else if (page === 'browse') await pageBrowse(arg.opts || {}, arg.nome);
    else if (page === 'game') await pageGame(arg);
  } catch (e) { return offline(); }
  const f = focusKey && SB().querySelector(`[data-key="${focusKey}"]`);
  if (f) setFocus(f, true);
  else if (page === 'game' || page === 'search') setFocus(SB().querySelector('.nav'), true);
  else setFocus(document.querySelector(`.stab[data-st="${page}"]`), true);
}

// ---------- cartões ----------
const capsule = id => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`;
const heroArt = id => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`;
const naWish = id => Array.isArray(cfg.wishlist) && cfg.wishlist.some(w => w.id === 'steam:' + id);
const CTRL_SELO = { sim: ['ok', 'Controle completo'], parcial: ['meio', 'Controle parcial'], nao: ['nao', 'Só teclado e mouse'], '?': ['', 'Sem informação confirmada'] };
const seloCtrl = c => { const [cls, txt] = CTRL_SELO[c] || CTRL_SELO['?']; return `<div class="sctrl ${cls}">${c === 'sim' || c === 'parcial' ? ICON.pad : ICON.kb}<span>${txt}</span></div>`; };
function card(g) {
  const off = g.discount ? `<b class="off">-${g.discount}%</b>` : '';
  const old = g.old ? `<s>${esc(g.old)}</s>` : '';
  const selo = installedSteam(g.id) ? '<b class="sselo ok">Instalado</b>' : naWish(g.id) ? '<b class="sselo">♥ Desejos</b>' : '';
  return `<button class="scard nav" data-gid="${esc(g.id)}" data-key="g${esc(g.id)}">
    <div class="simg vert"><img src="${capsule(g.id)}" alt="" data-fb="${esc(g.img || '')}" loading="lazy">${selo}</div>
    <div class="sname">${esc(g.name)}</div>
    <div class="sprice">${off}${old}<span>${esc(priceTxt(g))}</span></div>${seloCtrl(g.ctrl)}</button>`;
}
// fundo da loja muda com o jogo focado (arte desfocada, estilo PS5)
function fundoLoja(id) {
  const bg = $('storeBg'); if (!bg || !id) return;
  const u = heroArt(id);
  if (bg.dataset.u === u) return; bg.dataset.u = u;
  const im = new Image(); im.onload = () => { bg.style.backgroundImage = `url("${u}")`; bg.classList.add('on'); }; im.src = u;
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
  root.querySelectorAll('.scard[data-gid]').forEach(b => { b.onclick = () => { sndOk(); go('game', b.dataset.gid); }; b.addEventListener('focus', () => fundoLoja(b.dataset.gid)); });
  // selo de controle com dado real da Steam (categorias 28/18), em lote e com cache
  const ids = [...new Set([...root.querySelectorAll('.scard[data-gid]')].map(b => b.dataset.gid))].filter(id => /^\d+$/.test(id));
  if (ids.length && ST.get) ST.get('ctrl', ids).then(m => { if (!m) return; ids.forEach(id => { const el = root.querySelector(`.scard[data-gid="${id}"] .sctrl`); if (el && m[id]) el.outerHTML = seloCtrl(m[id]); }); }).catch(() => {});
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
    <div id="sEpic"></div>
    ${row('Mais vendidos', f.top)}${row('Ofertas', f.deals)}
    <div id="sReco"></div>
    <h3 class="srowt">Coleções</h3><div class="schips" id="sCols">${COLECOES.map((c, i) => `<button class="schip nav" data-col="${i}" data-key="col${i}">${esc(c.nome)}</button>`).join('')}</div>
    ${row('Grátis para jogar', sData.free)}${row('Lançamentos', f.news)}${row('Em breve', f.soon)}
    <div id="sExtraRows"></div>`;
  bindCards(SB());
  SB().querySelectorAll('[data-col]').forEach(b => b.onclick = () => { sndOk(); const c = COLECOES[+b.dataset.col]; go('browse', c); });
  epicRow($('sEpic'));
  recoRow($('sReco'));
  extraRows($('sExtraRows'));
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
const GENERO_TAG = { 'Ação': 19, 'Aventura': 25, 'RPG': 122, 'Corrida': 699, 'Esporte': 701, 'Estratégia': 9, 'Simulação': 599, 'Indie': 492, 'Terror': 1667 };
async function pageGame(id) {
  loading();
  const g = await ST.get('app', id);
  if (!g) return offline();
  sGame = g;
  fundoLoja(g.id);
  const chip = t => `<span class="sres-chip">${esc(t)}</span>`;
  const meta = [
    g.nota ? `★ ${g.nota.pct}% positivas (${g.nota.total.toLocaleString('pt-BR')} avaliações · ${esc(g.nota.texto)})` : '',
    g.metacritic ? 'Metacritic ' + g.metacritic : '',
    g.idade ? g.idade + ' anos' : '', g.tamanho ? g.tamanho + ' em disco' : '',
    g.conquistas ? g.conquistas + ' conquistas' : '',
    g.portugues ? 'Em português' : ''
  ].filter(Boolean);
  SB().innerHTML = `
    <div class="sgame">
      <img class="sgbg" src="${esc(g.hero)}" alt="" data-fb="${esc(g.bg || g.header)}">
      <div class="sgshade"></div>
      <div class="sgmain">
        <img class="sghead" src="${esc(g.header)}" alt="">
        <h1>${esc(g.name)}</h1>
        <div class="sgmeta">${esc(g.genres)}${g.dev ? ' · ' + esc(g.dev) : ''}${g.date ? ' · ' + esc(g.date) : ''}${g.soon ? ' · <b>Em breve</b>' : ''}</div>
        ${meta.length ? `<div class="sgmeta2">${meta.map(m => `<span>${m}</span>`).join('')}</div>` : ''}
        <div class="sctrl grande ${g.controle === 'full' ? 'ok' : g.controle === 'partial' ? 'meio' : g.controle === 'none' ? 'nao' : ''}">${g.controle === 'full' || g.controle === 'partial' ? ICON.pad : ICON.kb}<span>${g.controle === 'full' ? 'Controle completo — dá pra jogar só no controle' : g.controle === 'partial' ? 'Controle parcial — algumas partes pedem teclado/mouse' : g.controle === 'none' ? 'Só teclado e mouse — a Steam não lista suporte a controle' : 'Controle: sem informação confirmada na Steam'}</span></div>
        ${g.roda ? `<div class="sroda ${g.roda.nivel}">${esc(g.roda.texto)}</div>` : ''}
        <div class="sgprice">${g.discount ? `<b class="off">-${g.discount}%</b><s>${esc(g.old)}</s>` : ''}<span>${esc(g.price)}</span></div>
        <div class="sgbtns" id="sgBtns"></div>
        <p class="sgdesc">${esc(g.desc)}</p>
        ${g.trailers && g.trailers.length ? `<h3 class="srowt">Trailers e gameplay</h3><div class="strailers">${g.trailers.map((t, i) => `<button class="strailer nav" data-trailer="${i}" data-key="tr${i}"><img src="${esc(t.thumb)}" alt=""><span class="splay">▶</span><em>${esc(t.name)}</em></button>`).join('')}</div><div id="sPlayer"></div>` : ''}
        ${g.shots && g.shots.length ? `<h3 class="srowt">Imagens do jogo <small class="muted">aperte pra ver em tela cheia</small></h3><div class="shots">${g.shots.map((u, i) => `<button class="sshot nav" data-shot="${i}" data-key="sh${i}"><img src="${esc(u.thumb || u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
        ${g.edicoes && g.edicoes.length > 1 ? `<h3 class="srowt">Edições</h3><div class="sedicoes">${g.edicoes.map(e => `<div class="sedicao"><span>${esc(e.name)}</span><b>${esc(e.price)}</b></div>`).join('')}</div>` : ''}
        ${g.dlcs && g.dlcs.length ? `<h3 class="srowt">Conteúdo adicional (DLC)</h3><div class="sedicoes">${g.dlcs.map(d => `<button class="sedicao nav" data-dlc="${esc(d.id)}" data-key="dlc${esc(d.id)}"><span>${esc(d.name)}</span><b>${esc(d.price)}</b></button>`).join('')}</div>` : ''}
        ${g.precos && g.precos.ofertas.length ? `<h3 class="srowt">Preço em outras lojas <small class="muted">em dólar, compra na loja de origem</small></h3><div class="sedicoes">${g.precos.ofertas.map((o, i) => `<button class="sedicao nav" data-preco="${i}" data-key="pr${i}"><span>${esc(o.loja)}${o.desconto ? ' · -' + o.desconto + '%' : ''}</span><b>US$ ${o.precoUsd.toFixed(2).replace('.', ',')}</b></button>`).join('')}${g.precos.menorUsd != null ? `<p class="muted">Menor preço já visto: US$ ${g.precos.menorUsd.toFixed(2).replace('.', ',')}</p>` : ''}</div>` : ''}
        ${g.recursos && g.recursos.length ? `<h3 class="srowt">Recursos</h3><div class="schips">${g.recursos.map(chip).join('')}</div>` : ''}
        ${g.idiomas ? `<p class="muted sidiomas">Idiomas: ${esc(g.idiomas)}</p>` : ''}
        ${g.reqMin ? `<h3 class="srowt">Requisitos mínimos</h3><p class="muted sreq">${esc(g.reqMin)}</p>` : ''}
        ${g.sobre ? `<h3 class="srowt">Sobre o jogo</h3><p class="sgdesc">${esc(g.sobre)}</p>` : ''}
        <div id="sSimilar"></div>
      </div>
    </div>`;
  fixImgs(SB());
  gameButtons();
  SB().querySelectorAll('[data-trailer]').forEach(b => b.onclick = () => playTrailer(g.trailers[+b.dataset.trailer]));
  SB().querySelectorAll('[data-shot]').forEach(b => b.onclick = () => openLight(g.shots.map(u => u.full || u), +b.dataset.shot));
  SB().querySelectorAll('[data-dlc]').forEach(b => b.onclick = () => { sndOk(); go('game', b.dataset.dlc); });
  SB().querySelectorAll('[data-preco]').forEach(b => b.onclick = () => { sndOk(); ST.openWeb('web', g.precos.ofertas[+b.dataset.preco].url); toast('Comprando na loja de origem, na sua conta'); });
  similarRow(g);
}
function playTrailer(t) {
  sndOk();
  const box = $('sPlayer'); if (!box) return;
  box.innerHTML = `<div class="splayer"><video id="sVid" src="${esc(t.url)}" poster="${esc(t.thumb)}" autoplay controls></video>
    <div class="sgbtns"><button class="pill nav" id="sVidTela" data-key="vidtela">Tela cheia</button><button class="round wide nav" id="sVidFechar" data-key="vidfechar">Fechar vídeo</button></div></div>`;
  const v = $('sVid');
  $('sVidTela').onclick = () => { sndOk(); if (v.requestFullscreen) v.requestFullscreen(); };
  $('sVidFechar').onclick = () => { sndBack(); v.pause(); box.innerHTML = ''; setFocus(SB().querySelector('[data-trailer]'), true); };
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setFocus($('sVidTela'), true);
}
// imagem em tela cheia, com anterior/proxima (B fecha)
function openLight(imgs, i) {
  sndOk(); sLight = { imgs, i };
  let el = $('sLight');
  if (!el) { el = document.createElement('div'); el.id = 'sLight'; document.body.appendChild(el); }
  const paint = () => {
    el.innerHTML = `<img src="${esc(sLight.imgs[sLight.i])}" alt="">
      <div class="slightbar"><button class="pill nav" id="slPrev" data-key="slprev">◀ Anterior</button>
      <span>${sLight.i + 1} de ${sLight.imgs.length}</span>
      <button class="pill nav" id="slNext" data-key="slnext">Próxima ▶</button>
      <button class="pill nav" id="slClose" data-key="slclose">Fechar (B)</button></div>`;
    $('slPrev').onclick = () => { if (sLight.i > 0) { sLight.i--; sndMove(); paint(); setFocus($('slPrev'), true); } };
    $('slNext').onclick = () => { if (sLight.i < sLight.imgs.length - 1) { sLight.i++; sndMove(); paint(); setFocus($('slNext'), true); } };
    $('slClose').onclick = closeLight;
  };
  el.hidden = false; paint();
  setFocus($('slNext'), true);
}
function closeLight() {
  const el = $('sLight'); if (el) el.hidden = true;
  const i = sLight ? sLight.i : 0; sLight = null; sndBack();
  const b = SB().querySelector(`[data-shot="${i}"]`) || SB().querySelector('.nav');
  if (b) setFocus(b, true);
}
async function similarRow(g) {
  const box = $('sSimilar'); if (!box) return;
  const genero = String(g.genres || '').split(' · ')[0];
  const tag = GENERO_TAG[genero];
  if (!tag) return;
  const r = await ST.get('browse', { start: 0, tags: tag, sort: 'Reviews_DESC' }).catch(() => null);
  const items = r && r.items.filter(x => x.id !== g.id).slice(0, 12);
  if (!items || !items.length || !box.isConnected) return;
  box.innerHTML = row('Mais como este', items);
  bindCards(box);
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
  if (g.demo && !installedSteam(g.id)) html += `<button class="round wide nav" data-key="demo">Jogar a demo grátis</button>`;
  box.innerHTML = html;
  box.querySelectorAll('[data-key]').forEach(b => b.onclick = () => {
    sndOk();
    const k = b.dataset.key;
    if (k === 'play') { const it = lib.games.find(x => x.id === 'steam:' + g.id); if (it) launch(it); }
    else if (k === 'watch') showDlScreen('steam:' + g.id);
    else if (k === 'buy') { ST.openWeb('steamstore', 'https://store.steampowered.com/app/' + g.id); toast('Entre na sua conta da Steam pra comprar. Depois volte e aperte "Já comprei: baixar"'); }
    else if (k === 'get') { ST.dlSteam({ id: g.id, name: g.name, img: g.header }).then(() => showDlScreen('steam:' + g.id)); }
    else if (k === 'demo') go('game', g.demo);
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
  const emuNomes = ['PCSX2', 'Dolphin', 'PPSSPP', 'mGBA', 'RetroArch'];
  const emuHtml = emuNomes.map(n => {
    const inst = lib && [...lib.apps, ...lib.games].find(x => nrm(x.name).startsWith(nrm(n)));
    const jogos = lib ? lib.games.filter(g => g.emu && nrm(g.sistema || '').length && g.launch && nrm(g.launch.emu || '') === nrm(n)).length : 0;
    return `<button class="sapp nav" data-emu="${n}" data-key="emu${n}">
      <div class="saico"><span>${n[0]}</span></div><div class="saname">${n}</div>
      <div class="sastate ${inst ? 'ok' : ''}">${inst ? 'Instalado' + (jogos ? ' · ' + jogos + ' jogo(s)' : '') : 'Buscar'}</div></button>`;
  }).join('');
  const temas = [['azul', 'Azul PS5'], ['roxo', 'Roxo'], ['oled', 'OLED preto'], ['claro', 'Claro']];
  SB().insertAdjacentHTML('beforeend', `
    <h3 class="srowt">Emuladores <small class="muted">otimizados pro seu PC, tela cheia sem bordas</small></h3>
    <div class="sapps">${emuHtml}</div>
    <h3 class="srowt">Temas do StarkOS</h3>
    <div class="schips">${temas.map(t => `<button class="schip nav ${cfg.tema === t[0] ? 'on' : ''}" data-tema="${t[0]}" data-key="tema${t[0]}">${t[1]}</button>`).join('')}</div>`);
  SB().querySelectorAll('[data-emu]').forEach(b => b.onclick = () => {
    sndOk(); const n = b.dataset.emu;
    const inst = lib && lib.apps.find(x => nrm(x.name).startsWith(nrm(n)));
    if (inst) launch(inst); else { sMode = 'apps'; sQuery = n; go('search'); }
  });
  SB().querySelectorAll('[data-tema]').forEach(b => b.onclick = () => {
    sndOk(); cfg.tema = b.dataset.tema; document.body.dataset.tema = cfg.tema; save();
    SB().querySelectorAll('[data-tema]').forEach(x => x.classList.toggle('on', x === b));
    toast('Tema aplicado');
  });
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
        <div class="schips sfiltros">
          <button class="schip nav ${!sFilt.sort ? 'on' : ''}" data-sort="" data-key="fs0">Relevância</button>
          <button class="schip nav ${sFilt.sort === 'Price_ASC' ? 'on' : ''}" data-sort="Price_ASC" data-key="fs1">Mais baratos</button>
          <button class="schip nav ${sFilt.sort === 'Reviews_DESC' ? 'on' : ''}" data-sort="Reviews_DESC" data-key="fs2">Melhor avaliados</button>
          <button class="schip nav ${sFilt.sort === 'Released_DESC' ? 'on' : ''}" data-sort="Released_DESC" data-key="fs3">Mais novos</button>
          <button class="schip nav ${sFilt.free ? 'on' : ''}" data-ffree="1" data-key="fs4">Só grátis</button>
          <button class="schip nav ${sFilt.ctrl ? 'on' : ''}" data-fctrl="1" data-key="fs5">Só jogos com controle</button>
        </div>
        ${(cfg.storeRecent || []).length ? `<div class="schips">${cfg.storeRecent.map((t, i) => `<button class="schip nav" data-recent="${i}" data-key="rec${i}">↺ ${esc(t)}</button>`).join('')}</div>` : ''}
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
  SB().querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { sndOk(); sFilt.sort = b.dataset.sort; pageSearch(); setFocus(SB().querySelector(`[data-sort="${sFilt.sort}"]`), true); });
  const ff = SB().querySelector('[data-ffree]'); if (ff) ff.onclick = () => { sndOk(); sFilt.free = sFilt.free ? 0 : 1; pageSearch(); setFocus(SB().querySelector('[data-ffree]'), true); };
  const fc = SB().querySelector('[data-fctrl]'); if (fc) fc.onclick = () => { sndOk(); sFilt.ctrl = sFilt.ctrl ? 0 : 1; pageSearch(); setFocus(SB().querySelector('[data-fctrl]'), true); };
  SB().querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { sndOk(); sQuery = cfg.storeRecent[+b.dataset.recent]; pageSearch(); });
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
    cfg.storeRecent = [term, ...(cfg.storeRecent || []).filter(t => t.toLowerCase() !== term.toLowerCase())].slice(0, 6); save();
    const res = await ST.get('search', { term, start: 0, sort: sFilt.sort || undefined, free: sFilt.free || undefined, cat2: sFilt.ctrl ? 28 : undefined });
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

// ---------- Coleções, Epic grátis, recomendações ----------
const COLECOES = [
  { nome: 'Essenciais', opts: { sort: 'Reviews_DESC' } },
  { nome: 'Para o seu PC (leve)', opts: { tags: 492, sort: 'Reviews_DESC' } },
  { nome: 'Até R$ 20', opts: { maxprice: 20 } },
  { nome: 'Até R$ 50', opts: { maxprice: 50 } },
  { nome: 'Coop com amigos', opts: { cat2: 9 } },
  { nome: 'Funciona com controle', opts: { cat2: 28 } },
  { nome: 'Em português', opts: { lang: 'brazilian' } },
  { nome: 'Clássicos', opts: { sort: 'Reviews_DESC', maxprice: 50 } }
];
const fmtData = iso => { try { return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }); } catch (e) { return ''; } };
const faltaTxt = iso => {
  const ms = new Date(iso) - Date.now(); if (!(ms > 0)) return '';
  const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000);
  return d > 0 ? `faltam ${d} dia(s)` : h > 0 ? `faltam ${h} hora(s)` : 'acaba hoje';
};
async function epicRow(box) {
  if (!box) return;
  const list = await ST.get('epicfree').catch(() => null);
  if (!list || !list.length || !box.isConnected) return;
  box.innerHTML = `<h3 class="srowt">Grátis na Epic Games</h3><div class="srow">${list.map((g, i) => `
    <button class="scard epic nav" data-epic="${i}" data-key="epic${i}">
      <div class="simg"><img src="${esc(g.img || '')}" alt="" loading="lazy"><b class="sselo ${g.agora ? 'ok' : ''}">${g.agora ? 'Grátis agora' : 'Em breve'}</b></div>
      <div class="sname">${esc(g.name)}</div>
      <div class="sprice"><span>${g.agora ? 'Até ' + fmtData(g.fim) + (faltaTxt(g.fim) ? ' · ' + faltaTxt(g.fim) : '') : 'A partir de ' + fmtData(g.inicio)}</span></div></button>`).join('')}</div>`;
  box.querySelectorAll('[data-epic]').forEach(b => b.onclick = () => { sndOk(); ST.openWeb('web', list[+b.dataset.epic].url); toast('Pegue o jogo grátis na sua conta da Epic'); });
}
async function recoRow(box) {
  if (!box || !lib) return;
  const top = Object.entries(playtime || {}).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])
    .map(x => lib.games.find(g => g.id === x[0])).find(g => g && /^steam:/.test(g.id));
  if (!top) return;
  const det = await ST.get('app', top.id.slice(6)).catch(() => null);
  const tag = det && GENERO_TAG[String(det.genres || '').split(' · ')[0]];
  if (!tag || !box.isConnected) return;
  const r = await ST.get('browse', { start: 0, tags: tag, sort: 'Reviews_DESC' }).catch(() => null);
  const items = r && r.items.filter(x => !installedSteam(x.id)).slice(0, 12);
  if (!items || !items.length || !box.isConnected) return;
  box.innerHTML = row('Porque você joga ' + top.name, items);
  bindCards(box);
}
async function extraRows(box) {
  if (!box) return;
  const [pc, coop, barato] = await Promise.all([
    ST.get('browse', { start: 0, tags: 492, sort: 'Reviews_DESC' }).catch(() => null),
    ST.get('browse', { start: 0, cat2: 9 }).catch(() => null),
    ST.get('browse', { start: 0, maxprice: 20 }).catch(() => null)
  ]);
  if (!box.isConnected) return;
  box.innerHTML = row('Para o seu PC — leves e bem avaliados', pc && pc.items)
    + row('Para jogar com amigos (coop)', coop && coop.items)
    + row('Até R$ 20', barato && barato.items);
  bindCards(box);
}

// ---------- Categorias ----------
const CATEGORIAS = [
  ['Todos os jogos', {}], ['Ação', { tags: 19 }], ['Aventura', { tags: 25 }], ['RPG', { tags: 122 }],
  ['Corrida', { tags: 699 }], ['Esporte', { tags: 701 }], ['Estratégia', { tags: 9 }], ['Simulação', { tags: 599 }],
  ['Indie', { tags: 492 }], ['Terror', { tags: 1667 }], ['Mundo aberto', { tags: 1695 }], ['Tiro (FPS)', { tags: 1774 }],
  ['Funciona com controle', { cat2: 28 }], ['Coop com amigos', { cat2: 9 }],
  ['Até R$ 20', { maxprice: 20 }], ['Até R$ 50', { maxprice: 50 }], ['Em português', { lang: 'brazilian' }],
  ['Melhor avaliados', { sort: 'Reviews_DESC' }], ['Mais baratos', { sort: 'Price_ASC' }]
];
function pageCats() {
  SB().innerHTML = `<h3 class="srowt">Categorias</h3><div class="scats">${CATEGORIAS.map((c, i) =>
    `<button class="scat-card nav" data-cat="${i}" data-key="cat${i}">${esc(c[0])}</button>`).join('')}</div>`;
  SB().querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    sndOk(); const c = CATEGORIAS[+b.dataset.cat]; go('browse', { nome: c[0], opts: c[1] });
  });
}

// ---------- Ofertas ----------
async function pageDeals() {
  loading();
  const [r, epic] = await Promise.all([
    ST.get('browse', { start: 0, deals: 1, sort: 'Discount_DESC' }).catch(() => null),
    ST.get('epicfree').catch(() => null)
  ]);
  if (!r && !epic) return offline();
  const items = (r && r.items) || [];
  sBrowse = { opts: { deals: 1, sort: 'Discount_DESC' }, start: items.length, items, total: (r && r.total) || items.length, title: 'Ofertas' };
  SB().innerHTML = `<div id="sEpicDeals"></div>
    <h3 class="srowt">Maiores descontos <small class="muted">${sBrowse.total.toLocaleString('pt-BR')} jogos em oferta</small></h3>
    <div class="sgrid" id="sAll">${items.map(card).join('')}</div>
    <div class="smore"><button class="pill nav" id="sMore" data-key="more">Carregar mais</button></div>`;
  bindCards(SB());
  const m = $('sMore'); m.onclick = moreBrowse; m.hidden = sBrowse.start >= sBrowse.total;
  epicRow($('sEpicDeals'));
}

// ---------- Lista de desejos (dentro da loja) ----------
async function pageWish() {
  if (!Array.isArray(cfg.wishlist)) cfg.wishlist = [];
  if (!cfg.wishlist.length) {
    SB().innerHTML = emptyHtml(ICON.store, 'Lista de desejos vazia',
      'Abra um jogo e aperte X (ou o botão Lista de desejos) pra guardar aqui. Eu aviso se o preço cair ou se o lançamento chegar.',
      '<button class="pill nav" id="wishGo">Ver a vitrine</button>');
    $('wishGo').onclick = () => { sndOk(); sHist = []; showStore('home', null, true); };
    setFocus($('wishGo'), true);
    return;
  }
  SB().innerHTML = `<h3 class="srowt">Lista de desejos <small class="muted">aviso se o preço cair</small></h3>
    <div class="swish">${cfg.wishlist.map(w => {
      const id = String(w.id).replace(/^steam:/, '');
      return `<div class="swish-item">
        <button class="scard nav" data-gid="${esc(id)}" data-key="g${esc(id)}">
          <div class="simg vert"><img src="${capsule(id)}" alt="" data-fb="" loading="lazy"></div>
          <div class="sname">${esc(w.nome || id)}</div>
          <div class="sprice"><span>${w.ultimoPreco != null ? 'R$ ' + (w.ultimoPreco / 100).toFixed(2).replace('.', ',') : 'conferindo preço...'}</span>${w.precoAlvo != null ? `<span class="muted">alvo R$ ${(w.precoAlvo / 100).toFixed(2).replace('.', ',')}</span>` : ''}</div>
        </button>
        <div class="swish-btns">
          <button class="round nav" data-alvo="${esc(w.id)}" data-key="alvo${esc(id)}">Preço alvo</button>
          <button class="round nav" data-rem="${esc(w.id)}" data-key="rem${esc(id)}">Remover</button>
        </div></div>`;
    }).join('')}</div>`;
  bindCards(SB());
  SB().querySelectorAll('[data-rem]').forEach(b => b.onclick = () => {
    sndOk(); cfg.wishlist = cfg.wishlist.filter(w => w.id !== b.dataset.rem); save(); toast('Saiu da lista de desejos'); pageWish();
  });
  SB().querySelectorAll('[data-alvo]').forEach(b => b.onclick = async () => {
    sndOk();
    const w = cfg.wishlist.find(x => x.id === b.dataset.alvo); if (!w) return;
    const v = await askText('Preço alvo em reais (ex.: 29,90). Vazio = sem alvo', w.precoAlvo != null ? (w.precoAlvo / 100).toFixed(2).replace('.', ',') : '');
    if (v == null) return;
    const n = parseFloat(String(v).replace(/[^\d.,]/g, '').replace(',', '.'));
    w.precoAlvo = isFinite(n) && n > 0 ? Math.round(n * 100) : null;
    save(); toast(w.precoAlvo ? 'Aviso quando chegar a R$ ' + (w.precoAlvo / 100).toFixed(2).replace('.', ',') : 'Preço alvo removido');
    pageWish();
  });
}

// ---------- Minha biblioteca (na loja) ----------
function pageLibrary() {
  const games = (lib && lib.games) || [];
  if (!games.length) {
    SB().innerHTML = emptyHtml(ICON.store, 'Nenhum jogo instalado ainda', 'Quando você instalar um jogo, ele aparece aqui pra jogar, atualizar ou desinstalar.',
      '<button class="pill nav" id="libGo">Ver a vitrine</button>');
    $('libGo').onclick = () => { sndOk(); sHist = []; showStore('home', null, true); };
    setFocus($('libGo'), true);
    return;
  }
  SB().innerHTML = `<h3 class="srowt">Minha biblioteca <small class="muted">${games.length} jogo(s) neste PC</small></h3>
    <div class="sgrid">${games.map((g, i) => `
      <div class="slib-item">
        <button class="scard nav" data-lib="${i}" data-key="lib${i}">
          <div class="simg vert">${g.art ? `<img src="${esc(g.art)}" alt="" loading="lazy">` : `<span class="slib-letra">${esc((g.name || '?')[0])}</span>`}<b class="sselo ok">Pronto pra jogar</b></div>
          <div class="sname">${esc(g.name)}</div>
          <div class="sprice"><span>${g.emu ? esc(g.sistema || 'Emulador') : /^steam:/.test(g.id) ? 'Steam' : /^epic:/.test(g.id) ? 'Epic Games' : 'Neste PC'}</span></div>
        </button>
        <div class="swish-btns">
          ${/^steam:/.test(g.id) ? `<button class="round nav" data-libstore="${i}" data-key="libs${i}">Página na loja</button>
          <button class="round nav" data-libun="${i}" data-key="libu${i}">Desinstalar</button>` : ''}
        </div>
      </div>`).join('')}</div>`;
  SB().querySelectorAll('[data-lib]').forEach(b => b.onclick = () => { sndOk(); launch(games[+b.dataset.lib]); });
  SB().querySelectorAll('[data-libstore]').forEach(b => b.onclick = () => { sndOk(); go('game', games[+b.dataset.libstore].id.slice(6)); });
  SB().querySelectorAll('[data-libun]').forEach(b => b.onclick = () => {
    const g = games[+b.dataset.libun]; sndOk();
    modal('Desinstalar ' + g.name + '?', 'O jogo sai do PC, mas continua na sua conta da Steam pra baixar de novo quando quiser.',
      [{ label: 'Desinstalar', danger: true, fn: async () => { const r = await S.uninstall(g); toast(r === 'erro' ? 'Não deu pra desinstalar agora' : 'Desinstalando pela Steam...'); } },
       { label: 'Cancelar' }]);
  });
}

// X na loja: entra/sai da lista de desejos (jogo focado ou página aberta)
function storeWishToggle() {
  if (!Array.isArray(cfg.wishlist)) cfg.wishlist = [];
  let id = null, nome = '';
  if (sPage === 'game' && sGame) { id = sGame.id; nome = sGame.name; }
  else if (focused && focused.dataset && focused.dataset.gid) {
    id = focused.dataset.gid;
    const n = focused.querySelector('.sname'); nome = n ? n.textContent : '';
  }
  if (!id) return;
  const wid = 'steam:' + id;
  const i = cfg.wishlist.findIndex(w => w.id === wid);
  if (i >= 0) { cfg.wishlist.splice(i, 1); toast((nome || 'Jogo') + ' saiu da lista de desejos'); }
  else { cfg.wishlist.push({ id: wid, nome, precoAlvo: null, ultimoPreco: null }); toast((nome || 'Jogo') + ' entrou na lista de desejos. Aviso se o preço cair'); }
  save(); sndOk();
  if (sPage === 'game') gameButtons();
  if (sPage === 'wish') pageWish();
}
