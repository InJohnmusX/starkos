#!/usr/bin/env node
// Teste headless do tema na fixture que reproduz o DOM real do Leanback
// (probe-pc2.json). Prova: seletores antigos casam 0, os novos casam nos
// elementos certos, foco vira gradiente rosa, kill switch volta ao normal.
// Screenshots em testes/saida/. Rodar: node testes/teste-tema.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert';
const require = createRequire(import.meta.url);
const { avaliarDiagnostico, EXPRESSAO_DIAGNOSTICO } = require('../../src/youtube-main.js');

const AQUI = path.dirname(new URL(import.meta.url).pathname);
const FIXTURE = path.join(AQUI, '..', 'leanback-fixture.html');
const CSS_TEMA = fs.readFileSync(path.join(AQUI, '..', '..', 'src', 'youtube-tema.css'), 'utf8');
const SAIDA = path.join(AQUI, '..', '..', 'previa');
fs.mkdirSync(SAIDA, { recursive: true });
// Mesmo padrão da mão shell/prévia: Chromium do cache do Playwright
// (o /opt/meta-chromium exige política WebGL e não sobe headless aqui).
function acharChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  if (fs.existsSync(cache))
    for (const d of fs.readdirSync(cache).sort().reverse())
      for (const rel of ['chrome-linux64/chrome',
                         'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const p = path.join(cache, d, rel);
        if (fs.existsSync(p)) return p;
      }
  return '/opt/meta-chromium/chrome';
}
const CHROME = acharChrome();

let passaram = 0;
function ok(nome, cond, detalhe = '') {
  if (cond) { passaram++; console.log('ok -', nome, detalhe); }
  else { console.error('FALHOU -', nome, detalhe); process.exitCode = 1; }
}

// Seletores do CSS ANTIGO (cara-starkos.css 1.5.1) que exigiam classe
// "ytlr"/"focused"/"guide" etc. — na sonda real todos casavam 0.
const SELETORES_ANTIGOS = [
  '[class*="ytlr" i][class*="button" i][class*="focus" i]', // gradiente rosa antigo
  '[class*="ytlr" i][class*="guide" i]',
  '[class*="ytlr" i][class*="nav" i]',
  '[class*="ytlr" i][class*="card" i]',
  '[class*="focused" i]',
  '[class*="scrim" i]',
  '[aria-selected="true"]',
];

