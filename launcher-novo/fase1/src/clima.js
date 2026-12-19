'use strict';
/*
 * Clima da faixa inferior — adaptado do feat:weather do launcher
 * (features-main.js): Open-Meteo sem chave, cidade da home-config
 * (padrão São Paulo, como na 1.5.1), cache de 30 min. Sem internet ou
 * sem previsão, devolve erro honesto e a faixa simplesmente não mostra
 * clima — nunca inventa temperatura.
 */
const WMO = {
  0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado',
  45: 'Neblina', 48: 'Neblina', 51: 'Garoa leve', 53: 'Garoa', 55: 'Garoa forte',
  56: 'Garoa gelada', 57: 'Garoa gelada', 61: 'Chuva leve', 63: 'Chuva', 65: 'Chuva forte',
  66: 'Chuva gelada', 67: 'Chuva gelada', 71: 'Neve leve', 73: 'Neve', 75: 'Neve forte',
  77: 'Granizo fino', 80: 'Pancadas leves', 81: 'Pancadas de chuva', 82: 'Pancadas fortes',
  85: 'Pancadas de neve', 86: 'Pancadas de neve', 95: 'Tempestade',
  96: 'Tempestade com granizo', 99: 'Tempestade com granizo',
};

function textoClima(dados) {
  if (!dados || dados.tempC == null) return '';
  const temp = Math.round(dados.tempC) + '°C';
  const partes = [dados.cidade, temp, dados.desc].filter(Boolean);
  return partes.join(' · ');
}

function saudacao(nome, agora = new Date()) {
  const h = agora.getHours();
  const base = h < 6 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  return nome ? `${base}, ${nome}` : base;
}

class Clima {
  constructor(opcoes = {}) {
    this.fetchJson = opcoes.fetchJson || null; // injetável p/ teste
    this.cache = new Map();
  }
  async _get(url) {
    if (this.fetchJson) return this.fetchJson(url);
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) return null;
      return await r.json().catch(() => null);
    } catch (e) { return null; } finally { clearTimeout(tm); }
  }
  async atual(prefs = {}) {
    if (prefs.ativo === false) return { ok: false, erro: 'clima desligado', desligado: true };
    const cidade = String(prefs.cidade || 'São Paulo');
    let lat = typeof prefs.latitude === 'number' ? prefs.latitude : null;
    let lon = typeof prefs.longitude === 'number' ? prefs.longitude : null;
    const chave = cidade.toLowerCase() + ':' + lat + ':' + lon;
    const c = this.cache.get(chave);
    if (c && Date.now() - c.at < 30 * 60000) return { ...c.data, cached: true };
    if (lat == null || lon == null) {
      const g = await this._get('https://geocoding-api.open-meteo.com/v1/search?name='
        + encodeURIComponent(cidade) + '&count=1&language=pt&format=json');
      const hit = g && g.results && g.results[0];
      if (!hit) return { ok: false, erro: 'cidade não encontrada' };
      lat = hit.latitude; lon = hit.longitude;
    }
    const f = await this._get('https://api.open-meteo.com/v1/forecast?latitude=' + lat
      + '&longitude=' + lon
      + '&current=temperature_2m,apparent_temperature,is_day,weather_code'
      + '&timezone=auto&forecast_days=1');
    if (!f || !f.current || f.current.temperature_2m == null) {
      return { ok: false, erro: 'sem previsão agora' };
    }
    const data = {
      ok: true, cidade,
      tempC: f.current.temperature_2m,
      feelsC: f.current.apparent_temperature ?? null,
      code: f.current.weather_code ?? null,
      desc: WMO[f.current.weather_code] || null,
      isDay: f.current.is_day === 1,
      cached: false,
    };
    data.texto = textoClima(data);
    this.cache.set(chave, { at: Date.now(), data });
    return data;
  }
}

module.exports = { Clima, textoClima, saudacao, WMO };
