# Revisão do Claude na 1.4.9 — conferência e implantação na base 1.5.0

Base preparada em `~/workspace/starkos-1.5.0-preparo/integrada/`
(cópia da integrada 1.4.9, versão 1.5.0). NÃO publicada, PC do
João não tocado. Publicar só com o "Pode lançar a 1.5.0" dele.

## Achado 1 — atraso no botão do meio: CONFERE, implantado
`_capturar_fundo_guide` fazia grim até 1,6 s + sono 0,15 s +
2ª captura até 1,2 s quando o quadro era suspeito (<12 KB,
jogo escuro cai fácil) = até ~3 s antes da janela.
Correção: teto TOTAL de 1,6 s para as duas capturas; a 2ª só
roda com o tempo que resta (mínimo 0,3 s), senão a 1ª fica.

## Achado 2 — foto velha atrás da Guide: CONFERE, implantado
Foto do mesmo dono reaproveitada até 15 s mostrava cena de
10 s atrás congelada. Correção: reaproveita só até 3 s
(reabertura imediata). Foto segura de até 120 s continua
valendo só quando o grim falha (fundo preto é pior) — isso
não mudou.

## Achado 3 — notícias sem cache de falha: CONFERE, implantado
Resultado vazio/falha não entrava no cache: sem internet cada
abertura disparava até 8 buscas; duas aberturas juntas, dois
lotes. Correção: cache de falha de 5 min + uma busca por vez
(a segunda abertura recebe cache velho ou vazio honesto, sem
esperar e sem disparar lote novo).
Bônus achado na conferência: o comentário dizia "teste com
jogos injetados não grava cache", mas o `if` seguinte gravava
mesmo assim — corrigido junto.

## Prova local
- `teste-revisao-claude-149.py`: 6/6 (foto 10 s recaptura,
  foto 2 s reaproveita, total da captura <1,9 s com 1ª lenta
  simulada, 2ª só com resto do teto, falha não rebusca,
  concorrente não dispara 2º lote).
- `teste-mao3-guide-sem-cinza.py`: 0 falhas.
- `teste-mao5-guide.py`: 0 falhas.
- `teste-noticias-foto.py`: nenhuma falha.
- `py_compile` do backend ok.
A testar no PC: Guide abrindo em jogo escuro sem atraso,
fundo fresco ao reabrir, notícias sem internet.

## Revisão geral do Claude na 1.5.0 (780313a + 6d5c21a) — implantado
Achado importante CONFERE: backend aceitava POST de qualquer site
(fetch simples p/ 127.0.0.1:8765 executava desinstalar/acesso
remoto/etc.) e DNS rebinding lia respostas. Implantado na base
1.5.0 com dois ajustes sobre o patch dele:
- Host: só hostname loopback (127.0.0.1/localhost, porta livre) —
  travar 8765 quebrava teste local em porta efêmera; rebinding é o
  nome, não a porta. Origin da shell continua exata (8765).
- Origem de extensão sozinha NÃO basta (qualquer extensão
  instalada postaria): extensão passa pelo token do boot, e o
  fetch de campo do teclado ganhou o token que faltava.
POST Origin de fora = 403 + log RECUSA-ORIGEM; youtube-diag e
programa local sem Origin continuam. Também implantados os dois
detalhes da revisão 16:45: exceção em notícias marca cache de
falha (e solta a trava) e log CAP2-SEM-TEMPO quando o teto corta
a 2ª captura. Sudoers sem argumentos: fica para pensar com o João
(assinatura do pacote), não mexido.
Prova local: teste-revisao-geral-claude-150.py 14/14,
teste-revisao-claude-149.py 0 falhas, mao3-guide-sem-cinza 0,
mao5-guide 0, noticias-foto nenhuma falha, py_compile ok.
A testar no PC: Navegador/YouTube/teclado funcionando igual,
RECUSA-ORIGEM não aparecendo em uso normal.

## Varredura geral do Claude na 1.5.0 (7f0f395, 18:40) — implantado
Dois itens, os dois conferem no código:
1. **Avisos por cima do teclado/Guide**: `#toasts` embaixo no meio
   (bottom:88px, z 97) tampava tecla selecionada e menu da Guide.
   Patch dele implantado (avisos descem do topo com `#teclado.aberto`
   ou `body.janelaMenu`), com um ajuste: Guide aberta na home
   (`#menuMeio.aberto`, sem janelaMenu) tem a mesma dock embaixo e
   entrou na mesma regra.
2. **Polling 30/s**: proposta dele tinha 2 saídas. Implantada a mais
   segura: cache de 100 ms de `_frente_externa()` só no endpoint
   `/api/isolamento/eventos` (atraso máximo da trava ~130 ms).
   Trava de abertura/launch continua sem cache, decidindo na hora.
   Espera longa (long-poll) NÃO entrou agora: mexe na trava de input
   (Condition + frente trocando + janela obsoleta) e o ganho maior
   atrás do jogo já existe (shell atrás faz polling de 500 ms desde
   a 1.4.9); fica como melhoria futura se o João sentir peso.
Sem problema na varredura dele (57 GET + 53 POST, 30 telas, dock,
controle, teclado): nada a implantar.
Prova local: teste-varredura-claude-150.py 8/8,
teste-revisao-geral-claude-150.py 14/14, teste-revisao-claude-149.py
0 falhas, mao3-guide-sem-cinza 0, mao5-guide 0, noticias-foto
nenhuma falha, py_compile ok.
A testar no PC: aviso com teclado/Guide abertos aparecendo no topo
sem tampar tecla/menu, e trava/input iguais (nenhum app abrindo
sozinho atrás do jogo).
