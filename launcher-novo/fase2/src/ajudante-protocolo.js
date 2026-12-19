'use strict';
/*
 * Protocolo main <-> ajudante nativo: lista FECHADA de comandos.
 * Nada de "executar qualquer comando": o ajudante só aceita estas
 * linhas, e este módulo é a única porta de escrita do main.
 * (O ajudante elevado do HidHide segue a mesma regra no launcher
 * atual: argumento fixo, nada além.)
 *
 * Comandos (main -> ajudante, uma linha cada):
 *   ping                 batimento (watchdog dos dois lados)
 *   cursor|on            liga o Cursor (SÓ chamado por ação manual)
 *   cursor|off           desliga de verdade (solta botões, some seta)
 *   overlay|on|off       Guide aberta/fechada (suspende o Cursor)
 *   kbd|on|off           teclado aberto/fechado (suspende o Cursor)
 *   front|<hwnd>         traz a janela p/ frente (foco controlado)
 *   estacionar|<x>|<y>   põe o cursor do Windows no ponto (só p/
 *                        estacionar a seta quando ela estava fora
 *                        da tela; coordenadas limitadas)
 *   type|<base64>        digita no campo atrás (teclado ao vivo)
 *   gamerestore-type|<b64> restaura jogo minimizado e digita
 *   key|enter|back|all|left|right|delete   tecla especial
 *   kbdprev              guarda a janela de antes do teclado
 *   kbdfocus / kbdback   foco de volta pro campo/jogo guardado
 *   killosk              fecha o teclado gigante do Windows
 *   sair                 encerra restaurando cursor do Windows
 *
 * Eventos (ajudante -> main):
 *   PRONTO                       subiu e está lendo o controle
 *   VIVO                         resposta do ping
 *   GUIDE / COMBO                botão do meio desceu (na home / sobre app); GUIDE|up/COMBO|up = soltou
 *   EMERG                        botão do meio segurado 10 s
 *   PAD|a|b|x|y|start|lb|rb|lt|rt|l3|r3|view|up|down|left|right (+|up=soltou)
 *                                navegação com Guide/teclado abertos
 *   PAD|conectado / PAD|sem-controle
 *   CURSOR|on / CURSOR|off       confirmação (ack) do estado real
 *   EMU|1 / EMU|0                controle está/não está como mouse
 *   FRENTE|<pid>|<hwnd>|<meu 0/1>|<cobreTela 0/1>
 *                                janela em primeiro plano mudou
 *   ERRO|<mensagem>
 */

const COMANDOS_SIMPLES = new Set([
  'ping', 'cursor|on', 'cursor|off',
  'overlay|on', 'overlay|off', 'kbd|on', 'kbd|off', 'sair',
  'killosk', 'kbdprev', 'kbdfocus', 'kbdback',
]);
const TECLAS_ESPECIAIS = new Set(['enter', 'back', 'all', 'left', 'right', 'delete']);
// Texto digitado: base64 com teto (coleta longa não vira canal livre).
const B64_MAX = 8192;

function validarComando(linha) {
  if (typeof linha !== 'string') return null;
  const cmd = linha.trim();
  if (COMANDOS_SIMPLES.has(cmd)) return cmd;
  const m = cmd.match(/^front\|(\d{1,19})$/);
  if (m) return 'front|' + m[1];
  const k = cmd.match(/^key\|([a-z]+)$/);
  if (k && TECLAS_ESPECIAIS.has(k[1])) return cmd;
  const t = cmd.match(/^(type|gamerestore-type)\|([A-Za-z0-9+/=]+)$/);
  if (t && t[2].length <= B64_MAX) return cmd;
  const e = cmd.match(/^estacionar\|(-?\d{1,5})\|(-?\d{1,5})$/);
  if (e) {
    const x = Number(e[1]); const y = Number(e[2]);
    if (x >= -7680 && x <= 7680 && y >= -4320 && y <= 4320) {
      return 'estacionar|' + x + '|' + y;
    }
  }
  return null; // fora da lista fechada: nunca chega ao ajudante
}

