#!/usr/bin/env node
// Teste headless do ícone de Jogos em contorno, na fixture com as
// tags/contagens reais do Leanback (probe-pc2.json). Prova: antes é
// o emoji 🎮; com tema + marcação do main (MESMA expressão exportada
// de src/youtube-main.js) só Jogos vira contorno, as 11 abas ficam,
// foco rosa continua, kill switch devolve o glifo original.
// Screenshots em ../../previa/. Rodar: node testes/teste-icone-jogos.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert';
const require = createRequire(import.meta.url);
const yt = require('../../src/youtube-main.js');

const AQUI = path.dirname(new URL(import.meta.url).pathname);
const FIXTURE = path.join(AQUI, '..', 'leanback-fixture.html');
const CSS_TEMA = fs.readFileSync(path.join(AQUI, '..', '..', 'src', 'youtube-tema.css'), 'utf8');
const MAIN_JS = fs.readFileSync(path.join(AQUI, '..', '..', 'src', 'youtube-main.js'), 'utf8');
const PREVIA = path.join(AQUI, '..', '..', '..', 'previa');
fs.mkdirSync(PREVIA, { recursive: true });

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

const ROTULOS = ['Início', 'Shorts', 'Inscrições', 'Biblioteca', 'Histórico',
  'Buscar', 'Filmes', 'Música', 'Jogos', 'Configurações', 'Conta'];

