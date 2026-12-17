# Erros que já aconteceram e não podem voltar

Conferir esta lista antes de publicar qualquer versão que mexa no controle, no Cursor, nas janelas ou no menu do botão do meio.

## Cursor
- O Cursor tem que aparecer (a setinha visível) em QUALQUER app ou jogo quando estiver ligado — inclusive depois de voltar do menu do meio.
- O Cursor NÃO pode desligar sozinho quando o app troca de janela (tela de carregamento, launcher → jogo, splash). Só desliga sozinho se o jogador voltou pra tela inicial sem nada aberto.
- O Cursor NÃO pode ficar ligado "escondido": o que o menu mostra (Ligado/Desligado) tem que ser o que o ajudante está fazendo.
- O Cursor SÓ liga quando o jogador liga no menu do botão do meio. Entrar num app de stream (Twitch, Kick...), navegador, Steam ou app nativo NÃO liga o cursor sozinho: o menu mostrava Desligado e a setinha aparecia mesmo assim (1.35.3). Desligado no menu = sem setinha e o controle não vira mouse em lugar nenhum; ligado = setinha visível e clicando.
- O Cursor funciona mesmo com o mouse físico desconectado do PC, em qualquer app ou jogo (inclusive apps web como a Twitch): quem desenha a setinha é o próprio StarkOS (janelinha transparente que segue o cursor, clique atravessa, nunca rouba o foco), porque a setinha do Windows some sem mouse e o receptor sem fio continua "presente" mesmo com o mouse desligado. Ela some com o menu do meio ou o teclado abertos e volta ao fechar.
- Analógico esquerdo move a setinha, analógico direito rola pra cima, pra baixo e pros lados (Xbox e PlayStation), A clica e B volta. Y abre o teclado do StarkOS e LB/RB trocam de aba — tudo só com o Cursor ligado.
- Tela de permissão do Windows (UAC, Sim/Não ao instalar programa/jogo): tem que dar pra clicar com o Cursor ligado. Na área de trabalho segura nenhuma janela do StarkOS aparece e o clique do controle não chega, então o prompt aparece na área normal, sem escurecer a tela (`PromptOnSecureDesktop=0`, escrito pelo ajudante administrador; só esse valor — o UAC continua ligado e perguntando, `EnableLUA` não é tocado). A janela de permissão (consent) nunca vira "jogo", nunca vai pra tela cheia e o menu do meio não é puxado por cima dela. Direcional + Menu (Enter) também funcionam nela. Se não der pra escrever o valor (ajudante sem administrador), o StarkOS registra o problema sem quebrar.
- Jogos com anti-cheat: o StarkOS não lê a memória do jogo, não tira foto da janela, não muda prioridade; o Cursor só funciona se o jogador ligar de propósito. Em tela cheia exclusiva a setinha própria pode não aparecer por cima do jogo — nada de tentar contornar o anti-cheat: o aviso (uma vez, deixando claro que é do StarkOS e não punição do jogo) orienta colocar o jogo em "janela sem bordas" nas configurações de vídeo do jogo.

## Menu do botão do meio / tela inicial
- Com o menu aberto por cima de um jogo, o controle NUNCA pode mexer no jogo por trás (Minecraft, Roblox). O menu tem que ficar na frente de verdade.
- Jogo que não deixa o menu ficar na frente (tela cheia exclusiva/anti-cheat, ex.: Marvel Rivals — FGFAIL repetido e aviso assustando o João): em vez de brigar pelo primeiro plano, depois de algumas tentativas o StarkOS MINIMIZA a janela do jogo, mostra o menu/teclado normalmente e RESTAURA a mesma janela ao voltar (resume/gamerestore). Só minimiza quando necessário e só o jogo conhecido; jogo normal continua com o menu por cima, sem minimizar. O estado fica em `minimizado.txt` para o jogo não ficar minimizado se o ajudante reiniciar, e jogo que fecha minimizado não trava nada. Minimizar resolvendo não gera aviso de problema; o aviso calmo (uma vez por jogo) deixa claro que é do StarkOS, não punição/proibição do jogo. FGFAIL só uma vez e só se nem minimizando resolveu.
- O menu tem que abrir na hora (nada de esperar Wi-Fi ou outra coisa lenta antes de aparecer).
- Nada de pausar (suspender) o processo do jogo: travou o PC inteiro.

## Janelas e tela cheia
- Jogos e apps em tela cheia, sem barra de minimizar/fechar (Roblox: F11 do próprio jogo).
- A barra do Windows nunca aparece por cima dos apps; app nenhum treme ou deixa espaço embaixo.
- Nunca matar o Explorer para esconder a barra: o Windows religa ele na hora (AutoRestartShell), a barra voltava a cada poucos segundos depois de voltar do Windows para o StarkOS e o StarkOS ficava travando/piscando e voltando para a tela inicial ao abrir um app. Só esconder a barra (`hidetaskbar`).
- Sem borda amarela em volta dos apps (gravação da janela só com o StarkOS na frente).

## Downloads e instalação
- Terminou de instalar → aparece na hora na tela inicial e sai da aba Downloads.
- Nada de "erro" falso ao instalar (ler o resultado só quando o Windows terminar de escrever).

