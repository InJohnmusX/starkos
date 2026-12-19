# StarkOS Novo — Fase 3 integrada (ao lado do 1.42.7)

Interface do StarkOS Sistema 1.5.1 (dashboard Xbox modernizada, sala
Fixados/Início/Biblioteca/Downloads, Stark Store, página do jogo,
selos Instalado ✓/Adquirido) rodando no Electron modernizado, ligada
aos dados reais do launcher no Windows. **Ao lado** do launcher atual
1.42.7: identidade, pasta de dados (`%APPDATA%\StarkOS Novo`) e
instância próprias; sem autostart, sem trocar o shell, sem esconder a
barra de tarefas (isso é a Fase 4). Nada publicado sem o "pode
lançar" do João.

**Fase 2 integrada**: Guide estilo PS5 (dock de 14 áreas, overlay
sobre jogo borderless, gesto do botão do meio, notícias pt-BR),
teclado estilo Xbox sobre app/jogo (digitação ao vivo pelo ajudante,
foco fica no campo atrás), Cursor **só manual** com estado
verdadeiro, ajudante nativo C# (XInput/botão do meio/digitação/
foco/watchdog) e isolamento HidHide com motivos.

**Fase 3 integrada** (quatro mãos mescladas sobre a Fase 2):

- **Cursor X**: A = clique esquerdo, **X = clique direito**, B =
  voltar (Alt+←) — mapa do 1.42.7 mantido pelo João em 2026-12-19.
  Nenhum texto anuncia "B clique direito".
- **Navegador** próprio estilo Xbox: cursor circular com
  magnetismo, cruzinha espacial, abas/favoritos/histórico (View,
  LB/RB), X contexto, Y endereço+teclado StarkOS, Menu, barra que
  some sozinha, vídeo tela cheia LT/RT ±10s e A pausa, tema escuro,
  bloqueador agressivo de anúncio/popup, Start baixa foto/vídeo
  p/ Galeria e pode virar plano de fundo.
- **Snap/PiP + YouTube**: busca devolve lista p/ escolher (filtro
  estreia/só-membros, só incorporável), cartão flutuante 25vw,
  L3 dividida 75/25, LB+RB fecha, notícias ao vivo da região —
  escolher vídeo **nunca abre o app YouTube** (embed no cartão; a
  busca universal de vídeos usa o mesmo Snap). YouTube igual à foto
  aprovada, **sem marca StarkOS**, **todas as abas reais**, ícone
  Jogos em contorno, B curto volta/B segurado sai.
- **Perfil + Ajustes + Galeria**: conta local StarkOS separada da
  Steam (recentes com capa, B volta p/ Ajustes, sem conquistas),
  Ajustes enxutos roláveis (Atualização no topo, sem item YouTube,
  acesso remoto só estado em Ajustes), Galeria com Start
  baixar/plano de fundo/remover p/ lixeira recuperável, backup de
  saves, armazenamento. O Start do Navegador baixa **pela**
  `/api/galeria` (`acao:'baixar'`) — uma Galeria só.

Teclado da Fase 2 intocado (arquivos idênticos byte a byte).
Volume/microfone/bateria do controle e fechar jogo externo seguem
`ajudante-nao-ligado` honesto. Acesso remoto não liga nesta fase
(decisão de segurança do João pendente). "Atualizar agora" só com
publicação real (updater é fase seguinte).

## Estrutura

