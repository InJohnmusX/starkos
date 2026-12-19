'use strict';
/*
 * Árbitro de foco (Fase 4) — módulo PURO, sem Electron, sem processo,
 * sem janela. Ele só DECIDE quem pode trazer uma janela pra frente
 * quando vários donos pedem ao mesmo tempo:
 *   - ajudante Fase 2 (controle / front|<hwnd>, só quando o main pede);
 *   - ajudante invisível Fase 4 (área de trabalho/barra apareceu,
 *     app abriu/fechou, janela estranha surgiu);
 *   - Guide, teclado, Snap/PiP, Navegador, YouTube e a tela do UAC.
 * Quem executa é o main (win.show/focus, front|, invisivel.voltar(),
 * minimizar a estranha...). Aqui nada é executado.
 *
 * API
 * ---
 *   const { criarArbitro } = require('./arbitro-foco');
 *   const arbitro = criarArbitro({ agora: () => Date.now(),   // injetável p/ teste
 *                                  janelaDedupeMs: 700 });    // opcional
 *   const decisao = arbitro.decidir(evento, estado);
 *   // decisao = { acao, alvo, motivo, origem, deduplicado, pendenteHome }
 *   arbitro.registrarPedido(pedido); // ação já executada FORA do decidir
 *   arbitro.situacao();              // { pendenteHome, pendenteAlvo, ... }
 *   arbitro.limpar();                // zera dedupe + pendente (ex.: voltar pro Windows)
 *
 * EVENTO (string curta ou objeto { tipo, ... })
 * --------------------------------------------
 *   'win-d'            área de trabalho apareceu (Win+D / barra / desktop).
 *                      Aliases: 'area-de-trabalho', 'desktop'.
 *   'app-fechou'       jogo/app externo fechou. Alias: 'fechou' (invisível).
 *   'app-abriu'        jogo/app adotado/aberto. Alias: 'app' (invisível),
 *                      com categoria: 'jogo'|'app'.
 *   'frente-estranha'  janela de fora pulou pra frente (invisível).
 *                      Aceita processo/hwnd/pid p/ dedupe.
 *   'uac'              tela de permissão na frente. Também aceita o evento
 *                      do invisível { tipo:'aviso', qual:'uac' }.
 *   'uac-saiu'         UAC sumiu (Sim/Não respondido ou cancelado).
 *   'foco'             evento de foco COMUM (automático): { tipo:'foco',
 *                      quem:'casa'|'jogo'|'snap'|... } — formato do invisível.
 *   'pedido'           pedido de trazer algo: { tipo:'pedido', alvo, origem,
 *                      explicito?, hwnd?, pid? }. Alvos: 'home' (alias
 *                      'casa'), 'jogo', 'app', 'guide', 'teclado', 'snap'
 *                      (alias 'pip'), 'navegador', 'youtube', 'janela'
 *                      (front|<hwnd> da Fase 2, exige hwnd p/ dedupe fino).
 *   'guide-fechou' | 'teclado-fechou' | 'snap-fechou' |
 *   'navegador-fechou' | 'youtube-fechou'
 *                      superfície nossa fechou: decide pra onde o foco volta.
 *                      Aceita retorno:'home'|'jogo'|... quando o main sabe
 *                      de onde veio (ex.: Guide aberta da home -> 'home').
 *   'guide-abriu' | 'teclado-abriu' | 'snap-abriu' |
 *   'navegador-abriu' | 'youtube-abriu'
 *                      só confirma: nunca puxa de novo quem já abriu.
 *   Origens EXPLÍCITAS (gesto do João ou ordem do main): 'usuario',
 *   'main', 'guide', 'teclado', 'snap', 'navegador', 'youtube',
 *   'ajudante-fase2' (front só sai quando o main pede), ou explicito:true.
 *   Qualquer outra ('invisivel', 'sistema', sem origem) é AUTOMÁTICA.
 *   'pedido' sem origem conta como ordem do main (explícito).
 *
 * ESTADO (foto do momento, montada pelo main a cada evento)
 * ----------------------------------------------------------
 *   { guideAberta, tecladoAberto, uacNaFrente,
 *     snapAberto, snapFocado, navegadorAberto, youtubeAberto,
 *     jogoAberto,           // jogo/app externo vivo (depois do evento!)
 *     frente }              // 'home'|'jogo'|'guide'|'teclado'|'snap'|
 *                           // 'navegador'|'youtube'|'uac'|'estranha'|
 *                           // 'area-de-trabalho' (opcional, ajuda o dedupe)
 *   Cada flag aceita boolean ou objeto tipo guide.estado() ({aberta:true}).
 *   Aliases curtos também valem: guide, teclado, uac, pipFocado, appAberto...
 *
 * AÇÕES (decisao.acao — o main faz switch nisto)
 * ----------------------------------------------
 *   'trazer-home' 'trazer-jogo' (alvo diz 'jogo' ou 'app') 'trazer-guide'
 *   'trazer-teclado' 'trazer-snap' 'trazer-navegador' 'trazer-youtube'
 *   'trazer-janela'       front|<hwnd> da Fase 2 (decisao.hwnd)
 *   'minimizar-estranha'  minimizar a janela de fora (decisao.processo/hwnd)
 *   'manter-home' 'manter-jogo' 'manter-guide' 'manter-teclado'
 *   'manter-snap' 'manter-navegador' 'manter-youtube' 'manter-uac' 'manter'
 *        manter-X = NÃO trocar de dono. Se a área de trabalho cobriu a
 *        tela (Win+D), o main só refoca/mostra X de novo — sem puxar
 *        home/jogo por cima. 'manter' puro = não fazer nada.
 *
 * REGRAS (nesta ordem de prioridade)
 * ----------------------------------
 *   1. UAC na frente: NINGUÉM puxa nada (nem Guide, nem home, nem
 *      minimizar estranha). App fechou durante o UAC fica PENDENTE e
 *      a home só volta no 'uac-saiu' (se nada mais proteger).
 *   2. Guide/teclado abertos vencem: nada puxa home/jogo/navegador/
 *      YouTube/Snap por cima, nem minimiza estranha. Win+D com Guide
 *      aberta mantém a Guide; sem Guide (e com jogo vivo) devolve o
 *      jogo; sem jogo devolve a home. Teclado pode abrir SOBRE a Guide
 *      (campo de busca); Guide não abre sobre o teclado. Com os dois
 *      abertos quem manda é o teclado (é onde o João está digitando).
 *      Pra ir pra home a partir da Guide: fechar a Guide ANTES e só
 *      depois pedir — pedido com overlay aberto é recusado sempre.
 *      App fechou com overlay aberto: home fica pendente e volta
 *      quando Guide E teclado fecharem.
 *   3. Snap/PiP focado não é roubado por evento de foco comum, Win+D
 *      nem app que fechou (home fica pendente até o Snap fechar).
 *      Pedido explícito (duplo toque alternando jogo<->PiP, Guide,
 *      usuário) troca o foco normalmente.
 *   4. Navegador/YouTube abertos não são roubados por evento
 *      automático (foco comum, app fechou, Win+D mantém eles);
 *      pedido explícito (fechar e voltar pra home) passa.
 *   5. App fechou sem proteção: home volta (ou o outro jogo vivo,
 *      se estado.jogoAberto continuar true depois do fechamento).
 *   6. Janela estranha: minimiza só sem overlay e sem UAC.
 *   7. Dedupe: a mesma ação pro mesmo alvo (e mesmo hwnd/pid/processo,
 *      quando houver) dentro de janelaDedupeMs vira 'manter-*' com
 *      deduplicado:true — os dois ajudantes pedindo junto não martelam.
 *      Exceção: Win+D com a área de trabalho na frente é fato novo e
 *      passa mesmo repetido. decidir() registra sozinho o que liberou;
 *      registrarPedido() é p/ o main avisar o que executou por fora
 *      (ex.: front| que já saiu, Guide aberta pelo botão).
 *   Evento desconhecido/inválido: 'manter' — na dúvida, não puxa nada.
 */

