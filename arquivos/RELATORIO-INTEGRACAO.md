# StarkOS Sistema 1.5.1 — integração (preparo, NÃO publicada)

Publicar só com o "Pode lançar a 1.5.1" do João (não dado). PC dele
não tocado, nada reiniciado. Base integrada em `integrada/` (cópia da
fonte 1.5.0 + 4 mãos reconciliadas, versão 1.5.1 em
`imagem/scripts/versao`). Prévias finais em `previa/` (shell real
headless 1920×1080, dados simulados declarados). Guide maior com
destaque e página do jogo nova precisam do ok dele nas prévias
`09-guide-comparacao.png` e `04-pagina-do-jogo.png`.

## O que entrou, por item da lista do João (35 itens)

1. Notícias pt-BR: RSS oficial localizado (cc=BR&l=brazilian) +
   fallback só anúncios oficiais; cache com idioma na chave. Loja
   também corrigida de `l=portuguese` (pt-PT) para `l=brazilian`.
   Limite honesto: jogo sem anúncio em pt-BR continua em inglês.
2/3. Guide +14% com pílula de vidro/véu de destaque, sem faixa
   preta. **Prévia para aprovar.**
4. Sober pré-configurado (config mesclada + override exato) ao
   instalar e antes de abrir; sem telas de configuração/permissão.
5. Cursor do Sober fica no login; clique no campo abre teclado
   StarkOS modo e-mail, sem Enter automático.
6. Carência de nascimento da Guide (aperto <1,2 s não fecha),
   estado morto reabre no mesmo aperto, fila de eventos velhos
   limpa, 1ª apertada com Cursor manual abre a Guide. Pisca preto
   pode diminuir, não some sem trocar o nascimento da janela.
7. Cursor: um evento só com dono, estaciona a seta no canto ao
   desligar, suspenso com dono morre com o dono, motion inicial.
8. Cursor esquecido não segura mais o grab do jogo (jogo na frente
   desliga, log CURSOR-JOGO) + log do tempo de confirmação.
   **Não provado:** segunda camada (Steam Input/hidraw/XWayland)
   pode ainda deixar o Stumble sem controle — diagnóstico no
   relatório da mão controle, a conferir no PC pelo log.
9. Parcial honesto: home não pausa mais o jogo principal (só o 2º
   do Quick Resume), foto/quadro em 1080p, selo honesto
   (PAUSADO/AO VIVO/RODANDO ATRÁS). **Ao vivo 1080p atrás da
   Guide/home não é possível** com cage + janela separada +
   captura da saída; opções reais (gamescope+PipeWire piloto ou
   compositor com camadas) são decisão do João com prévia.
   Confirmar com ele: jogo segue rodando atrás da home (som/
   partida online).
10/25/34/35 (Steam revelada). Janela-home por cima ao fechar com
    outro app vivo atrás (HOME-SOBRE-RESTANTE); espera de app da
    loja 1,5→4,0 s.
11. Graça anti-vazamento TRAVA-APP-04: launch da janela-home nos
    400 ms após fechar é recusado; fechar limpa fila de apertos.
12. Página do jogo refeita + **correção do João 17:10** (ele não
    aprovou a primeira prévia): sem espaço vazio enorme — botões
    logo embaixo do preço/aviso, fotos logo abaixo dos botões;
    **ajuste do João 17:29:** capa e fotos "quadradas, mas não
    quadradas quadradas" — quase quadradas 4/3, arte inteira
    (contain, sem cortar texto/logo) sobre a própria arte
    desfocada preenchendo o bloco, sem faixa preta; removidos "Já comprei: baixar" e "Abrir a Steam"
    (também na variante Steam). Quem já comprou (prova local:
    compras/adquiridos) vê "Baixar jogo" direto; sem prova, vê
    "Comprar na Steam". Limite: jogo só da conta Steam sem
    registro local aparece como comprar — a testar.