## Teclado virtual
- Nunca o teclado gigante do Windows: menu do meio, botão Y, clique em campo de texto e clique no chat do Roblox abrem sempre o teclado do StarkOS. O teclado de toque do Windows não abre sozinho (auto-invoke desligado) e, se abrir, é fechado ao abrir o do StarkOS.
- Digitação AO VIVO, igual ao Xbox: o teclado abre por cima, mas o foco fica no app/jogo/campo e cada letra aparece na hora onde a pessoa está escrevendo; enviar/Start é Enter na hora e B fecha sem apagar nem enviar. Nada de juntar o texto e colar no envio (era assim que ele se perdia no chat do Roblox). A janela do teclado nunca rouba o foco (focusable: false + showInactive) e o ajudante não puxa ela pra frente (kbdMode).
- Clicar num campo de texto com o A (Cursor ligado) abre o teclado na hora pelo CLIQUE (o ajudante de texto olha o que está embaixo da setinha), não só pela mudança de foco: campo já selecionado (clicar de novo na barra de pesquisa do Google) também abre. A mudança de foco continua como reserva, sem travar 5 s e sem reabrir sozinho quando o foco volta depois de enviar.
- No chat do Roblox o clique vale na parte de cima do lado esquerdo, incluindo o botãozinho na barrinha do topo (a região antiga excluía o topo e o teclado não abria).
- O aviso de "controle em uso" se repete enquanto o jogador mexe no controle (se avisar só na primeira mexida, o teclado para de abrir sozinho).
- Abrindo o teclado pelo menu do meio ou pelo Y, o foco volta pro jogo/app com o teclado aberto por cima (quem estava na frente era o StarkOS: sem isso a letra ia pro nada). Veio do clique no campo: o campo já está focado, não mexe no foco.
- Texto que já estava no campo (ex.: pesquisou "gamer" e quer escrever "Julieta") abre no teclado SELECIONADO, azul, igual ao Edge do Xbox — o ajudante de texto lê o valor do campo (senha nunca é lida). X/Quadrado apaga tudo, a primeira letra escreve por cima, apagar limpa a seleção e B fecha sem apagar nada. Sem texto legível (jogo), abre vazio e digita ao vivo.
- Em jogo, o chat abre e foca ANTES da primeira letra (a digitação espera no ajudante): Roblox clicando na caixa se a setinha ficou sobre ela (abaixo da barrinha do topo) ou abrindo com a barra; Minecraft com T (só com detecção do processo/título). Outro jogo: só devolve o foco e digita no que estiver focado, sem inventar tecla.
- Abrir o chat do Roblox pela tecla digita a barra pelo layout do teclado (no ABNT2 a tecla física antiga não é a barra).
- Jogo minimizado pro menu aparecer (ex.: Marvel Rivals pedindo nome de usuário) não recebe digitação ao vivo: nesse caso o teclado COLETA o texto na própria tela (dica na tela avisa) e, ao enviar, o StarkOS restaura o jogo, foca de volta (clica onde a setinha estava, se o Cursor estiver ligado), digita o texto e aperta Enter. B vindo do jogo volta restaurando sem enviar; B vindo da tela inicial deixa o jogo minimizado atrás. Jogo que não precisou minimizar mantém a digitação ao vivo.

## Testes automáticos
Antes de cada atualização ser publicada, o GitHub roda sozinho:
- `tests/regras.js` — confere que nenhum dos erros acima voltou;
- `tests/windows.ps1` — num Windows de verdade, confere que todos os scripts do StarkOS estão sem erro e que o ajudante compila;
- `tests/telas.js` — abre a tela inicial, os Ajustes e o menu do botão do meio e usa como se fosse o controle.
Se qualquer um falhar, a atualização não sai. Todo erro novo corrigido ganha uma regra nova aqui.

## StarkOS do celular
Tudo que for feito ou corrigido no celular também ganha uma regra em `tests/regras-celular.js`, e a tela é testada em `tests/celular.js` (celular de teste). Se falhar, a versão do celular não sai.
- Abrir: um erro numa parte nunca deixa a tela presa no logo; o motivo aparece na tela.
- Tela cheia sem a barra preta; é a tela inicial do celular; o voltar nunca fecha o StarkOS.
- Animações de abrir, instalar e desinstalar; sons; progresso de download da Play Store.
- Papel de parede foto ou vídeo; tela de trocar de app; Controle do PC com código da TV.

## 1.40.2 (cards vivos, tiles, notificações, ajustes enxutos, áudio, controle)
- Cards da home vivos com movimento sutil, pausando fora da home/descanso e respeitando reduzir animações. Capturas recentes alterna fotos (~4 s) e vídeos mudos (~5 s) reais da Galeria, fundo nítido, sem travar a home.
- Bloco da home sem nome dentro (o nome aparece fora, no hero); letra de reserva nunca aparece atrás de ícone/arte (era o "M" do Edge); Edge e YouTube têm arte vetorial própria.
- Notificações próprias do StarkOS: uma por vez + contador, vidro/blur, ícone, barra de tempo, som opcional; respeitam "Avisos do StarkOS" desligado e reduzir animações. Estrela nova e subida de nível usam o mesmo desenho (toast especial).
- Ajustes sem duplicadas: categoria "Novidades 1.40" removida (tudo vive na categoria própria ou em "Mais do StarkOS"); resgate só no Diagnóstico, versão só em Atualizações e sobre, relatório só no Diagnóstico, volume só em Som, backup/visitante só em Sistema, tema/descanso só em Aparência, replay só em Geral. Emuladores continuam só pela Biblioteca.
- Áudio: ir pra tela inicial ou abrir outro jogo silencia só o jogo conhecido que ficou pra trás e restaura ao voltar (opção em Ajustes > Som, ligada por padrão, salva por perfil). YouTube/streaming/música/navegador nunca são silenciados; na dúvida não silencia. Desfocar a home NÃO restaura mais (abrir outro jogo desmutava o anterior).
- Jogo mexendo atrás do menu/teclado: NÃO suspender o processo (travou o PC inteiro), NÃO minimizar sempre, sem backdrop, sem mudar o envio do chat, B não cai na home. Jogo com anti-cheat lê o controle direto (XInput) mesmo sem foco; sem driver (HidHide, só com aprovação do João) não há isolamento seguro — o StarkOS avisa uma vez por jogo, com calma, que é limite do Windows e não punição do jogo.

