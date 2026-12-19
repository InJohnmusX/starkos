'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarArbitro, JANELA_DEDUPE_PADRAO_MS } = require('../src/arbitro-foco');

/* Relógio falso: o tempo só anda quando o teste manda. */
function novo(opcoes = {}) {
  const relogio = { t: 1000000 };
  const arbitro = criarArbitro({ agora: () => relogio.t, ...opcoes });
  return { arbitro, andar: ms => { relogio.t += ms; } };
}
const acao = (arbitro, evento, estado) => arbitro.decidir(evento, estado).acao;

/* ---------- Win+D / área de trabalho ---------- */

test('Win+D sem Guide e com jogo vivo devolve o jogo', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir('win-d', { jogoAberto: true, frente: 'area-de-trabalho' });
  assert.equal(d.acao, 'trazer-jogo');
  assert.equal(d.alvo, 'jogo');
});

test('Win+D sem jogo devolve a home', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d', { frente: 'area-de-trabalho' }), 'trazer-home');
});

test('combinação Guide+Win+D: mantém a Guide, não puxa jogo nem home', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir('win-d',
    { guideAberta: true, jogoAberto: true, frente: 'area-de-trabalho' });
  assert.equal(d.acao, 'manter-guide');
  assert.equal(d.motivo, 'guide-aberta');
});

test('Win+D com teclado aberto mantém o teclado', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d', { tecladoAberto: true, jogoAberto: true }),
    'manter-teclado');
});

test('combinação Snap+Win+D: PiP focado não é roubado, mantém o Snap', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir('win-d',
    { snapAberto: true, snapFocado: true, jogoAberto: true, frente: 'area-de-trabalho' });
  assert.equal(d.acao, 'manter-snap');
  assert.equal(d.motivo, 'snap-focado');
});

test('Win+D com Snap aberto mas SEM foco devolve o jogo', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d', { snapAberto: true, jogoAberto: true }),
    'trazer-jogo');
});

test('Win+D com Navegador/YouTube abertos mantém eles', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d', { navegadorAberto: true }), 'manter-navegador');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, 'win-d', { youtubeAberto: true, jogoAberto: true }),
    'manter-youtube');
});

/* ---------- UAC ---------- */

test('UAC na frente: ninguém puxa nada (home, jogo, Guide, teclado, estranha)', () => {
  const { arbitro } = novo();
  const estado = { uacNaFrente: true, jogoAberto: true };
  for (const alvo of ['home', 'jogo', 'guide', 'teclado', 'snap', 'navegador', 'youtube']) {
    assert.equal(acao(arbitro, { tipo: 'pedido', alvo, origem: 'usuario' }, estado),
      'manter-uac', alvo);
  }
  assert.equal(acao(arbitro, 'win-d', estado), 'manter-uac');
  assert.equal(acao(arbitro, { tipo: 'frente-estranha', processo: 'steam' }, estado),
    'manter-uac');
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'casa' }, estado), 'manter-uac');
});

test('evento do invisível {tipo:aviso, qual:uac} também trava tudo', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'aviso', qual: 'uac' }, {}), 'manter-uac');
});

test('combinação UAC+fechou: home fica pendente e só volta no uac-saiu', () => {
  const { arbitro, andar } = novo();
  const d = arbitro.decidir({ tipo: 'fechou', pid: 888 }, { uacNaFrente: true });
  assert.equal(d.acao, 'manter-uac');
  assert.equal(d.pendenteHome, true);
  assert.equal(arbitro.situacao().pendenteHome, true);
  andar(3000);
  const d2 = arbitro.decidir('uac-saiu', {});
  assert.equal(d2.acao, 'trazer-home');
  assert.equal(d2.motivo, 'pendente-resolvido');
  assert.equal(arbitro.situacao().pendenteHome, false);
});

test('uac-saiu sem pendente não puxa nada (o Windows devolve sozinho)', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'uac-saiu', { jogoAberto: true, frente: 'jogo' }),
    'manter-jogo');
});

/* ---------- Guide/teclado vencem ---------- */

test('Guide aberta: pedido automático e explícito de home/jogo são recusados', () => {
  const { arbitro } = novo();
  const estado = { guideAberta: true, jogoAberto: true };
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'home', origem: 'invisivel' }, estado),
    'manter-guide');
  // Ir pra home pela Guide: fechar a Guide antes, depois pedir.
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'home', origem: 'guide' }, estado),
    'manter-guide');
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'jogo', origem: 'usuario' }, estado),
    'manter-guide');
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'casa' }, estado), 'manter-guide');
});

