#!/usr/bin/env node
// Uso headless do teclado Fase 2: demo.html real (core+ui) em Chromium
// 1920×1080, controle simulado (Gamepad API), só cruzinha/A/B/LT/Y/Menu.
// Fotos em ../../previa/ (fundo de exemplo declarado, não é o PC do João).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..');
const PREVIA = process.env.PREVIA || path.join(RAIZ, '..', 'previa');
fs.mkdirSync(PREVIA, { recursive: true });

const servidor = http.createServer((req, res) => {
  const nome = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'demo.html';
  // integrada: demo em testes-uso/, core/ui/css em renderer/
  const arq = nome === 'demo.html'
    ? path.join(AQUI, 'teclado-demo.html')
    : path.join(RAIZ, 'renderer', nome);
  if (!arq.startsWith(RAIZ) && !arq.startsWith(AQUI) || !fs.existsSync(arq)) { res.writeHead(404); return res.end(); }
  const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  res.writeHead(200, { 'Content-Type': tipos[path.extname(arq)] || 'text/plain' });
  res.end(fs.readFileSync(arq));
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const porta = servidor.address().port;

function acharChrome() {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  if (fs.existsSync(cache))
    for (const d of fs.readdirSync(cache).sort().reverse())
      for (const rel of ['chrome-linux64/chrome',
        'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const p = path.join(cache, d, rel); if (fs.existsSync(p)) return p;
      }
  return '/opt/meta-chromium/chrome';
}
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'tec-uso-chrome-'));
const chrome = spawn(acharChrome(), ['--headless=new', '--disable-gpu',
  '--no-sandbox', '--window-size=1920,1080', '--force-device-scale-factor=1',
  '--remote-debugging-port=0', `--user-data-dir=${perfil}`, 'about:blank'],
  { stdio: 'ignore' });
let cdpPorta = null;
for (let i = 0; i < 100 && !cdpPorta; i++) {
  try { cdpPorta = fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]; }
  catch { await new Promise(r => setTimeout(r, 100)); }
}
const alvos = await (await fetch(`http://127.0.0.1:${cdpPorta}/json/list`)).json();
const ws = new WebSocket(alvos.find(a => a.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pend = new Map(); const erros = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown')
    erros.push(m.params.exceptionDetails?.exception?.description || '?');
});
const cdp = (method, params = {}) => new Promise(res => {
  const id = ++seq; pend.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
async function avaliar(expr) {
  const r = await cdp('Runtime.evaluate',
    { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails)
    throw new Error(r.result.exceptionDetails.exception?.description);
  return r.result?.result?.value;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
await cdp('Page.enable'); await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride',
  { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
 window.__pad = { id: "Xbox 360 Controller (simulado)", mapping: "standard",
  connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0,0,0,0,0,0,0,0] };
 Object.defineProperty(navigator, "getGamepads", { value: () => [window.__pad] });` });

let passou = 0, falhou = 0;
function ok(nome, cond, detalhe = '') {
  if (cond) { passou++; console.log('  ok   ' + nome); }
  else { falhou++; console.log('  FALHA ' + nome + (detalhe ? ' — ' + detalhe : '')); }
}
async function abrir(query) {
  await cdp('Page.navigate',
    { url: `http://127.0.0.1:${porta}/demo.html?${query}` });
  await espera(700);
}
async function apertar(botao, ms = 90) {
  await avaliar(`__pad.buttons[${botao}].pressed = true`);
  await espera(ms);
  await avaliar(`__pad.buttons[${botao}].pressed = false`);
  await espera(160);
}
const A = () => apertar(0), B = () => apertar(1), Y = () => apertar(3),
  LT = () => apertar(6), MENU = () => apertar(9);
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70);
const estado = () => avaliar(`(() => {
  const sel = document.querySelector('.tecla.sel, .tecChip.sel');
  const r = sel?.getBoundingClientRect();
  const painel = document.querySelector('#teclado .painel').getBoundingClientRect();
  return { valor: __tec.estado.valor, camada: __tec.estado.camada,
    modo: __tec.estado.modo, fechado: __tec.estado.fechado,
    sugestoes: __tec.estado.sugestoes, atras: __textoAtras(),
    eventos: __eventos, foco: sel ? sel.textContent.trim() : null,
    focoRect: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null,
    painel: { l: painel.left, t: painel.top, r: painel.right, b: painel.bottom },
    scrollW: document.documentElement.scrollWidth,
    campo: document.querySelector('#campo').textContent };
})()`);
async function foto(nome) {
  await espera(400);
  const r = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, 'base64'));
  console.log('  foto previa/' + nome);
}
// anda só com a cruzinha até a tecla (mesma lógica do teste unitário)
async function irAte(alvo) {
  for (let i = 0; i < 80; i++) {
    const info = await avaliar(`(() => {
      const est = __tec.estado, focada = __tec.focada();
      const destino = __tec.grade().find(k => k.t === ${JSON.stringify(alvo)});
      if (!destino) return { erro: 'sem tecla' };
      if (est.sugSel >= 0) return { dir: 'baixo' };
      if (focada.t === destino.t) return { chegou: true };
      if (est.linhaAtual !== destino.linha)
        return { dir: destino.linha > est.linhaAtual ? 'baixo' : 'cima' };
      const naLinha = __tec.grade().filter(k =>
        k.linha <= est.linhaAtual && est.linhaAtual < k.linha + k.alt)
        .sort((a, b) => a.col - b.col);
      let d = naLinha.indexOf(destino) - naLinha.indexOf(focada);
      if (d > naLinha.length / 2) d -= naLinha.length;
      if (d < -naLinha.length / 2) d += naLinha.length;
      return { dir: d > 0 ? 'direita' : 'esquerda' };
    })()`);
    if (info.chegou) return true;
    if (info.erro) return false;
    await cruzinha(info.dir);
  }
  return false;
}
async function digitar(palavra) {
  for (const letra of palavra) {
    if (letra === ' ') { await Y(); continue; }
    if (!await irAte(letra)) return false;
    await A();
  }
  return true;
}

