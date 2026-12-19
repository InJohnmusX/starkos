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
 * Guide/teclado/Cursor/HidHide/ajudante são Fase 2 — nada disso aqui,
 * p/ não regredir o comportamento provado do launcher atual.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, shell, protocol } = require('electron');
const { Adaptador } = require('./adapter');
const { criarHandlerRecursos } = require('./recursos');
const { criarYouTube, registrarIpcYouTube } = require('./youtube-main');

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

function pastaJogosStark() {
  // Mesma pasta que o launcher atual organiza (Documentos\Jogos StarkOS):
  // leitura do scan; quem escreve lá continua sendo o launcher atual.
  return path.join(os.homedir(), 'Documents', 'Jogos StarkOS');
}

function criarAdaptador() {
  return new Adaptador({
    youtube,
    reiniciarInterface: async () => {
      if (win && !win.isDestroyed()) win.webContents.reload();
    },
    pastaDados: app.getPath('userData'),
    scanOpcoes: {
      pastaJogosStark: pastaJogosStark(),
      dirDesktop: (() => { try { return app.getPath('desktop'); } catch (e) { return ''; } })(),
    },
    abrirExterno: url => shell.openExternal(url),
    abrirItem: async item => {
      const abrir = item.abrir || {};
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
    title: 'StarkOS Novo (Fase 1 — teste)',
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
  youtube = criarYouTube({
    BrowserWindow,
    partition: 'persist:starkos-novo',
    telaCheia: process.env.STARK_NOVO_TELA_CHEIA === '1',
    aoFechar: () => {
      if (win && !win.isDestroyed()) { win.show(); win.focus(); }
    },
    // Teclado StarkOS na busca do YouTube é Fase 2/3: gancho pronto,
    // nada abre sozinho nesta fase.
    aoCampoBusca: () => {},
    log: console.log,
  });
  registrarIpcYouTube(ipcMain, youtube);
  adaptador = criarAdaptador();
  ipcMain.handle('stark-novo:api', async (event, rota, dados) => {
    // Só a nossa janela fala com o adaptador.
    if (!win || event.sender !== win.webContents) {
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
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.on('window-all-closed', () => app.quit());
