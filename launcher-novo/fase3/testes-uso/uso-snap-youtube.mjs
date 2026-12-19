#!/usr/bin/env node
// Uso headless Fase 3 (mão Snap/YouTube), 1920x1080, cruzinha/A/B/
// L3/LB/RB simulados (Gamepad API). Renderer + adaptador + Snap
// REAIS; rede do YouTube é fixture declarada no formato real
// (ytInitialData/oEmbed) e o embed youtube-nocookie é respondido
// localmente via CDP Fetch (página-fixture do player). NÃO é o PC
// do João nem o YouTube real — limites no RELATORIO.md.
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
const { Adaptador } = require("../src/adapter.js");
const yt = require("../src/youtube-main.js");

// ---------- fixture de rede do Snap (formato real) ----------
const vr = (id, titulo, extra = {}) => ({ videoRenderer: {
  videoId: id, title: { runs: [{ text: titulo }] },
  ownerText: { runs: [{ text: "Canal Exemplo" }] },
  lengthText: { simpleText: "10:00" }, ...extra } });
const arte = (nome, c1, c2) => "data:image/svg+xml;charset=utf-8,"
  + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="320" cy="160" r="54" fill="rgba(255,255,255,.2)"/><path d="M300 128l58 32-58 32z" fill="#fff"/><text x="32" y="326" font-size="30" font-weight="700" fill="#fff" font-family="sans-serif">${nome}</text></svg>`);
const TITULOS = {
  aaaaaaaaaaa: "Lofi para jogar — vídeo um",
  bbbbbbbbbbb: "Estreia que não entra",
  ccccccccccc: "Só membros que não entra",
  eeeeeeeeeee: "Jornal ao vivo da região",
  fffffffffff: "Lofi para jogar — vídeo dois",
};
const pagina = '<html><script>var ytInitialData = ' + JSON.stringify({
  contents: { lista: [
    vr("aaaaaaaaaaa", TITULOS.aaaaaaaaaaa),
    vr("bbbbbbbbbbb", TITULOS.bbbbbbbbbbb,
      { upcomingEventData: { startTime: "9999999999" } }),
    vr("ccccccccccc", TITULOS.ccccccccccccc, { badges: [
      { metadataBadgeRenderer: { label: "Members only" } }] }),
    vr("eeeeeeeeeee", TITULOS.eeeeeeeeeee, { lengthText: undefined,
      badges: [{ metadataBadgeRenderer: { label: "LIVE" } }],
      viewCountText: { runs: [{ text: "900 assistindo" }] } }),
    vr("fffffffffff", TITULOS.fffffffffff),
  ] } }) + ';</script>"INNERTUBE_API_KEY":"AIzaFixture1234567890"</html>';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "snap-uso-"));
const dados = path.join(tmp, "dados"); fs.mkdirSync(dados, { recursive: true });
let abriuYoutube = 0;
const adaptador = new Adaptador({
  pastaDados: dados,
  scanOpcoes: { raizSteam: path.join(tmp, "sem"),
    dirManifestsEpic: path.join(tmp, "sem2"), dirsAtalhos: [],
    startAppsJson: "[]", pastaJogosStark: path.join(tmp, "sem3") },
  abrirExterno: async () => {}, abrirItem: async () => ({ ok: true }),
  youtube: { abrir: () => { abriuYoutube++; }, fechar: () => {},
    definirTema: async () => ({ aplicado: false, estado: "fechado" }),
    diagnostico: async () => ({ aplicado: false, estado: "fechado",
      contagens: null }) },
  reiniciarInterface: async () => {},
  fetchJsonClima: async () => ({ current: { temperature_2m: 24,
    apparent_temperature: 25, is_day: 1, weather_code: 3 } }),
  fetchJsonLoja: async () => null,
  snapFetchTexto: async url => {
    if (url.includes("/results?")) return pagina;
    if (url.includes("/oembed")) {
      const id = decodeURIComponent(url).match(/watch\?v=([\w-]{11})/)[1];
      return JSON.stringify({ title: TITULOS[id],
        author_name: "Canal Exemplo",
        thumbnail_url: arte(TITULOS[id], "#7a3ff2", "#ff2e88") });
    }
    throw new Error("url inesperada " + url);
  },
  snapFetchJson: async () => ({ city: "Campinas", region: "São Paulo" }),
});
await adaptador.api("/api/conta", { acao: "criar", gamertag: "injohnmusx",
  nome_exibicao: "João", nome_pessoal: "João" });

// ---------- servidor ----------
const FUNDO = path.join(RAIZ, "..", "..", "..",
  "starkos-youtube-fundo-preto", "previa", "fundo-recorte-foto.jpg");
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
      if (rota === "/fundo-recorte-foto.jpg" && fs.existsSync(FUNDO)) {
        res.writeHead(200, { "Content-Type": "image/jpeg" });
        return res.end(fs.readFileSync(FUNDO));
      }
      const nome = rota === "/" ? "index.html" : path.basename(rota);
      const arquivo = nome === "leanback-fixture.html"
        ? path.join(AQUI, nome) : path.join(RAIZ, "renderer", nome);
      if (fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
        const tipos = { ".html": "text/html", ".js": "text/javascript",
          ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg",
          ".mp4": "video/mp4" };
        res.writeHead(200, { "Content-Type":
          tipos[path.extname(arquivo)] || "application/octet-stream" });
        return res.end(fs.readFileSync(arquivo));
      }
      res.writeHead(404); res.end("404");
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${servidor.address().port}`;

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
        const p = path.join(cache, d, rel);
        if (fs.existsSync(p)) return p; }
  return "/opt/meta-chromium/chrome";
}
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "snap-chrome-"));
const chrome = spawn(acharChrome(), ["--headless=new", "--disable-gpu",
  "--no-sandbox", "--window-size=1920,1080", "--force-device-scale-factor=1",
  "--remote-debugging-port=0", `--user-data-dir=${perfil}`, "about:blank"],
  { stdio: "ignore" });
