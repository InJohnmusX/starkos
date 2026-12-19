'use strict';
/*
 * Gerente do ajudante nativo + Cursor (lado main/Electron).
 *
 * Responsabilidades desta mão:
 *  - subir/vigiar o ajudante (StarkOSNovoAjudante.exe, caminho
 *    estável p/ whitelist do HidHide), com watchdog e religada com
 *    espera crescente e teto — nunca loop martelando;
 *  - Cursor manual com estado VERDADEIRO: "ligado" só depois da
 *    confirmação (ack) do ajudante; sem ack, badge não mente;
 *    ajudante morreu = Cursor desligado de verdade (ninguém injeta
 *    mouse) e ele NUNCA religa sozinho na religada — só o João,
 *    de novo, pela Guide;
 *  - seta própria (janelinha 44×44 que não rouba foco e o clique
 *    atravessa), aparece/estaciona/some conforme o estado real;
 *  - pausa da interface durante o jogo: app/jogo externo em
 *    primeiro plano => home escondida e renderizador em segundo
 *    plano (sem animação/trailer competindo com o jogo no
 *    i5-6500/RX 580); Guide abre por cima sem acordar a home;
 *  - foco de janela pelo ajudante (front|<hwnd>) e cloak do
 *    HidHide ligado só com Guide/teclado abertos (gancho p/ o
 *    módulo do HidHide; whitelist validada no protocolo).
 *
 * Tudo injetável (spawn, relógio, janelas) p/ provar em simulação
 * aqui; o que só o PC Windows prova fica "a testar" no relatório.
 */
const { CursorCore, posicaoSeta } = require('./cursor-core');
const { validarComando, analisarEvento, validarWhitelist } = require('./ajudante-protocolo');

const ACK_TIMEOUT_MS = 1500;
const PING_MS = 1000;
const MORTO_MS = 6000;          // sem VIVO/evento: ajudante travou
const MAX_RELIGADAS_HORA = 5;   // mesmo teto anti-loop do vigia atual

class AjudanteMain {
  constructor(deps = {}) {
    this.spawn = deps.spawn;                 // (exe, args) -> proc
    this.exeAjudante = deps.exeAjudante || '';
    this.exeApp = deps.exeApp || '';
    this.argsAjudante = deps.argsAjudante || [];
    this.agora = deps.agora || (() => Date.now());
    this.agendar = deps.agendar || ((fn, ms) => setTimeout(fn, ms));
    this.cancelar = deps.cancelar || (t => clearTimeout(t));
    this.log = deps.log || (() => {});
    this.aoEvento = deps.aoEvento || (() => {});   // guide/pad/frente...
    this.aoEstadoCursor = deps.aoEstadoCursor || (() => {});
    this.cloakWant = deps.cloakWant || (() => {}); // HidHide (outra mão)
    this.pausarInterface = deps.pausarInterface || (() => {});
    this.retomarInterface = deps.retomarInterface || (() => {});
    this.seta = deps.seta || null;           // controle da janelinha

    this.core = new CursorCore();
    this.proc = null;
    this.pronto = false;
    this.ultimoSinal = 0;
    this.religadas = [];                     // timestamps (1 h)
    this.parando = false;
    this.guideAberta = false;
    this.tecladoAberto = false;
    this.interfacePausada = false;
    this.frenteExterna = false;
    this._ackPendente = null;                // {esperado, resolve, timer}
    this._buffer = '';
    this._pingTimer = null;
    this._religarTimer = null;
  }

  /* ---------- ciclo de vida do ajudante ---------- */

  iniciar() {
    const wl = validarWhitelist([this.exeAjudante, this.exeApp].filter(Boolean));
    if (!wl.ok) {
      this.log('ajudante: whitelist recusada: ' + wl.erros.join('; '));
      return { ok: false, codigo: 'whitelist-recusada', erros: wl.erros };
    }
    for (const a of wl.avisos) this.log('ajudante: aviso: ' + a);
    this.parando = false;
    return this._subir();
  }

  _subir() {
    if (this.proc) return { ok: true, jaRodando: true };
    if (typeof this.spawn !== 'function' || !this.exeAjudante) {
      return { ok: false, codigo: 'ajudante-nao-ligado',
        erro: 'ajudante nativo ainda não ligado nesta fase' };
    }
    let proc;
    try {
      proc = this.spawn(this.exeAjudante, this.argsAjudante);
    } catch (e) {
      return { ok: false, codigo: 'ajudante-nao-subiu', erro: String(e && e.message || e) };
    }
    this.proc = proc;
    this.pronto = false;
    this.ultimoSinal = this.agora();
    this._buffer = '';
    if (proc.stdout && proc.stdout.on) {
      proc.stdout.on('data', d => this._receber(String(d)));
    }
    if (proc.on) {
      proc.on('exit', (codigo) => this._morreu(codigo));
      proc.on('error', () => this._morreu(-1));
    }
    this._agendarPing();
    return { ok: true };
  }

