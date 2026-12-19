'use strict';
/*
 * Adaptador de rotas da shell 1.5.1 -> dados reais do launcher no Windows.
 * Contrato: api(rota, dados) -> objeto JSON sempre (nunca lança); erro =
 * {ok:false, erro:"mensagem pt-BR", codigo?}, igual ao api() da shell.
 *
 * Fase 1 (esta mão): home/sala/loja/página do jogo/selos ligados de
 * verdade — dashboard, biblioteca, home-extras, home-config, config,
 * conta, status, clima, saudação, loja/catalogo, loja/jogo, loja/desejos,
 * downloads/fila, pin, recente, launch/abrir-jogo (só item conhecido do
 * scan), descanso (config local), atualizacao (leitura honesta: sem
 * updater ligado ainda).
 * YouTube (adiantado pelo João) está ligado de verdade via deps.youtube
 * (janela TV + tema + diagnóstico); sem o módulo, responde não-ligado.
 * Rotas de fases seguintes (guide/teclado/cursor/snap/pip/power/social/
 * navegador...) respondem {ok:false, codigo:"fase1-nao-ligado"}
 * com mensagem clara — nunca sucesso fingido.
 */
const os = require('os');
const { Estado } = require('./estado');
const { Clima, saudacao } = require('./clima');
const { Loja, comSelos } = require('./store');
const { FilaDownloads } = require('./downloads');
const scanMod = require('./scan');
const { aplicarSelos, normalizarFonte, limparPrefixoAppId } = require('./selos');

const VERSAO = '0.1.0-fase1';
const CORES = ['rosa', 'azul', 'roxo', 'verde', 'vermelho', 'laranja'];

// Rotas conhecidas da shell 1.5.1 que NÃO são desta fase (inventário em
// RELATORIO.md). Resposta honesta, sem fingir que funcionou.
const ROTAS_DEPOIS = new Set([
  '/api/menu-janela', '/api/menu-estado', '/api/cursor', '/api/teclado-web',
  '/api/teclado-app', '/api/teclado-universal', '/api/snap', '/api/pip',
  '/api/power', '/api/isolamento', '/api/isolamento/eventos',
  '/api/acesso-remoto', '/api/social', '/api/captura', '/api/captura-rapida',
  '/api/replay', '/api/galeria', '/api/arquivos', '/api/armazenamento',
  '/api/rede', '/api/bluetooth', '/api/volume', '/api/volume-geral',
  '/api/microfone', '/api/backup-saves', '/api/descompactar',
  '/api/desinstalar', '/api/loja/desinstalar',
  '/api/loja/download-heroic', '/api/loja/trailer-video',
  '/api/noticias-jogos', '/api/notificacoes',
  '/api/navegador/estado', '/api/navegador/acao', '/api/navegador/config',
  '/api/audio', '/api/controle-bateria',
  '/api/instalador', '/api/instalador/estado', '/api/instalador/particoes',
]);

function naoLigado(rota) {
  return {
    ok: false, codigo: 'fase1-nao-ligado', rota,
    erro: 'isso ainda não está ligado no launcher novo (Fase 1). '
      + 'O launcher atual continua com tudo funcionando.',
  };
}

function itemPublico(item, provas) {
  const { prova_instalado, prova_adquirido, abrir, ...resto } = item;
  return {
    ...resto,
    plataforma: item.plataforma || item.origem || '',
    appid: item.appid || item.steam_id || '',
    capa_vertical: item.capa_vertical || item.capa || '',
    ...aplicarSelos(item, provas),
  };
}

/* Jogo do dashboard no vocabulário da shell: tipo steam/epic/microsoft
 * decide o caminho de abrir; caminho steam:<id> é o pin/busca dela.
 * O caminho real continua no scan (nunca executado a partir da tela). */
function jogoDashboard(item, provas) {
  const pub = itemPublico(item, provas);
  const tipo = item.fonte_id === 'steam' ? 'steam'
    : item.fonte_id === 'epic' ? 'epic'
    : item.fonte_id === 'msstore' ? 'microsoft'
    : item.tipo === 'app' ? 'app' : 'jogo';
  return {
    ...pub, tipo,
    caminho: item.fonte_id === 'steam'
      ? 'steam:' + item.app_id : (item.caminho || ''),
  };
}