async function main() {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'starkos-yt-jogos-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--window-size=1920,1080', '--remote-debugging-port=0',
    '--user-data-dir=' + perfil, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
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
      fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, 'base64'));
      console.log('screenshot:', path.join('fase2/previa', nome));
    };
    // Estado de todas as entradas do trilho (rótulo, ícone, marca).
    const estadoTrilho = () => avaliar(`(() => {
      return [...document.querySelectorAll('ytlr-guide-entry-renderer')].map(e => {
        const btn = e.querySelector('ytlr-button');
        const icone = e.querySelector('yt-icon');
        const cs = getComputedStyle(icone);
        return {
          rotulo: (btn.getAttribute('aria-label') || e.textContent).trim(),
          marcado: e.classList.contains('starkos-jogos'),
          iconeTexto: icone.textContent,
          iconeCor: cs.color,
          iconeBg: cs.backgroundImage.slice(0, 60),
          iconeBgSize: cs.backgroundSize,
          iconeAntesCor: getComputedStyle(icone, '::before').color,
          caixa: [icone.offsetWidth, icone.offsetHeight],
        };
      });
    })()`);

    await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride',
      { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp('Page.navigate', { url: 'file://' + FIXTURE });
    await new Promise(r => setTimeout(r, 600));
    await avaliar(`document.getElementById('focado').focus()`);

    // --- antes: tema da fase 1 (sem a seção 9) = emoji 🎮 em Jogos ---
    const cssFase1 = CSS_TEMA.split('/* 9)')[0];
    await avaliar(`(() => {
      const st = document.createElement('style');
      st.id = 'starkos-tema'; st.textContent = ${JSON.stringify(cssFase1)};
      document.head.appendChild(st);
      document.getElementById('focado').focus();
    })()`);
    await new Promise(r => setTimeout(r, 150));
    const antes = await estadoTrilho();
    ok('antes: 11 abas reais mantidas, na ordem da fixture',
      antes.length === 11
      && JSON.stringify(antes.map(e => e.rotulo)) === JSON.stringify(ROTULOS),
      antes.map(e => e.rotulo).join(', '));
    const jogosAntes = antes.find(e => e.rotulo === 'Jogos');
    ok('antes: Jogos é o emoji 🎮 visível, sem desenho de fundo',
      jogosAntes.iconeTexto === '🎮' && jogosAntes.iconeBg === 'none'
      && jogosAntes.iconeCor !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(jogosAntes));
    await foto('icone-jogos-01-antes.png');

    // --- simula o DOM real: sonda NÃO capturou aria-label, então
    // tira os aria-label da fixture; a marcação tem que achar Jogos
    // pelo texto/rótulo da entrada, não por atributo inventado ---
    await avaliar(`document.querySelectorAll('ytlr-guide-entry-renderer ytlr-button')
      .forEach(b => b.removeAttribute('aria-label'))`);
    await avaliar(`document.getElementById('starkos-tema').textContent =
      ${JSON.stringify(CSS_TEMA)}; document.getElementById('focado').focus();`);
    await new Promise(r => setTimeout(r, 100));
    const semMarca = await estadoTrilho();
    ok('CSS novo sem marcação não troca nada (não adivinha a aba)',
      semMarca.every(e => !e.marcado && e.iconeBg === 'none'));

    // --- marcação: MESMA expressão que o main roda na página ---
    const marcou = await avaliar(yt.EXPRESSAO_MARCAR_ICONE_JOGOS);
    const marcouDeNovo = await avaliar(yt.EXPRESSAO_MARCAR_ICONE_JOGOS);
    await new Promise(r => setTimeout(r, 100));
    const depois = await estadoTrilho();
    const marcados = depois.filter(e => e.marcado);
    ok('marcação acha Jogos pelo rótulo, 1 vez só, idempotente',
      marcou === 1 && marcouDeNovo === 1 && marcados.length === 1
      && depois[8].marcado, `marcados=${marcados.length} posição=${depois.findIndex(e => e.marcado)}`);
    const jogosDepois = depois[8];
    ok('depois: glifo transparente + controle em contorno (SVG embutido)',
      jogosDepois.iconeCor === 'rgba(0, 0, 0, 0)'
      && jogosDepois.iconeAntesCor === 'rgba(0, 0, 0, 0)'
      && jogosDepois.iconeBg.includes('data:image/svg+xml'),
      JSON.stringify(jogosDepois));
    ok('depois: caixa do ícone intacta (geometria é do Leanback)',
      JSON.stringify(jogosDepois.caixa) === JSON.stringify(jogosAntes.caixa),
      `${jogosAntes.caixa} -> ${jogosDepois.caixa}`);
    const outros = depois.filter((e, i) => i !== 8);
    ok('outras 10 abas: ícone intocado (sem fundo novo, cor original)',
      outros.every(e => e.iconeBg === 'none' && e.iconeCor === 'rgb(255, 255, 255)'),
      outros.map(e => e.iconeCor).join(' '));
    ok('depois: as 11 abas continuam lá (nada removido/escondido)',
      depois.length === 11);
    await foto('icone-jogos-02-depois.png');

    // --- foco em Jogos: quadrado rosa da foto + contorno branco ---
    const focoJogos = await avaliar(`(() => {
      const btn = document.querySelectorAll('ytlr-guide-entry-renderer ytlr-button')[8];
      btn.focus();
      const cs = getComputedStyle(btn);
      const icone = btn.querySelector('yt-icon');
      const ci = getComputedStyle(icone);
      return { ativo: document.activeElement === btn,
               bgImg: cs.backgroundImage, raio: cs.borderTopLeftRadius,
               iconeCor: ci.color, iconeBg: ci.backgroundImage.slice(0, 40) };
    })()`);
    ok('foco em Jogos: gradiente rosa, raio 22, contorno continua',
      focoJogos.ativo && focoJogos.bgImg.includes('255, 46, 136')
      && focoJogos.raio === '22px'
      && focoJogos.iconeCor === 'rgba(0, 0, 0, 0)'
      && focoJogos.iconeBg.includes('data:image/svg+xml'),
      JSON.stringify(focoJogos));
    await foto('icone-jogos-03-jogos-focado-rosa.png');

    // --- navegação: foco passa pelas 11 entradas sem prender ---
    const sequencia = await avaliar(`(() => {
      const botoes = [...document.querySelectorAll(
        'ytlr-guide-entry-renderer ytlr-button')];
      return botoes.map(b => { b.focus(); return document.activeElement === b; });
    })()`);
    ok('foco alcança as 11 entradas do trilho (nenhuma presa/fora)',
      sequencia.length === 11 && sequencia.every(Boolean),
      sequencia.join(','));

    // --- rótulo em inglês (Gaming) também marca a aba certa ---
    const gaming = await avaliar(`(() => {
      const entrada = document.querySelectorAll('ytlr-guide-entry-renderer')[8];
      entrada.classList.remove('starkos-jogos');
      entrada.querySelector('ytlr-button').setAttribute('aria-label', 'Gaming');
      return entrada;
    })()`);
    void gaming;
    const marcouGaming = await avaliar(yt.EXPRESSAO_MARCAR_ICONE_JOGOS);
    const estadoGaming = await estadoTrilho();
    ok('rótulo Gaming também marca só a aba de jogos',
      marcouGaming === 1 && estadoGaming.filter(e => e.marcado).length === 1
      && estadoGaming[8].marcado);

    // --- sem marca/nome StarkOS visível dentro do YouTube ---
    const marca = await avaliar(`(() => ({
      antes: getComputedStyle(document.body, '::before').content,
      depois: getComputedStyle(document.body, '::after').content,
      textoTemStarkos: document.body.innerText.includes('STARKOS'),
    }))()`);
    ok('sem nome/marca StarkOS dentro do YouTube',
      !marca.antes.includes('STARKOS') && !marca.depois.includes('STARKOS')
      && !marca.textoTemStarkos, JSON.stringify(marca));

    // --- desempenho: CSS pequeno, sem animação/observer ---
    const perf = await avaliar(`(async () => {
      const medir = () => new Promise(res => {
        const tempos = []; let ultimo = performance.now(); let n = 0;
        const passo = t => { tempos.push(t - ultimo); ultimo = t;
          if (++n < 90) requestAnimationFrame(passo); else res(tempos.slice(1)); };
        requestAnimationFrame(passo);
      });
      const quadros = await medir();
      const t0 = performance.now();
      for (let i = 0; i < 200; i++)
        document.querySelectorAll('ytlr-guide-entry-renderer yt-icon')
          .forEach(el => void getComputedStyle(el).backgroundImage);
      const recalcMs = performance.now() - t0;
      const media = a => a.reduce((x, y) => x + y, 0) / a.length;
      return { quadroMedioMs: media(quadros),
               quadroMaxMs: Math.max(...quadros), recalc200Ms: recalcMs };
    })()`);
    ok('fluidez: quadro médio ~60fps com o ícone novo (headless)',
      perf.quadroMedioMs < 25, JSON.stringify(perf));
    ok('leve: 200 recálculos nos ícones do trilho < 500ms',
      perf.recalc200Ms < 500, perf.recalc200Ms.toFixed(1) + 'ms');
    ok('CSS < 10KB, sem animação nem MutationObserver',
      CSS_TEMA.length < 10240 && !/@keyframes|animation\s*:/.test(CSS_TEMA)
      && !/MutationObserver/.test(MAIN_JS),
      CSS_TEMA.length + ' bytes (fase1: ' + cssFase1.length + ')');

    // --- kill switch: CSS fora + desmarcar = glifo original volta ---
    await avaliar(`document.getElementById('starkos-tema').remove()`);
    await avaliar(yt.EXPRESSAO_DESMARCAR_ICONE_JOGOS);
    const desligado = await estadoTrilho();
    ok('kill switch: emoji/glifo original volta, nenhuma marca resta',
      desligado[8].iconeBg === 'none'
      && desligado[8].iconeCor !== 'rgba(0, 0, 0, 0)'
      && desligado.every(e => !e.marcado),
      JSON.stringify(desligado[8]));

    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    fs.rmSync(perfil, { recursive: true, force: true });
  }
  console.log(`\n${passaram} verificações passaram${process.exitCode ? ' (com falhas acima)' : ''}`);
}

main().catch(e => { console.error(e); process.exitCode = 1; });
