#!/usr/bin/env node
// Uso headless da Guide (Fase 2, mão-guide): renderer real +
// adaptador real sobre fixtures declaradas, só cruzinha/A/B/LB/RB e
// botão do meio simulados (Gamepad API). 1920x1080.
// NÃO é o PC do João. Fotos em ../../previa/ (fase2/previa/).
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..");
const PREVIA = process.env.PREVIA || path.join(RAIZ, "..", "previa");
fs.mkdirSync(PREVIA, { recursive: true });
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
const { Adaptador } = require("../src/adapter.js");
const { criarHandlerRecursos } = require("../src/recursos.js");

// ---------- fixtures declaradas ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guide-uso-"));
const steam = path.join(tmp, "Steam");
fs.mkdirSync(path.join(steam, "steamapps", "common", "Rocket League"), { recursive: true });
fs.writeFileSync(path.join(steam, "steamapps", "appmanifest_252950.acf"),
  `"AppState"\n{\n\t"appid"\t\t"252950"\n\t"name"\t\t"Rocket League"\n\t"StateFlags"\t\t"4"\n\t"installdir"\t\t"rocketleague"\n}\n`);
const dados = path.join(tmp, "dados");
fs.mkdirSync(dados, { recursive: true });
fs.writeFileSync(path.join(dados, "downloads.json"), JSON.stringify([
  { id: "steam:252950", fonte: "steam", app_id: "252950", nome: "Rocket League",
    capa: "", estado: "baixando", percento: 42, bytes_baixados: 420000000,
    bytes_total: 1000000000, velocidade_bps: 5242880, etapa: "baixando" },
]));
const arte = nome => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a3ff2"/><stop offset="1" stop-color="#12041c"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/><text x="40" y="400" font-size="42" font-weight="700" fill="#fff" font-family="sans-serif">${nome}</text></svg>`);
// Ajudante falso declarado (volume/mic/bateria/fechar): no PC é o
// ajudante nativo; aqui prova o contrato da Guide com ele.
const ajudanteEstado = { volume: 40, mudo: false, micVolume: 70, micMudo: false };
const adaptador = new Adaptador({
  pastaDados: dados, plataforma: "win32",
  scanOpcoes: { raizSteam: steam, dirManifestsEpic: path.join(tmp, "sem-epic"),
    dirsAtalhos: [], startAppsJson: "[]", pastaJogosStark: path.join(tmp, "sem") },
  abrirExterno: async () => {},
  abrirItem: async () => ({ ok: true }),
  executar: async cmd => ({ ok: true, stdout: cmd === "netsh"
    ? "    State : connected\r\n    SSID : CasaDoJoao\r\n    Signal : 82%\r\n" : "" }),
  ajudante: {
    volumeGeral: async () => ({ ok: true, volume: ajudanteEstado.volume, mudo: ajudanteEstado.mudo }),
    definirVolume: async c => {
      if (c.volume != null) ajudanteEstado.volume = c.volume;
      if (c.mudo != null) ajudanteEstado.mudo = !!c.mudo;
      return { ok: true, volume: ajudanteEstado.volume, mudo: ajudanteEstado.mudo };
    },
    volumeApps: async () => ({ ok: true, apps: [{ app: "rocketleague", nome: "Rocket League", volume: 80 }] }),
    microfone: async c => {
      if (c && c.mudo != null) ajudanteEstado.micMudo = !!c.mudo;
      if (c && c.volume != null) ajudanteEstado.micVolume = c.volume;
      return { ok: true, disponivel: true, volume: ajudanteEstado.micVolume, mudo: ajudanteEstado.micMudo };
    },
    bateriaControle: async () => ({ ok: true, percentual: 76, carregando: false }),
    fecharAberto: async () => ({ ok: true, fechou: true }),
  },
  youtube: {
    abrir: () => {}, fechar: () => {},
    definirTema: async () => ({ aplicado: false, estado: "fechado" }),
    diagnostico: async () => ({ aplicado: false, estado: "fechado", contagens: null }),
  },
  reiniciarInterface: async () => {},
  fetchJsonClima: async () => ({ current: { temperature_2m: 24,
    apparent_temperature: 25, is_day: 1, weather_code: 3 } }),
  fetchJsonLoja: async url => {
    if (url.includes("featuredcategories")) return {
      top_sellers: { items: [{ id: 252950, name: "Rocket League",
        final_price: 0, header_image: arte("Rocket League"), discount_percent: 0 }] },
      specials: { items: [] }, new_releases: { items: [] }, coming_soon: { items: [] } };
    return null;
  },
  fetchJsonNoticias: async () => ({ appnews: { newsitems: [
    { title: "Nova temporada chegou ao Rocket League",
      contents: "Evento novo disponível para você com recompensas, melhorias e modos de jogo por tempo limitado.",
      date: Math.floor(Date.now() / 1000) - 3600, url: "" },
    { title: "Patch notes: fixes and improvements",
      contents: "This update has new event rewards for players and fixes.",
      date: Math.floor(Date.now() / 1000) - 1800, url: "" },
  ] } }),
});
await adaptador.api("/api/conta", { acao: "criar", gamertag: "injohnmusx",
  nome_exibicao: "João", nome_pessoal: "João" });
