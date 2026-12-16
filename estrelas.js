// ===================== Estrelas e Constelações do StarkOS =====================
// Cada conquista é uma estrela (Branca, Azul, Dourada, Supernova).
// Cada jogo tem a sua constelação. O perfil do jogador vira uma Galáxia que sobe de nível.
const { BrowserWindow, net, screen, ipcMain, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');

const TIERS = {
  branca: { pts: 10, nome: 'Estrela Branca' },
  azul: { pts: 25, nome: 'Estrela Azul' },
  dourada: { pts: 50, nome: 'Estrela Dourada' },
  supernova: { pts: 100, nome: 'Supernova' }
};
const GAME_DEFS = [
  { k: 'primeira', n: 'Primeiro brilho', d: 'Abriu o jogo pela primeira vez no StarkOS', t: 'branca', ok: g => g.launches >= 1 },
  { k: '1h', n: 'Aquecendo', d: 'Jogou 1 hora', t: 'branca', ok: g => g.time >= 3600 },
  { k: '5dias', n: 'Companheiro', d: 'Jogou em 5 dias diferentes', t: 'azul', ok: g => (g.days || []).length >= 5 },
  { k: '10h', n: 'Dedicado', d: 'Jogou 10 horas', t: 'azul', ok: g => g.time >= 36000 },
  { k: 'maratona', n: 'Maratona', d: 'Jogou 3 horas seguidas', t: 'azul', ok: g => g.best >= 10800 },
  { k: '50h', n: 'Viciado', d: 'Jogou 50 horas', t: 'dourada', ok: g => g.time >= 180000 },
  { k: '100h', n: 'Lenda', d: 'Jogou 100 horas', t: 'supernova', ok: g => g.time >= 360000 }
];
const OS_DEFS = [
  { k: 'boasvindas', n: 'Primeira luz', d: 'Ligou o StarkOS pela primeira vez', t: 'branca', ok: s => true },
  { k: 'captura', n: 'Clique!', d: 'Tirou a primeira captura de tela', t: 'branca', ok: s => s.ev.shot },
  { k: 'video', n: 'Diretor', d: 'Gravou o primeiro vídeo', t: 'branca', ok: s => s.ev.video },
  { k: 'corte', n: 'Editor', d: 'Cortou um vídeo na Galeria', t: 'azul', ok: s => s.ev.cut },
  { k: 'fundo', n: 'Do meu jeito', d: 'Trocou o papel de parede', t: 'branca', ok: s => s.ev.wallpaper },
  { k: 'perfil', n: 'Rosto novo', d: 'Colocou uma foto no perfil', t: 'branca', ok: s => s.ev.photo },
  { k: 'teclado', n: 'Escritor', d: 'Usou o teclado na tela', t: 'branca', ok: s => s.ev.kbd },
  { k: 'loja', n: 'Primeira compra', d: 'Baixou algo pela Stark Store', t: 'branca', ok: s => s.ev.store },
  { k: 'steam', n: 'Conectado', d: 'Entrou com a conta da Steam', t: 'branca', ok: s => !!s.steam },
  { k: 'noite', n: 'Coruja', d: 'Jogou de madrugada', t: 'azul', ok: s => s.ev.night },
  { k: 'fds', n: 'Fim de semana gamer', d: 'Jogou no sábado e no domingo', t: 'azul', ok: s => s.ev.weekend },
  { k: '5jogos', n: 'Explorador', d: 'Jogou 5 jogos diferentes', t: 'azul', ok: s => Object.keys(s.games).length >= 5 },
  { k: '7dias', n: 'Fiel', d: 'Usou o StarkOS 7 dias seguidos', t: 'dourada', ok: s => streak(s.days) >= 7 },
  { k: '20jogos', n: 'Colecionador', d: 'Jogou 20 jogos diferentes', t: 'dourada', ok: s => Object.keys(s.games).length >= 20 }
];
const LEVELS = [[1, 'Nebulosa'], [5, 'Sistema Solar'], [10, 'Galáxia'], [20, 'Aglomerado'], [40, 'Universo']];

let C, S, file, popWin = null, popQueue = [], popBusy = false;
const today = () => new Date().toISOString().slice(0, 10);
function streak(days) {
  const set = new Set(days || []); let n = 0, d = new Date();
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function save() { try { fs.writeFileSync(file, JSON.stringify(S)); } catch (e) {} }
function load() {
  try { S = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { S = null; }
  S = Object.assign({ unlocked: {}, games: {}, ev: {}, days: [], steam: null, steamCache: {}, seeded: {} }, S || {});
}
function points() {
  let p = 0;
  for (const k in S.unlocked) p += (TIERS[S.unlocked[k].t] || TIERS.branca).pts;
  return p;
}
function level() {
  const p = points(), lv = Math.floor(p / 100) + 1;
  const name = LEVELS.filter(x => lv >= x[0]).pop()[1];
  return { points: p, level: lv, name, into: p % 100, need: 100 };
}

// ---------- aviso animado embaixo da tela ----------
function prefs() { try { return (C && C.prefs && C.prefs()) || {}; } catch (e) { return {}; } }
function popup(o) {
  const pf = prefs();
  if (pf.avisos === false) return; // estrela acende igual, só não aparece o aviso
  popQueue.push(Object.assign({}, o, { som: pf.sons !== false, reduzir: !!pf.reduzir }));
  nextPop();
}
function popupNivel(antes, depois) {
  if (!depois || depois.level <= (antes ? antes.level : 1)) return;
  popup({ kind: 'nivel', t: 'dourada', tierName: 'Você subiu de nível', name: 'Nível ' + depois.level + ' · ' + depois.name,
    desc: depois.points + ' pontos de estrela', points: depois.points, level: depois.level,
    levelName: depois.name, into: depois.into, need: depois.need });
}
function nextPop() {
  if (popBusy || !popQueue.length) return;
  popBusy = true;
  const o = popQueue.shift();
  try {
    const b = screen.getPrimaryDisplay().bounds, w = 620, h = 190;
    if (!popWin || popWin.isDestroyed()) {
      popWin = new BrowserWindow({ x: b.x + Math.round((b.width - w) / 2), y: b.y + b.height - h - 40, width: w, height: h, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'preload.js') } });
      popWin.setAlwaysOnTop(true, 'screen-saver'); popWin.setIgnoreMouseEvents(true);
      popWin.loadFile(path.join(__dirname, 'src', 'estrela.html'));
    }
    o.dur = o.kind === 'nivel' || o.t === 'supernova' || o.complete ? 6500 : 5200;
    const go = () => { popWin.webContents.send('estrela', o); popWin.showInactive(); };
    if (popWin.webContents.isLoading()) popWin.webContents.once('did-finish-load', go); else go();
    const dur = o.dur;
    setTimeout(() => { if (popWin && !popWin.isDestroyed()) popWin.hide(); popBusy = false; setTimeout(nextPop, 400); }, dur);
  } catch (e) { popBusy = false; }
}

// ---------- liberar estrelas ----------
function unlock(key, def, extra, silent) {
  if (S.unlocked[key]) return false;
  const antes = level();
  S.unlocked[key] = { t: def.t, at: Date.now() };
  if (!silent) {
    popup(Object.assign({ kind: 'estrela', name: def.n, desc: def.d, t: def.t, tierName: TIERS[def.t].nome, points: TIERS[def.t].pts }, extra || {}));
    popupNivel(antes, level());
  }
  C.toRenderer('ach-changed');
  return true;
}
function gameList(id) {
  const g = S.games[id]; if (!g) return [];
  const list = GAME_DEFS.map(d => ({ key: `game:${id}:${d.k}`, name: d.n, desc: d.d, tier: d.t, src: 'starkos' }));
  const sc = id.startsWith('steam:') && S.steamCache[id.slice(6)];
  if (sc) for (const a of sc.list) list.push({ key: `steam:${id.slice(6)}:${a.api}`, name: a.name, desc: a.desc, tier: a.tier, icon: a.icon, rarity: a.pct, src: 'steam' });
  for (const x of list) { const u = S.unlocked[x.key]; x.unlocked = !!u; x.at = u ? u.at : null; }
  return list;
}
function checkAll() {
  for (const id in S.games) {
    const g = S.games[id];
    for (const d of GAME_DEFS) if (d.ok(g)) unlock(`game:${id}:${d.k}`, d, { game: g.name, gameId: id });
    checkComplete(id);
  }
  for (const d of OS_DEFS) if (d.ok(S)) unlock(`os:${d.k}`, d, { game: 'StarkOS' });
  const os = OS_DEFS.every(d => S.unlocked[`os:${d.k}`]);
  if (os && !S.unlocked['const:starkos']) { const antes = level(); S.unlocked['const:starkos'] = { t: 'supernova', at: Date.now() }; popup({ kind: 'estrela', complete: true, name: 'Constelação StarkOS completa', desc: 'Você acendeu todas as estrelas do StarkOS', t: 'supernova', tierName: 'Constelação completa', points: 100 }); popupNivel(antes, level()); }
  save();
}
function checkComplete(id) {
  const list = gameList(id);
  if (list.length && list.every(x => x.unlocked) && !S.unlocked['const:' + id]) {
    const antes = level();
    S.unlocked['const:' + id] = { t: 'supernova', at: Date.now() };
    popup({ kind: 'estrela', complete: true, name: 'Constelação completa', desc: (S.games[id] || {}).name || '', game: (S.games[id] || {}).name, t: 'supernova', tierName: 'Constelação completa', points: 100 });
    popupNivel(antes, level());
  }
}

// ---------- Steam: conquistas de verdade dos jogos ----------
const tag = (x, t) => { const m = x.match(new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>')); return m ? m[1].trim() : ''; };
async function fetchSteam(appid, force, maxAge) {
  if (!S.steam) return null;
  const c = S.steamCache[appid];
  if (c && !force && Date.now() - c.at < (maxAge || 10 * 60000)) return c;
  try {
    const r = await net.fetch(`https://steamcommunity.com/profiles/${S.steam.sid}/stats/${appid}/achievements/?xml=1&l=portuguese`);
    const x = await r.text();
    if (!/<achievements>/.test(x)) { S.steamCache[appid] = { at: Date.now(), list: [], priv: /private/i.test(x) }; return S.steamCache[appid]; }
    let pct = {};
    try {
      const p = await (await net.fetch(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${appid}`)).json();
      for (const a of p.achievementpercentages.achievements) pct[a.name] = +a.percent;
    } catch (e) {}
    const list = [];
    for (const m of x.matchAll(/<achievement closed="(\d)">([\s\S]*?)<\/achievement>/g)) {
      const b = m[2], api = tag(b, 'apiname'), p = pct[api] != null ? pct[api] : pct[api.toLowerCase()];
      const tier = p == null ? 'azul' : p >= 50 ? 'branca' : p >= 20 ? 'azul' : p >= 5 ? 'dourada' : 'supernova';
      list.push({ api, name: tag(b, 'name'), desc: tag(b, 'description'), icon: tag(b, 'iconClosed'), closed: m[1] === '1', when: +tag(b, 'unlockTimestamp') || 0, tier, pct: p });
    }
    S.steamCache[appid] = { at: Date.now(), list };
    // na primeira vez, só marca as que já tinha (sem encher a tela de avisos)
    const first = !S.seeded[appid]; S.seeded[appid] = true;
    const id = 'steam:' + appid, gname = (S.games[id] || {}).name;
    for (const a of list) if (a.closed) unlock(`steam:${appid}:${a.api}`, { n: a.name, d: a.desc, t: a.tier }, { game: gname, gameId: id, icon: a.icon, rarity: a.pct }, first);
    if (S.games[id]) checkComplete(id);
    save();
    return S.steamCache[appid];
  } catch (e) { return c || null; }
}

// ---------- entrar com a Steam (página oficial da Steam; o StarkOS nunca vê a senha) ----------
const RETURN = 'https://starkos.app/steam-login';
function steamLogin() {
  return new Promise(resolve => {
    const q = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.return_to': RETURN, 'openid.realm': 'https://starkos.app',
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select', 'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });
    const w = new BrowserWindow({ fullscreen: true, frame: false, backgroundColor: '#171a21', webPreferences: { partition: C.partition() } });
    w.setMenu(null);
    let done = false;
    const finish = r => { if (done) return; done = true; C.sendCmd('mousemode|off'); try { w.destroy(); } catch (e) {} C.front(); resolve(r); };
    const check = async (e, url) => {
      if (!url.startsWith(RETURN)) return;
      e.preventDefault();
      try {
        const params = new URL(url).searchParams;
        const v = new URLSearchParams(params); v.set('openid.mode', 'check_authentication');
        const ok = await (await net.fetch('https://steamcommunity.com/openid/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: v.toString() })).text();
        const sid = ((params.get('openid.claimed_id') || '').match(/\/id\/(\d+)$/) || [])[1];
        if (!/is_valid\s*:\s*true/.test(ok) || !sid) return finish(null);
        const px = await (await net.fetch(`https://steamcommunity.com/profiles/${sid}/?xml=1`)).text();
        S.steam = { sid, name: tag(px, 'steamID') || 'Steam', avatar: tag(px, 'avatarFull') || '' };
        S.steamCache = {}; S.seeded = {};
        checkAll(); save();
        finish(S.steam);
      } catch (er) { finish(null); }
    };
    w.webContents.on('will-redirect', check);
    w.webContents.on('will-navigate', check);
    w.on('focus', () => C.sendCmd('mousemode|on'));
    w.on('closed', () => finish(null));
    w.loadURL('https://steamcommunity.com/openid/login?' + q.toString());
  });
}

// ---------- tempo de jogo (chamado a cada 30 s) ----------
let sess = { id: null, s: 0 };
function tick(g) {
  const d = today();
  if (!S.days.includes(d)) { S.days.push(d); S.days = S.days.slice(-400); }
  if (!g || !g.game || !g.id) { sess = { id: null, s: 0 }; checkAll(); return; }
  const x = S.games[g.id] = S.games[g.id] || { name: g.title, launches: 0, time: 0, best: 0, days: [] };
  if (g.title) x.name = g.title;
  x.time += 30;
  sess = sess.id === g.id ? { id: g.id, s: sess.s + 30 } : { id: g.id, s: 30 };
  x.best = Math.max(x.best || 0, sess.s);
  if (!x.days.includes(d)) x.days.push(d);
  const now = new Date(), h = now.getHours(), wd = now.getDay();
  if (h < 5) S.ev.night = true;
  if (wd === 6) S.ev.sat = d;
  if (wd === 0 && S.ev.sat) { const sat = new Date(now); sat.setDate(sat.getDate() - 1); if (S.ev.sat === sat.toISOString().slice(0, 10)) S.ev.weekend = true; }
  checkAll();
  if (g.id.startsWith('steam:') && Date.now() - (S.steamCache[g.id.slice(6)] || { at: 0 }).at > 90000) fetchSteam(g.id.slice(6), true);
}
function launched(item) {
  if (!item || !item.id) return;
  const x = S.games[item.id] = S.games[item.id] || { name: item.name, launches: 0, time: 0, best: 0, days: [] };
  x.name = item.name; x.launches++;
  checkAll();
}
function event(name) { if (!S.ev[name]) { S.ev[name] = true; checkAll(); } }

function summary() {
  const games = {};
  for (const id in S.games) {
    const l = gameList(id), u = l.filter(x => x.unlocked).length;
    games[id] = { name: S.games[id].name, total: l.length, unlocked: u, time: S.games[id].time, complete: !!S.unlocked['const:' + id] };
  }
  const os = OS_DEFS.map(d => ({ key: 'os:' + d.k, name: d.n, desc: d.d, tier: d.t, unlocked: !!S.unlocked['os:' + d.k], at: (S.unlocked['os:' + d.k] || {}).at }));
  return { level: level(), steam: S.steam, games, os };
}

// ---------- perfil e amigos (usando a conta da Steam que o jogador conectou) ----------
const web = () => session.fromPartition(C.partition());
async function getText(url) {
  try { const r = await web().fetch(url, { headers: { 'Accept-Language': 'pt-BR' } }); return await r.text(); }
  catch (e) { try { return await (await net.fetch(url)).text(); } catch (er) { return ''; } }
}
const clean = t => String(t || '').replace(/<br\s*\/?>/gi, ' · ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
async function refreshProfile() {
  if (!S.steam) return null;
  const px = await getText(`https://steamcommunity.com/profiles/${S.steam.sid}/?xml=1`);
  const av = tag(px, 'avatarFull'), nm = tag(px, 'steamID');
  if (av && av !== S.steam.avatar) { if (S.steam.avatar) event('photo'); S.steam.avatar = av; }
  if (nm) S.steam.name = nm;
  save(); C.toRenderer('ach-changed');
  return S.steam;
}
async function friends() {
  if (!S.steam) return null;
  const h = await getText(`https://steamcommunity.com/profiles/${S.steam.sid}/friends/?l=portuguese`);
  const out = [];
  const re = /<div class="selectable[^"]*friend_block_v2 persona ([\w-]+)"[^>]*data-steamid="(\d+)"[\s\S]*?<img src="([^"]+)"[\s\S]*?<div class="friend_block_content">([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(h))) {
    const content = m[4], name = clean(content.split(/<br/i)[0]);
    const small = clean((content.match(/friend_small_text">([\s\S]*?)<\/span>/) || [])[1]);
    const st = m[1].includes('in-game') ? 'jogando' : m[1].includes('online') ? 'online' : 'offline';
    const game = st === 'jogando' ? small.replace(/^(In-Game|Em jogo|Jogando)\s*·?\s*/i, '') : '';
    out.push({ id: m[2], name, avatar: m[3].replace('_medium', '_full'), state: st, text: st === 'jogando' ? game : small });
  }
  return { list: out, priv: !out.length && /private|privad/i.test(h) };
}
async function friend(id) {
  const [x, html, shots] = await Promise.all([
    getText(`https://steamcommunity.com/profiles/${id}/?xml=1&l=portuguese`),
    getText(`https://steamcommunity.com/profiles/${id}/?l=portuguese`),
    getText(`https://steamcommunity.com/profiles/${id}/screenshots/?appid=0&sort=newestfirst&browsefilter=myfiles&view=grid&l=portuguese`)
  ]);
  const games = [];
  for (const g of x.matchAll(/<mostPlayedGame>([\s\S]*?)<\/mostPlayedGame>/g)) games.push({ name: tag(g[1], 'gameName'), logo: tag(g[1], 'gameLogo'), recent: tag(g[1], 'hoursPlayed'), total: tag(g[1], 'hoursOnRecord') });
  const pics = [...shots.matchAll(/(?:imgWallItem[\s\S]*?url\('|apphub_CardContentPreviewImage" src=")([^'"]+)/g)].map(m => m[1]).slice(0, 12);
  return {
    id, name: tag(x, 'steamID'), avatar: tag(x, 'avatarFull'), online: tag(x, 'onlineState'), status: clean(tag(x, 'stateMessage')),
    since: tag(x, 'memberSince'), summary: clean(tag(x, 'summary')).slice(0, 400), location: clean(tag(x, 'location')),
    level: +((html.match(/friendPlayerLevelNum">(\d+)/) || [])[1] || 0), games, pics, priv: tag(x, 'privacyState') !== 'public'
  };
}

const fetching = {};
function reload() { file = path.join(C.ud(), 'estrelas.json'); load(); }
function init(ctx) {
  C = ctx; file = path.join(ctx.ud(), 'estrelas.json'); load(); checkAll();
  ipcMain.handle('ach:get', () => summary());
  ipcMain.handle('ach:game', async (e, id, name) => {
    if (!S.games[id]) S.games[id] = { name: name || id, launches: 0, time: 0, best: 0, days: [] };
    let priv = false;
    // na tela inicial as conquistas da Steam são buscadas de novo a cada minuto (sem segurar a resposta)
    if (id.startsWith('steam:') && S.steam) {
      const c = S.steamCache[id.slice(6)];
      if (c) { priv = !!c.priv; if (Date.now() - c.at > 60000 && !fetching[id]) { fetching[id] = true; fetchSteam(id.slice(6), false, 60000).finally(() => { fetching[id] = false; }); } }
      else { const c2 = await fetchSteam(id.slice(6)); priv = !!(c2 && c2.priv); }
    }
    const l = gameList(id);
    return { id, name: S.games[id].name, list: l, unlocked: l.filter(x => x.unlocked).length, time: S.games[id].time, best: S.games[id].best, launches: S.games[id].launches, days: (S.games[id].days || []).length, steam: !!S.steam, priv, complete: !!S.unlocked['const:' + id] };
  });
  ipcMain.handle('ach:event', (e, n) => event(n));
  ipcMain.handle('ach:steamLogin', () => steamLogin());
  ipcMain.handle('ach:steamLogout', () => { S.steam = null; S.steamCache = {}; save(); return true; });
  ipcMain.handle('ach:epic', () => shell.openExternal('com.epicgames.launcher://library'));
  ipcMain.handle('steam:friends', () => friends());
  ipcMain.handle('steam:friend', (e, id) => friend(id));
  ipcMain.handle('steam:editAvatar', () => { if (S.steam) ctx.openWeb('steamedit', 'https://steamcommunity.com/my/edit/avatar'); });
  if (S.steam) setTimeout(refreshProfile, 8000);
}

module.exports = { init, reload, tick, launched, event, refreshProfile };
