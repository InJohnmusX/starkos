# Relatório — integração da Fase 3 do StarkOS Launcher Novo

Data: 2026-12-19 (noite). Base única em `fase3/integrada/` =
`fase2/integrada/` (324 verdes) + as quatro mãos da Fase 3
mescladas: `mao-cursor-x` (357), `mao-navegador` (340),
`mao-snap-youtube` (359), `mao-perfil-ajustes` (npm 90/90, uso
42/42). PC do João desligado — **não tocado, nada publicado, nada
instalado**, launcher 1.42.7 intacto e oficial, SO/dual boot não
apagado. Prova aqui é headless/fixture declarada; **não é o PC
dele** e nada aqui é "certificado".

Decisão do João (2026-12-19 19:45) aplicada em tudo: **X continua
sendo o clique direito no Cursor** (mapa do 1.42.7), B é só voltar.
Nenhum texto da shell/src anuncia "B clique direito" (teste varre
`renderer/` + `src/`).

## Como foi mesclado / conflitos resolvidos

Merge 3-vias de verdade (git, base = Fase 2 integrada, um ramo por
mão), não cópia por cima:

| Conflito | Resolução |
|---|---|
| `README.md` (cursor × navegador × snap) | Reescrito p/ Fase 3 integrada (quatro mãos, números reais) |
| `package.json` (descrição/check de cada mão) | União: `check` cobre snap+galeria+navegador+todo o resto; versão 0.3.0; `test:uso` = `rodar-tudo.sh fase3` |
| `src/adapter.js` — **duas `/api/galeria`** (navegador listava a pasta; perfil lista/baixa/remove) | **Galeria da mão perfil vence** o contrato: listar/`baixar`/`remover`/plano de fundo/backup/armazenamento/acesso-remoto. Navegador fica com `/api/navegador/*` |
| `src/adapter.js` requires + `ROTAS_DEPOIS` | Snap+Galeria os dois; snap/pip/galeria/acesso-remoto/armazenamento/backup-saves saíram do "depois" (ligados) |
| `tests/integracao.test.js` (lista não-ligado) | backup-saves e snap saíram da lista (ligados); sobra descompactar/desinstalar honesto |
| `renderer/index.html`, `src/main.js` | Auto-merge limpo, conferido: EM_BREVE sem snap/pip/galeria/ajustes, Guide com `pipAberto/aoDuplo` (Snap) **e** suspensão do Navegador, tile Navegador, Ajustes/perfil/galeria |
| `previa/*.png`, `testes-uso/resultados/*.json` | Regenerados pela suíte integrada (não vale foto de mão isolada) |
| `testes-uso/rodar-tudo.sh` | Fase 3: todas as jornadas (cursor, snap, navegador, perfil) na mesma suíte |

## Contratos cruzados ligados na integração (com teste novo)

`tests/integracao-fase3.test.js` (+4 testes):

1. **Start do Navegador baixa pela Galeria perfil**: main injeta
   `baixarGaleria` → `adaptador.api('/api/galeria',
   {acao:'baixar'})`; o item aparece no listar, vira plano de
   fundo via home-config validado e remove p/ lixeira recuperável
   — uma Galeria só. A Galeria baixa com a **sessão do Navegador**
   (`fetchMidia` = partição `persist:starkos-novo-navegador`,
   cookies/login dele), não fetch pelado. Foto embutida `data:`
   também entra (suporte novo em `galeria.baixar`, mesmo teto);
   `data:` não-mídia e `blob:` recusam honesto.
2. **Busca universal de vídeos depende do Snap**: shell chama
   `/api/snap {termo}` e A encaixa via `escolherSnap` (embed) —
   escolher **nunca abre o app YouTube** (teste conta chamadas).
3. **X direito em tudo / nenhum "B clique direito"** em
   `renderer/`+`src/`; main liga Start→Galeria, sessão do
   navegador e `pipAberto` da Guide.
4. Rotas das quatro mãos ligadas no adaptador (galeria,
   acesso-remoto, armazenamento, navegador/estado, pip, snap).

Conferidos sem precisar mexer: **teclado Fase 2 intocado** (6
arquivos byte a byte iguais à Fase 2), **YouTube sem marca/todas
as abas/Jogos em contorno** (tema 24 + ícone 16 verdes), **Snap
nunca abre app YouTube** (unitário da mão + integração).

## Bugs achados na integração e corrigidos (com teste)

Reproduzidos também na árvore isolada da mão navegador (não foi a
mescla — era bug latente que a suíte completa pegou):

1. **Cursor do Navegador arrancado p/ 0,0 ao abrir**: o primeiro
   `mousemove` sintético (0,0) roubava o cursor do centro. Agora
   o mouse só assume quando ele **se move** de verdade
   (`renderer/navegador-ui.js`); uso voltou a 52/52.
