#!/usr/bin/env node
// Uso headless INTEGRADO da Fase 2 (1920x1080, só cruzinha/A/B/meio):
// home -> Guide -> áreas -> Cursor liga (manual, ack) -> Guide de
// novo (Cursor pausado) -> teclado digitando -> YouTube trilho
// (ícone Jogos em contorno) -> B volta. Renderer + adaptador +
// ajudante/teclado REAIS; ajudante nativo e janela do teclado são
// falsos declarados (no PC é o .exe + Electron). Não é o PC do João.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";
const require = createRequire(import.meta.url);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..");
const PREVIA = process.env.PREVIA || path.join(RAIZ, "..", "previa");
fs.mkdirSync(PREVIA, { recursive: true });
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
const { Adaptador } = require("../src/adapter.js");
const { AjudanteMain } = require("../src/ajudante-main.js");
const { criarTecladoMain, criarIsolamento } = require("../src/teclado-main.js");
const yt = require("../src/youtube-main.js");

// ---------- fiação igual ao main (ajudante/teclado falsos) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fase2-uso-"));
const dados = path.join(tmp, "dados"); fs.mkdirSync(dados, { recursive: true });
let proc = null;
const cloaks = [];
const isolamento = criarIsolamento({
  hidApi: { cloakWant: on => cloaks.push(on),
    status: () => ({ available: true, ready: true, motivo: "" }),
    cloakOffNow: async () => {} },
  log: () => {},
});
let ajudante = null, teclado = null;
const sincronizar = () => {
  if (!ajudante || !teclado) return;
  ajudante.definirGuideAberta(
    teclado.isolamento.estado().motivos.some(m => m !== "teclado"));
};
class JanelaFalsa {
  constructor() { this.enviados = [];
    this.webContents = { send: (c, ...a) => this.enviados.push([c, ...a]),
      isLoading: () => false, once: () => {} }; }
  isDestroyed() { return false; }
  setAlwaysOnTop() {} setIgnoreMouseEvents() {} loadFile() {}
  showInactive() {} hide() {}
}
teclado = criarTecladoMain({
  BrowserWindow: JanelaFalsa,
  screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
  ipcMain: { handle: () => {} }, isolamento,
  sendCmd: linha => (ajudante ? ajudante.enviarComando(linha) : false),
  guideAberto: () => false,
  aoMudarCursor: () => ajudante
    && ajudante.definirTecladoAberto(teclado.estado().aberto),
  log: () => {},
});
ajudante = new AjudanteMain({
  spawn: () => {
    proc = new EventEmitter(); proc.comandos = [];
    proc.stdout = new EventEmitter();
    proc.stdin = { write(linha) {
      proc.comandos.push(linha.trim());
      const resp = { ping: "VIVO\n", "cursor|on": "CURSOR|on\nEMU|1\n",
        "cursor|off": "EMU|0\nCURSOR|off\n", "overlay|on": "EMU|0\n",
        "overlay|off": "EMU|1\n", "kbd|on": "EMU|0\n", "kbd|off": "EMU|1\n",
      }[linha.trim()];
      if (resp) setImmediate(() => proc.stdout.emit("data", resp));
      return true; } };
    proc.kill = () => setImmediate(() => proc.emit("exit", -1));
    setImmediate(() => proc.stdout.emit("data", "PRONTO\n"));
    return proc;
  },
  exeAjudante: "C:\\StarkOSNovo\\ajudante\\StarkOSNovoAjudante.exe",
  exeApp: "C:\\StarkOSNovo\\StarkOS Novo.exe",
  cloakWant: () => {}, log: () => {},
});
ajudante.iniciar();
const adaptador = new Adaptador({
  pastaDados: dados, plataforma: "win32", teclado, ajudante,
  aoMudarIsolamento: sincronizar,
  scanOpcoes: { raizSteam: path.join(tmp, "sem"), dirsAtalhos: [],
    startAppsJson: "[]", pastaJogosStark: path.join(tmp, "sem2") },
  abrirExterno: async () => {}, abrirItem: async () => ({ ok: true }),
  youtube: { abrir: () => {}, fechar: () => {},
    definirTema: async () => ({ aplicado: false, estado: "fechado" }),
    diagnostico: async () => ({ aplicado: false, estado: "fechado", contagens: null }) },
  reiniciarInterface: async () => {},
  fetchJsonClima: async () => ({ current: { temperature_2m: 24,
    apparent_temperature: 25, is_day: 1, weather_code: 3 } }),
  fetchJsonLoja: async () => null,
  fetchJsonNoticias: async () => ({ appnews: { newsitems: [] } }),
});
await adaptador.api("/api/conta", { acao: "criar", gamertag: "injohnmusx",
  nome_exibicao: "João", nome_pessoal: "João" });

