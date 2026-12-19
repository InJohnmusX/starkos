'use strict';
/*
 * Fase 4: compila o StarkOSInvisivel.exe (build-helper/) com o csc do
 * .NET Framework que já vem no Windows — nada é baixado. Mesmo jeito
 * do compilar-ajudante.js da Fase 2. Caminho sem número de versão
 * (o arquivo de estado e o atalho de restaurar apontam p/ ele).
 * Fora do Windows: só confere a fonte.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const fonte = path.join(raiz, 'ajudante', 'StarkOSInvisivel.cs');
const cs = fs.readFileSync(fonte, 'utf8');
if (!cs.includes('StarkOSInvisivel 1')) {
  console.error('fonte do ajudante invisível sem a marca de versão esperada');
  process.exit(1);
}
console.log('fonte do ajudante invisível conferida: ' + fonte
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
const exe = path.join(dir, 'StarkOSInvisivel.exe');
execFileSync(csc, ['/nologo', '/target:winexe', '/platform:x64',
  '/optimize+', '/out:' + exe, fonte], { stdio: 'inherit' });
const v = execFileSync(exe, ['--versao'],
  { encoding: 'utf8', timeout: 15000 }).trim();
if (v !== 'StarkOSInvisivel 1') {
  console.error('ajudante invisível compilado não respondeu certo: ' + v);
  process.exit(1);
}
console.log('ajudante invisível compilado e conferido: ' + exe + ' (' + v + ')');