const APPS_SISTEMA = {
  youtube: { nome: 'YouTube', cor: '#c80000' },
  steam: { nome: 'Steam', cor: '#1b3a5c' },
  pcsx2: { nome: 'PCSX2', cor: '#1d2733' },
  retroarch: { nome: 'RetroArch', cor: '#5a1220' },
  dolphin: { nome: 'Dolphin', cor: '#0094c8' },
  ppsspp: { nome: 'PPSSPP', cor: '#0a7a00' },
};
function appSistema(chave) {
  const a = APPS_SISTEMA[chave];
  return {
    id: 'app:' + chave, app: chave, nome: a.nome, cor: a.cor,
    caminho: 'app:' + chave, plataforma: 'Apps', origem: 'Apps',
    capa: '', icone: true, tipo: 'app', instalado: true, adquirido: true,
    estado: 'instalado', fonte_id: 'apps', app_id: chave,
  };
}

class Adaptador {
  /*
   * deps injetáveis (teste e main): pastaDados, scanOpcoes, fetchJson,
   * abrirExterno(url), abrirItem(item)->Promise, aoMudarDownloads(itens),
   * agora()->Date, youtube {abrir,diagnostico,definirTema,estado}|null,
   * reiniciarInterface()->Promise (main recarrega a janela)
   */
  constructor(deps = {}) {
    this.deps = deps;
    this.estado = new Estado(deps.pastaDados);
    this.clima = new Clima({ fetchJson: deps.fetchJsonClima || deps.fetchJson });
    this.loja = new Loja({ pastaDados: deps.pastaDados, fetchJson: deps.fetchJsonLoja || deps.fetchJson });
    this._scan = null;
    this._scanEm = 0;
    this._scanPromessa = null;
    this.fila = new FilaDownloads({
      pastaDados: deps.pastaDados,
      abrirExterno: deps.abrirExterno,
      libsSteam: () => (this._scan ? this._scan.libsSteam : []),
      aoMudar: deps.aoMudarDownloads || (() => {}),
    });
    this.abertos = []; // Quick Resume local: itens abertos por nós (máx. 2)
  }

  async scan(forcar = false) {
    const fresco = this._scan && Date.now() - this._scanEm < 15000;
    if (fresco && !forcar) return this._scan;
    if (this._scanPromessa) return this._scanPromessa;
    this._scanPromessa = (async () => {
      try {
        const resultado = await scanMod.scanTudo(this.deps.scanOpcoes || {});
        this._scan = resultado;
        this._scanEm = Date.now();
        // Compras da conta só a partir de prova (manifest/instalado).
        const provas = this.provas(resultado);
        this.estado.registrarComprasProvadas([...provas.instalados, ...provas.adquiridos]);
        return resultado;
      } finally { this._scanPromessa = null; }
    })();
    return this._scanPromessa;
  }

  provas(scan = this._scan) {
    const instalados = new Set(), adquiridos = new Set();
    if (!scan) return { instalados, adquiridos };
    for (const item of [...scan.jogos, ...scan.apps]) {
      if (item.prova_instalado) instalados.add(item.fonte_id + ':' + item.app_id);
      if (item.prova_adquirido) adquiridos.add(item.fonte_id + ':' + item.app_id);
    }
    for (const item of scan.adquiridos) {
      if (item.prova_adquirido) adquiridos.add(item.fonte_id + ':' + item.app_id);
    }
    return { instalados, adquiridos };
  }

