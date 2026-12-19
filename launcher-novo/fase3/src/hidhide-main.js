// Isolamento do controle (HidHide): com o menu do botão do meio ou o teclado
// do StarkOS abertos por cima de um jogo, o controle some para os outros
// programas (o jogo não mexe por trás) e continua visível só para o StarkOS
// e para o ajudante dele (StarkOSAjudante.exe, executável próprio).
//
// Regras de segurança (não afrouxar):
// - A lista de liberados recebe SÓ os caminhos exatos do StarkOS.exe e do
//   StarkOSAjudante.exe. NUNCA liberar powershell.exe: qualquer script
//   passaria a enxergar o controle escondido.
// - Se o ajudante estiver rodando via powershell.exe (reserva, quando o
//   executável próprio não existe), o isolamento NÃO liga: ligar esconderia
//   o controle do próprio ajudante e o jogador ficaria sem controle no menu.
// - O cloak (esconder) só fica ligado com menu/teclado abertos. Fechar,
//   voltar, enviar, ir pro Windows, fechar o StarkOS ou atualizar desliga.
//   Um vigia interno confere a cada poucos segundos e desliga se sobrar
//   ligado fora do menu/teclado; na abertura o StarkOS também desliga um
//   cloak que tenha sobrado de um fechamento brusco.
// - Sem o HidHide instalado, nada muda: o comportamento é o de antes e o
//   aviso do limite continua honesto (ver avisaLimiteControle no main.js).
// - Só acrescenta nas listas do HidHide (nunca apaga o que o jogador ou
//   outro programa colocou lá) e força o modo normal (sem inversão: na
//   inversão, quem está na lista é quem NÃO vê o controle).
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');

