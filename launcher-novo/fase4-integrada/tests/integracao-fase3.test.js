'use strict';
/* Fase 3 INTEGRADA: contratos cruzados das quatro mãos.
 * - Start do Navegador baixa pela Galeria da mão perfil/ajustes
 *   (/api/galeria acao:'baixar'), uma Galeria só: listar, plano de
 *   fundo e remover (lixeira) no mesmo contrato.
 * - Busca universal de vídeos depende do Snap (escolherSnap), sem
 *   abrir o app YouTube.
 * - X clique direito em tudo; nenhum texto "B clique direito".
 * - Rotas das quatro mãos ligadas no adaptador. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarNavegador } = require('../src/navegador-main');
const { Adaptador } = require('../src/adapter');

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64');

function montarIntegrado() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fase3-int-'));
  let adaptador = null;
  const youtubeChamadas = [];
  // Mesmo desenho do main.js: navegador nasce antes, baixarGaleria
  // é closure preguiçosa p/ o adaptador que ainda vai nascer.
  const nav = criarNavegador({
    pastaDados: tmp, telaCheia: false,
    aoPapelParede: async (tipo, caminho) => adaptador.api(
      '/api/home-config', { papel_parede: { tipo, caminho } }),
    baixarGaleria: async corpo => adaptador.api(
      '/api/galeria', { acao: 'baixar', ...corpo }),
  });
  adaptador = new Adaptador({
    pastaDados: tmp, navegador: nav,
    snap: { // fake declarado: rede real é teste no PC dele
      pip: { aberto: false, modo: 'flutuante', canto: 'dir-topo', volume: 80 },
      pipAberto: () => false,
      pipAcao: corpo => ({ ok: true, pip: corpo }),
      buscar: async termo => ({ ok: true, itens: [{ video_id: 'aaaaaaaaaaa', titulo: termo }] }),
      escolhido: async video_id => ({ ok: true, video_id,
        embed: 'https://www.youtube-nocookie.com/embed/' + video_id }),
      noticiasRegiao: async () => ({ ok: false, erro: 'sem rede (fake)' }),
    },
    youtube: { abrir: async (...a) => { youtubeChamadas.push(a); return { ok: true }; } },
    // fetchMidia = sessão do Navegador no main; aqui, fake declarado.
    fetchMidia: async url => ({
      ok: true, status: 200,
      headers: { get: () => 'image/png' },
      arrayBuffer: async () => PNG_1PX.buffer.slice(
        PNG_1PX.byteOffset, PNG_1PX.byteOffset + PNG_1PX.byteLength),
    }),
    scanOpcoes: { raizSteam: path.join(tmp, 'sem'), dirsAtalhos: [],
      startAppsJson: '[]', pastaJogosStark: path.join(tmp, 'sem2') },
    abrirExterno: async () => {}, abrirItem: async () => ({ ok: true }),
    fetchJsonClima: async () => null, fetchJsonLoja: async () => null,
  });
  return { tmp, nav, adaptador, youtubeChamadas };
}

test('Start do Navegador baixa pela Galeria perfil: listar/papel/remover', async () => {
  const { tmp, nav, adaptador } = montarIntegrado();
  const r = await nav.baixarMidia({
    url: 'https://exemplo.com/arte.png', tipo: 'foto', comoPapel: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(fs.existsSync(r.caminho));
  assert.ok(r.caminho.startsWith(path.join(tmp, 'galeria') + path.sep));
  assert.equal(r.papel.ok, true);
  const lista = await adaptador.api('/api/galeria');
  assert.equal(lista.total, 1);
  assert.equal(lista.itens[0].caminho, r.caminho);
  const extras = await adaptador.api('/api/home-extras');
  assert.equal(extras.aparencia.papel_parede.caminho, r.caminho);
  const removido = await adaptador.api('/api/galeria',
    { acao: 'remover', caminho: r.caminho });
  assert.equal(removido.ok, true);
  assert.equal(removido.total, 0);
  assert.equal(fs.readdirSync(path.join(tmp, 'lixeira-galeria')).length, 1);
});

test('Start em foto embutida (data:) entra na Galeria; data: não-mídia recusa', async () => {
  const { nav, adaptador } = montarIntegrado();
  const dataUrl = 'data:image/png;base64,' + PNG_1PX.toString('base64');
  const r = await nav.baixarMidia({ url: dataUrl, tipo: 'foto' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await adaptador.api('/api/galeria')).total, 1);
  const ruim = await adaptador.api('/api/galeria',
    { acao: 'baixar', url: 'data:text/html;base64,PHNjcmlwdD4=' });
  assert.equal(ruim.ok, false);
  assert.equal((await adaptador.api('/api/galeria')).total, 1);
  const blob = await nav.baixarMidia({ url: 'blob:https://a.com/x', tipo: 'video' });
  assert.equal(blob.ok, false);
  assert.equal(blob.codigo, 'blob');
});

test('rotas das quatro mãos ligadas; Snap/busca não abre app YouTube', async () => {
  const { adaptador, youtubeChamadas } = montarIntegrado();
  for (const rota of ['/api/galeria', '/api/acesso-remoto',
    '/api/armazenamento', '/api/navegador/estado']) {
    const r = await adaptador.api(rota);
    assert.equal(r.ok, true, rota + ' -> ' + JSON.stringify(r));
  }
  const pip = await adaptador.api('/api/pip');
  assert.equal(pip.ok, true);
  assert.equal(pip.pip.aberto, false);
  // Escolher vídeo do Snap (caminho da busca universal) é embed,
  // nunca launch do YouTube.
  const lista = await adaptador.api('/api/snap', { termo: 'lofi' });
  assert.equal(lista.ok, true);
  const escolhido = await adaptador.api('/api/snap',
    { video_id: lista.itens[0].video_id });
  assert.equal(escolhido.ok, true, JSON.stringify(escolhido));
  assert.equal(youtubeChamadas.length, 0);
});

test('shell: busca de vídeos via Snap, X direito, nenhum B clique direito', () => {
  const raiz = path.join(__dirname, '..');
  const shell = fs.readFileSync(
    path.join(raiz, 'renderer', 'index.html'), 'utf8');
  assert.ok(shell.includes('api("/api/snap",{termo}'),
    'busca universal chama /api/snap');
  assert.ok(shell.includes('escolherSnap(v)'),
    'A no vídeo da busca encaixa Snap');
  assert.ok(shell.includes('X clique direito'));
  const varrer = dir => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? varrer(path.join(dir, e.name))
      : [path.join(dir, e.name)]);
  for (const arquivo of [...varrer(path.join(raiz, 'renderer')),
    ...varrer(path.join(raiz, 'src'))]) {
    if (!/\.(html|js|css)$/.test(arquivo)) continue;
    const texto = fs.readFileSync(arquivo, 'utf8');
    assert.ok(!/B (é |= )?clique direito/.test(texto),
      arquivo + ' anuncia B clique direito');
  }
  // main liga Start -> Galeria perfil + fetch da sessão do navegador
  const main = fs.readFileSync(path.join(raiz, 'src', 'main.js'), 'utf8');
  assert.ok(main.includes("adaptador.api('/api/galeria', { acao: 'baixar'"));
  assert.ok(main.includes("fromPartition('persist:starkos-novo-navegador')"));
  assert.ok(main.includes('pipAberto'), 'Guide sabe do PiP (Snap)');
});
