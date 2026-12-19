# Varredura geral do Claude na base 1.5.0 (ramo base-1.5.0, a569671)

Pedido do João: "tudo mesmo": cada tela, aba, app, teclado e controle. Sem o PC dele, então tudo em simulação: o backend 1.5.0 rodando de verdade (main completo, com as threads de boot) numa pasta de usuário de mentira **no formato real** (Steam Flatpak com `appmanifest` do Stumble Guys e do God of War, `loginusers.vdf`, ROMs em `~/Jogos/PS2|SNES|PSP`, foto em Imagens) e 56 programas de sistema trocados por registradores (flatpak, systemctl, sudo, grim, nmcli, bluetoothctl, tailscale...). A shell aberta num Chromium 1920x1080 sendo usada pelo teclado e por um controle Xbox de mentira (Gamepad API). Ações perigosas (energia, desinstalar, atualizar, ligar acesso remoto, instalar) foram seguradas no meio do caminho.

## Corrigido (patch em texto: `1.5.0-avisos-por-cima.patch`, só `imagem/shell/index.html`)
**Avisos (toasts) por cima do teclado e da Guide.** Os avisos ficam embaixo no meio da tela; o teclado também. Com 2-3 avisos (ex.: "Voltar · Já está no Início", "Hub do jogo", download), eles tampavam a tecla selecionada: o João não vê onde está. Na janela da Guide, o aviso cobria o menu aberto em cima da dock.
```
1.5.0:  teclado: 14 de 47 teclas cobertas (avisos a 728 px do topo)   Guide: item selecionado coberto
patch:  teclado: 0 de 47 teclas cobertas (avisos no topo)             Guide: nada coberto
```
Patch: com o teclado aberto (`#teclado.aberto`) ou na janela da Guide (`body.janelaMenu`), os avisos descem do topo (`top:3vh`). Uma linha de CSS; `:has` existe no Firefox ESR 128.

## Melhoria proposta (não mexi: é a trava de input da Muse; decidir junto)
**A shell pergunta ao backend 30 vezes por segundo, sempre, inclusive com o jogo aberto na frente.** `pollEvdev` a cada 33 ms em `/api/isolamento/eventos`, e cada resposta calcula `_frente_externa()`. Medido aqui com a home parada (sem fazer nada):
```
pedidos ao backend: 1.818 por minuto, 99,7% são /api/isolamento/eventos
backend: 36,7 ms de CPU por segundo (sem a shell aberta: 1,3)
shell (Firefox): ~53 ms de tarefas por segundo
```
Dá ~9% de um núcleo do i5-6500 o tempo todo, inclusive atrás do jogo (a shell continua viva). Não trava nada, mas é processamento que o jogo podia usar. Duas saídas, da mais segura para a maior:
1. `/api/isolamento/eventos` guardar `_frente_externa()` por ~100 ms (a frente muda raramente; hoje a granularidade já é de 33 ms, então o atraso máximo da trava vira ~130 ms).
2. Espera longa (long-poll): o pedido fica parado até chegar evento (o `_evento` avisa um `threading.Condition`) ou até ~0,5 s, e a trava também avisa quando a frente troca. Com a home parada cai de 30 para ~2 pedidos por segundo, sem perder o 1º aperto.

## Verificado e sem problema
- **Backend, todas as rotas**: 57 GET e 53 POST chamados com pedido vazio/estranho: nenhum erro 500, nenhuma exceção no log, todas as recusas com mensagem pt-BR. Só a vitrine da loja demora (2,4 s, rede).
- **30 telas/janelas** abertas e percorridas pela cruzinha (direita, baixo, esquerda, cima), A em 3 lugares de cada uma, B para voltar, X e Y: Início, Fixados, Biblioteca, Loja (Descobrir, Todos, Meus jogos, Apps, Epic/GOG), Jogos e apps, Ajustes, Perfil, Amigos, Mensagens, Contas, Compras, Downloads, Galeria, Arquivos, Notificações, Busca (vazia e "stumble"), Internet, Bluetooth, Volume, Acesso remoto, Atualização, Clima, Nick, Teclado, Snap, Guide. **Zero erro de script, zero texto quebrado** ("undefined", "NaN", "[object Object]", "null" na tela), nenhuma tela rolando para o lado, seleção sempre visível, **B sempre volta** até a home.
- **Guide**: os 16 ícones da dock abrem o menu certo (Início, Alternador, Notificações, Amigos, Downloads, Música, Som, Microfone, Acessórios, Cursor, Perfil, Rede, Captura, Acessibilidade, Energia, Personalizar), sem erro.
- **Controle Xbox (Gamepad API)**: cruzinha 4 direções, analógico, A/B/X/Y, LB/RB (aba), View/Menu, L3, R3 (busca) chamam a ação certa; LT/RT na home não fazem nada (ok).
- **Teclado**: digitação com acento e cedilha ("João çé") certa, Enter/Esc/Backspace.
- **Scripts embutidos**: extensão do Navegador (fundo e conteúdo), script do YouTube e `inicio-navegador.html` passam no `node --check`.

## O que nada daqui prova (só o PC do João)
Jogo/emulador abrindo de verdade, Steam/Proton, Roblox/Sober, som/microfone reais, Wi-Fi/Bluetooth reais, grim/cage/Firefox ESR reais, controle físico pelo evdev, desempenho com o RX 580.