function cliCandidatos() {
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files'].filter(Boolean);
  const rel = [
    'Nefarius Software Solutions\\HidHide\\HidHideCLI.exe',
    'Nefarius Software Solutions e.U.\\HidHide\\HidHideCLI.exe',
    'Nefarius Software Solutions\\HidHide\\x64\\HidHideCLI.exe',
    'Nefarius Software Solutions e.U.\\HidHide\\x64\\HidHideCLI.exe'
  ];
  const out = [];
  for (const base of pf) for (const r of rel) out.push(path.join(base, r));
  return out;
}
function achaCli() {
  if (process.platform !== 'win32') return null;
  for (const c of cliCandidatos()) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  return null;
}
const norm = s => String(s || '').trim().replace(/^"|"$/g, '').replace(/\//g, '\\').toLowerCase();
// A lista do HidHide pode guardar o caminho na forma do Windows
// (C:\...\StarkOS.exe) ou na forma do aparelho (\Device\HarddiskVolume3\...).
// Confere pelo final do caminho, que é o mesmo nas duas formas.
function listaTem(linhas, exe) {
  const alvo = norm(exe);
  const partes = alvo.split('\\').filter(Boolean);
  const cauda = '\\' + partes.slice(-3).join('\\'); // ex.: \programs\starkos\starkos.exe
  const cauda2 = '\\' + partes.slice(-2).join('\\');
  return linhas.some(l => { const n = norm(l); return n === alvo || n.endsWith(cauda) || n.endsWith(cauda2); });
}

function init(opts) {
  const log = (opts && opts.log) || (() => {});
  const starkExe = opts.starkExe;          // caminho exato do StarkOS.exe
  const helperExe = opts.helperExe;        // caminho exato do StarkOSAjudante.exe (pode não existir)
  const helperKind = opts.helperKind;      // () => 'exe' | 'ps' | null (como o ajudante está rodando)
  const menuOuTecladoAberto = opts.menuOuTecladoAberto; // () => bool
  const avisaProblema = opts.avisaProblema || (() => {});
  const adminRun = opts.adminRun || null; // (exe, argsTexto) => Promise<{ok,out,err}|null>: roda como administrador pela tarefa do StarkOS
  const avisaCalmo = opts.avisaCalmo || (() => {}); // aviso uma vez, sem relatório de problema
  const fastCloak = opts.fastCloak || null; // (on) => bool: ajudante ja elevado roda SO o HidHideCLI --cloak-on/off na hora

  const cli = achaCli();
  let ready = false;        // listas conferidas e ajudante próprio: pode esconder
  let motivo = cli ? 'conferindo' : 'sem-hidhide';
  let desired = false;      // menu/teclado pediram esconder
  let actual = null;        // estado conhecido do cloak (null = ainda não sei)
  let emergency = false;    // jogador pediu "Mostrar o controle para tudo"
  let devices = 0;
  let lastEnsure = 0;
  let lastEnsureTry = 0;
  let ensurePromise = null; // ensure em andamento: quem pedir de novo espera o mesmo (nada de enfileirar ensure atrás de ensure)
  let cachedEsconder = null; // caminhos de controle do último ensure: com eles, conferir+escrever+verificar vai num job só
  let offTimer = null;
  let chain = Promise.resolve();
  let erroAvisado = false;
  let precisaAdmin = false; // o HidHideCLI negou sem administrador: daqui pra frente vai direto pela tarefa
  let semAdminAvisado = false;

  const negado = r => /acesso negado|access is denied|0x0*5\b|error code 0x/i.test(String((r && r.err) || '') + ' ' + String((r && r.out) || ''));
  const cita = a => /[\s"]/.test(a) ? '"' + String(a).replace(/"/g, '') + '"' : a;
  function runDireto(args, timeout) {
    return new Promise(resolve => {
      execFile(cli, args, { windowsHide: true, timeout: timeout || 8000, maxBuffer: 4e6 }, (e, so, se) => {
        resolve({ ok: !e, out: String(so || ''), err: String(se || (e && e.message) || '') });
      });
    });
  }
  // O HidHideCLI exige administrador: sem ele, TODA chamada volta "acesso
  // negado" e o isolamento nunca liga (foi o que aconteceu no teste do
  // João: menu/teclado abertos e o jogo mexendo atrás). A saída é a tarefa
  // de administrador que o próprio StarkOS já usa pra instalar sem
  // perguntar — o jogador autoriza uma vez nos Ajustes. Sem a tarefa, o
  // StarkOS avisa uma vez, com calma, onde ligar; nada de relatório.
  async function run(args, timeout) {
    if (!cli) return { ok: false, out: '', err: 'sem cli' };
    if (!precisaAdmin) {
      const r = await runDireto(args, timeout);
      // 1.40.11: o CLI sem admin falha com stderr vazio ("Command failed"
      // sem texto de acesso negado): qualquer falha direta tenta a tarefa.
      if (r.ok) return r;
      precisaAdmin = true;
      log('hidhide: o programa do isolamento exige administrador; usando a permissão do StarkOS');
    }
    if (adminRun) {
      const r = await adminRun(cli, args.map(cita).join(' '), timeout).catch(() => null);
      if (r) {
        if (!r.ok && negado(r)) motivo = 'sem-admin';
        return r;
      }
    }
    motivo = 'sem-admin';
    if (!semAdminAvisado) {
      semAdminAvisado = true;
      avisaCalmo('Falta um passo pro isolamento do controle', 'Ligue "Instalar e desinstalar sem perguntar" em Ajustes > Sistema e permissões (confirma uma vez). Aí o jogo para de enxergar o controle com o menu ou o teclado abertos.');
    }
    return { ok: false, out: '', err: 'sem administrador: ligue "Instalar e desinstalar sem perguntar" nos Ajustes' };
  }
  // Várias chamadas ao HidHideCLI num job de administrador SÓ: um script
  // PowerShell elevado roda o CLI uma vez por conjunto de argumentos e
  // devolve saída+código de cada um com marcadores. Antes o ensure eram 3
  // jobs (3 disparos da tarefa); agora, no caminho normal, é 1. A lista de
  // liberados continua sendo só StarkOS+ajudante: o script só chama o CLI
  // com os argumentos que o ensure montou, nada além disso.
  const psExe = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  async function runBatch(sets) {
    if (!cli) return sets.map(() => ({ ok: false, out: '', err: 'sem cli' }));
    if (!precisaAdmin) {
      const rs = [];
      let falhou = false;
      for (const args of sets) { const r = await runDireto(args); rs.push(r); if (!r.ok) { falhou = true; break; } }
      if (!falhou) return rs;
      precisaAdmin = true;
      log('hidhide: o programa do isolamento exige administrador; usando a permissão do StarkOS');
    }
    if (adminRun) {
      const q = x => "'" + String(x).replace(/'/g, "''") + "'";
      const linhas = [
        "$ErrorActionPreference = 'Continue'",
        '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
        '$OutputEncoding = [Text.Encoding]::UTF8',
        '$cli = ' + q(cli),
        '$sets = @()'
      ];
      for (const args of sets) linhas.push('$sets += ,@(' + args.map(q).join(',') + ')');
      linhas.push(
        'for ($i = 0; $i -lt $sets.Count; $i++) {',
        "  Write-Output ('===STARK' + $i + '===')",
        '  $s = $sets[$i]',
        '  $out = & $cli @s 2>&1',
        '  $rc = $LASTEXITCODE; if ($null -eq $rc) { $rc = 1 }',
        '  foreach ($l in @($out)) { Write-Output ([string]$l) }',
        "  Write-Output ('===RC' + $i + '=' + $rc + '===')",
        '}'
      );
      const enc = Buffer.from(linhas.join('\n'), 'utf16le').toString('base64');
      const r = await adminRun(psExe(), '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ' + enc, 30000).catch(() => null);
      if (r) {
        const rs = sets.map((_, i) => {
          const m = String(r.out || '').match(new RegExp('===STARK' + i + '===\\r?\\n([\\s\\S]*?)===RC' + i + '=(\\d+)==='));
          if (!m) return null;
          const out = m[1].replace(/\r?\n$/, '');
          const ok = m[2] === '0';
          return { ok, out, err: ok ? '' : out };
        });
        if (rs.every(Boolean)) {
          if (rs.some(x => !x.ok && negado(x))) motivo = 'sem-admin';
          return rs;
        }
        log('hidhide: resposta do job de administrador não deu pra ler; tratando como falha');
        return sets.map(() => ({ ok: false, out: '', err: (r.err || 'resposta ilegível do job de administrador').slice(0, 200) }));
      }
    }
    motivo = 'sem-admin';
    if (!semAdminAvisado) {
      semAdminAvisado = true;
      avisaCalmo('Falta um passo pro isolamento do controle', 'Ligue "Instalar e desinstalar sem perguntar" em Ajustes > Sistema e permissões (confirma uma vez). Aí o jogo para de enxergar o controle com o menu ou o teclado abertos.');
    }
    return sets.map(() => ({ ok: false, out: '', err: 'sem administrador: ligue "Instalar e desinstalar sem perguntar" nos Ajustes' }));
  }
  // Uma chamada ao HidHide por vez: só um programa pode abrir o aparelho
  // dele de cada vez, e chamadas atropeladas falhariam à toa.
  function fila(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

  const writeArgs = esconder => {
    const args = ['--inv-off'];
    if (starkExe) args.push('--app-reg', starkExe);
    if (helperExe) args.push('--app-reg', helperExe);
    for (const d of esconder) args.push('--dev-hide', d);
    return args;
  };
  const STATE_ARGS = ['--inv-state', '--cloak-state', '--app-list', '--dev-list'];
  async function ensureInner() {
    lastEnsureTry = Date.now();
    if (!cli) { ready = false; motivo = 'sem-hidhide'; return status(); }
    // Controles de jogo presentes agora (o de verdade; virtual de outro
    // programa, tipo ViGEm, fica fora: esconder ele quebraria quem usa).
    // Com a lista de controles do ensure anterior em cache, listar +
    // escrever + conferir vai num job de administrador só; se o controle
    // mudou, escreve/confere de novo com a lista nova (aí são 2 jobs, raro).
    let gaming, w = null, st = null, esconderUsado = null;
    if (cachedEsconder && cachedEsconder.length) {
      esconderUsado = cachedEsconder;
      [gaming, w, st] = await runBatch([['--dev-gaming'], writeArgs(cachedEsconder), STATE_ARGS]);
    } else {
      gaming = await run(['--dev-gaming']);
    }
    let esconder = [];
    if (gaming.ok) {
      try {
        const lista = JSON.parse(gaming.out.slice(gaming.out.indexOf('[')));
        for (const cont of lista || []) {
          for (const d of (cont && cont.devices) || []) {
            if (d.present === false) continue;
            const nome = String((cont && cont.friendlyName) || '') + ' ' + String(d.description || '');
            if (/vigem|virtual/i.test(nome)) continue;
            if (d.deviceInstancePath) esconder.push(d.deviceInstancePath);
            if (d.xusbDeviceInstancePath) esconder.push(d.xusbDeviceInstancePath);
            // Xbox/XInput lê pelo aparelho "pai" (USB\...): sem esconder ele
            // também, o jogo continua enxergando o controle. Em controle
            // comum esse pai pode juntar outras funções, então só esconde o
            // pai quando é Xbox/XInput mesmo.
            const xbox = !!d.xusbDeviceInstancePath || /xbox|xusb/i.test(nome) || String(d.vendor || '').toLowerCase().includes('045e');
            if (xbox && d.baseContainerDeviceInstancePath) esconder.push(d.baseContainerDeviceInstancePath);
          }
        }
      } catch (e) { log('hidhide: não consegui ler a lista de controles: ' + e.message); }
    }
    esconder = [...new Set(esconder)];
    devices = esconder.length;

    const mesmaLista = esconderUsado && esconderUsado.length === esconder.length && esconder.every(d => esconderUsado.includes(d));
    if (!mesmaLista) {
      // Acrescenta (sem apagar nada de ninguém): modo normal, só o StarkOS e
      // o ajudante próprio liberados, controles de jogo escondidos.
      // Escrever + conferir num job só.
      [w, st] = await runBatch([writeArgs(esconder), STATE_ARGS]);
      esconderUsado = esconder;
    }
    if (!w.ok) {
      ready = false; if (motivo !== 'sem-admin') motivo = 'erro';
      log('hidhide: não consegui preparar o isolamento: ' + w.err.slice(0, 200));
      return status();
    }
    // Confere o que ficou gravado antes de confiar.
    cachedEsconder = esconder;
    if (!st.ok) { ready = false; if (motivo !== 'sem-admin') motivo = 'erro'; log('hidhide: não consegui conferir o isolamento: ' + st.err.slice(0, 200)); return status(); }
    const linhas = st.out.split(/\r?\n/);
    if (/--cloak-on/.test(st.out)) actual = true; else if (/--cloak-off/.test(st.out)) actual = false;
    const invOff = /--inv-off/.test(st.out);
    const apps = linhas.filter(l => /--app-reg/.test(l)).map(l => l.replace(/^\s*--app-reg\s*/i, ''));
    const devs = linhas.filter(l => /--dev-hide/.test(l)).map(l => l.replace(/^\s*--dev-hide\s*/i, ''));
    const starkOk = !!starkExe && listaTem(apps, starkExe);
    const helperOk = !!helperExe && listaTem(apps, helperExe);
    const devsOk = esconder.every(d => devs.some(x => norm(x) === norm(d)));
    lastEnsure = Date.now();
    if (!esconder.length) {
      // nenhum controle encontrado pra esconder: cloak ligaria sem esconder
      // nada e o jogo continuaria mexendo atrás, com o StarkOS achando que
      // isolou. Não-pronto honesto até um controle aparecer.
      ready = false; motivo = 'sem-controle';
      log('hidhide: nenhum controle de jogo encontrado pra esconder; isolamento não liga');
      return status();
    }
    if (!invOff || !starkOk || !helperOk || !devsOk) {
      ready = false; motivo = 'incompleto';
      log('hidhide: isolamento incompleto (inversão desligada=' + invOff + ', StarkOS liberado=' + starkOk + ', ajudante liberado=' + helperOk + ', controles escondidos=' + devsOk + ')');
      return status();
    }
    if (helperKind() !== 'exe') {
      // Sem o executável próprio, quem lê o controle é o powershell.exe.
      // Liberar ele seria inseguro e esconder sem liberar deixaria o
      // jogador sem controle no menu: então não esconde.
      ready = false; motivo = 'ajudante-sem-executavel';
      log('hidhide: listas prontas, mas o ajudante não está no executável próprio; isolamento não liga');
      return status();
    }
    ready = true; motivo = 'pronto'; erroAvisado = false;
    log('hidhide: isolamento pronto (' + devices + ' caminho(s) de controle escondido(s); liberados só StarkOS e ajudante)');
    return status();
  }
  function ensure() {
    if (ensurePromise) return ensurePromise; // já tem um rodando/na fila: espera ele, não enfileira outro
    const p = fila(ensureInner);
    ensurePromise = p;
    const limpar = () => { if (ensurePromise === p) ensurePromise = null; };
    p.then(limpar, limpar);
    return p;
  }

  async function applyInner() {
    if (!cli) return status();
    // Menu/teclado pediram: confere as listas se estão velhas ou se ainda
    // não ficaram prontas (ex.: ajudante acabou de subir no executável).
    // cache de 5 min quando já está pronto (antes era 15 s: job atrás de
    // job); não-pronto tenta de novo no máximo a cada 30 s ao abrir o menu
    if (desired && !emergency && helperKind() === 'exe' && !ready && Date.now() - lastEnsureTry > 30000) await ensureInner();
    else if (desired && ready && Date.now() - lastEnsure > 300000) ensure(); // conferência velha em segundo plano, sem atrasar o cloak
    const quer2 = desired && ready && !emergency && helperKind() === 'exe';
    if (desired && !quer2) log('hidhide: menu/teclado pediram isolamento, mas ele não está pronto (' + motivo + ')');
    if (quer2 === actual) return status();
    const r = await run([quer2 ? '--cloak-on' : '--cloak-off']);
    if (r.ok) {
      actual = quer2;
      log('hidhide: controle ' + (quer2 ? 'escondido dos outros programas (menu/teclado abertos)' : 'visível para tudo de novo'));
    } else {
      log('hidhide: não consegui ' + (quer2 ? 'esconder' : 'mostrar') + ' o controle: ' + r.err.slice(0, 200));
      if (quer2 && !erroAvisado) {
        erroAvisado = true;
        avisaProblema('O isolamento do controle não ligou', 'O menu e o teclado funcionam igual, mas neste jogo o controle pode mexer no personagem por trás. Aviso do StarkOS, não é punição do jogo.');
      }
      if (!quer2) actual = null; // tenta de novo no vigia: nunca deixar escondido fora do menu
    }
    return status();
  }
  let applyPendente = false, applyDeNovo = false;
  function apply() {
    if (applyPendente) { applyDeNovo = true; return Promise.resolve(status()); }
    applyPendente = true;
    return fila(applyInner).then(r => {
      applyPendente = false;
      if (applyDeNovo) { applyDeNovo = false; return apply(); }
      return r;
    }, e => { applyPendente = false; throw e; });
  }

  // Caminho rapido (1.42.1): o ajudante ja roda elevado e de pe; ele chama
  // SO o HidHideCLI --cloak-on/--cloak-off (argumento fixo, nada alem) e
  // confirma. Antes cada cloak disparava a tarefa de administrador +
  // PowerShell e demorava ~2 s: o jogo recebia o controle nesse comeco de
  // menu (teste real do Joao no Mod Menu, 16/12). Sem confirmacao em
  // 900 ms, cai pro caminho da tarefa (apply).
  let fastPendente = null; // {on, t0, timer}
  function tentaRapido(on) {
    if (!fastCloak || !ready || emergency || helperKind() !== 'exe') return false;
    if (actual === on) return true;
    let enviado = false;
    try { enviado = !!fastCloak(on); } catch (e) {}
    if (!enviado) return false;
    if (fastPendente) clearTimeout(fastPendente.timer);
    const p = { on, t0: Date.now(), timer: null };
    p.timer = setTimeout(() => { if (fastPendente === p) { fastPendente = null; log('hidhide: caminho rapido sem confirmacao; usando a tarefa de administrador'); apply(); } }, 900);
    if (p.timer.unref) p.timer.unref();
    fastPendente = p;
    return true;
  }
  function confirmCloak(on, ok) {
    const p = fastPendente;
    if (!p || p.on !== on) return;
    clearTimeout(p.timer); fastPendente = null;
    if (ok) {
      actual = on;
      log('hidhide: controle ' + (on ? 'escondido dos outros programas (menu/teclado abertos)' : 'visível para tudo de novo') + ' em ' + (Date.now() - p.t0) + ' ms (caminho rapido)');
      if (desired !== on) apply(); // mudou de ideia no meio: acerta pro estado pedido
    } else {
      log('hidhide: caminho rapido falhou; usando a tarefa de administrador');
      apply();
    }
  }
  // Menu/teclado abriram: esconde na hora. Fecharam: mostra depois de uma
  // respirada curta, pra troca menu -> teclado não mostrar o controle no
  // meio (o A que escolheu "Teclado" não pode cair no jogo) e pro botão de
  // voltar já ter soltado quando o jogo voltar a enxergar o controle.
  function cloakWant(on) {
    if (!cli) return;
    if (on) { desired = true; clearTimeout(offTimer); offTimer = null; if (!tentaRapido(true)) apply(); }
    else {
      desired = false;
      clearTimeout(offTimer);
      offTimer = setTimeout(() => { offTimer = null; if (!desired && !tentaRapido(false)) apply(); }, 300);
    }
  }
  // Mostrar já, sem respirada: emergência, voltar ao Windows, fechar,
  // atualizar. Cloak nunca fica ligado fora de menu/teclado.
  function cloakOffNow(motivoOff) {
    desired = false; clearTimeout(offTimer); offTimer = null;
    if (!cli) return Promise.resolve(status());
    if (motivoOff) log('hidhide: mostrando o controle (' + motivoOff + ')');
    if (tentaRapido(false)) return Promise.resolve(status());
    return apply();
  }
  // Fechando o StarkOS: espera o HidHide responder antes de sair.
  function shutdownSync() {
    desired = false; clearTimeout(offTimer); offTimer = null;
    if (!cli || actual === false) return;
    if (precisaAdmin && adminRun) { adminRun(cli, '--cloak-off', 8000).catch(() => {}); actual = false; return; } // a tarefa mostra mesmo com o StarkOS fechando; sobrando, a abertura desliga
    try { execFileSync(cli, ['--cloak-off'], { windowsHide: true, timeout: 3000 }); actual = false; }
    catch (e) { log('hidhide: não consegui mostrar o controle ao fechar: ' + e.message); }
  }
  function emergencia() {
    emergency = !emergency;
    if (emergency) { log('hidhide: emergência — controle visível para tudo, isolamento pausado'); return cloakOffNow('emergência nos Ajustes'); }
    log('hidhide: isolamento religado nos Ajustes');
    return ensure().then(() => apply());
  }
  function status() {
    return { available: !!cli, ready, motivo, cloakOn: actual === true, emergency, devices, helperKind: helperKind() };
  }

  if (cli) {
    // Abertura: prepara as listas e mostra o controle (se um fechamento
    // brusco deixou o cloak ligado, ele não continua escondido).
    ensure().then(() => { if (!menuOuTecladoAberto()) desired = false; apply(); });
    // Vigia: cloak ligado fora de menu/teclado desliga; pedido de esconder
    // que falhou tenta de novo; controle novo entra na lista escondida.
    setInterval(() => {
      if (actual === true && !desired && !menuOuTecladoAberto()) { log('hidhide: cloak sobrou ligado fora do menu/teclado; desligando'); apply(); }
      else if (desired && ready && actual !== true && menuOuTecladoAberto()) apply();
      else if (!desired && menuOuTecladoAberto() && Date.now() - lastEnsureTry > 300000) ensure(); // nunca job de admin no meio do jogo: conferência só com menu/teclado aberto
    }, 4000);
  } else {
    log('hidhide: não instalado neste PC; menu/teclado seguem como antes');
  }

  return { ensure, cloakWant, cloakOffNow, shutdownSync, emergencia, status, confirmCloak, available: () => !!cli, ready: () => ready };
}

module.exports = { init, _test: { listaTem, cliCandidatos } };
