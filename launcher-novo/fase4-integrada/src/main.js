'use strict';
/*
 * StarkOS Novo — processo principal (Fase 1: casca nova ao lado do 1.42.7).
 *
 * Identidade própria e reversível:
 *  - nome/appId/pasta de dados próprios ("StarkOS Novo"), sem tocar nos
 *    arquivos, no autostart, no shell nem na barra de tarefas do Windows;
 *  - instância única própria (não conflita com o launcher atual);
 *  - janela comum maximizada (não é tela inicial do PC nesta fase);
 *    STARK_NOVO_TELA_CHEIA=1 abre em tela cheia p/ teste da shell.
 * A interface é a shell 1.5.1 portada, integrada em ../renderer/
 * index.html (assets ao lado dela). STARK_NOVO_SHELL aponta outra cópia
 * p/ teste. Sem shell, abre o placeholder honesto desta pasta.
 * Recursos binários (capas/foto) vão pelo protocolo stark-novo://
 * recurso (src/recursos.js, com allowlist). YouTube TV com tema
 * StarkOS está ligado (src/youtube-main.js, adiantado pelo João).
 * Abrir jogo/app: só item conhecido do scan (o adaptador garante);
 * aqui só executa o alvo já validado (URI da loja, .lnk/.exe, AUMID).
 * Fase 2 INTEGRADA: Guide PS5 (overlay + gesto do meio) + teclado
 * Xbox sobre app/jogo + Cursor só manual + ajudante nativo
 * (XInput/botão do meio/digitação/foco) + isolamento HidHide com
 * motivos (guide/teclado/menu somam; fechar um não solta o outro).
 * Fase 4 INTEGRADA: Windows invisível do Claude (barra/avisos/foco/
 * área de trabalho, originais guardados e devolvidos) + árbitro de
 * foco entre os dois ajudantes + Sim/Não do UAC clicável (HKLM
 * elevado, igual 1.42.7, original restaurado ao sair).
 * Cursor some/suspende com Guide ou teclado abertos e volta no
 * mesmo lugar. Sem o .exe do ajudante (ou fora do Windows), tudo
 * responde honesto — nunca estado fingido.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, shell, protocol, session, nativeTheme, clipboard } = require('electron');
const { Adaptador } = require('./adapter');
const { criarHandlerRecursos } = require('./recursos');
const { criarYouTube, registrarIpcYouTube } = require('./youtube-main');
const { criarGuide } = require('./guide-main');
const { criarTecladoMain, criarIsolamento } = require('./teclado-main');
const { AjudanteMain, criarSetaElectron } = require('./ajudante-main');
const hidhide = require('./hidhide-main');
const { criarNavegador } = require('./navegador-main');
const { InvisivelMain } = require('./invisivel-main');
const { criarArbitro } = require('./arbitro-foco');

// Protocolo de recursos precisa ser privilegiado ANTES do ready
// (supportFetchAPI p/ a foto ao vivo usar fetch+blob na shell).
protocol.registerSchemesAsPrivileged([{
  scheme: 'stark-novo',
  privileges: {
    standard: true, secure: true, supportFetchAPI: true, corsEnabled: true,
  },
}]);

app.setName('StarkOS Novo');
try {
  // Pasta de dados própria, ao lado da do launcher atual.
  app.setPath('userData', path.join(app.getPath('appData'), 'StarkOS Novo'));
} catch (e) { /* segue com o padrão do Electron p/ este appId */ }

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let win = null;
let adaptador = null;
let youtube = null;
let guide = null;
let teclado = null;
let ajudante = null;
let hidApi = null;
let navegador = null;
let invisivel = null;
let uacNaFrente = false;
let jogoExternoAberto = false;
const arbitro = criarArbitro();

// PAD do ajudante -> nomes do núcleo do teclado.
const PAD_TECLADO = {
  up: 'cima', down: 'baixo', left: 'esquerda', right: 'direita',
  a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB',
  lt: 'LT', rt: 'RT', l3: 'L3', start: 'MENU', view: 'VIEW',
};

/* Cursor suspenso enquanto QUALQUER overlay segura o isolamento
 * (Guide na home/janela, menu, hub...), menos o motivo teclado,
 * que tem dono próprio. Fechar um não retoma com outro aberto. */
