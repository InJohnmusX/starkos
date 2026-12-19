'use strict';
/*
 * Guide estilo PS5 (Fase 2, mão-guide) — núcleo + serviços do backend.
 *
 * Visual/comportamento da tela já vêm da shell 1.5.1 (dock inferior,
 * ícones desenhados, foco com nome acima, sem faixa preta, notícias
 * no bloco grande, personalizar blocos). Aqui fica o que a Fase 1
 * deixou "em breve": gesto do botão do meio, estado da Guide,
 * notícias de jogos em pt-BR, notificações locais, rede/Bluetooth/
 * energia do Windows e a interface com o ajudante nativo (volume,
 * microfone, bateria, fechar jogo, isolamento — mão do ajudante;
 * sem ele, resposta honesta, nunca sucesso fingido).
 *
 * Limite honesto: overlay sem piscar só em jogo borderless;
 * fullscreen exclusivo troca de modo (não injetamos overlay em jogo).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

/* Áreas da dock, na ordem pedida (Fase 2). Amigos/Captura da 1.5.1
 * moram dentro de Transmissão (party/convidar/capturar/galeria). */
const AREAS = [
  { id: 'inicio', rotulo: 'Início' },
  { id: 'alternador', rotulo: 'Alternador' },
  { id: 'notificacoes', rotulo: 'Notificações' },
  { id: 'downloads', rotulo: 'Downloads' },
  { id: 'musica', rotulo: 'Música' },
  { id: 'som', rotulo: 'Som' },
  { id: 'microfone', rotulo: 'Microfone' },
  { id: 'acessorios', rotulo: 'Acessórios' },
  { id: 'perfil', rotulo: 'Perfil' },
  { id: 'rede', rotulo: 'Rede' },
  { id: 'transmissao', rotulo: 'Transmissão' },
  { id: 'acessibilidade', rotulo: 'Acessibilidade' },
  { id: 'energia', rotulo: 'Energia' },
  { id: 'cursor', rotulo: 'Cursor' },
];
const AREA_IDS = AREAS.map(a => a.id);
const SEGURAR_HOME_MS = 1000; // segurar ~1s = home (pedido Fase 2)
const JANELA_DUPLO_MS = 450; // duplo com PiP alterna foco jogo<->PiP

/* ---------- gesto do botão do meio (espelho da shell) ---------- */
function decidirToque(o = {}) {
  if ((o.duracaoMs || 0) >= SEGURAR_HOME_MS) return 'home';
  if (o.pipAberto && (o.desdeUltimoCurtoMs ?? 1e9) <= JANELA_DUPLO_MS) return 'duplo';
  if (o.pipAberto) return 'aguardar';
  return 'curto';
}

/*
 * Máquina do gesto p/ o main/ajudante: desceu/subiu de qualquer fonte
 * (XInput do ajudante, Gamepad API, tecla) viram UM gesto só.
 * Emite: 'curto' (abre/fecha Guide), 'home' (segurou ~1s),
 * 'duplo' (PiP). Curto com PiP aguarda a janela do duplo.
 */
