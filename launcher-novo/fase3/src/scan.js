'use strict';
/*
 * Scan de jogos/apps instalados — lógica reaproveitada/adaptada do launcher
 * 1.42.7 (main.js: steamGames/epicGames/scanShortcuts/storeStartApps/
 * jogosEmulador), reescrita em módulo Node puro e testável, SEM tocar no
 * launcher atual e sem regredir o comportamento provado:
 *  - Steam: registro HKCU\Software\Valve\Steam + libraryfolders.vdf +
 *    appmanifest_*.acf; StateFlags & 4 = instalado (ainda baixando fica fora
 *    da biblioteca, igual ao launcher); redistributable/proton/etc. fora.
 *  - Epic: manifests .item em ProgramData\Epic\...\Manifests, só categoria
 *    games, sem plugins/engines.
 *  - Microsoft Store/UWP: Get-AppxPackage + Get-StartApps (PowerShell),
 *    escondendo as peças do próprio Windows (mesma lista do launcher).
 *  - Atalhos .lnk/.url do Menu Iniciar/Área de Trabalho, com as mesmas
 *    listas de exclusão; .url só entra se for steam://rungameid ou Epic.
 *  - Emuladores: ROMs/pacotes em Documentos\Jogos StarkOS\<plataforma>,
 *    capa do pacote ou arte desenhada com o nome (capa nunca é jogo;
 *    Backups/Saves/BIOS fora).
 * Diferença deliberada p/ os selos: cada item carrega a PROVA
 * (prova_instalado / prova_adquirido). Manifest Steam sem a pasta do jogo
 * ou sem StateFlags de instalado vira "adquirido" (posse), não some nem
 * vira "instalado". Fora do Windows (e sem raízes de fixture), o scan
 * devolve vazio com aviso honesto — nunca inventa biblioteca.
 */
const fs = require('fs');
const path = require('path');
const { exec, execFile } = require('child_process');
const { pathToFileURL } = require('url');

