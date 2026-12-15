// Erros que já aconteceram e NÃO podem voltar (ver docs/erros-que-nao-podem-voltar.md).
// Se alguma regra quebrar, a atualização não é publicada.
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'); // no Windows o git troca as quebras de linha
const main = R('main.js'), app = R('src/app.js'), ov = R('src/overlay.js'), ovh = R('src/overlay.html'), pre = R('preload.js'), cur = R('src/cursor.html');
const fnBody = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } return ''; };
const nogame = (main.match(/line === 'NOGAME'\) \{[\s\S]*?\n  \}/) || [''])[0];
const helper = (() => { const m = main.match(/const HELPER_PS = `([\s\S]*?)`;\n/); return m ? m[1] : ''; })();
const regras = [
  ['Cursor: não desliga na hora em que um app troca de janela (só depois de voltar pra tela inicial)',
    () => nogame && !/^\s*helperGame = null;[^\n]*cursorOff\(\)/m.test(nogame) && /setTimeout\([\s\S]*win\.isFocused\(\)[\s\S]*cursorOff\(\)/.test(nogame)],
  ['Cursor: desligar avisa o ajudante também (sem Cursor "escondido" ligado)',
    () => /function cursorOff\(\) \{[\s\S]*?sendCmd\('gamemouse\|off'\)/.test(main)],
  ['Cursor: controle como mouse (Cursor ligado ou app de mouse, ex.: Twitch) a setinha aparece; sem isso ela some',
    () => /else if \(emu\) ShowCursor\(\);/.test(helper) && /else if \(padActive\) HideCursor\(\);/.test(helper)],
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
  ['Janelas: a barra do Windows não aparece por cima dos apps (esconde a barra, sem matar o Explorer)',
    () => /sendCmd\('hidetaskbar'\)/.test(main) && /cmd == "hidetaskbar"/.test(helper)],
  ['Janelas: nunca matar o Explorer pra esconder a barra (o Windows religa ele e a barra volta travando o StarkOS)',
    () => !/killshell/.test(main) && !/GetProcessesByName\("explorer"\)/.test(helper)],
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
  ['Cursor: funciona sem mouse físico (força a setinha padrão sem confiar só no receptor sem fio "presente")',
    () => { const b = fnBody(helper, 'static void ShowCursor()'); return /bool semMouse = GetSystemMetrics\(19\) == 0;/.test(b) && /!cursorHidden && !cursorForced && !semMouse/.test(b) && /LoadCursor\(IntPtr\.Zero, id\)/.test(b) && /SetSystemCursor\(CopyIcon\(c\)/.test(b) && /mouse_event\(0x0001, 1, 0/.test(b) && /cmd == "gamemouse\|on"\) \{[^}]*lastCursorForce = 0; ShowCursor\(\)/.test(helper); }],
  ['Cursor: setinha própria do StarkOS segue o cursor (janela transparente, clique atravessa, nunca rouba o foco)',
    () => { const b = fnBody(main, 'function updateCursorWin()'); return /<svg/.test(cur) && /cursor\.html/.test(b) && /focusable: false/.test(b) && /setIgnoreMouseEvents\(true\)/.test(b) && /showInactive\(\)/.test(b) && /getCursorScreenPoint\(\)/.test(b) && /Out\("EMU\|"/.test(helper) && /line\.startsWith\('EMU\|'\)/.test(main); }],
  ['Cursor: setinha própria some com o menu do meio ou o teclado abertos e volta ao fechar',
    () => { const b = fnBody(main, 'function updateCursorWin()'); return /overlay\.isVisible\(\)/.test(b) && /kbdWin\.isVisible\(\)/.test(b) && /emuOn &&/.test(b) && (main.match(/updateCursorWin\(\)/g) || []).length >= 5; }],
  ['Teclado virtual: Y abre o teclado do StarkOS, nunca o teclado gigante do Windows',
    () => /Out\("KBD"\)/.test(helper) && /line === 'KBD'/.test(main) && /showKbd\(\)/.test(main) && !/osk\.exe/.test(main)],
  ['Teclado virtual: teclado do Windows fechado ao abrir o do StarkOS e sem abrir sozinho no campo de texto',
    () => /cmd == "killosk"/.test(helper) && /"TextInputHost"/.test(helper) && /sendCmd\('killosk'\)/.test(main) && /TabletTip/.test(main) && /EnableDesktopModeAutoInvoke \/t REG_DWORD \/d 0/.test(main)],
  ['Cursor: analógico direito rola também pros lados (Xbox e PlayStation)',
    () => /mouse_event\(0x1000, 0, 0, rx > 0/.test(helper) && /Math\.Abs\(psRX\) > Math\.Abs\(rx\)/.test(helper) && /padActive = [^;]*Math\.Abs\(rx\) > 9000/.test(helper)],
  ['Teclado virtual: o aviso de controle em uso se repete (senão o teclado não abria sozinho no campo de texto)',
    () => /nowT - lastPadOut > 5000000/.test(helper) && /Out\("PADUSE"\)/.test(helper) && /line === 'PADUSE'\) lastPadTime = Date\.now\(\)/.test(main)],
  ['Teclado virtual: clicar no chat do Roblox com o A abre o teclado na hora',
    () => /Out\("TEXTCLICK"\)/.test(helper) && /PName\(gamePid\)\.Contains\("roblox"\)/.test(helper) && /line === 'TEXTCLICK'/.test(main) && /showKbd\(\{ fromField: true \}\)/.test(main)],
  ['Teclado virtual: abrindo pelo menu do meio, ao enviar o foco volta pro jogo (não cola no nada)',
    () => /cmd == "kbdprev"\) \{[\s\S]*?else if \(game != IntPtr\.Zero && IsWindow\(game\)\) kbdPrev = game/.test(helper) && /cmd == "kbdback"\) \{ IntPtr alvo =/.test(helper)],
  ['Teclado virtual: abrir o chat do Roblox digita a barra pelo layout (ABNT2), sem tecla física fixa',
    () => /TypeChar\('\/'\)/.test(helper) && !/SendScan\(0x35/.test(helper)],
  ['Teclado virtual: veio do clique no campo, ao enviar clica de novo nele e não abre o chat pela tecla',
    () => { const b = fnBody(main, 'function hideKbd'); return /fromField \|\| \(gameMouse && !roblox\)/.test(b) && /sendCmd\('click\|here'\)/.test(b) && /roblox && !fromField\) sendCmd\('key\|chat'\)/.test(b); }],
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