class MaquinaGesto {
  constructor(op = {}) {
    this.aoGesto = op.aoGesto || (() => {});
    this.pipAberto = op.pipAberto || (() => false);
    this.agora = op.agora || (() => Date.now());
    this._set = op.setTimeout || setTimeout;
    this._clear = op.clearTimeout || clearTimeout;
    this.desceuEm = null; this.segurou = false;
    this.ultimoCurto = 0; this.ultimoHome = 0;
    this.timerSegurar = null; this.timerCurto = null;
  }
  desceu() {
    if (this.desceuEm !== null) return; // outra fonte: ignora
    this.desceuEm = this.agora(); this.segurou = false;
    this._clear(this.timerSegurar);
    this.timerSegurar = this._set(() => {
      if (this.desceuEm === null) return;
      this.segurou = true;
      this._clear(this.timerCurto);
      this._home();
    }, SEGURAR_HOME_MS);
  }
  subiu() {
    if (this.desceuEm === null) return;
    const dur = this.agora() - this.desceuEm;
    this.desceuEm = null;
    this._clear(this.timerSegurar);
    if (this.segurou) { this.segurou = false; return; }
    const gesto = decidirToque({
      duracaoMs: dur,
      desdeUltimoCurtoMs: this.agora() - this.ultimoCurto,
      pipAberto: !!this.pipAberto(),
    });
    if (gesto === 'home') return this._home();
    if (gesto === 'duplo') {
      this._clear(this.timerCurto); this.ultimoCurto = 0;
      return this.aoGesto('duplo');
    }
    this.ultimoCurto = this.agora();
    if (gesto === 'aguardar') {
      this._clear(this.timerCurto);
      this.timerCurto = this._set(() => this.aoGesto('curto'),
        JANELA_DUPLO_MS - 80);
      return;
    }
    this.aoGesto('curto');
  }
  _home() {
    const agora = this.agora();
    if (agora - this.ultimoHome < 1000) return; // dedupe fontes
    this.ultimoHome = agora;
    this.aoGesto('home');
  }
  destruir() { this._clear(this.timerSegurar); this._clear(this.timerCurto); }
}

/* ---------- personalizar blocos (prefs) ---------- */
function normalizarPrefs(p) {
  p = (p && typeof p === 'object') ? p : {};
  // Migração 1.5.1: amigos/captura viram transmissao (na posição do
  // primeiro deles); ids desconhecidos saem.
  const bruto = (Array.isArray(p.ordem) ? p.ordem : [])
    .map(id => (id === 'amigos' || id === 'captura') ? 'transmissao' : id);
  const ordem = [...new Set(bruto.filter(id => AREA_IDS.includes(id)))];
  AREA_IDS.forEach((id, i) => {
    if (ordem.includes(id)) return;
    const vizinho = i > 0 ? ordem.indexOf(AREA_IDS[i - 1]) : -1;
    if (vizinho >= 0) ordem.splice(vizinho + 1, 0, id); else ordem.push(id);
  });
  let ocultos = [...new Set((Array.isArray(p.ocultos) ? p.ocultos : [])
    .map(id => (id === 'amigos' || id === 'captura') ? 'transmissao' : id)
    .filter(id => AREA_IDS.includes(id)))];
  if (ocultos.length >= ordem.length) ocultos = ocultos.filter(id => id !== ordem[0]);
  const ac = (p.acessibilidade && typeof p.acessibilidade === 'object')
    ? p.acessibilidade : {};
  return {
    ordem, ocultos,
    acessibilidade: {
      reduzir_movimento: ac.reduzir_movimento === true,
      texto_grande: ac.texto_grande === true,
    },
  };
}

