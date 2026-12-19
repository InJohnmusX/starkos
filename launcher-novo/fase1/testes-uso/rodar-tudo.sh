#!/usr/bin/env bash
# Suíte de prova da Fase 1 INTEGRADA. Uso: ./rodar-tudo.sh fase1
#  1) adaptador de referência da mão-testes (38) sobre fixtures reais
#  2) cruzamento fixtures x parsers/selos do src integrado (8)
#  3) testes unitários/integração do app (npm test: mão-main + integração)
#  4) YouTube: main/preload (10) + tema na fixture Leanback (20)
#  5) uso headless real: renderer + adaptador real, cruzinha/A/B (53)
set -u
cd "$(dirname "$0")"
falhas=0
node testes-adaptador.mjs || falhas=1
node cruzamento-maos-ab.mjs || falhas=1
(cd .. && npm test) || falhas=1
node youtube/teste-main.mjs || falhas=1
node youtube/teste-tema.mjs || falhas=1
node uso-integrado.mjs || falhas=1
# Smoke Electron real (9): só se houver binário (ELECTRON= ou node_modules)
if [ -n "${ELECTRON:-}" ] || [ -x ../node_modules/.bin/electron ] || [ -x /tmp/stark-electron/node_modules/.bin/electron ]; then
  node smoke-electron.mjs || falhas=1
else
  echo "smoke Electron PULADO (sem binário; ELECTRON=/caminho/electron p/ rodar)"
fi
echo "== rodar-tudo fase1: $([ $falhas -eq 0 ] && echo TUDO VERDE || echo HOUVE FALHA) =="
exit $falhas