13/14/15. Raiz do backend travando: flatpak list com cache
    stale+refresh (timeout 3 s, vazio nunca serve stale),
    conta/dashboard fora dos locks, Reiniciar interface grava a
    flag primeiro (fechamento com teto de 6 s), fechar jogo
    pausado acorda (SIGCONT) antes do +app_stop e finalizar fora
    do pedido, instalação Flatpak com heartbeat e teto de
    inatividade (INST-TRAVADO, fim do wait de 1 h), fila órfã
    reconcilia, sem processos zumbi.
16. Selo único estadoItem(): Instalado ✓ / Adquirido / Baixando %
    em Destaques, loja, Fixados, Biblioteca, Meus jogos.
17/32. Sala com 4 painéis deslizando: Fixados · Início ·
    Biblioteca (adquiridos não instalados) · Downloads.
18. Snap: filtra estreia/somente-membros, erro tenta o próximo
    vídeo, vigia não recarrega do zero (seek+play, recarga com
    start=), dividida 75/25 de verdade com coluna preenchida.
19. Assinatura da home sem relógios/quando; capa conhecida nasce
    sem fade. Raiz: polling de 30 s redesenhava tudo.
20. Teclado: repetidor 240 ms+90→45 ms, analógico com repetidor,
    poll 16 ms na frente, blur/animações menores, digitar mais
    rápido.
21. **Não entrou:** adaptar tudo às peças de qualquer PC. Nenhuma
    mão atacou; é projeto próprio (perfil de hardware), decisão
    do João — não fingir que entrou.
22. Perfil: recentes resolvem capa por nome/Steam ID; foto de
    perfil inteira (contain + fundo desfocado), sem corte.
23. Tema YouTube: diagnóstico sem preflight CORS, observador com
    subtree + reaplicação 1 s, marca "STARKOS" discreta como
    prova visual. Se a marca aparecer e o resto não mudar, é
    seletor do Leanback — próximo passo capturar o DOM real.
24/28. Ajustes enxutos conforme o áudio dele (fora ver perfil/
    trocar foto/Stark Store na Conta Steam/item YouTube; painel
    rola, aba de baixo alcançável; Elden Ring fantasma fora das
    compras; B em Trocar de conta volta aos Ajustes; Plano de
    fundo novo em Sistema).
26/33. Meus jogos só instalados de verdade (Dolphin/PPSSPP
    fantasmas fora, pin/recente não ressuscitam); Proton/Runtime
    escondidos no backend e na shell.
27. Arquivos com estrutura garantida, raiz com contagens reais,
    vazios honestos, Compartilhada honesta montada ou não.
29. Navegador: barra reserva espaço (não cobre a pesquisa),
    Start sobre foto/vídeo baixa para a Galeria, Galeria/Ajustes
    colocam plano de fundo foto/vídeo/GIF nítido.
30. Parcial: Navegador ganhou baixar mídia/plano de fundo, mas
    "navegador próprio de verdade" completo não entrou.
31. Chrome fora da grade de Meus jogos; aviso na página dele
    (motor do YouTube).
34/35. Discord com Cursor auto origem própria + teclado no
    e-mail; Lutris e demais loja sem/parcial com Cursor auto
    (origem auto + dono), Guide suspende, voltar religa, fechar
    mata.

## Conflitos e como foram resolvidos

- **Cursor auto Discord × genérico:** modelo único — Discord
  mantém origem "discord" (teclado de login + cancelar manual),
  Sober "sober", demais loja sem/parcial origem "auto" com
  `dono`=app (mão Guide). Fechar o app mata o Cursor pelo dono
  (correção de integração: fechar Lutris não desligava e o
  RetroArch herdava a seta). Religar só com suspenso+dono na
  frente ou flags sober/discord; cancelar na Guide vale.
- **Guide 1ª apertada × Cursor consumindo o aperto (controle):**
  vale a mão Guide — 1ª apertada abre a Guide (manual desliga,
  auto suspende). Bloco antigo removido.