  async dashboard() {
    const scan = await this.scan();
    const provas = this.provas(scan);
    const jogos = scan.jogos.map(i => jogoDashboard(i, provas));
    const appsScan = scan.apps.map(i => itemPublico(i, provas));
    const adquiridos = scan.adquiridos.map(i => itemPublico(i, provas));
    // Apps do sistema que a home desenha por chave (appInstalado):
    // YouTube é do próprio StarkOS Novo (ligado nesta fase); Steam só
    // com prova (biblioteca/atalho/jogo Steam no scan); emulador só se
    // o atalho dele existe neste PC. Navegador/Arquivos são fase 3 e
    // ficam fora (sem bloco fingido).
    const sistema = [appSistema('youtube')];
    const temSteam = (scan.libsSteam || []).length > 0
      || [...scan.jogos, ...scan.adquiridos].some(i => i.fonte_id === 'steam')
      || scan.apps.some(i => /^steam$/i.test(i.nome));
    if (temSteam) sistema.push(appSistema('steam'));
    for (const chave of ['pcsx2', 'retroarch', 'dolphin', 'ppsspp']) {
      if (scan.apps.some(i => String(i.nome).toLowerCase().replace(/[^a-z0-9]/g, '') === chave)) {
        sistema.push(appSistema(chave));
      }
    }
    const appsBiblioteca = [...sistema, ...appsScan];
    const apps = [...sistema, ...appsScan];
    const conta = this.estado.contaEstado();
    if (conta.atual) {
      conta.atual.total_jogos = jogos.length;
      conta.atual.total_apps = appsBiblioteca.length;
    }
    const nome = conta.atual ? conta.atual.nome_exibicao : '';
    let destaques = [];
    try {
      const featured = await this.loja.featured();
      if (featured) destaques = comSelos(featured.top.slice(0, 12), provas);
    } catch (e) { /* home não espera a loja */ }
    const fila = this.fila.estado();
    const disco = await this._disco();
    return {
      ok: true,
      conta,
      perfil_steam: { nome: '', logado: false },
      perfil_local: {
        perfis: conta.contas.map(c => c.gamertag),
        atual: conta.atual ? conta.atual.gamertag : null,
      },
      pins: [...this.estado.config.pins],
      recentes: [...this.estado.config.recentes],
      cor: this.estado.config.cor || 'rosa',
      cores: CORES,
      gamerpic: this.estado.config.gamerpic || 'J',
      descanso: { ...this.estado.config.descanso, ativo: false },
      dashboard: { modo: 'xbox-modernizada' },
      versao: VERSAO,
      atualizacao: { disponivel: false, versao: VERSAO },
      jogos, apps_biblioteca: appsBiblioteca, apps,
      pins_info: this._pinsInfo(jogos, appsBiblioteca, adquiridos),
      biblioteca_total: jogos.length,
      colecoes: [],
      adquiridos,
      destaques,
      abertos: this.abertos.map(a => ({ ...a })),
      // Contrato da shell: downloads[] = compactados p/ descompactar;
      // fila_downloads[] = fila. Descompactar é fase seguinte: lista
      // vazia honesta (não repetir a fila aqui — virava "NaN MB").
      downloads: [],
      fila_downloads: fila.itens,
      notificacoes: [],
      conquistas: { conquistas: [], desafios: [], stats: {} },
      disco,
      home_extras: await this.homeExtras(),
      armazenamento: {
        destino: 'windows', disco,
        starkos: { livre: disco.livre || 0, total: disco.total || 0 },
      },
      aviso_scan: scan.aviso || '',
    };
  }

  async _disco() {
    // Espaço livre real (statfs, Node >= 18.15); sem dado, {} honesto.
    try {
      const fs = require('fs');
      let alvo = this.deps.pastaDados || os.homedir();
      try { await fs.promises.stat(alvo); } catch (e) { alvo = os.homedir(); }
      const st = await fs.promises.statfs(alvo);
      return { livre: st.bavail * st.bsize, total: st.blocks * st.bsize };
    } catch (e) { return {}; }
  }

  async homeExtras() {
    const prefs = (this.estado.config.home_config || {}).clima || {};
    const conta = this.estado.contaEstado();
    const nome = conta.atual ? conta.atual.nome_exibicao : '';
    const textoSaudacao = saudacao(nome,
      this.deps.agora ? this.deps.agora() : new Date());
    const extras = {
      // Formato da shell 1.5.1 (objetos com texto) + apelidos planos.
      saudacao: { texto: textoSaudacao },
      desejos: this.estado.listaDesejos(),
      acesso_remoto: { ligado: false, estado: 'desligado' },
      aparencia: {},
    };
    const clima = await this.clima.atual(prefs).catch(() => null);
    if (clima && clima.ok) {
      extras.clima = {
        disponivel: true, texto: clima.texto,
        clima: {
          temperatura: Math.round(clima.tempC),
          descricao: (clima.desc || '').toLowerCase(),
          cidade: clima.cidade,
        },
      };
    } else {
      extras.clima = { disponivel: false };
    }
    const disco = await this._disco();
    if (disco.livre) {
      const gb = disco.livre / 1073741824;
      const textoEspaco = gb >= 1
        ? Math.round(gb) + ' GB livres no Windows'
        : Math.round(disco.livre / 1048576) + ' MB livres no Windows';
      extras.espaco_livre = { texto: textoEspaco, bytes: disco.livre };
      extras.espaco_livre_texto = extras.espaco_livre.texto;
    }
    return extras;
  }

