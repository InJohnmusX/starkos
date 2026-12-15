// StarkOS no celular — tela inicial
const S = window.Stark;
const $ = id => document.getElementById(id);
const ico = p => 'https://starkos.local/icone/' + encodeURIComponent(p);
const LOJA = '__loja__', PC = '__pc__';
// sons de navegação (os mesmos do PC)
function som(t) {
  try { if (S.som) return S.som(t); } catch (e) {} // som pelo Android (sai sempre)
  try {
    const ac = som.ac || (som.ac = new AudioContext()); if (ac.state === 'suspended') ac.resume();
    const tons = { mover: [1250, 0, .09, .06], ok: [700, 1300, .16, .12], voltar: [700, 380, .14, .1], abrir: [520, 1560, .18, .22], erro: [300, 200, .14, .12], instalou: [660, 1320, .16, .3], saiu: [700, 220, .16, .35] }[t] || [1000, 0, .1, .08];
    const [f1, f2, v, d] = tons, n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f1, n); if (f2) o.frequency.exponentialRampToValueAtTime(f2, n + d * .8);
    g.gain.setValueAtTime(.0001, n); g.gain.exponentialRampToValueAtTime(v, n + .01); g.gain.exponentialRampToValueAtTime(.0001, n + d);
    o.connect(g).connect(ac.destination); o.start(n); o.stop(n + d + .02);
  } catch (e) {}
}
let apps = [], selId = null, vista = 'inicio';
const guarda = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const le = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
let recentes = le('recentes', []), fixos = le('fixos', []);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vibra = () => { try { S.vibrar ? S.vibrar(10) : navigator.vibrate(8); } catch (e) {} };

function aviso(t, ms) {
  const a = $('aviso'); a.textContent = t; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.hidden = true, ms || 2600);
}
window.aviso = aviso;
// erro na tela: mostra em vez de travar
function erroTela(m) { try { $('boot').classList.add('fora'); aviso('Erro: ' + String(m).slice(0, 140), 9000); } catch (e) {} }
window.addEventListener('error', e => erroTela(e.message));

function carregaApps() {
  try { apps = JSON.parse(S.apps()); } catch (e) { apps = []; }
  apps.sort((a, b) => a.n.localeCompare(b.n, 'pt'));
  const tem = new Set(apps.map(a => a.p));
  recentes = recentes.filter(p => tem.has(p)); fixos = fixos.filter(p => tem.has(p));
  // primeira vez: começa com os apps mais usados de costume
  if (!recentes.length) {
    const prefer = ['com.whatsapp', 'com.google.android.youtube', 'com.instagram.android', 'com.spotify.music', 'com.roblox.client', 'com.epicgames.fortnite', 'com.android.chrome', 'com.google.android.apps.photos'];
    recentes = prefer.filter(p => tem.has(p));
    if (recentes.length < 6) recentes = recentes.concat(apps.filter(a => !a.s && !recentes.includes(a.p)).sort((a, b) => (b.t || 0) - (a.t || 0)).map(a => a.p)).slice(0, 8);
    guarda('recentes', recentes);
  }
}
const achar = p => apps.find(a => a.p === p);
const ehJogo = a => a && a.c === 0;

// fileira da tela inicial: Loja, fixados, depois os recentes (no máximo 10)
function lista() {
  const l = [...fixos, ...recentes.filter(p => !fixos.includes(p))].slice(0, 10);
  return [LOJA, PC, ...l];
}
function blocoHtml(p, menor) {
  if (p === LOJA) return `<button class="bloco loja" data-p="${LOJA}"><svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg><span class="nome">Loja</span></button>`;
  if (p === PC) return `<button class="bloco loja pc" data-p="${PC}"><svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg><span class="nome">Controle do PC</span></button>`;
  const a = achar(p); if (!a) return '';
  return `<button class="bloco" data-p="${esc(p)}"><img src="${ico(p)}" alt="" loading="lazy">${fixos.includes(p) && !menor ? '<i class="fixo">★</i>' : ''}<span class="nome">${esc(a.n)}</span></button>`;
}
function desenhaInicio() {
  const l = lista();
  if (!l.includes(selId)) selId = l[2] || l[1];
  $('fila').innerHTML = l.map(p => blocoHtml(p)).join('');
  const jogos = apps.filter(ehJogo);
  $('tJogos').hidden = !jogos.length; $('jogos').hidden = !jogos.length;
  $('jogos').innerHTML = jogos.map(a => blocoHtml(a.p, true)).join('');
  marca(); heroi();
}
function marca() {
  document.querySelectorAll('#fila .bloco').forEach(b => b.classList.toggle('sel', b.dataset.p === selId));
}
function corDe(img) {
  // cor principal do ícone pro fundo (igual o fundo do jogo no PC)
  try {
    const c = document.createElement('canvas'); c.width = c.height = 12; const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 12, 12); const d = x.getImageData(0, 0, 12, 12).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (d[i + 3] < 200 || mx - mn < 30) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return n ? `rgb(${r / n | 0},${g / n | 0},${b / n | 0})` : null;
  } catch (e) { return null; }
}
function heroi() {
  const p = selId;
  const img = $('hIco'), fi = $('fundoImg');
  img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
  if (p === LOJA) {
    img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d6bff"/><stop offset="1" stop-color="#16306b"/></linearGradient></defs><rect width="112" height="112" rx="26" fill="url(#g)"/><path d="M30 42h52l-4 40a6 6 0 0 1-6 5H40a6 6 0 0 1-6-5z" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M44 48V37a12 12 0 0 1 24 0v11" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>');
    fi.src = img.src; $('hNome').textContent = 'Loja'; $('hSub').textContent = 'Jogos e apps da Play Store'; $('hAbrir').textContent = 'Abrir a loja';
    $('fundoCor').style.background = ''; return;
  }
  if (p === PC) {
    img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7048e8"/><stop offset="1" stop-color="#16306b"/></linearGradient></defs><rect width="112" height="112" rx="26" fill="url(#g)"/><rect x="24" y="28" width="64" height="42" rx="6" fill="none" stroke="#fff" stroke-width="5"/><path d="M44 84h24M56 70v14" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>');
    fi.src = img.src; $('hNome').textContent = 'Controle do PC'; $('hSub').textContent = 'Controle o StarkOS do PC pelo celular'; $('hAbrir').textContent = 'Abrir'; $('fundoCor').style.background = ''; return;
  }
  const a = achar(p); if (!a) return;
  img.src = ico(p); fi.src = ico(p);
  $('hNome').textContent = a.n;
  $('hSub').textContent = ehJogo(a) ? 'Jogo' : (fixos.includes(p) ? 'Fixado na tela inicial' : 'App');
  $('hAbrir').textContent = ehJogo(a) ? 'Jogar' : 'Abrir';
  img.onload = () => { const c = corDe(img); $('fundoCor').style.background = c ? `linear-gradient(180deg,${c.replace('rgb', 'rgba').replace(')', ',.35)')} 0%,rgba(5,9,26,.7) 45%,#05091a 80%)` : ''; };
}