- **desenhaJogosApps Biblioteca/Downloads × lista:** vale a sala
  de 4 painéis da mão telas + filtro de instalados da mão
  controle. Dolphin instalado só pela loja aparece como bloco
  da loja (não duplica com APPS_HOME); subtítulo conta os
  blocos reais da grade. YouTube/Navegador/Arquivos são sistema
  e sempre aparecem (total inclui o YouTube).
- **Cache flatpak _forcar/_invalidar:** quem confere instalação
  recém-feita usa `_forcar=True` ou invalida; Biblioteca lê o
  cache (stale só com conteúdo, até ~4 s) — instalar invalida.
- **Guide nascimento × backend:** carência/estado morto da mão
  Guide + flag-primeiro/tetos da mão backend, sem sobreposição.
- **Fechar jogo:** finalizar Steam em fio (backend) + home sobre
  restante (controle) + marcar fechamento, os três juntos.
- **_cursor_avisar:** evento único da mão Guide (sem
  cursor-desligado duplicado) + funções de teclado-login da mão
  controle no mesmo trecho.
- **Dashboard × adquiridos:** montagem fora do lock (backend) +
  funções da Biblioteca (telas) depois do return.
- Testes antigos atualizados ao desenho novo (não ao contrário):
  sala 4 painéis, Guide registra janela antes de fechar, loja
  sem "Já comprei", tile grim 1080p q82/reserva q75 0.5.

## Testes (números, simulação formato real, sem PC)

Contra a integrada:
- Mão backend: 16/16, 0 falhas. Mão Guide: 32/32. Mão telas
  backend: 10/10. Mão controle backend: 40/40; controle-steam
  10/10 (expectativa de origem atualizada p/ auto+dono); shell
  controle 12/13 (total inclui YouTube sistema, desenho telas).
- Integração headless 1920×1080 (home/Fixados/Biblioteca/
  Downloads/página do jogo/Ajustes/perfil/Snap, shell real):
  22/22, zero erro de página. Inclui checks novos da página:
  botões logo abaixo do preço, sem Já comprei/Abrir a Steam,
  fotos quase quadradas 4/3 sob os botões + capa 4/3 contain (23/23 após o ajuste 17:29).
- Existentes: teste-backend TESTES_130_OK; loja-mao2 0 falhas;
  mao2-steam-fechar TUDO OK; mao5-guide 0; guide-sem-cinza 0;
  sala-fixados 14/14; notificações 25/25 e 32/32; desinstalar
  shell 26/26 e backend 48/48; atualização-botão-topo 28/28;
  foto-loja 13/13; busca-universal backend 0 falhas;
  snap-joao TUDO OK; tile-ao-vivo OK.
- Falhas iguais na base 1.5.0 (pré-existentes, não regressão):
  teste-shell 1 (harness), mao4-snap 2, busca-universal shell
  11/22, youtube-saida (arquivo shell-starkos.html ausente),
  perfil/primeiro-clique/snap-joao mjs (gerador de prévia
  ausente no caminho), dashboard (ambiente).
- Sintaxe: py_compile backend, sh -n session, node parse shell.

## Pacote local (sem publicar)

- `pacote/starkos-sistema-1.5.1.tar.gz`: 2.572.187 bytes,
  33 arquivos (+pacote.json), com regra polkit, sem chave.
- SHA-256: 36d9656a1f62ab0cb222a12987d06ed5dea48985f5aa258f7f0620d28729f304
- Manifest local em `pacote/starkos-manifest.json`
  (requer_reiniciar true) — NÃO foi para o repositório.
- Simulação: raiz falsa com a 1.5.0 → aplicar 1.5.1 ok
  (versão 1.5.1, página nova presente) → rollback ok
  (versão volta a 1.5.0).

## Claude