## 1.40.3 (backup de saves, vigia que se conserta, Bluetooth honesto, perfil por jogo)
- Backup de saves só copia: nunca apaga/move save original, nunca copia ROM/BIOS (extensão e pasta bloqueadas, `system/` do RetroArch fora), snapshot em pasta temporária renomeada no fim, no máximo 7 cópias e 2 GB (poda só snapshot antigo dentro de Backups, nunca o mais novo). Restaurar só com confirmação explícita e backup do estado atual antes; restauração copia por cima, sem apagar arquivo extra.
- Vigia: registro dizia "ligado" com o processo morto (spawn uma vez, sem conferência). Agora o vigia deixa batimento (`vigia.vivo`), o StarkOS confere a cada 30 s e religa no modo StarkOS com limite de 5 religadas/hora, registrando a queda pra tela de saúde. Modo Windows, saída intencional e atualização nunca religam.
- Bluetooth: pareamento é pela tela do Windows (o Windows exige); a tela mostra pareado-conectado x pareado-desconectado sem prometer pareamento interno.
- Perfil por jogo: só preferência segura por jogo (Cursor ao abrir, silenciar em segundo plano) guardada em `cfg.jogoPrefs`; sem remapear botão dentro de jogo, sem driver.

## 1.40.4 (vigia sem loop)
- Vigia novo saía com código 0 em <0,2 s (trava `vigia.lock` ocupada por um instante ou vigia duplicado) sem gravar pid/batimento, e a conferência de 30 s religava num loop de "caiu/religando" até o anti-loop desligar a auto-cura com o vigia morto. Correção: trava com retry de ~10 s e motivo gravado em `vigia.erro.txt`; saída rápida com outro vigia ativo é duplicado, não queda; uma queda por episódio no registro; backoff crescente (30 s → 5 min) entre tentativas; estável por 2 min zera contador/backoff; `starkos.pid` atualizado sempre, mesmo com vigia já ativo (após atualizar, o vigia antigo olhava o pid morto). Saúde mostra `vigiaErro` quando existe.

