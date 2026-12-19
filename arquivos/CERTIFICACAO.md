# Certificação StarkOS Sistema 1.4.8 — FINAL mãos 1–15 (preparo — NÃO publicado, PC não tocado)

## Veredito: VERDE CONDICIONADO aos passos obrigatórios do publicador

`integrada/` = base 1.4.7 + mãos 1–15, versão **1.4.8**.
Mãos 14 (Guide PS5 + PiP Fixar Lateral + social pronto p/ nuvem)
e 15 (deltas do Claude 898ff5f) integradas por cima da
certificação mãos 1–13; re-certificação delta completa em
`varredura4/` (anteriores: `varredura/` 1–4, `varredura2/` 1–9,
`varredura3/` 1–13). **0 regressão nova**, simulação verde,
fluxos verdes, prévia Guide/PiP regenerada da shell final.
Isso **não** é garantia: falta o PC do João com controle,
Steam/YouTube/apps reais (lista "a testar" no fim) e a
**aprovação visual dele da Guide PS5/PiP** (prévia 14–18).

Antes de empacotar, no projeto `~/workspace/projects/starkos-os/`:

1. **Copiar `integrada/imagem/` por cima de `imagem/` E
   `integrada/atualizacao/` por cima de `atualizacao/`** (as duas;
   inclui `imagem/scripts/starkos-session` da mão 15).
   **Apagar do projeto** `imagem/youtube-comentarios/` (7 arquivos)
   e `imagem/teste-mao7-comentarios.py` (mão 13 — copiar por cima
   não apaga). **Não** copiar os 18 `integrada/teste-mao*-1.4.8.*`
   para dentro de `imagem/`. Harnesses atualizados dentro de
   `imagem/` vão junto — só teste, fora do pacote.
2. **Tirar as 7 entradas `imagem/youtube-comentarios/…` do
   empacotador** (`atualizacao/empacotar-atualizacao.py`). Sem
   isso empacotar falha por arquivo ausente (falha fechada). A
   simulação provou o pacote com as entradas removidas só no
   staging; o projeto real continua com as 7 (hash conferido).
3. **Empacotar esperando 33 arquivos COM**
   `etc/polkit-1/rules.d/10-starkos-reiniciar.rules`
   (40 das mãos 1–9 − 7 youtube-comentarios da mão 13; polkit
   continua dentro, primeira vez direto no pacote; mãos 14/15
   não mudam a contagem). 32 = regra fora; 40 = entradas velhas
   voltaram — parar nos dois casos.
4. **Conferir:** `imagem/scripts/versao` = `1.4.8`;
   `grep -c corrigir-fuso` ≥ 1 e
   `grep -c instalar-polkit-reiniciar` ≥ 1 no helper; helper do
   tar idêntico ao da integrada; nenhum destino
   `youtube-comentarios` no pacote.
5. Publicação depende do "Pode lançar a 1.4.8" do João (com as
   prévias do teclado/navegador **e da Guide PS5/PiP** aprovadas
   por ele).

## 1. Integração das mãos 14–15 (logs `aplicacao-mao14.log`, `aplicacao-mao15.log`)

- **Mão 14 Guide PS5** (`mao14-guide-ps5/`): 2 patches contra a
  integrada 1–13, **limpos, sem fuzz/offset/`.rej`/`.orig`**:
  Guide Control Center inferior glass/blur (cards + dock 14 +
  popover + edição Menu, Início/Energia fixos, memória, LB/RB
  dock), gesto do meio (curto abre/fecha, segurar ≥650 ms home,
  duplo com PiP alterna foco, combo teclado cancela), B+150 ms,
  PiP Fixar Lateral = Snap unificado (flutuante 25vw 4 cantos ou
  dividida 75/25, foco borda luminosa, X fecha, volume próprio),
  microfone real wpctl, social/voz/transmissão estrutura pronta
  e **vazia honesta** (`/api/social`, `aguardando_nuvem`, rascunho
  local; nuvem depois, sem dado falso). Sem Comentários/
  conquistas de volta.
- **Mão 15 Claude 898ff5f** (`mao15-claude2/`, análise em
  `ANALISE.md`): 3 patches (backend/shell/session) **limpos**,
  só os deltas reais — Firefox órfão adotado por perfil
  (nunca o da shell), foto inline da Guide no HTML + userChrome
  `#101014`, selo acesso remoto já no 1º quadro (cache fresco),
  `.exe` aviso Windows 10, `/api/imagem` na Compartilhada.
  Recusado com prova: patch original base 1.4.7 (8/20 hunks não
  encaixam, duplicaria Arquivos/selo), `flatpak kill` genérico
  (mata vizinho), desconhecido=morto.

