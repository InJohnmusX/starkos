# StarkOS Novo — roteiro de teste (João)

É teste **ao lado** do launcher atual. O atual (1.42.7) continua lá,
nada foi apagado, e desinstalar o Novo é limpo: sai só ele.
Se travar em qualquer item: **B** pra sair. Se nem o B sair, foto da
tela e me manda antes de desligar no botão do gabinete.

## Ao ligar o PC — faz só isso, nesta ordem

1. Liga o PC e entra no Windows normal, do jeito de sempre.
2. **Não abre o StarkOS atual junto.** Teste é só com o Novo aberto;
   os dois juntos brigam pelo controle e pela tela.
3. Espera eu falar que instalei e que pode abrir. Se aparecer cartão
   de permissão que eu avisei antes, aprova. Se aparecer Sim/Não que
   eu **não** avisei, não clica: foto e me manda.
4. Abre o **StarkOS Novo** (com "Novo" no nome — é esse o de teste).
5. Faz a listinha abaixo, na ordem, marcando o que deu certo.
6. No fim, sai do Novo e volta pro Windows. Confere se a barra de
   tarefas e os avisos voltaram normais.
7. Me manda: o que passou, e foto/vídeo curto do que falhou.

**Não faz:** não desinstala nada, não apaga pasta, não mexe em
configuração do Windows, não abre os dois StarkOS juntos, não
desliga no botão do gabinete sem me falar (só se travar tudo e o B
não responder).

## Lista de teste

Em cada item: o "certo" é 1 linha. Deu errado → foto ou vídeo curto
mostrando o que você apertou e o que a tela fez, e me manda com o
número do item.

- [ ] **1. Cruzinha na home, Biblioteca e Downloads**
  Certo: a seleção anda só pela cruzinha, sempre visível, sem pular
  nem sumir; B volta.
  Errado: vídeo andando pela tela e mostrando onde a seleção some.

- [ ] **2. Abrir um jogo e fechar**
  Certo: o jogo abre na frente, sem a Steam por cima; ao fechar,
  volta pra home do Novo.
  Errado: foto/vídeo do que ficou por cima ou da tela que sobrou.

- [ ] **3. Guide (botão do meio)**
  Certo: toque curto abre e fecha, segurar vai pra home, B sai; sem
  faixa preta e o jogo não mexe atrás.
  Errado: vídeo apertando o botão do meio e mostrando o que abriu.

- [ ] **4. Teclado digitando numa busca**
  Certo: o teclado abre, digita no campo de busca de verdade e o B
  fecha sem apagar o que foi digitado.
  Errado: foto do campo vazio ou vídeo digitando sem aparecer letra.

- [ ] **5. Cursor manual**
  Certo: a seta só aparece quando você liga o Cursor; A clica,
  **X é clique direito**; ao desligar, a seta some de vez.
  Errado: vídeo ligando/desligando e mostrando a seta sobrando.

- [ ] **6. YouTube**
  Certo: igual à foto aprovada, **sem marca StarkOS** dentro, todas
  as abas do próprio YouTube, ícone de Jogos em contorno, vídeo
  liso; B curto volta, B segurado sai.
  Errado: foto da tela do YouTube ou vídeo do vídeo travando.

- [ ] **7. Snap (vídeo no cantinho)**
  Certo: o vídeo fica flutuando no canto, **L3 amplia**, **LB+RB
  fecha** e **nunca abre o app YouTube**.
  Errado: vídeo escolhendo o vídeo e mostrando o que abriu no lugar.

- [ ] **8. Navegador**
  Certo: abre, busca com o teclado do StarkOS, a página carrega e o
  B volta pra página anterior (e sai no fim).
  Errado: foto da página travada ou vídeo do B não voltando.

- [ ] **9. Windows invisível**
  Certo: dentro do jogo não aparece barra de tarefas nem notificação
  do Windows; ao voltar pro Windows, barra e avisos voltam normais.
  Errado: foto do aviso/barra por cima do jogo, ou do Windows sem
  barra depois de sair.

- [ ] **10. Sim/Não clicável (só se aparecer permissão)**
  Certo: se o Windows pedir permissão, dá pra escolher Sim/Não com o
  controle (Cursor), sem teclado/mouse.
  Errado: foto da tela de permissão — **não clica em nada antes de
  me mandar**, se travar nela.

## Depois do teste

Me manda a lista com o que passou e as fotos/vídeos do que falhou.
O launcher atual segue sendo o oficial até você aprovar o Novo —
nada muda sozinho, e o sistema em dual boot continua como está.
