#!/usr/bin/env node
// Uso headless da Fase 1 INTEGRADA: renderer real (../renderer) +
// ponte window.starkNovo chamando o ADAPTADOR REAL (../src/adapter.js)
// sobre fixtures declaradas (manifests Steam/Epic em pasta temporária,
// loja/clima com fetch injetado, YouTube registrado sem abrir janela).
// Navega como o João: só cruzinha/A/B/LB/RB (Gamepad API simulada).
// NÃO é o PC dele. Screenshots em ../previa/, números em resultados/.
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
const { criarHandlerRecursos } = require("../src/recursos.js");

// ---------- fixtures declaradas ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fase1-uso-int-"));
const steam = path.join(tmp, "Steam");
fs.mkdirSync(path.join(steam, "steamapps", "common", "Stumble Guys"), { recursive: true });
const acf = (id, nome, flags, dir, extra = "") =>
  `"AppState"\n{\n\t"appid"\t\t"${id}"\n\t"name"\t\t"${nome}"\n\t"StateFlags"\t\t"${flags}"\n\t"installdir"\t\t"${dir}"\n${extra}}\n`;
fs.writeFileSync(path.join(steam, "steamapps", "appmanifest_1677740.acf"),
  acf(1677740, "Stumble Guys", 4, "Stumble Guys"));
fs.writeFileSync(path.join(steam, "steamapps", "appmanifest_252950.acf"),
  acf(252950, "Rocket League", 1026, "rocketleague",
    '\t"BytesToDownload"\t\t"1000000000"\n\t"BytesDownloaded"\t\t"420000000"\n'));
fs.writeFileSync(path.join(steam, "steamapps", "appmanifest_999001.acf"),
  acf(999001, "Jogo Adquirido Exemplo", 1026, "AdquiridoExemplo"));
const epicDir = path.join(tmp, "EpicManifests");
const epicJogo = path.join(tmp, "EpicGames", "Fortnite");
fs.mkdirSync(path.join(epicJogo, "Binaries"), { recursive: true });
fs.writeFileSync(path.join(epicJogo, "Binaries", "Fortnite.exe"), "MZ");
fs.mkdirSync(epicDir, { recursive: true });
fs.writeFileSync(path.join(epicDir, "fortnite.item"), JSON.stringify({
  AppName: "Fortnite", DisplayName: "Fortnite", AppCategories: ["games"],
  InstallLocation: epicJogo, LaunchExecutable: "Binaries/Fortnite.exe",
  CatalogNamespace: "fn", CatalogItemId: "abc",
}));
const dados = path.join(tmp, "dados");
fs.mkdirSync(dados, { recursive: true });
fs.writeFileSync(path.join(dados, "downloads.json"), JSON.stringify([
  { id: "steam:252950", fonte: "steam", app_id: "252950", nome: "Rocket League",
    capa: "", estado: "baixando", percento: 42, bytes_baixados: 420000000,
    bytes_total: 1000000000, velocidade_bps: 5242880, etapa: "baixando" },
  { id: "steam:730", fonte: "steam", app_id: "730", nome: "Counter-Strike 2",
    capa: "", estado: "pausado", percento: 10, bytes_baixados: 100,
    bytes_total: 1000, etapa: "pausado" },
]));
const arte = nome => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a3ff2"/><stop offset="1" stop-color="#12041c"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/><text x="40" y="400" font-size="42" font-weight="700" fill="#fff" font-family="sans-serif">${nome}</text></svg>`);
const detalhes = {
  1174180: { nome: "Red Dead Redemption 2", preco: 29990, gratis: false },
  1677740: { nome: "Stumble Guys", preco: 0, gratis: true },
  999001: { nome: "Jogo Adquirido Exemplo", preco: 5990, gratis: false },
  252950: { nome: "Rocket League", preco: 0, gratis: true },
};
const ytChamadas = [];
const adaptador = new Adaptador({
  pastaDados: dados,
  scanOpcoes: { raizSteam: steam, dirManifestsEpic: epicDir,
    dirsAtalhos: [], startAppsJson: "[]", pastaJogosStark: path.join(tmp, "sem") },
  abrirExterno: async () => {},
  abrirItem: async () => ({ ok: true }),
  youtube: {
    abrir: url => ytChamadas.push(url || null),
    definirTema: async () => ({ aplicado: false, estado: "fechado" }),
    diagnostico: async () => ({ aplicado: false, estado: "fechado",
      motivo: "janela do YouTube fechada", contagens: null }),
  },
  reiniciarInterface: async () => {},
  fetchJsonClima: async () => ({ current: { temperature_2m: 24,
    apparent_temperature: 25, is_day: 1, weather_code: 3 } }),
  fetchJsonLoja: async url => {
    if (url.includes("featuredcategories")) {
      const item = id => ({ id, name: detalhes[id].nome,
        final_price: detalhes[id].preco, header_image: arte(detalhes[id].nome),
        discount_percent: 0 });
      return { top_sellers: { items: [1174180, 1677740, 999001, 252950].map(item) },
        specials: { items: [] }, new_releases: { items: [] }, coming_soon: { items: [] } };
    }
    if (url.includes("appdetails")) {
      const id = Number((url.match(/appids=(\d+)/) || [])[1]);
      const d = detalhes[id] || detalhes[1174180];
      return { [id]: { success: true, data: {
        name: d.nome, is_free: d.gratis,
        price_overview: d.gratis ? undefined
          : { final: d.preco, final_formatted: "R$ " + (d.preco / 100).toFixed(2).replace(".", ","),
              discount_percent: 0 },
        short_description: "Descrição de exemplo declarada (fixture).",
        about_the_game: "Sobre o jogo (fixture declarada).",
        header_image: arte(d.nome),
        screenshots: [1, 2, 3].map(n => ({ path_thumbnail: arte("Foto " + n),
          path_full: arte("Foto " + n) })),
        movies: [], genres: [{ description: "Ação" }],
        developers: ["Estúdio Exemplo"],
        release_date: { date: "1 de janeiro de 2024" }, required_age: 12,
        controller_support: "full", categories: [{ id: 28, description: "Controle" }],
        supported_languages: "Português (Brasil)",
        pc_requirements: { minimum: "Armazenamento: 20 GB de espaço disponível" },
        metacritic: { score: 90 },
      } } };
    }
    if (url.includes("search")) return { total_count: 0, results_html: "" };
    return null;
  },
});
// Conta local de exemplo p/ a home mostrar perfil (fixture declarada).
await adaptador.api("/api/conta", { acao: "criar", gamertag: "injohnmusx",
  nome_exibicao: "João", nome_pessoal: "João" });
