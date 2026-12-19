# StarkOS Sistema 1.4.8 — relatório de integração

Data: 2026-12-19. Integrador local em `~/workspace/starkos-1.4.8-preparo/`.
Nada publicado, PC do João não tocado, `~/workspace/projects/` não editado.

## Montagem

`integrada/` = cópia de `base/` (1.4.7 integrada: `imagem/` + `atualizacao/`)
+ os 5 patches das 4 mãos, aplicados com `patch -p1` a partir de `integrada/`
(raiz que contém `imagem/`), nesta ordem:

1. `mao1-login/starkos-backend-login-steam.patch` → `imagem/scripts/starkos-backend.py`
   (detector de login Steam no formato atual, sem MostRecent)
2. `mao2-botao/mao2-botao-erro-1.4.8.patch` → `imagem/shell/index.html`
   (botão "Não baixou — tentar de novo")
3. `mao3-fonte/fonte-sequencia.patch` → `imagem/scripts/starkos-backend.py`
   (backend tenta `fonte_id`/`fonte`/`origem` em sequência)
4. `mao4-aviso-remoto/patch-backend-aviso-remoto.patch` → `imagem/scripts/starkos-backend.py`
   (resumo tri-estado do acesso remoto no home-extras)
5. `mao4-aviso-remoto/patch-shell-aviso-remoto.patch` → `imagem/shell/index.html`
   (aviso "🔐 Acesso remoto ligado" na faixa inferior da home)

`integrada/imagem/scripts/versao`: `1.4.7` → **`1.4.8`**.

## Conflitos

**Nenhum conflito, nenhum fuzz, nenhum `.rej`.** Só deslocamento de linhas
(offset), esperado porque as mãos partiram da mesma base:

- Patch backend da mão 4: hunks com offset +22 linhas (mão 3 inseriu 22 linhas
  antes da região) e hunk 4 com offset +92 (mão 3 + mão 1).
- Patch shell da mão 4: hunk 4 com offset +57 linhas (mão 2 inseriu antes).
- Os `.orig` que o `patch` gerou por causa dos offsets foram apagados.

`diff -rq base integrada` confirma que só mudaram:
`imagem/scripts/starkos-backend.py`, `imagem/shell/index.html`,
`imagem/scripts/versao`, + os 4 testes copiados (abaixo).
`imagem/scripts/__pycache__/` da base **não** foi levado para a integrada
(pyc velho não deve ir no pacote; o py_compile de conferência foi apagado depois).

## Testes (contra a integrada, todos verdes: 137/137)

Testes copiados para `integrada/` e rodados apontando para os arquivos da
integrada:

| Teste | Como rodou | Resultado |
|---|---|---|
| `integrada/teste-mao1-1.4.8.py` | `python3 teste-mao1-1.4.8.py $PWD/imagem/scripts/starkos-backend.py` | **34/34 OK** |
| `integrada/teste-mao2-1.4.8.mjs` | `STARKOS_SHELL=$PWD/imagem/shell/index.html node teste-mao2-1.4.8.mjs` | **46/46 OK** |
| `integrada/teste-mao3-1.4.8.py` | `python3 teste-mao3-1.4.8.py $PWD/imagem/scripts/starkos-backend.py` | **26/26 ok** |
| `integrada/teste-mao4-1.4.8.py` | `python3 teste-mao4-1.4.8.py` | **31/31 ok** |

Observações honestas sobre as cópias:

- Mãos 1, 2 e 3: cópias **idênticas** aos originais; só o alvo foi forçado
  para a integrada (argv/`STARKOS_SHELL`), porque sem isso a mão 2 acharia
  `../base` primeiro e a mão 3 testaria o backend da própria pasta.
- Mão 4: o original aplica os patches numa cópia da base e compara com
  `trabalho/` — não roda contra uma árvore já integrada. A cópia em
  `integrada/` teve **só a seção 0 adaptada** (documentado no cabeçalho do
  arquivo): em vez de reaplicar, prova os hunks já presentes na integrada
  com `patch -R --dry-run` dos dois patches + marcadores
  (`acesso_remoto_resumo_home`, `acessoRemotoLigado148`), mantendo os mesmos
  4 checks da seção e rodando todo o resto contra os arquivos da integrada.
  Contagem final igual à do original: 31.

Sintaxe:

