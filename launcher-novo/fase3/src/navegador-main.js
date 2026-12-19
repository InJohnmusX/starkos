'use strict';
/*
 * StarkOS Launcher Novo — Fase 3, mão do Navegador (lado main).
 *
 * Janela própria estilo Xbox: a tela (renderer/navegador.html) é a
 * casca (barra que some, cursor circular, menus, abas) e cada aba é
 * um <webview> com partição própria (login/cookies do Navegador,
 * separados do YouTube e da home). Aqui no main:
 *  - bloqueador agressivo: webRequest cancela anúncio/rastreio
 *    (decisão pura em navegador-core), popup sem gesto do João some,
 *    popup de anúncio some sempre, link _blank do clique A vira aba;
 *  - permissões negadas por padrão (câmera/mic/localização/notif.);
 *  - campo de texto focado (clique A, cruzinha+A ou toque) abre o
 *    teclado StarkOS ao vivo (teclado-main da Fase 2, que mata o
 *    teclado gigante do Windows via killosk) — nunca o do Windows,
 *    e sem regredir o teclado do navegador/streaming que já funciona:
 *    é o MESMO caminho provado (deCampo, foco fica no campo);
 *  - Start em foto/vídeo baixa p/ Galeria (pasta própria) e pode
 *    virar plano de fundo (callback p/ home-config do adaptador);
 *  - favoritos/histórico/abas/config guardados em navegador.json
 *    na pasta de dados do StarkOS Novo (nada no 1.42.7).
 * Tudo injetado p/ teste sem Electron/Windows; sem janela/teclado,
 * responde honesto — nunca sucesso fingido.
 */
const fs = require('fs');
const path = require('path');
const core = require('./navegador-core');
const { lerJson, gravarJson } = require('./estado');

const TECLAS_PERMITIDAS = new Set([
  'Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Space',
  'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown',
]);
const LIMITE_FOTO = 50 * 1024 * 1024;
const LIMITE_VIDEO = 300 * 1024 * 1024;

function uaNavegador(versaoChrome) {
  const v = versaoChrome || (process.versions && process.versions.chrome) || '131.0.0.0';
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    + `(KHTML, like Gecko) Chrome/${v} Safari/537.36`;
}

