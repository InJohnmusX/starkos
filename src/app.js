// erros da tela do StarkOS: o próprio StarkOS percebe e salva o relatório
window.addEventListener('error', e => { try { window.stark.problem('Erro na tela do StarkOS', (e.message || '') + ' ' + (e.filename || '') + ':' + (e.lineno || '')); } catch (er) {} });
window.addEventListener('unhandledrejection', e => { try { window.stark.problem('Erro na tela do StarkOS', String(e.reason && e.reason.stack || e.reason)); } catch (er) {} });
// ===================== StarkOS - tela inicial =====================
const $ = id => document.getElementById(id);
const S = window.stark;
const ST = window.starkStore;
const COLORS = ['#7b3fe4', '#0f7bdc', '#e09b1a', '#c0392b', '#1f8a5b', '#d6336c', '#24345e', '#5c3bd1', '#0b8f9a', '#b8572a'];
const colorOf = name => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MAX_TILES = 8; // + a loja e a biblioteca = 10 blocos no total
const GALERIA = { id: 'galeria', name: 'Galeria', kind: 'app', launch: { type: 'internal', value: 'galeria' }, art: 'galeria-icon.png' };
const TVAPPS = [
  { id: 'web:twitch', name: 'Twitch', kind: 'app', launch: { type: 'webapp', value: 'twitch' }, iconUrl: 'https://www.google.com/s2/favicons?domain=twitch.tv&sz=256' },
  { id: 'web:plutotv', name: 'Pluto TV', kind: 'app', launch: { type: 'webapp', value: 'plutotv' }, iconUrl: 'https://www.google.com/s2/favicons?domain=pluto.tv&sz=256' },
  { id: 'web:ytmusic', name: 'YouTube Music', kind: 'app', launch: { type: 'webapp', value: 'ytmusic' }, iconUrl: 'https://www.google.com/s2/favicons?domain=music.youtube.com&sz=256' },
  { id: 'web:kick', name: 'Kick', kind: 'app', launch: { type: 'webapp', value: 'kick' }, iconUrl: 'https://www.google.com/s2/favicons?domain=kick.com&sz=256' }
];
const CLOUD = [
  { id: 'web:xcloud', name: 'Xbox Cloud Gaming', kind: 'app', launch: { type: 'webapp', value: 'xcloud' }, iconUrl: 'https://www.google.com/s2/favicons?domain=xbox.com&sz=256' },
  { id: 'web:gfn', name: 'GeForce NOW', kind: 'app', launch: { type: 'webapp', value: 'gfn' }, iconUrl: 'https://www.google.com/s2/favicons?domain=nvidia.com&sz=256' },
  { id: 'web:luna', name: 'Amazon Luna', kind: 'app', launch: { type: 'webapp', value: 'luna' }, iconUrl: 'https://www.google.com/s2/favicons?domain=luna.amazon.com&sz=256' }
];
TVAPPS.push(...CLOUD);
const YOUTUBE = { id: 'web:youtube', name: 'YouTube', kind: 'app', launch: { type: 'webapp', value: 'youtube' }, iconUrl: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=256' };

let cfg = { v: 2, pinned: [], lastPlayed: {}, sounds: true, wallpaper: null, hidden: [], liveBg: true, avisos: true, silenciarJogoFundo: true };
let lib = null;           // { games, apps } achados no PC
let view = 'jogos';       // jogos | apps | biblioteca | downloads | store
let sel = 1;              // bloco escolhido (0 = Stark Store, último = Biblioteca)
let focused = null;
let padType = 'xbox';
let modalOpen = false;
let running = { game: false };
let lastInput = 'mouse';
let dls = [];
let playtime = {};
const fmtT = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min`; };

const save = () => S.setConfig(cfg);
// IPCs novos (diagnóstico/atualização/jogos abertos) chegam pelo preload quando existirem;
// sem eles a tela usa o que já tem e não quebra. Nomes: diag:info, diag:copy, update:notes, games:open.
async function callOpt(names, channel, ...args) {
  for (const n of names) { try { if (typeof S[n] === 'function') return await S[n](...args); } catch (e) { return null; } }
  try { if (typeof S.invoke === 'function') return await S.invoke(channel, ...args); } catch (e) {}
  try { if (typeof S.call === 'function') return await S.call(channel, ...args); } catch (e) {}
  return null;
}
const shade = (hex, f) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return hex || '#16306b'; const n = parseInt(m[1], 16); const c = v => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(n >> 16)},${c(n >> 8 & 255)},${c(n & 255)})`; };
const gradOf = cor => `radial-gradient(120% 140% at 85% 0%, ${shade(cor, 1.25)} 0%, transparent 55%), linear-gradient(135deg, ${shade(cor, 0.85)}, ${shade(cor, 0.32)} 72%)`;
const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/></svg>',
  shot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2.5h5L16 6"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M6.5 10L12 15.5 17.5 10"/><path d="M4 20h16"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17.5" cy="9" r="2.6"/><path d="M16 15.2c2.6.2 4.4 1.7 5 4.3"/></svg>',
  store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 7l1.2-3h13.6L20 7c0 2-1.6 3.5-3.5 3.5-1.4 0-2.6-.8-3.2-2-.6 1.2-1.8 2-3.3 2S7.2 9.7 6.6 8.5c-.6 1.2-1.8 2-3.1 2C5.6 10.5 4 9 4 7z"/><path d="M5.5 12.5V21h13v-8.5"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 4L2.8 20h18.4z" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.4v.1"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>',
  pad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 7h12a4 4 0 0 1 4 4v3a3 3 0 0 1-5 2l-2-2H9l-2 2a3 3 0 0 1-5-2v-3a4 4 0 0 1 4-4z"/><path d="M7.5 10.5v3M6 12h3" stroke-linecap="round"/><circle cx="16" cy="10.8" r=".6" fill="currentColor"/><circle cx="18" cy="13" r=".6" fill="currentColor"/></svg>',
  kb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.1M10 10h.1M14 10h.1M18 10h.1M6 14h.1M18 14h.1M9 14h6" stroke-linecap="round"/></svg>'
};
const emptyHtml = (ico, titulo, texto, btn) => `<div class="empty"><div class="emptyico">${ico}</div><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>${btn || ''}</div>`;
const skelGrid = n => `<div class="skelgrid" aria-hidden="true">${'<div class="skelcard"><i></i><span></span></div>'.repeat(n || 8)}</div>`;
const skelRows = n => `<div class="skelrows" aria-hidden="true">${'<div class="skelrow"><i></i><div><span></span><span class="curto"></span></div></div>'.repeat(n || 4)}</div>`;
// jogos abertos (Quick Resume): evento/IPC 'games:open' quando existir; sem ele, vale o jogo atual (running)
let openIds = new Set(), openNames = new Set();
const normName = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function isOpen(it) { return !!it && ((running.game && running.id === it.id) || openIds.has(it.id) || openNames.has(normName(it.name))); }
function setOpenGames(payload) {
  const list = Array.isArray(payload) ? payload : payload && (payload.games || payload.open || payload.ids || payload.list) || [];
  openIds = new Set(); openNames = new Set();
  for (const g of list) {
    if (!g) continue;
    if (typeof g === 'string') { openIds.add(g); openNames.add(normName(g)); }
    else { if (g.id) openIds.add(g.id); const n = g.name || g.title; if (n) openNames.add(normName(n)); }
  }
  tilesSig = '';
  renderTiles(); renderActivity(true);
  if (view === 'apps' || view === 'biblioteca') renderGrid();
  else if (view === 'jogo' && gamePageIt) renderGamePage(gamePageIt, true);
}
try { if (typeof S.onGamesOpen === 'function') S.onGamesOpen(setOpenGames); } catch (e) {}
try { if (typeof S.onOpenGames === 'function') S.onOpenGames(setOpenGames); } catch (e) {}
try { if (typeof S.on === 'function') S.on('games:open', setOpenGames); } catch (e) {}


// ===================== Sons =====================
let ac = null;
function beep(freqs, dur, vol, type) {
  if (!cfg.sounds) return;
  try {
    ac = ac || new AudioContext();
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freqs[0], t);
    if (freqs[1]) o.frequency.exponentialRampToValueAtTime(freqs[1], t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) {}
}
const sndMove = () => beep([1250], 0.05, 0.12, 'triangle');
const sndOk = () => beep([700, 1300], 0.12, 0.18);
const sndBack = () => beep([700, 380], 0.12, 0.16);
const sndMenu = () => beep([500, 800], 0.1, 0.16);

// ===================== Relógio e internet =====================
function tick() {
  $('clock').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('netIcon').classList.toggle('off', !navigator.onLine);
}
setInterval(tick, 5000); tick();

// ===================== Papel de parede e jogo ao vivo =====================
function applyWallpaper() {
  const w = $('wall'); w.innerHTML = ''; cancelAnimationFrame(animRaf);
  const wp = cfg.wallpaper;
  document.body.classList.toggle('haswall', !!wp);
  if (!wp) return;
  if (wp.anim) return startAnim(wp.anim);
  if (wp.video) {
    const v = document.createElement('video');
    v.src = wp.url; v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
    v.onerror = () => toast('Não deu pra tocar esse vídeo');
    w.appendChild(v);
  } else { const i = document.createElement('img'); i.src = wp.url; i.alt = ''; w.appendChild(i); }
}
let liveStream = null, liveBusy = false;
async function startLive() {
  if (liveBusy || liveStream || !running.game || !document.hasFocus()) return; // só grava a janela com o StarkOS na frente (o Windows desenha uma borda amarela no app enquanto grava)
  liveBusy = true;
  try {
    const id = await ST.liveSource();
    if (!id && running.game && !running.web) useSnap(true); // sem vídeo da janela: usa as fotos ao vivo do jogo
    if (id && running.game) {
      liveStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } } });
      liveHwnd = running.hwnd;
      const v = $('live'); v.srcObject = liveStream; v.hidden = false; v.play().catch(() => {});
      liveStream.getVideoTracks()[0].onended = () => { stopLive(); };
      document.body.classList.add('islive');
    }
  } catch (e) { stopLive(); if (running.game && !running.web) useSnap(true); } // o Windows não deixou gravar a janela: usa as fotos
  liveBusy = false;
}
// Plano B do fundo ao vivo: o StarkOS tira fotos seguidas da janela do jogo (funciona com qualquer jogo)
let snapMode = false;
function useSnap(on) {
  if (snapMode === on) return;
  snapMode = on; ST.liveSnap(on);
  if (!on) { $('liveImg').hidden = true; $('liveImg').removeAttribute('src'); if (!liveStream) document.body.classList.remove('islive'); }
  else $('live').hidden = true;
}
ST.onLiveSnap(f => {
  if (!snapMode || !running.game) return;
  const u = 'file:///' + f.replace(/\\/g, '/') + '?' + Date.now(), im = new Image();
  im.onload = () => { if (!snapMode) return; const li = $('liveImg'); li.src = u; if (li.hidden) { li.hidden = false; document.body.classList.add('islive'); } };
  im.src = u;
});
function stopLive() {
  if (liveStream) liveStream.getTracks().forEach(t => t.stop());
  liveStream = null;
  const v = $('live'); v.srcObject = null; v.hidden = true;
  if (!snapMode) document.body.classList.remove('islive');
}
// se a imagem do jogo cair ou ficar toda preta (o jogo recarregou, trocou de janela...), volta sozinha
let liveHwnd = null, liveBlack = 0, liveTickN = 0;
setInterval(() => {
  if (running.game && !liveStream && !snapMode) return startLive();
  if (++liveTickN % 3) return; // análise de brilho a cada ~9 s (antes 3 s): menos CPU, mesmo comportamento
  const v = $('live');
  if (!liveStream || !document.hasFocus() || !v.videoWidth) { liveBlack = 0; return; }
  try {
    const c = setInterval.cv || (setInterval.cv = document.createElement('canvas')); c.width = 32; c.height = 18;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(v, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i + 1], d[i + 2]);
    liveBlack = m < 12 ? liveBlack + 1 : 0;
    if (liveBlack >= 1) { liveBlack = 0; stopLive(); if (!running.web) useSnap(true); else startLive(); } // vídeo preto: troca pro plano B
  } catch (e) {}
}, 3000);
window.addEventListener('blur', () => { stopLive(); });
window.addEventListener('focus', () => { const v = $('live'); if (snapMode) ST.liveSnap(true); else if (liveStream) v.play().catch(() => {}); else startLive(); });

let steamUser = null, profs = null;
const curProf = () => profs ? profs.list.find(p => p.id === profs.active) || profs.list[0] : { name: 'João', color: '#3d6bff' };
async function refreshSteamUser() { try { steamUser = (await S.achGet()).steam; } catch (e) {} cfg.photo = steamUser && steamUser.avatar || null; applyPhoto(); }
function applyPhoto() {
  const a = $('avatar'), u = steamUser && steamUser.avatar;
  a.style.background = u ? '' : curProf().color;
  a.innerHTML = !u ? esc((curProf().name || 'J')[0].toUpperCase()) : /\.(mp4|webm)(\?|$)/i.test(u) ? `<video src="${esc(u)}" autoplay loop muted playsinline></video>` : `<img src="${esc(u)}" alt="">`;
}

// ===================== Ícones (cheios no bloco) =====================
const bgCache = {}, iconCache = {};
function prepIcon(src) {
  if (iconCache[src]) return iconCache[src];
  iconCache[src] = new Promise(res => {
    const img = new Image();
    img.onload = () => {
      try {
        const esc256 = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
        const W = Math.max(1, Math.round(img.naturalWidth * esc256)), H = Math.max(1, Math.round(img.naturalHeight * esc256));
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        let l = W, t = H, r = -1, b = -1, R = 0, G = 0, B = 0, n = 0;
        for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
          const k = (y * W + i) * 4;
          if (d[k + 3] > 24) { if (i < l) l = i; if (i > r) r = i; if (y < t) t = y; if (y > b) b = y; }
          if (d[k + 3] > 128) { R += d[k]; G += d[k + 1]; B += d[k + 2]; n++; }
        }
        if (r < 0) return res({ url: src, full: false, bg: null });
        const side = Math.max(r - l + 1, b - t + 1), cx = (l + r + 1) / 2, cy = (t + b + 1) / 2;
        const o = document.createElement('canvas'); o.width = o.height = 256;
        const ox = o.getContext('2d'); ox.imageSmoothingQuality = 'high';
        ox.drawImage(c, cx - side / 2, cy - side / 2, side, side, 0, 0, 256, 256);
        const od = ox.getImageData(0, 0, 256, 256).data;
        let opaque = 0; for (let k = 3; k < od.length; k += 16) if (od[k] > 200) opaque++;
        const kk = 0.55;
        res({ url: o.toDataURL('image/png'), full: opaque / (od.length / 16) > 0.82, bg: n ? `rgb(${Math.round(R / n * kk)},${Math.round(G / n * kk)},${Math.round(B / n * kk)})` : null });
      } catch (e) { res({ url: src, full: false, bg: null }); }
    };
    img.onerror = () => res({ url: src, full: false, bg: null });
    img.src = src;
  });
  return iconCache[src];
}
// Arte própria pros blocos que ficavam errados com o ícone genérico: o Edge
// mostrava a letra "M" atrás do ícone transparente e o YouTube era um bloco
// vermelho chapado. Aqui o desenho é vetorial, nítido em qualquer tamanho.
function brandOf(it) {
  if (!it) return '';
  const id = String(it.id || '').toLowerCase(), nome = String(it.name || '').trim().toLowerCase();
  if (id === 'web:youtube' || nome === 'youtube') return 'youtube';
  if (nome === 'microsoft edge' || nome === 'edge' || id.includes('msedge') || id.endsWith(':edge') || id === 'edge') return 'edge';
  return '';
}
function brandArt(it) {
  const b = brandOf(it);
  if (b === 'youtube') return `<svg class="art brandart" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="ytg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2a2a"/><stop offset="1" stop-color="#c40000"/></linearGradient></defs><rect width="100" height="100" fill="url(#ytg)"/><rect x="14" y="27" width="72" height="46" rx="13" fill="#fff"/><path d="M43 39.5v21l18-10.5z" fill="#e60000"/></svg>`;
  if (b === 'edge') return `<svg class="art brandart" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="edg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#37c6f4"/><stop offset=".55" stop-color="#0c7ac2"/><stop offset="1" stop-color="#0a4f9e"/></linearGradient><linearGradient id="edg2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#35d0a5"/><stop offset="1" stop-color="#37c6f4"/></linearGradient></defs><rect width="100" height="100" fill="#0b2a52"/><path d="M78 30c-6-9-16-14-27-14C34 16 22 29 22 45c0 18 13 31 31 31 13 0 24-7 28-18H52c-7 0-12-4-14-10h44c1-7-1-13-4-18z" fill="url(#edg)"/><path d="M22 62c8 12 20 20 34 20 14 0 25-8 29-20-8 5-16 7-25 6-13-1-25-3-38-6z" fill="url(#edg2)" opacity=".9"/></svg>`;
  return '';
}
function picHtml(it) {
  const brand = brandArt(it);
  if (brand) return brand;
  // a letra é só reserva: com arte/ícone ela fica escondida (antes aparecia
  // atrás de ícone transparente, ex.: o "M" do Edge) e volta se a imagem falhar
  const letra = `<span class="letter${it.art || it.icon ? ' oculta' : ''}">${esc((it.name || '?')[0])}</span>`;
  const erro = `onerror="var l=this.previousElementSibling;if(l)l.classList.remove('oculta');this.remove()"`;
  if (it.art) return letra + `<img class="art" src="${esc(it.art)}"${it.art2 ? ` data-alt="${esc(it.art2)}"` : ''} alt="" decoding="async" ${erro}>`;
  if (it.icon) return letra + `<img class="ico" src="${it.icon}" alt="" decoding="async" ${erro}>`;
  return letra;
}
document.addEventListener('error', e => { const im = e.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.alt) { const a = im.dataset.alt; delete im.dataset.alt; im.src = a; } }, true);
function paintBg(el, it) {
  if (brandOf(it) === 'youtube') { el.style.background = 'linear-gradient(140deg,#e60000,#8f0000)'; return; }
  if (brandOf(it) === 'edge') { el.style.background = 'linear-gradient(140deg,#123f73,#081c3a)'; return; }
  if (it.art) { el.style.background = gradOf(colorOf(it.name)); return; }
  if (!it.icon) { el.style.background = gradOf(colorOf(it.name)); return; }
  el.style.background = gradOf(bgCache[it.icon] || colorOf(it.name));
  prepIcon(it.icon).then(p => {
    const im = el.querySelector('img.ico');
    if (im) { im.src = p.url; im.classList.toggle('full', p.full); }
    if (p.bg) { el.style.background = gradOf(p.bg); bgCache[it.icon] = p.bg; }
    const c = cur(); if (c && c.it === it && !it.art) paintHomeBg();
  });
}
// fundo da home: arte do jogo borrada com crossfade; sem arte, gradiente elegante da cor do jogo.
// Papel de parede e fundo ao vivo continuam mandando (o CSS esconde esta camada nesses casos).
let bgKey = '', bgArtCache = {};
function artOf(it) {
  if (!it) return '';
  if (it.art2) return it.art2;
  const sid = (String(it.id).match(/^steam:(\d+)/) || [])[1];
  if (sid) return 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + sid + '/library_hero.jpg';
  return it.art || bgArtCache[it.id] || '';
}
function paintHomeBg() {
  const box = $('bgart'); if (!box) return;
  const x = cur();
  let src = '', cor = '#16306b', key = 'lib';
  if (x && x.type === 'store') { cor = '#1d55d6'; key = 'store'; src = 'store-icon.png'; }
  else if (x && x.type === 'item') {
    const it = x.it; cor = bgCache[it.icon] || colorOf(it.name); src = artOf(it); key = it.id + '|' + src + '|' + cor;
    if (!src && it.kind === 'game' && !(it.id in bgArtCache)) {
      bgArtCache[it.id] = '';
      S.artByName(it.name).then(u => { if (u) { bgArtCache[it.id] = u; const c = cur(); if (c && c.it && c.it.id === it.id) paintHomeBg(); } }).catch(() => {});
    }
  }
  if (key === bgKey) return;
  const layers = box.querySelectorAll('.bgart-layer');
  const atual = box.querySelector('.bgart-layer.on') || layers[0];
  const prox = atual === layers[0] ? layers[1] : layers[0];
  const aplica = () => {
    if (bgKey !== key && prox.dataset.k !== key) return;
    prox.style.background = src
      ? `linear-gradient(90deg, rgba(4,9,26,.88), rgba(4,9,26,.45) 55%, rgba(4,9,26,.25)), url("${String(src).replace(/"/g, '%22')}") center/cover no-repeat, ${gradOf(cor)}`
      : `radial-gradient(90% 120% at 88% -10%, ${shade(cor, 1.3)} 0%, transparent 55%), radial-gradient(70% 90% at 8% 110%, ${shade(cor, 0.7)} 0%, transparent 60%), linear-gradient(140deg, ${shade(cor, 0.75)}, #050a1e 78%)`;
    prox.classList.add('on'); atual.classList.remove('on');
  };
  bgKey = key; prox.dataset.k = key;
  if (src && !/^(data:|store-icon)/.test(src)) { const im = new Image(); im.onload = aplica; im.onerror = () => { src = ''; aplica(); }; im.src = src; }
  else aplica();
}
// ícone de sites (YouTube, apps da loja): baixa uma vez e guarda
async function ensureIcon(it) {
  if (it.icon || !it.iconUrl) return;
  const d = await ST.icon(it.iconUrl);
  if (d) { it.icon = d; save(); renderTiles(); }
}

// ===================== Blocos da tela inicial =====================
const LIB_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
const tiles = () => [{ type: 'store' }, ...cfg.pinned.map(it => ({ type: 'item', it })), { type: 'lib' }];
const cur = () => tiles()[sel];

