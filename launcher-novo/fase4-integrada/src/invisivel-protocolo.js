'use strict';
/*
 * Fase 4 — protocolo main <-> StarkOSInvisivel.exe (lista FECHADA).
 * O C# confere a mesma lista; este módulo é a única porta de
 * escrita do main para o ajudante invisível.
 *
 * Comandos (main -> ajudante):
 *   ping                    batimento
 *   ligar                   guarda os originais e esconde o Windows
 *   desligar                devolve tudo igual (Windows normal)
 *   casa|<hwnd>             janela da home (vem pra frente quando
 *                           a área de trabalho aparece ou o app fecha)
 *   meu|<pid>               processo do próprio StarkOS (nunca brigado)
 *   espera|<1-180>|app|jogo a próxima janela de fora é o app/jogo que
 *                           acabou de ser aberto (Steam/Epic abrem por
 *                           outro processo)
 *   app|<pid>|app|jogo      app aberto direto pelo StarkOS (pid certo)
 *   voltar                  esquece o app e traz a home
 *   segurar|<5-120>         vai atualizar/reiniciar: não restaura se o
 *                           launcher sumir; ajudante novo herda
 *   tecla_win|on|off        segura (on) ou libera a tecla Windows
 *   overlay|<hwnd|0>        Guide/teclado abertos (árbitro): ninguém
 *                           puxa home/jogo por cima; 0 = fechou
 *   sair                    restaura e encerra
 *
 * Eventos (ajudante -> main): ver analisarEvento.
 */

const SIMPLES = new Set(['ping', 'ligar', 'desligar', 'voltar', 'sair']);
const TIPOS = new Set(['app', 'jogo']);

function inteiro(s, min, max) {
  if (!/^\d{1,19}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

function validarComando(linha) {
  if (typeof linha !== 'string') return null;
  const c = linha.trim();
  if (SIMPLES.has(c)) return c;
  const p = c.split('|');
  switch (p[0]) {
    case 'overlay':
      return p.length === 2 && inteiro(p[1], 0, Number.MAX_SAFE_INTEGER) !== null ? c : null;
    case 'casa':
      return p.length === 2 && inteiro(p[1], 1, Number.MAX_SAFE_INTEGER) !== null ? c : null;
    case 'meu':
      return p.length === 2 && inteiro(p[1], 1, 2147483647) !== null ? c : null;
    case 'espera':
      return p.length === 3 && inteiro(p[1], 1, 180) !== null && TIPOS.has(p[2]) ? c : null;
    case 'app':
      return p.length === 3 && inteiro(p[1], 1, 2147483647) !== null && TIPOS.has(p[2]) ? c : null;
    case 'segurar':
      return p.length === 2 && inteiro(p[1], 5, 120) !== null ? c : null;
    case 'tecla_win':
      return p.length === 2 && (p[1] === 'on' || p[1] === 'off') ? c : null;
    default:
      return null;
  }
}

function analisarEvento(linha) {
  if (typeof linha !== 'string') return null;
  const l = linha.trim();
  if (!l) return null;
  const p = l.split('|');
  switch (p[0]) {
    case 'PRONTO': return { tipo: 'pronto' };
    case 'VIVO': return { tipo: 'vivo' };
    case 'ESTADO': {
      const e = { tipo: 'estado' };
      for (const par of p.slice(1)) {
        const i = par.indexOf('=');
        if (i > 0) e[par.slice(0, i)] = par.slice(i + 1);
      }
      return e;
    }
    case 'APP': return { tipo: 'app', pid: Number(p[1]), hwnd: p[2], categoria: p[3] };
    case 'FECHOU': return { tipo: 'fechou', pid: Number(p[1]), hwnd: p[2] };
    case 'FOCO': return { tipo: 'foco', quem: p[1], motivo: p[2] || '' };
    case 'FRENTE': return { tipo: 'frente', pid: Number(p[1]), processo: p[2] || '' };
    case 'FRENTE_ESTRANHA': return { tipo: 'frente-estranha', processo: p[1] || '' };
    case 'EXPLORER': return { tipo: 'explorer-reiniciou' };
    case 'AVISO': return { tipo: 'aviso', qual: p[1] || '' };
    case 'ESPERA': return { tipo: 'espera-venceu' };
    case 'SEGURANDO': return { tipo: 'segurando', segundos: Number(p[1]) };
    case 'RESTAURADO': return { tipo: 'restaurado', motivo: p[1] || '' };
    case 'ASSUMIDO': return { tipo: 'assumido' };
    case 'LOG': return { tipo: 'log', texto: p.slice(1).join('|') };
    case 'ERRO': return { tipo: 'erro', texto: p.slice(1).join('|') };
    default: return null;
  }
}

module.exports = { validarComando, analisarEvento };
