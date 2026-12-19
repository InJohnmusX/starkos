#!/usr/bin/env node
// Testes automatizados do adaptador de dados/selos da Fase 1.
// Uso:  node testes-adaptador.mjs
//       ADAPTADOR=/caminho/adaptador-das-maos-AB.mjs node testes-adaptador.mjs
// Sai 0 se tudo passar, 1 se algo falhar. Grava resultados/adaptador.json.
import fs from "node:fs"; import path from "node:path";
import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const alvo = process.env.ADAPTADOR
  ? path.resolve(process.env.ADAPTADOR)
  : path.join(AQUI, "adaptador-referencia.mjs");
const A = await import(alvo);
const F = A.carregarFixtures(path.join(AQUI, "fixtures"));
const ctx = { fila: F.fila, adquiridos: F.adquiridos };
const porId = id => F.catalogo.find(i => i.id === id);

let passou = 0, falhou = 0; const falhas = [];
function ok(nome, cond, detalhe = "") {
  if (cond) { passou++; console.log("  ok   " + nome); }
  else { falhou++; falhas.push(nome + (detalhe ? " — " + detalhe : ""));
    console.log("  FALHA " + nome + (detalhe ? " — " + detalhe : "")); } }
const eq = (nome, a, b) => ok(nome, JSON.stringify(a) === JSON.stringify(b),
  `esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);

console.log("== Steam: libraryfolders + manifests (formato real) ==");
eq("2 bibliotecas lidas do libraryfolders.vdf", F.bibliotecasSteam,
  ["C:\\Program Files (x86)\\Steam", "D:\\SteamLibrary"]);
ok("Stumble Guys instalado (StateFlags 4)",
  F.steam.jogos.some(j => j.id === "steam:1677740" && j.instalado));
ok("ELDEN RING instalado mesmo com update pendente (flags 6)",
  F.steam.jogos.some(j => j.id === "steam:1245620" &&
    j.atualizacao_pendente === true));
ok("Rocket League NAO instalado (flags 1026, 1a vez baixando)",
  !F.steam.jogos.some(j => j.id === "steam:252950") &&
  F.steam.baixando.some(j => j.id === "steam:252950" && j.percento === 42));
ok("redistribuivel Steamworks filtrado (228980 fora)",
  ![...F.steam.jogos, ...F.steam.baixando].some(j => j.steam_id === "228980"));

console.log("== Epic + atalhos ==");
ok("Fortnite instalado via .item, launch URI montada",
  F.epic.length === 1 && F.epic[0].id === "epic:Fortnite" &&
  F.epic[0].launch.includes("fn%3A4fe75bbc"));
ok("plugin/engine Epic filtrado", !F.epic.some(j => /Plugin/.test(j.nome)));
ok("atalho .lnk vira jogo instalado local",
  F.atalhos.some(j => j.nome === "Corrida Turbo" && j.instalado));
ok("atalho de desinstalar filtrado",
  !F.atalhos.some(j => /Desinstalar/.test(j.nome)));

console.log("== Fonte de maquina (regressao 'loja desconhecida' 1.4.6) ==");
eq("'Steam (Brasil)' normaliza p/ steam", A.normalizarFonte("Steam (Brasil)"), "steam");
eq("'Epic Games' normaliza p/ epic", A.normalizarFonte("Epic Games"), "epic");
eq("fonte desconhecida vira vazio (nao inventa)", A.normalizarFonte("Loja Xyz"), "");
eq("item real do catalogo resolve fonte+app",
  A.fonteAppDownload(porId("steam:1677740")), { fonte: "steam", app_id: "1677740" });
eq("sem fonte_id, so rotulo de exibicao, ainda resolve",
  A.fonteAppDownload({ id: "steam:730", fonte: "Steam (Brasil)" }),
  { fonte: "steam", app_id: "730" });
eq("prefixo repetido no app_id e limpo",
  A.fonteAppDownload({ fonte_id: "steam", app_id: "steam:730" }),
  { fonte: "steam", app_id: "730" });

console.log("== Fila de downloads: dl:list -> shell ==");
const rl = F.fila.find(d => d.id === "steam:252950");
ok("baixando 42% com bytes traduzidos", rl?.estado === "baixando" &&
  rl.percento === 42 && rl.bytes_baixados === 450971566 &&
  rl.bytes_total === 1073741824 && rl.velocidade_bps === 5242880);
ok("'na fila' vira 'na-fila'", F.fila.some(d => d.estado === "na-fila"));
ok("pausado mantem %", F.fila.some(d => d.estado === "pausado" && d.percento === 10));
ok("erro carrega a mensagem", F.fila.some(d =>
  d.estado === "erro" && /Sem espaco/.test(d.erro || "")));
ok("concluido 100%", F.fila.some(d => d.estado === "concluido" && d.percento === 100));

console.log("== Selos (estadoItem): instalado/adquirido/baixando/desconhecido ==");
const selo = id => A.estadoItem(porId(id), ctx);
eq("instalado de verdade = verde Instalado ✓", selo("steam:1677740"),
  { chave: "instalado", rotulo: "Instalado ✓" });
eq("baixando vence adquirido (Rocket League 42%)", selo("steam:252950"),
  { chave: "baixando", rotulo: "Baixando… 42%" });
eq("adquirido nao instalado = Adquirido (nunca verde)",
  selo("steam:999001"), { chave: "adquirido", rotulo: "Adquirido" });
eq("adquirido Epic nao instalado = Adquirido",
  selo("epic:AlanWake2Exemplo"), { chave: "adquirido", rotulo: "Adquirido" });
eq("pausado mostra Pausado %", selo("steam:730"),
  { chave: "baixando", rotulo: "Pausado · 10%" });
eq("erro na fila = Adquirido (dele, tentar de novo)",
  selo("steam:999002"), { chave: "adquirido", rotulo: "Adquirido" });
eq("instalado Epic = Instalado ✓", selo("epic:Fortnite"),
  { chave: "instalado", rotulo: "Instalado ✓" });
eq("desconhecido (RDR2) = SEM selo", selo("steam:1174180"), null);
eq("item nulo = sem selo", A.estadoItem(null, ctx), null);
eq("instalando sem fila = Baixando…",
  A.estadoItem({ id: "steam:1", instalando: true }, ctx),
  { chave: "baixando", rotulo: "Baixando…" });
eq("compra registrada = Adquirido",
  A.estadoItem({ id: "steam:555" },
    { compras: [{ item_id: "steam:555", estado: "baixando-escondido" }] }),
  { chave: "adquirido", rotulo: "Adquirido" });
eq("compra 'aberto-na-steam' NAO vira adquirido",
  A.estadoItem({ id: "steam:556" },
    { compras: [{ item_id: "steam:556", estado: "aberto-na-steam" }] }), null);

console.log("== Payloads p/ a shell ==");
const D = A.montarDashboard(F);
ok("dashboard: jogos instalados com capa (sem excecao)",
  D.jogos.length === F.instalados.length && D.jogos.every(j => j.capa));
ok("dashboard: fila_downloads presente", D.fila_downloads.length === 5);
ok("dashboard: adquiridos marcados adquirido e nao instalado",
  D.adquiridos.every(a => a.adquirido && !a.instalado));
const cat = A.enriquecerCatalogo(F.catalogo, ctx);
ok("catalogo: instalado so quem esta no PC",
  cat.filter(i => i.instalado).map(i => i.id).sort().join() ===
  "epic:Fortnite,steam:1677740");
ok("catalogo: todo item tem capa e fotos p/ pagina do jogo",
  cat.every(i => i.capa && i.fotos.length >= 3));
ok("catalogo: fonte_id canonico em todos (nunca so rotulo)",
  cat.every(i => ["steam", "epic"].includes(i.fonte_id)));

console.log(`\nADAPTADOR: ${passou} passou, ${falhou} falhou (alvo: ${path.basename(alvo)})`);
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
fs.writeFileSync(path.join(AQUI, "resultados/adaptador.json"),
  JSON.stringify({ alvo, passou, falhou, falhas,
    quando: new Date().toISOString() }, null, 2));
process.exit(falhou ? 1 : 0);