  parar() {
    this.parando = true;
    this._enviar('sair');
    if (this._pingTimer) this.cancelar(this._pingTimer);
    if (this._religarTimer) this.cancelar(this._religarTimer);
    // Encerrar o app com Guide/teclado abertos não deixa cloak preso.
    this.cloakWant(false);
    this._cursorDesligadoDeVerdade('app fechando');
    if (this.proc && this.proc.kill) {
      const p = this.proc;
      this.agendar(() => { try { p.kill(); } catch (e) { /* já saiu */ } }, 800);
    }
    this.proc = null;
    this.pronto = false;
  }

  _morreu(codigo) {
    const eraNosso = !!this.proc;
    this.proc = null;
    this.pronto = false;
    if (this._pingTimer) this.cancelar(this._pingTimer);
    if (!eraNosso) return;
    // Sem ajudante ninguém injeta mouse: desligado é a verdade.
    // E ele não religa sozinho quando o ajudante voltar (manual!).
    this._cursorDesligadoDeVerdade('ajudante encerrou (' + codigo + ')');
    this.aoEvento({ tipo: 'ajudante-morreu', codigo });
    if (this.parando) return;
    const agora = this.agora();
    this.religadas = this.religadas.filter(t => agora - t < 3600000);
    if (this.religadas.length >= MAX_RELIGADAS_HORA) {
      this.log('ajudante: teto de religadas atingido, não religa mais nesta hora');
      this.aoEvento({ tipo: 'ajudante-desistiu' });
      return;
    }
    const espera = Math.min(30000, 1000 * Math.pow(2, this.religadas.length));
    this.religadas.push(agora);
    this._religarTimer = this.agendar(() => {
      if (!this.parando) {
        const r = this._subir();
        if (r.ok) this.aoEvento({ tipo: 'ajudante-reiniciou' });
      }
    }, espera);
  }

  _agendarPing() {
    if (this._pingTimer) this.cancelar(this._pingTimer);
    this._pingTimer = this.agendar(() => {
      if (!this.proc || this.parando) return;
      if (this.agora() - this.ultimoSinal > MORTO_MS) {
        this.log('ajudante: sem sinal há ' + MORTO_MS + ' ms, encerrando p/ religar');
        const p = this.proc;
        this.proc = null; // _morreu via exit; se não sair, kill resolve
        try { p.kill(); } catch (e) { /* ignore */ }
        this._morreu('watchdog');
        return;
      }
      this._enviar('ping');
      this._agendarPing();
    }, PING_MS);
  }

  /* ---------- protocolo ---------- */

  _enviar(linha) {
    const cmd = validarComando(linha);
    if (!cmd) { this.log('ajudante: comando fora da lista fechada recusado: ' + linha); return false; }
    if (!this.proc || !this.proc.stdin || !this.proc.stdin.write) return false;
    try { this.proc.stdin.write(cmd + '\n'); return true; } catch (e) { return false; }
  }

  /* Porta do teclado (sendCmd): mesma lista fechada do protocolo;
   * comando fora dela é recusado aqui, nunca chega ao ajudante. */
  enviarComando(linha) { return this._enviar(linha); }

  _receber(texto) {
    this._buffer += texto;
    let i;
    while ((i = this._buffer.indexOf('\n')) >= 0) {
      const linha = this._buffer.slice(0, i);
      this._buffer = this._buffer.slice(i + 1);
      const ev = analisarEvento(linha);
      if (!ev) continue;
      this.ultimoSinal = this.agora();
      this._tratar(ev);
    }
  }

  _tratar(ev) {
    switch (ev.tipo) {
      case 'pronto':
        this.pronto = true;
        // Ajudante novo nasce com Cursor DESLIGADO. Se a Guide ou o
        // teclado estavam abertos, re-sincroniza só a suspensão —
        // nunca religa o Cursor por conta própria.
        if (this.guideAberta) this._enviar('overlay|on');
        if (this.tecladoAberto) this._enviar('kbd|on');
        break;
      case 'vivo':
        break;
      case 'cursor-ack':
        if (this._ackPendente && this._ackPendente.esperado === ev.ativo) {
          const p = this._ackPendente;
          this._ackPendente = null;
          this.cancelar(p.timer);
          p.resolve(true);
        }
        break;
      case 'emu':
        this._atualizarSeta();
        break;
      case 'controle':
        this.core.definirConectado(ev.conectado);
        this._publicarEstado();
        break;
      case 'frente':
        this._frenteMudou(ev);
        this.aoEvento(ev);
        break;
      default:
        this.aoEvento(ev);
    }
  }