let tilesSig = '';
function renderTiles() {
  const list = tiles(), t = $('tiles');
  if (sel >= list.length) sel = list.length - 1;
  // se nada mudou nos blocos, não redesenha (antes a fileira "recarregava" sozinha a cada conferência)
  const sig = list.map(x => x.type === 'item' ? x.it.id + '|' + (x.it.art || '') + '|' + (x.it.icon || '').length + '|' + (isOpen(x.it) ? 'r' : '') + (x.it.fixo ? 'f' : '') : x.type).join('§');
  if (sig === tilesSig && t.children.length === list.length) {
    t.querySelectorAll('.tile').forEach(b => b.classList.toggle('sel', +b.dataset.i === sel));
    renderHero();
    return;
  }
  const first = !tilesSig; tilesSig = sig;
  t.classList.toggle('calmo', !first); // a animação de entrada dos blocos só aparece na primeira vez
  // guarda onde cada bloco estava: depois de redesenhar, ele desliza do lugar antigo pro novo
  const oldPos = {}; t.querySelectorAll('.tile[data-id]').forEach(b => { oldPos[b.dataset.id] = b.getBoundingClientRect().left; });
  t.style.setProperty('--n', list.length); // blocos sempre cabem na largura da tela, em qualquer TV
  t.innerHTML = list.map((x, i) => {
    const c = 'tile nav' + (i === sel ? ' sel' : '');
    if (x.type === 'store') return `<button class="${c} store" data-i="${i}" aria-label="Stark Store"><img class="art" src="store-icon.png" alt=""></button>`;
    if (x.type === 'lib') return `<button class="${c} lib" data-i="${i}" aria-label="Biblioteca">${LIB_SVG}</button>`;
    const isRun = isOpen(x.it);
    // sem nome dentro do bloco: o nome já aparece grande fora dele (hero)
    return `<button class="${c}${isRun ? ' running' : ''}${x.it.fixo ? ' fixo' : ''}" data-i="${i}" data-id="${esc(x.it.id)}" style="--d:${i * 35}ms" aria-label="${esc(x.it.name)}${isRun ? ' (aberto)' : ''}">${picHtml(x.it)}${isRun ? '<span class="openbadge"><i></i>Aberto</span>' : ''}</button>`;
  }).join('');
  if (!first) t.querySelectorAll('.tile[data-id]').forEach(b => {
    const was = oldPos[b.dataset.id]; if (was == null) { b.classList.add('chega'); return; }
    const dx = was - b.getBoundingClientRect().left; if (Math.abs(dx) < 2) return;
    b.style.transition = 'none'; b.style.translate = dx + 'px 0';
    const go = () => { if (b.__flip) return; b.__flip = 1; b.style.transition = ''; b.classList.add('desliza'); b.style.translate = '0 0'; setTimeout(() => { b.classList.remove('desliza'); b.style.translate = ''; }, 700); };
    if (document.hidden) { b.style.translate = ''; return; }
    requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); // nunca deixa um bloco parado no meio do caminho
  });
  t.querySelectorAll('.tile').forEach(b => {
    const i = +b.dataset.i, x = list[i];
    if (x.type === 'item') paintBg(b, x.it);
    b.onclick = () => { if (sel === i) openTile(i); else select(i); };
    b.onmouseenter = () => { if (!document.body.classList.contains('pad')) select(i, true); };
  });
  renderHero();
  if (!modalOpen && view === 'jogos' && (!focused || !focused.isConnected)) setFocus(t.querySelector(`.tile[data-i="${sel}"]`), true);
}
function openTile(i) {
  const x = tiles()[i];
  if (!x) return;
  if (x.type === 'store') { sndOk(); openView('store'); }
  else if (x.type === 'lib') { sndOk(); openView('biblioteca'); }
  else launch(x.it);
}
function select(i, keepFocus) {
  if (sel !== i) sndMove();
  sel = i;
  document.querySelectorAll('.tile').forEach(b => b.classList.toggle('sel', +b.dataset.i === i));
  renderHero();
  if (!keepFocus) setFocus(document.querySelector(`.tile[data-i="${i}"]`), true);
}
function renderHero() {
  const x = cur();
  if (!x) return;
  const hero = $('hero'), key = x.type + (x.it ? x.it.id : '');
  if (hero.dataset.k !== key) { hero.dataset.k = key; hero.classList.remove('swap'); void hero.offsetWidth; hero.classList.add('swap'); }
  if (x.type !== 'item') {
    loadStats(null);
    updateMusic();
    const store = x.type === 'store';
    $('heroName').textContent = store ? 'Stark Store' : 'Biblioteca';
    $('heroSub').textContent = store ? 'Jogos, ofertas e aplicativos' : 'Todos os jogos instalados no seu PC';
    $('btnJogar').textContent = 'Abrir';
    $('btnMais').hidden = true; heroCtrl(null);
    paintHomeBg();
    return;
  }
  const it = x.it;
  $('btnMais').hidden = false;
  loadStats(it);
  updateMusic();
  $('heroName').textContent = it.name;
  const last = cfg.lastPlayed[it.id];
  const isRun = isOpen(it);
  const pt = playtime[it.id] ? ' · Tempo jogado: ' + fmtT(playtime[it.id]) : '';
  $('heroSub').textContent = (it.emu && it.sistema ? it.sistema + ' · ' : '') + (isRun ? 'Aberto agora — continue de onde parou' : last ? 'Aberto pela última vez ' + quando(last) : (it.kind === 'game' ? 'Pronto pra jogar' : 'Pronto pra abrir')) + (it.kind === 'game' ? pt : '');
  $('btnJogar').textContent = isRun ? 'Continuar' : it.kind === 'game' ? 'Jogar' : 'Abrir';
  heroCtrl(it);
  paintHomeBg();
}
// etiqueta "funciona com controle?" do jogo selecionado, com uma dica quando não funciona direito
let ctrlFor = null;
async function heroCtrl(it) {
  const el = $('heroCtrl');
  if (!it || it.kind !== 'game') { el.hidden = true; ctrlFor = null; return; }
  if (ctrlFor === it.id) return; ctrlFor = it.id; el.hidden = true;
  const c = await S.ctrlFor(it.id, it.name, it.art || '');
  if (ctrlFor !== it.id || !c) return;
  const steam = String(it.id).startsWith('steam:');
  const tip = c === 'parcial' ? (steam ? 'Dica: na Steam, ative o "Steam Input" nas propriedades do jogo' : 'Dica: o controle do Xbox costuma funcionar melhor') : c === 'nao' ? (steam ? 'Dica: na Steam, ative o "Steam Input" pra usar o controle' : 'Dica: use teclado e mouse, ou abra o jogo pela Steam se ele estiver lá') : '';
  el.className = c === 'sim' ? 'ok' : c === 'parcial' ? 'meio' : 'nao';
  el.innerHTML = (c === 'sim' ? ICON.pad + ' Funciona com controle' : c === 'parcial' ? ICON.pad + ' Funciona com controle em parte' : ICON.kb + ' Feito pra mouse e teclado') + (tip ? ` <small>· ${esc(tip)}</small>` : '');
  el.hidden = false;
}
let statsT = null, statsFor = null, statsIt = null, statsHtml = '';
// estatísticas ao vivo: se atualizam sozinhas a cada 3 segundos enquanto o jogo está na tela
setInterval(() => { if (view === 'jogos' && statsIt && $('stats').offsetParent && !document.hidden) loadStats(statsIt, true); }, 3000); // pausado fora da home
function loadStats(it, live) {
  const box = $('stats');
  if (!it) { box.hidden = true; statsFor = null; statsIt = null; return; }
  if (!live && statsFor === it.id && !box.hidden) return; // já está mostrando esse jogo
  statsFor = it.id; statsIt = it;
  clearTimeout(statsT);
  statsT = setTimeout(async () => {
    const d = await S.achGame(it.id, it.name);
    if (statsFor !== it.id || !d) return;
    const last = cfg.lastPlayed[it.id];
    const got = d.list.filter(x => x.unlocked).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
    const pct = d.list.length ? Math.round(d.unlocked / d.list.length * 100) : 0;
    let tip = '';
    if (it.id.startsWith('steam:') && !d.steam) tip = 'Entre com a Steam no seu perfil pra ver as conquistas do jogo aqui';
    else if (d.priv) tip = 'Deixe os "detalhes de jogo" públicos na privacidade da Steam pra ver as conquistas';
    else if (it.id.startsWith('epic:')) tip = 'As conquistas da Epic aparecem no app da Epic (Start > Ver conquistas na Epic)';
    // painel compacto: jogos mostram tempo, dias e as estrelas; apps mostram só o uso (app não tem conquista)
    const game = it.kind === 'game';
    const html = `<div class="stp">
      <button class="sti nav" data-st="tempo"><span>${game ? 'Tempo jogado' : 'Tempo de uso'}</span><b>${d.time ? fmtT(d.time) : '—'}</b></button>
      <button class="sti nav" data-st="ultima"><span>Última vez</span><b>${last ? quando(last) : '—'}</b></button>
      ${game ? `<button class="sti nav" data-st="sessao"><span>Maior sessão</span><b>${d.best ? fmtT(d.best) : '—'}</b></button>
      <button class="sti nav" data-st="dias"><span>Dias jogados</span><b>${d.days || 0}</b></button>
      <button class="sti stc nav" data-st="estrelas"><span>Estrelas · ${d.unlocked} de ${d.list.length}${d.complete ? ' · completa!' : ''}</span>${constelacao(it.id, d.list, 230, 34)}<em>${got.length ? starSvg(got[0].tier, 16) + ' ' + esc(got[0].name) : esc(tip || 'Nenhuma estrela ainda')}</em></button>` : ''}
    </div>`;
    if (html !== statsHtml || box.hidden) { statsHtml = html; box.innerHTML = html; box.querySelectorAll('[data-st]').forEach(x => x.onclick = () => statsDetail(it, d, last, x.dataset.st)); }
    if (live && !box.hidden) return; // atualizado sem piscar (o conteúdo já trocou acima)
    box.hidden = false; box.classList.remove('enter'); void box.offsetWidth; box.classList.add('enter');
  }, live ? 0 : 120);
}
// tela grande com todas as estatísticas do jogo ou app
function statsDetail(it, d, last, kind) {
  sndOk();
  const game = it.kind === 'game';
  if (kind === 'estrelas') { starsGame = it.id; return openView('estrelas'); }
  const dias = d.days || 0, vezes = d.launches || 0;
  const media = dias ? Math.round(d.time / dias) : 0, porVez = vezes ? Math.round(d.time / vezes) : 0;
  const ha = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'agora há pouco' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : 'há ' + Math.round(m / 1440) + ' dia(s)'; };
  const T = {
    tempo: [game ? 'Tempo jogado' : 'Tempo de uso', [
      'No total: ' + (d.time ? fmtT(d.time) : 'nada ainda'),
      'Média por dia ' + (game ? 'jogado' : 'usado') + ': ' + (media ? fmtT(media) : '—'),
      'Média cada vez que abre: ' + (porVez ? fmtT(porVez) : '—'),
      'Vezes que abriu: ' + vezes]],
    ultima: ['Última vez', [
      last ? new Date(last).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Ainda não foi aberto pelo StarkOS',
      ...(last ? ['Foi ' + ha(last)] : []),
      'Vezes que abriu: ' + vezes]],
    sessao: ['Maior sessão', [
      'A vez que você ' + (game ? 'jogou' : 'usou') + ' mais tempo seguido: ' + (d.best ? fmtT(d.best) : '—'),
      'Média de cada vez: ' + (porVez ? fmtT(porVez) : '—'),
      ...(running.game && running.id === it.id ? ['Aberto agora, sem parar'] : [])]],
    dias: [game ? 'Dias jogados' : 'Dias usados', [
      (game ? 'Você jogou em ' : 'Você usou em ') + dias + (dias === 1 ? ' dia' : ' dias') + ' diferentes',
      'Média por dia: ' + (media ? fmtT(media) : '—'),
      'Tempo total nesses dias: ' + (d.time ? fmtT(d.time) : '—')]]
  };
  const [titulo, linhas] = T[kind] || T.tempo;
  window.__bigModal = true;
  modal(it.name + ' · ' + titulo, linhas.join('\n'), [{ label: 'Fechar' }]);
}
function quando(ts) {
  const d = new Date(ts), hoje = new Date();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === hoje.toDateString() ? 'hoje, ' + hora : d.toLocaleDateString('pt-BR') + ', ' + hora;
}
// coloca na frente (os mais recentes primeiro) e mantém no máximo 7
// os fixados ficam sempre na frente e nunca saem; os outros: o mais recente primeiro
function pinFront(it) {
  const ex = cfg.pinned.find(p => p.id === it.id);
  if (ex && ex.fixo) { sel = cfg.pinned.indexOf(ex) + 1; return; }
  const fixed = cfg.pinned.filter(p => p.fixo), rest = cfg.pinned.filter(p => !p.fixo && p.id !== it.id);
  cfg.pinned = [...fixed, ...[Object.assign({}, it, { fixo: false }), ...rest].slice(0, Math.max(0, MAX_TILES - fixed.length))];
  sel = fixed.length + 1;
}
function toggleFix(it, manterFoco) {
  const p = cfg.pinned.find(x => x.id === it.id);
  if (p && p.fixo) { p.fixo = false; toast(it.name + ' não está mais fixado'); }
  else {
    const fixed = cfg.pinned.filter(x => x.fixo);
    if (fixed.length >= MAX_TILES) { toast('Já tem ' + MAX_TILES + ' blocos fixados'); return; }
    const item = Object.assign({}, p || it, { fixo: true });
    const rest = cfg.pinned.filter(x => !x.fixo && x.id !== it.id);
    cfg.pinned = [...fixed, item, ...rest].slice(0, MAX_TILES);
    toast(it.name + ' foi fixado na tela inicial');
  }
  const order = [...cfg.pinned.filter(x => x.fixo), ...cfg.pinned.filter(x => !x.fixo)];
  cfg.pinned = order;
  sel = Math.max(1, cfg.pinned.findIndex(x => x.id === it.id) + 1);
  save(); renderTiles(); if (!manterFoco) setFocus(document.querySelector(`.tile[data-i="${sel}"]`), true);
}