### Harnesses adaptados neste delta (nenhum de produção, contagens iguais)

Primeira varredura pós-mão-14 achou 6 vermelhos novos, todos
harness codificando comportamento que a mão 14 mudou de
propósito (conferido um a um; trava/gesto preservados):
mãos 5/10-backend alimentam aperta+**solta** o meio (curto novo;
curto continua `apertar_guide()`); mão 10 shell stub
`pipFoco`/`pip14PlayPause`; `teste-1.4.4-shell` ramo PiP do
`mover` (trava primeiro) e slider antes de `guide14Mover`;
`teste-mao4-snap-flutuante` cartão/dica novos e L3
flutuante/dividida 25vw; `teste-snap-flutuante` config snap com
`modo`/`volume`. Cópias 14/15 com alvo padrão na integrada
(mão 15: reverse dry-run + marcadores, mesmos 6 checks).

## 2. Testes das mãos 1–15: 742/742 (18 arquivos)

Mãos 1–13: 626 (34+46+26+31+53+29+37+31+49+106+72+42+70).
Mão 14: **74/74**. Mão 15: **42/42**. **Total 742/742**, todos
contra a integrada final (logs `varredura4/logs/integrada-maos/`).
Estático: `py_compile` backend+helper+testes 14/15, `bash -n`
build.sh, `sh -n` session, `node --check` 4 blocos shell/início
+ `_EXT_FUNDO`/`_EXT_CONTEUDO`, sem marcadores de conflito,
versão 1.4.8, sem `__pycache__`/`.rej`/`.orig`.

## 3. Varredura (`varredura4/`)

129 execuções: integrada-imagem **39/55**, base-imagem 40/56,
**lista vermelha idêntica (16)**, mãos **18/18 (742/742)**,
layout de projeto **6/6**. Integrada tem 1 teste a menos
(`teste-mao7-comentarios.py` apagado pela mão 13). Vermelhos:
layout do preparo (6, verdes em layout de projeto), comportamento
removido (3), ambiente da VM (7; `teste-vm` timeout 60 s nos dois
lados nesta rodada — qemu ausente/instável na VM). **0 regressão
nova** (timeout por teste 60 s nesta rodada, declarado).

## 4. Simulação 1.4.7 → 1.4.8 (`varredura4/cert-simulacao-atualizacao.py`)

**69/69.** Pacotes reais do empacotador (projeto só lido, hash
conferido; staging sem as 7 entradas, simulando o publicador):
1.4.7 = 39 arquivos sem regra; **1.4.8 = 33 arquivos, 2.507.825
bytes, COM regra polkit, sem youtube-comentarios**. Destinos:
+regra −7 comentários; conteúdos que mudam: backend, shell,
início-navegador, `versao`, README do tema, **`usr/bin/
starkos-session`** (mão 15). Marcadores mãos 4–15 no pacote,
shell sem Biblioteca/Comentários. Recusas sem tocar a raiz,
backend 1.4.7 real, helper direto, boot sem prender, rollback
arquivo a arquivo, re-atualizar: verde.

Limite: o helper **não apaga** os arquivos velhos de
`youtube-comentarios` já instalados — ficam inertes (backend não
carrega, rota 404, xpi velho limpo; pasta do Chrome inerte
declarada). Não simulável: reboot login1/polkit real, download
do GitHub, Steam/apps reais.

## 5. Fluxos críticos (`varredura4/cert-fluxos-criticos.py`): 48/48

Anteriores (Stumble formato real, fonte em sequência, tentar de
novo, negativo, acesso remoto, teclado escapável/Xbox, logos,
Roblox, sem Biblioteca, Continuar Discord, navegador, Arquivos,
órfão, assinatura, sem Comentários) + Guide PS5 dock/cards/
popover/edição, gesto curto/segurar/duplo, B+150 ms, PiP
canto/foco/volume/X, social vazio honesto, mão 15 (adoção
Firefox, foto inline, selo 1º quadro, `.exe`, sem duplicar).

## 6. Prévias (`previa/`, shell real + mocks declarados)

**Guide/PiP regenerados da shell final mãos 1–15**
(`gerar-previa-guide-ps5.mjs`): PNGs **14–18** (Guide aberta,
popover Amigos vazio honesto, edição dock, PiP flutuante foco,
PiP dividido; 14 e 17 olhadas) + `previa-guide-ps5-1.4.8.mp4`
slideshow 20 s, decodifica inteiro. Vídeo principal/complementar
e PNGs 01–13 são da shell mãos 1–13 (a cena Guide do 11 é o
Guide antigo, **superada** pela 14; teclado/navegador/Arquivos
continuam válidos). Mocks em `previa/RELATORIO.md`; prévia não
prova hardware — Guide/PiP p/ ele aprovar.

