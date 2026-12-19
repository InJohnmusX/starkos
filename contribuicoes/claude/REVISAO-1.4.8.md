# Revisão do Claude na base 1.4.8 (ramo base-1.4.8, commit f2d6284)

Pedido: Guide/PiP, teclado em jogo e fechar instância única. Patch só texto: `1.4.8-revisao.patch` (diff contra `arquivos/` do ramo; só `imagem/scripts/starkos-backend.py`). Testes: rodei as funções do backend com o resto trocado por registradores (sem PC, sem controle real); resultados abaixo copiados da saída. "a" = base-1.4.8, "b" = com o patch.

## Concordo
- Fechar instância única: o desenho em camadas (registro `_ProcInstanciaUnica`, `flatpak kill` proibido quando outro app rastreado usa o mesmo id, Firefox adotado só dos perfis de app) é melhor que o meu `flatpak kill` genérico. Mantém.
- Combo Guia+X: consome o Guide certo e não vaza.
- PiP: duplo toque só existe com PiP aberto. Ok.

## Divergências (com prova)

### 1. TRAVA: `flatpak ps` dentro do `_lock` global (risco de travar o StarkOS)
`_ProcInstanciaUnica.poll()` chama `_flatpak_instancias()` (subprocesso, timeout 6 s) a cada 2 s. `poll()` é chamado por `_externos_vivos()`, que segura o `_lock` (RLock global) e tem ~15 chamadores (polling da home, frente, Guide). Com Discord/Chrome adotado, a cada 2 s o backend inteiro espera o `flatpak ps`; se o flatpak demorar (barramento ocupado, disco cheio, atualização do flatpak rodando), tudo que usa o `_lock` fica parado até 6 s: controle, Guide, home.
Também: sem `flatpak` respondendo, `_instancias()` devolve o último conhecido para sempre, então o app morto nunca sai do registro (fica "aberto" na Guide).
```
a: poll vivo: None   chamadas ao flatpak ps em 50 polls: 51
   poll depois de morrer: None        <- continua "aberto" depois de morto
b: poll vivo: None   chamadas ao flatpak ps em 50 polls: 0   (0,8 ms)
   poll depois de morrer: 0
```
Patch: guarda pid+início de cada instância na criação; `poll()` só lê `/proc` (`_pid_vivo`). O `flatpak ps` continua no fechar (`_sinal`, `_fechar_flatpak_orfao`), fora do `_lock`.

### 2. `wait(None)` levanta erro na hora
`_ProcInstanciaUnica.wait()` e `_ProcFirefoxAdotado.wait()` fazem `fim = agora + (timeout or 0)`: sem timeout, levantam `TimeoutExpired` na hora (o Popen espera sem limite).
```
a: wait(None) erro: TimeoutExpired('loja:x', None)
b: wait(None) morto: 0
```

### 3. L3+R3 abre o teclado por cima do JOGO
O leitor do controle fora da Guide é monitor (sem grab): o jogo recebe o L3+R3 e o StarkOS também abria o teclado (com grab) por cima. L3+R3 é comando de jogo em muito jogo: Fúria Espartana do God of War (PC), golpe especial em jogo de luta, faca/corpo a corpo em jogo de tiro. Regra do João: não mexer em teclado de jogo sem ele pedir.
Patch: `_combo_l3r3_permitido()`: L3+R3 vale na home, com Guide/janela-home/teclado abertos e com Navegador/YouTube na frente; com jogo (Quick Resume/emulador) ou app que não é web (Steam, loja:) na frente, não age. Guia+X continua em qualquer lugar.
```
L3+R3 home sem nada -> True        navegador -> True        youtube -> True
L3+R3 jogo (God of War) -> False   steam -> False           loja:Discord -> False
L3+R3 jogo com a Guide aberta -> True
```

### 4. Guide abre no SOLTAR (atraso novo)
Na 1.4.7 a Guide abria no aperto. Na mão 14 o curto só age no soltar, mesmo sem PiP (onde não existe duplo para esperar): soma o tempo do dedo no botão (~80-150 ms) em todo aperto. Regra do João: seleção sem delay.
```
a: curto 0,12 s sem PiP -> guide em 0,12 s | segurar 0,8 s -> home em 0,67 s | curto com PiP -> guide em 0,49 s
b: curto 0,12 s sem PiP -> guide em 0,00 s | segurar 0,8 s -> guide em 0,00 s, home em 0,67 s | curto com PiP -> guide em 0,49 s (igual)
```
Patch: sem PiP aberto, a Guide abre/fecha no aperto; segurar ainda vira home (a janela que abriu recebe o `guide-home`). Com PiP aberto não mudei nada (precisa esperar o duplo). Sugestão para pensar com o João: com PiP, abrir no 1º aperto e o 2º aperto (≤350 ms) fechar e alternar o foco, para também não ter os ~0,5 s.

## A testar no PC
- Segurar o meio: a Guide aparece na hora e vira a home aos 0,65 s (piscada da Guide antes da home: aceitável? se não, o João decide).
- God of War/qualquer jogo com L3+R3: nada do StarkOS aparece; Guia+X abre o teclado.
- Discord adotado por 10 min com a home aberta: sem engasgo a cada 2 s.
