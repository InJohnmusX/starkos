# Erros que já aconteceram e não podem voltar

Conferir esta lista antes de publicar qualquer versão que mexa no controle, no Cursor, nas janelas ou no menu do botão do meio.

## Cursor
- O Cursor tem que aparecer (a setinha visível) em QUALQUER app ou jogo quando estiver ligado — inclusive depois de voltar do menu do meio.
- O Cursor NÃO pode desligar sozinho quando o app troca de janela (tela de carregamento, launcher → jogo, splash). Só desliga sozinho se o jogador voltou pra tela inicial sem nada aberto.
- O Cursor NÃO pode ficar ligado "escondido": o que o menu mostra (Ligado/Desligado) tem que ser o que o ajudante está fazendo.
- O Cursor SÓ liga quando o jogador liga no menu do botão do meio. Entrar num app de stream (Twitch, Kick...), navegador, Steam ou app nativo NÃO liga o cursor sozinho: o menu mostrava Desligado e a setinha aparecia mesmo assim (1.35.3). Desligado no menu = sem setinha e o controle não vira mouse em lugar nenhum; ligado = setinha visível e clicando.
- O Cursor funciona mesmo com o mouse físico desconectado do PC, em qualquer app ou jogo (inclusive apps web como a Twitch): quem desenha a setinha é o próprio StarkOS (janelinha transparente que segue o cursor, clique atravessa, nunca rouba o foco), porque a setinha do Windows some sem mouse e o receptor sem fio continua "presente" mesmo com o mouse desligado. Ela some com o menu do meio ou o teclado abertos e volta ao fechar.
- Analógico esquerdo move a setinha, analógico direito rola pra cima, pra baixo e pros lados (Xbox e PlayStation), A clica e B volta. Y abre o teclado do StarkOS e LB/RB trocam de aba — tudo só com o Cursor ligado.
- Tela de permissão do Windows (UAC, Sim/Não ao instalar programa/jogo): tem que dar pra clicar com o Cursor ligado. Na área de trabalho segura nenhuma janela do StarkOS aparece e o clique do controle não chega, então o prompt aparece na área normal, sem escurecer a tela (`PromptOnSecureDesktop=0`, escrito pelo ajudante administrador; só esse valor — o UAC continua ligado e perguntando, `EnableLUA` não é tocado). A janela de permissão (consent) nunca vira "jogo", nunca vai pra tela cheia e o menu do meio não é puxado por cima dela. Direcional + Menu (Enter) também funcionam nela. Se não der pra escrever o valor (ajudante sem administrador e sem tarefa admin), o StarkOS registra só no log e avisa uma única vez — NUNCA relatório de problema a cada abertura (era a mensagem + relatório no GitHub toda vez que o StarkOS reiniciava). Antes de escrever, lê o valor (ler HKLM é permitido): se já for 0, não tenta de novo; a escrita via tarefa de administrador é tentada uma única vez.
- Jogos com anti-cheat: o StarkOS não lê a memória do jogo, não tira foto da janela, não muda prioridade; o Cursor só funciona se o jogador ligar de propósito. Em tela cheia exclusiva a setinha própria pode não aparecer por cima do jogo — nada de tentar contornar o anti-cheat: o aviso (uma vez, deixando claro que é do StarkOS e não punição do jogo) orienta colocar o jogo em "janela sem bordas" nas configurações de vídeo do jogo.

