#!/usr/bin/env node
// Uso headless Fase 3 (mão perfil/ajustes): renderer real + adaptador
// real + fixtures declaradas (conta João/@injohnmusx, galeria com
// fotos/vídeo copiados dos assets, saves de exemplo). Navega como o
// João: cruzinha/A/B/Start/R3 (Gamepad simulado), 1920x1080.
// NÃO é o PC dele. Prévias em ../previa/, números em resultados/.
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fase3-perfil-"));
const dados = path.join(tmp, "dados");
const galeria = path.join(dados, "galeria");
fs.mkdirSync(galeria, { recursive: true });
const asset = n => path.join(RAIZ, "renderer", n);
fs.copyFileSync(asset("abertura-oficial.png"), path.join(galeria, "captura-jogo.png"));
fs.copyFileSync(asset("stark-store.jpg"), path.join(galeria, "foto-loja.jpg"));
fs.copyFileSync(asset("logo-oficial-transparente.png"), path.join(galeria, "logo.png"));
fs.copyFileSync(asset("abertura-oficial.mp4"), path.join(galeria, "replay.mp4"));
const saves = path.join(tmp, "My Games");
fs.mkdirSync(path.join(saves, "JogoExemplo"), { recursive: true });
fs.writeFileSync(path.join(saves, "JogoExemplo", "save.dat"), "save-exemplo");
const arte = nome => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a3ff2"/><stop offset="1" stop-color="#12041c"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/><text x="40" y="400" font-size="42" font-weight="700" fill="#fff" font-family="sans-serif">${nome}</text></svg>`);
const adaptador = new Adaptador({
  pastaDados: dados, pastasGaleria: [galeria], pastasSaves: [saves],
  scanOpcoes: { dirsAtalhos: [], startAppsJson: "[]",
    pastaJogosStark: path.join(tmp, "sem") },
  abrirExterno: async () => {}, abrirItem: async () => ({ ok: true }),
  youtube: { abrir: () => {},
    definirTema: async () => ({ aplicado: false, estado: "fechado" }),
    diagnostico: async () => ({ aplicado: false, estado: "fechado",
      motivo: "fechado", contagens: null }) },
  reiniciarInterface: async () => {},
  fetchJsonClima: async () => ({ current: { temperature_2m: 24,
    apparent_temperature: 25, is_day: 1, weather_code: 3 } }),
  fetchJsonLoja: async () => null,
});
await adaptador.api("/api/conta", { acao: "criar", gamertag: "injohnmusx",
  nome_exibicao: "João", nome_pessoal: "João",
  foto: asset("abertura-oficial.png") });
await adaptador.api("/api/conta", { acao: "criar", gamertag: "convidado2",
  nome_exibicao: "Outra Pessoa" });
const contas = await adaptador.api("/api/conta");
const joao = contas.contas.find(c => c.gamertag === "injohnmusx");
await adaptador.api("/api/conta", { acao: "entrar", id: joao.id });
await adaptador.api("/api/recente", { nome: "Stumble Guys",
  capa: arte("Stumble Guys"), steam_id: "1677740",
  chave: "steam:1677740", plataforma: "Steam" });
await adaptador.api("/api/recente", { nome: "Fortnite",
  capa: arte("Fortnite"), plataforma: "Epic Games" });

// ---------- servidor: renderer + ponte real + recursos reais ----------
const handlerRecursos = criarHandlerRecursos({
  raizes: [path.join(RAIZ, "renderer"), tmp],
  buscar: async () => new Response("x", { status: 404 }),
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
        const resp = await handlerRecursos(
          new Request("stark-novo://recurso" + alvo,
            { headers: req.headers.range ? { range: req.headers.range } : {} }));
        res.writeHead(resp.status, {
          "Content-Type": resp.headers.get("content-type") || "text/plain",
          ...(resp.headers.get("content-range")
            ? { "Content-Range": resp.headers.get("content-range") } : {}),
        });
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
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "fase3-chrome-"));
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
  await espera(340); }