// animação de abrir: o ícone sai de onde você tocou, cresce e a cor dele enche a tela
let abrindo = false;
function animaAbrir(p, de) {
  const ab = $('abre'), cor = $('abreCor'), im = $('abreIco');
  const r = de ? de.getBoundingClientRect() : { left: innerWidth / 2 - 50, top: innerHeight / 2 - 50, width: 100, height: 100 };
  im.src = p === LOJA || p === PC ? $('hIco').src : ico(p);
  const c = (p === LOJA || p === PC) ? '#3d6bff' : (corDe(im) || '#16306b');
  const raio = Math.hypot(innerWidth, innerHeight);
  Object.assign(cor.style, { left: (r.left + r.width / 2 - raio) + 'px', top: (r.top + r.height / 2 - raio) + 'px', width: raio * 2 + 'px', height: raio * 2 + 'px', background: `radial-gradient(circle, ${c} 0%, #05091a 75%)` });
  Object.assign(im.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: 'none', opacity: 1 });
  ab.className = ''; ab.hidden = false; void ab.offsetWidth; ab.className = 'vai';
  const esc = 140 / r.width, dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
  cor.style.transform = 'scale(1)'; im.style.transform = `translate(${dx}px,${dy}px) scale(${esc})`;
  clearTimeout(animaAbrir.t); animaAbrir.t = setTimeout(fechaAbrir, 4000); // se o app não abrir, a tela volta
}
function fechaAbrir() {
  const ab = $('abre'); if (ab.hidden) return;
  ab.className = 'some'; setTimeout(() => { ab.hidden = true; ab.className = ''; $('abreCor').style.transform = 'scale(0)'; }, 360);
}
function abrir(p, de) {
  if (abrindo) return; vibra(); som('abrir');
  de = de || document.querySelector(`.bloco.sel[data-p="${CSS.escape(p)}"]`) || $('hIco');
  if (p === PC) return abrePC();
  animaAbrir(p, de); abrindo = true; setTimeout(() => abrindo = false, 500);
  if (p === LOJA) { setTimeout(() => S.loja(''), 330); return; }
  const a = achar(p); if (!a) return;
  setTimeout(() => { if (!S.abrir(p)) { fechaAbrir(); som('erro'); aviso('Não deu pra abrir'); } }, 330);
  recentes = [p, ...recentes.filter(x => x !== p)].slice(0, 20); guarda('recentes', recentes);
  setTimeout(() => { selId = p; if (vista === 'inicio') desenhaInicio(); }, 900); // o app que abriu vai pra frente da fileira
}
function seleciona(p) {
  if (p === selId) return abrir(p);
  selId = p; vibra(); som('mover'); marca(); heroi();
  const b = document.querySelector(`#fila .bloco[data-p="${CSS.escape(p)}"]`);
  b && b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

// segurar o dedo: menu do app
function menuApp(p) {
  if (p === LOJA || p === PC) return;
  const a = achar(p); if (!a) return; vibra(); som('ok');
  const fx = fixos.includes(p), naFila = lista().includes(p);
  folha(`<div class="cab"><img src="${ico(p)}" alt=""><div><b>${esc(a.n)}</b><small>${ehJogo(a) ? 'Jogo' : 'App'}</small></div></div>
    <button class="op" data-o="abrir">${ehJogo(a) ? 'Jogar' : 'Abrir'}</button>
    <button class="op" data-o="fixar">${fx ? 'Desafixar da tela inicial' : 'Fixar na tela inicial'}</button>
    ${naFila ? '<button class="op" data-o="tirar">Remover da tela inicial</button>' : ''}
    <button class="op" data-o="info">Informações do app</button>
    ${a.s ? '' : '<button class="op perigo" data-o="desinst">Desinstalar</button>'}
    <button class="op" data-o="x">Cancelar</button>`, o => {
    if (o === 'abrir') abrir(p);
    else if (o === 'fixar') { fixos = fx ? fixos.filter(x => x !== p) : [p, ...fixos]; guarda('fixos', fixos); if (!fx) selId = p; desenhaInicio(); aviso(fx ? 'Desafixado' : 'Fixado na tela inicial'); }
    else if (o === 'tirar') { fixos = fixos.filter(x => x !== p); recentes = recentes.filter(x => x !== p); guarda('fixos', fixos); guarda('recentes', recentes); desenhaInicio(); }
    else if (o === 'info') S.info(p);
    else if (o === 'desinst') S.desinstalar(p);
  });
}
function folha(html, fn) {
  const f = $('folha'); f.innerHTML = '<div class="puxador"></div>' + html; f.hidden = false; $('veu').hidden = false;
  f.querySelectorAll('.op').forEach(b => b.onclick = () => { const o = b.dataset.o; fechaFolha(); if (o && o !== 'x') fn(o); });
}
function fechaFolha() { if (!$('folha').hidden) som('voltar'); $('folha').hidden = true; $('veu').hidden = true; }
$('veu').onclick = fechaFolha;

// toque curto = escolhe/abre; segurar = menu
function toques(el, curto) {
  let t = null, longo = false, x0 = 0, y0 = 0;
  el.addEventListener('touchstart', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    longo = false; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    t = setTimeout(() => { longo = true; menuApp(b.dataset.p); }, 480);
  }, { passive: true });
  el.addEventListener('touchmove', e => { if (Math.abs(e.touches[0].clientX - x0) + Math.abs(e.touches[0].clientY - y0) > 10) clearTimeout(t); }, { passive: true });
  el.addEventListener('touchend', () => clearTimeout(t));
  el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b || longo) return; curto(b.dataset.p, b.querySelector('img') || b); });
  el.addEventListener('contextmenu', e => { e.preventDefault(); const b = e.target.closest('[data-p]'); if (b) menuApp(b.dataset.p); });
}
toques($('fila'), seleciona);
toques($('jogos'), abrir);
toques($('grade'), abrir);
toques($('bRes'), abrir);
$('hAbrir').onclick = () => abrir(selId, $('hIco'));