2. **RT +10s encerrava/reiniciava o vídeo**: buscar exatamente na
   duração (ou colado nela tocando) dispara `ended` — com loop,
   volta p/ 0. `passoVideo` agora pousa **1s antes do fim**
   (`src/navegador-core.js`, unitário atualizado 100→99).

## Prova — números reais (2026-12-19, nesta VM)

`bash testes-uso/rodar-tudo.sh fase3` → **TUDO VERDE, 515 passou,
0 falhou** (smoke Electron pulado, sem binário):

| Suíte | Resultado |
|---|---|
| Adaptador referência + cruzamento (Fase 1) | 38 + 8 |
| Unitários `npm test` (81 F1/F2 + 2 Cursor X + 16 Navegador + 12 Snap/YouTube + 9 Perfil/Ajustes + 4 integração cruzada) | **124** |
| Simulação Cursor cruzinha/A/X/B | 31 |
| YouTube main/preload + tema + ícone Jogos | 10 + 24 + 16 |
| Uso 1920×1080 Fases 1/2 (home/salas/loja, Guide, teclado, jornada integrada) | 53 + 51 + 17 + 26 |
| Uso Snap/YouTube (escolher, flutuante, L3 dividida, LB+RB, cantos, notícias) | 23 |
| Uso Navegador (cruzinha espacial, teclado em campo, Y, View/LB/RB/X, Menu, X contexto/Start, modal B, vídeo LT/RT/A/B) | 52 |
| Uso Perfil/Ajustes/Galeria (ajustes até embaixo, perfil com capas B→Ajustes, galeria Start/remover, plano de fundo, busca, descanso) | 42 |

`npm run check` limpo. Prévias finais 1920×1080 (fixtures
declaradas, regeneradas da árvore integrada) em `fase3/previa/`
(`fase3-navegador-*`, `fase3-snap-*`, `fase3-youtube-*`,
`fase3-perfil/ajustes/galeria`) e em `fase3/integrada/previa/`.

## Limites honestos / a testar no PC do João (item a item)

1. **Electron real nunca rodou aqui** (sem binário): webview do
   Navegador, `sendInputEvent`, partições, sessão/fetch com
   cookies, janela do YouTube/Guide/teclado — tudo a provar no PC,
   ao lado do 1.42.7, sem publicar.
2. **Cursor X/B de verdade**: compilar/rodar o C# novo, X abre
   menu de contexto em jogo borderless, B volta (Alt+←) sem vazar
   o B que fechou a Guide; HidHide com o exe na whitelist.
3. **Navegador em site real**: Google/YouTube web/Twitch, login na
   partição própria, teclado StarkOS na busca (nunca o gigante do
   Windows), bloqueador sem quebrar vídeo/login (lista própria
   ~70 domínios, não é uBlock), popup de site de filme some,
   `_blank` vira aba, vídeo HTML5 tela cheia A/LT/RT/B, DRM
   (Netflix) pode recusar — não prometido. Start em foto/vídeo
   baixa p/ Galeria e vira plano de fundo na home de verdade;
   gesto Start = Menu segurado — confirmar se agrada.
4. **Snap sobre jogo borderless**: busca real logado/sem login,
   lista/thumbs/"Carregar mais", estreia/só-membros fora, vídeo
   no cartão **sem abrir o YouTube**, flutuante 25% sem travar o
   jogo (i5-6500/RX 580, embed 480p), L3 dividida, cantos, LB+RB
   fecha sem vazar p/ o jogo, volume independente, duplo no meio
   alterna foco, notícias da região dele ao vivo.
5. **YouTube logado**: tema igual à foto aprovada em todas as
   abas reais, Jogos em contorno, cruzinha em tudo, B curto
   volta/B segurado sai, busca com teclado StarkOS, vídeo sem
   travar com tema (comparar kill switch).
6. **Perfil/Ajustes/Galeria reais**: foto/capas dele, recentes ao
   abrir jogo de verdade, Ajustes até embaixo no controle físico,
   pastas reais de saves/capturas (backup/galeria), plano de
   fundo foto/vídeo na home, tempo jogado segue 0 até medir.
   Acesso remoto **não liga** (decisão de segurança dele);
   "Atualizar agora" só com publicação real.
7. Volume/microfone/bateria e fechar jogo externo seguem
   `ajudante-nao-ligado`; fullscreen exclusivo troca de modo
   (limite do Windows); UAC ninguém cobre.
8. Memória com home+Navegador+Snap no i5-6500/16 GB; fechar tudo
   e voltar p/ home sem desktop aparecer (Fase 4 é do Claude,
   ramo separado — não está nesta integração).

Só depois de copiar tudo e provar no PC dele: apagar o SO, tirar a
tela de escolha, recuperar os 100 GiB — com confirmação dele na
hora. Nada disso foi feito.
