'use strict';
/*
 * Cursor do StarkOS Novo — núcleo puro (sem Electron, sem Windows).
 *
 * Regras do João (duras):
 *  - Cursor SÓ MANUAL: liga apenas por ação explícita dele na Guide
 *    (origem "manual"). Abrir jogo/app/stream, campo de texto, foco ou
 *    qualquer evento automático NUNCA liga. Não existe origem "auto".
 *  - Estado sempre verdadeiro: desligado = seta some e o analógico não
 *    injeta mouse nenhum; suspenso (Guide/teclado abertos) = seta some,
 *    badge diz "pausado", e nada vaza para o jogo atrás.
 *  - A = clique esquerdo (segurar arrasta), X = clique direito
 *    (segurar também), B = voltar (Alt+←, uma vez por aperto),
 *    analógico esquerdo move com aceleração, analógico direito
 *    rola. É o mapa do launcher atual 1.42.7, mantido pelo João
 *    em 2026-12-19 (X direito, não B). Fora do Cursor, B segue
 *    voltar/fechar na Guide/teclado/YouTube, como sempre.
 *
 * Matemática reaproveitada do comportamento provado do launcher
 * 1.42.7 (main.js, ajudante): zona morta redonda 9500, resposta
 * quadrática com teto de 26 px por tick de 15 ms (~1733 px/s),
 * recalibração do centro de repouso de analógico gasto parado ~1 s,
 * rolagem de 60 unidades com espera de 2/5 ticks. As mesmas
 * constantes vivem no ajudante nativo (ajudante/*.cs) e um teste
 * confere que não divergem.
 */

const BTN = {
  DPAD_UP: 0x0001, DPAD_DOWN: 0x0002, DPAD_LEFT: 0x0004, DPAD_RIGHT: 0x0008,
  START: 0x0010, BACK: 0x0020, LB: 0x0100, RB: 0x0200,
  GUIDE: 0x0400, A: 0x1000, B: 0x2000, X: 0x4000, Y: 0x8000,
};

const CONSTANTES = {
  ZONA_MORTA: 9500,          // radial, sobre 32767
  TETO_PX_TICK: 26,         // px por tick no fundo do analógico
  TICK_MS: 15,               // ritmo do ajudante provado
  ROLAGEM_ZONA: 9000,
  ROLAGEM_UNIDADES: 60,      // meia roda (120 = um clique de roda)
  REPOUSO_MAG_MAX: 14000,    // parado dentro disso por ~1 s = novo centro
  REPOUSO_EPS: 600,
  REPOUSO_MS: 1000,
};

class CursorCore {
  constructor() {
    this.ativo = false;          // ligado pelo João (manual)
    this.origem = null;          // só 'manual' ou null — nunca 'auto'
    this.suspenso = false;       // Guide/teclado/sem-controle por cima
    this.suspensoDono = null;    // 'guide' | 'teclado' | 'sem-controle'
    this.conectado = true;
    this._prevBtn = 0;
    this._esqBaixo = false;
    this._dirBaixo = false;
    this._accX = 0; this._accY = 0;
    this._restX = 0; this._restY = 0;
    this._lastLx = 0; this._lastLy = 0;
    this._paradoDesde = 0;
    this._esperaRoda = 0; this._esperaRodaX = 0;
    // Posição estacionada da seta: onde ela estava ao suspender/
    // desligar. Ao religar/retomar volta para o mesmo lugar (nunca
    // pula sozinha para outro canto). null = ainda não sabemos,
    // quem desenha estaciona no centro controlado da tela.
    this.posicaoEstacionada = null;
  }

  /* ÚNICA porta de ligar. Qualquer origem que não seja a ação manual
   * do João na Guide é recusada — jogo/app/stream/foco não ligam. */
  ligar(origem) {
    if (origem !== 'manual') {
      return { ok: false, codigo: 'cursor-so-manual',
        erro: 'Cursor só liga manualmente pela Guide' };
    }
    this.ativo = true;
    this.origem = 'manual';
    this._restX = 0; this._restY = 0; this._accX = 0; this._accY = 0;
    // O A que ligou na Guide (e um X/B/Y segurado) pode continuar
    // segurado ao fechar: nasce "já pressionado" p/ não virar
    // clique/voltar/teclado no jogo. Só vale depois de soltar e
    // apertar de novo.
    this._prevBtn = BTN.A | BTN.B | BTN.X | BTN.Y;
    return { ok: true, ...this.estado() };
  }

  /* Desligar de verdade: solta botões presos e some a seta. Devolve
   * as ações de soltar para o ajudante executar na hora. */
  desligar() {
    const acoes = this._soltarBotoes();
    this.ativo = false;
    this.origem = null;
    this.suspenso = false;
    this.suspensoDono = null;
    this._accX = 0; this._accY = 0;
    return { ok: true, acoes, ...this.estado() };
  }

