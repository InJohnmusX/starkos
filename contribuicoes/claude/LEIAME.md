# Parte do Claude na 1.4.8 (patch sobre o pacote 1.4.7)

`1.4.8-claude.patch` = `diff -ruN` contra os arquivos do pacote `sistema-v1.4.7` (pasta `arquivos/`).
Aplicar na base 1.4.8: `cd arquivos && patch -p1 < 1.4.8-claude.patch` (os trechos são blocos novos marcados `Claude (1.4.8)`; se a sua base mudou as linhas vizinhas, o `patch` avisa e o encaixe é à mão).
Nada de release, manifest, chave ou senha aqui.

## 1. Arquivos navegável pelo controle
- **Antes:** `Arquivos` abria `foot` com `ls -la; exec sh` (texto, só teclado).
- **Agora:** tela StarkOS (a mesma lista lateral da Internet/Bluetooth): pastas, jogos (abrem no emulador de `PLATAFORMAS`), fotos e vídeos (tela cheia da Galeria, B volta para a lista), `.exe` com aviso na tela ("abre no Windows 10"), compactado/outros com aviso. B sobe uma pasta; na raiz, fecha. Raízes: a pasta do João e a `~/Compartilhada` (mesmo se for montagem fora do HOME). Só lê: não apaga nem move nada. Até 400 itens por pasta.
- Backend: `arquivos_listar()` + `POST /api/arquivos/listar`; `/api/launch` com `app=arquivos` responde `{"tela":"arquivos"}` (nada de terminal); Arquivos aparece na biblioteca mesmo sem o `foot`; `/api/imagem` aceita também arquivo da Compartilhada.
- Shell: `abrirArquivos()`; `lancar("arquivos")` abre a tela; B na lista sobe a pasta.

## 2. App de instância única fechando pela Guide
- **Causa (reproduzida, `testes/unica.py` com `testes/flatpak-de-mentira`):** Discord/Chrome/Steam já abertos fora do registro (backend reiniciado, aberto por outro caminho). Abrir de novo: o `flatpak run` novo entrega à instância viva e sai com 0; `_tentar_lancar` tirava o app do registro. Na 1.4.7: registro vazio, frente = nada, Guide → "Nenhum app aberto para fechar." e o Discord continua aberto.
- **Agora:** a instância viva é adotada no registro (`_ProcAdotado`, pid pelo `flatpak ps`; Firefox do Navegador/YouTube pelo `--profile` no `/proc`). O fechar usa `_encerrar_app_de_verdade`: mata a árvore como antes e confere no `flatpak ps`; se ainda estiver vivo, `flatpak kill ID` e confere de novo. Logs: `ADOTA-UNICA`, `FECHAR-UNICA`.
- Mesmo teste com o patch: registro com o pid real, frente = Discord, Guide fecha em ~1 s, `flatpak ps` vazio.
- **Atenção:** YouTube (Chrome) e o app "Google Chrome" são a mesma instância do Chrome; fechar um fecha o outro (já era assim pela árvore).

## 3. Selo "Acesso remoto ligado"
- `acesso_selo()` (cache de 15 s em cima do `acesso_remoto_estado()`; ligado = estado "conectado") + `GET /api/acesso-remoto/selo`; o hash da janela da Guide leva `acesso=1/0` para o selo aparecer já no 1º quadro.
- Shell: `#seloAcesso` fixo (home: canto de baixo à esquerda; Guide: canto de baixo à direita, fora do painel), `pointer-events:none`, nada focável: não entra na navegação.

## 4. Guide sem cinza/preto
- **Causa:** a janela nova pintava cinza do tema do Firefox → preto (`html{background:#000}` e `#fundoVivo` #101014) → foto só quando o `<img>` carregava (~1 s, medido 1,1 s com CPU 6x lenta).
- **Agora:** `_abrir_menu_janela` abre `/?gf=<quando>#menu-rapido...`; o backend serve o `index.html` com a foto do app como `data:` no `<style id="gfInline">` logo depois do `<meta charset>` e deixa `#fundoGuide`/`#fundoVivo` transparentes. No `starkos-session`, o perfil `firefox-shell` ganha `userChrome.css` com o fundo da janela preto (no lugar do cinza do tema) e `browser.display.background_color` preto.
- Medido (`testes/gf.js`, Chromium, CPU 6x lenta, foto chegando em 700 ms): 1.4.7 = preto até 1,1 s; patch = foto desde o 1º quadro do documento até o fim, nenhum quadro preto.

## O que só o PC do João prova (a testar)
1. Guide dentro de um jogo e da Steam: nenhum quadro cinza nem preto (o quadro ANTES do documento é do Firefox real: o userChrome deixa preto; se ainda aparecer cinza, é o fundo GTK da janela Wayland e o próximo passo é `GTK_THEME` escuro só nessa janela).
2. Discord aberto → Tela inicial → abrir de novo → Guide → Fechar app: fecha de verdade.
3. Arquivos: navegar com a cruzinha, abrir um `.iso` no PCSX2, uma foto, um vídeo, e B voltando pasta por pasta.
4. Selo aparece com o Tailscale conectado e some ao desligar.
