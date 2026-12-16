// Central de controle (botão do meio do controle)
const S = window.stark;
let musicPlaying = false;
const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>', PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>';
function playIcon() { $('mPlay').innerHTML = musicPlaying ? PAUSE_SVG : PLAY_SVG; }
let focused = null, info = {}, vol = 50, busy = false, volAdj = false, editing = false, hidden = [];
const $ = id => document.getElementById(id);

function beep(f1, f2, v) {
  try {
    const ac = beep.ac || (beep.ac = new AudioContext());
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.1);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12);
  } catch (e) {}
}
const navs = () => [...document.querySelectorAll('.nav')].filter(e => e.offsetParent !== null);
function setFocus(el, silent) {
  if (focused) focused.classList.remove('focus');
  focused = el; if (!el) return;
  el.classList.add('focus'); el.focus({ preventScroll: true });
  if (!silent) beep(1250, 0, 0.12);
}
let modAberto = false, modOn = new Set();
function modRender(st, focoA) {
  if (!st || st.erro) { $('modMsg').innerHTML = '<div class="mmsg">Não deu pra ler o Mod Menu agora.</div>'; return; }
  modOn = new Set(st.on || []);
  $('modMsg').innerHTML = st.msg ? '<div class="mmsg">' + st.msg.replace(/</g, '&lt;') + '</div>' : '';
  $('modCheats').innerHTML = (st.cheats || []).map(c =>
    '<button class="mrow nav' + (modOn.has(c.id) ? ' on' : '') + '" data-a="mod:' + c.id + '"><span class="mtx"><b>' + c.nome + '</b><span>' +
    (modOn.has(c.id) ? 'Ligado' : 'Desligado') + ' · ' + c.efeito + ' · selo: ' + c.selo +
    (c.pendenteReiniciar ? ' · desliga de vez ao reiniciar o jogo' : '') + '</span></span><span class="pill">' + (modOn.has(c.id) ? 'Desligar' : 'Ligar') + '</span></button>').join('');
  $('modSkins').innerHTML = (st.skins || []).map(k =>
    '<button class="mskin nav" data-a="skin:' + k.id + '"><span class="sw" style="display:block;background:' + k.bg + '"></span><b>' + k.nome + '</b><span>' + k.desc + ' Selo: ' + k.selo + '.</span><span class="pill">' +
    (k.tipo === 'oficial' ? 'Desbloquear — usar em jogo novo' : k.tipo === 'recolor' ? 'Preparar recolor (não troca na hora)' : 'Voltar ao original') + '</span></button>').join('');
  const alvo = focoA && document.querySelector('#modPanel [data-a="' + focoA + '"]');
  setFocus(alvo || document.querySelector('#modCheats .nav'), true);
  const f = focused && focused.closest('#modPanel'); if (f) focused.scrollIntoView({ block: 'nearest' });
}
async function modAct(a) {
  beep(700, 1300, 0.18);
  try {
    if (a === 'modgow') { modAberto = true; $('modPanel').hidden = false; modRender(await S.modGow('estado')); return; }
    if (a === 'modoff') return modRender(await S.modGow('desligar'), 'modoff');
    if (a.startsWith('mod:')) { const id = a.slice(4); modOn.has(id) ? modOn.delete(id) : modOn.add(id); return modRender(await S.modGow('aplicar', [...modOn]), a); }
    if (a.startsWith('skin:')) return modRender(await S.modGow('skin', a.slice(5)), a);
  } catch (e) { $('modMsg').innerHTML = '<div class="mmsg">Erro no Mod Menu: ' + String(e && e.message || e).replace(/</g, '&lt;') + '</div>'; }
}
function modFecha() { modAberto = false; $('modPanel').hidden = true; setFocus($('cMod'), true); }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#modPanel [data-a]'); if (b) act(b.dataset.a); });
function move(dir) {
  if (modAberto) {
    const list = [...document.querySelectorAll('#modPanel .nav')].filter(e => e.offsetParent !== null);
    if (!focused || !list.includes(focused)) return setFocus(list[0]);
    const a = focused.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const el of list) { if (el === focused) continue; const b = el.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
      const m = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy, sd = dir === 'right' || dir === 'left' ? dy : dx;
      if (m <= 4) continue; if ((dir === 'left' || dir === 'right') && Math.abs(sd) > 70) continue;
      const sc = m + Math.abs(sd) * 2.5; if (sc < bs) { bs = sc; best = el; } }
    if (best) { setFocus(best); best.scrollIntoView({ block: 'nearest' }); }
    return;
  }
  if (volAdj) { if (dir === 'left' || dir === 'right') setVol(vol + (dir === 'right' ? 5 : -5)); return; }
  const list = navs();
  if (!focused || !list.includes(focused)) return setFocus(list[0]);
  const a = focused.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const el of list) {
    if (el === focused) continue;
    const b = el.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
    const m = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy, sd = dir === 'right' || dir === 'left' ? dy : dx;
    if (m <= 4) continue;
    if ((dir === 'left' || dir === 'right') && Math.abs(sd) > 60) continue; // esquerda/direita só na mesma fileira
    const sc = m + Math.abs(sd) * 2.5; if (sc < bs) { bs = sc; best = el; }
  }
  if (best) setFocus(best);
}
// volume: A entra no ajuste (◀ ▶ muda, X deixa mudo), A ou B sai
function setAdj(on) { volAdj = on; $('cVol').classList.toggle('adj', on); $('vHint').textContent = on ? '◀ ▶ muda · X deixa mudo · A pronto' : 'A pra ajustar'; }
function setVol(v) { vol = Math.max(0, Math.min(100, v)); showVol(vol, false); beep(1000, 0, 0.1); S.overlayAction('vol|' + (vol / 100).toFixed(2)); }
function showVol(v, muted) { $('vVal').textContent = muted ? 'Mudo' : v + '%'; $('vBar').style.width = (muted ? 0 : v) + '%'; }

