'use strict';
/*
 * StarkOS launcher novo (Fase 1) — módulo YouTube TV "cara StarkOS".
 *
 * O que faz (processo principal do Electron):
 *  - janela/webContents própria p/ https://www.youtube.com/tv com UA de
 *    TV (a MESMA TV_UA já provada no launcher atual 1.42.7, main.js:3942);
 *  - injeta src/youtube-tema.css via webContents.insertCSS (seletores por
 *    TAG real ytlr-* + :focus — causa provada no DOM real do Leanback em
 *    2026-12-19; o CSS antigo procurava [class*="ytlr"] e casava 0);
 *  - kill switch: definirTema(false) remove o CSS injetado na hora
 *    (removeInsertedCSS) e não reinjeta nas próximas navegações;
 *    STARKOS_YOUTUBE_CARA_STARKOS=0 já nasce desligado;
 *  - diagnóstico HONESTO dentro do Electron: conta seletores reais na
 *    própria página via webContents.executeJavaScript (sem fetch da
 *    página p/ localhost — era o mixed content que fazia o diagnóstico
 *    antigo nunca reportar). Só diz "aplicado" com contagem real > 0
 *    E prova visual no estilo computado (gradiente no fundo ou no foco
 *    + marca STARKOS). Sem alvo ou sem prova: diz que NÃO aplicou.
 *  - controle: canal 'webapp:key' igual ao launcher atual (o preload
 *    youtube-preload.js traduz controle→setas/Enter/Voltar; B segurado
 *    manda 'youtube:sair' e fecha a janela, voltando p/ a home);
 *  - gancho de busca p/ Fase 2/3: o preload avisa 'youtube:campo-busca'
 *    quando um campo de texto ganha/perde foco (sem mandar o texto
 *    digitado); aqui só repassa p/ o callback aoCampoBusca, onde a
 *    fase 2/3 liga o teclado StarkOS. Nesta fase nada abre sozinho.
 *
 * Integração na Fase 1 (mao-main): ver RELATORIO.md desta pasta.
 * Não acessa conta de ninguém, não publica nada: quem abre/login é o João.
 */
const fs = require('fs');
const path = require('path');

// Mesma UA de TV do launcher atual (provada abrindo o Leanback).
const TV_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Cobalt/25.lts.30.1034943-gold (unlike Gecko) v8/8.8.278.17-jit gles Starboard/15, Google_ATV_ARM_2023/RQ1A (Google, Chromecast, Wireless) uk.co.starkos';
const URL_YOUTUBE_TV = 'https://www.youtube.com/tv';

// Seletores REAIS do Leanback (probe-pc2.json, PC do João, 2026-12-19).
const SELETORES_DIAG = [
  'ytlr-app',
  'ytlr-guide-entry-renderer',
  'ytlr-button',
  'ytlr-menu-item',
  'ytlr-thumbnail-details',
  ':focus',
];

// Expressão avaliada DENTRO da página (executeJavaScript). Só devolve
// contagens, tags e estilos computados — nunca texto da página, título
// de vídeo, conta ou query da URL (privacidade + diagnóstico enxuto).
const EXPRESSAO_DIAGNOSTICO = `(() => {
  const contar = s => { try { return document.querySelectorAll(s).length; } catch (e) { return -1; } };
  const contagens = {};
  for (const s of ${JSON.stringify(SELETORES_DIAG)}) contagens[s] = contar(s);
  const estilo = el => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { tag: el.tagName ? el.tagName.toLowerCase() : '?',
             backgroundImage: cs.backgroundImage, color: cs.color,
             borderRadius: cs.borderRadius };
  };
  const marca = null; // sem marca StarkOS dentro do YouTube (pedido do João)
  return {
    host: location.host, caminho: location.pathname,
    contagens,
    foco: estilo(document.querySelector(':focus')),
    fundoApp: estilo(document.querySelector('ytlr-app')),
    fundoCorpo: estilo(document.body),
    fundoContainer: estilo(document.querySelector('ytlr-app-background-container')),
    marca,
  };
})()`;


/*
 * Ícone da aba Jogos em contorno (pedido do João 2026-12-19 18:56).
 * O ícone real do Leanback é glifo de fonte dentro de yt-icon
 * (sonda probe-pc/pc2: yt-icon.ieYpu x13, nenhum <svg>, body com
 * yt-icon-font-loaded) e CSS não seleciona por texto — então esta
 * expressão marca SÓ a entrada cujo rótulo real é Jogos/Gaming
 * (aria-label ou texto da entrada) com .starkos-jogos, e o CSS do
 * tema (seção 9) troca só esse desenho. Sem observer:
 * roda na injeção do tema e na navegação SPA, com tentativas
 * limitadas enquanto a guia ainda está renderizando; achou, para.
 * Rótulo diferente = nada marcado (ícone original, aba certa).
 * Não lê nem devolve texto da página: só 1 (marcou) ou 0.
 */