const JANELA_DEDUPE_PADRAO_MS = 700;

const ORIGENS_EXPLICITAS = new Set([
  'usuario', 'main', 'guide', 'teclado', 'snap', 'navegador', 'youtube',
  'ajudante-fase2',
]);

const ALVOS = new Set([
  'home', 'jogo', 'app', 'guide', 'teclado', 'snap', 'navegador',
  'youtube', 'janela', 'estranha', 'uac',
]);

function normalizarAlvo(bruto) {
  if (typeof bruto !== 'string') return null;
  const a = bruto.trim().toLowerCase();
  if (a === 'casa') return 'home';
  if (a === 'pip') return 'snap';
  if (a === 'browser') return 'navegador';
  if (a === 'yt') return 'youtube';
  if (a === 'desktop' || a === 'area-de-trabalho' || a === 'área-de-trabalho') {
    return 'area-de-trabalho';
  }
  return ALVOS.has(a) ? a : null;
}

/* Alvo canônico p/ dedupe: 'app' e 'jogo' são a mesma janela externa. */
function alvoCanonico(alvo) {
  return alvo === 'app' ? 'jogo' : alvo;
}

function acaoTrazer(alvo) {
  return 'trazer-' + alvoCanonico(alvo);
}
function acaoManter(alvo) {
  return alvo ? 'manter-' + alvoCanonico(alvo) : 'manter';
}

