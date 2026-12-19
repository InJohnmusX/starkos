'use strict';
/*
 * Testes de INTEGRAÇÃO da Fase 1 (shell ↔ adaptador ↔ YouTube ↔
 * protocolo de recursos). Fixtures declaradas em pasta temporária —
 * não é o PC do João. Rodar: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Adaptador } = require('../src/adapter');
const {
  criarHandlerRecursos, resolverImagemLocal, validarArteLoja,
} = require('../src/recursos');

function fixture(extraDeps = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'stark-fase1-int-'));
  const steam = path.join(raiz, 'Steam');
  fs.mkdirSync(path.join(steam, 'steamapps', 'common', 'Stumble Guys'),
    { recursive: true });
  fs.writeFileSync(path.join(steam, 'steamapps', 'appmanifest_1677740.acf'),
    '"AppState"\n{\n\t"appid"\t\t"1677740"\n\t"name"\t\t"Stumble Guys"\n'
    + '\t"StateFlags"\t\t"4"\n\t"installdir"\t\t"Stumble Guys"\n}\n');
  fs.writeFileSync(path.join(steam, 'steamapps', 'appmanifest_999001.acf'),
    '"AppState"\n{\n\t"appid"\t\t"999001"\n\t"name"\t\t"Jogo Adquirido Exemplo"\n'
    + '\t"StateFlags"\t\t"1026"\n\t"installdir"\t\t"Adquirido"\n}\n');
  const abertos = [];
  const ytChamadas = [];
  const youtube = {
    abrir: url => { ytChamadas.push(['abrir', url || null]); },
    definirTema: async ligado => {
      ytChamadas.push(['tema', ligado]);
      return { aplicado: false, estado: ligado ? 'fechado' : 'desligado' };
    },
    diagnostico: async () => ({
      aplicado: true, estado: 'aplicado', alvos: 26,
      motivo: 'tema aplicado: 26 alvos ytlr-* contados na página',
      contagens: { 'ytlr-app': 1, 'ytlr-button': 14 },
    }),
    estado: () => ({ aberto: false, temaLigado: true }),
  };
  const adaptador = new Adaptador({
    pastaDados: path.join(raiz, 'dados'),
    scanOpcoes: {
      raizSteam: steam, dirManifestsEpic: path.join(raiz, 'sem-epic'),
      dirsAtalhos: [], startAppsJson: '[]',
      pastaJogosStark: path.join(raiz, 'sem-jogos'),
    },
    abrirExterno: async url => { abertos.push(url); },
    abrirItem: async item => { abertos.push('item:' + item.id); return { ok: true }; },
    fetchJsonLoja: async url => {
      if (url.includes('featuredcategories')) {
        return {
          top_sellers: { items: [
            { id: 1677740, name: 'Stumble Guys', final_price: 0, header_image: 'https://x/h.jpg' },
            { id: 1174180, name: 'Red Dead Redemption 2', final_price: 29990, header_image: 'https://x/r.jpg' },
          ] },
          specials: { items: [] }, new_releases: { items: [] }, coming_soon: { items: [] },
        };
      }
      if (url.includes('appdetails')) {
        return { 1174180: { success: true, data: {
          name: 'Red Dead Redemption 2', is_free: false,
          price_overview: { final: 29990, final_formatted: 'R$ 299,90', discount_percent: 0 },
          short_description: 'Oeste.', header_image: 'https://x/r.jpg',
          screenshots: [{ path_thumbnail: 'https://x/t1.jpg', path_full: 'https://x/f1.jpg' }],
          movies: [{ name: 'Trailer', thumbnail: 'https://x/m.jpg',
            mp4: { 480: 'https://x/movie_480.mp4' } }],
          genres: [{ description: 'Ação' }], developers: ['Rockstar Games'],
          release_date: { date: '5 de dezembro de 2019' }, required_age: 18,
          controller_support: 'full', categories: [{ id: 28, description: 'Controle' }],
          supported_languages: 'Português (Brasil)',
          pc_requirements: { minimum: 'Armazenamento: 119 GB de espaço disponível' },
          metacritic: { score: 93 },
        } } };
      }
      if (url.includes('search')) {
        return { total_count: 1, results_html:
          '<a data-ds-appid="1174180"><span class="title">Red Dead Redemption 2</span>'
          + '<span class="discount_final_price">R$ 299,90</span></a>' };
      }
      return null;
    },
    fetchJsonClima: async () => ({
      current: { temperature_2m: 24.4, apparent_temperature: 25, is_day: 1, weather_code: 3 },
    }),
    youtube,
    reiniciarInterface: async () => { abertos.push('reiniciar-interface'); },
    ...extraDeps,
  });
  return { raiz, adaptador, abertos, ytChamadas };
}

test('dashboard no contrato da shell: tipo/caminho/plataforma/apps sistema', async () => {
  const { adaptador } = fixture();
  const d = await adaptador.api('/api/dashboard');
  const stumble = d.jogos.find(j => j.nome === 'Stumble Guys');
  assert.equal(stumble.tipo, 'steam');
  assert.equal(stumble.caminho, 'steam:1677740');
  assert.equal(stumble.plataforma, 'Steam');
  assert.equal(stumble.appid, '1677740');
  assert.equal(stumble.instalado, true);
  // YouTube ligado entra como app do sistema; Navegador (fase 3) não.
  assert.ok(d.apps_biblioteca.some(a => a.app === 'youtube'
    && a.caminho === 'app:youtube' && a.instalado));
  assert.ok(!d.apps_biblioteca.some(a => a.app === 'navegador'));
  assert.ok(d.apps_biblioteca.some(a => a.app === 'steam'),
    'Steam provada pela biblioteca entra');
  assert.equal(d.armazenamento.starkos.livre, d.disco.livre);
  assert.deepEqual(d.downloads, [], 'compactados: vazio honesto, sem NaN');
  assert.ok(Array.isArray(d.fila_downloads));
  assert.ok(d.pins_info && typeof d.pins_info === 'object');
});

test('home-extras no formato da shell (saudação/clima/espaço objetos)', async () => {
  const { adaptador } = fixture();
  const r = await adaptador.api('/api/home-extras');
  assert.equal(typeof r.saudacao.texto, 'string');
  assert.equal(r.clima.disponivel, true);
  assert.equal(r.clima.clima.temperatura, 24);
  assert.equal(r.clima.clima.cidade, 'São Paulo');
  assert.match(r.espaco_livre.texto, /GB livres no Windows/);
});

test('YouTube: launch app:youtube abre, busca abre na busca, diag real', async () => {
  const { adaptador, ytChamadas } = fixture();
  const r1 = await adaptador.api('/api/launch', { app: 'youtube' });
  assert.equal(r1.ok, true);
  assert.deepEqual(ytChamadas[0], ['abrir', null]);
  const r2 = await adaptador.api('/api/launch',
    { app: 'youtube', busca: 'stumble guys' });
  assert.equal(r2.ok, true);
  assert.match(ytChamadas[1][1], /youtube\.com\/tv#\/search\?query=stumble%20guys/);
  const diag = await adaptador.api('/api/youtube-diag');
  assert.equal(diag.aplicado, true);
  assert.equal(diag.youtube_diag.tema_aplicado, true);
  assert.equal(diag.youtube_diag.alvos, 26);
  // home-config carrega o diagnóstico e o kill switch vale na hora
  const hc = await adaptador.api('/api/home-config');
  assert.equal(hc.config.youtube_diag.tema_aplicado, true);
  await adaptador.api('/api/home-config', { youtube_cara_starkos: false });
  assert.deepEqual(ytChamadas.at(-1), ['tema', false]);
});

test('YouTube sem módulo: não-ligado honesto, nunca sucesso fingido', async () => {
  const { adaptador } = fixture({ youtube: null });
  const r = await adaptador.api('/api/launch', { app: 'youtube' });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 'fase1-nao-ligado');
  const diag = await adaptador.api('/api/youtube-diag');
  assert.equal(diag.aplicado, false);
});

test('loja: página do jogo no vocabulário da shell (fotos/controle/tamanho)', async () => {
  const { adaptador } = fixture();
  const r = await adaptador.api('/api/loja/jogo?id=1174180');
  assert.equal(r.ok, true);
  assert.equal(r.jogo.controle, 'completo');
  assert.equal(r.jogo.tamanho_texto, '119 GB');
  assert.equal(r.jogo.metacritic, 93);
  assert.equal(r.jogo.fotos.length, 1);
  assert.equal(r.jogo.trailers[0].formato, 'mp4');
  assert.equal(r.jogo.instalado, false);
  assert.equal(r.jogo.adquirido, false, 'desconhecido sem selo inventado');
});

test('loja buscar: unificados (seus) + itens (Steam) + apps vazio honesto', async () => {
  const { adaptador } = fixture();
  const r = await adaptador.api('/api/loja/catalogo?secao=buscar&q=stumble');
  assert.equal(r.ok, true);
  assert.ok(r.unificados.some(i => i.nome === 'Stumble Guys' && i.instalado));
  assert.deepEqual(r.apps, []);
  assert.ok(r.fontes.some(f => f.id === 'microsoft' && f.estado === 'pronta'));
  assert.ok(r.fontes.some(f => f.id === 'gog' && f.estado === 'indisponivel'));
});

test('abrir-steam comprar abre página oficial; jogar só instalado provado', async () => {
  const { adaptador, abertos } = fixture();
  const comprar = await adaptador.api('/api/loja/abrir-steam',
    { id: '1174180', acao: 'comprar', nome: 'Red Dead Redemption 2' });
  assert.equal(comprar.ok, true);
  assert.ok(abertos.includes('https://store.steampowered.com/app/1174180'));
  const jogarDesconhecido = await adaptador.api('/api/loja/abrir-steam',
    { id: '1174180', acao: 'jogar', nome: 'Red Dead Redemption 2' });
  assert.equal(jogarDesconhecido.ok, false, 'não joga o que não é dele');
  const jogarInstalado = await adaptador.api('/api/loja/abrir-steam',
    { id: '1677740', acao: 'jogar', nome: 'Stumble Guys' });
  assert.equal(jogarInstalado.ok, true);
  const baixar = await adaptador.api('/api/loja/abrir-steam',
    { id: '999001', acao: 'instalar' });
  assert.equal(baixar.ok, false);
  assert.equal(baixar.codigo, 'use-fila');
});

test('rotas divergentes resolvidas sem fingir: ao-vivo/som/interface/trailer', async () => {
  const { adaptador, abertos } = fixture();
  assert.deepEqual(await adaptador.api('/api/ao-vivo'),
    { ok: true, tem_quadro: false, jogo_id: null, quando: 0 });
  const som = await adaptador.api('/api/som', { tipo: 'mover' });
  assert.equal(som.ok, false);
  assert.equal(som.codigo, 'som-local');
  const iface = await adaptador.api('/api/interface',
    { acao: 'reiniciar', confirmar: true });
  assert.equal(iface.ok, true);
  assert.ok(abertos.includes('reiniciar-interface'));
  const trailer = await adaptador.api('/api/loja/trailer-youtube?nome=X');
  assert.equal(trailer.ok, false);
  assert.equal(trailer.codigo, 'fase1-nao-ligado');
  const recurso = await adaptador.api('/api/imagem?path=/etc/passwd');
  assert.equal(recurso.codigo, 'recurso-protocolo');
});

test('outras maos/fases continuam nao-ligado honesto; Guide ligada', async () => {
  const { adaptador } = fixture();
  // Fase 3 integrada: backup-saves e snap saíram daqui (ligados).
  for (const rota of ['/api/descompactar', '/api/desinstalar']) {
    const r = await adaptador.api(rota, {});
    assert.equal(r.ok, false, rota);
    assert.equal(r.codigo, 'fase1-nao-ligado', rota);
  }
  assert.equal((await adaptador.api('/api/cursor', {})).codigo, 'cursor-nao-ligado');
  assert.equal((await adaptador.api('/api/menu-estado')).ok, true);
  assert.equal((await adaptador.api('/api/menu-janela', { acao: 'fechar' })).ok, true);
  assert.equal((await adaptador.api('/api/rede')).ok, true);
  const nav = await adaptador.api('/api/launch', { app: 'navegador' });
  assert.equal(nav.ok, false);
});

test('conta: compras provadas no formato da shell, sem inventar', async () => {
  const { adaptador } = fixture();
  await adaptador.api('/api/conta',
    { acao: 'criar', gamertag: 'teste', nome_exibicao: 'Teste' });
  await adaptador.api('/api/dashboard'); // scan registra compras provadas
  const conta = await adaptador.api('/api/conta');
  const compra = conta.atual.compras.find(c => c.item_id === 'steam:1677740');
  assert.ok(compra, 'compra provada registrada');
  assert.equal(compra.estado, 'provada-manifest');
  assert.equal(compra.loja, 'Steam');
  assert.equal(conta.atual.total_compras, conta.atual.compras.length);
  assert.ok(!conta.atual.compras.some(c => c.item_id === 'steam:1174180'),
    'catálogo não vira compra');
});

test('recursos: imagem só permitida, sem traversal nem symlink p/ fora', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'stark-rec-'));
  const dentro = path.join(raiz, 'permitido');
  const fora = path.join(raiz, 'fora');
  fs.mkdirSync(dentro); fs.mkdirSync(fora);
  const capa = path.join(dentro, 'capa.jpg');
  fs.writeFileSync(capa, 'jpg-fake');
  const segredo = path.join(fora, 'segredo.png');
  fs.writeFileSync(segredo, 'png-fake');
  fs.symlinkSync(segredo, path.join(dentro, 'link.png'));
  fs.writeFileSync(path.join(dentro, 'nota.txt'), 'texto');

  assert.ok(resolverImagemLocal(capa, [dentro]), 'imagem permitida resolve');
  assert.equal(resolverImagemLocal(segredo, [dentro]), null, 'fora da raiz');
  assert.equal(resolverImagemLocal(
    path.join(dentro, '..', 'fora', 'segredo.png'), [dentro]), null,
    'path traversal recusado');
  assert.equal(resolverImagemLocal(path.join(dentro, 'link.png'), [dentro]),
    null, 'symlink p/ fora recusado');
  assert.equal(resolverImagemLocal(path.join(dentro, 'nota.txt'), [dentro]),
    null, 'não-imagem recusada');
  assert.equal(resolverImagemLocal('capa.jpg', [dentro]), null,
    'relativo recusado');
  assert.equal(resolverImagemLocal('/etc/passwd', [dentro]), null);

  const handler = criarHandlerRecursos({ raizes: [dentro] });
  const okResp = await handler(new Request(
    'stark-novo://recurso/api/imagem?path=' + encodeURIComponent(capa)));
  assert.equal(okResp.status, 200);
  assert.equal(okResp.headers.get('content-type'), 'image/jpeg');
  for (const url of [
    'stark-novo://recurso/api/imagem?path=' + encodeURIComponent(segredo),
    'stark-novo://recurso/api/qualquer',
    'stark-novo://outro/api/imagem?path=' + encodeURIComponent(capa),
    'stark-novo://recurso/api/ao-vivo.png?v=1',
    'stark-novo://recurso/api/guide-fundo.png?gf=1',
  ]) {
    const r = await handler(new Request(url));
    assert.equal(r.status, 404, url);
  }
});

test('recursos: arte da loja só https steamstatic, sem proxy aberto', async () => {
  assert.ok(validarArteLoja(
    'https://cdn.cloudflare.steamstatic.com/steam/apps/1/header.jpg'));
  assert.equal(validarArteLoja('http://cdn.cloudflare.steamstatic.com/a.jpg'), null);
  assert.equal(validarArteLoja('https://evil.example/a.jpg'), null);
  assert.equal(validarArteLoja(
    'https://cdn.cloudflare.steamstatic.com.evil.example/a.jpg'), null);
  assert.equal(validarArteLoja(
    'https://user:pass@cdn.cloudflare.steamstatic.com/a.jpg'), null);
  assert.equal(validarArteLoja(
    'https://cdn.cloudflare.steamstatic.com/a.exe'), null);

  const handler = criarHandlerRecursos({
    raizes: [],
    buscar: async () => new Response(Buffer.from('img'),
      { headers: { 'Content-Type': 'image/jpeg' } }),
  });
  const r = await handler(new Request(
    'stark-novo://recurso/api/loja/arte?u=' + encodeURIComponent(
      'https://cdn.cloudflare.steamstatic.com/steam/apps/1/header.jpg')));
  assert.equal(r.status, 200);
  const r2 = await handler(new Request(
    'stark-novo://recurso/api/loja/arte?u=' + encodeURIComponent(
      'https://evil.example/a.jpg')));
  assert.equal(r2.status, 404);
});
