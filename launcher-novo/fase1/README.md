# StarkOS Novo — Fase 1 integrada (casca nova ao lado do 1.42.7)

Interface do StarkOS Sistema 1.5.1 (dashboard Xbox modernizada, sala
Fixados/Início/Biblioteca/Downloads, Stark Store, página do jogo,
selos Instalado ✓/Adquirido) rodando no Electron modernizado, ligada
aos dados reais do launcher no Windows. **Ao lado** do launcher atual
1.42.7: identidade, pasta de dados (`%APPDATA%\StarkOS Novo`) e
instância próprias; sem autostart, sem trocar o shell, sem esconder a
barra de tarefas. Nada publicado sem o "pode lançar" do João.

YouTube TV com cara StarkOS foi **adiantado** pelo João e está ligado
(tema por tags reais `ytlr-*` + `:focus`, kill switch em Ajustes >
YouTube, diagnóstico honesto). Guide/teclado/Cursor/HidHide são
Fase 2; navegador/Snap/PiP/galeria/Ajustes completos são Fase 3 —
essas entradas respondem "em breve nesta fase", sem sucesso fingido.

## Estrutura

| Pasta/arquivo | O que é |
|---|---|
| `src/main.js` | Processo principal: janela, IPC `stark-novo:api`, protocolo `stark-novo://recurso`, YouTube |
| `src/preload.js` | Ponte mínima `window.starkNovo` (`api`, `urlRecurso`, `capacidades`) |
| `src/adapter.js` | Rotas `/api/...` da shell → dados reais (scan/loja/fila/conta/clima/YouTube) |
| `src/scan.js` `store.js` `downloads.js` `estado.js` `clima.js` `selos.js` | Scan Steam/Epic/UWP/atalhos/emuladores, Stark Store, fila, estado local, clima, selos com prova |
| `src/recursos.js` | Protocolo de recursos com allowlist (imagem local permitida, arte só `*.steamstatic.com`, sem path traversal) |
| `src/youtube-main.js` `youtube-preload.js` `youtube-tema.css` | YouTube TV: janela, controle→setas/Enter/Voltar, tema, diagnóstico |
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
npm test           # 20 testes (adaptador + integração)
./testes-uso/rodar-tudo.sh fase1
# adaptador referência 38 + cruzamento 8 + npm test 20 +
# YouTube 10+20 + uso headless 53 + smoke Electron 9 (se houver binário)
```

## Limites honestos desta fase

- Download Steam é pedido à própria Steam (`steam://install`) com
  progresso real pelo manifest; a Steam pode pedir confirmação —
  download 100% escondido ainda não é promessa desta fase.
- Fechar jogo de verdade, foto ao vivo, Guide/teclado/Cursor e
  isolamento do controle são Fase 2 (ajudante/HidHide).
- Conta StarkOS é local neste PC (sem nuvem); vínculo Steam não é
  fingido. Selos só com prova de instalação/posse no scan.
- Prova aqui é headless/fixture; o teste que vale é no PC do João,
  com o controle na mão, item a item — lista no
  `RELATORIO-INTEGRACAO.md`.
