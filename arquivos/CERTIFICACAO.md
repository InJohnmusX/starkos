# Base 1.4.9 — provado vs a testar (honesto)

Sem selo de "certificado/perfeito": teste simulado/código não é
o PC do João com controle, Steam e YouTube reais.

## Provado aqui (simulado, contra a árvore integrada)

- 8 patches integrados na ordem, conflitos resolvidos (mão5×4,
  mão7×4, mão8×7 — detalhe no RELATORIO-INTEGRACAO.md).
- Testes das 8 mãos verdes contra a integrada (3 com harness
  adaptado à integração, falhas originais eram do harness).
- Varredura afetada verde; 3 falhas pré-existentes idênticas na
  1.4.8 (não regressão).
- Sintaxe: py_compile backend/empacotador, bash -n
  session/build, scripts da shell compilam (teste mão 5).
- Empacotamento local da atualização gera pacote 1.4.9 com
  33 arquivos e destinos conhecidos (simulação, sem publicar).
- Produção 1.4.8 intacta (md5 antes/depois), PC não tocado.

## A testar (só o PC do João prova)

- Atualizar 1.4.8 → 1.4.9 de verdade: baixar, aplicar,
  reiniciar, entrar, versão certa na tela.
- Download Steam escondido em partida fria (login demorado):
  espera, retenta 1×, erro honesto DL-STEAM-TEMPO; jogo Steam
  abrindo direto sem abrir o aplicativo.
- Capas preenchendo cada bloco em Meus jogos (inclusive tiles
  vazios "Sem recente" com texto sobreposto vistos na prévia).
- Guide PS5: fica aberta, Personalizar desce por todos (15
  ícones com Cursor), notícias de jogos, fundo limpo sem
  cinza/recursão em jogo e app, Cursor liga/desliga pela Guide.
- Buscar na home + busca universal achando instalado/lojas/
  vídeo, tudo pela cruzinha, B sempre sai.
- Roblox/Sober tela cheia, Continue clicável com Cursor
  automático, bloco ao vivo sem home dentro da home.
- Jogo: controle/áudio, Guide/home leve atrás do jogo, fechar
  fecha mesmo, nada abre aleatório atrás.
- Revisão do Claude na base 1.4.9 (recado pendente de
  publicação — ver RELATORIO-INTEGRACAO.md).
- Mão 9: notícias oficiais Steam com foto (fallback capa) e
  Personalizar afastado — teste 16/16 + afetados verdes; foto/
  hora/navegação reais seguem a testar no PC.