test('combinação teclado+fechou: home pendente até o teclado fechar', () => {
  const { arbitro, andar } = novo();
  const d = arbitro.decidir('app-fechou', { tecladoAberto: true });
  assert.equal(d.acao, 'manter-teclado');
  assert.equal(d.pendenteHome, true);
  andar(2000);
  assert.equal(acao(arbitro, 'teclado-fechou', {}), 'trazer-home');
});

test('app fechou com Guide aberta: pendente resolve no guide-fechou', () => {
  const { arbitro, andar } = novo();
  assert.equal(acao(arbitro, 'fechou', { guideAberta: true }), 'manter-guide');
  andar(2000);
  const d = arbitro.decidir('guide-fechou', {});
  assert.equal(d.acao, 'trazer-home');
  assert.equal(d.motivo, 'pendente-resolvido');
});

test('pendente com Guide+teclado: só resolve quando os DOIS fecham', () => {
  const { arbitro, andar } = novo();
  arbitro.decidir('app-fechou', { guideAberta: true, tecladoAberto: true });
  andar(1000);
  assert.equal(acao(arbitro, 'teclado-fechou', { guideAberta: true }), 'manter-guide');
  assert.equal(arbitro.situacao().pendenteHome, true);
  andar(1000);
  assert.equal(acao(arbitro, 'guide-fechou', {}), 'trazer-home');
});

test('teclado abre sobre a Guide; Guide não abre sobre o teclado', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'teclado', origem: 'guide' },
    { guideAberta: true }), 'trazer-teclado');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'pedido', alvo: 'guide', origem: 'usuario' },
    { tecladoAberto: true }), 'manter-teclado');
});

test('Guide+teclado abertos: quem manda é o teclado', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d',
    { guideAberta: true, tecladoAberto: true, jogoAberto: true }), 'manter-teclado');
});

test('Guide fechou volta pro jogo; com retorno home (veio da home) volta pra home', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'guide-fechou', { jogoAberto: true }), 'trazer-jogo');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'guide-fechou', retorno: 'home' }, { jogoAberto: true }),
    'trazer-home');
  const { arbitro: a3 } = novo();
  assert.equal(acao(a3, 'guide-fechou', {}), 'trazer-home');
});

test('teclado fechou volta pra onde estava digitando (YouTube > Navegador > jogo > home)', () => {
  const casos = [
    [{ youtubeAberto: true, jogoAberto: true }, 'trazer-youtube'],
    [{ navegadorAberto: true, jogoAberto: true }, 'trazer-navegador'],
    [{ jogoAberto: true }, 'trazer-jogo'],
    [{}, 'trazer-home'],
    [{ guideAberta: true, jogoAberto: true }, 'manter-guide'],
  ];
  for (const [estado, esperado] of casos) {
    const { arbitro } = novo();
    assert.equal(acao(arbitro, 'teclado-fechou', estado), esperado, JSON.stringify(estado));
  }
});

/* ---------- Snap/PiP ---------- */

test('Snap focado não é roubado por evento de foco comum', () => {
  const { arbitro } = novo();
  const estado = { snapFocado: true, jogoAberto: true };
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'jogo' }, estado), 'manter-snap');
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'casa' }, estado), 'manter-snap');
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'home', origem: 'invisivel' }, estado),
    'manter-snap');
});

test('Snap focado: pedido explícito alterna o foco (duplo toque jogo<->PiP)', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'jogo', origem: 'usuario' },
    { snapFocado: true, jogoAberto: true }), 'trazer-jogo');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'pedido', alvo: 'snap', origem: 'usuario' },
    { jogoAberto: true }), 'trazer-snap');
});

test('app fechou com Snap focado: home pendente até o Snap fechar', () => {
  const { arbitro, andar } = novo();
  const d = arbitro.decidir('app-fechou', { snapFocado: true });
  assert.equal(d.acao, 'manter-snap');
  assert.equal(d.pendenteHome, true);
  andar(2000);
  assert.equal(acao(arbitro, 'snap-fechou', {}), 'trazer-home');
});

test('Snap fechou sobre o jogo devolve o jogo; sem jogo, a home', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'snap-fechou', { jogoAberto: true }), 'trazer-jogo');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, 'snap-fechou', {}), 'trazer-home');
});

test('PiP abrindo sozinho (automático) não rouba o jogo', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'snap', origem: 'invisivel' },
    { jogoAberto: true }), 'manter-jogo');
});

/* ---------- App abriu/fechou, foco comum, estranha ---------- */