// modo editar: escolhe quais ícones aparecem na central (salva na hora, o jogo continua rodando)
function applyHidden() { document.querySelectorAll('.ic').forEach(b => b.classList.toggle('off', b.dataset.a !== 'modgow' && hidden.includes(b.dataset.a))); }
function setEdit(on) {
  editing = on; document.body.classList.toggle('editing', on);
  $('bEdit').textContent = on ? 'Pronto' : 'Editar ícones'; $('bEdit').classList.toggle('on', on);
  if (on) setFocus(document.querySelector('.ic'), true);
  else { const f = [...document.querySelectorAll('.ic')].find(b => !b.classList.contains('off')); setFocus(f || $('bEdit'), true); }
}
function act(a) {
  if (a === 'modgow' || a === 'modoff' || a.startsWith('mod:') || a.startsWith('skin:')) return modAct(a); // Mod Menu nao fecha o menu do meio
  if (busy) return;
  if (a === 'edit') { beep(700, 1300, 0.18); return setEdit(!editing); }
  if (editing) {
    if (!focused || !focused.classList.contains('ic')) return;
    const vis = [...document.querySelectorAll('.ic')].filter(b => !hidden.includes(b.dataset.a));
    if (!hidden.includes(a) && vis.length <= 1) return beep(300, 200, 0.16); // pelo menos um fica
    hidden = hidden.includes(a) ? hidden.filter(x => x !== a) : [...hidden, a];
    applyHidden(); beep(900, 0, 0.14);
    return S.overlayAction('cc|' + JSON.stringify(hidden));
  }
  if (a === 'm_card') { beep(700, 1300, 0.18); const o = $('mBtns').hidden; $('mBtns').hidden = !o; if (o) setFocus($('mPlay'), true); return; }
  if (a === 'm_play') { musicPlaying = !musicPlaying; playIcon(); }
  if (a === 'm_close') { $('mus').hidden = true; setFocus($('bResume').offsetParent ? $('bResume') : navs()[0], true); }
  if (a.startsWith('m_')) { beep(700, 1300, 0.18); return S.overlayAction(a); }
  if (a === 'vol') { beep(700, 1300, 0.18); return setAdj(!volAdj); }
  if (a === 'bat') { beep(700, 1300, 0.18); return S.overlayAction('bat'); }
  if (a === 'close' && !$('bClose').dataset.sure) { $('bClose').dataset.sure = 1; $('bClose').textContent = (info.web ? 'Fechar o app' : 'Fechar o jogo') + '? Aperte de novo'; beep(500, 800, 0.16); return; }
  if (a === 'closeall' && !$('cAll').dataset.sure) { $('cAll').dataset.sure = 1; $('aSub').textContent = 'Tem certeza? Aperte de novo'; beep(500, 800, 0.16); return; }
  busy = true; setTimeout(() => busy = false, 400);
  beep(700, 1300, 0.18);
  S.overlayAction(a);
}
document.querySelectorAll('.nav').forEach(b => {
  b.onclick = () => act(b.dataset.a);
  b.onmouseenter = () => { document.body.classList.remove('pad'); if (!volAdj) setFocus(b, true); };
});
function onKey(k) {
  document.body.classList.add('pad');
  if (['up', 'down', 'left', 'right'].includes(k)) move(k);
  else if (k === 'a') { if (focused) act(focused.dataset.a); }
  else if (k === 'x' && volAdj) { beep(700, 1300, 0.18); S.overlayAction('mute'); }
  else if (k === 'b' && modAberto) { beep(700, 380, 0.16); modFecha(); }
  else if (k === 'b' && !$('mBtns').hidden) { beep(700, 380, 0.16); $('mBtns').hidden = true; setFocus($('mCard'), true); }
  else if (k === 'b' && editing) { beep(700, 380, 0.16); setEdit(false); }
  else if (k === 'b' && volAdj) { beep(700, 380, 0.16); setAdj(false); }
  else if (k === 'b') { beep(700, 380, 0.16); S.overlayAction('hide'); }
}
S.onPad(onKey);
document.addEventListener('keydown', e => {
  const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', ' ': 'a', Escape: 'b', Backspace: 'b' }[e.key];
  if (m) { e.preventDefault(); onKey(m); }
});
document.addEventListener('mousemove', () => document.body.classList.remove('pad'));