- Recado dele até a integração: anúncio das partes (a)–(d)
  (cf0ddb2). Em 19/12 20:30 (3f25f09) ele entregou a parte (a):
  deadlock `_dashboard_lock`×`_dl_lock` + 3 pares cruzados, patch
  em texto em `contribuicoes/claude/1.5.1-a-travamento.patch` —
  recebido e CONFERIDO/IMPLANTADO em 19/12 17:32-17:36 com ok
  explícito do João (checagem de segurança avisada): ele refez a
  parte (a) sobre a base-1.5.1 (5ce73a7) — dashboard×downloads,
  SIGCONT e zumbi já estavam resolvidos pelas mãos; restavam
  _aovivo_lock×_lock (estado fora da trava) e pares via notificar
  (_contas/_cfg/_conq × _lock; fila com thread entregadora quando o
  _lock está com outra thread). Implantados os dois, sem o .pyc do
  patch. Regressão local de deadlock 5/5, teste-backend
  TESTES_130_OK, loja-mao2 0 falhas, integração headless 23/23.
  Layout da página do jogo refeito no mesmo passo (João 17:32):
  capa+Detalhes na coluna esquerda, título/preço/botões/fotos/
  Sobre na direita, tela 1920×1080 preenchida sem vão e sem bloco
  cortado (prévia 04 conferida visualmente).
- Ramo/recado desta integração: ver seção final abaixo.

- Ajuste João 17:38 (prévia 04): anel branco da seleção no
  "Comprar na Steam" estava cortado na esquerda e as fotos
  estavam muito separadas. Causas: `.detInfo` com
  `overflow:hidden` sem folga (scale da seleção + anel de 3px
  passava da borda) e fotos limitadas a 296px com
  `space-between`. Correção: folga interna de 10px na coluna
  (padding + margem negativa), escala de seleção menor nos
  blocos largos (botão 1.015, foto 1.02, Sobre 1.008 — mesmo
  risco conferido nos outros selecionáveis da página), fotos
  preenchendo a largura com gap uniforme de 12px (4+ fotos:
  6 colunas, gap 10px), coluna direita compactada para o
  Sobre continuar inteiro. Checks novos no teste de
  integração: anel inteiro, gaps ≤16px, Sobre dentro da tela.
  Integração headless 26/26, foto-loja 13/13, loja-mao2
  0 falhas. Prévia 04 regenerada e conferida visualmente.

