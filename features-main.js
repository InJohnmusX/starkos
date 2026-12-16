'use strict';
/*
 * StarkOS 1.40.0 — recursos novos do processo principal (features-main.js)
 *
 * Uso no main.js (uma linha, depois de criar a janela):
 *   require('./features-main')({ ipcMain, app, dialog, shell, BrowserWindow, log, notice, getWin, sendCmd, downloads });
 * Todos os campos do ctx são opcionais: o que faltar é buscado em require('electron').
 *
 * Regras deste módulo:
 *  - Só Node/Electron built-ins. Nada de dependência nova.
 *  - Todo IPC é defensivo: erro vira { ok:false, error } (ou o formato combinado),
 *    nunca exceção solta e nunca dado inventado. Sem fonte real = null / ok:false.
 *  - Nenhuma chave de API, senha ou token é lido ou usado aqui.
 *  - Não mexe em teclado/Cursor/chat de jogo nem manda comando pro ajudante
 *    (vibração/luz do controle são do renderer, via Gamepad API).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');

const IS_WIN = process.platform === 'win32';
const MIN = 60 * 1000;

// ---------------------------------------------------------------- utilidades
const sleep = ms => new Promise(r => setTimeout(r, ms));
const yieldLoop = () => new Promise(r => setImmediate(r));
const errMsg = e => String((e && e.message) || e || 'erro').slice(0, 300);
const clamp01 = n => Math.max(0, Math.min(1, n));
const exists = p => { try { return !!p && fs.existsSync(p); } catch (e) { return false; } };
const isDir = p => { try { return !!p && fs.statSync(p).isDirectory(); } catch (e) { return false; } };
const isFile = p => { try { return !!p && fs.statSync(p).isFile(); } catch (e) { return false; } };
const readJson = (p, dflt) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return dflt; } };
function writeJsonAtomic(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, p);
}
function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(+n); } catch (e) { return m; } })
    .replace(/&amp;/g, '&').trim();
}
const stripTags = s => decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// execFile com timeout; resolve sempre { ok, stdout, stderr, error }
function run(file, args, timeoutMs) {
  return new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done) { done = true; resolve(r); } };
    try {
      execFile(file, args || [], { windowsHide: true, timeout: timeoutMs || 10000, maxBuffer: 8 * 1024 * 1024 },
        (e, stdout, stderr) => finish({ ok: !e, stdout: String(stdout || ''), stderr: String(stderr || ''), error: e ? errMsg(e) : null }));
    } catch (e) { finish({ ok: false, stdout: '', stderr: '', error: errMsg(e) }); }
  });
}
// PowerShell sem briga de aspas: script vai em -EncodedCommand (UTF-16LE/base64)
function powershell(script, timeoutMs) {
  if (!IS_WIN) return Promise.resolve({ ok: false, stdout: '', stderr: '', error: 'so-windows' });
  const enc = Buffer.from(String(script), 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], timeoutMs || 15000);
}
// última linha JSON do stdout (PowerShell às vezes cospe aviso antes)
function lastJson(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i][0] === '{' || lines[i][0] === '[') {
      try { return JSON.parse(lines[i]); } catch (e) { /* tenta a anterior */ }
    }
  }
  return null;
}
// GET http/https com redirect e timeout (sem dependência, sem gzip).
// opts.maxBytes limita o tamanho; opts.stopAtHead resolve assim que o </head>
// chega (pra ler og:image sem baixar a matéria inteira).
function fetchText(url, timeoutMs, redirects, opts) {
  opts = opts || {};
  const maxBytes = opts.maxBytes || 4 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('protocolo-invalido'));
    const lib = u.protocol === 'http:' ? http : https;
    let settled = false;
    const done = (fn, v) => { if (!settled) { settled = true; fn(v); } };
    const req = lib.get(u, {
      headers: { 'User-Agent': 'StarkOS/1.40', Accept: 'application/json,text/xml,text/html,text/plain,*/*', 'Accept-Encoding': 'identity' }
    }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && (redirects || 0) < 5) {
        res.resume();
        return done(resolve, fetchText(new URL(res.headers.location, u).href, timeoutMs, (redirects || 0) + 1, opts));
      }
      const chunks = []; let size = 0;
      const textSoFar = () => Buffer.concat(chunks).toString('utf8');
      res.on('data', c => {
        size += c.length;
        if (size > maxBytes) {
          // no modo head, o que já veio basta; senão é resposta grande demais
          if (opts.stopAtHead && res.statusCode >= 200 && res.statusCode < 300) {
            done(resolve, textSoFar());
            req.destroy();
          } else req.destroy(new Error('resposta-grande'));
          return;
        }
        chunks.push(c);
        if (opts.stopAtHead && /<\/head\s*>/i.test(textSoFar())) {
          done(resolve, textSoFar());
          req.destroy();
        }
      });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) done(resolve, textSoFar());
        else done(reject, new Error('http-' + res.statusCode));
      });
      res.on('error', e => done(reject, e));
    });
    req.setTimeout(timeoutMs || 10000, () => req.destroy(new Error('timeout')));
    req.on('error', e => done(reject, e));
  });
}
const fetchJson = async (url, timeoutMs) => JSON.parse(await fetchText(url, timeoutMs));

