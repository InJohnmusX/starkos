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
    window.__abertos = []; window.__acoes = []; window.__apps0 = JSON.stringify(apps);
    window.Stark = { apps: () => JSON.stringify(apps), abrir: p => (__abertos.push(p), true), desinstalar: p => __acoes.push('desinst:' + p), info: p => __acoes.push('info:' + p),
      ajustes: q => __acoes.push('ajustes:' + q), loja: q => __acoes.push('loja:' + q), link: u => __acoes.push('link:' + u), status: () => JSON.stringify({ bat: 76, carga: true, net: 'wifi' }), versao: () => '1.0.0', ehPadrao: () => window.__padrao || false, barraLigada: () => false, desligarBarra: () => 0, temPoderes: () => !!window.__poder, shizukuEstado: () => window.__shz || 'sem', shizukuPedir: () => setTimeout(() => poderesMudou(), 50), liberarPoderes: () => { window.__poder = true; setTimeout(() => poderesMudou(true), 50); }, animacoes: () => 1, mudaAnimacoes: v => __acoes.push('anim:' + v), ligarBarra: () => __acoes.push('barra'), virarPadrao: () => __acoes.push('padrao'), papelInfo: () => '', escolherPapel: () => __acoes.push('papel'), tirarPapel: () => 0,
      temUso: () => window.__uso !== false, som: t => __acoes.push('som:' + t), pedirUso: () => 0, usados: () => JSON.stringify([{ p: 'com.spotify.music', t: Date.now() - 120000 }, { p: 'com.whatsapp', t: Date.now() - 3600000 }]),
      procurarPCs: () => setTimeout(() => pcsAchados([{ ip: '192.168.0.10', nome: 'PC-JOAO', porta: 47800 }]), 50), conectarPC: (ip, po, l) => { __acoes.push('conectar:' + l); setTimeout(() => pcDiz(l.startsWith('PEDIR') ? 'PIN' : l === 'PIN|1234' ? 'OK|tk1|PC-JOAO' : 'NAO'), 50); },
      pcEnviar: l => __acoes.push('pc:' + l), fotosLigadas: () => !!window.__fotos, ligarFotos: on => { window.__fotos = on; }, fotoDe: () => '', fecharApp: p => __acoes.push('fechou:' + p), pcSair: () => 0, vibrar: () => 0 };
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
  const segundo = await pg.evaluate(() => document.querySelectorAll('#fila .bloco')[3].dataset.p);
  await pg.tap(`#fila .bloco[data-p="${segundo}"]`); await pg.waitForTimeout(400);
  check('Tocar uma vez escolhe o app (aparece em destaque)', await pg.evaluate(p => document.querySelector('#fila .bloco.sel').dataset.p === p && __abertos.length === 0, segundo));
  await pg.tap(`#fila .bloco[data-p="${segundo}"]`); await pg.waitForTimeout(150);
  check('Animação de abrir aparece', await pg.evaluate(() => !document.getElementById('abre').hidden));
  await pg.waitForTimeout(400);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-abrindo.png' });
  await pg.evaluate(() => aoVoltar()); await pg.waitForTimeout(600);
  check('Ao voltar pro StarkOS a animação some', await pg.evaluate(() => document.getElementById('abre').hidden));
  check('Tocar de novo abre o app', await pg.evaluate(p => __abertos.includes(p), segundo));
  await pg.tap('#hAbrir'); await pg.waitForTimeout(700); await pg.evaluate(() => aoVoltar()); await pg.waitForTimeout(500);
  check('Botão Abrir abre o app escolhido', await pg.evaluate(() => __abertos.length === 2));
  await pg.evaluate(() => menuApp('com.roblox.client')); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-menu.png' });
  await pg.tap('.op[data-o="fixar"]'); await pg.waitForTimeout(300);
  check('Fixar coloca o app na frente da fileira', await pg.evaluate(() => document.querySelectorAll('#fila .bloco')[2].dataset.p === 'com.roblox.client'));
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
  check('Ajustes abre organizado em grupos', await pg.evaluate(() => !document.getElementById('ajustes').hidden && document.querySelectorAll('#ajLista .grupo').length >= 4));
  await pg.evaluate(() => { window.__shz = 'ok'; guiaPoderes(); }); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-poderes.png' });
  await pg.tap('.op[data-o="liberar"]'); await pg.waitForTimeout(400);
  check('Poderes extras: liberar pelo Shizuku', await pg.evaluate(() => window.__poder === true && document.body.innerText.includes('Velocidade das animações')));
  await pg.evaluate(() => voltar()); await pg.waitForTimeout(300);
  check('Voltar fecha os Ajustes', await pg.evaluate(() => document.getElementById('ajustes').hidden));
  // instalou / desinstalou / baixando
  await pg.evaluate(() => baixando({ p: 'com.novo.jogo', n: 'Jogo Novo', pct: 42, estado: 'baixando' })); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-baixando.png' });
  check('Download da Play Store aparece com a porcentagem', await pg.evaluate(() => document.querySelector('.dl small').textContent.includes('42%')));
  await pg.evaluate(() => { window.Stark.apps = () => JSON.stringify(JSON.parse(window.__apps0).concat([{ p: 'com.novo.jogo', n: 'Jogo Novo', c: 0, s: false, t: 2 }])); appsMudaram('entrou', 'com.novo.jogo'); }); await pg.waitForTimeout(500);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-instalou.png' });
  check('Instalou: animação e o app vai pra tela inicial', await pg.evaluate(() => document.getElementById('anim').className.includes('entrou') && document.querySelectorAll('#fila .bloco')[3].dataset.p === 'com.novo.jogo'));
  await pg.waitForTimeout(2600);
  await pg.evaluate(() => { window.Stark.apps = () => window.__apps0; appsMudaram('saiu', 'com.novo.jogo'); }); await pg.waitForTimeout(900);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-desinstalou.png' });
  check('Desinstalou: animação e o app sai da tela inicial', await pg.evaluate(() => document.getElementById('anim').className.includes('saiu') && !document.querySelector('#fila .bloco[data-p="com.novo.jogo"]')));
  await pg.waitForTimeout(2600);
  // barra do StarkOS
  await pg.evaluate(() => { window.__padrao = true; window.__uso = false; aoVoltar(); }); await pg.waitForTimeout(200);
  check('Recentes de verdade: aviso pra ativar aparece', await pg.evaluate(() => !document.getElementById('usoAviso').hidden));
  await pg.evaluate(() => { window.__uso = true; aoVoltar(); }); await pg.waitForTimeout(200);
  check('Recentes de verdade: app usado fora do StarkOS vai pra frente', await pg.evaluate(() => recentes[0] === 'com.spotify.music'));
  check('Sons: tocam pelo Android', await pg.evaluate(() => __acoes.some(a => a.startsWith('som:'))));
  await pg.evaluate(() => { document.documentElement.style.setProperty('--baixo', '48px'); aviso('teste'); }); await pg.waitForTimeout(200);
  check('Mensagens ficam acima dos botões do celular', await pg.evaluate(() => innerHeight - document.getElementById('aviso').getBoundingClientRect().bottom >= 48));
  check('Barra do StarkOS: aviso pra ativar aparece', await pg.evaluate(() => !document.getElementById('barraAviso').hidden));
  await pg.tap('#btnBarra'); await pg.waitForTimeout(300);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-barra.png' });
  await pg.tap('.op[data-o="ligar"]'); await pg.waitForTimeout(200);
  check('Barra do StarkOS: Ativar abre a tela do Android', await pg.evaluate(() => __acoes.includes('barra')));
  // trocar de app
  await pg.tap('#btnTrocar'); await pg.waitForTimeout(400);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-trocar.png' });
  check('Trocar de app mostra os apps usados', await pg.evaluate(() => document.querySelectorAll('#cartas .carta').length === 2));
  await pg.evaluate(() => { fechaTrocar(); abreTrocar('app'); }); await pg.waitForTimeout(60);
  check('Saindo do app pela barra: a tela encolhe até a carta', await pg.evaluate(() => !!document.getElementById('voa')));
  await pg.waitForTimeout(900);
  check('...e a animação termina', await pg.evaluate(() => !document.getElementById('voa') && !document.getElementById('trocar').hidden));
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-trocar2.png' });
  const p0 = await pg.evaluate(() => document.querySelector('#cartas .carta').dataset.p);
  await pg.evaluate(() => fechaCarta(document.querySelector('#cartas .carta'))); await pg.waitForTimeout(700);
  check('Arrastar pra cima fecha o app (some da tela e o Android fecha)', await pg.evaluate(p => __acoes.includes('fechou:' + p) && document.querySelectorAll('#cartas .carta').length === 1, p0));
  await pg.evaluate(() => { abreTrocar(); abreTrocar(); }); await pg.waitForTimeout(300);
  check('App fechado não volta a aparecer até ser usado de novo', await pg.evaluate(() => document.querySelectorAll('#cartas .carta').length === 1));
  await pg.evaluate(() => entraCarta(document.querySelector('#cartas .carta'))); await pg.waitForTimeout(150);
  check('Tocar na carta: animação de entrar no app', await pg.evaluate(() => !!document.getElementById('voa')));
  await pg.waitForTimeout(500);
  check('Tocar na carta abre o app', await pg.evaluate(() => __abertos.includes('com.whatsapp') || __abertos.includes('com.spotify.music')));
  await pg.evaluate(() => { localStorage.removeItem('fechados'); fechados = {}; abreTrocar(); }); await pg.waitForTimeout(300);
  await pg.tap('#fecharTudo'); await pg.waitForTimeout(1300);
  check('Fechar tudo fecha todos os apps', await pg.evaluate(() => __acoes.filter(a => a.startsWith('fechou:')).length >= 3));
  await pg.evaluate(() => { localStorage.removeItem('fechados'); fechados = {}; }); await pg.waitForTimeout(300);
  await pg.evaluate(() => abreTrocar()); await pg.waitForTimeout(200);
  await pg.evaluate(() => abreTrocar()); await pg.waitForTimeout(200);
  check('Botão de trocar de app da barra: aperta de novo e fecha', await pg.evaluate(() => document.getElementById('trocar').hidden));
  await pg.evaluate(() => abreTrocar()); await pg.waitForTimeout(200);
  await pg.evaluate(() => voltar()); await pg.waitForTimeout(300);
  // controle do PC
  await pg.evaluate(() => abrir('__pc__')); await pg.waitForTimeout(400);
  await pg.tap('.pcItem'); await pg.waitForTimeout(300);
  check('Controle do PC: acha o PC e pede o código', await pg.evaluate(() => !document.getElementById('pcPin').hidden));
  await pg.fill('#pcPinTxt', '1234'); await pg.tap('#pcPinOk'); await pg.waitForTimeout(300);
  check('Controle do PC: código certo conecta', await pg.evaluate(() => !document.getElementById('pcControle').hidden));
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '-pc.png' });
  await pg.tap('.bt.a'); await pg.tap('.dp.cima'); await pg.waitForTimeout(200);
  check('Controle do PC: botões mandam pro PC', await pg.evaluate(() => __acoes.includes('pc:k|a') && __acoes.includes('pc:k|up')));
  await pg.evaluate(() => voltar()); await pg.waitForTimeout(300);
  check('Sem erros na tela', errs.length === 0);
  if (errs.length) console.log('   erros: ' + errs.join(' | '));
  await b.close();
  if (falhas) { console.log('\n' + falhas + ' teste(s) do celular falharam'); process.exit(1); }
  console.log('\nCelular: tudo certo');
})().catch(e => { console.error(e); process.exit(1); });