/* ---------- notícias de jogos em pt-BR ---------- */
const PT = /\b(de|da|do|das|dos|em|no|na|nos|nas|para|com|sem|que|uma|um|os|as|ao|à|já|não|mais|novo|nova|novos|novas|atualização|jogo|jogos|agora|também|você|seu|sua|chegou|disponível|correção|melhorias|evento|temporada)\b/gi;
const EN = /\b(the|and|with|for|from|this|that|new|update|now|available|fix|fixes|improvements|event|season|patch|notes|players|game|games|your|you|are|has|have|will)\b/gi;
function ehPortugues(texto) {
  const t = String(texto || '');
  if (!t.trim()) return false;
  const pt = (t.match(PT) || []).length + (t.match(/[ãõçáéíóúâêôà]/gi) || []).length;
  const en = (t.match(EN) || []).length;
  // Título curto de jogo ("Season 2") não é notícia pt-BR; exige
  // sinal português de verdade e mais pt que en.
  return pt >= 2 && pt > en;
}
function limparTextoNoticia(s) {
  return String(s || '')
    .replace(/\[img\][^\[]*\[\/img\]/gi, ' ')
    .replace(/\[\/?[a-z][^\]]*\]/gi, ' ') // BBCode Steam
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
/*
 * Notícias oficiais dos jogos instalados/adquiridos (Steam News).
 * Pede em português (l=brazilian) E filtra: notícia que vier em
 * inglês fica fora (reclamação do João no teste da 1.5.0) — bloco
 * grande vazio honesto é melhor que notícia em inglês.
 * fetchJson injetável (teste); jogos = [{appid, nome, capa}].
 */
async function noticiasJogos({ fetchJson, jogos, agoraMs } = {}) {
  const lista = (jogos || []).filter(j => j && /^\d{1,10}$/.test(String(j.appid)))
    .slice(0, 12);
  const buscar = fetchJson || (async url => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(url, {
        signal: ctl.signal,
        headers: { 'User-Agent': 'StarkOS-Novo/0.2', 'Accept-Language': 'pt-BR' },
      });
      if (!r.ok) return null;
      return await r.json();
    } finally { clearTimeout(t); }
  });
  const noticias = [];
  await Promise.all(lista.map(async j => {
    const url = 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/'
      + `?appid=${j.appid}&count=5&maxlength=600&format=json&l=brazilian`;
    let dados = null;
    try { dados = await buscar(url); } catch (e) { dados = null; }
    const itens = dados && dados.appnews && dados.appnews.newsitems;
    if (!Array.isArray(itens)) return;
    for (const n of itens) {
      const titulo = limparTextoNoticia(n.title);
      const texto = limparTextoNoticia(n.contents).slice(0, 280);
      if (!titulo || !ehPortugues(titulo + ' ' + texto)) continue;
      noticias.push({
        titulo, texto, jogo: j.nome || '', appid: String(j.appid),
        quando: Number(n.date) || 0, fonte: 'Steam',
        foto: '', capa_jogo: j.capa || '', url: n.url || '',
      });
    }
  }));
  const vistos = new Set();
  return noticias
    .sort((a, b) => b.quando - a.quando)
    .filter(n => {
      const k = n.appid + '|' + n.titulo.toLowerCase();
      if (vistos.has(k)) return false; vistos.add(k); return true;
    })
    .slice(0, 12);
}

/* ---------- notificações locais (deste PC) ---------- */
class Notificacoes {
  constructor(pastaDados, op = {}) {
    this.arquivo = pastaDados ? path.join(pastaDados, 'notificacoes.json') : null;
    this.agora = op.agora || (() => Math.floor(Date.now() / 1000));
    this.itens = [];
    if (this.arquivo) {
      try {
        const lidos = JSON.parse(fs.readFileSync(this.arquivo, 'utf8'));
        if (Array.isArray(lidos)) this.itens = lidos.filter(n => n && n.titulo);
      } catch (e) { this.itens = []; }
    }
  }
  salvar() {
    if (!this.arquivo) return false;
    try {
      fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
      const tmp = this.arquivo + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(this.itens.slice(-100), null, 1));
      fs.renameSync(tmp, this.arquivo);
      return true;
    } catch (e) { return false; }
  }
  adicionar({ titulo, texto = '', nivel = 'info', acao = null } = {}) {
    if (!titulo) return null;
    const ultima = this.itens[this.itens.length - 1];
    // Mesmo aviso repetido em <60s (polling) não duplica.
    if (ultima && ultima.titulo === titulo && ultima.texto === texto
      && this.agora() - (ultima.quando || 0) < 60) return ultima;
    const n = {
      id: 'notif-' + this.agora() + '-' + this.itens.length,
      titulo: String(titulo).slice(0, 120),
      texto: String(texto).slice(0, 300),
      nivel, quando: this.agora(), lida: false,
      ...(acao ? { acao } : {}),
    };
    this.itens.push(n);
    this.itens = this.itens.slice(-100);
    this.salvar();
    return n;
  }
  listar() { return this.itens.map(n => ({ ...n })); }
  naoLidas() { return this.itens.filter(n => !n.lida).length; }
  marcarLidas() {
    for (const n of this.itens) n.lida = true;
    this.salvar();
    return this.listar();
  }
}

