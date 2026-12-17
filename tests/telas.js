// Abre as telas do StarkOS num navegador de teste e usa como se fosse o controle.
// Qualquer erro na tela ou comportamento errado = atualização não publicada.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const url = f => 'file:///' + path.join(SRC, f).replace(/\\/g, '/');
function prep(file, stub, out) {
  let h = fs.readFileSync(path.join(SRC, file), 'utf8');
  h = h.replace('<head>', '<head><script src="' + url('../tests/' + stub).replace('src/../', '') + '"></script>');
  h = h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  fs.writeFileSync(path.join(SRC, out), h);
}
let falhas = 0;
const check = (nome, ok) => { console.log((ok ? 'ok    ' : 'FALHOU') + '  ' + nome); if (!ok) falhas++; };
(async () => {
  prep('index.html', 'stub-tela.js', '_teste.html');
  prep('overlay.html', 'stub-menu.js', '_menu.html');
  const b = await chromium.launch();
  try {
    // tela inicial
    let pg = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    let errs = []; pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(url('_teste.html')); await pg.waitForTimeout(2500);
    check('Tela inicial abre sem erro', errs.length === 0 && await pg.evaluate(() => document.querySelectorAll('.tile').length > 0));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
    await pg.evaluate(() => document.getElementById('btnAjustes').click()); await pg.waitForTimeout(1200);
    await pg.getByText('Sistema e permissões').click(); await pg.waitForTimeout(800);
    check('Ajustes abre e tem "Windows leve"', errs.length === 0 && await pg.evaluate(() => document.body.innerText.includes('Windows leve')));
    if (errs.length) console.log('   erros: ' + errs.join(' | '));
    await pg.close();
    // menu do botão do meio
    pg = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    errs = []; pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(url('_menu.html')); await pg.waitForTimeout(400);
    await pg.evaluate(() => __h.info({ game: true, title: 'Roblox', hidden: [] }));
    check('Menu abre com o foco em "Voltar ao jogo"', await pg.evaluate(() => document.activeElement.id === 'bResume'));
    await pg.evaluate(() => __h.music({ title: 'Música', artist: 'Artista', playing: true, img: '' }));
    const pad = async k => { await pg.evaluate(k => __h.pad(k), k); await pg.waitForTimeout(150); };
    await pad('up'); await pad('a');
    check('Música: A no card mostra os botões', await pg.evaluate(() => !document.getElementById('mBtns').hidden && document.activeElement.id === 'mPlay'));
    await pad('a'); await pad('right'); await pad('a');
    check('Música: pausar e próxima mandam o comando sem fechar o menu', await pg.evaluate(() => JSON.stringify(__acts) === JSON.stringify(['m_play', 'm_next'])));
    await pad('b');
    check('Música: B esconde os botões e não fecha o menu', await pg.evaluate(() => document.getElementById('mBtns').hidden && !__acts.includes('hide')));
    await pg.evaluate(() => __h.music(null));
    check('Música: sem música o card some', await pg.evaluate(() => document.getElementById('mus').hidden));
    await pg.evaluate(() => { __acts.length = 0; });
    await pg.hover('[data-a="cursor"]'); await pad('a');
    check('Cursor: o botão Cursor manda ligar/desligar', await pg.evaluate(() => __acts.includes('cursor')));
    check('Menu sem erros', errs.length === 0);
    // 1.42.6: central inteira dentro da tela mesmo em viewport estreita (escala da TV)
    for (const w of [1280, 1024]) {
      await pg.setViewportSize({ width: w, height: Math.round(w * 9 / 16) });
      await pg.evaluate(() => __h.info({ game: true, title: 'Roblox Player', hidden: [] }));
      await pg.waitForTimeout(200);
      check('Central cabe sem cortar em ' + w + 'px', await pg.evaluate(() => {
        const ics = [...document.querySelectorAll('.ic')].filter(e => e.offsetParent !== null);
        const t = document.getElementById('title').getBoundingClientRect();
        return ics.length > 0 && ics.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })
          && t.left >= 0 && document.documentElement.scrollLeft === 0;
      }));
    }
    if (errs.length) console.log('   erros: ' + errs.join(' | '));
  } finally {
    await b.close();
    for (const f of ['_teste.html', '_menu.html']) try { fs.unlinkSync(path.join(SRC, f)); } catch (e) {}
  }
  if (falhas) { console.log('\n' + falhas + ' teste(s) de tela falharam. Atualização NÃO publicada.'); process.exit(1); }
  console.log('\nTelas: tudo certo');
})().catch(e => { console.error(e); process.exit(1); });