// ===================== Cards de atividade, resumo da semana e página do jogo =====================
// Dados que já existiam: lastPlayed (cfg), tempo total por jogo (playtime), estrelas (ach:get/ach:game)
// e capturas (shots:list). Não havia histórico semanal nem duração da última sessão: isso passa a ser
// contado aqui (cfg.atividade), a partir de agora, sem inventar o passado.
let actData = { ach: null, shots: null, at: 0 }, actSig = '', actBusy = false;
let gamePageIt = null, gameReturn = 'jogos', gamePageSeq = 0;
const diaKey = (d) => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
function segundaFeira() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
function atividade() {
  const sem = diaKey(segundaFeira());
  if (!cfg.atividade || typeof cfg.atividade !== 'object') cfg.atividade = { semana: sem, base: Object.assign({}, playtime), baseEstrelas: null, desde: Date.now(), dias: {}, sessoes: {}, ultimoPt: Object.assign({}, playtime) };
  const a = cfg.atividade;
  a.dias = a.dias || {}; a.sessoes = a.sessoes || {}; a.base = a.base || {}; a.ultimoPt = a.ultimoPt || {};
  if (a.semana !== sem) { a.semana = sem; a.base = Object.assign({}, a.ultimoPt); a.baseEstrelas = null; }
  return a;
}
let ativSaveT = 0;
function ativSave(agora) { if (agora || Date.now() - ativSaveT > 60000) { ativSaveT = Date.now(); save(); } }
function trackPlaytime(novo) {
  if (!novo || typeof novo !== 'object') return;
  const a = atividade(); let mudou = false;
  for (const id in novo) {
    const dif = (novo[id] || 0) - (a.ultimoPt[id] || 0);
    if (dif > 0 && dif < 86400) { const k = diaKey(); a.dias[k] = (a.dias[k] || 0) + dif; mudou = true; }
    if (a.ultimoPt[id] !== novo[id]) { a.ultimoPt[id] = novo[id]; mudou = true; }
  }
  const limite = diaKey(new Date(Date.now() - 21 * 864e5));
  for (const k in a.dias) if (k < limite) delete a.dias[k];
  if (mudou) ativSave(false);
}
function totalEstrelas(ach) {
  if (!ach || !ach.games) return null;
  let u = (ach.os || []).filter(x => x.unlocked).length, t = (ach.os || []).length;
  for (const id in ach.games) { u += ach.games[id].unlocked || 0; t += ach.games[id].total || 0; }
  return { u, t };
}
function itemById(id) {
  const all = [...cfg.pinned, ...(lib ? [...lib.games, ...lib.apps] : [])];
  return all.find(x => x.id === id) || { id, name: (actData.ach && actData.ach.games && actData.ach.games[id] && actData.ach.games[id].name) || id, kind: 'game' };
}
function resumoCalc() {
  const a = atividade();
  const semanaPorJogo = Object.keys(playtime).map(id => [id, Math.max(0, (playtime[id] || 0) - (a.base[id] || 0))]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]);
  const totalPorJogo = Object.entries(playtime).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]);
  const est = totalEstrelas(actData.ach);
  const bars = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); bars.push({ d, s: a.dias[diaKey(d)] || 0 }); }
  return {
    a, semanaPorJogo, totalPorJogo,
    semanaS: semanaPorJogo.reduce((t, x) => t + x[1], 0),
    topSemana: semanaPorJogo[0] ? itemById(semanaPorJogo[0][0]) : null,
    topSemanaS: semanaPorJogo[0] ? semanaPorJogo[0][1] : 0,
    topGeral: totalPorJogo[0] ? itemById(totalPorJogo[0][0]) : null,
    topGeralS: totalPorJogo[0] ? totalPorJogo[0][1] : 0,
    estrelas: est,
    estrelasSemana: est && a.baseEstrelas != null ? Math.max(0, est.u - a.baseEstrelas) : null,
    abertos7d: Object.values(cfg.lastPlayed || {}).filter(ts => Date.now() - ts < 7 * 864e5).length,
    bars
  };
}
function ultimoJogo() {
  const all = [...cfg.pinned, ...(lib ? lib.games : [])];
  const vistos = new Set(), jogos = all.filter(x => x && x.kind === 'game' && !vistos.has(x.id) && vistos.add(x.id));
  const comData = jogos.filter(x => cfg.lastPlayed[x.id]).sort((x, y) => cfg.lastPlayed[y.id] - cfg.lastPlayed[x.id]);
  if (comData[0]) return comData[0];
  const top = Object.entries(playtime).sort((x, y) => y[1] - x[1]).map(x => jogos.find(g => g.id === x[0])).find(Boolean);
  return top || jogos[0] || null;
}
function sessaoTxt(it) {
  if (!it) return '';
  if (isOpen(it)) return 'Aberto agora — continue de onde parou';
  const s = atividade().sessoes[it.id];
  if (s && s.dur) return 'Última sessão: ' + fmtT(s.dur) + (cfg.lastPlayed[it.id] ? ' · ' + quando(cfg.lastPlayed[it.id]) : '');
  if (cfg.lastPlayed[it.id]) return 'Última vez: ' + quando(cfg.lastPlayed[it.id]) + (playtime[it.id] ? ' · total ' + fmtT(playtime[it.id]) : '');
  return playtime[it.id] ? 'Tempo total: ' + fmtT(playtime[it.id]) : 'Pronto pra começar';
}
function constelacaoFundo() {
  let seed = 987654321; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pts = Array.from({ length: 26 }, () => [rnd() * 400, rnd() * 160]);
  const lig = [[2, 7], [7, 11], [11, 15], [15, 20], [5, 9], [9, 14], [14, 18], [18, 23]];
  return `<svg class="actbg-svg" viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${lig.map(([i, j]) => `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${pts[j][0]}" y2="${pts[j][1]}" stroke="rgba(150,190,255,.5)" stroke-width="1.4"/>`).join('')}
    ${pts.map((p, i) => i % 5 === 0 ? `<path d="${starPath(p[0], p[1], 7)}" fill="#cfe4ff"/>` : `<circle cx="${p[0]}" cy="${p[1]}" r="${1.4 + (i % 3)}" fill="rgba(220,235,255,.85)"/>`).join('')}
  </svg>`;
}
const miniBarras = bars => { const max = Math.max(60, ...bars.map(b => b.s)); return `<span class="minibars" aria-hidden="true">${bars.map(b => `<i style="height:${Math.max(8, Math.round(b.s / max * 100))}%"></i>`).join('')}</span>`; };
function actCard(kind, ico, kicker, titulo, sub, fundo, extra) {
  return `<button class="actcard nav" data-act="${kind}" aria-label="${esc(kicker)}: ${esc(titulo)}">
    ${fundo}<span class="actshade"></span>
    <span class="actico">${ico}</span>
    <span class="acttxt"><small>${esc(kicker)}</small><b>${esc(titulo)}</b><em>${esc(sub)}</em></span>
    ${extra || ''}</button>`;
}
// Capturas recentes vivas: alterna fotos (~4 s) e vídeos mudos (~5 s) reais da
// Galeria, com crossfade e preload leve da próxima. Pausa fora da home, com a
// janela escondida, no modo descanso e com "reduzir animações" ligado; nunca
// redesenha a home (só troca a camada dentro do card).
let capIdx = 0, capLayer = 0, capDeadline = 0, capTimer = null, capAtual = '';
const capEhVideo = u => /\.(webm|mp4)$/i.test(String(u || ''));
function capPausado() {
  const rest = $('rest');
  return view !== 'jogos' || document.hidden || (rest && !rest.hidden) ||
    document.body.classList.contains('a11y-reduzir') || modalOpen;
}
function capMediaHtml(u) {
  return capEhVideo(u)
    ? `<video src="${esc(u)}" muted playsinline preload="metadata"></video>`
    : `<img src="${esc(u)}" alt="" decoding="async">`;
}
function capPreload(u) {
  if (!u) return;
  if (capEhVideo(u)) { const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; v.src = u; }
  else { const i = new Image(); i.decoding = 'async'; i.src = u; }
}
function capMostra(u, layerEl) {
  layerEl.innerHTML = capMediaHtml(u);
  const v = layerEl.querySelector('video');
  if (v) { v.muted = true; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
}
function capBind() {
  const box = document.querySelector('#activity .capshow');
  const list = (actData.shots || []).slice(0, 12);
  if (!box || !list.length) { capAtual = ''; return; }
  if (capIdx >= list.length) capIdx = 0;
  const layers = box.querySelectorAll('.caplayer');
  capLayer = 0;
  layers.forEach((l, i) => l.classList.toggle('on', i === 0));
  capAtual = list[capIdx];
  capMostra(capAtual, layers[0]);
  layers[1].innerHTML = '';
  capDeadline = Date.now() + (capEhVideo(capAtual) ? 5000 : 4000);
  capPreload(list[(capIdx + 1) % list.length]);
  if (!capTimer) capTimer = setInterval(capTick, 400);
}
function capTick() {
  const box = document.querySelector('#activity .capshow');
  const list = (actData.shots || []).slice(0, 12);
  if (!box || list.length < 2) return;
  if (capPausado()) { capDeadline += 400; const v = box.querySelector('.caplayer.on video'); if (v && !v.paused) v.pause(); return; }
  const vAtual = box.querySelector('.caplayer.on video');
  if (vAtual && vAtual.paused && !vAtual.ended) { const p = vAtual.play(); if (p && p.catch) p.catch(() => {}); }
  if (Date.now() < capDeadline) return;
  capIdx = (capIdx + 1) % list.length;
  const layers = box.querySelectorAll('.caplayer');
  const prox = layers[1 - capLayer], atual = layers[capLayer];
  capAtual = list[capIdx];
  capMostra(capAtual, prox);
  prox.classList.add('on'); atual.classList.remove('on');
  capLayer = 1 - capLayer;
  setTimeout(() => { const v = atual.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); } atual.innerHTML = ''; }, 900);
  capDeadline = Date.now() + (capEhVideo(capAtual) ? 5000 : 4000);
  capPreload(list[(capIdx + 1) % list.length]);
}
function renderActivity(force) {
  const box = $('activity'); if (!box) return;
  const last = ultimoJogo(), r = resumoCalc(), est = r.estrelas;
  const shotList = actData.shots || [];
  const sig = [last && last.id, last && isOpen(last) ? 1 : 0, last && atividade().sessoes[last.id] && atividade().sessoes[last.id].dur,
    est && est.u, shotList.length, shotList[0] || '', Math.round(r.semanaS / 60), r.topSemana && r.topSemana.id, r.topGeral && r.topGeral.id, actData.ach ? 1 : 0].join('|');
  if (!force && sig === actSig && box.children.length) return;
  actSig = sig;
  const focoKind = focused && focused.classList && focused.classList.contains('actcard') ? focused.dataset.act : null;
  const fundoJogo = it => {
    const art = it && artOf(it);
    return art ? `<img class="actbg" src="${esc(art)}" alt="" decoding="async" onerror="this.remove()">`
      : `<span class="actbg grad" style="background:${gradOf(it ? bgCache[it.icon] || colorOf(it.name) : '#24345e')}"></span>`;
  };
  const lvl = actData.ach && actData.ach.level;
  box.innerHTML =
    actCard('continuar', ICON.play, 'Continuar jogando', last ? last.name : 'Nenhum jogo ainda',
      last ? sessaoTxt(last) : 'Abra a Biblioteca pra escolher um jogo', fundoJogo(last),
      last && isOpen(last) ? '<span class="openbadge"><i></i>Aberto</span>' : '') +
    actCard('estrelas', ICON.star, 'Estrelas',
      est ? est.u + ' de ' + est.t + ' acesas' : 'Suas constelações',
      r.estrelasSemana != null && r.estrelasSemana > 0 ? r.estrelasSemana + ' nova(s) nesta semana' : lvl ? 'Nível ' + lvl.level + ' · ' + lvl.name + ' · ' + lvl.points + ' pontos' : 'Veja as conquistas dos seus jogos',
      `<span class="actbg grad constbg"></span>` + constelacaoFundo()) +
    actCard('capturas', ICON.shot, 'Capturas recentes',
      shotList.length ? shotList.length + (shotList.length === 1 ? ' captura' : ' capturas') + ' na Galeria' : 'Nenhuma captura ainda',
      shotList.length ? 'Veja na Galeria' : 'Use o botão do meio do controle pra capturar',
      shotList.length ? `<span class="capshow" aria-hidden="true"><span class="caplayer on"></span><span class="caplayer"></span></span>` : `<span class="actbg grad" style="background:${gradOf('#0b8f9a')}"></span>`) +
    actCard('resumo', ICON.clock, 'Resumo da semana',
      r.semanaS >= 60 ? fmtT(r.semanaS) + ' jogadas' : r.abertos7d ? r.abertos7d + (r.abertos7d === 1 ? ' jogo aberto' : ' jogos abertos') + ' em 7 dias' : 'Sua semana de jogo',
      r.topSemana ? 'Mais jogado: ' + r.topSemana.name : r.topGeral ? 'Mais jogado no total: ' + r.topGeral.name : 'Toque pra ver o resumo',
      fundoJogo(r.topSemana || r.topGeral) + miniBarras(r.bars));
  box.querySelectorAll('.actcard').forEach(b => b.onclick = () => {
    const k = b.dataset.act;
    if (k === 'continuar') { if (last) launch(last); else { sndOk(); openView('biblioteca'); } }
    else if (k === 'estrelas') { sndOk(); starsGame = null; openView('estrelas'); }
    else if (k === 'capturas') { sndOk(); openView('capturas'); }
    else { sndOk(); openView('resumo'); }
  });
  capBind();
  if (focoKind && view === 'jogos' && !modalOpen) { const n = box.querySelector(`[data-act="${focoKind}"]`); if (n && focused && !focused.isConnected) setFocus(n, true); }
}
async function refreshActivity() {
  if (actBusy || Date.now() - actData.at < 20000) return;
  actBusy = true;
  try {
    const [ach, sh] = await Promise.all([
      S.achGet().catch(() => null),
      S.shots().catch(() => null)
    ]);
    if (ach && ach.games && ach.level) {
      actData.ach = ach;
      const a = atividade(), est = totalEstrelas(ach);
      if (a.baseEstrelas == null && est) { a.baseEstrelas = est.u; ativSave(true); }
    }
    if (Array.isArray(sh)) actData.shots = sh;
    actData.at = Date.now();
  } catch (e) {}
  actBusy = false;
  renderActivity(true);
  if (view === 'resumo') renderWeek();
}
setInterval(() => { if (view === 'jogos' && !document.hidden) refreshActivity(); }, 30000); // pausado fora da home

// ---------- resumo da semana ----------
function renderWeek() {
  const box = $('weekBody'); if (!box) return;
  const r = resumoCalc(), a = r.a;
  const seg = segundaFeira(), dom = new Date(seg); dom.setDate(dom.getDate() + 6);
  const fmtD = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  const maxBar = Math.max(60, ...r.bars.map(b => b.s));
  const diasNomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const topLista = (r.semanaPorJogo.length ? r.semanaPorJogo : r.totalPorJogo).slice(0, 5);
  const contandoDesde = a.desde && a.desde > seg.getTime();
  box.innerHTML = `
    <div class="gridhead"><h2>Resumo da semana</h2><span class="muted">${fmtD(seg)} a ${fmtD(dom)}</span></div>
    <div class="weekgrid">
      <div class="weekcard big"><small>Tempo jogado na semana</small><b>${r.semanaS >= 60 ? fmtT(r.semanaS) : '—'}</b>
        <div class="weekbars">${r.bars.map(b => `<div class="wbar"><i style="height:${Math.max(4, Math.round(b.s / maxBar * 100))}%"></i><span>${diasNomes[b.d.getDay()]}</span><em>${b.s >= 60 ? fmtT(b.s) : ''}</em></div>`).join('')}</div>
      </div>
      <div class="weekcard"><small>Jogo mais jogado</small><b>${esc(r.topSemana ? r.topSemana.name : r.topGeral ? r.topGeral.name : '—')}</b>
        <span>${r.topSemana ? fmtT(r.topSemanaS) + ' nesta semana' : r.topGeral ? fmtT(r.topGeralS) + ' no total (semana ainda sem registro)' : 'Jogue um pouco e volte aqui'}</span></div>
      <div class="weekcard"><small>Estrelas</small><b>${r.estrelasSemana != null ? r.estrelasSemana + ' nova(s)' : r.estrelas ? r.estrelas.u + ' acesas' : '—'}</b>
        <span>${r.estrelas ? r.estrelas.u + ' de ' + r.estrelas.t + ' no total' : 'Abra Estrelas pra ver suas constelações'}</span></div>
      <div class="weekcard"><small>Jogos abertos em 7 dias</small><b>${r.abertos7d}</b>
        <span>${r.totalPorJogo.length ? 'Tempo total registrado: ' + fmtT(r.totalPorJogo.reduce((t, x) => t + x[1], 0)) : 'Ainda sem tempo registrado'}</span></div>
    </div>
    ${topLista.length ? `<h3 class="frh">${r.semanaPorJogo.length ? 'Mais jogados da semana' : 'Mais jogados no total'}</h3>
    <div class="weeklist">${topLista.map(([id, s]) => { const it = itemById(id); return `<button class="weekrow nav" data-wid="${esc(id)}"><span class="weekpic" style="background:${gradOf(colorOf(it.name))}">${picHtml(it)}</span><b>${esc(it.name)}</b><em>${fmtT(s)}</em>${isOpen(it) ? '<span class="openbadge static"><i></i>Aberto</span>' : ''}</button>`; }).join('')}</div>` : ''}
    ${contandoDesde ? `<p class="muted weeknote">A contagem da semana começou em ${new Date(a.desde).toLocaleDateString('pt-BR')} (antes disso o StarkOS só guardava o total de cada jogo). Daqui pra frente o resumo fica completo.</p>` : ''}
    <div class="weekbtns">
      <button class="pill nav" id="weekStars">Ver estrelas</button>
      <button class="round wide nav" id="weekShots">Abrir a Galeria</button>
      <button class="round wide nav" id="weekBack">Voltar</button>
    </div>`;
  box.querySelectorAll('.weekrow').forEach(b => { const it = itemById(b.dataset.wid); paintBg(b.querySelector('.weekpic'), it); b.onclick = () => openGamePage(it, 'resumo'); });
  $('weekStars').onclick = () => { sndOk(); starsGame = null; openView('estrelas'); };
  $('weekShots').onclick = () => { sndOk(); openView('capturas'); };
  $('weekBack').onclick = () => { sndBack(); openView('jogos'); };
  if (!focused || !focused.isConnected || !box.contains(focused)) setFocus(box.querySelector('.weekrow') || $('weekStars'), true);
  if (!actData.ach) refreshActivity();
}

// ---------- página do jogo ----------
function openGamePage(it, from) {
  if (!it) return;
  gamePageIt = it; gameReturn = from || view;
  sndOk();
  openView('jogo');
  renderGamePage(it);
}
async function renderGamePage(it, keepFocusKind) {
  const box = $('gameBody'); if (!box || !it) return;
  const seq = ++gamePageSeq;
  if (!keepFocusKind) box.innerHTML = `<div class="gridhead"><h2>${esc(it.name)}</h2></div>` + skelRows(3);
  let d = null, pageShots = actData.shots || [], erro = false;
  try {
    const [dd, sh] = await Promise.all([S.achGame(it.id, it.name).catch(() => null), S.shots().catch(() => null)]);
    d = dd && Array.isArray(dd.list) ? dd : null; erro = !d;
    if (Array.isArray(sh)) { pageShots = sh; actData.shots = sh; }
  } catch (e) { erro = true; }
  if (seq !== gamePageSeq || view !== 'jogo' || !gamePageIt || gamePageIt.id !== it.id) return;
  const aberto = isOpen(it), atual = running.game && running.id === it.id;
  const fixado = (cfg.pinned.find(p => p.id === it.id) || {}).fixo;
  const naHome = cfg.pinned.some(p => p.id === it.id);
  const art = artOf(it);
  const recentes = d ? d.list.filter(x => x.unlocked).sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 4) : [];
  const sess = atividade().sessoes[it.id];
  const stat = (rot, val) => `<div class="gpstat"><small>${rot}</small><b>${esc(val)}</b></div>`;
  box.innerHTML = `
    <div class="gp">
      ${art ? `<img class="gpbg" src="${esc(art)}" alt="" decoding="async" onerror="this.remove()">` : ''}
      <span class="gpshade"></span>
      <div class="gphead">
        <div class="gpcover" style="background:${gradOf(bgCache[it.icon] || colorOf(it.name))}">${picHtml(it)}</div>
        <div class="gptitle">
          <h2>${esc(it.name)} ${aberto ? '<span class="openbadge static"><i></i>Aberto</span>' : ''}</h2>
          <p>${aberto ? 'Aberto agora — continue de onde parou' : cfg.lastPlayed[it.id] ? 'Última vez: ' + quando(cfg.lastPlayed[it.id]) : it.kind === 'game' ? 'Pronto pra jogar' : 'Pronto pra abrir'}</p>
          <div class="gpbtns">
            <button class="pill nav" data-gp="jogar">${aberto ? 'Continuar' : it.kind === 'game' ? 'Jogar' : 'Abrir'}</button>
            <button class="round wide nav" data-gp="fixar">${fixado ? 'Desafixar' : 'Fixar na tela inicial'}</button>
            ${it.kind === 'game' ? '<button class="round wide nav" data-gp="estrelas">Estrelas</button>' : ''}
            <button class="round wide nav" data-gp="voltar">Voltar</button>
          </div>
        </div>
      </div>
      <div class="gpstats">
        ${stat(it.kind === 'game' ? 'Tempo total' : 'Tempo de uso', (d && d.time) || playtime[it.id] ? fmtT((d && d.time) || playtime[it.id]) : '—')}
        ${stat('Última vez', cfg.lastPlayed[it.id] ? quando(cfg.lastPlayed[it.id]) : '—')}
        ${stat('Última sessão', sess && sess.dur ? fmtT(sess.dur) : '—')}
        ${stat('Maior sessão', d && d.best ? fmtT(d.best) : '—')}
        ${stat(it.kind === 'game' ? 'Dias jogados' : 'Dias usados', d ? String(d.days || 0) : '—')}
        ${stat('Vezes que abriu', d ? String(d.launches || 0) : '—')}
      </div>
      ${erro ? `<div class="gperro">${ICON.alert}<span>Não deu pra carregar as estatísticas agora.</span><button class="round wide nav" data-gp="retry">Tentar de novo</button></div>` : ''}
      ${it.kind === 'game' && d ? `<div class="gpstars">
        <h3>Estrelas · ${d.unlocked} de ${d.list.length}${d.complete ? ' · constelação completa' : ''}</h3>
        ${constelacao(it.id, d.list, 640, 110)}
        ${recentes.length ? `<div class="gprecent">${recentes.map(x => `<span>${starSvg(x.tier, 18)} ${esc(x.name)}</span>`).join('')}</div>` : '<p class="muted">Nenhuma estrela acesa ainda neste jogo.</p>'}
      </div>` : ''}
      <div class="gpshots">
        <h3>Capturas recentes</h3>
        ${pageShots.length ? `<div class="gpshotgrid">${pageShots.slice(0, 6).map((u, i) => `<button class="gpshot nav" data-shot="${i}">${/\.(webm|mp4)$/i.test(u) ? `<video src="${esc(u)}" muted preload="metadata"></video><span class="play">▶</span>` : `<img src="${esc(u)}" alt="" decoding="async">`}</button>`).join('')}</div>
        <p class="muted gpshotnote">As capturas não guardam de qual jogo são, então aqui vão as mais recentes da Galeria.</p>`
        : '<p class="muted">Nenhuma captura ainda. Use o botão do meio do controle durante o jogo.</p>'}
      </div>
      <div class="gpbtns gpmais">
        ${aberto ? `<button class="round wide nav danger" data-gp="fechar">${it.kind === 'game' ? 'Fechar o jogo' : 'Fechar o app'}</button>` : ''}
        ${String(it.id).startsWith('epic:') ? '<button class="round wide nav" data-gp="epic">Ver conquistas na Epic</button>' : ''}
        ${naHome ? '<button class="round wide nav" data-gp="remover">Remover da tela inicial</button>' : '<button class="round wide nav" data-gp="home">Colocar na tela inicial</button>'}
        ${FIXED.includes(it.id) ? '' : '<button class="round wide nav danger" data-gp="desinstalar">Desinstalar</button>'}
      </div>
    </div>`;
  paintBg(box.querySelector('.gpcover'), it);
  box.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => { shots = pageShots; openShot(+b.dataset.shot); });
  box.querySelectorAll('[data-gp]').forEach(b => b.onclick = async () => {
    const k = b.dataset.gp;
    if (k === 'jogar') launch(it);
    else if (k === 'voltar') { sndBack(); openView(gameReturn === 'jogo' ? 'jogos' : gameReturn); }
    else if (k === 'retry') renderGamePage(it);
    else if (k === 'fixar') { toggleFix(it, true); renderGamePage(it, 'fixar'); }
    else if (k === 'estrelas') { sndOk(); starsGame = it.id; openView('estrelas'); }
    else if (k === 'epic') { S.achEpic(); toast('Abra o jogo na biblioteca da Epic pra ver as conquistas'); }
    else if (k === 'home') { pinFront(it); save(); renderTiles(); toast(it.name + ' foi pra tela inicial'); renderGamePage(it, 'remover'); }
    else if (k === 'remover') { cfg.pinned = cfg.pinned.filter(p => p.id !== it.id); save(); renderTiles(); toast(it.name + ' saiu da tela inicial'); renderGamePage(it, 'home'); }
    else if (k === 'fechar') confirmar(it.kind === 'game' ? 'Fechar o jogo?' : 'Fechar o app?', async () => { await fecharJogo(it); renderGamePage(it, 'jogar'); });
    else if (k === 'desinstalar') desinstalar(it);
  });
  const alvo = (keepFocusKind && box.querySelector(`[data-gp="${keepFocusKind}"]`)) || box.querySelector('[data-gp="jogar"]');
  setFocus(alvo, true);
}

// ===================== Biblioteca e Apps =====================
function gridItems() {
  if (!lib) return null;
  const h = cfg.hidden || [];
  return (view === 'apps' ? lib.apps : lib.games).filter(x => !h.includes(x.id));
}
let libErro = false;
function renderGrid() {
  const g = $('grid'), items = gridItems();
  $('gridTitle').textContent = view === 'apps' ? 'Aplicativos' : 'Biblioteca de jogos';
  if (libErro) {
    g.innerHTML = emptyHtml(ICON.alert, 'Não deu pra procurar no PC', 'Algo travou a procura de jogos e aplicativos. Tente de novo.', '<button class="pill nav" id="gridRetry">Tentar de novo</button>');
    $('gridRetry').onclick = () => { libErro = false; renderGrid(); scan(true); };
    if (document.body.classList.contains('pad')) setFocus($('gridRetry'), true);
    return;
  }
  if (!items) { g.innerHTML = '<p class="muted">Procurando no seu PC...</p>' + skelGrid(10); return; }
  if (!items.length) {
    g.innerHTML = emptyHtml(view === 'apps' ? ICON.grid : ICON.pad,
      view === 'apps' ? 'Nenhum aplicativo por aqui' : 'Nenhum jogo por aqui ainda',
      view === 'apps' ? 'Atualize a lista pra procurar aplicativos instalados no PC.' : 'Atualize a lista pra procurar no PC, ou baixe um jogo na Stark Store.',
      `<button class="pill nav" id="gridRetry">Atualizar lista</button>${view === 'apps' ? '' : '<button class="round wide nav" id="gridStore">Abrir a Stark Store</button>'}`);
    $('gridRetry').onclick = () => scan(true);
    const gs = $('gridStore'); if (gs) gs.onclick = () => { sndOk(); openView('store'); };
    if (document.body.classList.contains('pad')) setFocus($('gridRetry'), true);
    return;
  }
  g.innerHTML = items.map((a, i) => `<button class="card nav" data-g="${i}" aria-label="${esc(a.name)}${isOpen(a) ? ' (aberto)' : ''}"><div class="pic">${picHtml(a)}${isOpen(a) ? '<span class="openbadge"><i></i>Aberto</span>' : ''}</div><span>${esc(a.name)}</span></button>`).join('');
  g.querySelectorAll('.card').forEach(b => {
    const it = items[+b.dataset.g];
    paintBg(b.querySelector('.pic'), it);
    b.onclick = () => launch(it);
  });
  if (document.body.classList.contains('pad') && (!focused || !focused.isConnected)) setFocus(g.querySelector('.card'), true);
}

function openView(v) {
  if (view === 'store' && v !== 'store' && window.storeLeave) storeLeave();
  view = v;
  document.body.classList.toggle('na-home', v === 'jogos'); // animações dos cards só rodam na home
  $('tabJogos').classList.toggle('on', v === 'jogos' || v === 'biblioteca');
  $('tabApps').classList.toggle('on', v === 'apps');
  $('tabDl').classList.toggle('on', v === 'downloads');
  $('tabFriends').classList.toggle('on', v === 'amigos');
  $('viewFriends').hidden = v !== 'amigos';
  $('viewJogos').hidden = v !== 'jogos';
  $('viewGame').hidden = v !== 'jogo';
  $('viewWeek').hidden = v !== 'resumo';
  $('viewGrid').hidden = !(v === 'apps' || v === 'biblioteca');
  $('viewDownloads').hidden = v !== 'downloads';
  $('viewShots').hidden = v !== 'capturas';
  $('viewSearch').hidden = v !== 'busca';
  $('viewStars').hidden = v !== 'estrelas';
  $('viewSettings').hidden = v !== 'ajustes';
  const shown = { ajustes: 'viewSettings', busca: 'viewSearch', amigos: 'viewFriends', estrelas: 'viewStars', jogos: 'viewJogos', jogo: 'viewGame', resumo: 'viewWeek', apps: 'viewGrid', biblioteca: 'viewGrid', downloads: 'viewDownloads', store: 'viewStore', capturas: 'viewShots' }[v];
  if (shown) { const el = $(shown); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
  $('viewStore').hidden = v !== 'store';
  document.body.classList.toggle('instore', v === 'store');
  if (v === 'jogos') { renderActivity(); refreshActivity(); setFocus(document.querySelector(`.tile[data-i="${sel}"]`), true); }
  else if (v === 'jogo') { /* a página do jogo foca o botão Jogar ao desenhar */ }
  else if (v === 'resumo') renderWeek();
  else if (v === 'downloads') { renderDownloads(); setFocus($('dlList').querySelector('.nav') || $('btnDlClear'), true); }
  else if (v === 'store') { if (window.storeEnter) storeEnter(); }
  else if (v === 'capturas') renderShots();
  else if (v === 'estrelas') renderStars();
  else if (v === 'ajustes') renderSettings();
  else if (v === 'busca') renderSearchView();
  else if (v === 'amigos') { friendId = null; $('frBody').innerHTML = ''; renderFriends(); }
  else { renderGrid(); setFocus($('grid').querySelector('.card') || $('grid').querySelector('.nav') || $('btnRescan'), true); }
  renderHints();
}

async function scan(showToast) {
  if (showToast) toast('Procurando jogos e apps...');
  let r;
  try { r = await S.scan(); } catch (e) { libErro = true; if (view === 'apps' || view === 'biblioteca') renderGrid(); if (showToast) toast('Não deu pra procurar agora'); return; }
  if (!r || !Array.isArray(r.games)) { libErro = true; if (view === 'apps' || view === 'biblioteca') renderGrid(); return; }
  libErro = false;
  for (const t of TVAPPS) if (!t.icon) { const d = await ST.icon(t.iconUrl); if (d) t.icon = d; }
  r.apps = [GALERIA, YOUTUBE, ...TVAPPS, ...r.apps.filter(a => a.id !== YOUTUBE.id && a.id !== GALERIA.id && !TVAPPS.some(t => t.id === a.id))];
  lib = r;
  const all = [...r.games, ...r.apps];
  // utilitario interno de driver que entrou sozinho na home (ex.: cliente de configuracao do isolamento do controle) sai;
  // se o Joao fixou manualmente (fixo), respeita
  cfg.pinned = cfg.pinned.filter(p => p.fixo || !/configuration client|nefarius|vigem/i.test((p.name || '') + ' ' + (p.target || '')));
  cfg.pinned = cfg.pinned.map(p => { const f = all.find(a => a.id === p.id); return f ? Object.assign({}, f, { fixo: !!p.fixo }, p.id === YOUTUBE.id ? { icon: p.icon } : {}) : p; });
  if (!cfg.migrated) {
    const keep = cfg.pinned.filter(p => all.some(a => a.id === p.id && a.kind === 'game'));
    const games = r.games.filter(g => !keep.some(k => k.id === g.id)).slice(0, Math.max(0, 4 - keep.length));
    cfg.pinned = [...keep, ...games, ...r.fixed];
    cfg.migrated = true;
  }
  // tudo que foi instalado de novo vai direto pra tela inicial
  const ids = all.map(a => a.id);
  cfg.pinned = cfg.pinned.filter(p => p.fixo || !(cfg.hidden || []).includes(p.id)); // escondido sai da home (fixado manualmente fica)
  if (cfg.known) {
    const novos = all.filter(a => !cfg.known.includes(a.id) && !(cfg.hidden || []).includes(a.id) && a.id !== GALERIA.id && a.id !== YOUTUBE.id && !TVAPPS.some(t => t.id === a.id));
    for (const a of novos.reverse()) pinFront(a);
    if (novos.length) ST.dlSeen(novos.map(a => a.name)).catch(() => {}); // tira da aba Downloads o que já instalou
    if (novos.length === 1) toast(novos[0].name + ' foi pra tela inicial');
    else if (novos.length > 1) toast(novos.length + ' novos na tela inicial');
  }
  cfg.known = ids;
  if (!cfg.ytAdded) { cfg.pinned = [YOUTUBE, ...cfg.pinned.filter(p => p.id !== YOUTUBE.id)]; cfg.ytAdded = true; }
  cfg.pinned = cfg.pinned.slice(0, MAX_TILES);
  const yt = cfg.pinned.find(p => p.id === YOUTUBE.id) || YOUTUBE;
  if (!yt.icon) { await ensureIcon(yt); YOUTUBE.icon = yt.icon; }
  else YOUTUBE.icon = yt.icon;
  save();
  renderTiles(); renderActivity(true);
  if (view === 'apps' || view === 'biblioteca') renderGrid();
  if (showToast) toast('Lista atualizada');
}

// ===================== Abrir jogos e apps =====================
async function fecharJogo(it) {
  const atual = running.game && running.id === it.id;
  const ok = atual ? await S.closeGame().then(() => true).catch(() => false)
    : await callOpt(['gamesClose'], 'games:close', it.id);
  if (atual) setRunning({ game: false });
  toast(ok ? it.name + ' foi fechado' : 'Não deu pra fechar ' + it.name);
  return ok;
}
async function launch(it) {
  if (!it) return;
  sndOk();
  if (running.game && running.id === it.id) { await S.resumeGame(); return; }
  if (isOpen(it)) { // Quick Resume: só traz a janela do jogo aberto pra frente, sem abrir de novo
    const ok = await callOpt(['gamesResume'], 'games:resume', it.id);
    if (ok) { cfg.lastPlayed[it.id] = Date.now(); pinFront(it); save(); renderTiles(); renderActivity(true); return; }
  }
  if (lastGameEnd.id === it.id && Date.now() - lastGameEnd.t < 2500) return; // apertou A junto com o fechar: não abre de novo
  if (it.launch && it.launch.type === 'internal') { cfg.lastPlayed[it.id] = Date.now(); pinFront(it); save(); renderTiles(); openView('capturas'); return; }
  // pede pro Windows abrir na hora; a tela se arruma enquanto o jogo carrega
  const go = S.launch(it);
  if (!isOpen(it)) showLoading(it);
  cfg.lastPlayed[it.id] = Date.now();
  pinFront(it);
  requestAnimationFrame(() => { renderTiles(); save(); });
  const err = await go;
  if (err && String(err).startsWith('MSG:')) { hideLoading(); modal(it.name, String(err).slice(4), [{ label: 'Entendi' }]); return; } // ex.: falta BIOS — só a mensagem, sem abrir programa nenhum
  if (err) { hideLoading(); toast('Não deu pra abrir ' + it.name); S.problem('Não deu pra abrir ' + it.name, err); }
}
// Cartãozinho que mostra o jogo ou app abrindo, ao vivo
let ld = null;
function showLoading(it) {
  hideLoading(true);
  const pic = $('ldPic'); pic.innerHTML = picHtml(it); pic.style.background = ''; paintBg(pic, it);
  $('ldName').textContent = it.name;
  const est = Math.max(4000, Math.min(120000, (cfg.launchTime || {})[it.id] || (it.kind === 'game' ? 30000 : 6000)));
  ld = { it, t0: Date.now(), est, game: it.kind === 'game' };
  $('loading').hidden = false; $('loading').classList.remove('out');
  const tick = () => {
    if (!ld) return;
    const t = Date.now() - ld.t0, f = 1 - Math.exp(-2.2 * t / ld.est); // vai chegando perto do fim sem passar
    const pc = Math.min(97, Math.round(f * 100));
    $('ldBar').style.width = pc + '%'; $('ldPct').textContent = pc + '%';
    $('ldState').textContent = t < 2500 ? 'Iniciando...' : pc < 60 ? 'Carregando...' : 'Quase lá...';
    // nunca fica preso: app que não apareceu em até 25 s (jogo: 2 min) some do cartão com um aviso
    if (t > (ld.game ? 120000 : Math.max(25000, ld.est * 2.5))) { const n = ld.it.name; hideLoading(); S.problem(n + ' demorou demais pra abrir'); return toast(n + ' está demorando pra abrir. Se ele aparecer, é só usar normalmente'); }
    ld.raf = setTimeout(tick, 200);
  };
  tick();
}
function finishLoading() {
  if (!ld) return;
  cfg.launchTime = cfg.launchTime || {};
  cfg.launchTime[ld.it.id] = Date.now() - ld.t0; save();
  $('ldBar').style.width = '100%'; $('ldPct').textContent = '100%'; $('ldState').textContent = 'Aberto!';
  clearTimeout(ld.raf); ld = null;
  setTimeout(() => { $('loading').classList.add('out'); setTimeout(() => { if (!ld) $('loading').hidden = true; }, 300); }, 500);
}
function hideLoading(now) { if (ld) clearTimeout(ld.raf); ld = null; $('loading').hidden = true; }
// o jogo/app apareceu na frente: terminou de abrir. Voltou pra tela inicial: o cartão some.
window.addEventListener('blur', () => { if (ld && Date.now() - ld.t0 > 300) { ld.blurred = true; if (!ld.game || Date.now() - ld.t0 > 2500) finishLoading(); } });
window.addEventListener('focus', () => { if (ld && ld.blurred) hideLoading(); });

// ===================== Menus =====================
function modal(title, text, buttons, media) {
  if (!modalOpen) sndMenu();
  modalOpen = true;
  const mm = $('mMedia');
  mm.innerHTML = !media ? '' : /\.(mp4|webm)(\?|$)/i.test(media) ? `<video src="${esc(media)}" autoplay loop muted playsinline></video>` : `<img src="${esc(media)}" alt="">`;
  mm.hidden = !media;
  const bx = document.querySelector('#modal .box'); bx.classList.remove('pop'); void bx.offsetWidth; bx.classList.add('pop');
  bx.classList.toggle('big', !!window.__bigModal); window.__bigModal = false;
  $('mTitle').textContent = title;
  $('mText').textContent = text || '';
  $('mText').hidden = !text;
  const box = $('mBtns'); box.innerHTML = '';
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.className = 'mbtn nav' + (b.danger ? ' danger' : '');
    el.textContent = b.label;
    el.onclick = () => { if (!b.keep) closeModal(true); b.fn && b.fn(); };
    box.appendChild(el);
  });
  $('modal').hidden = false;
  setFocus(box.querySelector('.mbtn'), true);
}
let returnFocus = null;
function closeModal(silent) {
  if (!modalOpen) return;
  if (!silent) sndBack();
  modalOpen = false; $('modal').hidden = true;
  restoreFocus();
}
function restoreFocus() {
  if (returnFocus && returnFocus.isConnected && returnFocus.offsetParent) return setFocus(returnFocus, true);
  if (view === 'jogos') setFocus(document.querySelector(`.tile[data-i="${sel}"]`), true);
  else if (view === 'jogo') setFocus($('gameBody').querySelector('[data-gp="jogar"]') || $('gameBody').querySelector('.nav'), true);
  else if (view === 'resumo') setFocus($('weekBody').querySelector('.nav'), true);
  else if (view === 'store') setFocus(document.querySelector('#viewStore .nav'), true);
  else if (view === 'downloads') setFocus($('dlList').querySelector('.nav') || $('btnDlClear'), true);
  else setFocus($('grid').querySelector('.card') || $('btnRescan'), true);
}
function confirmar(q, fn, txt) { setTimeout(() => modal(q, txt || '', [{ label: 'Sim', danger: true, fn }, { label: 'Não' }]), 0); }

function menuVoltarWindows() {
  modal('Voltar ao Windows 10 normal', 'O Windows normal volta com área de trabalho e barra de tarefas. Nada é apagado e o StarkOS continua instalado: é só abrir ele de novo pra voltar ao modo videogame.', [
    { label: 'Só desta vez', fn: () => S.consoleWindows('uma-vez') },
    { label: 'Windows normal também ao ligar o PC', fn: () => confirmar('Windows normal ao ligar?', () => S.consoleWindows('sempre'), 'Ao ligar, o PC abre no Windows 10 normal em vez do StarkOS. Dá pra desfazer em Ajustes > Sistema e permissões > Voltar ao modo StarkOS.') },
    { label: 'Cancelar' }
  ]);
}
function menuResgate(saude) {
  const conta = saude && saude.contaResgate && saude.contaResgate.length ? saude.contaResgate.join(', ') : null;
  const ponto = saude && saude.pontoRestauracao ? String(saude.pontoRestauracao) : null;
  modal('Preparação de resgate',
    'Conta de resgate: ' + (conta ? 'encontrei outra conta administradora (' + conta + ').' : 'não encontrei outra conta administradora além da sua.') + '\n' +
    'Ponto de restauração: ' + (ponto ? 'último em ' + ponto + '.' : 'não consegui ler nenhum (pode precisar de permissão).') + '\n\n' +
    'Pra deixar o PC seguro de verdade, fazemos juntos quando você estiver em casa: criar uma conta de resgate com Windows normal e senha sua, testar entrar nela e criar um ponto de restauração. O StarkOS não cria conta nem muda senha sozinho.\n\n' +
    'Se um dia a tela travar: Ctrl+Alt+Del abre o Gerenciador de Tarefas; por ele dá pra abrir o explorer.exe e voltar ao Windows normal.',
    [{ label: 'Entendi' }]);
}
function menuEnergia() {
  modal('Energia', '', [
    { label: 'Voltar ao Windows 10 normal', fn: () => menuVoltarWindows() },
    { label: 'Reiniciar o StarkOS', fn: () => { if (window.StarkUpdate) StarkUpdate.restarting(); S.power('reiniciar-starkos'); } },
    { label: 'Reiniciar o PC', fn: () => confirmar('Reiniciar o PC?', () => S.power('reiniciar')) },
    { label: 'Desligar o PC', danger: true, fn: () => confirmar('Desligar o PC?', () => S.power('desligar')) },
    { label: 'Fechar o StarkOS', fn: () => S.power('sair') },
    { label: 'Cancelar' }
  ]);
}

const FIXED = ['edge', 'explorer', YOUTUBE.id, GALERIA.id, ...TVAPPS.map(t => t.id)];
function menuTile(i) {
  const x = tiles()[i];
  if (!x || x.type !== 'item') return false; // Stark Store e Biblioteca não saem do lugar
  const it = x.it, p = i - 1, isRun = isOpen(it), isAtual = running.game && running.id === it.id;
  modal(it.name, '', [
    { label: 'Página do jogo', fn: () => openGamePage(it, 'jogos') },
    { label: isRun ? 'Continuar' : it.kind === 'game' ? 'Jogar' : 'Abrir', fn: () => launch(it) },
    ...(isRun ? [{ label: running.web && isAtual || it.kind !== 'game' ? 'Fechar o app' : 'Fechar o jogo', danger: true, fn: () => confirmar(it.kind === 'game' ? 'Fechar o jogo?' : 'Fechar o app?', () => fecharJogo(it)) }] : []),
    ...(it.kind === 'game' ? [{ label: 'Ver estrelas do jogo', fn: () => { starsGame = it.id; openView('estrelas'); } }] : []),
    ...(it.id.startsWith('epic:') ? [{ label: 'Ver conquistas na Epic', fn: () => { S.achEpic(); toast('Abra o jogo na biblioteca da Epic pra ver as conquistas'); } }] : []),
    { label: it.fixo ? 'Desafixar da tela inicial' : 'Fixar na tela inicial', fn: () => toggleFix(it) },
    { label: 'Remover da tela inicial', danger: true, fn: () => { cfg.pinned.splice(p, 1); if (sel > cfg.pinned.length) sel = cfg.pinned.length; save(); renderTiles(); setFocus(document.querySelector(`.tile[data-i="${sel}"]`), true); toast(it.name + ' saiu da tela inicial'); } },
    ...(FIXED.includes(it.id) || it.emu ? [] : [{ label: 'Desinstalar', danger: true, fn: () => desinstalar(it) }]), // jogo de emulador nao desinstala (apagaria o emulador/pasta)
    { label: 'Cancelar' }
  ]);
  return true;
}
function menuGrid(it) {
  const ja = cfg.pinned.some(p => p.id === it.id);
  modal(it.name, '', [
    { label: 'Página do jogo', fn: () => openGamePage(it, view) },
    { label: isOpen(it) ? 'Continuar' : it.kind === 'game' ? 'Jogar' : 'Abrir', fn: () => launch(it) },
    ja ? { label: 'Já está na tela inicial' } : { label: 'Colocar na tela inicial', fn: () => { pinFront(it); save(); renderTiles(); toast(it.name + ' foi pra tela inicial'); } },
    { label: (cfg.pinned.find(p => p.id === it.id) || {}).fixo ? 'Desafixar da tela inicial' : 'Fixar na tela inicial', fn: () => toggleFix(it) },
    ...(FIXED.includes(it.id) ? [] : [
      { label: 'Esconder desta lista', fn: () => { cfg.hidden = [...(cfg.hidden || []), it.id]; save(); renderGrid(); toast(it.name + ' foi escondido'); } },
      ...(it.emu ? [] : [{ label: 'Desinstalar', danger: true, fn: () => desinstalar(it) }])]),
    { label: 'Cancelar' }
  ]);
}
function mover(p, d) {
  const q = p + d;
  if (q < 0 || q >= cfg.pinned.length) return;
  [cfg.pinned[p], cfg.pinned[q]] = [cfg.pinned[q], cfg.pinned[p]];
  sel = q + 1; save(); renderTiles(); setFocus(document.querySelector(`.tile[data-i="${sel}"]`), true);
}
function desinstalar(it) {
  confirmar(`Desinstalar ${it.name}?`, async () => {
    const r = await S.uninstall(it);
    if (typeof r === 'string' && r.startsWith('pasta|')) {
      const dir = r.slice(6);
      return setTimeout(() => modal('Desinstalar ' + it.name, it.name + ' não tem um desinstalador próprio (foi instalado sem registrar no Windows). Dá pra apagar a pasta dele:\n\n' + dir + '\n\nOs saves e configurações normalmente ficam em outra pasta e não são apagados.', [
        { label: 'Apagar a pasta', fn: async () => {
          toast('Apagando ' + it.name + '...');
          const x = await S.uninstallFolder(it, dir);
          if (x === 'ok' || x === 'parcial') { cfg.pinned = cfg.pinned.filter(p => p.id !== it.id); save(); renderTiles(); await scan(); toast(x === 'ok' ? it.name + ' foi desinstalado' : it.name + ' foi removido (alguns arquivos estavam em uso)'); }
          else toast('Não deu pra apagar ' + it.name);
        } }, { label: 'Cancelar' }]), 300);
    }
    if (r === 'mcjava') {
      const fim = x => { if (x === 'ok' || x === 'parcial') { cfg.pinned = cfg.pinned.filter(p => p.id !== it.id); save(); renderTiles(); scan(); toast('Minecraft Java foi desinstalado'); } else toast('Não achei a pasta do Minecraft Java'); };
      return setTimeout(() => modal('Desinstalar Minecraft Java', 'O Minecraft Java fica na pasta .minecraft.\nQuer guardar os seus mundos?', [
        { label: 'Desinstalar e guardar meus mundos', fn: async () => { toast('Desinstalando Minecraft Java...'); fim(await S.uninstallMcJava(true)); } },
        { label: 'Apagar tudo (até os mundos)', danger: true, fn: () => confirmar('Apagar até os mundos?', async () => { toast('Apagando Minecraft Java...'); fim(await S.uninstallMcJava(false)); }, 'Os mundos salvos não vão poder ser recuperados.') },
        { label: 'Cancelar' }]), 300);
    }
    if (r === 'nada' || r === 'erro') { modal('Desinstalar ' + it.name, 'Não achei o desinstalador de ' + it.name + ' nem a pasta dele. Se quiser, tire ele só da tela inicial.', [{ label: 'Tirar da tela inicial', fn: () => { cfg.pinned = cfg.pinned.filter(p => p.id !== it.id); save(); renderTiles(); } }, { label: 'Cancelar' }]); return; }
    if (r === 'silencioso') { toast('Desinstalando ' + it.name + '...'); vigiarRemocao(it); return; }
    if (r === 'ok') setTimeout(() => modal('Desinstalando ' + it.name, 'Termine na janela do desinstalador que abriu.\nOs seus saves não são apagados.', [
      { label: 'Pronto, voltar ao StarkOS', fn: () => S.uninstallDone() }
    ]), 300);
    else toast(r === 'steam' ? 'Confirme na janela da Steam' : 'Apagando ' + it.name + '... (confirme no aviso do Windows)');
    vigiarRemocao(it);
  }, 'Isso apaga o jogo do PC. Os seus saves ficam guardados.');
}
function vigiarRemocao(it) {
  let n = 0;
  const t = setInterval(async () => {
    n++;
    const r = await S.scan(); r.apps = [GALERIA, YOUTUBE, ...TVAPPS, ...r.apps]; lib = r;
    if (![...r.games, ...r.apps].some(x => x.id === it.id)) {
      clearInterval(t);
      cfg.pinned = cfg.pinned.filter(p => p.id !== it.id);
      save(); renderTiles(); if (view === 'apps' || view === 'biblioteca') renderGrid();
      toast(it.name + ' foi desinstalado');
    }
    if (n > 36) clearInterval(t);
  }, 10000);
}

// O aviso "Deseja permitir que este app faça alterações?" fica numa tela protegida do Windows:
// nenhum programa (nem o controle) consegue clicar nela. Dá pra escolher o Windows liberar sozinho.
function menuUac(free) {
  if (free) return modal('Pedidos de permissão do Windows', 'Voltar a perguntar? O Windows vai mostrar de novo o aviso "Deseja permitir...", e nele só funciona o mouse de verdade.', [
    { label: 'Voltar a perguntar', fn: async () => { toast('Mudando...'); await uacApply(false); } }, { label: 'Cancelar' }]);
  modal('Pedidos de permissão do Windows', 'O aviso "Deseja permitir que este app faça alterações?" é uma tela protegida do Windows: nenhum programa consegue clicar nela, nem o controle. Se você liberar, o Windows para de perguntar e deixa os programas instalarem direto. Atenção: isso vale pra qualquer programa, então só baixe coisas de sites que você confia.', [
    { label: 'Liberar sozinho (sem perguntar)', fn: async () => { toast('Mudando...'); await uacApply(true); } }, { label: 'Deixar como está' }]);
}
async function uacApply(free) {
  let r = await S.uacSet(free);
  if (r === 'semadmin') { toast('Confirme com o mouse a permissão do StarkOS (só dessa vez)'); if (await S.adminSetup()) r = await S.uacSet(free); }
  const now = await S.uacGet();
  if (view === 'ajustes') { await loadSetInfo(); renderSetPanel(true); }
  toast(now === free ? (free ? 'Pronto: o Windows não vai mais perguntar' : 'Pronto: o Windows volta a perguntar') : 'Não deu pra mudar agora');
}
// Entrar sem senha: o Windows entra sozinho e o StarkOS já abre
async function menuAutologon(on) {
  if (on) return modal('Entrar sem senha', 'Voltar a pedir a senha quando ligar o PC?', [
    { label: 'Voltar a pedir a senha', fn: async () => { toast('Mudando...'); const r = await autologonApply(false); toast(r === 'ok' ? 'Pronto: o PC volta a pedir a senha' : 'Não deu pra mudar agora'); } }, { label: 'Cancelar' }]);
  const who = await S.autologonWho();
  modal('Entrar sem senha', `Quando ligar o PC, o Windows entra sozinho e o StarkOS abre direto, sem tela de bloqueio. Digite a senha da sua conta do Windows uma vez (a da conta com a sua foto${who && who.ms ? ', a senha do e-mail ' + who.user + ', não o PIN' : ''}). Ela fica guardada no cofre protegido do Windows. Atenção: qualquer pessoa que ligar o PC vai entrar direto.`, [
    { label: 'Digitar a senha', fn: () => setTimeout(async () => {
      const pw = await askSecret('Senha da conta do Windows');
      if (!pw) return;
      toast('Configurando...');
      const r = await autologonApply(true, pw);
      if (r === 'senhaerrada') return modal('Senha errada', 'O Windows não aceitou essa senha, então nada foi mudado. Use a mesma senha que você digita pra entrar no Windows' + (who && who.ms ? ' (a senha do e-mail ' + who.user + ', não o PIN)' : '') + '.', [{ label: 'Tentar de novo', fn: () => setTimeout(() => menuAutologon(false), 0) }, { label: 'Cancelar' }]);
      if (r === 'ok') { if (!(await S.getAutostart())) await S.setAutostart(true); modal('Pronto!', 'Da próxima vez que ligar o PC, ele vai direto pro StarkOS. Se a senha estiver errada, o Windows só vai pedir a senha normalmente, e aí é só tentar de novo aqui.', [{ label: 'OK' }]); }
      else toast('Não deu pra configurar agora');
    }, 0) }, { label: 'Cancelar' }]);
}
async function autologonApply(on, pw) {
  let r = await S.autologonSet(on, pw);
  if (r === 'semadmin') { toast('Confirme com o mouse a permissão do StarkOS (só dessa vez)'); if (await S.adminSetup()) r = await S.autologonSet(on, pw); }
  if (view === 'ajustes') { await loadSetInfo(); renderSetPanel(true); }
  return r;
}
// ===================== Limpeza do PC =====================
const gbs = n => n >= 1073741824 ? (n / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.max(0, Math.round(n / 1048576)) + ' MB';
let cleaning = false;
async function menuLimpeza() {
  if (cleaning) return toast('A limpeza já está acontecendo...');
  modal('Limpeza do PC', 'Procurando lixo no PC... (leva alguns segundos)', [{ label: 'Cancelar' }]);
  const r = await S.cleanScan();
  if (!modalOpen) return; // a pessoa cancelou
  if (!r || !r.list) return modal('Limpeza do PC', 'Não deu pra procurar agora. Tente de novo daqui a pouco.', [{ label: 'OK' }]);
  const list = r.list.filter(x => x.bytes > 0);
  const semLixeira = list.filter(x => x.k !== 'lixeira').reduce((t, x) => t + x.bytes, 0);
  const lix = (list.find(x => x.k === 'lixeira') || {}).bytes || 0;
  if (semLixeira + lix < 1048576) return modal('Limpeza do PC', 'O PC já está limpinho! Não achei lixo pra apagar.', [{ label: 'OK' }]);
  const linhas = list.sort((a, b) => b.bytes - a.bytes).map(x => '• ' + x.name + ': ' + gbs(x.bytes)).join('\n');
  const btns = [];
  if (lix > 0) btns.push({ label: 'Limpar tudo (' + gbs(semLixeira + lix) + ')', fn: () => setTimeout(() => runLimpeza(true), 0) });
  if (semLixeira > 0) btns.push({ label: (lix > 0 ? 'Limpar sem esvaziar a Lixeira (' : 'Limpar (') + gbs(semLixeira) + ')', fn: () => setTimeout(() => runLimpeza(false), 0) });
  btns.push({ label: 'Cancelar' });
  modal('Limpeza do PC', 'Achei ' + gbs(semLixeira + lix) + ' de lixo:\n\n' + linhas + '\n\nSó apaga arquivos temporários e restos que o PC não usa mais. Seus jogos, saves, fotos e programas não são mexidos.' + (lix > 0 ? ' A Lixeira só é esvaziada se você escolher "Limpar tudo".' : ''), btns);
}
async function runLimpeza(recycle) {
  cleaning = true;
  modal('Limpando...', 'Apagando o lixo do PC. Pode continuar usando o StarkOS, eu aviso quando terminar.', [{ label: 'OK' }]);
  const r = await S.cleanRun(recycle);
  cleaning = false;
  const freed = (r && r.freed) || 0;
  modal('Limpeza concluída!', freed > 1048576 ? 'Pronto! Liberei ' + gbs(freed) + ' no PC.' + (r && r.admin === false ? '\n\nAlgumas partes do Windows precisam da permissão do StarkOS (Ajustes > Sistema e permissões) pra serem limpas.' : '') : 'Pronto! Alguns arquivos estavam sendo usados por programas abertos e ficaram pra próxima limpeza.', [{ label: 'OK' }]);
}
// ===================== Ajustes (tela própria, estilo Xbox: categorias à esquerda, opções à direita) =====================
function applyBorda() { document.documentElement.classList.toggle('borda1', cfg.borda === 1); document.documentElement.classList.toggle('borda2', cfg.borda === 2); }
const SET_ICO = pth => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pth}</svg>`;
const SET_CATS = [
  { id: 'geral', name: 'Geral', ico: SET_ICO('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>') },
  { id: 'visual', name: 'Aparência', ico: SET_ICO('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M4 18l5.5-5 3.5 3.5L17 12l3 3.5"/>') },
  { id: 'som', name: 'Som', ico: SET_ICO('<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>') },
  { id: 'internet', name: 'Internet', ico: SET_ICO('<path d="M2.5 9a15 15 0 0 1 19 0M5.5 12.8a10.5 10.5 0 0 1 13 0M8.6 16.4a5.5 5.5 0 0 1 6.8 0"/><circle cx="12" cy="19.6" r="1" fill="currentColor" stroke="none"/>') },
  { id: 'bluetooth', name: 'Bluetooth', ico: SET_ICO('<path d="M7 8l10 8-5 4V4l5 4L7 16"/>') },
  { id: 'sistema', name: 'Sistema e permissões', ico: SET_ICO('<path d="M12 3l7 2.5V11c0 4.8-3 8.2-7 10-4-1.8-7-5.2-7-10V5.5z"/><path d="M9 11.8l2.2 2.2L15.5 9.7"/>') },
  { id: 'diag', name: 'Diagnóstico', ico: SET_ICO('<path d="M3 12h4l2.5-6 4 12L16 12h5"/>') },
  { id: 'sobre', name: 'Atualizações e sobre', ico: SET_ICO('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>') }
];
async function loadDiag() {
  if (setCache.diagBusy) return; setCache.diagBusy = true;
  const d = await callOpt(['diagInfo', 'getDiag', 'diagnostico'], 'diag:info');
  setCache.diag = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  setCache.diagBusy = false;
  if (view === 'ajustes' && setCat === 'diag') renderSetPanel(true);
}
async function copiarRelatorio() {
  toast('Preparando o relatório...');
  const r = await callOpt(['diagCopy', 'copyDiag', 'copiarRelatorio'], 'diag:copy');
  if (r && r.ok) return toast('Relatório copiado! É só colar na conversa');
  const texto = typeof r === 'string' ? r : r && (r.text || r.texto || r.report || r.relatorio);
  if (texto) {
    try { await navigator.clipboard.writeText(texto); return toast('Relatório copiado! É só colar na conversa'); } catch (e) {}
    return toast('Relatório pronto pra colar');
  }
  if (r === true || (r && r.ok)) return toast('Relatório copiado! É só colar na conversa');
  // sem o IPC novo: usa o relatório que já existia (arquivo na pasta Downloads)
  const f = await S.report().catch(() => null);
  if (f) modal('Relatório salvo', 'O arquivo "' + f.name + '" foi salvo na pasta Downloads do PC. Pra me mandar: na conversa comigo, aperte o clipe (anexar) e escolha esse arquivo.', [{ label: 'Abrir a pasta Downloads', fn: () => S.openDownloads() }, { label: 'OK' }]);
  else toast('Não deu pra preparar o relatório agora');
}
let setCat = 'geral', setInfo = {}, setCache = {};
async function loadNet() { if (setCache.netBusy) return; setCache.netBusy = true; try { setCache.net = await S.netInfo(); } catch (e) { setCache.net = { adapters: [], nets: [] }; } setCache.netBusy = false; if (view === 'ajustes' && setCat === 'internet') renderSetPanel(true); }
async function loadBt() { if (setCache.btBusy) return; setCache.btBusy = true; try { const [l, h] = await Promise.all([S.btList(), S.btHas()]); setCache.bt = l; setCache.btHas = h; } catch (e) { setCache.bt = []; } setCache.btBusy = false; if (view === 'ajustes' && setCat === 'bluetooth') renderSetPanel(true); }
async function wifiConnect(n) {
  let pw = null;
  if (!n.open && await S.netNeedsPw(n.ssid)) { pw = await askSecret('Senha do Wi-Fi ' + n.ssid); if (!pw) return; }
  toast('Conectando em ' + n.ssid + '...');
  const r = await S.netConnect(n.ssid, pw);
  toast(r === 'ok' ? 'Conectado em ' + n.ssid : 'Não conectou. Confira a senha');
  setCache.net = null; renderSetPanel(true);
}
async function loadSetInfo() {
  const [auto, ver, uacFree, autoLog, adm, gh, quiet, hid] = await Promise.all([S.getAutostart(), S.version(), S.uacGet(), S.autologonGet(), S.adminReady(), S.ghGet(), S.consoleQuiet ? S.consoleQuiet().catch(() => false) : false, S.hidStatus ? S.hidStatus().catch(() => null) : null]);
  setInfo = { auto, ver, uacFree, autoLog, adm, gh, quiet, hid };
}
function setRows(cat) {
  const I = setInfo, yes = v => v ? 'Sim' : 'Não';
  const after = fn => async () => { await fn(); await loadSetInfo(); renderSetPanel(true); };
  if (cat === 'geral') return [
    { t: 'Abrir ao ligar o PC', d: 'O StarkOS aparece no lugar da área de trabalho do Windows', v: yes(I.auto), fn: after(() => S.setAutostart(!I.auto)) },
    { t: 'Entrar sem senha ao ligar', d: 'O PC vai direto pro StarkOS, sem tela de bloqueio', v: yes(I.autoLog), fn: () => menuAutologon(I.autoLog) },
    { t: 'Avisos do StarkOS', d: 'Notificações próprias (download pronto, estrela nova, nível). Desligado, nada aparece por cima do jogo', v: yes(cfg.avisos !== false), fn: () => { cfg.avisos = cfg.avisos === false; save(); renderSetPanel(true); } },
    ...((cfg.hidden || []).length ? [{ t: 'Mostrar apps e jogos escondidos', d: (cfg.hidden || []).length + ' escondido(s)', v: '', fn: () => { cfg.hidden = []; save(); toast('Tudo aparece de novo'); renderSetPanel(true); } }] : [])
  ];
  if (cat === 'visual') return [
    { t: 'Papel de parede', d: cfg.wallpaper ? (cfg.wallpaper.anim ? 'Animado: ' + (ANIMS[cfg.wallpaper.anim] || '') : 'Foto ou vídeo do PC') : 'Padrão do StarkOS', v: 'Trocar', fn: () => modal('Papel de parede', '', [
      ...Object.entries(ANIMS).map(([k, n]) => ({ label: 'Animado: ' + n, fn: () => { cfg.wallpaper = { anim: k }; save(); applyWallpaper(); toast('Papel de parede: ' + n); renderSetPanel(true); } })),
      { label: 'Foto ou vídeo do PC', fn: async () => { const r = await S.pickWallpaper(); if (r) { cfg.wallpaper = r; save(); applyWallpaper(); toast('Papel de parede trocado'); renderSetPanel(true); } } },
      { label: 'Voltar' }]) },
    ...(cfg.wallpaper ? [{ t: 'Tirar o papel de parede', d: 'Volta pro fundo padrão', v: '', fn: async () => { await S.clearWallpaper(); cfg.wallpaper = null; save(); applyWallpaper(); renderSetPanel(true); } }] : []),
    { t: 'Tamanho da tela', d: 'Deixa tudo maior ou menor na TV', v: (cfg.tamanho || 105) + '%', fn: () => { const opts = [95, 100, 105, 110, 115, 120]; cfg.tamanho = opts[(opts.indexOf(cfg.tamanho || 105) + 1) % opts.length]; save(); S.setZoom(cfg.tamanho / 100); renderSetPanel(true); } },
    { t: 'Ajustar à borda da TV', d: 'Se a TV corta as beiradas da imagem, afaste tudo um pouco pra dentro', v: ['Sem borda', 'Borda pequena', 'Borda média'][cfg.borda || 0], fn: () => { cfg.borda = ((cfg.borda || 0) + 1) % 3; save(); applyBorda(); renderSetPanel(true); } }
  ];
  if (cat === 'som') return [
    { t: 'Sons de navegação', d: 'Barulhinho ao andar pelos menus', v: yes(cfg.sounds), fn: () => { cfg.sounds = !cfg.sounds; save(); renderSetPanel(true); } },
    { t: 'Música na tela inicial', d: 'Toca uma música do jogo selecionado', v: yes(cfg.music !== false), fn: () => { cfg.music = cfg.music === false; save(); musicKey = null; updateMusic(); renderSetPanel(true); } },
    { t: 'Silenciar o jogo em segundo plano', d: 'Ao ir pra tela inicial ou abrir outro jogo, o som do jogo que ficou pra trás silencia e volta ao retornar. YouTube e streaming continuam tocando', v: yes(cfg.silenciarJogoFundo !== false), fn: () => { cfg.silenciarJogoFundo = cfg.silenciarJogoFundo === false; save(); renderSetPanel(true); } }
  ];
  if (cat === 'internet') {
    const N = setCache.net;
    if (!N) { loadNet(); return [{ t: 'Procurando sua internet...', d: 'Só um instante', v: '', fn: null }]; }
    const rows = [];
    for (const a of N.adapters) rows.push({ t: a.wifi ? 'Wi-Fi conectado' + (N.wifiNow ? ': ' + N.wifiNow : '') : 'Conectado pelo cabo', d: [a.desc, a.speed ? 'velocidade ' + a.speed : '', a.ip ? 'IP ' + a.ip : ''].filter(Boolean).join(' · '), v: 'Ligado', fn: null });
    if (!N.adapters.length) rows.push({ t: 'Sem internet', d: 'Confira o cabo ou escolha uma rede Wi-Fi abaixo', v: '', fn: null });
    for (const n of N.nets) rows.push({ t: n.ssid, d: 'Rede Wi-Fi · sinal ' + n.signal + '%' + (n.open ? ' · aberta' : ' · com senha'), v: n.ssid === N.wifiNow ? 'Conectado' : 'Conectar', fn: n.ssid === N.wifiNow ? null : () => wifiConnect(n) });
    if (!N.nets.length) rows.push({ t: 'Redes Wi-Fi', d: !N.hasWifi ? 'Este PC não tem Wi-Fi (por isso só funciona pelo cabo)' : N.wifiOff ? 'O Wi-Fi do PC está desligado no Windows' : 'Nenhuma rede encontrada perto (procurei agora)', v: '', fn: null });
    rows.push({ t: 'Procurar de novo', d: 'Atualiza a lista', v: '', fn: () => { setCache.net = null; renderSetPanel(true); } });
    rows.push({ t: 'Configurações de rede do Windows', d: 'Para opções avançadas', v: '', fn: () => S.netSettings() });
    return rows;
  }
  if (cat === 'bluetooth') {
    const B = setCache.bt;
    if (!B) { loadBt(); return [{ t: 'Procurando aparelhos...', d: 'Só um instante', v: '', fn: null }]; }
    return [
      { t: 'Conectar um aparelho novo', d: 'Controle, fone, caixa de som... deixe o aparelho em modo de pareamento', v: 'Procurar', fn: () => { toast('Abrindo a procura de aparelhos...'); S.btAdd(); } },
      ...B.map(d => ({ t: d.name, d: d.on ? 'Pareado e pronto' : 'Pareado (desligado ou longe)', v: d.on ? 'Conectado' : 'Desconectado', fn: null })),
      ...(B.length ? [] : [{ t: 'Nenhum aparelho pareado', d: 'Use "Conectar um aparelho novo"', v: '', fn: null }]),
      { t: 'Procurar de novo', d: 'Atualiza a lista', v: '', fn: () => { setCache.bt = null; renderSetPanel(true); } },
      { t: 'Configurações de Bluetooth do Windows', d: 'Ligar/desligar o Bluetooth e opções avançadas', v: '', fn: () => S.btSettings() }
    ];
  }
  if (cat === 'sistema') return [
    { t: 'Voltar ao Windows 10 normal', d: 'Área de trabalho e barra de tarefas de volta, sem apagar nada. O StarkOS continua instalado', v: '', fn: () => menuVoltarWindows() },
    ...(!I.auto ? [{ t: 'Voltar ao modo StarkOS', d: 'O StarkOS volta a ser a tela inicial ao ligar o PC', v: '', fn: after(() => S.consoleWindows('starkos')) }] : []),
    { t: 'Mostrar o controle para tudo', d: !I.hid || !I.hid.available ? 'O isolamento do controle não está instalado neste PC: com o menu ou o teclado abertos, alguns jogos ainda enxergam o controle' : I.hid.emergency ? 'Emergência ligada: o controle está visível para todos os programas e o isolamento está pausado. Aperte de novo pra voltar o isolamento' : I.hid.ready ? 'Emergência: mostra o controle para todos os programas na hora e pausa o isolamento (com o menu/teclado abertos, o jogo volta a enxergar o controle)' : I.hid.motivo === 'sem-admin' ? 'Falta um passo: ligue "Instalar e desinstalar sem perguntar" aqui embaixo (confirma uma vez) e o isolamento passa a funcionar' : 'O isolamento do controle está instalado, mas ainda não ficou pronto; aperte pra mostrar o controle para tudo mesmo assim', v: I.hid && I.hid.emergency ? 'Mostrando' : I.hid && I.hid.ready ? 'Isolamento pronto' : '', fn: async () => { const r = S.hidEmergency ? await S.hidEmergency().catch(() => null) : null; toast(r && r.emergency ? 'Controle visível para tudo (isolamento pausado)' : r && r.ready ? 'Isolamento do controle religado' : 'Controle visível para tudo'); await loadSetInfo(); renderSetPanel(true); } },
    { t: 'Silenciar avisos do Windows', d: 'Some com os balõezinhos e dicas do Windows por cima do jogo e do StarkOS. Reversível: desligar aqui volta ao que era antes', v: yes(I.quiet), fn: after(async () => { const r = await S.consoleQuiet(!I.quiet); toast(r ? 'Avisos do Windows silenciados' : 'Avisos do Windows de volta'); }) },
    { t: 'Instalar e desinstalar sem perguntar', d: 'O StarkOS instala da Stark Store sem o aviso do Windows. Também é o que faz o isolamento do controle funcionar e a tela de permissão aceitar o Cursor', v: yes(I.adm), fn: () => {
      if (I.adm) return after(() => S.adminRemove())();
      modal('Permitir uma vez', 'O Windows vai mostrar o aviso "Deseja permitir...".\nAperte Sim com o mouse (ou Alt + S no teclado).\nDepois disso, o StarkOS instala e desinstala sem perguntar de novo.', [
        { label: 'Continuar', fn: async () => { toast('Responda o aviso do Windows'); const ok = await S.adminSetup(); toast(ok ? 'Pronto! Não vai perguntar mais' : 'A permissão não foi dada'); await loadSetInfo(); renderSetPanel(true); } },
        { label: 'Voltar' }]);
    } },
    { t: 'Controle pelo celular', d: 'Use o app StarkOS do celular como controle, mouse e teclado do PC. No celular, abra "Controle do PC" e digite o código que aparecer aqui', v: '', fn: async () => {
      const r = await S.remotoInfo();
      modal('Controle pelo celular', 'Código para conectar: ' + r.pin + '\n\n' + (r.celulares.length ? 'Celulares conectados: ' + r.celulares.join(', ') : 'Nenhum celular conectado ainda') + '\n\nO celular e o PC precisam estar no mesmo Wi-Fi.', [{ label: 'Ok' }, ...(r.celulares.length ? [{ label: 'Desconectar todos os celulares', danger: true, fn: async () => { await S.remotoEsquecer(); toast('Celulares desconectados'); } }] : [])]);
    } },
    { t: 'Windows leve', d: 'Desliga coisas do Windows que você não usa (propagandas, coleta de dados, gravação da Xbox Game Bar, busca do menu Iniciar). Dá pra voltar quando quiser', v: yes(cfg.leve), fn: async () => {
      if (!I.adm) return toast('Ligue antes "Instalar e desinstalar sem perguntar"');
      const on = !cfg.leve; toast(on ? 'Deixando o Windows mais leve...' : 'Voltando o Windows ao normal...');
      const r = await S.winLeve(on);
      if (r === 'ok') { cfg.leve = on; save(); toast(on ? 'Pronto! O Windows ficou mais leve' : 'Pronto! O Windows voltou ao normal'); }
      else { toast('Não deu certo agora, tente de novo'); S.problem && S.problem('Windows leve não funcionou', String(r)); }
      renderSetPanel(true);
    } },
    { t: 'Pedidos de permissão do Windows', d: 'O aviso "Deseja permitir..." só aceita mouse de verdade', v: I.uacFree ? 'Liberar sozinho' : 'Perguntar', fn: () => menuUac(I.uacFree) },
    { t: 'Fechar todos os apps abertos', d: 'Fecha tudo que está aberto no PC', v: '', danger: true, fn: () => confirmar('Fechar todos os apps abertos?', () => { S.closeAll(); toast('Fechando tudo...'); }, 'Coisas que não foram salvas podem ser perdidas.') }
  ];
  if (cat === 'diag') {
    const D = setCache.diag;
    if (!D) { loadDiag(); return [{ t: 'Lendo o diagnóstico...', d: 'Só um instante', v: '', fn: null }]; }
    const ultimoErro = D.lastError || D.ultimoErro || D.erro || D.error || '';
    const saude = D.saude || {};
    const livre = saude.espacoLivreBytes ? (saude.espacoLivreBytes / 1073741824).toFixed(1).replace('.', ',') + ' GB livres' : 'não consegui ler';
    const winTxt = saude.windows ? ('Windows 10 ' + (saude.windows.versao || '') + (saude.windows.build ? ' (build ' + saude.windows.build + ')' : '') + (saude.windows.edicao ? ' · ' + saude.windows.edicao : '')) : 'não consegui ler';
    return [
      { t: 'Saúde do sistema', d: 'Modo ' + (saude.modo === 'starkos' ? 'StarkOS (videogame)' : 'Windows normal') + ' · tela inicial: ' + (saude.shellStarkOS ? 'StarkOS' : 'Windows') + ' · vigia de recuperação ' + (saude.vigiaAtivo ? 'ligado' : 'desligado'), v: '', fn: null },
      ...(saude.vigiaUltimaQueda ? [{ t: 'Última queda do vigia', d: new Date(saude.vigiaUltimaQueda.em).toLocaleString('pt-BR') + ' · ' + saude.vigiaUltimaQueda.motivo + ' · religado sozinho' + (saude.vigiaReligadas ? ' (' + saude.vigiaReligadas + ' religada(s) no total)' : ''), v: '', fn: null }] : []),
      { t: 'Última recuperação', d: saude.ultimaRecuperacao ? new Date(saude.ultimaRecuperacao).toLocaleString('pt-BR') + (saude.tentativasRecentes ? ' · ' + saude.tentativasRecentes + ' tentativa(s) recente(s)' : '') : 'Nenhuma: o StarkOS não precisou ser reaberto pelo vigia', v: '', fn: null },
      { t: 'Espaço e Windows', d: livre + ' · ' + winTxt, v: '', fn: null },
      ...(saude.updateReiniciarPendente ? [{ t: 'Windows Update esperando reiniciar', d: 'O Windows baixou atualização e quer reiniciar. Reinicie pelo menu Energia quando não estiver jogando: o StarkOS não força reinício no meio do jogo nem desliga o Windows Update', v: 'Atenção', fn: null }] : []),
      { t: 'Preparação de resgate', d: 'Conta de resgate: ' + (saude.contaResgate && saude.contaResgate.length ? saude.contaResgate.join(', ') : 'nenhuma outra encontrada') + ' · ponto de restauração: ' + (saude.pontoRestauracao || 'não consegui ler'), v: '', fn: () => menuResgate(saude) },
      { t: 'Último erro', d: ultimoErro ? ((D.lastErrorWhen ? D.lastErrorWhen + ' · ' : '') + String(ultimoErro).replace(/\s+/g, ' ')).slice(0, 140) : 'Nenhum erro registrado', v: '', fn: ultimoErro ? () => modal('Último erro', String(ultimoErro), [{ label: 'OK' }]) : null },
      ...(D.sistema || D.system ? [{ t: 'Este PC', d: String(D.sistema || D.system).slice(0, 140), v: '', fn: null }] : []),
      { t: 'Copiar relatório', d: 'Copia um resumo do que aconteceu pra você colar na conversa quando algo der errado', v: '', fn: () => copiarRelatorio() },
      { t: 'Salvar relatório em arquivo', d: 'Salva na pasta Downloads do PC', v: '', fn: async () => { const f = await S.report().catch(() => null); toast(f ? 'Relatório salvo na pasta Downloads' : 'Não deu pra salvar agora'); } },
      { t: 'Atualizar diagnóstico', d: 'Lê de novo a versão e o último erro', v: '', fn: () => { setCache.diag = null; renderSetPanel(true); } }
    ];
  }
  return [
    { t: 'Verificar atualizações', d: 'Procura uma versão nova do StarkOS', v: '', fn: () => { manualCheck = true; if (window.StarkUpdate) StarkUpdate.check(); else S.checkUpdate(); } },
    { t: 'Novidades da atualização', d: 'O que muda na versão nova, em linguagem simples', v: '', fn: async () => {
      toast('Procurando as novidades...');
      const notas = await notasAtualizacao();
      modal('Novidades da atualização', notas || 'Nenhuma novidade pra mostrar agora. Quando sair uma versão nova, o que muda aparece aqui e antes de instalar.', [{ label: 'OK' }]);
    } },
    { t: 'Versão do StarkOS', d: 'A versão instalada agora', v: I.ver || '', fn: null },
    { t: 'Enviar relatórios sozinho', d: 'Quando algo der errado, o relatório vai direto pro GitHub do StarkOS (você só me fala "deu problema")', v: I.gh ? 'Ligado' : 'Desligado', fn: () => menuGh() },
    { t: 'Botão de emergência', d: 'Se algo travar, segure o botão do meio do controle por 10 segundos: o StarkOS reinicia sozinho', v: '', fn: null }
  ];
}
async function menuGh() {
  const on = await S.ghGet();
  const save = async key => {
    toast('Conferindo a chave...');
    const r = await S.ghSet(key);
    if (r === 'ok') { toast('Pronto! Os relatórios vão sozinhos pro GitHub'); setInfo.gh = true; renderSetPanel(true); }
    else if (r === 'formato') modal('Chave inválida', 'Isso não parece uma chave do GitHub. Ela começa com "github_pat_". Copie de novo e tente outra vez.', [{ label: 'OK' }]);
    else if (r === 'recusada') modal('Chave recusada', 'O GitHub não aceitou essa chave. Confira se escolheu o projeto "starkos" e a permissão "Issues: Read and write".', [{ label: 'OK' }]);
    else if (r === 'semescrita') modal('Falta uma permissão', 'A chave funciona, mas está só com leitura. No GitHub, abra a chave (Settings > Developer settings > Fine-grained tokens > StarkOS relatórios), troque "Issues" de Read-only pra Read and write e salve. Depois tente colar de novo: a chave continua a mesma.', [{ label: 'OK' }]);
    else toast('Não deu pra guardar a chave');
  };
  modal('Enviar relatórios sozinho', (on ? 'Está ligado: quando algo der errado, o relatório vai sozinho pro GitHub.\n\n' : 'Pra ligar, crie uma chave no GitHub (a conversa com o Claude tem o passo a passo), copie ela e escolha "Colar a chave que copiei".\n\n') + 'A chave fica guardada só neste PC.', [
    { label: 'Colar a chave que copiei', fn: async () => { const k = await S.ghClip(); if (!k) return toast('Nada copiado. Copie a chave no GitHub primeiro'); save(k); } },
    { label: 'Digitar a chave', fn: async () => { const k = await askSecret('Chave do GitHub (ABC muda maiúscula/minúscula)', { visible: true }); if (k) save(k); } },
    ...(on ? [{ label: 'Enviar um relatório agora', fn: async () => { toast('Enviando...'); toast(await S.ghSendNow() ? 'Relatório enviado!' : 'Não deu pra enviar agora'); } }, { label: 'Desligar', fn: async () => { await S.ghSet(''); setInfo.gh = false; renderSetPanel(true); toast('Envio automático desligado'); } }] : []),
    { label: 'Cancelar' }]);
}
function renderSetCats() {
  $('setCats').innerHTML = SET_CATS.map(c => `<button class="scat nav${c.id === setCat ? ' on' : ''}" data-c="${c.id}"><span class="sico">${c.ico}</span>${esc(c.name)}</button>`).join('');
  $('setCats').querySelectorAll('.scat').forEach(b => {
    b.onclick = () => { const r = $('setRows').querySelector('.setrow'); if (r) setFocus(r); };
    b.onfocus = () => { if (setCat !== b.dataset.c) { setCat = b.dataset.c; $('setCats').querySelectorAll('.scat').forEach(x => x.classList.toggle('on', x === b)); renderSetPanel(false); } };
  });
}
function renderSetPanel(keep) {
  const box = $('setRows'), idx = keep && focused && focused.classList.contains('setrow') ? +focused.dataset.r : -1;
  const cat = SET_CATS.find(c => c.id === setCat);
  $('setTitle').textContent = cat ? cat.name : '';
  const rows = setRows(setCat);
  box.innerHTML = rows.map((r, i) => `<button class="setrow nav${r.danger ? ' danger' : ''}${r.fn ? '' : ' info'}" data-r="${i}"><div class="stx"><b>${esc(r.t)}</b><span>${esc(r.d || '')}</span></div>${r.v ? `<em>${esc(r.v)}</em>` : (r.fn ? '<i>›</i>' : '')}</button>`).join('');
  box.querySelectorAll('.setrow').forEach(b => { const r = rows[+b.dataset.r]; b.onclick = () => { if (r.fn) r.fn(); }; });
  if (idx >= 0) setFocus(box.querySelector(`.setrow[data-r="${Math.min(idx, rows.length - 1)}"]`), true);
}
async function renderSettings() {
  setCache = {};
  await loadSetInfo();
  renderSetCats(); renderSetPanel(false);
  setFocus($('setCats').querySelector(`.scat[data-c="${setCat}"]`), true);
}
function menuAjustes() { openView('ajustes'); }
async function menuPerfil() {
  const a = await S.achGet(), L = a.level;
  steamUser = a.steam;
  modal(curProf().name + (a.steam ? ' · ' + a.steam.name : ''), `Nível ${L.level} · ${L.name} · ${L.points} pontos`, [
    ...(a.steam && a.steam.avatar ? [{ label: 'Ver foto em tela cheia', fn: () => { shots = [a.steam.avatar]; openShot(0); } }] : []),
    a.steam ? { label: 'Mudar foto de perfil (na Steam)', fn: () => { S.editAvatar(); toast('Troque a foto na página da Steam e feche quando terminar'); } }
      : { label: 'Entrar com a Steam', fn: async () => { toast('Entre na sua conta na página da Steam'); const r = await S.steamLogin(); toast(r ? 'Conectado como ' + r.name : 'Não deu pra entrar na Steam'); refreshSteamUser(); } },
    { label: 'Minhas estrelas', fn: () => { starsGame = null; openView('estrelas'); } },
    { label: 'Trocar de perfil', fn: () => setTimeout(menuPerfis, 0) },
    ...(a.steam ? [{ label: 'Sair da Steam', danger: true, fn: async () => { await S.steamLogout(); toast('Saiu da Steam'); refreshSteamUser(); } }] : []),
    { label: 'Voltar' }
  ], a.steam && a.steam.avatar);
}

// Menu do botão do meio (com o StarkOS na frente)
async function menuJogo(info) {
  info = info || await S.gameInfo();
  if (info) setRunning(info);
  if (!info || !info.game) { if (modalOpen) closeModal(true); return; }
  if (modalOpen) closeModal(true);
  modal(info.title || 'Jogo aberto', '', [
    { label: info.web ? 'Voltar ao app' : 'Voltar ao jogo', fn: () => S.resumeGame() },
    { label: info.web ? 'Fechar o app' : 'Fechar o jogo', danger: true, fn: () => confirmar(info.web ? 'Fechar o app?' : 'Fechar o jogo?', async () => { await S.closeGame(); setRunning({ game: false }); toast('Fechado'); }) },
    { label: 'Cancelar' }
  ]);
}
let lastGameEnd = { t: 0, id: null };
let sessAtual = null; // { id, t0 } pra saber quanto durou a última sessão
function fechaSessao() {
  if (!sessAtual) return;
  const dur = Math.round((Date.now() - sessAtual.t0) / 1000);
  if (dur >= 20) { const a = atividade(); a.sessoes[sessAtual.id] = { dur, at: Date.now() }; ativSave(true); }
  sessAtual = null;
}
function setRunning(info) {
  const novoId = info && info.game ? info.id : null;
  if (sessAtual && sessAtual.id !== novoId) fechaSessao();
  if (novoId && !sessAtual) sessAtual = { id: novoId, t0: Date.now() };
  if (running.game && info && !info.game) { lastGameEnd = { t: Date.now(), id: running.id }; if (ld) hideLoading(); }
  if (ld && info && info.game && (info.id === ld.it.id || info.web || Date.now() - ld.t0 > 2500)) finishLoading();
  const was = running.game;
  running = info || { game: false };
  musicKey = null; updateMusic();
  tilesSig = '';
  renderTiles(); renderActivity(true);
  if (!running.game) refreshActivity();
  if (!running.game) { stopLive(); useSnap(false); }
  else if (!was || info.hwnd !== liveHwnd) { stopLive(); useSnap(false); liveHwnd = info.hwnd; startLive(); }
  else if (!liveStream && !snapMode) startLive();
}
S.onOverlay(info => menuJogo(info));
S.onRunning(info => setRunning(info));
let libBusy = false;
S.onLibChanged(async () => { if (libBusy) return; libBusy = true; await scan(false); libBusy = false; });
S.onOpenView(v => { if (modalOpen) closeModal(true); if (v.startsWith('ajustes:')) { setCat = v.slice(8); v = 'ajustes'; } openView(v); });

// ===================== Teclado na tela (dentro do StarkOS) =====================
const KB_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKLÇ', 'ZXCVBNM'];
function buildKb(box, onKey) {
  box.innerHTML = KB_ROWS.map(r => `<div>${[...r].map(c => `<button class="key nav" data-k="${c}">${c}</button>`).join('')}</div>`).join('') +
    `<div><button class="key wide nav" data-k=" ">Espaço</button><button class="key wide nav" data-k="del">Apagar</button><button class="key wide go nav" data-k="ok">OK</button></div>`;
  box.querySelectorAll('.key').forEach(b => b.onclick = () => { sndMove(); onKey(b.dataset.k); });
}
let askResolve = null, askVal = '';
function askText(title, initial) {
  return new Promise(res => {
    askResolve = res; askVal = initial || '';
    $('askT').textContent = title; $('askQ').textContent = askVal;
    buildKb($('askKb'), k => {
      if (k === 'ok') return closeAsk(askVal.trim() || null);
      askVal = k === 'del' ? askVal.slice(0, -1) : (askVal + (askVal ? k.toLowerCase() : k)).slice(0, 24);
      $('askQ').textContent = askVal;
    });
    $('ask').hidden = false; modalOpen = true;
    setFocus($('askKb').querySelector('[data-k="Q"]'), true);
  });
}
// teclado pra senha: maiúsculas e minúsculas, símbolos, e a senha aparece como bolinhas
function askSecret(title, opts) {
  return new Promise(res => {
    askResolve = res; askVal = '';
    let up = false, show = !!(opts && opts.visible);
    const rows = ['1234567890', 'qwertyuiop', 'asdfghjklç', 'zxcvbnm_-.', '!@#$%&*/:?'];
    const draw = () => { $('askQ').textContent = show ? askVal : '•'.repeat(askVal.length); };
    const build = () => {
      const keep = focused && focused.dataset ? focused.dataset.k : null;
      const box = $('askKb');
      box.innerHTML = rows.map(r => `<div>${[...r].map(c => { const k = up ? c.toUpperCase() : c; return `<button class="key nav" data-k="${esc(k)}">${esc(k)}</button>`; }).join('')}</div>`).join('') +
        `<div><button class="key wide nav" data-k="shift">${up ? 'abc' : 'ABC'}</button><button class="key wide nav" data-k="show">${show ? 'Esconder' : 'Ver'}</button><button class="key wide nav" data-k="paste">Colar</button><button class="key wide nav" data-k="del">Apagar</button><button class="key wide go nav" data-k="ok">OK</button></div>`;
      box.querySelectorAll('.key').forEach(b => b.onclick = () => {
        sndMove(); const k = b.dataset.k;
        if (k === 'ok') return closeAsk(askVal || null);
        if (k === 'shift') { up = !up; return build(); }
        if (k === 'show') { show = !show; draw(); return build(); }
        if (k === 'paste') { S.ghClip().then(t => { if (t) { askVal = (askVal + t).slice(0, 256); draw(); } else toast('Nada copiado'); }); return; }
        askVal = k === 'del' ? askVal.slice(0, -1) : (askVal + k).slice(0, 256);
        draw();
      });
      const f = keep && [...box.querySelectorAll('.key')].find(b => b.dataset.k.toLowerCase() === keep.toLowerCase() || (keep === 'shift' && b.dataset.k === 'shift') || (keep === 'show' && b.dataset.k === 'show'));
      setFocus(f || box.querySelector('[data-k="q"],[data-k="Q"]'), true);
    };
    $('askT').textContent = title; draw();
    $('ask').hidden = false; modalOpen = true;
    build();
  });
}
function closeAsk(v) { $('ask').hidden = true; modalOpen = false; const r = askResolve; askResolve = null; askVal = ''; $('askQ').textContent = ''; restoreFocus(); if (r) r(v); }

// ===================== Busca geral =====================
let bq = '', bT = null, friendsCache = null;
function renderSearchView() {
  $('bq').textContent = bq;
  buildKb($('bkb'), k => {
    if (k === 'ok') return doBusca(true);
    bq = k === 'del' ? bq.slice(0, -1) : (bq + k.toLowerCase());
    $('bq').textContent = bq;
    clearTimeout(bT); bT = setTimeout(() => doBusca(false), 450);
  });
  setFocus($('bkb').querySelector('[data-k="Q"]'), true);
  if (bq) doBusca(false);
}
// A lupa procura em tudo: o que já está no PC, todos os jogos da Steam, jogos de outras plataformas e de navegador, e todos os apps.
// Todos os resultados usam o mesmo cartão, com etiqueta dizendo se funciona com controle.
let bSeq = 0;
const CTRL_TXT = { sim: 'Funciona com controle', parcial: 'Controle em parte', nao: 'Mouse e teclado', mouse: 'Controle vira mouse', '?': 'Controle: sem informação' };
const ctrlTag = c => c ? `<div class="rcctrl ${c === 'sim' ? 'ok' : c === 'parcial' || c === 'mouse' ? 'meio' : c === 'nao' ? 'nao' : ''}">${c === 'sim' || c === 'parcial' || c === 'mouse' ? ICON.pad : ICON.kb}${CTRL_TXT[c] || ''}</div>` : '';
function rcard(o, attrs) {
  return `<button class="rc nav" ${attrs}><div class="rcimg ${o.icon ? 'ico' : ''}">${o.img ? `<img src="${esc(o.img)}" alt="" onerror="this.remove()">` : `<span>${esc((o.name || '?')[0])}</span>`}</div>
    <div class="rcname">${esc(o.name)}</div><div class="rcmeta">${o.inst ? '<em class="binst">Instalado</em>' : esc(o.sub || '')}</div>${ctrlTag(o.ctrl)}</button>`;
}
async function doBusca(withStore) {
  const t = bq.trim().toLowerCase(), box = $('bres'), seq = ++bSeq;
  if (!t) { box.innerHTML = '<p class="muted">Procure qualquer jogo ou aplicativo: da Steam, de outras plataformas, de navegador e da loja de apps.</p>'; return; }
  const nn = x => String(x).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const has = x => nn(x).includes(nn(t));
  const mine = lib ? [...lib.games, ...lib.apps].filter(g => has(g.name)).slice(0, 8) : [];
  const instOf = name => lib && [...lib.games, ...lib.apps].find(x => nn(x.name) === nn(name));
  box.innerHTML = (mine.length ? `<h3 class="frh">No seu PC</h3><div class="rgrid">${mine.map((a, i) => `<button class="rc nav" data-mi="${i}"><div class="rcimg pic">${picHtml(a)}</div><div class="rcname">${esc(a.name)}</div><div class="rcmeta"><em class="binst">Instalado</em></div></button>`).join('')}</div>` : '') +
    '<div id="bsteam"></div><div id="bother"></div><div id="bapps"></div><p class="muted" id="bwait">Procurando em todas as lojas...</p>';
  box.querySelectorAll('[data-mi]').forEach(b => { const it = mine[+b.dataset.mi]; paintBg(b.querySelector('.pic'), it); b.onclick = () => jaTenho(it); });
  if (!withStore && t.length < 2) { $('bwait').remove(); return; }
  const fill = (id, title, html, bind) => { const el = $(id); if (!el || seq !== bSeq) return; el.innerHTML = html ? `<h3 class="frh">${title}</h3><div class="rgrid">${html}</div>` : ''; bind && bind(el); };
  const jobs = [
    ST.get('search', { term: t, start: 0 }).then(async r => {
      const items = (r && r.items || []).slice(0, 12);
      fill('bsteam', 'Jogos da Steam', items.map((g, i) => rcard({ img: g.img, name: g.name, sub: priceTxt(g), inst: lib && lib.games.some(x => x.id === 'steam:' + g.id), ctrl: '?' }, `data-sg="${i}"`)).join(''), el => el.querySelectorAll('[data-sg]').forEach(b => { const g = items[+b.dataset.sg]; b.onclick = () => { const it = lib && lib.games.find(x => x.id === 'steam:' + g.id); if (it) return jaTenho(it); openView('store'); setTimeout(() => go('game', g.id), 400); }; }));
      if (!items.length) return;
      const c = await ST.get('ctrl', items.map(g => g.id)) || {};
      if (seq !== bSeq) return;
      items.forEach((g, i) => { const b = document.querySelector(`#bsteam [data-sg="${i}"]`); if (!b) return; const old = b.querySelector('.rcctrl'); const tmp = document.createElement('div'); tmp.innerHTML = ctrlTag(c[g.id] || '?'); if (old && tmp.firstChild) old.replaceWith(tmp.firstChild); });
    }),
    ST.get('othergames', t).then(r => {
      const items = r || [];
      fill('bother', 'Outras plataformas e navegador', items.map((g, i) => rcard({ img: g.img, icon: /favicons/.test(g.img || ''), name: g.name, sub: g.store + (g.price ? ' · US$ ' + g.price : ''), inst: !g.more && instOf(g.name), ctrl: g.ctrl }, `data-og="${i}"`)).join(''), el => el.querySelectorAll('[data-og]').forEach(b => { const g = items[+b.dataset.og]; b.onclick = () => {
        const it = !g.more && instOf(g.name); if (it) return jaTenho(it);
        sndOk();
        if (g.how === 'winget') return appClick({ id: g.value, name: g.name, src: 'winget' });
        if (g.how === 'store') return appClick({ id: g.value, name: g.name, src: 'msstore' });
        ST.openWeb('web', g.value);
      }; }));
    }),
    (async () => {
      const cat = ((sData && sData.apps) || (sData.apps = await ST.get('apps')) || []).filter(a => has(a.name));
      const more = (await ST.get('appsearch', t) || []).filter(m => has(m.name) || cat.length + 0 < 3);
      const all = [...cat, ...more.filter(m => !cat.some(c => nn(c.name) === nn(m.name)))].slice(0, 12);
      fill('bapps', 'Aplicativos', all.map((a, i) => rcard({ img: a.icon && a.icon.startsWith('data:') ? a.icon : '', icon: true, name: a.name, sub: a.src === 'msstore' || /^(msq:|[0-9A-Z]{12}$)/.test(a.id) ? 'Microsoft Store' : 'Instalador oficial', inst: installedApp(a), ctrl: a.pad ? 'sim' : 'mouse' }, `data-ai="${i}"`)).join(''), el => el.querySelectorAll('[data-ai]').forEach(b => {
        const a = all[+b.dataset.ai];
        b.onclick = () => { const it = installedApp(a); if (it) return jaTenho(it); appClick(a); };
        if (a.icon && !a.icon.startsWith('data:')) ST.icon(a.icon).then(d => { if (d) { a.icon = d; const ic = b.querySelector('.rcimg'); if (ic) ic.innerHTML = `<img src="${d}" alt="">`; } });
      }));
    })()
  ];
  await Promise.allSettled(jobs);
  const w = $('bwait'); if (w && seq === bSeq) { if (box.querySelectorAll('.nav').length) w.remove(); else w.textContent = 'Nada encontrado com esse nome.'; }
}
function jaTenho(it) {
  modal(it.name, (it.kind === 'game' ? 'Você já tem esse jogo instalado no PC.' : 'Você já tem esse aplicativo instalado no PC.'), [
    { label: it.kind === 'game' ? 'Jogar' : 'Abrir', fn: () => setTimeout(() => launch(it), 0) }, { label: 'Cancelar' }]);
}

// ===================== Papéis de parede animados =====================
const ANIMS = { espaco: 'Espaço', chuva: 'Chuva', aurora: 'Aurora', cidade: 'Cidade à noite' };
let animRaf = null;
function startAnim(kind) {
  const cv = document.createElement('canvas'); $('wall').appendChild(cv);
  const x = cv.getContext('2d'); let W, H;
  const size = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  size(); addEventListener('resize', size);
  const R = n => Math.random() * n;
  const stars = Array.from({ length: 260 }, () => ({ x: R(1), y: R(1), r: R(1.6) + 0.3, p: R(6) }));
  const drops = Array.from({ length: 380 }, () => ({ x: R(1), y: R(1), l: R(18) + 10, v: R(0.012) + 0.012 }));
  const build = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, w: 1 / 40 + R(0.02), h: R(0.35) + 0.12 }));
  const wins = build.flatMap(b => Array.from({ length: 14 }, () => ({ b, x: R(1), y: R(1), on: Math.random() < 0.4 })));
  let shoot = null, t = 0;
  const draw = () => {
    t += 1;
    if (!document.hasFocus()) { animRaf = requestAnimationFrame(draw); return; }
    if (kind === 'espaco') {
      const g = x.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.5, H * 0.5, W * 0.8); g.addColorStop(0, '#18265a'); g.addColorStop(1, '#03050f'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (const s of stars) { const a = 0.5 + 0.5 * Math.sin(t / 40 + s.p); x.fillStyle = `rgba(220,230,255,${a})`; x.beginPath(); x.arc(((s.x + t * 0.00002) % 1) * W, s.y * H, s.r, 0, 7); x.fill(); }
      if (!shoot && Math.random() < 0.004) shoot = { x: R(W), y: R(H * 0.4), k: 0 };
      if (shoot) { shoot.k += 1; const sx = shoot.x + shoot.k * 14, sy = shoot.y + shoot.k * 6; const gr = x.createLinearGradient(sx - 120, sy - 50, sx, sy); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.9)'); x.strokeStyle = gr; x.lineWidth = 2; x.beginPath(); x.moveTo(sx - 120, sy - 50); x.lineTo(sx, sy); x.stroke(); if (shoot.k > 40) shoot = null; }
    } else if (kind === 'chuva') {
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1a33'); g.addColorStop(1, '#050a14'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(160,190,255,.35)'; x.lineWidth = 1.2; x.beginPath();
      for (const d of drops) { d.y += d.v; if (d.y > 1) { d.y = -0.05; d.x = R(1); } x.moveTo(d.x * W, d.y * H); x.lineTo(d.x * W - 3, d.y * H + d.l); }
      x.stroke();
    } else if (kind === 'aurora') {
      x.fillStyle = '#030a16'; x.fillRect(0, 0, W, H);
      for (let k = 0; k < 3; k++) {
        const g = x.createLinearGradient(0, 0, 0, H); const c = ['54,255,170', '120,90,255', '40,180,255'][k];
        g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.45, `rgba(${c},.28)`); g.addColorStop(1, `rgba(${c},0)`);
        x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
        for (let i = 0; i <= 40; i++) { const px = i / 40 * W; x.lineTo(px, H * 0.35 + Math.sin(i / 5 + t / (90 + k * 30) + k) * H * 0.12); }
        x.lineTo(W, H); x.fill();
      }
      for (const s of stars.slice(0, 120)) { x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(s.x * W, s.y * H * 0.5, 1.2, 1.2); }
    } else {
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120a2e'); g.addColorStop(0.7, '#3a1a4f'); g.addColorStop(1, '#ff7a59'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (const b of build) { x.fillStyle = '#0a0716'; x.fillRect(b.x * W, H * (1 - b.h), b.w * W + 2, H * b.h); }
      if (t % 30 === 0) for (const w of wins) if (Math.random() < 0.02) w.on = !w.on;
      for (const w of wins) if (w.on) { x.fillStyle = 'rgba(255,214,120,.85)'; x.fillRect((w.b.x + w.x * w.b.w * 0.8) * W, H * (1 - w.b.h + w.y * w.b.h * 0.9), 4, 6); }
    }
    animRaf = requestAnimationFrame(draw);
  };
  draw();
}

