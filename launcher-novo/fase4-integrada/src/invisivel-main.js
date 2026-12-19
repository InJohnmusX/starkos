'use strict';
/*
 * Fase 4 — "Windows invisível", lado main/Electron (Claude).
 *
 * Sobe e vigia o StarkOSInvisivel.exe (separado do ajudante do
 * controle: se um cair, o outro segue). Ele esconde barra de tarefas,
 * avisos, Game Bar, área de trabalho e cuida do foco; guarda os
 * originais num arquivo antes de mudar e devolve tudo ao sair.
 *
 * Regras:
 *  - nunca mata o Explorer, nunca desliga o UAC;
 *  - ajudante travou/morreu: religa com espera crescente, no máximo
 *    5 por hora (mesmo teto do vigia do 1.42.7). O novo HERDA os
 *    originais pelo arquivo — nunca grava o "escondido" como original;
 *  - desistiu de religar (teto): roda "--restaurar" para o João não
 *    ficar sem barra de tarefas no Windows;
 *  - atualização/reinício: chame atualizar() ANTES de sair; o ajudante
 *    segura tudo escondido até o launcher novo assumir.
 *
 * Tudo injetável (spawn, relógio) p/ provar em simulação aqui; o que
 * só o Windows prova fica "a testar" no RELATORIO-FASE4.md.
 */
const { validarComando, analisarEvento } = require('./invisivel-protocolo');

const PING_MS = 2000;
const MORTO_MS = 8000;
const MAX_RELIGADAS_HORA = 5;
const ESPERA_RELIGAR_MS = [1000, 3000, 10000, 30000, 60000];

class InvisivelMain {
  constructor(deps = {}) {
    this.spawn = deps.spawn;
    this.exe = deps.exe || '';
    this.pidLauncher = deps.pidLauncher || 0;
    this.hwndCasa = deps.hwndCasa || '0';   // string: hwnd 64 bits
    this.pastaEstado = deps.pastaEstado || '';
    this.meusPids = deps.meusPids || [];
    this.plataforma = deps.plataforma || process.platform;
    this.agora = deps.agora || (() => Date.now());
    this.agendar = deps.agendar || ((fn, ms) => setTimeout(fn, ms));
    this.cancelar = deps.cancelar || (t => clearTimeout(t));
    this.log = deps.log || (() => {});
    this.aoEvento = deps.aoEvento || (() => {});
    this.spawnElevado = deps.spawnElevado || null; // (exe,args)=>proc RunAs
    this.lerUacAtual = deps.lerUacAtual || null;   // ()=>0|1|null (HKLM, leitura livre)
    this._uacMudou = false;
    this.proc = null;
    this.pronto = false;
    this.querLigado = false;
    this.parando = false;
    this.ultimoSinal = 0;
    this.religadas = [];
    this.estado = { ligado: false, barra: null, avisos: null, foco: null, gamebar: null };
    this._buf = '';
    this._ping = null;
    this._religar = null;
    this._pendentes = [];   // comandos antes do PRONTO
    this._appAtual = null;  // {pid, categoria} p/ reenviar se religar
  }

  /* ---------- ciclo de vida ---------- */
  iniciar() {
    if (this.proc) return { ok: true, codigo: 'ja-rodando' }; // nunca 2 ajudantes
    this._atualizando = false;
    if (this.plataforma !== 'win32') return { ok: false, codigo: 'fora-do-windows' };
    if (!this.spawn || !this.exe) return { ok: false, codigo: 'sem-ajudante' };
    if (!/^\d+$/.test(String(this.hwndCasa)) || String(this.hwndCasa) === '0') {
      return { ok: false, codigo: 'sem-janela-da-home' };
    }
    this.parando = false;
    this.querLigado = true;
    return this._subir();
  }

  _subir() {
    const args = [String(this.pidLauncher), String(this.hwndCasa)];
    if (this.pastaEstado) args.push(this.pastaEstado);
    let p;
    try {
      p = this.spawn(this.exe, args);
    } catch (e) {
      this.log('invisivel: não subiu: ' + e.message);
      this._agendarReligar('spawn-falhou');
      return { ok: false, codigo: 'spawn-falhou' };
    }
    this.proc = p;
    this.pronto = false;
    this.ultimoSinal = this.agora();
    if (p.stdout) p.stdout.on('data', d => this._dados(p, d));
    p.on('exit', code => this._saiu(p, code));
    p.on('error', e => this.log('invisivel: erro do processo: ' + e.message));
    this._agendarPing();
    return { ok: true };
  }