/* ---------- Windows: rede / bluetooth / energia ---------- */
function executarPadrao(cmd, args, timeoutMs = 15000) {
  return new Promise(res => {
    execFile(cmd, args, { windowsHide: true, timeout: timeoutMs },
      (erro, stdout) => res({ ok: !erro, stdout: String(stdout || ''), erro }));
  });
}
const naoWindows = oque => ({
  ok: false, codigo: 'nao-windows', disponivel: false,
  erro: oque + ' só existe no Windows do seu PC.',
});

class Sistema {
  /* deps: plataforma, executar(cmd,args), abrirExterno(url),
   * ajudante {volumeGeral,definirVolume,volumeApps,microfone,
   * bateriaControle} (mão do ajudante; sem ele, honesto). */
  constructor(deps = {}) {
    this.deps = deps;
    this.plataforma = deps.plataforma || process.platform;
    this.executar = deps.executar || executarPadrao;
  }
  get ehWindows() { return this.plataforma === 'win32'; }

  async rede() {
    const ifaces = Object.values(os.networkInterfaces()).flat()
      .filter(i => i && !i.internal && i.family === 'IPv4');
    const base = {
      ok: true, disponivel: true,
      cabo: { conectado: ifaces.length > 0 },
      conectado_ssid: '', wifi_disponivel: false, wifi_ligado: false,
      redes: [],
    };
    if (!this.ehWindows) {
      return { ...base, mensagem: ifaces.length ? 'Cabo de rede conectado.' : '' };
    }
    // netsh é a leitura provada do Windows p/ Wi-Fi (sem admin p/ ler).
    const r = await this.executar('netsh', ['wlan', 'show', 'interfaces']);
    if (r.ok && /SSID/i.test(r.stdout)) {
      base.wifi_disponivel = true;
      const ssid = (r.stdout.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
      const sinal = (r.stdout.match(/^\s*(?:Signal|Sinal)\s*:\s*(\d+)%/m) || [])[1];
      const estado = (r.stdout.match(/^\s*(?:State|Estado)\s*:\s*(.+)$/m) || [])[1] || '';
      base.wifi_ligado = !/desconect|disconnect/i.test(estado) || !!ssid;
      if (ssid && !/^\s*$/.test(ssid)) {
        base.conectado_ssid = ssid.trim();
        base.redes = [{ ssid: ssid.trim(), conectada: true,
          sinal: sinal ? Number(sinal) : null }];
        base.cabo = { conectado: false };
      }
    }
    return base;
  }

  async acaoRede(corpo = {}) {
    if (!this.ehWindows) return naoWindows('Wi-Fi');
    const acao = String(corpo.acao || '');
    if (acao === 'desconectar') {
      const r = await this.executar('netsh', ['wlan', 'disconnect']);
      return r.ok ? { ok: true, mensagem: 'Wi-Fi desconectado.' }
        : { ok: false, erro: 'não consegui desconectar o Wi-Fi agora.' };
    }
    if (acao === 'esquecer' && corpo.ssid) {
      const r = await this.executar('netsh',
        ['wlan', 'delete', 'profile', 'name=' + String(corpo.ssid)]);
      return r.ok ? { ok: true, mensagem: 'Rede esquecida neste PC.' }
        : { ok: false, erro: 'não consegui esquecer essa rede.' };
    }
    if (acao === 'conectar' && corpo.ssid && !corpo.senha) {
      // Rede já salva no Windows: conecta sem pedir senha de novo.
      const r = await this.executar('netsh',
        ['wlan', 'connect', 'name=' + String(corpo.ssid)]);
      if (r.ok) return { ok: true, mensagem: 'Conectando em ' + corpo.ssid + '…' };
      return { ok: false, precisa_senha: true,
        erro: 'essa rede ainda não está salva neste PC.' };
    }
    // Ligar/desligar rádio e conectar com senha nova: tela oficial do
    // Windows (a senha nunca passa pelo StarkOS).
    if (this.deps.abrirExterno) {
      await this.deps.abrirExterno('ms-settings:network-wifi');
      return { ok: true, mensagem: 'Abri o Wi-Fi do Windows p/ você terminar lá.' };
    }
    return { ok: false, erro: 'abrir o Wi-Fi do Windows ainda não está ligado.' };
  }

  async bluetooth() {
    if (!this.ehWindows) return naoWindows('Bluetooth');
    const r = await this.executar('powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command',
        "Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue"
        + " | Select-Object -First 1 -ExpandProperty FriendlyName"]);
    const nome = r.ok ? r.stdout.trim() : '';
    return {
      ok: true, disponivel: !!nome, ligado: !!nome,
      controlador: nome ? { nome } : null, aparelhos: [],
      mensagem: nome ? '' : 'Nenhum Bluetooth encontrado neste PC.',
    };
  }