  _pinsInfo(jogos, appsBiblioteca, adquiridos) {
    const info = {};
    for (const pin of this.estado.config.pins || []) {
      let item = null;
      if (pin.startsWith('loja:')) {
        const id = pin.slice(5);
        item = [...jogos, ...adquiridos].find(i => i.id === id) || null;
      } else if (pin.startsWith('jogo:')) {
        const caminho = pin.slice(5);
        item = jogos.find(i => i.caminho === caminho) || null;
      } else if (pin.startsWith('app:')) {
        item = appsBiblioteca.find(i => i.caminho === pin) || null;
      }
      if (item) {
        info[pin] = {
          nome: item.nome, capa: item.capa || '',
          capa_vertical: item.capa_vertical || item.capa || '',
          hero: item.hero || '', icone: !!item.icone,
          cor: item.cor || '', preco: item.preco || '',
          tipo: item.tipo || 'jogo', steam_id: item.steam_id || '',
        };
      }
    }
    return info;
  }

  async catalogo(params) {
    const secao = ['descobrir', 'todos', 'gratis', 'ofertas', 'apps',
      'emuladores', 'buscar', 'meus', 'epicgog'].includes(params.secao)
      ? params.secao : 'descobrir';
    const inicio = Math.max(0, Math.min(100000, parseInt(params.inicio, 10) || 0));
    const scan = await this.scan();
    const provas = this.provas(scan);
    if (secao === 'meus' || secao === 'epicgog') {
      // Loja única, "meus": instalados + adquiridos provados, de todas
      // as fontes. Sem prova de posse, não entra aqui.
      let itens = [
        ...scan.jogos.map(i => itemPublico(i, provas)),
        ...scan.adquiridos.map(i => itemPublico(i, provas)),
      ];
      if (secao === 'epicgog') itens = itens.filter(i => ['epic', 'gog'].includes(i.fonte_id));
      itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
      return {
        ok: true, secao, itens, total: itens.length, fonte: 'unificada',
        fontes: this._fontes(scan),
        aviso: itens.length ? '' : 'Nenhum jogo seu encontrado neste PC ainda.',
      };
    }
    if (secao === 'apps' || secao === 'emuladores') {
      const itens = (secao === 'apps' ? scan.apps : scan.jogos.filter(j => j.fonte_id === 'emulador'))
        .map(i => itemPublico(i, provas));
      return {
        ok: true, secao, itens, total: itens.length, fonte: 'neste-pc',
        aviso: secao === 'apps'
          ? 'Apps instalados neste PC. Baixar app novo pela loja entra na próxima fase.'
          : 'Jogos de emulador organizados neste PC.',
      };
    }
    const r = await this.loja.catalogo(secao, params.q, inicio, provas);
    if (r.ok) {
      r.fontes = this._fontes(scan);
      if (secao === 'buscar') {
        // Busca única da shell: seus jogos/apps primeiro (unificados),
        // vitrine Steam depois (itens). Apps de loja: sem fonte nesta
        // fase -> lista vazia honesta, sem apps_erro fingido.
        const termo = String(params.q || '').toLowerCase();
        r.unificados = termo
          ? [...scan.jogos, ...scan.adquiridos, ...scan.apps]
            .filter(i => i.nome.toLowerCase().includes(termo))
            .map(i => itemPublico(i, provas))
          : [];
        r.apps = [];
      }
    }
    return r;
  }