/* Flag do estado: boolean, ou objeto estilo estado() ({aberta/aberto/focado}). */
function flag(valor) {
  if (typeof valor === 'boolean') return valor;
  if (valor && typeof valor === 'object') {
    return !!(valor.aberta || valor.aberto || valor.focado || valor.focada);
  }
  return !!valor;
}

function normalizarEstado(estado) {
  const e = (estado && typeof estado === 'object') ? estado : {};
  const frenteBruta = normalizarAlvo(e.frente);
  const est = {
    guideAberta: flag(e.guideAberta ?? e.guideAberto ?? e.guide),
    tecladoAberto: flag(e.tecladoAberto ?? e.tecladoAberta ?? e.teclado),
    uacNaFrente: flag(e.uacNaFrente ?? e.uac),
    snapAberto: flag(e.snapAberto ?? e.pipAberto ?? e.snap),
    snapFocado: flag(e.snapFocado ?? e.pipFocado ?? e.snapComFoco),
    navegadorAberto: flag(e.navegadorAberto ?? e.navegador),
    youtubeAberto: flag(e.youtubeAberto ?? e.youtube),
    jogoAberto: flag(e.jogoAberto ?? e.appAberto ?? e.jogo ?? e.app),
    frente: frenteBruta === 'app' ? 'jogo' : frenteBruta,
  };
  if (est.frente === 'uac') est.uacNaFrente = true;
  if (est.frente === 'snap') { est.snapAberto = true; est.snapFocado = true; }
  if (est.snapFocado) est.snapAberto = true;
  return est;
}

