'use strict';
/*
 * Selos Instalado / Adquirido — regra dura da Fase 1 (igual à 1.5.1):
 *  - Instalado  = prova real de instalação neste PC (manifest Steam com
 *    StateFlags de instalado + pasta do jogo presente; manifest Epic com
 *    executável presente; pacote UWP registrado; atalho cujo alvo existe;
 *    ROM presente na pasta de jogos).
 *  - Adquirido  = prova de posse sem instalação completa (manifest Steam
 *    presente mas instalação incompleta/ausente; manifest Epic sem o
 *    executável; compra registrada a partir de um manifest real).
 *  - Sem prova  = nenhum dos dois. Preço grátis, lista de desejos, estar no
 *    catálogo ou ter pedido o download NÃO é prova de posse.
 * Este módulo é puro: recebe as provas já coletadas pelo scan e decide.
 */

function normalizarFonte(bruto) {
  // Lição da 1.4.6/1.4.7: a vitrine manda rótulo de exibição ("Steam
  // (Brasil)") onde o motor espera o id canônico ("steam"). Normalizar
  // sempre, em qualquer ordem de campo (fonte_id, fonte, origem).
  const s = String(bruto || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!s) return '';
  if (s.startsWith('steam')) return 'steam';
  if (s.startsWith('epic')) return 'epic';
  if (s.startsWith('gog')) return 'gog';
  if (s.startsWith('amazon')) return 'amazon';
  if (s.startsWith('microsoft') || s.startsWith('msstore') || s.startsWith('ms-store') || s === 'store') return 'msstore';
  if (s.startsWith('winget')) return 'winget';
  if (s.startsWith('xbox')) return 'xbox';
  if (s.startsWith('flathub') || s.startsWith('apps')) return 'apps';
  if (s.startsWith('emulador') || s.startsWith('emu')) return 'emulador';
  if (s.startsWith('local') || s.startsWith('atalho') || s.startsWith('lnk')) return 'local';
  return '';
}

function fonteDe(item) {
  if (!item) return '';
  for (const cand of [item.fonte_id, item.fonte, item.origem]) {
    const f = normalizarFonte(cand);
    if (f) return f;
  }
  if (item.steam_id) return 'steam';
  const m = String(item.id || '').match(/^(steam|epic|gog|amazon|msstore|winget|xbox|apps|emulador|local|uwp|lnk|emu|reg):/i);
  if (m) {
    const bruto = m[1].toLowerCase();
    if (bruto === 'uwp') return 'msstore';
    if (bruto === 'lnk' || bruto === 'reg') return 'local';
    if (bruto === 'emu') return 'emulador';
    return normalizarFonte(bruto) || bruto;
  }
  return '';
}

function limparPrefixoAppId(bruto) {
  // "steam:1677740" -> "1677740"; "1677740" fica; caminho local fica inteiro.
  const s = String(bruto == null ? '' : bruto).trim();
  const m = s.match(/^(steam|epic|gog|amazon|msstore|winget|xbox|apps|flathub):(.+)$/i);
  return m ? m[2] : s;
}

function appIdDe(item) {
  if (!item) return '';
  const fonte = fonteDe(item);
  let app = '';
  if (fonte === 'steam') app = item.steam_id || item.app_id || item.id || '';
  else app = item.app_id || item.id || '';
  return limparPrefixoAppId(app);
}

/*
 * provas: {
 *   instalados: Set de chaves "fonte:app_id" com prova de instalação,
 *   adquiridos: Set de chaves "fonte:app_id" com prova de posse,
 * }
 * Devolve {instalado, adquirido, estado} sem inventar nada:
 * instalado implica adquirido (prova mais forte), o contrário não.
 */
function aplicarSelos(item, provas) {
  const fonte = fonteDe(item);
  const app = appIdDe(item);
  const chave = fonte && app ? fonte + ':' + app : '';
  const instalado = !!(chave && provas && provas.instalados && provas.instalados.has(chave));
  const adquirido = instalado || !!(chave && provas && provas.adquiridos && provas.adquiridos.has(chave));
  return {
    instalado,
    adquirido,
    estado: instalado ? 'instalado' : adquirido ? 'adquirido' : '',
  };
}

module.exports = { normalizarFonte, fonteDe, limparPrefixoAppId, appIdDe, aplicarSelos };