// ===================== Música de fundo =====================
// Com um jogo aberto: a música do jogo (o som do jogo fica mudo). Sem jogo: a música do jogo selecionado.
// Jogos da Steam: música do trailer oficial. Outros: a música que o jogador escolheu, ou a música do StarkOS.
const bgm = new Audio(); bgm.loop = true; bgm.volume = 0;
const steamMusicCache = {};
let musicKey = null, musicT = null, fadeT = null, synth = null;
function fadeTo(v, done) {
  clearInterval(fadeT);
  fadeT = setInterval(() => {
    const d = v - bgm.volume;
    if (Math.abs(d) < 0.03) { bgm.volume = v; clearInterval(fadeT); if (done) done(); }
    else bgm.volume = Math.max(0, Math.min(1, bgm.volume + Math.sign(d) * 0.03));
  }, 60);
}
function startSynth() {
  if (synth) return;
  try {
    const a = new AudioContext(), out = a.createGain(), lp = a.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1100; out.gain.value = 0; out.connect(a.destination); lp.connect(out);
    out.gain.linearRampToValueAtTime(0.05, a.currentTime + 3);
    const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
    let i = 0;
    const play = () => {
      const t = a.currentTime;
      for (const f of chords[i++ % chords.length]) for (const det of [-3, 3]) {
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 1.5); g.gain.linearRampToValueAtTime(0.0001, t + 5.2);
        o.connect(g).connect(lp); o.start(t); o.stop(t + 5.4);
      }
    };
    play();
    synth = { a, out, t: setInterval(play, 4500) };
  } catch (e) {}
}
function stopSynth() {
  if (!synth) return;
  const x = synth; synth = null;
  try { x.out.gain.linearRampToValueAtTime(0.0001, x.a.currentTime + 1); } catch (e) {}
  setTimeout(() => { clearInterval(x.t); x.a.close().catch(() => {}); }, 1200);
}
function stopMusic() { musicKey = null; fadeTo(0, () => bgm.pause()); stopSynth(); }
function musicItem() {
  const all = [...cfg.pinned, ...(lib ? [...lib.games, ...lib.apps] : [])];
  if (running.game && running.id) { const r = all.find(x => x.id === running.id); if (r && r.kind === 'game') return r; }
  const c = cur();
  return c && c.type === 'item' && c.it.kind === 'game' ? c.it : null;
}
function updateMusic() {
  clearTimeout(musicT);
  musicT = setTimeout(async () => {
    if (cfg.music === false || !document.hasFocus() || view === 'capturas' || ed) return stopMusic();
    const it = musicItem();
    const key = it ? it.id : 'starkos';
    if (key === musicKey) return;
    musicKey = key;
    // sorteia uma música do jogo (uma vez por jogo enquanto o StarkOS está aberto)
    let url = null;
    if (it) {
      if (!(it.id in steamMusicCache)) {
        const list = it.id.startsWith('steam:') ? await S.steamMusic(it.id.slice(6)) : await S.findMusic(it.name);
        steamMusicCache[it.id] = list && list.length ? list[Math.floor(Math.random() * list.length)] : null;
      }
      url = steamMusicCache[it.id];
    }
    if (musicKey !== key) return;
    if (url) {
      stopSynth();
      fadeTo(0, () => { bgm.src = url; bgm.currentTime = 0; bgm.play().then(() => fadeTo(0.35)).catch(() => { startSynth(); }); });
    } else { fadeTo(0, () => bgm.pause()); startSynth(); }
  }, 700);
}
window.addEventListener('blur', stopMusic);
window.addEventListener('focus', () => { musicKey = null; updateMusic(); });