// Biblioteca: todos os apps em ordem alfabética
function desenhaApps() {
  let h = '', ult = '';
  for (const a of apps) {
    const l = (a.n[0] || '#').toUpperCase().normalize('NFD')[0];
    if (l !== ult) { h += `<div class="letra">${/[A-Z]/.test(l) ? l : '#'}</div>`; ult = l; }
    h += `<button class="item" data-p="${esc(a.p)}"><img src="${ico(a.p)}" alt="" loading="lazy"><span>${esc(a.n)}</span></button>`;
  }
  $('grade').innerHTML = h;
}
function mudaVista(v) {
  vista = v;
  document.querySelectorAll('.aba').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  document.querySelectorAll('.vista').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  if (v === 'apps' && !$('grade').children.length) desenhaApps();
}
document.querySelectorAll('.aba').forEach(b => b.onclick = () => { vibra(); som('mover'); mudaVista(b.dataset.v); });

// busca
const sem = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
$('btnBusca').onclick = () => { $('busca').hidden = false; $('bTxt').value = ''; buscar(); setTimeout(() => $('bTxt').focus(), 50); };
$('bFechar').onclick = () => { $('busca').hidden = true; $('bTxt').blur(); };
$('bTxt').oninput = buscar;
function buscar() {
  const q = sem($('bTxt').value.trim());
  const r = q ? apps.filter(a => sem(a.n).includes(q)) : [];
  $('bRes').innerHTML = r.map(a => `<button class="item" data-p="${esc(a.p)}"><img src="${ico(a.p)}" alt=""><span>${esc(a.n)}</span></button>`).join('');
  $('bLoja').textContent = q ? `Procurar "${$('bTxt').value.trim()}" na Play Store` : 'Procurar na Play Store';
}
$('bLoja').onclick = () => S.loja($('bTxt').value.trim());

// versão e atualização
const VER = (() => { try { return S.versao(); } catch (e) { return '?'; } })();
let novaVersao = null;
// barra de botões do StarkOS (voltar, S, trocar de app) no lugar da do Android
function explicaBarra() {
  folha(`<div class="cab"><div><b>Barra do StarkOS</b><small>Botões de baixo com o visual do StarkOS, em todos os apps</small></div></div>
    <p style="margin:0 6px 10px;color:#dbe4ff;line-height:1.5;font-size:15px"><b>Se aparecer "Configuração restrita":</b> toque em <b>"1. Liberar"</b> abaixo. Na tela que abrir, toque nos <b>3 pontinhos</b> lá em cima, à direita, e em <b>"Permitir configurações restritas"</b>. Depois volte e toque em <b>"2. Ativar"</b>.</p>
    <p style="margin:0 6px 14px;color:#dbe4ff;line-height:1.5;font-size:15px">Na tela de Acessibilidade, toque em <b>"Barra do StarkOS"</b> e ligue. O Android vai avisar sobre "Acessibilidade": o StarkOS só usa isso pra apertar voltar, início e trocar de app. Ele não lê nada da sua tela.<br><br>Depois: o <b>S</b> volta pro StarkOS, os <b>cartões</b> abrem a tela de trocar de app do StarkOS (segurando, abre a do Android).</p>
    <button class="op" data-o="liberar">1. Liberar (só se aparecer "Configuração restrita")</button>
    <button class="op" data-o="ligar">2. Ativar</button>
    ${S.barraLigada() ? '' : '<button class="op" data-o="nao">Agora não</button>'}
    <button class="op" data-o="x">Fechar</button>`, o => { if (o === 'liberar') S.info('br.com.starkos.celular'); if (o === 'ligar') S.ligarBarra(); if (o === 'nao') { guarda('barraNao', true); status(); } });
}
$('btnUso2').onclick = () => { som('ok'); folha(`<div class="cab"><div><b>Recentes de verdade</b><small>Os apps e jogos que você usar aparecem nos Recentes</small></div></div><p style="margin:0 6px 14px;color:#dbe4ff;line-height:1.5;font-size:15px">Na tela que vai abrir, toque em <b>StarkOS</b> e ligue <b>"Permitir acesso ao uso"</b>. Isso também liga a tela de trocar de app.</p><button class="op" data-o="ok">Ativar</button><button class="op" data-o="nao">Agora não</button>`, o => { if (o === 'ok') S.pedirUso(); else { guarda('usoNao', true); status(); } }); };
$('btnBarra').onclick = () => { som('ok'); explicaBarra(); };
$('btnPadrao').onclick = () => { som('ok'); S.virarPadrao(); };

// atualização: mesma ideia do PC (procura no GitHub e baixa)
const novo = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function procuraAtualizacao(mostrar) {
  try {
    const r = await fetch('https://api.github.com/repos/InJohnmusX/starkos/releases?per_page=100');
    const l = await r.json();
    const rel = l.find(x => /^celular-v/.test(x.tag_name));
    const apk = rel && rel.assets.find(x => /\.apk$/i.test(x.name));
    const v = rel ? rel.tag_name.replace('celular-v', '') : null;
    if (apk && v && novo(v, VER)) { novaVersao = { v, url: apk.browser_download_url }; if (mostrar) baixar(); else aviso('Atualização do StarkOS disponível nos Ajustes'); }
    else if (mostrar) aviso('O StarkOS está atualizado (versão ' + VER + ')');
  } catch (e) { if (mostrar) aviso('Não deu pra procurar agora. Confira a internet e tente de novo'); }
}
function baixar() {
  if (!novaVersao) return; som('ok');
  aviso('Baixando o StarkOS ' + novaVersao.v + '... quando terminar, toque em Instalar', 5000);
  if (S.atualizar) S.atualizar(novaVersao.url, novaVersao.v); else S.link(novaVersao.url);
}

