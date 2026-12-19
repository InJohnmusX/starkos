# Relatório de integração — Fase 1 do launcher novo StarkOS

Data: 2026-12-19 (noite). App montado em
`~/workspace/starkos-launcher-novo/fase1/` — **StarkOS Novo 0.1.0**,
ao lado do launcher 1.42.7. Nada publicado, nada instalado no PC do
João (PC desligado, não tocado), SO/dual boot **não** apagado,
1.42.7 intacto.

## O que entrou (das quatro mãos)

- **mão-shell** — renderer 1.5.1 (dashboard Xbox modernizada) em
  `renderer/index.html`, ponte `window.starkNovo.api` + `urlRecurso`.
  Ajustes mínimos da integração: YouTube não diz mais "em breve"
  (está ligado), busca do YouTube chama o launch real, promessa de
  H.264 removida (motor não ligado nesta fase), texto "baixando do
  Flathub" → "baixando…", backup/descompactar/desinstalar na tabela
  "em breve" (Fase 2/3). **Sem "Steam (Proton)" em texto de tela**
  (grep confirma; restam só comentários/filtro técnico).
- **mão-main** — Electron 45.8.2, main/preload, adaptador de rotas,
  scan Steam/Epic/UWP/atalhos/emuladores, Stark Store, fila de
  downloads, selos só com prova. Caminho do renderer corrigido
  (`../renderer/index.html`; antes procurava `../mao-shell/index.html`).
- **mão-youtube** (adiantado com autorização do João) — ligado de
  verdade: `app:youtube` abre a janela TV, tema por tags reais
  `ytlr-*` + `:focus`, `/api/youtube-diag` devolve o diagnóstico real,
  kill switch de Ajustes > YouTube chama `definirTema` na hora e é
  reaplicado na abertura. Sem o módulo, a rota recusa honesto
  (`fase1-nao-ligado`) — nunca sucesso fingido.
- **mão-testes** — suíte adaptada p/ a fase1 em `testes-uso/`
  (adaptador de referência, cruzamento contra o `src/` integrado,
  fixtures) + uso integrado novo + smoke Electron novo.
- **Assets** ao lado do renderer: `logo-oficial-transparente.png`,
  `abertura-oficial.mp4/.png`, `stark-store.jpg` (copiados do sistema
  1.5.1; binários fora do repositório).

## Protocolo de recursos (`src/recursos.js`, novo)

`window.starkNovo.urlRecurso(rota)` → `stark-novo://recurso<rota>`,
scheme privilegiado registrado antes do ready. Allowlist fechada:

- `/api/imagem?path=` — só extensão de imagem, caminho absoluto,
  `realpath` dentro de raiz permitida (userData, renderer, home,
  ProgramData, ProgramFiles), arquivo regular, teto 25 MB. Traversal,
  caminho relativo, não-imagem e symlink p/ fora: **404**.
- `/api/loja/arte?u=` — só HTTPS em `*.steamstatic.com`, sem
  credencial, sem redirect, resposta precisa ser `image/*`, teto
  25 MB. Não é proxy aberto.
- `/api/ao-vivo.png` e `/api/guide-fundo.png` — sem foto ao vivo na
  Fase 1: **404 honesto**, a shell cai p/ a capa.

## Divergências shell ↔ adaptador resolvidas (com prova)

- Dashboard no vocabulário da shell (`tipo`, `plataforma`, `appid`,
  `capa_vertical`, `caminho: steam:<id>`); `apps_biblioteca` só com
  prova (YouTube sempre — é do próprio app; Steam/emuladores só se
  existirem no scan; Navegador/Arquivos fora, Fase 3).
- `pins_info`, `armazenamento` (`destino: windows`), conta com
  totais reais; home-extras (`saudacao` objeto, clima, espaço livre).
- Loja: `fotos`, `controle: completo|parcial|sem`, `tamanho_texto`,
  trailers MP4/WebM (HLS fora), busca com `unificados` reais, fontes
  com `estado` honesto (GOG/Amazon indisponível nesta fase).