// ===================== Tela de boas-vindas =====================
let welcomeOn = false, wSel = 0;
function pickProfile() {
  const p = profs.list[wSel];
  if (p && p.id !== profs.active) { S.profSwitch(p.id); return; }
  showWelcome.close();
}
async function showWelcome() {
  const w = $('welcome'); welcomeOn = true;
  const h = new Date().getHours();
  profs = await S.profList();
  const name = curProf().name;
  wSel = Math.max(0, profs.list.findIndex(p => p.id === profs.active));
  $('wProfs').innerHTML = profs.list.length > 1 ? profs.list.map((p, i) => `<button class="wp${i === wSel ? ' on' : ''}" data-i="${i}"><span style="background:${p.color}">${esc(p.name[0].toUpperCase())}</span>${esc(p.name)}</button>`).join('') : '';
  $('wProfs').querySelectorAll('.wp').forEach(b => b.onclick = () => { wSel = +b.dataset.i; pickProfile(); });
  $('wGo').textContent = profs.list.length > 1 ? 'Escolha o seu perfil: ◀ ▶ e A' : 'Aperte A (ou ✕) pra começar';
  $('wHi').textContent = (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + ', ' + name;
  const tickW = () => { const d = new Date(); $('wClock').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); const ds = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); $('wDate').textContent = ds[0].toUpperCase() + ds.slice(1); };
  tickW(); const ti = setInterval(tickW, 1000);
  const info = [];
  try { const a = await S.achGet(); info.push(`${starSvg('dourada', 22)} Nível ${a.level.level} · ${esc(a.level.name)}`); } catch (e) {}
  const top = Object.entries(playtime).sort((a, b) => b[1] - a[1])[0];
  if (top) { const g = cfg.pinned.find(p => p.id === top[0]); if (g) info.push(`🎮 Mais jogado: ${esc(g.name)} · ${fmtT(top[1])}`.replace('🎮 ', '')); }
  $('wInfo').innerHTML = info.map(x => `<span>${x}</span>`).join('');
  if (steamUser) S.friends().then(r => { if (r && r.list.length && welcomeOn) { const on = r.list.filter(f => f.state !== 'offline').length; $('wInfo').insertAdjacentHTML('beforeend', `<span>${on} amigo(s) online</span>`); } });
  w.hidden = false; w.classList.add('in');
  beep([392, 523, 659, 784], 0.6, 0.12, 'triangle');
  const close = () => { if (!welcomeOn) return; welcomeOn = false; clearInterval(ti); w.classList.add('out'); setTimeout(() => { w.hidden = true; w.classList.remove('in', 'out'); }, 600); updateMusic(); };
  showWelcome.close = close;
  if (profs.list.length < 2) setTimeout(close, 9000);
}