await adaptador.api("/api/notificacoes", { acao: "adicionar",
  titulo: "Download pronto", texto: "Rocket League já pode jogar." });
// Aberto declarado (como se ele tivesse aberto pelo launcher).
adaptador.abertos = [{ id: "steam:252950", nome: "Rocket League", tipo: "jogo", app: "steam:252950" }];

// ---------- servidor ----------
const handlerRecursos = criarHandlerRecursos({
  raizes: [path.join(RAIZ, "renderer"), tmp],
  buscar: async () => new Response(
    Buffer.from(decodeURIComponent(arte("STARK STORE").split(",")[1])),
    { headers: { "Content-Type": "image/svg+xml" } }),
});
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
        const out = await adaptador.api(r, d ?? null);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(out));
      }
      if (rota === "/__recurso") {
        const alvo = new URLSearchParams(qs || "").get("rota") || "";
        const resp = await handlerRecursos(new Request("stark-novo://recurso" + alvo));
        res.writeHead(resp.status, { "Content-Type": resp.headers.get("content-type") || "text/plain" });
        return res.end(Buffer.from(await resp.arrayBuffer()));
      }
      const arquivo = path.join(RAIZ, "renderer", path.basename(rota));
      if (fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
        const tipos = { ".png": "image/png", ".jpg": "image/jpeg", ".mp4": "video/mp4" };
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
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "guide-chrome-"));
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
 window.starkNovo = { capacidades: { eventos: false, guide: true },
   urlRecurso: r => "/__recurso?rota=" + encodeURIComponent(r),
   onEvento: () => () => {},
   api: async (rota, dados) => {
     const r = await fetch("/__api", { method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ rota, dados: dados ?? null }) });
     return r.json(); } };` });
async function apertar(botao, ms = 90, depois = 340) {
  await avaliar(`__pad.buttons[${botao}].pressed = true`);
  await espera(ms);
  await avaliar(`__pad.buttons[${botao}].pressed = false`);
  await espera(depois); }
const A = () => apertar(0), B = () => apertar(1),
      LB = () => apertar(4), RB = () => apertar(5),
      MEIO = () => apertar(16, 120, 900); // curto + debounce 800ms
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70, 260);
const estado = () => avaliar(`(() => {
  const dock = [...document.querySelectorAll(".guideDockItem")];
  const selDock = document.querySelector(".guideDockItem.sel");
  const pop = document.querySelector(".guidePopover");
  const selPop = document.querySelector(".guidePopover .opcao.sel");
  const noticias = document.querySelector(".guideNoticias");
  const r = selDock?.getBoundingClientRect();
  const nome = selDock?.querySelector("small");
  return { tela, overlay: overlay || null, menuTipo,
    guideAberta: document.querySelector("#menuMeio")?.classList.contains("aberto"),
    zona: typeof guideZona !== "undefined" ? guideZona : null,
    dock: dock.map(x => x.getAttribute("aria-label")),
    dockSel: selDock?.getAttribute("aria-label") || null,
    dockSelRect: r ? { l: Math.round(r.left), t: Math.round(r.top),
      r: Math.round(r.right), b: Math.round(r.bottom) } : null,
    nomeAcima: nome ? getComputedStyle(nome).opacity : null,
    iconesSvg: document.querySelectorAll(".guideDockItem .gdIco svg").length,
    popTitulo: pop?.querySelector("h3")?.textContent || null,
    popSel: selPop?.textContent.replace(/\\s+/g, " ").trim().slice(0, 70) || null,
    noticiasTitulo: noticias?.querySelector("h3")?.textContent || null,
    noticiasSel: !!noticias?.classList.contains("sel"),
    editando: typeof guideEditando !== "undefined" ? guideEditando : null,
    texto: document.body.innerText.replace(/\\s+/g, " ").slice(0, 5000),
    scrollW: document.documentElement.scrollWidth };
})()`);
async function foto(nome) { await espera(650);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }
async function irDock(rotulo) {
  for (let i = 0; i < 20; i++) {
    const e = await estado();
    if (e.dockSel === rotulo) return true;
    await cruzinha("direita");
  }
  return (await estado()).dockSel === rotulo;
}

try {
  console.log("== Boot -> botão do meio curto abre a Guide na home ==");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${porta}/#semabertura` });
  await espera(3500);
  let e = await estado();
  ok("abre no Início", e.tela === "home", e.tela);
  await MEIO(); e = await estado();
  ok("meio curto abre a Guide", e.guideAberta && e.menuTipo === "guide",
    JSON.stringify({ overlay: e.overlay, menuTipo: e.menuTipo }));
  ok("foco começa no dock", e.zona === "dock" && !!e.dockSel, e.zona + "/" + e.dockSel);
  ok("dock com as 14 áreas pedidas", e.dock.join("|") ===
    "Início|Alternador|Notificações|Downloads|Música|Som|Microfone|Acessórios|Perfil|Rede|Transmissão|Acessibilidade|Energia|Cursor",
    e.dock.join("|"));
  ok("ícones desenhados próprios (14 SVG, sem emoji na dock)",
    e.iconesSvg === 14, "svg=" + e.iconesSvg);
  ok("nome do foco visível acima do ícone", e.nomeAcima === "1", e.nomeAcima);
  ok("dock dentro de 1920x1080, nada cortado",
    e.dockSelRect && e.dockSelRect.b <= 1080 && e.scrollW <= 1920,
    JSON.stringify(e.dockSelRect) + " scrollW=" + e.scrollW);
  ok("bloco grande de notícias em pt-BR",
    (e.noticiasTitulo || "").includes("Nova temporada"), e.noticiasTitulo);
  ok("notícia em inglês fora da tela", !e.texto.includes("Patch notes"));
  await foto("mao-guide-01-guide-dock-noticias.png");

  console.log("== Cruzinha anda pela dock inteira ==");
  const visitados = [e.dockSel];
  for (let i = 0; i < 14; i++) {
    await cruzinha("direita"); e = await estado();
    visitados.push(e.dockSel || "Personalizar");
  }
  ok("cruzinha visita 14 áreas + Personalizar",
    new Set(visitados).size === 15, visitados.join(" -> "));
  await foto("mao-guide-02-personalizar-foco.png");

  console.log("== Cima = notícias, A abre, B volta pro dock ==");
  await cruzinha("direita"); // volta pro Início (wrap)
  await cruzinha("cima"); e = await estado();
  ok("cima foca o bloco de notícias", e.zona === "noticias" && e.noticiasSel, e.zona);
  await A(); e = await estado();
  ok("A abre notícias recentes", (e.popTitulo || "").includes("Notícias"), e.popTitulo);
  await foto("mao-guide-03-noticias.png");
  await B(); e = await estado();
  ok("B fecha o menu e volta pro dock (Guide continua)",
    e.guideAberta && e.zona === "dock", e.zona);

  console.log("== Áreas: Alternador/Downloads/Som/Microfone ==");
  ok("chega no Alternador", await irDock("Alternador"));
  await A(); e = await estado();
  ok("Alternador mostra Continuar/Fechar do jogo aberto",
    e.texto.includes("Continuar — Rocket League")
    && e.texto.includes("Fechar jogo — Rocket League"), e.popSel);
  await foto("mao-guide-04-alternador.png");
  await B();
  ok("chega em Downloads", await irDock("Downloads"));
  await A(); e = await estado();
  ok("Downloads mostra fila 42%", e.texto.includes("Rocket League")
    && e.texto.includes("42%"), e.popSel);
  await B();
  ok("chega em Som", await irDock("Som"));
  await A(); e = await estado();
  ok("Som mostra volume geral 40% (ajudante)", e.texto.includes("40%"), e.popSel);
  await cruzinha("direita"); await espera(400); e = await estado();
  ok("direita sobe o volume p/ 45% na hora",
    ajudanteEstado.volume === 45 && e.texto.includes("45%"),
    "volume=" + ajudanteEstado.volume);
  await foto("mao-guide-05-som.png");
  await B();
  ok("chega em Microfone", await irDock("Microfone"));
  await A(); await espera(500); e = await estado();
  ok("Microfone real 70%", e.texto.includes("70%"), e.popSel);
  await B();

  console.log("== Áreas: Acessórios/Perfil/Rede/Transmissão ==");
  ok("chega em Acessórios", await irDock("Acessórios"));
  await A(); e = await estado();
  ok("Acessórios mostra bateria 76%", e.texto.includes("Bateria 76%"), e.popSel);
  await B();
  ok("chega em Perfil", await irDock("Perfil"));
  await A(); e = await estado();
  ok("Perfil mostra João", e.texto.includes("João"), e.popSel);
  await B();
  ok("chega em Rede", await irDock("Rede"));
  await A(); e = await estado();
  ok("Rede mostra o Wi-Fi conectado", e.texto.includes("CasaDoJoao"), e.popSel);
  await B();
  ok("chega em Transmissão", await irDock("Transmissão"));
  await A(); e = await estado();
  ok("Transmissão honesta (nuvem) + captura real",
    e.texto.includes("nuvem") && e.texto.includes("Galeria"), e.popSel);
  await foto("mao-guide-06-transmissao.png");
  await B();

  console.log("== Áreas: Acessibilidade/Energia/Cursor/Música/Notificações ==");
  ok("chega em Acessibilidade", await irDock("Acessibilidade"));
  await A(); e = await estado();
  ok("Acessibilidade tem texto grande/movimento",
    e.texto.includes("Texto grande") && e.texto.includes("Reduzir movimento"), e.popSel);
  await A(); e = await estado(); // liga texto grande
  ok("texto grande liga na hora",
    await avaliar(`document.body.classList.contains("guideTextoGrande")`));
  await A(); // desliga de volta
  await B();
  ok("chega em Energia", await irDock("Energia"));
  await A(); e = await estado();
  ok("Energia: descansar/reiniciar/desligar (sem confirmar nada)",
    e.texto.includes("Descansar") && e.texto.includes("Desligar"), e.popSel);
  await foto("mao-guide-07-energia.png");
  await B();
  ok("chega em Cursor", await irDock("Cursor"));
  await A(); e = await estado();
  ok("Cursor desligado honesto (mão do Cursor)",
    e.texto.includes("Desligado") || e.texto.includes("Ligar Cursor"), e.popSel);
  await B();
  // volta pelo wrap até Música/Notificações
  ok("chega em Notificações (wrap)", await irDock("Notificações"));
  await A(); e = await estado();
  ok("Notificações mostra aviso real", e.texto.includes("Download pronto"), e.popSel);
  await B();
  ok("chega em Música", await irDock("Música"));
  await A(); e = await estado();
  ok("Música oferece Fixar Lateral/YouTube",
    e.texto.includes("Fixar Lateral") && e.texto.includes("YouTube"), e.popSel);
  await B(); e = await estado();
  ok("B no dock mantém Guide aberta (fecha só no próximo B)",
    e.guideAberta && e.zona === "dock", e.zona);
  await B(); await espera(500); e = await estado();
  ok("B fecha a Guide e volta pra home", !e.guideAberta && e.tela === "home",
    JSON.stringify({ guide: e.guideAberta, tela: e.tela }));

  console.log("== Personalizar blocos salva e reflete ==");
  await MEIO(); e = await estado();
  ok("Guide reabre no ícone lembrado (Música)", e.guideAberta && e.dockSel === "Música", e.dockSel);
  for (let i = 0; i < 16 && (await estado()).dockSel; i++) await cruzinha("direita");
  e = await estado();
  ok("foco chega no Personalizar", !e.dockSel, String(e.dockSel));
  await A(); e = await estado();
  ok("Personalizar abre a edição", e.editando === true, String(e.editando));
  await foto("mao-guide-08-personalizar.png");
  await cruzinha("baixo"); // Alternador
  await cruzinha("direita"); await espera(400); // move p/ direita
  const prefs = await adaptador.api("/api/home-config");
  ok("ordem salva no backend na hora",
    prefs.config.guide.ordem[1] === "notificacoes"
    && prefs.config.guide.ordem[2] === "alternador",
    JSON.stringify(prefs.config.guide.ordem.slice(0, 4)));
  await cruzinha("esquerda"); await espera(400); // desfaz
  await B(); e = await estado();
  ok("B termina a edição e volta pro dock", e.editando === false && e.guideAberta);
  await B(); await espera(500);

  console.log("== Segurar o meio ~1s vai pra home ==");
  await RB(); e = await estado(); // sai do Início p/ provar a volta
  await MEIO(); e = await estado();
  ok("Guide aberta antes de segurar", e.guideAberta);
  await avaliar(`__pad.buttons[16].pressed = true`);
  await espera(1250);
  await avaliar(`__pad.buttons[16].pressed = false`);
  await espera(900); e = await estado();
  ok("segurar ~1s fecha a Guide e vai pra home",
    !e.guideAberta && e.tela === "home",
    JSON.stringify({ guide: e.guideAberta, tela: e.tela }));
  await foto("mao-guide-09-home-depois-segurar.png");

  ok("sem erro de página", errosPagina.length === 0, errosPagina.join(" | "));
} catch (err) {
  falhou++; falhas.push("exceção: " + (err && err.message));
  console.log("  EXCEÇÃO " + (err && err.stack || err));
} finally {
  fs.writeFileSync(path.join(AQUI, "resultados", "uso-guide.json"),
    JSON.stringify({ passou, falhou, falhas, passos }, null, 1));
  console.log(`\n== uso-guide: ${passou} passou, ${falhou} falhou ==`);
  try { ws.close(); } catch {}
  chrome.kill(); servidor.close();
  process.exit(falhou ? 1 : 0);
}
