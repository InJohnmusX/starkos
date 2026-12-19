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
const guideMod = require('./guide');
const { Snap } = require('./snap');
const { Galeria, estadoAcessoRemoto } = require('./galeria');
const { aplicarSelos, normalizarFonte, limparPrefixoAppId } = require('./selos');

const VERSAO = '0.1.0-fase1';
const CORES = ['rosa', 'azul', 'roxo', 'verde', 'vermelho', 'laranja'];

// Rotas conhecidas da shell 1.5.1 que NÃO são desta fase (inventário em
// RELATORIO.md). Resposta honesta, sem fingir que funcionou.
// Guide (Fase 2, mao-guide) saiu daqui: menu-janela/menu-estado/
 // noticias-jogos/notificacoes/rede/bluetooth/volume/volume-geral/
 // microfone/power/social/controle-bateria estao ligados abaixo.
 // Fase 2 integrada: Guide+teclado+Cursor+isolamento ligados abaixo.
 // Fase 3 (mão Snap/YouTube): /api/snap e /api/pip ligados abaixo
 // (src/snap.js). Captura/galeria/etc. seguem fase seguinte, honestos.
const ROTAS_DEPOIS = new Set([
  // Fase 3 integrada: snap/pip, galeria, acesso-remoto (estado),
  // armazenamento e backup-saves saíram daqui (ligados abaixo).
  '/api/captura', '/api/captura-rapida',
  '/api/replay', '/api/arquivos', '/api/descompactar',
  '/api/desinstalar', '/api/loja/desinstalar',
  '/api/loja/download-heroic', '/api/loja/trailer-video',
  '/api/audio',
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
  navegador: { nome: 'Navegador', cor: '#0078d4' },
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
    // Fase 3 (mão perfil/ajustes): galeria/plano de fundo/backup.
    this.galeria = new Galeria({
      pastaDados: deps.pastaDados, pastasGaleria: deps.pastasGaleria,
      pastasSaves: deps.pastasSaves, casa: deps.casa,
      fetchMidia: deps.fetchMidia, agora: deps.agora,
    });
    this.abertos = []; // Quick Resume local: itens abertos por nós (máx. 2)
    // Guide Fase 2: notificações locais + sistema (rede/bluetooth/
    // energia; som/microfone via ajudante quando a mão dele ligar).
    this.notificacoes = new guideMod.Notificacoes(deps.pastaDados);
    this.sistema = new guideMod.Sistema({
      plataforma: deps.plataforma, executar: deps.executar,
      abrirExterno: deps.abrirExterno, ajudante: deps.ajudante,
    });
    // Cursor: a Guide espera deps.cursor {acao,estado}; o ajudante
    // entrega rotaCursor/estadoCursor. Sem ajudante, nada fingido.
    if (!deps.cursor && deps.ajudante
      && typeof deps.ajudante.rotaCursor === 'function') {
      deps.cursor = {
        acao: corpo => deps.ajudante.rotaCursor(corpo || {}),
        estado: () => deps.ajudante.estadoCursor(),
      };
    }
    this._noticias = null; this._noticiasEm = 0;
    // Snap/PiP Fase 3: busca/embed/notícias (src/snap.js). deps.snap
    // injetável p/ teste; fetch de teste entra por deps.snapFetch*.
    this.snap = deps.snap || new Snap({
      fetchTexto: deps.snapFetchTexto,
      postTexto: deps.snapPostTexto,
      fetchJson: deps.snapFetchJson,
    });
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
    // YouTube e Navegador são do próprio StarkOS Novo (Navegador:
    // Fase 3, mão do navegador — só entra com o módulo ligado);
    // Steam só com prova; emulador só se o atalho existe neste PC.
    // Arquivos segue fora (sem bloco fingido).
    const sistema = [appSistema('youtube')];
    if (this.deps.navegador) sistema.push(appSistema('navegador'));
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
    // Perfil: total_jogos/total_apps = jogados reais da conta (com
    // capa). Tamanho da biblioteca vai em biblioteca_total, separado.
    conta.steam_conectada.instalada = temSteam;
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
      atualizacao: { disponivel: false, versao: VERSAO, fase: 'sem-publicacao' },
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
      notificacoes: this.notificacoes.listar(),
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
      // Acesso remoto: estado SÓ em Ajustes, sem badge home/Guide.
      acesso_remoto: { ligado: false, estado: 'desligado' },
      // Plano de fundo da home (foto/vídeo da Galeria, baixado no
      // Navegador com Start): a shell lê de aparencia.papel_parede.
      aparencia: {
        papel_parede: (this.estado.config.home_config || {}).papel_parede || null,
      },
    };
    // Plano de fundo da home: só arquivo validado da Galeria.
    const papel = (this.estado.config.home_config || {}).papel_parede;
    if (papel && papel.caminho) {
      const v = this.galeria.validarPlanoFundo(papel.tipo, papel.caminho);
      if (v.ok && v.papel) {
        extras.papel_parede = { tipo: v.papel.tipo, url: v.papel.caminho };
      }
    }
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
    // Guide > Som/Acessórios leem daqui (volume_geral/bateria).
    try {
      const v = await this.sistema.volumeGeral();
      if (v && v.ok && v.volume != null) {
        extras.volume_geral = v.volume;
        extras.volume_mudo = !!v.mudo;
      }
      const b = await this.sistema.bateriaControle();
      if (b && b.ok && b.percentual != null) {
        extras.bateria_controle = { percento: b.percentual, carregando: !!b.carregando };
      }
    } catch (e) { /* sem ajudante: campos ausentes, shell esconde */ }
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
    if (appPedido === 'navegador') return this.abrirNavegador(dados);
    if (appPedido === 'arquivos') {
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
        this.estado.recente({ nome: 'Steam', tipo: 'app', app: 'steam', icone: true });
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
    this.estado.recente({
      nome: item.nome, capa: item.capa || '',
      capa_vertical: item.capa_vertical || item.capa || '',
      hero: item.hero || '', steam_id: item.steam_id || item.appid || '',
      chave: item.fonte_id === 'steam' ? 'steam:' + item.app_id
        : (item.caminho || ''),
      plataforma: item.plataforma || item.origem || '',
      icone: !!item.icone, tipo: item.tipo === 'app' ? 'app' : 'jogo',
    });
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
    this.estado.recente({ nome: 'YouTube', tipo: 'app', app: 'youtube', icone: true });
    this.abertos = [{ id: 'app:youtube', nome: 'YouTube', tipo: 'app',
      app: 'youtube', caminho: 'app:youtube' },
      ...this.abertos.filter(a => a.id !== 'app:youtube')].slice(0, 2);
    return { ok: true, aviso: busca
      ? 'Abrindo o YouTube na busca…' : 'Abrindo o YouTube…' };
  }

  async abrirNavegador(dados = {}) {
    const nav = this.deps.navegador;
    if (!nav || typeof nav.abrir !== 'function') return naoLigado('/api/launch');
    const r = nav.abrir(dados.url || undefined);
    if (r && r.ok === false) return r;
    this.estado.recente({ nome: 'Navegador' });
    this.abertos = [{ id: 'app:navegador', nome: 'Navegador', tipo: 'app',
      app: 'navegador', caminho: 'app:navegador' },
      ...this.abertos.filter(a => a.id !== 'app:navegador')].slice(0, 2);
    return { ok: true, aviso: 'Abrindo o Navegador…' };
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

  /* Snap/PiP (Fase 3): buscar lista, escolher embed, notícias da
   * região, espelho do PiP. Escolher vídeo NUNCA abre o app YouTube
   * (só embed no cartão flutuante) — este caminho não chama
   * deps.youtube em hipótese nenhuma. */
  async snapRota(corpo) {
    const d = corpo && typeof corpo === 'object' ? corpo : {};
    if (d.noticias_regiao) {
      const clima = (this.estado.config.home_config || {}).clima || {};
      // São Paulo padrão do clima NÃO é cidade informada (1.4.5):
      // só vence cidade salva de verdade (flag) ou diferente do padrão.
      const informada = clima.cidade_definida === true
        || (clima.cidade && clima.cidade !== 'São Paulo')
        ? String(clima.cidade || '') : '';
      return await this.snap.noticiasRegiao(informada);
    }
    if (d.video_id && !d.termo) return await this.snap.escolhido(d.video_id);
    return await this.snap.buscar(d.termo, d.continuacao || null);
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

  /* ----- Guide (Fase 2) ----- */
  async fecharAberto(alvo) {
    // YouTube é janela nossa: fecha de verdade aqui.
    if ((alvo.id === 'app:youtube' || alvo.app === 'youtube')
      && this.deps.youtube && typeof this.deps.youtube.fechar === 'function') {
      this.deps.youtube.fechar();
      return { ok: true, fechou: true };
    }
    if ((alvo.id === 'app:navegador' || alvo.app === 'navegador')
      && this.deps.navegador && typeof this.deps.navegador.fechar === 'function') {
      this.deps.navegador.fechar();
      return { ok: true, fechou: true };
    }
    const a = this.deps.ajudante;
    if (a && typeof a.fecharAberto === 'function') {
      const r = await a.fecharAberto(alvo);
      return r && r.fechou
        ? { ok: true, fechou: true }
        : { ok: false, fechou: false,
            erro: (r && r.erro) || (alvo.nome + ' continua aberto.') };
    }
    return { ok: false, fechou: false, codigo: 'ajudante-nao-ligado',
      erro: 'fechar jogo de verdade liga com o ajudante (Fase 2). '
        + alvo.nome + ' continua aberto — feche pelo próprio jogo por enquanto.' };
  }

  async menuEstado() {
    const conta = this.estado.contaEstado();
    let cursor = { ativo: false, origem: null, suspenso: false, suspenso_dono: null };
    try {
      const c = this.deps.cursor;
      if (c && typeof c.estado === 'function') {
        const e = await c.estado();
        if (e) cursor = { ...cursor, ...e };
      }
    } catch (e) { /* cursor desconhecido = desligado honesto */ }
    const frente = this.deps.frente ? await this.deps.frente().catch(() => null) : null;
    return {
      ok: true,
      abertos: this.abertos.map(a => ({ ...a })),
      frente: frente ? frente.nome : (this.abertos[0] ? this.abertos[0].nome : ''),
      frente_app: frente ? (frente.app || '') : '',
      perfil: conta.atual ? conta.atual.nome_exibicao : '',
      notificacoes_nao_lidas: this.notificacoes.naoLidas(),
      cursor,
      // Captura/replay são fase seguinte: indisponível honesto.
      captura_disponivel: false,
      replay: { disponivel: false, gravando: false },
      guide: this.deps.guide && typeof this.deps.guide.estado === 'function'
        ? this.deps.guide.estado() : { aberta: false },
    };
  }

  async menuJanela(corpo = {}) {
    const acao = String(corpo.acao || '');
    const g = this.deps.guide;
    if (acao === 'fechar') {
      if (g && typeof g.fechar === 'function') g.fechar('janela');
      return { ok: true, aberta: false };
    }
    if (acao === 'abrir') {
      if (g && typeof g.abrir === 'function') g.abrir('jogo');
      return { ok: true, aberta: true };
    }
    if (acao === 'fechar-app') {
      const alvo = this.abertos.find(a => a.id === corpo.id
        || a.nome === corpo.app || a.app === corpo.app)
        || { id: corpo.id || '', nome: corpo.app || 'app', app: corpo.app };
      const r = await this.fecharAberto(alvo);
      if (r.fechou) this.abertos = this.abertos.filter(a => a.id !== alvo.id);
      return { ...r, abertos: this.abertos };
    }
    if (acao === 'home') {
      if (g && typeof g.fechar === 'function') g.fechar('home');
      if (typeof this.deps.aoHome === 'function') await this.deps.aoHome();
      return { ok: true, aberta: false };
    }
    return { ok: false, erro: 'ação da Guide desconhecida: ' + (acao || '(vazia)') };
  }

  async noticias() {
    const fresco = this._noticias && Date.now() - this._noticiasEm < 15 * 60 * 1000;
    if (fresco) return this._noticias;
    const scan = await this.scan().catch(() => null);
    const jogos = scan
      ? [...scan.jogos, ...scan.adquiridos]
        .filter(i => i.fonte_id === 'steam')
        .map(i => ({ appid: i.app_id, nome: i.nome, capa: i.capa || '' }))
      : [];
    const lista = await guideMod.noticiasJogos({
      fetchJson: this.deps.fetchJsonNoticias || this.deps.fetchJson,
      jogos,
    }).catch(() => []);
    this._noticias = lista; this._noticiasEm = Date.now();
    return lista;
  }

  /* Social local honesto: rascunho de convite neste PC; party/voz/
   * transmissão aguardam a nuvem (ninguém online fingido). */
  social(corpo) {
    const cfg = this.estado.config;
    if (!Array.isArray(cfg.social_convites)) cfg.social_convites = [];
    const estado = () => ({
      ok: true, nuvem: false, amigos: [], convites: cfg.social_convites,
      aviso: 'amigos, party/voz e transmissão ligam com a conta StarkOS '
        + 'na nuvem, que ainda não existe.',
    });
    if (!corpo) return estado();
    const acao = String(corpo.acao || '');
    if (acao === 'convite-rascunho') {
      const nome = String(corpo.nome || '').trim().slice(0, 40);
      if (!nome) return { ok: false, erro: 'escreva o nome do amigo.' };
      cfg.social_convites.push({ id: 'conv-' + Date.now(), para: nome,
        quando: Math.floor(Date.now() / 1000) });
      this.estado.salvarConfig();
      return estado();
    }
    if (acao === 'convite-rascunho-remover') {
      cfg.social_convites = cfg.social_convites.filter(c => c.id !== corpo.id);
      this.estado.salvarConfig();
      return estado();
    }
    return { ok: false, codigo: 'nuvem-nao-existe',
      erro: 'isso liga com a nuvem, que ainda não existe. Nada foi fingido.' };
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
          // Rede real (Guide > Rede e faixa da home): Wi-Fi via
          // netsh no Windows, cabo pelas interfaces.
          const rede = await this.sistema.rede().catch(() => null);
          return {
            ok: true, versao: VERSAO,
            rede: rede && rede.conectado_ssid ? 'wifi'
              : rede && rede.cabo.conectado ? 'cabo' : '',
            ssid: (rede && rede.conectado_ssid) || '',
            controle: false, // sem ajudante nesta fase: não afirma controle
            plataforma: process.platform,
          };
        }
        case '/api/home-config': {
          if (corpo && corpo.papel_parede !== undefined) {
            // Plano de fundo só de arquivo real da Galeria (pasta de
            // dados) — caminho solto da tela nunca vira fundo.
            const papel = corpo.papel_parede;
            if (papel && papel.tipo !== 'nenhum') {
              const fs = require('fs');
              const path = require('path');
              const caminho = String(papel.caminho || '');
              const raiz = this.deps.pastaDados
                ? path.resolve(this.deps.pastaDados) : '';
              const dentro = raiz && path.resolve(caminho)
                .indexOf(raiz + path.sep) === 0;
              if (!dentro || !fs.existsSync(caminho)
                || !/\.(jpe?g|png|gif|webp|bmp|avif|mp4|webm|mov|m4v)$/i.test(caminho)) {
                return { ok: false,
                  erro: 'só foto/vídeo da Galeria vira plano de fundo' };
              }
              corpo.papel_parede = {
                tipo: papel.tipo === 'video' ? 'video' : 'foto', caminho,
              };
            } else {
              corpo.papel_parede = null;
            }
          }
          if (corpo) {
            const atual = this.estado.config.home_config || {};
            if (corpo.papel_parede !== undefined) {
              const pedido = corpo.papel_parede || {};
              const v = this.galeria.validarPlanoFundo(
                pedido.tipo, pedido.caminho);
              if (!v.ok) return v;
              corpo.papel_parede = v.papel;
            }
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
          const alvo = this.abertos.find(a => a.id === id)
            || (id ? { id, nome: id } : null);
          if (!alvo) return { ok: false, fechou: false, erro: 'nada aberto com esse nome.' };
          const r = await this.fecharAberto(alvo);
          if (r.fechou) this.abertos = this.abertos.filter(a => a.id !== id);
          return { ...r, abertos: this.abertos };
        }
        case '/api/menu-estado':
          return await this.menuEstado();
        case '/api/menu-janela':
          return await this.menuJanela(corpo || {});
        case '/api/noticias-jogos':
          return { ok: true, noticias: await this.noticias() };
        case '/api/notificacoes': {
          if (corpo && corpo.acao === 'marcar-lidas') {
            return { ok: true, notificacoes: this.notificacoes.marcarLidas() };
          }
          if (corpo && corpo.acao === 'adicionar' && corpo.titulo) {
            this.notificacoes.adicionar(corpo);
          }
          return { ok: true, notificacoes: this.notificacoes.listar(),
            nao_lidas: this.notificacoes.naoLidas() };
        }
        case '/api/rede':
          return corpo ? await this.sistema.acaoRede(corpo)
            : await this.sistema.rede();
        case '/api/bluetooth':
          return corpo ? await this.sistema.acaoBluetooth(corpo)
            : await this.sistema.bluetooth();
        case '/api/volume-geral':
          return await this.sistema.volumeGeral(corpo);
        case '/api/volume':
          return await this.sistema.volumeApps(corpo);
        case '/api/microfone':
          return await this.sistema.microfone(corpo);
        case '/api/controle-bateria':
          return await this.sistema.bateriaControle();
        case '/api/power':
          return await this.sistema.energia(corpo || {});
        case '/api/social':
          return this.social(corpo);
        case '/api/teclado-web':
        case '/api/teclado-app':
        case '/api/teclado-universal':
        case '/api/isolamento': {
          // Teclado Xbox sobre app/jogo + isolamento com motivos.
          // Leitura (sem corpo) NUNCA abre teclado nem solta cloak:
          // a shell consulta estado em polling.
          const t = this.deps.teclado;
          if (!t) return naoLigado(caminho);
          if (!corpo) {
            return caminho === '/api/isolamento'
              ? { ok: true, ...t.isolamento.estado() }
              : { ok: true, aberto: t.estado().aberto };
          }
          if (caminho === '/api/teclado-web' && corpo.acao === 'cancelar') {
            return t.rota(caminho, { acao: 'fechar' });
          }
          if (caminho === '/api/teclado-web' && corpo.acao === 'confirmar') {
            // Coleta da janela web antiga: digita a string e envia
            // só se a shell pediu enviar (sem_envio respeitado).
            await t.rota(caminho, { acao: 'fechar' });
            return t.rota('/api/teclado-app',
              { texto: corpo.texto || '', enviar: !!corpo.enviar });
          }
          const r = await t.rota(caminho, corpo);
          // Motivos mudaram: Cursor suspende/retoma pela contagem.
          if (typeof this.deps.aoMudarIsolamento === 'function') {
            this.deps.aoMudarIsolamento();
          }
          return r;
        }
        case '/api/isolamento/eventos':
          // Eventos do ajudante chegam por IPC (stark-novo:evento),
          // não por polling; lista vazia é a verdade aqui.
          return { ok: true, eventos: [] };
        case '/api/cursor': {
          // Cursor só manual (trava no ajudante); sem ajudante,
          // honesto (não finge ligado).
          const c = this.deps.cursor;
          if (c && typeof c.acao === 'function') return await c.acao(corpo);
          if (c && typeof c.estado === 'function' && !corpo) return await c.estado();
          return { ok: false, codigo: 'cursor-nao-ligado', ativo: false,
            erro: 'o Cursor liga com a mão do Cursor (Fase 2).' };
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
          if (corpo && corpo.acao && corpo.acao !== 'verificar') {
            return { ok: false, fase: 'sem-publicacao',
              erro: 'nenhuma atualização publicada ainda — nada para baixar ou instalar. O 1.42.7 segue oficial.' };
          }
          // "Atualizar agora" só aparece com versão nova de verdade;
          // sem publicação, a tela mostra Verificar agora no topo.
          return {
            ok: true, fase: 'sem-publicacao', disponivel: false,
            versao_atual: VERSAO, versao: VERSAO,
            etapa: 'Launcher novo em teste, ao lado do 1.42.7. '
              + 'Quando houver versão nova publicada, o botão '
              + 'Atualizar agora aparece aqui no topo.',
            ultima_verificacao: Math.floor(Date.now() / 1000),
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
        case '/api/snap':
          return await this.snapRota(corpo || params);
        case '/api/pip':
          return corpo ? this.snap.pipAcao(corpo)
            : { ok: true, pip: { ...this.snap.pip } };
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
        case '/api/navegador/estado':
        case '/api/navegador/acao':
        case '/api/navegador/config': {
          // Navegador estilo Xbox (Fase 3). Sem o módulo, honesto.
          const nav = this.deps.navegador;
          if (!nav || typeof nav.rota !== 'function') return naoLigado(caminho);
          return await nav.rota(caminho, corpo || {});
        }
        case '/api/galeria':
          // Galeria é da mão perfil/ajustes (Fase 3 integrada): o
          // Start do Navegador baixa por aqui (acao:'baixar'), a
          // tela Galeria lista/remove pelo mesmo contrato.
          return corpo ? await this.galeria.acao(corpo)
            : this.galeria.listar();
        case '/api/acesso-remoto':
          return estadoAcessoRemoto(corpo);
        case '/api/armazenamento':
          return this.galeria.armazenamento(await this._disco());
        case '/api/backup-saves':
          return this.galeria.backupSaves();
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
