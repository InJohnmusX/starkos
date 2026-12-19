# Como testei (só texto: nada aqui é para executar)

Ambiente: os arquivos do pacote `sistema-v1.4.7` (sem patch = "1.4.7") e os mesmos com o patch ("patch"), backend rodando localmente numa pasta de usuário de mentira, e a shell aberta num Chromium sem tela (Playwright). Os scripts ficaram só comigo; abaixo, o que cada teste fez e o resultado copiado da saída.

## Instância única (Discord)
Montagem: um `flatpak` de mentira no PATH que guarda o pid de cada app em `/tmp/fpk/<id>`; `flatpak run ID` sai com 0 se o app já está vivo (como o de verdade), `flatpak ps` lista pid e id, `flatpak kill ID` mata.
Passos: (1) Discord aberto por fora do StarkOS; (2) `_tentar_lancar("loja:com.discordapp.Discord", ["flatpak","run","--user","com.discordapp.Discord"], ...)`; (3) `fechar_app_externo_detalhe(app="loja:com.discordapp.Discord")`.

1.4.7:
```
abrir de novo -> {'ok': True, 'app': 'loja:com.discordapp.Discord', 'ja_aberto': True}
no registro: {}
frente: None
fechar -> {'ok': False, 'fechados': [], 'falhos': [], 'erro': 'Nenhum app aberto para fechar.'}
flatpak ps depois: ['1344 com.discordapp.Discord']
```
patch:
```
starkos: ADOTA-UNICA loja:com.discordapp.Discord pid=1366
abrir de novo -> {'ok': True, 'app': 'loja:com.discordapp.Discord', 'ja_aberto': True}
no registro: {'loja:com.discordapp.Discord': 1366}
frente: loja:com.discordapp.Discord
starkos: FECHAR-UNICA com.discordapp.Discord ainda vivo apos fechar a arvore; flatpak kill
fechar -> {'ok': True, 'fechados': ['loja:com.discordapp.Discord'], 'falhos': [], 'erro': ''} 1.1s
flatpak ps depois: []
```

## Arquivos
Pasta de mentira: `Jogos/PS2/God of War.iso`, `Jogos/setup.exe`, `Imagens/foto.png`, `Compartilhada/ROMs/mario.sfc`, `notas.txt`, `coisa.zip`, `.oculto/`, um link quebrado.
- `POST /api/arquivos/listar {}` -> pastas primeiro, oculto e link quebrado fora, `pai` vazio na raiz.
- `{"caminho":"/etc"}` e `{"caminho":"<home>/../../"}` -> voltam para a pasta do usuário (não saem das raízes).
- `POST /api/launch {"app":"arquivos"}` -> `{"ok": true, "tela": "arquivos"}`.
- Na shell, `lancar("arquivos")` e seleção pela lista:
```
raiz:  ['📁 Compartilhada', '📁 Imagens', '📁 Jogos', '🗜 coisa.zip', '📄 notas.txt', 'Fechar']
Jogos: ['⬆ Voltar uma pasta', '📁 PS2', '🪟 setup.exe', 'Fechar']   (sub: "Jogos · A abre · B volta uma pasta")
PS2:   ['⬆ Voltar uma pasta', '🎮 God of War.iso', 'Fechar']
B -> Jogos, B -> raiz, B na raiz -> lista fechada (overlay = null)
foto.png -> tela cheia (overlay = midia); B -> volta para a lista de Imagens
erros de script: nenhum
```

## Selo de acesso remoto
`acesso_remoto_estado` trocado por um que responde "conectado" ou "desligado".
```
conectado: selo on: true   itens focáveis dentro do selo: 0   Guide (só pelo hash acesso=1, com o pedido à API segurado): true
desligado: selo on: false                                      Guide (acesso=0): false
```
Fotos: home = selo embaixo à esquerda, abaixo da barra de informações; Guide = embaixo à direita, fora do painel.

## Guide sem cinza/preto
Foto de "jogo" de mentira (listras e um círculo vermelho) como `guide-fundo.img`, um app registrado na frente, CPU 6x mais lenta, o pedido de `/api/guide-fundo.png` atrasado 700 ms. Quadros da janela gravados do início, cor no lado direito da tela (fora do painel), tempo em ms:
```
1.4.7: 168 preto, 357..1010 preto, 1104 FOTO
patch: 230 FOTO, 292..991 FOTO (todos)
```
(O 1º quadro branco nos dois é a página vazia do Chromium do teste; no Firefox do PC é o quadro que o userChrome.css deixa preto: a testar.)
Uma versão intermediária ainda tinha preto entre ~665 e ~1000 ms: era o `#fundoVivo` (#101014) por baixo do `<img>` recarregando; por isso o patch deixa `#fundoGuide` e `#fundoVivo` transparentes quando a foto vem no HTML.
