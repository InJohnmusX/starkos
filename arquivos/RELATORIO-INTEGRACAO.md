# Integração base StarkOS 1.4.9 — relatório

Não publicado (sem versão/manifest/release), PC não tocado.
Produção 1.4.8 (`~/workspace/projects/starkos-os`) não editada:
md5 de backend/shell conferidos iguais antes e depois.

## O que foi feito

Cópia de produção 1.4.8 (`imagem/` + `atualizacao/`) em
`integrada/`, patches aplicados na ordem 1..8:

1. mao1-steam-timeout — limpo.
2. mao2-capas — limpo.
3. mao3-launch — limpo.
4. mao4-jogo — limpo.
5. mao5-guide — 1 hunk rejeitado (conflito com mão 4 no mesmo
   trecho): resolvido mantendo os dois — Guide não fecha sozinha
   (mão 5) + polling leve atrás do jogo (mão 4).
6. mao6-busca — limpo.
7. mao7-roblox — 1 hunk rejeitado em `_capturar_fundo_guide`
   (mão 4 cache 15 s × mão 7 foto segura): resolvido — cache de
   15 s e foto recente só valem se `segura=True`; sem dono limpa
   `segura/bloco`; shell na frente recusa grim (TRAVA-FOTO-01);
   quadro ao vivo grava `segura/bloco=True`.
8. mao8-guide-cursor — 4 hunks rejeitados, resolvidos:
   shell fundo por `gf` da abertura + remove `gfInline` ao sair;
   backend `_quadro_suspeito` + recaptura 1× + endpoint
   `/api/guide-fundo.png` exige `gf` igual ao `quando` (somado à
   exigência `segura` da mão 7). A trava inicial da mão 8
   (`_menu_janela.estado is not None`) já existia via mão 7
   (`_menu_na_frente()`, mesma condição, mais forte: exige foto
   segura) — não duplicada.

Versão: `integrada/imagem/scripts/versao` = 1.4.9; manifest da
extensão do Navegador no backend 1.4.8 → 1.4.9 (coerência).
Arquivos alterados vs 1.4.8: backend, shell, build.sh,
starkos-session, versao, teste-loja-unica-sandbox.py,
teste-mao3-142.py, teste-mao3-guide-sem-cinza.py (mão 8) e
teste-mao5-guide.py (integrador: foto recente agora é a segura).

## Testes das mãos (contra a integrada)

Todos verdes: mão1, mão2 py+mjs, mão3, mão6 py+mjs (Chrome),
mão7, mão8 mjs direto; mão4, mão5 mjs e mão8 py com harness
adaptado à integração (foto `segura=True`; cache 15 s da mão 4
entre cenários; dock 15 ícones com Cursor da mão 8, Personalizar
na parada 15, lista de editar com 15 itens). As falhas originais
eram do harness pré-integração, não do código — provado rodando
as cópias adaptadas (0 falhas nas três).

## Varredura afetada (testes existentes em integrada/imagem)

Verdes: teste-mao3-guide-sem-cinza, teste-mao3-142,
teste-loja-unica-sandbox (45/45), teste-mao5-guide (após ajuste
`segura`), teste-mao5-busca-universal.py, teste-tile-ao-vivo,
teste-mao2-steam-fechar, teste-loja-mao2, teste-sala-fixados,
teste-atualizacao-botao-topo (28/28). `py_compile` backend +
empacotador OK; `bash -n` session/build OK.

Falhas pré-existentes (idênticas rodando na cópia limpa da
1.4.8, não são regressão da 1.4.9): teste-mao9-foto-loja
(asset ausente na cópia), teste-shell.mjs (1 falha harness),
teste-mao5-busca-universal.mjs (11/22 — fluxo antigo; a busca
nova é a da mão 6, verde). teste-dashboard e teste-perfil-home
dependem de caminhos fora da cópia (ambiente), não rodaram.

## Simulação de atualização 1.4.8 → 1.4.9 (local, sem publicar)

Empacotador rodado localmente com a integrada (+ `assets/` da
produção, que não faz parte da cópia): pacote gerado com
33 arquivos, `versao` dentro = 1.4.9, destinos nos mesmos
caminhos de sempre. Nada foi enviado/publicado; manifest da
simulação ficou só em /tmp. Instalação de verdade (aplicar no
PC, reiniciar, entrar na 1.4.9) continua **a testar** no PC.

## Prévia (previa/)

- guide-referencia-comparacao.jpg + guide-estado0..3.png +
  guide-previa.html (mão 5, referência PS5 do João ao lado).
- home-buscar.png + busca-universal.png (mão 6). Observado na
  home-buscar: tiles vazios "Sem recente ainda" com texto
  sobreposto na prévia da mão — conferir no PC se é só dado de
  prévia ou tela real.
- capas-meus-jogos-download.png + capas-download.html (layout
  de exemplo rotulado, artes fictícias — não é foto do PC).
- previa-1.4.9.mp4 (slideshow curto das prévias acima).

## Recado ao Claude — BLOQUEADO nesta sessão

Fetch do clone `~/workspace/projects/starkos` foi feito, mas o
resultado caiu numa checagem de risco de execução do sistema:
não rodar git/push dentro desse conteúdo sem ok explícito.
Por isso RECADOS.md NÃO foi publicado e o ramo `base-1.4.9`
NÃO foi subido. Texto do recado pronto em
`RECADO-CLAUDE-1.4.9.md` para publicar (só RECADOS.md na main +
código texto da integrada no ramo base-1.4.9, sem chave,
sem manifest, sem release) assim que houver ok.

## Mão 9 (depois da prévia, pedido do João)

Notícias oficiais com foto + Personalizar afastado
(`mao9-noticias-foto/RELATORIO.md`): fonte real ISteamNews dos
jogos instalados/destaques, foto do anúncio ou capa do jogo,
bloco grande foto preenchendo + título, lista Recentes/Anteriores
foto+assunto+hora; Personalizar fora do absolute (não sobrepõe
Energia). Teste novo 16/16, mao5-guide e guide-sem-cinza verdes,
prévia/comparação regeneradas. Não publicado.
