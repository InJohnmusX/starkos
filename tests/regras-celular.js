// StarkOS do celular: erros e recursos que já foram feitos e NÃO podem voltar/sumir.
// Se alguma regra quebrar, a versão do celular não é publicada.
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', 'android', f), 'utf8').replace(/\r\n/g, '\n');
const java = R('app/src/main/java/br/com/starkos/celular/MainActivity.java'), js = R('app/src/main/assets/app.js'), css = R('app/src/main/assets/estilo.css'), man = R('app/src/main/AndroidManifest.xml'), html = R('app/src/main/assets/index.html');
const regras = [
  ['Abrir: cada parte da tela abre separada (um erro não deixa a tela presa no logo)', () => /const passo = \(n, f\) => \{ try/.test(js) && /passo\('apps', carregaApps\)/.test(js)],
  ['Abrir: erro aparece na tela em vez de travar', () => /addEventListener\('error'/.test(js) && /function erroTela/.test(js)],
  ['Abrir: se o app fechar sozinho, o motivo aparece na próxima vez', () => /setDefaultUncaughtExceptionHandler/.test(java) && /ultimoErro/.test(js)],
  ['Tela cheia: só depois da tela existir e sem fechar o app se der erro', () => { const i = java.indexOf('setContentView(web);'), j = java.indexOf('telaCheia();', i); return i > 0 && j > i && j - i < 60 && /void telaCheia\(\) \{[^]*?try \{/.test(java); }],
  ['Tela cheia: a barra preta de cima fica escondida', () => /statusBars\(\)/.test(java) && /var\(--topo/.test(css)],
  ['Tela inicial: é a tela inicial do celular (botão da bola volta pro StarkOS)', () => /android\.intent\.category\.HOME/.test(man) && /ROLE_HOME/.test(java)],
  ['Tela inicial: o botão voltar do celular nunca fecha o StarkOS', () => /public void onBackPressed\(\) \{ js\("window\.voltar/.test(java)],
  ['Apps: a lista de apps aparece (permissão pra ver os apps)', () => /android\.intent\.category\.LAUNCHER" \/><\/intent>\s*<\/queries>/.test(man)],
  ['Abrir app: animação do ícone crescendo', () => /function animaAbrir/.test(js) && /id="abre"/.test(html)],
  ['Abrir app: a animação some ao voltar pro StarkOS', () => /window\.aoVoltar = \(\) => \{[^\n]*fechaAbrir/.test(js)],
  ['Sons de navegação', () => /function som\(t\)/.test(js) && /som\('abrir'\)/.test(js)],
  ['Instalou / desinstalou: animações', () => /function animaInstalou/.test(js) && /function animaSaiu/.test(js) && /appsMudaram\('" \+ acao/.test(java)],
  ['Desinstalou: o ícone fica guardado pra animação', () => /if \(!saiu\) icones\.remove\(pkg\)/.test(java)],
  ['Baixando da Play Store: progresso na tela', () => /registerSessionCallback\(sessoes/.test(java) && /window\.baixando = d =>/.test(js)],
  ['Papel de parede: foto ou vídeo', () => /"image\/\*", "video\/\*"/.test(java) && /Content-Range/.test(java) && /createElement\('video'\)/.test(js)],
  ['Trocar de app: tela própria com os apps usados', () => /function abreTrocar/.test(js) && /queryAndAggregateUsageStats/.test(java)],
  ['Controle do PC: acha o PC, pede o código e manda os botões', () => /STARKOS\?/.test(java) && /PEDIR\|x/.test(js) && /'PIN\|' \+ v/.test(js) && /manda\('k\|' \+ k\)/.test(js)],
  ['Loja e Controle do PC ficam no começo da fileira', () => /return \[LOJA, PC, \.\.\.l\];/.test(js)],
  ['Barra do StarkOS: voltar, S (início) e trocar de app do StarkOS em todos os apps', () => /GLOBAL_ACTION_BACK/.test(java + R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /br\.com\.starkos\.TROCAR/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /BIND_ACCESSIBILITY_SERVICE/.test(man)],
  ['Barra do StarkOS: não lê a tela (só aperta os botões)', () => /canRetrieveWindowContent="false"/.test(R('app/src/main/res/xml/barra.xml'))],
  ['Barra do StarkOS: some quando o celular está deitado e em jogos', () => /ORIENTATION_LANDSCAPE/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /CATEGORY_GAME/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Tamanho certo em cada celular: nada fica atrás da câmera ou dos botões de baixo', () => /setOnApplyWindowInsetsListener/.test(java) && /--baixo/.test(java) && /bottom:calc\(24px \+ var\(--baixo/.test(css) && /\.tela\{padding-bottom:var\(--baixo/.test(css)],
  ['Sons: tocam pelo próprio Android (sempre saem)', () => /public void som\(String tipo\)/.test(java) && /if \(S\.som\) return S\.som\(t\)/.test(js)],
  ['Recentes: apps e jogos usados fora do StarkOS aparecem', () => /function recentesDoUso/.test(js) && /passo\('uso', recentesDoUso\)/.test(js)],
  ['Barra: explica como liberar a "Configuração restrita"', () => /Permitir configurações restritas/.test(js)],
  ['Trocar de app: fechar tudo, arrastar pra cima fecha, animação de entrar', () => /id="fecharTudo"/.test(html) && /function fechaCarta/.test(js) && /function entraCarta/.test(js) && /killBackgroundProcesses/.test(java)],
  ['Fotos dos apps: só se o usuário ligar, ficam só no celular', () => /getBoolean\("fotos", false\)/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /ligarFotos/.test(js)],
  ['Tela no máximo de quadros por segundo do celular', () => /preferredDisplayModeId/.test(java)],
  ['Ajustes organizados em grupos', () => /function desenhaAjustes/.test(js) && /class="grupo"/.test(js)],
  ['Barras do StarkOS pegam a cor do app', () => /corBarra/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Barra do StarkOS sempre aparece (nunca some por causa do "Android escondeu as barras", que escondia ela sempre)', () => !/isVisible\(android\.view\.WindowInsets/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /barra\.setVisibility\(deitado \|\| escondidaJogo \? View\.GONE : View\.VISIBLE\)/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Barra de cima do StarkOS: hora, bateria, internet; puxar abre as notificações', () => /class Topo/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /GLOBAL_ACTION_NOTIFICATIONS/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Fotos dos apps: boa resolução e sem as barras', () => /720f \/ W/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /createBitmap\(sw, 0, y0/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Saindo do app pela barra: animação da tela encolhendo', () => /function minimiza/.test(js) && /abreTrocar\('app'\)/.test(java)],
  ['Barras ficam em cima das do Android (não ao lado delas)', () => /lp\.setFitInsetsTypes\(0\)/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /lpc\.setFitInsetsTypes\(0\)/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Cor do app nas barras funciona mesmo sem "Fotos dos apps" (a foto só é guardada se ligar)', () => /final boolean salvar = fotosLigadas\(\)/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java')) && /if \(salvar\) \{/.test(R('app/src/main/java/br/com/starkos/celular/BarraService.java'))],
  ['Poderes extras: liberados uma vez pelo Shizuku (não mexe no sistema)', () => /pm grant " \+ getPackageName\(\) \+ " android\.permission\.WRITE_SECURE_SETTINGS/.test(java) && /function guiaPoderes/.test(js)],
  ['Barra fica sempre ligada (com poderes), mas dá pra desligar pelo StarkOS', () => /void garanteBarra\(\)/.test(java) && /public void desligarBarra\(\)/.test(java) && /putBoolean\("barraQuer", false\)/.test(java)],
  ['Atualização pelo próprio app (sem atrapalhar a do PC)', () => /celular-v/.test(js) && /per_page=100/.test(js)],
  ['Atualização: baixa dentro do StarkOS e abre o instalador (não depende do navegador)', () => /public void atualizar\(String url/.test(java) && /S\.atualizar\(novaVersao\.url/.test(js) && /REQUEST_INSTALL_PACKAGES/.test(man)],
];
let falhas = 0;
for (const [nome, ok] of regras) { let r = false; try { r = !!ok(); } catch (e) {} console.log((r ? 'ok    ' : 'FALHOU') + '  ' + nome); if (!r) falhas++; }
if (falhas) { console.log('\n' + falhas + ' regra(s) do celular quebrada(s). Versão NÃO publicada.'); process.exit(1); }
console.log('\nTodas as ' + regras.length + ' regras do celular ok');