- `python3 -m py_compile integrada/imagem/scripts/starkos-backend.py` — OK.
- `node --check` nos 4 `.js` das extensões YouTube — OK.
- `node --check` nos blocos `<script>` inline extraídos de
  `imagem/shell/index.html` (3 blocos, o principal com ~321 KB) e
  `imagem/shell/inicio-navegador.html` (1 bloco) — todos OK.

Isso é prova local/simulação. **Não** é teste no PC do João com controle,
Steam e YouTube reais — isso continua "a testar" por ele depois de atualizar.

## atualizacao/ e polkit (conferido, sem empacotar)

- `diff -r base/atualizacao integrada/atualizacao` — **idêntica**.
  Helper `atualizacao/starkos-aplicar-atualizacao` presente com os modos
  `--corrigir-fuso` e `--instalar-polkit-reiniciar`
  (grep: linhas 562–563 definem os argumentos; destino
  `etc/polkit-1/rules.d/10-starkos-reiniciar.rules` liberado na lista de
  destinos, com o comentário de que o pacote só leva a regra a partir da 1.4.8).
- `integrada/imagem/polkit/10-starkos-reiniciar.rules` **existe** (1.170 bytes,
  regra só para o usuário `joao`, só reboot/power-off do login1).
  O pacote 1.4.8 leva a regra direto (o helper 1.4.7 já conhece o destino).
- Pacote esperado: **40 arquivos, COM a regra polkit**. Só conferido —
  nenhum release foi empacotado aqui.

## Condição para o publicador

1. Copiar **`integrada/imagem/` E `integrada/atualizacao/`** para o projeto
   (as duas; `atualizacao/` está idêntica à base, mas tem que ir junto para
   o helper publicado ser o mesmo que foi conferido aqui).
2. **Não** copiar os `integrada/teste-mao*-1.4.8.*` para dentro de `imagem/`
   (eles ficam na raiz da integrada, fora da imagem, de propósito).
3. Empacotar a 1.4.8 esperando **40 arquivos COM**
   `etc/polkit-1/rules.d/10-starkos-reiniciar.rules` no pacote; se der 39,
   a regra ficou de fora — parar e conferir.
4. Greps de conferência no helper que vai no pacote
   (`atualizacao/starkos-aplicar-atualizacao`):
   - `grep -c "corrigir-fuso"` ≥ 1 e `grep -c "instalar-polkit-reiniciar"` ≥ 1;
   - `grep "10-starkos-reiniciar.rules"` presente na lista de destinos.
5. Conferir `imagem/scripts/versao` = `1.4.8` antes de publicar.
6. Publicação continua dependendo do "Pode lançar a 1.4.8" do João.

---

# Delta final: mãos 5–9 integradas (2026-12-19, integrador final)

Nada publicado, PC do João não tocado, `~/workspace/projects/` não
editado (só leitura na simulação/layout, hashes conferidos).
Certificação completa em `CERTIFICACAO.md`; evidências em
`varredura2/` e `previa/`.

## Montagem

Sobre a integrada acima (base 1.4.7 + mãos 1–4, versão 1.4.8),
aplicados com `patch -p1` a partir de `integrada/`, nesta ordem
(log completo em `aplicacao-maos5-9.log`):

1. `mao5-teclado/patch-backend-teclado-web.patch` + `patch-shell-teclado-web.patch`
   (teclado do Navegador escapável: estado próprio, foto do fundo, watchdog)
2. `mao6-logos/patch-shell-logos.patch` + `patch-backend-logos.patch`
   (logo/arte preenchendo todos os blocos, sem emoji genérico)
3. `mao7-roblox/patch-backend-roblox.patch` + `patch-shell-roblox.patch`
   (Roblox via Sober na Stark Store, aviso antes de baixar)
4. `mao8-biblioteca/patch-shell-biblioteca.patch`
   (Biblioteca removida; tudo migrou p/ Meus jogos e apps)
5. `mao9-apps/patch-backend-apps.patch` + `patch-shell-apps.patch`
   (13 apps auditados; Continuar Lutris/Discord/Chrome volta)

## Conflitos