  _fontes(scan) {
    const conta = fonte => ({
      instalados: scan.jogos.filter(j => j.fonte_id === fonte).length,
      adquiridos: scan.adquiridos.filter(j => j.fonte_id === fonte).length,
    });
    // ids/estado/total no vocabulário da shell (fontesLojaHtml).
    const fonte = (id, nome, chave) => {
      const c = conta(chave);
      return { id, nome, ...c, total: c.instalados + c.adquiridos,
        estado: 'pronta', aviso: '' };
    };
    return [
      fonte('steam', 'Steam', 'steam'),
      fonte('epic', 'Epic Games', 'epic'),
      { id: 'gog', nome: 'GOG', instalados: 0, adquiridos: 0, total: 0,
        estado: 'indisponivel', aviso: 'GOG ainda não ligado nesta fase' },
      { id: 'amazon', nome: 'Amazon Games', instalados: 0, adquiridos: 0,
        total: 0, estado: 'indisponivel',
        aviso: 'Amazon ainda não ligado nesta fase' },
      fonte('microsoft', 'Microsoft Store', 'msstore'),
      fonte('apps', 'Aplicativos', 'local'),
      fonte('local', 'Neste PC', 'local'),
    ];
  }

  async abrir(dados = {}) {
    // YouTube é app do próprio StarkOS Novo (adiantado pelo João):
    // abre a janela TV com tema; sem o módulo, não-ligado honesto.
    const appPedido = String(dados.app || dados.id || '').replace(/^app:/, '');
    if (appPedido === 'youtube') return this.abrirYouTube(dados);
    if (appPedido === 'navegador' || appPedido === 'arquivos') {
      return naoLigado('/api/launch');
    }
    // Só abre item conhecido do scan (id) ou Steam instalada/adquirida
    // provada. Caminho solto vindo da tela nunca é executado.
    const scan = await this.scan();
    const provas = this.provas(scan);
    const todos = [...scan.jogos, ...scan.apps, ...scan.adquiridos];
    let item = null;
    if (dados.id) item = todos.find(i => i.id === dados.id) || null;
    if (!item && (dados.steam_id || dados.app_id)) {
      const appId = limparPrefixoAppId(dados.steam_id || dados.app_id);
      item = todos.find(i => i.fonte_id === 'steam' && i.app_id === appId) || null;
    }
    if (!item && dados.nome) {
      item = todos.find(i => i.nome === dados.nome) || null;
    }
    if (!item && appPedido) {
      // app:<chave> de emulador/Steam: só se o atalho existe no scan.
      item = todos.find(i => String(i.nome).toLowerCase()
        .replace(/[^a-z0-9]/g, '') === appPedido) || null;
      if (!item && appPedido === 'steam'
        && [...scan.jogos, ...scan.adquiridos].some(i => i.fonte_id === 'steam')) {
        // Steam provada pela biblioteca: abrir a Steam é URI da loja.
        if (!this.deps.abrirExterno) return naoLigado('/api/launch');
        await this.deps.abrirExterno('steam://open/bigpicture');
        this.estado.recente({ nome: 'Steam' });
        return { ok: true, aviso: 'Abrindo a Steam…' };
      }
    }
    if (!item && dados.caminho) {
      // caminho só identifica item JÁ conhecido do scan (nunca executa
      // caminho solto da tela): steam:<id> ou pasta de jogo do scan.
      const caminho = String(dados.caminho);
      const mSteam = caminho.match(/^steam:(\d+)$/);
      if (mSteam) {
        item = todos.find(i => i.fonte_id === 'steam' && i.app_id === mSteam[1]) || null;
      } else {
        item = todos.find(i => i.caminho && i.caminho === caminho) || null;
      }
    }
    if (!item) {
      return { ok: false, erro: 'esse jogo/app não foi encontrado instalado neste PC' };
    }
    if (!item.prova_instalado) {
      return {
        ok: false, codigo: 'nao-instalado',
        erro: item.nome + ' é seu, mas não está instalado. Baixe pela Stark Store.',
        item: itemPublico(item, provas),
      };
    }
    if (!this.deps.abrirItem) {
      return { ok: false, codigo: 'fase1-nao-ligado', erro: 'abrir jogo ainda não está ligado nesta casca de teste' };
    }
    const r = await this.deps.abrirItem(item);
    if (r && r.ok === false) return r;
    this.estado.recente({ nome: item.nome });
    // Quick Resume local (máx. 2, igual à regra do João): registra o que
    // NÓS abrimos; fechar de verdade é fase do ajudante (Guide).
    this.abertos = [{ id: item.id, nome: item.nome, capa: item.capa || '', app: item.id },
      ...this.abertos.filter(a => a.id !== item.id)].slice(0, 2);
    return { ok: true, item: itemPublico(item, provas), abertos: this.abertos };
  }

