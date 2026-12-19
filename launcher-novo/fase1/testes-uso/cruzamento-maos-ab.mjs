#!/usr/bin/env node
// Cruzamento: minhas fixtures (formato real) nos parsers/selos que a
// fase1 entregou (../mao-main/src/scan.js e selos.js), sem mexer
// na pasta deles. Se eles mudarem de lugar: MAO_MAIN=/caminho node ...
import fs from "node:fs"; import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MAIN = process.env.MAO_MAIN ||
  path.join(AQUI, "..", "src");
const require = createRequire(import.meta.url);
const scan = require(path.join(MAIN, "scan.js"));
const selos = require(path.join(MAIN, "selos.js"));
const FIX = path.join(AQUI, "fixtures");
let passou = 0, falhou = 0; const falhas = [];
const ok = (n, c, d = "") => { if (c) { passou++; console.log("  ok   " + n); }
  else { falhou++; falhas.push(n); console.log("  FALHA " + n + " " + d); } };

const vdf = fs.readFileSync(
  path.join(FIX, "steam/steamapps/libraryfolders.vdf"), "utf8");
const libs = scan.parseLibraryFolders(vdf);
ok("fase1 parseLibraryFolders acha as 2 bibliotecas",
  JSON.stringify(libs).includes("SteamLibrary"), JSON.stringify(libs));
const acf = id => fs.readFileSync(path.join(FIX,
  `steam/steamapps/appmanifest_${id}.acf`), "utf8");
const mInst = scan.parseAppManifest(acf(1677740));
ok("fase1 manifest instalado (Stumble)", !!mInst &&
  JSON.stringify(mInst).includes("1677740"), JSON.stringify(mInst)?.slice(0, 200));
const mDl = scan.parseAppManifest(acf(252950));
ok("fase1 manifest baixando (Rocket) nao vira instalado",
  !!mDl && mDl.instalado !== true && mDl.estado !== "instalado",
  JSON.stringify(mDl)?.slice(0, 200));
const epic = scan.parseEpicManifest(JSON.parse(fs.readFileSync(
  path.join(FIX, "epic-manifests/Fortnite.item"), "utf8")));
ok("fase1 Epic Fortnite parseia", !!epic &&
  JSON.stringify(epic).includes("Fortnite"),
  JSON.stringify(epic)?.slice(0, 200));
ok("fase1 normalizarFonte('Steam (Brasil)') = steam",
  selos.normalizarFonte("Steam (Brasil)") === "steam");
const provas = { instalados: new Set(["steam:1677740", "epic:Fortnite"]),
  adquiridos: new Set(["steam:999001"]) };
const s1 = selos.aplicarSelos({ id: "steam:1677740", fonte: "Steam (Brasil)" }, provas);
ok("fase1 selo instalado", s1.instalado === true && s1.estado === "instalado",
  JSON.stringify(s1));
const s2 = selos.aplicarSelos({ id: "steam:999001", fonte_id: "steam" }, provas);
ok("fase1 selo adquirido sem instalado",
  s2.adquirido === true && s2.instalado === false, JSON.stringify(s2));
const s3 = selos.aplicarSelos({ id: "steam:1174180", fonte_id: "steam" }, provas);
ok("fase1 desconhecido sem selo inventado",
  s3.instalado === false && s3.adquirido === false, JSON.stringify(s3));
console.log(`\nCRUZAMENTO FASE1: ${passou} passou, ${falhou} falhou`);
fs.mkdirSync(path.join(AQUI, "resultados"), { recursive: true });
fs.writeFileSync(path.join(AQUI, "resultados/cruzamento.json"),
  JSON.stringify({ passou, falhou, falhas,
    quando: new Date().toISOString() }, null, 2));
process.exit(falhou ? 1 : 0);
