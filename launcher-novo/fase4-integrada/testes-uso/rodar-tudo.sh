#!/usr/bin/env bash
# Suíte de prova da Fase 4 INTEGRADA. Uso: ./rodar-tudo.sh fase4
#  1) adaptador de referência (38) + cruzamento fixtures (8) [Fase 1]
#  2) unitários (npm test) + simulação Cursor cruzinha/A/X/B
#     (A esquerdo, X direito, B voltar — mapa do 1.42.7)
#  3) YouTube: main/preload + tema + ícone Jogos
#  4) uso headless 1920x1080 só controle simulado: Fase 1, Guide,
#     teclado, jornada Fase 2, Snap/YouTube, Navegador,
#     Perfil/Ajustes/Galeria
set -u
cd "$(dirname "$0")"
falhas=0
node testes-adaptador.mjs || falhas=1
node cruzamento-maos-ab.mjs || falhas=1
(cd .. && npm test) || falhas=1
node uso-cursor-axb.mjs || falhas=1
node youtube/teste-main.mjs || falhas=1
node youtube/teste-tema.mjs || falhas=1
node youtube/teste-icone-jogos.mjs || falhas=1
node uso-integrado.mjs || falhas=1
node uso-guide.mjs || falhas=1
node uso-teclado.mjs || falhas=1
node uso-fase2.mjs || falhas=1
node uso-snap-youtube.mjs || falhas=1
node uso-navegador.mjs || falhas=1
node uso-perfil-ajustes.mjs || falhas=1
node uso-invisivel.mjs || falhas=1
if [ -n "${ELECTRON:-}" ] || [ -x ../node_modules/.bin/electron ] || [ -x /tmp/stark-electron/node_modules/.bin/electron ]; then
  node smoke-electron.mjs || falhas=1
else
  echo "smoke Electron PULADO (sem binário; ELECTRON=/caminho/electron p/ rodar)"
fi
echo "== rodar-tudo fase4: $([ $falhas -eq 0 ] && echo TUDO VERDE || echo HOUVE FALHA) =="
exit $falhas
