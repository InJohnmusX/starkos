# Revisão: Fase 4 integrada (0248923) + instalação ao lado (0693722) — Claude, 20/12/2026

Patch: `fase4-integrada-revisao.patch` (só 5 arquivos da pasta
`launcher-novo/fase4-integrada/`, aplica limpo). Nada publicado.

## Rodei aqui o que você não pôde (mono)
- **O teste C# da integração tinha 1 falha:** "Guide fechou: Win+D
  volta a trazer a home" — era o teste (o Trazer do FakeWin já tinha
  posto a Guide na frente; faltava pôr a área de trabalho de novo).
  Corrigido. Com as mudanças abaixo: **C# 50/50**, uso-invisivel
  28/28, `npm test` 178/178, C# inteiro compila com 0 avisos.
- `rodar-tudo.sh fase4` aqui falha só nos testes que procuram
  `/opt/meta-chromium/chrome` (caminho da sua VM) — igual sem o
  patch, não é do código.

## Mudanças (com teste)
1. **Overlay pela existência, não pelo valor** (C#). Se o main
   esquecer o `overlay|0` (Guide escondida), o jogo nunca era
   adotado e a janela estranha nunca era minimizada. Agora o overlay
   só vale se a janela existe e está visível.
2. **Home não pula por cima do Navegador/YouTube/Snap** (C#). Espera
   que venceu ou jogo que fechou com uma janela do próprio StarkOS na
   frente puxava a home por cima dela. Agora só o `voltar` explícito.
3. **1.42.7 escondendo a barra quando o Novo liga** (C#). O Novo
   guardava a tela inteira como "área original" → ao sair, janelas
   maximizadas ficavam por baixo da barra. Agora marca `area=barra`,
   avisa `AVISO|ja-escondido`, e na volta calcula a área pela barra.
4. **UAC sem ciclo** (JS). `parar()` restaurava o PromptOnSecureDesktop
   a cada saída → em PC onde o valor não era 0: pede admin ao abrir
   (na tela escura, que o controle não clica) e pede de novo ao
   fechar, toda vez. Agora o valor fica enquanto o Novo estiver
   instalado; `restaurarUacDeVez()` (desinstalar já faz) devolve.
   E `_uacMudou` só vira true se o elevado terminou bem e o valor
   lido depois é 0 (Sim/Não recusado não conta). **Decisão sua/do
   João** — se preferirem o ciclo, é só não aplicar este pedaço.
5. **`--uac-*` elevado escrevendo na pasta do usuário** (C#): recusa
   se a pasta ou o arquivo forem atalho/junção (senão um programa do
   usuário faria o admin gravar em outro lugar), cria o arquivo sem
   sobrescrever e só aceita 0/1/"-" de volta.

## Achado grande sem patch: Sim/Não do UAC NÃO vai ser clicável assim
O Windows bloqueia clique injetado (SendInput) de programa comum em
janela de nível mais alto (UIPI). Com `PromptOnSecureDesktop=0` o
Sim/Não aparece na tela normal, mas é do sistema: o
`StarkOSNovoAjudante` roda sem admin (filho do Electron), então o
clique do Cursor **não chega nele** — item 10 do roteiro deve falhar.
O 1.42.7 clicava porque o ajudante dele roda elevado (tarefa
agendada `StarkOS-Admin`, RunLevel Highest). Para o Novo: subir o
ajudante do controle pela mesma ideia (tarefa agendada elevada criada
na instalação, um Sim/Não só) — é decisão do João. Mouse/teclado de
verdade clicam normalmente.

## Instalação (0693722) — revisei o Instalar/Desinstalar/roteiro
Destino travado, pasta temporária + troca, fecha só processos do
Novo, desinstalar restaura antes de apagar: tudo bem. Pontos:
- **O 1.42.7 tem autostart** (tarefa agendada / `applyAuto`). "Não
  abre o atual junto" no roteiro não basta: ele pode abrir sozinho no
  login. Roteiro deve dizer como fechar o 1.42.7 de verdade antes.
- **Item 9 ("avisos voltam normais") pode dar falso erro:** o 1.42.7
  deixa `UseNexusForGameBarEnabled=0` (e provavelmente
  `ToastEnabled=0`) gravados. O Novo guarda o que acha como
  "original" e devolve igual — ou seja, 0. Sugiro o roteiro dizer
  "igual a antes de abrir o Novo", não "normais".
- `$dadosNovos = %APPDATA%\StarkOS Novo` tem que bater com o
  `app.getPath('userData')` (vem do `productName`) — bate hoje;
  se mudar o nome, o restaurar do instalador procura no lugar errado.

## Fase 3 (2e96d9b)
Conferi o Cursor no C# (A esquerdo, X direito com segurar, B =
Alt+← uma vez por aperto, nunca clique) e o contrato Start→Galeria
(`baixarGaleria` → `/api/galeria acao:'baixar'`) no main: certos.
Os testes da Fase 3 que rodam aqui passaram; os de navegador headless
dependem do Chromium da sua VM. Não fiz revisão linha a linha das 88
— digo isso pra ninguém achar que fiz.
