# StarkOS Novo — Fase 2 integrada (casca + Guide/teclado/Cursor, ao lado do 1.42.7)

Interface do StarkOS Sistema 1.5.1 (dashboard Xbox modernizada, sala
Fixados/Início/Biblioteca/Downloads, Stark Store, página do jogo,
selos Instalado ✓/Adquirido) rodando no Electron modernizado, ligada
aos dados reais do launcher no Windows. **Ao lado** do launcher atual
1.42.7: identidade, pasta de dados (`%APPDATA%\StarkOS Novo`) e
instância próprias; sem autostart, sem trocar o shell, sem esconder a
barra de tarefas. Nada publicado sem o "pode lançar" do João.

YouTube TV com cara StarkOS está ligado (tema por tags reais
`ytlr-*` + `:focus`, ícone da aba Jogos em contorno, kill switch em
Ajustes > YouTube, diagnóstico honesto, sem marca StarkOS dentro do
YouTube). **Fase 2 integrada**: Guide estilo PS5 (dock de 14 áreas,
overlay sobre jogo borderless, gesto do botão do meio, notícias
pt-BR), teclado estilo Xbox sobre app/jogo (digitação ao vivo pelo
ajudante, foco fica no campo atrás), Cursor **só manual** com
estado verdadeiro (ack do ajudante; some com Guide/teclado),
ajudante nativo C# (XInput/botão do meio/digitação/foco/watchdog) e
isolamento HidHide com motivos (reaproveitado do launcher atual).
Navegador/Snap/PiP/galeria/Ajustes completos são Fase 3 — respondem
"em breve nesta fase", sem sucesso fingido. Volume/microfone/
bateria do controle e fechar jogo externo seguem
`ajudante-nao-ligado` honesto nesta integração.

## Estrutura

| Pasta/arquivo | O que é |
|---|---|
| `src/main.js` | Processo principal: janela, IPC `stark-novo:api`, protocolo `stark-novo://recurso`, YouTube |
| `src/preload.js` | Ponte mínima `window.starkNovo` (`api`, `urlRecurso`, `capacidades`) |
| `src/adapter.js` | Rotas `/api/...` da shell → dados reais (scan/loja/fila/conta/clima/YouTube) |
| `src/scan.js` `store.js` `downloads.js` `estado.js` `clima.js` `selos.js` | Scan Steam/Epic/UWP/atalhos/emuladores, Stark Store, fila, estado local, clima, selos com prova |
| `src/recursos.js` | Protocolo de recursos com allowlist (imagem local permitida, arte só `*.steamstatic.com`, sem path traversal) |
| `src/youtube-main.js` `youtube-preload.js` `youtube-tema.css` | YouTube TV: janela, controle→setas/Enter/Voltar, tema, diagnóstico |
| `src/guide.js` `guide-main.js` | Guide PS5: gesto do meio, notícias pt-BR, sistema (rede/energia), janela overlay |
| `src/teclado-main.js` `teclado-preload.js` + `renderer/teclado-*` | Teclado Xbox: janela não-focável, isolamento com motivos, digitação ao vivo |
| `src/cursor-core.js` `ajudante-main.js` `ajudante-protocolo.js` `cursor.html` | Cursor manual + gerente do ajudante + lista fechada de comandos |
| `ajudante/StarkOSNovoAjudante.cs` + `tools/compilar-ajudante.js` | Ajudante nativo (compila com o csc do Windows p/ `ajudante/*.exe` estável) |
| `src/hidhide-main.js` | Isolamento do controle reaproveitado do launcher atual, como está |
| `renderer/index.html` | Shell 1.5.1 adaptada (assets ao lado: logo/abertura/stark-store) |
| `tests/` | Unitários + integração (`npm test`) |
| `testes-uso/` | Suíte de uso headless (`./testes-uso/rodar-tudo.sh fase1`) |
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
npm test           # 81 testes (Fase 1 + Guide + teclado + Cursor + integração)
./testes-uso/rodar-tudo.sh fase2
# 38+8 + 81 + YouTube 10+24+16 + uso 53+51+17 + jornada integrada 26
# = 324 passou, 0 falhou (smoke Electron se houver binário)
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
