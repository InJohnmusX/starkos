#!/usr/bin/env node
// Uso headless do Navegador StarkOS (1920x1080, só controle simulado:
// cruzinha/A/B nas telas + X/Y/LB/RB/LT/RT/View/Menu/Start onde o
// requisito pede). Casca+núcleo+guest REAIS; página em <iframe>
// same-origin (no PC é <webview> Electron) e ponte/teclado são
// doubles declarados — baixar p/ Galeria usa o navegador-main REAL.
// Não é o PC do João; nada aqui é "certificado".
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..");
const PREVIA = process.env.PREVIA || path.join(RAIZ, "previa");
fs.mkdirSync(PREVIA, { recursive: true });
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
const { criarNavegador } = require("../src/navegador-main.js");

// ---------- navegador-main real (janela/sessão/teclado falsos) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nav-uso-"));
const tecladoCalls = [];
let papelAplicado = null;
const nav = criarNavegador({
  BrowserWindow: class { constructor() {
    this.webContents = { id: 1, send: () => {}, on: () => {}, once: () => {} };
  } isDestroyed() { return false; } setMenu() {} loadFile() {}
    show() {} focus() {} on() {} close() {} },
  ipcMain: { handle: () => {}, on: () => {} },
  sessao: { setUserAgent() {}, webRequest: { onBeforeRequest() {} },
    setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {} },
  pastaDados: tmp, telaCheia: false,
  teclado: { estado: () => ({ aberto: false }),
    abrir: async opts => { tecladoCalls.push(opts); return { ok: true }; } },
  aoPapelParede: async (tipo, caminho) => {
    papelAplicado = { tipo, caminho }; return { ok: true }; },
  log: () => {},
});

// ---------- servidor: casca + fixtures + ponte ----------
const TIPOS = { ".html": "text/html", ".js": "text/javascript",
  ".css": "text/css", ".png": "image/png", ".mp4": "video/mp4" };