const TIPOS_EVENTO = {
  'win-d': 'win-d', 'wind': 'win-d', 'area-de-trabalho': 'win-d',
  'área-de-trabalho': 'win-d', 'desktop': 'win-d',
  'mostrar-area-de-trabalho': 'win-d',
  'app-fechou': 'app-fechou', 'fechou': 'app-fechou',
  'app-abriu': 'app-abriu', 'app': 'app-abriu', 'app-adotado': 'app-abriu',
  'frente-estranha': 'frente-estranha', 'janela-estranha': 'frente-estranha',
  'estranha': 'frente-estranha',
  'uac': 'uac', 'uac-na-frente': 'uac',
  'uac-saiu': 'uac-saiu', 'uac-fechou': 'uac-saiu',
  'foco': 'foco', 'pedido': 'pedido', 'trazer': 'pedido', 'front': 'pedido',
  'guide-abriu': 'guide-abriu', 'teclado-abriu': 'teclado-abriu',
  'snap-abriu': 'snap-abriu', 'navegador-abriu': 'navegador-abriu',
  'youtube-abriu': 'youtube-abriu',
  'guide-fechou': 'guide-fechou', 'teclado-fechou': 'teclado-fechou',
  'snap-fechou': 'snap-fechou', 'navegador-fechou': 'navegador-fechou',
  'youtube-fechou': 'youtube-fechou',
};

function normalizarEvento(evento) {
  const bruto = typeof evento === 'string' ? { tipo: evento } : evento;
  if (!bruto || typeof bruto !== 'object') return null;
  let tipo = typeof bruto.tipo === 'string' ? bruto.tipo.trim().toLowerCase() : '';
  // Evento do invisível: { tipo:'aviso', qual:'uac' }.
  if (tipo === 'aviso' && bruto.qual === 'uac') tipo = 'uac';
  tipo = TIPOS_EVENTO[tipo] || null;
  if (!tipo) return null;
  const origem = typeof bruto.origem === 'string' && bruto.origem
    ? bruto.origem.trim().toLowerCase()
    : (tipo === 'pedido' ? 'main' : 'invisivel');
  const explicito = bruto.explicito === true
    || (bruto.explicito !== false && ORIGENS_EXPLICITAS.has(origem));
  return {
    tipo,
    origem,
    explicito,
    alvo: normalizarAlvo(bruto.alvo ?? bruto.quem),
    categoria: bruto.categoria === 'app' ? 'app' : 'jogo',
    retorno: normalizarAlvo(bruto.retorno),
    hwnd: bruto.hwnd != null ? String(bruto.hwnd) : null,
    pid: bruto.pid != null ? String(bruto.pid) : null,
    processo: typeof bruto.processo === 'string' ? bruto.processo : null,
  };
}