- Polimento João 17:43 (prévia aprovada, "agora sim tá muito
  melhor"): bloco Detalhes embaixo da capa com textos alinhados
  certinhos, sem espaço sobrando. Causa: linhas na altura do
  conteúdo (valor em 2 linhas desalinhava) e o vão do card
  flexível acumulado embaixo. Correção só no Detalhes: card em
  coluna, grade ocupando a altura toda com espaço distribuído
  por igual entre as linhas, colunas fixas alinhadas. Resto da
  página intacto. Complemento no mesmo pedido: foto do jogo
  (Foto 1/2/3) abre em tela cheia ao clicar/A e B volta para a
  página — já existia (overlay de mídia), agora provado em
  teste com prévia 04b; capa em cima dos Detalhes ocupa todo o
  bloco sem sobra — arte pedida no formato do bloco
  (formato:"medio", capsule da Steam, não a vertical) + cover
  nos 4 lados, âncora do ajustarCapa preservando logo/nome
  (ícone/logo transparente segue inteiro). Checks novos:
  Detalhes em 2 colunas alinhadas sem vão embaixo, capa
  cobrindo o bloco, foto tela cheia, B volta. Integração
  headless 30/30, foto-loja 13/13, loja-mao2 0 falhas.
  Prévias 04 e 04b regeneradas e conferidas visualmente.
  Depois disso é esperar o Claude terminar (b)(c)(d);
  publicar só com "Pode lançar a 1.5.1" explícito do João.

- Parte (b)(c)(d) do Claude (main ec5ad71, patch em texto,
  só backend) conferida manualmente e implantada inteira —
  nada já estava, nada recusado (sem binário/script):
  (d) tema YouTube morria no appendChild com document.head/
  documentElement null (CDP injeta antes do documento) e a
  marca impedia a 2ª injeção; agora espera a raiz e vigia
  readystatechange/DOMContentLoaded. (c) jogo .exe aberto por
  Lutris/Heroic/Bottles: Cursor auto sai (~0,5 s), fica
  suspenso com o lançador de dono, volta quando o jogo fecha;
  religar barrado com jogo aberto; limite: jogo nativo Linux
  sem .exe segue como antes. Seta: ligar espera 0,35 s e traz
  do canto em 24 passos; desligar estaciona em baixo-direita
  + 60 ms antes de destruir. (b) Guide: sem defeito novo no
  aperto; hipóteses p/ PC (opção "botão Guia foca o Steam",
  flash preto da janela nova) — nada a implantar.
  Testes: prova própria 13/13 (proc falso, mostrar/estacionar,
  religar barrado, guarda do tema), teste-backend
  TESTES_130_OK, loja-mao2 0 falhas, chrome-youtube TUDO OK,
  integração headless 31/31 (com o ajuste 17:46 abaixo). A testar no PC: tema visível no
  YouTube, seta aparece/some no Discord/Lutris, controle no
  jogo do Lutris/Heroic. Base pronta p/ lançar; publicar só
  com "Pode lançar a 1.5.1" do João.

- Ajuste João 17:46 (prévia): Detalhes compactado — linhas
  com espacinho pequeno (16px) entre itens, alinhadas, sem
  esticar o card (antes space-between espalhava as linhas);
  altura que sobrou distribuída na capa um pouco mais alta
  (quase quadrada) + respiro capa/Detalhes, sem vão embaixo.
  Prévia 04 regenerada e conferida visualmente; check novo
  de gaps entre linhas no teste de integração (31/31).

## A testar (só o PC do João prova)

- Prévias: Guide maior/destaque e página do jogo nova (ok dele).
- Guide 1ª apertada sobre jogo/app, sem fechar sozinha; jogo
  atrás da home sem pausar (som/partida); selo do bloco honesto.
- Notícias em pt-BR de verdade (RSS real) e loja em pt-BR.
- Roblox perfil limpo sem telas; login Roblox/Discord só no
  controle com teclado; Stumble com controle na tela inicial
  (se falhar, log CURSOR-JOGO/tempo de confirmação).
- Fechar Stumble pausado rápido, home inteira, nenhum app
  abrindo sozinho; Heroic até o fim ou INST-TRAVADO honesto;
  Reiniciar interface com jogo pausado + download rodando.
- Biblioteca com adquiridos reais dele; jogo só da conta Steam
  pode não aparecer (e na página aparece Comprar, não Baixar).
- YouTube: marca STARKOS aparece? Tema entra de verdade?
- Snap sem indisponível/piscar/reiniciar; dividida com jogo.
- Teclado sem delay; blocos da home sem piscar parados.
- Ajustes: aba de baixo com a cruzinha, B em Trocar de conta,
  Elden Ring fora, plano de fundo pelo Navegador/Galeria.
- Cursor desligado some da vista (Discord/Roblox/home).

## Commits

- Ramo `base-1.5.1`: 330f647 + ajuste capa/fotos 4/3 a6289ee (texto em `arquivos/`, sem chave/manifest/release).
- Recado na main: f990499 + ajuste 12077f7 + parte (a)/layout dc8c38b (só RECADOS.md).
- Ramo base-1.5.1 parte (a)+layout: 751eb4a.
- Ajuste anel/fotos (João 17:38): ramo d26d55f, recado 45cab07.
- Polimento Detalhes/capa/foto tela cheia (João 17:43): ramo
  0173953, recado 00783b9. Claude entregou (b)(c)(d) na main
  (ec5ad71) durante este ajuste — recebido, ainda NÃO
  conferido/implantado; é o próximo passo antes de lançar.
- Repo local da integrada: merges bc07959/52647d0/91316af + correções de integração.
