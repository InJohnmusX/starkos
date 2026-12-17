// Erros que já aconteceram e NÃO podem voltar (ver docs/erros-que-nao-podem-voltar.md).
// Se alguma regra quebrar, a atualização não é publicada.
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'); // no Windows o git troca as quebras de linha
const main = R('main.js'), modh = R('src/modmenu.html'), modj = R('src/modmenu.js'), app = R('src/app.js'), ov = R('src/overlay.js'), ovh = R('src/overlay.html'), pre = R('preload.js'), cur = R('src/cursor.html'), kbd = R('src/keyboard.js'), f14 = R('src/features1400.js'), f14css = R('src/features1400.css'), fmain = R('features-main.js'), cmain = R('console-main.js'), smain = R('saves-main.js'), pkg = R('package.json');
const updScr = R('src/update-screen.js'), updCss = R('src/update-screen.css'), instNsh = R('build/installer.nsh');
const hid = R('hidhide-main.js'), compilaAjudante = R('tools/compilar-ajudante.js'), depoisEmpacotar = R('tools/depois-de-empacotar.js');
const store = R('src/store.js'), css = R('src/style.css'), idx = R('src/index.html'), noticeH = R('src/notice.html'), noticeJ = R('src/notice.js'), estrelaH = R('src/estrela.html'), estrelaJ = R('src/estrela.js'), estrelas = R('estrelas.js');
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
  ['Menu do botão do meio: nunca pausa (suspende) o jogo — travava o PC',
    () => !/sendCmd\('freeze\|on'\)/.test(main)],
  ['Menu do botão do meio: fica na frente do jogo (o controle não mexe no jogo por trás)',
    () => /Out\("FGFAIL\|"/.test(helper) && /\(overlayMode && !kbdMode\) \? ovHwnd/.test(helper) && /if \(overlayMode\) \{/.test(helper) && /Out\("PAD\|a"\)/.test(helper)],
  ['Menu do botão do meio: jogo que não deixa o menu ficar na frente é MINIMIZADO (só depois de tentar, só o jogo conhecido)',
    () => /bool fgJogo = game != IntPtr\.Zero && \(fg == game/.test(helper) && /frontTries >= 5 && minGame == IntPtr\.Zero/.test(helper)
      && /ShowWindowAsync\(fg, 6\); \/\/ SW_MINIMIZE/.test(helper) && /Out\("GAMEMIN\|"/.test(helper) && /minimizado\.txt/.test(helper)],
  ['Menu do botão do meio: voltar restaura a MESMA janela minimizada (resume e gamerestore); jogo fechado minimizado não trava',
    () => /cmd == "gamerestore"/.test(helper) && (helper.match(/ShowWindowAsync\((alvoR|minGame), 9\)/g) || []).length >= 2
      && /Out\("GAMERESTORE"\)/.test(helper) && /fechou enquanto estava minimizado: não trava/.test(helper)
      && /gameMinimized = false/.test(main)],
  ['Menu do botão do meio: sem aviso de problema repetido quando minimizar resolve; aviso deixa claro que é do StarkOS',
    () => /if \(frontTries == 12\) Out\("FGFAIL\|"/.test(helper) && !/frontTries == 6/.test(helper)
      && /FGFAIL: menu nao assumiu a frente de/.test(main) && !/FGFAIL\|'\)\) \{ problem\(/.test(main) && /não é punição do jogo/.test(main)
      && /line\.startsWith\('GAMEMIN\|'\)/.test(main) && /minNoticeShown/.test(main)],
  ['Teclado virtual: jogo minimizado coleta o texto e ao enviar restaura, foca, clica onde a setinha estava e digita + Enter',
    () => { const b = fnBody(main, 'function showKbd'); const h = fnBody(main, 'function hideKbd');
      return /kbdCollect = !!\(gameMinimized && g\.game && !g\.web\)/.test(b) && /collect: kbdCollect/.test(b)
        && /gamerestore-type\|/.test(h) && /cmd\.StartsWith\("gamerestore-type\|"\)/.test(helper)
        && /if \(gameMouse\) \{ mouse_event\(0x0002/.test(helper) && /TypeText\(textoR\)/.test(helper)
        && /Start volta pro jogo e digita o texto nele/.test(kbd) && /showKbd\(\{ fromGame: overlayFromGame \}\)/.test(main); }],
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
    () => /if \(mute && \(gamePid == 0 \|\| gname == "" \|\| IsStreamingApp\(gname\)\)\) return;/.test(helper) && /IsMusicApp/.test(helper)],
  ['Música: card com anterior / pausar / próxima / fechar no menu',
    () => ['m_prev', 'm_play', 'm_next', 'm_close'].every(a => ovh.includes('data-a="' + a + '"')) && /onOverlayMusic/.test(pre)],
  ['Downloads: instalou → sai da aba Downloads e aparece na tela inicial',
    () => /ipcMain\.handle\('dl:seen'/.test(main) && /ST\.dlSeen\(/.test(app)],
  ['Instalação: sem "erro" falso (espera o Windows terminar de escrever o resultado)',
    () => /if \(dn != null && !String\(dn\)\.trim\(\)\) dn = null;/.test(main)],
  ['Instalação: app que recusa administrador tenta de novo do jeito normal (Spotify)',
    () => /if \(!d\.localTry\)/.test(main)],
  ['Teclado virtual: digitação AO VIVO (foco fica no app/jogo, cada letra aparece na hora, enviar é Enter)',
    () => { const b = fnBody(main, 'function showKbd'); const h = fnBody(main, 'function hideKbd');
      return /focusable: false/.test(b) && /showInactive\(\)/.test(b) && /sendCmd\('kbd\|on'\)/.test(b) && !/kbdWin\.focus\(\)/.test(main)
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
    () => /Out\("KBD"\)/.test(helper) && /line === 'KBD'/.test(main) && /showKbd\(\)/.test(main) && !/osk\.exe/.test(main)],
  ['Teclado virtual: teclado do Windows fechado ao abrir o do StarkOS e sem abrir sozinho no campo de texto',
    () => /cmd == "killosk"/.test(helper) && /"TextInputHost"/.test(helper) && /sendCmd\('killosk'\)/.test(main) && /TabletTip/.test(main) && /EnableDesktopModeAutoInvoke \/t REG_DWORD \/d 0/.test(main)],
  ['Cursor: analógico direito rola também pros lados (Xbox e PlayStation)',
    () => /mouse_event\(0x1000, 0, 0, rx > 0/.test(helper) && /Math\.Abs\(psRX\) > Math\.Abs\(rx\)/.test(helper) && /padActive = [^;]*Math\.Abs\(rx\) > 9000/.test(helper)],
  ['Teclado virtual: o aviso de controle em uso se repete (senão o teclado não abria sozinho no campo de texto)',
    () => /nowT - lastPadOut > 5000000/.test(helper) && /Out\("PADUSE"\)/.test(helper) && /line === 'PADUSE'\) lastPadTime = Date\.now\(\)/.test(main)],
  ['Teclado virtual: clicar no chat do Roblox com o A abre o teclado na hora',
    () => /Out\("TEXTCLICK"\)/.test(helper) && /PName\(gamePid\)\.Contains\("roblox"\)/.test(helper) && /line === 'TEXTCLICK'/.test(main) && /showKbd\(\{ fromField: true \}\)/.test(main)],
  ['Teclado virtual: abrindo pelo menu do meio, o foco volta pro jogo/app com o teclado aberto (não digita no nada)',
    () => /cmd == "kbdprev"\) \{[\s\S]*?else if \(game != IntPtr\.Zero && IsWindow\(game\)\) kbdPrev = game/.test(helper) && /cmd == "kbdfocus"\)/.test(helper) && /cmd == "kbdback"\) \{ IntPtr alvo =/.test(helper)],
  ['Teclado virtual: abrir o chat do Roblox digita a barra pelo layout (ABNT2), sem tecla física fixa',
    () => /TypeChar\('\/'\)/.test(helper) && !/SendScan\(0x35/.test(helper)],
  ['Teclado virtual: texto que já estava no campo abre selecionado (lido do campo, senha nunca) e X apaga tudo',
    () => /function FieldText/.test(main) && /IsPassword/.test(main) && /Say 'TEXTCLICK' \$campo/.test(main) && /initialText: inicial/.test(main)
      && /selected: !!inicial/.test(main) && /sendCmd\('key\|all'\)/.test(main) && /cmd == "key\|all"\)/.test(helper)
      && /if \(selected\) \{ S\.kbdKey\('all'\); S\.kbdKey\('back'\);/.test(kbd) && /X apaga tudo/.test(kbd)
      && /if \(selected\) \{ S\.kbdKey\('all'\); typed = t;/.test(kbd)],
  ['Teclado virtual: em jogo o chat abre e foca ANTES da primeira letra (Roblox barra/clique, Minecraft T, letra espera)',
    () => { const b = fnBody(main, 'function showKbd');
      return /sendCmd\('chatopen'\)/.test(b) && /cmd == "chatopen"\)/.test(helper) && /Front\(alvoC\)/.test(helper)
        && /TypeChar\('\/'\)/.test(helper) && /relY2 > gwH2 \* 6 \/ 100/.test(helper) && /pnC\.Contains\("minecraft"\)/.test(helper)
        && /SendScan\(0x14/.test(helper) && /Interlocked\.Exchange\(ref typeWaitUntil, DateTime\.UtcNow\.Ticks \+ 17000000\)/.test(helper) && /static void WaitType\(\)/.test(helper); }],
  ['Teclado virtual: B fecha sem apagar nem enviar (Enter só no enviar/Start)',
    () => /else if \(k === 'b'\) S\.kbdClose\(\);/.test(kbd) && /ipcMain\.handle\('kbd:close', \(\) => hideKbd\(\)\)/.test(main) && /ipcMain\.handle\('kbd:send', \(\) => hideKbd\(true\)\)/.test(main)],
  ['Teclado virtual: região do chat do Roblox inclui a barrinha do topo (botão do chat) e é mais larga',
    () => /relX < gwW \* 55 \/ 100 && relY >= 0 && relY < gwH \* 40 \/ 100/.test(helper)],
  ['Teclado virtual: clicar num campo de texto com o A abre o teclado pelo clique (campo já selecionado também)',
    () => /clique\.txt/.test(helper) && /FromPoint/.test(main) && /ControlType\]::Edit/.test(main) && /m\[1\] === 'TEXTCLICK'/.test(main) && /kbdClosedAt > 600/.test(main)],
  ['Teclado virtual: foco voltando depois de enviar não reabre sozinho, mas sem travar 5 s',
    () => /kbdSentAt > 2500/.test(main) && /kbdClosedAt > 1500/.test(main) && !/kbdClosedAt > 5000/.test(main)],
  ['Permissão do Windows (UAC): prompt na área normal pra clicar Sim/Não com o Cursor, sem desligar o UAC',
    () => /PromptOnSecureDesktop/.test(helper) && /Registry\.LocalMachine\.CreateSubKey/.test(helper) && !/SetValue\("EnableLUA"/.test(helper) && /sendCmd\('uacnormal'\)/.test(main) && /UACFAIL\|/.test(main)],
  ['Permissão do Windows (UAC): consent não vira jogo nem tela cheia e o menu não puxa por cima dele',
    () => (helper.match(/PName\(fp\) != "consent"/g) || []).length >= 2 && /bool emu = gameMouse && !overlayMode && !guide;/.test(helper)],
  ['Segurança: nenhuma chave do GitHub dentro do app',
    () => ![main, app, pre].some(s => /github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}/.test(s))],
  ['C# do ajudante: sem barra invertida (quebrava o ajudante)',
    () => { const m = helper.match(/@'([\s\S]*?)'@/); return m && !m[1].includes('\\'); }],
  ['C# do ajudante: nada de volatile long/double (não compila no Windows, quebrou a 1.35.5/1.35.6)',
    () => !/volatile\s+(long|double|decimal)\b/.test(helper)],
  ['Quick Resume: no máximo 2 jogos abertos; abrir o 3º fecha o mais antigo com aviso',
    () => /QR_MAX = 2/.test(main) && /Quick Resume: abrindo/.test(main) && /foi fechado pra abrir espaço/.test(main) && /ipcMain\.handle\('games:open'/.test(main)],
  ['Quick Resume: jogo já aberto só volta pra frente (não relança) e apps não contam',
    () => /ja estava aberto, trazendo pra frente/.test(main) && /Apps nao contam/.test(main)],
  ['Quick Resume: nunca mata Steam/launcher/StarkOS/Explorer; sem identidade segura não fecha',
    () => /nao identifiquei o processo com seguranca/.test(main)],
  ['Home: cards de atividade com imagem de fundo (jogo, constelação, captura, resumo)',
    () => /Continuar jogando/.test(app) && /constelacaoFundo/.test(app) && /Capturas recentes/.test(app) && /Resumo da semana/.test(app) && /actbg/.test(app)],
  ['Home: fundo com arte do jogo borrada e crossfade, sem círculo chapado gigante',
    () => /bgart/.test(app) && /bgart-layer/.test(app)],
  ['Abertura: cache primeiro (biblioteca salva aparece, procura atualiza atrás e avisa)',
    () => /biblioteca-cache\.json/.test(main) && /scan:done/.test(main)],
  ['Fundo ao vivo mantido: jogo/app em tempo real no fundo da Tela inicial continua',
    () => /startLive/.test(app) && /live:snap/.test(main) && /live-snap/.test(main)],
  ['Diagnóstico e novidades: IPCs expostos no preload e tratados no main',
    () => /diag:info/.test(main) && /diag:copy/.test(main) && /update:notes/.test(main) && /diagInfo/.test(pre) && /gamesOpen/.test(pre)],
  ['1.40 temas/acessibilidade: azul, roxo, OLED e claro via CSS, fonte/contraste/reduzir persistidos',
    () => /data-tema/.test(f14css) && /oled/.test(f14css) && /claro/.test(f14css) && /cfg\.tema/.test(f14) && /a11y-fonte/.test(f14) && /a11y-contraste/.test(f14) && /a11y-reduzir/.test(f14)],
  ['1.40 colecoes: padroes + criar propria, filtro na Biblioteca e adicionar/remover',
    () => /Favoritos/.test(f14) && /Zerados/.test(f14) && /Para jogar/.test(f14) && /Cooperativo/.test(f14) && /criarColecao/.test(f14) && /colSel/.test(f14)],
  ['1.40 backup: exporta sem segredos e importa com backup do atual antes',
    () => /backup-antes-importar/.test(fmain) && /backupExport/.test(f14) && /backupImport/.test(f14) && /token/.test(fmain)],
  ['1.40 descanso: escurece por inatividade e acorda com entrada; suspender so explicito',
    () => /descanso/.test(f14) && /restClock/.test(f14) && /suspender: false/.test(f14)],
  ['1.40 replay: desligado por padrao, buffer so quando ligado, atalho LB+RB/F9 salva na Galeria',
    () => /replay = \{ on: false \}/.test(f14) && /getDisplayMedia/.test(f14) && /saveReplay/.test(f14) && /Pictures/.test(fmain)],
  ['1.40 integracao: features-main registrado, preload expoe feat, versao 1.42.6 e build inclui os arquivos',
    () => /require\('\.\/features-main'\)/.test(main) && /feat:/.test(pre) && /"version": "1\.42\.6"/.test(pkg) && /features-main\.js/.test(pkg) && /console-main\.js/.test(pkg) && /saves-main\.js/.test(pkg)],
  ['1.40 papel de parede existente mantido (animado/personalizado), sem duplicar',
    () => /ANIMS/.test(app) && /pickWallpaper/.test(app) && /wallpaper:pick/.test(main)],
  ['1.40.1 vigia: limite de tentativas, modo Windows respeitado e nunca mata o Explorer',
    () => /MAX_TENTATIVAS = 3/.test(cmain) && /tent\.Count -ge 3/.test(cmain) && /modo -ne 'starkos'/.test(cmain)
      && /RestaurarWindows/.test(cmain) && !/Stop-Process.*explorer/i.test(cmain) && /avisoPendente/.test(cmain)],
  ['1.40.1 vigia: saida intencional (Windows/sair/desligar/atualizar) nao reabre o StarkOS',
    () => /markIntentional/.test(main) && /intencional/.test(cmain) && /atualizacao/.test(cmain) && /clearIntentional/.test(main)],
  ['1.40.1 voltar ao Windows 10 normal: botao visivel com confirmacao e caminho de volta ao StarkOS',
    () => /Voltar ao Windows 10 normal/.test(app) && /menuVoltarWindows/.test(app) && /console:windows/.test(main)
      && /Voltar ao modo StarkOS/.test(app) && /consoleWindows/.test(pre)],
  ['1.40.1 emuladores: entrada duplicada dos Ajustes/Novidades removida, chip da Biblioteca mantido',
    () => !/item\('Emuladores e ROMs'/.test(f14) && (f14.match(/Emuladores e ROMs/g) || []).length === 2
      && /chip\('Emuladores e ROMs'/.test(f14) && /renderEmuladores/.test(f14)],
  ['1.40.1 saude somente leitura: modo, shell, vigia, recuperacao, espaco, Windows e resgate sem criar conta',
    () => /somenteLeitura: true/.test(cmain) && /console:health/.test(cmain) && /Saúde do sistema/.test(app)
      && /Preparação de resgate/.test(app) && !/New-LocalUser|net user .*\/add/i.test(cmain)],
  ['1.40.1 menos Windows: silenciar avisos so HKCU reversivel; update sem forcar reinicio',
    () => /ToastEnabled/.test(cmain) && /quietPrev/.test(cmain) && !/HKLM\\\\SOFTWARE\\\\Policies/.test(cmain)
      && /Windows Update esperando reiniciar/.test(app)],
  ['1.40.1 atualizacao segura: registra de/para antes de instalar e confirma no inicio saudavel',
    () => /beforeUpdate\(app\.getVersion\(\), updVer\)/.test(main) && /confirmStart/.test(cmain) && /atualizacao\.confirmada/.test(cmain)],
  ['1.40.2 cards vivos: movimento sutil por card, pausa fora da home/descanso e respeita reduzir animacoes',
    () => /actPan/.test(css) && /actTwinkle/.test(css) && /actShine/.test(css) && /body:not\(\.na-home\) \.actcard/.test(css)
      && /body\.descansando \.actcard/.test(css) && /body\.a11y-reduzir \.actcard/.test(css) && /na-home/.test(app)],
  ['1.40.2 capturas recentes: alterna foto 4s e video mudo 5s da Galeria, fundo nitido, preload e pausa',
    () => /capshow/.test(app) && /capEhVideo\(capAtual\) \? 5000 : 4000/.test(app) && /capPreload/.test(app)
      && /capPausado/.test(app) && /muted playsinline/.test(app) && /caplayer img,\.caplayer video/.test(css)
      && !/data-act="capturas"[^}]*blur/.test(css)],
  ['1.40.2 tiles: sem nome dentro do bloco, letra escondida atras de icone/arte, Edge e YouTube com arte propria',
    () => !/tilename/.test(app) && /letter\$\{it\.art \|\| it\.icon \? ' oculta'/.test(app) && /brandOf/.test(app)
      && /brandart/.test(app) && /microsoft edge/.test(app) && /web:youtube/.test(app) && /\.letter\.oculta/.test(css)],
  ['1.40.2 nomes longos nao cortam: hero quebra linha e nome do card usa 2 linhas',
    () => /#heroName\{overflow-wrap:anywhere/.test(css) && /-webkit-line-clamp:2/.test(css)],
  ['1.40.2 notificacoes proprias: fila uma por vez com contador, vidro, icone, barra de tempo e som opcional',
    () => /toastFila/.test(app) && /toastfila/.test(idx) && /toastbar/.test(css) && /backdrop-filter:blur\(14px\)/.test(css)
      && /noticeFila/.test(main) && /fila: noticeFila\.length/.test(main) && /class="bar"/.test(noticeH) && /chime/.test(noticeJ)],
  ['1.40.2 notificacoes respeitam silenciar avisos e reduzir animacoes (tela, notice e estrela)',
    () => /cfg\.avisos === false/.test(app) && /Avisos do StarkOS/.test(app) && /avisoPrefs/.test(main)
      && /pf\.avisos === false/.test(estrelas) && /semanim/.test(noticeH) && /semanim/.test(estrelaH)],
  ['1.40.2 conquista e nivel: toast especial de estrela e subida de nivel com barra de pontos',
    () => /popupNivel/.test(estrelas) && /kind: 'nivel'/.test(estrelas) && /kind: 'estrela'/.test(estrelas)
      && /lvbar/.test(estrelaH) && /SOUNDS\.nivel/.test(estrelaJ) && /prefs: avisoPrefs/.test(main)],
  ['1.40.2 ajustes enxutos: sem categoria Novidades duplicada e cada funcao num lugar so',
    () => !/Novidades 1\.40/.test(f14) && !/rowsExtra/.test(f14) && /Mais do StarkOS/.test(f14)
      && (app.match(/t: 'Preparação de resgate'/g) || []).length === 1 && (app.match(/Versão do StarkOS/g) || []).length === 1
      && !/Relatório de problemas/.test(app) && (f14.match(/t: 'Volume por aplicativo'/g) || []).length === 1
      && (f14.match(/Exportar backup/g) || []).length === 1 && !/t: 'Pasta de ROMs'/.test(f14)],
  ['1.40.2 audio: silencia so o jogo conhecido atras, restaura ao voltar, streaming nunca silencia',
    () => /silenciarJogoFundo/.test(app) && /Silenciar o jogo em segundo plano/.test(app) && /muteBackgroundGames/.test(main)
      && /IsStreamingApp/.test(main) && /gamemute\|on\|' \+ pid/.test(main) && /unmuteGamePid/.test(main)
      && !/win\.on\('blur'[^}]*gamemute/.test(main) && /CLOUD_KEYS/.test(main) && /mutedPids\.Remove\(p\)/.test(main)],
  ['1.40.2 controle atras do menu/teclado: sem suspender, sem minimizar sempre, aviso calmo do limite sem driver',
    () => !/sendCmd\('freeze\|on'\)/.test(main) && /avisaLimiteControle/.test(main) && /limiteControleAvisadoPara/.test(main)
      && /não é punição do jogo/.test(main) && /Front\(ovHwnd\)/.test(main) && !/HidHide/.test(app)],
  ['1.40.3 backup de saves: nunca apaga original, nunca copia ROM/BIOS, limite de copias e espaco',
    () => { const t = require('../saves-main')._test;
      return t.proibido('jogo.iso') && t.proibido('BIOS/scph.bin') && t.proibido('roms/x.smc') && !t.proibido('PS2/memcard.ps2')
        && /MAX_COPIAS = 7/.test(smain) && /MAX_BYTES = 2/.test(smain) && /nunca apaga o mais novo/.test(smain)
        && !/rm\(item\.abs|unlink\(item\.abs|rename\(item\.abs/.test(smain) && /copyFile\(item\.abs/.test(smain)
        && /\.tmp-/.test(smain) && /hardlink|promises\.link/.test(smain); }],
  ['1.40.3 backup de saves: ligado por padrao, tela com ultimo/tamanho/agora/pasta e restaurar so confirmado com backup antes',
    () => /backupSaves = true/.test(f14) && /Backup automático de saves/.test(f14) && /Fazer backup de saves agora/.test(f14)
      && /Abrir pasta de backups/.test(f14) && /savesRestore\(b\.id, true\)/.test(f14)
      && /if \(!confirmado\)/.test(smain) && /antes de restaurar/.test(smain) && /require\('\.\/saves-main'\)/.test(main)
      && /savesStatus/.test(pre) && /INTERVALO_MS = 6/.test(smain)],
  ['1.40.3 vigia se conserta: batimento, conferencia periodica, religa sem loop e respeita modo Windows/atualizacao',
    () => /vigia\.vivo/.test(cmain) && /agendaConferenciaVigia/.test(cmain) && /30000/.test(cmain)
      && /vigiaReligadas\.length < 5/.test(cmain) && /modoAtual\(\) !== 'starkos'/.test(cmain)
      && /intenc\.tipo === 'atualizacao'/.test(cmain) && /registrarQuedaVigia/.test(cmain)
      && /vigiaUltimaQueda/.test(cmain) && /vigiaUltimaQueda/.test(app) && !/vigiaStarted/.test(cmain)],
  ['1.40.4 vigia sem loop: trava com retry e motivo gravado, duplicado nao e queda, backoff e pid sempre atualizado',
    () => /vigia\.erro\.txt/.test(cmain) && /trava ocupada/.test(cmain) && /\$i -lt 20/.test(cmain)
      && /vigiaProximaTentativa/.test(cmain) && /Math\.pow\(2, vigiaReligadas\.length - 1\)/.test(cmain)
      && /nasceu < 15000 && vigiaAtivo\(\)/.test(cmain) && /uma queda por episodio/.test(cmain)
      && /starkos\.pid sempre atualizado/.test(cmain) && /vigiaErro/.test(cmain)
      && /estavel por 2 min/.test(cmain)],
  ['1.40.3 bluetooth honesto: pareado x conectado e pareamento pela tela do Windows, sem promessa interna',
    () => /Parear aparelho novo \(pelo Windows\)/.test(f14) && /O Windows exige a tela dele pra parear/.test(f14)
      && /Pareado e conectado agora/.test(f14) && /Pareado, mas não conectado/.test(f14)
      && /DevicePairingWizard|ms-settings:bluetooth/.test(main) && /bt:add/.test(main)],
  ['1.40.3 perfil por jogo: Cursor/silenciar por jogo guardados, sem remapear botao dentro do jogo',
    () => /jogoPrefs/.test(f14) && /Perfil deste jogo/.test(f14) && /menuPerfilJogo/.test(f14)
      && /jogoPref\(item\.id\)\.cursor === true/.test(main) && /silenciarParaPid/.test(main)
      && !/HidHide|ViGEm/i.test(f14)],
  ['utilitario interno de driver nao vira tile: cliente de configuracao filtrado na varredura e removido da home se entrou sozinho, fixado manualmente fica',
    () => /hidhide\|nefarius\|vigem\|configuration client/.test(main)
      && /nefarius software solutions\|hidhide\|vigem/.test(main)
      && /p\.fixo \|\| !\/configuration client\|nefarius\|vigem\/i\.test/.test(app)],
  ['downloads fantasmas da Store: ReadyToDownload nao e baixando, pecas internas e sem bytes nao aparecem, ocultar persiste',
    () => /ReadyToDownload\|Pending\|Queued/.test(main) && /StorePurchaseApp\|WindowsStore/.test(main)
      && /WinAppRuntime/.test(main) && /const semBytes = !\(x\.done > 0\) && !\(x\.total > 1024\)/.test(main)
      && /downloads-ocultos\.json/.test(main) && /extHiddenSave\(\)/.test(main)],
  ['1.40.5 isolamento: ajudante e executavel proprio compilado na publicacao, nunca powershell liberado',
    () => /StarkOSAjudante\.exe/.test(main) && /helperKind = helperExeExiste\(\) \? 'exe' : 'ps'/.test(main)
      && /spawn\(helperExePath\(\)/.test(main) && /adminRun\(helperExePath\(\)/.test(main)
      && /afterPack/.test(pkg) && /depois-de-empacotar\.js/.test(pkg) && /hidhide-main\.js/.test(pkg)
      && /compilar-ajudante\.js/.test(depoisEmpacotar) && /resources', 'StarkOSAjudante\.exe'/.test(depoisEmpacotar) && /StarkAjudanteMain/.test(compilaAjudante)
      && /--versao/.test(compilaAjudante) && !/app-reg[^\n]*powershell/i.test(hid + main)
      && /NUNCA liberar powershell\.exe/.test(hid)],
  ['1.40.5 isolamento: so StarkOS e ajudante liberados, controles escondidos, sem inversao e sem apagar lista de ninguem',
    () => /--inv-off/.test(hid) && /--app-reg', starkExe/.test(hid) && /--app-reg', helperExe/.test(hid)
      && /--dev-hide', d/.test(hid) && /--dev-gaming/.test(hid) && /xusbDeviceInstancePath/.test(hid)
      && /baseContainerDeviceInstancePath/.test(hid) && !/--app-unreg|--dev-unhide|--app-clean/.test(hid)
      && /vigem\|virtual/.test(hid)],
  ['1.40.5 isolamento: sem executavel proprio nao esconde (jogador nunca fica sem controle no menu)',
    () => /ajudante-sem-executavel/.test(hid) && /helperKind\(\) !== 'exe'/.test(hid)
      && /desired && ready && !emergency && helperKind\(\) === 'exe'/.test(hid)],
  ['1.40.5 isolamento: menu/teclado sobre jogo escondem; fechar, voltar e enviar mostram de novo',
    () => /function showOverlay[\s\S]*?cloakWant\(true\)/.test(main) && /function hideOverlay[\s\S]*?cloakWant\(false\)/.test(main)
      && /if \(hidApi\) hidApi\.cloakWant\(true\); \/\/ teclado aberto/.test(main)
      && /function hideKbd[\s\S]*?cloakWant\(false\)/.test(main) && /--cloak-on/.test(hid) && /--cloak-off/.test(hid)],
  ['1.40.5 isolamento: cloak nunca fica ligado fora de menu/teclado (vigia, abertura, tela inicial, Windows, fechar, atualizar)',
    () => /cloak sobrou ligado fora do menu\/teclado/.test(hid) && /menuOuTecladoAberto/.test(hid)
      && /cloakOffNow\('tela inicial'\)/.test(main) && /cloakOffNow\('voltar ao Windows'\)/.test(main)
      && /cloakOffNow\('atualizar o StarkOS'\)/.test(main) && /shutdownSync\(\)/.test(main)
      && /before-quit[\s\S]*?shutdownSync/.test(main) && /execFileSync\(cli, \['--cloak-off'\]/.test(hid)],
  ['1.40.5 isolamento: emergencia nos Ajustes mostra o controle para tudo e da pra religar',
    () => /Mostrar o controle para tudo/.test(app) && /hidEmergency/.test(app) && /hidStatus/.test(pre)
      && /hidhide:emergency/.test(main) && /function emergencia\(\)/.test(hid) && /emergency = !emergency/.test(hid)],
  ['app de trabalho/stream (TikTok LIVE Studio, OBS) e APP, nunca jogo: nao minimiza pro menu, Cursor manual clica',
    () => /static bool IsWorkApp/.test(helper) && /"tiktok", "obs64"/.test(helper)
      && /if \(IsWorkApp\(pid\)\) \{ gameCache\[pid\] = false; return false; \}/.test(helper)
      && /fgJogo && !IsWorkApp\(fp\) && frontTries >= 5/.test(helper)
      && /const WORK_NAME = \/\(tiktok/.test(main) && /WORK_NAME\.test\(s\.name\)[\s\S]*?isGame = false/.test(main)
      && /!WORK_NAME\.test\(u\.name\)/.test(main)
      && /bool emu = gameMouse && !overlayMode && !guide;/.test(helper)],
  ['menu que nao assume a frente de app se recupera sozinho: nunca estado preso nem Cursor congelado',
    () => /OVERLAYFAIL\|/.test(helper) && /overlayFailSent = true; overlayMode = false/.test(helper)
      && /line\.startsWith\('OVERLAYFAIL\|'\)[\s\S]*?hideOverlay\(\); sendCmd\('resume'\)/.test(main)
      && /menu preso sem foco/.test(main) && /ovWatchT = setInterval/.test(main)
      && /helperSeen > 8000[\s\S]*?restartHelper\(\)/.test(main)],
  ['1.40.5 isolamento: sem o programa instalado, comportamento de antes e aviso honesto; pronto nao avisa',
    () => /sem-hidhide/.test(hid) && /hidApi && hidApi\.ready\(\)\) return/.test(main)
      && /isolamento do controle está instalado, mas não conseguiu ligar/.test(main)
      && /não é punição do jogo/.test(main) && !/sendCmd\('freeze\|on'\)/.test(main)],

  ['1.40.7 erro que voltava: UACFAIL nao vira problem/relatorio a cada abertura; tenta pela permissao e avisa uma vez',
    () => /line\.startsWith\('UACFAIL\|'\)\) uacFalhou/.test(main) && !/UACFAIL\|'\)\) problem\(/.test(main)
      && /async function uacFalhou/.test(main) && /PromptOnSecureDesktop \/t REG_DWORD \/d 0/.test(main)
      && /ccGet\(\)\.uacWarned/.test(main) && /24 \* 3600000/.test(main)],
  ['1.40.7 isolamento: HidHideCLI exige administrador e vai pela tarefa do StarkOS; sem ela, aviso calmo uma vez',
    () => /precisaAdmin/.test(hid) && /adminRun\(cli, args\.map\(cita\)\.join/.test(hid)
      && /motivo = 'sem-admin'/.test(hid) && /avisaCalmo\('Falta um passo pro isolamento/.test(hid)
      && /async function adminRunWait/.test(main) && /adminRun: \(exe, args, timeout\) => adminRunWait/.test(main)
      && /motivo === 'sem-admin'/.test(app) && !/app-reg[^\n]*powershell/i.test(hid + main)],
  ['1.40.7 descompactar nos Downloads: compactado aparece com botao, progresso, destino ao lado sem sobrescrever nem apagar original',
    () => /function scanArchives/.test(main) && /ARC_EXT/.test(main) && /kind: 'arc'/.test(main)
      && /Descompactar/.test(app) && /dlExtract/.test(pre) && /dl:extract/.test(main)
      && /-bsp1/.test(main) && /while \(fs\.existsSync\(dest\)\)/.test(main)
      && /state: 'compactado'/.test(main) && /compactado: 'Arquivo compactado'/.test(app)
      && !/unlinkSync\(d\.file\)|rmSync\(d\.file/.test(main)],
  ['menu preso: recuperacao CONTINUA independente da frente (inclusive home), log diagnostico GUIDE/overlay/gamemouse/EMU',
    () => /ovWatchT = setInterval\(\(\) => \{[\s\S]*?overlay\.isFocused\(\)[\s\S]*?Date\.now\(\) - semFocoDesde > 2000[\s\S]*?hideOverlay\(\)/.test(main)
      && !/setTimeout\(\(\) => \{ if \(overlay && overlay\.isVisible\(\) && !overlay\.isFocused\(\)/.test(main)
      && /log\('GUIDE/.test(main) && /log\('menu do meio aberto \(overlay\|on/.test(main)
      && /log\('gamemouse\|/.test(main) && /log\('EMU\|/.test(main)
      && /LOG\|overlay\|on frente=/.test(helper) && /line\.startsWith\('LOG\|'\)/.test(main)
      && /FGFAIL: menu nao assumiu/.test(main) && !/FGFAIL\|'\)\) \{ problem\(/.test(main)],
  ['TikTok/app trabalho adotado maximizado como app, elevacao logada (clique UIPI)',
    () => /app de trabalho adotado: /.test(helper) && /IsElevated\(fp\)/.test(helper)
      && /static bool IsElevated/.test(helper) && /if \(!IsZoomed\(fg\)\) ShowWindowAsync\(fg, 3\);/.test(helper)],
  ['vigia: motivo real gravado (trap + saida em arquivo), nunca loop sem motivo',
    () => /trap \{[^}]*vigia\.erro\.txt/.test(cmain) && /vigia\.saida\.txt/.test(cmain)
      && !/detached: true, stdio: 'ignore' \}\);\n      vigiaChild/.test(cmain)],
  ['descompactar seguro: lista antes, caminho pra fora da pasta e zip bomb recusados',
    () => /\['l', '-slt', '-ba', passArg/.test(main) && /Encrypted =/.test(main)
      && /norm\.split\('\/'\)\.includes\('\.\.'\)/.test(main) && /100000/.test(main)
      && /acha7z/.test(main)],
  ['descompactar com senha: tela do StarkOS pede no teclado do controle, mascarado com Ver, errada pede de novo',
    () => /function arcPedeSenha/.test(main) && /state = 'senha'/.test(main)
      && /Senha errada: tente de novo/.test(main) && /dl:extractPass/.test(main)
      && /dlExtractPass/.test(pre) && /askSecret\(titulo\)/.test(app)
      && /Digitar senha/.test(app) && /senha: 'Precisa de senha'/.test(app)
      && /arcSenhaVista/.test(app)],
  ['senha do compactado nunca salva nem vai pro log; 7-Zip nunca espera digitacao escondida',
    () => /delete o\.senha/.test(main) && /pass = null/.test(main) && /pw = null/.test(app)
      && /askVal = ''; \$\('askQ'\)\.textContent = ''/.test(app)
      && /const passArg = '-p' \+ \(pass \|\| ''\)/.test(main)
      && /stdio: \['ignore', 'pipe', 'pipe'\]/.test(main)
      && !/log\([^)]*pass/.test(main) && !/d\.senha\s*=/.test(main)
      && /kind !== 'arc'/.test(main)],

  ['1.40.8 teclado sempre pede isolamento (menu, Y ou clique) e sem controle nao finge que isolou',
    () => /if \(hidApi\) hidApi\.cloakWant\(true\); \/\/ teclado aberto/.test(main)
      && !/\(g\.game \|\| fromField\) && hidApi\) hidApi\.cloakWant/.test(main)
      && /motivo = 'sem-controle'/.test(hid) && /nenhum controle de jogo encontrado/.test(hid)
      && /pediram isolamento, mas ele não está pronto/.test(hid)],
  ['1.40.9 atualizacao estilo console: fluxo inteiro em tela cheia (verificando, notas, baixando com %, preparando, instalando, reiniciando, concluido, erro com tentar de novo)',
    () => /id="updScreen"/.test(idx) && /update-screen\.js/.test(idx) && /update-screen\.css/.test(idx)
      && /Verificando atualizações/.test(updScr) && /Atualização disponível/.test(updScr)
      && /Baixando a atualização/.test(updScr) && /Pronto para instalar/.test(updScr)
      && /Atualizando o StarkOS/.test(updScr) && /Reiniciando o StarkOS/.test(updScr)
      && /StarkOS atualizado!/.test(updScr) && /Tentar de novo/.test(updScr)
      && /sendUpd\('verificando'\)/.test(main) && /sendUpd\('baixando'/.test(main)
      && /StarkUpdate\.handle\(d\)/.test(app) && /updScreen/.test(app)],
  ['1.40.9 cobertura: processo separado sobrevive ao app, handshake antes de fechar, instalador silencioso e desktop nunca no caminho normal',
    () => /atualizando\.json/.test(main) && /atualizando\.ps1/.test(main)
      && /waitCoverReady\(4000\)/.test(main) && /quitAndInstall\(true, true\)/.test(main)
      && /if \(!coverActive\) setMode\('windows'\)/.test(main)
      && /isUpdated/.test(instNsh) && /nunca mostrar barra\/area de trabalho/.test(instNsh)
      && /"createDesktopShortcut": false/.test(pkg)
      && /TopMost = \$true/.test(main) && /BringToFront\(\)/.test(main)],
  ['1.40.9 reinicio simples coberto: Energia tem Reiniciar o StarkOS e emergencia usa a mesma cobertura, vigia intacto',
    () => /Reiniciar o StarkOS/.test(app) && /reiniciar-starkos/.test(app)
      && /what === 'reiniciar-starkos'/.test(main) && /markIntentional\('reiniciar-starkos'\)/.test(main)
      && /showCover\(\{ stage: 'reiniciando'/.test(main)
      && /Voltar ao Windows 10 normal/.test(app) && /intencional/.test(cmain)],
  ['1.40.10 fila admin nao bloqueia: despachante lanca cada pedido em processo proprio, script atualiza sem religar opcao',
    () => /function Run-Job/.test(main) && /if \(\$args\[1\]\) \{ Run-Job/.test(main)
      && /Start-Process -FilePath 'powershell\.exe'[\s\S]*?\$PSCommandPath/.test(main)
      && /function ensureAdminScript/.test(main) && /ensureAdminScript\(\);/.test(main)
      && (main.match(/\$p\.WaitForExit\(\)/g) || []).length === 1],
  ['1.40.10 vigia: comentario PowerShell com # (nunca // executado como comando)',
    () => /\{ continue \} # botão de emergência/.test(cmain)
      && !/\{ continue \} \/\//.test(cmain)],

  ['1.40.11 hidhide: falha direta sem texto de negado tambem tenta a tarefa de administrador',
    () => /qualquer falha direta tenta a tarefa/.test(hid) && /if \(r\.ok\) return r;/.test(hid)
      && !/if \(r\.ok \|\| !negado\(r\)\) return r;/.test(hid)],
  ['1.40.11 vigia lancado via Start-Process oculto (spawn detached morria sem saida)',
    () => /Start-Process powershell\.exe -WindowStyle Hidden/.test(cmain)
      && !/detached: true, stdio: \['ignore', vigiaOut, vigiaOut\]/.test(cmain)],

  ['versao: ultimo numero no maximo 9 (depois de x.y.9 vem x.(y+1).0, nunca x.y.10)',
    () => { const m = pkg.match(/"version":\s*"(\d+)\.(\d+)\.(\d+)"/); return !!m && +m[3] <= 9; }],

  ['1.41.0 noticias tela cheia: imagem grande, fonte/data, rolagem so vertical, nada cortado, B volta',
    () => /newsView/.test(f14) && /overflow-x:hidden/.test(f14css) && /overflow-y:auto/.test(f14css)
      && /media:content/.test(fmain) && /og:image/.test(fmain) && /enclosure/.test(fmain)],
  ['1.41.0 clima real: IP automatico com bairro quando der, manual mantido, sem log de coordenada',
    () => /ipapi\.co/.test(fmain) && /bigdatacloud/.test(fmain) && /district|bairro/.test(fmain) && /open-meteo/.test(fmain)],
  ['1.41.0 cards extras nao sobrepoem estatisticas (espaco reservado no fluxo)',
    () => /f14-extra-cards/.test(f14) && /f14-extra-cards/.test(f14css)],
  ['1.41.0 downloads em secoes Baixando agora/Concluidos e Abrir jogo no emulador certo',
    () => /Baixando agora/.test(app) && /Conclu/.test(app) && /Abrir jogo/.test(app)
      && /dl:openGame/.test(main) && /sem-bios|sem BIOS|BIOS/.test(main) && /PCSX2|pcsx2/.test(main)],

  ['1.41.0 janela azul: tarefa admin via wscript oculto (nunca powershell direto, que pisca console), migracao automatica',
    () => /admin\.vbs/.test(main) && /wscript\.exe/.test(main) && /migrarTarefaAdmin/.test(main)
      && !/New-ScheduledTaskAction -Execute 'powershell\.exe'/.test(main)],
  ['1.41.0 janela azul: ensure HidHide sem duplicar (guarda in-flight, cache 5min, um job so)',
    () => /in-?flight|ensurePromise|ensureEmAndamento/i.test(hid) && /300000/.test(hid)],
  ['1.41.0 ajudante nunca adota console nem overlay AMD como jogo; toast Radeon escondido e aviso inteiro',
    () => /NeverGame/.test(helper) && /ConsoleWindowClass/.test(helper) && /amdow/.test(helper) && /CatchPopups/.test(helper)],
  ['1.41.0 spawn oculto: todo spawn/execFile de powershell com WindowStyle Hidden e windowsHide',
    () => [main, cmain, fmain, hid, smain].every(src => {
      const linhas = src.split('\n');
      return linhas.every((l, i) => {
        if (!/(spawn|execFile)\(/.test(l) || !/powershell|PS_EXE|powershellExe|psExe/.test(l)) return true;
        const bloco = linhas.slice(i, i + 3).join(' ');
        return /WindowStyle',?\s*'Hidden'|WindowStyle Hidden/.test(bloco) && /windowsHide: true/.test(bloco);
      });
    })],
  ['1.41.0 patch xdelta nao e jogo: mensagem clara falta ISO original, sem executar exe',
    () => /xdelta/.test(main) && /patch-sem-iso/.test(main) && /falta a ISO/.test(app)],

  ['1.41.1 jogo transferido: Abrir jogo re-localiza ROM movida pra pasta do sistema e atualiza caminho gravado',
    () => /localizarJogoMovido/.test(main) && /adotarJogoMovido/.test(main) && /caminhoBonito/.test(main)
      && /Jogos StarkOS/.test(main) && !/Ela continua em Downloads/.test(main)],
  ['1.41.1 pasta do disco (SYSTEM.CNF+serial) nao e imagem: explica falta .iso/.chd, sem abrir PCSX2',
    () => /pasta-disco/.test(main) && /SYSTEM\\.CNF|system\\\\.cnf/i.test(main) && /pasta do disco/.test(app)],
  ['1.41.1 formatos PS2: iso/chd/bin+cue e bin solto com serial reconhecidos como PS2',
    () => /ext === 'chd'/.test(main) && /ext === 'cue'/.test(main) && /SCUS/.test(main)],

  ['1.41.2 fluxo automatico: descompactou jogo, pacote inteiro vai pra pasta da plataforma e so apertar Abrir jogo',
    () => /moverPacoteJogo/.test(main) && /PASTA_PLATAFORMA/.test(main) && /GameCube-Wii/.test(main)
      && /Jogo pronto em/.test(main) && /renameSync/.test(main) && /cpSync/.test(main)
      && /compactado original continua em Downloads/.test(main)],
  ['1.41.2 mover seguro: nunca sobrescreve, ja na pasta certa nao move, falha mantem em Downloads abrindo de la',
    () => /nunca sobrescreve/.test(main) && /jaEstava/.test(main) && /falhouMover/.test(main)
      && /Abrir jogo funciona daqui/.test(main)],
  ['1.41.2 patch/pasta-disco/desconhecido nao move como jogo; exe nunca vira jogo',
    () => /pacote\.tipo/.test(main) && /NUNCA são movidos como jogo/.test(main)],
  ['1.41.2 Biblioteca enxerga Documentos/Jogos StarkOS automatico, sem duplicar pasta/ROM, fora Backups/Saves/BIOS',
    () => /pastaAuto/.test(fmain) && /romVistos/.test(fmain) && /backups\|saves\|bios/.test(fmain)
      && /automática/.test(f14)],

  ['1.41.3 ja descompactado/movido nunca pede descompactar de novo: vira concluido com Abrir jogo',
    () => /adotarJaDescompactado/.test(main) && /não precisa descompactar de novo/.test(main)
      && /Descompactar de novo/.test(app)],
  ['1.41.3 limpar concluidos nao ressuscita compactado (arc entra nos ocultos)',
    () => /d\.kind === 'arc'\) extHidden\.add/.test(main)],
  ['1.41.3 cancelar descompactacao: botao Cancelar mata o 7z, limpa parcial e volta pra compactado',
    () => /dl:cancelExtract/.test(main) && /cancelExtract/.test(app) && /dlCancelExtract/.test(pre)
      && /Descompactação cancelada/.test(main)],

  ['1.41.4 Abrir jogo nunca abre capa/imagem/txt e sem BIOS nao abre programa nenhum',
    () => /capa\/imagem\/texto NUNCA/.test(main) && /sem abrir programa/.test(app)
      && !/Abrir a pasta da BIOS/.test(app) && !/Abrir a pasta do patch/.test(app)
      && /nao-e-jogo/.test(fmain) && /sem-bios/.test(fmain)],
  ['1.41.4 duplo clique nao dispara duas aberturas (Downloads e Biblioteca)',
    () => /dlAbrindoJogo/.test(app) && /dataset\.abrindo/.test(f14)],
  ['1.41.4 Biblioteca: ISO na pasta PS2 aponta PCSX2 e launchRom valida extensao',
    () => /pastaHint/.test(fmain) && /ROM_SYSTEM\[romExt\]/.test(fmain) && /-fullscreen/.test(fmain)],

  ['1.41.5 jogo de emulador vira tile na tela inicial com capa e abre direto em tela cheia',
    () => /jogosEmulador/.test(main) && /type: 'rom'/.test(main) && /abrirRomTile/.test(main)
      && /argsEmulador/.test(main) && /-fullscreen/.test(main) && /pastaJogosStark\(\), \.\.\.steamLibs/.test(main)],
  ['1.41.5 tile de emulador: capa nunca e jogo, sem BIOS so mensagem, oculto/fixado respeitados',
    () => /capa nunca e jogo/.test(main) && /MSG:Falta a BIOS/.test(main) && /startsWith\('MSG:'\)/.test(app)
      && /escondido sai da home/.test(app) && /it\.emu/.test(app) && /romsVistas/.test(main)],
  ['1.41.5 capa obrigatoria: sem capa do pacote, arte desenhada com nome e sistema, nunca tile sem imagem',
    () => /function capaDesenhada/.test(main) && /capaDesenhada\(nome, pacote\.sistema\)/.test(main) && /data:image\/svg\+xml/.test(main)],
  ['1.41.5 perfil do PC (i5-6500/RX 580): desempenho + tela cheia 16:9 nos 5 emuladores antes de abrir',
    () => /function perfilEmulador/.test(main) && /perfilEmulador\(l\.emu, emu\)/.test(main) && /perfilEmulador\(jogo\.emulador, emu\)/.test(main)
      && /upscale_multiplier', '1.5'/.test(main) && /EnableWideScreenPatches', 'true'/.test(main) && /WidescreenHack', 'True'/.test(main)
      && /lockAspectRatio', '0'/.test(main) && /aspect_ratio_index', '"1"'/.test(main)],

  ['1.41.7 Stark Store PS5: abas Descobrir/Categorias/Ofertas/Gratis/Em breve/Desejos/Biblioteca/Apps/Buscar + LB/RB',
    () => /data-st="cats"/.test(idx) && /data-st="wish"/.test(idx) && /data-st="library"/.test(idx)
      && /data-st="soon"/.test(idx) && /tabs\.indexOf\(sPage\)/.test(app) && /storeWishToggle/.test(store)],
  ['1.41.7 loja: fundo reativo ao foco, cards verticais de capa, cache em disco da vitrine',
    () => /storeBg/.test(idx) && /fundoLoja/.test(store) && /library_600x900/.test(store)
      && /lojaComCache/.test(main) && /loja-cache\.json/.test(main)],
  ['1.41.7 pagina do jogo completa: trailer assistivel, imagens clicaveis tela cheia, nota/idade/tamanho/idiomas',
    () => /playTrailer/.test(store) && /openLight/.test(store) && /requestFullscreen/.test(store)
      && /appreviews/.test(main) && /required_age/.test(main) && /supported_languages/.test(main)],
  ['1.41.7 loja honesta: roda no PC estimativa, DLC/edicoes/demo, preco outras lojas compra na origem',
    () => /rodaNoPc/.test(main) && /Roda bem no seu PC/.test(main) && /compararPrecos/.test(main)
      && /loja de origem/.test(store) && /Jogar a demo/.test(store) && !/pagamento/.test(store)],
  ['1.41.7 loja viva: Epic gratis da semana, recomendacao local, colecoes, categorias com filtros reais',
    () => /epicGratis/.test(main) && /freeGamesPromotions/.test(main) && /Porque você joga/.test(store)
      && /COLECOES/.test(store) && /CATEGORIAS/.test(store) && /category2=/.test(main) && /maxprice=/.test(main)],
  ['1.41.7 capa frente+verso: tile mostra so a frente (capa-frente.jpg), original intacto',
    () => /function capaSoFrente/.test(main) && /capa-frente\.jpg/.test(main) && /width \/ height < 1.25/.test(main)
      && /capaSoFrente\(capas\[0\]\.p\)/.test(main)],
  ['1.41.7/1.42.2 PCSX2 desempenho primeiro: 1.5x/blending minimo/precache, sem pinning/sync segurando, sem voltar pra 2x global (2x so GoW 1.42.3)',
    () => /accurate_blending_unit', '0'/.test(main) && /CdvdPrecache', 'true'/.test(main)
      && /EnableThreadPinning', 'false'/.test(main) && /SyncToHostRefreshRate', 'false'/.test(main)
      && /upscale_multiplier', '1.5'/.test(main)],
  ['1.41.7 erro real do registro: fs.watch sem permissao nao vira Erro interno; fundo ao vivo sem corrida de hwnd',
    () => /w\.on\('error'/.test(main) && /vigiar pasta/.test(main) && /const hwnd = helperGame/.test(main)],
  ['1.41.7 varredura: cloak nao espera ensure pronto, coalesce pedidos, ensure nunca no meio do jogo',
    () => /conferência velha em segundo plano/.test(hid) && /applyDeNovo/.test(hid) && /nunca job de admin no meio do jogo/.test(hid)],
  ['1.41.7 varredura: atualizacao confirma com reserva, backup/save nao dispara procura, live source com cache',
    () => /confirmStart\(\), 15000/.test(main) && /backup\/save escrevendo não é jogo novo/.test(main) && /liveSourceCache/.test(main)],
  ['1.41.7 varredura: backup sem mudanca nao cria snapshot, ajudante sem admin retenta apos 5 min',
    () => /sem snapshot novo/.test(smain) && /Date\.now\(\) - elevFailed > 300000/.test(main)],
  ['1.41.7 loja: selo de controle real (completo/parcial/so teclado/sem informacao) no card e pagina, filtro so com controle',
    () => /Controle completo/.test(store) && /Controle parcial/.test(store) && /Só teclado e mouse/.test(store) && /Sem informação confirmada/.test(store) && /Só jogos com controle/.test(store) && /cats\.includes\(28\)/.test(main) && /cats\.includes\(18\)/.test(main) && /'unknown'/.test(main)],
  ['1.41.9 Mod Menu God of War: pnach sem mexer ISO, backup save, desligar tudo, selo a testar, skins honestas',
    () => /GOW_CHEATS/.test(main) && /SCUS-97399_/.test(main) && /mod-gow-/.test(main) && /EnableCheats/.test(main) && /Mod Menu — God of War/.test(f14) && /a testar/.test(f14) && /Desligar tudo/.test(f14) && /Chef of War/.test(main) && /modelo 3D de outra empresa/.test(f14)],
  ['1.42.0 Mod Menu DENTRO do jogo: aba no menu do meio so com GoW rodando, toggle nao fecha menu, B volta',
    () => /modGow: gowRodando\(\)/.test(main) && /data-a="modgow"/.test(ovh) && /id="modPanel"/.test(ovh)
      && /cMod'\)\.hidden = !info\.modGow/.test(ov) && /Mod Menu nao fecha o menu do meio/.test(ov)
      && /k === 'b' && modAberto/.test(ov) && /Desligar tudo/.test(ovh)],
  ['1.42.0 cheat na hora via PINE so depois de confirmar serial SCUS-97399; pnach reserva; backup com limite',
    () => /28011/.test(main) && /EnablePINE/.test(main) && /SCUS\[-\_\]\?97399/.test(main) && /nao escreve/.test(main)
      && /gowEscritas/.test(main) && /12 \* 3600e3/.test(main) && /pendenteReiniciar/.test(main)],
  ['1.42.0 skins clicaveis honestas: oficial desbloqueia (troca no novo jogo), recolor pendente de dump, sem modelo de outro jogo',
    () => /GOW_SKINS/.test(main) && /nao troca no meio da fase/.test(main) && /LoadTextureReplacements/.test(main)
      && /Não aplicado ainda/.test(main) && /modelo 3D de outra empresa/.test(ovh) && /skin:/.test(ov) && /modGow\('skin'/.test(f14)],
  ['1.42.1 PINE serial com tamanho uint32 antes do texto, log sem repetir, le de volta apos escrever',
    () => /pineIdDoPacote/.test(main) && /readUInt32LE\(5\)/.test(main) && /pineLog/.test(main) && /leu de volta/.test(main)],
  ['1.42.1 cloak rapido pelo ajudante elevado (argumento fixo) com confirmacao e reserva na tarefa',
    () => /cloak\|on/.test(main) && /--cloak-on/.test(main) && /confirmCloak/.test(main) && /tentaRapido/.test(hid) && /900/.test(hid) && !/app-reg.*powershell/i.test(hid)],
  ['1.42.1 skin oficial impossivel de confundir: botao desbloquear jogo novo, nao troca no meio da fase',
    () => /Desbloquear — usar em jogo novo/.test(ov) && /NÃO troca no meio da fase/.test(ovh) && /Caminho direto/.test(main)],
  ['1.42.1 shaders: cache persistente, Vulkan, preload, gamesettings alinhado',
    () => /DisableShaderCache', 'false'/.test(main) && /Renderer', '14'/.test(main) && /texture_preloading', '1'/.test(main) && /gamesettings/.test(main)],
  ['1.42.1 fechar jogo confere morte do processo; silencio da home repete',
    () => /fecharJogoConfirmado/.test(main) && /fechado de verdade/.test(main) && /close\|' \+ pid/.test(main) && /1500, 4000, 9000/.test(main)],
  ['1.42.2 cloak rapido acha HidHideCLI na pasta x64 (sem x64 falhava sempre e caia na tarefa lenta)',
    () => /"HidHide", "x64", "HidHideCLI.exe"/.test(main)],
  ['1.42.2 PCSX2 sem SDL Enhanced/RawInput (HidHide nao bloqueia RawInput; jogo mexia atras do Mod Menu)',
    () => /SDLControllerEnhancedMode', 'false'/.test(main) && /RawInput/.test(main)],
  ['1.42.2 orbes gastaveis em 0x302D28 e armas com investimento+ nivel (endereco copia nao mudava a tela)',
    () => /20302D28 0000EA60/.test(main) && /2076D7DC 0001869F/.test(main) && /0x00302D28/.test(main)],
  ['1.42.2 PCSX2 sem OSD de estatisticas e perfil por secao (chave nunca cai em secao errada)',
    () => /OsdShowSpeed/.test(main) && /OsdShowCPU/.test(main) && /setSecao/.test(main) && /secao errada/.test(main)],
  ['1.42.2 desempenho: sem vsync/sync 59Hz segurando Speed, MTVU ligado, EE normal, preload parcial',
    () => /SyncToHostRefreshRate', 'false'/.test(main) && /VsyncEnable', 'false'/.test(main) && /vuThread', 'true'/.test(main) && /EECycleSkip', '0'/.test(main) && /NominalScalar', '1'/.test(main)],
  ['1.42.5 vida infinita: cada guarda protege UMA escrita, nunca escreve no maximo sem guarda (crash todos mods)',
    () => /E001453B 1079597E/.test(main) && /E0013F80 1079597E/.test(main) && /20795978 3F800000/.test(main) && !/2079597C/.test(main) && !/20302D18/.test(main) && /0x3F80 \? 0x3F800000/.test(main) && /Vida infinita.*'a testar'/.test(main)],
  ['1.42.6 mod menu estilo jogo: LB+RB/RB+X sobre o jogo, isolamento, pausa Hydra, flags sem martelar',
    () => /MODCOMBO/.test(main) && /0x0300/.test(main) && /0x4200/.test(main) && /function toggleModMenu/.test(main)
      && /modmenu\.html/.test(main) && /cloakWant\(true\)/.test(main) && /gowPausado/.test(main)
      && /soContinuos/.test(main) && /Pausar cheats \(cena \/ Hydra\)/.test(modh) && /modGow\('fechar'\)/.test(modj)],
  ['1.42.6 central nao desloca/corta: icones em vw, fileira max-width, paineis reancorados ao abrir',
    () => /width:min\(74px,6\.1vw\)/.test(ovh) && /\.icons\{[^}]*max-width:100%/.test(ovh) && /\.cc\{[^}]*overflow:hidden/.test(ovh)
      && /function reancora\(w, frac\)/.test(main) && /reancora\(overlay\)/.test(main) && /reancora\(kbdWin, 0\.46\)/.test(main)
      && /noticeWin\.setBounds/.test(main) && /hudWin\.setBounds/.test(main) && !/\.ic\{position:relative;width:74px/.test(ovh)],
  ['1.42.5 janela invisivel (Toy Story): frontpid inclui invisivel, restaura e adota; fechar descobre pid pelo nome',
    () => /janela INVISIVEL/.test(main) && /qrDiscoverPid/.test(main) && /fechar tem que funcionar mesmo assim/.test(main) && /ShowWindowAsync\(found, 5\)/.test(main)],
  ['1.42.4 freeze de vida rapido e PINE ocupado nao fecha socket',
    () => /includes\('vida'\) \? 80 : 400/.test(main) && /cb\('busy'\)/.test(main) && /r === 'busy'/.test(main) && /clearTimeout\(timer\)/.test(main)],
  ['1.42.3 armas nivel maximo real (magias 3, Blades 5) + ganho alto + desbloqueio',
    () => /2076D7F4 00000003/.test(main) && /2076D808 00000005/.test(main) && /2076D7DC 0001869F/.test(main)],
  ['1.42.3 grafico 2x/AF4 so no God of War (gamesettings SCUS-97399), global segue 1.5x',
    () => /SCUS-97399_/.test(main) && /upscale_multiplier', '2'/.test(main) && /upscale_multiplier', '1.5'/.test(main)],
];



let falhas = 0;
for (const [nome, ok] of regras) {
  let r = false; try { r = !!ok(); } catch (e) { r = false; }
  console.log((r ? 'ok    ' : 'FALHOU') + '  ' + nome);
  if (!r) falhas++;
}
if (falhas) { console.log('\n' + falhas + ' regra(s) quebrada(s): um erro antigo voltou. Atualização NÃO publicada.'); process.exit(1); }
console.log('\nTodas as ' + regras.length + ' regras ok');