// ===================== Perfis =====================
const PCOLORS = ['#3d6bff', '#7b3fe4', '#d6336c', '#1f8a5b', '#e09b1a', '#0b8f9a'];
async function menuPerfis() {
  profs = await S.profList();
  modal('Perfis', 'Cada perfil tem a sua tela inicial, estrelas, tempo de jogo e conta da Steam.', [
    ...profs.list.map(p => ({ label: (p.id === profs.active ? '● ' : '') + p.name, fn: () => { if (p.id !== profs.active) { toast('Trocando pra ' + p.name + '...'); S.profSwitch(p.id); } } })),
    { label: '+ Novo perfil', fn: async () => { const n = await askText('Nome do novo perfil'); if (n) { profs = await S.profCreate(n, PCOLORS[profs.list.length % PCOLORS.length]); toast('Perfil ' + n + ' criado'); } } },
    { label: 'Mudar o nome deste perfil', fn: async () => { const n = await askText('Novo nome', curProf().name); if (n) { profs = await S.profRename(profs.active, n); applyPhoto(); toast('Nome trocado'); } } },
    ...(profs.list.length > 1 ? [{ label: 'Apagar um perfil', danger: true, fn: () => setTimeout(() => modal('Apagar qual?', 'Apaga a tela inicial, as estrelas e o tempo de jogo dele.', [
      ...profs.list.filter(p => p.id !== 'principal' && p.id !== profs.active).map(p => ({ label: p.name, danger: true, fn: () => confirmar('Apagar ' + p.name + '?', async () => { profs = await S.profDelete(p.id); toast('Perfil apagado'); }) })),
      { label: 'Voltar' }
    ]), 0) }] : []),
    { label: 'Voltar' }
  ]);
}