  _esperarAck(ativo) {
    return new Promise(resolve => {
      if (this._ackPendente) {
        this.cancelar(this._ackPendente.timer);
        this._ackPendente.resolve(false);
      }
      const timer = this.agendar(() => {
        if (this._ackPendente && this._ackPendente.timer === timer) {
          this._ackPendente = null;
        }
        resolve(false);
      }, ACK_TIMEOUT_MS);
      this._ackPendente = { esperado: ativo, resolve, timer };
    });
  }

  /* ---------- Cursor (manual, estado verdadeiro) ---------- */

  async ligarCursor(origem) {
    const r = this.core.ligar(origem);
    if (!r.ok) return r;                       // auto/app/stream: recusa
    if (!this.proc || !this.pronto) {
      this.core.desligar();
      return { ok: false, codigo: 'ajudante-fora',
        erro: 'o ajudante do controle não está rodando; Cursor continua desligado',
        ...this.core.estado() };
    }
    const ack = this._esperarAck(true);
    this._enviar('cursor|on');
    if (!(await ack)) {
      // Sem confirmação, não dizemos "ligado": volta p/ desligado e
      // manda desligar no ajudante p/ os dois lados concordarem.
      this._enviar('cursor|off');
      this.core.desligar();
      this._publicarEstado();
      return { ok: false, codigo: 'cursor-sem-confirmacao',
        erro: 'o ajudante não confirmou o Cursor; ele continua desligado',
        ...this.core.estado() };
    }
    if (this.guideAberta) this.core.suspender('guide');
    else if (this.tecladoAberto) this.core.suspender('teclado');
    this._publicarEstado();
    return { ok: true, ...this.core.estado() };
  }

  async desligarCursor() {
    this.core.desligar();
    this._publicarEstado();                    // seta some já, sem esperar
    if (!this.proc) return { ok: true, ...this.core.estado() };
    const ack = this._esperarAck(false);
    this._enviar('cursor|off');
    const confirmado = await ack;
    if (!confirmado) {
      // Ajudante não confirmou: para não mentir nem deixar mouse
      // vazando, encerra o ajudante (watchdog religa, Cursor off).
      this.log('ajudante: desligar Cursor sem confirmação; encerrando ajudante');
      const p = this.proc;
      this.proc = null;
      try { p.kill(); } catch (e) { /* ignore */ }
      this._morreu('cursor-off-sem-ack');
    }
    return { ok: true, confirmado, ...this.core.estado() };
  }

  _cursorDesligadoDeVerdade(motivo) {
    if (this.core.ativo) this.log('cursor: desligado de verdade (' + motivo + ')');
    this.core.desligar();
    this._publicarEstado();
  }

  estadoCursor() { return this.core.estado(); }

  /* Rota da shell 1.5.1: POST /api/cursor {acao, manual:true}.
   * Sem manual:true não liga — é a trava contra origem automática
   * vinda de qualquer tela/app. */
  async rotaCursor(dados) {
    const acao = dados && dados.acao;
    if (acao === 'ligar') {
      if (!dados || dados.manual !== true) {
        return { ok: false, codigo: 'cursor-so-manual',
          erro: 'Cursor só liga manualmente pela Guide', ...this.core.estado() };
      }
      return this.ligarCursor('manual');
    }
    if (acao === 'desligar') return this.desligarCursor();
    return { ok: true, ...this.core.estado() };  // leitura do estado
  }

  /* ---------- Guide/teclado: suspensão + cloak ---------- */

  definirGuideAberta(aberta) {
    this.guideAberta = !!aberta;
    this._enviar(aberta ? 'overlay|on' : 'overlay|off');
    if (aberta) this.core.suspender('guide');
    else if (!this.tecladoAberto) this.core.retomar('guide');
    else this.core.suspender('teclado');
    this._atualizarCloak();
    this._publicarEstado();
  }

  definirTecladoAberto(aberto) {
    this.tecladoAberto = !!aberto;
    this._enviar(aberto ? 'kbd|on' : 'kbd|off');
    if (aberto) this.core.suspender('teclado');
    else if (!this.guideAberta) this.core.retomar('teclado');
    else this.core.suspender('guide');
    this._atualizarCloak();
    this._publicarEstado();
  }

  /* Cloak do HidHide só com Guide/teclado abertos (provado): no
   * jogo, o controle é do jogo; na Guide/teclado, só o ajudante
   * enxerga. Cursor ligado sozinho NÃO liga cloak (ele precisa
   * injetar mouse no app, e o jogo continua vendo o controle —
   * é o comportamento que o João ligou de propósito). */
  _atualizarCloak() {
    this.cloakWant(this.guideAberta || this.tecladoAberto);
  }

