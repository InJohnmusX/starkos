# YouTube cara StarkOS (mão 6, 1.4.5)

Sem fundo nenhum atrás de títulos/botões (`rgba(0,0,0,0)` + sombra
no texto) + tema StarkOS sobre `youtube.com/tv` (prévia aprovada
pelo João em 2026-12-19): gradiente `#ff2e88 → #ff1744`, foco com
anel branco + brilho rosa, vidro translúcido com blur nas barras
laterais/busca, cantos arredondados, progresso e botão principal
em gradiente. Só CSS, restrito a `https://www.youtube.com/tv*`,
sem `display:none`, sem tirar anúncio.

- `extensao/` — MV3 só-CSS (manifest + `css/cara-starkos.css`).
  Fonte única: as constantes `_YT_CARA_CSS`/`_YT_CARA_MANIFEST` do
  backend têm que ser idênticas a estes arquivos (teste confere);
  o backend materializa a extensão na área do Flatpak do Chrome e
  passa `--load-extension` + contorno
  `DisableLoadExtensionCommandLineSwitch`. **Não provado** no
  Chrome Flatpak real (flag removida do Chrome oficial 137+).
- `firefox/userContent.css` — reserva Firefox; o backend grava/
  remove sozinho no perfil `firefox-youtube` conforme o kill switch.
- `politica/` — exemplos (política `ExtensionSettings`
  `normal_installed` e extensão externa) p/ quando houver CRX
  assinado + prova dentro do sandbox. Não instalar como estão.

Kill switch: config `youtube_cara_starkos` (padrão ligado, via
`POST /api/home-config`) ou `STARKOS_YOUTUBE_CARA_STARKOS=0`.
Seletores genéricos ainda não validados no DOM real do Leanback:
validar home/busca/vídeo/patrocinado, foco, vídeo claro/escuro e
login no PC antes de considerar pronto.

## 1.4.6 (mão 7): rota que aplica de verdade
Provado no PC (2026-12-19, só leitura): Chrome Flatpak **159** abriu
com `--load-extension` + contorno, mas nenhuma extensão nossa está
no perfil — flag ignorada, o tema não rodou. Rota nova: **CDP
local** (`--remote-debugging-address=127.0.0.1
--remote-debugging-port=0`, perfil customizado) e o backend
injeta tema + bloqueio VP9/AV1 (força H.264, decode VAAPI na
RX 580) + diagnóstico antes do JS da página (o reporter de
comentários que existia aqui foi removido na mão 13, 1.4.8, a
pedido do João). Extensão/política ficam como
reserva/documentação.
Kill switches: `youtube_cara_starkos`, `youtube_forcar_h264`
(os dois desligados = sem porta local).
Diagnóstico honesto em Ajustes > Sistema > YouTube (aplicado
sim/não + motivo, resolução, frames perdidos).
