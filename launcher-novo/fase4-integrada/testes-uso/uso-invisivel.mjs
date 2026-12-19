// Uso da Fase 4 como o João usa, em simulação: o InvisivelMain DE
// VERDADE conversa por processo e pipe de verdade com o ajudante de
// teste (mesma regra do StarkOSInvisivel.cs, num Windows de mentira).
// Precisa de mcs + mono (fora disso: PULADO, não "passou").
//   node testes-uso/uso-invisivel.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { InvisivelMain } = require('../src/invisivel-main.js');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.join(aqui, '..');
const tmp = mkdtempSync(path.join(tmpdir(), 'inv-uso-'));
const host = path.join(tmp, 'host.exe');
try {
  execFileSync('mcs', ['-nologo', '-define:TESTE', '-out:' + host,
    path.join(raiz, 'ajudante', 'StarkOSInvisivel.cs'), path.join(raiz, 'testes-csharp', 'FakeWin.cs'),
    path.join(raiz, 'testes-csharp', 'HostTeste.cs')], { stdio: 'pipe' });
} catch (e) {
  if (e.code === 'ENOENT') { // só sem mcs pula; C# quebrado FALHA
    console.log('uso-invisivel PULADO (sem mcs/mono nesta máquina)');
    process.exit(0);
  }
  console.log('uso-invisivel FALHOU compilando o C#: ' + String(e.stderr || e.message));
  process.exit(1);
}
const estado = path.join(tmp, 'invisivel-estado.txt');
let ok = 0, falhou = 0;
const C = (c, m) => { if (c) ok++; else falhou++; console.log((c ? 'OK      ' : 'FALHOU  ') + m); };
const dorme = ms => new Promise(r => setTimeout(r, ms));

function abrir(extra = []) {
  const ev = []; const linhas = [];
  let proc = null;
  const m = new InvisivelMain({
    spawn: (exe, args) => {
      proc = spawn('mono', [host, ...args.slice(0, 2), estado, ...extra]);
      proc.stdout.on('data', d => { for (const l of String(d).split('\n')) if (l.trim()) linhas.push(l.trim()); });
      return proc;
    },
    exe: 'StarkOSInvisivel.exe', pidLauncher: 4242, hwndCasa: '500', pastaEstado: tmp,
    meusPids: [4242], plataforma: 'win32', aoEvento: e => ev.push(e),
  });
  return { m, ev, linhas, mundo: l => { proc.stdin.write('!' + l + '\n'); }, proc: () => proc };
}
async function foto(a) {
  const n = a.linhas.length; a.mundo('estado');
  for (let i = 0; i < 60 && !a.linhas.slice(n).some(l => l.startsWith('MUNDO|')); i++) await dorme(25);
  const l = a.linhas.slice(n).reverse().find(x => x.startsWith('MUNDO|')) || '';
  return Object.fromEntries(l.split('|').slice(1).map(x => x.split('=')));
}
const tem = (a, tipo, f = () => true) => a.ev.some(e => e.tipo === tipo && f(e));
async function espera(a, tipo, f = () => true, ms = 3000) {
  for (let t = 0; t < ms; t += 25) { if (tem(a, tipo, f)) return true; await dorme(25); }
  return false;
}
const ORIGINAL = { barra: '1', area: '0,0,1920,1040', papel: 'original', cor: String(0x3A6EA5), icones: '1', toast: '1', gamebar: 'ausente', foco: '0' };

// 1) Abre o StarkOS
const a = abrir();
a.m.iniciar();
C(await espera(a, 'estado'), 'StarkOS abriu: ajudante PRONTO e Windows escondido (ESTADO)');
let f = await foto(a);
C(f.barra === '0' && f.area === '0,0,1920,1080' && f.papel === 'nenhum' && f.cor === '0' && f.icones === '0'
  && f.toast === '0' && f.gamebar === '0' && f.foco === '2', 'barra fora, tela inteira, fundo preto, ícones fora, avisos/Game Bar fora, foco só alarmes');

// 2) Abre o Stumble pela Steam: Steam aparece antes, depois o jogo
a.m.esperarApp(60, 'jogo');
await dorme(100);
a.mundo('janela 300 3000 steamwebhelper');
await dorme(150);
C(!tem(a, 'app'), 'a janela da Steam ("Iniciando...") não vira o jogo');
a.mundo('janela 80 888 stumbleguys UnityWndClass');
C(await espera(a, 'app', e => e.pid === 888 && e.categoria === 'jogo'), 'janela do jogo apareceu: adotada como jogo (APP|888)');
f = await foto(a);
C(f.frente === '80' && !f.feito.includes('telacheia'), 'jogo na frente, estilo da janela intocado');

// 3) Win+D sem querer
a.mundo('desktop'); await dorme(150);
f = await foto(a);
C(f.frente === '80', 'área de trabalho apareceu com o jogo aberto: o jogo volta pra frente');