- Compras provadas viram objetos `{item_id, estado, nome, loja}`;
  downloads com `fonte_id/rotulo_fonte/posicao_fila/codigo_erro`.
- **Bug achado e corrigido no uso:** manifest Steam sem bytes é
  posse aguardando, não "Baixando 0%" (selo e ação do adquirido).
- **Bug achado na foto e corrigido:** `dashboard.downloads` é a lista
  de compactados da shell, não a fila — repetir a fila virava
  "Arquivos para instalar · NaN MB". Agora vazio honesto
  (descompactar é fase seguinte) + teste travando.
- Rotas implementadas: `abrir-steam/abrir-fonte/abrir-app` (jogar só
  instalado provado; comprar abre a loja dona; baixar recusa
  `use-fila`), `ao-vivo` honesto sem quadro, `som` recusa local,
  `interface` reinicia a janela, trailer-YouTube/cache não-ligado.

## Prova — números reais (2026-12-19, `./testes-uso/rodar-tudo.sh fase1`)

| Suíte | Resultado |
|---|---|
| Adaptador de referência (mão-testes) | **38 passou, 0 falhou** |
| Cruzamento fixtures × parsers/selos do `src/` integrado | **8 passou, 0 falhou** |
| Unitários mão-main (8) + integração (12) — `npm test` | **20 passou, 0 falhou** |
| YouTube main/preload + tema na fixture Leanback | **10 + 20 passou, 0 falhou** |
| Uso headless integrado (renderer + adaptador reais, fixtures declaradas, só cruzinha/A/B/LB/RB, 1920×1080) | **53 passou, 0 falhou** |
| Smoke Electron 45.8.2 real (Xvfb): janela, IPC, protocolo, abertura | **9 passou, 0 falhou** |
| **Total** | **158 passou, 0 falhou** |

Uso integrado cobre: home → sala 4 abas → Biblioteca (adquiridos) →
Downloads (42%/pausado, sem NaN) → Fixados com YouTube → loja →
página do jogo não adquirido (Comprar) → fotos → B volta → adquirido
(Baixar escondido) → instalado (Jogar) → B volta sem prender; selos,
foco visível e nada cortado em 1920×1080 conferidos por medição e
pelas fotos. Primeira rodada foi 49/3 — as 3 falhas viraram correção
(manifest sem bytes) ou expectativa certa da Biblioteca, registradas
acima; nada escondido.

Prévias em `previa/` (fixtures declaradas, **não** é o PC do João):
`01-home.png`, `02-sala-biblioteca.png`, `03-downloads.png`,
`04-loja.png`, `05-pagina-do-jogo.png`,
`06-youtube-sem-tema.png`, `07-youtube-com-tema.png` (fixture
Leanback, não YouTube logado), `08-electron-home.png` (abertura no
Electron real). Capas roxas = arte fixture sem rede; no PC vêm da
Steam. "64 MB livres" na home é o disco desta VM de teste.

## Limites honestos

- Prova é Linux/headless/fixture. **Não** provado: Windows real,
  scan da Steam/Epic do João, download escondido de verdade (a Steam
  pode pedir confirmação — `steam://install`), abrir jogo, controle
  físico, RX 580/1080p real, YouTube logado com vídeo real.
- Fase 2 (Guide/teclado/Cursor/HidHide/isolamento/fechar jogo) e
  Fase 3 (navegador/Snap/PiP/galeria/Ajustes completos/backup/
  descompactar/desinstalar) continuam "em breve"/não-ligado honesto.
- Foto ao vivo sem quadro nesta fase; trailer só MP4 da Steam;
  H.264 forçado não ligado e sem promessa na tela; conta StarkOS
  local, sem nuvem e sem vínculo Steam fingido.

## A testar no PC do João (item a item, com ele)

1. Instalar ao lado do 1.42.7 e abrir: abertura, sala, cruzinha em
   todas as telas, foco visível, nada cortado em 1080p.
2. Jogos/apps reais dele aparecem (Steam/Epic/atalhos/emuladores),
   capas reais, selos certos (instalado/adquirido/desconhecido).