const CDN = id => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/`;

const SKIP_DIR = /(administrative tools|ferramentas administrativas|accessibility|acessibilidade|windows system|sistema do windows|windows powershell|system tools|ferramentas do sistema|maintenance|manuten|^startup$|^inicializar$|windows kits|ease of access|facilidade de acesso)/i;
const SKIP_NAME = /(uninstall|desinstal|readme|leia-me|help|ajuda|manual|licen|website|support|suporte|release notes|documenta|prompt|painel de controle|control panel|^executar$|^run$|gerenciador de tarefas|task manager|registro|regedit|event viewer|visualizador de eventos|servi[cç]os|services|limpeza|cleanup|recovery|recupera|odbc|iscsi|desempenho|performance|gerenciamento|management|desfragment|defrag|diagn[oó]stic|configura[cç][aã]o do sistema|system configuration|informa[cç][oõ]es do sistema|system information|monitor de recursos|resource monitor|fax|xps|math input|mapa de caracteres|character map|gravador de passos|steps recorder|remote desktop|[aá]rea de trabalho remota|assist[eê]ncia r[aá]pida|quick assist|nvidia|amd software|radeon|realtek|driver|updater|atualiza|setup|instalador|installer|uninst|repair|reparar|crash|report|onedrive|windows media|windows fax|powershell|ise$|^starkos$|^starkos novo$|hidhide|nefarius|vigem|configuration client)/i;
const WORK_NAME = /(tiktok.*(live|studio)|obs studio|streamlabs|xsplit|vmix|wirecast|prism live|twitch studio|restream|meld studio)/i;
const GAME_NAME = /(fortnite|roblox player|minecraft|gta|grand theft|counter-strike|valorant|league of legends|free fire|rocket league|fall guys|genshin|call of duty|fifa|ea sports fc|efootball|forza|need for speed|the sims|terraria|among us|brawlhalla|apex legends|overwatch|rainbow six|pubg|dota|warzone|cyberpunk|red dead|hollow knight|stardew|asphalt|bully|resident evil|mortal kombat|tekken|euro truck|farming simulator|hogwarts|elden ring|god of war|spider-man|the last of us|batman|assassin|far cry|sonic|dead by daylight|palworld|geometry dash)/i;
const GAME_PATH = /(\\steamapps\\common\\|\\epic games\\(?!launcher)|\\riot games\\|\\xboxgames\\|\\ubisoft game launcher\\games\\|\\ea games\\|\\gog games\\|\\games\\)/i;
const SYS_PATH = /\\windows\\(system32|syswow64)\\/i;
const SYS_OK = /(bloco de notas|notepad|paint|calculadora|calculator|ferramenta de captura|snipping|recorte)/i;
const EXT_ROM = /\.(iso|bin|cue|chd|rvz|wbfs|gcm|gcz|nkit|wia|z64|n64|v64|sfc|smc|gba|gbc|gb|nds|3ds|cia|pbp|cso|m3u|zip|7z)$/i;

const readdir = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } };
const existe = p => { try { return !!p && fs.existsSync(p); } catch (e) { return false; } };
const norm = n => String(n || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

function regQuery(key, val) {
  return new Promise(r => exec(`reg query "${key}" /v ${val}`, { windowsHide: true }, (e, so) => {
    const m = !e && String(so).match(new RegExp(val + '\\s+REG_\\w+\\s+(.+)'));
    r(m ? m[1].trim() : null);
  }));
}

/* ---------- Steam ---------- */
function parseLibraryFolders(vdf) {
  const libs = [];
  for (const m of String(vdf || '').matchAll(/"path"\s+"([^"]+)"/g)) {
    libs.push(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps'));
  }
  return libs;
}

function parseAppManifest(texto) {
  const t = String(texto || '');
  const campo = k => (t.match(new RegExp('"' + k + '"\\s+"([^"]*)"')) || [])[1] || '';
  const num = k => Number(campo(k) || 0);
  return {
    appid: campo('appid'),
    name: campo('name'),
    stateFlags: num('StateFlags'),
    installdir: campo('installdir'),
    bytesToDownload: num('BytesToDownload'),
    bytesDownloaded: num('BytesDownloaded'),
    bytesToStage: num('BytesToStage'),
    bytesStaged: num('BytesStaged'),
  };
}

// Pastas steamapps de todas as bibliotecas (principal + libraryfolders.vdf)
async function steamLibsDe(raizSteam) {
  const libs = new Set([path.join(raizSteam, 'steamapps')]);
  try {
    const vdf = fs.readFileSync(path.join(raizSteam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const lib of parseLibraryFolders(vdf)) libs.add(lib);
  } catch (e) { /* sem libraryfolders: só a principal */ }
  return [...libs];
}

function capaSteamLocal(raizSteam, id) {
  const cache = path.join(raizSteam, 'appcache', 'librarycache');
  for (const c of [`${id}/library_600x900.jpg`, `${id}_library_600x900.jpg`, `${id}/header.jpg`, `${id}_header.jpg`]) {
    const p = path.join(cache, c);
    if (existe(p)) return pathToFileURL(p).href;
  }
  const d = path.join(cache, id);
  const all = [];
  for (const x of readdir(d)) {
    if (x.isDirectory()) for (const y of readdir(path.join(d, x.name))) all.push(path.join(d, x.name, y.name));
    else all.push(path.join(d, x.name));
  }
  const jpg = all.find(n => /600x900/i.test(path.basename(n))) || all.find(n => /header/i.test(path.basename(n)));
  return jpg ? pathToFileURL(jpg).href : null;
}

/*
 * Devolve {jogos, adquiridos, libs, manifests}:
 *  - jogos: instalados de verdade (StateFlags & 4 e pasta presente quando
 *    o manifest declara installdir);
 *  - adquiridos: manifest presente sem instalação completa (posse provada,
 *    instalação não) — alimenta o selo Adquirido e a fila de downloads;
 *  - manifests: mapa appid -> manifest+lib (progresso de download).
 */
async function scanSteam(opcoes = {}) {
  const out = { jogos: [], adquiridos: [], libs: [], manifests: new Map() };
  let raiz = opcoes.raizSteam || null;
  if (!raiz) {
    raiz = await regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath');
    if (!raiz) raiz = 'C:\\Program Files (x86)\\Steam';
    raiz = raiz.replace(/\//g, '\\');
  }
  if (!existe(raiz)) return out;
  out.libs = await steamLibsDe(raiz);
  const vistos = new Set();
  for (const lib of out.libs) {
    for (const f of readdir(lib)) {
      if (!/^appmanifest_\d+\.acf$/i.test(f.name)) continue;
      let man;
      try { man = parseAppManifest(fs.readFileSync(path.join(lib, f.name), 'utf8')); } catch (e) { continue; }
      const { appid: id, name } = man;
      if (!id || !name || vistos.has(id)) continue;
      if (/(redistributable|steamworks|proton|steamvr|steam linux runtime|dedicated server|sdk$)/i.test(name) || id === '228980') continue;
      vistos.add(id);
      out.manifests.set(id, { ...man, lib });
      const pastaJogo = man.installdir ? path.join(lib, 'common', man.installdir) : null;
      const pastaPresente = pastaJogo ? existe(pastaJogo) : true;
      const instalado = !!(man.stateFlags & 4) && pastaPresente;
      const item = {
        id: 'steam:' + id, steam_id: id, app_id: id, fonte_id: 'steam',
        nome: name, origem: 'Steam', origens: ['Steam'], tipo: 'jogo',
        capa: capaSteamLocal(raiz, id) || CDN(id) + 'library_600x900.jpg',
        capa_larga: CDN(id) + 'header.jpg',
        installdir: (man.installdir || '').toLowerCase(),
        caminho: pastaPresente && pastaJogo ? pastaJogo : '',
        abrir: { tipo: 'uri', valor: 'steam://rungameid/' + id },
        prova_instalado: instalado, prova_adquirido: true,
      };
      (instalado ? out.jogos : out.adquiridos).push(item);
    }
  }
  return out;
}

/* ---------- Epic ---------- */
function parseEpicManifest(j, arquivoManifest) {
  const cats = (j.AppCategories || []).join(',');
  if (!/games/i.test(cats) || /plugins|engines/i.test(cats)) return null;
  if (!j.AppName || !j.DisplayName) return null;
  const exe = j.InstallLocation && j.LaunchExecutable
    ? path.join(j.InstallLocation, j.LaunchExecutable) : '';
  const instalado = !!(exe && existe(exe));
  return {
    id: 'epic:' + j.AppName, app_id: j.AppName, fonte_id: 'epic',
    nome: j.DisplayName, origem: 'Epic Games', origens: ['Epic Games'], tipo: 'jogo',
    capa: '', capa_larga: '', icone_caminho: instalado ? exe : '',
    caminho: j.InstallLocation || '', manifest: arquivoManifest || '',
    abrir: { tipo: 'uri', valor: `com.epicgames.launcher://apps/${j.CatalogNamespace}%3A${j.CatalogItemId}%3A${j.AppName}?action=launch&silent=true` },
    prova_instalado: instalado, prova_adquirido: true,
  };
}