test('app fechou sem proteção: home volta', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir({ tipo: 'fechou', pid: 888, hwnd: '80' }, {});
  assert.equal(d.acao, 'trazer-home');
  assert.equal(d.motivo, 'app-fechou');
});

test('app fechou mas outro jogo segue vivo: devolve o outro jogo', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'app-fechou', { jogoAberto: true }), 'trazer-jogo');
});

test('app abriu livre vem pra frente; com Guide/UAC/Snap focado espera atrás', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'app', pid: 888, categoria: 'jogo' }, {}),
    'trazer-jogo');
  const { arbitro: a2 } = novo();
  const d = a2.decidir({ tipo: 'app-abriu', categoria: 'app' }, {});
  assert.equal(d.acao, 'trazer-jogo');
  assert.equal(d.alvo, 'app');
  for (const estado of [{ guideAberta: true }, { tecladoAberto: true },
    { uacNaFrente: true }, { snapFocado: true }]) {
    const { arbitro: a } = novo();
    assert.ok(acao(a, 'app-abriu', estado).startsWith('manter-'), JSON.stringify(estado));
  }
});

test('janela estranha minimiza sem overlay; com Guide/teclado não minimiza', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir({ tipo: 'frente-estranha', processo: 'steamwebhelper' },
    { jogoAberto: true });
  assert.equal(d.acao, 'minimizar-estranha');
  assert.equal(d.processo, 'steamwebhelper');
  for (const estado of [{ guideAberta: true }, { tecladoAberto: true }]) {
    const { arbitro: a } = novo();
    assert.ok(acao(a, { tipo: 'frente-estranha', processo: 'x' }, estado)
      .startsWith('manter-'), JSON.stringify(estado));
  }
  // Snap focado não impede minimizar a estranha (não rouba o foco dele).
  const { arbitro: a3 } = novo();
  assert.equal(acao(a3, { tipo: 'frente-estranha', processo: 'x' }, { snapFocado: true }),
    'minimizar-estranha');
});

test('foco casa (invisível) traz a home; foco jogo já na frente só confirma', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'casa', motivo: 'app-fechou' }, {}),
    'trazer-home');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'foco', quem: 'jogo' },
    { jogoAberto: true, frente: 'jogo' }), 'manter-jogo');
  const { arbitro: a3 } = novo();
  assert.equal(acao(a3, { tipo: 'foco', quem: 'jogo' },
    { jogoAberto: true, frente: 'area-de-trabalho' }), 'trazer-jogo');
});

test('Navegador/YouTube abertos: automático não rouba, explícito volta pra home', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, { tipo: 'foco', quem: 'casa' }, { youtubeAberto: true }),
    'manter-youtube');
  assert.equal(acao(arbitro, 'app-fechou', { navegadorAberto: true }), 'manter-navegador');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'pedido', alvo: 'home', origem: 'youtube' },
    { youtubeAberto: true }), 'trazer-home');
  const { arbitro: a3 } = novo();
  assert.equal(acao(a3, 'youtube-fechou', { jogoAberto: true }), 'trazer-home');
  const { arbitro: a4 } = novo();
  assert.equal(acao(a4, { tipo: 'navegador-fechou', retorno: 'jogo' }, { jogoAberto: true }),
    'trazer-jogo');
});

/* ---------- Pedidos e dedupe ---------- */

test('pedido front|<hwnd> da Fase 2 passa livre e bloqueia com overlay/UAC', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir(
    { tipo: 'pedido', alvo: 'janela', hwnd: '123456', origem: 'ajudante-fase2' },
    { jogoAberto: true });
  assert.equal(d.acao, 'trazer-janela');
  assert.equal(d.hwnd, '123456');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, { tipo: 'pedido', alvo: 'janela', hwnd: '1', origem: 'ajudante-fase2' },
    { guideAberta: true }), 'manter-guide');
});

test('dedupe: dois ajudantes pedindo a mesma home juntos não martelam', () => {
  const { arbitro, andar } = novo();
  assert.equal(acao(arbitro, 'app-fechou', {}), 'trazer-home');
  andar(50);
  const d = arbitro.decidir({ tipo: 'pedido', alvo: 'home', origem: 'ajudante-fase2' }, {});
  assert.equal(d.acao, 'manter-home');
  assert.equal(d.deduplicado, true);
  assert.equal(d.motivo, 'repetido');
  andar(JANELA_DEDUPE_PADRAO_MS + 1);
  assert.equal(acao(arbitro, { tipo: 'pedido', alvo: 'home', origem: 'main' }, {}),
    'trazer-home');
});