  async abrirYouTube(dados = {}) {
    const yt = this.deps.youtube;
    if (!yt || typeof yt.abrir !== 'function') return naoLigado('/api/launch');
    const busca = String(dados.busca || '').trim().slice(0, 120);
    const url = busca
      ? 'https://www.youtube.com/tv#/search?query=' + encodeURIComponent(busca)
      : undefined;
    yt.abrir(url);
    this.estado.recente({ nome: 'YouTube' });
    this.abertos = [{ id: 'app:youtube', nome: 'YouTube', tipo: 'app',
      app: 'youtube', caminho: 'app:youtube' },
      ...this.abertos.filter(a => a.id !== 'app:youtube')].slice(0, 2);
    return { ok: true, aviso: busca
      ? 'Abrindo o YouTube na busca…' : 'Abrindo o YouTube…' };
  }

  async youtubeDiag() {
    const yt = this.deps.youtube;
    if (!yt || typeof yt.diagnostico !== 'function') {
      return { ...naoLigado('/api/youtube-diag'), aplicado: false,
        estado: 'nao-ligado' };
    }
    const d = await yt.diagnostico();
    // Mesmo diagnóstico, vocabulário da shell (youtube_diag) + cru.
    return {
      ok: true, ...d,
      tema_aplicado: d.aplicado === true,
      youtube_diag: {
        tema_aplicado: d.aplicado === true, estado: d.estado,
        motivo: d.motivo, alvos: d.alvos || 0,
        contagens: d.contagens || null,
      },
    };
  }

  /* Comprar/jogar na loja dona (abrir-steam/abrir-fonte/abrir-app).
   * Jogar = só item instalado provado (mesmo caminho do abrir).
   * Comprar/entrar = abre a página oficial da loja dona no navegador/
   * app dela — a compra é na conta dele lá, nunca fingida aqui. */
  async abrirLoja(caminho, dados = {}) {
    const acao = String(dados.acao || 'comprar');
    if (acao === 'jogar') {
      return this.abrir({
        id: dados.id, steam_id: dados.steam_id || dados.id,
        app_id: dados.app_id, nome: dados.nome, caminho: dados.caminho,
      });
    }
    if (acao === 'instalar' || acao === 'baixar') {
      return { ok: false, codigo: 'use-fila',
        erro: 'baixar é pela fila única: acompanhe em Downloads.' };
    }
    const fonte = caminho === '/api/loja/abrir-steam' ? 'steam'
      : caminho === '/api/loja/abrir-app' ? 'apps'
      : (normalizarFonte(dados.fonte_id || dados.fonte || dados.origem) || '');
    const appId = limparPrefixoAppId(dados.app_id || dados.steam_id || dados.id || '');
    let url = '';
    if (fonte === 'steam' && /^\d{1,10}$/.test(appId)) {
      url = 'https://store.steampowered.com/app/' + appId;
    } else if (fonte === 'epic') {
      url = 'https://store.epicgames.com/pt-BR/';
    } else if (fonte === 'gog') {
      url = 'https://www.gog.com/';
    } else if (fonte === 'msstore' || fonte === 'microsoft') {
      url = 'ms-windows-store://home';
    }
    if (!url || !this.deps.abrirExterno) {
      return { ok: false, codigo: 'fase1-nao-ligado',
        erro: 'abrir essa loja ainda não está ligado no launcher novo (Fase 1).' };
    }
    await this.deps.abrirExterno(url);
    return { ok: true, aviso: acao === 'entrar'
      ? 'Abrindo a loja dona para entrar uma vez. A senha é só lá dentro.'
      : 'Abrindo a loja dona. A compra é na sua conta de lá.' };
  }

