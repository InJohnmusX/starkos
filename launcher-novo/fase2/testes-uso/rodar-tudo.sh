#!/usr/bin/env bash
# Suíte de prova da Fase 2 INTEGRADA. Uso: ./rodar-tudo.sh fase2
#  1) adaptador de referência (38) + cruzamento fixtures (8) [Fase 1]
#  2) unitários (npm test: Fase 1 + Guide + teclado + Cursor +
#     integração dos contratos)
#  3) YouTube: main/preload (10) + tema (20) + ícone Jogos (16)
#  4) uso headless 1920x1080 só cruzinha/A/B/meio: Fase 1 (53),
#     Guide (51), teclado (17), jornada integrada Fase 2 (26)
set -u
cd "$(dirname "$0")"
falhas=0
node testes-adaptador.mjs || falhas=1
node cruzamento-maos-ab.mjs || falhas=1
(cd .. && npm test) || falhas=1
node youtube/teste-main.mjs || falhas=1
node youtube/teste-tema.mjs || falhas=1
node youtube/teste-icone-jogos.mjs || falhas=1
node uso-integrado.mjs || falhas=1
node uso-guide.mjs || falhas=1
node uso-teclado.mjs || falhas=1
node uso-fase2.mjs || falhas=1
if [ -n "${ELECTRON:-}" ] || [ -x ../node_modules/.bin/electron ] || [ -x /tmp/stark-electron/node_modules/.bin/electron ]; then
  node smoke-electron.mjs || falhas=1
else
  echo "smoke Electron PULADO (sem binário; ELECTRON=/caminho/electron p/ rodar)"
fi
echo "== rodar-tudo fase2: $([ $falhas -eq 0 ] && echo TUDO VERDE || echo HOUVE FALHA) =="
exit $falhas