## Menu do botão do meio / tela inicial
- Com o menu aberto por cima de um jogo, o controle NUNCA pode mexer no jogo por trás (Minecraft, Roblox). O menu tem que ficar na frente de verdade.
- Abrir o menu do meio OU o teclado sobre um jogo nativo MINIMIZA o jogo NA HORA, sempre (modelo console, 1.35.9) — botão do meio, Y, clique no chat e comando `gamemin` minimizam antes de o menu/teclado aparecer, sem brigar pelo primeiro plano. Antes o menu ficava por cima do jogo "normal" (e brigava ~1,5 s com o de tela cheia) e o jogo lia o controle direto (XInput): navegar no menu/teclado mexia no personagem atrás (Roblox/Minecraft na 1.35.8). Minimizado, o jogo não recebe nada; menu/teclado aparecem sobre a tela do StarkOS e a MESMA janela é restaurada uma única vez ao voltar (resume/gamerestore, estado limpo antes de restaurar). Menu → teclado → menu não restaura no meio; ir pra tela inicial deixa minimizado atrás e voltar pelo tile restaura; jogo que fecha minimizado não trava. O estado fica em `minimizado.txt` para o jogo não ficar minimizado se o ajudante reiniciar. Apps/navegador NÃO minimizam. Minimizar não gera aviso nenhum; FGFAIL (só se nem minimizando resolveu) vai só pro log — nenhuma mensagem de problema/relatório em abertura normal.
- O menu tem que abrir na hora (nada de esperar Wi-Fi ou outra coisa lenta antes de aparecer).
- O MENU nunca pausa (suspende) o processo do jogo: travou o PC inteiro — ele minimiza. O TECLADO em jogo também minimiza na abertura; pausar (suspender) ficou só como reserva em jogo sem anti-cheat se a minimização não acontecer — e despausa em todo fechamento (B, enviar, botão do meio, jogo fechou, ajudante reiniciou via `pausado.txt`, no máximo 5 min). Jogo com anti-cheat (Roblox, Marvel Rivals...) nunca é suspenso.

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
- Digitação AO VIVO em app/navegador, igual ao Xbox: o teclado abre por cima, mas o foco fica no app/campo e cada letra aparece na hora; enviar/Start é Enter na hora e B fecha sem apagar nem enviar. Nesse modo a janela do teclado nunca rouba o foco (focusable: false + showInactive) e o ajudante não puxa ela pra frente (kbdMode). EM JOGO não é ao vivo (ver abaixo).
- Clicar num campo de texto com o A (Cursor ligado) abre o teclado na hora pelo CLIQUE (o ajudante de texto olha o que está embaixo da setinha), não só pela mudança de foco: campo já selecionado (clicar de novo na barra de pesquisa do Google) também abre. A mudança de foco continua como reserva, sem travar 5 s e sem reabrir sozinho quando o foco volta depois de enviar.
- No chat do Roblox o clique vale em DUAS zonas: o botão do chat no topo-esquerdo (x<25%, y<18%) e a barra larga do chat (x de 15% a 75%, y de 30% a 45%, pelo vídeo do João: barra em x 20-65%, y 35-40%). Acertar uma zona minimiza o jogo na hora e abre o teclado coletando. Todo clique com A (Cursor ligado) dentro de jogo gera diagnóstico no registro (`clique no jogo: processo em x=% y=% zona=...`) pra próxima rodada ser conclusiva se não abrir. Com o Cursor DESLIGADO o A é botão do jogo e não abre teclado — o aviso de Cursor ligado deixa isso claro.
- O aviso de "controle em uso" se repete enquanto o jogador mexe no controle (se avisar só na primeira mexida, o teclado para de abrir sozinho).
- Abrindo o teclado pelo menu do meio ou pelo Y num APP, o foco volta pro app com o teclado aberto por cima (quem estava na frente era o StarkOS: sem isso a letra ia pro nada). Veio do clique no campo: o campo já está focado, não mexe no foco. Em jogo é o contrário: o teclado rouba o foco e o jogo fica parado.
- Texto que já estava no campo (ex.: pesquisou "gamer" e quer escrever "Julieta") abre no teclado SELECIONADO, azul, igual ao Edge do Xbox — o ajudante de texto lê o valor do campo (senha nunca é lida). X/Quadrado apaga tudo, a primeira letra escreve por cima, apagar limpa a seleção e B fecha sem apagar nada. Sem texto legível (jogo), abre vazio e digita ao vivo.
- Em jogo o teclado COLETA o texto com o jogo MINIMIZADO desde a abertura (sempre, modelo console): o jogo lê o controle direto (XInput), então digitação ao vivo fazia navegar no teclado mexer no personagem e clicar nas coisas do chat atrás do teclado (Roblox e Minecraft). Ao enviar: restaura, espera o jogo voltar de verdade (~1,4 s + foco), foca o chat de forma determinística ANTES de digitar (Roblox: clica no CENTRO da barra de chat, x=42% y=37% da janela, e garante com a barra + apagar; Minecraft: T; outro jogo: clica onde a setinha estava antes de minimizar, se o Cursor estiver ligado), digita o texto coletado DEVAGAR (pausa entre letras) e aperta Enter, com trava pra nenhuma letra sair antes do chat pronto. Texto vazio ao enviar: só restaura, sem Enter no nada.
- Abrir o chat do Roblox pela tecla digita a barra pelo layout do teclado (no ABNT2 a tecla física antiga não é a barra).
- Jogo minimizado pro menu aparecer (ex.: Marvel Rivals pedindo nome de usuário) usa o mesmo modo coletar: ao enviar, o StarkOS restaura o jogo, foca de volta (clica onde a setinha estava, se o Cursor estiver ligado), digita o texto e aperta Enter. B vindo do jogo volta despausando/restaurando sem enviar; B vindo da tela inicial deixa o jogo minimizado atrás, mas despausa sempre.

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