**Nenhum conflito, nenhum `.rej`, nenhum `.orig` restante** (2
`.orig` de offset apagados). Só offsets e 3 fuzz conferidos no lugar
certo: mão 8 hunk 9 fuzz 1 (declarado pela mão), mão 9 backend
hunk 12 fuzz 1, mão 9 shell hunk 3 fuzz 2 (B em Downloads; contexto
da Biblioteca já removido pela mão 8). `diff -rq base integrada`:
só backend, shell, `versao`, 2 harnesses declarados
(`imagem/teste-shell.mjs` expectativa `jogosapps`,
`imagem/teste-mao9-foto-loja.py` logo SVG da mão 6) + 11 testes das
mãos na raiz. `__pycache__` removido.

## Testes contra a integrada final: 336/336

Mãos 1–4: 34+46+26+31=137 (com adaptações de harness declaradas na
CERTIFICACAO: extração `capaHtml`/`avisoAntesBaixar` na mão 2,
`**kw` na mão 3, reverse normalizado na mão 4). Mãos 5–9 copiadas
para `integrada/teste-maoN-1.4.8.*` (mão 6 backend:
`teste-mao6-backend-1.4.8.py`): 53 + (23+6) + (23+14) + 31 + 49 =
199. Cópias 5/9 com seção inicial adaptada (reverse dry-run +
marcadores, mesmos checks); cópias 6/7/8 com alvo padrão na
integrada. `py_compile` + `node --check` (9 arquivos) OK.

## Re-certificação delta (`varredura2/`)

- Varredura completa de novo: **123 execuções**; integrada-imagem
  40/56, base-imagem 40/56, **lista vermelha idêntica (16), 0
  regressão nova**; mãos 11/11. Layout de projeto: 6/6 dos artefatos.
- Simulação 1.4.7→1.4.8: **50/50**, pacote local **40 arquivos COM
  regra polkit** (2.459.295 bytes), recusas/rollback/re-atualizar OK.
- Fluxos críticos combinados: **18/18** (incl. teclado escapável,
  bloco sem logo ganha arte, Roblox aviso+enfileira, sem Biblioteca
  com jogo local em Meus jogos e apps, Continuar Discord volta).
- Prévia nova em `previa/`: vídeo 53,5 s + 7 PNGs, 43 CHECK OK,
  mocks declarados.

## Condição para o publicador (vale a da CERTIFICACAO)

Copiar `integrada/imagem/` **E** `integrada/atualizacao/` para o
projeto; não copiar os 11 `integrada/teste-mao*-1.4.8.*` p/ dentro
de `imagem/`; empacotar esperando **40 arquivos COM**
`etc/polkit-1/rules.d/10-starkos-reiniciar.rules` (39 = parar);
conferir `versao` = 1.4.8 e os greps do helper; publicar só com o
"Pode lançar a 1.4.8" do João. Lista "a testar" completa na
CERTIFICACAO — simulação local não é o PC dele.

---
# Delta final: mãos 10–13 integradas (2026-12-19, integrador final)

Nada publicado, PC do João não tocado, `~/workspace/projects/` não
editado (só leitura na simulação/layout, hashes conferidos).
Certificação completa em `CERTIFICACAO.md` (final, mãos 1–13);
evidências em `varredura3/`, `aplicacao-maos10-12.log`,
`aplicacao-mao13.log` e `previa/`.

## Montagem (ordem 10 → 11 → 12 → 13)

1. **Mão 10 teclado Xbox**: shell+backend limpos (só offsets).
2. **Mão 11 navegador Xbox**: início limpo; backend 15/16 hunks,
   **conflito declarado no hunk 12** (`_EXT_FUNDO`/`_EXT_CONTEUDO`,
   que a mão 10 editou p/ `campoTipo`). Resolução: mantida a versão
   da mão 11 do bloco (nav + extensão nova, `campoTipo` preservado),
   enxertada no lugar da extensão antiga; teclado-app/universal da
   mão 10 intactos antes do bloco. **Correção do integrador**: o
   hunk 14 da mão 11 removia a rota `GET /api/teclado-web`, que a
   shell da janela do teclado usa p/ buscar o estado (sem corpo =
   GET) — sem ela o teclado escapável fechava na hora. Rota
   restaurada e provada (fluxos + teste mão 11).
3. **Mão 12 Claude**: backend+shell limpos (offsets, 1 fuzz shell
   conferido). Arquivos tela StarkOS, fechar instância única/órfão,
   Dolphin ROM `-b -e`, selo Guide, assinatura em transição.
