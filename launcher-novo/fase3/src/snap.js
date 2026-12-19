'use strict';
/*
 * StarkOS launcher novo (Fase 3, mão Snap/YouTube) — Snap/PiP backend.
 *
 * Porte fiel do Snap provado do StarkOS Sistema 1.5.x
 * (starkos-backend.py: snap_buscar/snap_escolhido/
 * snap_noticias_regiao/pip14_acao), sem Python:
 *  - busca devolve LISTA p/ ele escolher (nunca toca sozinho, nunca
 *    abre o app YouTube: escolher = embed youtube-nocookie no cartão
 *    flutuante da shell);
 *  - só entra vídeo que o oEmbed confirma incorporável (dono que
 *    bloqueou embed = 401/404, pulado da lista);
 *  - NOVO nesta mão: estreia agendada (premiere/upcoming) e
 *    só-membros (members only) são FILTRADOS já no candidato, antes
 *    do oEmbed — o oEmbed confirma esses dois e o player depois
 *    mostra erro/indisponível dentro do cartão;
 *  - "Carregar mais" de verdade via continuação InnerTube da página
 *    de resultados (mesmo caminho do site, sem chave nossa);
 *  - notícias ao vivo da região: cidade informada no clima vence;
 *    o padrão São Paulo NÃO conta como informada (lição 1.4.5);
 *    sem cidade, cidade/estado aproximados do IP, rotulado
 *    aproximado — bairro/canal nunca inventados;
 *  - /api/pip é espelho de estado (aberto/modo/canto/foco/volume)
 *    p/ o gesto do meio saber que há PiP (duplo = foco jogo<->PiP).
 * Sem rede/sem vídeo: erro pt-BR honesto, nunca tela em inglês.
 * Dependências injetáveis p/ teste sem rede: fetchTexto(url),
 * postTexto(url, corpoJson), fetchJson(url).
 */
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/130.0.6723.116 Safari/537.36';
const ID_OK = /^[\w-]{11}$/;

async function fetchTextoPadrao(url, opcoes = {}) {
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), opcoes.timeoutMs || 7000);
  try {
    const r = await fetch(url, {
      method: opcoes.method || 'GET',
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'pt-BR,pt;q=0.9',
        ...(opcoes.headers || {}),
      },
      body: opcoes.body,
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.text();
  } finally { clearTimeout(tm); }
}

function textoRuns(no) {
  if (!no || typeof no !== 'object') return '';
  if (typeof no.simpleText === 'string') return no.simpleText;
  if (Array.isArray(no.runs)) return no.runs.map(r => r.text || '').join('');
  return '';
}

/* Estreia/só-membros/indisponível no videoRenderer: selos e campos
 * reais do ytInitialData/InnerTube. Só olha os campos de selo/estado
 * DESTE vídeo (não o texto do título: vídeo SOBRE estreia não sai). */
function motivoFiltrar(vr) {
  if (!vr || typeof vr !== 'object') return 'sem-dados';
  if (vr.upcomingEventData) return 'estreia';
  const selos = JSON.stringify([
    vr.badges || [], vr.metadataBadges || [], vr.ownerBadges || [],
    vr.thumbnailOverlays || [],
  ]).toLowerCase();
  if (/members[ _-]?only|somente para membros|só para membros|so para membros|badge_style_type_members|membership/.test(selos)) {
    return 'so-membros';
  }
  if (/premiere|estreia|upcoming|badge_style_type_upcoming/.test(selos)) {
    return 'estreia';
  }
  if (vr.isPlayable === false) return 'indisponivel';
  return null;
}

function aoVivo(vr) {
  const selos = JSON.stringify([
    vr.badges || [], vr.thumbnailOverlays || [],
  ]).toLowerCase();
  return /"live"|ao vivo|badge_style_type_live_now|live_now/.test(selos)
    || !!(vr.viewCountText && /assistindo|watching/i.test(textoRuns(vr.viewCountText)));
}

function candidatoDeRenderer(vr) {
  const vid = String((vr && vr.videoId) || '');
  if (!ID_OK.test(vid)) return null;
  if (motivoFiltrar(vr)) return null;
  return {
    video_id: vid,
    titulo: textoRuns(vr.title),
    canal: textoRuns(vr.ownerText || vr.longBylineText),
    duracao: textoRuns(vr.lengthText),
    ao_vivo: aoVivo(vr),
    thumb: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg',
  };
}

