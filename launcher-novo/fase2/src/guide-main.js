'use strict';
/*
 * Janela da Guide sobre jogo/app (Fase 2, mão-guide) — comportamento
 * provado do launcher atual (showOverlay/hideOverlay do 1.42.7):
 *  - janela transparente tela cheia, alwaysOnTop 'screen-saver',
 *    skipTaskbar, criada 1x e reutilizada (abrir é rápido);
 *  - reancora na tela principal a cada abertura (TV/DPI);
 *  - fechar: some com fade curto (180ms) e devolve o controle;
 *  - vigia anti-preso: aberta sem foco por >2s fecha sozinha e
 *    devolve o controle (nunca menu invisível comendo a cruzinha);
 *  - isolamento do controle (HidHide) e foco do jogo são do
 *    ajudante: ganchos aoAbrir/aoFechar, sem fingir que ligou.
 * Limite honesto: sem piscar só em jogo borderless; fullscreen
 * exclusivo troca de modo. UAC (tela segura) ninguém cobre.
 *
 * A mesma shell (renderer/index.html) roda na janela com
 * #menu-rapido: ela já sabe nascer na Guide (seed pelo hash) e
 * B fecha o menu, depois a Guide (guide14B + fecharMenuVoltar).
 */
const { MaquinaGesto } = require('./guide');

function criarGuide(op = {}) {
  const {
    BrowserWindow, screen, arquivoShell, preload,
    aoAbrir = () => {}, aoFechar = () => {}, aoHome = () => {},
    aoDuplo = () => {}, pipAberto = () => false,
    log = () => {}, setTimeout: setT = setTimeout,
    clearTimeout: clearT = clearTimeout,
    setInterval: setI = setInterval, clearInterval: clearI = clearInterval,
    agora = () => Date.now(),
  } = op;
  let win = null;
  let aberta = false;
  let veioDeJogo = false;
  let tokenFechar = 0;
  let vigia = null;
  let destruindo = false;

  function limites() {
    const b = screen.getPrimaryDisplay().bounds;
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }
  function criarJanela() {
    const b = limites();
    win = new BrowserWindow({
      ...b, show: false, frame: false, transparent: true,
      resizable: false, movable: false, skipTaskbar: true,
      alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
      webPreferences: {
        preload, contextIsolation: true, nodeIntegration: false,
        sandbox: true, backgroundThrottling: false,
      },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setMenu(null);
    // Seed no hash: a shell nasce já na Guide, foco no dock.
    win.loadFile(arquivoShell, { hash: 'menu-rapido' });
    // Reutiliza a janela (shell pesada): window.close() da shell
    // vira esconder; reabrir avisa por evento e ela nasce na Guide.
    win.on('close', e => { if (!destruindo) { e.preventDefault(); fechar('janela'); } });
    win.on('closed', () => { win = null; aberta = false; pararVigia(); });
    return win;
  }
  function pararVigia() { if (vigia) { clearI(vigia); vigia = null; } }
  function vigiarFoco() {
    pararVigia();
    let semFocoDesde = 0;
    vigia = setI(() => {
      if (!win || win.isDestroyed() || !aberta) { pararVigia(); return; }
      if (win.isFocused()) { semFocoDesde = 0; return; }
      if (!semFocoDesde) { semFocoDesde = agora(); return; }
      if (agora() - semFocoDesde > 2000) {
        log('guide presa sem foco >2s: fechando e devolvendo o controle');
        fechar('sem-foco');
      }
    }, 500);
    if (vigia && vigia.unref) vigia.unref();
  }

  function abrir(origem = 'jogo') {
    if (!win || win.isDestroyed()) criarJanela();
    try { win.setBounds(limites()); } catch (e) { /* segue */ }
    tokenFechar++;
    try { win.setOpacity(1); } catch (e) { /* sem opacidade: ok */ }
    veioDeJogo = origem !== 'home';
    aberta = true;
    // Ajudante: isolamento ligado + foco na Guide (overlay|on).
    try { aoAbrir({ veioDeJogo }); } catch (e) { log('aoAbrir guide: ' + e); }
    win.show(); win.focus();
    try { win.webContents.send('stark-novo:evento', { tipo: 'guide', acao: 'abrir' }); }
    catch (e) { /* shell também abre pelo hash/menuGuide */ }
    vigiarFoco();
    log('guide aberta (veio de ' + (veioDeJogo ? 'jogo/app' : 'home') + ')');
    return { ok: true, aberta: true, veioDeJogo };
  }

  function fechar(motivo = 'curto') {
    if (!aberta && (!win || !win.isVisible())) return { ok: true, aberta: false };
    aberta = false;
    pararVigia();
    // Devolve o controle ANTES de sumir (overlay|off + resume).
    try { aoFechar({ veioDeJogo, motivo }); } catch (e) { log('aoFechar guide: ' + e); }
    if (win && !win.isDestroyed()) {
      const tk = ++tokenFechar;
      try { win.setOpacity(0); } catch (e) { /* segue */ }
      setT(() => {
        if (win && !win.isDestroyed() && tk === tokenFechar && !aberta) {
          win.hide();
          try { win.setOpacity(1); } catch (e) { /* segue */ }
        }
      }, 180);
    }
    log('guide fechada (' + motivo + ')');
    return { ok: true, aberta: false };
  }

  function alternar(origem) {
    return aberta ? fechar('curto') : abrir(origem);
  }

  /* Gesto do botão do meio (ajudante/Gamepad/tecla chamam desceu/
   * subiu): curto abre/fecha, segurar ~1s home, duplo com PiP. */
  const gesto = new MaquinaGesto({
    pipAberto, agora, setTimeout: setT, clearTimeout: clearT,
    aoGesto: tipo => {
      if (tipo === 'curto') alternar('jogo');
      else if (tipo === 'home') { fechar('home'); aoHome(); }
      else if (tipo === 'duplo') aoDuplo();
    },
  });

  return {
    abrir, fechar, alternar,
    botaoDesceu: () => gesto.desceu(),
    botaoSubiu: () => gesto.subiu(),
    estado: () => ({ aberta, veioDeJogo, temJanela: !!win && !win.isDestroyed() }),
    janela: () => win,
    destruir() { gesto.destruir(); pararVigia(); destruindo = true;
      if (win && !win.isDestroyed()) win.close(); },
  };
}

module.exports = { criarGuide };