const EXPRESSAO_MARCAR_ICONE_JOGOS = `(() => {
  const rotulos = ['jogos', 'gaming', 'games', 'juegos', 'jeux', 'spiele'];
  const limpar = t => (t || '').toLowerCase().replace(/[^a-z\\u00e0-\\u00ff ]/g, ' ')
    .replace(/\\s+/g, ' ').trim();
  const ehJogos = t => { const l = limpar(t);
    return rotulos.includes(l) || rotulos.includes(l.split(' ')[0]) && l.split(' ').length <= 2; };
  for (const entrada of document.querySelectorAll('ytlr-guide-entry-renderer')) {
    const btn = entrada.querySelector('ytlr-button');
    const rotuloEl = entrada.querySelector('yt-formatted-string');
    if (ehJogos(entrada.getAttribute('aria-label'))
        || ehJogos(btn && btn.getAttribute('aria-label'))
        || ehJogos(rotuloEl && rotuloEl.textContent)
        || ehJogos(entrada.textContent)) {
      entrada.classList.add('starkos-jogos');
      return 1;
    }
  }
  return 0;
})()`;

const EXPRESSAO_DESMARCAR_ICONE_JOGOS = `(() => {
  document.querySelectorAll('ytlr-guide-entry-renderer.starkos-jogos')
    .forEach(e => e.classList.remove('starkos-jogos'));
  return 1;
})()`;

const temGradienteRosa = e =>
  !!(e && typeof e.backgroundImage === 'string'
     && e.backgroundImage.includes('linear-gradient')
     && e.backgroundImage.includes('255, 46, 136'));

/*
 * Decide, sem fingir, se o tema está aplicado a partir do que a página
 * respondeu. "aplicado" exige TODAS:
 *  - tema ligado e CSS injetado (chave do insertCSS viva);
 *  - pelo menos 1 alvo real do Leanback na página (ytlr-app/guia/botão);
 *  - prova visual: gradiente rosa computado no fundo (app/corpo) ou no
 *    foco ou no véu do contêiner de fundo (sem marca no YouTube).
 * Qualquer falta vira estado nomeado + motivo em português simples.
 */
function avaliarDiagnostico(bruto, { temaLigado = true, cssInjetado = false } = {}) {
  const base = {
    aplicado: false, temaLigado: !!temaLigado, cssInjetado: !!cssInjetado,
    contagens: (bruto && bruto.contagens) || null,
    host: (bruto && bruto.host) || null,
    caminho: (bruto && bruto.caminho) || null,
    foco: (bruto && bruto.foco) || null,
    marca: (bruto && bruto.marca) || null,
  };
  if (!temaLigado) return { ...base, estado: 'desligado', motivo: 'tema desligado no kill switch' };
  if (!bruto || !bruto.contagens) {
    return { ...base, estado: 'sem-resposta', motivo: 'a página do YouTube não respondeu ao diagnóstico' };
  }
  const alvos = (bruto.contagens['ytlr-app'] || 0)
    + (bruto.contagens['ytlr-guide-entry-renderer'] || 0)
    + (bruto.contagens['ytlr-button'] || 0);
  if (alvos <= 0) {
    return { ...base, estado: 'sem-alvos',
      motivo: 'nenhum elemento ytlr-* na página (ainda carregando, login, ou o YouTube mudou as tags)' };
  }
  if (!cssInjetado) {
    return { ...base, estado: 'nao-injetado', motivo: 'CSS do tema não está injetado nesta página' };
  }
  const provaFundo = temGradienteRosa(bruto.fundoApp) || temGradienteRosa(bruto.fundoCorpo)
    || temGradienteRosa(bruto.fundoContainer);
  const provaFoco = temGradienteRosa(bruto.foco);
  const provaMarca = true; // sem marca no YouTube: prova é o gradiente computado
  if (!provaFundo && !provaFoco) {
    return { ...base, estado: 'sem-prova-visual',
      motivo: 'alvos existem mas o gradiente rosa não aparece no estilo computado' };
  }
  return { ...base, aplicado: true, estado: 'aplicado',
    motivo: `tema aplicado: ${alvos} alvos ytlr-* contados na página, gradiente rosa confirmado`,
    alvos, provaFundo, provaFoco };
}

function lerCssTema() {
  return fs.readFileSync(path.join(__dirname, 'youtube-tema.css'), 'utf8');
}

const TECLAS_PERMITIDAS = new Set([
  'Up', 'Down', 'Left', 'Right', 'Enter', 'Escape',
  'MediaPlayPause', 'MediaPreviousTrack', 'MediaNextTrack',
]);

