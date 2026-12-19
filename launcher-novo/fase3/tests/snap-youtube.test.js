'use strict';
/* Fase 3 (mão Snap/YouTube): backend do Snap sem rede (fixtures no
 * formato real do ytInitialData/InnerTube/oEmbed), filtro
 * estreia/só-membros, notícias da região, espelho do PiP, rotas do
 * adaptador sem abrir o app YouTube, e conferência do tema/B do
 * YouTube (foto aprovada, sem marca, sem observer/polling pesado). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Snap, candidatosDeHtml, motivoFiltrar } = require('../src/snap');
const { Adaptador } = require('../src/adapter');
const preload = require('../src/youtube-preload');

const vr = (id, titulo, extra = {}) => ({
  videoRenderer: {
    videoId: id,
    title: { runs: [{ text: titulo }] },
    ownerText: { runs: [{ text: 'Canal ' + titulo }] },
    lengthText: { simpleText: '12:34' },
    ...extra,
  },
});
const paginaBusca = itens => '<html><script>var ytInitialData = '
  + JSON.stringify({ contents: { lista: itens } })
  + ';</script>"INNERTUBE_API_KEY":"AIzaFixture1234567890"'
  + '"continuationCommand":{"token":"token-pagina-2-abcdef"}</html>';

function snapFixture(opcoes = {}) {
  const chamadas = [];
  const itens = opcoes.itens || [
    vr('aaaaaaaaaaa', 'Vídeo bom'),
    vr('bbbbbbbbbbb', 'Estreia amanhã', {
      upcomingEventData: { startTime: '9999999999' },
      badges: [{ metadataBadgeRenderer: { label: 'PREMIERE' } }],
    }),
    vr('ccccccccccc', 'Só membros', {
      badges: [{ metadataBadgeRenderer: {
        label: 'Members only', style: 'BADGE_STYLE_TYPE_MEMBERS_ONLY',
      } }],
    }),
    vr('ddddddddddd', 'Embed bloqueado'),
    vr('eeeeeeeeeee', 'Jornal ao vivo', {
      lengthText: undefined,
      badges: [{ metadataBadgeRenderer: { label: 'LIVE' } }],
      viewCountText: { runs: [{ text: '1,2 mil assistindo' }] },
    }),
  ];
  const snap = new Snap({
    fetchTexto: async url => {
      chamadas.push(url);
      if (url.includes('/results?')) {
        if (opcoes.semRede) throw new Error('rede');
        return paginaBusca(itens);
      }
      if (url.includes('/oembed')) {
        const id = decodeURIComponent(url).match(/watch\?v=([\w-]{11})/)[1];
        if (id === 'ddddddddddd') throw new Error('http 401');
        return JSON.stringify({
          title: 'Oficial ' + id, author_name: 'Canal Oficial',
          thumbnail_url: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
        });
      }
      throw new Error('url inesperada ' + url);
    },
    postTexto: async (url, corpo) => {
      chamadas.push(url + ' ' + JSON.stringify(corpo));
      return JSON.stringify({ onResponseReceivedCommands: [{ lista: [
        vr('fffffffffff', 'Página dois'),
        vr('ggggggggggg', 'Estreia página dois', {
          badges: [{ metadataBadgeRenderer: { label: 'Estreia' } }],
        }),
      ] }] });
    },
    fetchJson: async () => opcoes.ip || { city: 'Campinas', region: 'São Paulo' },
  });
  return { snap, chamadas };
}

test('snap: lista só incorporável, sem estreia e sem só-membros', async () => {
  const { snap } = snapFixture();
  const r = await snap.buscar('lofi');
  assert.equal(r.ok, true);
  assert.deepEqual(r.itens.map(i => i.video_id),
    ['aaaaaaaaaaa', 'eeeeeeeeeee']);
  assert.equal(r.itens[0].titulo, 'Oficial aaaaaaaaaaa');
  assert.match(r.itens[0].embed,
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/aaaaaaaaaaa\?/);
  assert.match(r.itens[0].embed, /cc_load_policy=0/);
  assert.match(r.itens[0].embed, /enablejsapi=1/);
  assert.equal(r.itens[1].ao_vivo, true);
  assert.deepEqual(r.continuacao,
    { token: 'token-pagina-2-abcdef', chave: 'AIzaFixture1234567890' });
});

test('snap: carregar mais via continuação, filtro vale na página 2', async () => {
  const { snap, chamadas } = snapFixture();
  const r = await snap.buscar('lofi',
    { token: 'token-pagina-2-abcdef', chave: 'AIzaFixture1234567890' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.itens.map(i => i.video_id), ['fffffffffff']);
  assert.ok(chamadas.some(u => u.includes('youtubei/v1/search')));
  const invalida = await snap.buscar('lofi', { token: 'x', chave: 'y' });
  assert.equal(invalida.ok, false);
});

test('snap: sem rede e termo vazio são erro pt-BR honesto', async () => {
  const { snap } = snapFixture({ semRede: true });
  assert.match((await snap.buscar('lofi')).erro, /Sem internet/);
  assert.match((await snap.buscar('  ')).erro, /Digite o que assistir/);
});

test('snap: escolhido confirma embed; bloqueado/inválido não encaixa', async () => {
  const { snap } = snapFixture();
  const bom = await snap.escolhido('aaaaaaaaaaa');
  assert.equal(bom.ok, true);
  assert.match(bom.embed, /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);
  assert.equal((await snap.escolhido('ddddddddddd')).ok, false);
  assert.equal((await snap.escolhido('curto')).ok, false);
});

test('snap: notícias usa IP aproximado rotulado, ao vivo primeiro', async () => {
  const { snap } = snapFixture();
  const r = await snap.noticiasRegiao('');
  assert.equal(r.ok, true);
  assert.equal(r.local, 'Campinas, São Paulo');
  assert.equal(r.precisao, 'aproximada (IP)');
  assert.equal(r.itens[0].ao_vivo, true);
  const informada = await snap.noticiasRegiao('Santos');
  assert.equal(informada.local, 'Santos');
  assert.equal(informada.precisao, 'cidade informada');
});

test('snap: notícias indisponível vira erro tratado, sem inventar canal', async () => {
  const { snap } = snapFixture({ semRede: true });
  const r = await snap.noticiasRegiao('Santos');
  assert.equal(r.ok, false);
  assert.match(r.erro, /Não achei notícias ao vivo de Santos/);
});

test('pip: espelho validado (modo/canto/foco/volume), fechar solta foco', () => {
  const { snap } = snapFixture();
  let r = snap.pipAcao({ aberto: true, modo: 'dividida',
    canto: 'esq-baixo', foco: 'pip', volume: 140, titulo: 'x'.repeat(200) });
  assert.equal(r.pip.volume, 100);
  assert.equal(r.pip.titulo.length, 120);
  assert.equal(snap.pipAberto(), true);
  r = snap.pipAcao({ aberto: false, modo: 'invalido', canto: 'meio' });
  assert.equal(r.pip.foco, 'jogo');
  assert.equal(r.pip.modo, 'dividida'); // inválido não sobrescreve
  assert.equal(snap.pipAberto(), false);
});

test('filtro: título sobre estreia não sai; selo sai', () => {
  assert.equal(motivoFiltrar(vr('aaaaaaaaaaa', 'Como foi a estreia').videoRenderer), null);
  assert.equal(motivoFiltrar({ upcomingEventData: {} }), 'estreia');
  assert.equal(motivoFiltrar({ badges: [{ metadataBadgeRenderer:
    { label: 'Somente para membros' } }] }), 'so-membros');
  const html = paginaBusca([vr('aaaaaaaaaaa', 'Bom'),
    vr('bbbbbbbbbbb', 'Membros', { metadataBadges: [
      { metadataBadgeRenderer: { label: 'Members only' } }] })]);
  assert.deepEqual(candidatosDeHtml(html).map(i => i.video_id),
    ['aaaaaaaaaaa']);
});

test('adaptador: /api/snap e /api/pip ligados, escolher NÃO abre YouTube', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-adapt-'));
  const { snap } = snapFixture();
  let abriuYoutube = 0;
  const adaptador = new Adaptador({
    pastaDados: pasta, snap,
    youtube: { abrir: () => { abriuYoutube++; } },
  });
  const lista = await adaptador.api('/api/snap', { termo: 'lofi' });
  assert.equal(lista.ok, true);
  assert.ok(lista.itens.length >= 1);
  const escolhido = await adaptador.api('/api/snap',
    { video_id: lista.itens[0].video_id });
  assert.equal(escolhido.ok, true);
  assert.equal(abriuYoutube, 0);
  const pip = await adaptador.api('/api/pip',
    { aberto: true, modo: 'flutuante', canto: 'dir-topo', volume: 55 });
  assert.equal(pip.pip.volume, 55);
  assert.equal(adaptador.snap.pipAberto(), true);
  // São Paulo padrão do clima não vira "cidade informada" nas notícias
  const noticias = await adaptador.api('/api/snap', { noticias_regiao: true });
  assert.equal(noticias.precisao, 'aproximada (IP)');
});

test('youtube preload: B curto volta (Escape 1x), B segurado sai 1x', () => {
  const enviados = [];
  const passo = preload.criarControlador((c, v) => enviados.push([c, v]));
  const solto = { Escape: false };
  passo({ Escape: true }, 0);
  passo(solto, 200);
  assert.deepEqual(enviados, [['webapp:key', 'Escape']]);
  enviados.length = 0;
  passo({ Escape: true }, 1000);
  passo({ Escape: true }, 1500);
  passo({ Escape: true }, 1900);
  passo({ Escape: true }, 2600);
  passo(solto, 2700);
  assert.deepEqual(enviados,
    [['webapp:key', 'Escape'], ['youtube:sair', undefined]]);
});

test('youtube tema: foto aprovada, sem marca, sem esconder aba, leve', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'youtube-tema.css'), 'utf8');
  const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // véu rosa/roxo sobre o vídeo, trilho vidro, foco rosa anel branco
  assert.match(css, /linear-gradient\(115deg,\s*rgba\(255,0,90/);
  assert.match(css, /ytlr-guide-response/);
  assert.match(css, /linear-gradient\(135deg, #ff2e88, #ff1744\)/);
  assert.match(css, /outline: 3px solid #fff/);
  // nenhuma aba some, nada sai do layout/foco
  assert.doesNotMatch(semComentarios, /display\s*:\s*none/);
  assert.doesNotMatch(semComentarios, /visibility\s*:\s*hidden/);
  assert.doesNotMatch(semComentarios, /transform\s*:/);
  // sem nome/marca desenhado dentro do YouTube
  assert.doesNotMatch(semComentarios, /content\s*:/);
  // classe interna .starkos-jogos nao e marca visivel; texto sim seria
  assert.doesNotMatch(semComentarios, /["']STARKOS["']/);
  // sem fundo preto sólido cobrindo a tela
  assert.doesNotMatch(semComentarios,
    /(html|body|ytlr-app)[^{]*\{[^}]*background(-color)?\s*:\s*(#000|black|rgb\(0,\s*0,\s*0\))/);
  // ícone Jogos em contorno continua
  assert.match(css, /starkos-jogos/);
  assert.match(css, /data:image\/svg\+xml/);
  // leve: nenhum observer; marcação Jogos limitada no main
  const main = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'youtube-main.js'), 'utf8');
  assert.doesNotMatch(main, /MutationObserver/);
  assert.match(main, /tentativas < 12/);
  const pre = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'youtube-preload.js'), 'utf8');
  assert.doesNotMatch(pre, /MutationObserver/);
});

test('shell: snap ligado, L3/LB+RB/cantos no código, sem abrir app', () => {
  const shell = fs.readFileSync(
    path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  assert.doesNotMatch(shell, /"\/api\/snap":/);
  assert.doesNotMatch(shell, /"\/api\/pip":/);
  assert.match(shell, /#snap\.tam-pequeno\{width:25vw\}/);
  assert.match(shell, /body\.comSnapDividida main\{width:75vw\}/);
  assert.match(shell, /dividida-esq/);
  assert.match(shell, /comboSnap/); // LB+RB fecha
  assert.match(shell, /alternarSnapTamanho/); // L3 amplia/reduz
  assert.match(shell, /snapProximoIndisponivel/);
  assert.match(shell, /Buscar outro vídeo/);
  // escolherSnap só embed: nenhum lancar youtube nesse caminho
  const trecho = shell.slice(shell.indexOf('async function escolherSnap'),
    shell.indexOf('let snapPlayer='));
  assert.doesNotMatch(trecho, /lancar|abrirYouTube|app:"youtube"/);
});
