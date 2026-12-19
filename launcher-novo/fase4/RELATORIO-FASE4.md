# Fase 4: Windows invisível (Claude, 19/12/2026)

Ramo `launcher-novo-fase4`, saindo do `launcher-novo-fase2` 77400b3. **Só arquivos novos, em `launcher-novo/fase4/`**, e só texto e código: sem binário, sem chave.

Nada foi publicado nem instalado. O PC do João não foi tocado.

## O que tem

| Pedido | Como ficou |
|---|---|
| Barra de tarefas sem matar o Explorer | `ShowWindow` nas janelas da barra, incluindo as dos outros monitores, e área de trabalho de tela inteira **sem gravar no perfil**. Quando o Explorer reinicia (aviso `TaskbarCreated`, recebido por uma janela de topo escondida), esconde de novo. O tique de 250 ms também confere a barra como reserva. Nenhum `taskkill` nem `Kill` no código, e a regra é conferida no teste. |
| Notificações | Assistente de foco em "só alarmes" pelo estado WNF do Windows, que é o mesmo que o próprio Windows usa e funciona na hora. Mais `ToastEnabled=0` e `UseNexusForGameBarEnabled=0`: os dois já eram usados no 1.42.7 e o segundo impede a Game Bar de abrir no botão do meio. **Tudo com o original guardado antes e devolvido igual**, inclusive "valor não existia" voltando a não existir. Se não der para ler o perfil do Assistente de foco, ele não é mudado, porque não haveria como devolver. |
| Foco e janela | Na espera (`espera|<s>|jogo`), a 1ª janela de fora vira o jogo; as janelas das lojas (Steam, Epic, EA, Ubisoft, Battle.net, Riot) não. App vai para tela cheia sem borda; jogo só vem para a frente, com o estilo intocado. Janela de processo filho conta como o app, e jogo que troca de janela com o processo vivo continua o mesmo. Quando o app fecha, a home vem para a frente; janela estranha que pula atrás em até 3 s é minimizada. |
| Área de trabalho nunca aparecendo | Fundo preto e ícones escondidos **sem gravar no perfil**: reiniciar ou sair da conta já volta o original sozinho. Área de trabalho ou barra na frente traz a home, ou o jogo se ele estiver aberto (Win+D), sem martelar (400 ms). Na atualização, `segurar|<s>`: o launcher sai, nada reaparece e o ajudante novo assume e herda. |
| Tecla Windows | Segurada enquanto o StarkOS manda, para o Iniciar não abrir por cima. `tecla_win|off` libera. |
| Queda | Os originais ficam num arquivo **antes** de qualquer mudança. Ajudante novo com o arquivo ativo herda e nunca grava o "escondido" como original. Com o launcher morto, restaura e sai. Ajudante travado é religado com espera crescente, no máximo 5 por hora; no teto, roda `--restaurar` e o Windows volta ao normal. Processos são lidos pela foto do sistema (Toolhelp), sem abrir handle em jogo com anti-cheat. |

## Provas (simulação aqui, **não** é o PC do João)

| Teste | Resultado |
|---|---|
| Regra do C# (`testes/InvisivelTeste.cs`, mono com Windows de mentira) | 38/38 |
| Lado main (`node --test tests/invisivel.test.js`): lista fechada, PRONTO→ligar, religada que herda e reenvia o app, teto de 5 por hora → `--restaurar`, parar, atualizar, regras do código C# | 10/10 |
| Uso como o João, com o `InvisivelMain` de verdade, processo e pipe de verdade (`node testes-uso/uso-invisivel.mjs`) | 28/28 |
| Compilação do C# inteiro, parte Win32 incluída, com `mcs -warn:4` | 0 erros, 0 avisos |

O teste de uso segue esta jornada:

1. Abre o StarkOS.
2. Stumble pela Steam: a Steam aparece antes.
3. Win+D no meio do jogo.
4. Explorer reinicia.
5. Barra volta sozinha.
6. Fecha o jogo: a Steam pula atrás.
7. Spotify direto, com um diálogo de salvar.
8. UAC.
9. Atualiza o launcher e o ajudante novo herda.
10. Volta para o Windows e confere tudo igual ao original.
11. Queda feia e restauração pelo arquivo na vez seguinte.

## Limites honestos

Não é 100% console.

- **UAC na área de trabalho segura:** nenhum programa cobre. O StarkOS não mexe e **nunca desliga o UAC**. O 1.42.7 tem o `PromptOnSecureDesktop=0` aprovado pelo João, que não está aqui e fica para ele decidir de novo.
- **Foco no Windows não tem garantia absoluta:** o Windows pode negar o `SetForegroundWindow`. Uso o mesmo truque do 1.42.7 (ALT + AttachThreadInput), que funciona na prática, mas não sempre.
- **Telas do próprio Windows** podem aparecer por um instante: bloqueio, Iniciar por outro caminho, alt-tab, avisos de atualização do Windows, "o programa parou de responder". O ajudante não briga com elas, de propósito.
- **Jogo em tela cheia exclusiva** pode piscar quando a home vem para a frente: é limite do Windows.
- **Assistente de foco pelo WNF** não é API documentada. Se o Windows recusar, o `ESTADO` mostra `foco=falhou` e só o ToastEnabled segura os avisos, como no 1.42.7.
- **Papel de parede em apresentação de slides**, se o João usar, pode trocar o fundo preto na próxima foto.

## Só o PC do João prova (a testar)

- O exe compila com o csc do Windows e responde `--versao` (`node tools/compilar-invisivel.js`).
- A barra some e não volta em 10 minutos de uso; reiniciar o Explorer pelo Gerenciador de Tarefas e ver se ela some de novo.
- Avisos do Windows não aparecem durante um jogo, e voltam ao sair para o Windows.
- O botão do meio não abre a Game Bar.
- Stumble pela Steam: o jogo vem para a frente e, ao fechar, a home volta sem a Steam por cima.
- Win+D com jogo aberto.
- Instalar algo que pede permissão.
- Atualizar o launcher sem a área de trabalho piscar.
- Voltar para o Windows e conferir o papel de parede, os ícones, a barra e os avisos iguais a antes.
- Tirar o launcher à força no Gerenciador de Tarefas e ver se o ajudante devolve tudo.

## Arquivos

- `ajudante/StarkOSInvisivel.cs`: ajudante.
- `src/invisivel-protocolo.js`: lista fechada.
- `src/invisivel-main.js`: lado main.
- `tools/compilar-invisivel.js`: compila o ajudante.
- `tests/invisivel.test.js`: testes do lado main.
- `testes/FakeWin.cs`, `testes/InvisivelTeste.cs`, `testes/HostTeste.cs`: testes em mono.
- `testes-uso/uso-invisivel.mjs`: teste de uso.
- `INTEGRAR.md`: os pontos de ligação no `main.js`.
