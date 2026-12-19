'use strict';
/* Fase 3 mão perfil/ajustes: galeria, plano de fundo, backup,
 * acesso remoto (só estado), perfil com recentes COM capa. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Galeria, estadoAcessoRemoto } = require('../src/galeria');
const { Estado } = require('../src/estado');
const { Adaptador } = require('../src/adapter');
const { resolverMidiaLocal } = require('../src/recursos');

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-aj-')); }

test('galeria lista fotos/vídeos e ignora o resto', () => {
  const d = tmp(); const g = path.join(d, 'galeria');
  fs.mkdirSync(g, { recursive: true });
  fs.writeFileSync(path.join(g, 'foto.png'), 'png');
  fs.writeFileSync(path.join(g, 'replay.mp4'), 'mp4');
  fs.writeFileSync(path.join(g, 'nota.txt'), 'x');
  const gal = new Galeria({ pastaDados: d, pastasGaleria: [g] });
  const r = gal.listar();
  assert.equal(r.ok, true); assert.equal(r.total, 2);
  assert.deepEqual(r.itens.map(i => i.tipo).sort(), ['imagem', 'video']);
});

test('remover move p/ lixeira (recuperável), fora da galeria recusa', () => {
  const d = tmp(); const g = path.join(d, 'galeria');
  fs.mkdirSync(g, { recursive: true });
  const foto = path.join(g, 'foto.png');
  fs.writeFileSync(foto, 'png');
  const fora = path.join(d, 'fora.png');
  fs.writeFileSync(fora, 'png');
  const gal = new Galeria({ pastaDados: d, pastasGaleria: [g] });
  assert.equal(gal.remover(fora).ok, false);
  assert.equal(fs.existsSync(fora), true);
  const r = gal.remover(foto);
  assert.equal(r.ok, true); assert.equal(fs.existsSync(foto), false);
  assert.equal(fs.readdirSync(path.join(d, 'lixeira-galeria')).length, 1);
});

test('baixar (Start no Navegador): URL e arquivo local entram na galeria', async () => {
  const d = tmp();
  const gal = new Galeria({ pastaDados: d, pastasGaleria: [path.join(d, 'galeria')],
    fetchMidia: async () => new Response(Buffer.from('gif'),
      { headers: { 'content-type': 'image/gif' } }) });
  const r1 = await gal.baixar({ url: 'https://exemplo.com/arte.gif' });
  assert.equal(r1.ok, true); assert.equal(r1.item.tipo, 'imagem');
  const origem = path.join(d, 'origem.jpg');
  fs.writeFileSync(origem, 'jpg');
  const r2 = await gal.baixar({ caminho: origem });
  assert.equal(r2.ok, true); assert.equal(gal.listar().total, 2);
  assert.equal((await gal.baixar({ url: 'file:///etc/passwd' })).ok, false);
});

test('plano de fundo só aceita arquivo da Galeria', () => {
  const d = tmp(); const g = path.join(d, 'galeria');
  fs.mkdirSync(g, { recursive: true });
  const foto = path.join(g, 'fundo.jpg');
  fs.writeFileSync(foto, 'jpg');
  const gal = new Galeria({ pastaDados: d, pastasGaleria: [g] });
  assert.equal(gal.validarPlanoFundo('foto', foto).ok, true);
  assert.equal(gal.validarPlanoFundo('foto', '/etc/passwd').ok, false);
  assert.deepEqual(gal.validarPlanoFundo('nenhum', ''),
    { ok: true, papel: null });
});

test('backup de saves copia com data e não toca o original', () => {
  const d = tmp(); const saves = path.join(d, 'My Games');
  fs.mkdirSync(path.join(saves, 'Jogo'), { recursive: true });
  fs.writeFileSync(path.join(saves, 'Jogo', 'save.dat'), 'save');
  const gal = new Galeria({ pastaDados: d, pastasSaves: [saves] });
  const r = gal.backupSaves();
  assert.equal(r.ok, true); assert.equal(r.arquivos, 1);
  assert.equal(fs.existsSync(path.join(saves, 'Jogo', 'save.dat')), true);
  assert.equal(fs.existsSync(path.join(r.arquivo, 'My Games', 'Jogo', 'save.dat')), true);
  const vazio = new Galeria({ pastaDados: tmp(), pastasSaves: [path.join(d, 'nada')] });
  assert.equal(vazio.backupSaves().ok, false);
});

test('acesso remoto: estado desligado honesto, ligar não finge', () => {
  assert.equal(estadoAcessoRemoto(null).estado, 'desativado');
  assert.equal(estadoAcessoRemoto(null).ligado, false);
  assert.equal(estadoAcessoRemoto({ acao: 'ligar' }).ok, false);
});

test('perfil: recente com capa entra nos jogados da conta', () => {
  const d = tmp();
  const e = new Estado(d);
  const conta = e.contaAcao({ acao: 'criar', gamertag: 'injohnmusx',
    nome_exibicao: 'João', credencial: '1234' });
  assert.equal(conta.atual.nome_exibicao, 'João');
  e.recente({ nome: 'Stumble Guys', capa: 'https://cdn/capa.jpg',
    steam_id: '1677740', chave: 'steam:1677740', plataforma: 'Steam' });
  const estado = e.contaEstado();
  assert.equal(estado.atual.jogados.length, 1);
  assert.equal(estado.atual.jogados[0].capa, 'https://cdn/capa.jpg');
  assert.equal(estado.atual.total_jogos, 1);
  assert.equal(estado.atual.resumo_semana.tem_uso, true);
  // sair/trocar: sem conta aberta, recente não registra em ninguém
  e.contaAcao({ acao: 'sair' });
  e.recente({ nome: 'Outro' });
  const volta = e.contaAcao({ acao: 'entrar',
    id: estado.atual.id, credencial: '1234' });
  assert.equal(volta.atual.jogados.length, 1);
});

test('adaptador: rotas fase 3 ligadas, sem badge, papel validado', async () => {
  const d = tmp(); const g = path.join(d, 'galeria');
  fs.mkdirSync(g, { recursive: true });
  const foto = path.join(g, 'fundo.png');
  fs.writeFileSync(foto, 'png');
  const a = new Adaptador({ pastaDados: d, pastasGaleria: [g],
    pastasSaves: [], scanOpcoes: { dirsAtalhos: [], startAppsJson: '[]' },
    fetchJsonClima: async () => { throw new Error('sem rede'); },
    fetchJsonLoja: async () => { throw new Error('sem rede'); } });
  assert.equal((await a.api('/api/galeria')).total, 1);
  assert.equal((await a.api('/api/acesso-remoto')).estado, 'desativado');
  assert.equal((await a.api('/api/armazenamento')).ok, true);
  assert.equal((await a.api('/api/backup-saves', {})).ok, false);
  const extras = await a.api('/api/home-extras');
  assert.equal(extras.acesso_remoto.ligado, false);
  assert.equal(extras.papel_parede, undefined);
  const ruim = await a.api('/api/home-config',
    { papel_parede: { tipo: 'foto', caminho: '/etc/passwd' } });
  assert.equal(ruim.ok, false);
  const bom = await a.api('/api/home-config',
    { papel_parede: { tipo: 'foto', caminho: foto } });
  assert.equal(bom.ok, true);
  const extras2 = await a.api('/api/home-extras');
  assert.equal(extras2.papel_parede.url, fs.realpathSync(foto));
  const atu = await a.api('/api/atualizacao', { acao: 'verificar' });
  assert.equal(atu.fase, 'sem-publicacao');
  assert.equal(atu.disponivel, false);
});

test('mídia local: vídeo dentro da raiz passa, fora não', () => {
  const d = tmp();
  const video = path.join(d, 'replay.mp4');
  fs.writeFileSync(video, 'mp4');
  assert.equal(resolverMidiaLocal(video, [d]).tipo, 'video/mp4');
  assert.equal(resolverMidiaLocal(video, [path.join(d, 'outra')]), null);
  assert.equal(resolverMidiaLocal('/etc/passwd', ['/']), null);
});
