// Erros que já aconteceram e NÃO podem voltar (ver docs/erros-que-nao-podem-voltar.md).
// Se alguma regra quebrar, a atualização não é publicada.
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'); // no Windows o git troca as quebras de linha
const main = R('main.js'), app = R('src/app.js'), ov = R('src/overlay.js'), ovh = R('src/overlay.html'), pre = R('preload.js');
const fnBody = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } return ''; };
const nogame = (main.match(/line === 'NOGAME'\) \{[\s\S]*?\n  \}/) || [''])[0];
const helper = (() => { const m = main.match(/const HELPER_PS = `([\s\S]*?)`;\n/); return m ? m[1] : ''; })();
const regras = [
  ['Cursor: não desliga na hora em que um app troca de janela (só depois de voltar pra tela inicial)',
    () => nogame && !/^\s*helperGame = null;[^\n]*cursorOff\(\)/m.test(nogame) && /setTimeout\([\s\S]*win\.isFocused\(\)[\s\S]*cursorOff\(\)/.test(nogame)],
  ['Cursor: desligar avisa o ajudante também (sem Cursor "escondido" ligado)',
    () => /function cursorOff\(\) \{[\s\S]*?sendCmd\('gamemouse\|off'\)/.test(main)],
  ['Cursor: com o Cursor ligado a setinha aparece; desligado ela não aparece sozinha nos apps',
    () => /else if \(emu && gameMouse\) ShowCursor\(\);/.test(helper) && !/else if \(emu\) ShowCursor\(\);/.test(helper)],
  ['Cursor: ao voltar do menu ou ao jogo, a setinha aparece se o Cursor estiver ligado',
    () => /cmd == "overlay\|off"\) \{[^\n]*if \(gameMouse\) ShowCursor\(\)/.test(helper) && /cmd == "resume"[^\n]*if \(gameMouse\) ShowCursor\(\)/.test(helper)],
  ['Cursor: funciona em jogo com anti-cheat só quando ligado de propósito',
    () => /if \(IsAC\(afp\)\) \{ if \(!gameMouse\) emu = false;/.test(helper)],
  ['Anti-cheat: não lê a memória do jogo (MainModule só do próprio StarkOS)',
    () => (helper.match(/\.MainModule/g) || []).length <= 1],
  ['Anti-cheat: sem foto da janela nem prioridade nos jogos protegidos',
    () => /!IsAC\(swp\)/.test(helper) && /gp != 0 && !IsAC\(gp\)/.test(helper)],
  ['Menu do botão do meio: nunca pausa (suspende) o jogo — travava o PC',
    () => !/sendCmd\('freeze\|on'\)/.test(main)],
  ['Menu do botão do meio: fica na frente do jogo (o controle não mexe no jogo por trás)',
    () => /Out\("FGFAIL\|"/.test(helper) && /overlayMode \? ovHwnd/.test(helper)],
  ['Menu do botão do meio: abre na hora (não espera o Wi-Fi)',
    () => { const b = fnBody(main, 'async function showOverlay'); const i = b.indexOf('overlay.show()'); const w = b.indexOf('await wifiInfo'); return i > 0 && (w < 0 || w > i); }],
  ['Tela cheia: Roblox e jogos com anti-cheat usam a tela cheia do próprio jogo',
    () => /fullAsked\.Add\(h\)/.test(helper) && /0x57, false, false/.test(helper)],
  ['Janelas: a barra do Windows não aparece por cima dos apps (área de trabalho aberta por app é fechada)',
    () => /sendCmd\('killshell'\)/.test(main) && /cmd == "killshell"/.test(helper) && /CabinetWClass/.test(helper)],
  ['Janelas: sem borda amarela (só grava a janela com o StarkOS na frente)',
    () => /!running\.game \|\| !document\.hasFocus\(\)\) return;/.test(app) && /addEventListener\('blur', \(\) => \{ stopLive\(\); \}\)/.test(app)],
  ['Música: app de música nunca fica mudo atrás da tela inicial',
    () => /if \(mute && IsMusicApp\(gname\)\) return;/.test(helper)],
  ['Música: card com anterior / pausar / próxima / fechar no menu',
    () => ['m_prev', 'm_play', 'm_next', 'm_close'].every(a => ovh.includes('data-a="' + a + '"')) && /onOverlayMusic/.test(pre)],
  ['Downloads: instalou → sai da aba Downloads e aparece na tela inicial',
    () => /ipcMain\.handle\('dl:seen'/.test(main) && /ST\.dlSeen\(/.test(app)],
  ['Instalação: sem "erro" falso (espera o Windows terminar de escrever o resultado)',
    () => /if \(dn != null && !String\(dn\)\.trim\(\)\) dn = null;/.test(main)],
  ['Instalação: app que recusa administrador tenta de novo do jeito normal (Spotify)',
    () => /if \(!d\.localTry\)/.test(main)],
  ['Teclado virtual: nos jogos o texto vai colado de uma vez (chat do Roblox)',
    () => /sendCmd\(inGame \? 'key\|paste'/.test(main) && /cmd == "key\|paste"/.test(helper)],
  ['Desinstalar: procura a pasta em todos os discos e launchers; Minecraft Java guarda os mundos',
    () => /function findFolder\(/.test(main) && /ipcMain\.handle\('uninstall:mcjava'/.test(main)],
  ['Controle pelo celular: o PC escuta o celular e só aceita com o código da TV',
    () => /function remotoIniciar\(\)/.test(main) && /c === 'PIN' && v === remotoPin/.test(main) && /cmd\.StartsWith\("mmove\|"\)/.test(helper) && /remotoIniciar\(\); \} catch/.test(main)],
  ['Segurança: nenhuma chave do GitHub dentro do app',
    () => ![main, app, pre].some(s => /github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}/.test(s))],
  ['C# do ajudante: sem barra invertida (quebrava o ajudante)',
    () => { const m = helper.match(/@'([\s\S]*?)'@/); return m && !m[1].includes('\\'); }],
];
let falhas = 0;
for (const [nome, ok] of regras) {
  let r = false; try { r = !!ok(); } catch (e) { r = false; }
  console.log((r ? 'ok    ' : 'FALHOU') + '  ' + nome);
  if (!r) falhas++;
}
if (falhas) { console.log('\n' + falhas + ' regra(s) quebrada(s): um erro antigo voltou. Atualização NÃO publicada.'); process.exit(1); }
console.log('\nTodas as ' + regras.length + ' regras ok');
