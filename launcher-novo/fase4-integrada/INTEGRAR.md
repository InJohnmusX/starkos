# Fase 4: como ligar no launcher (para a Muse)

Eu não mexi em nenhum arquivo da Fase 2 nem da 3. Ficam com você, na integração, as chamadas abaixo, que vão no `main.js` e no `package.json`. Os nomes são os da Fase 2 (`win` é a home).

## 1. Subir, depois que a home existir

```js
const { InvisivelMain } = require('./invisivel-main');
const { spawn: spawnFilho } = require('child_process');
const exeInvisivel = app.isPackaged
  ? path.join(process.resourcesPath, 'build-helper', 'StarkOSInvisivel.exe')
  : path.join(__dirname, '..', 'build-helper', 'StarkOSInvisivel.exe');
const hwnd = win.getNativeWindowHandle();
invisivel = new InvisivelMain({
  spawn: (exe, args) => spawnFilho(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }),
  exe: exeInvisivel,
  pidLauncher: process.pid,
  hwndCasa: (hwnd.length >= 8 ? hwnd.readBigUInt64LE(0) : BigInt(hwnd.readUInt32LE(0))).toString(),
  pastaEstado: app.getPath('userData'),
  meusPids: [process.pid],
  log,
  aoEvento: ev => { /* ver item 4 */ },
});
invisivel.iniciar();
```

## 2. Abrir app ou jogo

- **Pela Steam, Epic ou outra loja**, quando o jogo abre por outro processo: `invisivel.esperarApp(90, 'jogo')` logo antes de chamar a loja. A janela da própria loja ("Iniciando...", atualização, DirectX) não vira o jogo.
- **Executável aberto direto pelo StarkOS:** `invisivel.abrirApp(filho.pid, 'jogo')`, ou `'app'` para um app (Spotify, Discord, navegador externo), que vai para tela cheia sem borda.
  - Jogo nunca tem o estilo da janela mexido: ele só vem para a frente.

## 3. Home com o jogo aberto, fechar e atualizar

- **Ir para a home pela Guide com o jogo aberto:** não chame nada. O ajudante não briga com janela do StarkOS, e com o jogo vivo o Win+D devolve o jogo.
- **O StarkOS fechou o jogo ou o app:** `invisivel.voltar()`.
- **Antes de `app.relaunch()` ou de instalar uma atualização:** `invisivel.atualizar(60)` e depois sair. O ajudante novo, do launcher novo, herda os originais; se ninguém assumir em 60 s, o Windows volta ao normal.
- **"Voltar pro Windows" nos Ajustes e no `before-quit` normal:** `invisivel.parar()`.
- **Atalho e modo "Windows normal" e o vigia, quando o launcher não está mandando:** rodar `StarkOSInvisivel.exe --restaurar <userData>`, que é inofensivo se não houver nada para devolver.

## 4. Eventos (`aoEvento`)

| Evento | O que fazer |
|---|---|
| `fechou` | Home volta: `win.show()`. O ajudante já trouxe para a frente, mas o Electron precisa saber que a janela está visível; é o `retomarInterface` da Fase 2. |
| `foco` com `quem: 'casa'` | `win.show()`, se ela estava escondida pelo `pausarInterface`. |
| `app` | A janela do jogo ou app foi adotada. Serve para o Snap e o Quick Resume da Fase 3. |
| `aviso` com `qual: 'uac'` | Tela de permissão na frente. O controle só clica nela com o Cursor; o StarkOS não puxa nada por cima. |
| `frente-estranha` | Só log: uma janela pulou atrás depois de fechar e foi minimizada. |
| `desistiu` | 5 quedas em 1 h: o Windows voltou ao normal. Aviso calmo na home. |
| `estado` com `foco: 'falhou'` | O Assistente de foco não mudou nesse Windows. Os avisos seguem segurados só pelo ToastEnabled, como no 1.42.7. |

## 5. `package.json`

- Em `build.files`, acrescentar `ajudante/StarkOSInvisivel.cs`. Em `extraResources`, `build-helper/StarkOSInvisivel.exe`, que é compilado na publicação por `node tools/compilar-invisivel.js`.
- Em `check`, acrescentar `node --check src/invisivel-main.js && node --check src/invisivel-protocolo.js`.
- O HidHide **não** precisa liberar este exe, porque ele não lê o controle.

## Convivência com a Fase 2

O `StarkOSNovoAjudante` continua dono do controle, do `front|` e do `FRENTE|`. Este ajudante não lê o controle nem mexe no cloak.

Os dois trazem janela para a frente em casos diferentes:

- **Fase 2:** só quando o main pede.
- **Este:** só quando a área de trabalho ou a barra aparece, quando o app abre ou fecha, e quando uma janela estranha surge até 3 s depois de fechar.
