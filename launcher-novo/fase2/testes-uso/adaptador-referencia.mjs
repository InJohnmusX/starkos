// Adaptador de REFERENCIA da Fase 1 (mao C - testes).
// Contrato que as maos A/B tem que cumprir: dados reais do launcher
// Windows (scan Steam/Epic/atalhos + dl:list) -> formato que a shell
// 1.5.1 consome (/api/dashboard, /api/loja/catalogo, /api/downloads/fila,
// selos via estadoItem()). As maos A/B ainda nao entregaram nesta pasta
// irma; quando entregarem, rode a suite contra o adaptador delas:
//   ADAPTADOR=/caminho/do/adaptador.mjs node testes-adaptador.mjs
// O adaptador real tem que exportar as MESMAS funcoes abaixo.
// Nada aqui toca o PC do Joao: so le fixtures declaradas.
import fs from "node:fs"; import path from "node:path";

export const arteFake = (c1, c2, t) => "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="800" height="1000" fill="url(#g)"/><circle cx="620" cy="180" r="150" fill="rgba(255,255,255,.2)"/><polygon points="0,1000 300,520 560,1000" fill="rgba(0,0,0,.3)"/><text x="60" y="880" font-size="64" font-weight="700" fill="#fff" font-family="sans-serif">${t}</text></svg>`);
const CORES = [["#8a2b12","#2b0d05"],["#ff2e88","#5c0a33"],["#7a3ff2","#2a0a5c"],
  ["#b8860b","#2b1d05"],["#1565c0","#071c38"],["#ef6c00","#331a02"],
  ["#0ea5e9","#082f49"],["#37474f","#0d151a"],["#2e7d32","#0a2410"]];
export const capaFake = nome => { let h = 0;
  for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = CORES[h % CORES.length];
  return arteFake(a, b, String(nome).slice(0, 14).toUpperCase()); };

/* ---- Steam: libraryfolders.vdf + appmanifest_*.acf (formato real) ---- */
export function parseLibraryFolders(vdf) {
  return [...String(vdf).matchAll(/"path"\s+"([^"]+)"/g)]
    .map(m => m[1].replace(/\\\\/g, "\\"));
}
const campoAcf = (t, nome) =>
  (String(t).match(new RegExp(`"${nome}"\\s+"([^"]*)"`)) || [])[1];
export function parseAppManifest(acf) {
  const appid = campoAcf(acf, "appid"), nome = campoAcf(acf, "name");
  const flags = Number(campoAcf(acf, "StateFlags") || 4);
  if (!appid || !nome) return null;
  return { appid, nome, stateFlags: flags,
    installdir: campoAcf(acf, "installdir") || "",
    sizeOnDisk: Number(campoAcf(acf, "SizeOnDisk") || 0),
    bytesToDownload: Number(campoAcf(acf, "BytesToDownload") || 0),
    bytesDownloaded: Number(campoAcf(acf, "BytesDownloaded") || 0),
    // mesma regra do launcher (main.js steamGames): sem bit 4 = ainda
    // baixando pela 1a vez, NAO e instalado; bit 2 = update pendente
    // mas continua instalado/jogavel.
    instalado: !!(flags & 4), atualizacaoPendente: !!(flags & 2) };
}
const LIXO_STEAM = /(redistributable|steamworks|proton|steamvr|steam linux runtime|dedicated server|sdk$)/i;
export function scanSteam(manifestos /* textos .acf */) {
  const jogos = [], baixando = [];
  for (const t of manifestos) { const m = parseAppManifest(t);
    if (!m || LIXO_STEAM.test(m.nome) || m.appid === "228980") continue;
    const base = { id: "steam:" + m.appid, steam_id: m.appid, app_id: m.appid,
      nome: m.nome, fonte_id: "steam", origens: ["Steam"], tipo: "jogo",
      capa: capaFake(m.nome) };
    if (m.instalado) jogos.push({ ...base, instalado: true,
      atualizacao_pendente: m.atualizacaoPendente });
    else baixando.push({ ...base, instalado: false,
      percento: m.bytesToDownload
        ? Math.floor(100 * m.bytesDownloaded / m.bytesToDownload) : 0 }); }
  return { jogos, baixando };
}

/* ---- Epic: manifests .item (formato real do ProgramData) ---- */
export function parseEpicItem(json) {
  const j = typeof json === "string" ? JSON.parse(json) : json;
  const cats = (j.AppCategories || []).join(",");
  if (!/games/i.test(cats) || /plugins|engines/i.test(cats)) return null;
  return { id: "epic:" + j.AppName, app_id: j.AppName, nome: j.DisplayName,
    fonte_id: "epic", origens: ["Epic"], tipo: "jogo", instalado: true,
    capa: capaFake(j.DisplayName),
    installLocation: j.InstallLocation || "",
    launch: `com.epicgames.launcher://apps/${j.CatalogNamespace}%3A${j.CatalogItemId}%3A${j.AppName}?action=launch&silent=true` };
}

/* ---- Atalhos .lnk/.url ja lidos pelo scan do launcher ---- */
export function parseAtalhos(registros) {
  return (registros || []).filter(a =>
    !/(uninstall|unins|setup|desinstal)/i.test(a.name + " " + (a.target || "")))
    .map(a => ({ id: a.id, nome: a.name, tipo: "jogo", instalado: true,
      fonte_id: "local", origens: ["Local"], capa: capaFake(a.name),
      caminho: a.launch?.value || a.target || "" }));
}

/* ---- Fonte de maquina x fonte de exibicao (regressao 1.4.6) ---- */
export function normalizarFonte(bruto) {
  const s = String(bruto || "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (s.startsWith("steam")) return "steam";
  if (s.startsWith("epic")) return "epic";
  if (s.startsWith("gog")) return "gog";
  if (s.startsWith("amazon")) return "amazon";
  if (s.startsWith("flathub") || s.startsWith("apps") ||
      s.startsWith("aplicativo")) return "flathub";
  if (s.startsWith("local")) return "local";
  return "";
}
export function fonteAppDownload(v) {
  if (!v) return null; let fonte = "";
  for (const cand of [v.fonte_id, v.fonte, v.origem]) {
    fonte = normalizarFonte(cand); if (fonte) break; }
  if (!fonte && v.steam_id) fonte = "steam";
  if (!fonte) { const m = String(v.id || "")
    .match(/^(steam|epic|gog|amazon|flathub|apps|local):/i);
    if (m) fonte = normalizarFonte(m[1]); }
  let app = fonte === "steam" ? (v.steam_id || v.app_id || v.id || "")
    : (v.app_id || v.id || "");
  app = String(app).replace(/^(steam|epic|gog|amazon|flathub|apps|local):/i, "");
  return fonte && app ? { fonte, app_id: app } : null;
}

/* ---- Fila: dl:list do launcher -> /api/downloads/fila da shell ---- */
const ESTADO_DL = { "na fila": "na-fila", baixando: "baixando",
  instalando: "baixando", aguardando: "na-fila", pausado: "pausado",
  erro: "erro", concluido: "concluido", cancelado: "cancelado" };
export function traduzirDownloadLauncher(d) {
  const fonte = d.kind === "steam" ? "steam"
    : d.kind === "app" ? "apps" : normalizarFonte(d.kind) || "local";
  const app_id = String(d.appid || d.pkg ||
    String(d.id || "").replace(/^[a-z]+:/i, ""));
  return { id: fonte + ":" + app_id, fonte, app_id, nome: d.name,
    capa: d.img || capaFake(d.name),
    estado: ESTADO_DL[d.state] || "na-fila",
    percento: Math.max(0, Math.min(100, Math.round(d.percent || 0))),
    bytes_baixados: d.done || 0, bytes_total: d.total || 0,
    velocidade_bps: d.speed || 0,
    ...(d.state === "erro" && d.msg ? { erro: d.msg } : {}) };
}

/* ---- Selos: mesma prioridade do estadoItem() da shell 1.5.1 ---- */
export const DL_ATIVOS = ["na-fila", "baixando", "pausado"];
export function rotuloDownload(d) {
  return { "na-fila": "Na fila…",
    baixando: "Baixando… " + Math.min(99, Math.round(d.percento || 0)) + "%",
    pausado: "Pausado · " + Math.round(d.percento || 0) + "%",
    concluido: "Baixou ✓", erro: "Não baixou",
    cancelado: "Cancelado" }[d.estado] || d.estado;
}
export function estadoItem(i, ctx = {}) {
  if (!i) return null;
  const fila = ctx.fila || [], adquiridos = ctx.adquiridos || [],
        compras = ctx.compras || [];
  const k = fonteAppDownload(i);
  const dl = k ? fila.find(x => normalizarFonte(x.fonte) === k.fonte &&
    String(x.app_id).replace(/^[a-z]+:/i, "") === k.app_id) : null;
  if (dl && DL_ATIVOS.includes(dl.estado))
    return { chave: "baixando", rotulo: rotuloDownload(dl) };
  if (i.instalando) return { chave: "baixando", rotulo: "Baixando…" };
  if (i.instalado || i.estado === "instalado")
    return { chave: "instalado", rotulo: "Instalado ✓" };
  if (dl?.estado === "concluido")
    return { chave: "instalado", rotulo: "Instalado ✓" };
  if (i.adquirido || i.estado === "adquirido")
    return { chave: "adquirido", rotulo: "Adquirido" };
  if (dl && ["erro", "pausado", "cancelado"].includes(dl.estado))
    return { chave: "adquirido", rotulo: "Adquirido" };
  const ids = [i.id, i.steam_id ? "steam:" + i.steam_id : null,
    i.fonte_id && i.app_id ? i.fonte_id + ":" + i.app_id : null].filter(Boolean);
  if (compras.some(c => ids.includes(c.item_id) &&
      c.estado !== "aberto-na-steam"))
    return { chave: "adquirido", rotulo: "Adquirido" };
  if (adquiridos.some(a => ids.includes(a.id) ||
      (a.nome && a.nome === i.nome)))
    return { chave: "adquirido", rotulo: "Adquirido" };
  return null; // desconhecido: sem selo, nunca verde inventado
}

/* ---- Montagem dos payloads que a shell consome ---- */
export function enriquecerCatalogo(catalogo, ctx) {
  return (catalogo || []).map(i => { const e = estadoItem(i, ctx);
    return { ...i, capa: i.capa || capaFake(i.nome),
      instalado: e?.chave === "instalado" || !!i.instalado,
      adquirido: e?.chave === "adquirido" || !!i.adquirido,
      fotos: i.fotos || [1, 2, 3].map(n => { const u =
        arteFake("#31572c", "#101d0e", "Foto " + n + " " + i.nome.slice(0, 10));
        return { thumb: u, full: u }; }),
      trailers: i.trailers || [] }; });
}
export function montarDashboard({ instalados, fila, adquiridos, catalogo }) {
  const agora = Math.floor(Date.now() / 1000), GB = 1073741824;
  const jogos = instalados.map(j => ({ nome: j.nome,
    plataforma: j.origens?.[0] || "Local", caminho: j.id,
    appid: j.steam_id || j.app_id || "", capa: j.capa,
    tipo: j.fonte_id === "steam" ? "steam" : "jogo" }));
  const ctx = { fila, adquiridos };
  const destaques = enriquecerCatalogo(catalogo, ctx).slice(0, 4);
  return { versao: "fase1-teste", atualizacao: { disponivel: null },
    conta: { atual: { gamertag: "injohnmusx", nome_exibicao: "João",
      nome_pessoal: "João", foto: "personagem:ninja",
      criado_em: agora - 86400 * 90, total_jogos: jogos.length,
      total_apps: 2, segundos_jogados: 42 * 3600, total_compras: 2,
      mensagens_nao_lidas: 0, mensagens: [], compras: [],
      biblioteca: [], jogados: jogos.slice(0, 2).map(j =>
        ({ nome: j.nome, plataforma: j.plataforma, capa: "",
           steam_id: j.appid, segundos: 7200, vezes: 9 })),
      resumo_semana: null }, convidado: false,
      steam_conectada: { estado: "conectada", nome: "injohnmusx", logada: true } },
    perfil_steam: { logado: true, nome: "injohnmusx" },
    pins: ["jogo:steam:1677740", "app:youtube"],
    recentes: jogos.map(j => j.nome),
    cor: "rosa", cores: ["rosa", "roxo", "azul"], gamerpic: "personagem:ninja",
    jogos, destaques,
    adquiridos: adquiridos.map(a => ({ ...a, capa: capaFake(a.nome),
      adquirido: true, instalado: false })),
    apps: [{ id: "com.valvesoftware.Steam", nome: "Steam", instalado: true, capa: "", icone: false },
           { id: "org.mozilla.firefox", nome: "Firefox", instalado: true, capa: "", icone: false }],
    pins_info: {}, apps_biblioteca: [
      { nome: "Steam", app: "steam", caminho: "app:steam", plataforma: "Apps", capa: "", icone: true }],
    biblioteca_total: jogos.length, recursos: { captura: true, replay: true },
    abertos: [], downloads: [], fila_downloads: fila,
    notificacoes: [], conquistas: { conquistas: [], desafios: [], stats: {} },
    disco: { livre: 185 * GB, total: 412 * GB },
    armazenamento: { destino: "starkos",
      starkos: { livre: 62 * GB, total: 100 * GB },
      compartilhada: { estado: "pronta", livre: 185 * GB, total: 412 * GB } },
    descanso: { ativo: false, auto_min: 15, tela_config: "relogio" } };
}

/* Carrega as fixtures declaradas desta pasta e monta tudo. */
export function carregarFixtures(dirFixtures) {
  const ler = p => fs.readFileSync(path.join(dirFixtures, p), "utf8");
  const steamDir = path.join(dirFixtures, "steam/steamapps");
  const manifestos = fs.readdirSync(steamDir)
    .filter(f => /^appmanifest_\d+\.acf$/.test(f))
    .map(f => fs.readFileSync(path.join(steamDir, f), "utf8"));
  const steam = scanSteam(manifestos);
  const epicDir = path.join(dirFixtures, "epic-manifests");
  const epic = fs.readdirSync(epicDir).filter(f => f.endsWith(".item"))
    .map(f => parseEpicItem(fs.readFileSync(path.join(epicDir, f), "utf8")))
    .filter(Boolean);
  const atalhos = parseAtalhos(JSON.parse(ler("atalhos.json")).atalhos);
  const fila = JSON.parse(ler("downloads-fila.json")).downloads
    .map(traduzirDownloadLauncher);
  const { catalogo, adquiridos } =
    JSON.parse(ler("catalogo-e-adquiridos.json"));
  const instalados = [...steam.jogos, ...epic, ...atalhos];
  // catalogo herda instalado real do scan (nao do texto do catalogo)
  const idsInstalados = new Set(instalados.map(j => j.id));
  const catalogoMarcado = catalogo.map(i =>
    ({ ...i, instalado: idsInstalados.has(i.id) }));
  return { steam, epic, atalhos, fila, adquiridos, instalados,
    catalogo: catalogoMarcado,
    bibliotecasSteam: parseLibraryFolders(
      ler("steam/steamapps/libraryfolders.vdf")) };
}