let cdpPorta = null;
for (let i = 0; i < 100 && !cdpPorta; i++) {
  try { cdpPorta = fs.readFileSync(
    path.join(perfil, "DevToolsActivePort"), "utf8").split("\n")[0]; }
  catch { await new Promise(r => setTimeout(r, 100)); }
}
const alvos = await (await fetch(
  `http://127.0.0.1:${cdpPorta}/json/list`)).json();
const ws = new WebSocket(alvos.find(a => a.type === "page").webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener("open", r, { once: true }));
let seq = 0; const pend = new Map(); const errosPagina = [];
const playerFixture = titulo => `<!doctype html><html><body style="margin:0;background:linear-gradient(135deg,#3b0f4f,#ff2e88);color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><div style="font-size:64px">▶</div><b>${titulo}</b><div id="st">tocando (fixture do player)</div></div><script>addEventListener("message",e=>{try{const d=JSON.parse(e.data);if(d.event==="command")document.getElementById("st").textContent=d.func+" "+(d.args||[]).join(" ")}catch(x){}});parent.postMessage(JSON.stringify({event:"onReady"}),"*");parent.postMessage(JSON.stringify({event:"onStateChange",info:1}),"*")</script></body></html>`;
ws.addEventListener("message", ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown")
    errosPagina.push(m.params.exceptionDetails?.exception?.description || "?");
  if (m.method === "Fetch.requestPaused") {
    const url = m.params.request.url;
    const id = (url.match(/embed\/([\w-]{11})/) || [])[1] || "";
    cdp("Fetch.fulfillRequest", { requestId: m.params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
      body: Buffer.from(playerFixture(TITULOS[id] || "Vídeo")).toString("base64") });
  } });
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
await cdp("Fetch.enable", { patterns: [
  { urlPattern: "*youtube-nocookie.com/embed/*" }] });
