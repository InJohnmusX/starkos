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
