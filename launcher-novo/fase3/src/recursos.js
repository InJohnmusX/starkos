'use strict';
/*
 * Protocolo de recursos da shell (window.starkNovo.urlRecurso):
 *   stark-novo://recurso/api/imagem?path=<caminho local>
 *   stark-novo://recurso/api/loja/arte?u=<url https da CDN Steam>
 *   stark-novo://recurso/api/ao-vivo.png?v=...
 *   stark-novo://recurso/api/guide-fundo.png?gf=...
 *
 * Segurança (a shell é nossa, mas URL pode vir de dado de loja/capa):
 *  - só essas 4 rotas; qualquer outra = 404;
 *  - /api/imagem: só arquivo de IMAGEM (extensão da lista), caminho
 *    absoluto, tamanho limitado e DENTRO de uma raiz permitida
 *    (pasta de dados, renderer, casa do usuário, Program Files/
 *    ProgramData no Windows — onde moram capas/cache). O caminho é
 *    resolvido com realpath: "..", symlink p/ fora da raiz e caminho
 *    relativo são recusados (sem path traversal);
 *  - /api/loja/arte: só https em host *.steamstatic.com (a mesma regra
 *    do arteUrl da shell), sem credencial na URL, resposta só imagem
 *    e com teto de tamanho — não é proxy aberto;
 *  - ao-vivo/guide-fundo: foto ao vivo é Fase 2 (ajudante). Nesta fase
 *    responde 404 honesto e a shell mostra a capa (comportamento já
 *    previsto nela: "sem quadro = capa honesta"). Se um arquivo de
 *    quadro for entregue no futuro (opcoes.arquivoAoVivo), serve ele
 *    com as mesmas travas de imagem.
 * Módulo puro (sem Electron) p/ testar; o main só liga no protocol.
 */
const fs = require('fs');
const path = require('path');

const EXT_IMAGEM = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
  '.ico': 'image/x-icon', '.avif': 'image/avif',
};
const TAMANHO_MAX = 25 * 1024 * 1024;
const EXT_VIDEO = {
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
};
const TAMANHO_MAX_VIDEO = 300 * 1024 * 1024;
const ROTAS = new Set(['/api/imagem', '/api/midia', '/api/loja/arte',
  '/api/ao-vivo.png', '/api/guide-fundo.png']);