const PAD_BOTOES = new Set(['a', 'b', 'x', 'y', 'start', 'lb', 'rb',
  'lt', 'rt', 'l3', 'r3', 'view', 'up', 'down', 'left', 'right']);

function analisarEvento(linha) {
  if (typeof linha !== 'string') return null;
  const l = linha.trim();
  if (!l) return null;
  if (l === 'PRONTO') return { tipo: 'pronto' };
  if (l === 'VIVO') return { tipo: 'vivo' };
  if (l === 'GUIDE') return { tipo: 'guide', sobreApp: false, fase: 'desceu' };
  if (l === 'COMBO') return { tipo: 'guide', sobreApp: true, fase: 'desceu' };
  if (l === 'GUIDE|up') return { tipo: 'guide', sobreApp: false, fase: 'subiu' };
  if (l === 'COMBO|up') return { tipo: 'guide', sobreApp: true, fase: 'subiu' };
  if (l === 'EMERG') return { tipo: 'emergencia' };
  if (l === 'CURSOR|on') return { tipo: 'cursor-ack', ativo: true };
  if (l === 'CURSOR|off') return { tipo: 'cursor-ack', ativo: false };
  if (l === 'EMU|1') return { tipo: 'emu', ativo: true };
  if (l === 'EMU|0') return { tipo: 'emu', ativo: false };
  if (l === 'PAD|conectado') return { tipo: 'controle', conectado: true };
  if (l === 'PAD|sem-controle') return { tipo: 'controle', conectado: false };
  if (l.startsWith('PAD|')) {
    const p = l.slice(4).split('|');
    if (!PAD_BOTOES.has(p[0])) return null;
    if (p.length === 1) return { tipo: 'pad', botao: p[0], apertado: true };
    if (p.length === 2 && p[1] === 'up') {
      return { tipo: 'pad', botao: p[0], apertado: false };
    }
    return null;
  }
  if (l.startsWith('FRENTE|')) {
    const p = l.split('|');
    if (p.length !== 5) return null;
    const pid = Number(p[1]);
    if (!Number.isInteger(pid) || pid < 0) return null;
    if (!/^\d{1,19}$/.test(p[2])) return null;
    return {
      tipo: 'frente', pid, hwnd: p[2],
      meu: p[3] === '1', cobreTela: p[4] === '1',
    };
  }
  if (l.startsWith('ERRO|')) return { tipo: 'erro', mensagem: l.slice(5).slice(0, 300) };
  return null; // linha desconhecida: ignorada, nunca executada
}

/* Whitelist do HidHide: caminho EXATO do executável próprio do
 * ajudante e do app. NUNCA powershell.exe (qualquer script
 * enxergaria o controle escondido) — regra provada do launcher
 * atual. Caminho com pasta de versão muda a cada atualização e
 * quebra a whitelist: avisa para o instalador usar pasta estável. */
function validarWhitelist(caminhos) {
  const erros = [];
  const avisos = [];
  for (const c of caminhos || []) {
    const nome = String(c).split(/[\\/]/).pop().toLowerCase();
    if (!nome.endsWith('.exe')) erros.push('não é executável: ' + c);
    if (nome === 'powershell.exe' || nome === 'pwsh.exe' || nome === 'cmd.exe') {
      erros.push('nunca liberar interpretador no HidHide: ' + c);
    }
    if (/\d+\.\d+\.\d+/.test(String(c))) {
      avisos.push('caminho com número de versão quebra a whitelist '
        + 'na atualização, usar pasta estável: ' + c);
    }
  }
  return { ok: erros.length === 0, erros, avisos };
}

module.exports = { validarComando, analisarEvento, validarWhitelist, COMANDOS_SIMPLES };