function hints(ps) {
  const A = ps ? ['✕', '#3b6fd8'] : ['A', '#2f9e44'], B = ps ? ['○', '#d6336c'] : ['B', '#d6336c'];
  $('hints').innerHTML = `<span><b style="background:${A[1]}">${A[0]}</b>Escolher</span><span><b style="background:${B[1]}">${B[0]}</b>${info.game ? 'Voltar ao jogo' : 'Fechar'}</span>`;
}
const fmtT = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min`; };
S.onOverlayInfo(d => {
  if (d && d.wifiOnly) { const w = d.wifi || {}; $('wVal').textContent = !w.online ? 'Sem internet' : w.ssid ? 'Wi-Fi' : 'Conectado'; $('wSub').textContent = w.ssid ? `${w.ssid}${w.signal != null ? ' · sinal ' + w.signal + '%' : ''}` : (w.online ? 'Pelo cabo' : 'Confira a conexão'); return; }
  if (d === null) { info.perfMode = !info.perfMode; $('mVal').textContent = info.perfMode ? 'Máximo' : 'Normal'; return; }
  info = d || {}; setAdj(false); $('mBtns').hidden = true;
  modAberto = false; $('modPanel').hidden = true; $('cMod').hidden = !info.modGow; // aba Mod Menu so com God of War rodando
  hidden = info.hidden || []; editing = false; document.body.classList.remove('editing'); $('bEdit').textContent = 'Editar ícones'; $('bEdit').classList.remove('on'); applyHidden();
  $('pHud').textContent = info.hud ? 'A tira do canto da tela' : 'A mostra no canto da tela';
  $('mVal').textContent = info.perfMode ? 'Máximo' : 'Normal';
  if ($('cVal')) $('cVal').textContent = info.cursor ? 'Ligado' : 'Desligado';
  document.body.classList.toggle('nogame', !info.game);
  $('title').textContent = info.title || 'StarkOS';
  $('played').textContent = info.played ? 'Tempo jogado: ' + fmtT(info.played) : '';
  $('bResume').textContent = info.web ? 'Voltar ao app' : 'Voltar ao jogo';
  $('bClose').textContent = info.web ? 'Fechar o app' : 'Fechar o jogo'; delete $('bClose').dataset.sure;
  delete $('cAll').dataset.sure; $('aSub').textContent = '';
  $('rVal').textContent = info.recording ? 'Parar gravação' : 'Gravar';
  $('rSub').textContent = info.recording ? 'Gravando agora...' : 'Grava a tela com som';
  const dl = (info.downloads || [])[0];
  $('dVal').textContent = dl ? dl.name : 'Nenhum';
  $('dSub').textContent = dl ? (dl.state === 'pausado' ? 'Pausado' : (dl.percent || 0) + '%') + ((info.downloads || []).length > 1 ? ` · +${info.downloads.length - 1}` : '') : 'Tudo em dia';
  const w = info.wifi || {};
  $('wVal').textContent = !w.online ? 'Sem internet' : w.ssid ? 'Wi-Fi' : 'Conectado';
  $('wSub').textContent = w.ssid ? `${w.ssid}${w.signal != null ? ' · sinal ' + w.signal + '%' : ''}` : (w.online ? 'Pelo cabo' : 'Confira a conexão');
  $('bVal').textContent = '--'; $('bSub').textContent = 'Procurando...';
  hints(false);
  document.body.classList.add('pad');
  setFocus(info.game ? $('bResume') : ([...document.querySelectorAll('.ic')].find(b => !b.classList.contains('off')) || $('bEdit')), true);
});
S.onStatus(line => {
  const p = line.split('|');
  if (p[0] === 'PERF') {
    $('pVal').textContent = `CPU ${p[1]}% · RAM ${p[2]}%` + (p[3] !== '-' ? ` · Vídeo ${p[3]}%` : '');
    $('pSub').textContent = `Memória total: ${p[4]} GB`;
    [['pb1', p[1]], ['pb2', p[2]], ['pb3', p[3] === '-' ? 0 : p[3]]].forEach(([id, v]) => $(id).style.setProperty('--p', v + '%'));
  }
  if (p[0] === 'VOL') { vol = +p[1]; showVol(vol, p[2] === '1'); }
  if (p[0] === 'BAT') {
    if (p[1] === 'xbox') {
      const lv = +p[2], wired = p[3] === '1';
      $('bVal').textContent = wired ? 'Com fio' : ['Vazia', 'Baixa', 'Média', 'Cheia'][lv] || '--';
      $('bSub').textContent = 'Controle de Xbox' + (wired ? '' : ' · bateria'); hints(false);
    } else if (p[1] === 'ps') { $('bVal').textContent = p[2] + '%'; $('bSub').textContent = 'Controle de PlayStation · bateria'; hints(true); }
    else { $('bVal').textContent = 'Nenhum'; $('bSub').textContent = 'Nenhum controle sem fio'; }
  }
});
// música tocando: card com a foto; A nele mostra anterior / pausar / próxima / fechar o app
S.onOverlayMusic(m => {
  if (!m) { const was = !$('mus').hidden; $('mus').hidden = true; if (was && focused && focused.closest('#mus')) setFocus(navs()[0], true); return; }
  $('mus').hidden = false;
  $('mTitle').textContent = m.title || 'Música';
  $('mArt').textContent = m.artist || '';
  if (m.img) { $('mImg').src = 'data:image/jpeg;base64,' + m.img; $('mImg').hidden = false; } else $('mImg').hidden = true;
  musicPlaying = !!m.playing; playIcon();
});
