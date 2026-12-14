// Testa a tela inicial do StarkOS do celular num navegador com tamanho de celular
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets');
let falhas = 0;
const check = (n, ok) => { console.log((ok ? 'ok    ' : 'FALHOU') + '  ' + n); if (!ok) falhas++; };
const cores = ['#e53935', '#43a047', '#1e88e5', '#fdd835', '#8e24aa', '#00acc1', '#fb8c00', '#6d4c41'];
const APPS = [['com.whatsapp', 'WhatsApp'], ['com.google.android.youtube', 'YouTube'], ['com.roblox.client', 'Roblox', 0], ['com.spotify.music', 'Spotify'], ['com.instagram.android', 'Instagram'], ['com.epicgames.fortnite', 'Fortnite', 0], ['com.android.chrome', 'Chrome'], ['com.nu.production', 'Nubank'], ['com.android.settings', 'Configurações', -1, true]]
  .map(([p, n, c, s]) => ({ p, n, c: c === undefined ? -1 : c, s: !!s, t: 1 }));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  await pg.addInitScript(apps => {
    window.__abertos = []; window.__acoes = [];
    window.Stark = { apps: () => JSON.stringify(apps), abrir: p => (__abertos.push(p), true), desinstalar: p => __acoes.push('desinst:' + p), info: p => __acoes.push('info:' + p),
      ajustes: q => __acoes.push('ajustes:' + q), loja: q => __acoes.push('loja:' + q), link: u => __acoes.push('link:' + u), status: () => JSON.stringify({ bat: 76, carga: true, net: 'wifi' }), versao: () => '1.0.0', ehPadrao: () => false };
  }, APPS);
  await pg.route('https://starkos.local/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/icone/')) {
      const i = APPS.findIndex(a => a.p === decodeURIComponent(u.pathname.slice(7)));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="${cores[i % cores.length]}"/></svg>`;
      return r.fulfill({ contentType: 'image/svg+xml', body: svg });
    }
    const f = path.join(A, u.pathname === '/' ? 'index.html' : u.pathname.slice(1));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ contentType: f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html', body: fs.readFileSync(f) });
  });
  await pg.route('https://api.github.com/**', r => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await pg.goto('https://starkos.local/index.html'); await pg.waitForTimeout(1200);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-inicio.png' });
  check('Tela inicial abre sem erro', errs.length === 0);
  check('Fileira tem a Loja e os apps', await pg.evaluate(() => document.querySelectorAll('#fila .bloco').length >= 6 && !!document.querySelector('#fila .loja')));
  check('Jogos aparecem (Roblox e Fortnite)', await pg.evaluate(() => document.querySelectorAll('#jogos .bloco').length === 2));
  check('Aviso pra deixar como tela inicial', await pg.evaluate(() => !document.getElementById('padrao').hidden));
  const segundo = await pg.evaluate(() => document.querySelectorAll('#fila .bloco')[2].dataset.p);
  await pg.tap(`#fila .bloco[data-p="${segundo}"]`); await pg.waitForTimeout(400);
  check('Tocar uma vez escolhe o app (aparece em destaque)', await pg.evaluate(p => document.querySelector('#fila .bloco.sel').dataset.p === p && __abertos.length === 0, segundo));
  await pg.tap(`#fila .bloco[data-p="${segundo}"]`); await pg.waitForTimeout(300);
  check('Tocar de novo abre o app', await pg.evaluate(p => __abertos.includes(p), segundo));
  await pg.tap('#hAbrir'); await pg.waitForTimeout(200);
  check('Botão Abrir abre o app escolhido', await pg.evaluate(() => __abertos.length === 2));
  await pg.evaluate(() => menuApp('com.roblox.client')); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-menu.png' });
  await pg.tap('.op[data-o="fixar"]'); await pg.waitForTimeout(300);
  check('Fixar coloca o app na frente da fileira', await pg.evaluate(() => document.querySelectorAll('#fila .bloco')[1].dataset.p === 'com.roblox.client'));
  await pg.tap('.aba[data-v="apps"]'); await pg.waitForTimeout(500);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-biblioteca.png' });
  check('Biblioteca mostra todos os apps', await pg.evaluate(n => document.querySelectorAll('#grade .item').length === n, APPS.length));
  await pg.evaluate(() => voltar()); await pg.waitForTimeout(300);
  check('Voltar do celular volta pro Início', await pg.evaluate(() => document.getElementById('v-inicio').classList.contains('on')));
  await pg.tap('#btnBusca'); await pg.fill('#bTxt', 'spot'); await pg.waitForTimeout(200);
  check('Busca acha o Spotify', await pg.evaluate(() => [...document.querySelectorAll('#bRes .item')].map(x => x.dataset.p).join() === 'com.spotify.music'));
  await pg.evaluate(() => voltar());
  await pg.tap('#btnAjustes'); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-ajustes.png' });
  check('Ajustes abre', await pg.evaluate(() => !document.getElementById('folha').hidden));
  check('Sem erros na tela', errs.length === 0);
  if (errs.length) console.log('   erros: ' + errs.join(' | '));
  await b.close();
  if (falhas) { console.log('\n' + falhas + ' teste(s) do celular falharam'); process.exit(1); }
  console.log('\nCelular: tudo certo');
})().catch(e => { console.error(e); process.exit(1); });