const A = () => apertar(0), B = () => apertar(1),
      START = () => apertar(9), R3 = () => apertar(11);
const DIR = { cima: 12, baixo: 13, esquerda: 14, direita: 15 };
const cruzinha = d => apertar(DIR[d], 70);
const estado = () => avaliar(`(() => {
  const sel = document.querySelector(".opcao.sel, .thumb.sel, .foc.sel, .sel");
  const r = sel?.getBoundingClientRect();
  return { tela, aba, overlay: overlay || null,
    foco: sel ? sel.textContent.replace(/\\s+/g, " ").trim().slice(0, 70) : null,
    focoRect: r ? { l: Math.round(r.left), t: Math.round(r.top),
      r: Math.round(r.right), b: Math.round(r.bottom) } : null,
    scrollW: document.documentElement.scrollWidth,
    texto: document.body.innerText.replace(/\\s+/g, " ").slice(0, 8000) };
})()`);
function focoVisivel(e) { const r = e.focoRect;
  return !!r && r.l >= -8 && r.t >= -8 && r.r <= 1928 && r.b <= 1088
    && r.r > 0 && r.b > 0 && r.l < 1920 && r.t < 1080; }
async function foto(nome) { await espera(700);
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, nome), Buffer.from(r.result.data, "base64"));
  console.log("  foto previa/" + nome); }