// Só YouTube/Google dentro da janela (login mora em accounts.google.com);
// link externo não abre navegador solto nem sai do StarkOS.
function urlPermitida(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'about:') return false;
    return /(^|\.)youtube\.com$/.test(url.hostname)
      || /(^|\.)google\.com$/.test(url.hostname)
      || /(^|\.)gstatic\.com$/.test(url.hostname)
      || url.protocol === 'about:';
  } catch (e) { return false; }
}

/*
 * Cria o controlador do YouTube. Dependências injetadas p/ testar sem
 * Electron de verdade (testes/teste-main.mjs usa fakes).
 * opcoes: { BrowserWindow, ipcMain?, partition?, temaLigado?,
 *           telaCheia=true, aoFechar?, aoCampoBusca?, log? }
 */
function criarYouTube(opcoes = {}) {
  const {
    BrowserWindow, partition, aoFechar, aoCampoBusca,
    log = () => {},
  } = opcoes;
  if (!BrowserWindow) throw new Error('criarYouTube: BrowserWindow é obrigatório');
  let temaLigado = opcoes.temaLigado !== undefined
    ? !!opcoes.temaLigado
    : process.env.STARKOS_YOUTUBE_CARA_STARKOS !== '0';
  const telaCheia = opcoes.telaCheia !== undefined ? !!opcoes.telaCheia : true;
  const cssTema = opcoes.cssTema || lerCssTema();

  let janela = null;
  let chaveCss = null; // chave devolvida pelo insertCSS (kill switch usa)
  let timerIconeJogos = null; // tentativas limitadas de marcar Jogos

  function cancelarMarcacaoIconeJogos() {
    if (timerIconeJogos) { clearTimeout(timerIconeJogos); timerIconeJogos = null; }
  }

  // Marca a aba Jogos p/ o CSS trocar o ícone (seção 9 do tema).
  // A guia pode renderizar depois do dom-ready: tenta de novo a cada
  // 700 ms, no máximo 12 vezes (~8 s), e para ao achar. Sem observer,
  // sem polling contínuo; cada tentativa lê só as entradas da guia.
  function agendarMarcacaoIconeJogos() {
    cancelarMarcacaoIconeJogos();
    if (!temaLigado) return;
    let tentativas = 0;
    const tentar = async () => {
      timerIconeJogos = null;
      if (!janela || janela.isDestroyed() || !temaLigado) return;
      try {
        const achou = await janela.webContents
          .executeJavaScript(EXPRESSAO_MARCAR_ICONE_JOGOS, true);
        if (achou) return;
      } catch (e) { /* página ainda carregando: tenta de novo */ }
      if (++tentativas < 12) timerIconeJogos = setTimeout(tentar, 700);
    };
    tentar();
  }

  async function injetarTema(forcar = false) {
    if (!janela || janela.isDestroyed() || !temaLigado) return false;
    if (chaveCss && !forcar) { agendarMarcacaoIconeJogos(); return true; }
    const wc = janela.webContents;
    if (!urlPermitida(wc.getURL())) return false;
    try {
      if (chaveCss) { try { await wc.removeInsertedCSS(chaveCss); } catch (e) {} chaveCss = null; }
      chaveCss = await wc.insertCSS(cssTema);
      log('youtube: tema StarkOS injetado');
      agendarMarcacaoIconeJogos();
      return true;
    } catch (e) {
      chaveCss = null;
      log('youtube: falha ao injetar tema: ' + (e && e.message ? e.message : e));
      return false;
    }
  }

  async function removerTema() {
    if (!janela || janela.isDestroyed() || !chaveCss) { chaveCss = null; return; }
    try { await janela.webContents.removeInsertedCSS(chaveCss); } catch (e) {}
    chaveCss = null;
  }

  function abrir(url) {
    const destino = url && urlPermitida(url) ? url : URL_YOUTUBE_TV;
    if (janela && !janela.isDestroyed()) {
      janela.show(); janela.focus();
      // Mesma URL: NÃO recarrega (vídeo não reinicia/pisca).
      if (url && janela.webContents.getURL() !== destino) {
        janela.loadURL(destino);
      }
      return janela;
    }
    janela = new BrowserWindow({
      fullscreen: telaCheia,
      frame: !telaCheia, // Fase 1 ao lado do launcher atual: janela comum p/ testar
      width: 1600, height: 900,
      backgroundColor: '#160a1c', // ameixa escura: abertura sem fundo preto (foto aprovada)
      title: 'YouTube', // sem nome/marca dentro do YouTube (pedido dele)
      webPreferences: {
        preload: path.join(__dirname, 'youtube-preload.js'),
        partition, // mesma partição do perfil (login fica no perfil do João)
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    janela.setMenu(null);
    const wc = janela.webContents;
    wc.setUserAgent(TV_UA);
    wc.setWindowOpenHandler(({ url: u }) => {
      if (urlPermitida(u)) janela.loadURL(u);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, u) => { if (!urlPermitida(u)) e.preventDefault(); });
    // Navegação cheia (reload/login) derruba o CSS injetado: reinjeta.
    // SPA do Leanback (did-navigate-in-page) mantém o CSS; só garante.
    wc.on('dom-ready', () => { chaveCss = null; injetarTema(); });
    wc.on('did-navigate-in-page', () => {
      if (!temaLigado) return;
      if (!chaveCss) injetarTema(); else agendarMarcacaoIconeJogos();
    });
    janela.on('closed', () => {
      cancelarMarcacaoIconeJogos();
      janela = null; chaveCss = null;
      if (aoFechar) aoFechar();
    });
    janela.loadURL(destino);
    return janela;
  }

  function fechar() {
    if (janela && !janela.isDestroyed()) janela.close();
  }

  // Kill switch de verdade: desligar remove o CSS da página aberta e
  // impede reinjeção; religar injeta de novo sem recarregar o vídeo.
  async function definirTema(ligado) {
    temaLigado = !!ligado;
    if (temaLigado) await injetarTema();
    else {
      cancelarMarcacaoIconeJogos();
      await removerTema();
      if (janela && !janela.isDestroyed()) {
        try {
          await janela.webContents
            .executeJavaScript(EXPRESSAO_DESMARCAR_ICONE_JOGOS, true);
        } catch (e) { /* sem CSS a marca é inofensiva */ }
      }
    }
    return diagnostico();
  }

  async function diagnostico() {
    if (!janela || janela.isDestroyed()) {
      return { ...avaliarDiagnostico(null, { temaLigado, cssInjetado: false }),
               estado: 'fechado', motivo: 'janela do YouTube fechada' };
    }
    let bruto = null;
    try {
      bruto = await janela.webContents.executeJavaScript(EXPRESSAO_DIAGNOSTICO, true);
    } catch (e) {
      log('youtube: diagnóstico sem resposta: ' + (e && e.message ? e.message : e));
    }
    return avaliarDiagnostico(bruto, { temaLigado, cssInjetado: !!chaveCss });
  }

  function tecla(k) {
    if (!janela || janela.isDestroyed() || !TECLAS_PERMITIDAS.has(k)) return false;
    janela.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    janela.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
    return true;
  }

  function estado() {
    return {
      aberto: !!(janela && !janela.isDestroyed()),
      temaLigado, cssInjetado: !!chaveCss,
      url: janela && !janela.isDestroyed() ? janela.webContents.getURL() : null,
    };
  }

  return {
    abrir, fechar, definirTema, diagnostico, tecla, estado,
    get janela() { return janela; },
    // Gancho Fase 2/3 (teclado StarkOS na busca): só repassa o aviso.
    _campoBusca(info) { if (aoCampoBusca) aoCampoBusca(info || {}); },
  };
}

/*
 * Liga os canais IPC. Nomes compatíveis com o launcher atual onde já
 * existiam ('webapp:key'); os youtube:* são novos desta fase.
 * Chamar uma vez no main; se já registrados, não duplica.
 */
function registrarIpcYouTube(ipcMain, yt) {
  const tentar = (fn) => { try { fn(); } catch (e) { /* já registrado */ } };
  tentar(() => ipcMain.on('webapp:key', (e, k) => yt.tecla(k)));
  tentar(() => ipcMain.on('youtube:sair', () => yt.fechar()));
  tentar(() => ipcMain.on('youtube:campo-busca', (e, info) => yt._campoBusca(info)));
  tentar(() => ipcMain.handle('youtube:abrir', (e, url) => { yt.abrir(url); return yt.estado(); }));
  tentar(() => ipcMain.handle('youtube:fechar', () => { yt.fechar(); return yt.estado(); }));
  tentar(() => ipcMain.handle('youtube:tema', async (e, ligado) =>
    ligado === undefined ? yt.estado() : yt.definirTema(ligado)));
  tentar(() => ipcMain.handle('youtube:diagnostico', () => yt.diagnostico()));
}

module.exports = {
  criarYouTube, registrarIpcYouTube, avaliarDiagnostico, urlPermitida,
  TV_UA, URL_YOUTUBE_TV, SELETORES_DIAG, EXPRESSAO_DIAGNOSTICO, TECLAS_PERMITIDAS,
  EXPRESSAO_MARCAR_ICONE_JOGOS, EXPRESSAO_DESMARCAR_ICONE_JOGOS,
};
