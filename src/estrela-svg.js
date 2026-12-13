// Desenho das estrelas e das constelações (usado na tela inicial, na tela Estrelas e no aviso)
const STAR_COLORS = { branca: ['#ffffff', '#cfd9ff'], azul: ['#8fd3ff', '#2f7dff'], dourada: ['#ffe38a', '#ff9f1a'], supernova: ['#ffb0f0', '#ff3d7f'] };
const STAR_NAMES = { branca: 'Estrela Branca', azul: 'Estrela Azul', dourada: 'Estrela Dourada', supernova: 'Supernova' };
function starPath(cx, cy, r) {
  let d = '';
  for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1); }
  return d + 'Z';
}
let starUid = 0;
function starSvg(tier, size, lit) {
  const c = STAR_COLORS[tier] || STAR_COLORS.branca, id = 'sg' + (starUid++);
  return `<svg class="star ${tier}${lit === false ? ' off' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <defs><radialGradient id="${id}" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></radialGradient></defs>
    ${tier === 'supernova' ? `<circle cx="50" cy="52" r="44" fill="none" stroke="${c[1]}" stroke-opacity=".5" stroke-width="3"/>` : ''}
    <path d="${starPath(50, 52, tier === 'supernova' ? 36 : 40)}" fill="${lit === false ? '#2a3a6a' : 'url(#' + id + ')'}" stroke="${lit === false ? '#3b4f86' : 'rgba(255,255,255,.85)'}" stroke-width="2.5" stroke-linejoin="round"/>
  </svg>`;
}
// constelação: as estrelas ficam sempre no mesmo lugar pra cada jogo
function constelacao(id, list, w, h) {
  let seed = 0; for (const ch of String(id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const n = Math.max(1, list.length), pts = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    pts.push([w * 0.08 + t * w * 0.84 + (rnd() - 0.5) * w * 0.06, h * 0.2 + rnd() * h * 0.6]);
  }
  let lines = '', stars = '';
  for (let i = 1; i < n; i++) {
    const on = list[i - 1].unlocked && list[i].unlocked;
    lines += `<line x1="${pts[i - 1][0]}" y1="${pts[i - 1][1]}" x2="${pts[i][0]}" y2="${pts[i][1]}" stroke="${on ? 'rgba(160,200,255,.85)' : 'rgba(120,140,200,.22)'}" stroke-width="${on ? 2 : 1.2}"/>`;
  }
  list.forEach((s, i) => {
    const c = STAR_COLORS[s.tier] || STAR_COLORS.branca, r = s.tier === 'supernova' ? 9 : s.tier === 'dourada' ? 8 : 7;
    stars += s.unlocked
      ? `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="${r * 2.2}" fill="${c[1]}" opacity=".25"/><path d="${starPath(pts[i][0], pts[i][1], r)}" fill="${c[0]}"/>`
      : `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="2.6" fill="rgba(170,190,240,.45)"/>`;
  });
  return `<svg class="const" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${lines}${stars}</svg>`;
}