/* Anda o JSON (ytInitialData ou resposta InnerTube) coletando
 * videoRenderer em ordem, dedupe, e o próximo token de continuação.
 * Shorts (reelItemRenderer) ficam fora: cartão é 16:9. */
function candidatosDeJson(dados, limite = 60) {
  const itens = [], vistos = new Set();
  let token = null;
  const anda = no => {
    if (!no || typeof no !== 'object') return;
    if (Array.isArray(no)) { for (const v of no) anda(v); return; }
    if (no.videoRenderer && typeof no.videoRenderer === 'object') {
      const cand = candidatoDeRenderer(no.videoRenderer);
      if (cand && !vistos.has(cand.video_id)) {
        vistos.add(cand.video_id);
        if (itens.length < limite) itens.push(cand);
      }
    }
    const cc = no.continuationCommand;
    if (cc && typeof cc.token === 'string' && cc.token) token = cc.token;
    for (const v of Object.values(no)) anda(v);
  };
  anda(dados);
  return { itens, token };
}

/* Extrai o objeto ytInitialData do HTML (chaves balanceadas,
 * respeitando strings). Sem ele, cai p/ a raspagem antiga. */
function extrairInitialData(html) {
  const m = /ytInitialData\s*=\s*/.exec(html)
    || /"ytInitialData"\s*:\s*/.exec(html);
  if (!m) return null;
  let i = m.index + m[0].length;
  if (html[i] !== '{') return null;
  const inicio = i;
  let prof = 0, emTexto = false, escape = false;
  for (; i < html.length; i++) {
    const c = html[i];
    if (emTexto) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') emTexto = false;
      continue;
    }
    if (c === '"') emTexto = true;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) {
      try { return JSON.parse(html.slice(inicio, i + 1)); }
      catch (e) { return null; }
    }
  }
  return null;
}

function desescapar(bruto) {
  try { return JSON.parse('"' + bruto + '"'); } catch (e) { return bruto; }
}

/* Reserva (HTML sem ytInitialData parseável): mesmo recorte do
 * backend Python, com o filtro de estreia/membros na janela do
 * próprio vídeo (selos vêm colados no videoRenderer). */
function candidatosDeHtml(html) {
  const dados = extrairInitialData(html);
  if (dados) return candidatosDeJson(dados).itens;
  const itens = [], porId = new Map();
  const re = /"videoId":"([\w-]{11})"/g;
  let m;
  while ((m = re.exec(html)) && itens.length < 60) {
    const vid = m[1];
    const janela = html.slice(m.index, m.index + 6000);
    const tit = /"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(janela)
      || /"title":\{"simpleText":"((?:[^"\\]|\\.)*)"/.exec(janela);
    if (porId.has(vid)) {
      const ant = porId.get(vid);
      if (ant && tit && !ant.titulo) ant.titulo = desescapar(tit[1]);
      continue;
    }
    const seloPerto = janela.slice(0, 2500).toLowerCase();
    if (/"upcomingeventdata"|"label":"(premiere|estreia)"|members only|somente para membros/.test(seloPerto)) {
      porId.set(vid, null); // filtrado: nem entra, nem volta depois
      continue;
    }
    const canal = /"(?:ownerText|longBylineText)":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(janela);
    const dur = /"lengthText":\{[^}]*"simpleText":"([\d:]+)"/.exec(janela);
    const item = {
      video_id: vid,
      titulo: tit ? desescapar(tit[1]) : '',
      canal: canal ? desescapar(canal[1]) : '',
      duracao: dur ? dur[1] : '',
      ao_vivo: /"label":"(live|ao vivo)"/.test(seloPerto),
      thumb: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg',
    };
    porId.set(vid, item);
    itens.push(item);
  }
  return itens;
}

function continuacaoDeHtml(html) {
  const tok = /"continuationCommand":\{"token":"([^"]+)"/.exec(html);
  const chave = /"INNERTUBE_API_KEY":"([^"]+)"/.exec(html);
  return tok && chave ? { token: tok[1], chave: chave[1] } : null;
}

