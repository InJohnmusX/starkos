'use strict';
/*
 * StarkOS 1.40.3 — backup automático de saves/configurações dos emuladores.
 *
 * Segurança por desenho:
 *  - só COPIA; nunca apaga nem move save original;
 *  - nunca copia ROM nem BIOS (extensões e pastas bloqueadas);
 *  - snapshot em pasta temporária e renomeia no fim (backup pela metade não
 *    aparece como válido); arquivo sem mudança vira hardlink do backup
 *    anterior quando o Windows deixa, senão cópia normal;
 *  - mantém no máximo MAX_COPIAS snapshots e MAX_BYTES no total, apagando
 *    só snapshots antigos dentro da própria pasta Backups (nunca o último);
 *  - restaurar exige confirmação explícita da tela e faz backup do estado
 *    atual antes; restauração copia por cima, sem apagar arquivo extra.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MAX_COPIAS = 7;
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const INTERVALO_MS = 6 * 60 * 60 * 1000;
// ROM/BIOS nunca entram: nem por extensão, nem por pasta com esse nome.
const EXT_PROIBIDA = new Set([
  '.iso', '.chd', '.cso', '.pbp', '.xci', '.nsp', '.wbfs', '.wad', '.rvz', '.gcm', '.gcz',
  '.wua', '.wud', '.wux', '.xex', '.nes', '.fds', '.smc', '.sfc', '.swc', '.gb', '.gbc',
  '.gba', '.nds', '.3ds', '.cia', '.n64', '.z64', '.v64', '.md', '.gen', '.bin', '.cue',
  '.img', '.rom', '.elf', '.exe', '.dll', '.zip', '.7z', '.rar'
]);
const PASTA_PROIBIDA = /^(bios|roms?|jogos|games|isos?)$/i;
// Dentro de AppData\Local\Emuladores\<nome>, só pastas de save/config.
const PASTA_SAVE_CONFIG = /^(saves?|save|states?|savestates?|statesaves?|memcards?|memory ?cards?|config|configs|inis?|user|memstick|playlists?|savedata|ppsspp_state|system|gc|wii|cheats?)$/i;
const EXT_CONFIG = new Set(['.ini', '.cfg', '.json', '.toml', '.xml', '.yaml', '.yml', '.conf', '.txt']);

const dentroDe = (filho, pai) => {
  const rel = path.relative(path.resolve(pai), path.resolve(filho));
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};
const proibido = rel => rel.split(/[\\/]/).some(parte => PASTA_PROIBIDA.test(parte)) ||
  EXT_PROIBIDA.has(path.extname(rel).toLowerCase());

function hashArquivo(file) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', d => h.update(d));
    s.on('end', () => res(h.digest('hex')));
    s.on('error', rej);
  });
}
const tick = () => new Promise(r => setImmediate(r));

// Lista arquivos de uma raiz sem seguir link simbólico e sem sair dela.
async function listar(raiz, filtro) {
  const out = [];
  if (!raiz || !fs.existsSync(raiz)) return out;
  const pilha = [{ dir: raiz, rel: '' }];
  while (pilha.length) {
    const { dir, rel } = pilha.pop();
    let itens = [];
    try { itens = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { continue; }
    for (const it of itens) {
      const relFilho = rel ? rel + '/' + it.name : it.name;
      if (proibido(relFilho)) continue;
      const abs = path.join(dir, it.name);
      if (it.isSymbolicLink()) continue;
      if (it.isDirectory()) { pilha.push({ dir: abs, rel: relFilho }); continue; }
      if (!it.isFile()) continue;
      if (filtro && !filtro(relFilho)) continue;
      try {
        const st = await fs.promises.stat(abs);
        out.push({ abs, rel: relFilho, bytes: st.size, mtimeMs: Math.round(st.mtimeMs) });
      } catch (e) {}
      if (out.length % 200 === 0) await tick(); // não trava a home
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

// Fontes conhecidas: saves organizados + configs/saves dos emuladores portáteis.
function fontesPadrao(home) {
  const docs = path.join(home, 'Documents', 'Jogos StarkOS');
  const fontes = [{ rotulo: 'saves', raiz: path.join(docs, 'Saves') }];
  const emuRaiz = path.join(home, 'AppData', 'Local', 'Emuladores');
  try {
    for (const nome of fs.readdirSync(emuRaiz)) {
      const raiz = path.join(emuRaiz, nome);
      try { if (!fs.statSync(raiz).isDirectory()) continue; } catch (e) { continue; }
      fontes.push({
        rotulo: 'emulador-' + nome.replace(/[^\w.-]+/g, '-'),
        raiz,
        filtro: rel => {
          const partes = rel.split('/');
          if (partes.length === 1) return EXT_CONFIG.has(path.extname(rel).toLowerCase());
          if (/^system\//i.test(rel)) return false; // RetroArch system/ = BIOS, fora do backup
          return partes.slice(0, -1).some(p => PASTA_SAVE_CONFIG.test(p));
        }
      });
    }
  } catch (e) {}
  return fontes;
}

module.exports = function savesMain(ctx) {
  ctx = ctx || {};
  const app = ctx.app || require('electron').app;
  const ipcMain = ctx.ipcMain || require('electron').ipcMain;
  const shell = ctx.shell || require('electron').shell;
  const log = ctx.log || (() => {});
  const home = ctx.home || os.homedir();
  const docsJogos = ctx.docsJogos || path.join(home, 'Documents', 'Jogos StarkOS');
  const pastaBackups = ctx.pastaBackups || path.join(docsJogos, 'Backups');
  const fontes = ctx.fontes || null; // testes injetam fontes próprias
  const ligado = () => {
    try { const c = ctx.cfgRead ? ctx.cfgRead() : null; return !c || c.backupSaves !== false; }
    catch (e) { return true; }
  };
  let rodando = null;
  let ultimo = null;

  const lerManifesto = dir => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifesto.json'), 'utf8')); }
    catch (e) { return null; }
  };
  function listarBackups() {
    let nomes = [];
    try { nomes = fs.readdirSync(pastaBackups); } catch (e) { return []; }
    return nomes
      .filter(n => /^backup-\d{4}-\d{2}-\d{2}T[\d-]+$/.test(n)) // inclui milissegundos e sufixo anti-colisão
      .sort().reverse()
      .map(nome => {
        const dir = path.join(pastaBackups, nome);
        const m = lerManifesto(dir);
        return m ? { id: nome, dir, em: m.em, arquivos: (m.arquivos || []).length, bytes: m.bytes || 0 } : null;
      })
      .filter(Boolean);
  }
  async function status() {
    const lista = listarBackups();
    return {
      ligado: ligado(),
      pasta: pastaBackups,
      ultimo: ultimo || (lista[0] ? { em: lista[0].em, arquivos: lista[0].arquivos, bytes: lista[0].bytes } : null),
      copias: lista.length,
      bytesTotal: lista.reduce((s, b) => s + b.bytes, 0),
      backups: lista.map(({ id, em, arquivos, bytes }) => ({ id, em, arquivos, bytes }))
    };
  }

  async function podar() {
    const lista = listarBackups(); // mais novo primeiro
    let total = lista.reduce((s, b) => s + b.bytes, 0);
    for (let i = lista.length - 1; i >= 1; i--) { // nunca apaga o mais novo (índice 0)
      if (lista.length - (lista.length - 1 - i) <= MAX_COPIAS && total <= MAX_BYTES) break;
      const alvo = lista[i];
      if (!dentroDe(alvo.dir, pastaBackups) || alvo.dir === pastaBackups) continue;
      try {
        await fs.promises.rm(alvo.dir, { recursive: true, force: true });
        total -= alvo.bytes;
        log('backup de saves: cópia antiga removida (' + alvo.id + ')');
      } catch (e) { log('backup de saves: não deu pra podar ' + alvo.id + ': ' + e.message); }
    }
  }

  async function fazerBackup(motivo) {
    if (rodando) return rodando;
    rodando = (async () => {
      const listaFontes = fontes || fontesPadrao(home);
      const anterior = listarBackups()[0] || null;
      const manifestoAnterior = anterior ? lerManifesto(anterior.dir) : null;
      const antesPorChave = new Map((manifestoAnterior && manifestoAnterior.arquivos || [])
        .map(a => [a.fonte + '|' + a.rel, a]));
      const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23);
      let id = 'backup-' + carimbo;
      let destino = path.join(pastaBackups, id);
      for (let n = 2; fs.existsSync(destino); n++) { // nunca sobrescreve snapshot existente
        id = 'backup-' + carimbo + '-' + n;
        destino = path.join(pastaBackups, id);
      }
      const tmp = path.join(pastaBackups, '.tmp-' + carimbo + '-' + process.pid);
      const arquivos = [];
      let bytes = 0, copiados = 0, reaproveitados = 0;
      try {
        await fs.promises.mkdir(tmp, { recursive: true });
        for (const fonte of listaFontes) {
          const itens = await listar(fonte.raiz, fonte.filtro);
          for (const item of itens) {
            if (proibido(item.rel)) continue;
            const relDestino = fonte.rotulo + '/' + item.rel;
            const alvo = path.join(tmp, relDestino);
            if (!dentroDe(alvo, tmp)) continue;
            await fs.promises.mkdir(path.dirname(alvo), { recursive: true });
            const antes = antesPorChave.get(fonte.rotulo + '|' + item.rel);
            let hash = null;
            if (antes && antes.bytes === item.bytes && antes.mtimeMs === item.mtimeMs && anterior) {
              // sem mudança: hardlink do snapshot anterior (mesmo disco), senão cópia
              const origemAnterior = path.join(anterior.dir, relDestino);
              try { await fs.promises.link(origemAnterior, alvo); hash = antes.hash; reaproveitados++; }
              catch (e) { /* cai pra cópia abaixo */ }
            }
            if (!hash) {
              await fs.promises.copyFile(item.abs, alvo);
              hash = await hashArquivo(alvo);
              copiados++;
            }
            arquivos.push({ fonte: fonte.rotulo, raiz: fonte.raiz, rel: item.rel, bytes: item.bytes, mtimeMs: item.mtimeMs, hash });
            bytes += item.bytes;
            if (arquivos.length % 100 === 0) await tick();
          }
        }
        if (!copiados && anterior && (motivo || 'automático') === 'automático') {
          const idadeH = (Date.now() - new Date((manifestoAnterior && manifestoAnterior.em) || 0)) / 3600000;
          if (idadeH < 24) {
            await fs.promises.rm(tmp, { recursive: true, force: true });
            log('backup de saves: nada mudou e o último tem menos de 24 h; sem snapshot novo');
            ultimo = { em: manifestoAnterior.em, arquivos: arquivos.length, bytes };
            return { ok: true, id: anterior.id, semMudanca: true, ...ultimo };
          }
        }
        const manifesto = { versao: 1, em: new Date().toISOString(), motivo: motivo || 'automático', arquivos, bytes };
        await fs.promises.writeFile(path.join(tmp, 'manifesto.json'), JSON.stringify(manifesto, null, 2));
        await fs.promises.rename(tmp, destino);
        ultimo = { em: manifesto.em, arquivos: arquivos.length, bytes };
        log('backup de saves pronto: ' + arquivos.length + ' arquivo(s), ' + copiados + ' copiado(s), ' + reaproveitados + ' reaproveitado(s)');
        await podar();
        return { ok: true, id, ...ultimo };
      } catch (e) {
        try { await fs.promises.rm(tmp, { recursive: true, force: true }); } catch (err) {}
        log('backup de saves falhou: ' + e.message);
        return { ok: false, erro: e.message };
      } finally { rodando = null; }
    })();
    return rodando;
  }

  // Restaurar: só com confirmação explícita; backup do estado atual antes;
  // copia por cima e nunca apaga arquivo que só existe no original.
  async function restaurar(id, confirmado) {
    if (!confirmado) return { ok: false, erro: 'precisa confirmar' };
    const alvo = listarBackups().find(b => b.id === id);
    if (!alvo) return { ok: false, erro: 'backup não encontrado' };
    const manifesto = lerManifesto(alvo.dir);
    if (!manifesto) return { ok: false, erro: 'manifesto ilegível' };
    const antes = await fazerBackup('antes de restaurar ' + id);
    if (!antes.ok) return { ok: false, erro: 'não deu pra guardar o estado atual antes: ' + antes.erro };
    let restaurados = 0;
    for (const a of manifesto.arquivos || []) {
      if (proibido(a.rel)) continue;
      const origem = path.join(alvo.dir, a.fonte, a.rel);
      const destino = path.join(a.raiz, a.rel);
      if (!dentroDe(origem, alvo.dir) || !dentroDe(destino, a.raiz)) continue;
      try {
        await fs.promises.mkdir(path.dirname(destino), { recursive: true });
        await fs.promises.copyFile(origem, destino);
        restaurados++;
      } catch (e) { log('restaurar save falhou (' + a.rel + '): ' + e.message); }
      if (restaurados % 100 === 0) await tick();
    }
    log('saves restaurados de ' + id + ': ' + restaurados + ' arquivo(s)');
    return { ok: true, restaurados, backupAntes: antes.id };
  }

  let timer = null;
  function start() {
    if (timer) return;
    const agenda = () => {
      if (ligado()) fazerBackup('automático').catch(() => {});
      timer = setTimeout(agenda, INTERVALO_MS);
      if (timer.unref) timer.unref();
    };
    timer = setTimeout(agenda, ctx.primeiroMs == null ? 20000 : ctx.primeiroMs);
    if (timer.unref) timer.unref();
  }

  ipcMain.handle('saves:status', () => status());
  ipcMain.handle('saves:backup', () => fazerBackup('manual'));
  ipcMain.handle('saves:restore', (e, id, confirmado) => restaurar(String(id || ''), confirmado === true));
  ipcMain.handle('saves:open', async () => {
    try { await fs.promises.mkdir(pastaBackups, { recursive: true }); } catch (e) {}
    const r = await shell.openPath(pastaBackups);
    return !r;
  });

  return { start, status, fazerBackup, restaurar, listarBackups, pastaBackups, MAX_COPIAS, MAX_BYTES };
};
module.exports._test = { proibido, dentroDe, listar, fontesPadrao, EXT_PROIBIDA };