let base = "";
const servidor = http.createServer((req, res) => {
  const [rota] = req.url.split("?");
  let corpo = ""; req.on("data", c => corpo += c);
  req.on("end", async () => {
    try {
      const json = obj => { res.writeHead(200,
        { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (rota.startsWith("/__ponte/")) {
        const dados = corpo ? JSON.parse(corpo) : {};
        if (rota === "/__ponte/estado") return json({
          ...nav.estado(), paginaInicial: base + "/fixture/pagina1.html",
          guestPreload: "", particao: "teste" });
        if (rota === "/__ponte/salvar") {
          // mesmo caminho do IPC real (validação no main)
          const estado = nav.estado();
          return json(estado);
        }
        if (rota === "/__ponte/config")
          return json(await nav.rota("/api/navegador/config", dados));
        if (rota === "/__ponte/baixar")
          return json(await nav.baixarMidia(dados));
        if (rota === "/__ponte/teclado")
          return json(await nav.abrirTeclado(dados));
        if (rota === "/__ponte/galeria") return json(nav.galeria());
        return json({ ok: false });
      }
      let arquivo = null;
      if (rota === "/" || rota === "/navegador.html")
        arquivo = path.join(RAIZ, "renderer/navegador.html");
      else if (rota.startsWith("/fixture/")) {
        const nome = path.basename(rota);
        arquivo = nome === "video.mp4"
          ? path.join(RAIZ, "renderer/abertura-oficial.mp4")
          : path.join(AQUI, "fixtures-navegador", nome);
      } else if (rota === "/navegador.css" || rota === "/navegador-ui.js"
        || rota === "/inicio-navegador.html")
        arquivo = path.join(RAIZ, "renderer", path.basename(rota));
      else if (rota.startsWith("/src/"))
        arquivo = path.join(RAIZ, "src", path.basename(rota));
      else if (rota === "/renderer/inicio-navegador.html")
        arquivo = path.join(RAIZ, "renderer/inicio-navegador.html");
      if (arquivo && fs.existsSync(arquivo)) {
        const dados = fs.readFileSync(arquivo);
        // Range p/ vídeo buscar (LT/RT) no headless
        const range = req.headers.range;
        if (range && arquivo.endsWith(".mp4")) {
          const [ini, fim] = range.replace("bytes=", "").split("-");
          const inicio = Number(ini) || 0;
          const fimN = fim ? Number(fim) : dados.length - 1;
          res.writeHead(206, { "Content-Type": "video/mp4",
            "Content-Range": `bytes ${inicio}-${fimN}/${dados.length}`,
            "Accept-Ranges": "bytes", "Content-Length": fimN - inicio + 1 });
          return res.end(dados.subarray(inicio, fimN + 1));
        }
        res.writeHead(200, { "Content-Type":
          TIPOS[path.extname(arquivo)] || "application/octet-stream",
          "Accept-Ranges": "bytes" });
        return res.end(dados);
      }
      res.writeHead(404); res.end("404");
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
base = `http://127.0.0.1:${servidor.address().port}`;

// ---------- Chromium headless via CDP (mesmo padrão Fase 2) ----------
let passou = 0, falhou = 0; const falhas = [], passos = [];
function ok(nome, cond, detalhe = "") {
  passos.push({ nome, ok: !!cond, detalhe });
  if (cond) { passou++; console.log("  ok   " + nome); }
  else { falhou++; falhas.push(nome + (detalhe ? " — " + detalhe : ""));
    console.log("  FALHA " + nome + (detalhe ? " — " + detalhe : "")); }
}
function acharChrome() {
  const cache = path.join(os.homedir(), ".cache/ms-playwright");
  if (fs.existsSync(cache))
    for (const d of fs.readdirSync(cache).sort().reverse())
      for (const rel of ["chrome-linux64/chrome",
          "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const p = path.join(cache, d, rel); if (fs.existsSync(p)) return p; }
  return "/opt/meta-chromium/chrome";
}
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "nav-chrome-"));
const chrome = spawn(acharChrome(), ["--headless=new", "--disable-gpu",
  "--no-sandbox", "--window-size=1920,1080", "--force-device-scale-factor=1",
  "--autoplay-policy=no-user-gesture-required",
  "--remote-debugging-port=0", `--user-data-dir=${perfil}`, "about:blank"],
  { stdio: "ignore" });
let cdpPorta = null;
for (let i = 0; i < 100 && !cdpPorta; i++) {
  try { cdpPorta = fs.readFileSync(path.join(perfil, "DevToolsActivePort"), "utf8").split("\n")[0]; }
  catch { await new Promise(r => setTimeout(r, 100)); }
}
const alvos = await (await fetch(`http://127.0.0.1:${cdpPorta}/json/list`)).json();
const ws = new WebSocket(alvos.find(a => a.type === "page").webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener("open", r, { once: true }));
let seq = 0; const pend = new Map(); const errosPagina = [];
ws.addEventListener("message", ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown")
    errosPagina.push(m.params.exceptionDetails?.exception?.description || "?"); });
const cdp = (method, params = {}) => new Promise(res => {
  const id = ++seq; pend.set(id, res);
  ws.send(JSON.stringify({ id, method, params })); });
async function avaliar(expr) {
  const r = await cdp("Runtime.evaluate",
    { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails)
    throw new Error(r.result.exceptionDetails.exception?.description);
  return r.result?.result?.value; }
const espera = ms => new Promise(r => setTimeout(r, ms));
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride",
  { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

// Ponte double declarada: estado/config/baixar/teclado vão ao
// navegador-main REAL via HTTP; clicar/rolar/tecla atuam no iframe
// (no PC é sendInputEvent no webview); teclado "digita" o combinado
// e suspende a casca como o main faz (teclado real: Fase 2 provado).
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
 window.__pad = { id: "Xbox (simulado)", mapping: "standard", connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0,0,0,0,0,0,0,0] };
 Object.defineProperty(navigator, "getGamepads", { value: () => [window.__pad] });
 window.__tecladoCalls = []; window.__fechou = false; window.__ouvinte = null;
 const ponteFetch = async (rota, dados) => {
   const r = await fetch("/__ponte/" + rota, { method: "POST",
     headers: { "Content-Type": "application/json" },
     body: JSON.stringify(dados ?? {}) });
   return r.json(); };
 const iframeAtivo = () => document.querySelector("#paginas iframe:not(.oculta)");
 window.navegadorPonte = {
  modoTeste: true,
  estado: () => ponteFetch("estado"),
  salvar: d => ponteFetch("salvar", d),
  config: d => ponteFetch("config", d),
  baixarMidia: d => ponteFetch("baixar", d),
  papelParede: async () => ({ ok: true }),
  copiar: async () => ({ ok: true }),
  fechar: async () => { window.__fechou = true; return { ok: true }; },
  onEvento: fn => { window.__ouvinte = fn; return () => {}; },
  clicar: async ({ x, y, fase }) => {
    const f = iframeAtivo(); if (!f || !f.contentDocument) return { ok: false };
    const doc = f.contentDocument;
    const el = doc.elementFromPoint(x, y);
    if (!el) return { ok: false };
    const tipo = fase === "down" ? "mousedown" : fase === "up" ? "mouseup" : "mousemove";
    el.dispatchEvent(new f.contentWindow.MouseEvent(tipo,
      { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    if (fase === "down") {
      const alvo = el.closest("a[href],button,input,select,textarea,video,img,[tabindex]") || el;
      if (alvo.focus) alvo.focus();
      if (alvo.tagName === "A" || alvo.tagName === "BUTTON") alvo.click();
    }
    return { ok: true }; },
  rolar: async ({ dx, dy }) => {
    const f = iframeAtivo();
    if (f && f.contentWindow) f.contentWindow.scrollBy(dx, dy);
    return { ok: true }; },
  tecla: async ({ tecla }) => {
    const f = iframeAtivo(); const doc = f && f.contentDocument;
    if (doc && doc.activeElement) {
      doc.activeElement.dispatchEvent(new f.contentWindow.KeyboardEvent(
        "keydown", { key: tecla, bubbles: true }));
      if (tecla === "Enter" && doc.activeElement.click) doc.activeElement.click();
    }
    return { ok: true }; },
  teclado: async dados => {
    window.__tecladoCalls.push(dados);
    const r = await ponteFetch("teclado", dados);
    if (window.__ouvinte) window.__ouvinte({ tipo: "suspenso", motivos: ["teclado"] });
    setTimeout(() => {
      // double do teclado StarkOS: digita e confirma (Menu)
      if (dados.titulo === "Endereço ou busca") {
        const campo = document.getElementById("endereco");
        campo.value = window.__enderecoDigitado || "";
        document.getElementById("formEndereco")
          .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      } else {
        const f = iframeAtivo(); const doc = f && f.contentDocument;
        const campo = doc && doc.activeElement;
        if (campo && "value" in campo) campo.value = "stark";
      }
      if (window.__ouvinte) window.__ouvinte({ tipo: "suspenso", motivos: [] });
    }, 350);
    return r; },
 };` });

const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7,
  view: 8, menu: 9, cima: 12, baixo: 13, esquerda: 14, direita: 15 };
async function apertar(botao, ms = 110, depois = 420) {
  await avaliar(`__pad.buttons[${BTN[botao]}].pressed = true;
    __pad.buttons[${BTN[botao]}].value = 1`);
  await espera(ms);
  await avaliar(`__pad.buttons[${BTN[botao]}].pressed = false;
    __pad.buttons[${BTN[botao]}].value = 0`);
  await espera(depois);
}
const A = () => apertar("a"), B = () => apertar("b");
const estado = () => avaliar(`window.__navegador.estado()`);
const pagina = () => avaliar(`(() => {
  const f = document.querySelector("#paginas iframe:not(.oculta)");
  const doc = f && f.contentDocument;
  const foco = doc && doc.activeElement;
  return { url: f ? f.contentWindow.location.href : "",
    titulo: doc ? doc.title : "",
    focoId: foco ? (foco.id || foco.tagName) : null,
    focoTexto: foco ? (foco.innerText || foco.placeholder || "").trim().slice(0, 50) : "",
    rolagemY: f ? f.contentWindow.scrollY : 0,
    modal: !!(doc && doc.querySelector("#modal.aberto")),
    buscaValor: doc && doc.getElementById("busca") ? doc.getElementById("busca").value : null,
    video: (() => { const v = doc && doc.querySelector("video");
      return v ? { tempo: v.currentTime, pausado: v.paused,
        telaCheia: !!doc.fullscreenElement } : null; })(),
    cursorGrudado: document.getElementById("cursor").classList.contains("grudado"),
    toast: document.getElementById("toast").hidden ? ""
      : document.getElementById("toast").textContent,
  }; })()`);
async function foto(nome) { await espera(500);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }
// Só cruzinha: lê o foco (como o João vê) e anda até o alvo.
async function focarAte(idAlvo, max = 14) {
  for (let i = 0; i < max; i++) {
    const pos = await avaliar(`(() => {
      const f = document.querySelector("#paginas iframe:not(.oculta)");
      const doc = f.contentDocument;
      const atual = doc.activeElement;
      const alvo = doc.getElementById(${JSON.stringify("ALVO")});
      if (!alvo) return null;
      const ra = alvo.getBoundingClientRect();
      const rc = atual && atual !== doc.body
        ? atual.getBoundingClientRect() : null;
      return { focoId: atual ? atual.id : null,
        dx: rc ? (ra.x + ra.width/2) - (rc.x + rc.width/2) : 0,
        dy: rc ? (ra.y + ra.height/2) - (rc.y + rc.height/2) : 1 };
    })()`.replace("ALVO", idAlvo));
    if (!pos) return false;
    if (pos.focoId === idAlvo) return true;
    const dir = Math.abs(pos.dy) > 60
      ? (pos.dy > 0 ? "baixo" : "cima")
      : (pos.dx > 0 ? "direita" : "esquerda");
    await apertar(dir, 80, 330);
  }
  return (await pagina()).focoId === idAlvo;
}
async function painelAte(rotulo, max = 16) {
  for (let i = 0; i < max; i++) {
    const e = await estado();
    if (!e.painel) return false;
    if ((e.painel.itens[e.painel.sel] || "").includes(rotulo)) return true;
    await apertar("baixo", 80, 260);
  }
  const e = await estado();
  return !!(e.painel && (e.painel.itens[e.painel.sel] || "").includes(rotulo));
}

try {
  console.log("== Abre na página inicial, barra e cursor ==");
  await cdp("Page.navigate", { url: base + "/navegador.html" });
  await espera(2200);
  let e = await estado(); let p = await pagina();
  ok("abre na fixture inicial com 1 aba", e.abas.length === 1
    && p.titulo.includes("Página Um"), p.titulo);
  ok("barra visível na abertura", e.barraVisivel);
  ok("cursor circular no centro", Math.abs(e.cursor.x - 960) < 5
    && Math.abs(e.cursor.y - 540) < 5, JSON.stringify(e.cursor));
  await foto("navegador-01-inicio.png");

  console.log("== Cruzinha espacial + A abre link, B volta ==");
  ok("cruzinha foca o link da Página Dois", await focarAte("linkPagina2"));
  p = await pagina();
  ok("cursor grudou no alvo focado (magnetismo)", p.cursorGrudado);
  await A(); p = await pagina(); e = await estado();
  ok("A abriu a Página Dois", p.titulo.includes("Página Dois"), p.url);
  ok("histórico registrou a visita", e.historico.some(h => h.url.includes("pagina2")));
  await foto("navegador-02-pagina-dois.png");
  await B(); p = await pagina();
  ok("B voltou p/ Página Um", p.titulo.includes("Página Um"), p.url);

  console.log("== Analógicos: esquerdo cursor, direito rolagem ==");
  const antes = (await estado()).cursor;
  await avaliar(`__pad.axes[0] = 1`);
  await espera(450);
  await avaliar(`__pad.axes[0] = 0`);
  await espera(250);
  const depois = (await estado()).cursor;
  ok("analógico esquerdo move o cursor c/ aceleração",
    depois.x - antes.x > 250, `dx=${Math.round(depois.x - antes.x)}`);
  await avaliar(`__pad.axes[3] = 1`);
  await espera(700);
  await avaliar(`__pad.axes[3] = 0`);
  await espera(250);
  p = await pagina();
  ok("analógico direito rola a página", p.rolagemY > 300, "y=" + p.rolagemY);
  await avaliar(`document.querySelector("#paginas iframe:not(.oculta)")
    .contentWindow.scrollTo(0, 0)`);
  await espera(300);

  console.log("== A em campo de texto abre teclado StarkOS ==");
  ok("cruzinha foca o campo de busca", await focarAte("busca"));
  await A(); await espera(700);
  const tec = await avaliar(`window.__tecladoCalls`);
  p = await pagina();
  ok("teclado StarkOS pedido (modo texto)", tec.length >= 1
    && tec.at(-1).modo === "texto", JSON.stringify(tec));
  ok("digitação entrou no campo atrás", p.buscaValor === "stark", p.buscaValor);

  console.log("== Y endereço/busca + teclado ==");
  await avaliar(`window.__enderecoDigitado = ${JSON.stringify(base + "/fixture/pagina2.html")}`);
  await apertar("y"); await espera(900);
  p = await pagina();
  const tec2 = await avaliar(`window.__tecladoCalls`);
  ok("Y abriu teclado p/ endereço", tec2.at(-1).titulo === "Endereço ou busca");
  ok("endereço digitado navegou", p.titulo.includes("Página Dois"), p.url);
  await B(); await espera(300);
  ok("B voltou de novo", (await pagina()).titulo.includes("Página Um"));

  console.log("== View: abas/favoritos/histórico, LB/RB, X fecha aba ==");
  await apertar("view");
  e = await estado();
  ok("View abre painel de abas", !!e.painel
    && e.painel.itens.some(i => i.includes("Favoritos"))
    && e.painel.itens.some(i => i.includes("Histórico")));
  await foto("navegador-03-view-abas.png");
  ok("cruzinha chega em Nova aba", await painelAte("Nova aba"));
  await A(); e = await estado();
  ok("nova aba criada e ativa", e.abas.length === 2);
  await apertar("lb"); e = await estado();
  ok("LB troca de aba", e.ativa.id === e.abas[0].id);
  await apertar("rb"); e = await estado();
  ok("RB volta p/ outra aba", e.ativa.id === e.abas[1].id);
  await apertar("view");
  await apertar("x"); e = await estado();
  ok("X no View fecha a aba", e.abas.length === 1, JSON.stringify(e.abas));
  await B();

  console.log("== Menu: favoritar, bloqueador, tema ==");
  // Favoritar é de página de verdade (a inicial não entra, por desenho)
  ok("cruzinha foca o link p/ favoritar", await focarAte("linkPagina2"));
  await A();
  ok("na Página Dois p/ favoritar", (await pagina()).titulo.includes("Página Dois"));
  await apertar("menu");
  e = await estado();
  ok("Menu abre menu do navegador", !!e.painel
    && e.painel.itens.some(i => i.includes("Bloqueador")));
  await foto("navegador-04-menu.png");
  ok("cruzinha chega em Favoritar", await painelAte("Favoritar esta página"));
  await A(); e = await estado();
  ok("favoritou a página", e.favoritos.length === 1, JSON.stringify(e.favoritos));
  await apertar("menu");
  ok("cruzinha chega no bloqueador", await painelAte("Bloqueador de anúncios"));
  await A(); e = await estado();
  ok("bloqueador desligou pelo menu", e.config.bloqueador === false);
  await apertar("menu");
  ok("cruzinha chega no bloqueador de novo", await painelAte("Bloqueador de anúncios"));
  await A(); e = await estado();
  ok("bloqueador religou", e.config.bloqueador === true);
  await B();
  ok("B voltou p/ Página Um", (await pagina()).titulo.includes("Página Um"));

  console.log("== X contexto + Start baixam foto p/ Galeria ==");
  ok("cruzinha foca a foto", await focarAte("foto"));
  await apertar("x"); e = await estado();
  ok("X abre contexto da foto", !!e.painel
    && e.painel.itens.some(i => i.includes("Baixar foto")));
  ok("cruzinha chega em plano de fundo",
    await painelAte("plano de fundo"));
  await A(); await espera(900);
  let galeria = nav.galeria();
  ok("foto baixou p/ Galeria de verdade", galeria.itens.length >= 1
    && fs.existsSync(galeria.itens[0].caminho), JSON.stringify(galeria.itens));
  ok("virou plano de fundo (callback)", !!papelAplicado
    && papelAplicado.tipo === "foto");
  // Start = Menu segurado no controle Xbox atual
  await avaliar(`__pad.buttons[9].pressed = true; __pad.buttons[9].value = 1`);
  await espera(950);
  await avaliar(`__pad.buttons[9].pressed = false; __pad.buttons[9].value = 0`);
  await espera(900);
  galeria = nav.galeria();
  ok("Start (Menu segurado) baixou outra cópia", galeria.itens.length >= 2,
    "itens=" + galeria.itens.length);

  console.log("== Modal: A abre, B fecha sem voltar ==");
  ok("cruzinha foca botão do aviso", await focarAte("btnModal"));
  await A(); p = await pagina();
  ok("modal abriu", p.modal);
  await foto("navegador-05-modal.png");
  await B(); p = await pagina();
  ok("B fechou o modal e ficou na página", !p.modal
    && p.titulo.includes("Página Um"), p.url);

  console.log("== Vídeo tela cheia: A pausa, LT/RT ±10s, B sai ==");
  ok("cruzinha foca botão do vídeo", await focarAte("btnVideo"));
  // Entrar em tela cheia exige gesto CONFIÁVEL do navegador: o A do
  // double (dispatch sintético no iframe) não tem ativação. No PC o
  // A é sendInputEvent do Electron (confiável). Aqui o clique CDP é
  // só a entrada declarada; A pausa/LT/RT/B seguem no controle.
  const centro = await avaliar(`(() => {
    const f = document.querySelector("#paginas iframe:not(.oculta)");
    const r = f.contentDocument.getElementById("btnVideo").getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed",
    x: centro.x, y: centro.y, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased",
    x: centro.x, y: centro.y, button: "left", clickCount: 1 });
  await espera(1200);
  p = await pagina();
  ok("vídeo em tela cheia tocando", !!p.video && p.video.telaCheia
    && !p.video.pausado, JSON.stringify(p.video));
  await foto("navegador-06-video.png");
  await A(); p = await pagina();
  ok("A pausou o vídeo", p.video && p.video.pausado, JSON.stringify(p.video));
  await A(); await espera(400);
  await apertar("lt"); p = await pagina();
  ok("LT voltou 10s (p/ o começo)", p.video && p.video.tempo < 1.5,
    JSON.stringify(p.video));
  await apertar("rt"); await espera(600); p = await pagina();
  ok("RT avançou 10s (p/ o fim do clipe de 6s)", p.video && p.video.tempo > 4,
    JSON.stringify(p.video));
  await B(); await espera(600); p = await pagina();
  ok("B saiu da tela cheia sem sair da página", p.video && !p.video.telaCheia
    && p.titulo.includes("Página Um"), JSON.stringify(p.video));

  console.log("== Barra some sozinha e volta no topo ==");
  await espera(4200);
  e = await estado();
  ok("barra auto-escondeu (página livre)", !e.barraVisivel);
  await avaliar(`__pad.axes[1] = -1`);
  await espera(900);
  await avaliar(`__pad.axes[1] = 0`);
  await espera(300);
  e = await estado();
  ok("cursor no topo traz a barra de volta", e.barraVisivel);
  await foto("navegador-07-barra.png");

  console.log("== Sair pelo Menu ==");
  await apertar("menu");
  ok("cruzinha chega em Sair", await painelAte("Sair do Navegador"));
  await A(); await espera(400);
  ok("saiu do Navegador (ponte fechar)", await avaliar(`window.__fechou`));
  ok("sem erro de página", errosPagina.length === 0, errosPagina.join(" | "));
} catch (err) {
  falhou++; falhas.push("exceção: " + (err && err.message));
  console.log("  EXCEÇÃO " + (err && err.stack || err));
} finally {
  fs.writeFileSync(path.join(AQUI, "resultados", "uso-navegador.json"),
    JSON.stringify({ passou, falhou, falhas, passos,
      tecladoCalls, papelAplicado }, null, 1));
  console.log(`\n== uso-navegador: ${passou} passou, ${falhou} falhou ==`);
  try { ws.close(); } catch {}
  chrome.kill(); servidor.close();
  process.exit(falhou ? 1 : 0);
}