// ---------- servidor ----------
const servidor = http.createServer((req, res) => {
  const [rota] = req.url.split("?");
  let corpo = ""; req.on("data", c => corpo += c);
  req.on("end", async () => {
    try {
      if (rota === "/__api") {
        const { rota: r, dados: d } = JSON.parse(corpo || "{}");
        const out = await adaptador.api(r, d ?? null);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(out));
      }
      const nome = rota === "/" ? "index.html" : path.basename(rota);
      const arquivo = nome === "leanback-fixture.html"
        ? path.join(AQUI, nome) : path.join(RAIZ, "renderer", nome);
      if (fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
        const tipos = { ".html": "text/html", ".js": "text/javascript",
          ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg",
          ".mp4": "video/mp4" };
        res.writeHead(200, { "Content-Type": tipos[path.extname(arquivo)] || "application/octet-stream" });
        return res.end(fs.readFileSync(arquivo));
      }
      res.writeHead(404); res.end("404");
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
const porta = servidor.address().port;
const base = `http://127.0.0.1:${porta}`;

// ---------- Chromium headless via CDP ----------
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
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "fase2-chrome-"));
const chrome = spawn(acharChrome(), ["--headless=new", "--disable-gpu",
  "--no-sandbox", "--window-size=1920,1080", "--force-device-scale-factor=1",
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
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
 window.__pad = { id: "Xbox (simulado)", mapping: "standard", connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0,0,0,0,0,0,0,0] };
 Object.defineProperty(navigator, "getGamepads", { value: () => [window.__pad] });
 window.__eventos = [];
 window.starkNovo = { capacidades: { eventos: true, guide: true },
   urlRecurso: r => r,
   onEvento: fn => { window.__ouvinte = fn; return () => {}; },
   api: async (rota, dados) => {
     const r = await fetch("/__api", { method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ rota, dados: dados ?? null }) });
     return r.json(); } };
 // Ponte do teclado (janela separada no PC): registra o que digitaria
 window.__ponteCalls = []; window.__abrirTec = null; window.__padTec = null;
 window.tecladoPonte = {
   onAbrir: fn => { window.__abrirTec = fn; },
   onPad: fn => { window.__padTec = fn; },
   digitar: t => { window.__ponteCalls.push(["digitar", t]); },
   apagar: n => { window.__ponteCalls.push(["apagar", n]); },
   apagarTudo: () => { window.__ponteCalls.push(["apagarTudo"]); },
   especial: n => { window.__ponteCalls.push(["especial", n]); },
   fechar: e => { window.__ponteCalls.push(["fechar", e]); } };` });
async function apertar(botao, ms = 90, depois = 340) {
  await avaliar(`__pad.buttons[${botao}].pressed = true`);
  await espera(ms);
  await avaliar(`__pad.buttons[${botao}].pressed = false`);
  await espera(depois); }
const A = () => apertar(0), B = () => apertar(1),
      MEIO = () => apertar(16, 120, 900);
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70, 260);
const estado = () => avaliar(`(() => ({
  tela, overlay: overlay || null, menuTipo,
  guideAberta: document.querySelector("#menuMeio")?.classList.contains("aberto"),
  dockSel: document.querySelector(".guideDockItem.sel")?.getAttribute("aria-label") || null,
  popSel: document.querySelector(".guidePopover .opcao.sel")?.textContent.replace(/\\s+/g, " ").trim().slice(0, 80) || null,
  texto: document.body.innerText.replace(/\\s+/g, " ").slice(0, 4000),
  scrollW: document.documentElement.scrollWidth }))()`);
async function foto(nome) { await espera(650);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }
async function irDock(rotulo) {
  for (let i = 0; i < 20; i++) {
    if ((await estado()).dockSel === rotulo) return true;
    await cruzinha("direita");
  }
  return (await estado()).dockSel === rotulo;
}

try {
  console.log("== Home -> meio abre Guide -> áreas ==");
  await cdp("Page.navigate", { url: `${base}/#semabertura` });
  await espera(3500);
  let e = await estado();
  ok("home abre", e.tela === "home", e.tela);
  await MEIO(); e = await estado();
  ok("meio curto abre a Guide sem faixa preta (dock inferior)",
    e.guideAberta && e.menuTipo === "guide");
  ok("dock na tela 1920x1080", e.scrollW <= 1920, "scrollW=" + e.scrollW);
  await foto("integrada-01-guide.png");
  ok("cruzinha chega em Energia", await irDock("Energia"));
  await A(); e = await estado();
  ok("Energia abre sem confirmar nada", e.texto.includes("Desligar"), e.popSel);
  await B();

  console.log("== Cursor: liga manual pela Guide, estado verdadeiro ==");
  ok("cruzinha chega no Cursor", await irDock("Cursor"));
  await A(); e = await estado();
  ok("menu do Cursor oferece Ligar", e.texto.includes("Ligar Cursor"), e.popSel);
  await A(); await espera(700); e = await estado();
  ok("ligar fecha a Guide e volta pra home", !e.guideAberta && e.tela === "home");
  ok("ajudante recebeu cursor|on (só manual)",
    proc.comandos.includes("cursor|on"), proc.comandos.join(","));
  ok("estado verdadeiro: ligado, seta visível",
    ajudante.estadoCursor().ativo && ajudante.estadoCursor().seta_visivel);
  await MEIO(); e = await estado();
  ok("Guide reabre com Cursor ligado", e.guideAberta);
  const cur = ajudante.estadoCursor();
  ok("Cursor pausado/suspenso com a Guide aberta (seta some)",
    cur.ativo && cur.suspenso && !cur.seta_visivel, JSON.stringify(cur));
  await foto("integrada-02-guide-cursor-pausado.png");
  await B(); await espera(500); e = await estado();
  ok("B fecha a Guide", !e.guideAberta);
  ok("Cursor retoma ao fechar a Guide",
    ajudante.estadoCursor().ativo && !ajudante.estadoCursor().suspenso);

  console.log("== Teclado Xbox digitando só com cruzinha/A/B ==");
  const abertura = await adaptador.api("/api/teclado-app", { modo: "texto" });
  ok("teclado abre sobre o app (motivo teclado no isolamento)",
    abertura.ok && teclado.estado().aberto
    && isolamento.estado().motivos.includes("teclado"));
  ok("Cursor suspenso com teclado aberto",
    ajudante.estadoCursor().suspenso
    && ajudante.estadoCursor().suspenso_dono === "teclado");
  await cdp("Page.navigate", { url: `${base}/teclado.html` });
  await espera(1200);
  await avaliar(`__abrirTec({ texto: "", selecionado: false, coleta: false,
    aoVivo: true, modo: "texto", titulo: "Teclado", sub: "" })`);
  await espera(600);
  await foto("integrada-03-teclado.png");
  // Digita "oi": foco inicial -> navega com cruzinha até o e A.
  const digitarLetra = async letra => {
    // Só cruzinha: lê onde o foco está (como o João vê) e anda
    // fileira/coluna até a letra; A insere.
    for (let i = 0; i < 30; i++) {
      const pos = await avaliar(`(() => {
        const g = __tec.grade(); const atual = g[__tec.estado.sel];
        const alvo = g.find(k => k.t === ${JSON.stringify("LETRA")});
        return { atual: atual && atual.t, linha: atual && atual.linha,
          col: atual && atual.col, alvoLinha: alvo && alvo.linha,
          alvoCol: alvo && alvo.col }; })()`.replace("LETRA", letra));
      if (pos.atual === letra) break;
      const dir = pos.linha < pos.alvoLinha ? "baixo"
        : pos.linha > pos.alvoLinha ? "cima"
        : pos.col < pos.alvoCol ? "direita" : "esquerda";
      await avaliar(`__padTec("${dir}", true); __padTec("${dir}", false)`);
      await espera(120);
    }
    await avaliar(`__padTec("A", true); __padTec("A", false)`);
    await espera(200);
  };
  await digitarLetra("o");
  await digitarLetra("i");
  const calls = await avaliar(`window.__ponteCalls`);
  ok("digitou 'oi' letra a letra p/ o campo atrás",
    JSON.stringify(calls.filter(c => c[0] === "digitar").map(c => c[1])) === '["o","i"]',
    JSON.stringify(calls));
  await avaliar(`__padTec("B", true); __padTec("B", false)`);
  await espera(300);
  const calls2 = await avaliar(`window.__ponteCalls`);
  ok("B fecha sem enviar/apagar",
    calls2.some(c => c[0] === "fechar" && c[1] === false)
    && !calls2.some(c => c[0] === "apagar"), JSON.stringify(calls2));
  await teclado.fechar(false);
  ok("fechar teclado retoma o Cursor e solta o cloak",
    !ajudante.estadoCursor().suspenso && cloaks.at(-1) === false,
    JSON.stringify({ motivos: isolamento.estado().motivos, cloaks }));

  console.log("== YouTube: trilho, ícone Jogos em contorno, B volta ==");
  await cdp("Page.navigate", { url: `${base}/leanback-fixture.html` });
  await espera(1500);
  const cssTema = fs.readFileSync(path.join(RAIZ, "src/youtube-tema.css"), "utf8");
  await avaliar(`(() => { const st = document.createElement("style");
    st.textContent = ${JSON.stringify(cssTema)}; document.head.appendChild(st);
    return true; })()`);
  const marcou = await avaliar(yt.EXPRESSAO_MARCAR_ICONE_JOGOS);
  await espera(500);
  const ytEstado = await avaliar(`(() => {
    const entradas = [...document.querySelectorAll("ytlr-guide-entry-renderer")];
    const jogos = document.querySelector(".starkos-jogos yt-icon")
      || document.querySelector("ytlr-guide-entry-renderer.starkos-jogos yt-icon");
    const cs = jogos ? getComputedStyle(jogos) : null;
    return { abas: entradas.length,
      fundo: cs ? cs.backgroundImage.slice(0, 30) : null,
      cor: cs ? cs.color : null,
      texto: document.body.innerText.slice(0, 2000) }; })()`);
  ok("trilho com todas as abas", ytEstado.abas >= 11, "abas=" + ytEstado.abas);
  ok("ícone Jogos em contorno (SVG, glifo some)",
    marcou && ytEstado.fundo && ytEstado.fundo.includes("data:image/svg"),
    JSON.stringify(ytEstado));
  ok("sem marca StarkOS visível no YouTube",
    !ytEstado.texto.includes("STARKOS"));
  await foto("integrada-04-youtube-jogos.png");

  await cdp("Page.navigate", { url: `${base}/#semabertura` });
  await espera(3000);
  await MEIO(); e = await estado();
  ok("volta pra home e Guide abre de novo", e.guideAberta);
  await B(); await espera(500); e = await estado();
  ok("B volta pra home", !e.guideAberta && e.tela === "home");
  const desligar = await adaptador.api("/api/cursor", { acao: "desligar" });
  ok("Cursor desliga de verdade no fim", desligar.ativo === false);
  ok("sem erro de página", errosPagina.length === 0, errosPagina.join(" | "));
} catch (err) {
  falhou++; falhas.push("exceção: " + (err && err.message));
  console.log("  EXCEÇÃO " + (err && err.stack || err));
} finally {
  fs.writeFileSync(path.join(AQUI, "resultados", "uso-fase2.json"),
    JSON.stringify({ passou, falhou, falhas, passos }, null, 1));
  console.log(`\n== uso-fase2 integrada: ${passou} passou, ${falhou} falhou ==`);
  try { ws.close(); } catch {}
  chrome.kill(); servidor.close(); ajudante.parar();
  process.exit(falhou ? 1 : 0);
}