async function main() {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'starkos-yt-fixture-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--window-size=1920,1080', '--remote-debugging-port=0',
    '--user-data-dir=' + perfil, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    // Porta real do DevTools (arquivo que o Chrome escreve no perfil).
    let porta = null;
    for (let i = 0; i < 100 && !porta; i++) {
      await new Promise(r => setTimeout(r, 100));
      try {
        porta = fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8')
          .split('\n')[0].trim();
      } catch (e) { /* ainda subindo */ }
    }
    assert.ok(porta, 'Chrome headless não subiu');
    const alvos = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
    const pagina = alvos.find(a => a.type === 'page');
    const ws = new WebSocket(pagina.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pendentes = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pendentes.has(m.id)) { pendentes.get(m.id)(m); pendentes.delete(m.id); }
    };
    const cdp = (method, params = {}) => new Promise(res => {
      const meu = ++id; pendentes.set(meu, res);
      ws.send(JSON.stringify({ id: meu, method, params }));
    });
    const avaliar = async expr => {
      const r = await cdp('Runtime.evaluate',
        { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result.exceptionDetails) {
        throw new Error('evaluate falhou: ' +
          JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      }
      return r.result.result.value;
    };
    const foto = async nome => {
      const r = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SAIDA, nome), Buffer.from(r.result.data, 'base64'));
      console.log('screenshot:', path.join('testes/saida', nome));
    };

    await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride',
      { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp('Page.navigate', { url: 'file://' + FIXTURE });
    await new Promise(r => setTimeout(r, 600));
    await avaliar(`document.getElementById('focado').focus()`);

    // --- antes do tema: pílula branca igual à sonda/foto do João ---
    const antes = await avaliar(`(() => {
      const f = document.querySelector(':focus');
      const cs = getComputedStyle(f);
      return { tag: f.tagName.toLowerCase(), bg: cs.backgroundColor,
               bgImg: cs.backgroundImage, cor: cs.color,
               marca: getComputedStyle(document.body, '::before').content };
    })()`);
    ok('antes: foco é ytlr-button com pílula branca (igual à sonda)',
      antes.tag === 'ytlr-button' && antes.bg === 'rgb(241, 241, 241)'
      && antes.cor === 'rgb(15, 15, 15)', JSON.stringify(antes));
    await foto('06-youtube-sem-tema.png');

    // --- seletores antigos casam 0 na fixture (como no DOM real) ---
    const antigos = await avaliar(`(() => {
      const r = {};
      for (const s of ${JSON.stringify(SELETORES_ANTIGOS)})
        r[s] = document.querySelectorAll(s).length;
      return r;
    })()`);
    for (const [s, n] of Object.entries(antigos))
      ok(`CSS antigo casa 0: ${s}`, n === 0, `= ${n}`);

    // --- injeta o tema (mesmo CSS que o main injeta via insertCSS) ---
    await avaliar(`(() => {
      const st = document.createElement('style');
      st.id = 'starkos-tema'; st.textContent = ${JSON.stringify(CSS_TEMA)};
      document.head.appendChild(st);
      document.getElementById('focado').focus();
    })()`);
    await new Promise(r => setTimeout(r, 150));

    const depois = await avaliar(`(() => {
      const contar = s => document.querySelectorAll(s).length;
      const f = document.querySelector(':focus');
      const csF = getComputedStyle(f);
      const ancestral = f.closest('ytlr-menu-item');
      const csA = getComputedStyle(ancestral);
      const guia = getComputedStyle(document.querySelector('ytlr-guide-response'));
      const entrada = getComputedStyle(document.querySelector('ytlr-guide-entry-renderer'));
      const cartao = getComputedStyle(document.querySelector('ytlr-thumbnail-details'));
      const img = getComputedStyle(document.querySelector('ytlr-thumbnail-details img'));
      const busca = getComputedStyle(document.querySelector('[role="searchbox"]'));
      const app = getComputedStyle(document.querySelector('ytlr-app'));
      const cont = getComputedStyle(document.querySelector('ytlr-app-background-container'));
      const prog = getComputedStyle(document.querySelector('.ytp-play-progress'));
      return {
        contagens: {
          'ytlr-app': contar('ytlr-app'),
          'ytlr-guide-entry-renderer': contar('ytlr-guide-entry-renderer'),
          'ytlr-button': contar('ytlr-button'),
          'ytlr-menu-item': contar('ytlr-menu-item'),
          'ytlr-thumbnail-details': contar('ytlr-thumbnail-details'),
          ':focus': contar(':focus'),
        },
        focoBgImg: csF.backgroundImage, focoCor: csF.color,
        focoSombra: csF.boxShadow, focoRaio: csF.borderTopLeftRadius,
        ancestralBgImg: csA.backgroundImage,
        guiaBg: guia.backgroundColor, guiaRaio: guia.borderTopLeftRadius,
        entradaRaio: entrada.borderTopLeftRadius,
        cartaoBg: cartao.backgroundColor, cartaoRaio: cartao.borderTopLeftRadius,
        imgRaio: img.borderTopLeftRadius, buscaRaio: busca.borderTopLeftRadius,
        appBg: app.backgroundColor, appBgImg: app.backgroundImage,
        contBgImg: cont.backgroundImage, progBgImg: prog.backgroundImage,
        marcaAntes: getComputedStyle(document.body, '::before').content,
        marcaDepois: getComputedStyle(document.body, '::after').content,
      };
    })()`);

    const esperado = { 'ytlr-app': 1, 'ytlr-guide-entry-renderer': 11,
      'ytlr-button': 14, 'ytlr-menu-item': 3, 'ytlr-thumbnail-details': 3, ':focus': 1 };
    ok('contagens iguais às da sonda real (probe-pc2)',
      JSON.stringify(depois.contagens) === JSON.stringify(esperado),
      JSON.stringify(depois.contagens));
    ok('foco: pílula branca virou gradiente rosa→vermelho, texto branco',
      depois.focoBgImg.includes('linear-gradient')
      && depois.focoBgImg.includes('255, 46, 136')
      && depois.focoBgImg.includes('255, 23, 68')
      && depois.focoCor === 'rgb(255, 255, 255)', depois.focoBgImg);
    ok('foco: anel branco + brilho rosa', depois.focoSombra.includes('255, 46, 136'),
      depois.focoSombra);
    ok('ancestral .zylon-focus NÃO é pintado de gradiente (só o :focus)',
      !depois.ancestralBgImg.includes('255, 46, 136'), depois.ancestralBgImg);
    ok('fundo: app transparente (vídeo aparece) + véu rosa/roxo da foto aprovada',
      depois.appBg === 'rgba(0, 0, 0, 0)'
      && depois.contBgImg.includes('linear-gradient')
      && depois.contBgImg.includes('255, 0, 90'), depois.contBgImg.slice(0, 120));
    ok('progresso rosa→vermelho (foto aprovada)',
      depois.progBgImg.includes('255, 46, 136'), depois.progBgImg);
    ok('guia: vidro translúcido arredondado (34px)',
      depois.guiaBg.startsWith('rgba(') && depois.guiaRaio === '34px',
      depois.guiaBg + ' raio=' + depois.guiaRaio);
    ok('capa solta sem caixa (transparente) e arredondada (24px)',
      depois.cartaoBg === 'rgba(0, 0, 0, 0)' && depois.imgRaio === '24px',
      `cartão=${depois.cartaoBg} img=${depois.imgRaio}`);
    ok('busca: pílula (raio 999px)', depois.buscaRaio === '999px', depois.buscaRaio);
    ok('SEM marca/nome StarkOS dentro do YouTube (pedido do João)',
      !depois.marcaAntes.includes('STARKOS') && !depois.marcaDepois.includes('STARKOS'),
      depois.marcaAntes + ' / ' + depois.marcaDepois);
    await foto('07-youtube-com-tema.png');

    // --- diagnóstico honesto rodando a MESMA expressão do main ---
    const bruto = await avaliar(EXPRESSAO_DIAGNOSTICO);
    const diag = avaliarDiagnostico(bruto, { temaLigado: true, cssInjetado: true });
    ok('diagnóstico diz aplicado com contagem real (26 alvos)',
      diag.aplicado === true && diag.alvos === 26, diag.motivo);

    // --- desempenho/fluidez: tema não pode pesar nem travar ---
    const perf = await avaliar(`(async () => {
      const medir = () => new Promise(res => {
        const tempos = []; let ultimo = performance.now(); let n = 0;
        const passo = t => { tempos.push(t - ultimo); ultimo = t;
          if (++n < 90) requestAnimationFrame(passo); else res(tempos.slice(1)); };
        requestAnimationFrame(passo);
      });
      const comTema = await medir();
      // recálculo de estilo forçado em todos os alvos ytlr-*
      const t0 = performance.now();
      for (let i = 0; i < 200; i++)
        document.querySelectorAll('ytlr-button,ytlr-guide-entry-renderer,ytlr-thumbnail-details')
          .forEach(el => void getComputedStyle(el).backgroundImage);
      const recalcMs = performance.now() - t0;
      const media = a => a.reduce((x, y) => x + y, 0) / a.length;
      return { quadroMedioMs: media(comTema),
               quadroMaxMs: Math.max(...comTema), recalc200Ms: recalcMs };
    })()`);
    ok('fluidez: quadro médio ~60fps com tema (headless)',
      perf.quadroMedioMs < 25, JSON.stringify(perf));
    ok('tema leve: 200 recálculos de estilo em todos os alvos < 500ms',
      perf.recalc200Ms < 500, perf.recalc200Ms.toFixed(1) + 'ms');
    ok('CSS leve (<10KB), sem animação nem MutationObserver (polling 30ms é do controle, padrão provado)',
      CSS_TEMA.length < 10240 && !/@keyframes|animation\s*:/.test(CSS_TEMA)
      && !/MutationObserver/.test(
        fs.readFileSync(path.join(AQUI, '..', '..', 'src', 'youtube-main.js'), 'utf8')
        + fs.readFileSync(path.join(AQUI, '..', '..', 'src', 'youtube-preload.js'), 'utf8')),
      CSS_TEMA.length + ' bytes');

    // --- kill switch: tirar o CSS volta à pílula branca, sem marca ---
    await avaliar(`document.getElementById('starkos-tema').remove();
                   document.getElementById('focado').focus();`);
    const desligado = await avaliar(`(() => {
      const cs = getComputedStyle(document.querySelector(':focus'));
      return { bg: cs.backgroundColor, bgImg: cs.backgroundImage,
               marca: getComputedStyle(document.body, '::before').content };
    })()`);
    ok('kill switch: volta pílula branca e some a marca',
      desligado.bg === 'rgb(241, 241, 241)' && desligado.bgImg === 'none'
      && !desligado.marca.includes('STARKOS'), JSON.stringify(desligado));
    const bruto2 = await avaliar(EXPRESSAO_DIAGNOSTICO);
    const diag2 = avaliarDiagnostico(bruto2, { temaLigado: false, cssInjetado: false });
    ok('diagnóstico com tema desligado NÃO diz aplicado',
      diag2.aplicado === false && diag2.estado === 'desligado', diag2.motivo);

    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    fs.rmSync(perfil, { recursive: true, force: true });
  }
  console.log(`\n${passaram} verificações passaram${process.exitCode ? ' (com falhas acima)' : ''}`);
}

main().catch(e => { console.error(e); process.exitCode = 1; });