| Pasta/arquivo | O que é |
|---|---|
| `src/main.js` | Processo principal: janela, IPC `stark-novo:api`, protocolo `stark-novo://recurso`, YouTube, Navegador, Guide/teclado/Cursor |
| `src/preload.js` | Ponte mínima `window.starkNovo` (`api`, `urlRecurso`, `capacidades`) |
| `src/adapter.js` | Rotas `/api/...` da shell → dados reais (scan/loja/fila/conta/clima/YouTube/Snap/Galeria/Navegador) |
| `src/scan.js` `store.js` `downloads.js` `estado.js` `clima.js` `selos.js` | Scan Steam/Epic/UWP/atalhos/emuladores, Stark Store, fila, estado local, clima, selos com prova |
| `src/recursos.js` | Protocolo de recursos com allowlist (imagem/vídeo local permitidos, arte só `*.steamstatic.com`, sem path traversal) |
| `src/youtube-main.js` `youtube-preload.js` `youtube-tema.css` | YouTube TV: janela, controle→setas/Enter/Voltar, tema foto aprovada, diagnóstico |
| `src/snap.js` | Snap/PiP: busca/oEmbed/filtro estreia-membros/notícias da região/espelho do PiP |
| `src/navegador-*.js` + `renderer/navegador.*` | Navegador Xbox: núcleo puro, guest, main (sessão/bloqueador/downloads), casca |
| `src/galeria.js` | Galeria/plano de fundo/backup de saves/armazenamento/acesso remoto (estado) |
| `src/guide.js` `guide-main.js` | Guide PS5: gesto do meio (duplo = foco PiP), notícias pt-BR, sistema, janela overlay |
| `src/teclado-main.js` `teclado-preload.js` + `renderer/teclado-*` | Teclado Xbox: janela não-focável, isolamento com motivos, digitação ao vivo |
| `src/cursor-core.js` `ajudante-main.js` `ajudante-protocolo.js` `cursor.html` | Cursor manual (A/X/B) + gerente do ajudante + lista fechada de comandos |
| `ajudante/StarkOSNovoAjudante.cs` + `tools/compilar-ajudante.js` | Ajudante nativo (compila com o csc do Windows p/ `ajudante/*.exe` estável) |
| `src/hidhide-main.js` | Isolamento do controle reaproveitado do launcher atual, como está |
| `renderer/index.html` | Shell 1.5.1 adaptada (assets ao lado: logo/abertura/stark-store) |
| `tests/` | Unitários + integração (`npm test`) |
| `testes-uso/` | Suíte de uso headless (`./testes-uso/rodar-tudo.sh fase3`) |
| `previa/` | Screenshots 1920×1080 com fixtures declaradas (não é o PC do João) |

Assets binários (`renderer/*.png|jpg|mp4`) ficam fora do repositório
(só texto/código vai p/ revisão); copiar de `assets/` do sistema
1.5.1 ao lado do `renderer/index.html` antes de empacotar. Sem eles a
abertura cai no failsafe e o logo some, sem travar.

## Rodar / testar

```bash
npm install        # Electron 45.8.2 (dev)
npm start          # abre ao lado do launcher atual
npm run check      # sintaxe
npm test           # 124 testes (Fases 1+2+3 + integração cruzada)
./testes-uso/rodar-tudo.sh fase3
# 38+8 regressão Fase 1 + 124 unitários + Cursor A/X/B 31
# + YouTube 10+24+16 + uso 53+51+17+26 (Fases 1/2)
# + Snap/YouTube 23 + Navegador 52 + Perfil/Ajustes/Galeria 42
# = 515 passou, 0 falhou (smoke Electron se houver binário)
```

## Limites honestos desta fase

- Download Steam é pedido à própria Steam (`steam://install`) com
  progresso real pelo manifest; a Steam pode pedir confirmação —
  download 100% escondido ainda não é promessa desta fase.
- Fechar jogo externo de verdade, foto ao vivo, volume/microfone/
  bateria: interface pronta na Guide, ajudante novo ainda não
  entrega (honesto, sem fingir).
- Conta StarkOS é local neste PC (sem nuvem); vínculo Steam não é
  fingido. Selos só com prova de instalação/posse no scan.
- Prova aqui é headless/fixture; o teste que vale é no PC do João,
  com o controle na mão, item a item — lista no
  `RELATORIO-INTEGRACAO.md`.