  /* Guide/teclado abriram por cima: o Cursor continua "ligado" na
   * intenção do João, mas não injeta nada e a seta some. Badge
   * honesto = "pausado". */
  suspender(dono) {
    if (!this.ativo) return { ok: true, acoes: [], ...this.estado() };
    const acoes = this._soltarBotoes();
    this.suspenso = true;
    this.suspensoDono = dono || 'guide';
    this._accX = 0; this._accY = 0;
    return { ok: true, acoes, ...this.estado() };
  }

  retomar(dono) {
    if (this.suspenso && (!dono || this.suspensoDono === dono)) {
      this.suspenso = false;
      this.suspensoDono = null;
      // Botão segurado na Guide/teclado (o B que fechou, um X
      // segurado) não vira clique/voltar ao retomar.
      this._prevBtn |= BTN.A | BTN.B | BTN.X | BTN.Y;
    }
    return { ok: true, acoes: [], ...this.estado() };
  }

  /* Controle desconectou com o Cursor ligado: solta botões, suspende
   * com dono 'sem-controle' e o badge conta a verdade. Reconectou:
   * retoma no mesmo lugar, sem o João precisar religar. */
  definirConectado(conectado) {
    this.conectado = !!conectado;
    if (!this.conectado && this.ativo && !this.suspenso) {
      return this.suspender('sem-controle');
    }
    if (this.conectado && this.suspensoDono === 'sem-controle') {
      return this.retomar('sem-controle');
    }
    return { ok: true, acoes: [], ...this.estado() };
  }