function dentroDaRaiz(alvoReal, raizes) {
  return (raizes || []).some(raiz => {
    if (!raiz) return false;
    let raizReal;
    try { raizReal = fs.realpathSync(raiz); } catch (e) { raizReal = path.resolve(raiz); }
    const rel = path.relative(raizReal, alvoReal);
    return rel === '' || (!rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
  });
}

/* Resolve um caminho de imagem local ou devolve null (recusado). */
function resolverImagemLocal(bruto, raizes) {
  let p = String(bruto || '').trim();
  if (!p || p.includes('\0')) return null;
  if (/^file:/i.test(p)) {
    try {
      const u = new URL(p);
      if (u.protocol !== 'file:' || (u.hostname && u.hostname !== 'localhost')) return null;
      p = decodeURIComponent(u.pathname);
      if (/^\/[a-zA-Z]:\//.test(p)) p = p.slice(1); // /C:/... -> C:/...
    } catch (e) { return null; }
  }
  if (!path.isAbsolute(p) && !/^[a-zA-Z]:[\\/]/.test(p)) return null;
  const ext = path.extname(p).toLowerCase();
  if (!EXT_IMAGEM[ext]) return null;
  let real;
  try {
    real = fs.realpathSync(p);
    const st = fs.statSync(real);
    if (!st.isFile() || st.size > TAMANHO_MAX) return null;
  } catch (e) { return null; }
  if (!EXT_IMAGEM[path.extname(real).toLowerCase()]) return null;
  if (!dentroDaRaiz(real, raizes)) return null;
  return { arquivo: real, tipo: EXT_IMAGEM[ext] };
}

/* Valida a URL de arte da loja ou devolve null (recusada). */
/* Mídia local (Galeria/plano de fundo): imagem ou vídeo dentro de
 * raiz permitida, mesmas travas de traversal da imagem. */
function resolverMidiaLocal(bruto, raizes) {
  let p = String(bruto || '').trim();
  if (!p || p.includes('\0')) return null;
  if (/^file:/i.test(p)) {
    try {
      const u = new URL(p);
      if (u.protocol !== 'file:' || (u.hostname && u.hostname !== 'localhost')) return null;
      p = decodeURIComponent(u.pathname);
      if (/^\/[a-zA-Z]:\//.test(p)) p = p.slice(1);
    } catch (e) { return null; }
  }
  if (!path.isAbsolute(p) && !/^[a-zA-Z]:[\\/]/.test(p)) return null;
  const ext = path.extname(p).toLowerCase();
  const tipo = EXT_IMAGEM[ext] || EXT_VIDEO[ext];
  if (!tipo) return null;
  let real;
  try {
    real = fs.realpathSync(p);
    const st = fs.statSync(real);
    const teto = EXT_VIDEO[ext] ? TAMANHO_MAX_VIDEO : TAMANHO_MAX;
    if (!st.isFile() || st.size > teto) return null;
    if (!dentroDaRaiz(real, raizes)) return null;
    return { arquivo: real, tipo, tamanho: st.size };
  } catch (e) { return null; }
}

function validarArteLoja(bruto) {
  let u;
  try { u = new URL(String(bruto || '')); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (!/(^|\.)steamstatic\.com$/i.test(u.hostname)) return null;
  if (!EXT_IMAGEM[path.extname(u.pathname).toLowerCase()]) return null;
  return u;
}

const naoEncontrado = texto => new Response(texto || 'não encontrado',
  { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/*
 * Handler do protocol.handle('stark-novo', ...). opcoes:
 * { raizes: [pastas permitidas], arquivoAoVivo?: caminho|null,
 *   buscar?: fetch injetável p/ teste }
 */
function criarHandlerRecursos(opcoes = {}) {
  const raizes = opcoes.raizes || [];
  const buscar = opcoes.buscar || ((...a) => fetch(...a));
  return async function handlerRecurso(request) {
    let url;
    try { url = new URL(request.url); } catch (e) { return naoEncontrado(); }
    // stark-novo://recurso/api/... — host fixo, rota no pathname.
    if (url.hostname !== 'recurso' || !ROTAS.has(url.pathname)) {
      return naoEncontrado('recurso não permitido');
    }
    if (url.pathname === '/api/imagem') {
      const r = resolverImagemLocal(url.searchParams.get('path'), raizes);
      if (!r) return naoEncontrado('imagem não permitida ou não encontrada');
      return new Response(fs.readFileSync(r.arquivo), {
        headers: { 'Content-Type': r.tipo, 'Cache-Control': 'private, max-age=3600' },
      });
    }
    if (url.pathname === '/api/midia') {
      const r = resolverMidiaLocal(url.searchParams.get('path'), raizes);
      if (!r) return naoEncontrado('mídia não permitida ou não encontrada');
      const faixa = request.headers && request.headers.get
        ? request.headers.get('range') : null;
      const m = faixa && /^bytes=(\d*)-(\d*)$/.exec(faixa);
      if (m && (m[1] || m[2])) {
        const inicio = m[1] ? parseInt(m[1], 10) : 0;
        const fim = m[2] ? Math.min(parseInt(m[2], 10), r.tamanho - 1)
          : r.tamanho - 1;
        if (inicio > fim || inicio >= r.tamanho) {
          return new Response('faixa inválida', { status: 416 });
        }
        const fd = fs.openSync(r.arquivo, 'r');
        const buf = Buffer.alloc(fim - inicio + 1);
        fs.readSync(fd, buf, 0, buf.length, inicio);
        fs.closeSync(fd);
        return new Response(buf, { status: 206, headers: {
          'Content-Type': r.tipo, 'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes ' + inicio + '-' + fim + '/' + r.tamanho,
          'Cache-Control': 'private, max-age=3600' } });
      }
      return new Response(fs.readFileSync(r.arquivo), {
        headers: { 'Content-Type': r.tipo, 'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=3600' },
      });
    }
    if (url.pathname === '/api/loja/arte') {
      const alvo = validarArteLoja(url.searchParams.get('u'));
      if (!alvo) return naoEncontrado('arte não permitida');
      try {
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), 15000);
        const resp = await buscar(alvo.href, { signal: ctl.signal, redirect: 'error' });
        clearTimeout(tm);
        if (!resp || !resp.ok) return naoEncontrado('arte indisponível');
        const tipo = String(resp.headers.get('content-type') || '');
        if (!/^image\//i.test(tipo)) return naoEncontrado('arte não é imagem');
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > TAMANHO_MAX) return naoEncontrado('arte grande demais');
        return new Response(buf, {
          headers: { 'Content-Type': tipo, 'Cache-Control': 'private, max-age=86400' },
        });
      } catch (e) { return naoEncontrado('arte indisponível'); }
    }
    // /api/ao-vivo.png e /api/guide-fundo.png
    if (opcoes.arquivoAoVivo) {
      const r = resolverImagemLocal(opcoes.arquivoAoVivo, raizes);
      if (r) {
        return new Response(fs.readFileSync(r.arquivo), {
          headers: { 'Content-Type': r.tipo, 'Cache-Control': 'no-store' },
        });
      }
    }
    // Sem ajudante (Fase 1) não há quadro ao vivo: 404 honesto, a shell
    // cai p/ a capa. Nunca uma imagem fingida.
    return naoEncontrado('sem quadro ao vivo nesta fase');
  };
}

module.exports = {
  criarHandlerRecursos, resolverImagemLocal, resolverMidiaLocal, validarArteLoja,
  EXT_IMAGEM, TAMANHO_MAX, ROTAS,
};