  /* ---------- foco e pausa da interface ---------- */

  pedirFoco(hwnd) {
    return this._enviar('front|' + String(hwnd));
  }

  /* Estacionar a seta fora da tela no centro controlado: move o
   * cursor do Windows junto, senão a seta desenhada mentiria sobre
   * onde o clique cai. */
  estacionarCursor(ponto) {
    if (!ponto) return false;
    this.core.estacionar(ponto.x, ponto.y);
    return this._enviar('estacionar|' + Math.round(ponto.x) + '|' + Math.round(ponto.y));
  }

  _frenteMudou(ev) {
    const externa = !ev.meu;
    if (externa === this.frenteExterna) {
      // segue externa: interface continua pausada, sem piscar
      return;
    }
    this.frenteExterna = externa;
    if (externa && !this.interfacePausada) {
      this.interfacePausada = true;
      this.pausarInterface(ev);   // home some e dorme durante o jogo
    } else if (!externa && this.interfacePausada) {
      this.interfacePausada = false;
      this.retomarInterface(ev);
    }
  }

  /* ---------- seta própria ---------- */

  _publicarEstado() {
    this._atualizarSeta();
    this.aoEstadoCursor(this.core.estado());
  }

  _atualizarSeta() {
    if (!this.seta) return;
    if (this.core.setaVisivel) this.seta.mostrar(this.core.posicaoEstacionada);
    else this.seta.esconder();
  }
}

/*
 * Janelinha da seta no Electron (mesma receita provada do launcher
 * atual): 44×44 transparente, sem foco, clique atravessa,
 * alwaysOnTop 'screen-saver', showInactive (nunca rouba o foco do
 * jogo). Segue a posição real do cursor a cada 16 ms só quando
 * visível; escondida = timer parado (não compete com o jogo).
 * Ao mostrar, estaciona: posição lembrada dentro da tela, senão
 * centro controlado — e pede ao ajudante p/ pôr o cursor do
 * Windows lá (gancho moverCursor, opcional).
 */
function criarSetaElectron({ BrowserWindow, screen, arquivoHtml, moverCursor }) {
  let win = null;
  let timer = null;
  let ultimaChave = '';
  function garantir() {
    if (win && !win.isDestroyed()) return win;
    win = new BrowserWindow({
      width: 44, height: 44, show: false, frame: false,
      transparent: true, resizable: false, movable: false,
      focusable: false, skipTaskbar: true, alwaysOnTop: true,
      hasShadow: false, backgroundColor: '#00000000',
      webPreferences: { backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    win.setMenu(null);
    win.loadFile(arquivoHtml);
    win.on('closed', () => { win = null; pararTimer(); });
    return win;
  }
  function pararTimer() {
    if (timer) { clearInterval(timer); timer = null; }
  }
  function seguir() {
    if (!win || win.isDestroyed()) return;
    try {
      const p = screen.getCursorScreenPoint();
      const area = screen.getDisplayNearestPoint(p).bounds;
      const { janela } = posicaoSeta(p, area);
      const chave = janela.x + ',' + janela.y;
      if (chave !== ultimaChave) {
        ultimaChave = chave;
        win.setPosition(janela.x, janela.y);
      }
    } catch (e) { /* tela trocando de modo: próximo tick acerta */ }
  }
  return {
    mostrar(posicaoEstacionada) {
      const w = garantir();
      try {
        const atual = screen.getCursorScreenPoint();
        const area = screen.getDisplayNearestPoint(
          posicaoEstacionada || atual).bounds;
        const alvo = posicaoSeta(posicaoEstacionada || atual, area);
        if (alvo.estacionada && moverCursor) moverCursor(alvo.cursor);
        w.setPosition(alvo.janela.x, alvo.janela.y);
        ultimaChave = alvo.janela.x + ',' + alvo.janela.y;
      } catch (e) { /* segue e mostra onde der */ }
      if (!w.isVisible()) w.showInactive();
      seguir();
      if (!timer) timer = setInterval(seguir, 16);
    },
    esconder() {
      pararTimer();
      ultimaChave = '';
      if (win && !win.isDestroyed() && win.isVisible()) win.hide();
    },
    destruir() {
      pararTimer();
      if (win && !win.isDestroyed()) win.close();
      win = null;
    },
  };
}

module.exports = { AjudanteMain, criarSetaElectron,
  ACK_TIMEOUT_MS, PING_MS, MORTO_MS, MAX_RELIGADAS_HORA };