  async api(rotaBruta, dados) {
    try {
      const rota = String(rotaBruta || '');
      const [caminho, query] = rota.split('?');
      const params = Object.fromEntries(new URLSearchParams(query || ''));
      const corpo = dados && typeof dados === 'object' ? dados : null;

      switch (caminho) {
        case '/api/dashboard':
        case '/api/biblioteca':
          return await this.dashboard();
        case '/api/home-extras': {
          const extras = await this.homeExtras();
          return { ok: true, ...extras };
        }
        case '/api/clima': {
          const prefs = (this.estado.config.home_config || {}).clima || {};
          const clima = await this.clima.atual(prefs);
          return clima.ok ? { ok: true, clima, texto: clima.texto } : clima;
        }
        case '/api/saudacao': {
          const conta = this.estado.contaEstado();
          const nome = conta.atual ? conta.atual.nome_exibicao : '';
          return { ok: true, saudacao: saudacao(nome, this.deps.agora ? this.deps.agora() : new Date()) };
        }
        case '/api/status': {
          // Rede: leitura real das interfaces (sem SSID nesta fase).
          const ifaces = Object.values(os.networkInterfaces()).flat()
            .filter(i => i && !i.internal && i.family === 'IPv4');
          return {
            ok: true, versao: VERSAO,
            rede: ifaces.length ? 'cabo' : '', ssid: '',
            controle: false, // sem ajudante nesta fase: não afirma controle
            plataforma: process.platform,
          };
        }
        case '/api/home-config': {
          if (corpo) {
            const atual = this.estado.config.home_config || {};
            this.estado.config.home_config = { ...atual, ...corpo };
            this.estado.salvarConfig();
            // Kill switch do tema YouTube vale na hora (janela aberta
            // inclusive), não só na próxima abertura.
            if (corpo.youtube_cara_starkos !== undefined
              && this.deps.youtube
              && typeof this.deps.youtube.definirTema === 'function') {
              await this.deps.youtube.definirTema(!!corpo.youtube_cara_starkos);
            }
          }
          const config = { ...(this.estado.config.home_config || {}) };
          if (config.youtube_cara_starkos === undefined) {
            config.youtube_cara_starkos = true;
          }
          // Diagnóstico real do tema p/ Ajustes > YouTube dizer a verdade.
          const diag = await this.youtubeDiag();
          config.youtube_diag = diag.youtube_diag || {
            tema_aplicado: false, estado: diag.estado || 'nao-ligado',
            motivo: diag.erro || diag.motivo || '',
          };
          return { ok: true, config };
        }
        case '/api/config': {
          if (corpo) {
            if (corpo.cor && CORES.includes(corpo.cor)) this.estado.config.cor = corpo.cor;
            if (corpo.gamerpic != null) this.estado.config.gamerpic = String(corpo.gamerpic);
            this.estado.salvarConfig();
          }
          return {
            ok: true, cor: this.estado.config.cor,
            gamerpic: this.estado.config.gamerpic, pins: [...this.estado.config.pins],
          };
        }
        case '/api/conta':
        case '/api/perfis':
          return corpo ? this.estado.contaAcao(corpo) : this.estado.contaEstado();
        case '/api/pin':
          return this.estado.pin(corpo || {});
        case '/api/recente':
          return this.estado.recente(corpo || {});
        case '/api/loja/catalogo':
          return await this.catalogo(params);
        case '/api/loja/jogo': {
          const scan = await this.scan();
          const provas = this.provas(scan);
          const jogo = await this.loja.jogo(params.id);
          if (!jogo) return { ok: false, erro: 'sem detalhes agora (a Steam não respondeu)' };
          return { ok: true, jogo: { ...jogo, ...aplicarSelos(jogo, provas) } };
        }
        case '/api/loja/desejos':
          return corpo ? this.estado.desejo(corpo)
            : { ok: true, desejos: this.estado.listaDesejos() };
        case '/api/downloads/fila':
        case '/api/downloads':
          return corpo ? await this.fila.acao(corpo) : this.fila.estado();
        case '/api/launch':
        case '/api/abrir-jogo':
        case '/api/abrir-jogo-steam':
        case '/api/continuar-jogo':
          return await this.abrir(corpo || params);
        case '/api/fechar-jogo': {
          const id = (corpo && (corpo.id || corpo.app)) || '';
          const antes = this.abertos.length;
          this.abertos = id ? this.abertos.filter(a => a.id !== id) : [];
          return {
            ok: true, abertos: this.abertos,
            aviso: antes && !this.abertos.length
              ? 'Tirei da lista de abertos. Fechar o jogo de verdade entra com o Guide (Fase 2).'
              : '',
          };
        }
        case '/api/quickresume':
        case '/api/continuar':
          return { ok: true, abertos: this.abertos, itens: this.abertos };
        case '/api/descanso': {
          const acao = corpo && corpo.acao;
          if (acao === 'config') {
            if (corpo.auto_min != null) this.estado.config.descanso.auto_min = Number(corpo.auto_min) || 0;
            if (corpo.tela != null) this.estado.config.descanso.tela_config = String(corpo.tela);
            this.estado.salvarConfig();
            return { ok: true, ...this.estado.config.descanso, ativo: false };
          }
          if (acao === 'entrar') return { ok: true, ativo: true, ...this.estado.config.descanso };
          if (acao === 'acordar' || acao === 'atividade') return { ok: true, ativo: false };
          return { ok: true, ativo: false, ...this.estado.config.descanso };
        }
        case '/api/atualizacao': {
          // Sem updater ligado nesta fase: leitura honesta, nada de
          // "atualizando" fingido. O 1.42.7 segue atualizando o oficial.
          if (corpo && corpo.acao && corpo.acao !== 'verificar') return naoLigado(caminho);
          return {
            ok: true, fase: 'parado', disponivel: false,
            versao_atual: VERSAO, versao: VERSAO,
            texto: 'Launcher novo em teste (Fase 1), ao lado do atual. Sem atualização automática ainda.',
          };
        }
        case '/api/loja/fontes': {
          const scan = await this.scan();
          return { ok: true, fontes: this._fontes(scan) };
        }
        case '/api/loja/abrir-steam':
        case '/api/loja/abrir-fonte':
        case '/api/loja/abrir-app':
          return await this.abrirLoja(caminho, corpo || params);
        case '/api/youtube-diag':
          return await this.youtubeDiag();
        case '/api/ao-vivo': {
          // Foto ao vivo é do ajudante (Fase 2): sem quadro, capa honesta.
          if (corpo) return { ok: true, tem_quadro: false };
          return { ok: true, tem_quadro: false, jogo_id: null, quando: 0 };
        }
        case '/api/som':
          // Som de navegação é WebAudio local da shell; o main não toca
          // som nesta fase e não finge que tocou.
          return { ok: false, codigo: 'som-local',
            erro: 'som de navegação é local da tela nesta fase' };
        case '/api/interface': {
          if (!corpo || corpo.acao !== 'reiniciar' || !corpo.confirmar) {
            return { ok: false, erro: 'pedido de reiniciar interface inválido' };
          }
          if (!this.deps.reiniciarInterface) return naoLigado(caminho);
          await this.deps.reiniciarInterface();
          return { ok: true };
        }
        case '/api/loja/trailer-youtube':
        case '/api/loja/trailer-cache':
          // Sem busca de trailer/cache nesta fase: a shell desliga o
          // fallback e usa o trailer mp4 da Steam. Nada fingido.
          return naoLigado(caminho);
        case '/api/imagem':
        case '/api/loja/arte':
        case '/api/ao-vivo.png':
        case '/api/guide-fundo.png':
          return { ok: false, codigo: 'recurso-protocolo',
            erro: 'recurso binário vai pelo protocolo stark-novo://recurso' };
        default:
          if (ROTAS_DEPOIS.has(caminho)) return naoLigado(caminho);
          return { ok: false, codigo: 'rota-desconhecida', rota: caminho, erro: 'rota desconhecida: ' + caminho };
      }
    } catch (e) {
      return { ok: false, erro: 'erro interno do StarkOS Novo: ' + (e && e.message ? e.message : e) };
    }
  }
}

module.exports = { Adaptador, ROTAS_DEPOIS, VERSAO, CORES, normalizarFonte };