## 1.40.5 (isolamento do controle com HidHide, aprovado pelo João)
- Quem lê o controle é o ajudante. Ele virou executável próprio (`StarkOSAjudante.exe`, compilado na publicação do mesmo C# do `HELPER_PS`, conferido com `--versao`); a lista de liberados do HidHide recebe SÓ os caminhos exatos do `StarkOS.exe` e do `StarkOSAjudante.exe`. NUNCA liberar `powershell.exe` (qualquer script enxergaria o controle escondido). Sem o executável próprio (reserva via PowerShell), o isolamento NÃO liga — esconder deixaria o jogador sem controle no menu.
- Menu do meio ou teclado sobre jogo/app: cloak ligado (jogo não enxerga o controle por trás; StarkOS e ajudante enxergam). Fechar/voltar/enviar: cloak desligado (respirada de 300 ms só pra troca menu → teclado não mostrar o controle no meio). Cloak NUNCA fica ligado fora de menu/teclado: vigia interno desliga se sobrar, abertura desliga o que sobrou de fechamento brusco, e tela inicial/voltar ao Windows/fechar/atualizar/desligar mostram o controle (fechar espera a resposta).
- Emergência em Ajustes > Sistema: "Mostrar o controle para tudo" mostra na hora e pausa o isolamento; apertar de novo religa.
- O StarkOS só acrescenta nas listas do HidHide (nunca apaga entrada de ninguém), força o modo sem inversão e esconde os controles de jogo presentes pelos caminhos HID + XUSB + pai USB quando é Xbox/XInput (controle virtual tipo ViGEm fica fora). Sem HidHide instalado, comportamento de antes intacto e aviso honesto; instalado mas não pronto, aviso honesto diferente; pronto, sem aviso do limite. Nada de suspender processo nem minimizar sempre por causa disso.
- Teste final é com o João, sem jogo competitivo: primeiro offline, depois Roblox tranquilo (menu/teclado abertos o personagem não mexe; ao voltar, o controle responde no jogo).

- App de trabalho/stream (TikTok LIVE Studio, OBS, Streamlabs) é APP, nunca jogo: botão do meio sobre ele não minimiza a janela nem vai pra tela inicial, e o Cursor manual tem que mexer e clicar de verdade nele. Tratar como jogo minimizava o TikTok, o menu não assumia a frente e o controle ficava navegando num menu invisível com o Cursor congelado (2026-12-16). Se o menu não conseguir ficar na frente de um app, ele se fecha sozinho e devolve o foco/controle pro app (OVERLAYFAIL + vigia de foco do menu) — nunca estado preso. Ajudante que para de responder é religado pelo vigia de sinal de vida.

## 1.40.7 (erro que voltava, isolamento com administrador, descompactar)
- "Algo deu errado" a cada abertura/atualização era o UACFAIL: PromptOnSecureDesktop=1 e escrita em HKLM negada sem administrador, virando problem() + relatório pro GitHub toda vez. Nunca mais: tenta pela permissão do StarkOS (tarefa de administrador), sem ela só log + aviso calmo uma vez (uacWarned). problem() também não repete a mesma assinatura em 24 h (erro novo continua avisando).
- HidHideCLI exige administrador: sem ele TODA chamada volta "acesso negado" e o isolamento nunca ligava (Minecraft/Roblox mexiam atrás mesmo com menu/teclado). As chamadas vão pela tarefa de administrador do StarkOS ("Instalar e desinstalar sem perguntar", o jogador autoriza uma vez); sem a tarefa, aviso calmo uma vez dizendo onde ligar e estado "sem-admin" nos Ajustes. Nunca liberar powershell.exe continua valendo.
- Descompactar na aba Downloads: compactado da pasta Downloads aparece com botão Descompactar (controle navega), progresso na própria linha, destino é pasta ao lado sem sobrescrever, original nunca apagado. Lista o conteúdo antes (7-Zip): senha = aviso honesto, caminho pra fora da pasta (../absoluto) recusado, total absurdo (zip bomb) recusado, parcial removido se falhar. Sem 7-Zip instalado, aviso honesto pra instalar pela Stark Store.
- Menu preso (TikTok 2026-12-16, de novo): a recuperação era uma checagem única aos 3,5 s e o OVERLAYFAIL do ajudante só disparava com app de trabalho na frente — com a home na frente o menu invisível ficava preso e o Cursor congelado para sempre. Agora a recuperação é CONTÍNUA (confere a cada 500 ms; menu visível sem foco por >2 s fecha, manda overlay|off e devolve foco/controle, não importa quem está na frente, inclusive a home). Registro ganha log diagnóstico: GUIDE/COMBO, overlay on/off, gamemouse, EMU, OVERLAYFAIL/FGFAIL com o processo da frente (FGFAIL não vira mais problem()). App de trabalho adotado maximiza como app e a elevação (admin/UIPI) dele vai pro registro. Vigia: saída/erro vão para vigia.saida.txt e trap grava vigia.erro.txt — loop sem motivo nunca mais.

## 1.40.9 (atualização estilo console, sem área de trabalho)
- Atualizar é fluxo do StarkOS em tela cheia: verificando → nova versão com notas/tamanho → baixando com %/tamanho/velocidade (pode ir pra segundo plano) → preparando → instalando → reiniciando → concluído com a versão nova. Erro é calmo, com "Tentar de novo", sem cair no desktop e sem alterar nada.
- A troca de processo é coberta por processo leve separado (`atualizando.ps1` + estado em `atualizando.json`, na pasta de dados, fora do que o instalador troca): ele fica por cima de tudo, reafirma o topo, mostra etapas/progresso e só sai depois que a tela inicial nova já pintou ("concluído" por ~2,4 s). O app só fecha depois do handshake de que a cobertura já está na tela (`atualizando.json.pronta`). Instalador silencioso (`quitAndInstall(true, true)`, sem UAC no caminho normal por ser por usuário) e o `customInit` NÃO mostra mais barra de tarefas em atualização (`isUpdated`) — só em instalação comum/desinstalação. Atalho na área de trabalho não é recriado (`createDesktopShortcut: false`); arquivo do João na área de trabalho nunca é apagado, só nunca é mostrado.
- Durante atualizar/reiniciar, fechar o app NÃO grava modo Windows (`coverActive`): o modo continua StarkOS e o vigia espera a versão nova como antes. Reinício simples (Energia > Reiniciar o StarkOS e botão de emergência) usa a mesma cobertura. Voltar ao Windows 10 normal continua existindo e é a única exceção honesta, junto do resgate do vigia se a atualização falhar de verdade. Login/UAC do Windows (tela segura) continuam fora do controle do StarkOS.

## Descompactar com senha (Downloads)
- Arquivo compactado com senha NÃO é recusado nem manda pro 7-Zip: o StarkOS pede a senha na própria tela, no teclado do controle (mascarado, Ver/Esconder, B cancela, OK confirma). Senha errada avisa e pede de novo sem travar; certa descompacta com o progresso de sempre. Cancelar deixa o botão "Digitar senha" na linha.
- A senha vive só na memória da tentativa: nunca em config, registro/log, downloads.json ou fora do PC; limpa da tela e da variável depois do uso. O 7-Zip sempre recebe `-p` (vazia quando não tem senha) e stdin fechado, pra nunca ficar pendurado esperando digitação num terminal escondido.

## 1.40.10 (fila de administrador e vigia)
- A tarefa StarkOS-Admin processava pedidos um por um esperando terminar: o ajudante de longa duração ocupava a fila e pedidos do HidHide nunca executavam. O despachante lança cada pedido em processo próprio sem esperar; o admin.ps1 é atualizado automaticamente em instalações existentes.
- Comentário `//` dentro do PowerShell do vigia era executado como comando e matava o vigia segundos depois. Em script PowerShell, comentário é `#` (o `//` só vale no C# embutido).

## 1.40.11 (HidHide tenta admin e vigia lançado direito)
- O HidHideCLI sem administrador falha com stderr vazio; o StarkOS só tentava a tarefa se o erro dissesse "acesso negado", então nunca tentava. Qualquer falha direta agora tenta a tarefa de administrador.
- O vigia lançado com spawn detached + fd compartilhado morria na hora sem saída; lançamento via Start-Process oculto, conferido pelo batimento.

## Versionamento (regra do João, 2026-12-16)
- O último número da versão NUNCA passa de 9: depois de x.y.9 vem x.(y+1).0 (ex.: 1.40.9 → 1.41.0, nunca 1.40.10/1.40.11 de novo). Regra de teste confere patch <= 9 no package.json.

## 1.41.0 (notícias com imagem, clima do bairro, downloads em seções, Abrir jogo)
- Notícias: "Ver notícias" abre tela cheia com imagem grande (RSS media/enclosure ou og:image com timeout/cache; sem imagem capa desenhada), fonte/data/resumo/link; rolagem SÓ vertical (analógico direito/dpad), overflow-x hidden, nada cortado; B volta.
- Clima: automático por IP com bairro via geocodificação reversa gratuita quando der (honesto: aproximado, só cidade se não der), cidade manual mantida, sem log de coordenada. Cards extras reservam espaço no fluxo e nunca sobrepõem as estatísticas.
- Downloads em seções (Baixando agora / Prontos pra descompactar / Concluídos), notificação com capa/nome/tamanho/destino. "Abrir jogo" detecta a plataforma pelo conteúdo e abre no emulador certo em tela cheia; pacote inteiro (mod/capas/saves/cue+bin) fica junto na mesma pasta; sem BIOS de PS2, mensagem clara onde colocar a BIOS dele, sem abrir o PCSX2 confuso. Patch .xdelta NÃO é jogo: mensagem "falta a ISO original", nunca executar exe do pacote nem baixar ISO/BIOS.
- Janela azul tela cheia (2026-12-16): era o PowerShell da tarefa StarkOS-Admin — ação powershell.exe com -WindowStyle Hidden sem CREATE_NO_WINDOW pisca o console azul, e o ajudante adotava o PS como "jogo" e maximizava; jobs a cada ~68s pelo ensure do HidHide sem guarda. Correção: tarefa via wscript.exe oculto (migração automática sem religar a opção), ensure com guarda in-flight/cache 5min/um job, ajudante nunca adota console (powershell/cmd/conhost/ConsoleWindowClass) nem overlay AMD como jogo. Todo spawn de PowerShell com -WindowStyle Hidden + windowsHide (regra de teste varre).
- Toast "RADEON SOFTWARE" atrás dos tiles: overlay AMD (amdow, Alt+R) detectando a home fullscreen; CatchPopups agora esconde conhecido AMD sem gate de foreground/topmost/largura e o aviso do StarkOS aparece inteiro por cima. Reversível no AMD Software: desligar In-Game Overlay/hotkey Alt+R. Home nunca vira topmost permanente.

## 1.41.1 (jogo transferido não era achado)
- João descompactou o God of War (ISO SCUS_973.99 de 4,0 GB + capa), transferiu a ISO pra Documentos\Jogos StarkOS\PS2 e o "Abrir jogo" dizia "Não achei um jogo conhecido dentro desta pasta. Ela continua em Downloads\..." — caminho gravado em downloads.json velho, só a capa tinha ficado em Downloads, e a mensagem mentia sobre onde o jogo estava. Correção: antes de desistir, o StarkOS procura a ROM nos lugares conhecidos (pastas do sistema em Documentos\Jogos StarkOS e Downloads) casando tamanho exato gravado e/ou nome, atualiza o caminho gravado (dlRestore também re-localiza) e toda mensagem mostra o caminho real (caminhoBonito). Destino válido agora é Downloads OU Documentos\Jogos StarkOS.
- Pasta com arquivos soltos do disco (SYSTEM.CNF + executável com serial tipo SCUS_973.99) NÃO é imagem e o PCSX2 não abre: tipo 'pasta-disco' com mensagem clara pedindo o .iso/.chd na pasta PS2. Formatos PS2 reconhecidos: .iso/.img (fareja conteúdo), .chd, .cue/.bin (serial/dica PS2) e .bin solto grande com serial. Sem BIOS de PS2 continua a mensagem clara onde colocar a BIOS dele, sem baixar BIOS/ISO nem executar exe do pacote.

## 1.41.2 (fluxo automático: descompactou, já vai pra pasta certa)
- Pedido do João: descompactou um jogo nos Downloads, o StarkOS já coloca automaticamente na pasta correta (Documentos\Jogos StarkOS\PS2/PSP/GameCube-Wii/GBA/Retro conforme a plataforma detectada) e ele só aperta "Abrir jogo" — sem transferir pasta na mão.
- Move o pacote INTEIRO junto (ROM + capa + cue/bin + mod/saves relacionados), sem sobrescrever existente (nome único se colidir), rename no mesmo disco e, se não der, cópia com conferência de arquivos/tamanho antes de apagar a origem. downloads.json/notificação/modal mostram o caminho real ("Jogo pronto em Documentos\Jogos StarkOS\PS2").
- Arquivo compactado original fica em Downloads (nunca apagado sem ele pedir). Já estando na pasta certa, não move. Se mover falhar, o jogo fica em Downloads, o aviso é honesto e o Abrir jogo continua funcionando de lá.
- Patch .xdelta, pasta do disco, executável suspeito e desconhecido NUNCA são movidos como jogo (mensagens claras mantidas; exe sem assinatura nunca vira jogo nem roda).
- Biblioteca > Emuladores e ROMs enxerga Documentos\Jogos StarkOS automaticamente, sem passo manual e sem duplicar pasta/ROM se o jogador já tiver adicionado; Backups/Saves/BIOS não entram como jogos.

## 1.41.3 (pedindo pra descompactar de novo + cancelar descompactação)
- God of War já descompactado e ISO já em Documentos\Jogos StarkOS\PS2, mas o StarkOS pedia "Descompactar" de novo: downloads.json estava vazio (item limpo/perdido) e a varredura de Downloads via o .7z como novo, sem conferir que o jogo já existia; "Limpar concluídos" também não marcava o compactado como oculto, então ele renascia como "pronto pra descompactar". Correção: ao varrer, arquivo cujo jogo já está descompactado (pasta ao lado em Downloads ou ROM já na pasta do sistema, casando nome longo mesmo com serial na frente) nasce concluído com "Abrir jogo" e mensagem "já estava descompactado, não precisa descompactar de novo"; re-descompactar só pelo botão secundário explícito "Descompactar de novo". Limpar concluídos marca o compactado como oculto.
- Descompactação ganha botão Cancelar: mata o 7z, apaga a pasta parcial, volta pra "compactado" sem erro/senha e sem duplicata; ISO/capa já organizadas e o compactado original ficam intactos.

## 1.41.4 (Abrir jogo abria a capa no Fotos)
- João clicou duas vezes em "Abrir jogo" (God of War, sem BIOS) e abriu a CAPA num visualizador estranho. Causa provada pelo código + registro (frente=explorer -> frente=photos): sem BIOS, o modal focava o botão "Abrir a pasta da BIOS"; o segundo clique caía nele, abria o Explorer na pasta, e lá o duplo clique abria o primeiro arquivo (capa.jpg, alfabeticamente antes da ISO) no Fotos. O botão "Abrir pasta" ao lado levava ao mesmo beco.
- Correção: sem BIOS/patch, mensagem clara DENTRO do StarkOS com só "Entendi" — nenhum programa abre; item com jogo não mostra "Abrir pasta"; duplo clique tem guarda (Downloads e Biblioteca); capa/imagem/txt nunca é romFile nem abre como jogo (launchRom valida extensão); Biblioteca aponta ISO da pasta PS2 pro PCSX2 (antes "Disco (ISO)" sem emulador) e PCSX2 sem BIOS pela Biblioteca também só avisa, sem abrir nada. Pacote organizado em subpasta própria PS2\God of War 1 DUB IA RIPADO (ISO + capa juntos).

## 1.41.5 (jogo de emulador na tela inicial)
- João perguntou se joga entrando no app do emulador PS2 ou se o jogo aparece na tela inicial. Experiência certa: jogo organizado em Documentos\Jogos StarkOS (pastas PS2/PSP/GameCube-Wii/GBA/Retro, pacote com ROM + capa ou ROM solta na pasta do sistema) vira jogo normal da biblioteca — tile na tela inicial com a capa do pacote, nome limpo (sem serial na frente) e sistema no hero; apertar o tile abre direto no emulador certo em tela cheia (PCSX2/PPSSPP/Dolphin/mGBA/RetroArch, mesmos argumentos do "Abrir jogo" dos Downloads via argsEmulador), sem entrar no app do emulador. Continua também em Biblioteca > Emuladores e ROMs e Downloads > Abrir jogo.
- Sem duplicar: dedupe por ROM e por id (emu:plataforma:nome, mesmo id do Quick Resume do Abrir jogo); jogo novo entra na home pelo mecanismo de "instalado de novo vai pra tela inicial", respeitando escondidos (cfg.hidden sai da home e não entra) e fixados (fixo fica). Pasta Jogos StarkOS é vigiada: jogo organizado aparece sem reiniciar; varredura usa o cache da biblioteca (scanCache), sem custo novo na home.
- Capa/imagem/txt nunca é jogo (validação na varredura e no lançamento); patch/pasta do disco não viram tile; Backups/Saves/BIOS fora. Sem BIOS de PS2 ou sem emulador: só mensagem dentro do StarkOS ('MSG:...' -> modal Entendi), nenhum programa abre. Tile de emulador não tem "Desinstalar" (apagaria emulador/pasta). Quick Resume/fundo vivo: tile é kind game com target = exe do emulador, conta nos 2 abertos como qualquer jogo.
- Capa obrigatória (reforço do João): todo jogo de emulador na tela inicial
  tem capa/foto identificável — capa do pacote ou, sem capa, arte desenhada
  (`capaDesenhada`: nome do jogo + sistema, SVG embutido). Nunca tile sem
  imagem.
- Perfil do PC dele (i5-6500 + RX 580 2048SP + 16 GB, 1080p) aplicado pelo
  StarkOS nas configs dos 5 emuladores antes de abrir qualquer jogo
  (`perfilEmulador`, tile e Downloads): PCSX2 2x/Vulkan/AF4/dithering sem
  escala/MTVU/vsync + 16:9 com widescreen patch; Dolphin 2x/16:9/Widescreen
  Hack; PPSSPP 3x tela cheia (PSP já é 16:9); mGBA tela cheia preenchendo
  (GBA 3:2 estica); RetroArch 16:9/tela cheia/vsync/threaded. Saves e
  controles intactos. God of War lento era upscale 3x + 4:3 automático.

## 1.41.6 (Stark Store PS5 + God of War desempenho/capa/controle + varredura de erros)
- Stark Store completa: abas Descobrir/Categorias/Ofertas/Grátis/Em breve/
  Desejos/Biblioteca/Apps/Buscar (LB/RB troca de aba, X = desejos, Y = buscar),
  fundo reativo ao jogo focado, cards verticais de capa, cache em disco da
  vitrine (abre instantânea; sem internet mostra o cache), categorias com
  filtros reais da Steam (gênero/controle/coop/preço/português), busca com
  filtros/ordenação/recentes, página do jogo completa (trailers de gameplay
  assistíveis com tela cheia, imagens clicáveis em tela cheia com
  anterior/próxima e B fechando, nota dos jogadores, idade, tamanho, idiomas,
  recursos, conquistas, DLC, edições, demo, mais como este), selo honesto
  "roda bem no seu PC" (estimativa dos requisitos × i5/RX 580/16 GB),
  comparar preço em outras lojas (CheapShark, em dólar, compra SEMPRE na loja
  de origem — StarkOS não finge pagamento próprio), Epic grátis da semana com
  contagem, recomendações locais ("porque você joga X"), coleções, desejos
  dentro da loja com preço alvo, biblioteca na loja (jogar/página/desinstalar
  pela Steam), Emuladores e Temas dentro de Apps.
- God of War ainda lento em momentos (causas provadas no PC): CPU é o gargalo
  (i5-6500 4c/4t; GoW pesado em EE/VU + blending/autoflush), não a GPU;
  widescreen patch NÃO casava (ISO dublada/ripada CRC 97464644 × patch do CRC
  original D6385328 — estava só esticando 4:3); TikTok LIVE Studio/Steam/
  overlay AMD/GameDVR roubando núcleo em segundo plano. Correção desempenho
  primeiro: PCSX2 1.5x, blending mínimo, sem dithering, AF2, texture
  preloading parcial, CdvdPrecache (ISO na RAM), thread pinning, sync com o
  monitor 59,94 Hz, Vulkan, 16:9 tela cheia mantida; patch widescreen copiado
  com o nome do CRC da ISO dele (apagar o .pnach volta ao esticado); GameDVR
  desligado. `perfilEmulador` atualizado pros mesmos valores (senão voltava
  pra 2x/AF4/dithering a cada abertura pelo tile). NÃO voltar pra 2x global.
- Controle moderno: botão do meio (Guide) estava mapeado DENTRO de PCSX2
  (Analog), Dolphin Wii (Home) e PPSSPP (Pause) — mexia no emulador junto com
  o menu do StarkOS; removido dos três. mGBA estava sem botões no perfil Xbox
  (keyA/B/L/R/Select/Start = -1); mapeado. Deadzones ~12% nos 5 emuladores,
  LT/RT analógicos como L2/R2, LB/RB = L1/R1, View = Select, Menu = Start,
  vibração ligada. Botão do meio é só do StarkOS, nunca do emulador.
- Capa frente+verso: scan aberto (imagem bem larga, ex. capa.jpg 3019×2165)
  mostrava frente+verso no tile. Tile mostra SÓ a frente: `capaSoFrente`
  recorta a metade frontal (direita) pra capa-frente.jpg ao lado, uma vez,
  original intacto; capa normal (não larga) não é mexida; capa-frente
  existente ganha prioridade.
- Erro real do registro: `fs.watch` de pasta sem permissão disparava erro sem
  tratador e virava "Erro interno do StarkOS" na tela (EPERM watch,
  2026-12-16); watcher agora tem `on('error')` só registrando. Fundo ao vivo:
  corrida `helperGame` nulo durante await gerava TypeError hwnd; hwnd é
  capturado antes do await.
- Varredura de relatorios (registro/problemas.json/vigia): cloak nao espera
  o ensure do HidHide ficar pronto e coalesce pedidos repetidos; ensure
  nunca dispara job de admin no meio do jogo (so com menu/teclado aberto);
  confirmacao de atualizacao tem reserva se o registro falhar; backup de
  saves nao dispara procura nem cria snapshot sem mudanca; ajudante sem
  admin retenta apos 5 min em vez de desistir; fonte do fundo ao vivo com
  cache. Ruido ja resolvido: UAC repetido, downloads fantasmas da Store,
  tile do HidHide, janela azul do PowerShell, vigia caindo (1.40.7-1.41.0).
  Ajudante reiniciado por programa travado (TikTok elevado, 03:13) e o
  comportamento esperado de recuperacao, nao erro novo.
- Selo de controle na loja/biblioteca: dado real da Steam (controller_support
  + categorias 28=completo/18=parcial); sem categoria de controle com dados
  = so teclado e mouse; sem dados = Sem informacao confirmada, nunca inventar.
  Filtro 'So jogos com controle' usa category2=28. 1.41.7 tambem preserva
  deadzone/Guide no perfil PCSX2 (instalador batendo com o codigo do main).
- Mod Menu God of War (1.41.9): cheats pnach gerados pelo StarkOS (CRC da
  ISO dele 97464644 + original D6385328), ISO intacta, backup do save antes
  de ligar, Desligar tudo volta ao normal. Codigos documentados mas selo
  'a testar' ate o teste real dele na ISO dublada. Skins: trajes oficiais
  do jogo + recolors conceito; personagem de outro jogo nao e prometido.
- Mod Menu DENTRO do jogo (1.42.0): aba no menu do botao do meio so quando
  God of War/PCSX2 esta rodando; toggle nao fecha o menu, B volta pra
  central. Cheat liga/desliga na hora via PINE (IPC do PCSX2, TCP local
  28011) SO depois de confirmar o serial SCUS-97399 carregado; pnach
  continua de reserva pra abertura. Cheat que ja estava ligado desde a
  abertura so desliga de vez ao reiniciar (menu avisa). Backup do save no
  maximo 1x/12h. Skins clicaveis: traje oficial nao troca no meio da fase
  (clique liga desbloqueio de tesouros; escolha na tela de trajes/novo
  jogo), recolor via texture replacement pendente de dump da ISO dele,
  nunca fingir instantaneo nem baixar modelo de outro jogo. Selo 'a
  testar' em tudo ate o teste real dele.
- Teste real 1.42.0 (Joao, 16/12 10:45) -> 1.42.1: (1) PINE MsgGameID:
  resposta tem tamanho do texto uint32 LE antes do serial; ler do byte 5
  pegava 0x0b e o serial nunca confirmava, cheats ligados sem efeito e
  registro repetindo a cada 2 s. Parser le o tamanho, log sem repetir, e
  apos escrever le a memoria de volta uma vez registrando a conferencia.
  (2) Cloak demorava ~2 s (tarefa admin + PowerShell por troca): jogo
  mexia atras no comeco do Mod Menu. Ajudante ja elevado chama SO o
  HidHideCLI --cloak-on/off fixo e confirma (tempo no registro); sem
  confirmacao em 900 ms cai pra tarefa. Whitelist continua so StarkOS +
  ajudante, nunca powershell.exe. (3) Skin oficial: botao diz
  "Desbloquear — usar em jogo novo" e mensagem deixa claro que nao troca
  no meio da fase, com caminho direto. (4) Shaders: cache persistente
  explicito (DisableShaderCache=false), Vulkan (Renderer=14),
  texture_preloading completo, e o perfil tambem alinha
  gamesettings/*.ini que sobrescreve o global. (5) Fechar jogo confere a
  morte do processo e fecha pela arvore se continuar vivo; audio da home
  repete o silencio algumas vezes (sessao do jogo pode nascer depois).
  Musica na home as 10:47 foi teste remoto abrindo o jogo, nao Quick
  Resume esquecido.
- Teste real 1.42.1 (Joao, video 16/12 11:09 + foto Speed 63%) -> 1.42.2:
  (1) Cloak rapido falhava SEMPRE: ajudante procurava HidHideCLI sem a
  pasta x64 (real: ...\HidHide\x64\HidHideCLI.exe) e caia na tarefa admin
  lenta (1,5-2,4 s). (2) Mesmo com cloak ligado, PCSX2 lia o controle:
  SDLControllerEnhancedMode=true le Xbox por RawInput, que o HidHide nao
  bloqueia; perfil forca false (SDL volta pro XInput, cloak esconde).
  (3) Orbes: 0x76D7D8=60000 escrito/lido mas tela mostrava 10/6/18/0;
  orbes gastaveis sao 0x302D28 (lido 55 no PC dele, batendo com a tela).
  Armas nivel sozinho nao mostrava (Exercito nivel 1): escreve tambem o
  investimento 0x76D7DC..F0. (4) OSD Speed/EE/GS/VU/GPU era do PCSX2:
  perfil desliga todos OsdShow*. (5) Speed 63% com EE/GS/VU ~30% =
  espera de apresentacao (Vsync+SyncToHost a 59 Hz, fila 2), nao
  saturacao: vsync/sync off, limitador NominalScalar=1, MTVU on, EE
  normal, preload parcial (completo = PCSX2 com 5,2 GB), sem pinning.
  (6) Setter de ini por secao: chave ausente caia no fim do arquivo em
  secao errada (DisableShaderCache/EnableThreadPinning em [SPU2/Output]
  no gamesettings) e o PCSX2 ignorava.

- Teste real 1.42.2 (Joao, 16/12 11:39) -> 1.42.3: magia/orbes/olhos/
  pulo aprovados por ele; travamento resolvido. Armas nao max: nivel 2
  nas magias e nivel 2 (maximo 3; Blades 5) e ganho 10000 nao cobria
  custo acumulado; agora desbloqueio + nivel 3/5 + ganho 99999. Vida
  infinita nova: HP float 0x302D18 (vizinho magia 1C/furia 20, lido
  100/100/100 na RAM dele), congela 200, selo a testar ate dano real.
  Olhos/penas: barra cresce ao salvar/reabrir (rotulado). Grafico:
  margem medida (PCSX2 ~0,5 nucleo, GPU ~30% em 1.5x) -> 2x + AF4 so
  no gamesettings SCUS-97399; global PS2 segue 1.5x.

- Teste real 1.42.3 (Joao, 16/12 11:58) -> 1.42.4: Vida infinita ligada
  mas barra verde desgastava ao apanhar. Causa: 0x302D18 e copia
  save/display (vizinho da magia), nao o HP real. Codigo documentado
  CheatDevicePS2: E001453B 1079597E + 20795978 43480000 (HP do objeto,
  guarda condicional) e maximo 2079597C. PINE confere a guarda (le
  16bit) antes de escrever, freeze de vida a 80 ms, e pedido PINE com
  socket ocupado retorna 'busy' sem fechar a conexao (antes cb(null)
  era tratado como erro e derrubava o socket). Selo a testar ate dano
  real com a barra parada.

- Teste real 1.42.4 (Joao, 16/12 13:14) -> 1.42.5: (1) Toy Story 3
  aberto com musica e SEM janela (MainWindowHandle 0): frontpid so
  olhava janela visivel, nunca trazia; e Fechar recusava ("ainda esta
  abrindo") porque o pid nunca foi registrado. Resgate: processo
  fechado na mao. Correcao: frontpid inclui invisivel/minimizada,
  restaura/mostra e adota (GAME|); qrDiscoverPid descobre o processo
  pelo nome do .exe + identidade pra Continuar/Fechar/mudo valerem.
  (2) Vida infinita nao funcionou: guarda 453B nunca bateu (lido
  0x3f80). (3) Todos os mods = PCSX2 crash c0000005 13:12: causa a 2a
  escrita da vida no pnach SEM guarda corrompendo o objeto. Correcao:
  cada guarda protege UMA escrita, nunca escreve em 0x79597C; guarda
  453B -> HP 200.0, guarda 3F80 (ISO dele) -> HP 1.0; freeze 80ms so
  vida, resto 400ms. Save backup antes-1425. Selo a testar.

## 1.42.6 (central do botao do meio deslocada/cortada)
- Video do Joao (2026-12-17): na tela inicial, apertar o botao do meio abria a
  fileira de ajustes rapidos deslocada pra esquerda e cortada ("Roblox Player"
  virava "blox Player", primeiro icone cortado na borda). Causa: a fileira tinha
  tamanho fixo em px (13 icones de 74px + espacos = 1106px) centrada com
  justify-content:center; em viewport mais estreita que o desenho (escala da
  TV/DPI), o excesso transborda IGUAL pros dois lados e o primeiro icone some
  pra fora da tela. Titulo/botoes fixos agravavam.
- Correcao: icones/espacos/botoes/titulo em vw (min(74px,6.1vw) etc.), fileira
  com max-width:100% e .cc com overflow:hidden — a central cabe inteira em
  qualquer largura/escala, sem deslocar a tela inicial.
- Dois passos a frente: janela de menu/painel criada uma vez (central, teclado,
  aviso, HUD) e REANCORADA na tela principal a cada abertura (reancora/setBounds),
  pra mudanca de tela/escala nunca deixar painel fora do lugar ou cortado.

- Mod Menu estilo jogo (pedido do Joao 2026-12-17): LB+RB juntos ou RB+X abre
  painel compacto SOBRE a tela do God of War (janela transparente sempre no
  topo, reancorada), navegavel por controle com isolamento (cloak) pra o jogo
  nao mexer atras; A liga/desliga na hora via PINE, Desligar tudo, selo
  "a testar". O caminho antigo (botao do meio > Mod Menu) fica de reserva.
  Limite honesto: PCSX2 em tela cheia exclusiva pode ficar por cima de janela
  comum; o StarkOS usa always-on-top nivel screen-saver (mesmo da central,
  que ja aparece sobre o jogo) — provar no PC dele.
- Hydra (softlock na boca, repetiu 2026-12-17): causa NAO provada sem o PC/ISO.
  O que era nosso e foi corrigido: o freeze reescrevia TODOS os cheats a cada
  80/400 ms, inclusive flags de save (poderes FFFF, olhos, tesouros) durante
  cena/carregamento — agora flags de save sao escritas so no comeco e param
  (continuos: vida/magia/orbes), e o mod menu tem "Pausar cheats (cena/Hydra)"
  que para toda escrita na memoria. Perfil PCSX2 conferido: EE cycle 0/skip 0
  (sem overclock de EE), CdvdPrecache ligado. Teste guiado no PC dele:
  1) Desligar tudo + reiniciar o jogo + entrar na boca: travou = ISO ripada
  sem dado da cena (provavel) ou perfil; 2) passou = era cheat/escrita;
  3) se travar so com cheats, ligar um por vez (poderes primeiro suspeito).
  Nao baixar ISO/BIOS.
