'use strict';
/*
 * StarkOS Launcher Novo — Fase 2, mão do teclado (lado main/Electron).
 *
 * Reaproveita o comportamento PROVADO do launcher atual 1.42.7, sem
 * regredir o teclado do navegador/streaming:
 * - Janela flutuante inferior, transparente, NÃO focável, clique
 *   atravessa, showInactive: o foco do Windows fica no campo/jogo
 *   atrás e cada letra entra na hora lá (showKbd/hideKbd do main.js
 *   atual). Nunca coletar-e-colar quando há campo ao vivo; coleta só
 *   quando o jogo foi minimizado (fullscreen exclusivo/anti-cheat) —
 *   ao enviar, restaura o jogo e digita nele.
 * - Isolamento: hidApi.cloakWant(true) ao abrir (venha do Guide, do Y
 *   ou do clique no campo), cloakWant(false) ao fechar SE o Guide não
 *   estiver aberto. O hidhide-main.js atual entra como está (listas só
 *   com StarkOS.exe + StarkOSAjudante.exe exatos, nunca powershell.exe,
 *   vigia que desliga cloak sobrando, fail-open honesto sem HidHide).
 *   Aqui só a contagem de motivos (teclado/guide/menu) em fila, p/ um
 *   "desligar" atrasado nunca soltar o controle com painel aberto.
 * - Ajudante nativo (sendCmd injetado): kbd|on/off (controle navega no
 *   teclado, sem virar mouse, sem puxar a janela pra frente), killosk
 *   (fecha o teclado gigante do Windows), kbdprev/kbdfocus/kbdback
 *   (foco de volta pro campo/jogo), type|<base64> e key|enter/back/
 *   all/left/right/delete (digitação ao vivo como teclado de verdade).
 *
 * Tudo injetado (BrowserWindow, screen, hidApi, sendCmd) p/ teste sem
 * Electron/Windows. Sem ajudante/HidHide, responde honesto — nunca
 * sucesso fingido, e o teclado interno (coleta) continua funcionando.
 */

// Contagem de motivos do isolamento, pedidos em fila (ordem garantida).
function criarIsolamento({ hidApi = null, log = () => {} } = {}) {
  const motivos = new Set();
  let fila = Promise.resolve();
  function aplicar() {
    const quer = motivos.size > 0;
    fila = fila.then(() => {
      if (!hidApi) {
        if (quer) log('isolamento: sem HidHide neste PC; controle pode '
          + 'mexer atrás do painel (limite honesto, aviso na tela)');
        return { ok: false, codigo: 'sem-hidhide', cloak: false };
      }
      hidApi.cloakWant(quer);
      const st = typeof hidApi.status === 'function' ? hidApi.status() : {};
      return { ok: true, cloak: quer, pronto: !!st.ready,
        motivo: st.motivo || '' };
    });
    return fila;
  }
  return {
    pedir(motivo, ativo) {
      if (ativo) motivos.add(motivo); else motivos.delete(motivo);
      return aplicar();
    },
    // rota /api/isolamento da shell: {ativo, motivo}
    async rota(corpo = {}) {
      const r = await this.pedir(corpo.motivo || 'shell', !!corpo.ativo);
      return { ...r, ok: true, ativo: motivos.size > 0 };
    },
    estado: () => ({ motivos: [...motivos], querCloak: motivos.size > 0,
      hidhide: hidApi && hidApi.status ? hidApi.status()
        : { available: false, ready: false, motivo: 'sem-hidhide' } }),
    // fechar o StarkOS/atualizar: controle visível de novo, sem exceção
    async desligarTudo(motivo = 'fechando') {
      motivos.clear();
      if (hidApi && hidApi.cloakOffNow) await hidApi.cloakOffNow(motivo);
      else if (hidApi) hidApi.cloakWant(false);
    },
  };
}