function embedSnap(vid) {
  // Legenda não liga sozinha, sem anotações, teto 480p p/ cartão de
  // ~480px (menos travamento no i5-6500/RX 580), enablejsapi p/ a
  // shell ouvir pausa/erro e recuperar sem piscar preto.
  return 'https://www.youtube-nocookie.com/embed/' + vid
    + '?autoplay=1&rel=0&hl=pt-BR&playsinline=1'
    + '&cc_load_policy=0&iv_load_policy=3&modestbranding=1'
    + '&vq=large&enablejsapi=1';
}

class Snap {
  constructor(deps = {}) {
    this.fetchTexto = deps.fetchTexto || fetchTextoPadrao;
    this.postTexto = deps.postTexto || ((url, corpo) => fetchTextoPadrao(url, {
      method: 'POST', body: JSON.stringify(corpo),
      headers: { 'Content-Type': 'application/json' }, timeoutMs: 9000,
    }));
    this.fetchJson = deps.fetchJson || (async url => {
      const t = await this.fetchTexto(url, { timeoutMs: 6000 });
      return JSON.parse(t);
    });
    this.agora = deps.agora || (() => Date.now());
    this._cache = new Map(); // termo -> {em, resultado} (2 min)
    // Espelho do PiP (shell é a dona; aqui só p/ gesto do meio).
    this.pip = {
      aberto: false, modo: 'flutuante', canto: 'dir-topo',
      foco: 'jogo', fonte: '', titulo: '', volume: 70,
    };
  }

  async _confirmar(item) {
    const dados = JSON.parse(await this.fetchTexto(
      'https://www.youtube.com/oembed?format=json&url='
      + encodeURIComponent('https://www.youtube.com/watch?v=' + item.video_id),
      { timeoutMs: 6000 }));
    return {
      ...item,
      titulo: dados.title || item.titulo,
      canal: dados.author_name || item.canal || '',
      thumb: dados.thumbnail_url || item.thumb,
      embed: embedSnap(item.video_id),
    };
  }

  /* Confirma embed em paralelo (8 de cada vez), ordem da busca
   * preservada, só entra quem incorpora. */
  async _confirmarLote(candidatos, limite = 24) {
    const fila = candidatos.slice(0, 40);
    const saida = new Array(fila.length).fill(null);
    let proximo = 0;
    const trabalhador = async () => {
      while (proximo < fila.length) {
        const i = proximo++;
        try { saida[i] = await this._confirmar(fila[i]); }
        catch (e) { saida[i] = null; } // embed bloqueado: fora
      }
    };
    await Promise.all(Array.from(
      { length: Math.min(8, fila.length) }, trabalhador));
    return saida.filter(Boolean).slice(0, limite);
  }

  async buscar(termoBruto, continuacao) {
    const termo = String(termoBruto || '').trim().slice(0, 120);
    if (continuacao) {
      const token = String(continuacao.token || '');
      const chave = String(continuacao.chave || '');
      if (!/^[\w\-=+/%.]{10,4000}$/.test(token)
        || !/^[\w-]{10,80}$/.test(chave)) {
        return { ok: false, erro: 'Não consegui carregar mais vídeos.' };
      }
      let dados;
      try {
        dados = JSON.parse(await this.postTexto(
          'https://www.youtube.com/youtubei/v1/search?key='
          + encodeURIComponent(chave) + '&prettyPrint=false',
          {
            context: { client: {
              clientName: 'WEB', clientVersion: '2.20241201.00.00',
              hl: 'pt-BR', gl: 'BR',
            } },
            continuation: token,
          }));
      } catch (e) {
        return { ok: false, erro: 'Sem internet para carregar mais vídeos.' };
      }
      const { itens: candidatos, token: proxToken } = candidatosDeJson(dados);
      const itens = await this._confirmarLote(candidatos);
      if (!itens.length) {
        return { ok: false, erro: 'Não achei mais vídeos incorporáveis.' };
      }
      return {
        ok: true, termo, itens,
        continuacao: proxToken ? { token: proxToken, chave } : null,
      };
    }
    if (!termo) return { ok: false, erro: 'Digite o que assistir no Snap.' };
    const chaveCache = termo.toLowerCase();
    const guardado = this._cache.get(chaveCache);
    if (guardado && this.agora() - guardado.em < 120000) {
      return guardado.resultado;
    }
    let html;
    try {
      html = await this.fetchTexto(
        'https://www.youtube.com/results?search_query='
        + encodeURIComponent(termo) + '&hl=pt-BR&gl=BR',
        { timeoutMs: 9000 });
    } catch (e) {
      return { ok: false, erro: 'Sem internet para buscar o vídeo do Snap.' };
    }
    const itens = await this._confirmarLote(candidatosDeHtml(html));
    if (!itens.length) {
      return {
        ok: false,
        erro: 'Nenhum vídeo incorporável para “' + termo
          + '”. Tente outro termo.',
      };
    }
    const resultado = {
      ok: true, termo, itens, continuacao: continuacaoDeHtml(html),
    };
    this._cache.set(chaveCache, { em: this.agora(), resultado });
    return resultado;
  }