function scanEpic(opcoes = {}) {
  const dir = opcoes.dirManifestsEpic || path.join(
    process.env.ProgramData || 'C:\\ProgramData',
    'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  const jogos = [], adquiridos = [];
  for (const f of readdir(dir)) {
    if (!/\.item$/i.test(f.name)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f.name), 'utf8'));
      const item = parseEpicManifest(j, path.join(dir, f.name));
      if (item) (item.prova_instalado ? jogos : adquiridos).push(item);
    } catch (e) { /* manifest quebrado não derruba o scan */ }
  }
  return { jogos, adquiridos };
}

/* ---------- Microsoft Store / UWP ---------- */
// Saída do PowerShell (Get-AppxPackage + Get-StartApps) -> itens.
// Função pura p/ testar com fixture no formato real.
function parseStartApps(jsonTexto) {
  let j;
  try { j = JSON.parse(String(jsonTexto || '').trim() || '[]'); } catch (e) { return []; }
  if (!Array.isArray(j)) j = [j];
  const sys = /^(windows\.|microsoftwindows\.|microsoftcorporationii\.|ms-|c5e2524a-|e2a4f912-|1527c705-|f46d4000-|realtek|nvidia|amd|intel|dolby|appup\.intel|ad2f1837\.|microsoft\.(windows|zune|bing|getstarted|gethelp|people|mspaint|paint|office|microsoftofficehub|yourphone|mixedreality|microsoft3dviewer|screensketch|xboxgameoverlay|xboxgamingoverlay|xboxidentityprovider|xboxspeechtotextoverlay|wallet|microsoftstickynotes|549981c3f5f10|microsoftedge|skypeapp|outlookforwindows|powerautomatedesktop|todos|whiteboard|clipchamp|copilot|desktopappinstaller|storepurchaseapp|vp9|hevc|webp|heif|raw|av1|mpeg2|vclibs|net\.|ui\.xaml|services\.store|secHealthui|sechealthui|immersivecontrolpanel|bingweather|bingnews))/i;
  const okMs = /^microsoft\.(gamingapp|xboxapp|minecraftuwp|4297127d64ec6|microsoftsolitairecollection|windowsstore)/i;
  return j.filter(x => x && x.AppID && x.Name)
    .map(x => ({ name: x.Name, id: x.AppID, loc: x.Loc || '' }))
    .filter(x => !sys.test(x.id) || okMs.test(x.id));
}

