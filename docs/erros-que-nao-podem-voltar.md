# Erros que já aconteceram e não podem voltar

Conferir esta lista antes de publicar qualquer versão que mexa no controle, no Cursor, nas janelas ou no menu do botão do meio.

## Cursor
- O Cursor tem que aparecer (a setinha visível) em QUALQUER app ou jogo quando estiver ligado — inclusive depois de voltar do menu do meio.
- O Cursor NÃO pode desligar sozinho quando o app troca de janela (tela de carregamento, launcher → jogo, splash). Só desliga sozinho se o jogador voltou pra tela inicial sem nada aberto.
- O Cursor NÃO pode ficar ligado "escondido": o que o menu mostra (Ligado/Desligado) tem que ser o que o ajudante está fazendo.
- Com o Cursor desligado e o controle sem virar mouse, a setinha não aparece sozinha (ex.: dentro do jogo). Nos apps em que o controle vira mouse (ex.: Twitch), a setinha aparece sempre.
- O Cursor funciona mesmo com o mouse físico desconectado do PC, em qualquer app ou jogo (inclusive apps web como a Twitch): quem desenha a setinha é o próprio StarkOS (janelinha transparente que segue o cursor, clique atravessa, nunca rouba o foco), porque a setinha do Windows some sem mouse e o receptor sem fio continua "presente" mesmo com o mouse desligado. Ela some com o menu do meio ou o teclado abertos e volta ao fechar.
- Analógico esquerdo move a setinha, analógico direito rola pra cima, pra baixo e pros lados (Xbox e PlayStation), A clica e B volta.
- Jogos com anti-cheat: o StarkOS não lê a memória do jogo, não tira foto da janela, não muda prioridade; o Cursor só funciona se o jogador ligar de propósito.

## Menu do botão do meio / tela inicial
- Com o menu aberto por cima de um jogo, o controle NUNCA pode mexer no jogo por trás (Minecraft, Roblox). O menu tem que ficar na frente de verdade.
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
- O texto tem que chegar no jogo (nos jogos vai colado de uma vez) e no chat do Roblox.
- Clicar num campo de texto abre o teclado na hora: nos apps pelo campo do Windows e no chat do Roblox pelo clique com o A no canto do chat (o jogo desenha o próprio chat).
- O aviso de "controle em uso" se repete enquanto o jogador mexe no controle (se avisar só na primeira mexida, o teclado para de abrir sozinho).
- Abrindo o teclado pelo menu do meio, ao enviar o foco volta pro jogo/app antes de colar o texto e apertar Enter (quem estava na frente era o StarkOS: sem isso o texto ia pro nada).
- Veio do clique no campo: ao enviar, clica de novo no campo antes de colar e não aperta a tecla de abrir o chat de novo.
- Abrir o chat do Roblox pela tecla digita a barra pelo layout do teclado (no ABNT2 a tecla física antiga não é a barra).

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
