// Tira de dentro do main.js os scripts do Windows (PowerShell e C#) para testar separado
const fs = require('fs'), path = require('path');
const src = ['main.js', 'console-main.js'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n').replace(/\r\n/g, '\n');
const out = path.join(__dirname, 'tmp'); fs.mkdirSync(out, { recursive: true });
const names = [...src.matchAll(/^const ([A-Z_]+_PS) = (String\.raw)?`/gm)].map(m => m[1]);
const ctx = {};
for (const n of names) {
  const i = src.indexOf('const ' + n + ' = ');
  // acha o fim do texto (crase que fecha seguida de ;)
  let j = src.indexOf('`;\n', src.indexOf('`', i) + 1);
  const code = src.slice(i, j + 2).replace('const ' + n, 'ctx.' + n);
  try { eval(code); } catch (e) { console.error('não deu pra ler ' + n + ': ' + e.message); process.exitCode = 1; continue; }
  fs.writeFileSync(path.join(out, n + '.ps1'), '﻿' + ctx[n], 'utf8');
  // C# de dentro do script
  const cs = [...ctx[n].matchAll(/-TypeDefinition @'\r?\n([\s\S]*?)\r?\n'@/g)].map(m => m[1]);
  cs.forEach((c, k) => fs.writeFileSync(path.join(out, n + (k ? '-' + k : '') + '.cs'), c, 'utf8'));
}
console.log('scripts extraídos: ' + names.join(', '));
