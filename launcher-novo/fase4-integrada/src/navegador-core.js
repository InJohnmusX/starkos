'use strict';
/*
 * StarkOS Launcher Novo — Fase 3, mão do Navegador: núcleo puro.
 * Sem Electron/Windows: roda no main, na tela do navegador (script
 * comum) e nos testes. Regras do João que moram aqui:
 *  - analógico esquerdo = cursor circular suave c/ aceleração e
 *    magnetismo (gruda no alvo clicável perto, sem teleporte);
 *  - cruzinha = navegação espacial de verdade (escolhe o vizinho
 *    na direção apertada, não "próximo do Tab");
 *  - analógico direito = rolagem; A clica (campo de texto abre o
 *    teclado StarkOS — quem abre é o main, aqui só classifica);
 *  - B volta/fecha modal, X contexto, Y endereço/busca, LB/RB abas,
 *    View abas/favoritos/histórico, Menu menu do navegador,
 *    Start baixa foto/vídeo p/ Galeria, vídeo tela cheia LT/RT ±10s
 *    e A pausa;
 *  - bloqueador agressivo de popup/anúncio (decisão pura aqui;
 *    quem cancela a requisição é o main via webRequest).
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.NavegadorCore = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const PAGINA_INICIAL = 'starkos:inicio';
  const BUSCA = 'https://www.google.com/search?q=';

  /* ---------- endereço / busca ---------- */
  // Texto do Y: URL completa, domínio solto, localhost, ou busca.
  // Nunca devolve esquema perigoso (javascript:, file:, data:).
  function normalizarEntrada(texto) {
    const t = String(texto == null ? '' : texto).trim();
    if (!t) return { tipo: 'inicio', url: PAGINA_INICIAL };
    if (t === PAGINA_INICIAL) return { tipo: 'inicio', url: PAGINA_INICIAL };
    if (/^(javascript|data|file|vbscript|blob):/i.test(t)) {
      return { tipo: 'bloqueado', url: '', erro: 'esse tipo de endereço não abre no Navegador do StarkOS' };
    }
    if (/^https?:\/\//i.test(t)) {
      try { return { tipo: 'url', url: new URL(t).href }; }
      catch (e) { return { tipo: 'busca', url: BUSCA + encodeURIComponent(t) }; }
    }
    const semEspaco = !/\s/.test(t);
    const dominio = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(t)
      || /^localhost(:\d+)?([/?#].*)?$/i.test(t)
      || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#].*)?$/i.test(t);
    if (semEspaco && dominio) {
      const local = /^(localhost|\d{1,3}(\.\d{1,3}){3})/i.test(t);
      return { tipo: 'url', url: (local ? 'http://' : 'https://') + t };
    }
    return { tipo: 'busca', url: BUSCA + encodeURIComponent(t) };
  }

  function urlSegura(u) {
    if (u === PAGINA_INICIAL) return true;
    try {
      const url = new URL(String(u || ''));
      return url.protocol === 'https:' || url.protocol === 'http:'
        || url.protocol === 'about:';
    } catch (e) { return false; }
  }

  function tituloDeUrl(u) {
    if (!u || u === PAGINA_INICIAL) return 'Início';
    try { return new URL(u).hostname.replace(/^www\./, ''); }
    catch (e) { return String(u).slice(0, 40); }
  }

  /* ---------- abas ---------- */
  // Estado das abas (a tela desenha; o main guarda p/ reabrir).
  function criarAbas(iniciais) {
    let seq = 0;
    const abas = [];
    let ativa = -1;
    function nova(url, titulo) {
      const aba = {
        id: 'aba-' + (++seq), url: url || PAGINA_INICIAL,
        titulo: titulo || tituloDeUrl(url), carregando: false,
        podeVoltar: false, podeAvancar: false,
      };
      abas.push(aba); ativa = abas.length - 1;
      return aba;
    }
    (iniciais && iniciais.length ? iniciais : [PAGINA_INICIAL])
      .forEach(u => nova(typeof u === 'string' ? u : u.url,
        typeof u === 'string' ? null : u.titulo));
    ativa = 0;
    return {
      lista: () => abas.map(a => ({ ...a })),
      ativa: () => (abas[ativa] ? { ...abas[ativa] } : null),
      indiceAtiva: () => ativa,
      nova,
      fechar(id) {
        const i = abas.findIndex(a => a.id === id);
        if (i < 0) return null;
        const [fechada] = abas.splice(i, 1);
        if (!abas.length) nova(PAGINA_INICIAL);
        else if (ativa >= abas.length) ativa = abas.length - 1;
        else if (i < ativa) ativa--;
        else if (i === ativa) ativa = Math.min(i, abas.length - 1);
        return fechada;
      },
      ativar(indice) {
        if (indice >= 0 && indice < abas.length) ativa = indice;
        return abas[ativa] ? { ...abas[ativa] } : null;
      },
      // LB/RB: gira nas pontas (como Xbox), nunca sai do trilho.
      vizinha(direcao) {
        if (!abas.length) return null;
        ativa = (ativa + (direcao < 0 ? -1 : 1) + abas.length) % abas.length;
        return { ...abas[ativa] };
      },
      atualizar(id, campos) {
        const aba = abas.find(a => a.id === id);
        if (!aba) return null;
        Object.assign(aba, campos || {});
        if (campos && campos.url && !campos.titulo) aba.titulo = tituloDeUrl(campos.url);
        return { ...aba };
      },
    };
  }

  /* ---------- favoritos / histórico ---------- */
  function criarColecao(limite) {
    let itens = [];
    return {
      lista: () => itens.map(i => ({ ...i })),
      carregar(arr) {
        itens = (Array.isArray(arr) ? arr : [])
          .filter(i => i && urlSegura(i.url) && i.url !== PAGINA_INICIAL)
          .slice(0, limite);
        return this.lista();
      },
      registrar(url, titulo, quando) {
        if (!urlSegura(url) || url === PAGINA_INICIAL) return null;
        itens = itens.filter(i => i.url !== url);
        const item = { url, titulo: titulo || tituloDeUrl(url), quando: quando || Date.now() };
        itens.unshift(item);
        itens = itens.slice(0, limite);
        return { ...item };
      },
      alternar(url, titulo) { // favoritos: marca/desmarca
        if (!urlSegura(url) || url === PAGINA_INICIAL) return { ok: false };
        const tinha = itens.some(i => i.url === url);
        if (tinha) itens = itens.filter(i => i.url !== url);
        else this.registrar(url, titulo);
        return { ok: true, favorito: !tinha };
      },
      tem: url => itens.some(i => i.url === url),
      limpar() { itens = []; },
    };
  }

  /* ---------- cursor: aceleração + magnetismo ---------- */
  const CURSOR = {
    ZONA_MORTA: 0.14,       // analógico gasto não anda sozinho
    VEL_MAX: 1750,          // px/s no fundo (perto do Cursor provado)
    EXPOENTE: 1.7,          // devagar = precisão, fundo = atravessa a tela
    RAIO_MAGNETO: 90,       // px: alvo clicável dentro disso atrai
    FORCA_MAGNETO: 0.45,    // puxa 45% do caminho, sem teleporte
  };
  // Um passo do cursor. pad = {lx,ly} -1..1; alvo = {x,y} centro do
  // clicável perto (ou null). Devolve nova posição + se grudou.
  function passoCursor(pos, pad, dtMs, limites, alvo) {
    const dt = Math.min(50, Math.max(0, dtMs || 16)) / 1000;
    let lx = Number(pad && pad.lx) || 0, ly = Number(pad && pad.ly) || 0;
    const mag = Math.hypot(lx, ly);
    let x = pos.x, y = pos.y, grudado = false;
    if (mag > CURSOR.ZONA_MORTA) {
      const util = Math.min(1, (mag - CURSOR.ZONA_MORTA) / (1 - CURSOR.ZONA_MORTA));
      const vel = CURSOR.VEL_MAX * Math.pow(util, CURSOR.EXPOENTE);
      x += (lx / mag) * vel * dt;
      y += (ly / mag) * vel * dt;
    }
    if (alvo && Number.isFinite(alvo.x) && Number.isFinite(alvo.y)) {
      const d = Math.hypot(alvo.x - x, alvo.y - y);
      if (d <= CURSOR.RAIO_MAGNETO && d > 1) {
        // Magnetismo só quando o analógico está devagar/parado:
        // empurrando forte, o João manda e o cursor escapa.
        if (mag < 0.55) {
          x += (alvo.x - x) * CURSOR.FORCA_MAGNETO;
          y += (alvo.y - y) * CURSOR.FORCA_MAGNETO;
          grudado = true;
        }
      } else if (d <= 1) grudado = true;
    }
    const w = (limites && limites.largura) || 1920;
    const h = (limites && limites.altura) || 1080;
    return {
      x: Math.max(0, Math.min(w - 1, x)),
      y: Math.max(0, Math.min(h - 1, y)),
      grudado, velocidade: mag > CURSOR.ZONA_MORTA
        ? CURSOR.VEL_MAX * Math.pow(Math.min(1,
          (mag - CURSOR.ZONA_MORTA) / (1 - CURSOR.ZONA_MORTA)), CURSOR.EXPOENTE) : 0,
    };
  }

  // Rolagem do analógico direito: px por passo (suave, c/ zona morta).
  function passoRolagem(pad, dtMs) {
    const dt = Math.min(50, Math.max(0, dtMs || 16)) / 1000;
    const eixo = v => {
      const n = Number(v) || 0;
      if (Math.abs(n) < 0.16) return 0;
      const util = (Math.abs(n) - 0.16) / 0.84;
      return Math.sign(n) * 1400 * Math.pow(util, 1.4) * dt;
    };
    return { dx: eixo(pad && pad.rx), dy: eixo(pad && pad.ry) };
  }

  /* ---------- navegação espacial (cruzinha) ---------- */
  // candidatos: [{x,y,largura,altura,...}] (centro calculado aqui).
  // Escolhe o melhor na direção: penaliza desvio lateral forte,
  // prefere alinhado e perto — igual console, não ordem do DOM.
  function escolherEspacial(atual, candidatos, direcao) {
    if (!candidatos || !candidatos.length) return null;
    const centro = r => ({ x: r.x + (r.largura || 0) / 2, y: r.y + (r.altura || 0) / 2 });
    if (!atual) {
      // Sem foco: o mais perto do canto superior esquerdo visível.
      return candidatos.slice().sort((a, b) =>
        (centro(a).y - centro(b).y) || (centro(a).x - centro(b).x))[0];
    }
    const c0 = centro(atual);
    let melhor = null, melhorNota = Infinity;
    for (const cand of candidatos) {
      if (cand === atual) continue;
      const c = centro(cand);
      const dx = c.x - c0.x, dy = c.y - c0.y;
      let principal, lateral;
      if (direcao === 'direita') { principal = dx; lateral = Math.abs(dy); }
      else if (direcao === 'esquerda') { principal = -dx; lateral = Math.abs(dy); }
      else if (direcao === 'baixo') { principal = dy; lateral = Math.abs(dx); }
      else if (direcao === 'cima') { principal = -dy; lateral = Math.abs(dx); }
      else return null;
      if (principal <= 4) continue; // tem que estar na direção
      const nota = principal + lateral * 2.2;
      if (nota < melhorNota) { melhorNota = nota; melhor = cand; }
    }
    return melhor;
  }

  /* ---------- botões do controle ---------- */
  // Índices padrão (mapping standard): A0 B1 X2 Y3 LB4 RB5 LT6 RT7
  // View8 Menu9 L3 10 R3 11 cruzinha 12-15.
  const BOTOES = {
    a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7,
    view: 8, menu: 9, l3: 10, r3: 11,
    cima: 12, baixo: 13, esquerda: 14, direita: 15,
  };
  // Borda + repetição da cruzinha (380ms p/ começar, 110ms depois —
  // mesmo ritmo provado do YouTube/teclado). LT/RT por valor analógico.
  function criarLeitorPad() {
    const segurado = {};
    return function ler(pad, agora) {
      const eventos = [];
      if (!pad) return eventos;
      const apertado = nome => {
        const b = pad.buttons && pad.buttons[BOTOES[nome]];
        if (!b) return false;
        if (nome === 'lt' || nome === 'rt') return (b.value || 0) > 0.3 || !!b.pressed;
        return !!b.pressed;
      };
      for (const nome of Object.keys(BOTOES)) {
        const esta = apertado(nome);
        const dir = ['cima', 'baixo', 'esquerda', 'direita'].includes(nome);
        if (esta && !segurado[nome]) {
          segurado[nome] = agora + 380;
          eventos.push({ botao: nome, fase: 'apertou' });
        } else if (esta && dir && agora >= segurado[nome]) {
          segurado[nome] = agora + 110;
          eventos.push({ botao: nome, fase: 'repetiu' });
        } else if (!esta && segurado[nome]) {
          delete segurado[nome];
          eventos.push({ botao: nome, fase: 'soltou' });
        }
      }
      return eventos;
    };
  }

  /* ---------- vídeo tela cheia ---------- */
  function passoVideo(estado, botao) {
    // estado: {tempo, duracao, pausado, telaCheia}
    if (!estado || !estado.telaCheia) return null;
    if (botao === 'lt' || botao === 'rt') {
      const delta = botao === 'lt' ? -10 : 10;
      // Teto 1s antes do fim: buscar na duração (ou colado nela,
      // tocando) encerra o vídeo — e com loop ele reinicia do
      // zero — em vez de pousar no fim do clipe.
      const teto = Number.isFinite(estado.duracao) && estado.duracao > 2
        ? estado.duracao - 1 : Infinity;
      return { acao: 'buscar', tempo: Math.max(0, Math.min(teto, (estado.tempo || 0) + delta)), delta };
    }
    if (botao === 'a') return { acao: estado.pausado ? 'tocar' : 'pausar' };
    return null;
  }

  /* ---------- bloqueador agressivo ---------- */
  // Domínios de anúncio/rastreio/popunder conhecidos (lista própria,
  // enxuta e agressiva; não é EasyList completa — limite honesto).
  const DOMINIOS_ANUNCIO = [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
    'adservice.google.com', 'pagead2.googlesyndication.com',
    'amazon-adsystem.com', 'adsrvr.org', 'adnxs.com', 'rubiconproject.com',
    'pubmatic.com', 'openx.net', 'criteo.com', 'criteo.net', 'taboola.com',
    'outbrain.com', 'mgid.com', 'revcontent.com', 'popads.net',
    'popcash.net', 'propellerads.com', 'adsterra.com', 'exoclick.com',
    'juicyads.com', 'trafficjunky.net', 'hilltopads.net', 'clickadu.com',
    'adcash.com', 'yllix.com', 'bidvertiser.com', 'infolinks.com',
    'media.net', 'smartadserver.com', 'teads.tv', 'spotxchange.com',
    'moatads.com', 'scorecardresearch.com', 'quantserve.com',
    'hotjar.com', 'fullstory.com', 'mouseflow.com', 'clarity.ms',
    'connect.facebook.net', 'analytics.twitter.com', 'bat.bing.com',
    'mc.yandex.ru', 'ads.yahoo.com', 'advertising.com', 'zedo.com',
    'undertone.com', 'casalemedia.com', 'indexww.com', 'sharethrough.com',
    'triplelift.com', '33across.com', 'sovrn.com', 'lijit.com',
    'gumgum.com', 'kargo.com', 'nativo.com', 'content.ad', 'zergnet.com',
    'adblade.com', 'disqusads.com', 'serving-sys.com', 'flashtalking.com',
    'sizmek.com', 'adform.net', 'creativecdn.com', 'rtbhouse.com',
  ];
  const PADROES_ANUNCIO = [
    /\/ads?\//i, /\/adserver\//i, /\/popunder/i, /\/popup/i,
    /[?&](ad_|ads_|banner|popunder)=/i, /\/banner(s)?\//i,
    /\/sponsored\//i, /googlesyndication/i, /doubleclick/i,
  ];
  // Primeira parte nunca é bloqueada (o site que o João abriu);
  // sub-recurso de domínio de anúncio ou padrão claro = cancela.
  // Popup: quem decide é o main (window.open vira aba ou some).
  function decidirBloqueio(url, urlPagina, tipoRecurso) {
    let u, p;
    try { u = new URL(String(url || '')); } catch (e) { return { bloquear: false }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { bloquear: false };
    try { p = urlPagina ? new URL(String(urlPagina)) : null; } catch (e) { p = null; }
    const host = u.hostname.toLowerCase();
    const mesmaOrigem = p && p.hostname.toLowerCase() === host;
    if (tipoRecurso === 'mainFrame' || mesmaOrigem && tipoRecurso !== 'subFrame') {
      // Navegação principal e recurso do próprio site: não bloqueia
      // (senão quebra o site). Iframe de anúncio no mesmo domínio
      // ainda cai nos padrões abaixo.
      if (tipoRecurso === 'mainFrame') return { bloquear: false };
      if (!PADROES_ANUNCIO.some(rx => rx.test(u.pathname + u.search))) {
        return { bloquear: false };
      }
    }
    for (const d of DOMINIOS_ANUNCIO) {
      if (host === d || host.endsWith('.' + d)) {
        return { bloquear: true, motivo: 'dominio-anuncio', dominio: d };
      }
    }
    if (!mesmaOrigem && PADROES_ANUNCIO.some(rx => rx.test(u.pathname + u.search))) {
      return { bloquear: true, motivo: 'padrao-anuncio' };
    }
    return { bloquear: false };
  }
  // Popup/popunder: só vira aba se veio de gesto do João (clique A)
  // e p/ endereço seguro; o resto some sem abrir nada.
  function decidirPopup(url, gestoUsuario) {
    if (!urlSegura(url) || url === PAGINA_INICIAL) {
      return { acao: 'bloquear', motivo: 'endereco-inseguro' };
    }
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch (e) { /* acima */ }
    if (DOMINIOS_ANUNCIO.some(d => host === d || host.endsWith('.' + d))) {
      return { acao: 'bloquear', motivo: 'dominio-anuncio' };
    }
    return gestoUsuario
      ? { acao: 'nova-aba' }
      : { acao: 'bloquear', motivo: 'sem-gesto' };
  }

  /* ---------- mídia p/ Galeria / plano de fundo ---------- */
  const EXT_FOTO = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif'];
  const EXT_VIDEO = ['mp4', 'webm', 'mov', 'm4v'];
  function tipoMidia(url, contentType) {
    const ct = String(contentType || '').toLowerCase();
    if (ct.startsWith('image/')) return 'foto';
    if (ct.startsWith('video/')) return 'video';
    let caminho = '';
    try { caminho = new URL(String(url || '')).pathname; }
    catch (e) { caminho = String(url || ''); }
    const ext = (caminho.split('.').pop() || '').toLowerCase().split(/[?#]/)[0];
    if (EXT_FOTO.includes(ext)) return 'foto';
    if (EXT_VIDEO.includes(ext)) return 'video';
    return null;
  }
  function nomeArquivoMidia(url, tipo, quando) {
    let base = '';
    try { base = decodeURIComponent(new URL(String(url)).pathname.split('/').pop() || ''); }
    catch (e) { base = ''; }
    base = base.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
    const ext = (base.split('.').pop() || '').toLowerCase();
    const ok = tipo === 'video' ? EXT_VIDEO.includes(ext) : EXT_FOTO.includes(ext);
    if (!base || !ok) {
      const d = new Date(quando || Date.now());
      const carimbo = d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
      base = (tipo === 'video' ? 'video-' : 'foto-') + carimbo
        + (tipo === 'video' ? '.mp4' : '.jpg');
    }
    return base.slice(0, 120);
  }

  /* ---------- alvo sob o cursor / foco (classificação) ---------- */
  // info vem da página (guest): {tag, tipo, href, src, editavel,...}
  function classificarAlvo(info) {
    if (!info) return { tipo: 'nada' };
    const tag = String(info.tag || '').toLowerCase();
    const tipo = String(info.tipo || '').toLowerCase();
    if (info.editavel || tag === 'textarea'
      || (tag === 'input' && ['', 'text', 'search', 'email', 'password',
        'tel', 'url', 'number'].includes(tipo))) {
      return {
        tipo: 'texto',
        modo: tipo === 'password' ? 'senha' : tipo === 'email' ? 'email' : 'texto',
      };
    }
    if (tag === 'video' || info.video) return { tipo: 'video', src: info.src || '' };
    if (tag === 'img' || info.imagem) return { tipo: 'foto', src: info.src || '' };
    if (tag === 'a' && info.href) return { tipo: 'link', href: info.href };
    if (tag === 'button' || info.clicavel) return { tipo: 'botao' };
    return { tipo: 'nada' };
  }

  return {
    PAGINA_INICIAL, BUSCA, CURSOR, BOTOES, DOMINIOS_ANUNCIO,
    normalizarEntrada, urlSegura, tituloDeUrl, criarAbas, criarColecao,
    passoCursor, passoRolagem, escolherEspacial, criarLeitorPad,
    passoVideo, decidirBloqueio, decidirPopup, tipoMidia,
    nomeArquivoMidia, classificarAlvo,
  };
});