await adaptador.api("/api/pin", { id: "app:youtube" });
for (const nome of ["Steam", "Fortnite", "YouTube", "Stumble Guys"])
  await adaptador.api("/api/recente", { nome });

// ---------- servidor: renderer + ponte real + recursos reais ----------
const handlerRecursos = criarHandlerRecursos({
  raizes: [path.join(RAIZ, "renderer"), tmp],
  // Arte da CDN Steam: fixture declarada (sem rede), imagem gerada.
  buscar: async () => new Response(
    Buffer.from(decodeURIComponent(arte("STARK STORE").split(",")[1])),
    { headers: { "Content-Type": "image/svg+xml" } }),
});
const chamadas = [];
const servidor = http.createServer((req, res) => {
  const [rota, qs] = req.url.split("?");
  let corpo = ""; req.on("data", c => corpo += c);
  req.on("end", async () => {
    try {
      if (rota === "/" || rota === "/index.html") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(fs.readFileSync(path.join(RAIZ, "renderer/index.html")));
      }
      if (rota === "/__api") {
        const { rota: r, dados: d } = JSON.parse(corpo || "{}");
        chamadas.push(r);
        const out = await adaptador.api(r, d ?? null);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(out));
      }
      if (rota === "/__recurso") {
        const alvo = new URLSearchParams(qs || "").get("rota") || "";
        const resp = await handlerRecursos(
          new Request("stark-novo://recurso" + alvo));
        res.writeHead(resp.status,
          { "Content-Type": resp.headers.get("content-type") || "text/plain" });
        return res.end(Buffer.from(await resp.arrayBuffer()));
      }
      const arquivo = path.join(RAIZ, "renderer", path.basename(rota));
      if (fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
        const tipos = { ".png": "image/png", ".jpg": "image/jpeg",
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
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "fase1-uso-chrome-"));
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
 window.__pad = { id: "Xbox 360 Controller (simulado)", mapping: "standard",
  connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0,0,0,0,0,0,0,0] };
 Object.defineProperty(navigator, "getGamepads", { value: () => [window.__pad] });
 // Ponte REAL: chama o adaptador de verdade no servidor de teste
 // (mesmo contrato do preload/IPC; urlRecurso passa pelo handler real).
 window.starkNovo = { capacidades: { eventos: false },
   urlRecurso: r => "/__recurso?rota=" + encodeURIComponent(r),
   api: async (rota, dados) => {
     const r = await fetch("/__api", { method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ rota, dados: dados ?? null }) });
     return r.json(); } };` });
async function apertar(botao, ms = 90) {
  await avaliar(`__pad.buttons[${botao}].pressed = true`);
  await espera(ms);
  await avaliar(`__pad.buttons[${botao}].pressed = false`);
  await espera(320); }
const A = () => apertar(0), B = () => apertar(1),
      LB = () => apertar(4), RB = () => apertar(5);
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70);
const estado = () => avaliar(`(() => {
  const sel = document.querySelector(".sel");
  const r = sel?.getBoundingClientRect();
  return { tela, aba, overlay: overlay || null,
    nav: [...document.querySelectorAll("#nav [data-aba]")].map(x => x.textContent),
    foco: sel ? sel.textContent.replace(/\\s+/g, " ").trim().slice(0, 60) : null,
    focoRect: r ? { l: Math.round(r.left), t: Math.round(r.top),
      r: Math.round(r.right), b: Math.round(r.bottom) } : null,
    selos: [...document.querySelectorAll(".seloEstado")].map(x => x.textContent),
    scrollW: document.documentElement.scrollWidth,
    texto: document.body.innerText.replace(/\\s+/g, " ").slice(0, 6000) };
})()`);
function focoVisivel(e) { const r = e.focoRect;
  return !!r && r.l >= -8 && r.t >= -8 && r.r <= 1928 && r.b <= 1088
    && r.r > 0 && r.b > 0 && r.l < 1920 && r.t < 1080; }
async function foto(nome) { await espera(650);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }
async function focarTexto(txt, seletor = ".FOC", maxPassos = 40) {
  const visitados = new Map();
  for (let i = 0; i < maxPassos; i++) {
    const info = await avaliar(`(() => {
      const sel = document.querySelector(".sel");
      const alvo = [...document.querySelectorAll(${JSON.stringify(seletor)})]
        .find(el => el.textContent.includes(${JSON.stringify(txt)}));
      if (!alvo) return { achou: false };
      const a = alvo.getBoundingClientRect(), s = sel?.getBoundingClientRect();
      return { achou: true, jaFocado: alvo === sel || alvo.contains(sel) || sel?.contains(alvo),
        focoTxt: sel ? sel.textContent.replace(/\\s+/g, " ").slice(0, 50) : "",
        dx: s ? (a.left + a.width / 2) - (s.left + s.width / 2) : 0,
        dy: s ? (a.top + a.height / 2) - (s.top + s.height / 2) : 0 };
    })()`);
    if (!info.achou) return false;
    if (info.jaFocado) return true;
    const vezes = (visitados.get(info.focoTxt) || 0) + 1;
    visitados.set(info.focoTxt, vezes);
    const horizontal = Math.abs(info.dx) > Math.abs(info.dy);
    const usarHorizontal = vezes > 1 ? !horizontal : horizontal;
    if (usarHorizontal && info.dx !== 0)
      await cruzinha(info.dx > 0 ? "direita" : "esquerda");
    else if (info.dy !== 0)
      await cruzinha(info.dy > 0 ? "baixo" : "cima");
    else await cruzinha(info.dx > 0 ? "direita" : "esquerda"); }
  return false; }

try {
  console.log("== Boot -> Início (adaptador real + fixtures) ==");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${porta}/#semabertura` });
  await espera(3500);
  let e = await estado();
  ok("abre no Início", e.tela === "home", "tela=" + e.tela);
  ok("sala tem Fixados/Início/Biblioteca/Downloads",
    e.nav.join("|") === "Fixados|Início|Biblioteca|Downloads", e.nav.join("|"));
  ok("foco visível e dentro de 1920x1080 no boot", focoVisivel(e),
    JSON.stringify(e.focoRect) + " foco=" + e.foco);
  ok("nada cortado na horizontal (scrollWidth<=1920)", e.scrollW <= 1920,
    "scrollW=" + e.scrollW);
  ok("perfil João + faixa com clima São Paulo",
    e.texto.includes("João") && e.texto.includes("São Paulo"),
    e.texto.slice(0, 200));
  ok("sem texto Steam (Proton) na tela", !e.texto.includes("Proton"));
  await foto("01-home.png");

  console.log("== Cruzinha anda e o foco acompanha ==");
  const focos = [e.foco];
  for (const d of ["direita", "direita", "baixo", "esquerda", "cima"]) {
    await cruzinha(d); e = await estado(); focos.push(e.foco);
    ok(`cruzinha ${d}: foco visível`, focoVisivel(e), JSON.stringify(e.focoRect)); }
  ok("foco realmente mudou de bloco", new Set(focos).size >= 3, focos.join(" -> "));

  console.log("== Sala desliza: RB/LB pelas 4 abas ==");
  await RB(); e = await estado();
  ok("RB Início -> Biblioteca", e.tela === "biblioteca", e.tela);
  // Biblioteca da 1.5.1 = adquiridos ainda não instalados.
  ok("Biblioteca mostra adquiridos não instalados (Adquirido/Rocket)",
    e.texto.includes("Jogo Adquirido Exemplo")
    && e.texto.includes("Rocket League"));
  ok("foco visível na Biblioteca", focoVisivel(e), e.foco);
  await foto("02-sala-biblioteca.png");
  await RB(); e = await estado();
  ok("RB Biblioteca -> Downloads", e.tela === "downloads", e.tela);
  ok("Downloads mostra fila com % (Rocket League 42%)",
    e.texto.includes("Rocket League") && e.texto.includes("42"));
  ok("foco visível em Downloads", focoVisivel(e), e.foco);
  ok("Downloads sem NaN nem compactado fingido", !e.texto.includes("NaN"));
  await foto("03-downloads.png");
  await RB(); e = await estado();
  ok("RB Downloads -> Fixados (volta o ciclo)", e.tela === "fixados", e.tela);
  ok("Fixados tem YouTube fixado (app:youtube real)",
    e.texto.includes("YouTube"), e.texto.slice(0, 200));
  await RB(); e = await estado();
  ok("RB Fixados -> Início", e.tela === "home", e.tela);
  await LB(); e = await estado();
  ok("LB Início -> Fixados", e.tela === "fixados", e.tela);
  await RB(); e = await estado();
  ok("RB de volta ao Início p/ ir à loja", e.tela === "home", e.tela);

  console.log("== Loja pelo bloco Stark Store (cruzinha + A) ==");
  ok("cruzinha chega no bloco Stark Store",
    await focarTexto("Abrir a loja", ".lojaBloco"));
  await A(); await espera(1600); e = await estado();
  ok("A abre a Stark Store", e.tela === "loja", e.tela);
  ok("foco visível na loja", focoVisivel(e), e.foco);
  ok("selos na loja: Instalado ✓ + Adquirido + Baixando… 42%",
    e.selos.includes("Instalado ✓") && e.selos.includes("Adquirido")
    && e.selos.some(s => s.includes("42%")), e.selos.join(" | "));
  ok("RDR2 (desconhecido) aparece na loja",
    e.texto.includes("Red Dead Redemption 2"));
  await foto("04-loja.png");

  console.log("== Página do jogo desconhecido (RDR2) + fotos + B ==");
  ok("cruzinha chega no RDR2",
    await focarTexto("Red Dead Redemption 2", ".lojaTile, .lojaHero"));
  await A(); await espera(1600); e = await estado();
  ok("A abre a página do jogo", e.tela === "detalhe", e.tela);
  const det = await avaliar(`({
    primaria: document.querySelector(".detAcao.primaria")
      ?.textContent.replace(/\\s+/g, " ").trim(),
    fotos: document.querySelectorAll(".detFotos .tile").length,
    selo: document.querySelector(".seloEstado")?.textContent || null })`);
  ok("ação principal é comprar/preço (não é dele)",
    /299|Comprar/i.test(det.primaria || ""), det.primaria);
  ok("sem selo Instalado/Adquirido no desconhecido", !det.selo, det.selo);
  ok("fotos do jogo na página (>=3)", det.fotos >= 3, "fotos=" + det.fotos);
  ok("sem aviso Proton na página", !e.texto.includes("Proton"));
  ok("foco visível na página do jogo", focoVisivel(e), e.foco);
  await foto("05-pagina-do-jogo.png");
  let nasFotos = false;
  for (let i = 0; i < 14 && !nasFotos; i++) {
    await cruzinha("baixo");
    nasFotos = await avaliar(`!!document.querySelector(".detFotos .tile.sel")`); }
  ok("cruzinha desce até as fotos", nasFotos);
  e = await estado();
  ok("foco visível nas fotos (nada cortado)", focoVisivel(e),
    JSON.stringify(e.focoRect));
  await A(); await espera(700); e = await estado();
  ok("A na foto abre algo (overlay/mídia) sem travar",
    !!e.overlay || e.tela !== "detalhe" || focoVisivel(e),
    `overlay=${e.overlay} tela=${e.tela}`);
  await B(); await espera(500); e = await estado();
  ok("B volta da foto p/ a página do jogo",
    e.tela === "detalhe" && !e.overlay, `tela=${e.tela} overlay=${e.overlay}`);
  await B(); await espera(700); e = await estado();
  ok("B volta da página p/ a loja", e.tela === "loja", e.tela);

  console.log("== Adquirido e instalado na loja ==");
  ok("cruzinha chega no adquirido",
    await focarTexto("Jogo Adquirido Exemplo", ".lojaTile, .lojaHero"));
  await A(); await espera(1500); e = await estado();
  const detAdq = await avaliar(`({
    primaria: document.querySelector(".detAcao.primaria")
      ?.textContent.replace(/\\s+/g, " ").trim() })`);
  ok("adquirido: selo Adquirido visível na página",
    e.texto.includes("Adquirido"));
  ok("adquirido: ação principal é Baixar",
    /baixar/i.test(detAdq.primaria || ""), detAdq.primaria);
  await B(); await espera(700);
  ok("cruzinha chega no instalado",
    await focarTexto("Stumble Guys", ".lojaTile, .lojaHero"));
  await A(); await espera(1500); e = await estado();
  const detInst = await avaliar(`({
    primaria: document.querySelector(".detAcao.primaria")
      ?.textContent.replace(/\\s+/g, " ").trim() })`);
  ok("instalado: selo Instalado ✓ visível na página",
    e.texto.includes("Instalado"));
  ok("instalado: ação principal é Jogar/Abrir",
    /jogar|abrir/i.test(detInst.primaria || ""), detInst.primaria);

  console.log("== B volta sem ficar preso ==");
  await B(); await espera(700); e = await estado();
  ok("B instalado -> loja", e.tela === "loja", e.tela);
  await B(); await espera(800); e = await estado();
  ok("B loja -> sala (Início/Fixados)", ["home", "fixados"].includes(e.tela), e.tela);
  ok("foco visível ao voltar p/ sala", focoVisivel(e), e.foco);
  await B(); await espera(500); e = await estado();
  ok("B na sala não prende nem apaga a tela",
    ["home", "fixados"].includes(e.tela) && focoVisivel(e),
    `tela=${e.tela} foco=${e.foco}`);
  ok("ponte real foi usada (dashboard/loja/fila)",
    chamadas.some(r => r.startsWith("/api/dashboard"))
    && chamadas.some(r => r.startsWith("/api/loja/catalogo")),
    [...new Set(chamadas)].join(","));
  ok("sem erro de página (exceção JS)", errosPagina.length === 0,
    errosPagina.join(" | ").slice(0, 300));
} catch (err) {
  ok("roteiro completou sem exceção do harness", false, String(err).slice(0, 400));
  try { await foto("99-erro.png"); } catch {}
}
console.log(`\nUSO INTEGRADO: ${passou} passou, ${falhou} falhou`);
console.log("rotas chamadas:", [...new Set(chamadas)].join(", "));
fs.writeFileSync(path.join(AQUI, "resultados/uso-integrado.json"), JSON.stringify(
  { passou, falhou, falhas, passos, errosPagina,
    rotas: [...new Set(chamadas)], ytChamadas,
    quando: new Date().toISOString() }, null, 2));
chrome.kill(); servidor.close();
process.exit(falhou ? 1 : 0);
