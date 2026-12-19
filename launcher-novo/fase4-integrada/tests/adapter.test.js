'use strict';
/*
 * Testes do adaptador/scan/loja/downloads com fixtures no formato REAL:
 *  - libraryfolders.vdf + appmanifest_*.acf da Steam (instalado,
 *    adquirido sem instalação completa, redistributable fora);
 *  - manifest .item da Epic (com e sem executável);
 *  - JSON do Get-AppxPackage/Get-StartApps (UWP + peça do Windows fora);
 *  - atalho .url de Steam (não prova instalação) e .lnk com alvo;
 *  - ROM de emulador com capa do pacote;
 *  - featured/appdetails da Steam (formato da API pública);
 *  - progresso de download lido do appmanifest.
 * Rodar: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Adaptador } = require('../src/adapter');
const { normalizarFonte, aplicarSelos } = require('../src/selos');

function fixture() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'stark-novo-teste-'));
  // --- Steam: biblioteca principal + segunda biblioteca no libraryfolders
  const steam = path.join(raiz, 'Steam');
  const lib2 = path.join(raiz, 'Biblioteca2');
  fs.mkdirSync(path.join(steam, 'steamapps', 'common', 'Stumble Guys'), { recursive: true });
  fs.mkdirSync(path.join(lib2, 'steamapps', 'common'), { recursive: true });
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"
{
\t"0"
\t{
\t\t"path"\t\t"${steam.replace(/\\/g, '\\\\')}"
\t\t"label"\t\t""
\t}
\t"1"
\t{
\t\t"path"\t\t"${lib2.replace(/\\/g, '\\\\')}"
\t\t"label"\t\t""
\t}
}
`);
  const acf = (id, nome, flags, installdir, extra = '') => `"AppState"
{
\t"appid"\t\t"${id}"
\t"Universe"\t\t"1"
\t"name"\t\t"${nome}"
\t"StateFlags"\t\t"${flags}"
\t"installdir"\t\t"${installdir}"
${extra}}
`;
  // Instalado de verdade: StateFlags 4 + pasta presente
  fs.writeFileSync(path.join(steam, 'steamapps', 'appmanifest_1677740.acf'),
    acf(1677740, 'Stumble Guys', 4, 'Stumble Guys'));
  // Adquirido sem instalação completa: manifest presente, flags sem o 4,
  // pasta ausente, download parcial registrado
  fs.writeFileSync(path.join(lib2, 'steamapps', 'appmanifest_730.acf'),
    acf(730, 'Counter-Strike 2', 1026, 'Counter-Strike Global Offensive',
      '\t"BytesToDownload"\t\t"1000000"\n\t"BytesDownloaded"\t\t"420000"\n'));
  // Redistributable: fora da biblioteca e dos selos
  fs.writeFileSync(path.join(steam, 'steamapps', 'appmanifest_228980.acf'),
    acf(228980, 'Steamworks Common Redistributables', 4, 'Steamworks Shared'));

  // --- Epic: um instalado (exe presente), um adquirido (sem exe)
  const epicDir = path.join(raiz, 'EpicManifests');
  const epicJogo = path.join(raiz, 'EpicGames', 'Fortnite');
  fs.mkdirSync(path.join(epicJogo, 'FortniteGame', 'Binaries', 'Win64'), { recursive: true });
  fs.writeFileSync(path.join(epicJogo, 'FortniteGame', 'Binaries', 'Win64', 'FortniteClient-Win64-Shipping.exe'), 'MZ');
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(path.join(epicDir, 'fortnite.item'), JSON.stringify({
    AppName: 'Fortnite', DisplayName: 'Fortnite', AppCategories: ['games'],
    InstallLocation: epicJogo,
    LaunchExecutable: 'FortniteGame/Binaries/Win64/FortniteClient-Win64-Shipping.exe',
    CatalogNamespace: 'fn', CatalogItemId: 'abc',
  }));
  fs.writeFileSync(path.join(epicDir, 'rocket.item'), JSON.stringify({
    AppName: 'RocketLeague', DisplayName: 'Rocket League', AppCategories: ['games'],
    InstallLocation: path.join(raiz, 'EpicGames', 'RocketLeague'),
    LaunchExecutable: 'Binaries/Win64/RocketLeague.exe',
    CatalogNamespace: 'rl', CatalogItemId: 'def',
  }));

  // --- Atalhos: .url Steam (não prova), .lnk com alvo existente
  const atalhos = path.join(raiz, 'Atalhos');
  fs.mkdirSync(atalhos, { recursive: true });
  fs.writeFileSync(path.join(atalhos, 'Jogo So Atalho.url'),
    '[InternetShortcut]\nURL=steam://rungameid/999999\n');
  fs.writeFileSync(path.join(atalhos, 'Roblox Player.lnk'), 'lnk-fake');
  const exeRoblox = path.join(raiz, 'Roblox', 'RobloxPlayerBeta.exe');
  fs.mkdirSync(path.dirname(exeRoblox), { recursive: true });
  fs.writeFileSync(exeRoblox, 'MZ');

  // --- Emulador: ROM com capa do pacote; capa solta não vira jogo
  const jogosStark = path.join(raiz, 'Jogos StarkOS');
  fs.mkdirSync(path.join(jogosStark, 'PS2', 'Jogo de Teste'), { recursive: true });
  fs.writeFileSync(path.join(jogosStark, 'PS2', 'Jogo de Teste', 'SLUS 123.45 Jogo de Teste.iso'), 'iso');
  fs.writeFileSync(path.join(jogosStark, 'PS2', 'Jogo de Teste', 'capa.jpg'), 'jpg');
  fs.writeFileSync(path.join(jogosStark, 'PS2', 'so-capa.jpg'), 'jpg');

  const startAppsJson = JSON.stringify([
    { Name: 'Netflix', AppID: '4DF9E0F8.Netflix_mcm4njqhnhss8!Netflix.App', Loc: 'C:\\Program Files\\WindowsApps\\Netflix' },
    { Name: 'Configurações', AppID: 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel', Loc: '' },
    { Name: 'Minecraft', AppID: 'Microsoft.MinecraftUWP_8wekyb3d8bbwe!Game', Loc: 'C:\\XboxGames\\Minecraft' },
  ]);

  const dados = path.join(raiz, 'dados');
  const abertos = [];
  const adaptador = new Adaptador({
    pastaDados: dados,
    scanOpcoes: {
      raizSteam: steam,
      dirManifestsEpic: epicDir,
      dirsAtalhos: [atalhos],
      alvosLnk: { [path.join(atalhos, 'Roblox Player.lnk')]: exeRoblox },
      startAppsJson,
      pastaJogosStark: jogosStark,
    },
    abrirExterno: async url => { abertos.push(url); },
    abrirItem: async item => { abertos.push('item:' + item.id); return { ok: true }; },
    fetchJsonLoja: async url => {
      if (url.includes('featuredcategories')) {
        return {
          top_sellers: { items: [
            { id: 1677740, name: 'Stumble Guys', final_price: 0, header_image: 'https://x/h.jpg', discount_percent: 0 },
            { id: 1245620, name: 'ELDEN RING', final_price: 22990, header_image: 'https://x/e.jpg', discount_percent: 0 },
          ] },
          specials: { items: [] }, new_releases: { items: [] }, coming_soon: { items: [] },
        };
      }
      if (url.includes('appdetails')) {
        return { 1245620: { success: true, data: {
          name: 'ELDEN RING', is_free: false,
          price_overview: { final: 22990, final_formatted: 'R$ 229,90', discount_percent: 0 },
          short_description: 'Um RPG de ação.', about_the_game: 'Sobre o jogo.',
          header_image: 'https://x/e.jpg', background_raw: 'https://x/bg.jpg',
          screenshots: [{ path_thumbnail: 'https://x/t.jpg', path_full: 'https://x/f.jpg' }],
          movies: [{ name: 'Trailer', thumbnail: 'https://x/m.jpg',
            mp4: { max: 'https://x/movie_max.mp4', 480: 'https://x/movie_480.mp4' } },
            { name: 'HLS', thumbnail: '', mp4: { max: 'https://x/movie.m3u8' } }],
          genres: [{ id: '1', description: 'Ação' }],
          developers: ['FromSoftware'], publishers: ['Bandai Namco'],
          release_date: { date: '25/fev./2022', coming_soon: false },
          required_age: 16, controller_support: 'full',
          categories: [{ id: 28, description: 'Compat. total com controle' }],
          supported_languages: 'Inglês, Português (Brasil)',
          pc_requirements: { minimum: 'Memória: 12 GB de RAM. Armazenamento: 60 GB de espaço disponível' },
        } } };
      }
      return null;
    },
    fetchJsonClima: async () => ({
      current: { temperature_2m: 24.6, apparent_temperature: 25.1, is_day: 1, weather_code: 1 },
    }),
  });
  return { raiz, adaptador, abertos, steam, lib2 };
}

test('fonte normalizada: rótulo de exibição vira id canônico (regressão 1.4.6)', () => {
  assert.equal(normalizarFonte('Steam (Brasil)'), 'steam');
  assert.equal(normalizarFonte('steam'), 'steam');
  assert.equal(normalizarFonte('Epic Games'), 'epic');
  assert.equal(normalizarFonte('Microsoft Store'), 'msstore');
  assert.equal(normalizarFonte('loja inventada'), '');
});

test('selo só com prova: sem prova, nem instalado nem adquirido', () => {
  const provas = { instalados: new Set(['steam:1']), adquiridos: new Set(['steam:2']) };
  assert.deepEqual(
    aplicarSelos({ id: 'steam:1', fonte_id: 'steam', app_id: '1' }, provas),
    { instalado: true, adquirido: true, estado: 'instalado' });
  assert.deepEqual(
    aplicarSelos({ id: 'steam:2', fonte: 'Steam (Brasil)', app_id: '2' }, provas),
    { instalado: false, adquirido: true, estado: 'adquirido' });
  assert.deepEqual(
    aplicarSelos({ id: 'steam:3', fonte_id: 'steam', app_id: '3', gratis: true }, provas),
    { instalado: false, adquirido: false, estado: '' });
});

test('dashboard: scan real com selos por prova', async () => {
  const { adaptador } = fixture();
  const d = await adaptador.api('/api/dashboard');
  assert.equal(d.ok, true);
  const nomes = d.jogos.map(j => j.nome);
  assert.ok(nomes.includes('Stumble Guys'), 'Steam instalado entra');
  assert.ok(nomes.includes('Fortnite'), 'Epic instalado entra');
  assert.ok(nomes.includes('Minecraft'), 'UWP jogo entra');
  assert.ok(nomes.includes('Roblox Player'), 'atalho com alvo entra');
  assert.ok(nomes.some(n => n.includes('Jogo de Teste')), 'ROM de emulador entra');
  assert.ok(!nomes.includes('Counter-Strike 2'), 'adquirido sem instalar não é biblioteca');
  assert.ok(!nomes.includes('Rocket League'), 'Epic sem exe não é biblioteca');
  assert.ok(!nomes.some(n => /Redistributable/.test(n)), 'redistributable fora');
  assert.ok(!nomes.includes('Jogo So Atalho'), '.url Steam não prova instalação');

  const stumble = d.jogos.find(j => j.nome === 'Stumble Guys');
  assert.equal(stumble.instalado, true);
  assert.equal(stumble.estado, 'instalado');
  const cs2 = d.adquiridos.find(j => j.nome === 'Counter-Strike 2');
  assert.ok(cs2, 'manifest sem instalação completa vira adquirido');
  assert.equal(cs2.instalado, false);
  assert.equal(cs2.adquirido, true);
  const rl = d.adquiridos.find(j => j.nome === 'Rocket League');
  assert.equal(rl.estado, 'adquirido');

  assert.ok(d.apps.some(a => a.nome === 'Netflix'), 'UWP app entra');
  assert.ok(!d.apps.some(a => a.nome === 'Configurações'), 'peça do Windows fora');
  // Destaque da loja: instalado só quem tem prova; ELDEN RING sem selo
  const elden = d.destaques.find(j => j.nome === 'ELDEN RING');
  assert.equal(elden.instalado, false);
  assert.equal(elden.adquirido, false);
  const stumbleLoja = d.destaques.find(j => j.nome === 'Stumble Guys');
  assert.equal(stumbleLoja.instalado, true);
  // Clima + saudação na faixa
  assert.match(d.home_extras.clima.texto, /São Paulo · 25°C/);
  assert.match(d.home_extras.saudacao.texto, /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)$/);
});

test('loja: catálogo, página do jogo e meus (só provados)', async () => {
  const { adaptador } = fixture();
  const cat = await adaptador.api('/api/loja/catalogo?secao=descobrir');
  assert.equal(cat.ok, true);
  assert.equal(cat.fileiras[0].titulo, 'Mais vendidos');

  const pagina = await adaptador.api('/api/loja/jogo?id=1245620');
  assert.equal(pagina.ok, true);
  assert.equal(pagina.jogo.preco, 'R$ 229,90');
  assert.equal(pagina.jogo.controle, 'completo');
  assert.equal(pagina.jogo.portugues, true);
  assert.equal(pagina.jogo.instalado, false);
  assert.equal(pagina.jogo.adquirido, false);
  // Trailer leve primeiro; HLS fora
  assert.equal(pagina.jogo.trailers.length, 1);
  assert.match(pagina.jogo.trailers[0].url, /480/);

  const meus = await adaptador.api('/api/loja/catalogo?secao=meus');
  const nomes = meus.itens.map(i => i.nome);
  assert.ok(nomes.includes('Stumble Guys') && nomes.includes('Counter-Strike 2'));
  assert.ok(!nomes.includes('ELDEN RING'), 'catálogo não vira posse');
});

test('downloads: baixar Steam aceita fonte de exibição e acompanha manifest', async () => {
  const { adaptador, abertos } = fixture();
  await adaptador.api('/api/dashboard'); // popula libsSteam do scan
  // Formato real da vitrine que quebrou na 1.4.6:
  const r = await adaptador.api('/api/downloads/fila', {
    acao: 'baixar', fonte: 'Steam (Brasil)', app_id: 'steam:730',
    nome: 'Counter-Strike 2', capa: '', gratis: true,
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  // O manifest parcial já estava baixando: a fila detectou sozinha
  // (ja_na_fila) ou pediu a instalação à Steam — nunca "loja desconhecida".
  assert.ok(r.ja_na_fila || abertos.includes('steam://install/730'));
  const item = r.itens.find(i => i.id === 'steam:730');
  assert.ok(item);
  // Progresso real do manifest da fixture: 420000/1000000 = 42%
  assert.equal(item.estado, 'baixando');
  assert.equal(item.percento, 42);

  const novo = await adaptador.api('/api/downloads/fila', {
    acao: 'baixar', fonte: 'Steam (Brasil)', app_id: '1245620', nome: 'ELDEN RING',
  });
  assert.equal(novo.ok, true, JSON.stringify(novo));
  assert.ok(abertos.includes('steam://install/1245620'));

  const desconhecida = await adaptador.api('/api/downloads/fila', {
    acao: 'baixar', fonte: 'loja inventada', app_id: 'x', nome: 'X',
  });
  assert.equal(desconhecida.ok, false);
  assert.match(desconhecida.erro, /loja desconhecida/);

  const epic = await adaptador.api('/api/downloads/fila', {
    acao: 'baixar', fonte_id: 'epic', app_id: 'abc', nome: 'Jogo Epic',
  });
  assert.equal(epic.ok, false);
  assert.equal(epic.codigo, 'fase1-nao-ligado');

  const jaInstalado = await adaptador.api('/api/downloads/fila', {
    acao: 'baixar', fonte_id: 'steam', app_id: '1677740', nome: 'Stumble Guys',
  });
  assert.equal(jaInstalado.ja_instalado, true);
});

test('conta local: criar, atualizar, credencial com hash, compras só provadas', async () => {
  const { adaptador } = fixture();
  const criada = await adaptador.api('/api/conta', {
    acao: 'criar', gamertag: 'JoaoTeste', foto: 'personagem:1', credencial: 'segredo-teste',
  });
  assert.equal(criada.ok, true);
  assert.equal(criada.atual.gamertag, 'JoaoTeste');
  assert.equal(JSON.stringify(criada).includes('segredo-teste'), false);

  await adaptador.api('/api/dashboard'); // scan registra compras provadas
  const estado = await adaptador.api('/api/conta');
  assert.ok(estado.atual.compras.some(c => c.item_id === 'steam:1677740')); // formato da shell
  assert.ok(estado.atual.compras.some(c => c.item_id === 'steam:730'));
  assert.ok(!estado.atual.compras.some(c => c.item_id === 'steam:1245620'), 'catálogo não vira compra');

  const sair = await adaptador.api('/api/conta', { acao: 'sair' });
  assert.equal(sair.atual, null);
  const errada = await adaptador.api('/api/conta', {
    acao: 'entrar', id: criada.atual.id, credencial: 'errada',
  });
  assert.equal(errada.ok, false);
  const certa = await adaptador.api('/api/conta', {
    acao: 'entrar', id: criada.atual.id, credencial: 'segredo-teste',
  });
  assert.equal(certa.ok, true);
});

test('pin, recente, desejos e rotas de fase seguinte honestas', async () => {
  const { adaptador } = fixture();
  const pin = await adaptador.api('/api/pin', { id: 'steam:1677740' });
  assert.deepEqual(pin.pins, ['steam:1677740']);
  const despin = await adaptador.api('/api/pin', { id: 'steam:1677740' });
  assert.deepEqual(despin.pins, []);

  const desejo = await adaptador.api('/api/loja/desejos', {
    id: 'steam:1245620', steam_id: '1245620', nome: 'ELDEN RING',
    preco_quando_marcou: 22990, desejado: true, acao: 'adicionar',
  });
  assert.equal(desejo.ok, true);
  assert.equal(desejo.desejos.length, 1);
  // Desejo NÃO vira selo de adquirido
  const pagina = await adaptador.api('/api/loja/jogo?id=1245620');
  assert.equal(pagina.jogo.adquirido, false);

  // Guide ligada (Fase 2) e Snap ligado (Fase 3): sem termo, erro
  // honesto de busca vazia — nunca mais fase1-nao-ligado.
  const snapVazio = await adaptador.api('/api/snap', {});
  assert.equal(snapVazio.ok, false);
  assert.match(snapVazio.erro, /Digite o que assistir/);
  for (const rota of ['/api/teclado-web']) {
    const r = await adaptador.api(rota, {});
    assert.equal(r.ok, false, rota);
    assert.equal(r.codigo, 'fase1-nao-ligado', rota);
  }
  assert.equal((await adaptador.api('/api/cursor', {})).codigo, 'cursor-nao-ligado');
  assert.equal((await adaptador.api('/api/power', {})).ok, false);
  assert.equal((await adaptador.api('/api/social')).nuvem, false);
  const desconhecida = await adaptador.api('/api/nao-existe');
  assert.equal(desconhecida.codigo, 'rota-desconhecida');

  const atu = await adaptador.api('/api/atualizacao');
  assert.equal(atu.disponivel, false);
  const atuAcao = await adaptador.api('/api/atualizacao', { acao: 'instalar', confirmar: true });
  assert.equal(atuAcao.ok, false);
});

test('abrir: só item instalado conhecido do scan', async () => {
  const { adaptador, abertos } = fixture();
  const ok = await adaptador.api('/api/abrir-jogo', { id: 'steam:1677740' });
  assert.equal(ok.ok, true);
  assert.ok(abertos.includes('item:steam:1677740'));
  const naoInstalado = await adaptador.api('/api/abrir-jogo', { id: 'steam:730' });
  assert.equal(naoInstalado.ok, false);
  assert.equal(naoInstalado.codigo, 'nao-instalado');
  const inventado = await adaptador.api('/api/abrir-jogo', { id: 'steam:999999' });
  assert.equal(inventado.ok, false);
});