4. **Mão 13 sem Comentários** (pedido do João): 4 patches limpos
   sem fuzz/offset — shell, backend, build+README tema e remoção
   de `imagem/youtube-comentarios/` (7 arquivos) +
   `imagem/teste-mao7-comentarios.py`. Sem `.rej`/`.orig` restantes.

`diff -rq base integrada`: produção só backend, shell,
`inicio-navegador.html`, `build.sh`, README do tema, `versao`
(1.4.8), remoção de `youtube-comentarios/`; harnesses declarados
em `imagem/` (teste-shell, mao9-foto-loja, mao3-apps LB/RB,
mao3-142 dicas/X-A/teclado, teste-backend Arquivos, 1.4.4-shell
apertarA, mao7-som-grave 9 sons) + 16 testes das mãos na raiz.

## Testes contra a integrada final: 626/626 (16 arquivos)

Mãos 1–9: 336 (como antes). Mão 10: 65 shell + 41 backend.
Mão 11: 72. Mão 12: 42. Mão 13: 70. Cópias 10–13 em
`integrada/teste-maoN-1.4.8.*` com seção inicial adaptada
(marcadores na árvore final, mesmas contagens; mão 13 só alvo
padrão). Harnesses antigos adaptados sem mudar contagem:
reverse dry-run das mãos 4/5/9 → marcadores compostos (contexto
mudou com mãos por cima); mão 5: 3 checks superados pelo delay
180 ms/combo Guia+X da mão 10 (espera o delay, solta o X do
roteiro, overlay é o sinal — Cursor religado mantém o grab).

## Re-certificação final (`varredura3/`)

- Varredura: **127 execuções**; integrada-imagem **39/55**,
  base-imagem 40/56, **lista vermelha idêntica (16)** — a
  integrada tem 1 teste a menos (`teste-mao7-comentarios.py`
  apagado pela mão 13, não é regressão); mãos **16/16**;
  layout de projeto **6/6**. **0 regressão nova.**
- Simulação 1.4.7→1.4.8: **60/60**, pacote local **33 arquivos**
  (40 − 7 youtube-comentarios da mão 13) **COM regra polkit**,
  2.488.353 bytes; recusas/rollback/re-atualizar OK. Gate do
  publicador: tirar as 7 entradas `imagem/youtube-comentarios/…`
  do empacotador do projeto (simulação fez isso só no staging;
  projeto intocado, hash conferido). Arquivos velhos de
  comentários na raiz **não são apagados pelo helper** ao
  atualizar — ficam inertes (backend não carrega, rota 404,
  xpi velho limpo); rollback exato porque nunca saíram.
- Fluxos críticos: **33/33** (incl. teclado Xbox escapável/
  isolamento/delay, navegador botões+reserva, Arquivos,
  fechar Discord órfão real, sem Comentários, Roblox, logos,
  sem Biblioteca).
- Prévia: vídeo principal regenerado com a shell final
  (53,3 s, 43 CHECK OK; cena do teclado já é o Xbox) + vídeo
  complementar 20 s e PNGs 08–13 (emojis, acentos, Arquivos,
  Guide sem Comentários, início do navegador, mock mão 11
  declarado). Mocks declarados em `previa/RELATORIO.md`.

## Condição para o publicador (vale a da CERTIFICACAO final)

Copiar `integrada/imagem/` **E** `integrada/atualizacao/` p/ o
projeto, **apagar `imagem/youtube-comentarios/` e
`imagem/teste-mao7-comentarios.py` do projeto** e **tirar as 7
entradas `imagem/youtube-comentarios/…` do empacotador**; não
copiar os 16 `integrada/teste-mao*-1.4.8.*` p/ dentro de
`imagem/`; empacotar esperando **33 arquivos COM**
`etc/polkit-1/rules.d/10-starkos-reiniciar.rules` (32/40 =
parar); conferir `versao` = 1.4.8 e greps do helper; publicar
só com o "Pode lançar a 1.4.8" do João.

---
# Delta finalíssimo: mãos 14–15 integradas (2026-12-19, integrador final)

Nada publicado, PC do João não tocado, `~/workspace/projects/`
não editado (só leitura na simulação/layout, hashes conferidos).
Certificação completa em `CERTIFICACAO.md` (final, mãos 1–15);
evidências em `varredura4/`, `aplicacao-mao14.log`,
`aplicacao-mao15.log` e `previa/`.

## Montagem

