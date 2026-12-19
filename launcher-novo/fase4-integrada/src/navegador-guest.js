'use strict';
/*
 * StarkOS Launcher Novo — Fase 3, mão do Navegador: lado da página.
 * Expressões avaliadas DENTRO da página aberta (webview.execute-
 * JavaScript no Electron; iframe same-origin nos testes headless).
 * Só devolvem retângulos/tipos — nunca o texto digitado em campo
 * (senha então, nem pensar). Quem decide é o núcleo
 * (navegador-core.js): espacial, magnetismo, classificação.
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.NavegadorGuest = api;
})(typeof self !== 'undefined' ? self : this, function () {

  const SELETOR_FOCAVEL = 'a[href],button,input,select,textarea,summary,'
    + '[tabindex]:not([tabindex="-1"]),[role="button"],[role="link"],'
    + '[contenteditable=""],[contenteditable="true"],video[controls]';

  // Funções comuns injetadas em cada expressão (página não tem core).
  const COMUM = `
    const __visivel = el => {
      if (!el || el.disabled) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none'
        && Number(cs.opacity) > 0.05;
    };
    const __ret = el => { const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, largura: r.width, altura: r.height }; };
    const __info = el => {
      if (!el) return null;
      const tag = (el.tagName || '').toLowerCase();
      const a = el.closest ? el.closest('a[href]') : null;
      const img = tag === 'img' ? el : (el.querySelector ? el.querySelector('img') : null);
      const vid = tag === 'video' ? el : (el.querySelector ? el.querySelector('video') : null);
      return {
        tag, tipo: (el.getAttribute && el.getAttribute('type')) || '',
        editavel: !!el.isContentEditable,
        href: a ? a.href : '',
        src: (vid && (vid.currentSrc || vid.src)) || (img && (img.currentSrc || img.src)) || '',
        imagem: !!img, video: !!vid,
        clicavel: tag === 'button' || (el.getAttribute && el.getAttribute('role') === 'button'),
        rotulo: ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('placeholder')))
          || el.innerText || el.value || '').toString().replace(/\\s+/g, ' ').trim().slice(0, 60),
        ret: __ret(el),
      };
    };
    const __focaveis = () => [...document.querySelectorAll(${JSON.stringify(SELETOR_FOCAVEL)})]
      .filter(__visivel).slice(0, 600);
  `;

  // Candidatos p/ cruzinha: marca índice estável nesta chamada.
  const EXP_CANDIDATOS = `(() => { ${COMUM}
    const lista = __focaveis();
    lista.forEach((el, i) => el.setAttribute('data-stark-idx', String(i)));
    const foco = document.activeElement;
    return {
      itens: lista.map((el, i) => ({ idx: i, ...__ret(el),
        tag: (el.tagName || '').toLowerCase(),
        rotulo: __info(el).rotulo })),
      focoIdx: lista.indexOf(foco),
      focoRet: foco && foco !== document.body ? __ret(foco) : null,
      rolagemY: window.scrollY, alturaPagina: document.documentElement.scrollHeight,
      alturaTela: window.innerHeight,
    };
  })()`;

  const expFocar = idx => `(() => { ${COMUM}
    const el = document.querySelector('[data-stark-idx="${Number(idx) || 0}"]');
    if (!el) return null;
    document.querySelectorAll('.stark-foco').forEach(e => e.classList.remove('stark-foco'));
    el.classList.add('stark-foco');
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return __info(el);
  })()`;

  // Alvo sob o cursor (A/X/Start): sobe até o clicável/editável/mídia.
  const expAlvoEm = (x, y) => `(() => { ${COMUM}
    let el = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
    if (!el) return null;
    const sobe = el.closest('a[href],button,input,select,textarea,video,img,'
      + '[role="button"],[role="link"],[contenteditable=""],[contenteditable="true"],label');
    return __info(sobe || el);
  })()`;

  const EXP_ALVO_FOCADO = `(() => { ${COMUM}
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    return __info(el);
  })()`;

  // Magnetismo: centro do clicável mais perto do cursor (raio do core).
  const expMagneto = (x, y, raio) => `(() => { ${COMUM}
    const px = ${Number(x) || 0}, py = ${Number(y) || 0}, raio = ${Number(raio) || 90};
    let melhor = null, melhorD = Infinity;
    for (const el of __focaveis()) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const cx = Math.max(r.left, Math.min(r.right, px));
      const cy = Math.max(r.top, Math.min(r.bottom, py));
      const d = Math.hypot(cx - px, cy - py);
      if (d < melhorD) { melhorD = d;
        melhor = { x: r.left + r.width / 2, y: r.top + r.height / 2,
          distancia: d, ret: __ret(el) }; }
    }
    return melhor && melhorD <= raio ? melhor : null;
  })()`;

  // Modal aberto? (B fecha modal antes de voltar página)
  const EXP_MODAL = `(() => { ${COMUM}
    const sels = 'dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]';
    for (const el of document.querySelectorAll(sels)) {
      if (__visivel(el)) return { aberto: true,
        rotulo: (el.getAttribute('aria-label') || '').slice(0, 60) };
    }
    return { aberto: false };
  })()`;

  const EXP_FECHAR_MODAL = `(() => { ${COMUM}
    const sels = 'dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]';
    let alvo = null;
    for (const el of document.querySelectorAll(sels)) if (__visivel(el)) { alvo = el; break; }
    if (!alvo) return { fechou: false, motivo: 'sem-modal' };
    // 1) Escape de verdade (a maioria dos modais fecha assim)
    for (const tipo of ['keydown', 'keyup']) {
      (document.activeElement || document).dispatchEvent(new KeyboardEvent(tipo,
        { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    }
    if (!__visivel(alvo)) return { fechou: true, via: 'escape' };
    // 2) <dialog> nativo
    if (alvo.tagName === 'DIALOG' && alvo.open) { alvo.close();
      return { fechou: true, via: 'dialog-close' }; }
    // 3) botão fechar óbvio dentro do modal
    const btn = [...alvo.querySelectorAll('button,[role="button"]')].find(b => {
      const t = ((b.getAttribute('aria-label') || '') + ' ' + (b.innerText || ''))
        .toLowerCase();
      return /fechar|close|×|✕/.test(t);
    });
    if (btn) { btn.click(); return { fechou: !__visivel(alvo), via: 'botao-fechar' }; }
    return { fechou: false, motivo: 'modal-nao-fechou' };
  })()`;

  const EXP_VIDEO_ESTADO = `(() => {
    const v = document.fullscreenElement && document.fullscreenElement.tagName === 'VIDEO'
      ? document.fullscreenElement
      : (document.fullscreenElement && document.fullscreenElement.querySelector
        ? document.fullscreenElement.querySelector('video') : null)
      || document.querySelector('video');
    if (!v) return null;
    return { tempo: v.currentTime || 0,
      duracao: Number.isFinite(v.duration) ? v.duration : null,
      pausado: !!v.paused, telaCheia: !!document.fullscreenElement,
      src: v.currentSrc || v.src || '' };
  })()`;

  const expVideoAcao = (acao, tempo) => `(() => {
    const v = (document.fullscreenElement && document.fullscreenElement.tagName === 'VIDEO')
      ? document.fullscreenElement : document.querySelector('video');
    if (!v) return { ok: false, motivo: 'sem-video' };
    const acao = ${JSON.stringify(String(acao || ''))};
    if (acao === 'buscar') v.currentTime = ${Number(tempo) || 0};
    else if (acao === 'pausar') v.pause();
    else if (acao === 'tocar') { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
    else if (acao === 'tela-cheia') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (v.requestFullscreen) v.requestFullscreen();
    }
    return { ok: true, tempo: v.currentTime || 0, pausado: !!v.paused };
  })()`;

  // Tema escuro sem quebrar a página: color-scheme (formulários/
  // rolagem escuros), foco StarkOS bem visível, cosmético anti-anúncio
  // específico (nada de inverter cor de foto/vídeo).
  const CSS_TEMA = `
    :root { color-scheme: dark !important; }
    html { scrollbar-color: #4a4a58 #141419; }
    ::selection { background: #ff2e88; color: #fff; }
    .stark-foco, :focus-visible {
      outline: 3px solid #ff2e88 !important;
      outline-offset: 2px !important;
      border-radius: 6px;
    }
    ins.adsbygoogle, iframe[src*="doubleclick"], iframe[src*="googlesyndication"],
    iframe[src*="amazon-adsystem"], [id^="google_ads_"], [id*="taboola"],
    [class*="taboola"], [id*="outbrain"], [class*="outbrain"],
    [class*="ad-banner"], [class*="banner-ad"], [id*="popunder"],
    div[data-ad-slot], aside[class*="advert"] {
      display: none !important;
    }
  `;

  return {
    SELETOR_FOCAVEL, CSS_TEMA, EXP_CANDIDATOS, expFocar, expAlvoEm,
    EXP_ALVO_FOCADO, expMagneto, EXP_MODAL, EXP_FECHAR_MODAL,
    EXP_VIDEO_ESTADO, expVideoAcao,
  };
});