function sincronizarOverlayCursor() {
  if (!ajudante || !teclado) return;
  const motivos = teclado.isolamento.estado().motivos;
  ajudante.definirGuideAberta(motivos.some(m => m !== 'teclado'));
}

function enviarEventoHome(evento) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('stark-novo:evento', evento);
  }
}

/* Árbitro de foco (Fase 4): estado foto p/ decidir quem traz janela.
 * Guide/teclado vencem, UAC ninguém puxa, Snap focado não é roubado. */
function estadoFoco() {
  return {
    guideAberta: !!(guide && guide.estado().aberta),
    tecladoAberto: !!(teclado && teclado.estado().aberto),
    uacNaFrente,
    snapAberto: !!(adaptador && adaptador.snap && adaptador.snap.pipAberto()),
    snapFocado: !!(adaptador && adaptador.snap && adaptador.snap.pipAberto()
      && adaptador.snap.pipFocado && adaptador.snap.pipFocado()),
    navegadorAberto: !!(navegador && navegador.estado().aberto),
    youtubeAberto: !!(youtube && youtube.estado().aberto),
    jogoAberto: jogoExternoAberto,
  };
}
function mostrarHome() {
  if (win && !win.isDestroyed()) {
    win.webContents.setBackgroundThrottling(false);
    win.show(); win.focus();
  }
  arbitro.registrarPedido({ alvo: 'home' });
}
/* Overlay (Guide/teclado) p/ o ajudante invisível: com ele aberto,
 * Win+D mantém o overlay e nada puxa home/jogo por cima. */
function sincronizarOverlayInvisivel() {
  if (!invisivel) return;
  let hwnd = 0;
  const janelas = [teclado && teclado.janela && teclado.janela(),
    guide && guide.janela && guide.janela()];
  for (const j of janelas) {
    if (j && !j.isDestroyed() && j.isVisible()) {
      const b = j.getNativeWindowHandle();
      hwnd = (b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0))).toString();
      break;
    }
  }
  invisivel.overlay(hwnd);
}
function aoEventoInvisivel(ev) {
  if (ev.tipo === 'aviso' && ev.qual === 'uac') { uacNaFrente = true; return; }
  if (ev.tipo === 'aviso' && ev.qual === 'uac-saiu') {
    uacNaFrente = false;
    const d = arbitro.decidir({ tipo: 'uac-saiu', origem: 'invisivel' }, estadoFoco());
    if (d.acao === 'trazer-home') mostrarHome();
    return;
  }
  if (ev.tipo === 'app') {
    jogoExternoAberto = true;
    arbitro.decidir({ tipo: 'app-abriu', origem: 'invisivel', categoria: ev.categoria }, estadoFoco());
    return;
  }
  if (ev.tipo === 'fechou') {
    jogoExternoAberto = false;
    const d = arbitro.decidir({ tipo: 'app-fechou', origem: 'invisivel' }, estadoFoco());
    if (d.acao === 'trazer-home') mostrarHome();
    // manter-guide/teclado/snap: home fica pendente no árbitro e
    // volta quando o overlay fechar (aoFechar da Guide/teclado).
    return;
  }
  if (ev.tipo === 'foco' && ev.quem === 'casa') {
    const d = arbitro.decidir({ tipo: 'foco', quem: 'casa', origem: 'invisivel' }, estadoFoco());
    if (d.acao === 'trazer-home') mostrarHome();
    return;
  }
  if (ev.tipo === 'desistiu') {
    enviarEventoHome({ tipo: 'notificacao', titulo: 'Windows normal',
      texto: 'O ajudante que esconde o Windows desistiu de religar e devolveu tudo ao normal.' });
  }
  if (ev.tipo === 'estado' && ev.foco === 'falhou') {
    console.log('[invisivel] Assistente de foco não mudou; avisos só pelo ToastEnabled');
  }
}

function pastaJogosStark() {
  // Mesma pasta que o launcher atual organiza (Documentos\Jogos StarkOS):
  // leitura do scan; quem escreve lá continua sendo o launcher atual.
  return path.join(os.homedir(), 'Documents', 'Jogos StarkOS');
}

