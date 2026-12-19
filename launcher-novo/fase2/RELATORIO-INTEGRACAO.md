# Relatório — integração da Fase 2 do StarkOS Launcher Novo

Data: 2026-12-19 (noite). Base única em `fase2/integrada/`
(Fase 1 + as quatro mãos). PC do João desligado — **não tocado,
nada publicado, nada instalado**, launcher 1.42.7 intacto e
oficial, SO/dual boot não apagado. Prova aqui é headless/fixture
declarada; **não é o PC dele** e nada aqui é "certificado".

## O que foi integrado

| Mão | Entrou |
|---|---|
| Ícone Jogos YouTube | `icone-jogos.patch` limpo: aba Jogos em contorno branco, sem marca StarkOS, todas as abas |
| Guide PS5 | árvore da mão (dock 14 áreas, overlay, gesto do meio, notícias pt-BR filtradas, rotas ligadas) |
| Teclado Xbox | core/ui/css/html + main/preload; rotas `/api/teclado-*` + `/api/isolamento` |
| Cursor/ajudante | cursor-core, protocolo, ajudante-main, seta, C# (668 linhas), compilar-ajudante |
| HidHide | `hidhide-main.js` do launcher atual reaproveitado **como está** (whitelist só exe do app + exe do ajudante, nunca powershell.exe) |

## Contratos ligados (conflitos resolvidos na integração)

- **sendCmd/hidApi**: teclado digita pelo ajudante
  (`enviarComando`, lista fechada estendida: `type|<b64>` com teto,
  `key|enter/back/all/left/right/delete`, `killosk`,
  `kbdprev/kbdfocus/kbdback`, `gamerestore-type|<b64>` — todos
  implementados também no C#); isolamento com **motivos em fila**
  (guide/teclado/menu/shell somam; fechar um não solta o outro).
- **Guide ↔ Cursor**: `deps.cursor` derivado do ajudante
  (`rotaCursor/estadoCursor`); só manual (`manual:true`), estado
  verdadeiro com ack; Guide/teclado abertos suspendem e a seta
  some, fechar retoma no mesmo lugar. Sincronização pela contagem
  de motivos (`sincronizarOverlayCursor`) cobre Guide na home,
  janela da Guide e menus da shell.
- **Guide ↔ teclado/ajudante**: botão do meio desceu/soltou
  (`GUIDE|up/COMBO|up` novos no protocolo e no C#) alimenta o
  gesto curto/segurar ~1s/duplo; sobre app vai p/ a janela da
  Guide, na home p/ o mesmo gesto da shell (dedupe das fontes).
  PAD do ajudante (apertar **e soltar**, LT/RT/L3/R3/View novos)
  vai p/ a janela do teclado com nomes do núcleo; Y no modo
  Cursor pede o teclado (manual). Busca do YouTube focada abre o
  teclado ao vivo (foco fica no campo).
- **Shell desbloqueada**: rotas cursor/teclado saíram do
  `EM_BREVE_FASE1` e isolamento/teclado-web do padrão seguro;
  leitura de polling (sem corpo) **não** abre teclado nem solta
  cloak. Toast do Cursor corrigido p/ **B = clique direito**
  (mudança vs. 1.42.7 — João confirma no teste).
- **Bugs achados na integração e corrigidos**: C#
  `overlay|on` apagava `kbdMode` (Guide+teclado não somavam);
  CSP do `teclado.html` bloqueava o script inline da própria
  janela; confirmar teclado-web com teclado aberto não digitava.

## Prova — números reais (2026-12-19, nesta VM)

`bash testes-uso/rodar-tudo.sh fase2` → **TUDO VERDE, 324 passou,
0 falhou** (smoke Electron pulado, sem binário):

| Suíte | Resultado |
|---|---|
| Adaptador referência + cruzamento (regressão Fase 1) | 38 + 8 |
| Unitários `npm test` (Fase 1 + Guide + teclado + Cursor + 7 de integração) | **81** |
| YouTube main/tema/ícone Jogos | 10 + 24 + 16 |
| Uso 1920×1080 só cruzinha/A/B/meio: Fase 1 / Guide / teclado | 53 + 51 + 17 |
| **Jornada integrada** (`uso-fase2.mjs`): home→Guide→áreas→Cursor liga→Guide pausado→teclado digitando "oi"→YouTube trilho→B volta | **26** |

Prévias finais 1920×1080 em `fase2/previa/` (fixtures declaradas):
`integrada-01-guide.png`, `integrada-02-guide-cursor-pausado.png`,
`integrada-03-teclado.png`, `integrada-04-youtube-jogos.png`,
`icone-jogos-01-antes.png` / `02-depois.png` /
`03-jogos-focado-rosa.png` / `04-antes-depois-trilho.png`,
mais as das mãos (`mao-guide-*`, `01..07-teclado-*`).
Conferidas visualmente: Guide em pílula inferior sem faixa preta
(sobrepõe a faixa inferior da home, comportamento da 1.5.1);
teclado vidro escuro alinhado, foco brilhante; Jogos em contorno
branco no trilho.

## Limites honestos / a testar no PC do João (item a item)

1. Compilar o ajudante C# no Windows (`tools/compilar-ajudante.js`,
   csc x64) e rodar o `.exe` em caminho estável ao lado do app
   (`ajudante/StarkOSNovoAjudante.exe`); conferir `--versao`/`PRONTO`.
2. Botão do meio físico (Xbox/PS via XInput) com Game Bar/Steam
   sem reagir; curto abre/fecha, segurar ~1s home, plano B
   View+Menu. Overlay sem piscar só em jogo **borderless**;
   fullscreen exclusivo troca de modo; UAC ninguém cobre.
3. Guide sobre jogo: nada vaza p/ o jogo (HidHide de verdade),
   B fecha menu depois Guide, notícias pt-BR reais da Steam,
   rede/volume/microfone/bateria — **volume/mic/bateria e fechar
   jogo externo seguem `ajudante-nao-ligado` honesto**: nenhuma
   mão entregou CoreAudio/fecharAberto no ajudante novo (não foi
   fingido; portar do ajudante atual é o próximo passo).
4. Teclado: abrir pelo Y/clique num campo do navegador e na busca
   do YouTube, digitar busca letra a letra, B fecha sem apagar,
   Menu envia, segurar X apaga, LT troca camada, jogo borderless
   não mexe atrás e volta a mexer ao fechar, PIN/senha
   mascarados, som sem delay na TV. Emoji ao vivo depende do
   Unicode no app atrás (ABNT2 pode recusar).
5. Cursor: ligar só pela Guide, seta por cima em borderless,
   A/B clicando (**B=direito aceito por ele?**), analógico no
   ritmo, some com Guide/teclado e volta no lugar, desligar some
   de verdade e o analógico volta a ser do jogo.
6. YouTube logado: Jogos em contorno no trilho e no foco rosa,
   cruzinha por todas as abas, kill switch volta ao ícone
   original; tema igual à foto aprovada, sem marca StarkOS.
7. Watchdog: matar ajudante/main no meio do jogo sem clique
   preso nem seta escondida; Cursor não religa sozinho.
   Controle PS por HID direto não portado (só XInput).
   Anti-cheat × injeção de mouse: aviso não portado.
8. Pausa da interface: FPS do jogo com a home dormindo × acordada
   (i5-6500/RX 580). Smoke Electron real ainda não rodou.

Só depois de copiar tudo e provar no PC dele: apagar o SO, tirar
a tela de escolha, recuperar os 100 GiB — com confirmação dele na
hora. Nada disso foi feito.
