'use strict';
/*
 * Fase 3 (mão perfil/ajustes): Galeria + plano de fundo + backup de
 * saves + armazenamento + estado do acesso remoto.
 *
 * Galeria = fotos/vídeos/GIFs das pastas do StarkOS neste PC:
 *   <dados>/galeria (baixados com Start no Navegador, capturas),
 *   ~/Pictures/StarkOS, ~/Videos/StarkOS (capturas/replays).
 * Start no Navegador baixa para cá pela ação "baixar" (URL http(s)
 * ou arquivo local de mídia) — contrato p/ a mão do navegador.
 * Remover NÃO apaga de vez: move p/ <dados>/lixeira-galeria.
 * Plano de fundo só aceita arquivo de dentro da Galeria (validado
 * aqui; caminho solto da tela nunca vira papel de parede).
 * Backup de saves copia as pastas de saves conhecidas com data
 * para <dados>/backups-saves — cópia, nunca move/apaga o original.
 * Acesso remoto: só o ESTADO, e só em Ajustes (sem badge na home/
 * Guide). Nesta fase ele fica desligado de verdade: ligar exige a
 * decisão de segurança do João (aviso visível/desligado por padrão)
 * e o ajudante; nada aqui finge conexão.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const EXT_IMAGEM = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
const EXT_VIDEO = new Set(['.mp4', '.webm', '.mov', '.mkv']);
const MAX_IMAGEM = 25 * 1024 * 1024;
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_ITENS = 500;

function tipoDe(arquivo) {
  const ext = path.extname(String(arquivo || '')).toLowerCase();
  if (EXT_IMAGEM.has(ext)) return 'imagem';
  if (EXT_VIDEO.has(ext)) return 'video';
  return null;
}

function dentroDe(alvo, raizes) {
  let real;
  try { real = fs.realpathSync(alvo); } catch (e) { return null; }
  for (const raiz of raizes || []) {
    if (!raiz) continue;
    let raizReal;
    try { raizReal = fs.realpathSync(raiz); } catch (e) { raizReal = path.resolve(raiz); }
    const rel = path.relative(raizReal, real);
    if (rel === '' || (!rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))) {
      return real;
    }
  }
  return null;
}

function nomeSeguro(nome, ext) {
  const base = String(nome || 'midia')
    .replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
    .slice(0, 80) || 'midia';
  return base.toLowerCase().endsWith(ext) ? base : base + ext;
}

class Galeria {
  /* deps: pastaDados, pastasGaleria?, pastasSaves?, casa?,
   * fetchMidia?(url)->Response, agora?()->Date */
  constructor(deps = {}) {
    this.deps = deps;
    this.pastaDados = deps.pastaDados || path.join(os.tmpdir(), 'starkos-novo');
    const casa = deps.casa || os.homedir();
    this.pastaBaixados = path.join(this.pastaDados, 'galeria');
    this.pastas = deps.pastasGaleria || [
      this.pastaBaixados,
      path.join(casa, 'Pictures', 'StarkOS'),
      path.join(casa, 'Videos', 'StarkOS'),
      path.join(this.pastaDados, 'capturas'),
    ];
    this.pastasSaves = deps.pastasSaves || [
      path.join(casa, 'Documents', 'My Games'),
      path.join(casa, 'Saved Games'),
      path.join(casa, 'Documents', 'StarkOS', 'Saves'),
    ];
  }

  listar() {
    const itens = [];
    const vistos = new Set();
    const varrer = (pasta, profundidade) => {
      let entradas;
      try { entradas = fs.readdirSync(pasta, { withFileTypes: true }); }
      catch (e) { return; }
      for (const e of entradas) {
        const caminho = path.join(pasta, e.name);
        if (e.isDirectory() && profundidade < 2) { varrer(caminho, profundidade + 1); continue; }
        if (!e.isFile()) continue;
        const tipo = tipoDe(e.name);
        if (!tipo || vistos.has(caminho)) continue;
        let st;
        try { st = fs.statSync(caminho); } catch (err) { continue; }
        vistos.add(caminho);
        itens.push({
          nome: e.name, caminho, tipo,
          quando: Math.floor(st.mtimeMs / 1000), tamanho: st.size,
        });
      }
    };
    for (const pasta of this.pastas) varrer(pasta, 0);
    itens.sort((a, b) => b.quando - a.quando);
    return { ok: true, itens: itens.slice(0, MAX_ITENS), total: itens.length };
  }

  /* Arquivo válido p/ plano de fundo: mídia dentro da Galeria. */
  validarPlanoFundo(tipo, caminho) {
    if (tipo === 'nenhum') return { ok: true, papel: null };
    const real = dentroDe(String(caminho || ''), this.pastas);
    if (!real || !tipoDe(real)) {
      return { ok: false, erro: 'esse arquivo não está na Galeria. Baixe com Start no Navegador ou use uma captura.' };
    }
    const tipoReal = tipoDe(real) === 'video' ? 'video' : 'foto';
    return { ok: true, papel: { tipo: tipoReal, caminho: real } };
  }

  async acao(corpo = {}) {
    const acao = String(corpo.acao || '');
    if (acao === 'remover') return this.remover(corpo.caminho);
    if (acao === 'baixar') return this.baixar(corpo);
    return { ok: false, erro: 'ação de galeria desconhecida: ' + (acao || '(vazia)') };
  }

  remover(caminho) {
    const real = dentroDe(String(caminho || ''), this.pastas);
    if (!real || !tipoDe(real)) {
      return { ok: false, erro: 'esse item não está na Galeria.' };
    }
    try {
      const lixeira = path.join(this.pastaDados, 'lixeira-galeria');
      fs.mkdirSync(lixeira, { recursive: true });
      const destino = path.join(lixeira,
        Date.now() + '-' + path.basename(real));
      fs.renameSync(real, destino);
      return { ok: true, removido: path.basename(real),
        aviso: 'Movido para a lixeira da Galeria (dá para recuperar).',
        ...this.listar() };
    } catch (e) {
      return { ok: false, erro: 'não consegui remover agora: ' + e.message };
    }
  }

  /* Start no Navegador: baixa foto/vídeo/GIF para a Galeria.
   * Aceita {url} http(s) ou {caminho} local de mídia (cópia). */
  async baixar(corpo = {}) {
    try {
      fs.mkdirSync(this.pastaBaixados, { recursive: true });
      let buf = null; let nome = String(corpo.nome || '');
      let ext = '';
      if (corpo.url && /^data:/i.test(String(corpo.url))) {
        // Foto/vídeo embutido na página (Start no Navegador, Fase 3
        // integrada): só mídia, com o mesmo teto de tamanho abaixo.
        const m = String(corpo.url).match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
        if (!m) return { ok: false, erro: 'mídia embutida inválida.' };
        const mime = String(m[1] || '').toLowerCase();
        ext = mime.includes('png') ? '.png'
          : mime.includes('gif') ? '.gif'
          : mime.includes('webp') ? '.webp'
          : mime.includes('mp4') ? '.mp4'
          : mime.includes('webm') ? '.webm'
          : mime.startsWith('image/') ? '.jpg' : '';
        if (!ext) return { ok: false, erro: 'isso não é foto, vídeo nem GIF.' };
        buf = m[2] ? Buffer.from(m[3], 'base64')
          : Buffer.from(decodeURIComponent(m[3]), 'utf8');
        if (!nome) nome = 'midia' + ext;
      } else if (corpo.url) {
        const u = new URL(String(corpo.url));
        if (!/^https?:$/.test(u.protocol) || u.username || u.password) {
          return { ok: false, erro: 'só baixo foto/vídeo de endereço http(s).' };
        }
        ext = path.extname(u.pathname).toLowerCase();
        if (!nome) nome = decodeURIComponent(path.basename(u.pathname));
        const buscar = this.deps.fetchMidia || ((...a) => fetch(...a));
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), 60000);
        let resp;
        try { resp = await buscar(u.href, { signal: ctl.signal }); }
        finally { clearTimeout(tm); }
        if (!resp || !resp.ok) return { ok: false, erro: 'o site não entregou o arquivo.' };
        const tipoHttp = String(resp.headers.get('content-type') || '');
        if (!EXT_IMAGEM.has(ext) && !EXT_VIDEO.has(ext)) {
          ext = tipoHttp.includes('png') ? '.png'
            : tipoHttp.includes('gif') ? '.gif'
            : tipoHttp.includes('webp') ? '.webp'
            : tipoHttp.includes('mp4') ? '.mp4'
            : tipoHttp.includes('webm') ? '.webm'
            : tipoHttp.startsWith('image/') ? '.jpg' : '';
        }
        if (!ext) return { ok: false, erro: 'isso não é foto, vídeo nem GIF.' };
        buf = Buffer.from(await resp.arrayBuffer());
      } else if (corpo.caminho) {
        const origem = String(corpo.caminho);
        ext = path.extname(origem).toLowerCase();
        if (!tipoDe(origem) || !path.isAbsolute(origem)) {
          return { ok: false, erro: 'arquivo de mídia inválido.' };
        }
        if (!nome) nome = path.basename(origem);
        buf = fs.readFileSync(origem);
      } else {
        return { ok: false, erro: 'nada para baixar.' };
      }
      const limite = EXT_VIDEO.has(ext) ? MAX_VIDEO : MAX_IMAGEM;
      if (!buf.length || buf.length > limite) {
        return { ok: false, erro: 'arquivo grande demais para a Galeria.' };
      }
      let destino = path.join(this.pastaBaixados, nomeSeguro(nome, ext));
      if (fs.existsSync(destino)) {
        destino = path.join(this.pastaBaixados,
          Date.now() + '-' + nomeSeguro(nome, ext));
      }
      fs.writeFileSync(destino, buf);
      return { ok: true, item: { nome: path.basename(destino),
        caminho: destino, tipo: tipoDe(destino),
        quando: Math.floor(Date.now() / 1000), tamanho: buf.length },
        ...this.listar() };
    } catch (e) {
      return { ok: false, erro: 'não consegui baixar para a Galeria: ' + e.message };
    }
  }

  /* Backup de saves: cópia com data, original intocado. */
  backupSaves() {
    const origens = this.pastasSaves.filter(p => {
      try { return fs.statSync(p).isDirectory(); } catch (e) { return false; }
    });
    if (!origens.length) {
      return { ok: false, erro: 'nenhuma pasta de saves conhecida encontrada neste PC ainda. Nada foi copiado.' };
    }
    const agora = this.deps.agora ? this.deps.agora() : new Date();
    const carimbo = agora.toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const destino = path.join(this.pastaDados, 'backups-saves',
      'backup-' + carimbo);
    let arquivos = 0; let bytes = 0; const avisos = [];
    const copiar = (de, para) => {
      let entradas;
      try { entradas = fs.readdirSync(de, { withFileTypes: true }); }
      catch (e) { avisos.push(path.basename(de)); return; }
      fs.mkdirSync(para, { recursive: true });
      for (const e of entradas) {
        const origem = path.join(de, e.name);
        const alvo = path.join(para, e.name);
        try {
          if (e.isDirectory()) copiar(origem, alvo);
          else if (e.isFile()) {
            fs.copyFileSync(origem, alvo);
            arquivos += 1; bytes += fs.statSync(alvo).size;
          }
        } catch (err) { avisos.push(e.name); }
      }
    };
    for (const origem of origens) {
      copiar(origem, path.join(destino, path.basename(origem)));
    }
    if (!arquivos) {
      return { ok: false, erro: 'as pastas de saves estão vazias. Nada foi copiado.' };
    }
    return { ok: true, arquivo: destino, onde: 'backups-saves',
      arquivos, bytes,
      aviso: avisos.length
        ? avisos.length + ' arquivo(s) não copiaram (em uso?). O resto está salvo.'
        : '' };
  }

  tamanhoPasta(pasta) {
    let total = 0;
    const varrer = p => {
      let entradas;
      try { entradas = fs.readdirSync(p, { withFileTypes: true }); }
      catch (e) { return; }
      for (const e of entradas) {
        const caminho = path.join(p, e.name);
        if (e.isDirectory()) varrer(caminho);
        else if (e.isFile()) {
          try { total += fs.statSync(caminho).size; } catch (err) { /* some */ }
        }
      }
    };
    varrer(pasta);
    return total;
  }

  armazenamento(disco = {}) {
    const galeria = this.listar();
    return { ok: true, destino: 'windows', disco,
      starkos: { livre: disco.livre || 0, total: disco.total || 0 },
      galeria: { itens: galeria.total,
        bytes: galeria.itens.reduce((s, i) => s + (i.tamanho || 0), 0) },
      backups_saves_bytes: this.tamanhoPasta(
        path.join(this.pastaDados, 'backups-saves')),
      dados_bytes: this.tamanhoPasta(this.pastaDados) };
  }
}

/* Estado do acesso remoto (só Ajustes; sem badge home/Guide).
 * Desligado de verdade nesta fase — ligar depende da decisão de
 * segurança do João + ajudante. Nunca finge conectado. */
function estadoAcessoRemoto(corpo) {
  if (corpo && corpo.acao === 'ligar') {
    return { ok: false, estado: 'desativado', rotulo: 'Desligado',
      erro: 'o acesso remoto ainda não liga no launcher novo. '
        + 'Ele só liga com a sua decisão de segurança e o ajudante pronto.',
      detalhe: 'Desligado. Nada alcança este PC pelo StarkOS agora.' };
  }
  return { ok: true, estado: 'desativado', rotulo: 'Desligado',
    ligado: false,
    detalhe: 'Desligado. O estado aparece só aqui em Ajustes — '
      + 'sem aviso na tela inicial nem na Guide.' };
}

module.exports = { Galeria, estadoAcessoRemoto, tipoDe, dentroDe,
  EXT_IMAGEM, EXT_VIDEO };
