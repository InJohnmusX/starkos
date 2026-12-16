'use strict';
/*
 * StarkOS 1.40.1 — integração segura tipo videogame sobre o Windows 10.
 *
 * O que este módulo faz (tudo reversível, nada de debloat/serviço/HKLM novo):
 *  - Vigia externo (PowerShell oculto): se o StarkOS fechar/travar no modo
 *    StarkOS, reabre com limite de 3 tentativas em 10 min; se falhar de novo,
 *    devolve o Explorer/barra de tarefas, grava modo=windows e deixa aviso
 *    para o próximo início. Nunca mata o Explorer, nunca briga com o modo
 *    Windows (modo.txt manda) e respeita saída intencional (Windows, sair,
 *    desligar, reiniciar, atualizar).
 *  - Saúde do sistema somente leitura para Ajustes > Diagnóstico.
 *  - Silenciar avisos do Windows (HKCU, reversível, guarda o valor anterior).
 *  - Registro de atualização: guarda de/para antes de instalar e confirma no
 *    primeiro início saudável; se a versão nova não der sinal de vida, o
 *    vigia restaura o Windows normal sem apagar dados (sem prometer rollback
 *    de instalador, que o electron-updater não suporta).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const IS_WIN = process.platform === 'win32';
const MAX_TENTATIVAS = 3;
const JANELA_TENTATIVAS_MS = 10 * 60 * 1000;

// ---------------------------------------------------------------- vigia (PS)
// Sem crase nem ${} aqui dentro: o script vai literal para o arquivo .ps1.
const VIGIA_PS = String.raw`
param([string]$Dir, [string]$Exe)
$ErrorActionPreference = 'SilentlyContinue'
trap { try { Set-Content -Path (Join-Path $Dir 'vigia.erro.txt') -Value (([DateTime]::UtcNow.ToString('o')) + ' erro: ' + $_.Exception.Message) -Encoding UTF8 } catch {}; exit 1 }
# Um vigia por vez: quem segura o arquivo de trava é o vigia ativo.
# 1.40.4: tenta por ~10 s antes de desistir (antivirus/backup/indexador pode
# segurar o arquivo por um instante) e, se desistir, deixa o motivo gravado
# em vigia.erro.txt. Antes era exit 0 silencioso em <0,2 s e o StarkOS
# religava a cada 30 s num loop de "caiu/religando" sem vigia de verdade.
$lock = $null; $lockErro = ''
for ($i = 0; $i -lt 20 -and -not $lock; $i++) {
  try { $lock = [IO.File]::Open((Join-Path $Dir 'vigia.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
  catch { $lockErro = $_.Exception.Message; Start-Sleep -Milliseconds 500 }
}
if (-not $lock) {
  try { Set-Content -Path (Join-Path $Dir 'vigia.erro.txt') -Value (([DateTime]::UtcNow.ToString('o')) + ' trava ocupada: ' + $lockErro) -Encoding UTF8 } catch {}
  exit 0
}
try { Remove-Item (Join-Path $Dir 'vigia.erro.txt') -Force -ErrorAction SilentlyContinue } catch {}
Set-Content -Path (Join-Path $Dir 'vigia.pid') -Value $PID -Encoding ASCII
Set-Content -Path (Join-Path $Dir 'vigia.vivo') -Value ([DateTime]::UtcNow.ToString('o')) -Encoding ASCII
$stateF = Join-Path $Dir 'recuperacao.json'
function Read-State {
  try { return (Get-Content $stateF -Raw | ConvertFrom-Json) } catch { return [pscustomobject]@{} }
}
function Write-State($s) {
  try {
    $tmp = $stateF + '.tmp'
    ($s | ConvertTo-Json -Depth 6) | Set-Content -Path $tmp -Encoding UTF8
    Move-Item -Path $tmp -Destination $stateF -Force
  } catch {}
}
function Modo { try { return (Get-Content (Join-Path $Dir 'modo.txt') -Raw).Trim() } catch { return 'windows' } }
function VivoIdade {
  try { return ((Get-Date).ToUniversalTime() - (Get-Item (Join-Path $Dir 'vivo.txt')).LastWriteTimeUtc).TotalSeconds }
  catch { return 99999 }
}
function StarkPid {
  try { return [int](Get-Content (Join-Path $Dir 'starkos.pid') -Raw).Trim() } catch { return 0 }
}
function Vivo($pidAlvo) {
  if ($pidAlvo -le 0) { return $false }
  $p = Get-Process -Id $pidAlvo -ErrorAction SilentlyContinue
  return ($null -ne $p)
}
function Saudavel { return ((Vivo (StarkPid)) -and ((VivoIdade) -lt 45)) }
function RestaurarWindows($motivo) {
  $s = Read-State
  $s | Add-Member -NotePropertyName avisoPendente -NotePropertyValue $motivo -Force
  $s | Add-Member -NotePropertyName ultimaRecuperacao -NotePropertyValue ([DateTime]::UtcNow.ToString('o')) -Force
  Write-State $s
  Set-Content -Path (Join-Path $Dir 'modo.txt') -Value 'windows' -Encoding ASCII
  if (-not (Get-Process -Name explorer -ErrorAction SilentlyContinue)) {
    Start-Process (Join-Path $env:WINDIR 'explorer.exe')
  }
}
$saudavelDesde = $null
while ($true) {
  Set-Content -Path (Join-Path $Dir 'vigia.vivo') -Value ([DateTime]::UtcNow.ToString('o')) -Encoding ASCII
  Start-Sleep -Seconds 3
  $modo = Modo
  $pidAtual = StarkPid
  $vivoAgora = Vivo $pidAtual
  if ($modo -ne 'starkos') {
    # Modo Windows manda: o vigia não briga. Sem StarkOS aberto, ele encerra.
    if (-not $vivoAgora) { exit 0 }
    $saudavelDesde = $null
    continue
  }
  $s = Read-State
  $intenc = $null; $intencIdade = 99999
  if ($s.intencional -and $s.intencional.em) {
    try {
      $intenc = [string]$s.intencional.tipo
      $intencIdade = ((Get-Date).ToUniversalTime() - [DateTime]::Parse([string]$s.intencional.em).ToUniversalTime()).TotalSeconds
    } catch {}
  }
  if ($intenc -eq 'atualizacao' -and $intencIdade -lt 600) {
    # Instalando atualização: espera a versão nova dar sinal de vida.
    if (Saudavel) {
      $s.PSObject.Properties.Remove('intencional')
      Write-State $s
    }
    continue
  }
  if ($intenc -eq 'reiniciar-starkos' -and $intencIdade -lt 120) { continue } # botão de emergência: espera o StarkOS novo
  if ($intenc -and $intenc -ne 'atualizacao' -and $intencIdade -lt 300 -and -not $vivoAgora) { exit 0 }
  if (Saudavel) {
    if (-not $saudavelDesde) { $saudavelDesde = Get-Date }
    elseif (((Get-Date) - $saudavelDesde).TotalSeconds -gt 120) {
      # Dois minutos saudável: zera o contador de tentativas.
      if ($s.tentativas -and @($s.tentativas).Count -gt 0) {
        $s | Add-Member -NotePropertyName tentativas -NotePropertyValue @() -Force
        Write-State $s
      }
      $saudavelDesde = Get-Date
    }
    continue
  }
  $saudavelDesde = $null
  # Confirma antes de agir: PC acordando do sono ou reinício intencional do
  # StarkOS (botão de emergência) não podem virar recuperação falsa.
  Start-Sleep -Seconds 15
  if ((Modo) -ne 'starkos') { continue }
  if (Saudavel) { continue }
  $s = Read-State
  if ($s.intencional -and $s.intencional.tipo -eq 'atualizacao') { continue }
  $agora = [DateTime]::UtcNow
  $tent = @()
  if ($s.tentativas) {
    foreach ($t in @($s.tentativas)) {
      try { if (($agora - [DateTime]::Parse([string]$t).ToUniversalTime()).TotalMilliseconds -lt 600000) { $tent += [string]$t } } catch {}
    }
  }
  if ($tent.Count -ge 3) {
    RestaurarWindows 'O StarkOS fechou ou travou algumas vezes seguidas, então voltei pro Windows normal pra você não ficar sem tela. Abra o StarkOS de novo quando quiser: nada foi apagado.'
    exit 0
  }
  $tent += $agora.ToString('o')
  $s | Add-Member -NotePropertyName tentativas -NotePropertyValue $tent -Force
  $s | Add-Member -NotePropertyName ultimaRecuperacao -NotePropertyValue $agora.ToString('o') -Force
  Write-State $s
  $pidTravado = StarkPid
  if (Vivo $pidTravado) {
    # Só encerra o próprio StarkOS travado (confere o nome do processo).
    $p = Get-Process -Id $pidTravado -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -match '^(StarkOS|electron)$') { Stop-Process -Id $pidTravado -Force }
    Start-Sleep -Seconds 2
  }
  if ($Exe -and (Test-Path $Exe)) { Start-Process $Exe }
  Start-Sleep -Seconds 20
}
`;

module.exports = function consoleMain(ctx) {
  ctx = ctx || {};
  const app = ctx.app || require('electron').app;
  const ipcMain = ctx.ipcMain || require('electron').ipcMain;
  const log = ctx.log || (() => {});
  const notice = ctx.notice || (() => {});
  const ud = () => app.getPath('userData');
  const stateFile = () => path.join(ud(), 'recuperacao.json');
  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; } catch (e) { return {}; } };
  const writeState = s => {
    try {
      const tmp = stateFile() + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
      fs.renameSync(tmp, stateFile());
    } catch (e) { log('recuperação: não gravou estado: ' + e.message); }
  };
  const patchState = patch => { const s = readState(); Object.assign(s, patch); writeState(s); return s; };

  // ---------------------------------------------------------- vigia
  // 1.40.3: o vigia se conserta. Antes, startVigia() ligava uma vez e nunca
  // conferia: se o PowerShell morresse (spawn falho, antivírus, atualização),
  // o registro dizia "ligado" com o vigia morto. Agora ele deixa batimento
  // (vigia.vivo a cada volta), o StarkOS confere a cada 30 s e religa com
  // limite anti-loop, registrando a queda pra tela de saúde.
  let vigiaChild = null;
  let vigiaReligadas = [];
  let vigiaTimer = null;
  let vigiaProximaTentativa = 0; // backoff: nao martelar spawn a cada 30 s
  let vigiaEstavelDesde = 0;
  const modoAtual = () => {
    try { return fs.readFileSync(path.join(ud(), 'modo.txt'), 'utf8').trim() || 'windows'; }
    catch (e) { return 'windows'; }
  };
  function vigiaAtivo() {
    try {
      const pid = parseInt(fs.readFileSync(path.join(ud(), 'vigia.pid'), 'utf8').trim(), 10);
      if (!pid) return false;
      process.kill(pid, 0);
      try {
        const batimento = Date.parse(fs.readFileSync(path.join(ud(), 'vigia.vivo'), 'utf8').trim());
        if (isFinite(batimento)) return Date.now() - batimento < 20000;
      } catch (e) { /* vigia antigo, sem batimento: pid vivo basta */ }
      return true;
    } catch (e) { return false; }
  }
  function registrarQuedaVigia(motivo) {
    // 1.40.4: uma queda por episodio no registro/saude, sem spam a cada 30 s.
    const s = readState();
    const anterior = s.vigiaUltimaQueda && Date.parse(s.vigiaUltimaQueda.em);
    if (anterior && Date.now() - anterior < 60000) return;
    s.vigiaUltimaQueda = { em: new Date().toISOString(), motivo: String(motivo || 'o vigia parou sem avisar') };
    s.vigiaReligadas = (s.vigiaReligadas || 0) + 1;
    writeState(s);
    log('vigia caiu (' + s.vigiaUltimaQueda.motivo + '); religando com espera crescente');
  }
  function podeReligarVigia() {
    if (!IS_WIN || modoAtual() !== 'starkos') return false; // modo Windows manda
    const s = readState();
    const intenc = s.intencional;
    if (intenc && intenc.em) {
      const idade = Date.now() - Date.parse(intenc.em);
      if (intenc.tipo === 'atualizacao' && idade < 10 * 60 * 1000) return false;
      if (intenc.tipo === 'reiniciar-starkos' && idade < 2 * 60 * 1000) return false;
      if (intenc.tipo !== 'atualizacao' && idade < 5 * 60 * 1000) return false;
    }
    vigiaReligadas = vigiaReligadas.filter(t => Date.now() - t < 60 * 60 * 1000);
    return vigiaReligadas.length < 5; // anti-loop: no máximo 5 religadas por hora
  }
  function startVigia() {
    if (!IS_WIN) return false;
    // 1.40.4: starkos.pid sempre atualizado, mesmo com vigia ja ativo.
    // Apos atualizar, o vigia antigo olhava o pid morto da versao anterior.
    try { fs.writeFileSync(path.join(ud(), 'starkos.pid'), String(process.pid)); } catch (e) {}
    if (vigiaAtivo()) { agendaConferenciaVigia(); return true; }
    if (Date.now() < vigiaProximaTentativa || !podeReligarVigia()) { agendaConferenciaVigia(); return false; }
    try {
      const ps1 = path.join(ud(), 'vigia.ps1');
      fs.writeFileSync(ps1, '\ufeff' + VIGIA_PS, 'utf8');
      const nasceu = Date.now();
      // saida/erro do vigia vao para arquivo: antes era stdio 'ignore' e o
      // loop de queda nao tinha motivo nenhum (sem vigia.vivo, sem erro).
      // 1.40.11: spawn detached com fd compartilhado morria na hora sem
      // deixar saida; Start-Process oculto e o jeito provado no PC.
      const q = x => "'" + String(x).replace(/'/g, "''") + "'";
      const cmd = 'Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ' +
        q('-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + ps1 + '" "' + ud() + '" "' + process.execPath + '"');
      const enc = Buffer.from(cmd, 'utf16le').toString('base64');
      const p = spawn('powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', enc],
        { windowsHide: true, stdio: 'ignore' });
      vigiaChild = p;
      vigiaReligadas.push(Date.now());
      // backoff: 30 s, 60 s, 120 s... teto 5 min entre tentativas falhas
      vigiaProximaTentativa = Date.now() + Math.min(300000, 30000 * Math.pow(2, vigiaReligadas.length - 1));
      p.on('error', e => { if (vigiaChild === p) vigiaChild = null; log('vigia não iniciou: ' + e.message); });
      p.on('exit', (code) => {
        if (vigiaChild === p) vigiaChild = null;
        return; // quem vigia e o processo filho; a conferencia de 30 s decide
        if (modoAtual() !== 'starkos') return; // saída esperada nao e queda
        // saiu rapido mas outro vigia esta ativo (trava ocupada): duplicado,
        // nao queda. Era o loop da 1.40.3: exit 0 a cada conferencia.
        if (Date.now() - nasceu < 15000 && vigiaAtivo()) return;
        let motivo = 'o processo do vigia encerrou (código ' + code + ')';
        try {
          const erro = fs.readFileSync(path.join(ud(), 'vigia.erro.txt'), 'utf8').trim();
          if (erro) motivo = erro.replace(/^\S+\s+/, '');
          else {
            const saida = fs.readFileSync(path.join(ud(), 'vigia.saida.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' | ');
            if (saida) motivo += ': ' + saida.slice(0, 300);
          }
        } catch (e) {}
        if (podeReligarVigia()) registrarQuedaVigia(motivo);
      });
      p.unref();
      // confere se o vigia novo assumiu de verdade (pid + batimento frescos)
      setTimeout(() => {
        if (vigiaAtivo()) { vigiaProximaTentativa = 0; log('vigia de recuperação ligado e confirmado (limite de ' + MAX_TENTATIVAS + ' tentativas em 10 min)'); }
      }, 4000);
      agendaConferenciaVigia();
      return true;
    } catch (e) { log('vigia não iniciou: ' + e.message); agendaConferenciaVigia(); return false; }
  }
  function agendaConferenciaVigia() {
    if (vigiaTimer || !IS_WIN) return;
    vigiaTimer = setInterval(() => {
      if (modoAtual() !== 'starkos') return;
      if (vigiaAtivo()) {
        // estavel por 2 min: zera backoff/contador pra auto-cura futura
        if (!vigiaEstavelDesde) vigiaEstavelDesde = Date.now();
        else if (Date.now() - vigiaEstavelDesde > 120000) { vigiaReligadas = []; vigiaProximaTentativa = 0; }
        return;
      }
      vigiaEstavelDesde = 0;
      if (Date.now() >= vigiaProximaTentativa && podeReligarVigia()) {
        registrarQuedaVigia('sem batimento do vigia');
        startVigia();
      }
    }, 30000);
    if (vigiaTimer.unref) vigiaTimer.unref();
  }
  // Saída intencional: o vigia não deve reabrir o StarkOS depois disso.
  function markIntentional(tipo) {
    patchState({ intencional: { tipo: String(tipo || 'sair'), em: new Date().toISOString() } });
  }
  // Chamado no início saudável: confirma atualização e mostra aviso pendente.
  function confirmStart() {
    const s = readState();
    let mudou = false;
    if (s.atualizacao && !s.atualizacao.confirmada && s.atualizacao.para === app.getVersion()) {
      s.atualizacao.confirmada = true;
      s.atualizacao.confirmadaEm = new Date().toISOString();
      delete s.intencional;
      mudou = true;
      log('atualização confirmada: ' + s.atualizacao.de + ' -> ' + s.atualizacao.para);
      setTimeout(() => notice('StarkOS atualizado', 'A versão ' + s.atualizacao.para + ' abriu direitinho. Se algo estranhar, Ajustes > Sistema tem o botão pra voltar ao Windows 10 normal.'), 4000);
    } else if (s.intencional && s.intencional.tipo === 'atualizacao') {
      delete s.intencional; mudou = true;
    }
    if (s.avisoPendente) {
      const aviso = String(s.avisoPendente);
      delete s.avisoPendente; mudou = true;
      setTimeout(() => notice('Recuperação do StarkOS', aviso), 4000);
    }
    if (mudou) writeState(s);
  }
  // Antes de instalar atualização: guarda de/para. Sem rollback prometido.
  function beforeUpdate(de, para) {
    patchState({
      atualizacao: { de: String(de || ''), para: String(para || ''), em: new Date().toISOString(), confirmada: false },
      intencional: { tipo: 'atualizacao', em: new Date().toISOString() }
    });
    log('atualização preparada: ' + de + ' -> ' + para + ' (vigia espera o sinal de vida da versão nova)');
  }

  // ---------------------------------------------------------- registro (HKCU)
  function regQuery(key, value) {
    return new Promise(res => {
      if (!IS_WIN) return res(null);
      execFile('reg.exe', ['query', key, '/v', value], { windowsHide: true, timeout: 8000 }, (e, so) => {
        if (e) return res(null);
        const m = String(so).match(new RegExp(value + '\\s+REG_\\w+\\s+(.+)', 'i'));
        res(m ? m[1].trim() : null);
      });
    });
  }
  function regSet(key, value, data) { // data null = apagar o valor (voltar ao padrão)
    return new Promise(res => {
      if (!IS_WIN) return res(false);
      const args = data === null
        ? ['delete', key, '/v', value, '/f']
        : ['add', key, '/v', value, '/t', 'REG_DWORD', '/d', String(data), '/f'];
      execFile('reg.exe', args, { windowsHide: true, timeout: 8000 }, e => res(!e));
    });
  }

  // Silenciar avisos do Windows: só HKCU, guarda o anterior e restaura.
  const QUIET_KEYS = [
    ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications', 'ToastEnabled'],
    ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings', 'NOC_GLOBAL_SETTING_ALLOW_TOASTS_ABOVE_LOCK'],
    ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-338393Enabled']
  ];
  async function quietState() {
    const v = await regQuery(QUIET_KEYS[0][0], QUIET_KEYS[0][1]);
    return v !== null && parseInt(v, 16) === 0;
  }
  async function setQuiet(on) {
    const s = readState();
    if (on) {
      if (!s.quietPrev) {
        s.quietPrev = {};
        for (const [k, v] of QUIET_KEYS) s.quietPrev[k + '|' + v] = await regQuery(k, v);
        writeState(s);
      }
      for (const [k, v] of QUIET_KEYS) await regSet(k, v, 0);
      log('avisos do Windows silenciados (reversível nos Ajustes)');
    } else {
      const prev = s.quietPrev || {};
      for (const [k, v] of QUIET_KEYS) {
        const antes = prev[k + '|' + v];
        await regSet(k, v, antes === null || antes === undefined ? null : parseInt(antes, 16));
      }
      delete s.quietPrev; writeState(s);
      log('avisos do Windows restaurados ao valor anterior');
    }
    return quietState();
  }

  // ---------------------------------------------------------- saúde (leitura)
  let healthCache = null, healthAt = 0;
  function psJson(script, timeoutMs) {
    return new Promise(res => {
      if (!IS_WIN) return res(null);
      const enc = Buffer.from(script, 'utf16le').toString('base64');
      execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
        { windowsHide: true, timeout: timeoutMs || 20000, maxBuffer: 4e6 }, (e, so) => {
          const lines = String(so || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
          for (let i = lines.length - 1; i >= 0; i--) {
            if (lines[i][0] === '{') { try { return res(JSON.parse(lines[i])); } catch (err) {} }
          }
          res(null);
        });
    });
  }
  async function health() {
    if (healthCache && Date.now() - healthAt < 60000) return healthCache;
    const s = readState();
    let modo = 'windows';
    try { modo = fs.readFileSync(path.join(ud(), 'modo.txt'), 'utf8').trim() || 'windows'; } catch (e) {}
    let livre = null;
    try { const st = fs.statfsSync(ud()); livre = st.bavail * st.bsize; } catch (e) {}
    const [shell, edicao, versaoWin, build, extra] = await Promise.all([
      regQuery('HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon', 'Shell'),
      regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', 'EditionID'),
      regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', 'DisplayVersion'),
      regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', 'CurrentBuildNumber'),
      psJson(String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$eu = $env:USERNAME
$admins = @()
try {
  $grupo = Get-LocalGroupMember -Group (Get-LocalGroup -SID 'S-1-5-32-544').Name | ForEach-Object { ($_.Name -split '\\')[-1] }
  $admins = @(Get-LocalUser | Where-Object { $_.Enabled -and $grupo -contains $_.Name -and $_.Name -ne $eu } | ForEach-Object { $_.Name })
} catch {}
$ponto = $null
try { $p = Get-ComputerRestorePoint | Sort-Object SequenceNumber | Select-Object -Last 1; if ($p) { $ponto = [string]$p.CreationTime } } catch {}
$reiniciar = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
[pscustomobject]@{ resgate = $admins; pontoRestauracao = $ponto; updateReiniciar = [bool]$reiniciar } | ConvertTo-Json -Compress
`)
    ]);
    const tentativas = Array.isArray(s.tentativas)
      ? s.tentativas.filter(t => Date.now() - Date.parse(t) < JANELA_TENTATIVAS_MS).length : 0;
    healthCache = {
      somenteLeitura: true,
      modo,
      shell: shell || 'explorer.exe (padrão do Windows)',
      shellStarkOS: !!shell && /starkos/i.test(shell),
      vigiaAtivo: vigiaAtivo(),
      vigiaErro: (() => { try { return fs.readFileSync(path.join(ud(), 'vigia.erro.txt'), 'utf8').trim() || null; } catch (e) { return null; } })(),
      vigiaUltimaQueda: s.vigiaUltimaQueda || null,
      vigiaReligadas: s.vigiaReligadas || 0,
      tentativasRecentes: tentativas,
      ultimaRecuperacao: s.ultimaRecuperacao || null,
      atualizacao: s.atualizacao || null,
      espacoLivreBytes: livre,
      windows: IS_WIN ? {
        edicao: edicao || null, versao: versaoWin || null, build: build || null,
        release: os.release(), arqu: os.arch()
      } : null,
      updateReiniciarPendente: extra ? !!extra.updateReiniciar : null,
      contaResgate: extra && Array.isArray(extra.resgate) ? extra.resgate : null,
      pontoRestauracao: extra ? (extra.pontoRestauracao || null) : null,
      avisosSilenciados: await quietState()
    };
    healthAt = Date.now();
    return healthCache;
  }

  ipcMain.handle('console:health', () => health().catch(e => { log('saúde: ' + e.message); return null; }));
  ipcMain.handle('console:quiet', async (e, on) => {
    if (on === undefined) return quietState();
    const r = await setQuiet(!!on);
    healthCache = null;
    return r;
  });

  function clearIntentional() { const s = readState(); if (s.intencional) { delete s.intencional; writeState(s); } }
  return { startVigia, vigiaAtivo, markIntentional, clearIntentional, confirmStart, beforeUpdate, health, quietState, setQuiet, MAX_TENTATIVAS };
};