// ===================== Amigos (Steam) =====================
let friendId = null, frTimer = null;
async function renderFriends() {
  const body = $('frBody');
  clearTimeout(frTimer);
  if (!steamUser) await refreshSteamUser();
  if (!steamUser) {
    $('frTitle').textContent = 'Amigos';
    body.innerHTML = emptyHtml(ICON.people, 'Seus amigos da Steam', 'Entre com a sua conta da Steam pra ver os seus amigos e o que eles estão jogando.', '<button class="pill nav" id="frLogin">Entrar com a Steam</button>');
    $('frLogin').onclick = async () => { toast('Entre na sua conta na página da Steam'); const r = await S.steamLogin(); await refreshSteamUser(); toast(r ? 'Conectado como ' + r.name : 'Não deu pra entrar'); renderFriends(); };
    setFocus($('frLogin'), true); return;
  }
  if (friendId) return renderFriend(friendId);
  $('frTitle').textContent = 'Amigos';
  if (!body.querySelector('.frgrid')) body.innerHTML = '<p class="muted">Carregando seus amigos...</p>' + skelRows(4);
  let r = null;
  try { r = await S.friends(); } catch (e) {}
  if (view !== 'amigos' || friendId) return;
  if (!r || !r.list.length) {
    body.innerHTML = emptyHtml(ICON.people, r && r.priv ? 'Lista de amigos privada' : 'Nenhum amigo por aqui',
      r && r.priv ? 'A sua lista de amigos está privada na Steam. Deixe ela pública nas configurações de privacidade da Steam pra aparecer aqui.' : 'Não achei amigos agora. Confira a internet e tente de novo.',
      '<button class="pill nav" id="frRetry">Tentar de novo</button>');
    $('frRetry').onclick = () => renderFriends();
    setFocus($('frRetry'), true);
    return;
  }
  const keep = focused && focused.dataset.fid;
  const grp = (t, l) => l.length ? `<h3 class="frh">${t} <small>${l.length}</small></h3><div class="frgrid">${l.map(f => `<button class="fr nav ${f.state}" data-fid="${f.id}"><img src="${esc(f.avatar)}" alt=""><div><b>${esc(f.name)}</b><span>${f.state === 'jogando' ? 'Jogando ' + esc(f.text) : f.state === 'online' ? 'Online' : esc(f.text || 'Offline')}</span></div></button>`).join('')}</div>` : '';
  body.innerHTML = grp('Jogando agora', r.list.filter(f => f.state === 'jogando')) + grp('Online', r.list.filter(f => f.state === 'online')) + grp('Offline', r.list.filter(f => f.state === 'offline'));
  body.querySelectorAll('.fr').forEach(b => b.onclick = () => { sndOk(); friendId = b.dataset.fid; renderFriend(friendId); });
  const k = keep && body.querySelector(`[data-fid="${keep}"]`);
  if (k) setFocus(k, true); else if (!focused || !focused.isConnected || focused === $('tabFriends')) setFocus(body.querySelector('.nav'), true);
  frTimer = setTimeout(() => { if (view === 'amigos' && !friendId) renderFriends(); }, 60000);
}
async function renderFriend(id) {
  const body = $('frBody');
  body.innerHTML = '<p class="muted">Carregando o perfil...</p>' + skelRows(3);
  let p = null;
  try { p = await S.friend(id); } catch (e) {}
  if (friendId === id && (!p || !p.name)) {
    body.innerHTML = emptyHtml(ICON.alert, 'Não deu pra abrir o perfil', 'Confira a internet e tente de novo.', '<button class="pill nav" id="frRetry">Tentar de novo</button>');
    $('frRetry').onclick = () => renderFriend(id);
    setFocus($('frRetry'), true);
    return;
  }
  if (friendId !== id) return;
  $('frTitle').textContent = p.name || 'Perfil';
  body.innerHTML = `
    <div class="frprof">
      <img class="frav" src="${esc(p.avatar)}" alt="">
      <div class="frinfo">
        <h2>${esc(p.name)} ${p.level ? `<span class="frlv">Nível ${p.level}</span>` : ''}</h2>
        <p class="frst ${p.online}">${esc(p.status || p.online)}</p>
        ${p.since ? `<p class="muted">Na Steam desde ${esc(p.since)}${p.location ? ' · ' + esc(p.location) : ''}</p>` : ''}
        ${p.summary ? `<p class="frsum">${esc(p.summary)}</p>` : ''}
      </div>
    </div>
    ${p.priv ? '<p class="muted">Este perfil é privado: só aparece o básico.</p>' : ''}
    ${p.games.length ? `<h3 class="frh">Jogos mais jogados</h3><div class="frgames">${p.games.map(g => `<div class="frg nav" tabindex="-1"><img src="${esc(g.logo)}" alt=""><b>${esc(g.name)}</b><span>${esc(g.total || '0')} h no total · ${esc(g.recent || '0')} h nas últimas 2 semanas</span></div>`).join('')}</div>` : ''}
    ${p.pics.length ? `<h3 class="frh">Capturas que postou</h3><div class="frpics">${p.pics.map(u => `<button class="frpic nav" data-u="${esc(u)}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>` : ''}`;
  body.querySelectorAll('.frpic').forEach(b => b.onclick = () => { shots = p.pics; openShot(p.pics.indexOf(b.dataset.u)); });
  setFocus(body.querySelector('.nav') || $('btnFrRefresh'), true);
}

// ===================== Estrelas e Constelações =====================
let starsGame = null;
async function renderStars() {
  const a = await S.achGet(), L = a.level;
  $('lvl').innerHTML = `<div class="lv"><b>Nível ${L.level} · ${esc(L.name)}</b><div class="bar"><i style="width:${L.into}%"></i></div><small>${L.points} pontos · ${L.into}/100 pro próximo nível</small></div>`;
  const body = $('starsBody');
  if (starsGame) {
    const d = starsGame === 'starkos' ? { name: 'StarkOS', list: a.os, unlocked: a.os.filter(x => x.unlocked).length } : await S.achGame(starsGame);
    $('starsTitle').textContent = d.name;
    body.innerHTML = `<div class="bigconst">${constelacao(starsGame, d.list, 900, 160)}<p>${d.unlocked} de ${d.list.length} estrelas</p></div>
      <div class="starlist">${d.list.map(x => `<div class="srow2 nav${x.unlocked ? '' : ' locked'}" tabindex="-1">${x.icon && x.unlocked ? `<img src="${esc(x.icon)}" alt="">` : starSvg(x.tier, 40, x.unlocked)}<div><b>${esc(x.name)}</b><span>${esc(x.desc || '')}</span></div><em>${STAR_NAMES[x.tier]}${x.rarity != null ? ` · ${Math.round(x.rarity * 10) / 10}% dos jogadores` : ''}${x.at ? ' · ' + new Date(x.at).toLocaleDateString('pt-BR') : ''}</em></div>`).join('')}</div>`;
    setFocus(body.querySelector('.nav'), true);
    return;
  }
  $('starsTitle').textContent = 'Estrelas';
  const all = lib ? [...lib.games, ...lib.apps] : [];
  const nn = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const isApp = (id, name) => FIXED.includes(id) || String(id).startsWith('web:') || /launcher/i.test(name || '') || (lib && lib.apps.some(x => x.id === id || nn(x.name) === nn(name)));
  const seenN = new Set();
  const games = Object.entries(a.games).filter(([id, g]) => g.total && !isApp(id, g.name)).sort((x, y) => y[1].unlocked - x[1].unlocked)
    .filter(([id, g]) => { const k = nn(String(g.name).replace(/\.exe.*$/i, '')); if (seenN.has(k)) return false; seenN.add(k); return true; });
  // foto do jogo de fundo: a capa larga da Steam cabe inteira no cartão (sem cortar)
  const capa = (id, name) => { const sid = (String(id).match(/^steam:(\d+)/) || [])[1]; const it = all.find(x => x.id === id) || all.find(x => nn(x.name) === nn(name)); const art = it && (it.art2 || it.art); const s2 = sid || (String(art || '').match(/steam\/apps\/(\d+)\//) || [])[1];
    if (s2) return { src: 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + s2 + '/header.jpg', ico: false };
    if (art) return { src: art, ico: false };
    return it && it.icon ? { src: it.icon, ico: true } : null; };
  const bg = (id, name) => { const c = capa(id, name); return c ? `<img class="ccbg${c.ico ? ' ico' : ''}" src="${esc(c.src)}" alt="" onerror="this.remove()">` : `<img class="ccbg" data-name="${esc(name)}" alt="" hidden>`; };
  const osU = a.os.filter(x => x.unlocked).length;
  body.innerHTML = `${a.steam ? `<p class="muted">Conectado à Steam como <b>${esc(a.steam.name)}</b></p>` : '<p class="muted">Entre com a Steam no seu perfil pra juntar as conquistas dos jogos da Steam.</p>'}
    <div class="constgrid">
      <button class="cc nav" data-g="starkos">${constelacao('starkos', a.os, 300, 90)}<b>StarkOS</b><span>${osU} de ${a.os.length}</span></button>
      ${games.map(([id, g]) => `<button class="cc nav${g.complete ? ' done' : ''}" data-g="${esc(id)}">${bg(id, g.name)}${constelacao(id, Array.from({ length: g.total }, (_, i) => ({ unlocked: i < g.unlocked, tier: 'azul' })), 300, 90)}<b>${esc(String(g.name).replace(/\.exe.*$/i, '').replace(/ - Atalho$/i, ''))}</b><span>${g.unlocked} de ${g.total}${g.complete ? ' · completa' : ''}</span></button>`).join('')}
    </div>`;
  body.querySelectorAll('.cc').forEach(b => b.onclick = () => { sndOk(); starsGame = b.dataset.g; renderStars(); });
  // jogos sem foto: procura a capa pelo nome (Steam) e coloca quando chegar
  body.querySelectorAll('img.ccbg[data-name]').forEach(async im => { const u = await S.artByName(im.dataset.name.replace(/\.exe.*$/i, '').replace(/ - Atalho$/i, '')); if (u) { im.src = u; im.hidden = false; } });
  setFocus(body.querySelector('.nav'), true);
}
S.onAchChanged(() => { refreshSteamUser(); actData.at = 0; refreshActivity(); if (view === 'estrelas') renderStars(); const c = cur(); if (view === 'jogos' && c && c.it) loadStats(c.it, true); });

// ===================== Capturas de tela =====================
let shots = [], shotIdx = -1;
async function renderShots() {
  shots = await S.shots();
  const g = $('shotGrid');
  const isVid = u => /\.(webm|mp4)$/i.test(u);
  g.innerHTML = shots.length ? shots.map((u, i) => `<button class="shot nav" data-s="${i}">${isVid(u) ? `<video src="${esc(u)}" muted preload="metadata"></video><span class="play">▶</span>` : `<img src="${esc(u)}" alt="">`}</button>`).join('')
    : emptyHtml(ICON.shot, 'Nenhuma captura ainda', 'Durante um jogo, aperte o botão do meio do controle e escolha "Captura de tela" ou "Gravar vídeo". Suas fotos e vídeos aparecem aqui.');
  g.querySelectorAll('.shot').forEach(b => b.onclick = () => openShot(+b.dataset.s));
  setFocus(g.querySelector('.nav'), true);
}
function showShot(i) {
  const u = shots[i], v = $('viewerVid'), im = $('viewerImg');
  if (/\.(webm|mp4)$/i.test(u)) { im.hidden = true; v.hidden = false; v.src = u; v.play().catch(() => {}); }
  else { v.pause(); v.hidden = true; im.hidden = false; im.src = u; }
}
function openShot(i) { shotIdx = i; $('viewer').hidden = false; showShot(i); modalOpen = true; sndOk(); }
function closeShot() { $('viewerVid').pause(); $('viewer').hidden = true; modalOpen = false; shotIdx = -1; restoreFocus(); }

// ===================== Editor: cortar vídeo =====================
let ed = null;
function openEditor(url) {
  const v = $('edVid');
  ed = { url, a: 0, b: 0, saving: false };
  v.src = url; v.currentTime = 0;
  v.onloadedmetadata = () => {
    // vídeos gravados às vezes não dizem a duração: descobre pulando pro fim
    if (!isFinite(v.duration)) { v.currentTime = 1e9; v.ontimeupdate = () => { v.ontimeupdate = edDraw; ed.b = v.duration; v.currentTime = 0; edDraw(); }; }
    else { ed.b = v.duration; edDraw(); }
  };
  v.ontimeupdate = edDraw;
  $('editor').hidden = false; modalOpen = true; sndOk();
}
function closeEditor() { $('edVid').pause(); $('editor').hidden = true; ed = null; modalOpen = false; restoreFocus(); }
const fmtS = t => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
function edDraw() {
  if (!ed) return;
  const v = $('edVid'), d = ed.b && isFinite(v.duration) ? v.duration : ed.b || 1;
  $('edSel').style.left = (ed.a / d * 100) + '%'; $('edSel').style.width = ((ed.b - ed.a) / d * 100) + '%';
  $('edHead').style.left = (v.currentTime / d * 100) + '%';
  $('edInfo').textContent = ed.saving ? 'Salvando o trecho... ' + Math.floor((v.currentTime - ed.a) / Math.max(0.1, ed.b - ed.a) * 100) + '%' : `Trecho: ${fmtS(ed.a)} até ${fmtS(ed.b)} (${fmtS(ed.b - ed.a)}) · agora ${fmtS(v.currentTime)}`;
}
function edKey(k) {
  const v = $('edVid'); if (!ed || ed.saving) return;
  const step = k === 'lb' || k === 'rb' ? 10 : 1;
  if (k === 'left' || k === 'lb') { v.pause(); v.currentTime = Math.max(0, v.currentTime - step); }
  else if (k === 'right' || k === 'rb') { v.pause(); v.currentTime = Math.min(ed.b || v.duration, v.currentTime + step); }
  else if (k === 'a') { ed.a = Math.min(v.currentTime, ed.b - 0.5); sndOk(); toast('Começo marcado'); }
  else if (k === 'x') { ed.b = Math.max(v.currentTime, ed.a + 0.5); sndOk(); toast('Fim marcado'); }
  else if (k === 'y') { v.currentTime = ed.a; v.play(); const stop = () => { if (ed && v.currentTime >= ed.b) { v.pause(); v.removeEventListener('timeupdate', stop); } }; v.addEventListener('timeupdate', stop); }
  else if (k === 'start') saveClip();
  else if (k === 'b') { sndBack(); closeEditor(); }
  edDraw();
}
// grava o trecho escolhido num vídeo novo (o original continua)
function saveClip() {
  const v = $('edVid'); ed.saving = true; sndOk();
  v.currentTime = ed.a; v.muted = false;
  const stream = v.captureStream();
  const type = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16000000 }), parts = [];
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  rec.onstop = async () => {
    const buf = new Uint8Array(await new Blob(parts, { type }).arrayBuffer());
    const u = await S.saveClip(ed.url, buf);
    closeEditor(); toast(u ? 'Vídeo cortado salvo na Galeria' : 'Não deu pra salvar'); renderShots();
  };
  v.onseeked = () => { v.onseeked = null; rec.start(500); v.play(); };
  const tick = () => { if (!ed) return; edDraw(); if (v.currentTime >= ed.b || v.ended) { v.pause(); rec.stop(); } else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// ===================== Downloads =====================
const fmtB = b => b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : (b / 1048576).toFixed(0) + ' MB';
const STATE_TXT = { aguardando: 'Confirme na janela da Steam', 'na fila': 'Na fila', baixando: 'Baixando', instalando: 'Instalando', pausado: 'Pausado', erro: 'Erro', concluido: 'Concluído', compactado: 'Arquivo compactado', descompactando: 'Descompactando', senha: 'Precisa de senha' };
function dlInfo(d) {
  if (d.kind === 'arc' && d.state === 'compactado') return fmtB(d.total) + ' · aperte Descompactar e acompanhe aqui';
  if (d.kind === 'arc' && d.state === 'descompactando') return d.msg || 'Descompactando...';
  if (d.kind === 'arc' && d.state === 'senha') return d.msg || 'Este arquivo tem senha: digite no teclado do StarkOS';
  if (d.kind === 'arc' && d.state === 'concluido') return d.msg || 'Pronto!';
  if (d.state === 'erro') return d.msg || 'Deu erro';
  if (d.kind === 'upd' && d.state === 'concluido') return 'Pronta! Reinicie o StarkOS pra terminar';
  if (d.state === 'concluido') return 'Pronto! Já está na tela inicial';
  if (d.kind === 'web' && d.state === 'baixando') return 'Baixado até agora: ' + fmtB(d.done) + (d.speed > 0 ? ' · ' + fmtB(d.speed) + '/s' : '');
  if (d.kind === 'web' && d.state === 'concluido') return 'Pronto! Está na pasta Downloads';
  if (!d.total) return STATE_TXT[d.state] || '';
  const sp = d.speed > 0 && d.state === 'baixando' ? ' · ' + fmtB(d.speed) + '/s' : '';
  return `${fmtB(d.done)} de ${fmtB(d.total)}${sp}`;
}
let dlsCarregou = false, dlsErro = false;
function renderDownloads() {
  const box = $('dlList');
  const active = dls.filter(d => d.state !== 'concluido' && d.state !== 'compactado').length;
  $('dlBadge').hidden = !active; $('dlBadge').textContent = active;
  if (view !== 'downloads') return;
  if (dlsErro) {
    box.innerHTML = emptyHtml(ICON.alert, 'Não deu pra ler os downloads', 'Tente de novo daqui a pouco.', '<button class="pill nav" id="dlRetry">Tentar de novo</button>');
    $('dlRetry').onclick = () => { dlsErro = false; dlsCarregou = false; renderDownloads(); carregaDownloads(); };
    return;
  }
  if (!dlsCarregou) { box.innerHTML = '<p class="muted">Carregando os downloads...</p>' + skelRows(3); return; }
  if (!dls.length) {
    box.innerHTML = emptyHtml(ICON.dl, 'Nenhum download agora', 'Tudo que você baixar na Stark Store, na Steam, na Microsoft Store ou no navegador aparece aqui.', '<button class="pill nav" id="dlStore">Abrir a Stark Store</button>');
    $('dlStore').onclick = () => { sndOk(); openView('store'); };
    return;
  }
  const keep = focused && focused.dataset.dl ? focused.dataset.dl + focused.dataset.act : null;
  const linha = d => `
    <div class="dlrow">
      ${d.img ? `<div class="dlpic" style="background-image:url('${esc(d.img)}')"></div>` : `<div class="dlpic semcapa" aria-hidden="true">${d.jogo || d.kind === 'arc' ? ICON.pad : ICON.dl}</div>`}
      <div class="dlmid">
        <div class="dlname">${esc(d.jogo ? d.jogo.nome : d.name)} <small>${esc(d.jogo ? d.jogo.sistema + (d.jogo.emulador ? ' · ' + d.jogo.emulador : '') : STATE_TXT[d.state] || '')}${d.src && !d.jogo ? ' · ' + esc(d.src) : ''}</small></div>
        <div class="bar${d.kind === 'web' && d.state === 'baixando' ? ' indet' : ''}"><i style="width:${d.kind === 'web' && d.state === 'baixando' ? 30 : d.percent || 0}%"></i></div>
        <div class="dlinfo">${esc(dlInfo(d))}${d.total && d.state !== 'compactado' && d.state !== 'concluido' ? ' · ' + (d.percent || 0) + '%' : ''}</div>
      </div>
      <div class="dlact">${d.kind === 'arc' && d.state === 'concluido' ? `${d.jogo ? `<button class="round wide nav primary" data-dl="${esc(d.id)}" data-act="openGame">${d.jogo.tipo === 'patch' ? 'É um patch — falta a ISO' : d.jogo.tipo === 'pasta-disco' ? 'É a pasta do disco — falta a imagem' : 'Abrir jogo'}</button>` : ''}${d.jogo ? '' : `<button class="round wide nav" data-dl="${esc(d.id)}" data-act="openDest">Abrir pasta</button>`}<button class="round wide nav" data-dl="${esc(d.id)}" data-act="extract">Descompactar de novo</button>` : d.kind === 'arc' && (d.state === 'compactado' || d.state === 'erro' || d.state === 'senha') ? `
        <button class="round wide nav" data-dl="${esc(d.id)}" data-act="extract">${d.state === 'senha' ? 'Digitar senha' : 'Descompactar'}</button>
        <button class="round wide nav" data-dl="${esc(d.id)}" data-act="hide">Ocultar</button>` : d.kind === 'arc' && d.state === 'descompactando' ? `<button class="round wide nav danger" data-dl="${esc(d.id)}" data-act="cancelExtract">Cancelar</button>` : d.kind === 'arc' ? `<button class="round wide nav" data-dl="${esc(d.id)}" data-act="hide">Ocultar</button>` : d.kind === 'upd' && d.state === 'concluido' ? `<button class="round wide nav" data-dl="upd" data-act="install">Reiniciar agora</button>` : d.state === 'concluido' ? '' : d.kind === 'web' || d.kind === 'ms' ? `
        <button class="round wide nav" data-dl="${esc(d.id)}" data-act="hide">Ocultar</button>` : `
        <button class="round wide nav" data-dl="${esc(d.id)}" data-act="${d.state === 'pausado' || d.state === 'erro' ? 'resume' : 'pause'}">${d.state === 'pausado' || d.state === 'erro' ? 'Continuar' : 'Pausar'}</button>
        <button class="round wide nav danger" data-dl="${esc(d.id)}" data-act="cancel">Cancelar</button>`}
      </div>
    </div>`;
  // seções: o que está acontecendo agora, o que espera descompactar e o pronto
  const secoes = [
    ['Baixando agora', dls.filter(d => d.state !== 'concluido' && d.state !== 'compactado')],
    ['Prontos pra descompactar', dls.filter(d => d.state === 'compactado')],
    ['Concluídos', dls.filter(d => d.state === 'concluido')]
  ];
  box.innerHTML = secoes.filter(([, itens]) => itens.length)
    .map(([titulo, itens]) => `<h3 class="dlsec">${titulo} <small>${itens.length}</small></h3>` + itens.map(linha).join('')).join('');
  box.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => dlAction(b.dataset.dl, b.dataset.act));
  if (keep) { const k = [...box.querySelectorAll('[data-dl]')].find(b => b.dataset.dl + b.dataset.act === keep); if (k) setFocus(k, true); else if (!focused || !focused.isConnected) setFocus(box.querySelector('.nav') || $('btnDlClear'), true); }
}
let arcSenhaPedindo = null; const arcSenhaVista = new Set();
async function pedeSenhaArc(d, forcar) {
  const chave = d.id + ':' + (d.senhaPedido || 0);
  if (arcSenhaPedindo || (!forcar && arcSenhaVista.has(chave))) return;
  if (modalOpen && $('ask').hidden) return; // outra tela aberta: o botao Digitar senha continua la
  arcSenhaPedindo = d.id; arcSenhaVista.add(chave);
  try {
    const titulo = (d.senhaErro ? 'Senha errada, tente de novo: ' : 'Senha do arquivo: ') + d.name;
    let pw = await askSecret(titulo); // teclado do StarkOS, mascarado, Ver/Esconder, B cancela, OK confirma
    if (pw) { toast('Descompactando: acompanhe o progresso aqui'); await ST.dlExtractPass(d.id, pw); }
    pw = null; // senha nao fica guardada na tela
  } finally { arcSenhaPedindo = null; }
}
async function dlAction(id, act) {
  if (act === 'pause') { const r = await ST.dlPause(id); if (r === 'upd') return toast('A atualização não pode ser pausada, mas termina sozinha'); if (r === 'steam') toast('A pausa dos jogos da Steam fica na tela de downloads da Steam'); }
  else if (act === 'resume') { const r = await ST.dlResume(id); if (r === 'steam') toast('Aperte "Continuar" na tela de downloads da Steam'); }
  else if (act === 'cancel') confirmar('Cancelar o download?', () => ST.dlCancel(id));
  else if (act === 'hide') ST.dlHide(id);
  else if (act === 'extract') { const d = dls.find(x => x.id === id); if (d && d.state === 'senha') pedeSenhaArc(d, true); else { toast('Descompactando: acompanhe o progresso aqui'); ST.dlExtract(id); } }
  else if (act === 'cancelExtract') { toast('Cancelando a descompactação...'); ST.dlCancelExtract(id); }
  else if (act === 'openDest') ST.dlOpenDest(id);
  else if (act === 'openGame') {
    // duplo clique/toque repetido nao dispara duas aberturas nem cai no
    // botao focado do modal que acabou de abrir (era assim que abria a capa)
    if (dlAbrindoJogo.has(id)) return;
    dlAbrindoJogo.add(id);
    try { await dlAbrirJogo(id); } finally { setTimeout(() => dlAbrindoJogo.delete(id), 1500); }
  }
  else if (act === 'install') S.installUpdate();
}
const dlAbrindoJogo = new Set();
async function dlAbrirJogo(id) {
    const d = dls.find(x => x.id === id);
    const patch = d && d.jogo && d.jogo.tipo === 'patch';
    if (!patch) toast('Preparando ' + ((d && d.jogo && d.jogo.nome) || 'o jogo') + (d && d.jogo && d.jogo.emulador ? ' no ' + d.jogo.emulador : '') + '...');
    const r = await ST.dlOpenGame(id).catch(() => null); // revalida: se a ISO nova já entrou na pasta, abre o jogo
    if (r && r.ok) { sndOk(); toast(r.nome + ' abrindo no ' + r.emulador + ' em tela cheia', { tipo: 'ok' }); }
    // sem BIOS/patch: mensagem clara DENTRO do StarkOS, sem abrir programa
    // nenhum (antes o botao focado abria o Explorer e o 2o clique abria a capa)
    else if (r && r.erro === 'patch-sem-iso') modal('É um patch, falta a ISO original', r.msg, [
      { label: 'Entendi' }
    ], d && d.img);
    else if (r && r.erro === 'sem-bios') modal('Falta a BIOS do PlayStation 2', r.msg, [
      { label: 'Entendi' }
    ], d && d.img);
    else modal('Não deu pra abrir o jogo', (r && r.msg) || 'Tente de novo daqui a pouco.', [{ label: 'Entendi' }], d && d.img);
}
// Tela que aparece ao começar um download
let dsId = null;
function showDlScreen(id) {
  dsId = id; $('dlScreen').hidden = false; modalOpen = true;
  updDlScreen(); setFocus($('dsExit'), true);
}
function hideDlScreen() { dsId = null; $('dlScreen').hidden = true; modalOpen = false; restoreFocus(); }
function updDlScreen() {
  if (!dsId) return;
  const d = dls.find(x => x.id === dsId);
  if (!d) { hideDlScreen(); return; }
  $('dsImg').src = d.img || 'store-icon.png';
  $('dsName').textContent = d.name;
  $('dsState').textContent = STATE_TXT[d.state] || '';
  $('dsBar').style.width = (d.percent || 0) + '%';
  $('dsInfo').textContent = dlInfo(d) + (d.total ? ' · ' + (d.percent || 0) + '%' : '');
  $('dsTip').textContent = d.state === 'aguardando' ? 'A Steam abriu uma janelinha: escolha onde instalar e aperte Instalar (dá pra usar o controle).' : 'Pode sair: o download continua enquanto você joga ou usa outros apps.';
  $('dsPause').textContent = d.state === 'pausado' || d.state === 'erro' ? 'Continuar' : 'Pausar';
  $('dsPause').hidden = $('dsCancel').hidden = d.state === 'concluido';
  $('dsExit').textContent = d.state === 'concluido' ? 'Pronto' : 'Sair (continua baixando)';
}
$('dsExit').onclick = () => { sndBack(); hideDlScreen(); };
$('dsPause').onclick = () => { const d = dls.find(x => x.id === dsId); if (d) dlAction(d.id, d.state === 'pausado' || d.state === 'erro' ? 'resume' : 'pause'); };
$('dsCancel').onclick = () => { const id = dsId; hideDlScreen(); confirmar('Cancelar o download?', () => ST.dlCancel(id)); };

let dlEstadosAnt = new Map();
ST.onDownloads(list => {
  const precisa = list.find(d => d.kind === 'arc' && d.state === 'senha'); if (precisa) pedeSenhaArc(precisa, false);
  // acabou de descompactar um jogo e ele está nesta tela: oferece abrir na
  // hora, com capa (fora daqui, o aviso do canto já mostra nome/tamanho/destino)
  const pronto = list.find(d => d.kind === 'arc' && d.state === 'concluido' && d.jogo && dlEstadosAnt.get(d.id) === 'descompactando');
  dlEstadosAnt = new Map(list.map(d => [d.id, d.state]));
  dlsCarregou = true; dlsErro = false; dls = list.sort((a, b) => (a.state === 'concluido') - (b.state === 'concluido') || b.started - a.started); renderDownloads(); updDlScreen(); if (window.storeRefreshButtons) storeRefreshButtons();
  if (pronto && view === 'downloads' && !modalOpen) {
    sndOk();
    if (pronto.jogo.tipo === 'patch') modal('É um patch, falta a ISO original',
      (pronto.jogo.patchNome || pronto.jogo.nome) + '\n' + fmtB(pronto.jogo.tamanho) + ' · Downloads\\' + String(pronto.dest || '').split(/[\\/]/).pop() +
      '\nIsso é só a alteração (ex.: tradução), não é o jogo. Aplique na ISO original que você já tem (ex.: com o DeltaPatcher), gerando uma ISO nova — aí dá pra abrir. O StarkOS não executa o DeltaPatcher nem baixa a ISO.',
      [{ label: 'Entendi' }], pronto.img || null);
    else modal('Jogo pronto pra jogar!', pronto.jogo.nome + '\n' + (pronto.msg || (pronto.jogo.sistema + ' · ' + fmtB(pronto.jogo.tamanho))),
      [{ label: 'Abrir jogo', fn: () => dlAction(pronto.id, 'openGame') }, { label: 'Agora não' }], pronto.img || null);
  }
});
function carregaDownloads() { ST.dlList().then(l => { dls = Array.isArray(l) ? l : []; dlsCarregou = true; renderDownloads(); }).catch(() => { dlsErro = true; renderDownloads(); }); }
ST.onDlDone(async d => {
  toast(d.name + ' terminou de baixar!');
  sndOk();
  await scan(false);
  const all = [...lib.games, ...lib.apps];
  const n = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const found = d.kind === 'steam' ? all.find(x => x.id === 'steam:' + d.appid) : all.find(x => n(x.name) === n(d.name)) || all.find(x => n(x.name).includes(n(d.name)) || n(d.name).includes(n(x.name)));
  if (found) { pinFront(found); save(); renderTiles(); }
});
$('btnDlClear').onclick = () => ST.dlClear();

let manualCheck = false;
function notasSimples(bruto) {
  let txt = '';
  if (typeof bruto === 'string') txt = bruto;
  else if (Array.isArray(bruto)) txt = bruto.map(x => typeof x === 'string' ? x : x && (x.text || x.titulo || x.title) || '').filter(Boolean).join('\n');
  else if (bruto && typeof bruto === 'object') txt = bruto.notes || bruto.notas || bruto.body || bruto.texto || bruto.text || '';
  const linhas = String(txt || '').split(/\r?\n/)
    .map(l => l.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim())
    .filter(l => l && !/^(what'?s changed|full changelog|novidades)[:.]?$/i.test(l) && !/^https?:/i.test(l))
    .slice(0, 8);
  return linhas.length ? linhas.map(l => '• ' + l.slice(0, 160)).join('\n') : '';
}
async function notasAtualizacao(versao) {
  const r = await callOpt(['updateNotes', 'getUpdateNotes', 'notasAtualizacao'], 'update:notes', versao);
  return notasSimples(r);
}
S.onUpdate(async d => {
  if (window.StarkUpdate && await StarkUpdate.handle(d)) { manualCheck = false; return; }
  if (d.state === 'disponivel') {
    const notas = await notasAtualizacao(d.version);
    modal('Atualização disponível', `A versão ${d.version} do StarkOS está pronta pra baixar.` + (notas ? '\n\nO que muda:\n' + notas : '\n\nEla traz melhorias e correções pro StarkOS.'), [
      { label: 'Atualizar agora', fn: () => { S.downloadUpdate(); toast('Baixando a atualização: acompanhe na aba Downloads'); setTimeout(() => openView('downloads'), 400); } }, { label: 'Depois' }
    ]);
  }
  else if (d.state === 'baixando') { if (manualCheck) { toast('A atualização já está baixando (' + d.percent + '%)'); openView('downloads'); } }
  else if (d.state === 'pronta') {
    const notas = await notasAtualizacao(d.version);
    modal('Atualização baixada', 'O StarkOS vai reiniciar pra terminar de instalar.' + (notas ? '\n\nO que muda:\n' + notas : ''), [
      { label: 'Reiniciar o StarkOS', fn: () => S.installUpdate() }, { label: 'Depois' }
    ]);
  }
  else if (d.state === 'nada' && manualCheck) toast('O StarkOS já está atualizado');
  else if (d.state === 'erro' && manualCheck) toast('Não deu pra procurar atualizações agora. Confira a internet e tente de novo');
  manualCheck = false;
});

// Notificação própria do StarkOS (estilo console): vidro escuro, ícone, barra
// de tempo e fila de uma por vez com contador — nunca empilha feio nem cobre a
// tela. Respeita "Avisos do StarkOS" desligado e reduzir animações. As
// chamadas antigas toast('texto') continuam iguais; opts: { tipo, som, essencial }.
let toastFila = [], toastAtual = null, toastT = null;
function toast(msg, opts) {
  opts = opts || {};
  if (cfg.avisos === false && !opts.essencial) return;
  const texto = String(msg || ''); if (!texto) return;
  if (toastAtual && toastAtual.texto === texto) return; // sem repetir o mesmo aviso
  if (toastFila.some(x => x.texto === texto)) return;
  toastFila.push({ texto, tipo: opts.tipo || 'info', som: !!opts.som });
  if (toastFila.length > 6) toastFila.splice(0, toastFila.length - 6);
  toastProximo();
}
function toastProximo() {
  if (toastAtual || !toastFila.length) { toastContador(); return; }
  toastAtual = toastFila.shift();
  const t = $('toast'), dur = Math.max(2600, Math.min(5200, 1800 + toastAtual.texto.length * 45));
  t.querySelector('.toasttxt').textContent = toastAtual.texto;
  t.querySelector('.toastico').innerHTML = toastAtual.tipo === 'estrela' ? ICON.star : toastAtual.tipo === 'ok' ? ICON.check : toastAtual.tipo === 'alerta' ? ICON.alert : ICON.info;
  t.className = 'tipo-' + toastAtual.tipo;
  t.hidden = false;
  const bar = t.querySelector('.toastbar');
  bar.style.transition = 'none'; bar.style.width = '100%';
  void bar.offsetWidth;
  bar.style.transition = 'width ' + dur + 'ms linear'; bar.style.width = '0%';
  if (toastAtual.som && cfg.sounds) beep([880, 1320], 0.16, 0.1);
  toastContador();
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    t.classList.add('sai');
    setTimeout(() => { t.hidden = true; t.classList.remove('sai'); toastAtual = null; toastProximo(); }, document.body.classList.contains('a11y-reduzir') ? 0 : 220);
  }, dur);
}
function toastContador() {
  const el = $('toast') && $('toast').querySelector('.toastfila');
  if (!el) return;
  el.hidden = !toastFila.length;
  el.textContent = toastFila.length ? '+' + toastFila.length : '';
}

// ===================== Dicas dos botões =====================
function renderHints() {
  const ps = padType === 'ps';
  const A = ps ? ['✕', '#3b6fd8'] : ['A', '#2f9e44'];
  const B = ps ? ['○', '#d6336c'] : ['B', '#d6336c'];
  const M = ps ? ['Options', '#4a5678'] : ['☰', '#4a5678'];
  const h = (k, t) => `<span class="hint"><b style="background:${k[1]}">${k[0]}</b>${t}</span>`;
  const X = ps ? ['□', '#d6699e'] : ['X', '#3b6fd8'];
  const Y = ps ? ['△', '#2f9e6e'] : ['Y', '#c9a227'];
  $('hints').innerHTML = lastInput !== 'pad' ? '' : view === 'store'
    ? h(A, 'Abrir') + h(B, 'Voltar') + h(X, 'Desejos') + h(Y, 'Buscar') + '<span class="hint"><b style="background:#4a5678">LB/RB</b>Abas</span>'
    : h(A, 'Abrir') + h(B, 'Voltar') + h(M, 'Opções');
}

// ===================== Navegação =====================
function setFocus(el, silent) {
  if (focused) focused.classList.remove('focus');
  focused = el || null;
  if (!focused) return;
  if (!modalOpen) returnFocus = focused;
  if (document.body.classList.contains('pad')) focused.classList.add('focus');
  focused.focus({ preventScroll: true });
  if (!focused.classList.contains('tile')) focused.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); // os blocos da tela inicial ficam parados
  const i = focused.dataset.i;
  if (i != null && focused.classList.contains('tile') && +i !== sel) { if (silent) sel = +i; select(+i, true); }
  else if (!silent) sndMove();
}
// dentro da loja, a seleção fica só na loja (as abas de cima, como Downloads e Amigos, ficam de fora; o B volta pro início)
window.__starkSetFocus = setFocus; window.__starkRestoreFocus = restoreFocus; window.__starkUpdateNotes = notasAtualizacao;
function navRoot() { return !$('updScreen').hidden ? $('updScreen') : !$('ask').hidden ? $('ask') : !$('dlScreen').hidden ? $('dlScreen') : modalOpen ? $('modal') : view === 'store' ? $('viewStore') : $('main'); }
function navCandidates() { return [...navRoot().querySelectorAll('.nav')].filter(e => e.offsetParent !== null && !e.disabled); }
function move(dir) {
  if (welcomeOn) return press(dir);
  if (view === 'ajustes' && !modalOpen && $('ask').hidden && focused) {
    if (dir === 'right' && focused.classList.contains('scat')) { const r = $('setRows').querySelector('.setrow'); if (r) return setFocus(r); }
    if (dir === 'left' && focused.classList.contains('setrow')) return setFocus($('setCats').querySelector('.scat.on'));
  }
  // cards de atividade: esquerda/direita entre eles, cima volta pro Jogar, baixo vai pras estatísticas
  if (focused && focused.classList.contains('actcard') && !modalOpen) {
    const cards = [...document.querySelectorAll('#activity .actcard')], i = cards.indexOf(focused);
    if (dir === 'left') return i > 0 && setFocus(cards[i - 1]);
    if (dir === 'right') return i < cards.length - 1 && setFocus(cards[i + 1]);
    if (dir === 'up') return setFocus($('btnJogar'));
    if (dir === 'down') { const st = document.querySelector('#stats .sti'); if (st && !$('stats').hidden) return setFocus(st); return; }
  }
  if ((focused === $('btnJogar') || focused === $('btnMais')) && dir === 'down' && !modalOpen) {
    const card = document.querySelector('#activity .actcard');
    if (card) return setFocus(card);
  }
  // no painel de estatísticas: esquerda/direita só andam entre as estatísticas; cima volta pros cards
  if (focused && focused.classList.contains('sti') && !modalOpen) {
    const sts = [...document.querySelectorAll('#stats .sti')], i = sts.indexOf(focused);
    if (dir === 'left') return i > 0 && setFocus(sts[i - 1]);
    if (dir === 'right') return i < sts.length - 1 && setFocus(sts[i + 1]);
    if (dir === 'down') return;
    if (dir === 'up') return setFocus(document.querySelector('#activity .actcard') || $('btnJogar'));
  }
  const list = navCandidates();
  if (!focused || !list.includes(focused)) return setFocus(list[0]);
  const a = focused.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === focused) continue;
    const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const dx = bx - ax, dy = by - ay;
    let main, side;
    if (dir === 'right') { main = dx; side = dy; } else if (dir === 'left') { main = -dx; side = dy; }
    else if (dir === 'down') { main = dy; side = dx; } else { main = -dy; side = dx; }
    if (main <= 4) continue;
    const score = main + Math.abs(side) * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setFocus(best);
}
function menuShot(i) {
  const u = shots[i], vid = /\.(webm|mp4)$/i.test(u);
  if (shotIdx >= 0) closeShot();
  modal(vid ? 'Vídeo' : 'Captura', '', [
    ...(vid ? [{ label: 'Editar (cortar o vídeo)', fn: () => openEditor(u) }] : []),
    { label: vid ? 'Excluir vídeo' : 'Excluir foto', danger: true, fn: () => confirmar('Excluir?', async () => { await S.deleteShot(u); renderShots(); toast('Excluído'); }) },
    { label: 'Cancelar' }
  ], u);
  return true;
}
function optionsFor(el) {
  if (!el) return false;
  if (el.dataset.s != null) return menuShot(+el.dataset.s);
  if (el.classList.contains('tile')) return menuTile(+el.dataset.i);
  if (el.dataset.g != null) { const it = gridItems()[+el.dataset.g]; if (it) { menuGrid(it); return true; } }
  if (view === 'jogos' && (el === $('btnJogar') || el === $('btnMais'))) return menuTile(sel);
  if (el.classList.contains('actcard')) {
    if (el.dataset.act === 'continuar') { const it = ultimoJogo(); if (it) { openGamePage(it, 'jogos'); return true; } }
    return true; // nos outros cards o A já abre o destino; Start não abre a Energia sem querer
  }
  if (view === 'jogo' && gamePageIt) {
    const i = cfg.pinned.findIndex(x => x.id === gamePageIt.id);
    if (i >= 0) return menuTile(i + 1);
    return true;
  }
  return false;
}
function press(btn) {
  if (welcomeOn) {
    if ((btn === 'left' || btn === 'right') && profs && profs.list.length > 1) { wSel = (wSel + (btn === 'right' ? 1 : profs.list.length - 1)) % profs.list.length; $('wProfs').querySelectorAll('.wp').forEach((b, i) => b.classList.toggle('on', i === wSel)); sndMove(); return; }
    if (btn === 'up' || btn === 'down') return;
    sndOk(); return profs && profs.list.length > 1 ? pickProfile() : showWelcome.close();
  }
  if (!$('ask').hidden && btn === 'b') { sndBack(); return closeAsk(null); }
  if (ed) return edKey(btn);
  if (shotIdx >= 0) {
    if (btn === 'b') { sndBack(); return closeShot(); }
    if (btn === 'left' || btn === 'right') { const n = shotIdx + (btn === 'right' ? 1 : -1); if (n >= 0 && n < shots.length) { shotIdx = n; showShot(n); sndMove(); } return; }
    if (btn === 'a') { const v = $('viewerVid'); if (!v.hidden) { if (v.paused) v.play(); else v.pause(); } return; }
    if (btn === 'start' || btn === 'y') { if (shots[shotIdx] !== cfg.photo) menuShot(shotIdx); else closeShot(); }
    return;
  }
  if (btn === 'a') { if (focused) { if (!focused.classList.contains('tile')) sndOk(); focused.click(); } return; }
  if (btn === 'b') {
    if (window.StarkUpdate && StarkUpdate.isOpen()) { if (StarkUpdate.closeIfIdle()) sndBack(); return; }
    if (ld) { sndBack(); return hideLoading(); }
    if (!$('dlScreen').hidden) { sndBack(); return hideDlScreen(); }
    if (modalOpen) return closeModal();
    if (view === 'store' && typeof sLight !== 'undefined' && sLight) { closeLight(); return; }
    if (view === 'store' && window.storeBack && storeBack()) return;
    if (view === 'estrelas' && starsGame) { sndBack(); starsGame = null; return renderStars(); }
    if (view === 'ajustes' && focused && focused.classList.contains('setrow')) { sndBack(); return setFocus($('setCats').querySelector('.scat.on'), true); }
    if (view === 'amigos' && friendId) { sndBack(); friendId = null; return renderFriends(); }
    if (view === 'jogo') { sndBack(); return openView(gameReturn === 'jogo' ? 'jogos' : gameReturn); }
    if (view === 'resumo') { sndBack(); return openView('jogos'); }
    if (view !== 'jogos') { sndBack(); return openView('jogos'); }
    return;
  }
  if (btn === 'y' && view === 'store' && !modalOpen) { sndOk(); sHist = []; showStore('search', null, true); return; }
  if (btn === 'start' || btn === 'y') {
    if (!$('dlScreen').hidden) return;
    if (modalOpen) return closeModal();
    if (!optionsFor(focused) && btn === 'start') menuEnergia();
    return;
  }
  if ((btn === 'lb' || btn === 'rb') && view === 'store' && !modalOpen) {
    const tabs = [...document.querySelectorAll('.stab[data-st]')].map(b => b.dataset.st);
    const i = Math.max(0, tabs.indexOf(sPage));
    sndMove(); sHist = []; showStore(tabs[(i + (btn === 'rb' ? 1 : tabs.length - 1)) % tabs.length], null, true);
    return;
  }
  if ((btn === 'lb' || btn === 'rb') && !modalOpen && $('updScreen').hidden) {
    const order = ['jogos', 'apps', 'amigos', 'downloads'];
    const i = Math.max(0, order.indexOf(['biblioteca', 'store', 'capturas', 'estrelas', 'busca', 'ajustes', 'jogo', 'resumo'].includes(view) ? 'jogos' : view));
    openView(order[(i + (btn === 'rb' ? 1 : order.length - 1)) % order.length]);
  }
}
function usePad(src) {
  src = src || 'pad';
  if (src !== lastInput) { lastInput = src; renderHints(); }
  if (!document.body.classList.contains('pad')) { document.body.classList.add('pad'); if (focused) focused.classList.add('focus'); }
}
function useMouse() {
  if (lastInput !== 'mouse') { lastInput = 'mouse'; renderHints(); }
  if (document.body.classList.contains('pad')) { document.body.classList.remove('pad'); if (focused) focused.classList.remove('focus'); }
}
let lastMouse = [0, 0];
document.addEventListener('mousemove', e => {
  if (Math.abs(e.screenX - lastMouse[0]) + Math.abs(e.screenY - lastMouse[1]) > 6) useMouse();
  lastMouse = [e.screenX, e.screenY];
});
document.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT' && !['ArrowUp', 'ArrowDown', 'Escape', 'Enter'].includes(e.key)) return;
  const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  if (map[e.key] && (shotIdx >= 0 || ed)) { e.preventDefault(); return press(map[e.key]); }
  if (map[e.key]) { e.preventDefault(); usePad('kb'); move(map[e.key]); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); usePad('kb'); press('a'); }
  else if (e.key === 'Escape' || (e.key === 'Backspace' && e.target.tagName !== 'INPUT')) { e.preventDefault(); usePad('kb'); press('b'); }
});
const held = {}; const REPEAT_FIRST = 380, REPEAT_NEXT = 120;
function pollPads() {
  const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
  $('padIcon').hidden = pads.length === 0;
  if (!pads.length) return;
  const p = pads[0];
  const t = /054c|playstation|dualsense|dualshock|wireless controller/i.test(p.id) ? 'ps' : 'xbox';
  if (t !== padType) { padType = t; renderHints(); }
  const b = i => p.buttons[i] && p.buttons[i].pressed;
  const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  const state = {
    up: b(12) || ay < -0.55, down: b(13) || ay > 0.55, left: b(14) || ax < -0.55, right: b(15) || ax > 0.55,
    a: b(0), b: b(1), x: b(2), y: b(3), start: b(9) && !b(8), lb: b(4), rb: b(5)
  };
  const now = performance.now();
  for (const k in state) {
    if (state[k]) {
      if (!held[k]) { held[k] = { t: now + REPEAT_FIRST }; onPad(k); }
      else if (['up', 'down', 'left', 'right'].includes(k) && now >= held[k].t) { held[k].t = now + REPEAT_NEXT; onPad(k); }
    } else delete held[k];
  }
}
let cursorMode = false;
S.onCursorMode && S.onCursorMode(on => { cursorMode = !!on; if (on) document.body.classList.remove('pad'); });
function onPad(k) {
  if (!document.hasFocus() || cursorMode) return; // com o Cursor ligado, o controle só mexe a setinha
  usePad();
  if (ed || (shotIdx >= 0 && (k === 'left' || k === 'right'))) return press(k);
  if (k === 'x') { if (view === 'store' && window.storeWishToggle) storeWishToggle(); return; }
  if (['up', 'down', 'left', 'right'].includes(k)) move(k); else press(k);
}
setInterval(pollPads, 16); // controle lido 60 vezes por segundo
window.addEventListener('gamepadconnected', () => toast('Controle conectado'));
window.addEventListener('gamepaddisconnected', () => toast('Controle desconectado'));

// ===================== Botões fixos =====================
$('tabJogos').onclick = () => openView('jogos');
$('tabApps').onclick = () => openView('apps');
$('tabDl').onclick = () => openView('downloads');
$('tabFriends').onclick = () => openView('amigos');
$('btnFrRefresh').onclick = () => { if (friendId) renderFriend(friendId); else renderFriends(); };
$('btnEnergia').onclick = menuEnergia;
$('btnAjustes').onclick = menuAjustes;
$('btnLimpar').onclick = menuLimpeza;
$('netIcon').onclick = () => { sndOk(); setCat = 'internet'; openView('ajustes'); };
$('padIcon').onclick = () => menuControle();
// tela do controle: tipo, bateria e se está com fio ou sem fio
async function menuControle() {
  const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
  const p = pads[0];
  const nome = !p ? 'Nenhum controle' : /054c|dualsense|0ce6/i.test(p.id) ? 'Controle de PS5 (DualSense)' : /054c|dualshock|wireless controller/i.test(p.id) ? 'Controle de PS4 (DualShock 4)' : /xbox 360/i.test(p.id) ? 'Controle de Xbox 360' : 'Controle de Xbox';
  modal('Controle', 'Lendo o controle...', [{ label: 'OK' }]);
  const r = String(await S.padInfo() || '').split('|');
  let con = 'Não deu pra saber', bat = 'Não deu pra saber';
  if (r[1] === 'xbox') {
    const lv = +r[2], tp = +r[3]; // tipo: 1 = com fio, 2/3 = pilha/bateria
    con = tp === 1 ? 'Com fio (USB)' : tp === 0 ? 'Desconectado' : 'Sem fio';
    bat = tp === 1 ? 'Ligado no fio (não usa bateria)' : ['Vazia', 'Baixa', 'Média', 'Cheia'][lv] || '—';
  } else if (r[1] === 'ps') { const v = +r[2]; con = 'Conectado'; bat = v >= 0 ? Math.min(100, v) + '%' : '—'; }
  const outros = pads.length > 1 ? '\n\nOutros controles conectados: ' + (pads.length - 1) : '';
  if (!modalOpen) return;
  modal('Controle', (p ? nome : 'Nenhum controle encontrado') + '\n\nConexão: ' + con + '\nBateria: ' + bat + outros, [
    { label: 'Conectar um controle pelo Bluetooth', fn: () => { setCat = 'bluetooth'; openView('ajustes'); } }, { label: 'OK' }]);
}
$('btnBusca').onclick = () => openView('busca');
$('avatar').onclick = menuPerfil;
$('btnJogar').onclick = () => openTile(sel);
$('btnMais').onclick = () => { const x = cur(); if (x && x.type === 'item') openGamePage(x.it, 'jogos'); else menuTile(sel); };
$('btnRescan').onclick = () => scan(true);
$('modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };

// ===================== Começo =====================
(async function start() {
  const saved = await S.getConfig();
  if (saved) {
    cfg = Object.assign(cfg, saved);
    applyBorda(); S.setZoom((cfg.tamanho || 105) / 100);
    if (saved.v !== 2) { cfg.v = 2; cfg.migrated = false; cfg.pinned = []; cfg.lastPlayed = {}; }
  }
  if (cfg.liveBg == null) cfg.liveBg = true;
  cfg.pinned = (cfg.pinned || []).slice(0, MAX_TILES);
  applyWallpaper();
  profs = await S.profList();
  refreshSteamUser();
  playtime = await S.playtime().catch(() => ({})) || {};
  atividade(); trackPlaytime(playtime); ativSave(true);
  setInterval(async () => {
    if (view !== 'jogos' || document.hidden) return; // timer da home pausado fora dela
    playtime = await S.playtime().catch(() => playtime) || playtime;
    trackPlaytime(playtime); renderHero(); renderActivity();
  }, 10000);
  callOpt(['gamesOpen', 'getOpenGames', 'openGames'], 'games:open').then(r => { if (r) setOpenGames(r); });
  renderTiles(); renderActivity(); refreshActivity();
  openView('jogos');
  setTimeout(() => { $('boot').classList.add('out'); showWelcome(); }, 700);
  carregaDownloads();
  S.gameInfo().then(setRunning);
  if (!cfg.pinned.length) toast('Procurando seus jogos e apps...');
  await scan(false);
  setTimeout(() => S.checkUpdate(), 4000);
})();
