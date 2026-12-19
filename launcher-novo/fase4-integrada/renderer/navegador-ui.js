'use strict';
/*
 * StarkOS Launcher Novo — Fase 3, mão do Navegador: casca (tela).
 * Estilo Xbox, só controle:
 *  analógico esquerdo cursor circular c/ aceleração+magnetismo,
 *  cruzinha navegação espacial, analógico direito rolagem,
 *  A clica (campo de texto abre o teclado StarkOS via main),
 *  B modal>menu>tela cheia>voltar>sair, X contexto,
 *  Y endereço/busca+teclado, LB/RB abas, View abas/favoritos/
 *  histórico, Menu menu do navegador, Start baixa foto/vídeo,
 *  vídeo tela cheia LT/RT ±10s e A pausa.
 * Barra do topo é véu que some sozinho: a página fica em tela
 * cheia sempre (não cobre a busca do Google).
 * Transporte: <webview> no Electron; <iframe> same-origin só nos
 * testes headless (ponte.modoTeste) — mesma casca, mesmo núcleo.
 */
(function () {
  const core = window.NavegadorCore;
  const guest = window.NavegadorGuest;
  const ponte = window.navegadorPonte || null;
  const $ = id => document.getElementById(id);
  const elPaginas = $('paginas'), elBarra = $('barra'),
    elEndereco = $('endereco'), elCursor = $('cursor'),
    elPainel = $('painel'), elLista = $('painelLista'),
    elToast = $('toast'), elDicas = $('dicas');

  let cfg = { bloqueador: true, temaEscuro: true };
  let favoritos = core.criarColecao(200);
  let historico = core.criarColecao(300);
  let abas = core.criarAbas([core.PAGINA_INICIAL]);
  const elementos = new Map(); // aba.id -> webview/iframe
  let guestPreload = '', paginaInicial = '', particao = 'persist:starkos-novo-navegador';
  let bloqueados = 0;
  let suspenso = false; // teclado StarkOS / Guide por cima
  let painel = null; // {titulo, itens:[{rotulo,desc,secao,acao}], sel}
  let cursor = { x: innerWidth / 2, y: innerHeight / 2 };
  let alvoMagneto = null, ultimoMagneto = 0, buscandoMagneto = false;
  let aSegurado = false, arrastando = false;
  let barraTimer = 0, toastTimer = 0, dicasTimer = 0, cursorTimer = 0;
  let telaCheiaVideo = false;
  let ultimaMidiaBaixada = null;
  const leitorPad = core.criarLeitorPad();
  let ultimoQuadro = performance.now();

  const abaAtiva = () => abas.ativa();
  const elAtivo = () => elementos.get(abaAtiva() && abaAtiva().id);

  function toast(texto, ms) {
    elToast.textContent = texto;
    elToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { elToast.hidden = true; }, ms || 3200);
  }

  function mostrarBarra(segurar) {
    elBarra.classList.add('visivel');
    clearTimeout(barraTimer);
    if (!segurar) {
      barraTimer = setTimeout(() => {
        if (document.activeElement !== elEndereco) {
          elBarra.classList.remove('visivel');
        }
      }, 3500);
    }
    elDicas.classList.remove('sumido');
    clearTimeout(dicasTimer);
    dicasTimer = setTimeout(() => elDicas.classList.add('sumido'), 6000);
  }

  function urlDaAba(aba) {
    return !aba || aba.url === core.PAGINA_INICIAL ? paginaInicial : aba.url;
  }
  function urlExibida(url) {
    if (!url || url === paginaInicial || url === core.PAGINA_INICIAL) return '';
    return url;
  }

  function atualizarBarra() {
    const aba = abaAtiva();
    if (!aba) return;
    if (document.activeElement !== elEndereco) {
      elEndereco.value = urlExibida(aba.url);
    }
    $('cadeado').textContent = /^https:/.test(aba.url) ? '🔒'
      : aba.url === core.PAGINA_INICIAL ? '🏠' : '⚠️';
    $('btnVoltar').disabled = !aba.podeVoltar;
    $('btnAvancar').disabled = !aba.podeAvancar;
    const fav = favoritos.tem(aba.url);
    $('btnFavorito').textContent = fav ? '★' : '☆';
    $('btnFavorito').classList.toggle('favorito', fav);
    $('bloqueados').textContent = String(bloqueados);
    $('qtdAbas').textContent = String(abas.lista().length);
    $('carregando').hidden = !aba.carregando;
    document.title = (aba.titulo || 'Navegador') + ' — StarkOS';
  }

  function salvar() {
    if (!ponte || !ponte.salvar) return;
    ponte.salvar({
      favoritos: favoritos.lista(), historico: historico.lista(),
      abas: abas.lista().map(a => a.url),
    }).catch(() => {});
  }

  /* ---------- abas / elementos da página ---------- */
  function criarElemento(aba) {
    let el;
    if (ponte && !ponte.modoTeste) {
      el = document.createElement('webview');
      el.setAttribute('partition', particao);
      if (guestPreload) el.setAttribute('preload', guestPreload);
      el.setAttribute('allowpopups', '');
      el.setAttribute('webpreferences', 'contextIsolation=yes,sandbox=yes');
    } else {
      el = document.createElement('iframe');
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-fullscreen');
      el.setAttribute('allowfullscreen', '');
      el.setAttribute('allow', 'fullscreen; autoplay');
    }
    el.dataset.aba = aba.id;
    el.src = urlDaAba(aba);
    elPaginas.appendChild(el);
    elementos.set(aba.id, el);
    ligarEventosPagina(aba, el);
    return el;
  }

  function mostrarAbaAtiva() {
    const ativa = abaAtiva();
    for (const [id, el] of elementos) {
      el.classList.toggle('oculta', !ativa || id !== ativa.id);
    }
    atualizarBarra();
  }

  function novaAba(url) {
    const aba = abas.nova(url || core.PAGINA_INICIAL);
    criarElemento(aba);
    mostrarAbaAtiva();
    mostrarBarra();
    salvar();
    return aba;
  }

  function fecharAba(id) {
    const el = elementos.get(id);
    if (el) { el.remove(); elementos.delete(id); }
    abas.fechar(id);
    if (!elementos.has(abaAtiva().id)) criarElemento(abaAtiva());
    mostrarAbaAtiva();
    salvar();
  }

  function navegar(url) {
    const aba = abaAtiva();
    const el = elAtivo();
    if (!aba || !el) return;
    abas.atualizar(aba.id, { url, carregando: true });
    el.src = urlDaAba({ url });
    atualizarBarra();
    mostrarBarra();
    salvar();
  }

  function registrarVisita(aba) {
    if (aba && aba.url && aba.url !== core.PAGINA_INICIAL) {
      historico.registrar(aba.url, aba.titulo);
      salvar();
    }
  }

  function ligarEventosPagina(aba, el) {
    const ehWebview = el.tagName === 'WEBVIEW';
    const aoNavegar = url => {
      const interna = !url || url === paginaInicial;
      abas.atualizar(aba.id, {
        url: interna ? core.PAGINA_INICIAL : url, carregando: false,
        podeVoltar: ehWebview && el.canGoBack ? el.canGoBack() : aba.podeVoltar,
        podeAvancar: ehWebview && el.canGoForward ? el.canGoForward() : false,
      });
      if (abaAtiva() && abaAtiva().id === aba.id) atualizarBarra();
      registrarVisita(abas.lista().find(a => a.id === aba.id));
      aplicarTema(el);
    };
    if (ehWebview) {
      el.addEventListener('did-start-loading', () => {
        abas.atualizar(aba.id, { carregando: true }); atualizarBarra();
      });
      el.addEventListener('did-stop-loading', () => {
        abas.atualizar(aba.id, { carregando: false }); atualizarBarra();
      });
      el.addEventListener('did-navigate', e => aoNavegar(e.url));
      el.addEventListener('did-navigate-in-page', e => {
        if (e.isMainFrame) aoNavegar(e.url);
      });
      el.addEventListener('page-title-updated', e => {
        abas.atualizar(aba.id, { titulo: e.title });
        registrarVisita(abas.lista().find(a => a.id === aba.id));
        atualizarBarra();
      });
      el.addEventListener('did-fail-load', e => {
        if (e.errorCode === -3) return; // abortado (troca de página)
        abas.atualizar(aba.id, { carregando: false });
        toast('Não carregou: ' + (e.errorDescription || 'sem conexão?'));
        atualizarBarra();
      });
    } else {
      el.addEventListener('load', () => {
        let url = el.src;
        try { url = el.contentWindow.location.href; } catch (e) { /* cross-origin */ }
        let titulo = null;
        try { titulo = el.contentDocument.title; } catch (e) { /* idem */ }
        if (titulo) abas.atualizar(aba.id, { titulo });
        aoNavegar(url);
      });
    }
  }

  async function aplicarTema(el) {
    if (!cfg.temaEscuro || !el) return;
    try {
      if (el.tagName === 'WEBVIEW' && el.insertCSS) {
        if (el.__chaveTema) {
          try { await el.removeInsertedCSS(el.__chaveTema); } catch (e) { /* trocou */ }
        }
        el.__chaveTema = await el.insertCSS(guest.CSS_TEMA);
      } else if (el.contentDocument) {
        const st = el.contentDocument.createElement('style');
        st.textContent = guest.CSS_TEMA;
        el.contentDocument.head.appendChild(st);
      }
    } catch (e) { /* página ainda carregando: próximo load aplica */ }
  }

  /* ---------- falar com a página ---------- */
  async function executar(expr) {
    const el = elAtivo();
    if (!el) return null;
    try {
      if (el.tagName === 'WEBVIEW') return await el.executeJavaScript(expr, true);
      return el.contentWindow.eval(expr);
    } catch (e) { return null; }
  }
  const guestId = () => {
    const el = elAtivo();
    return el && el.getWebContentsId ? el.getWebContentsId() : 0;
  };

  async function clicarPagina(x, y, fase) {
    if (ponte && ponte.clicar) {
      return ponte.clicar({ guestId: guestId(), x, y, fase });
    }
    return { ok: false };
  }

  /* ---------- painel (View / Menu / X) ---------- */
  function abrirPainel(titulo, sub, itens) {
    painel = { titulo, itens, sel: itens.findIndex(i => !i.secao) };
    if (painel.sel < 0) painel.sel = 0;
    $('painelTitulo').textContent = titulo;
    $('painelSub').textContent = sub || '';
    elPainel.hidden = false;
    desenharPainel();
  }
  function fecharPainel() { painel = null; elPainel.hidden = true; }
  function desenharPainel() {
    if (!painel) return;
    elLista.innerHTML = painel.itens.map((item, i) => {
      if (item.secao) return `<div class="painelSecao">${item.secao}</div>`;
      return `<div class="painelItem${i === painel.sel ? ' sel' : ''}" data-i="${i}">
        <div>${item.rotulo}${item.desc ? `<small>${item.desc}</small>` : ''}</div>
        ${item.marca ? `<span class="marca">${item.marca}</span>` : ''}</div>`;
    }).join('');
    const sel = elLista.querySelector('.painelItem.sel');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }
  function moverPainel(delta) {
    if (!painel) return;
    let i = painel.sel;
    for (let passo = 0; passo < painel.itens.length; passo++) {
      i = (i + delta + painel.itens.length) % painel.itens.length;
      if (!painel.itens[i].secao) break;
    }
    painel.sel = i;
    desenharPainel();
  }
  function ativarPainel() {
    if (!painel) return;
    const item = painel.itens[painel.sel];
    if (!item || item.secao) return;
    if (!item.fica) fecharPainel();
    if (item.acao) item.acao();
  }

  function painelView() {
    const ativa = abaAtiva();
    const itens = [{ secao: 'Abas · LB/RB troca' }];
    abas.lista().forEach((aba, i) => itens.push({
      rotulo: (aba.id === ativa.id ? '● ' : '○ ') + (aba.titulo || 'Aba'),
      desc: urlExibida(aba.url) || 'Início',
      marca: abas.lista().length > 1 ? 'X fecha' : '',
      acao: () => { abas.ativar(i); mostrarAbaAtiva(); mostrarBarra(); },
      fecharAba: aba.id,
    }));
    itens.push({ rotulo: '+ Nova aba', acao: () => novaAba() });
    itens.push({ secao: 'Favoritos' });
    const favs = favoritos.lista();
    if (!favs.length) itens.push({ rotulo: 'Nenhum favorito ainda', desc: 'Menu → Favoritar esta página', acao: () => {} });
    favs.forEach(f => itens.push({
      rotulo: '★ ' + f.titulo, desc: f.url,
      acao: () => navegar(f.url),
    }));
    itens.push({ secao: 'Histórico' });
    const hist = historico.lista().slice(0, 20);
    if (!hist.length) itens.push({ rotulo: 'Histórico vazio', acao: () => {} });
    hist.forEach(h => itens.push({
      rotulo: h.titulo, desc: h.url, acao: () => navegar(h.url),
    }));
    abrirPainel('Abas e favoritos', ativa.titulo || '', itens);
  }

  function painelMenu() {
    const aba = abaAtiva();
    const fav = favoritos.tem(aba.url);
    abrirPainel('Navegador', urlExibida(aba.url) || 'Início', [
      { rotulo: 'Endereço ou busca', desc: 'Y · teclado do StarkOS', acao: pedirEndereco },
      { rotulo: '+ Nova aba', acao: () => novaAba() },
      { rotulo: fav ? '★ Desfavoritar esta página' : '☆ Favoritar esta página',
        acao: alternarFavorito },
      { rotulo: 'Recarregar', acao: recarregar },
      { rotulo: 'Abas, favoritos e histórico', desc: 'View', acao: painelView },
      { rotulo: 'Baixar foto/vídeo p/ Galeria', desc: 'Start sobre a foto/vídeo',
        acao: () => baixarMidia(false) },
      { rotulo: 'Baixar e usar como plano de fundo',
        acao: () => baixarMidia(true) },
      { rotulo: 'Bloqueador de anúncios: ' + (cfg.bloqueador ? 'ligado' : 'desligado'),
        desc: bloqueados + ' bloqueado(s) nesta sessão',
        acao: () => definirConfig({ bloqueador: !cfg.bloqueador }) },
      { rotulo: 'Tema escuro: ' + (cfg.temaEscuro ? 'ligado' : 'desligado'),
        acao: () => definirConfig({ tema_escuro: !cfg.temaEscuro }) },
      { rotulo: 'Limpar histórico', acao: () => {
        historico.limpar(); salvar(); toast('Histórico limpo'); } },
      { rotulo: 'Sair do Navegador', desc: 'volta p/ tela inicial', acao: sair },
    ]);
  }

  async function painelContexto() {
    const info = await alvoAtual();
    const alvo = core.classificarAlvo(info);
    const aba = abaAtiva();
    const itens = [];
    if (alvo.tipo === 'link') {
      itens.push({ rotulo: 'Abrir link', desc: alvo.href,
        acao: () => navegar(alvo.href) });
      itens.push({ rotulo: 'Abrir link em nova aba',
        acao: () => novaAba(alvo.href) });
      itens.push({ rotulo: 'Copiar link',
        acao: () => copiar(alvo.href) });
    }
    if (alvo.tipo === 'foto' || alvo.tipo === 'video') {
      itens.push({ rotulo: 'Baixar ' + (alvo.tipo === 'video' ? 'vídeo' : 'foto') + ' p/ Galeria',
        acao: () => baixarMidia(false, info) });
      itens.push({ rotulo: 'Baixar e usar como plano de fundo',
        acao: () => baixarMidia(true, info) });
    }
    if (alvo.tipo === 'texto') {
      itens.push({ rotulo: 'Escrever aqui', desc: 'teclado do StarkOS',
        acao: () => abrirTecladoCampo(alvo.modo) });
    }
    itens.push({ rotulo: 'Favoritar esta página', acao: alternarFavorito });
    itens.push({ rotulo: 'Copiar endereço', acao: () => copiar(aba.url) });
    itens.push({ rotulo: 'Recarregar', acao: recarregar });
    itens.push({ rotulo: 'Voltar', acao: voltar });
    abrirPainel('Opções', (info && info.rotulo) || aba.titulo || '', itens);
  }

  /* ---------- ações ---------- */
  function recarregar() {
    const el = elAtivo();
    if (el && el.reload) el.reload();
    else if (el) el.src = el.src;
    mostrarBarra();
  }
  function voltar() {
    const el = elAtivo();
    const aba = abaAtiva();
    if (el && el.canGoBack && el.canGoBack()) { el.goBack(); return true; }
    if (ponte && ponte.modoTeste && el && el.contentWindow) {
      try { el.contentWindow.history.back(); return true; } catch (e) { /* segue */ }
    }
    return !!(aba && aba.podeVoltar);
  }
  function avancar() {
    const el = elAtivo();
    if (el && el.canGoForward && el.canGoForward()) el.goForward();
  }
  function sair() {
    if (ponte && ponte.fechar) ponte.fechar();
    toast('Saindo do Navegador…');
  }
  function copiar(texto) {
    if (ponte && ponte.copiar) {
      ponte.copiar(texto).then(r => toast(r && r.ok ? 'Copiado' : 'Não consegui copiar'));
    }
  }
  function alternarFavorito() {
    const aba = abaAtiva();
    const r = favoritos.alternar(aba.url, aba.titulo);
    if (!r.ok) { toast('A página inicial não entra nos favoritos'); return; }
    salvar(); atualizarBarra();
    toast(r.favorito ? '★ Favoritado' : 'Tirado dos favoritos');
  }
  async function definirConfig(dados) {
    if (dados.bloqueador !== undefined) cfg.bloqueador = !!dados.bloqueador;
    if (dados.tema_escuro !== undefined) cfg.temaEscuro = !!dados.tema_escuro;
    if (ponte && ponte.config) {
      const r = await ponte.config(dados).catch(() => null);
      if (r && r.config) cfg = r.config;
    }
    aplicarTema(elAtivo());
    toast('Bloqueador ' + (cfg.bloqueador ? 'ligado' : 'desligado')
      + ' · tema escuro ' + (cfg.temaEscuro ? 'ligado' : 'desligado'));
  }

  function pedirEndereco() {
    mostrarBarra(true);
    elEndereco.focus();
    elEndereco.select();
    if (ponte && ponte.teclado) {
      ponte.teclado({
        titulo: 'Endereço ou busca',
        textoInicial: urlExibida(abaAtiva().url),
        selecionado: true,
      }).then(r => {
        if (r && !r.ok) toast(r.erro || 'teclado não abriu');
      }).catch(() => {});
    }
  }

  function abrirTecladoCampo(modo) {
    if (ponte && ponte.teclado) {
      ponte.teclado({ titulo: modo === 'senha' ? 'Senha' : 'Teclado', modo })
        .then(r => { if (r && !r.ok) toast(r.erro || 'teclado não abriu'); })
        .catch(() => {});
    }
  }

  async function alvoAtual() {
    const info = await executar(guest.expAlvoEm(cursor.x, cursor.y));
    if (info && (info.tag !== 'body' && info.tag !== 'html')) return info;
    return executar(guest.EXP_ALVO_FOCADO);
  }

  async function baixarMidia(comoPapel, infoPronta) {
    const info = infoPronta || await alvoAtual();
    const alvo = core.classificarAlvo(info);
    if ((alvo.tipo !== 'foto' && alvo.tipo !== 'video') || !alvo.src) {
      toast('Aponte o cursor p/ uma foto ou vídeo e aperte Start');
      return { ok: false };
    }
    if (!ponte || !ponte.baixarMidia) {
      toast('Download p/ Galeria não ligado nesta fase');
      return { ok: false };
    }
    toast('Baixando p/ Galeria…');
    const r = await ponte.baixarMidia({
      url: alvo.src, tipo: alvo.tipo, comoPapel: !!comoPapel,
    }).catch(e => ({ ok: false, erro: String(e && e.message || e) }));
    if (r && r.ok) {
      ultimaMidiaBaixada = r;
      toast('Na Galeria: ' + r.nome
        + (comoPapel ? (r.papel && r.papel.ok
          ? ' · plano de fundo aplicado' : ' · plano de fundo não aplicou') : ''));
    } else {
      toast((r && r.erro) || 'Não consegui baixar');
    }
    return r;
  }

  /* ---------- A / B / cruzinha ---------- */
  async function apertarA() {
    if (painel) { ativarPainel(); return; }
    // Cursor sobre a barra visível: clica no botão da casca.
    if (elBarra.classList.contains('visivel') && cursor.y < 76) {
      const el = document.elementFromPoint(cursor.x, cursor.y);
      if (el && el !== elEndereco && el.closest('#barra')) { el.click(); return; }
      if (el === elEndereco) { pedirEndereco(); return; }
    }
    const video = await executar(guest.EXP_VIDEO_ESTADO);
    if (video && video.telaCheia) {
      const passo = core.passoVideo(video, 'a');
      if (passo) await executar(guest.expVideoAcao(passo.acao));
      return;
    }
    const info = await alvoAtual();
    const alvo = core.classificarAlvo(info);
    aSegurado = true;
    await clicarPagina(cursor.x, cursor.y, 'down');
    if (alvo.tipo === 'texto') {
      // Clique foca o campo; teclado StarkOS abre ao vivo (o guest
      // também avisa no focusin — o main ignora o segundo pedido).
      abrirTecladoCampo(alvo.modo);
    }
  }
  async function soltarA() {
    if (!aSegurado) return;
    aSegurado = false; arrastando = false;
    elCursor.classList.remove('apertado');
    await clicarPagina(cursor.x, cursor.y, 'up');
  }

  async function apertarB() {
    if (painel) { fecharPainel(); return; }
    const modal = await executar(guest.EXP_MODAL);
    if (modal && modal.aberto) {
      const r = await executar(guest.EXP_FECHAR_MODAL);
      if (r && r.fechou) { toast('Fechado'); return; }
    }
    const video = await executar(guest.EXP_VIDEO_ESTADO);
    if (video && video.telaCheia) {
      await executar(guest.expVideoAcao('tela-cheia'));
      telaCheiaVideo = false;
      return;
    }
    if (voltar()) { mostrarBarra(); return; }
    sair(); // sem voltar: B sai p/ home (nunca preso)
  }

  async function cruzinha(direcao) {
    if (painel) {
      if (direcao === 'baixo') moverPainel(1);
      else if (direcao === 'cima') moverPainel(-1);
      return;
    }
    const dados = await executar(guest.EXP_CANDIDATOS);
    if (!dados || !dados.itens || !dados.itens.length) {
      if (direcao === 'cima') mostrarBarra();
      return;
    }
    const atual = dados.focoIdx >= 0 ? dados.itens[dados.focoIdx] : null;
    const escolhido = core.escolherEspacial(atual, dados.itens, direcao);
    if (!escolhido) {
      if (direcao === 'cima') mostrarBarra();
      else if (direcao === 'baixo') rolarPagina(0, innerHeight * 0.7);
      return;
    }
    const info = await executar(guest.expFocar(escolhido.idx));
    if (info && info.ret) {
      cursor.x = info.ret.x + info.ret.largura / 2;
      cursor.y = info.ret.y + info.ret.altura / 2;
      await atualizarMagneto(true);
      desenharCursor(!!alvoMagneto);
    }
  }

  function rolarPagina(dx, dy) {
    if (ponte && ponte.rolar) {
      ponte.rolar({ guestId: guestId(), x: cursor.x, y: cursor.y, dx, dy })
        .catch(() => {});
    }
  }

  async function gatilho(botao) { // LT/RT
    const video = await executar(guest.EXP_VIDEO_ESTADO);
    if (video && video.telaCheia) {
      const passo = core.passoVideo(video, botao);
      if (passo) {
        await executar(guest.expVideoAcao(passo.acao, passo.tempo));
        toast((passo.delta < 0 ? '⏪ -10s' : '⏩ +10s'));
      }
      return;
    }
    rolarPagina(0, (botao === 'lt' ? -1 : 1) * innerHeight * 0.85);
  }

  function tratarBotao(botao, fase) {
    if (suspenso) return; // teclado/Guide mandam agora
    if (fase === 'soltou') {
      if (botao === 'a') soltarA();
      return;
    }
    switch (botao) {
      case 'a': elCursor.classList.add('apertado'); apertarA(); break;
      case 'b': apertarB(); break;
      case 'x':
        if (painel && painel.itens[painel.sel] && painel.itens[painel.sel].fecharAba) {
          fecharAba(painel.itens[painel.sel].fecharAba);
          painelView();
        } else if (!painel) painelContexto();
        break;
      case 'y': if (!painel) pedirEndereco(); break;
      case 'lb': case 'rb': {
        if (painel) break;
        const aba = abas.vizinha(botao === 'lb' ? -1 : 1);
        if (!elementos.has(aba.id)) criarElemento(aba);
        mostrarAbaAtiva(); mostrarBarra();
        toast('Aba: ' + (aba.titulo || 'Início'));
        break;
      }
      case 'lt': case 'rt': if (!painel) gatilho(botao); break;
      case 'view': painel ? fecharPainel() : painelView(); break;
      case 'menu': painel ? fecharPainel() : painelMenu(); break;
      case 'start': if (!painel) baixarMidia(false); break;
      case 'cima': case 'baixo': case 'esquerda': case 'direita':
        cruzinha(botao); break;
      default: break;
    }
  }
  // Start/Menu no mapping standard: Menu=9; Start antigo = Menu.
  // O baixar foto/vídeo do João é o Start: no controle Xbox atual
  // é o mesmo botão Menu — então segurar Menu baixa, toque abre menu.
  // (O leitor emite 'menu'; o toque longo é tratado no loop abaixo.)

  function desenharCursor(grudado) {
    elCursor.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
    elCursor.classList.toggle('grudado', !!grudado);
    elCursor.classList.remove('sumido');
    clearTimeout(cursorTimer);
    if (telaCheiaVideo) {
      cursorTimer = setTimeout(() => elCursor.classList.add('sumido'), 2500);
    }
    if (cursor.y < 26) mostrarBarra();
  }

  async function atualizarMagneto(forcar) {
    const agora = performance.now();
    if (buscandoMagneto || painel) return;
    if (!forcar && agora - ultimoMagneto < 90) return;
    ultimoMagneto = agora; buscandoMagneto = true;
    try {
      alvoMagneto = await executar(
        guest.expMagneto(cursor.x, cursor.y, core.CURSOR.RAIO_MAGNETO));
    } finally { buscandoMagneto = false; }
  }

  let menuDesde = 0, menuBaixou = false;
  function loop(agora) {
    const dt = agora - ultimoQuadro;
    ultimoQuadro = agora;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find(Boolean);
    if (pad && !suspenso) {
      for (const ev of leitorPad(pad, agora)) {
        if (ev.botao === 'menu') {
          if (ev.fase === 'apertou') { menuDesde = agora; menuBaixou = false; }
          else if (ev.fase === 'soltou') {
            if (!menuBaixou) tratarBotao('menu', 'apertou');
            menuDesde = 0;
          }
          continue;
        }
        tratarBotao(ev.botao, ev.fase);
      }
      if (menuDesde && !menuBaixou && agora - menuDesde >= 650 && !painel) {
        menuBaixou = true; // Start segurado = baixar foto/vídeo
        baixarMidia(false);
      }
      if (!painel) {
        const passo = core.passoCursor(cursor,
          { lx: pad.axes[0] || 0, ly: pad.axes[1] || 0 }, dt,
          { largura: innerWidth, altura: innerHeight }, alvoMagneto);
        const moveu = Math.abs(passo.x - cursor.x) > 0.1
          || Math.abs(passo.y - cursor.y) > 0.1;
        cursor = { x: passo.x, y: passo.y };
        desenharCursor(passo.grudado);
        if (moveu) {
          atualizarMagneto();
          if (aSegurado) {
            arrastando = true;
            clicarPagina(cursor.x, cursor.y, 'move');
          }
        }
        const rol = core.passoRolagem(
          { rx: pad.axes[2] || 0, ry: pad.axes[3] || 0 }, dt);
        if (Math.abs(rol.dy) > 0.5 || Math.abs(rol.dx) > 0.5) {
          rolarPagina(rol.dx, rol.dy);
        }
      }
    }
    requestAnimationFrame(loop);
  }

  /* ---------- barra (mouse/toque também funcionam) ---------- */
  $('btnVoltar').addEventListener('click', () => voltar());
  $('btnAvancar').addEventListener('click', avancar);
  $('btnRecarregar').addEventListener('click', recarregar);
  $('btnFavorito').addEventListener('click', alternarFavorito);
  $('btnAbas').addEventListener('click', painelView);
  $('formEndereco').addEventListener('submit', e => {
    e.preventDefault();
    const destino = core.normalizarEntrada(elEndereco.value);
    if (destino.tipo === 'bloqueado') { toast(destino.erro); return; }
    elEndereco.blur();
    navegar(destino.url);
  });
  elEndereco.addEventListener('focus', () => mostrarBarra(true));
  elEndereco.addEventListener('blur', () => mostrarBarra());
  // Mouse de verdade só assume o cursor quando ele SE MOVE: o
  // primeiro mousemove (sintético em 0,0 ao abrir, ou o mouse
  // parado onde estava) não pode arrancar o cursor do centro.
  let ultimoMouse = null;
  addEventListener('mousemove', e => {
    const pos = { x: e.clientX, y: e.clientY };
    const moveu = ultimoMouse
      && (Math.abs(pos.x - ultimoMouse.x) > 1
        || Math.abs(pos.y - ultimoMouse.y) > 1);
    ultimoMouse = pos;
    if (!moveu) return;
    cursor = pos;
    desenharCursor(false);
    atualizarMagneto();
  });
  elLista.addEventListener('click', e => {
    const item = e.target.closest('.painelItem');
    if (!item) return;
    painel.sel = Number(item.dataset.i);
    ativarPainel();
  });

  /* ---------- eventos do main ---------- */
  if (ponte && ponte.onEvento) {
    ponte.onEvento(ev => {
      if (!ev) return;
      if (ev.tipo === 'nova-aba' && ev.url) novaAba(ev.url);
      else if (ev.tipo === 'ir' && ev.url) navegar(ev.url);
      else if (ev.tipo === 'suspenso') {
        suspenso = !!(ev.motivos && ev.motivos.length);
        if (!suspenso) { mostrarBarra(); elEndereco.blur(); }
      } else if (ev.tipo === 'bloqueados' || ev.tipo === 'popup-bloqueado') {
        bloqueados = ev.total || bloqueados + 1;
        atualizarBarra();
        if (ev.tipo === 'popup-bloqueado') toast('🛡 Popup bloqueado');
      } else if (ev.tipo === 'tela-cheia') {
        telaCheiaVideo = !!ev.cheia;
        desenharCursor(false);
      } else if (ev.tipo === 'contexto') {
        cursor = { x: ev.x, y: ev.y };
        desenharCursor(false);
        painelContexto();
      } else if (ev.tipo === 'download') {
        toast(ev.estado === 'completed'
          ? 'Na Galeria: ' + ev.nome : 'Download ' + ev.estado);
      } else if (ev.tipo === 'config' && ev.config) {
        cfg = ev.config; aplicarTema(elAtivo());
      }
    });
  }

  /* ---------- abertura ---------- */
  async function iniciar() {
    let estado = null;
    if (ponte && ponte.estado) {
      estado = await ponte.estado().catch(() => null);
    }
    if (estado && estado.ok !== false) {
      cfg = estado.config || cfg;
      favoritos.carregar(estado.favoritos);
      historico.carregar(estado.historico);
      bloqueados = estado.bloqueados || 0;
      guestPreload = estado.guestPreload || '';
      paginaInicial = estado.paginaInicial || '';
      particao = estado.particao || particao;
      const urls = (estado.abas && estado.abas.length)
        ? estado.abas : [core.PAGINA_INICIAL];
      abas = core.criarAbas(urls);
    }
    if (!paginaInicial) paginaInicial = 'inicio-navegador.html';
    for (const aba of abas.lista()) criarElemento(aba);
    mostrarAbaAtiva();
    desenharCursor(false);
    mostrarBarra();
    requestAnimationFrame(loop);
  }
  iniciar();

  // Gancho de teste/uso headless (lê estado como o João vê na tela).
  window.__navegador = {
    estado: () => ({
      abas: abas.lista(), ativa: abaAtiva(), cursor: { ...cursor },
      painel: painel ? { titulo: painel.titulo, sel: painel.sel,
        itens: painel.itens.map(i => i.secao || i.rotulo) } : null,
      barraVisivel: elBarra.classList.contains('visivel'),
      endereco: elEndereco.value, bloqueados, suspenso,
      favoritos: favoritos.lista(), historico: historico.lista(),
      config: { ...cfg }, ultimaMidiaBaixada,
    }),
    tratarBotao, navegar, novaAba,
  };
})();