1. **Mão 14 Guide PS5** (`mao14-guide-ps5/`): shell+backend
   **limpos, sem fuzz/offset** sobre a integrada 1–13. Guide
   Control Center (cards+dock 14+popover+edição, gesto
   curto/segurar home/duplo foco PiP, B+150 ms), PiP Fixar
   Lateral = Snap unificado (flutuante 25vw/dividida 75/25, X
   fecha, volume próprio), microfone wpctl, social pronto p/
   nuvem vazio honesto. Teste copiado p/
   `integrada/teste-mao14-1.4.8.py` (só alvo padrão adaptado):
   **74/74**.
2. **Mão 15 Claude 898ff5f** (`mao15-claude2/`): backend+shell+
   session **limpos** sobre a integrada 1–14, só deltas reais
   (Firefox órfão adotado, foto inline Guide + userChrome, selo
   1º quadro, `.exe` aviso, Compartilhada em `/api/imagem`);
   recusados com prova na `ANALISE.md` (patch base 1.4.7,
   duplicações, `flatpak kill` genérico). Teste copiado p/
   `integrada/teste-mao15-1.4.8.py` (seção inicial reverse+
   marcadores, mesmos checks): **42/42**.

## Harnesses adaptados (contagens iguais, nenhum de produção)

1ª varredura pós-14: 6 vermelhos novos, todos harness de
comportamento mudado de propósito pela mão 14 (conferidos):
mãos 5/10-backend aperta+solta o meio; mão 10 shell stub PiP;
`teste-1.4.4-shell` mover/slider Guide novo; snap cartão/dica/
L3/config `modo`+`volume`. Depois: verdes isolados e na
varredura final.

## Testes + re-certificação delta (`varredura4/`)

- Mãos 1–15: **742/742** (626 + 74 + 42; 18 arquivos).
  `py_compile`/`bash -n`/`sh -n`/`node --check` OK.
- Varredura: **129 execuções**; integrada-imagem **39/55**,
  base-imagem 40/56, **lista vermelha idêntica (16)**, mãos
  **18/18**, layout **6/6** — **0 regressão nova** (timeout
  60 s/teste declarado; `teste-vm` timeout nos dois lados).
- Simulação 1.4.7→1.4.8: **69/69**, pacote **33 arquivos COM
  regra polkit**, 2.507.825 bytes; conteúdos que mudam incluem
  `usr/bin/starkos-session` (mão 15).
- Fluxos críticos: **48/48** (incl. Guide abre/fecha/segurar/
  duplo/B+150 ms/edição, PiP foco/cantos/X, social vazio
  honesto, mão 15, teclado/navegador/Roblox/logos/Arquivos).
- Prévia: PNGs **14–18 Guide/PiP regenerados da shell final**
  + vídeo `previa-guide-ps5-1.4.8.mp4` 20 s (slideshow, mocks
  declarados; 14/17 olhadas). Principal/complementar e 01–13
  são da shell 1–13 (11 Guide antigo superada pela 14).

## Condição para o publicador (vale a da CERTIFICACAO final)

Copiar `integrada/imagem/` **E** `integrada/atualizacao/` p/ o
projeto, **apagar `imagem/youtube-comentarios/` e
`imagem/teste-mao7-comentarios.py` do projeto** e **tirar as 7
entradas `imagem/youtube-comentarios/…` do empacotador**; não
copiar os 18 `integrada/teste-mao*-1.4.8.*` p/ dentro de
`imagem/`; empacotar esperando **33 arquivos COM**
`etc/polkit-1/rules.d/10-starkos-reiniciar.rules` (32/40 =
parar); conferir `versao` = 1.4.8 e greps do helper; publicar
só com o "Pode lançar a 1.4.8" do João e prévias
teclado/navegador/Guide PS5 aprovadas por ele.

## Ajuste Guide/sem aviso remoto (2026-12-19 13:57-13:58)

Supersede cards fixos e selo home/Guide descritos acima: Guide só
dock + menu do ícone clicado; Editar blocos remove/reordena/
restaura qualquer bloco (>=1 visível); aviso de acesso remoto só
em Ajustes. Testes mao14 79/79, mao4/12/15 verdes, integrada
16/18 (2 falhas de caminho pré-existentes). Prévia nova em
previa/previa-guide-nova-1.4.8.mp4. Não publicado.