  /* Vídeo que ELE escolheu (lista antiga sem embed na mão): confirma
   * só o embed pelo id. Nenhum app abre aqui, nunca. */
  async escolhido(videoId) {
    const vid = String(videoId || '');
    if (!ID_OK.test(vid)) return { ok: false, erro: 'Vídeo inválido no Snap.' };
    try {
      const item = await this._confirmar({
        video_id: vid, titulo: '', canal: '', duracao: '', thumb: '',
      });
      return { ...item, ok: true };
    } catch (e) {
      return {
        ok: false,
        erro: 'Esse vídeo não pode ser encaixado. Escolha outro.',
      };
    }
  }

  /* Notícias ao vivo da região. cidadeInformada = cidade salva de
   * verdade pelo João (o padrão São Paulo não conta — quem chama
   * decide e passa '' quando é só o padrão). */
  async noticiasRegiao(cidadeInformada) {
    let cidade = String(cidadeInformada || '').trim().slice(0, 80);
    let regiao = '', fonte = 'cidade-configurada';
    if (!cidade) {
      try {
        const ip = await this.fetchJson('https://ipapi.co/json/');
        cidade = String((ip && ip.city) || '').trim().slice(0, 80);
        regiao = String((ip && ip.region) || '').trim().slice(0, 80);
        fonte = 'ip-aproximado';
      } catch (e) { cidade = ''; }
      if (!cidade) {
        return {
          ok: false,
          erro: 'Não consegui descobrir sua região. Informe a cidade '
            + 'em Ajustes > Sistema > Clima e tente de novo.',
        };
      }
    }
    const local = cidade + (regiao && regiao !== cidade ? ', ' + regiao : '');
    const termo = 'notícias ao vivo ' + local;
    const r = await this.buscar(termo);
    if (!r.ok) {
      return {
        ok: false, local, fonte_local: fonte,
        erro: 'Não achei notícias ao vivo de ' + local
          + ' agora. Tente buscar um vídeo pelo nome.',
      };
    }
    // Ao vivo primeiro (estável): jornal gravado não finge ser live.
    const itens = [...r.itens].sort(
      (a, b) => (b.ao_vivo ? 1 : 0) - (a.ao_vivo ? 1 : 0));
    return {
      ...r, itens, local, fonte_local: fonte,
      precisao: fonte === 'ip-aproximado'
        ? 'aproximada (IP)' : 'cidade informada',
    };
  }

  /* POST /api/pip: espelho validado do estado da shell. */
  pipAcao(dados) {
    const d = dados && typeof dados === 'object' ? dados : {};
    if (typeof d.aberto === 'boolean') {
      this.pip.aberto = d.aberto;
      if (!d.aberto) this.pip.foco = 'jogo';
    }
    if (['flutuante', 'dividida'].includes(d.modo)) this.pip.modo = d.modo;
    if (['esq-topo', 'esq-baixo', 'dir-topo', 'dir-baixo'].includes(d.canto)) {
      this.pip.canto = d.canto;
    }
    if (['jogo', 'pip'].includes(d.foco)) this.pip.foco = d.foco;
    if (typeof d.fonte === 'string') this.pip.fonte = d.fonte.slice(0, 40);
    if (typeof d.titulo === 'string') this.pip.titulo = d.titulo.slice(0, 120);
    if (typeof d.volume === 'number' && Number.isFinite(d.volume)) {
      this.pip.volume = Math.max(0, Math.min(100, Math.round(d.volume)));
    }
    return { ok: true, pip: { ...this.pip } };
  }

  pipAberto() { return !!this.pip.aberto; }
}

module.exports = {
  Snap, embedSnap, candidatosDeHtml, candidatosDeJson,
  extrairInitialData, motivoFiltrar, continuacaoDeHtml,
};