// barra de cima: hora, bateria e internet
const SVG = {
  wifi: '<svg viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></svg>',
  dados: '<svg viewBox="0 0 24 24"><path d="M5 20v-4M10 20v-8M15 20v-12M20 20V4"/></svg>',
  nada: '<svg viewBox="0 0 24 24" style="opacity:.45"><path d="M2.5 9a14 14 0 0 1 19 0M8.5 16a5 5 0 0 1 7 0M4 4l16 16"/></svg>'
};
function relogio() { const d = new Date(); $('hora').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
function status() {
  let s = {}; try { s = JSON.parse(S.status()); } catch (e) {}
  $('net').innerHTML = SVG[s.net] || SVG.wifi;
  $('bat').innerHTML = s.bat >= 0 ? `<svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M21.5 10.5v3"/><rect x="4.5" y="9" width="${Math.max(1, 13 * s.bat / 100)}" height="6" rx="1" fill="currentColor" stroke="none"/></svg>${s.bat}%${s.carga ? ' ⚡' : ''}` : '';
  $('padrao').hidden = S.ehPadrao();
  $('usoAviso').hidden = !S.ehPadrao() || !S.temUso || S.temUso() || le('usoNao', false);
  $('barraAviso').hidden = !$('usoAviso').hidden || !S.ehPadrao() || (S.barraLigada ? S.barraLigada() : true) || le('barraNao', false);
}

// voltar do celular: fecha o que estiver aberto; na tela inicial não sai
window.voltar = () => {
  if (!$('folha').hidden) return fechaFolha();
  if (!$('ajustes').hidden) { som('voltar'); $('ajustes').hidden = true; return; }
  if (!$('pc').hidden) { if (!$('pcTexto').hidden) { $('pcTexto').hidden = true; $('pcTexto').blur(); return; } return fechaPC(); }
  if (!$('trocar').hidden) return fechaTrocar();
  if (!$('busca').hidden) return $('bFechar').onclick();
  if (vista !== 'inicio') return mudaVista('inicio');
  const f = $('fila'); f.scrollTo({ left: 0, behavior: 'smooth' });
};
window.botaoInicio = () => { fechaFolha(); $('ajustes').hidden = true; $('busca').hidden = true; fechaTrocar(); fechaAbrir(); mudaVista('inicio'); };
// apps e jogos usados fora do StarkOS também entram nos Recentes (pela permissão "Acesso ao uso")
function recentesDoUso() {
  try {
    if (!S.temUso || !S.temUso()) return false;
    const u = JSON.parse(S.usados()).map(x => x.p).filter(p => achar(p));
    if (!u.length) return false;
    const novo = [...u, ...recentes.filter(p => !u.includes(p))].slice(0, 20);
    if (novo.join() === recentes.join()) return false;
    recentes = novo; guarda('recentes', recentes); return true;
  } catch (e) { return false; }
}
window.aoVoltar = () => { relogio(); status(); if (!$('ajustes').hidden) desenhaAjustes(); const vo = document.getElementById('voa'); if (vo) vo.remove(); if (recentesDoUso() && vista === 'inicio') { selId = recentes[0]; desenhaInicio(); } setTimeout(fechaAbrir, 120); const v = document.querySelector('#papel video'); if (v) v.play().catch(() => {}); };
window.appsMudaram = (acao, pkg) => {
  const antes = pkg && achar(pkg);
  carregaApps();
  if (acao === 'entrou' && pkg && achar(pkg)) { recentes = [pkg, ...recentes.filter(x => x !== pkg)]; guarda('recentes', recentes); selId = pkg; animaInstalou(achar(pkg)); }
  if (acao === 'saiu' && antes) animaSaiu(antes);
  desenhaInicio(); if ($('grade').children.length) desenhaApps(); buscar();
  const d = pkg && document.querySelector(`.dl[data-p="${CSS.escape(pkg)}"]`); if (d && acao === 'entrou') { d.classList.add('fim'); setTimeout(() => d.remove(), 400); }
};
// instalou: o ícone pula na tela com brilho; desinstalou: treme e se desfaz em pedacinhos
function mostraAnim(cls, html, tempo) {
  const a = $('anim'); a.className = cls; a.innerHTML = html; a.hidden = false;
  clearTimeout(mostraAnim.t); mostraAnim.t = setTimeout(() => { a.classList.add('fora'); setTimeout(() => { a.hidden = true; a.className = ''; }, 350); }, tempo);
}
function animaInstalou(a) { som('instalou'); vibra(); mostraAnim('entrou', `<div class="brilho"></div><img src="${ico(a.p)}" alt=""><b>${esc(a.n)}</b><div class="sub">Instalado · já está na tela inicial</div>`, 2000); }
function animaSaiu(a) {
  som('saiu'); vibra();
  const cores = ['#3d6bff', '#ff7aa2', '#ffd43b', '#69db7c', '#ffffff'];
  const ped = Array.from({ length: 18 }, (_, i) => { const an = i / 18 * Math.PI * 2, d = 90 + Math.random() * 90; return `<i class="pedaco" style="--x:${Math.cos(an) * d}px;--y:${Math.sin(an) * d}px;background:${cores[i % cores.length]}"></i>`; }).join('');
  mostraAnim('saiu', `<img src="${ico(a.p)}" alt="">${ped}<b>${esc(a.n)}</b><div class="sub">Desinstalado</div>`, 2200);
}
// baixando da Play Store: cartão com o anel de progresso
window.baixando = d => {
  if (!d || !d.p) return;
  let el = document.querySelector(`.dl[data-p="${CSS.escape(d.p)}"]`);
  if (d.estado === 'pronto') { if (el) { el.querySelector('small').textContent = 'Instalado'; el.querySelector('.anel').style.setProperty('--p', '100%'); setTimeout(() => { el.classList.add('fim'); setTimeout(() => el.remove(), 400); }, 1200); } return; }
  if (d.estado === 'falhou') { if (el) { el.querySelector('small').textContent = 'Não terminou'; setTimeout(() => { el.classList.add('fim'); setTimeout(() => el.remove(), 400); }, 2500); } return; }
  if (!el) { el = document.createElement('div'); el.className = 'dl'; el.dataset.p = d.p; el.innerHTML = `<div class="anel"><img src="${ico(d.p)}" alt=""></div><div class="tx"><b></b><small></small></div>`; $('dls').appendChild(el); som('ok'); }
  el.querySelector('b').textContent = d.n || (achar(d.p) || {}).n || 'Baixando app';
  el.querySelector('small').textContent = d.estado === 'instalando' ? 'Instalando...' : 'Baixando · ' + (d.pct || 0) + '%';
  el.querySelector('.anel').style.setProperty('--p', (d.pct || 0) + '%');
  const im = el.querySelector('img'); if (!im.dataset.ok) { im.onload = () => im.dataset.ok = 1; im.src = ico(d.p) + '?v=' + Date.now(); }
};

// papel de parede do StarkOS (foto ou vídeo)
window.papelMudou = () => {
  const inf = S.papelInfo ? S.papelInfo() : '';
  const box = $('papel'); box.innerHTML = '';
  document.body.classList.toggle('compapel', !!inf);
  if (!inf) return;
  const [tipo, ver] = inf.split('|'), url = 'https://starkos.local/papel?v=' + ver;
  if (/^video/.test(tipo)) { const v = document.createElement('video'); v.src = url; v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; box.appendChild(v); v.play().catch(() => {}); }
  else { const i = document.createElement('img'); i.src = url; box.appendChild(i); }
};

// trocar de app: a imagem de cada app aberto; arrastar pra cima fecha; tocar entra com animação
let fechados = le('fechados', {});
$('btnTrocar').onclick = () => abreTrocar();
function listaAbertos() {
  let l = []; try { l = JSON.parse(S.usados()); } catch (e) {}
  return l.filter(x => achar(x.p) && !(fechados[x.p] && fechados[x.p] >= x.t));
}
function abreTrocar(de) {
  if (!$('trocar').hidden && abreTrocar.ja && de !== 'app') { abreTrocar.ja = false; return fechaTrocar(); }
  fechaFolha(); $('busca').hidden = true; fechaAbrir(); $('ajustes').hidden = true;
  abreTrocar.ja = true; vibra(); som('ok');
  const tr = $('trocar'); tr.hidden = false; tr.classList.remove('entra'); void tr.offsetWidth; tr.classList.add('entra');
  const tem = S.temUso();
  $('semUso').hidden = tem; $('cartas').hidden = !tem; $('fecharTudo').hidden = true;
  if (!tem) return;
  const l = listaAbertos();
  const quando = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : 'há ' + Math.round(m / 60) + ' h'; };
  const fotos = S.fotosLigadas && S.fotosLigadas();
  $('cartas').innerHTML = l.length ? l.map(x => {
    const v = fotos && S.fotoDe ? S.fotoDe(x.p) : '';
    const a = achar(x.p);
    return `<div class="carta${v ? ' comfoto' : ''}" data-p="${esc(x.p)}">
      ${v ? `<img class="foto" src="https://starkos.local/foto/${encodeURIComponent(x.p)}?v=${v}" alt="">` : ''}
      <div class="bg" style="background-image:url('${ico(x.p)}')"></div><div class="vidro"></div>
      <img class="i" src="${ico(x.p)}" alt=""><b>${esc(a.n)}</b><small>Usado ${quando(x.t)}</small>
      ${v ? `<div class="rotulo"><img src="${ico(x.p)}" alt=""><b>${esc(a.n)}</b></div>` : ''}</div>`;
  }).join('') : '<p style="margin:auto;color:#b7c4e6">Nenhum app aberto</p>';
  $('fecharTudo').hidden = !l.length;
  const cs = $('cartas'); cs.scrollLeft = 0;
  if (de === 'app') minimiza(cs.querySelector('.carta'));
  const realca = () => { const c = cs.getBoundingClientRect(), mx = c.left + c.width / 2; cs.querySelectorAll('.carta').forEach(k => { if (k.dataset.arrasta) return; const r = k.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mx) / c.width; k.style.transform = `scale(${1 - Math.min(.14, d * .3)})`; }); };
  cs.onscroll = realca; requestAnimationFrame(realca);
}
function fechaTrocar() { abreTrocar.ja = false; if ($('trocar').hidden) return; som('voltar'); $('trocar').hidden = true; }
$('tFechar').onclick = fechaTrocar;
$('btnUso').onclick = () => S.pedirUso();
function fechaCarta(k) {
  const p = k.dataset.p; fechados[p] = Date.now(); guarda('fechados', fechados);
  k.classList.add('indo'); k.style.transform = 'translateY(-110vh) scale(.9)'; k.style.opacity = '0';
  som('voltar'); vibra(); S.fecharApp && S.fecharApp(p);
  setTimeout(() => { k.style.width = '0'; k.style.margin = '0 -11px'; setTimeout(() => { k.remove(); if (!$('cartas').querySelector('.carta')) { $('fecharTudo').hidden = true; setTimeout(fechaTrocar, 250); } }, 220); }, 260);
}
$('fecharTudo').onclick = () => {
  const ks = [...$('cartas').querySelectorAll('.carta')];
  ks.forEach((k, i) => setTimeout(() => fechaCarta(k), i * 70));
  setTimeout(() => aviso('Todos os apps foram fechados'), ks.length * 70 + 400);
};
// saiu do app pela barra: a tela do app encolhe até virar a carta (igual ao Android)
function minimiza(k) {
  if (!k) return; const f = k.querySelector('.foto');
  $('trocar').classList.remove('entra');
  const v = document.createElement('div'); v.id = 'voa';
  Object.assign(v.style, { left: '0px', top: '0px', width: innerWidth + 'px', height: innerHeight + 'px', borderRadius: '0px', backgroundImage: `url('${f ? f.src : ico(k.dataset.p)}')`, backgroundSize: f ? 'cover' : '30%', backgroundRepeat: 'no-repeat', transition: 'none' });
  document.body.appendChild(v); k.style.opacity = '0';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const r = k.getBoundingClientRect();
    v.style.transition = ''; Object.assign(v.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: '30px' });
    setTimeout(() => { k.style.opacity = ''; v.remove(); }, 380);
  }));
}
// entrar no app: a carta cresce até encher a tela
function entraCarta(k) {
  const p = k.dataset.p, r = k.getBoundingClientRect(), f = k.querySelector('.foto');
  const v = document.createElement('div'); v.id = 'voa';
  Object.assign(v.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', backgroundImage: `url('${f ? f.src : ico(p)}')`, backgroundSize: f ? 'cover' : '40%', backgroundRepeat: 'no-repeat' });
  document.body.appendChild(v); void v.offsetWidth;
  Object.assign(v.style, { left: '0px', top: '0px', width: innerWidth + 'px', height: innerHeight + 'px', borderRadius: '0px' });
  som('abrir'); vibra();
  setTimeout(() => { if (!S.abrir(p)) { som('erro'); aviso('Não deu pra abrir'); } else { recentes = [p, ...recentes.filter(x => x !== p)].slice(0, 20); guarda('recentes', recentes); } }, 300);
  setTimeout(() => { $('trocar').hidden = true; abreTrocar.ja = false; }, 340);
  setTimeout(() => v.remove(), 1500);
}
// toque e arrastar nas cartas
(() => {
  const cs = $('cartas'); let k = null, y0 = 0, x0 = 0, dy = 0, vert = null;
  cs.addEventListener('touchstart', e => { k = e.target.closest('.carta'); if (!k) return; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; vert = null; }, { passive: true });
  cs.addEventListener('touchmove', e => {
    if (!k) return; const t = e.touches[0]; dy = t.clientY - y0; const dx = t.clientX - x0;
    if (vert === null && Math.abs(dy) + Math.abs(dx) > 8) vert = Math.abs(dy) > Math.abs(dx);
    if (!vert) return; e.preventDefault(); k.dataset.arrasta = 1;
    const up = Math.min(0, dy); k.style.transform = `translateY(${up}px)`; k.style.opacity = String(1 + up / 600);
  }, { passive: false });
  cs.addEventListener('touchend', () => {
    if (!k) return; const c = k; k = null; delete c.dataset.arrasta;
    if (vert && dy < -130) return fechaCarta(c);
    if (vert) { c.classList.add('indo'); c.style.transform = ''; c.style.opacity = ''; setTimeout(() => c.classList.remove('indo'), 300); return; }
    if (vert === null) entraCarta(c);
  });
  cs.addEventListener('click', e => { if ('ontouchstart' in window) return; const c = e.target.closest('.carta'); if (c) entraCarta(c); });
})();

// ---------- Poderes extras: liberados uma vez pelo Shizuku ----------
function guiaPoderes() {
  const est = S.shizukuEstado ? S.shizukuEstado() : 'sem';
  if (S.temPoderes()) return folha(`<div class="cab"><div><b>Poderes extras liberados</b><small>Não precisa mais do Shizuku</small></div></div><p style="margin:0 6px 14px;color:#dbe4ff;line-height:1.5;font-size:15px">Pode <b>desligar o modo desenvolvedor</b> do celular (assim os bancos não reclamam). Os poderes continuam funcionando.</p><button class="op" data-o="dev">Abrir os ajustes do celular</button><button class="op" data-o="x">Ok</button>`, o => { if (o === 'dev') S.ajustes(''); });
  const passos = {
    sem: 'Instale o app <b>Shizuku</b> da Play Store.',
    parado: 'Abra o <b>Shizuku</b> e ligue ele pela <b>Depuração sem fio</b> (Pareamento + código). Quando aparecer <b>"Shizuku está em execução"</b>, volte aqui.',
    pedir: 'O Shizuku está ligado. Toque em <b>Liberar</b> e depois em <b>Permitir</b> na pergunta do Shizuku.',
    ok: 'Tudo pronto. Toque em <b>Liberar</b>.'
  }[est];
  folha(`<div class="cab"><div><b>Poderes extras</b><small>Uma vez só · não mexe no sistema · banco e Pix continuam</small></div></div>
    <p style="margin:0 6px 14px;color:#dbe4ff;line-height:1.5;font-size:15px">${passos}<br><br>Com eles, a <b>Barra do StarkOS fica sempre ligada</b> (mesmo depois de atualizar) e você muda a <b>velocidade das animações</b> do celular.</p>
    ${est === 'sem' ? '<button class="op" data-o="loja">Baixar o Shizuku</button>' : est === 'parado' ? '<button class="op" data-o="abrir">Abrir o Shizuku</button>' : '<button class="op" data-o="liberar">Liberar</button>'}
    <button class="op" data-o="x">Fechar</button>`, o => {
    if (o === 'loja') S.loja('Shizuku');
    else if (o === 'abrir') S.abrir('moe.shizuku.privileged.api');
    else if (o === 'liberar') { if (S.shizukuEstado() === 'pedir') S.shizukuPedir(); else { aviso('Liberando...'); S.liberarPoderes(); } }
  });
}
window.poderesMudou = ok => {
  if (ok === undefined) { if (S.shizukuEstado() === 'ok') { aviso('Liberando...'); S.liberarPoderes(); } return; }
  if (ok) { som('instalou'); aviso('Poderes extras liberados! Já pode desligar o modo desenvolvedor', 6000); } else { som('erro'); aviso('Não deu pra liberar. Confira se o Shizuku está em execução', 5000); }
  if (!$('ajustes').hidden) desenhaAjustes();
};

// ---------- Ajustes (organizados em grupos) ----------
const IC = {
  inicio: ['#3d6bff', '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'],
  barra: ['#7048e8', '<rect x="3" y="15" width="18" height="5" rx="2"/><circle cx="12" cy="17.5" r=".8"/>'],
  uso: ['#1c7ed6', '<rect x="3" y="6" width="11" height="14" rx="2.5"/><path d="M17 6.5V18M20.5 8v8.5"/>'],
  foto: ['#e64980', '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3.5"/>'],
  papel: ['#f08c00', '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 16l5-5 4 4 3-3 6 6"/>'],
  wifi: ['#2f9e44', '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>'],
  bt: ['#1971c2', '<path d="M7 7l10 10-5 4V3l5 4L7 17"/>'],
  cel: ['#495057', '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'],
  att: ['#0ca678', '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>']
};
const linha = (o, ic, t, sub, dir) => `<button class="linha" data-o="${o}"><span class="ic" style="background:${IC[ic][0]}"><svg viewBox="0 0 24 24">${IC[ic][1]}</svg></span><span class="tx">${t}${sub ? `<small>${sub}</small>` : ''}</span>${dir || ''}</button>`;
const chave = on => `<span class="chave${on ? ' on' : ''}"></span>`;
const valor = t => `<span class="val">${t}</span>`;
function desenhaAjustes() {
  const padrao = S.ehPadrao(), barra = S.barraLigada(), uso = S.temUso(), fotos = S.fotosLigadas && S.fotosLigadas(), papel = S.papelInfo();
  $('ajLista').innerHTML = `
    <div class="grupo"><h4>Tela inicial</h4><div class="caixa">
      ${linha('inicio', 'inicio', 'Tela inicial do celular', padrao ? 'O StarkOS é a tela inicial' : 'Toque pra deixar o StarkOS como tela inicial', valor(padrao ? 'StarkOS' : 'Outra'))}
      ${linha('barra', 'barra', 'Barra do StarkOS', 'Botões de baixo com o visual do StarkOS', chave(barra))}
      ${linha('uso', 'uso', 'Recentes e trocar de app', 'Mostra os apps e jogos que você usar', chave(uso))}
      ${linha('fotos', 'foto', 'Fotos dos apps abertos', barra ? 'A imagem de cada app na tela de trocar de app' : 'Precisa da Barra do StarkOS ligada', chave(fotos))}
    </div></div>
    <div class="grupo"><h4>Poderes extras</h4><div class="caixa">
      ${linha('poderes', 'cel', 'Poderes extras do StarkOS', S.temPoderes && S.temPoderes() ? 'Liberados: a Barra fica sempre ligada' : 'Liberar com o Shizuku (uma vez só)', valor(S.temPoderes && S.temPoderes() ? 'Ligado' : 'Desligado'))}
      ${S.temPoderes && S.temPoderes() ? linha('anim', 'att', 'Velocidade das animações', 'Do celular inteiro', valor(({ '0.5': 'Rápida', '1': 'Normal', '0': 'Desligadas' })[String(S.animacoes())] || 'Normal')) : ''}
    </div></div>
    <div class="grupo"><h4>Aparência</h4><div class="caixa">
      ${linha('papel', 'papel', 'Papel de parede', 'Foto ou vídeo da sua galeria', valor(papel ? (/^video/.test(papel) ? 'Vídeo' : 'Foto') : 'Nenhum'))}
      ${papel ? linha('semPapel', 'papel', 'Tirar o papel de parede', '', '') : ''}
    </div></div>
    <div class="grupo"><h4>Conexões</h4><div class="caixa">
      ${linha('wifi', 'wifi', 'Wi-Fi', '', '')}${linha('bt', 'bt', 'Bluetooth', '', '')}
    </div></div>
    <div class="grupo"><h4>Celular</h4><div class="caixa">${linha('android', 'cel', 'Todos os ajustes do celular', '', '')}</div></div>
    <div class="grupo"><h4>StarkOS</h4><div class="caixa">
      ${linha(novaVersao ? 'atualizar' : 'procurar', 'att', novaVersao ? 'Atualizar o StarkOS' : 'Procurar atualização', novaVersao ? 'Versão ' + esc(novaVersao.v) + ' disponível' : 'Você está na versão ' + esc(VER), '')}
    </div></div>
    <div class="rodape">StarkOS para celular · versão ${esc(VER)}</div>`;
}
$('btnAjustes').onclick = () => { vibra(); som('ok'); fechaFolha(); desenhaAjustes(); $('ajustes').hidden = false; };
$('ajFechar').onclick = () => { som('voltar'); $('ajustes').hidden = true; };
$('ajLista').addEventListener('click', e => {
  const b = e.target.closest('.linha'); if (!b) return; const o = b.dataset.o; som('ok'); vibra();
  if (o === 'inicio') S.virarPadrao();
  else if (o === 'barra') { if (S.barraLigada()) { S.desligarBarra(); setTimeout(desenhaAjustes, 400); aviso('Barra do StarkOS desligada'); } else explicaBarra(); }
  else if (o === 'uso') S.pedirUso();
  else if (o === 'poderes') guiaPoderes();
  else if (o === 'anim') folha(`<div class="cab"><div><b>Velocidade das animações</b><small>Abrir, fechar e trocar de app no celular inteiro</small></div></div><button class="op" data-o="0.5">Rápida</button><button class="op" data-o="1">Normal</button><button class="op" data-o="0">Desligadas</button><button class="op" data-o="x">Cancelar</button>`, v => { S.mudaAnimacoes(parseFloat(v)); desenhaAjustes(); aviso('Pronto'); });
  else if (o === 'fotos') {
    if (!S.barraLigada()) { aviso('Ligue primeiro a Barra do StarkOS'); return explicaBarra(); }
    const on = !S.fotosLigadas(); S.ligarFotos(on); desenhaAjustes();
    aviso(on ? 'Pronto: a imagem de cada app aparece na tela de trocar de app. Fica só no seu celular' : 'Fotos dos apps desligadas e apagadas', 4500);
  }
  else if (o === 'papel') S.escolherPapel();
  else if (o === 'semPapel') { S.tirarPapel(); papelMudou(); desenhaAjustes(); }
  else if (o === 'wifi' || o === 'bt') S.ajustes(o);
  else if (o === 'android') S.ajustes('');
  else if (o === 'procurar') { aviso('Procurando atualização...'); procuraAtualizacao(true).then(desenhaAjustes); }
  else if (o === 'atualizar') baixar();
});

// ---------- Controle do PC ----------
let pcAtual = null, pcOk = false;
const pcTokens = () => le('pcTokens', {});
function abrePC() {
  $('pc').hidden = false; $('pcControle').hidden = true; $('pcBusca').hidden = false; $('pcPin').hidden = true; $('pcTitulo').textContent = 'Controle do PC';
  procuraPC();
}
function fechaPC() { som('voltar'); $('pc').hidden = true; if (pcOk) { S.pcSair(); pcOk = false; } }
$('pcFechar').onclick = fechaPC;
$('pcDeNovo').onclick = () => { som('ok'); procuraPC(); };
function procuraPC() { $('pcMsg').textContent = 'Procurando o StarkOS do PC no seu Wi-Fi...'; $('pcLista').innerHTML = ''; $('pcPin').hidden = true; S.procurarPCs(); }
window.pcsAchados = l => {
  if (!l.length) { $('pcMsg').textContent = 'Não achei o PC. Confira se o StarkOS está aberto no PC e se o celular está no mesmo Wi-Fi.'; return; }
  $('pcMsg').textContent = l.length === 1 ? 'Achei o seu PC:' : 'Escolha o PC:';
  $('pcLista').innerHTML = l.map(p => `<button class="pcItem" data-ip="${esc(p.ip)}" data-porta="${p.porta}" data-nome="${esc(p.nome)}"><svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg><div>${esc(p.nome)}<small>${esc(p.ip)}</small></div></button>`).join('');
  if (l.length === 1 && pcTokens()[l[0].ip]) $('pcLista').querySelector('.pcItem').click(); // já conectou antes: entra direto
};
$('pcLista').addEventListener('click', e => {
  const b = e.target.closest('.pcItem'); if (!b) return; som('ok');
  pcAtual = { ip: b.dataset.ip, porta: +b.dataset.porta, nome: b.dataset.nome };
  const tk = pcTokens()[pcAtual.ip];
  $('pcMsg').textContent = 'Conectando...';
  S.conectarPC(pcAtual.ip, pcAtual.porta, tk ? 'TOKEN|' + tk : 'PEDIR|x');
});
$('pcPinOk').onclick = () => { const v = $('pcPinTxt').value.trim(); if (v.length !== 4) return aviso('O código tem 4 números'); som('ok'); S.conectarPC(pcAtual.ip, pcAtual.porta, 'PIN|' + v); };
window.pcDiz = l => {
  if (l === 'PIN') { $('pcPin').hidden = false; $('pcMsg').textContent = 'Apareceu um código na TV.'; $('pcPinTxt').value = ''; setTimeout(() => $('pcPinTxt').focus(), 100); return; }
  if (l === 'NAO') { som('erro'); const t = pcTokens(); if (pcAtual && t[pcAtual.ip]) { delete t[pcAtual.ip]; guarda('pcTokens', t); S.conectarPC(pcAtual.ip, pcAtual.porta, 'PEDIR|x'); return; } aviso('Código errado, tente de novo'); $('pcPinTxt').value = ''; return; }
  if (l.startsWith('OK|')) {
    const [, tk, nome] = l.split('|'); const t = pcTokens(); t[pcAtual.ip] = tk; guarda('pcTokens', t);
    pcOk = true; som('instalou'); vibra(); $('pcTitulo').textContent = nome || pcAtual.nome; $('pcBusca').hidden = true; $('pcControle').hidden = false; $('pcTexto').blur();
  }
};
window.pcCaiu = () => { if (!pcOk || $('pc').hidden) return; pcOk = false; som('erro'); aviso('O PC desconectou'); $('pcControle').hidden = true; $('pcBusca').hidden = false; procuraPC(); };
const manda = l => { if (pcOk) S.pcEnviar(l); };
// botões: setas repetem segurando
document.querySelectorAll('#pcBaixo [data-k]').forEach(b => {
  let t = null;
  const solta = () => { clearTimeout(t); clearInterval(t); };
  b.addEventListener('touchstart', e => { e.preventDefault(); const k = b.dataset.k; manda('k|' + k); S.vibrar(12); som('mover'); b.classList.add('ap');
    if (['up', 'down', 'left', 'right'].includes(k)) t = setTimeout(() => t = setInterval(() => manda('k|' + k), 110), 380); }, { passive: false });
  b.addEventListener('touchend', () => { solta(); b.classList.remove('ap'); }); b.addEventListener('touchcancel', solta);
  b.addEventListener('click', () => { if (!('ontouchstart' in window)) manda('k|' + b.dataset.k); });
});
$('pcTeclado').onclick = () => { som('ok'); const t = $('pcTexto'); t.hidden = false; t.value = ''; t.focus(); };
$('pcTexto').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = $('pcTexto').value; if (v) manda('t|' + btoa(unescape(encodeURIComponent(v)))); setTimeout(() => manda('enter'), 250);
  $('pcTexto').value = ''; som('ok');
});
// touchpad: arrastar mexe o mouse, toque clica, dois dedos rolam ou clicam com o direito
(() => {
  const tp = $('touch'); let ult = null, ini = 0, moveu = 0, dedos = 0, ultY = 0;
  tp.addEventListener('touchstart', e => { e.preventDefault(); dedos = e.touches.length; ini = Date.now(); moveu = 0; const t = e.touches[0]; ult = { x: t.clientX, y: t.clientY }; ultY = (e.touches[0].clientY + (e.touches[1] ? e.touches[1].clientY : 0)) / dedos; }, { passive: false });
  tp.addEventListener('touchmove', e => {
    e.preventDefault(); const t = e.touches[0];
    if (e.touches.length >= 2) { const y = (e.touches[0].clientY + e.touches[1].clientY) / 2, d = y - ultY; if (Math.abs(d) > 18) { manda('s|' + (d > 0 ? -1 : 1)); ultY = y; moveu += 20; } return; }
    const dx = t.clientX - ult.x, dy = t.clientY - ult.y; ult = { x: t.clientX, y: t.clientY }; moveu += Math.abs(dx) + Math.abs(dy);
    const ac = 1 + Math.min(2.2, Math.hypot(dx, dy) / 12); // mais rápido = anda mais
    manda('m|' + (dx * 1.8 * ac).toFixed(1) + '|' + (dy * 1.8 * ac).toFixed(1));
  }, { passive: false });
  tp.addEventListener('touchend', e => { if (e.touches.length) return; if (moveu < 8 && Date.now() - ini < 260) { manda('c|' + (dedos >= 2 ? 'r' : 'l')); S.vibrar(8); } dedos = 0; });
})();