  _dados(p, d) {
    if (p !== this.proc) return;
    this._buf += String(d);
    let i;
    while ((i = this._buf.indexOf('\n')) >= 0) {
      const linha = this._buf.slice(0, i); this._buf = this._buf.slice(i + 1);
      this._linha(linha);
    }
  }

  _linha(linha) {
    const ev = analisarEvento(linha);
    if (!ev) return;
    this.ultimoSinal = this.agora();
    if (ev.tipo === 'pronto') {
      this.pronto = true;
      for (const pid of this.meusPids) this._escrever('meu|' + pid);
      if (this.querLigado) this._escrever('ligar');
      // Religada com jogo/app aberto: o ajudante novo não sabe dele.
      if (this._appAtual) this._escrever('app|' + this._appAtual.pid + '|' + this._appAtual.categoria);
      const fila = this._pendentes; this._pendentes = [];
      for (const c of fila) this._escrever(c);
    } else if (ev.tipo === 'estado') {
      this.estado = { ligado: true, barra: ev.barra, avisos: ev.avisos, foco: ev.foco, gamebar: ev.gamebar };
      if (ev.foco === 'falhou') this.log('invisivel: Assistente de foco não mudou; avisos seguram só pelo ToastEnabled');
    } else if (ev.tipo === 'app') {
      this._appAtual = { pid: ev.pid, categoria: ev.categoria === 'jogo' ? 'jogo' : 'app' };
    } else if (ev.tipo === 'fechou') {
      this._appAtual = null;
    } else if (ev.tipo === 'restaurado') {
      this.estado = { ligado: false, barra: null, avisos: null, foco: null, gamebar: null };
    } else if (ev.tipo === 'log' || ev.tipo === 'erro') {
      this.log('invisivel: ' + ev.texto);
    }
    if (ev.tipo !== 'vivo' && ev.tipo !== 'log') { try { this.aoEvento(ev); } catch (e) { this.log('invisivel: aoEvento falhou: ' + e.message); } }
  }

  _escrever(c) {
    const ok = validarComando(c);
    if (!ok) { this.log('invisivel: comando recusado: ' + c); return false; }
    if (!this.proc || !this.pronto) {
      if (c !== 'ping') { this._pendentes.push(ok); if (this._pendentes.length > 20) this._pendentes.shift(); }
      return 'enfileirado';
    }
    try { this.proc.stdin.write(ok + '\n'); return true; } catch (e) { return false; }
  }

  _agendarPing() {
    if (this._ping) this.cancelar(this._ping);
    this._ping = this.agendar(() => {
      this._ping = null;
      if (!this.proc || this.parando) return;
      if (this.agora() - this.ultimoSinal > MORTO_MS) {
        this.log('invisivel: sem sinal há ' + MORTO_MS + ' ms: religando');
        const p = this.proc; this.proc = null;
        try { p.kill(); } catch (e) {}
        this._agendarReligar('travou');
        return;
      }
      this._escrever('ping');
      this._agendarPing();
    }, PING_MS);
  }

  _saiu(p, code) {
    if (p !== this.proc) return;
    this.proc = null; this.pronto = false;
    if (this.parando || !this.querLigado || this._atualizando) return;
    this.log('invisivel: saiu (código ' + code + ')');
    this._agendarReligar('saiu');
  }

  _agendarReligar(motivo) {
    if (this.parando || this._religar) return;
    const agora = this.agora();
    this.religadas = this.religadas.filter(t => agora - t < 3600000);
    if (this.religadas.length >= MAX_RELIGADAS_HORA) {
      this.log('invisivel: ' + MAX_RELIGADAS_HORA + ' religadas em 1 h: desisto e restauro o Windows normal');
      this.querLigado = false;
      this.restaurarEmergencia();
      this.aoEvento({ tipo: 'desistiu', motivo });
      return;
    }
    const espera = ESPERA_RELIGAR_MS[Math.min(this.religadas.length, ESPERA_RELIGAR_MS.length - 1)];
    this.religadas.push(agora);
    this._religar = this.agendar(() => { this._religar = null; if (!this.parando) this._subir(); }, espera);
  }