// 4) Explorer reiniciou no meio do jogo
a.mundo('explorer');
C(await espera(a, 'explorer-reiniciou'), 'Explorer reiniciou: aviso chegou');
f = await foto(a);
C(f.barra === '0' && f.icones === '0' && f.area === '0,0,1920,1080', 'barra e ícones escondidos de novo, sem matar nada');
a.mundo('barra'); await dorme(400);
f = await foto(a);
C(f.barra === '0', 'barra que voltou sozinha (sem aviso) some no tique');

// 5) Fecha o jogo: home volta; Steam pula atrás e some
a.mundo('fecha 80 888');
C(await espera(a, 'fechou', e => e.pid === 888), 'jogo fechou: FECHOU');
f = await foto(a);
C(f.frente === '500', 'home do StarkOS na frente');
a.mundo('janela 301 3000 steamwebhelper');
C(await espera(a, 'frente-estranha'), 'janela da Steam que pulou atrás: minimizada (FRENTE_ESTRANHA)');
f = await foto(a);
C(f.frente === '500' && f.feito.includes('minimizar:301'), 'home continua na frente');

// 6) Abre o Spotify direto pelo StarkOS
a.mundo('janela 70 777 spotify'); await dorme(50);
a.m.abrirApp(777, 'app');
C(await espera(a, 'app', e => e.pid === 777 && e.categoria === 'app'), 'Spotify aberto: adotado como app');
f = await foto(a);
C(f.feito.includes('telacheia:70') && f.frente === '70', 'app em tela cheia sem borda, na frente');
a.mundo('janela 71 777 spotify #32770 dono'); await dorme(150);
f = await foto(a);
C(!f.feito.includes('trazer') && f.frente === '71', 'diálogo do app (salvar/abrir) fica, ninguém briga');

// 7) Pedido de permissão (UAC) ao instalar algo
a.mundo('janela 90 5000 consent Credential'); await dorme(150);
f = await foto(a);
C(f.frente === '90' && !f.feito.includes('trazer') && !f.feito.includes('minimizar'), 'tela de permissão (UAC): StarkOS não briga nem minimiza');
C(await espera(a, 'aviso', e => e.qual === 'uac'), 'main recebe AVISO|uac (para o Cursor/teclado ajudarem)');

// 8) Atualização do launcher: segura, o novo herda
a.m.voltar();
a.m.atualizar(30);
C(await espera(a, 'segurando', e => e.segundos === 30), 'atualizar: ajudante segurando 30 s');
a.mundo('paimorreu'); await dorme(400);
f = await foto(a);
C(f.barra === '0' && f.papel === 'nenhum' && f.icones === '0', 'launcher fechou para atualizar: NADA reapareceu (sem área de trabalho piscando)');
C(existsSync(estado), 'arquivo com os originais continua lá para o novo ajudante');
const b = abrir(['escondido']);
b.m.iniciar();
C(await espera(b, 'estado'), 'launcher novo: ajudante novo PRONTO e ligado');
a.mundo('assumir');
await dorme(300);
C(a.linhas.includes('ASSUMIDO'), 'ajudante antigo saiu SEM restaurar (ASSUMIDO)');
const fa = Object.fromEntries((a.linhas.reverse().find(l => l.startsWith('MUNDO|')) || '').split('|').slice(1).map(x => x.split('=')));
C(fa.barra === '0' && fa.toast === '0', 'na saída do antigo o mundo seguia escondido');

// 9) Voltar pro Windows normal (Ajustes > sair do StarkOS)
b.m.parar();
await espera(b, 'restaurado');
await dorme(200);
const fb = Object.fromEntries((b.linhas.slice().reverse().find(l => l.startsWith('MUNDO|')) || '').split('|').slice(1).map(x => x.split('=')));
const bate = Object.entries(ORIGINAL).every(([k, v]) => fb[k] === v);
C(bate, 'voltou pro Windows: tudo igual ao de ANTES do StarkOS (herdado pelo ajudante novo): '
  + Object.entries(ORIGINAL).map(([k]) => k + '=' + fb[k]).join(' '));
C(!existsSync(estado), 'arquivo de estado apagado depois de restaurar');

// 10) Queda feia: ajudante e launcher morrem juntos -> --restaurar
const c = abrir(); c.m.iniciar(); await espera(c, 'estado');
c.proc().kill('SIGKILL'); c.m.parando = true; await dorme(200);
C(existsSync(estado), 'queda sem restaurar: originais seguem no arquivo');
const r = spawn('mono', [host, '1', '500', estado, 'escondido']);
let rl = ''; r.stdout.on('data', d => { rl += d; });
r.stdin.write('sair\n');
await new Promise(res => r.on('exit', res));
const fr = Object.fromEntries((rl.split('\n').find(l => l.startsWith('MUNDO|')) || '').split('|').slice(1).map(x => x.split('=')));
C(Object.entries(ORIGINAL).every(([k, v]) => fr[k] === v), 'próxima vez restaura pelo arquivo: Windows igual ao original');

try { b.proc().kill(); } catch (e) {}
rmSync(tmp, { recursive: true, force: true });
console.log(ok + ' passou, ' + falhou + ' falhou');
process.exit(falhou ? 1 : 0);