  async acaoBluetooth() {
    if (!this.ehWindows) return naoWindows('Bluetooth');
    if (this.deps.abrirExterno) {
      await this.deps.abrirExterno('ms-settings:bluetooth');
      return { ok: true, mensagem: 'Abri o Bluetooth do Windows p/ parear lá.' };
    }
    return { ok: false, erro: 'abrir o Bluetooth do Windows ainda não está ligado.' };
  }

  /* Energia: só com confirmação da tela (confirmar() da shell).
   * Nunca roda em teste sem executor injetado falso. */
  async energia(corpo = {}) {
    const acao = String(corpo.acao || '');
    if (!['reboot', 'poweroff'].includes(acao)) {
      return { ok: false, erro: 'ação de energia desconhecida.' };
    }
    if (!this.ehWindows) return naoWindows(acao === 'reboot' ? 'Reiniciar' : 'Desligar');
    const args = acao === 'reboot' ? ['/r', '/t', '5'] : ['/s', '/t', '5'];
    const r = await this.executar('shutdown.exe', args);
    return r.ok
      ? { ok: true, aviso: acao === 'reboot' ? 'Reiniciando o PC…' : 'Desligando o PC…' }
      : { ok: false, erro: 'o Windows não aceitou agora. Tente de novo.' };
  }

  /* Som/microfone/bateria: CoreAudio é do ajudante nativo (caminho
   * provado do launcher atual: vol|get, mute, bat|get). Sem ajudante
   * ligado, diz a verdade em vez de fingir volume. */
  async volumeGeral(corpo) {
    const a = this.deps.ajudante;
    if (!a || typeof a.volumeGeral !== 'function') {
      return { ok: false, codigo: 'ajudante-nao-ligado', disponivel: false,
        erro: 'o volume liga com o ajudante do controle (Fase 2).' };
    }
    if (corpo && (corpo.volume != null || corpo.mudo != null)) {
      if (typeof a.definirVolume !== 'function') {
        return { ok: false, erro: 'ajustar o volume ainda não está ligado.' };
      }
      return a.definirVolume(corpo);
    }
    return a.volumeGeral();
  }
  async volumeApps(corpo) {
    const a = this.deps.ajudante;
    if (!a || typeof a.volumeApps !== 'function') {
      return { ok: false, codigo: 'ajudante-nao-ligado', apps: [],
        erro: 'o volume por app liga com o ajudante do controle (Fase 2).' };
    }
    return a.volumeApps(corpo);
  }
  async microfone(corpo) {
    const a = this.deps.ajudante;
    if (!a || typeof a.microfone !== 'function') {
      return { ok: false, codigo: 'ajudante-nao-ligado', disponivel: false,
        erro: 'o microfone liga com o ajudante do controle (Fase 2).' };
    }
    return a.microfone(corpo);
  }
  async bateriaControle() {
    const a = this.deps.ajudante;
    if (!a || typeof a.bateriaControle !== 'function') {
      return { ok: false, codigo: 'ajudante-nao-ligado', disponivel: false,
        erro: 'a bateria do controle liga com o ajudante (Fase 2).' };
    }
    return a.bateriaControle();
  }
}

module.exports = {
  AREAS, AREA_IDS, SEGURAR_HOME_MS, JANELA_DUPLO_MS,
  decidirToque, MaquinaGesto, normalizarPrefs,
  ehPortugues, limparTextoNoticia, noticiasJogos,
  Notificacoes, Sistema,
};