function itemUwp(u) {
  const p = 'shell:AppsFolder\\' + u.id;
  const ehJogo = !WORK_NAME.test(u.name) && (GAME_NAME.test(u.name)
    || /[\\/]xboxgames[\\/]/i.test(u.loc || '')
    || /microsoft\.minecraftuwp/i.test(u.id)) && !/launcher/i.test(u.name);
  return {
    id: 'uwp:' + u.id.split('_')[0], app_id: u.id, fonte_id: 'msstore',
    nome: u.name, origem: 'Microsoft Store', origens: ['Microsoft Store'],
    tipo: ehJogo ? 'jogo' : 'app', capa: '', capa_larga: '',
    caminho: u.loc || '', abrir: { tipo: 'aumid', valor: p },
    // Get-AppxPackage só lista pacote registrado = instalado de verdade.
    prova_instalado: true, prova_adquirido: true,
  };
}

function scanUwp(opcoes = {}) {
  if (opcoes.startAppsJson != null) {
    return Promise.resolve(parseStartApps(opcoes.startAppsJson).map(itemUwp));
  }
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise(r => execFile('powershell.exe',
    ['-NoProfile', '-WindowStyle', 'Hidden', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $loc = @{}; Get-AppxPackage | ForEach-Object { $loc[$_.PackageFamilyName] = [string]$_.InstallLocation }; Get-StartApps | Where-Object { $_.AppID -like "*!*" } | ForEach-Object { [pscustomobject]@{ Name = $_.Name; AppID = $_.AppID; Loc = $loc[($_.AppID -split "!")[0]] } } | ConvertTo-Json -Compress'],
    { windowsHide: true, timeout: 30000, maxBuffer: 5e6 },
    (e, so) => r(parseStartApps(so).map(itemUwp))));
}

/* ---------- Atalhos ---------- */
function scanShortcuts(dir, out, depth) {
  for (const it of readdir(dir)) {
    const full = path.join(dir, it.name);
    if (it.isDirectory()) { if (depth < 3 && !SKIP_DIR.test(it.name)) scanShortcuts(full, out, depth + 1); }
    else if (/\.(lnk|url)$/i.test(it.name)) {
      const name = it.name.replace(/\.(lnk|url)$/i, '').replace(/\s*-\s*(atalho|shortcut)$/i, '').replace(/\.exe$/i, '').trim();
      if (name && !SKIP_NAME.test(name)) out.push({ name, file: full });
    }
  }
}

// Resolve alvos de .lnk via PowerShell (mesmo caminho do launcher);
// injetável p/ teste. Sem resolução, .lnk não vira prova de instalação.
function resolverAlvosLnk(arquivos) {
  if (!arquivos.length || process.platform !== 'win32') return Promise.resolve({});
  const lista = arquivos.map(f => "'" + String(f).replace(/'/g, "''") + "'").join(',');
  const cmd = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $sh=New-Object -ComObject WScript.Shell; $r=@{}; @(${lista}) | ForEach-Object { try { $r[$_] = [string]$sh.CreateShortcut($_).TargetPath } catch {} }; $r | ConvertTo-Json -Compress`;
  return new Promise(r => execFile('powershell.exe',
    ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd],
    { windowsHide: true, timeout: 60000, maxBuffer: 5e6 },
    (e, so) => { try { r(JSON.parse(String(so || '{}')) || {}); } catch (er) { r({}); } }));
}

async function scanAtalhos(opcoes = {}, jaTem = new Set()) {
  const env = process.env;
  const dirs = opcoes.dirsAtalhos || [
    path.join(env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
    path.join(env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs'),
    opcoes.dirDesktop || '', path.join(env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
  ].filter(Boolean);
  const sc = [];
  for (const d of dirs) scanShortcuts(d, sc, 0);
  const lnks = sc.filter(s => /\.lnk$/i.test(s.file)).map(s => s.file);
  const alvos = opcoes.alvosLnk || await resolverAlvosLnk(lnks);
  const jogos = [], apps = [], vistos = new Set(jaTem), vistosAlvo = new Set();
  for (const s of sc) {
    const key = norm(s.name);
    if (!key || vistos.has(key)) continue;
    let target = '', uri = null, ehJogo = GAME_NAME.test(s.name) && !/launcher/i.test(s.name);
    try {
      if (/\.lnk$/i.test(s.file)) target = alvos[s.file] || '';
      else {
        const t = fs.readFileSync(s.file, 'utf8');
        uri = ((t.match(/^URL=(.+)$/mi) || [])[1] || '').trim();
        if (/^(steam:\/\/rungameid|com\.epicgames\.launcher:\/\/apps)/i.test(uri)) ehJogo = true;
        else continue; // link de site não é app instalado
      }
    } catch (e) { continue; }
    if (uri) {
      // .url de Steam/Epic: quem prova instalação é o manifest da loja,
      // não o atalho. Sem manifest correspondente, não entra (sem selo
      // inventado) — igual ao launcher, que funde com o jogo do scan.
      continue;
    }
    if (!target || !/\.exe$/i.test(target)) continue;
    if (!existe(target)) continue; // alvo sumiu = não está instalado
    if (GAME_PATH.test(target)) ehJogo = true;
    if (WORK_NAME.test(s.name)) ehJogo = false;
    if (!ehJogo && SYS_PATH.test(target) && !SYS_OK.test(s.name)) continue;
    if (/\\(nefarius software solutions|hidhide|vigem)\\/i.test(target)) continue;
    const alvoKey = target.toLowerCase();
    if (vistosAlvo.has(alvoKey)) continue;
    vistosAlvo.add(alvoKey);
    vistos.add(key);
    const item = {
      id: 'lnk:' + key, app_id: key, fonte_id: 'local',
      nome: s.name, origem: 'Neste PC', origens: ['Neste PC'],
      tipo: ehJogo ? 'jogo' : 'app', capa: '', capa_larga: '',
      caminho: target, icone_caminho: s.file,
      abrir: { tipo: 'path', valor: s.file },
      prova_instalado: true, prova_adquirido: true,
    };
    if (key === 'steam') item.abrir = { tipo: 'uri', valor: 'steam://open/bigpicture' };
    (ehJogo ? jogos : apps).push(item);
  }
  return { jogos, apps };
}

/* ---------- Emuladores ---------- */
const PLATAFORMAS = {
  PS2: { plat: 'ps2', sistema: 'PS2' },
  PSP: { plat: 'psp', sistema: 'PSP' },
  'GameCube-Wii': { plat: 'gcwii', sistema: 'GameCube / Wii' },
  GBA: { plat: 'gba', sistema: 'GBA' },
  Retro: { plat: 'retro', sistema: 'Retro' },
};

function capaDesenhada(nome, sistema) {
  const esc = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let h = 0; for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},72%,38%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},78%,14%)"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><text x="300" y="120" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(sistema || 'Emulador')}</text><text x="300" y="470" font-family="Segoe UI, Arial, sans-serif" font-size="54" font-weight="800" fill="#f4f6ff" text-anchor="middle">${esc(String(nome || 'Jogo').slice(0, 28))}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function nomeJogoEmu(nome) {
  return String(nome || '').replace(/^((SLUS|SCUS|SLES|SCES|SLPS|SCPS|SLPM|SCAJ|SLKA)[ ]?\d{3}[. ]?\d{2})[ ]+/i, '').trim() || String(nome || '');
}

function scanEmuladores(opcoes = {}) {
  const raiz = opcoes.pastaJogosStark || null;
  const jogos = [];
  if (!raiz || !existe(raiz)) return jogos;
  const vistos = new Set();
  const empurra = (plat, sistema, nomeBruto, romFile, capa) => {
    if (!romFile || /\.(jpe?g|png|webp|gif|bmp|txt|nfo|md)$/i.test(romFile)) return;
    const chave = path.resolve(romFile).toLowerCase();
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const nome = nomeJogoEmu(nomeBruto);
    jogos.push({
      id: 'emu:' + plat + ':' + norm(nome), app_id: plat + ':' + norm(nome),
      fonte_id: 'emulador', nome, origem: sistema, origens: [sistema],
      tipo: 'jogo', sistema, capa: capa || capaDesenhada(nome, sistema),
      capa_larga: '', caminho: romFile,
      abrir: { tipo: 'rom', valor: romFile, plataforma: plat },
      prova_instalado: true, prova_adquirido: true,
    });
  };
  for (const [pasta, info] of Object.entries(PLATAFORMAS)) {
    const dir = path.join(raiz, pasta);
    const itens = readdir(dir);
    for (const it of itens) {
      if (it.isSymbolicLink && it.isSymbolicLink()) continue;
      const p = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (/^(backups|saves|bios)$/i.test(it.name)) continue;
        // pacote: ROM + capa juntos na mesma pasta
        const dentro = readdir(p);
        const rom = dentro.find(x => x.isFile() && EXT_ROM.test(x.name));
        if (!rom) continue;
        const capaArq = dentro.find(x => x.isFile() && /\.(jpe?g|png|webp)$/i.test(x.name)
          && /^(capa|cover|box|front)$/i.test(x.name.replace(/\.[^.]+$/, '')));
        empurra(info.plat, info.sistema, it.name, path.join(p, rom.name),
          capaArq ? pathToFileURL(path.join(p, capaArq.name)).href : '');
      } else if (it.isFile() && EXT_ROM.test(it.name)) {
        const base = it.name.replace(/\.[^.]+$/, '');
        const capaArq = itens.find(x => x.isFile() && /\.(jpe?g|png|webp)$/i.test(x.name)
          && x.name.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase());
        empurra(info.plat, info.sistema,
          base.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim(), p,
          capaArq ? pathToFileURL(path.join(dir, capaArq.name)).href : '');
      }
    }
  }
  return jogos;
}

/* ---------- Scan completo ---------- */
/*
 * opcoes (todas injetáveis p/ teste): raizSteam, dirManifestsEpic,
 * dirsAtalhos, alvosLnk, startAppsJson, pastaJogosStark, dirDesktop.
 * Sem nenhuma raiz e fora do Windows: vazio + aviso (não inventa).
 */
async function scanTudo(opcoes = {}) {
  const temRaizFixture = !!(opcoes.raizSteam || opcoes.dirManifestsEpic
    || opcoes.dirsAtalhos || opcoes.startAppsJson != null || opcoes.pastaJogosStark);
  if (process.platform !== 'win32' && !temRaizFixture) {
    return {
      jogos: [], apps: [], adquiridos: [], manifestsSteam: new Map(),
      libsSteam: [], aviso: 'scan de jogos instalados só roda no Windows',
    };
  }
  const steam = await scanSteam(opcoes);
  const epic = scanEpic(opcoes);
  const emu = scanEmuladores(opcoes);
  const uwp = await scanUwp(opcoes);
  const jaTem = new Set([...steam.jogos, ...epic.jogos, ...emu, ...uwp].map(i => norm(i.nome)));
  const atalhos = await scanAtalhos(opcoes, jaTem);

  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt');
  const dedup = lista => lista.filter((g, i, a) => a.findIndex(x => x.id === g.id) === i);
  const jogos = dedup([
    ...steam.jogos, ...epic.jogos, ...emu,
    ...uwp.filter(i => i.tipo === 'jogo'), ...atalhos.jogos,
  ]).sort(porNome);
  const apps = dedup([...uwp.filter(i => i.tipo === 'app'), ...atalhos.apps]).sort(porNome);
  const adquiridos = dedup([...steam.adquiridos, ...epic.adquiridos])
    .filter(a => !jogos.some(j => j.id === a.id)).sort(porNome);
  return {
    jogos, apps, adquiridos,
    manifestsSteam: steam.manifests, libsSteam: steam.libs, aviso: '',
  };
}

module.exports = {
  CDN, parseLibraryFolders, parseAppManifest, scanSteam,
  parseEpicManifest, scanEpic, parseStartApps, itemUwp, scanUwp,
  scanShortcuts, scanAtalhos, scanEmuladores, capaDesenhada, scanTudo, norm,
};