  /* ---------- o que o resto do launcher chama ---------- */
  // App/jogo aberto direto pelo StarkOS (pid do processo que abre).
  abrirApp(pid, tipo = 'app') { return this._escrever('app|' + pid + '|' + tipo); }
  // Abriu pela Steam/Epic (outro processo): a próxima janela de fora é ele.
  esperarApp(segundos = 60, tipo = 'jogo') { return this._escrever('espera|' + segundos + '|' + tipo); }
  voltar() { this._appAtual = null; return this._escrever('voltar'); }
  trocarCasa(hwnd) { if (!/^\d+$/.test(String(hwnd)) || String(hwnd) === '0') return false; this.hwndCasa = String(hwnd); return this._escrever('casa|' + hwnd); }
  teclaWindows(segurar) { return this._escrever('tecla_win|' + (segurar ? 'on' : 'off')); }
  // Guide/teclado abertos: árbitro — invisível não puxa home/jogo por cima.
  overlay(hwnd) { return this._escrever('overlay|' + (hwnd || 0)); }
  /* Sim/Não clicável (decisão do João, igual 1.42.7): HKLM só com
   * elevação. Se já está 0 (ex.: 1.42.7 deixou), não pede admin à toa
   * nem finge que mudou. Se mudou, parar() restaura o original. */
  uacNormal() {
    if (this.plataforma !== 'win32' || !this.exe) return { ok: false, codigo: 'fora-do-windows' };
    try { if (this.lerUacAtual && this.lerUacAtual() === 0) return { ok: true, codigo: 'ja-era-0' }; } catch (e) {}
    if (!this.spawnElevado) return { ok: false, codigo: 'sem-elevacao' };
    try {
      this.spawnElevado(this.exe, ['--uac-normal', this.pastaEstado]);
      this._uacMudou = true;
      return { ok: true, codigo: 'elevado-pedido' };
    } catch (e) { this.log('invisivel: uac-normal falhou: ' + e.message); return { ok: false, codigo: 'elevacao-falhou' }; }
  }
  uacRestaurar() {
    if (!this._uacMudou || !this.spawnElevado) return { ok: true, codigo: 'nada-a-restaurar' };
    try { this.spawnElevado(this.exe, ['--uac-restaurar', this.pastaEstado]); this._uacMudou = false; return { ok: true }; }
    catch (e) { return { ok: false, codigo: 'elevacao-falhou' }; }
  }
  // ANTES de app.relaunch()/instalar atualização: não restaura no meio.
  atualizar(segundos = 60) {
    const ok = this._escrever('segurar|' + segundos);
    // O launcher está indo embora: se o ajudante sair (assumido pelo
    // novo), este lado NÃO religa outro por cima.
    if (ok) this._atualizando = true; // true ou 'enfileirado'
    return ok;
  }

  // Voltar pro Windows normal (Ajustes, desligar o StarkOS, sair).
  parar() {
    this._pendentes = [];
    this.uacRestaurar(); // original do HKLM de volta ao sair pro Windows
    this.querLigado = false;
    this.parando = true;
    if (this._ping) { this.cancelar(this._ping); this._ping = null; }
    if (this._religar) { this.cancelar(this._religar); this._religar = null; }
    if (this.proc && this.pronto) {
      this._escrever('sair');
      return { ok: true };
    }
    // Sem ajudante respondendo: restaura pelo arquivo.
    if (this.proc) { try { this.proc.kill(); } catch (e) {} this.proc = null; }
    this.restaurarEmergencia();
    return { ok: true, codigo: 'restaurado-pelo-arquivo' };
  }

  restaurarEmergencia() {
    if (this.plataforma !== 'win32' || !this.spawn || !this.exe) return false;
    try {
      const args = ['--restaurar'];
      if (this.pastaEstado) args.push(this.pastaEstado);
      const p = this.spawn(this.exe, args);
      if (p && p.on) p.on('error', e => this.log('invisivel: --restaurar erro: ' + e.message));
      return true;
    } catch (e) {
      this.log('invisivel: --restaurar falhou: ' + e.message);
      return false;
    }
  }

  situacao() {
    return { ...this.estado, rodando: !!(this.proc && this.pronto), religadasNaHora: this.religadas.length };
  }
}

module.exports = { InvisivelMain, PING_MS, MORTO_MS, MAX_RELIGADAS_HORA };