await cdp("Emulation.setDeviceMetricsOverride",
  { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
 window.__pad = { id: "Xbox (simulado)", mapping: "standard", connected: true,
  buttons: Array.from({ length: 17 }, () =>
    ({ pressed: false, touched: false, value: 0 })),
  axes: [0,0,0,0,0,0,0,0] };
 Object.defineProperty(navigator, "getGamepads",
   { value: () => [window.__pad] });
 window.starkNovo = { capacidades: { eventos: true, guide: true },
   urlRecurso: r => r,
   onEvento: fn => { window.__ouvinte = fn; return () => {}; },
   api: async (rota, dados) => {
     const r = await fetch("/__api", { method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ rota, dados: dados ?? null }) });
     return r.json(); } };` });
async function apertar(botao, ms = 90, depois = 380) {
  await avaliar(`__pad.buttons[${botao}].pressed = true`);
  await espera(ms);
  await avaliar(`__pad.buttons[${botao}].pressed = false`);
  await espera(depois); }
const A = () => apertar(0), B = () => apertar(1),
      L3 = () => apertar(10), RB = () => apertar(5);
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70, 300);
const snapEstado = () => avaliar(`(() => { const el = document.querySelector("#snap");
  const r = el.getBoundingClientRect();
  const f = document.querySelector("#snapFrame");
  return { aberto: el.classList.contains("aberto"),
    classes: el.className, largura: Math.round(r.width),
    altura: Math.round(r.height), esquerda: Math.round(r.left),
    topo: Math.round(r.top),
    raio: getComputedStyle(el.querySelector(".snapCard")).borderRadius,
    sombra: getComputedStyle(el.querySelector(".snapCard")).boxShadow !== "none",
    titulo: document.querySelector("#snapTitulo").textContent,
    src: f ? f.src : null, iframes: el.querySelectorAll("iframe").length,
    mainLargura: Math.round(document.querySelector("main")
      .getBoundingClientRect().width),
    pipFoco: typeof pipFoco !== "undefined" ? pipFoco : null,
    volume: typeof snapPrefs !== "undefined" ? snapPrefs.volume : null,
    canto: typeof snapPrefs !== "undefined" ? snapPrefs.canto : null,
    modo: typeof snapPrefs !== "undefined" ? snapPrefs.modo : null,
    overlay: typeof overlay !== "undefined" ? overlay : null,
    texto: document.body.innerText.replace(/\\s+/g, " ").slice(0, 3000) }; })()`);
async function foto(nome) { await espera(700);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome),
    Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }

try {
  console.log("== Snap: buscar, escolher, flutuante no canto ==");
  await cdp("Page.navigate", { url: `${base}/#semabertura` });
  await espera(3500);
  await avaliar(`buscarSnap("lofi para jogar")`);
  await espera(900);
  let e = await snapEstado();
  ok("lista sem estreia e sem só-membros",
    !e.texto.includes("Estreia que não entra")
    && !e.texto.includes("Só membros que não entra"), e.texto.slice(0, 300));
  ok("lista mostra os incorporáveis p/ ele escolher",
    e.texto.includes("vídeo um") && e.texto.includes("vídeo dois"));
  await foto("snap-01-escolher-video.png");
  await A(); await espera(900);
  e = await snapEstado();
  ok("escolher abre flutuante 25vw (480px em 1920), arredondado c/ sombra",
    e.aberto && e.largura === 480 && e.raio !== "0px" && e.sombra,
    JSON.stringify(e));
  ok("embed youtube-nocookie, app YouTube NÃO abriu",
    /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/.test(e.src || "")
    && abriuYoutube === 0, e.src);
  ok("espelho /api/pip sabe que há PiP", adaptador.snap.pipAberto());
  await foto("snap-02-flutuante.png");

  console.log("== L3 amplia p/ dividida 75/25 e reduz ==");
  await L3(); e = await snapEstado();
  ok("L3: dividida 25vw cheia, home em 75vw (1440px)",
    e.modo === "dividida" && e.largura === 480 && e.altura === 1080
    && e.mainLargura === 1440, JSON.stringify(e));
  ok("dividida não recriou iframe (sem reiniciar)",
    e.iframes === 1 && /aaaaaaaaaaa/.test(e.src || ""));
  await foto("snap-03-dividida-75-25.png");
  await L3(); e = await snapEstado();
  ok("L3 de novo: volta flutuante pequeno",
    e.modo === "flutuante" && e.altura < 1080, JSON.stringify(e));

  console.log("== Foco no PiP: cruzinha move canto, RB volume, B volta ==");
  await avaliar(`alternarPipFoco("teste")`); await espera(400);
  await cruzinha("esquerda"); await cruzinha("baixo");
  e = await snapEstado();
  ok("cruzinha move p/ canto esquerdo embaixo",
    e.canto === "esq-baixo" && e.esquerda < 100, JSON.stringify(e));
  const volAntes = e.volume;
  await RB(); e = await snapEstado();
  ok("RB sobe só o volume do PiP (+5)", e.volume === volAntes + 5,
    volAntes + "->" + e.volume);
  await foto("snap-04-canto-esquerdo-foco.png");
  await B(); e = await snapEstado();
  ok("B volta o foco, vídeo continua aberto", !e.pipFoco && e.aberto);

  console.log("== LB+RB fecha ==");
  await avaliar(`__pad.buttons[4].pressed = true;
    __pad.buttons[5].pressed = true`);
  await espera(150);
  await avaliar(`__pad.buttons[4].pressed = false;
    __pad.buttons[5].pressed = false`);
  await espera(700);
  e = await snapEstado();
  ok("LB+RB fechou o Snap", !e.aberto && !adaptador.snap.pipAberto(),
    JSON.stringify(e));

  console.log("== Buscar outro + erro tenta o próximo ==");
  await avaliar(`buscarSnap("lofi para jogar")`);
  await espera(900);
  await A(); await espera(900);
  e = await snapEstado();
  ok("buscar outro vídeo reabre no primeiro da lista",
    e.aberto && /aaaaaaaaaaa/.test(e.src || ""), e.src);
  await avaliar(`dispatchEvent(new MessageEvent("message", {
    data: JSON.stringify({ event: "onError", info: 101 }),
    origin: "https://www.youtube-nocookie.com" }))`);
  await espera(1200);
  e = await snapEstado();
  ok("erro 101 tenta o próximo da lista sem tela de erro",
    e.aberto && !/aaaaaaaaaaa/.test(e.src || ""), e.src + " " + e.titulo);
  await foto("snap-05-proximo-apos-erro.png");

  console.log("== Notícias da região ==");
  await avaliar(`buscarSnapNoticias()`);
  await espera(1000);
  e = await snapEstado();
  ok("notícias: região aproximada rotulada, ao vivo na lista",
    e.texto.includes("Campinas") && e.texto.includes("aproximada (IP)")
    && e.texto.includes("Jornal ao vivo"), e.texto.slice(0, 400));
  await foto("snap-06-noticias-regiao.png");
  await B(); await espera(500);

  console.log("== YouTube: tema da foto aprovada, trilho, Jogos ==");
  await cdp("Page.navigate", { url: `${base}/leanback-fixture.html` });
  await espera(1500);
  const cssTema = fs.readFileSync(
    path.join(RAIZ, "src/youtube-tema.css"), "utf8");
  await avaliar(`(() => { const st = document.createElement("style");
    st.textContent = ${JSON.stringify(cssTema)};
    document.head.appendChild(st); return true; })()`);
  const marcou = await avaliar(yt.EXPRESSAO_MARCAR_ICONE_JOGOS);
  await espera(500);
  const ytEstado = await avaliar(`(() => {
    const entradas = [...document.querySelectorAll(
      "ytlr-guide-entry-renderer")];
    const jogos = document.querySelector(".starkos-jogos yt-icon");
    const focado = document.querySelector(":focus");
    const fundo = document.querySelector("ytlr-app-background-container");
    const trilho = document.querySelector("ytlr-guide-response");
    return { abas: entradas.length,
      rotulos: entradas.map(x => x.textContent.trim()),
      jogosSvg: jogos ? getComputedStyle(jogos).backgroundImage
        .includes("data:image/svg") : false,
      focoGradiente: focado ? getComputedStyle(focado).backgroundImage : "",
      focoAnel: focado ? getComputedStyle(focado).outlineColor : "",
      veu: getComputedStyle(fundo).backgroundImage,
      trilhoBlur: getComputedStyle(trilho).backdropFilter,
      texto: document.body.innerText.slice(0, 2000) }; })()`);
  ok("todas as abas reais mantidas (11)", ytEstado.abas === 11,
    ytEstado.rotulos.join(","));
  ok("ícone Jogos em contorno", marcou && ytEstado.jogosSvg);
  ok("foco rosa gradiente c/ anel branco",
    ytEstado.focoGradiente.includes("255, 46, 136")
    && /255, 255, 255/.test(ytEstado.focoAnel), ytEstado.focoGradiente);
  ok("véu rosa/roxo sobre o vídeo, sem fundo preto",
    ytEstado.veu.includes("255, 0, 90"), ytEstado.veu);
  ok("trilho de vidro (blur leve)", /blur\(12px\)/.test(ytEstado.trilhoBlur),
    ytEstado.trilhoBlur);
  ok("sem nome/marca StarkOS dentro do YouTube",
    !/starkos/i.test(ytEstado.texto));
  await foto("youtube-01-tema-foto-aprovada.png");
  // cruzinha no trilho: foca Jogos como o controle faria
  await avaliar(`document.querySelector(
    ".starkos-jogos ytlr-button").focus()`);
  await espera(500);
  const jogosFoco = await avaliar(`(() => { const b =
    document.querySelector(".starkos-jogos ytlr-button");
    const cs = getComputedStyle(b);
    return { gradiente: cs.backgroundImage, raio: cs.borderRadius }; })()`);
  ok("Jogos focado: rosa arredondado do trilho",
    jogosFoco.gradiente.includes("255, 46, 136")
    && jogosFoco.raio === "22px", JSON.stringify(jogosFoco));
  await foto("youtube-02-jogos-focado.png");
  ok("sem erro de página", errosPagina.length === 0,
    errosPagina.join(" | "));
} catch (err) {
  falhou++; falhas.push("exceção: " + (err && err.message));
  console.log("  EXCEÇÃO " + (err && err.stack || err));
} finally {
  fs.writeFileSync(path.join(AQUI, "resultados", "uso-snap-youtube.json"),
    JSON.stringify({ passou, falhou, falhas, passos }, null, 1));
  console.log(`\n== uso-snap-youtube: ${passou} passou, ${falhou} falhou ==`);
  try { ws.close(); } catch {}
  chrome.kill(); servidor.close();
  process.exit(falhou ? 1 : 0);
}
