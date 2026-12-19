#!/usr/bin/env node
// Smoke do app INTEGRADO no Electron de verdade (headless/Xvfb):
// main + preload + protocolo stark-novo:// + adaptador + YouTube diag.
// Uso: ELECTRON=/caminho/electron node testes-uso/smoke-electron.mjs
// (sem ELECTRON, tenta ../node_modules/.bin/electron e o PATH).
// Dados em HOME temporário — nada toca o PC do João nem o 1.42.7.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..");
const PREVIA = path.join(RAIZ, "previa");
fs.mkdirSync(PREVIA, { recursive: true });
const electron = process.env.ELECTRON
  || [path.join(RAIZ, "node_modules/.bin/electron"),
      "/tmp/stark-electron/node_modules/.bin/electron", "electron"]
     .find(p => p === "electron" || fs.existsSync(p));
let passou = 0, falhou = 0;
const ok = (nome, cond, detalhe = "") => {
  if (cond) { passou++; console.log("  ok   " + nome); }
  else { falhou++; console.log("  FALHA " + nome + (detalhe ? " — " + detalhe : "")); }
};
const home = fs.mkdtempSync(path.join(os.tmpdir(), "fase1-electron-home-"));
const porta = 19333;
const proc = spawn("xvfb-run", ["-a", electron, "--no-sandbox",
  `--remote-debugging-port=${porta}`, RAIZ], {
  env: { ...process.env, HOME: home, STARK_NOVO_TELA_CHEIA: "0" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
proc.stdout.on("data", d => log += d);
proc.stderr.on("data", d => log += d);
const espera = ms => new Promise(r => setTimeout(r, ms));
try {
  let alvo = null;
  for (let i = 0; i < 120 && !alvo; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
      alvo = lista.find(a => a.type === "page" && a.webSocketDebuggerUrl);
    } catch {}
    if (!alvo) await espera(250);
  }
  ok("Electron abriu a janela do app integrado", !!alvo, log.slice(-400));
  if (!alvo) throw new Error("sem alvo CDP");
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let seq = 0; const pend = new Map(); const erros = [];
  ws.addEventListener("message", ev => { const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown")
      erros.push(m.params.exceptionDetails?.exception?.description || "?"); });
  const cdp = (method, params = {}) => new Promise(res => {
    const id = ++seq; pend.set(id, res);
    ws.send(JSON.stringify({ id, method, params })); });
  const avaliar = async expr => {
    const r = await cdp("Runtime.evaluate",
      { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails)
      throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result?.result?.value; };
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride",
    { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await espera(4000);
  const url = await avaliar("location.href");
  ok("carregou o renderer integrado (não o placeholder)",
    /renderer[\\/]index\.html/.test(url), url);
  const ponte = await avaliar(`({
    api: typeof window.starkNovo?.api,
    urlRecurso: window.starkNovo?.urlRecurso?.("/api/imagem?path=x"),
    eventos: window.starkNovo?.capacidades?.eventos })`);
  ok("ponte window.starkNovo.api + urlRecurso + capacidades",
    ponte.api === "function"
    && ponte.urlRecurso === "stark-novo://recurso/api/imagem?path=x"
    && ponte.eventos === false, JSON.stringify(ponte));
  const status = await avaliar(`window.starkNovo.api("/api/status")`);
  ok("IPC real: /api/status responde", status.ok === true
    && status.versao === "0.1.0-fase1", JSON.stringify(status));
  const dash = await avaliar(`window.starkNovo.api("/api/dashboard")
    .then(d => ({ ok: d.ok, youtube: (d.apps_biblioteca||[])
      .some(a => a.app === "youtube"), versao: d.versao }))`);
  ok("IPC real: dashboard com YouTube nos apps do sistema",
    dash.ok === true && dash.youtube === true, JSON.stringify(dash));
  const diag = await avaliar(`window.starkNovo.api("/api/youtube-diag")`);
  ok("IPC real: youtube-diag honesto (fechado, não aplicado)",
    diag.ok === true && diag.estado === "fechado" && diag.aplicado === false,
    JSON.stringify(diag).slice(0, 200));
  const recurso = await avaliar(`(async () => {
    const logo = ${JSON.stringify(path.join(RAIZ, "renderer/logo-oficial-transparente.png"))};
    const r1 = await fetch(window.starkNovo.urlRecurso(
      "/api/imagem?path=" + encodeURIComponent(logo)));
    const r2 = await fetch(window.starkNovo.urlRecurso(
      "/api/imagem?path=" + encodeURIComponent("/etc/passwd")));
    const r3 = await fetch(window.starkNovo.urlRecurso("/api/ao-vivo.png?v=1"));
    return { logo: r1.status, logoTipo: r1.headers.get("content-type"),
      passwd: r2.status, aoVivo: r3.status };
  })()`);
  ok("protocolo real: logo permitida 200, /etc/passwd 404, ao-vivo 404 honesto",
    recurso.logo === 200 && /image\/png/.test(recurso.logoTipo || "")
    && recurso.passwd === 404 && recurso.aoVivo === 404,
    JSON.stringify(recurso));
  const tela = await avaliar(`({
    abas: [...document.querySelectorAll("#nav [data-aba]")].map(x => x.textContent),
    sala: !!document.getElementById("sala") })`);
  ok("home renderizada no Electron (sala com 4 abas)",
    tela.abas.join("|") === "Fixados|Início|Biblioteca|Downloads",
    JSON.stringify(tela));
  const foto = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(PREVIA, "08-electron-home.png"),
    Buffer.from(foto.result.data, "base64"));
  console.log("  foto previa/08-electron-home.png");
  ok("sem exceção JS na página", erros.length === 0, erros.join(" | ").slice(0, 200));
  ws.close();
} catch (e) {
  ok("smoke completou", false, String(e).slice(0, 300) + " log: " + log.slice(-300));
} finally {
  proc.kill("SIGTERM");
  await espera(800);
  try { proc.kill("SIGKILL"); } catch {}
}
console.log(`\nSMOKE ELECTRON: ${passou} passou, ${falhou} falhou`);
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
fs.writeFileSync(path.join(AQUI, "resultados/smoke-electron.json"),
  JSON.stringify({ passou, falhou, quando: new Date().toISOString() }, null, 2));
process.exit(falhou ? 1 : 0);
