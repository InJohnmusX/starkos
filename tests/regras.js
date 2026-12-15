// Erros que já aconteceram e NÃO podem voltar (ver docs/erros-que-nao-podem-voltar.md).
// Se alguma regra quebrar, a atualização não é publicada.
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'); // no Windows o git troca as quebras de linha
const main = R('main.js'), app = R('src/app.js'), ov = R('src/overlay.js'), ovh = R('src/overlay.html'), pre = R('preload.js'), cur = R('src/cursor.html'), kbd = R('src/keyboard.js');
const fnBody = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } return ''; };
const nogame = (main.match(/line === 'NOGAME'\) \{[\s\S]*?\n  \}/) || [''])[0];
const helper = (() => { const m = main.match(/const HELPER_PS = `([\s\S]*?)`;\n/); return m ? m[1] : ''; })();
const regras = [
  ['Cursor: não desliga na hora em que um app troca de janela (só depois de voltar pra tela inicial)',
    () => nogame && !/^\s*helperGame = null;[^\n]*cursorOff\(\)/m.test(nogame) && /setTimeout\([\s\S]*win\.isFocused\(\)[\s\S]*cursorOff\(\)/.test(nogame)],
  ['Cursor: desligar avisa o ajudante também (sem Cursor "escondido" ligado)',
    () => /function cursorOff\(\) \{[\s\S]*?sendCmd\('gamemouse\|off'\)/.test(main)],
  ['Cursor: SÓ liga pelo menu do meio (entrar em app de stream/nativo não liga sozinho; menu e setinha coerentes)',
    () => /bool emu = gameMouse && !overlayMode && !guide;/.test(helper) && !/forceMouse|fgApp|mousemode/.test(main) && /else if \(emu\) ShowCursor\(\);/.test(helper) && /else if \(padActive\) HideCursor\(\);/.test(helper)],
  ['Cursor: ao voltar do menu ou ao jogo, a setinha aparece se o Cursor estiver ligado',
    () => /cmd == "overlay\|off"\) \{[^\n]*if \(gameMouse\) ShowCursor\(\)/.test(helper) && /cmd == "resume"[\s\S]*?Front\(game\); if \(gameMouse\) ShowCursor\(\)/.test(helper)],
  ['Cursor: funciona em jogo com anti-cheat só quando ligado de propósito (e avisa)',
    () => /bool emu = gameMouse &&/.test(helper) && /if \(IsAC\(afp\)\) \{ if \(!acWarned\)/.test(helper)],
  ['Anti-cheat: não lê a memória do jogo (MainModule só do próprio StarkOS)',
    () => (helper.match(/\.MainModule/g) || []).length <= 1],
  ['Anti-cheat: sem foto da janela nem prioridade nos jogos protegidos',
    () => /!IsAC\(swp\)/.test(helper) && /gp != 0 && !IsAC\(gp\)/.test(helper)],
  ['Menu do botão do meio: nunca pausa (suspende) o jogo — minimiza; só o teclado em jogo pausa como reserva, e só sem anti-cheat',
    () => { const o = fnBody(main, 'async function showOverlay'); const b = fnBody(main, 'function showKbd');
      return !/freeze\|on/.test(o) && /sendCmd\('gamemin'\)/.test(o) && /if \(kbdCollect\) sendCmd\('gamemin'\)/.test(b)
        && /HasAntiCheat\(pid\)\) return/.test(helper); }],
  ['Menu do botão do meio: fica na frente do jogo (o controle não mexe no jogo por trás)',
    () => /Out\("FGFAIL\|"/.test(helper) && /\(overlayMode && !kbdMode\) \? ovHwnd/.test(helper) && /if \(overlayMode\) \{/.test(helper) && /Out\("PAD\|a"\)/.test(helper)],
  ['Menu/teclado sobre jogo: jogo nativo é MINIMIZADO NA HORA ao abrir (botão do meio, Y, clique no chat, comando gamemin), sem brigar pelo primeiro plano',
    () => /Func<IntPtr, uint, bool> minimizeGame/.test(helper) && /ShowWindowAsync\(hw, 6\); \/\/ SW_MINIMIZE imediato/.test(helper)
      && /origemG = "home";[\s\S]*?bool eraJogoG = minimizeGame\(fgG, fpG\);/.test(helper) && /Out\("GUIDE\|" \+ origemG\)/.test(helper)
      && /cmd == "gamemin"\) \{ if \(game != IntPtr\.Zero && IsWindow\(game\)\) minimizeGame\(game, gamePid\); \}/.test(helper)
      && /bool eraJogoY = [^;]*minimizeGame\(fgY, fpY\); Out\(eraJogoY \? "KBD\|game" : "KBD"\)/.test(helper) && /minimizeGame\(fgW, fgP\); Out\("TEXTCLICK"\)/.test(helper)
      && !/frontTries >= 5/.test(helper) && /Out\("GAMEMIN\|"/.test(helper) && /minimizado\.txt/.test(helper)],
  ['Menu do botão do meio: voltar restaura a MESMA janela minimizada (resume e gamerestore); jogo fechado minimizado não trava',
    () => /cmd == "gamerestore"/.test(helper) && (helper.match(/ShowWindowAsync\((alvoR|minGame), 9\)/g) || []).length >= 2
      && /Out\("GAMERESTORE"\)/.test(helper) && /fechou enquanto estava minimizado: não trava/.test(helper)
      && /gameMinimized = false/.test(main)],
  ['Menu/teclado/minimizar: nenhuma mensagem de problema nem relatório em abertura normal (FGFAIL e GAMEMIN só no log)',
    () => /if \(frontTries == 12\) Out\("FGFAIL\|"/.test(helper)
      && /line\.startsWith\('FGFAIL\|'\)\) \{ log\(/.test(main) && !/problem\('Aviso do StarkOS: o menu/.test(main)
      && /line\.startsWith\('GAMEMIN\|'\)/.test(main) && !/minNoticeShown/.test(main)],
  ['Teclado virtual: em jogo coleta com o jogo parado (pausado sem anti-cheat/minimizado/sem foco) e ao enviar despausa, foca o chat e digita + Enter',
    () => { const b = fnBody(main, 'function showKbd'); const h = fnBody(main, 'function hideKbd');
      return /kbdCollect = !!\(!g\.web && g\.game && \(gameMinimized \|\| g\.nativeGame/.test(b) && /collect: kbdCollect/.test(b)
        && /kbdWin\.setFocusable\(true\); kbdWin\.show\(\); kbdWin\.moveTop\(\); kbdWin\.focus\(\)/.test(b) && /sendCmd\('freeze\|on'\)/.test(b)
        && /gamerestore-type\|/.test(h) && /cmd\.StartsWith\("gamerestore-type\|"\)/.test(helper)
        && /bool robloxR = pnR\.Contains\("roblox"\)/.test(helper) && /mineR = pnR\.Contains\("minecraft"\)/.test(helper)
        && /TypeTextSlow\(textoR\)/.test(helper) && /WaitType\(\); TypeTextSlow\(textoR\)/.test(helper)
        && /Jogo parado · escreva aqui · Start volta pro jogo e digita no chat/.test(kbd)
        && /showKbd\(\{ fromGame: overlayFromGame \|\| gameSession \}\)/.test(main); }],
  ['Teclado virtual: jogo pausado despausa em todo fechamento (B, enviar, botão do meio, jogo fechou, ajudante reiniciou)',
    () => { const h = fnBody(main, 'function hideKbd');
      return /sendCmd\('gamerestore-type\|'/.test(h) && /sendCmd\('gamerestore'\)/.test(h) && /sendCmd\('freeze\|off'\)/.test(h)
        && /line\.startsWith\('GUIDE'\)[\s\S]*?hideKbd\(\); return;/.test(main)
        && /line === 'NOGAME'[\s\S]*?hideKbd\(\)/.test(main)
        && /pausado\.txt/.test(helper) && /NtResumeProcess\(fh\)/.test(helper)
        && /cmd == "closeall"\) \{ freezeWant = 0; Unfreeze\(\);/.test(helper)
        && /frozenPid != 0 && \(!overlayMode \|\| DateTime\.UtcNow\.Ticks - frozenAt > 3000000000L\)\) Unfreeze\(\)/.test(helper); }],
  ['Cursor: em jogo de tela cheia exclusiva/anti-cheat o aviso orienta janela sem bordas, sem assustar (uma vez)',
    () => /if \(IsAC\(afp\)\) \{ if \(!acWarned\)/.test(helper) && /janela sem bordas nas configurações de vídeo do jogo/.test(main)
      && /Aviso do StarkOS, não é punição do jogo/.test(main)],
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
  ['Teclado virtual: digitação AO VIVO em app/navegador (foco fica no app, cada letra aparece na hora, enviar é Enter; em jogo é coletar)',
    () => { const b = fnBody(main, 'function showKbd'); const h = fnBody(main, 'function hideKbd');
      return /function createKbdWin\(\)[\s\S]*?focusable: false/.test(main) && /kbdWin\.setFocusable\(false\); kbdWin\.showInactive\(\)/.test(b) && /sendCmd\('kbd\|on'\)/.test(b)
        && /S\.kbdType\(t\)/.test(kbd) && /sendCmd\('type\|'/.test(main) && /if \(enter\)[\s\S]*sendCmd\('key\|enter'\)/.test(h)
        && /cmd == "kbd\|on"\) \{ overlayMode = true; kbdMode = true/.test(helper) && !/robloxsend|key\|paste/.test(main); }],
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
    () => /Out\(eraJogoY \? "KBD\|game" : "KBD"\)/.test(helper) && /line\.startsWith\('KBD'\)/.test(main) && /showKbd\(\)/.test(main) && !/osk\.exe/.test(main)],
  ['Teclado virtual: teclado do Windows fechado ao abrir o do StarkOS e sem abrir sozinho no campo de texto',
    () => /cmd == "killosk"/.test(helper) && /"TextInputHost"/.test(helper) && /sendCmd\('killosk'\)/.test(main) && /TabletTip/.test(main) && /EnableDesktopModeAutoInvoke \/t REG_DWORD \/d 0/.test(main)],
  ['Cursor: analógico direito rola também pros lados (Xbox e PlayStation)',
    () => /mouse_event\(0x1000, 0, 0, rx > 0/.test(helper) && /Math\.Abs\(psRX\) > Math\.Abs\(rx\)/.test(helper) && /padActive = [^;]*Math\.Abs\(rx\) > 9000/.test(helper)],
  ['Teclado virtual: o aviso de controle em uso se repete (senão o teclado não abria sozinho no campo de texto)',
    () => /nowT - lastPadOut > 5000000/.test(helper) && /Out\("PADUSE"\)/.test(helper) && /line === 'PADUSE'\) lastPadTime = Date\.now\(\)/.test(main)],
  ['Teclado virtual: clicar no chat do Roblox com o A abre o teclado na hora',
    () => /Out\("TEXTCLICK"\)/.test(helper) && /PName\(fgP\)\.Contains\("roblox"\)/.test(helper) && /line === 'TEXTCLICK'/.test(main) && /showKbd\(\{ fromField: true, fromGame: true \}\)/.test(main)],
  ['Teclado virtual: abrindo pelo menu do meio, o foco volta pro jogo/app com o teclado aberto (não digita no nada)',
    () => /cmd == "kbdprev"\) \{[\s\S]*?else if \(game != IntPtr\.Zero && IsWindow\(game\)\) kbdPrev = game/.test(helper) && /cmd == "kbdfocus"\)/.test(helper) && /cmd == "kbdback"\) \{ IntPtr alvo =/.test(helper)],
  ['Teclado virtual: abrir o chat do Roblox usa a tecla '/' FÍSICA (scan 0x35/OEM_2), não o caractere do layout ABNT2',
    () => /PressScan\(0x35\)/.test(helper) && !/TypeChar\('\/'\)/.test(helper)
        && /static void PressScan\(ushort sc\) \{ SendScan\(sc, false, false\);/.test(helper)],
  ['Teclado virtual: texto que já estava no campo abre selecionado (lido do campo, senha nunca) e X apaga tudo',
    () => /function FieldText/.test(main) && /IsPassword/.test(main) && /Say 'TEXTCLICK' \$campo/.test(main) && /initialText: inicial/.test(main)
      && /selected: !!inicial/.test(main) && /sendCmd\('key\|all'\)/.test(main) && /cmd == "key\|all"\)/.test(helper)
      && /if \(selected\) \{ S\.kbdKey\('all'\); S\.kbdKey\('back'\);/.test(kbd) && /X apaga tudo/.test(kbd)
      && /if \(selected\) \{ S\.kbdKey\('all'\); typed = t;/.test(kbd)],
  ['Teclado virtual: ao enviar em jogo o chat foca ANTES de digitar (Roblox barra/clique na barra, Minecraft T, letra espera)',
    () => /cmd\.StartsWith\("gamerestore-type\|"\)/.test(helper) && /Front\(alvoR\)/.test(helper)
        && /SetCursorPos\(grR\.l \+ \(grR\.r - grR\.l\) \* 25 \/ 100, grR\.t \+ \(grR\.b - grR\.t\) \* 40 \/ 100\)/.test(helper)
        && /PressScan\(0x35\)/.test(helper) && /pnR\.Contains\("minecraft"\)/.test(helper) && /PressScan\(0x14\)/.test(helper)
        && /Thread\.Sleep\(1400\)/.test(helper) && /TypeTextSlow\(textoR\)/.test(helper)
        && /Interlocked\.Exchange\(ref typeWaitUntil, DateTime\.UtcNow\.Ticks \+ 45000000\)/.test(helper) && /static void WaitType\(\)/.test(helper)],
  ['Teclado virtual: B fecha sem apagar nem enviar (Enter só no enviar/Start)',
    () => /else if \(k === 'b'\) S\.kbdClose\(\);/.test(kbd) && /ipcMain\.handle\('kbd:close', \(\) => hideKbd\(\)\)/.test(main) && /ipcMain\.handle\('kbd:send', \(\) => hideKbd\(true\)\)/.test(main)],
  ['Teclado virtual: chat do Roblox em duas zonas (botão topo-esquerdo x<25% y<18%; barra larga x 15-75% y 30-45%) com diagnóstico de clique no log',
    () => /bool zonaBotao = relXC >= 0 && relXC < 25 && relYC >= 0 && relYC < 18;/.test(helper)
        && /bool zonaBarra = relXC >= 15 && relXC < 75 && relYC >= 30 && relYC < 45;/.test(helper)
        && /Out\("CLICKLOG\|" \+ PName\(fgP\)/.test(helper) && /clique no jogo: \$\{pn\} em x=\$\{rx\}% y=\$\{ry\}% zona=\$\{zona\}/.test(main)
        && /minimizeGame\(fgW, fgP\); Out\("TEXTCLICK"\);/.test(helper)],
  ['Menu/teclado sobre jogo: SÓ menu/teclado sobre fundo escuro, sem tela inicial atrás; B/meio voltam DIRETO pro jogo; fundo nunca vazio (sessão de jogo, 1.35.11)',
    () => { const o = fnBody(main, 'async function showOverlay'); const b = fnBody(main, 'function showKbd'); const h = fnBody(main, 'function hideKbd');
      return /function showGameBackdrop\(\)/.test(main) && /backdrop\.html/.test(main) && /focusable: false/.test(main)
        && /let gameSession = false;/.test(main) && /function endGameSession\(why\)/.test(main)
        && /origem capturada pelo ajudante ANTES de minimizar/.test(main) && /Out\("GUIDE\|" \+ origemG\)/.test(helper)
        && /if \(origem === 'game'\) overlayFromGame = true;/.test(o)
        && /if \(jogoNativoOv\) \{ gameSession = true; sendCmd\('gamemin'\);/.test(o)
        && /if \(jogoNativoOv\) showGameBackdrop\(\);\s*overlay\.show\(\); overlay\.moveTop\(\);/.test(o)
        && !/await centerInfo/.test(o)
        && /win\.hide\(\); \/\/ tela inicial fora da vista/.test(main)
        && /showGameBackdrop\(\); \/\/ só o teclado sobre o fundo escuro/.test(b)
        && /kbdFromGame = .*\|\| gameSession \|\| kbdCollect;/.test(b)
        && /B no teclado: voltando direto pro jogo/.test(h) && /endGameSession\(enter \? 'teclado enviou pro jogo'/.test(h)
        && /if \(a === 'hide'\) \{ back\(\); return; \} \/\/ B no menu/.test(main)
        && /gameSession \|\| overlayFromGame \? 'resume' : 'hide'/.test(main)
        && /único caminho do menu pra tela inicial/.test(main)
        && !/backdropHideT/.test(main)
        && /function hideGameBackdrop\(\) \{[\s\S]*?menuAberto[\s\S]*?kbdAberto[\s\S]*?backdropWin\.hide\(\); log\('fundo escuro desligado'\);/.test(main)
        && /menu abriu sobre jogo/.test(main) && /teclado abriu sobre jogo/.test(main)
        && /fundo escuro ligado/.test(main) && /sessão de jogo encerrada/.test(main); }],
  ['Menu/teclado sobre jogo: fundo NUNCA cobre menu/teclado (fundo sem alwaysOnTop; menu/teclado screen-saver + moveTop após o fundo, 1.35.12)',
    () => { const o = fnBody(main, 'async function showOverlay'); const b = fnBody(main, 'function showKbd');
      return /backdropWin = new BrowserWindow\(\{[^}]*alwaysOnTop: false/.test(main)
        && !/backdropWin\.setAlwaysOnTop\(true/.test(main)
        && /backdropWin\.setAlwaysOnTop\(false\); \/\/ reafirma a banda normal/.test(main)
        && /overlay\.setAlwaysOnTop\(true, 'screen-saver'\)/.test(main)
        && /kbdWin\.setAlwaysOnTop\(true, 'screen-saver'\)/.test(main)
        && /function raiseGameUi\(\)/.test(main) && /overlay\.moveTop\(\)/.test(main) && /kbdWin\.moveTop\(\); kbdWin\.focus\(\)/.test(main)
        && /if \(jogoNativoOv\) showGameBackdrop\(\);\s*overlay\.show\(\); overlay\.moveTop\(\); overlay\.focus\(\); if \(jogoNativoOv\) raiseGameUiSoon\(\);/.test(o)
        && /showGameBackdrop\(\); \/\/ só o teclado sobre o fundo escuro[\s\S]*?kbdWin\.show\(\); kbdWin\.moveTop\(\); kbdWin\.focus\(\); raiseGameUiSoon\(\);/.test(b)
        && /menu\/teclado reafirmados sobre o fundo escuro/.test(main); }],
  ['Teclado virtual: envio pro chat digita com teclas FÍSICAS (VkKeyScanEx no layout da janela em foco + scan codes; unicode só reserva) e registra cada etapa',
    () => /VkKeyScanEx\(ch, hkl\)/.test(helper) && /GetKeyboardLayout\(ftid\)/.test(helper) && /MapVirtualKeyEx\(vk, 0, hkl\)/.test(helper)
        && /KEYEVENTF_UNICODE pode ser ignorada/.test(helper)
        && /Out\("SENDLOG\|envio pro chat: jogo=" \+ pnR/.test(helper) && /SENDLOG\|foco no jogo:/.test(helper)
        && /SENDLOG\|Roblox: clique na barra em x=25% y=40%/.test(helper) && /SENDLOG\|Enter fisico enviado/.test(helper)
        && /line\.startsWith\('SENDLOG\|'\)\) \{ log\(line\.slice\(8\)\); return; \}/.test(main)],
  ['Teclado virtual: atalho View/Create dentro de jogo abre o teclado direto (minimiza e coleta, sem Cursor/menu); fora de jogo View continua Esc',
    () => /\(pressed & 0x0020\) != 0 && !overlayMode && !guide/.test(helper)
        && /bool jogoV =/.test(helper) && /if \(jogoV\) \{ minimizeGame\(fgV, fpV\); Out\("KBD\|game"\);/.test(helper)
        && /View = Esc/.test(helper) && /View\/Create abre o teclado direto no jogo/.test(main)],
  ['Teclado virtual: clicar num campo de texto com o A abre o teclado pelo clique (campo já selecionado também)',
    () => /clique\.txt/.test(helper) && /FromPoint/.test(main) && /ControlType\]::Edit/.test(main) && /m\[1\] === 'TEXTCLICK'/.test(main) && /kbdClosedAt > 600/.test(main)],
  ['Teclado virtual: foco voltando depois de enviar não reabre sozinho, mas sem travar 5 s',
    () => /kbdSentAt > 2500/.test(main) && /kbdClosedAt > 1500/.test(main) && !/kbdClosedAt > 5000/.test(main)],
  ['Permissão do Windows (UAC): prompt na área normal pra clicar Sim/Não com o Cursor, sem desligar o UAC',
    () => /PromptOnSecureDesktop/.test(helper) && /Registry\.LocalMachine\.CreateSubKey/.test(helper) && !/SetValue\("EnableLUA"/.test(helper) && /sendCmd\('uacnormal'\)/.test(main) && /UACFAIL\|/.test(main)],
  ['Permissão do Windows (UAC): lê antes de escrever, tenta uma vez via tarefa admin e falha NÃO vira relatório repetido',
    () => { const u = fnBody(main, 'async function ensureUacNormal()');
      return /Registry\.LocalMachine\.OpenSubKey\(rp\)/.test(helper) && /if \(cur != null && \(int\)cur == 0\)/.test(helper)
        && /regQuery\('HKLM/.test(u) && /=== '0x0'\)/.test(u) && /if \(uacTried\) return; uacTried = true;/.test(u)
        && /adminRun\('C:/.test(u) && /PromptOnSecureDesktop \/t REG_DWORD \/d 0/.test(u)
        && !/problem\('Não consegui deixar a tela de permissão/.test(main) && /ccGet\(\)\.uacWarned/.test(main) && /ccSet\(\{ uacWarned: true \}\)/.test(main); }],
  ['Permissão do Windows (UAC): consent não vira jogo nem tela cheia e o menu não puxa por cima dele',
    () => (helper.match(/PName\(fp\) != "consent"/g) || []).length >= 2 && /bool emu = gameMouse && !overlayMode && !guide;/.test(helper)],
  ['Segurança: nenhuma chave do GitHub dentro do app',
    () => ![main, app, pre].some(s => /github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}/.test(s))],
  ['Teclado em jogo: enviar vazio só restaura (sem Enter no nada); restaurar limpa o estado antes (uma vez só)',
    () => { const h = fnBody(main, 'function hideKbd');
      return /if \(String\(texto\)\.trim\(\)\) sendCmd\('gamerestore-type\|'/.test(h) && /else sendCmd\('gamerestore'\)/.test(h)
        && /minGame = IntPtr\.Zero; minGamePid = 0; try \{ File\.Delete\(minF\); \} catch \{\}\n              homeWantUntil/.test(helper); }],
  ['C# do ajudante: sem barra invertida (quebrava o ajudante)',
    () => { const m = helper.match(/@'([\s\S]*?)'@/); return m && !m[1].includes('\\'); }],
  ['C# do ajudante: nada de volatile long/double (não compila no Windows, quebrou a 1.35.5/1.35.6)',
    () => !/volatile\s+(long|double|decimal)\b/.test(helper)],
];
let falhas = 0;
for (const [nome, ok] of regras) {
  let r = false; try { r = !!ok(); } catch (e) { r = false; }
  console.log((r ? 'ok    ' : 'FALHOU') + '  ' + nome);
  if (!r) falhas++;
}
if (falhas) { console.log('\n' + falhas + ' regra(s) quebrada(s): um erro antigo voltou. Atualização NÃO publicada.'); process.exit(1); }
console.log('\nTodas as ' + regras.length + ' regras ok');