function criarAdaptador() {
  return new Adaptador({
    youtube, guide, teclado, ajudante, navegador,
    aoMudarIsolamento: sincronizarOverlayCursor,
    aoHome: async () => { mostrarHome(); },
    reiniciarInterface: async () => {
      if (win && !win.isDestroyed()) win.webContents.reload();
    },
    pastaDados: app.getPath('userData'),
    // Galeria baixa com a sessão do Navegador (cookies/login dele),
    // não com fetch pelado: foto atrás de login baixa de verdade.
    fetchMidia: (url, opcoes) => session
      .fromPartition('persist:starkos-novo-navegador')
      .fetch(url, opcoes),
    scanOpcoes: {
      pastaJogosStark: pastaJogosStark(),
      dirDesktop: (() => { try { return app.getPath('desktop'); } catch (e) { return ''; } })(),
    },
    abrirExterno: url => shell.openExternal(url),
    abrirItem: async item => {
      const abrir = item.abrir || {};
      // Fase 4: loja abre o jogo por outro processo -> espera a
      // janela; .lnk/.exe direto -> espera também (pid do shell não
      // é o do jogo). Janela da loja nunca vira o jogo (C#).
      if (invisivel && abrir.tipo !== 'rom') {
        invisivel.esperarApp(90, item.tipo === 'app' ? 'app' : 'jogo');
      }
      try {
        if (abrir.tipo === 'uri') { await shell.openExternal(abrir.valor); return { ok: true }; }
        if (abrir.tipo === 'aumid') {
          spawn('explorer.exe', [abrir.valor], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
          return { ok: true };
        }
        if (abrir.tipo === 'rom') {
          // Abrir ROM no emulador certo é do launcher atual (feat:launchRom);
          // nesta fase não fingimos: avisa e não abre nada errado.
          return {
            ok: false, codigo: 'fase1-nao-ligado',
            erro: 'abrir jogo de emulador pelo launcher novo entra na próxima fase. '
              + 'Pelo launcher atual ele abre normalmente.',
          };
        }
        if (abrir.tipo === 'path' && abrir.valor) {
          const erro = await shell.openPath(abrir.valor);
          return erro ? { ok: false, erro: 'não consegui abrir: ' + erro } : { ok: true };
        }
        return { ok: false, erro: 'não sei abrir este item' };
      } catch (e) {
        return { ok: false, erro: 'não consegui abrir: ' + (e && e.message ? e.message : e) };
      }
    },
    aoMudarDownloads: itens => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('stark-novo:evento', { tipo: 'downloads', itens });
      }
    },
  });
}

function arquivoShell() {
  const candidatos = [
    process.env.STARK_NOVO_SHELL,
    // Renderer integrado da Fase 1 (mao-shell/renderer/index.html).
    path.join(__dirname, '..', 'renderer', 'index.html'),
    path.join(__dirname, 'renderer', 'index.html'),
  ].filter(Boolean);
  for (const c of candidatos) {
    try { if (fs.existsSync(c)) return c; } catch (e) { /* próximo */ }
  }
  return path.join(__dirname, 'placeholder.html');
}