async function focarTexto(txt, seletor = ".foc", maxPassos = 48) {
  const visitados = new Map();
  for (let i = 0; i < maxPassos; i++) {
    const info = await avaliar(`(() => {
      const sel = document.querySelector(".opcao.sel, .thumb.sel, .foc.sel") || document.querySelector(".sel");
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
  console.log("== Boot -> Início ==");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${porta}/#semabertura` });
  await espera(3500);
  let e = await estado();
  ok("abre no Início com João", e.tela === "home" && e.texto.includes("João"),
    "tela=" + e.tela);
  ok("sem badge de acesso remoto na home",
    !e.texto.includes("Acesso remoto"));
  ok("foco visível 1920x1080 + sem corte horizontal",
    focoVisivel(e) && e.scrollW <= 1920, JSON.stringify(e.focoRect));

  console.log("== Ajustes (cruzinha até a aba de baixo) ==");
  // Entrada direta (tile Ajustes da home já provado Fase 1/2);
  // dentro de Ajustes, tudo é cruzinha/A/B.
  await avaliar(`irTela("ajustes","home")`); await espera(700);
  e = await estado();
  ok("abre Ajustes", e.tela === "ajustes", "tela=" + e.tela);
  ok("categorias: conta/Steam/Sistema/Armazenamento, sem YouTube",
    ["Minha conta StarkOS", "Conta Steam", "Sistema", "Armazenamento"]
      .every(t => e.texto.includes(t)) && !e.texto.includes("YouTube"),
    e.texto.slice(0, 300));
  ok("Minha conta sem ver perfil/trocar foto duplicado",
    !e.texto.includes("Ver perfil") && !e.texto.includes("Trocar foto"));
  await foto("08-ajustes.png");
  ok("cruzinha desce até Armazenamento (aba de baixo)",
    await focarTexto("Armazenamento", ".ajustesCats .foc"));
  e = await estado();
  ok("foco na aba de baixo visível na tela", focoVisivel(e),
    JSON.stringify(e.focoRect) + " " + e.foco);
  ok("painel Armazenamento com Backup de saves",
    e.texto.includes("Backup de saves"));
  ok("volta p/ Sistema", await focarTexto("Sistema", ".ajustesCats .foc"));
  e = await estado();
  const itensSistema = ["Atualização", "Cor do sistema", "Plano de fundo",
    "Internet", "Bluetooth", "Volume por app", "Clima", "Acesso remoto",
    "Descanso automático", "Tela de descanso", "Descanso / Desligar"];
  ok("Sistema tem todos os itens úteis (11)",
    itensSistema.every(t => e.texto.includes(t)),
    itensSistema.filter(t => !e.texto.includes(t)).join(","));
  ok("Atualização é o 1º item do painel",
    await avaliar(`document.querySelector(".ajustesPainel .tileEscuro")?.textContent.includes("Atualização")`));
  ok("desce no painel até Descanso / Desligar (rolável)",
    await focarTexto("Descanso / Desligar", ".ajustesPainel .foc"));
  e = await estado();
  ok("item de baixo do painel visível (rolou)", focoVisivel(e),
    JSON.stringify(e.focoRect) + " " + e.foco);

  console.log("== Atualização / Acesso remoto ==");
  ok("foca Atualização", await focarTexto("Atualização", ".ajustesPainel .foc"));
  await A(); e = await estado();
  ok("Atualização abre com ação no topo (Verificar agora)",
    e.overlay === "lista" && e.texto.includes("Verificar agora")
    && e.texto.includes("Nenhuma atualização publicada"),
    e.texto.slice(0, 250));
  await B();
  ok("foca Acesso remoto", await focarTexto("Acesso remoto", ".ajustesPainel .foc"));
  await A(); await espera(600); e = await estado();
  ok("Acesso remoto mostra estado Desligado só aqui",
    e.texto.includes("Desligado") && e.texto.includes("sem aviso na tela inicial"),
    e.texto.slice(0, 300));
  await B();

  console.log("== Plano de fundo pela Galeria ==");
  ok("foca Plano de fundo", await focarTexto("Plano de fundo", ".ajustesPainel .foc"));
  await A(); await espera(600); e = await estado();
  ok("lista fotos/vídeo da Galeria",
    e.texto.includes("captura-jogo.png") && e.texto.includes("replay.mp4"),
    e.texto.slice(0, 250));
  const idxFoto = await avaliar(
    `listaItens.findIndex(m => m.rotulo.includes("captura-jogo.png"))`);
  for (let i = 0; i < idxFoto; i++) await cruzinha("direita");
  const rotuloLista = await avaliar(`listaItens[listaSel]?.rotulo || ""`);
  ok("escolhe captura-jogo.png", rotuloLista.includes("captura-jogo.png"),
    "idx=" + idxFoto + " rotulo=" + rotuloLista);
  await A(); await espera(900);
  await avaliar(`irAba(1)`); await espera(900); // papel só mostra na sala
  const papel = await avaliar(`(() => { const p = document.getElementById("papelParede");
    const img = p?.querySelector("img");
    return { hidden: p?.hidden, imgOk: !!img && img.complete && img.naturalWidth > 0,
      objectFit: img ? getComputedStyle(img).objectFit : "" }; })()`);
  ok("plano de fundo aplicado (img carregada, cover nítido)",
    papel.imgOk && papel.objectFit === "cover", JSON.stringify(papel));

  console.log("== Perfil João/@injohnmusx ==");
  e = await estado();
  ok("papel de fundo visível na home", e.tela === "home"
    && await avaliar(`!document.getElementById("papelParede").hidden`));
  await avaliar(`irTela("perfil","ajustes")`); await espera(800);
  e = await estado();
  ok("perfil mostra João e @injohnmusx",
    e.tela === "perfil" && e.texto.includes("João")
    && e.texto.includes("@injohnmusx"), e.texto.slice(0, 250));
  ok("sem conquistas/Estrelas no perfil",
    !/conquista|estrela/i.test(e.texto));
  ok("recentes COM capa (foto do jogo)",
    e.texto.includes("Stumble Guys") && e.texto.includes("Fortnite")
    && await avaliar(`[...document.querySelectorAll(".recenteCol img")].some(i => i.complete && i.naturalWidth > 0)`));
  const fotoPerfil = await avaliar(`(() => {
    const img = document.querySelector(".gamerpicGigante img.foto");
    return { existe: !!img, carregou: !!img && img.complete && img.naturalWidth > 0,
      objectFit: img ? getComputedStyle(img).objectFit : "" }; })()`);
  ok("foto do perfil inteira (contain, sem corte estranho)",
    fotoPerfil.carregou && fotoPerfil.objectFit === "contain",
    JSON.stringify(fotoPerfil));
  ok("trocar conta/sair no perfil",
    e.texto.includes("Trocar de conta") && e.texto.includes("Sair da conta"));
  await foto("09-perfil.png");
  await B(); e = await estado();
  ok("B do perfil volta p/ Ajustes (não home)", e.tela === "ajustes",
    "tela=" + e.tela);

  console.log("== Galeria: Start menu + remover ==");
  await avaliar(`abrirGaleria()`); await espera(900); e = await estado();
  ok("galeria abre com 4 itens (fotos+vídeo)",
    e.tela === "galeria" && e.texto.includes("4 item(ns)"),
    e.texto.slice(0, 200));
  ok("miniaturas carregam", await avaliar(
    `[...document.querySelectorAll(".galeriaItem img")].filter(i => i.complete && i.naturalWidth > 0).length >= 3`));
  await foto("10-galeria.png");
  await START(); e = await estado();
  ok("Start abre opções (plano de fundo/remover)",
    e.overlay === "menu" && e.texto.includes("Colocar como plano de fundo")
    && e.texto.includes("Remover da Galeria"), e.texto.slice(0, 250));
  await B(); e = await estado();
  ok("B fecha o menu e fica na Galeria",
    e.tela === "galeria" && !e.overlay, "tela=" + e.tela);
  await START(); await espera(400);
  await cruzinha("baixo"); await cruzinha("baixo");
  const rotuloMenu = await avaliar(`menuItens[menuSel]?.rotulo || ""`);
  ok("desce até Remover da Galeria", rotuloMenu.includes("Remover da Galeria"),
    "rotulo=" + rotuloMenu);
  await A(); e = await estado();
  ok("confirmação nasce em Não, manter",
    e.texto.includes("Não, manter na Galeria"));
  await cruzinha("baixo"); await A(); await espera(900); e = await estado();
  ok("removeu de verdade (3 itens)", e.texto.includes("3 item(ns)"),
    e.texto.slice(0, 200));
  await B(); e = await estado();
  ok("B da Galeria volta", e.tela !== "galeria", "tela=" + e.tela);

  console.log("== Busca universal + descanso (se couber) ==");
  await avaliar(`executarBuscaUniversal("stumble")`); await espera(1200);
  e = await estado();
  ok("busca universal abre e acha nos seus jogos/apps ou loja",
    e.tela === "buscauniversal" && /Stumble|STARK STORE/i.test(e.texto),
    "tela=" + e.tela + " " + e.texto.slice(0, 200));
  await B(); e = await estado();
  ok("B sai da busca", e.tela !== "buscauniversal", "tela=" + e.tela);
  await avaliar(`entrarDescanso()`); await espera(700);
  ok("descanso entra (relógio)", await avaliar(
    `document.getElementById("descanso").classList.contains("aberto")`));
  await A(); await espera(500);
  ok("qualquer botão acorda", await avaliar(
    `!document.getElementById("descanso").classList.contains("aberto")`));
  ok("sem erros JS na página", errosPagina.length === 0,
    errosPagina.slice(0, 3).join(" | "));
} catch (err) {
  falhou++; falhas.push("exceção: " + err.message);
  console.log("  EXCEÇÃO " + err.stack);
} finally {
  const resultado = { passou, falhou, falhas, passos,
    errosPagina, quando: new Date().toISOString() };
  fs.writeFileSync(path.join(AQUI, "resultados", "uso-perfil-ajustes.json"),
    JSON.stringify(resultado, null, 1));
  console.log(`\n== ${passou} passou, ${falhou} falhou ==`);
  chrome.kill(); servidor.close();
  process.exit(falhou ? 1 : 0);
}