// ------------------------------------------------------------- Steam (local)
let steamRootCache = null; // { root, at }
async function steamRoot() {
  if (steamRootCache && Date.now() - steamRootCache.at < 5 * MIN) return steamRootCache.root;
  let root = null;
  if (IS_WIN) {
    const r = await run('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], 6000);
    const m = r.stdout.match(/SteamPath\s+REG_\w+\s+(.+)/i);
    if (m) root = m[1].trim().replace(/\//g, '\\');
  }
  if (!root || !exists(root)) {
    const cands = [
      process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Steam'),
      process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Steam'),
      'C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'
    ].filter(Boolean);
    root = cands.find(exists) || null;
  }
  steamRootCache = { root, at: Date.now() };
  return root;
}
// pastas steamapps de todas as bibliotecas (principal + libraryfolders.vdf)
async function steamLibs() {
  const root = await steamRoot();
  if (!root) return { root: null, libs: [] };
  const libs = new Set([path.join(root, 'steamapps')]);
  try {
    const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps'));
  } catch (e) { /* sem vdf: só a biblioteca principal */ }
  return { root, libs: [...libs] };
}
function manifestField(text, key) {
  const m = String(text || '').match(new RegExp('"' + key + '"\\s+"([^"]*)"', 'i'));
  return m ? m[1] : null;
}
async function readAppManifest(appid) {
  const { libs } = await steamLibs();
  for (const lib of libs) {
    try {
      const p = path.join(lib, 'appmanifest_' + appid + '.acf');
      const t = fs.readFileSync(p, 'utf8');
      const num = k => { const v = manifestField(t, k); return v == null ? null : Number(v); };
      return {
        lib, path: p, name: manifestField(t, 'name'), installdir: manifestField(t, 'installdir'),
        stateFlags: num('StateFlags'), bytesToDownload: num('BytesToDownload'),
        bytesDownloaded: num('BytesDownloaded'), bytesToStage: num('BytesToStage'), bytesStaged: num('BytesStaged')
      };
    } catch (e) { /* próxima biblioteca */ }
  }
  return null;
}
const appidOf = v => {
  if (v == null) return null;
  if (typeof v === 'object') {
    if (v.appid != null) return appidOf(v.appid);
    if (v.steamId != null) return appidOf(v.steamId);
    if (v.id != null) return appidOf(v.id);
    if (v.launch && v.launch.value) return appidOf(v.launch.value);
    return null;
  }
  const s = String(v).trim();
  const m = s.match(/^(?:steam:)?(\d{1,10})$/) || s.match(/steam:\/\/(?:rungameid|validate|install)\/(\d{1,10})/);
  return m ? m[1] : null;
};

// parser best-effort do KeyValues binário da Steam (UserGameStats*.bin)
// tipos: 0=objeto 1=string 2=int32 3=float 4=ponteiro 5=wstring 6=cor 7=uint64 8=fim
function parseBinaryKV(buf) {
  let pos = 0;
  const cstr = () => {
    const end = buf.indexOf(0, pos);
    if (end < 0 || end - pos > 4096) throw new Error('kv-string');
    const s = buf.toString('utf8', pos, end); pos = end + 1; return s;
  };
  const node = depth => {
    if (depth > 24) throw new Error('kv-profundo');
    const out = {};
    for (;;) {
      if (pos >= buf.length) throw new Error('kv-fim');
      const type = buf[pos++];
      if (type === 8) return out;
      const key = cstr();
      let val;
      if (type === 0) val = node(depth + 1);
      else if (type === 1) val = cstr();
      else if (type === 2 || type === 6) { val = buf.readInt32LE(pos); pos += 4; }
      else if (type === 3) { val = buf.readFloatLE(pos); pos += 4; }
      else if (type === 4 || type === 7) { val = Number(buf.readBigUInt64LE(pos)); pos += 8; }
      else if (type === 5) { // wstring UTF-16LE terminada em 0x0000
        const start = pos;
        while (pos + 1 < buf.length && !(buf[pos] === 0 && buf[pos + 1] === 0)) pos += 2;
        val = buf.toString('utf16le', start, pos); pos += 2;
      } else throw new Error('kv-tipo-' + type);
      if (key in out) { // chave repetida vira lista, sem perder nada
        if (!Array.isArray(out[key])) out[key] = [out[key]];
        out[key].push(val);
      } else out[key] = val;
    }
  };
  return node(0);
}
// fallback honesto: só nomes internos plausíveis, sem inventar display/desbloqueio
function stringsFromBin(buf) {
  const text = buf.toString('latin1');
  const found = text.match(/[A-Za-z][A-Za-z0-9_]{2,63}/g) || [];
  const known = new Set(['stats', 'achievements', 'display', 'name', 'desc', 'description', 'icon', 'icon_gray',
    'hidden', 'english', 'brazilian', 'portuguese', 'type', 'achieved', 'unlock_time', 'progress', 'max']);
  const out = [];
  for (const s of found) {
    if (known.has(s.toLowerCase())) continue;
    if (!s.includes('_') && s !== s.toUpperCase()) continue;
    if (!out.includes(s)) out.push(s);
    if (out.length >= 500) break;
  }
  return out;
}

// ==================================================================== módulo
module.exports = function registerFeatures(ctx) {
  ctx = ctx || {};
  let electron = {};
  try { const e = require('electron'); if (e && typeof e === 'object') electron = e; } catch (e) { /* fora do Electron */ }
  const ipcMain = ctx.ipcMain || electron.ipcMain;
  const app = ctx.app || electron.app;
  const dialog = ctx.dialog || electron.dialog;
  const shell = ctx.shell || electron.shell;
  const log = typeof ctx.log === 'function' ? ctx.log : (() => {});
  if (!ipcMain || typeof ipcMain.handle !== 'function') {
    log('features-main: sem ipcMain, nada registrado');
    return { ok: false, error: 'sem-ipcMain', channels: [] };
  }

  const userData = () => {
    try { if (app && app.getPath) return app.getPath('userData'); } catch (e) { /* app não pronto */ }
    return IS_WIN
      ? path.join(process.env.APPDATA || os.homedir(), 'StarkOS')
      : path.join(os.homedir(), '.starkos');
  };
  const picturesDir = () => {
    try { if (app && app.getPath) return path.join(app.getPath('pictures'), 'StarkOS'); } catch (e) { /* idem */ }
    return path.join(os.homedir(), 'Pictures', 'StarkOS');
  };
  const parentWin = () => {
    try {
      const w = typeof ctx.getWin === 'function' ? ctx.getWin() : null;
      return w && !w.isDestroyed() ? w : null;
    } catch (e) { return null; }
  };
  async function showDialog(kind, options) {
    if (!dialog) throw new Error('sem-dialog');
    const fn = kind === 'save' ? dialog.showSaveDialog : dialog.showOpenDialog;
    const w = parentWin();
    const r = w ? await fn.call(dialog, w, options) : await fn.call(dialog, options);
    return r || { canceled: true, filePaths: [] };
  }
  const channels = [];
  const handle = (name, fn) => {
    try { if (ipcMain.removeHandler) ipcMain.removeHandler(name); } catch (e) { /* primeira vez */ }
    ipcMain.handle(name, async (event, ...args) => {
      try { return await fn(event, ...args); }
      catch (e) { log('features ' + name + ': ' + errMsg(e)); return { ok: false, error: errMsg(e) }; }
    });
    channels.push(name);
  };

  // ---------------------------------------------------------- feat:status
  // { wifi:{online,ssid,signal}, battery:null } — bateria continua no
  // renderer/helper existente, aqui não duplicamos essa leitura.
  handle('feat:status', async () => {
    let ssid = null, signal = null, connected = null;
    if (IS_WIN) {
      const r = await run('netsh.exe', ['wlan', 'show', 'interfaces'], 8000);
      if (r.ok || r.stdout) {
        const t = r.stdout;
        const mSsid = t.match(/^\s*SSID\s*:\s*(.+)$/im); // BSSID não casa (começa com B)
        if (mSsid && mSsid[1].trim()) ssid = mSsid[1].trim();
        const mSig = t.match(/^\s*(?:Signal|Sinal)\s*:\s*(\d+)\s*%/im);
        if (mSig) signal = Math.max(0, Math.min(100, +mSig[1]));
        const mState = t.match(/^\s*(?:State|Estado)\s*:\s*(.+)$/im);
        if (mState) connected = /connected|conectado/i.test(mState[1]);
      }
    }
    let online = null;
    try { if (electron.net && electron.net.isOnline) online = !!electron.net.isOnline(); } catch (e) { /* sem net */ }
    if (online == null) online = connected != null ? connected : !!ssid;
    if (!connected) { /* cabo/sem wifi: ssid/sinal não são atuais */ if (connected === false) { ssid = null; signal = null; } }
    return { ok: true, wifi: { online, ssid, signal }, battery: null };
  });

  // ---------------------------------------------------------- feat:pcinfo
  handle('feat:pcinfo', async () => {
    const cpus = os.cpus() || [];
    const out = {
      ok: true,
      cpu: cpus[0] ? String(cpus[0].model || '').trim() || null : null,
      cpuCores: cpus.length || null,
      gpu: [],
      ramGB: Math.round(os.totalmem() / 107374182.4) / 10,
      ramFreeGB: Math.round(os.freemem() / 107374182.4) / 10,
      disks: [],
      tempC: null, // só preenche se o Windows realmente expuser o sensor
      os: os.type() + ' ' + os.release() + ' (' + os.arch() + ')'
    };
    if (IS_WIN) {
      const script = [
        '$ErrorActionPreference="SilentlyContinue"',
        '$gpu=@(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })',
        '$disks=@(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {',
        '  [pscustomobject]@{ name=$_.DeviceID; freeGB=[math]::Round($_.FreeSpace/1GB,1); totalGB=[math]::Round($_.Size/1GB,1) } })',
        '$temp=$null',
        'try { $tz=@(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature)',
        '  $vals=@($tz | ForEach-Object { $_.CurrentTemperature/10-273.15 } | Where-Object { $_ -gt 0 -and $_ -lt 120 })',
        '  if ($vals.Count) { $temp=[math]::Round(($vals | Measure-Object -Maximum).Maximum,1) } } catch {}',
        '[pscustomobject]@{ gpu=$gpu; disks=$disks; tempC=$temp } | ConvertTo-Json -Compress -Depth 4'
      ].join('\n');
      const r = await powershell(script, 20000);
      const j = lastJson(r.stdout);
      if (j) {
        if (Array.isArray(j.gpu)) out.gpu = j.gpu.filter(Boolean).map(String);
        else if (j.gpu) out.gpu = [String(j.gpu)];
        if (Array.isArray(j.disks)) out.disks = j.disks.filter(d => d && d.name)
          .map(d => ({ name: String(d.name), freeGB: +d.freeGB || 0, totalGB: +d.totalGB || 0 }));
        else if (j.disks && j.disks.name) out.disks = [{ name: String(j.disks.name), freeGB: +j.disks.freeGB || 0, totalGB: +j.disks.totalGB || 0 }];
        if (typeof j.tempC === 'number' && j.tempC > 0 && j.tempC < 120) out.tempC = j.tempC;
      }
    }
    if (!out.disks.length) { // fallback sem PowerShell: statfs das unidades que existem
      const roots = IS_WIN
        ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(d => d + ':\\').filter(exists)
        : ['/'];
      for (const root of roots) {
        try {
          const s = fs.statfsSync(root);
          out.disks.push({
            name: IS_WIN ? root.slice(0, 2) : root,
            freeGB: Math.round(s.bavail * s.bsize / 107374182.4) / 10,
            totalGB: Math.round(s.blocks * s.bsize / 107374182.4) / 10
          });
        } catch (e) { /* unidade ilegível */ }
      }
    }
    return out;
  });

  // ------------------------------------------------------- feat:pickCover
  handle('feat:pickCover', async (event, item) => {
    const r = await showDialog('open', {
      title: 'Escolher capa',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    });
    const src = r && r.filePaths && r.filePaths[0];
    if (r.canceled || !src) return { ok: false, error: 'cancelado', canceled: true };
    if (!isFile(src)) return { ok: false, error: 'arquivo-nao-encontrado' };
    const ext = (path.extname(src).toLowerCase().replace('.', '') || 'png');
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) return { ok: false, error: 'formato-nao-suportado' };
    const st = fs.statSync(src);
    if (st.size > 30 * 1024 * 1024) return { ok: false, error: 'imagem-muito-grande' };
    const hash = crypto.createHash('sha1')
      .update(String((item && (item.id || item.name)) || '') + '|' + st.size + '|' + Math.round(st.mtimeMs))
      .update(fs.readFileSync(src)).digest('hex').slice(0, 20);
    const dir = path.join(userData(), 'capas');
    fs.mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, hash + '.' + ext);
    if (!exists(dst)) fs.copyFileSync(src, dst);
    return { ok: true, url: pathToFileURL(dst).href, path: dst };
  });

  // -------------------------------------------------------- feat:gameSize
  const sizeMem = new Map();
  const sizeFile = () => path.join(userData(), 'tamanhos.json');
  let sizeDisk = null;
  const loadSizes = () => { if (!sizeDisk) sizeDisk = readJson(sizeFile(), {}) || {}; return sizeDisk; };
  let sizeSaveTimer = null;
  const saveSizes = () => {
    clearTimeout(sizeSaveTimer);
    sizeSaveTimer = setTimeout(() => { try { writeJsonAtomic(sizeFile(), loadSizes()); } catch (e) { log('tamanhos: ' + errMsg(e)); } }, 500);
  };
  async function resolveGameDir(item) {
    if (!item || typeof item !== 'object') return null;
    for (const k of ['installLocation', 'installPath', 'dir', 'folder', 'path']) {
      if (item[k] && isDir(String(item[k]))) return String(item[k]);
    }
    if (item.manifest && isFile(String(item.manifest))) { // Epic: .item com InstallLocation
      const j = readJson(String(item.manifest), null);
      if (j && j.InstallLocation && isDir(j.InstallLocation)) return j.InstallLocation;
    }
    const appid = appidOf(item);
    if (appid || item.installdir) {
      const { libs } = await steamLibs();
      let installdir = item.installdir ? String(item.installdir) : null;
      if (appid) {
        const man = await readAppManifest(appid);
        if (man) {
          if (!installdir) installdir = man.installdir;
          if (installdir) {
            const d = path.join(man.lib, 'common', installdir);
            if (isDir(d)) return d;
          }
        }
      }
      if (installdir && !/[\\/]/.test(installdir)) {
        for (const lib of libs) {
          const d = path.join(lib, 'common', installdir);
          if (isDir(d)) return d;
        }
      } else if (installdir && isDir(installdir)) return installdir;
    }
    const exe = item.target || (item.launch && item.launch.value) || item.exe || '';
    if (exe && !/^(steam|shell|https?):/i.test(String(exe))) {
      if (isDir(String(exe))) return String(exe);
      if (isFile(String(exe))) return path.dirname(String(exe));
    }
    return null;
  }
  async function dirSizeAsync(root) {
    let bytes = 0, seen = 0;
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { continue; }
      for (const en of entries) {
        const p = path.join(dir, en.name);
        try {
          if (en.isDirectory()) stack.push(p);
          else if (en.isFile()) bytes += (await fs.promises.lstat(p)).size;
          // link simbólico/junction: não segue (evita contar duas vezes/loop)
        } catch (e) { /* arquivo sumiu no meio: ignora */ }
        if (++seen % 250 === 0) await yieldLoop(); // não trava o main
      }
    }
    return bytes;
  }
  handle('feat:gameSize', async (event, item) => {
    const dir = await resolveGameDir(item);
    if (!dir) return { ok: false, error: 'pasta-nao-encontrada', bytes: null, path: null, cached: false };
    const key = dir.toLowerCase();
    const force = !!(item && (item.force || item.refresh));
    const mem = sizeMem.get(key);
    const disk = loadSizes()[key];
    const hit = mem || disk;
    if (!force && hit && typeof hit.bytes === 'number' && Date.now() - (hit.at || 0) < 24 * 60 * MIN) {
      sizeMem.set(key, hit);
      return { ok: true, bytes: hit.bytes, path: dir, cached: true, at: hit.at || null };
    }
    const bytes = await dirSizeAsync(dir);
    const rec = { bytes, path: dir, at: Date.now() };
    sizeMem.set(key, rec);
    loadSizes()[key] = rec;
    saveSizes();
    return { ok: true, bytes, path: dir, cached: false, at: rec.at };
  });

  // ------------------------------------------------- feat:steamAchievements
  // Só arquivos locais da Steam (appcache/stats). Sem chave de API, sem senha,
  // sem rede. Se os .bin não existirem/não parsearem: sem-dados-locais.
  handle('feat:steamAchievements', async (event, appidArg) => {
    const appid = appidOf(appidArg);
    const semDados = { ok: false, reason: 'sem-dados-locais', appid: appid || null, list: [], unlocked: 0, total: 0 };
    if (!appid) return { ok: false, reason: 'appid-invalido', list: [] };
    const root = await steamRoot();
    if (!root) return semDados;
    const statsDir = path.join(root, 'appcache', 'stats');
    const schemaPath = path.join(statsDir, 'UserGameStatsSchema_' + appid + '.bin');
    // arquivo do usuário: UserGameStats_<accountid>_<appid>.bin (o mais recente)
    let userPath = null;
    try {
      const re = new RegExp('^UserGameStats_(\\d+)_' + appid + '\\.bin$', 'i');
      const cands = fs.readdirSync(statsDir).filter(f => re.test(f))
        .map(f => ({ f, m: fs.statSync(path.join(statsDir, f)).mtimeMs }))
        .sort((a, b) => b.m - a.m);
      if (cands.length) userPath = path.join(statsDir, cands[0].f);
    } catch (e) { /* sem pasta stats */ }
    if (!exists(schemaPath) && !userPath) return semDados;

    // desbloqueios do arquivo do usuário: nome -> {unlocked, unlockTime}
    const unlocks = new Map();
    const collectUnlocks = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 12) return;
      for (const [k, v] of Object.entries(node)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const achieved = v.achieved != null ? v.achieved : v.unlocked;
          const when = v.unlock_time != null ? v.unlock_time : v.unlockTime;
          if (achieved != null || when != null) {
            unlocks.set(k, {
              unlocked: Number(achieved) === 1 || Number(when) > 0,
              unlockTime: Number(when) > 0 ? Number(when) * 1000 : null
            });
          } else collectUnlocks(v, depth + 1);
        }
      }
    };
    if (userPath) {
      try { collectUnlocks(parseBinaryKV(fs.readFileSync(userPath)), 0); } catch (e) { log('conquistas user: ' + errMsg(e)); }
    }

    // definições do schema: nós com display/name/icon são conquistas
    const defs = [];
    const seenNames = new Set();
    const pickLocalized = obj => {
      if (!obj || typeof obj !== 'object') return null;
      for (const lang of ['brazilian', 'portuguese', 'english']) {
        if (typeof obj[lang] === 'string' && obj[lang].trim()) return obj[lang].trim();
      }
      const any = Object.values(obj).find(v => typeof v === 'string' && v.trim());
      return any ? any.trim() : null;
    };
    const collectDefs = (node, keyName, depth) => {
      if (!node || typeof node !== 'object' || depth > 12 || defs.length >= 1000) return;
      if (Array.isArray(node)) { node.forEach(v => collectDefs(v, keyName, depth + 1)); return; }
      const display = node.display && typeof node.display === 'object' ? node.display : null;
      const internal = typeof node.name === 'string' && node.name.trim() ? node.name.trim()
        : (display && keyName && !/^\d+$/.test(keyName) ? keyName : null);
      if (internal && (display || node.icon || node.icon_gray) && !seenNames.has(internal)) {
        seenNames.add(internal);
        defs.push({
          name: internal,
          displayName: (display && pickLocalized(display.name)) || internal,
          description: display ? pickLocalized(display.desc || display.description) : null,
          icon: typeof node.icon === 'string' ? node.icon : null,
          iconGray: typeof node.icon_gray === 'string' ? node.icon_gray : null,
          hidden: Number(node.hidden) === 1
        });
        return; // não desce num nó já reconhecido
      }
      for (const [k, v] of Object.entries(node)) {
        if (v && typeof v === 'object') collectDefs(v, k, depth + 1);
      }
    };
    let schemaParsed = false;
    if (exists(schemaPath)) {
      try { collectDefs(parseBinaryKV(fs.readFileSync(schemaPath)), null, 0); schemaParsed = true; }
      catch (e) { log('conquistas schema: ' + errMsg(e)); }
    }

    if (defs.length) {
      const list = defs.map(d => {
        const u = unlocks.get(d.name);
        return { ...d, unlocked: !!(u && u.unlocked), unlockTime: u ? u.unlockTime : null };
      });
      return {
        ok: true, appid, source: 'local', list,
        unlocked: list.filter(x => x.unlocked).length, total: list.length
      };
    }
    if (unlocks.size) { // sem schema, mas o arquivo do usuário diz o que abriu
      const list = [...unlocks.entries()].map(([name, u]) => ({
        name, displayName: name, description: null, icon: null, iconGray: null,
        hidden: false, unlocked: u.unlocked, unlockTime: u.unlockTime
      }));
      return { ok: true, appid, source: 'local-usuario', list, unlocked: list.filter(x => x.unlocked).length, total: list.length };
    }
    if (exists(schemaPath) && !schemaParsed) { // último recurso: strings do binário
      const names = stringsFromBin(fs.readFileSync(schemaPath));
      if (names.length) {
        const list = names.map(name => ({
          name, displayName: name, description: null, icon: null, iconGray: null,
          hidden: false, unlocked: null, unlockTime: null // desconhecido, não inventa
        }));
        return { ok: true, appid, source: 'local-strings', list, unlocked: null, total: list.length };
      }
    }
    return semDados;
  });

  // ------------------------------------------------------- emuladores/ROMs
  const EMULATORS = [
    { name: 'RetroArch', system: 'Vários', exes: ['retroarch.exe'] },
    { name: 'Dolphin', system: 'GameCube/Wii', exes: ['dolphin.exe'] },
    { name: 'PCSX2', system: 'PlayStation 2', exes: ['pcsx2-qt.exe', 'pcsx2.exe'] },
    { name: 'RPCS3', system: 'PlayStation 3', exes: ['rpcs3.exe'] },
    { name: 'Ryujinx', system: 'Nintendo Switch', exes: ['ryujinx.exe'] },
    { name: 'Yuzu', system: 'Nintendo Switch', exes: ['yuzu.exe'] },
    { name: 'PPSSPP', system: 'PSP', exes: ['ppssppwindows64.exe', 'ppssppwindows.exe'] },
    { name: 'DuckStation', system: 'PlayStation 1', exes: ['duckstation-qt-x64-release.exe', 'duckstation-qt.exe', 'duckstation.exe'] },
    { name: 'mGBA', system: 'Game Boy Advance', exes: ['mgba.exe'] },
    { name: 'Citra', system: 'Nintendo 3DS', exes: ['citra-qt.exe', 'citra.exe'] },
    { name: 'Xenia', system: 'Xbox 360', exes: ['xenia_canary.exe', 'xenia.exe'] },
    { name: 'Cemu', system: 'Wii U', exes: ['cemu.exe'] }
  ];
  const ROM_SYSTEM = {
    nes: 'NES', fds: 'NES', smc: 'Super Nintendo', sfc: 'Super Nintendo', swc: 'Super Nintendo',
    gb: 'Game Boy', gbc: 'Game Boy Color', gba: 'Game Boy Advance', nds: 'Nintendo DS',
    '3ds': 'Nintendo 3DS', cia: 'Nintendo 3DS', n64: 'Nintendo 64', z64: 'Nintendo 64', v64: 'Nintendo 64',
    gcm: 'GameCube', gcz: 'GameCube', rvz: 'GameCube/Wii', wbfs: 'Wii', wad: 'Wii',
    wua: 'Wii U', wud: 'Wii U', wux: 'Wii U', xci: 'Nintendo Switch', nsp: 'Nintendo Switch',
    cso: 'PSP', pbp: 'PSP', xex: 'Xbox 360', elf: 'PlayStation 2/3',
    md: 'Mega Drive', gen: 'Mega Drive', smd: 'Mega Drive', gg: 'Game Gear', sms: 'Master System',
    pce: 'PC Engine', lnx: 'Atari Lynx', ws: 'WonderSwan', wsc: 'WonderSwan', ngp: 'Neo Geo Pocket',
    a26: 'Atari 2600', a78: 'Atari 7800', col: 'ColecoVision', vb: 'Virtual Boy',
    iso: 'Disco (ISO)', chd: 'Disco (CHD)', bin: 'Disco (BIN)', cue: 'Disco (CUE)', img: 'Disco (IMG)', mdf: 'Disco (MDF)'
  };
  const ROM_EMU_HINT = { // extensão -> emuladores preferidos (se instalados)
    nes: ['RetroArch'], smc: ['RetroArch'], sfc: ['RetroArch'], gb: ['mGBA', 'RetroArch'],
    gbc: ['mGBA', 'RetroArch'], gba: ['mGBA', 'RetroArch'], nds: ['RetroArch'],
    '3ds': ['Citra'], cia: ['Citra'], n64: ['RetroArch'], z64: ['RetroArch'], v64: ['RetroArch'],
    gcm: ['Dolphin'], gcz: ['Dolphin'], rvz: ['Dolphin'], wbfs: ['Dolphin'],
    wua: ['Cemu'], wud: ['Cemu'], wux: ['Cemu'], xci: ['Ryujinx', 'Yuzu'], nsp: ['Ryujinx', 'Yuzu'],
    cso: ['PPSSPP'], pbp: ['PPSSPP'], xex: ['Xenia'], md: ['RetroArch'], gen: ['RetroArch']
  };
  const cleanRomName = file => path.basename(file, path.extname(file))
    .replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    .replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim() || path.basename(file);

  async function scanForExes(roots, wanted, budget) {
    const found = new Map(); // exe(lower) -> caminho (primeiro achado ganha)
    let scanned = 0;
    for (const { dir, depth } of roots) {
      if (!isDir(dir)) continue;
      const stack = [{ dir, d: 0 }];
      while (stack.length && scanned < budget) {
        const cur = stack.pop();
        let entries;
        try { entries = await fs.promises.readdir(cur.dir, { withFileTypes: true }); } catch (e) { continue; }
        for (const en of entries) {
          scanned++;
          const lower = en.name.toLowerCase();
          if (en.isFile() && wanted.has(lower) && !found.has(lower)) found.set(lower, path.join(cur.dir, en.name));
          else if (en.isDirectory() && cur.d < depth && !/^(node_modules|\.git|cache|temp|tmp)$/i.test(en.name)) {
            stack.push({ dir: path.join(cur.dir, en.name), d: cur.d + 1 });
          }
        }
        if (scanned % 2000 < 50) await yieldLoop();
      }
      if (found.size >= wanted.size) break;
    }
    return found;
  }

  handle('feat:emulators', async (event, folders) => {
    const home = os.homedir();
    const givenRaw = (Array.isArray(folders) ? folders : [])
      .map(f => (typeof f === 'string' ? f : f && (f.path || f.folder))).filter(Boolean).map(String);
    // Documentos\Jogos StarkOS entra AUTOMATICAMENTE (jogos descompactados
    // são colocados lá pelo StarkOS): sem passo manual do jogador e sem
    // duplicar se ele já tiver adicionado a pasta (ou uma subpasta dela).
    const pastaAuto = path.join(home, 'Documents', 'Jogos StarkOS');
    try { fs.mkdirSync(pastaAuto, { recursive: true }); } catch (e) {}
    const normP = p => path.resolve(p).toLowerCase();
    const given = [];
    for (const p of [pastaAuto, ...givenRaw]) {
      const np = normP(p);
      if (given.some(g => { const ng = normP(g); return np === ng || np.startsWith(ng + path.sep); })) continue;
      given.push(p);
    }
    const wanted = new Set(EMULATORS.flatMap(e => e.exes));
    const roots = [
      ...given.map(dir => ({ dir, depth: 3 })),
      { dir: process.env.ProgramFiles || 'C:\\Program Files', depth: 2 },
      { dir: process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', depth: 2 },
      { dir: path.join(home, 'Desktop'), depth: 3 },
      { dir: path.join(home, 'Downloads'), depth: 3 },
      { dir: process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), depth: 2 },
      { dir: process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), depth: 2 }
    ];
    const found = IS_WIN ? await scanForExes(roots, wanted, 60000) : new Map();
    const emulators = [];
    for (const emu of EMULATORS) {
      const hit = emu.exes.map(x => found.get(x)).find(Boolean);
      if (hit) emulators.push({ name: emu.name, system: emu.system, path: hit, exe: hit });
    }
    const installed = new Set(emulators.map(e => e.name));
    // ROMs das pastas (automática + escolhidas; limite 500, profundidade 4)
    const roms = [], romVistos = new Set();
    for (const folder of given) {
      if (!isDir(folder) || roms.length >= 500) continue;
      const stack = [{ dir: folder, d: 0 }];
      while (stack.length && roms.length < 500) {
        const cur = stack.pop();
        let entries;
        try { entries = await fs.promises.readdir(cur.dir, { withFileTypes: true }); } catch (e) { continue; }
        for (const en of entries) {
          if (roms.length >= 500) break;
          const p = path.join(cur.dir, en.name);
          if (en.isDirectory()) {
            // Backups/Saves/BIOS dentro de Jogos StarkOS não são jogos
            if (cur.d < 4 && !/^(backups|saves|bios)$/i.test(en.name)) stack.push({ dir: p, d: cur.d + 1 });
            continue;
          }
          if (!en.isFile()) continue;
          const ext = path.extname(en.name).toLowerCase().replace('.', '');
          if (!ROM_SYSTEM[ext]) continue;
          const chaveRom = p.toLowerCase();
          if (romVistos.has(chaveRom)) continue; // pastas sobrepostas não duplicam
          romVistos.add(chaveRom);
          // imagem de disco: a pasta do sistema diz o emulador (PS2->PCSX2...)
          const pastaHint = /[\\/]PS2[\\/]/i.test(p) ? ['PCSX2'] : /[\\/]PSP[\\/]/i.test(p) ? ['PPSSPP']
            : /[\\/]GameCube-Wii[\\/]/i.test(p) ? ['Dolphin'] : /[\\/]GBA[\\/]/i.test(p) ? ['mGBA'] : [];
          const hint = [...pastaHint, ...(ROM_EMU_HINT[ext] || [])].find(n => installed.has(n)) || null;
          roms.push({
            name: cleanRomName(en.name), fileName: en.name, path: p, ext,
            system: ROM_SYSTEM[ext], emu: hint
          });
        }
        await yieldLoop();
      }
    }
    roms.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return { ok: true, emulators, roms };
  });

  handle('feat:pickFolder', async () => {
    const r = await showDialog('open', { title: 'Escolher pasta', properties: ['openDirectory'] });
    const p = r && r.filePaths && r.filePaths[0];
    if (r.canceled || !p) return { ok: false, error: 'cancelado', canceled: true };
    return { ok: true, path: p };
  });

  handle('feat:launchRom', async (event, arg) => {
    const emuPath = arg && (typeof arg.emu === 'string' ? arg.emu : arg.emu && (arg.emu.path || arg.emu.exe));
    const romPath = arg && (typeof arg.rom === 'string' ? arg.rom : arg.rom && arg.rom.path);
    if (!emuPath || !isFile(String(emuPath))) return { ok: false, error: 'emulador-nao-encontrado' };
    if (!romPath || !isFile(String(romPath))) return { ok: false, error: 'rom-nao-encontrada' };
    // capa/imagem/texto nunca abre como jogo (Biblioteca so lista ROM valida)
    const romExt = path.extname(String(romPath)).toLowerCase().replace('.', '');
    if (!ROM_SYSTEM[romExt]) return { ok: false, error: 'nao-e-jogo', msg: 'Isso não é um jogo (é capa, imagem ou texto), então não abri nada.' };
    if (IS_WIN && !/\.exe$/i.test(String(emuPath))) return { ok: false, error: 'emulador-invalido' };
    const base = path.basename(String(emuPath)).toLowerCase();
    const rom = String(romPath);
    let args = [rom];
    if (base.startsWith('pcsx2')) {
      // sem BIOS: mensagem clara dentro do StarkOS, sem abrir programa nenhum
      const casa = os.homedir();
      const temBios = [path.join(casa, 'Documents', 'Jogos StarkOS', 'BIOS'),
        path.join(path.dirname(String(emuPath)), 'bios'),
        path.join(casa, 'Documents', 'PCSX2', 'bios')].some(dir => {
        try { return fs.readdirSync(dir).some(f => (/\.(bin|rom|nvm)$/i.test(f) || /bios/i.test(f)) && isFile(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size >= 512 * 1024); } catch (e) { return false; }
      });
      if (!temBios) return { ok: false, error: 'sem-bios', msg: 'Falta a BIOS do PlayStation 2: coloque o arquivo da sua BIOS em Documentos\\Jogos StarkOS\\BIOS e aperte de novo. Não abri nada.' };
      args = ['-fullscreen', rom];
    }
    else if (base.startsWith('ppsspp')) args = ['--fullscreen', rom];
    else if (base.startsWith('dolphin')) args = ['-b', '-C', 'Dolphin.Display.Fullscreen=True', '-e', rom];
    else if (base.startsWith('cemu')) args = ['-g', rom];
    else if (base.startsWith('retroarch')) {
      // RetroArch precisa de core: procura um core conhecido ao lado dele
      const ext = path.extname(rom).toLowerCase().replace('.', '');
      const cores = {
        nes: 'fceumm_libretro.dll', smc: 'snes9x_libretro.dll', sfc: 'snes9x_libretro.dll',
        gb: 'mgba_libretro.dll', gbc: 'mgba_libretro.dll', gba: 'mgba_libretro.dll',
        nds: 'melonds_libretro.dll', n64: 'mupen64plus_next_libretro.dll',
        md: 'genesis_plus_gx_libretro.dll', gen: 'genesis_plus_gx_libretro.dll'
      };
      const coreName = cores[ext];
      if (coreName) {
        for (const cand of [path.join(path.dirname(String(emuPath)), 'cores', coreName),
                            path.join(path.dirname(String(emuPath)), coreName)]) {
          if (isFile(cand)) { args = ['-L', cand, rom]; break; }
        }
      }
    }
    // sem shell: caminho com espaço/aspas não vira comando
    const child = spawn(String(emuPath), args, {
      detached: true, shell: false, stdio: 'ignore', cwd: path.dirname(String(emuPath)), windowsHide: false
    });
    child.on('error', e => log('launchRom: ' + errMsg(e)));
    child.unref();
    return { ok: true, pid: child.pid || null, emu: String(emuPath), rom };
  });

  // ---------------------------------------------------- feat:wishlistCheck
  const wishCache = new Map(); // appid -> { at, data }
  handle('feat:wishlistCheck', async (event, list) => {
    const ids = [...new Set((Array.isArray(list) ? list : [list]).map(appidOf).filter(Boolean))].slice(0, 50);
    if (!ids.length) return { ok: true, items: [], list: [] };
    const out = new Map();
    const pending = [];
    for (const id of ids) {
      const c = wishCache.get(id);
      if (c && Date.now() - c.at < 60 * MIN) out.set(id, c.data);
      else pending.push(id);
    }
    for (let i = 0; i < pending.length; i += 5) { // lotes de 5, sem martelar a Steam
      await Promise.all(pending.slice(i, i + 5).map(async id => {
        let data = { id, priceCents: null, priceTxt: null, discount: null, name: null };
        try {
          const j = await fetchJson('https://store.steampowered.com/api/appdetails?appids=' + id + '&cc=br&l=portuguese', 10000);
          const entry = j && j[id];
          if (entry && entry.success && entry.data) {
            const d = entry.data;
            data.name = d.name || null;
            if (d.is_free) data = { ...data, priceCents: 0, priceTxt: 'Grátis', discount: 0 };
            else if (d.price_overview) {
              data = {
                ...data,
                priceCents: typeof d.price_overview.final === 'number' ? d.price_overview.final : null,
                priceTxt: d.price_overview.final_formatted || null,
                discount: typeof d.price_overview.discount_percent === 'number' ? d.price_overview.discount_percent : null
              };
            }
            wishCache.set(id, { at: Date.now(), data });
          }
        } catch (e) { log('wishlist ' + id + ': ' + errMsg(e)); /* offline: preço null, sem inventar */ }
        out.set(id, data);
      }));
      if (i + 5 < pending.length) await sleep(300);
    }
    const items = ids.map(id => out.get(id));
    return { ok: true, items, list: items };
  });

  // ------------------------------------------------------- feat:shareShot
  // Servidor temporário que serve UM arquivo, atrás de token aleatório,
  // por 10 minutos. Só aceita arquivo dentro de Pictures/StarkOS ou userData.
  const shareServers = new Set();
  const insideDir = (file, dir) => {
    try {
      const f = fs.realpathSync(file);
      const d = fs.realpathSync(dir);
      const a = IS_WIN ? f.toLowerCase() : f;
      const b = IS_WIN ? d.toLowerCase() : d;
      return a === b || a.startsWith(b + path.sep);
    } catch (e) { return false; }
  };
  const lanIp = () => {
    const nets = os.networkInterfaces();
    const cands = [];
    for (const list of Object.values(nets)) {
      for (const n of list || []) {
        if (n.family === 'IPv4' && !n.internal) cands.push(n.address);
      }
    }
    return cands.find(ip => /^192\.168\./.test(ip))
      || cands.find(ip => /^10\./.test(ip))
      || cands.find(ip => /^172\.(1[6-9]|2\d|3[01])\./.test(ip))
      || cands[0] || '127.0.0.1';
  };
  const MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
    gif: 'image/gif', bmp: 'image/bmp', webm: 'video/webm', mp4: 'video/mp4'
  };
  handle('feat:shareShot', async (event, url) => {
    let file = null;
    try { file = /^file:/i.test(String(url || '')) ? fileURLToPath(String(url)) : String(url || ''); }
    catch (e) { return { ok: false, error: 'url-invalida' }; }
    if (!file || !isFile(file)) return { ok: false, error: 'arquivo-nao-encontrado' };
    if (!insideDir(file, picturesDir()) && !insideDir(file, userData())) {
      return { ok: false, error: 'fora-das-pastas-permitidas' };
    }
    const ext = path.extname(file).toLowerCase().replace('.', '');
    if (!MIME[ext]) return { ok: false, error: 'formato-nao-suportado' };
    const token = crypto.randomBytes(18).toString('base64url');
    const size = fs.statSync(file).size;
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        if ((req.method !== 'GET' && req.method !== 'HEAD') || reqPath !== '/' + token) {
          res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('nao encontrado'); return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[ext], 'Content-Length': size,
          'Cache-Control': 'no-store',
          'Content-Disposition': 'inline; filename="' + path.basename(file).replace(/"/g, '') + '"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(file).on('error', () => { try { res.destroy(); } catch (e) {} }).pipe(res);
      } catch (e) { try { res.writeHead(500); res.end(); } catch (e2) {} }
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '0.0.0.0', resolve); // porta efêmera
    });
    const port = server.address().port;
    const expires = Date.now() + 10 * MIN;
    const timer = setTimeout(() => {
      shareServers.delete(server);
      try { server.close(); } catch (e) { /* já fechado */ }
    }, 10 * MIN);
    if (timer.unref) timer.unref();
    shareServers.add(server);
    return {
      ok: true,
      url: 'http://' + lanIp() + ':' + port + '/' + token,
      expires, expiresAt: new Date(expires).toISOString()
    };
  });

  // ------------------------------------------------------ feat:saveReplay
  handle('feat:saveReplay', async (event, bytes, name) => {
    let buf = null;
    try {
      if (Buffer.isBuffer(bytes)) buf = bytes;
      else if (bytes instanceof ArrayBuffer) buf = Buffer.from(bytes);
      else if (ArrayBuffer.isView(bytes)) buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      else if (Array.isArray(bytes)) buf = Buffer.from(bytes);
      else if (bytes && Array.isArray(bytes.data)) buf = Buffer.from(bytes.data);
    } catch (e) { buf = null; }
    if (!buf || !buf.length) return { ok: false, error: 'sem-dados' };
    if (buf.length > 500 * 1024 * 1024) return { ok: false, error: 'replay-muito-grande' };
    let base = path.basename(String(name || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
    base = base.replace(/\.[^.]*$/, '');
    if (!base) base = 'replay-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dir = picturesDir();
    fs.mkdirSync(dir, { recursive: true });
    let dst = path.join(dir, base + '.webm');
    for (let i = 2; exists(dst); i++) dst = path.join(dir, base + ' (' + i + ').webm');
    await fs.promises.writeFile(dst, buf);
    return { ok: true, url: pathToFileURL(dst).href, path: dst, bytes: buf.length };
  });

  // ------------------------------------------------------------ música
  // Sessão de mídia do Windows (a mesma do overlay de volume): WinRT
  // GlobalSystemMediaTransportControlsSessionManager via PowerShell.
  const MUSIC_PS_HEAD = [
    '$ErrorActionPreference="Stop"',
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    '$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {',
    '  $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and',
    '  $_.GetParameters()[0].ParameterType.Name.StartsWith("IAsyncOperation") })[0]',
    'function Await($op, $type) {',
    '  $m = $asTask.MakeGenericMethod($type)',
    '  $t = $m.Invoke($null, @($op))',
    '  $t.Wait(-1) | Out-Null',
    '  return $t.Result',
    '}',
    '[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null',
    '$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])',
    '$session = $mgr.GetCurrentSession()',
    'if (-not $session) { [pscustomobject]@{ ok=$false; reason="sem-sessao" } | ConvertTo-Json -Compress; exit 0 }'
  ].join('\n');
  // cache curto + dedupe: o card de música pede de novo a cada render e
  // cada pedido era um PowerShell novo piscando/consumindo à toa
  let musicCache = { at: 0, data: null }, musicInFlight = null;
  handle('feat:musicNow', async () => {
    if (!IS_WIN) return { ok: false, error: 'so-windows' };
    if (musicCache.data && Date.now() - musicCache.at < 8000) return musicCache.data;
    if (musicInFlight) return musicInFlight;
    musicInFlight = (async () => {
    const script = MUSIC_PS_HEAD + '\n' + [
      '$props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])',
      '$info = $session.GetPlaybackInfo()',
      '[pscustomobject]@{',
      '  ok=$true; title=$props.Title; artist=$props.Artist; album=$props.AlbumTitle;',
      '  app=$session.SourceAppUserModelId; status=$info.PlaybackStatus.ToString()',
      '} | ConvertTo-Json -Compress'
    ].join('\n');
    const r = await powershell(script, 15000);
    const j = lastJson(r.stdout);
    if (!j || !j.ok) return { ok: false, reason: (j && j.reason) || 'sem-sessao', error: r.error || undefined };
    return {
      ok: true,
      title: j.title || null, artist: j.artist || null, album: j.album || null,
      app: j.app || null, status: j.status || null,
      playing: /playing/i.test(String(j.status || ''))
    };
    })().then(data => { musicCache = { at: Date.now(), data }; return data; })
      .finally(() => { musicInFlight = null; });
    return musicInFlight;
  });
  handle('feat:musicControl', async (event, action) => {
    if (!IS_WIN) return { ok: false, error: 'so-windows' };
    const methods = {
      playpause: 'TryTogglePlayPauseAsync', next: 'TrySkipNextAsync', prev: 'TrySkipPreviousAsync',
      play: 'TryPlayAsync', pause: 'TryPauseAsync'
    };
    const method = methods[String(action || '').toLowerCase()];
    if (!method) return { ok: false, error: 'acao-invalida' };
    const script = MUSIC_PS_HEAD + '\n' +
      '$done = Await ($session.' + method + '()) ([bool])\n' +
      '[pscustomobject]@{ ok=[bool]$done } | ConvertTo-Json -Compress';
    const r = await powershell(script, 15000);
    const j = lastJson(r.stdout);
    if (!j) return { ok: false, error: r.error || 'sem-resposta' };
    if (j.ok) musicCache = { at: 0, data: null }; // tocou/pausou: próximo musicNow lê de verdade
    return j.ok ? { ok: true, action: String(action).toLowerCase() } : { ok: false, reason: 'recusado-pelo-app' };
  });

  // ------------------------------------------------------- clima e notícias
  const WMO = {
    0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado',
    45: 'Neblina', 48: 'Neblina', 51: 'Garoa leve', 53: 'Garoa', 55: 'Garoa forte',
    56: 'Garoa gelada', 57: 'Garoa gelada', 61: 'Chuva leve', 63: 'Chuva', 65: 'Chuva forte',
    66: 'Chuva gelada', 67: 'Chuva gelada', 71: 'Neve leve', 73: 'Neve', 75: 'Neve forte',
    77: 'Granizo fino', 80: 'Pancadas leves', 81: 'Pancadas de chuva', 82: 'Pancadas fortes',
    85: 'Pancadas de neve', 86: 'Pancadas de neve', 95: 'Tempestade',
    96: 'Tempestade com granizo', 99: 'Tempestade com granizo'
  };
  // Clima real: cidade manual (geocoding Open-Meteo) ou automática pelo IP
  // (ipapi.co -> ip-api.com, sem chave), com geocodificação reversa gratuita
  // (BigDataCloud, sem chave) pra tentar bairro/distrito. Localização por IP
  // é aproximada: o retorno marca approx:true e nenhum log leva lat/lon.
  const weatherCache = new Map();
  const numOrNull = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const txtOrNull = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
  async function placeFromIp() {
    // 1) ipapi.co (https, sem chave): cidade/região/país + lat/lon
    try {
      const ip = await fetchJson('https://ipapi.co/json/', 6000);
      const lat = numOrNull(ip && ip.latitude), lon = numOrNull(ip && ip.longitude);
      if (lat != null && lon != null && !ip.error) {
        return {
          city: txtOrNull(ip.city), region: txtOrNull(ip.region),
          country: txtOrNull(ip.country_name), district: txtOrNull(ip.district), lat, lon
        };
      }
    } catch (e) { /* tenta o próximo serviço */ }
    // 2) ip-api.com (o plano gratuito é http; fields=district às vezes traz bairro)
    const ip2 = await fetchJson(
      'http://ip-api.com/json/?fields=status,country,regionName,city,district,lat,lon', 6000);
    const lat2 = numOrNull(ip2 && ip2.lat), lon2 = numOrNull(ip2 && ip2.lon);
    if (!ip2 || ip2.status !== 'success' || lat2 == null || lon2 == null) return null;
    return {
      city: txtOrNull(ip2.city), region: txtOrNull(ip2.regionName),
      country: txtOrNull(ip2.country), district: txtOrNull(ip2.district), lat: lat2, lon: lon2
    };
  }
  async function reversePlace(lat, lon) {
    // BigDataCloud client-side: sem chave. locality costuma ser o bairro no
    // Brasil; localityInfo.administrative traz a hierarquia (bairro/distrito).
    const j = await fetchJson('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' +
      encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&localityLanguage=pt', 5000);
    if (!j || typeof j !== 'object') return null;
    const city = txtOrNull(j.city);
    const region = txtOrNull(j.principalSubdivision);
    let district = null;
    const admin = j.localityInfo && Array.isArray(j.localityInfo.administrative)
      ? j.localityInfo.administrative : [];
    const cand = admin
      .filter(a => a && txtOrNull(a.name) && txtOrNull(a.name) !== city &&
        /bairro|distrito|sub[úu]rbio|suburb|neighbou?rhood|quarter/i.test(String(a.description || '')))
      .sort((a, b) => (b.order || 0) - (a.order || 0))[0];
    if (cand) district = txtOrNull(cand.name);
    if (!district) {
      const loc = txtOrNull(j.locality);
      if (loc && loc !== city && loc !== region) district = loc;
    }
    return { city, region, country: txtOrNull(j.countryName), district };
  }
  handle('feat:weather', async (event, city) => {
    const key = String(city || '').trim().toLowerCase() || 'auto';
    const c = weatherCache.get(key);
    if (c && Date.now() - c.at < 30 * MIN) return { ...c.data, cached: true };
    let place = null;
    if (key !== 'auto') {
      const g = await fetchJson('https://geocoding-api.open-meteo.com/v1/search?name=' +
        encodeURIComponent(String(city).trim()) + '&count=1&language=pt&format=json', 10000);
      const hit = g && g.results && g.results[0];
      if (!hit) return { ok: false, error: 'cidade-nao-encontrada' };
      place = {
        city: hit.name, region: hit.admin1 || null, country: hit.country || null,
        district: null, lat: hit.latitude, lon: hit.longitude,
        locationSource: 'manual', approx: false
      };
    } else {
      const byIp = await placeFromIp().catch(() => null);
      if (!byIp) return { ok: false, error: 'sem-localizacao' };
      place = { ...byIp, locationSource: 'ip', approx: true };
      // bairro/cidade pelo ponto do IP (aproximado): se a reversa falhar ou
      // não trouxer bairro, fica só a cidade do IP, sem inventar bairro.
      try {
        const rev = await reversePlace(place.lat, place.lon);
        if (rev) {
          if (!place.district && rev.district) place.district = rev.district;
          if (!place.city && rev.city) place.city = rev.city;
          if (!place.region && rev.region) place.region = rev.region;
          if (!place.country && rev.country) place.country = rev.country;
        }
      } catch (e) { /* sem reversa: cidade do IP já basta */ }
      if (place.district && place.city && place.district === place.city) place.district = null;
    }
    const f = await fetchJson('https://api.open-meteo.com/v1/forecast?latitude=' + place.lat +
      '&longitude=' + place.lon +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=5', 10000);
    if (!f || !f.current) return { ok: false, error: 'sem-previsao' };
    const cur = f.current;
    const daily = [];
    if (f.daily && Array.isArray(f.daily.time)) {
      f.daily.time.forEach((date, i) => daily.push({
        date,
        minC: f.daily.temperature_2m_min ? f.daily.temperature_2m_min[i] : null,
        maxC: f.daily.temperature_2m_max ? f.daily.temperature_2m_max[i] : null,
        code: f.daily.weather_code ? f.daily.weather_code[i] : null,
        desc: WMO[f.daily.weather_code && f.daily.weather_code[i]] || null,
        rainChance: f.daily.precipitation_probability_max ? f.daily.precipitation_probability_max[i] : null
      }));
    }
    const local = place.district && place.city && place.district !== place.city
      ? place.district + ', ' + place.city
      : (place.city || place.district || null);
    const data = {
      ok: true,
      city: place.city || null, region: place.region || null, country: place.country || null,
      district: place.district || null, bairro: place.district || null,
      place: local, local,
      locationSource: place.locationSource, approx: !!place.approx,
      // coordenadas arredondadas (~1 km): o renderer não precisa de precisão
      lat: Math.round(place.lat * 100) / 100, lon: Math.round(place.lon * 100) / 100,
      tempC: cur.temperature_2m != null ? cur.temperature_2m : null,
      feelsC: cur.apparent_temperature != null ? cur.apparent_temperature : null,
      humidity: cur.relative_humidity_2m != null ? cur.relative_humidity_2m : null,
      windKmh: cur.wind_speed_10m != null ? cur.wind_speed_10m : null,
      code: cur.weather_code != null ? cur.weather_code : null,
      desc: WMO[cur.weather_code] || null,
      isDay: cur.is_day === 1,
      daily, at: Date.now(), cached: false
    };
    weatherCache.set(key, { at: Date.now(), data });
    return data;
  });

  // Notícias: RSS com imagem (media:content/enclosure/media:thumbnail/img do
  // texto) e, quando o feed não traz imagem, og:image da matéria (timeout
  // curto, em lotes, com cache). Sem imagem nenhuma, image:null e a tela
  // desenha uma capa própria — nunca uma imagem inventada de outro lugar.
  let newsCache = null;
  const ogImageCache = new Map(); // link -> { at, ttl, image }
  const attrOf = (tag, name) => {
    const m = String(tag || '').match(new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
    return m ? decodeEntities(m[1] != null ? m[1] : m[2]) : null;
  };
  function cleanImageUrl(raw, base) {
    if (!raw) return null;
    let s = decodeEntities(String(raw)).trim();
    if (!s || /^data:/i.test(s)) return null;
    if (s.startsWith('//')) s = 'https:' + s;
    try {
      const u = new URL(s, base || undefined);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (/(?:^|[/_-])(?:1x1|spacer|pixel|blank|transparent)(?:[/_.-]|$)/i.test(u.pathname)) return null;
      return u.href;
    } catch (e) { return null; }
  }
  function rssImage(block, textHtml, base) {
    // media:content: prefere medium/type de imagem e a maior largura
    let best = null, bestScore = -1;
    for (const m of String(block).matchAll(/<media:content\b[^>]*>/gi)) {
      const tag = m[0];
      const type = attrOf(tag, 'type') || '';
      const medium = attrOf(tag, 'medium') || '';
      if ((type && !/^image\//i.test(type)) || (medium && medium !== 'image')) continue;
      const url = cleanImageUrl(attrOf(tag, 'url'), base);
      if (!url) continue;
      const score = (/^image\//i.test(type) || medium === 'image' ? 100000 : 0) +
        (parseInt(attrOf(tag, 'width'), 10) || 0);
      if (score > bestScore) { bestScore = score; best = url; }
    }
    if (best) return { url: best, width: bestScore % 100000 || null };
    for (const m of String(block).matchAll(/<enclosure\b[^>]*>/gi)) {
      const type = attrOf(m[0], 'type') || '';
      const url = cleanImageUrl(attrOf(m[0], 'url'), base);
      if (url && (/^image\//i.test(type) || /\.(?:jpe?g|png|webp|gif|avif)(?:\?|$)/i.test(url))) {
        return { url, width: parseInt(attrOf(m[0], 'width'), 10) || null };
      }
    }
    for (const m of String(block).matchAll(/<media:thumbnail\b[^>]*>/gi)) {
      const url = cleanImageUrl(attrOf(m[0], 'url'), base);
      if (url) return { url, width: parseInt(attrOf(m[0], 'width'), 10) || null };
    }
    const itunes = String(block).match(/<itunes:image\b[^>]*>/i);
    if (itunes) {
      const url = cleanImageUrl(attrOf(itunes[0], 'href'), base);
      if (url) return { url, width: null };
    }
    const imgTag = String(block).match(/<image\b[^>]*>([\s\S]*?)<\/image>/i);
    if (imgTag) {
      const inner = imgTag[1].match(/<url[^>]*>([\s\S]*?)<\/url>/i);
      const url = cleanImageUrl(inner ? inner[1] : imgTag[1], base);
      if (url) return { url, width: null };
    }
    // <img> dentro da descrição/conteúdo (pode vir escapado ou em CDATA)
    const html = decodeEntities(String(textHtml || ''));
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const srcset = attrOf(m[0], 'srcset');
      const first = srcset ? srcset.split(',')[0].trim().split(/\s+/)[0] : null;
      const url = cleanImageUrl(attrOf(m[0], 'src') || attrOf(m[0], 'data-src') || first, base);
      if (url) return { url, width: parseInt(attrOf(m[0], 'width'), 10) || null };
    }
    return null;
  }
  async function ogImage(link) {
    const hit = ogImageCache.get(link);
    if (hit && Date.now() - hit.at < hit.ttl) return hit.image;
    let image = null;
    try {
      const html = await fetchText(link, 4000, 0, { maxBytes: 384 * 1024, stopAtHead: true });
      const head = html.split(/<\/head\s*>/i)[0];
      for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
        const key = (attrOf(m[0], 'property') || attrOf(m[0], 'name') || '').toLowerCase();
        if (key === 'og:image' || key === 'og:image:url' || key === 'og:image:secure_url' ||
            key === 'twitter:image' || key === 'twitter:image:src') {
          image = cleanImageUrl(attrOf(m[0], 'content'), link);
          if (image) break;
        }
      }
      if (!image) {
        const rel = head.match(/<link\b[^>]*rel\s*=\s*["']image_src["'][^>]*>/i);
        if (rel) image = cleanImageUrl(attrOf(rel[0], 'href'), link);
      }
    } catch (e) { image = null; } // matéria lenta/bloqueada: capa desenhada na tela
    if (ogImageCache.size > 200) ogImageCache.clear();
    ogImageCache.set(link, { at: Date.now(), ttl: image ? 6 * 60 * MIN : 30 * MIN, image });
    return image;
  }
  handle('feat:news', async () => {
    if (newsCache && Date.now() - newsCache.at < 30 * MIN) return { ...newsCache.data, cached: true };
    const feeds = [
      { source: 'G1 Tecnologia', url: 'https://g1.globo.com/rss/g1/tecnologia/' },
      { source: 'BBC News Brasil', url: 'https://feeds.bbci.co.uk/portuguese/rss.xml' }
    ];
    let lastError = null;
    for (const feed of feeds) {
      try {
        const xml = await fetchText(feed.url, 9000);
        const items = [];
        for (const m of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
          const block = m[1];
          const pick = tag => {
            const mm = block.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
            return mm ? decodeEntities(mm[1]) : null;
          };
          const title = stripTags(pick('title') || '');
          const link = (pick('link') || '').trim();
          if (!title || !link || !/^https?:\/\//i.test(link)) continue;
          const description = pick('description') || '';
          const content = pick('content:encoded') || '';
          const summary = (stripTags(description) || stripTags(content)).slice(0, 700) || null;
          const img = rssImage(block, description + '\n' + content, link);
          items.push({
            title, link,
            source: stripTags(pick('source') || '') || feed.source,
            date: pick('pubDate') || pick('dc:date') || null,
            summary,
            image: img ? img.url : null,
            imageWidth: img ? img.width : null
          });
          if (items.length >= 20) break;
        }
        if (!items.length) throw new Error('rss-vazio');
        // og:image pra quem ficou sem imagem — e pra quem só tem imagem
        // pequena no feed (ex.: thumbnail de 240px borra na tela cheia);
        // se o og falhar, a imagem pequena do feed continua valendo.
        const precisaOg = items
          .filter(it => !it.image || (it.imageWidth && it.imageWidth < 640)).slice(0, 18);
        for (let i = 0; i < precisaOg.length; i += 6) {
          await Promise.all(precisaOg.slice(i, i + 6).map(async it => {
            const og = await ogImage(it.link);
            if (og) { it.image = og; it.imageWidth = null; }
          }));
        }
        items.forEach(it => { it.imageUrl = it.image; });
        const data = { ok: true, source: feed.source, items, list: items, at: Date.now(), cached: false };
        newsCache = { at: Date.now(), data };
        return data;
      } catch (e) { lastError = e; }
    }
    return { ok: false, error: errMsg(lastError || 'sem-noticias') };
  });

  // ------------------------------------------------------------- backup
  // Exporta configs de todos os perfis SEM segredos: qualquer campo que pareça
  // chave/token/senha/PIN é removido recursivamente (e valor com cara de
  // token do GitHub também), mesmo que um dia a config ganhe um campo novo.
  const SECRET_KEY = /(^|[_-])(gh|key|token|pin|senha|password|passwd|secret|auth|cookie)([_-]|$)|api[_-]?key|access[_-]?token|github|gh[_-]?key/i;
  const SECRET_VALUE = /^(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,}$/;
  function stripSecrets(value) {
    if (Array.isArray(value)) return value.map(stripSecrets);
    if (!value || typeof value !== 'object') return value;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY.test(k)) continue;
      if (typeof v === 'string' && SECRET_VALUE.test(v.trim())) continue;
      out[k] = stripSecrets(v);
    }
    return out;
  }
  const BACKUP_FILES = [
    'config.json', 'perfis.json', 'tempo.json', 'estrelas.json'
  ];
  const BACKUP_OK = /^(config|perfis|tempo|estrelas)\.json$|^perfis\/[A-Za-z0-9_-]{1,64}\/(config|tempo|estrelas)\.json$/;
  function collectBackup() {
    const base = userData();
    const rels = [...BACKUP_FILES];
    try {
      for (const en of fs.readdirSync(path.join(base, 'perfis'), { withFileTypes: true })) {
        if (!en.isDirectory()) continue;
        for (const f of ['config.json', 'tempo.json', 'estrelas.json']) rels.push('perfis/' + en.name + '/' + f);
      }
    } catch (e) { /* sem perfis extras */ }
    const files = {};
    for (const rel of rels) {
      if (!BACKUP_OK.test(rel)) continue;
      const data = readJson(path.join(base, rel), undefined);
      if (data !== undefined && data && typeof data === 'object') files[rel] = stripSecrets(data);
    }
    return {
      app: 'StarkOS', kind: 'starkos-backup', version: 1,
      exportedAt: new Date().toISOString(), files
    };
  }
  handle('feat:backupExport', async () => {
    const backup = collectBackup();
    if (!Object.keys(backup.files).length) return { ok: false, error: 'nada-para-exportar' };
    const stamp = new Date().toISOString().slice(0, 10);
    const r = await showDialog('save', {
      title: 'Exportar backup do StarkOS',
      defaultPath: 'starkos-backup-' + stamp + '.json',
      filters: [{ name: 'Backup StarkOS (JSON)', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, error: 'cancelado', canceled: true };
    fs.writeFileSync(r.filePath, JSON.stringify(backup, null, 2));
    return { ok: true, path: r.filePath, files: Object.keys(backup.files) };
  });
  handle('feat:backupImport', async () => {
    const r = await showDialog('open', {
      title: 'Importar backup do StarkOS',
      properties: ['openFile'],
      filters: [{ name: 'Backup StarkOS (JSON)', extensions: ['json'] }]
    });
    const src = r && r.filePaths && r.filePaths[0];
    if (r.canceled || !src) return { ok: false, error: 'cancelado', canceled: true };
    const data = readJson(src, null);
    if (!data || data.kind !== 'starkos-backup' || !data.files || typeof data.files !== 'object') {
      return { ok: false, error: 'backup-invalido' };
    }
    const entries = Object.entries(data.files)
      .filter(([rel, v]) => BACKUP_OK.test(rel) && v && typeof v === 'object' && !Array.isArray(v));
    if (!entries.length) return { ok: false, error: 'backup-sem-configs-validas' };
    // rede de segurança: guarda o estado atual antes de sobrescrever qualquer coisa
    const base = userData();
    fs.mkdirSync(base, { recursive: true });
    const backupPath = path.join(base, 'backup-antes-importar-' + Date.now() + '.json');
    fs.writeFileSync(backupPath, JSON.stringify(collectBackup(), null, 2));
    const written = [];
    for (const [rel, v] of entries) {
      writeJsonAtomic(path.join(base, rel), stripSecrets(v)); // segredo não entra nem vindo de backup
      written.push(rel);
    }
    // quem chama decide recarregar/reiniciar pra aplicar (config já está em memória no main)
    return { ok: true, backup: backupPath, files: written, needsRestart: true };
  });

  // --------------------------------------------------------------- áudio
  // CoreAudio via C# inline no PowerShell (sem ferramenta externa, sem mexer
  // no caminho de som atual: só lê sessões/dispositivos e ajusta volume de
  // sessão quando pedido). Se o COM não responder, ok:false honesto.
  const AUDIO_CSHARP = String.raw`
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
public class MMDeviceEnumeratorComObject { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
  [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
  [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
  [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceCollection {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int Item(int index, out IMMDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams,
    [MarshalAs(UnmanagedType.IUnknown)] out object iface);
  [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
  [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetState(out int state);
}
[StructLayout(LayoutKind.Sequential)]
public struct PropertyKey { public Guid fmtid; public int pid; }
[StructLayout(LayoutKind.Sequential)]
public struct PropVariant {
  public ushort vt; public ushort r1; public ushort r2; public ushort r3;
  public IntPtr p; public IntPtr p2;
}
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPropertyStore {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int GetAt(int index, out PropertyKey key);
  [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
  [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
  [PreserveSig] int Commit();
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioSessionManager2 {
  [PreserveSig] int GetAudioSessionControl(ref Guid sessionGuid, uint streamFlags, out IAudioSessionControl control);
  [PreserveSig] int GetSimpleAudioVolume(ref Guid sessionGuid, uint streamFlags, out ISimpleAudioVolume volume);
  [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator enumerator);
  [PreserveSig] int RegisterSessionNotification(IntPtr client);
  [PreserveSig] int UnregisterSessionNotification(IntPtr client);
  [PreserveSig] int RegisterDuckNotification([MarshalAs(UnmanagedType.LPWStr)] string sessionId, IntPtr client);
  [PreserveSig] int UnregisterDuckNotification(IntPtr client);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioSessionEnumerator {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int GetSession(int index, out IAudioSessionControl control);
}
[ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioSessionControl {
  [PreserveSig] int GetState(out int state);
  [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string displayName);
  [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string displayName, ref Guid eventContext);
  [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string iconPath);
  [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string iconPath, ref Guid eventContext);
  [PreserveSig] int GetGroupingParam(out Guid groupingParam);
  [PreserveSig] int SetGroupingParam(ref Guid groupingParam, ref Guid eventContext);
  [PreserveSig] int RegisterAudioSessionNotification(IntPtr client);
  [PreserveSig] int UnregisterAudioSessionNotification(IntPtr client);
}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioSessionControl2 : IAudioSessionControl {
  [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string identifier);
  [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string identifier);
  [PreserveSig] int GetProcessId(out uint processId);
  [PreserveSig] int IsSystemSoundsSession();
  [PreserveSig] int SetDuckingPreference(bool optOut);
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ISimpleAudioVolume {
  [PreserveSig] int SetMasterVolume(float level, ref Guid eventContext);
  [PreserveSig] int GetMasterVolume(out float level);
  [PreserveSig] int SetMute(bool mute, ref Guid eventContext);
  [PreserveSig] int GetMute(out bool mute);
}
[ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPolicyConfig {
  [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, out IntPtr format);
  [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, int isDefault, out IntPtr format);
  [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
  [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr format, IntPtr mixFormat);
  [PreserveSig] int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, int isDefault, out long def, out long min);
  [PreserveSig] int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, long period);
  [PreserveSig] int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, out IntPtr mode);
  [PreserveSig] int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
  [PreserveSig] int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, ref PropertyKey key, out PropVariant value);
  [PreserveSig] int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, ref PropertyKey key, ref PropVariant value);
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string id, int visible);
}

public static class StarkAudio {
  static string Esc(string s) {
    if (s == null) return "";
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"")
            .Replace("\r", " ").Replace("\n", " ").Replace("\t", " ");
  }
  static IMMDeviceEnumerator Enumerator() {
    return (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
  }
  static IMMDevice DefaultDevice() {
    IMMDevice device;
    int hr = Enumerator().GetDefaultAudioEndpoint(0, 0, out device); // eRender, eConsole
    if (hr != 0 || device == null) throw new Exception("sem-dispositivo-padrao");
    return device;
  }
  static IAudioSessionEnumerator SessionsOf(IMMDevice device) {
    Guid iid = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
    object obj;
    int hr = device.Activate(ref iid, 23, IntPtr.Zero, out obj); // CLSCTX_ALL
    if (hr != 0 || obj == null) throw new Exception("sem-session-manager");
    IAudioSessionEnumerator sessions;
    hr = ((IAudioSessionManager2)obj).GetSessionEnumerator(out sessions);
    if (hr != 0 || sessions == null) throw new Exception("sem-sessoes");
    return sessions;
  }
  public static string Sessions() {
    IAudioSessionEnumerator sessions = SessionsOf(DefaultDevice());
    int count; sessions.GetCount(out count);
    StringBuilder sb = new StringBuilder("[");
    bool first = true;
    for (int i = 0; i < count; i++) {
      IAudioSessionControl control;
      if (sessions.GetSession(i, out control) != 0 || control == null) continue;
      IAudioSessionControl2 control2 = control as IAudioSessionControl2;
      if (control2 == null) continue;
      uint pid = 0; control2.GetProcessId(out pid);
      int state = 0; control.GetState(out state);
      string display = null; control.GetDisplayName(out display);
      string proc = null;
      if (pid > 0) { try { proc = Process.GetProcessById((int)pid).ProcessName; } catch { } }
      float volume = -1; bool muted = false;
      ISimpleAudioVolume simple = control as ISimpleAudioVolume;
      if (simple != null) { simple.GetMasterVolume(out volume); simple.GetMute(out muted); }
      string name = !string.IsNullOrEmpty(display) && !display.StartsWith("@") ? display : proc;
      if (control2.IsSystemSoundsSession() == 0) name = "Sons do sistema";
      if (!first) sb.Append(",");
      first = false;
      sb.Append("{\"pid\":").Append(pid)
        .Append(",\"name\":\"").Append(Esc(name)).Append("\"")
        .Append(",\"process\":\"").Append(Esc(proc)).Append("\"")
        .Append(",\"volume\":").Append(volume < 0 ? "null" : volume.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture))
        .Append(",\"muted\":").Append(muted ? "true" : "false")
        .Append(",\"state\":").Append(state).Append("}");
    }
    return sb.Append("]").ToString();
  }
  public static bool SetVolume(int pid, double level) {
    IAudioSessionEnumerator sessions = SessionsOf(DefaultDevice());
    int count; sessions.GetCount(out count);
    Guid ctx = Guid.Empty;
    for (int i = 0; i < count; i++) {
      IAudioSessionControl control;
      if (sessions.GetSession(i, out control) != 0 || control == null) continue;
      IAudioSessionControl2 control2 = control as IAudioSessionControl2;
      if (control2 == null) continue;
      uint p = 0; control2.GetProcessId(out p);
      if ((int)p != pid) continue;
      ISimpleAudioVolume simple = control as ISimpleAudioVolume;
      if (simple == null) return false;
      int hr = simple.SetMasterVolume((float)level, ref ctx);
      if (hr == 0 && level > 0) simple.SetMute(false, ref ctx);
      return hr == 0;
    }
    return false;
  }
  static string FriendlyName(IMMDevice device) {
    try {
      IPropertyStore store;
      if (device.OpenPropertyStore(0, out store) != 0 || store == null) return null;
      PropertyKey key = new PropertyKey();
      key.fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"); // PKEY_Device_FriendlyName
      key.pid = 14;
      PropVariant value;
      if (store.GetValue(ref key, out value) != 0) return null;
      if (value.vt == 31 && value.p != IntPtr.Zero) return Marshal.PtrToStringUni(value.p); // VT_LPWSTR
    } catch { }
    return null;
  }
  public static string Devices() {
    IMMDeviceEnumerator enumerator = Enumerator();
    string defaultId = null;
    try { IMMDevice def = DefaultDevice(); def.GetId(out defaultId); } catch { }
    IMMDeviceCollection collection;
    int hr = enumerator.EnumAudioEndpoints(0, 1, out collection); // eRender, DEVICE_STATE_ACTIVE
    if (hr != 0 || collection == null) throw new Exception("sem-dispositivos");
    int count; collection.GetCount(out count);
    StringBuilder sb = new StringBuilder("[");
    bool first = true;
    for (int i = 0; i < count; i++) {
      IMMDevice device;
      if (collection.Item(i, out device) != 0 || device == null) continue;
      string id = null; device.GetId(out id);
      if (string.IsNullOrEmpty(id)) continue;
      if (!first) sb.Append(",");
      first = false;
      sb.Append("{\"id\":\"").Append(Esc(id)).Append("\"")
        .Append(",\"name\":\"").Append(Esc(FriendlyName(device))).Append("\"")
        .Append(",\"isDefault\":").Append(id == defaultId ? "true" : "false").Append("}");
    }
    return sb.Append("]").ToString();
  }
  public static bool SetDefault(string id) {
    Type type = Type.GetTypeFromCLSID(new Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")); // PolicyConfigClient
    IPolicyConfig policy = (IPolicyConfig)Activator.CreateInstance(type);
    bool ok = policy.SetDefaultEndpoint(id, 0) == 0; // eConsole
    policy.SetDefaultEndpoint(id, 1);                // eMultimedia
    policy.SetDefaultEndpoint(id, 2);                // eCommunications
    return ok;
  }
}`;
  const audioPs = call => [
    '$ErrorActionPreference="Stop"',
    "$code = @'",
    AUDIO_CSHARP,
    "'@",
    'Add-Type -TypeDefinition $code -Language CSharp',
    call
  ].join('\n');

  handle('feat:audioSessions', async () => {
    if (!IS_WIN) return { ok: false, error: 'so-windows', sessions: [] };
    const r = await powershell(audioPs('[StarkAudio]::Sessions()'), 25000);
    const j = lastJson(r.stdout);
    if (!Array.isArray(j)) return { ok: false, error: r.error || 'sem-resposta', sessions: [] };
    const states = ['inactive', 'active', 'expired'];
    return {
      ok: true,
      sessions: j.map(s => ({
        pid: +s.pid || 0,
        name: s.name || s.process || null,
        process: s.process || null,
        volume: typeof s.volume === 'number' ? clamp01(s.volume) : null,
        muted: !!s.muted,
        state: states[s.state] || null
      }))
    };
  });
  handle('feat:audioSet', async (event, arg) => {
    if (!IS_WIN) return { ok: false, error: 'so-windows' };
    const pid = Math.floor(Number(arg && arg.pid));
    let volume = Number(arg && arg.volume);
    if (!pid || pid <= 0 || !Number.isFinite(volume)) return { ok: false, error: 'argumentos-invalidos' };
    if (volume > 1) volume = volume / 100; // aceita 0-1 ou 0-100
    volume = clamp01(volume);
    const r = await powershell(audioPs(
      '[pscustomobject]@{ ok=[StarkAudio]::SetVolume(' + pid + ', ' + volume.toFixed(4) + ') } | ConvertTo-Json -Compress'), 25000);
    const j = lastJson(r.stdout);
    if (!j) return { ok: false, error: r.error || 'sem-resposta' };
    return j.ok ? { ok: true, pid, volume } : { ok: false, reason: 'sessao-nao-encontrada', pid };
  });
  handle('feat:audioDevices', async () => {
    if (!IS_WIN) return { ok: false, error: 'so-windows', devices: [] };
    const r = await powershell(audioPs('[StarkAudio]::Devices()'), 25000);
    const j = lastJson(r.stdout);
    if (Array.isArray(j) && j.length) {
      return { ok: true, devices: j.map(d => ({ id: d.id, name: d.name || null, isDefault: !!d.isDefault })) };
    }
    // fallback: PnP (nome/id reais, mas sem saber qual é o padrão)
    const fb = await powershell([
      '$ErrorActionPreference="SilentlyContinue"',
      '@(Get-PnpDevice -Class AudioEndpoint -Status OK | ForEach-Object {',
      '  [pscustomobject]@{ id=$_.InstanceId; name=$_.FriendlyName; isDefault=$false } }) | ConvertTo-Json -Compress'
    ].join('\n'), 20000);
    const fj = lastJson(fb.stdout);
    const list = Array.isArray(fj) ? fj : (fj && fj.id ? [fj] : []);
    if (list.length) return { ok: true, devices: list, defaultUnknown: true };
    return { ok: false, error: r.error || 'sem-dispositivos', devices: [] };
  });
  handle('feat:audioDeviceSet', async (event, idArg) => {
    if (!IS_WIN) return { ok: false, error: 'so-windows' };
    let id = String((idArg && typeof idArg === 'object' ? idArg.id : idArg) || '').trim();
    // id do PnP (SWD\MMDEVAPI\{0.0.0.00000000}.{guid}) -> id do endpoint CoreAudio
    const embedded = id.match(/\{0\.0\.0\.00000000\}\.\{[0-9a-fA-F-]{36}\}/);
    if (embedded) id = embedded[0];
    else {
      const guid = id.match(/\{[0-9a-fA-F-]{36}\}/);
      if (guid && /MMDEVAPI/i.test(id)) id = '{0.0.0.00000000}.' + guid[0];
    }
    if (!/^\{0\.0\.0\.00000000\}\.\{[0-9a-fA-F-]{36}\}$/.test(id)) {
      return { ok: false, reason: 'id-invalido' };
    }
    const r = await powershell(audioPs(
      '[pscustomobject]@{ ok=[StarkAudio]::SetDefault("' + id + '") } | ConvertTo-Json -Compress'), 25000);
    const j = lastJson(r.stdout);
    if (j && j.ok) return { ok: true, id };
    // sem ferramenta externa não há outro caminho suportado: não finge que trocou
    return { ok: false, reason: 'sem-ferramenta-externa', error: r.error || undefined, id };
  });

  // ------------------------------------------------- Steam: verificar/atualizar
  handle('feat:steamVerify', async (event, appidArg) => {
    const appid = appidOf(appidArg);
    if (!appid) return { ok: false, error: 'appid-invalido' };
    if (!shell || !shell.openExternal) return { ok: false, error: 'sem-shell' };
    await shell.openExternal('steam://validate/' + appid);
    return { ok: true, appid };
  });
  handle('feat:steamUpdateCheck', async (event, appids) => {
    const ids = [...new Set((Array.isArray(appids) ? appids : [appids]).map(appidOf).filter(Boolean))].slice(0, 200);
    const root = await steamRoot();
    if (!root) return { ok: false, reason: 'steam-nao-encontrada', list: [], pending: [] };
    const list = [];
    for (const appid of ids) {
      const man = await readAppManifest(appid);
      if (!man) { // sem manifest: não dá pra afirmar nada sobre atualização
        list.push({ appid, installed: false, stateFlags: null, bytesToDownload: null, bytesDownloaded: null, updatePending: null });
        continue;
      }
      const flags = man.stateFlags || 0;
      const downloading = man.bytesToDownload != null && man.bytesDownloaded != null
        && man.bytesToDownload > man.bytesDownloaded;
      // StateFlags: 2=update required, 256=update running, 512=update paused, 1024=update started
      const updatePending = !!(flags & 2) || !!(flags & 256) || !!(flags & 512) || !!(flags & 1024) || downloading;
      list.push({
        appid, name: man.name || null, installed: !!(flags & 4),
        stateFlags: man.stateFlags, bytesToDownload: man.bytesToDownload,
        bytesDownloaded: man.bytesDownloaded, updatePending
      });
    }
    return { ok: true, list, pending: list.filter(x => x.updatePending).map(x => x.appid) };
  });

  // ------------------------------------------------------- controle (pad)
  // Vibração e luz são do renderer (Gamepad vibrationActuator / o que o
  // navegador expuser). O ajudante não tem comando conhecido pra isso e
  // inventar um comando aqui só quebraria o comportamento que já funciona.
  handle('feat:padVibrate', async () => ({ ok: false, reason: 'vibracao-no-renderer' }));
  handle('feat:padLight', async () => ({ ok: false, reason: 'luz-no-renderer' }));

  log('features-main: ' + channels.length + ' IPCs feat:* registrados');
  return { ok: true, channels };
};