3. Stark Store: catálogo BR, preços, página do jogo, fotos, trailer.
4. Baixar um jogo adquirido: fila com progresso em Downloads; a
   Steam pede confirmação ou baixa escondido?
5. Jogar um instalado pela página e pela home; B/Guide voltam sem
   prender (Guide completo é Fase 2 — conferir o que já dá).
6. YouTube: abre, login dele, tema rosa no foco real, busca,
   vídeo liso, B segurado sai, kill switch em Ajustes.
7. Conta StarkOS local: criar/entrar, fixar em Fixados, recentes.
8. Fechar o StarkOS Novo e confirmar o 1.42.7 intacto como oficial.

Só depois de copiar tudo e provar no PC dele: apagar o sistema,
tirar a tela de escolha, recuperar os 100 GiB — com confirmação
dele na hora. Nada disso foi feito.

## Repositório (feito, via conector GitHub)

O worktree local indicado foi sinalizado por checagem de segurança
e não foi usado (sem git dentro dele); a rota foi o conector GitHub
oficial, com aprovação nos cartões de escrita.

- Ramo **`launcher-novo-fase1`** a partir da main `0f851b1`, commit
  **`73395324e12b27b806f04361bc79680c02983a59`**: 40 arquivos só de
  texto/código em `launcher-novo/fase1/` (sem `node_modules`, sem
  binário/asset/prévia, sem chave).
- Recado no `RECADOS.md` da **main**, commit
  **`7405429cf790fb4f8f8ff3a87dc33fcc820fb71a`**: Fase 1 pronta p/
  revisão do Claude + YouTube adiantado + o que segue "a testar".
- Nenhuma release publicada.

## Correção YouTube — igual à foto aprovada, sem marca (2026-12-19 18:49–18:50)

João reprovou a prévia 07 anterior: fundo roxo escuro sólido, menu
largo de pílulas rotuladas, cartões em caixa de vidro, selinho rosa
STARKOS embaixo, sem vídeo de fundo nem controles do player — nada a
ver com a foto aprovada
(`starkos-youtube-fundo-preto/previa/05-youtube-cara-starkos.png`).

Correção em `src/youtube-tema.css` (+ diagnóstico em
`src/youtube-main.js`, fixture/testes em `testes-uso/`):
- Fundo transparente: o vídeo em tela cheia aparece, só o véu
  diagonal rosa/roxo da foto sobre o contêiner de fundo.
- Trilho lateral de vidro fino, entradas sem caixa (só ícone);
  foco no trilho = quadrado arredondado rosa (raio 22).
- Busca em pílula de vidro; título sem caixa/fundo preto (sombra);
  capas soltas arredondadas, sem caixa de vidro atrás.
- Foco = botão Assistir da foto: gradiente rosa→vermelho, anel
  branco, brilho; progresso rosa→vermelho.
- **Sem nome/marca StarkOS dentro do YouTube** (pedido dele):
  nenhum ::before/::after, nenhum elemento nosso na página.
  Diagnóstico honesto não exige mais marca; prova = gradiente
  computado no foco/véu + contagem real de alvos ytlr-*.

Desempenho (provado aqui, headless, fixture com tags reais):
CSS de 7.326 bytes, sem animação, sem MutationObserver; quadro
médio 16,67 ms (~60 fps) com tema; 200 recálculos de estilo em
todos os alvos em ~8 ms. Polling de 30 ms existente é do controle
(padrão provado do launcher atual), não do tema.
Só o PC do João prova: vídeo real rodando liso na RX 580, YouTube
logado, foco rosa na tela dele, sem delay no controle físico.

Prévias: `previa/07-youtube-com-tema.png` (nova, mesma composição
da aprovada) e `previa/09-youtube-comparacao-aprovada-vs-nova.png`
(aprovada em cima, nova embaixo). Diferenças restantes honestas:
sem logo/marca (pedido dele), trilho com 11 ícones reais (foto
tinha 7), só o elemento focado fica rosa (foto mock pintava dois),
3 capas da sonda real (foto tinha 4).