// 1) texto ao vivo: digita no campo atrás, sugestões, foto
await abrir('modo=texto');
let e = await estado();
ok('abre em Letras com foco visível', e.camada === 0 && !!e.focoRect);
ok('sugestões 3–5 na abertura', e.sugestoes.length >= 3 && e.sugestoes.length <= 5,
  JSON.stringify(e.sugestoes));
ok('painel flutuante inferior dentro da tela',
  e.painel.l > 0 && e.painel.r < 1920 && e.painel.b < 1080 && e.painel.t > 300,
  JSON.stringify(e.painel));
ok('nada cortado (sem scroll horizontal)', e.scrollW <= 1920);
await digitar('starkos');
e = await estado();
ok('digitou "starkos" só com cruzinha/A', e.valor === 'starkos', e.valor);
ok('ao vivo: campo atrás recebeu letra a letra', e.atras === 'starkos', e.atras);
await foto('01-teclado-letras.png');
await LT(); e = await estado();
ok('LT abre Símbolos', e.camada === 1);
await foto('02-teclado-simbolos.png');
await LT(); e = await estado();
ok('LT abre Emojis', e.camada === 2);
await foto('03-teclado-emojis.png');
await LT(); e = await estado();
ok('LT volta p/ Letras', e.camada === 0);
await MENU(); e = await estado();
ok('Menu confirma e fecha', e.fechado === true
  && e.eventos.some(ev => ev[0] === 'confirmar' && ev[1] === 'starkos'));

// 2) email
await abrir('modo=email');
await digitar('joao'); await irAte('@'); await A();
e = await estado();
ok('email digita joao@', e.valor === 'joao@', e.valor);
ok('email sem sugestões', e.sugestoes.length === 0);
await foto('04-teclado-email.png');
await B(); e = await estado();
ok('B fecha sem confirmar', e.fechado === true
  && !e.eventos.some(ev => ev[0] === 'confirmar'));

// 3) senha mascarada
await abrir('modo=senha');
await digitar('abc123');
e = await estado();
ok('senha mascarada na tela', e.campo.includes('••••••') && !e.campo.includes('abc'),
  e.campo);
await foto('05-teclado-senha.png');

// 4) PIN
await abrir('modo=pin');
await digitar('1234');
e = await estado();
ok('PIN digita 1234 mascarado', e.valor === '1234' && e.campo.includes('••••'));
await foto('06-teclado-pin.png');

// 5) texto selecionado ao vivo (campo do navegador/streaming)
await abrir('modo=texto&texto=' + encodeURIComponent('busca velha') + '&selecionado=1');
await digitar('oi');
e = await estado();
ok('selecionado: 1ª letra escreve por cima no campo atrás',
  e.atras === 'oi' && e.valor === 'oi', e.atras + '/' + e.valor);
await foto('07-teclado-selecionado.png');

ok('sem erro de página', erros.length === 0, erros.join(' | '));
console.log(`\nuso headless: ${passou} passou, ${falhou} falhou`);
chrome.kill(); servidor.close();
process.exit(falhou ? 1 : 0);
