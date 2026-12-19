# Relatório — integração da Fase 4 do StarkOS Launcher Novo

Data: 2026-12-19 (noite). Base única em `fase4/integrada/` =
`fase3/integrada/` (515 verdes) + fase 4 do Claude (ramo
`launcher-novo-fase4`, 48723a3, conferida com ok do João) integrada
por 3 mãos + integração. PC desligado — **não tocado, nada
publicado, nada instalado**, 1.42.7 intacto, SO não apagado.
Prova aqui é headless/fixture; **não é o PC dele**.

## O que entrou
- **Windows invisível (Claude)**: barra sem matar Explorer,
  notificações seguradas, Game Bar fora do botão do meio, área de
  trabalho preta sem ícones sem gravar no perfil, tecla Windows
  segurada, foco jogo/app, janela estranha minimizada, originais
  guardados antes e devolvidos iguais (queda/atualização herda).
- **Árbitro de foco** (`src/arbitro-foco.js`, puro): Guide/teclado
  vencem, UAC ninguém puxa (home pendente volta no uac-saiu),
  Snap focado não é roubado, Win+D com Guide mantém Guide / sem
  Guide devolve jogo, dedupe 700 ms. Ligado no main (eventos do
  invisível, retomarInterface do ajudante Fase 2, Guide fechou) e
  no C# via comando novo `overlay|<hwnd|0>` (desktop/app-fechou/
  estranha/espera não puxam por cima do overlay).
- **Sim/Não clicável** (decisão do João, igual 1.42.7):
  PromptOnSecureDesktop=0 em **HKLM** via one-shot elevado
  `--uac-normal` do próprio StarkOSInvisivel.exe (RunAs), original
  guardado antes em `uac-original.txt`, `--uac-restaurar` devolve
  igual ao sair pro Windows. Se já está 0 (1.42.7 deixou), não pede
  admin à toa. HKCU seria inerte — não gravado. EnableLUA intocado:
  UAC segue ligado e perguntando.
- **Ligação main/package**: invisível sobe depois da home (hwnd),
  abrir jogo/app chama `esperarApp(90)` antes da loja, eventos
  fechou/foco-casa via árbitro, `before-quit` para e restaura tudo,
  package 0.4.0 com extraResources dos dois ajudantes e check novo.
  HidHide não libera o invisível (não lê controle).

## Prova — números reais (2026-12-19, nesta VM)
`bash testes-uso/rodar-tudo.sh fase4` → **TUDO VERDE, 569 passou,
0 falhou** (515 da Fase 3 − 124 unitários antigos + 178 unitários
agora, incl. árbitro/invisível/integração-fase4; uso 1920×1080
fases 1–3 intacto). `npm run check` limpo.
- `uso-invisivel.mjs` **pulado aqui** (sem mono/mcs): Claude relatou
  28/28 uso + 38/38 regra C# na entrega dele; testes C# agora têm
  41 checagens (overlay/UAC) p/ rodar onde houver mono ou no PC.
- Smoke Electron pulado (sem binário).

Prévias em `fase4/previa/`: home Windows invisível, Guide árbitro,
UAC Sim/Não (**mock declarado** — tela real só no PC).

## A testar no PC do João
Compilar os dois ajudantes (csc), barra some e não volta (Explorer
reiniciado idem), avisos segurados em jogo e de volta ao sair,
botão do meio sem Game Bar, Stumble pela Steam frente/fechar sem
Steam por cima, Win+D com/sem Guide, UAC Sim/Não clicável com
Cursor (e restauração do original ao voltar pro Windows — pode
pedir admin de novo), atualizar sem desktop piscar, matar launcher
e ver tudo voltar, FPS/memória com os dois ajudantes.
Limites: UAC seguro ninguém cobre se elevação for recusada; foco
sem garantia absoluta; telas do Windows podem piscar; fullscreen
exclusivo troca de modo.