function criarArbitro(opcoes = {}) {
  const op = (opcoes && typeof opcoes === 'object') ? opcoes : {};
  const agoraFn = typeof op.agora === 'function' ? op.agora : () => Date.now();
  const janelaDedupeMs = Number.isFinite(op.janelaDedupeMs) && op.janelaDedupeMs >= 0
    ? op.janelaDedupeMs : JANELA_DEDUPE_PADRAO_MS;

  const ultimos = new Map(); // chave -> { acao, alvo, quando }
  let pendenteAlvo = null;   // 'home'|'jogo' esperando proteção sair

  function agora() {
    const t = agoraFn();
    return Number.isFinite(t) ? t : Date.now();
  }
  function podar(t) {
    for (const [chave, reg] of ultimos) {
      if (t - reg.quando > janelaDedupeMs) ultimos.delete(chave);
    }
  }
  function chaveDe(acao, alvo, id) {
    return acao + '|' + alvoCanonico(alvo || '') + '|' + (id || '');
  }
  function registrar(acao, alvo, id, t) {
    const chave = chaveDe(acao, alvo, id);
    ultimos.set(chave, { acao, alvo: alvoCanonico(alvo || ''), quando: t });
    return chave;
  }

  /*
   * Avisa o árbitro de uma ação já executada fora do decidir(), pra
   * ele não repetir a mesma puxada logo em seguida. Aceita 'home',
   * { alvo:'janela', hwnd } ou { acao:'trazer-home', alvo:'home' }.
   * Devolve a chave registrada (ou null se o pedido não faz sentido).
   */
  function registrarPedido(pedido) {
    const p = typeof pedido === 'string' ? { alvo: pedido } : pedido;
    if (!p || typeof p !== 'object') return null;
    const alvo = normalizarAlvo(p.alvo ?? p.quem);
    if (!alvo) return null;
    const acao = typeof p.acao === 'string' && p.acao
      ? p.acao
      : (alvo === 'estranha' ? 'minimizar-estranha' : acaoTrazer(alvo));
    const id = p.hwnd != null ? String(p.hwnd)
      : p.pid != null ? String(p.pid)
      : (typeof p.processo === 'string' ? p.processo : null);
    const t = agora();
    podar(t);
    return registrar(acao, alvo, id, t);
  }

  function decidir(evento, estado) {
    const est = normalizarEstado(estado);
    const ev = normalizarEvento(evento);
    const t = agora();
    podar(t);

    function montar(acao, alvo, motivo, extra = {}) {
      const d = {
        acao, alvo: alvo || null, motivo,
        origem: ev ? ev.origem : null,
        deduplicado: !!extra.deduplicado,
        pendenteHome: pendenteAlvo === 'home',
      };
      if (ev && ev.hwnd) d.hwnd = ev.hwnd;
      if (ev && ev.pid) d.pid = ev.pid;
      if (ev && ev.processo) d.processo = ev.processo;
      return d;
    }
    function manter(alvo, motivo, extra) {
      return montar(acaoManter(alvo), alvo, motivo, extra);
    }
    /* Libera a ação, salvo repetição dentro da janela (sem martelar). */
    function permitir(acao, alvo, motivo, id) {
      const chave = chaveDe(acao, alvo, id);
      const anterior = ultimos.get(chave);
      const fatoNovo = ev && ev.tipo === 'win-d' && est.frente === 'area-de-trabalho';
      if (anterior && t - anterior.quando <= janelaDedupeMs && !fatoNovo) {
        return manter(alvo, 'repetido', { deduplicado: true });
      }
      registrar(acao, alvo, id, t);
      return montar(acao, alvo, motivo);
    }
    function trazer(alvo, motivo) {
      const id = alvo === 'janela' ? (ev.hwnd || ev.pid) : null;
      return permitir(acaoTrazer(alvo), alvo, motivo, id);
    }

    if (!ev) return manter(est.frente, 'evento-desconhecido');

    const overlay = est.tecladoAberto ? 'teclado'
      : est.guideAberta ? 'guide' : null;
    const motivoOverlay = overlay === 'teclado' ? 'teclado-aberto' : 'guide-aberta';
    const superficieAberta = est.youtubeAberto ? 'youtube'
      : est.navegadorAberto ? 'navegador' : null;

    /* Proteção que vale pra quase tudo, nesta ordem. Devolve a
     * decisão de manter, ou null se o caminho está livre. */
    function protecao(opc = {}) {
      if (est.uacNaFrente || ev.tipo === 'uac') return manter('uac', 'uac-na-frente');
      if (overlay && !opc.semOverlay) return manter(overlay, motivoOverlay);
      if (est.snapFocado && !ev.explicito && !opc.semSnap) {
        return manter('snap', 'snap-focado');
      }
      return null;
    }
    /* App fechou mas alguém protege: home/jogo fica pendente. */
    function pendenteDepois(decisao) {
      pendenteAlvo = est.jogoAberto ? 'jogo' : 'home';
      decisao.pendenteHome = pendenteAlvo === 'home';
      return decisao;
    }
    /* Pra onde o foco volta quando uma superfície nossa fecha. */
    function retornoPadrao(superficie) {
      if (ev.retorno && ALVOS.has(ev.retorno) && ev.retorno !== 'estranha'
        && ev.retorno !== 'uac' && ev.retorno !== 'janela') return ev.retorno;
      if (superficie === 'guide' || superficie === 'teclado') {
        if (est.youtubeAberto) return 'youtube';
        if (est.navegadorAberto) return 'navegador';
        return est.jogoAberto ? 'jogo' : 'home';
      }
      if (superficie === 'snap') return est.jogoAberto ? 'jogo' : 'home';
      return 'home'; // navegador/youtube nascem da home (retorno manda se não)
    }

    switch (ev.tipo) {
      case 'uac':
        return manter('uac', 'uac-na-frente');

      case 'uac-saiu': {
        // O estado já deve vir sem UAC; se ainda diz que tem, respeita.
        if (est.uacNaFrente) return manter('uac', 'uac-na-frente');
        if (overlay) return manter(overlay, motivoOverlay);
        if (est.snapFocado) return manter('snap', 'snap-focado');
        if (pendenteAlvo) {
          const alvo = pendenteAlvo; pendenteAlvo = null;
          return trazer(alvo, 'pendente-resolvido');
        }
        // Sem pendente o Windows devolve o foco sozinho: não martelar.
        return manter(est.frente, 'uac-saiu');
      }

      case 'win-d': {
        const p = protecao();
        if (p) return p;
        if (superficieAberta) return manter(superficieAberta, superficieAberta + '-aberto');
        return est.jogoAberto
          ? trazer('jogo', 'win-d-jogo-aberto')
          : trazer('home', 'win-d-sem-jogo');
      }

      case 'app-fechou': {
        const p = protecao();
        if (p) return pendenteDepois(p);
        if (superficieAberta) {
          return pendenteDepois(manter(superficieAberta, superficieAberta + '-aberto'));
        }
        pendenteAlvo = null;
        return est.jogoAberto
          ? trazer('jogo', 'app-fechou-outro-jogo-vivo')
          : trazer('home', 'app-fechou');
      }

      case 'frente-estranha': {
        // Minimiza só sem overlay e sem UAC. Snap/Navegador/YouTube
        // focados não impedem: minimizar a estranha não rouba o foco deles.
        if (est.uacNaFrente) return manter('uac', 'uac-na-frente');
        if (overlay) return manter(overlay, motivoOverlay);
        const id = ev.hwnd || ev.pid || ev.processo;
        return permitir('minimizar-estranha', 'estranha', 'janela-estranha', id);
      }

      case 'app-abriu': {
        const p = protecao();
        if (p) return p;
        if (superficieAberta && !ev.explicito) {
          return manter(superficieAberta, superficieAberta + '-aberto');
        }
        return trazer(ev.categoria, 'app-abriu');
      }

      case 'foco': {
        // Evento de foco comum: confirma, nunca rouba de quem protege.
        const quem = ev.alvo;
        if (quem === 'area-de-trabalho') {
          ev.tipo = 'win-d';
          return decidir({ tipo: 'win-d', origem: ev.origem, explicito: false }, estado);
        }
        if (quem === 'estranha') {
          return decidir({ tipo: 'frente-estranha', origem: ev.origem,
            hwnd: ev.hwnd, pid: ev.pid, processo: ev.processo }, estado);
        }
        if (est.uacNaFrente || quem === 'uac') return manter('uac', 'uac-na-frente');
        if (overlay && quem !== overlay) return manter(overlay, motivoOverlay);
        if (est.snapFocado && quem !== 'snap') return manter('snap', 'snap-focado');
        if (quem === 'home') {
          if (superficieAberta) return manter(superficieAberta, superficieAberta + '-aberto');
          return trazer('home', 'foco-casa');
        }
        if (quem === 'jogo' || quem === 'app') {
          // Jogo já na frente: confirmar sem puxar de novo. Só puxa se
          // quem está na frente é a área de trabalho ou uma estranha.
          if (est.frente === 'area-de-trabalho' || est.frente === 'estranha') {
            return trazer(quem, 'foco-jogo');
          }
          return manter('jogo', 'foco-jogo');
        }
        if (quem) return manter(quem, 'foco-comum');
        return manter(est.frente, 'foco-comum');
      }

      case 'pedido': {
        const alvo = ev.alvo;
        if (!alvo || alvo === 'estranha' || alvo === 'uac') {
          return manter(est.frente, 'pedido-invalido');
        }
        if (est.uacNaFrente) return manter('uac', 'uac-na-frente');
        if (alvo === 'teclado') {
          if (est.tecladoAberto) return manter('teclado', 'teclado-aberto');
          // Teclado abre sobre Guide/Navegador/YouTube (campo de busca);
          // sobre Snap focado, só com gesto explícito.
          if (est.snapFocado && !ev.explicito) return manter('snap', 'snap-focado');
          return trazer('teclado', 'pedido-teclado');
        }
        if (alvo === 'guide') {
          if (est.tecladoAberto) return manter('teclado', 'teclado-aberto');
          if (est.guideAberta) return manter('guide', 'guide-aberta');
          if (est.snapFocado && !ev.explicito) return manter('snap', 'snap-focado');
          return trazer('guide', 'pedido-guide');
        }
        if (overlay) return manter(overlay, motivoOverlay);
        if (alvo === 'snap') {
          if (est.snapFocado) return manter('snap', 'snap-focado');
          // PiP abrindo sozinho não rouba jogo/Navegador/YouTube.
          if (!ev.explicito && (est.jogoAberto || superficieAberta)) {
            return manter(superficieAberta || 'jogo', 'foco-comum');
          }
          return trazer('snap', 'pedido-snap');
        }
        // home / jogo / app / janela / navegador / youtube
        if (est.snapFocado && !ev.explicito) return manter('snap', 'snap-focado');
        if (superficieAberta && alvo !== superficieAberta && !ev.explicito) {
          return manter(superficieAberta, superficieAberta + '-aberto');
        }
        return trazer(alvo, ev.explicito ? 'pedido-explicito' : 'pedido-automatico');
      }

      case 'guide-abriu': case 'teclado-abriu': case 'snap-abriu':
      case 'navegador-abriu': case 'youtube-abriu': {
        const superficie = ev.tipo.replace('-abriu', '');
        if (est.uacNaFrente) return manter('uac', 'uac-na-frente');
        return manter(superficie, superficie + '-aberto');
      }

      case 'guide-fechou': case 'teclado-fechou': case 'snap-fechou':
      case 'navegador-fechou': case 'youtube-fechou': {
        const superficie = ev.tipo.replace('-fechou', '');
        if (est.uacNaFrente) return manter('uac', 'uac-na-frente');
        // O que continua aberto por cima continua mandando. O estado
        // já deve vir sem a superfície que fechou; se vier com ela,
        // ela mesma não se protege.
        const overlayRestante = superficie === 'teclado' ? (est.guideAberta ? 'guide' : null)
          : superficie === 'guide' ? (est.tecladoAberto ? 'teclado' : null)
          : overlay;
        if (overlayRestante) {
          return manter(overlayRestante,
            overlayRestante === 'teclado' ? 'teclado-aberto' : 'guide-aberta');
        }
        if (superficie !== 'snap' && est.snapFocado) return manter('snap', 'snap-focado');
        if (pendenteAlvo) {
          const alvo = pendenteAlvo; pendenteAlvo = null;
          return trazer(alvo, 'pendente-resolvido');
        }
        return trazer(retornoPadrao(superficie), 'retorno-' + superficie + '-fechou');
      }

      default:
        return manter(est.frente, 'evento-desconhecido');
    }
  }

  function situacao() {
    const t = agora();
    podar(t);
    return {
      pendenteHome: pendenteAlvo === 'home',
      pendenteAlvo,
      janelaDedupeMs,
      ultimosPedidos: [...ultimos.entries()].map(([chave, reg]) => ({
        chave, acao: reg.acao, alvo: reg.alvo, quando: reg.quando,
      })),
    };
  }

  function limpar() {
    ultimos.clear();
    pendenteAlvo = null;
  }

  return { decidir, registrarPedido, situacao, limpar };
}

module.exports = { criarArbitro, JANELA_DEDUPE_PADRAO_MS };