function criarJanela() {
  win = new BrowserWindow({
    width: 1600, height: 900,
    fullscreen: process.env.STARK_NOVO_TELA_CHEIA === '1',
    frame: true, // Fase 1 ao lado do atual: janela comum, fácil de fechar
    backgroundColor: '#101014',
    title: 'StarkOS Novo (Fase 2 — teste)',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setMenu(null);
  if (process.env.STARK_NOVO_TELA_CHEIA !== '1') win.maximize();
  win.loadFile(arquivoShell());
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  // Recursos: só imagem dentro das raízes permitidas / arte Steam.
  const raizes = [
    app.getPath('userData'),
    path.join(__dirname, '..', 'renderer'),
    os.homedir(),
    process.env.ProgramData, process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter(Boolean);
  protocol.handle('stark-novo', criarHandlerRecursos({ raizes }));
  // YouTube TV cara StarkOS (tema por tags ytlr-* + :focus, kill
  // switch e diagnóstico honesto). Login fica na partição própria.
  const { screen } = require('electron');
  // --- Ajudante nativo (só Windows; .exe próprio em caminho estável
  // p/ whitelist do HidHide). Sem ele: Cursor/teclado ao vivo
  // respondem honesto, Guide/teclado interno seguem funcionando.
  const exeAjudante = process.env.STARK_NOVO_AJUDANTE
    || path.join(path.dirname(process.execPath), 'ajudante',
      'StarkOSNovoAjudante.exe');
  const temAjudante = process.platform === 'win32' && fs.existsSync(exeAjudante);
  if (process.platform === 'win32' && !temAjudante) {
    console.log('ajudante nativo não encontrado: ' + exeAjudante
      + ' (Cursor/digitação ao vivo desligados, sem fingir)');
  }
  // --- Isolamento HidHide reaproveitado do launcher atual, como
  // está: whitelist só exe do app + exe do ajudante, nunca
  // powershell.exe; vigia desliga cloak sobrando; sem HidHide,
  // fail-open honesto. Motivos somam em fila (teclado-main).
  if (process.platform === 'win32') {
    hidApi = hidhide.init({
      starkExe: process.execPath,
      helperExe: exeAjudante,
      helperKind: () => (temAjudante ? 'exe' : null),
      menuOuTecladoAberto: () => !!((guide && guide.estado().aberta)
        || (teclado && teclado.estado().aberto)),
      log: (...a) => console.log('[hidhide]', ...a),
      avisaProblema: (titulo, texto) => enviarEventoHome(
        { tipo: 'notificacao', titulo, texto }),
    });
  }
  const isolamento = criarIsolamento({
    hidApi, log: (...a) => console.log('[isolamento]', ...a),
  });
  // --- Teclado Xbox sobre app/jogo: sendCmd = ajudante (lista
  // fechada), hidApi via isolamento com motivos, Cursor some com
  // ele aberto (aoMudarCursor -> definirTecladoAberto).
  teclado = criarTecladoMain({
    BrowserWindow, screen, ipcMain,
    html: path.join(__dirname, '..', 'renderer', 'teclado.html'),
    preload: path.join(__dirname, 'teclado-preload.js'),
    isolamento,
    sendCmd: linha => (ajudante ? ajudante.enviarComando(linha) : false),
    guideAberto: () => !!(guide && guide.estado().aberta),
    aoMudarCursor: () => {
      sincronizarOverlayInvisivel();
      if (ajudante) ajudante.definirTecladoAberto(teclado.estado().aberto);
      // Teclado por cima do Navegador: casca para de ouvir o
      // controle (B fecha o teclado, não volta a página).
      if (navegador) navegador.definirSuspenso('teclado', teclado.estado().aberto);
    },
    log: (...a) => console.log('[teclado]', ...a),
  });
  teclado.registrarIpc();
  // --- Guide sobre jogo/app: abrir/fechar liga isolamento (motivo
  // guide) e suspende/retoma o Cursor; seta some com ela aberta.
  guide = criarGuide({
    BrowserWindow, screen,
    arquivoShell: arquivoShell(),
    preload: path.join(__dirname, 'preload.js'),
    aoAbrir: () => {
      isolamento.pedir('guide', true);
      sincronizarOverlayInvisivel();
      sincronizarOverlayCursor();
      if (navegador) navegador.definirSuspenso('guide', true);
    },
    aoFechar: () => {
      isolamento.pedir('guide', false);
      sincronizarOverlayInvisivel();
      const d = arbitro.decidir({ tipo: 'guide-fechou', origem: 'guide' }, estadoFoco());
      if (d.acao === 'trazer-home' && d.motivo === 'pendente-resolvido') mostrarHome();
      sincronizarOverlayCursor();
      if (navegador) navegador.definirSuspenso('guide', false);
    },
    aoHome: () => { mostrarHome(); },
    // PiP/Snap (Fase 3): duplo toque no meio alterna foco jogo<->PiP;
    // quem sabe se há PiP é o espelho /api/pip do adaptador.
    pipAberto: () => !!(adaptador && adaptador.snap
      && adaptador.snap.pipAberto()),
    aoDuplo: () => enviarEventoHome({ tipo: 'pip-foco' }),
    log: console.log,
  });
  if (temAjudante) {
    const seta = criarSetaElectron({
      BrowserWindow, screen,
      arquivoHtml: path.join(__dirname, 'cursor.html'),
      moverCursor: ponto => ajudante && ajudante.estacionarCursor(ponto),
    });
    ajudante = new AjudanteMain({
      spawn,
      exeAjudante,
      exeApp: process.execPath,
      argsAjudante: [String(process.pid), '0'],
      seta,
      log: console.log,
      // Cloak já é do isolamento com motivos (guide/teclado/menu);
      // o gancho do ajudante não liga/desliga por fora da contagem.
      cloakWant: () => {},
      aoEvento: ev => {
        if (ev.tipo === 'guide') {
          // Sobre app/jogo: gesto na janela da Guide. Na home: o
          // mesmo gesto da shell (dedupe junta as duas fontes).
          if (ev.sobreApp || (guide && guide.estado().aberta)
            || (navegador && navegador.estado().aberto)) {
            if (ev.fase === 'subiu') guide.botaoSubiu();
            else guide.botaoDesceu();
          } else {
            enviarEventoHome({ tipo: 'guide-botao', fase: ev.fase });
          }
        } else if (ev.tipo === 'pad') {
          if (teclado && teclado.estado().aberto) {
            const nome = PAD_TECLADO[ev.botao];
            if (nome) teclado.enviarPad(nome, ev.apertado);
          } else if (ev.botao === 'y' && ev.apertado
            && ajudante.estadoCursor().ativo
            && !(navegador && navegador.estado().aberto)
            && !(guide && guide.estado().aberta)) {
            // Y no modo Cursor pede o teclado (manual, nunca auto).
            teclado.abrir({ titulo: 'Teclado' });
          }
          // Guide aberta sem teclado: a shell anda pela Gamepad
          // API (exe na whitelist do HidHide enxerga o controle).
        } else if (ev.tipo === 'emergencia') {
          enviarEventoHome({ tipo: 'emergencia' });
        }
      },
      aoEstadoCursor: estado => enviarEventoHome({ tipo: 'cursor', ...estado }),
      pausarInterface: () => {
        // Jogo/app externo na frente: home dorme p/ não competir.
        if (win && !win.isDestroyed()) {
          win.webContents.setBackgroundThrottling(true);
          win.hide();
        }
      },
      retomarInterface: () => {
        // Árbitro: Guide/teclado/UAC/Snap/Navegador vencem a home.
        const d = arbitro.decidir({ tipo: 'foco', quem: 'casa', origem: 'ajudante-fase2', explicito: false }, estadoFoco());
        if (d.acao !== 'trazer-home') return;
        if (win && !win.isDestroyed()) {
          win.webContents.setBackgroundThrottling(false);
          win.showInactive();
        }
      },
    });
  }
  youtube = criarYouTube({
    BrowserWindow,
    partition: 'persist:starkos-novo',
    telaCheia: process.env.STARK_NOVO_TELA_CHEIA === '1',
    aoFechar: () => {
      if (win && !win.isDestroyed()) { win.show(); win.focus(); }
    },
    // Busca do YouTube: campo focado abre o teclado StarkOS ao vivo
    // (foco continua no campo; B fecha sem apagar, Menu envia).
    aoCampoBusca: info => {
      if (info && info.tipo === 'foco' && teclado
        && !teclado.estado().aberto) {
        teclado.abrir({ deCampo: true, titulo: 'Buscar no YouTube' });
      }
    },
    log: console.log,
  });
  registrarIpcYouTube(ipcMain, youtube);
  // Navegador próprio estilo Xbox (Fase 3): partição própria,
  // bloqueador agressivo, teclado StarkOS em campo de texto
  // (mesmo caminho provado), Start baixa p/ Galeria/plano de fundo.
  navegador = criarNavegador({
    BrowserWindow, ipcMain, nativeTheme, clipboard,
    sessao: session.fromPartition('persist:starkos-novo-navegador'),
    particao: 'persist:starkos-novo-navegador',
    pastaDados: app.getPath('userData'),
    teclado,
    telaCheia: process.env.STARK_NOVO_TELA_CHEIA === '1',
    aoFechar: () => {
      if (win && !win.isDestroyed()) { win.show(); win.focus(); }
    },
    aoPapelParede: async (tipo, caminho) => (adaptador
      ? adaptador.api('/api/home-config', { papel_parede: { tipo, caminho } })
      : { ok: false, erro: 'home ainda não pronta' }),
    // Start baixa pela Galeria da mão perfil/ajustes (/api/galeria
    // acao:'baixar') — uma Galeria só na Fase 3 integrada.
    baixarGaleria: async corpo => (adaptador
      ? adaptador.api('/api/galeria', { acao: 'baixar', ...corpo })
      : { ok: false, erro: 'Galeria ainda não pronta' }),
    log: console.log,
  });
  navegador.registrarIpc();
  adaptador = criarAdaptador();
  ipcMain.handle('stark-novo:api', async (event, rota, dados) => {
    // Só as nossas janelas (home e Guide) falam com o adaptador.
    const daHome = win && event.sender === win.webContents;
    const daGuide = guide.janela() && event.sender === guide.janela().webContents;
    if (!daHome && !daGuide) {
      return { ok: false, erro: 'origem não autorizada' };
    }
    return adaptador.api(rota, dados);
  });
  // Kill switch salvo em Ajustes > YouTube vale já na abertura.
  try {
    const hc = adaptador.estado.config.home_config || {};
    if (hc.youtube_cara_starkos === false) youtube.definirTema(false);
  } catch (e) { /* tema ligado é o padrão */ }
  criarJanela();
  if (ajudante) ajudante.iniciar();
  // --- Windows invisível (Fase 4, Claude): só Windows e com o exe
  // compilado ao lado; sem ele, honesto (nada fingido). HidHide não
  // precisa liberar este exe (não lê controle).
  const exeInvisivel = process.env.STARK_NOVO_INVISIVEL
    || path.join(path.dirname(process.execPath), 'ajudante', 'StarkOSInvisivel.exe');
  if (process.platform === 'win32' && fs.existsSync(exeInvisivel) && win) {
    const b = win.getNativeWindowHandle();
    const hwndCasa = (b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0))).toString();
    invisivel = new InvisivelMain({
      spawn: (exe, args) => spawn(exe, args,
        { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }),
      exe: exeInvisivel,
      pidLauncher: process.pid,
      hwndCasa,
      pastaEstado: app.getPath('userData'),
      meusPids: [process.pid],
      log: (...a) => console.log('[invisivel]', ...a),
      aoEvento: aoEventoInvisivel,
      // Elevação só p/ PromptOnSecureDesktop HKLM (Sim/Não clicável);
      // PowerShell Start-Process -Verb RunAs mostra o UAC uma vez.
      spawnElevado: (exe, args) => {
        const q = x => "'" + String(x).replace(/'/g, "''") + "'";
        const cmd = 'Start-Process -FilePath ' + q(exe)
          + ' -ArgumentList ' + args.map(q).join(',')
          + ' -Verb RunAs -Wait -WindowStyle Hidden';
        return spawn('powershell.exe', ['-NoProfile', '-Command', cmd],
          { windowsHide: true, stdio: 'ignore' });
      },
      lerUacAtual: () => {
        try {
          const r = require('child_process').execFileSync('reg.exe',
            ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System',
             '/v', 'PromptOnSecureDesktop'], { encoding: 'utf8', windowsHide: true });
          const m = r.match(/0x([0-9a-f]+)/i);
          return m ? parseInt(m[1], 16) : null;
        } catch (e) { return null; }
      },
    });
    const r = invisivel.iniciar();
    console.log('[invisivel] iniciar:', r);
    if (r.ok) console.log('[invisivel] uacNormal:', invisivel.uacNormal());
  } else if (process.platform === 'win32') {
    console.log('ajudante invisível não encontrado: ' + exeInvisivel
      + ' (Windows segue visível, sem fingir)');
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.on('before-quit', () => {
  // Controle visível de novo e Cursor desligado, sem exceção.
  if (teclado) teclado.isolamento.desligarTudo('fechando');
  if (ajudante) ajudante.parar();
  // Voltar pro Windows: barra/avisos/papel/UAC originais de volta.
  if (invisivel) invisivel.parar();
  arbitro.limpar();
});
app.on('window-all-closed', () => app.quit());
