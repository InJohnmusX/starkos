'use strict';
/*
 * Stark Store (dados) — adaptado do store:get do launcher 1.42.7
 * (main.js): featured/busca/grátis/página do jogo direto das APIs
 * públicas da Steam (cc=br, l=portuguese), cache em disco na pasta
 * própria. A resposta já sai no formato de item da shell 1.5.1, com
 * selos aplicados SÓ a partir das provas do scan (ver selos.js):
 * estar no catálogo ou ser grátis nunca vira "Adquirido".
 * Sem internet: usa o cache salvo e avisa; sem cache, erro honesto
 * (nada de catálogo embutido fingindo ser a loja).
 */
const fs = require('fs');
const path = require('path');
const { CDN } = require('./scan');
const { aplicarSelos } = require('./selos');

const STEAM = 'https://store.steampowered.com';
const brl = centavos => 'R$ ' + (Number(centavos || 0) / 100).toFixed(2).replace('.', ',');
const semTags = t => String(t || '').replace(/<[^>]+>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function itemSteam(id, nome, precoCentavos, imagem) {
  const gratis = precoCentavos === 0;
  return {
    id: 'steam:' + id, steam_id: String(id), app_id: String(id),
    fonte_id: 'steam', fonte: 'Steam (Brasil)', origem: 'Steam', origens: ['Steam'],
    nome: String(nome || ''), tipo: 'jogo',
    capa: CDN(id) + 'library_600x900.jpg',
    capa_vertical: CDN(id) + 'library_600x900.jpg',
    capa_larga: imagem || CDN(id) + 'header.jpg',
    hero: CDN(id) + 'library_hero.jpg',
    gratis,
    preco: gratis ? 'Grátis' : (precoCentavos != null ? brl(precoCentavos) : ''),
    preco_centavos: precoCentavos != null ? Number(precoCentavos) : null,
    desconto: 0, preco_antigo: '',
    instalado: false, adquirido: false, estado: '',
  };
}

function comSelos(itens, provas) {
  return (itens || []).map(i => ({ ...i, ...aplicarSelos(i, provas) }));
}

// "Roda bem no seu PC?" — mesma estimativa honesta do launcher
// (requisitos mínimos x i5-6500/RX 580/16 GB). Sem dado = null.
function rodaNoPc(reqMin) {
  const t = semTags(reqMin).toLowerCase();
  if (!t) return null;
  const ram = t.match(/(\d+)\s*gb[^.]{0,20}(ram|mem)/) || t.match(/mem[^:]*:\s*(\d+)\s*gb/);
  const ramGb = ram ? +ram[1] : null;
  const pesada = /(rtx\s*(30|40|50)|rx\s*(6[5-9]|7[0-9])|gtx\s*10[89]0|gtx\s*16[6-9]0|arc\s*a[57])/.test(t);
  const leve = /(gtx\s*(7[5-9]0|8[5-9]0|9[5-9]0|10[3-6]0)|rx\s*(4[6-9]0|5[5-8]0)|gt\s*1030|hd\s*(4|5|6)[0-9]0|uhd|iris|vega)/.test(t);
  if (ramGb && ramGb > 16) return { nivel: 'pesado', texto: 'Pede mais de 16 GB de RAM — pode pesar no seu PC' };
  if (pesada) return { nivel: 'pesado', texto: 'Requisitos acima da sua RX 580 — pode pesar, talvez no baixo' };
  if (leve || (ramGb && ramGb <= 8)) return { nivel: 'bem', texto: 'Roda bem no seu PC (i5 + RX 580 + 16 GB)' };
  if (ramGb && ramGb <= 16) return { nivel: 'ok', texto: 'Deve rodar no seu PC, talvez ajustando a qualidade' };
  return null;
}

class Loja {
  constructor(opcoes = {}) {
    this.fetchJson = opcoes.fetchJson || null;
    this.arqCache = opcoes.pastaDados ? path.join(opcoes.pastaDados, 'loja-cache.json') : null;
    this.cache = {};
    if (this.arqCache) {
      try { this.cache = JSON.parse(fs.readFileSync(this.arqCache, 'utf8')) || {}; } catch (e) { this.cache = {}; }
    }
  }
  async _get(url, ttlMs = 3600000) {
    const item = this.cache[url];
    if (item && Date.now() - item.t < ttlMs) return item.v;
    let v = null;
    try {
      if (this.fetchJson) v = await this.fetchJson(url);
      else {
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), 15000);
        try {
          const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'StarkOS-Novo/0.1' } });
          v = r.ok ? await r.json().catch(() => null) : null;
        } finally { clearTimeout(tm); }
      }
    } catch (e) { v = null; }
    if (v) {
      this.cache[url] = { t: Date.now(), v };
      if (this.arqCache) {
        try {
          fs.mkdirSync(path.dirname(this.arqCache), { recursive: true });
          fs.writeFileSync(this.arqCache, JSON.stringify(this.cache));
        } catch (e) { /* cache é otimização, não requisito */ }
      }
      return v;
    }
    return item ? item.v : null; // sem rede: último catálogo salvo
  }

  async featured() {
    const j = await this._get(`${STEAM}/api/featuredcategories?cc=br&l=portuguese`);
    if (!j) return null;
    const pick = k => ((j[k] && j[k].items) || []).filter(x => x.id)
      .map(x => Object.assign(
        itemSteam(x.id, x.name, x.final_price, x.header_image || x.large_capsule_image),
        { desconto: x.discount_percent || 0, preco_antigo: x.discounted ? brl(x.original_price) : '' }));
    const uniq = a => a.filter((x, i) => a.findIndex(y => y.id === x.id) === i);
    return {
      top: uniq(pick('top_sellers')), ofertas: uniq(pick('specials')),
      lancamentos: uniq(pick('new_releases')), embreve: uniq(pick('coming_soon')),
    };
  }

  async buscar(termo, inicio = 0, filtros = {}) {
    const q = `${STEAM}/search/results/?infinite=1&json=1&count=50&start=${inicio || 0}&category1=998&cc=br&l=portuguese`
      + (termo ? '&term=' + encodeURIComponent(termo)
        : '&filter=' + (filtros.embreve ? 'comingsoon' : 'topsellers'))
      + (filtros.gratis ? '&maxprice=free' : '')
      + (filtros.ofertas ? '&specials=1' : '');
    const j = await this._get(q, 300000);
    if (!j) return null;
    const html = String(j.results_html || ''), out = [];
    const re = /data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]*)<\/span>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html))) {
      const bloco = m[3];
      const fin = (bloco.match(/discount_final_price[^>]*>([^<]+)</) || [])[1];
      const orig = (bloco.match(/discount_original_price[^>]*>([^<]+)</) || [])[1];
      const pct = (bloco.match(/discount_pct[^>]*>-?(\d+)%/) || [])[1];
      const gratis = !fin && /(gr[aá]tis|free|gratuito)/i.test(bloco);
      const it = itemSteam(m[1],
        m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
        gratis ? 0 : null);
      it.preco = gratis ? 'Grátis' : (fin ? fin.trim() : '');
      if (pct && orig) { it.desconto = +pct; it.preco_antigo = orig.trim(); }
      out.push(it);
    }
    const total = j.total_count || out.length;
    return {
      itens: out, total, inicio: inicio || 0,
      tem_mais: (inicio || 0) + out.length < total,
      proximo_inicio: (inicio || 0) + out.length,
    };
  }

  async jogo(appid) {
    const id = String(appid || '').replace(/\D/g, '');
    if (!id) return null;
    const j = await this._get(`${STEAM}/api/appdetails?appids=${id}&cc=br&l=portuguese`, 86400000);
    const d = j && j[id] && j[id].success ? j[id].data : null;
    if (!d) return null;
    const reqMin = d.pc_requirements && d.pc_requirements.minimum;
    const tam = semTags(reqMin).match(/(\d+[.,]?\d*)\s*(GB|MB)[^.]{0,30}(espa|armazen|disco|storage)/i);
    const cats = (d.categories || []).map(c => c.id);
    // Vocabulário da shell 1.5.1: completo|parcial|sem|null.
    const controle = d.controller_support === 'full' || cats.includes(28) ? 'completo'
      : d.controller_support === 'partial' || cats.includes(18) ? 'parcial'
        : cats.length ? 'sem' : null;
    return {
      ...itemSteam(id, d.name, d.is_free ? 0
        : (d.price_overview ? d.price_overview.final : null), d.header_image),
      preco: d.is_free ? 'Grátis'
        : (d.price_overview ? d.price_overview.final_formatted : 'Indisponível'),
      preco_antigo: d.price_overview && d.price_overview.discount_percent
        ? d.price_overview.initial_formatted : '',
      desconto: d.price_overview ? d.price_overview.discount_percent : 0,
      descricao: semTags(d.short_description),
      sobre: semTags(d.about_the_game).slice(0, 1200),
      hero: CDN(id) + 'library_hero.jpg',
      fundo: d.background_raw || d.background || '',
      // A shell lê `fotos`; `imagens` fica como apelido p/ quem já lia.
      fotos: (d.screenshots || []).slice(0, 12)
        .map(x => ({ thumb: x.path_thumbnail, full: x.path_full || x.path_thumbnail })),
      imagens: (d.screenshots || []).slice(0, 12)
        .map(x => ({ thumb: x.path_thumbnail, full: x.path_full || x.path_thumbnail })),
      // Trailer: só mp4/webm direto (HLS .m3u8 não toca no <video> — lição
      // da 1.4.5); leve primeiro (480) p/ o primeiro quadro sair rápido.
      trailers: (d.movies || []).slice(0, 6).map(mv => {
        const leve = (mv.mp4 && (mv.mp4['480'] || mv.mp4.max))
          || (mv.webm && (mv.webm['480'] || mv.webm.max)) || '';
        const alta = (mv.mp4 && mv.mp4.max) || (mv.webm && mv.webm.max) || '';
        return { nome: mv.name, thumb: mv.thumbnail, url: leve, url_alta: alta,
          formato: /\.webm($|\?)/i.test(leve) ? 'webm' : 'mp4' };
      }).filter(mv => mv.url && !/\.m3u8($|\?)/i.test(mv.url)),
      generos: (d.genres || []).map(x => x.description).join(' · '),
      desenvolvedora: (d.developers || []).join(', '),
      editora: (d.publishers || []).join(', '),
      lancamento: d.release_date ? d.release_date.date : '',
      embreve: !!(d.release_date && d.release_date.coming_soon),
      idade: +d.required_age || 0,
      controle,
      recursos: (d.categories || []).map(c => c.description).slice(0, 10),
      portugues: /portugu/i.test(semTags(d.supported_languages)),
      tamanho: tam ? tam[1].replace('.', ',') + ' ' + tam[2].toUpperCase() : '',
      tamanho_texto: tam ? tam[1].replace('.', ',') + ' ' + tam[2].toUpperCase() : '',
      metacritic: (d.metacritic && d.metacritic.score) || null,
      // appdetails não traz % de avaliações positivas: sem inventar nota.
      nota: null,
      roda: rodaNoPc(reqMin),
    };
  }

  /*
   * Catálogo no formato da shell: secoes descobrir/todos/gratis/ofertas/
   * buscar (+ meus/apps/emuladores/epicgog resolvidas pelo adaptador,
   * que tem o scan). provas = selos do scan.
   */
  async catalogo(secao, q, inicio, provas) {
    if (secao === 'descobrir') {
      const dados = await this.featured();
      if (!dados) return { ok: false, erro: 'loja indisponível agora (sem internet e sem catálogo salvo)' };
      const fileiras = [
        { titulo: 'Mais vendidos', itens: comSelos(dados.top, provas) },
        { titulo: 'Ofertas', itens: comSelos(dados.ofertas, provas) },
        { titulo: 'Lançamentos', itens: comSelos(dados.lancamentos, provas) },
        { titulo: 'Em breve', itens: comSelos(dados.embreve, provas) },
      ].filter(f => f.itens.length);
      return {
        ok: true, secao, fonte: 'steam',
        hero: fileiras.length ? fileiras[0].itens[0] : null,
        fileiras, itens: fileiras.flatMap(f => f.itens),
        aviso: 'Catálogo da Steam (Brasil). A compra e o download são na sua conta da Steam.',
      };
    }
    const filtros = secao === 'gratis' ? { gratis: true }
      : secao === 'ofertas' ? { ofertas: true } : {};
    const termo = secao === 'buscar' ? String(q || '').trim().slice(0, 80) : '';
    if (secao === 'buscar' && !termo) {
      return { ok: true, secao, itens: [], total: 0, fonte: 'steam', aviso: 'Digite o nome de um jogo.' };
    }
    const r = await this.buscar(termo, inicio, filtros);
    if (!r) return { ok: false, erro: 'loja indisponível agora (sem internet e sem catálogo salvo)' };
    return {
      ok: true, secao, fonte: 'steam', total: r.total, inicio: r.inicio,
      tem_mais: r.tem_mais, proximo_inicio: r.proximo_inicio,
      itens: comSelos(r.itens, provas),
      aviso: 'Catálogo da Steam (Brasil). A compra e o download são na sua conta da Steam.',
    };
  }
}

module.exports = { Loja, itemSteam, comSelos, rodaNoPc, brl, semTags };