function criarNavegador(deps = {}) {
  const {
    BrowserWindow, ipcMain, sessao, nativeTheme, clipboard,
    pastaDados, teclado, aoFechar, aoPapelParede, baixarGaleria,
    log = () => {},
  } = deps;
  const telaCheia = deps.telaCheia !== undefined ? !!deps.telaCheia : true;
  const fetchImpl = deps.fetchImpl || null;
  const pastaGaleria = deps.pastaGaleria
    || (pastaDados ? path.join(pastaDados, 'galeria') : null);
  const arqEstado = pastaDados ? path.join(pastaDados, 'navegador.json') : null;

  const guardado = arqEstado ? (lerJson(arqEstado, {}) || {}) : {};
  const favoritos = core.criarColecao(200);
  favoritos.carregar(guardado.favoritos);
  const historico = core.criarColecao(300);
  historico.carregar(guardado.historico);
  const config = {
    bloqueador: guardado.config?.bloqueador !== false,
    temaEscuro: guardado.config?.temaEscuro !== false,
  };
  let abasGuardadas = Array.isArray(guardado.abas)
    ? guardado.abas.filter(u => core.urlSegura(u)).slice(0, 12) : [];

  let janela = null;
  let bloqueados = 0;
  let gestoAte = 0; // clique A recente = gesto p/ popup virar aba
  const guests = new Set();
  const suspenso = new Set(); // 'teclado' | 'guide'

  function salvar() {
    if (!arqEstado) return false;
    return gravarJson(arqEstado, {
      favoritos: favoritos.lista(), historico: historico.lista(),
      config, abas: abasGuardadas,
    });
  }

  function enviarEvento(evento) {
    if (janela && !janela.isDestroyed()) {
      try { janela.webContents.send('navegador:evento', evento); } catch (e) { /* fechando */ }
    }
  }

  function aplicarTema() {
    if (nativeTheme) {
      try { nativeTheme.themeSource = config.temaEscuro ? 'dark' : 'system'; }
      catch (e) { /* tema é preferência, não trava */ }
    }
  }

  /* ----- bloqueador + permissões + downloads na sessão ----- */
  let sessaoLigada = false;
  function ligarSessao() {
    if (!sessao || sessaoLigada) return;
    sessaoLigada = true;
    try { sessao.setUserAgent(uaNavegador(deps.versaoChrome)); } catch (e) { /* segue */ }
    if (sessao.webRequest && sessao.webRequest.onBeforeRequest) {
      sessao.webRequest.onBeforeRequest(
        { urls: ['http://*/*', 'https://*/*'] },
        (detalhes, callback) => {
          if (!config.bloqueador) return callback({});
          const decisao = core.decidirBloqueio(
            detalhes.url, detalhes.referrer || '', detalhes.resourceType);
          if (decisao.bloquear) {
            bloqueados++;
            if (bloqueados % 50 === 1) {
              enviarEvento({ tipo: 'bloqueados', total: bloqueados });
            }
            return callback({ cancel: true });
          }
          return callback({});
        });
    }
    if (sessao.setPermissionRequestHandler) {
      // Console: nada de câmera/mic/localização/notificação sem o
      // João pedir numa tela própria (fase seguinte, se ele quiser).
      sessao.setPermissionRequestHandler((_wc, _permissao, callback) => callback(false));
    }
    if (sessao.setPermissionCheckHandler) {
      sessao.setPermissionCheckHandler(() => false);
    }
    if (sessao.on) {
      sessao.on('will-download', (_e, item) => {
        try {
          const nome = core.nomeArquivoMidia(item.getURL(),
            core.tipoMidia(item.getURL(), item.getMimeType && item.getMimeType()) || 'foto');
          const destino = caminhoLivre(pastaGaleria, nome);
          if (destino && item.setSavePath) item.setSavePath(destino);
          if (item.once) item.once('done', (_ev, estadoDl) => {
            enviarEvento({ tipo: 'download', estado: estadoDl, nome,
              caminho: destino || '' });
          });
        } catch (e) { log('navegador: download falhou: ' + e.message); }
      });
    }
  }

  function caminhoLivre(pasta, nome) {
    if (!pasta) return null;
    fs.mkdirSync(pasta, { recursive: true });
    const ext = path.extname(nome);
    const base = nome.slice(0, nome.length - ext.length);
    let candidato = path.join(pasta, nome);
    for (let i = 2; fs.existsSync(candidato); i++) {
      candidato = path.join(pasta, `${base} (${i})${ext}`);
    }
    return candidato;
  }

  /* ----- teclado StarkOS (nunca o gigante do Windows) ----- */
  async function abrirTeclado(opts = {}) {
    if (!teclado || typeof teclado.abrir !== 'function') {
      return { ok: false, codigo: 'teclado-nao-ligado',
        erro: 'teclado do StarkOS não ligado nesta fase' };
    }
    if (teclado.estado && teclado.estado().aberto) {
      return { ok: true, jaAberto: true };
    }
    const r = await teclado.abrir({
      deCampo: true, // foco fica no campo atrás (caminho provado)
      titulo: opts.titulo || 'Teclado',
      modo: opts.modo || 'texto',
      textoInicial: opts.textoInicial || '',
      selecionado: !!opts.selecionado,
    });
    if (r && r.ok) definirSuspenso('teclado', true);
    return r;
  }

  // Guide/teclado por cima: a casca para de ouvir o controle
  // (B fecha o teclado/Guide, não volta a página atrás).
  function definirSuspenso(motivo, ativo) {
    if (ativo) suspenso.add(motivo); else suspenso.delete(motivo);
    enviarEvento({ tipo: 'suspenso', motivos: [...suspenso] });
    return [...suspenso];
  }

  /* ----- guest (aba) ----- */
  function configurarGuest(guest) {
    if (!guest || guests.has(guest)) return;
    guests.add(guest);
    if (guest.setWindowOpenHandler) {
      guest.setWindowOpenHandler(({ url }) => {
        const gesto = Date.now() <= gestoAte;
        const decisao = core.decidirPopup(url, gesto);
        if (decisao.acao === 'nova-aba') {
          enviarEvento({ tipo: 'nova-aba', url });
        } else {
          bloqueados++;
          log('navegador: popup bloqueado (' + decisao.motivo + ')');
          enviarEvento({ tipo: 'popup-bloqueado', motivo: decisao.motivo, total: bloqueados });
        }
        return { action: 'deny' }; // nunca janela solta do Windows
      });
    }
    const barrar = (e, url) => {
      if (!core.urlSegura(url)) { e.preventDefault(); bloqueados++; }
    };
    if (guest.on) {
      guest.on('will-navigate', barrar);
      guest.on('will-redirect', barrar);
      guest.on('destroyed', () => guests.delete(guest));
      guest.on('enter-html-full-screen', () =>
        enviarEvento({ tipo: 'tela-cheia', cheia: true }));
      guest.on('leave-html-full-screen', () =>
        enviarEvento({ tipo: 'tela-cheia', cheia: false }));
    }
  }

  function guestPorId(id) {
    for (const g of guests) if (g.id === id && !g.isDestroyed()) return g;
    return null;
  }

  /* ----- janela ----- */
  function abrir(url) {
    if (!BrowserWindow) {
      return { ok: false, codigo: 'sem-janela',
        erro: 'janela do Navegador não ligada nesta fase' };
    }
    ligarSessao();
    aplicarTema();
    if (janela && !janela.isDestroyed()) {
      janela.show(); janela.focus();
      if (url) enviarEvento({ tipo: 'ir', url });
      return { ok: true, aberto: true };
    }
    janela = new BrowserWindow({
      fullscreen: telaCheia,
      frame: !telaCheia,
      width: 1600, height: 900,
      backgroundColor: '#101014',
      title: 'Navegador — StarkOS',
      webPreferences: {
        preload: deps.preload || path.join(__dirname, 'navegador-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: true,
        backgroundThrottling: false,
      },
    });
    if (janela.setMenu) janela.setMenu(null);
    const wc = janela.webContents;
    if (wc.on) {
      // Guest só com o NOSSO preload e sem Node, venha o que vier.
      wc.on('will-attach-webview', (_e, prefs, params) => {
        delete prefs.preload;
        if (params && String(params.preload || '').endsWith('navegador-guest-preload.js')) {
          prefs.preload = String(params.preload).replace(/^file:\/\//, '');
          try { prefs.preload = decodeURIComponent(prefs.preload); } catch (err) { /* mantém */ }
        }
        prefs.nodeIntegration = false;
        prefs.contextIsolation = true;
        prefs.sandbox = true;
      });
      wc.on('did-attach-webview', (_e, guest) => configurarGuest(guest));
    }
    janela.on('closed', () => {
      janela = null; guests.clear(); suspenso.clear();
      if (aoFechar) aoFechar();
    });
    const html = deps.html || path.join(__dirname, '..', 'renderer', 'navegador.html');
    if (janela.loadFile) janela.loadFile(html);
    if (url) {
      const mandar = () => enviarEvento({ tipo: 'ir', url });
      if (wc.once) wc.once('did-finish-load', mandar);
    }
    return { ok: true, aberto: true };
  }

  function fechar() {
    if (janela && !janela.isDestroyed()) janela.close();
    return { ok: true, aberto: false };
  }

  /* ----- baixar foto/vídeo p/ Galeria (Start) ----- */
  async function baixarMidia({ url, tipo, comoPapel } = {}) {
    const tipoReal = tipo || core.tipoMidia(url);
    if (!tipoReal) {
      return { ok: false, erro: 'isso não parece foto nem vídeo baixável' };
    }
    if (/^blob:/i.test(String(url || ''))) {
      return { ok: false, codigo: 'blob',
        erro: 'esse vídeo/foto vive só dentro da página (streaming) e não baixa direto' };
    }
    // Fase 3 integrada: com a Galeria da mão perfil/ajustes ligada
    // (main injeta baixarGaleria -> /api/galeria acao:'baixar'), o
    // Start baixa POR ELA — uma Galeria só, listar/remover/papel no
    // mesmo contrato. Sem ela (teste isolado desta mão), caminho
    // próprio abaixo, mesma pasta <dados>/galeria.
    if (typeof baixarGaleria === 'function'
      && (/^https?:\/\//i.test(String(url || ''))
        || /^data:/i.test(String(url || '')))) {
      const r = await baixarGaleria({ url, nome: core.nomeArquivoMidia(url, tipoReal) });
      if (!r || !r.ok || !r.item) {
        return { ok: false, erro: (r && r.erro)
          || 'não consegui baixar para a Galeria' };
      }
      const resultado = { ok: true, nome: r.item.nome,
        caminho: r.item.caminho, tipo: tipoReal,
        bytes: r.item.tamanho };
      if (comoPapel) resultado.papel = await aplicarPapel(tipoReal, r.item.caminho);
      enviarEvento({ tipo: 'galeria', nome: resultado.nome });
      return resultado;
    }
    if (!pastaGaleria) {
      return { ok: false, codigo: 'sem-pasta', erro: 'pasta da Galeria não ligada' };
    }
    let bytes, contentType = '';
    try {
      if (/^data:/i.test(String(url))) {
        const m = String(url).match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
        if (!m) return { ok: false, erro: 'mídia embutida inválida' };
        contentType = m[1] || '';
        bytes = m[2] ? Buffer.from(m[3], 'base64')
          : Buffer.from(decodeURIComponent(m[3]), 'utf8');
      } else if (core.urlSegura(url) && url !== core.PAGINA_INICIAL) {
        const buscar = fetchImpl
          || (sessao && sessao.fetch ? sessao.fetch.bind(sessao) : null)
          || (typeof fetch !== 'undefined' ? fetch : null);
        if (!buscar) return { ok: false, erro: 'sem rede p/ baixar agora' };
        const resp = await buscar(url, {
          headers: { 'User-Agent': uaNavegador(deps.versaoChrome) },
        });
        if (!resp || (resp.ok === false)) {
          return { ok: false, erro: 'o site recusou o download ('
            + ((resp && resp.status) || '?') + ')' };
        }
        contentType = (resp.headers && resp.headers.get
          && resp.headers.get('content-type')) || '';
        bytes = Buffer.from(await resp.arrayBuffer());
      } else {
        return { ok: false, erro: 'endereço da mídia não é seguro p/ baixar' };
      }
    } catch (e) {
      return { ok: false, erro: 'não consegui baixar: ' + (e.message || e) };
    }
    const limite = tipoReal === 'video' ? LIMITE_VIDEO : LIMITE_FOTO;
    if (!bytes || !bytes.length) return { ok: false, erro: 'download veio vazio' };
    if (bytes.length > limite) {
      return { ok: false, erro: 'arquivo grande demais p/ Galeria ('
        + Math.round(bytes.length / 1048576) + ' MB)' };
    }
    const nome = core.nomeArquivoMidia(url, tipoReal);
    const destino = caminhoLivre(pastaGaleria, nome);
    fs.writeFileSync(destino, bytes);
    const resultado = { ok: true, nome: path.basename(destino),
      caminho: destino, tipo: tipoReal, bytes: bytes.length };
    if (comoPapel) {
      const papel = await aplicarPapel(tipoReal, destino);
      resultado.papel = papel;
    }
    enviarEvento({ tipo: 'galeria', nome: resultado.nome });
    return resultado;
  }

  async function aplicarPapel(tipo, caminho) {
    // Só arquivo de dentro da Galeria vira plano de fundo.
    if (!pastaGaleria || !caminho
      || path.resolve(caminho).indexOf(path.resolve(pastaGaleria) + path.sep) !== 0
      || !fs.existsSync(caminho)) {
      return { ok: false, erro: 'só foto/vídeo da Galeria vira plano de fundo' };
    }
    if (!aoPapelParede) {
      return { ok: false, codigo: 'papel-nao-ligado',
        erro: 'plano de fundo ainda não ligado na home' };
    }
    return aoPapelParede(tipo === 'video' ? 'video' : 'foto', caminho);
  }

  function galeria() {
    if (!pastaGaleria) {
      return { ok: false, codigo: 'sem-pasta', erro: 'Galeria não ligada', itens: [] };
    }
    let nomes = [];
    try { nomes = fs.readdirSync(pastaGaleria); } catch (e) { nomes = []; }
    const itens = [];
    for (const nome of nomes) {
      const tipo = core.tipoMidia(nome);
      if (!tipo) continue;
      const caminho = path.join(pastaGaleria, nome);
      let st;
      try { st = fs.statSync(caminho); } catch (e) { continue; }
      if (!st.isFile()) continue;
      itens.push({ nome, caminho, tipo: tipo === 'video' ? 'video' : 'imagem',
        quando: Math.floor(st.mtimeMs / 1000), bytes: st.size });
    }
    itens.sort((a, b) => b.quando - a.quando);
    return { ok: true, itens };
  }

  function estado() {
    return {
      ok: true,
      aberto: !!(janela && !janela.isDestroyed()),
      favoritos: favoritos.lista(),
      historico: historico.lista(),
      config: { ...config },
      abas: [...abasGuardadas],
      bloqueados,
      suspenso: [...suspenso],
      galeria: pastaGaleria,
    };
  }

  /* ----- rotas da shell (/api/navegador/* + /api/galeria) ----- */
  async function rota(caminho, corpo = {}) {
    switch (caminho) {
      case '/api/navegador/estado': return estado();
      case '/api/navegador/config': {
        if (corpo && corpo.bloqueador !== undefined) {
          config.bloqueador = !!corpo.bloqueador;
        }
        if (corpo && corpo.tema_escuro !== undefined) {
          config.temaEscuro = !!corpo.tema_escuro;
          aplicarTema();
          enviarEvento({ tipo: 'config', config: { ...config } });
        }
        salvar();
        return estado();
      }
      case '/api/navegador/acao': {
        const acao = String(corpo.acao || '');
        if (acao === 'abrir') {
          const destino = corpo.url
            ? core.normalizarEntrada(corpo.url).url : undefined;
          return { ...abrir(destino), ...estado() };
        }
        if (acao === 'fechar') return { ...fechar(), ...estado() };
        if (acao === 'nova-aba' || acao === 'ir') {
          const destino = core.normalizarEntrada(corpo.url || '');
          if (destino.tipo === 'bloqueado') return { ok: false, erro: destino.erro };
          abrir();
          enviarEvento({ tipo: acao === 'nova-aba' ? 'nova-aba' : 'ir', url: destino.url });
          return estado();
        }
        if (acao === 'limpar-historico') { historico.limpar(); salvar(); return estado(); }
        return { ok: false, erro: 'ação do Navegador desconhecida: ' + (acao || '(vazia)') };
      }
      case '/api/galeria': return galeria();
      default:
        return { ok: false, codigo: 'rota-desconhecida', rota: caminho,
          erro: 'rota desconhecida: ' + caminho };
    }
  }

  /* ----- IPC da casca + guest ----- */
  function registrarIpc() {
    if (!ipcMain) return;
    const daCasca = e => janela && !janela.isDestroyed()
      && e.sender === janela.webContents;
    const tentar = fn => { try { fn(); } catch (e) { /* já registrado */ } };

    tentar(() => ipcMain.handle('navegador:estado', e => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return {
        ...estado(),
        guestPreload: 'file://' + (deps.guestPreload
          || path.join(__dirname, 'navegador-guest-preload.js')).replace(/\\/g, '/'),
        paginaInicial: 'file://' + (deps.paginaInicial
          || path.join(__dirname, '..', 'renderer', 'inicio-navegador.html'))
          .replace(/\\/g, '/'),
        particao: deps.particao || 'persist:starkos-novo-navegador',
      };
    }));
    tentar(() => ipcMain.handle('navegador:salvar', (e, dados = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      if (Array.isArray(dados.favoritos)) favoritos.carregar(dados.favoritos);
      if (Array.isArray(dados.historico)) historico.carregar(dados.historico);
      if (Array.isArray(dados.abas)) {
        abasGuardadas = dados.abas.filter(u => core.urlSegura(u)).slice(0, 12);
      }
      salvar();
      return estado();
    }));
    tentar(() => ipcMain.handle('navegador:config', (e, dados = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return rota('/api/navegador/config', dados);
    }));
    tentar(() => ipcMain.handle('navegador:clicar', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      const guest = guestPorId(d.guestId);
      if (!guest || !guest.sendInputEvent) return { ok: false, erro: 'aba não encontrada' };
      const x = Math.round(Number(d.x) || 0), y = Math.round(Number(d.y) || 0);
      gestoAte = Date.now() + 1500;
      if (d.fase === 'move') {
        guest.sendInputEvent({ type: 'mouseMove', x, y });
      } else {
        guest.sendInputEvent({
          type: d.fase === 'up' ? 'mouseUp' : 'mouseDown',
          x, y, button: 'left', clickCount: 1,
        });
      }
      return { ok: true };
    }));
    tentar(() => ipcMain.handle('navegador:rolar', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      const guest = guestPorId(d.guestId);
      if (!guest || !guest.sendInputEvent) return { ok: false, erro: 'aba não encontrada' };
      // Chromium: deltaY positivo rola p/ cima; dy do core é p/ baixo.
      guest.sendInputEvent({
        type: 'mouseWheel',
        x: Math.round(Number(d.x) || 0), y: Math.round(Number(d.y) || 0),
        deltaX: -Math.round(Number(d.dx) || 0),
        deltaY: -Math.round(Number(d.dy) || 0),
        canScroll: true,
      });
      return { ok: true };
    }));
    tentar(() => ipcMain.handle('navegador:tecla', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      const guest = guestPorId(d.guestId);
      if (!guest || !guest.sendInputEvent || !TECLAS_PERMITIDAS.has(d.tecla)) {
        return { ok: false, erro: 'tecla/aba inválida' };
      }
      gestoAte = Date.now() + 1500;
      guest.sendInputEvent({ type: 'keyDown', keyCode: d.tecla });
      guest.sendInputEvent({ type: 'keyUp', keyCode: d.tecla });
      return { ok: true };
    }));
    tentar(() => ipcMain.handle('navegador:teclado', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return abrirTeclado(d);
    }));
    tentar(() => ipcMain.handle('navegador:baixar-midia', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return baixarMidia(d);
    }));
    tentar(() => ipcMain.handle('navegador:papel-parede', (e, d = {}) => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return aplicarPapel(d.tipo, d.caminho);
    }));
    tentar(() => ipcMain.handle('navegador:copiar', (e, texto) => {
      if (!daCasca(e) || !clipboard) return { ok: false };
      clipboard.writeText(String(texto || '').slice(0, 2000));
      return { ok: true };
    }));
    tentar(() => ipcMain.handle('navegador:fechar', e => {
      if (!daCasca(e)) return { ok: false, erro: 'origem não autorizada' };
      return fechar();
    }));
    // Guest -> main: campo focado abre teclado StarkOS; botão
    // direito vira menu de contexto da casca (X faz o mesmo).
    tentar(() => ipcMain.on('navegador:campo', (e, info = {}) => {
      if (!guests.has(e.sender)) return;
      abrirTeclado({ modo: info.modo || 'texto',
        titulo: info.modo === 'senha' ? 'Senha' : 'Teclado' });
    }));
    tentar(() => ipcMain.on('navegador:contexto', (e, info = {}) => {
      if (!guests.has(e.sender)) return;
      enviarEvento({ tipo: 'contexto', x: info.x, y: info.y });
    }));
  }

  return {
    abrir, fechar, rota, estado, galeria, baixarMidia, aplicarPapel,
    abrirTeclado, definirSuspenso, registrarIpc, configurarGuest,
    get janela() { return janela; },
    _favoritos: favoritos, _historico: historico,
  };
}

module.exports = { criarNavegador, uaNavegador, TECLAS_PERMITIDAS };
