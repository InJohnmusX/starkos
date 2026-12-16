// Compila o ajudante do StarkOS como executável próprio
// (build-helper/StarkOSAjudante.exe), a partir do MESMO código C# que o
// main.js guarda dentro do HELPER_PS. Roda no Windows (publicação) com o
// compilador que já vem no .NET Framework — nada é baixado.
//
// Por que executável próprio: quem lê o controle é o ajudante. Com o
// isolamento do controle (HidHide), só programas liberados enxergam o
// controle escondido. Liberar o powershell.exe seria inseguro (qualquer
// script enxergaria); liberar só este caminho exato, não.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(raiz, 'main.js'), 'utf8').replace(/\r\n/g, '\n');
const m = main.match(/const HELPER_PS = `[\s\S]*?-TypeDefinition @'\n([\s\S]*?)\n'@/);
if (!m) { console.error('não achei o código C# do ajudante no main.js'); process.exit(1); }
const cs = m[1];
if (cs.includes('\\')) { console.error('C# do ajudante com barra invertida: isso já quebrou o ajudante antes'); process.exit(1); }

const entrada = `
// Entrada do executável próprio: mesmos argumentos que o script passava.
public static class StarkAjudanteMain {
  public static int Main(string[] args) {
    if (args.Length == 1 && args[0] == "--versao") { System.Console.WriteLine("StarkOSAjudante 1"); return 0; }
    if (args.Length < 5) return 2;
    int pid; long hwnd;
    if (!int.TryParse(args[0], out pid) || !long.TryParse(args[1], out hwnd)) return 2;
    StarkHelper.outFile = args[3] == "none" ? null : args[3];
    StarkHelper.token = args[4];
    StarkHelper.Run(pid, hwnd, args[2]);
    return 0;
  }
}
`;

const dir = path.join(raiz, 'build-helper');
fs.mkdirSync(dir, { recursive: true });
const fonte = path.join(dir, 'ajudante.cs');
fs.writeFileSync(fonte, cs + entrada, 'utf8');
console.log('código do ajudante extraído: ' + fonte);

if (process.platform !== 'win32') {
  console.log('fora do Windows: só extraí o código (a compilação é na publicação)');
  process.exit(0);
}
const windir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
const csc = [
  path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
].find(p => fs.existsSync(p));
if (!csc) { console.error('compilador C# do Windows não encontrado'); process.exit(1); }
const exe = path.join(dir, 'StarkOSAjudante.exe');
execFileSync(csc, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/out:' + exe, '/r:System.Drawing.dll', fonte], { stdio: 'inherit' });
const v = execFileSync(exe, ['--versao'], { encoding: 'utf8', timeout: 15000 }).trim();
if (v !== 'StarkOSAjudante 1') { console.error('ajudante compilado não respondeu certo: ' + v); process.exit(1); }
console.log('ajudante compilado e conferido: ' + exe + ' (' + v + ')');