// controle ou teclado (setas + OK)
document.addEventListener('keydown', e => {
  if (vista !== 'inicio' || !$('folha').hidden || !$('busca').hidden) return;
  const l = lista(), i = l.indexOf(selId);
  if (e.key === 'ArrowRight' && i < l.length - 1) seleciona(l[i + 1]);
  else if (e.key === 'ArrowLeft' && i > 0) seleciona(l[i - 1]);
  else if (e.key === 'Enter' || e.key === ' ') abrir(selId);
  else return;
  e.preventDefault();
});

// começa
// começa: cada parte separada — se uma der erro, o resto abre do mesmo jeito (antes a tela podia ficar presa no logo)
const passo = (n, f) => { try { f(); } catch (e) { erroTela(n + ': ' + (e && e.message || e)); } };
passo('apps', carregaApps); passo('uso', recentesDoUso); passo('início', desenhaInicio); passo('relógio', relogio); passo('status', status); passo('papel', papelMudou);
setInterval(() => passo('relógio', relogio), 10000); setInterval(() => passo('status', status), 30000);
setTimeout(() => $('boot').classList.add('fora'), 700);
if (location.hash === '#trocar') setTimeout(() => passo('trocar', () => abreTrocar('app')), 750);
try { const ue = S.ultimoErro && S.ultimoErro(); if (ue) setTimeout(() => aviso('O StarkOS fechou sozinho da última vez. Se acontecer de novo, mande um print desta mensagem: ' + ue.split('\n').slice(0, 2).join(' ').slice(0, 160), 12000), 1500); } catch (e) {}
if (Date.now() - le('ultimaProcura', 0) > 6 * 3600e3) { guarda('ultimaProcura', Date.now()); setTimeout(() => procuraAtualizacao(false), 4000); }