function criarTecladoMain(deps = {}) {
  const { BrowserWindow, screen, ipcMain } = deps;
  const sendCmd = deps.sendCmd || (() => false);
  const log = deps.log || (() => {});
  const isolamento = deps.isolamento
    || criarIsolamento({ hidApi: deps.hidApi || null, log });
  const guideAberto = deps.guideAberto || (() => false);
  const aoMudarCursor = deps.aoMudarCursor || (() => {});
  let win = null, aberto = false, aoVivo = false, coleta = false;
  let buffer = '', tocado = false, fechadoEm = 0;

  function garantirJanela() {
    if (win && !win.isDestroyed()) return win;
    const b = screen.getPrimaryDisplay().bounds;
    const h = Math.round(b.height * 0.52);
    win = new BrowserWindow({
      x: b.x, y: b.y + b.height - h, width: b.width, height: h,
      show: false, frame: false, transparent: true, resizable: false,
      focusable: false,               // nunca rouba o foco do campo/jogo
      skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: { preload: deps.preload, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);   // clique atravessa pro app atrás
    if (deps.html) win.loadFile(deps.html);
    return win;
  }

  // opts: {textoInicial, selecionado, aoVivo, coleta, modo, titulo, sub,
  //        deCampo (clique num campo já focado: não mexe no foco)}
  async function abrir(opts = {}) {
    if (!BrowserWindow || !screen)
      return { ok: false, codigo: 'sem-janela',
        erro: 'janela do teclado não ligada nesta fase' };
    const w = garantirJanela();
    aberto = true; coleta = !!opts.coleta;
    aoVivo = !coleta && opts.aoVivo !== false;
    buffer = String(opts.textoInicial || ''); tocado = false;
    await isolamento.pedir('teclado', true);   // jogo não mexe atrás
    sendCmd('kbdprev');               // guarda a janela de antes
    sendCmd('killosk');               // quem escreve é o StarkOS
    sendCmd('kbd|on');                // controle no teclado, sem virar mouse
    const go = () => {
      w.webContents.send('teclado:abrir', {
        texto: buffer, selecionado: !!opts.selecionado && !!buffer,
        coleta, aoVivo, modo: opts.modo || 'texto',
        titulo: opts.titulo || 'Teclado', sub: opts.sub || '',
      });
      w.showInactive();               // foco continua atrás
      aoMudarCursor();
      if (!coleta && aoVivo && !opts.deCampo) sendCmd('kbdfocus');
      if (buffer && opts.selecionado)
        setTimeout(() => { if (!tocado && aberto) sendCmd('key|all'); }, 350);
    };
    if (w.webContents.isLoading()) w.webContents.once('did-finish-load', go);
    else go();
    return { ok: true, aberto: true, aoVivo, coleta,
      isolamento: isolamento.estado() };
  }

  async function fechar(enviar) {
    if (!aberto) return { ok: true, aberto: false };
    aberto = false; fechadoEm = Date.now();
    if (!guideAberto()) await isolamento.pedir('teclado', false);
    else isolamento.pedir('teclado', false);  // Guide segura o cloak
    if (enviar) {
      if (coleta) {
        sendCmd('gamerestore-type|'
          + Buffer.from(String(buffer), 'utf8').toString('base64'));
      } else if (aoVivo) sendCmd('key|enter');
    } else if (coleta && deps.aoCancelarColeta) deps.aoCancelarColeta();
    else if (aoVivo) sendCmd('kbdback');     // foco de volta, sem enviar
    if (win && !win.isDestroyed()) win.hide();
    sendCmd('kbd|off');
    aoMudarCursor();
    const texto = buffer;
    buffer = ''; tocado = false; aoVivo = false; coleta = false;
    return { ok: true, aberto: false, enviado: !!enviar, texto };
  }

  // eventos do núcleo (renderer) -> ajudante, na hora
  function digitar(texto) {
    tocado = true;
    if (aoVivo) sendCmd('type|' + Buffer.from(String(texto), 'utf8').toString('base64'));
    else buffer += String(texto);
    return { ok: true };
  }
  function apagar(n = 1) {
    tocado = true;
    if (aoVivo) for (let i = 0; i < n; i++) sendCmd('key|back');
    else buffer = Array.from(buffer).slice(0, -n).join('');
    return { ok: true };
  }
  function apagarTudo() {
    tocado = true;
    if (aoVivo) { sendCmd('key|all'); sendCmd('key|back'); }
    buffer = '';
    return { ok: true };
  }
  function teclaEspecial(nome) {
    tocado = true;
    if (nome === 'enter') return fechar(true);
    if (aoVivo) sendCmd('key|' + nome);      // left/right/delete
    return { ok: true };
  }

  // rotas da shell 1.5.1 (adapter delega p/ cá quando deps.teclado existe)
  async function rota(caminho, corpo = {}) {
    switch (caminho) {
      case '/api/isolamento': return isolamento.rota(corpo);
      case '/api/teclado-web':           // campo no navegador/streaming
        if (corpo.acao === 'atividade') return { ok: true, aberto };
        if (corpo.acao === 'fechar') return fechar(false);
        return abrir({ textoInicial: corpo.texto || '',
          selecionado: !!corpo.selecionado, deCampo: true,
          modo: corpo.modo || 'texto' });
      case '/api/teclado-app':           // sobre jogo/app pelo Guide
        if (corpo.texto !== undefined && !aberto) {
          // coleta já confirmada na shell: digita a string e envia
          sendCmd('type|' + Buffer.from(String(corpo.texto), 'utf8').toString('base64'));
          if (corpo.enviar) sendCmd('key|enter');
          return { ok: true };
        }
        return abrir({ coleta: !!corpo.coleta, modo: corpo.modo || 'texto',
          titulo: corpo.titulo, sub: corpo.sub });
      case '/api/teclado-universal':     // Guia+X / L3+R3
        return aberto ? fechar(false) : abrir({});
      default:
        return { ok: false, codigo: 'rota-desconhecida', rota: caminho,
          erro: 'rota desconhecida: ' + caminho };
    }
  }

  function registrarIpc() {
    if (!ipcMain) return;
    ipcMain.handle('teclado:digitar', (_e, t) => digitar(t));
    ipcMain.handle('teclado:apagar', (_e, n) => apagar(n || 1));
    ipcMain.handle('teclado:apagar-tudo', () => apagarTudo());
    ipcMain.handle('teclado:especial', (_e, nome) => teclaEspecial(nome));
    ipcMain.handle('teclado:fechar', (_e, enviar) => fechar(!!enviar));
  }

  // Botões do ajudante (controle isolado) p/ a janela do teclado:
  // apertar E soltar (segurar X apaga contínuo, cruzinha repete).
  function enviarPad(botao, apertado) {
    if (!aberto || !win || win.isDestroyed()) return false;
    win.webContents.send('teclado:pad', botao, !!apertado);
    return true;
  }

  return { abrir, fechar, digitar, apagar, apagarTudo, teclaEspecial, janela: () => win,
    rota, registrarIpc, isolamento, enviarPad,
    estado: () => ({ aberto, aoVivo, coleta, fechadoEm,
      isolamento: isolamento.estado() }) };
}

module.exports = { criarTecladoMain, criarIsolamento };