test('dedupe: estranha repetida minimiza uma vez; outra estranha minimiza também', () => {
  const { arbitro, andar } = novo();
  assert.equal(acao(arbitro, { tipo: 'frente-estranha', processo: 'steam' }, {}),
    'minimizar-estranha');
  andar(100);
  const d = arbitro.decidir({ tipo: 'frente-estranha', processo: 'steam' }, {});
  assert.equal(d.acao, 'manter-estranha');
  assert.equal(d.deduplicado, true);
  assert.equal(acao(arbitro, { tipo: 'frente-estranha', processo: 'discord' }, {}),
    'minimizar-estranha');
});

test('dedupe não segura Win+D novo com a área de trabalho na frente', () => {
  const { arbitro, andar } = novo();
  assert.equal(acao(arbitro, 'app-fechou', {}), 'trazer-home');
  andar(100); // João apertou Win+D logo depois: fato novo, passa
  assert.equal(acao(arbitro, 'win-d', { frente: 'area-de-trabalho' }), 'trazer-home');
});

test('registrarPedido: ação executada por fora entra no dedupe', () => {
  const { arbitro, andar } = novo();
  const chave = arbitro.registrarPedido({ alvo: 'janela', hwnd: '999' });
  assert.equal(chave, 'trazer-janela|janela|999');
  andar(50);
  const d = arbitro.decidir(
    { tipo: 'pedido', alvo: 'janela', hwnd: '999', origem: 'ajudante-fase2' }, {});
  assert.equal(d.deduplicado, true);
  // Outra janela não é afetada.
  assert.equal(acao(arbitro,
    { tipo: 'pedido', alvo: 'janela', hwnd: '1000', origem: 'ajudante-fase2' }, {}),
    'trazer-janela');
  assert.equal(arbitro.registrarPedido('home'), 'trazer-home|home|');
  assert.equal(arbitro.registrarPedido({ alvo: 'nada' }), null);
  assert.equal(arbitro.registrarPedido(null), null);
});

test('janela de dedupe configurável e limpar() zera dedupe e pendente', () => {
  const { arbitro, andar } = novo({ janelaDedupeMs: 100 });
  arbitro.decidir('app-fechou', { guideAberta: true });
  assert.equal(arbitro.situacao().pendenteHome, true);
  arbitro.limpar();
  assert.equal(arbitro.situacao().pendenteHome, false);
  assert.equal(acao(arbitro, 'app-fechou', {}), 'trazer-home');
  andar(101);
  assert.equal(acao(arbitro, 'app-fechou', {}), 'trazer-home');
});

/* ---------- Robustez / integração ---------- */

test('evento desconhecido ou inválido nunca puxa nada', () => {
  const { arbitro } = novo();
  for (const ev of [null, undefined, 42, {}, { tipo: 'explodiu' }, 'qualquer-coisa',
    { tipo: 'pedido' }, { tipo: 'pedido', alvo: 'marte' }]) {
    const d = arbitro.decidir(ev, { jogoAberto: true, frente: 'jogo' });
    assert.ok(d.acao.startsWith('manter'), JSON.stringify(ev) + ' -> ' + d.acao);
  }
});

test('estado aceita objetos estilo estado() e aliases curtos', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'win-d',
    { guide: { aberta: true }, jogoAberto: true }), 'manter-guide');
  const { arbitro: a2 } = novo();
  assert.equal(acao(a2, 'win-d', { pipFocado: true, jogoAberto: true }), 'manter-snap');
  const { arbitro: a3 } = novo();
  assert.equal(acao(a3, 'app-fechou', { teclado: { aberto: true } }), 'manter-teclado');
});

test('superfície que abriu só confirma, não puxa de novo', () => {
  const { arbitro } = novo();
  assert.equal(acao(arbitro, 'guide-abriu', { guideAberta: true }), 'manter-guide');
  assert.equal(acao(arbitro, 'youtube-abriu', { youtubeAberto: true }), 'manter-youtube');
  assert.equal(acao(arbitro, 'guide-abriu', { uacNaFrente: true }), 'manter-uac');
});

test('decisão sempre tem o formato completo p/ o main fazer switch', () => {
  const { arbitro } = novo();
  const d = arbitro.decidir({ tipo: 'pedido', alvo: 'casa', origem: 'main' }, {});
  assert.deepEqual(Object.keys(d).sort(),
    ['acao', 'alvo', 'deduplicado', 'motivo', 'origem', 'pendenteHome']);
  assert.equal(d.acao, 'trazer-home'); // alias casa -> home
  assert.equal(d.deduplicado, false);
});