## Limites honestos

Reboot via polkit não provado em hardware (se falhar, botão
físico do gabinete); risco aceito da regra polkit (só `joao`,
aviso visível); Roblox/Sober não oficial; teclado sobre jogo sem
emoji fora do ABNT2, 1º botão do combo pode chegar ao jogo,
ditado honesto sem funcionar; navegador magnetismo =
contorno+clique redirecionado, iframe sem espacial; assinatura
em transição; comentários velhos inertes; rollback mantém
polkit. **Guide/PiP:** curto com PiP aberto espera a janela do
duplo (350 ms, latência declarada só aí); PiP sobre jogo externo
mostra a **foto** do jogo atrás enquanto a janela está na frente
(limite do cage — jogo roda com áudio, visual ao vivo volta ao
fechar); decode/fps do PiP na RX 580 só o PC prova; social/voz/
transmissão **não funcionam ainda** — estrutura pronta, nuvem
depois, nada fingido. Foto inline/selo 1º quadro: quadro
pré-documento do Firefox real só o PC prova.

## "A testar" no PC do João

1. Atualização 1.4.7→1.4.8 ponta a ponta, reboot sozinho, sem
   prender, versão 1.4.8.
2. **Guide PS5: aprovar prévia 14–18**; curto abre/fecha sobre
   jogo sem cinza/preto e sem o jogo mexer atrás, segurar =
   home, B+150 ms sem vazar, LB/RB dock, popovers, edição
   (mover/ocultar, Início/Energia fixos), memória de posição,
   selo acesso remoto já no 1º quadro.
3. **PiP Fixar Lateral:** vídeo guia flutuante/dividida, duplo
   foco jogo↔PiP, cruzinha cantos, LB/RB volume do PiP, X
   fecha, B volta foco, decode liso na RX 580, foto atrás ×
   ao vivo sobre jogo.
4. Amigos/party/voz: vazio honesto, rascunho local, nada finge
   online (nuvem depois). Microfone real muta/ajusta.
5. Navegador/YouTube Firefox: fechar pela Guide fecha de
   verdade (órfão incluso); `.exe` aviso; foto/vídeo da
   Compartilhada abre.
6. Baixar Stumble Guys escondido + tentar de novo; aviso acesso
   remoto home/Guide ligado/desligado.
7. Teclado Xbox e navegador Xbox (listas das mãos 10/11),
   Arquivos cruzinha, fechar Discord/Chrome/Steam sem matar
   vizinho, Dolphin ROM.
8. Logos/cache frio, Roblox, grade sem Biblioteca, 13 apps/
   Continuar; pendentes: trava anti-app, Steam tamanho/cor,
   YouTube tema/liso, trailer, seleção, Reiniciar interface,
   relógio, Reiniciar/Desligar sem senha.

## Arquivos

`aplicacao-mao14.log`, `aplicacao-mao15.log` (+ logs anteriores);
`varredura4/` (varredura, resumo, logs, layout, simulação +
`sim-atualizacao/`, fluxos); `previa/` (3 vídeos, 18 PNGs,
3 geradores, logs, RELATORIO).

Nada publicado, PC não tocado, `~/workspace/projects/` só lido
(hashes conferidos), produção só a integração declarada das
mãos 14–15.

## Ajuste 2026-12-19 13:57-13:58 (pedido do João, supersede acima)

- Guide sem abas/cards fixos sob o nome: área superior só mostra o
  menu específico do ícone clicado (Downloads só download, Perfil
  só perfil, todos); sem clique, só a dock.
- Botão visível "✏️ Editar blocos" (+ Menu): remover/mostrar e
  reordenar QUALQUER bloco (inclusive Início/Energia), Restaurar
  padrão; pelo menos 1 visível sempre. Shell+backend normalizam
  igual.
- Sem aviso "Acesso remoto ligado" na home nem na Guide; estado
  continua só em Ajustes > Sistema > Acesso remoto.
- Recertificação afetada: mao14 79/79, mao4, mao12, mao15 verdes;
  suíte integrada 16/18 (mao3/mao2 falham por caminho de arquivo
  ausente na integrada, pré-existente e sem relação). Prévia nova:
  previa/previa-guide-nova-1.4.8.mp4 + PNGs 01/14/19/20/16.
- Nada publicado; aguardando aprovação do João.
