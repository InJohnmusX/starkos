# StarkOS Novo — instalar / desinstalar (ao lado do launcher atual)

Scripts para testar o launcher novo no PC do João **sem tocar** no launcher
atual 1.42.7. Nada aqui publica, apaga o sistema em dual boot ou mexe no GRUB.

| | Novo (estes scripts) | Atual (intacto) |
|---|---|---|
| Programa | `%LOCALAPPDATA%\Programs\StarkOS Novo` | `%LOCALAPPDATA%\Programs\StarkOS` |
| Dados | `%APPDATA%\StarkOS Novo` | `%APPDATA%\StarkOS` |
| Atalho | `StarkOS Novo` | `StarkOS` |

## Instalar

Pré-requisito: a pasta do app (`fase4\integrada`, com `package.json`
`name=starkos-novo`) precisa ter um Electron utilizável, nesta ordem:

1. `dist\win-unpacked\StarkOS Novo.exe` — `npx electron-builder --win dir`;
2. ou `node_modules\electron\dist\electron.exe` + o código-fonte
   (o script monta `resources\app` com `package.json`, `src\`, `renderer\`,
   `ajudante\*.cs`);
3. ou o instalador NSIS `dist\StarkOS-Novo-Instalador-*.exe`
   (`npx electron-builder --win nsis`), só se rodar com `-PermitirNsis`.

Sem nenhum dos três, o script para com erro claro e não instala nada.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Instalar-StarkOS-Novo.ps1
# só conferir fonte/Electron/csc/destino, sem escrever nada:
powershell -NoProfile -ExecutionPolicy Bypass -File .\Instalar-StarkOS-Novo.ps1 -SomenteConferir
```

O que ele faz:

- confere que a fonte é mesmo o StarkOS Novo e que o destino é só a pasta
  `StarkOS Novo` (recusa destino na pasta/dados do atual; recusa pasta
  existente que não pareça ser do Novo);
- monta tudo numa pasta temporária irmã e só troca pela pasta final quando
  está pronto — rodar de novo atualiza só o Novo, e se falhar no meio a
  instalação anterior continua no lugar (com volta automática na troca);
- compila os dois ajudantes C# com o `csc` do .NET Framework que já vem no
  Windows (mesma lógica de `tools\compilar-ajudante.js` /
  `compilar-invisivel.js`) e confere `--versao` dos dois;
- põe os ajudantes em `ajudante\` ao lado do `.exe` (é onde o `main.js`
  procura) **e** cópias em `resources\ajudante\` /
  `resources\build-helper\` (lugares do `extraResources` do `package.json` —
  hoje os dois lados divergem; o script cobre os dois);
- copia `Desinstalar-StarkOS-Novo.ps1` e este README para dentro da pasta do
  app, grava `instalacao-starkos-novo.json` e cria atalho `StarkOS Novo` na
  área de trabalho e no menu Iniciar;
- se o Novo estiver aberto, fecha só ele (restaurando o Windows antes de
  encerrar o ajudante invisível).

O que ele **não** faz: não cria autostart, não troca o shell do Windows, não
mexe em boot/GRUB/dual boot, não sobrescreve nem lê os dados do launcher
atual, não baixa nada.

Limite honesto: no modo 2 (Electron + fonte) o `.exe` é o Electron renomeado,
então o ícone é o do Electron até existir um `.ico`/empacotamento oficial.

## Desinstalar

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Desinstalar-StarkOS-Novo.ps1
# sem perguntas, mantendo os dados:
powershell -NoProfile -ExecutionPolicy Bypass -File .\Desinstalar-StarkOS-Novo.ps1 -Sim -ManterDados
# só mostrar o que faria:
powershell -NoProfile -ExecutionPolicy Bypass -File .\Desinstalar-StarkOS-Novo.ps1 -SomenteConferir
```

O que ele faz, nesta ordem:

1. fecha só os processos do StarkOS Novo e dos ajudantes novos
   (`StarkOSNovoAjudante`, `StarkOSInvisivel`) — nunca `StarkOS.exe` /
   `StarkOSAjudante.exe` do atual;
2. restaura o Windows invisível (`StarkOSInvisivel.exe --restaurar <dados>`);
3. se houver `uac-original.txt` nos dados, restaura o UAC
   (`--uac-restaurar`, elevado — o Windows pede Sim/Não uma vez). O valor
   original só some depois de restaurado; se falhar ou o Sim/Não for
   recusado, o script **para sem apagar** programa nem dados, para tentar de
   novo (`-IgnorarFalhaRestaurar` existe, mas não é o recomendado);
4. remove os atalhos `StarkOS Novo` (só se apontarem para a pasta do Novo),
   a entrada de desinstalação do NSIS do Novo (se a instalação foi por NSIS)
   e a pasta `%LOCALAPPDATA%\Programs\StarkOS Novo`;
5. pergunta se apaga os dados `%APPDATA%\StarkOS Novo` — **padrão: manter**
   (`-ApagarDados` / `-ManterDados` pulam a pergunta).

O que ele **não** faz: não toca no launcher atual nem nos dados dele, não
mexe em autostart/shell (o instalador nem cria) nem em boot/GRUB.

## Estado

Preparado na VM, **ainda não testado no PC do João** (PC desligado na hora da
preparação). Primeiro uso sugerido: `-SomenteConferir` nos dois scripts,
depois instalar, abrir pelo atalho e só então considerar provado.
Logs: `%TEMP%\StarkOS-Novo-instalacao.log` e
`%TEMP%\StarkOS-Novo-desinstalacao.log`.