  estacionar(x, y) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.posicaoEstacionada = { x: Math.round(x), y: Math.round(y) };
    }
    return this.posicaoEstacionada;
  }

  /* A seta própria só aparece quando ela é verdade: ligado, não
   * suspenso e com controle. Desligado/pausado = some. */
  get setaVisivel() {
    return this.ativo && !this.suspenso && this.conectado;
  }

  /* Badge da Guide (vocabulário da shell 1.5.1): nunca "auto". */
  badge() {
    if (!this.ativo) return '';
    if (this.suspensoDono === 'sem-controle') return 'sem controle';
    if (this.suspenso) return 'pausado';
    return 'ligado';
  }

  estado() {
    return {
      ativo: this.ativo,
      origem: this.origem,
      suspenso: this.suspenso,
      suspenso_dono: this.suspensoDono,
      conectado: this.conectado,
      seta_visivel: this.setaVisivel,
      badge: this.badge(),
      posicao_estacionada: this.posicaoEstacionada,
    };
  }

  _soltarBotoes() {
    const acoes = [];
    if (this._esqBaixo) { this._esqBaixo = false; acoes.push({ tipo: 'botao', botao: 'esquerdo', acao: 'soltar' }); }
    if (this._dirBaixo) { this._dirBaixo = false; acoes.push({ tipo: 'botao', botao: 'direito', acao: 'soltar' }); }
    return acoes;
  }

  /*
   * Um tick do controle (15 ms no ajudante). pad = {lx,ly,rx,ry,btn}
   * em escala XInput (-32768..32767), ou null se sem controle.
   * Devolve ações de mouse p/ injetar. Fora do estado
   * ligado-e-não-suspenso, devolve [] sempre — é a trava que impede
   * vazamento para o jogo com Guide/teclado abertos ou Cursor off.
   */
  tick(pad, agoraMs) {
    const agora = Number.isFinite(agoraMs) ? agoraMs : Date.now();
    if (!pad) {
      if (this.conectado) this.definirConectado(false);
      return [];
    }
    if (!this.conectado) this.definirConectado(true);
    if (!this.ativo || this.suspenso) { this._prevBtn = pad.btn | 0; return []; }

    const btn = pad.btn | 0;
    // Botão do meio é da Guide: nunca vira mouse, e solta clique preso.
    if (btn & BTN.GUIDE) {
      const acoes = this._soltarBotoes();
      this._prevBtn = btn;
      return acoes;
    }
    const pressionou = btn & ~this._prevBtn;
    const soltou = this._prevBtn & ~btn;
    const acoes = [];

    // --- analógico esquerdo: zona morta redonda + aceleração ---
    let sx = pad.lx - this._restX;
    let sy = pad.ly - this._restY;
    let mag = Math.hypot(sx, sy);
    // Analógico gasto parado num cantinho ~1 s vira o novo centro:
    // a seta não anda sozinha (comportamento provado).
    if (Math.abs(pad.lx - this._lastLx) < CONSTANTES.REPOUSO_EPS
        && Math.abs(pad.ly - this._lastLy) < CONSTANTES.REPOUSO_EPS
        && mag < CONSTANTES.REPOUSO_MAG_MAX) {
      if (!this._paradoDesde) this._paradoDesde = agora;
      else if (agora - this._paradoDesde > CONSTANTES.REPOUSO_MS) {
        this._restX = pad.lx; this._restY = pad.ly;
        sx = 0; sy = 0; mag = 0;
      }
    } else {
      this._paradoDesde = 0;
    }
    this._lastLx = pad.lx; this._lastLy = pad.ly;

    let vx = 0; let vy = 0;
    if (mag > CONSTANTES.ZONA_MORTA) {
      const k = (mag - CONSTANTES.ZONA_MORTA) / (32767 - CONSTANTES.ZONA_MORTA) / mag;
      vx = sx * k; vy = sy * k; // 0..1 por eixo, direção preservada
    }
    // Resposta quadrática: perto do centro é precisão (clicar em
    // botão pequeno), no fundo é velocidade (atravessar a tela).
    this._accX += Math.sign(vx) * vx * vx * CONSTANTES.TETO_PX_TICK;
    this._accY += -Math.sign(vy) * vy * vy * CONSTANTES.TETO_PX_TICK;
    const mx = Math.trunc(this._accX);
    const my = Math.trunc(this._accY);
    this._accX -= mx; this._accY -= my;
    if (mx !== 0 || my !== 0) acoes.push({ tipo: 'mover', dx: mx, dy: my });

    // --- analógico direito: rolagem vertical e lateral ---
    if (Math.abs(pad.ry) > CONSTANTES.ROLAGEM_ZONA) {
      if (this._esperaRoda <= 0) {
        acoes.push({ tipo: 'roda', eixo: 'vertical',
          unidades: pad.ry > 0 ? CONSTANTES.ROLAGEM_UNIDADES : -CONSTANTES.ROLAGEM_UNIDADES });
        this._esperaRoda = Math.abs(pad.ry) > 25000 ? 2 : 5;
      } else this._esperaRoda--;
    } else this._esperaRoda = 0;
    if (Math.abs(pad.rx) > CONSTANTES.ROLAGEM_ZONA) {
      if (this._esperaRodaX <= 0) {
        acoes.push({ tipo: 'roda', eixo: 'horizontal',
          unidades: pad.rx > 0 ? CONSTANTES.ROLAGEM_UNIDADES : -CONSTANTES.ROLAGEM_UNIDADES });
        this._esperaRodaX = Math.abs(pad.rx) > 25000 ? 2 : 5;
      } else this._esperaRodaX--;
    } else this._esperaRodaX = 0;

    // --- A esquerdo / X direito, com segurar (arrastar) ---
    if (pressionou & BTN.A) { this._esqBaixo = true; acoes.push({ tipo: 'botao', botao: 'esquerdo', acao: 'pressionar' }); }
    if (soltou & BTN.A && this._esqBaixo) { this._esqBaixo = false; acoes.push({ tipo: 'botao', botao: 'esquerdo', acao: 'soltar' }); }
    if (pressionou & BTN.X) { this._dirBaixo = true; acoes.push({ tipo: 'botao', botao: 'direito', acao: 'pressionar' }); }
    if (soltou & BTN.X && this._dirBaixo) { this._dirBaixo = false; acoes.push({ tipo: 'botao', botao: 'direito', acao: 'soltar' }); }

    // --- B = voltar (Alt+← do 1.42.7), uma vez por aperto:
    // segurar não repete, soltar não faz nada, nunca é clique. ---
    if (pressionou & BTN.B) acoes.push({ tipo: 'voltar' });

    // Y pede o teclado StarkOS (mão do teclado decide/abre; aqui é
    // só o pedido manual do João, nunca abertura automática).
    if (pressionou & BTN.Y) acoes.push({ tipo: 'pedir-teclado' });

    this._prevBtn = btn;
    return acoes;
  }
}

/* Onde a janelinha da seta (44×44, pontinha em +4,+2) fica para uma
 * posição do cursor, sem sair da tela. Posição desconhecida/fora da
 * tela estaciona no centro controlado (50% × 42% da área) — aparece
 * sempre no mesmo lugar previsível, nunca num canto perdido. */
function posicaoSeta(cursor, area) {
  const dentro = cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)
    && cursor.x >= area.x && cursor.x < area.x + area.width
    && cursor.y >= area.y && cursor.y < area.y + area.height;
  const alvo = dentro ? cursor : {
    x: area.x + Math.round(area.width * 0.5),
    y: area.y + Math.round(area.height * 0.42),
  };
  return {
    cursor: alvo,
    janela: {
      x: Math.max(area.x, Math.min(alvo.x - 4, area.x + area.width - 44)),
      y: Math.max(area.y, Math.min(alvo.y - 2, area.y + area.height - 44)),
    },
    estacionada: !dentro,
  };
}

module.exports = { CursorCore, BTN, CONSTANTES, posicaoSeta };
