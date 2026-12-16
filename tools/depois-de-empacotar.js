// Roda dentro da publicação (electron-builder, afterPack): compila o
// ajudante como executável próprio e coloca ele na pasta resources do app
// instalado (StarkOSAjudante.exe, ao lado do app.asar). É esse caminho exato
// que o isolamento do controle libera — nunca o powershell.exe.
// Se a compilação falhar, a publicação para aqui em vez de sair sem o
// ajudante (o StarkOS cairia na reserva e o isolamento não ligaria).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

exports.default = async function (context) {
  const raiz = path.join(__dirname, '..');
  execFileSync(process.execPath, [path.join(raiz, 'tools', 'compilar-ajudante.js')], { stdio: 'inherit' });
  const origem = path.join(raiz, 'build-helper', 'StarkOSAjudante.exe');
  const destino = path.join(context.appOutDir, 'resources', 'StarkOSAjudante.exe');
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(origem, destino);
  console.log('ajudante próprio no app: ' + destino);
};
