'use strict';
/*
 * Compila o ajudante nativo como executável próprio
 * (build-helper/StarkOSNovoAjudante.exe) com o csc do .NET
 * Framework que já vem no Windows — nada é baixado.
 *
 * Por que executável próprio em caminho estável: quem lê o
 * controle é o ajudante; com o HidHide, só programas liberados
 * enxergam o controle escondido. Liberar powershell.exe seria
 * inseguro; liberar só este caminho exato, não. A pasta de
 * destino NÃO pode ter número de versão (mudaria a cada
 * atualização e quebraria a whitelist).
 *
 * Fora do Windows: só confere a fonte (a compilação é na
 * publicação, no PC/CI Windows — a testar lá).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const fonte = path.join(raiz, 'ajudante', 'StarkOSNovoAjudante.cs');
const cs = fs.readFileSync(fonte, 'utf8');
if (!cs.includes('StarkOSNovoAjudante 1')) {
  console.error('fonte do ajudante sem a marca de versão esperada');
  process.exit(1);
}
console.log('fonte do ajudante conferida: ' + fonte
  + ' (' + cs.split('\n').length + ' linhas)');

if (process.platform !== 'win32') {
  console.log('fora do Windows: só conferi a fonte '
    + '(a compilação é na publicação)');
  process.exit(0);
}

const windir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
const csc = [
  path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
].find(p => fs.existsSync(p));
if (!csc) {
  console.error('compilador C# do Windows não encontrado');
  process.exit(1);
}
const dir = path.join(raiz, 'build-helper');
fs.mkdirSync(dir, { recursive: true });
const exe = path.join(dir, 'StarkOSNovoAjudante.exe');
execFileSync(csc, ['/nologo', '/target:winexe', '/platform:x64',
  '/optimize+', '/out:' + exe, fonte], { stdio: 'inherit' });
const v = execFileSync(exe, ['--versao'],
  { encoding: 'utf8', timeout: 15000 }).trim();
if (v !== 'StarkOSNovoAjudante 1') {
  console.error('ajudante compilado não respondeu certo: ' + v);
  process.exit(1);
}
console.log('ajudante compilado e conferido: ' + exe + ' (' + v + ')');
