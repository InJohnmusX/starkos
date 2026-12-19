<#
.SYNOPSIS
  Instala o StarkOS Novo AO LADO do launcher atual (1.42.7), para teste.

.DESCRIPTION
  Destino padrao: %LOCALAPPDATA%\Programs\StarkOS Novo
  O launcher atual (productName "StarkOS", NSIS por usuario) mora em
  %LOCALAPPDATA%\Programs\StarkOS - este script NUNCA escreve la, nem nos
  dados dele (%APPDATA%\StarkOS). Tambem NAO cria autostart, NAO troca o
  shell do Windows e NAO mexe em boot/GRUB/dual boot.

  Fontes aceitas (nesta ordem, a partir de -FonteApp):
    1. dist\win-unpacked\StarkOS Novo.exe   (electron-builder --dir)
    2. node_modules\electron\dist\electron.exe + codigo-fonte do app
       (monta resources\app com package.json, src\, renderer\, ajudante\*.cs)
    3. dist\StarkOS-Novo-Instalador-*.exe   (NSIS) - so com -PermitirNsis

  Alternativa electron-builder (documentada, nao executada aqui):
    Na pasta do app, com Node instalado:
      npm install
      node tools\compilar-ajudante.js
      node tools\compilar-invisivel.js
      npx electron-builder --win nsis        (gera dist\*-Instalador-*.exe)
      npx electron-builder --win dir         (gera dist\win-unpacked\)
    Atencao: hoje o main.js procura os dois ajudantes em
    <pasta do exe>\ajudante\, mas o extraResources do package.json poe o
    StarkOSInvisivel.exe em resources\build-helper\. Por isso este script
    compila os ajudantes e os coloca nos DOIS lugares (ajudante\ ao lado do
    exe, que e o que o main.js usa, e as copias em resources\).

  Os ajudantes C# sao compilados na hora com o csc do .NET Framework que ja
  vem no Windows (mesma logica de tools\compilar-ajudante.js e
  tools\compilar-invisivel.js) e conferidos com --versao.

  Idempotente: rodar de novo monta tudo numa pasta temporaria irma e so
  troca pela pasta final quando estiver pronto; se falhar no meio, a
  instalacao anterior continua no lugar. So a pasta "StarkOS Novo" muda.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\Instalar-StarkOS-Novo.ps1
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\Instalar-StarkOS-Novo.ps1 -SomenteConferir
#>
[CmdletBinding()]
param(
    # Pasta do app (package.json name=starkos-novo). Padrao: ..\fase4\integrada
    # em relacao a este script; se nao existir, a propria pasta do script.
    [string]$FonteApp = '',
    # Destino. Padrao: %LOCALAPPDATA%\Programs\StarkOS Novo.
    # Se informado, a ultima pasta TEM que se chamar "StarkOS Novo".
    [string]$Destino = '',
    # Pasta dist do Electron, se estiver fora de node_modules\electron\dist.
    [string]$ElectronDist = '',
    # Permite usar o instalador NSIS de dist\*.exe quando nao ha outra fonte.
    [switch]$PermitirNsis,
    # So confere fonte/Electron/csc/destino e mostra o plano. Nao escreve nada.
    [switch]$SomenteConferir,
    # Nao criar atalhos na area de trabalho/menu Iniciar.
    [switch]$SemAtalhos
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:ArquivoLog = Join-Path $env:TEMP 'StarkOS-Novo-instalacao.log'

function Escrever-Log {
    param([string]$Mensagem)
    $linha = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $Mensagem
    Write-Host $linha
    try { Add-Content -LiteralPath $script:ArquivoLog -Value $linha -Encoding UTF8 } catch { }
}

function Normalizar-Caminho {
    param([string]$Caminho)
    return [System.IO.Path]::GetFullPath($Caminho).TrimEnd('\')
}

function Testar-DentroDe {
    param([string]$Caminho, [string]$Pasta)
    $c = (Normalizar-Caminho $Caminho) + '\'
    $p = (Normalizar-Caminho $Pasta) + '\'
    return $c.StartsWith($p, [System.StringComparison]::OrdinalIgnoreCase)
}

# --- Trava principal: destino so pode ser a pasta do NOVO, nunca a do atual.
function Conferir-Destino {
    param([string]$DestinoFinal)
    $folha = Split-Path -Leaf $DestinoFinal
    if ($folha -ne 'StarkOS Novo') {
        throw "Destino recusado: a pasta final tem que se chamar 'StarkOS Novo' (recebido: '$DestinoFinal'). Nada foi alterado."
    }
    $pastaAtual = Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS')
    if ($DestinoFinal -ieq $pastaAtual -or (Testar-DentroDe $DestinoFinal $pastaAtual)) {
        throw "Destino recusado: '$DestinoFinal' e a pasta do launcher atual (1.42.7). Nada foi alterado."
    }
    $dadosAtual = Normalizar-Caminho (Join-Path $env:APPDATA 'StarkOS')
    if (Testar-DentroDe $DestinoFinal $dadosAtual) {
        throw "Destino recusado: '$DestinoFinal' fica dentro dos dados do launcher atual. Nada foi alterado."
    }
}

function Achar-FonteApp {
    if ($FonteApp) { return (Normalizar-Caminho $FonteApp) }
    $candidatas = @(
        (Join-Path $PSScriptRoot '..\fase4\integrada'),
        (Join-Path $PSScriptRoot 'pacote'),
        $PSScriptRoot,
        (Join-Path (Get-Location).Path 'fase4\integrada'),
        (Join-Path (Get-Location).Path 'pacote')
    )
    foreach ($c in $candidatas) {
        if (Test-Path -LiteralPath (Join-Path $c 'package.json')) {
            return (Normalizar-Caminho $c)
        }
    }
    throw "Nao achei a pasta do app (package.json). Informe -FonteApp <pasta da fase4\integrada>."
}

function Conferir-FonteApp {
    param([string]$Fonte)
    $pkgCaminho = Join-Path $Fonte 'package.json'
    if (-not (Test-Path -LiteralPath $pkgCaminho)) {
        throw "Fonte sem package.json: $Fonte"
    }
    $pkg = Get-Content -LiteralPath $pkgCaminho -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pkg.name -ne 'starkos-novo' -or $pkg.productName -ne 'StarkOS Novo') {
        throw "Fonte recusada: package.json nao e do StarkOS Novo (name='$($pkg.name)', productName='$($pkg.productName)')."
    }
    foreach ($rel in @('src\main.js', 'renderer\index.html',
                       'ajudante\StarkOSNovoAjudante.cs', 'ajudante\StarkOSInvisivel.cs')) {
        if (-not (Test-Path -LiteralPath (Join-Path $Fonte $rel))) {
            throw "Fonte incompleta, falta: $(Join-Path $Fonte $rel)"
        }
    }
    # Mesma marca de versao que tools\compilar-*.js conferem.
    $csAjudante = Get-Content -LiteralPath (Join-Path $Fonte 'ajudante\StarkOSNovoAjudante.cs') -Raw
    $csInvisivel = Get-Content -LiteralPath (Join-Path $Fonte 'ajudante\StarkOSInvisivel.cs') -Raw
    if ($csAjudante -notmatch 'StarkOSNovoAjudante 1') { throw 'StarkOSNovoAjudante.cs sem a marca "StarkOSNovoAjudante 1".' }
    if ($csInvisivel -notmatch 'StarkOSInvisivel 1')   { throw 'StarkOSInvisivel.cs sem a marca "StarkOSInvisivel 1".' }
    return $pkg
}

function Achar-Csc {
    $windir = $env:WINDIR
    if (-not $windir) { $windir = $env:SystemRoot }
    if (-not $windir) { $windir = 'C:\Windows' }
    foreach ($rel in @('Microsoft.NET\Framework64\v4.0.30319\csc.exe',
                       'Microsoft.NET\Framework\v4.0.30319\csc.exe')) {
        $c = Join-Path $windir $rel
        if (Test-Path -LiteralPath $c) { return $c }
    }
    throw 'Compilador C# do Windows (csc.exe do .NET Framework) nao encontrado. Sem ele os ajudantes nao compilam; nada foi instalado.'
}

# Compila um ajudante e confere --versao (igual tools\compilar-*.js).
function Compilar-Ajudante {
    param([string]$Csc, [string]$FonteCs, [string]$ExeSaida, [string]$VersaoEsperada)
    $pastaSaida = Split-Path -Parent $ExeSaida
    New-Item -ItemType Directory -Force -Path $pastaSaida | Out-Null
    Escrever-Log "Compilando $(Split-Path -Leaf $ExeSaida) ..."
    & $Csc /nologo /target:winexe /platform:x64 /optimize+ "/out:$ExeSaida" $FonteCs
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $ExeSaida)) {
        throw "Falha ao compilar $ExeSaida (csc saiu com codigo $LASTEXITCODE). Nada foi trocado na pasta final."
    }
    $versao = (& $ExeSaida --versao | Out-String).Trim()
    if ($versao -ne $VersaoEsperada) {
        throw "$(Split-Path -Leaf $ExeSaida) compilou mas --versao respondeu '$versao' (esperado '$VersaoEsperada'). Nada foi trocado na pasta final."
    }
    Escrever-Log "  ok: $ExeSaida ($versao)"
}

# Encerra SOMENTE processos do StarkOS Novo (caminho dentro do destino, ou
# nome exclusivo dos ajudantes novos quando o caminho nao pode ser lido).
# Nunca toca em StarkOS.exe / StarkOSAjudante.exe do launcher atual.
function Fechar-StarkOSNovo {
    param([string]$DestinoFinal)
    $nomesNovos = @('StarkOS Novo', 'StarkOSNovoAjudante', 'StarkOSInvisivel')
    $alvos = @()
    foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {
        if ($nomesNovos -notcontains $p.ProcessName) { continue }
        $caminho = $null
        try { $caminho = $p.Path } catch { }
        if ($caminho -and -not (Testar-DentroDe $caminho $DestinoFinal)) {
            Escrever-Log "Processo $($p.ProcessName) (PID $($p.Id)) e de outra pasta ($caminho); nao vou fechar."
            continue
        }
        $alvos += $p
    }
    if ($alvos.Count -eq 0) { return }

    Escrever-Log "Fechando o StarkOS Novo que esta aberto ($($alvos.Count) processo(s)) para atualizar a pasta dele..."
    foreach ($p in $alvos) {
        if ($p.ProcessName -eq 'StarkOS Novo') {
            try { [void]$p.CloseMainWindow() } catch { }
        }
    }
    Start-Sleep -Seconds 4

    # Se o ajudante invisivel sobrou, restaura o Windows antes de encerrar.
    $exeInvisivel = Join-Path $DestinoFinal 'ajudante\StarkOSInvisivel.exe'
    $dadosNovos = Join-Path $env:APPDATA 'StarkOS Novo'
    $restantes = @($alvos | Where-Object { -not $_.HasExited })
    if ($restantes.Count -gt 0 -and (Test-Path -LiteralPath $exeInvisivel)) {
        Escrever-Log 'Restaurando o Windows (StarkOSInvisivel --restaurar) antes de encerrar o ajudante...'
        try { & $exeInvisivel --restaurar $dadosNovos | Out-Null } catch { }
    }
    foreach ($p in $restantes) {
        try {
            if (-not $p.HasExited) {
                Escrever-Log "Encerrando $($p.ProcessName) (PID $($p.Id))..."
                Stop-Process -Id $p.Id -Force -ErrorAction Stop
            }
        } catch {
            throw "Nao consegui encerrar $($p.ProcessName) (PID $($p.Id)). Feche o StarkOS Novo e rode de novo. O launcher atual nao foi tocado."
        }
    }
    Start-Sleep -Seconds 1
}

function Criar-Atalho {
    param([string]$PastaAtalho, [string]$ExeAlvo, [string]$PastaTrabalho)
    New-Item -ItemType Directory -Force -Path $PastaAtalho | Out-Null
    $caminhoAtalho = Join-Path $PastaAtalho 'StarkOS Novo.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $atalho = $shell.CreateShortcut($caminhoAtalho)
    $atalho.TargetPath = $ExeAlvo
    $atalho.WorkingDirectory = $PastaTrabalho
    $atalho.IconLocation = "$ExeAlvo,0"
    $atalho.Description = 'StarkOS Novo (teste, ao lado do launcher atual)'
    $atalho.Save()
    Escrever-Log "Atalho criado: $caminhoAtalho"
}

# ---------------------------------------------------------------------------
try {
    Escrever-Log '=== Instalar StarkOS Novo (ao lado do launcher atual 1.42.7) ==='
    Escrever-Log "Log desta instalacao: $script:ArquivoLog"

    if (-not $env:LOCALAPPDATA -or -not $env:APPDATA) {
        throw 'LOCALAPPDATA/APPDATA nao definidos: este script roda no Windows do Joao.'
    }

    $destinoFinal = if ($Destino) { Normalizar-Caminho $Destino }
                    else { Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS Novo') }
    Conferir-Destino $destinoFinal

    $pastaAtual = Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS')
    if (Test-Path -LiteralPath $pastaAtual) {
        Escrever-Log "Launcher atual encontrado em $pastaAtual - ele NAO sera tocado."
    } else {
        Escrever-Log "Launcher atual nao encontrado em $pastaAtual (tudo bem; nada sera tocado la)."
    }
    Escrever-Log "Destino do Novo: $destinoFinal"

    $fonte = Achar-FonteApp
    $pkg = Conferir-FonteApp $fonte
    Escrever-Log "Fonte do app: $fonte (versao $($pkg.version))"

    $csc = Achar-Csc
    Escrever-Log "Compilador C#: $csc"

    # --- Descobre o runtime Electron disponivel.
    $winUnpacked = Join-Path $fonte 'dist\win-unpacked'
    $electronDistFinal = if ($ElectronDist) { Normalizar-Caminho $ElectronDist }
                         else { Join-Path $fonte 'node_modules\electron\dist' }
    $instaladorNsis = $null
    $pastaDist = Join-Path $fonte 'dist'
    if (Test-Path -LiteralPath $pastaDist) {
        $instaladorNsis = Get-ChildItem -LiteralPath $pastaDist -Filter 'StarkOS-Novo-Instalador-*.exe' -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (-not $instaladorNsis) {
            $instaladorNsis = Get-ChildItem -LiteralPath $pastaDist -Filter '*.exe' -File -ErrorAction SilentlyContinue |
                Sort-Object LastWriteTime -Descending | Select-Object -First 1
        }
    }

    $modo = $null
    if (Test-Path -LiteralPath (Join-Path $winUnpacked 'StarkOS Novo.exe')) {
        $modo = 'win-unpacked'
    } elseif (Test-Path -LiteralPath (Join-Path $electronDistFinal 'electron.exe')) {
        $modo = 'electron-fonte'
    } elseif ($instaladorNsis -and $PermitirNsis) {
        $modo = 'nsis'
    }

    if (-not $modo) {
        $msg = @(
            'Electron nao encontrado: nao ha dist\win-unpacked\StarkOS Novo.exe nem node_modules\electron\dist\electron.exe na fonte.'
        )
        if ($instaladorNsis) {
            $msg += "Achei o instalador NSIS em $($instaladorNsis.FullName). Para usar ele, rode de novo com -PermitirNsis."
        } else {
            $msg += 'Tambem nao ha instalador NSIS em dist\*.exe.'
        }
        $msg += 'Caminho electron-builder (com Node na pasta do app): npm install; node tools\compilar-ajudante.js; node tools\compilar-invisivel.js; npx electron-builder --win dir   (ou --win nsis).'
        $msg += 'Nada foi instalado e o launcher atual nao foi tocado.'
        throw ($msg -join ' ')
    }
    Escrever-Log "Modo de instalacao: $modo"

    if ($SomenteConferir) {
        Escrever-Log 'SomenteConferir: fonte, Electron, csc e destino conferidos. Nada foi escrito, fechado ou criado.'
        Escrever-Log 'Plano: montar em pasta temporaria irma, compilar os 2 ajudantes, trocar so a pasta "StarkOS Novo", criar atalhos. Sem autostart, sem shell, sem boot/GRUB.'
        exit 0
    }

    # --- Modo NSIS: o instalador oficial instala por usuario no destino padrao.
    if ($modo -eq 'nsis') {
        $destinoPadrao = Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS Novo')
        if ($destinoFinal -ine $destinoPadrao) {
            throw "Modo NSIS so instala no destino padrao ($destinoPadrao). Tire o -Destino ou use win-unpacked/Electron da fonte."
        }
        Fechar-StarkOSNovo $destinoFinal
        Escrever-Log "Rodando o instalador NSIS em silencio: $($instaladorNsis.FullName) /S"
        $proc = Start-Process -FilePath $instaladorNsis.FullName -ArgumentList '/S' -Wait -PassThru
        if ($proc.ExitCode -ne 0) { throw "Instalador NSIS saiu com codigo $($proc.ExitCode)." }
        if (-not (Test-Path -LiteralPath (Join-Path $destinoFinal 'StarkOS Novo.exe'))) {
            throw "NSIS terminou mas nao achei $(Join-Path $destinoFinal 'StarkOS Novo.exe')."
        }
        # Ajudantes compilados de novo, nos lugares que o main.js procura.
        Compilar-Ajudante $csc (Join-Path $fonte 'ajudante\StarkOSNovoAjudante.cs') `
            (Join-Path $destinoFinal 'ajudante\StarkOSNovoAjudante.exe') 'StarkOSNovoAjudante 1'
        Compilar-Ajudante $csc (Join-Path $fonte 'ajudante\StarkOSInvisivel.cs') `
            (Join-Path $destinoFinal 'ajudante\StarkOSInvisivel.exe') 'StarkOSInvisivel 1'
        New-Item -ItemType Directory -Force -Path (Join-Path $destinoFinal 'resources\ajudante') | Out-Null
        Copy-Item -LiteralPath (Join-Path $destinoFinal 'ajudante\StarkOSNovoAjudante.exe') `
            -Destination (Join-Path $destinoFinal 'resources\ajudante\StarkOSNovoAjudante.exe') -Force
        New-Item -ItemType Directory -Force -Path (Join-Path $destinoFinal 'resources\build-helper') | Out-Null
        Copy-Item -LiteralPath (Join-Path $destinoFinal 'ajudante\StarkOSInvisivel.exe') `
            -Destination (Join-Path $destinoFinal 'resources\build-helper\StarkOSInvisivel.exe') -Force
    }
    else {
        # --- Modos com pasta temporaria + troca (idempotente, com volta).
        $pastaPai = Split-Path -Parent $destinoFinal
        New-Item -ItemType Directory -Force -Path $pastaPai | Out-Null

        if ((Test-Path -LiteralPath $destinoFinal) -and
            -not (Test-Path -LiteralPath (Join-Path $destinoFinal 'StarkOS Novo.exe')) -and
            -not (Test-Path -LiteralPath (Join-Path $destinoFinal 'instalacao-starkos-novo.json')) -and
            @(Get-ChildItem -LiteralPath $destinoFinal -Force -ErrorAction SilentlyContinue).Count -gt 0) {
            throw "A pasta $destinoFinal ja existe, nao esta vazia e nao parece ser do StarkOS Novo. Nao vou sobrescrever. Renomeie ela ou confira o destino."
        }

        $sufixo = [System.Guid]::NewGuid().ToString('N').Substring(0, 8)
        $pastaTemp = Join-Path $pastaPai ".StarkOS-Novo-instalando-$sufixo"
        $pastaAnterior = Join-Path $pastaPai ".StarkOS-Novo-anterior-$sufixo"
        try {
            New-Item -ItemType Directory -Force -Path $pastaTemp | Out-Null

            if ($modo -eq 'win-unpacked') {
                Escrever-Log "Copiando o app empacotado de $winUnpacked ..."
                Copy-Item -Path (Join-Path $winUnpacked '*') -Destination $pastaTemp -Recurse -Force
            } else {
                Escrever-Log "Copiando o Electron de $electronDistFinal ..."
                Copy-Item -Path (Join-Path $electronDistFinal '*') -Destination $pastaTemp -Recurse -Force
                Rename-Item -LiteralPath (Join-Path $pastaTemp 'electron.exe') -NewName 'StarkOS Novo.exe'
                $appPadrao = Join-Path $pastaTemp 'resources\default_app.asar'
                if (Test-Path -LiteralPath $appPadrao) { Remove-Item -LiteralPath $appPadrao -Force }
                $appDestino = Join-Path $pastaTemp 'resources\app'
                New-Item -ItemType Directory -Force -Path $appDestino | Out-Null
                Escrever-Log 'Copiando o codigo do app para resources\app (package.json, src, renderer, ajudante\*.cs)...'
                Copy-Item -LiteralPath (Join-Path $fonte 'package.json') -Destination $appDestino -Force
                Copy-Item -LiteralPath (Join-Path $fonte 'src') -Destination $appDestino -Recurse -Force
                Copy-Item -LiteralPath (Join-Path $fonte 'renderer') -Destination $appDestino -Recurse -Force
                New-Item -ItemType Directory -Force -Path (Join-Path $appDestino 'ajudante') | Out-Null
                Copy-Item -Path (Join-Path $fonte 'ajudante\*.cs') -Destination (Join-Path $appDestino 'ajudante') -Force
            }

            if (-not (Test-Path -LiteralPath (Join-Path $pastaTemp 'StarkOS Novo.exe'))) {
                throw 'Montagem falhou: StarkOS Novo.exe nao apareceu na pasta temporaria. A instalacao anterior continua no lugar.'
            }

            # Ajudantes: lugar que o main.js usa (ajudante\ ao lado do exe)
            # + copias nos lugares do extraResources do package.json.
            Compilar-Ajudante $csc (Join-Path $fonte 'ajudante\StarkOSNovoAjudante.cs') `
                (Join-Path $pastaTemp 'ajudante\StarkOSNovoAjudante.exe') 'StarkOSNovoAjudante 1'
            Compilar-Ajudante $csc (Join-Path $fonte 'ajudante\StarkOSInvisivel.cs') `
                (Join-Path $pastaTemp 'ajudante\StarkOSInvisivel.exe') 'StarkOSInvisivel 1'
            New-Item -ItemType Directory -Force -Path (Join-Path $pastaTemp 'resources\ajudante') | Out-Null
            New-Item -ItemType Directory -Force -Path (Join-Path $pastaTemp 'resources\build-helper') | Out-Null
            Copy-Item -LiteralPath (Join-Path $pastaTemp 'ajudante\StarkOSNovoAjudante.exe') `
                -Destination (Join-Path $pastaTemp 'resources\ajudante\StarkOSNovoAjudante.exe') -Force
            Copy-Item -LiteralPath (Join-Path $pastaTemp 'ajudante\StarkOSInvisivel.exe') `
                -Destination (Join-Path $pastaTemp 'resources\build-helper\StarkOSInvisivel.exe') -Force

            # Desinstalador e README junto do app, para achar facil depois.
            foreach ($extra in @('Desinstalar-StarkOS-Novo.ps1', 'README.md')) {
                $origemExtra = Join-Path $PSScriptRoot $extra
                if (Test-Path -LiteralPath $origemExtra) {
                    Copy-Item -LiteralPath $origemExtra -Destination (Join-Path $pastaTemp $extra) -Force
                }
            }

            $marcador = [ordered]@{
                app          = 'StarkOS Novo'
                versao       = [string]$pkg.version
                instaladoEm  = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
                modo         = $modo
                fonte        = $fonte
                destino      = $destinoFinal
                autostart    = $false
            }
            $marcador | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $pastaTemp 'instalacao-starkos-novo.json') -Encoding UTF8

            # Troca: fecha so o Novo, guarda a pasta anterior, poe a nova.
            Fechar-StarkOSNovo $destinoFinal
            $tinhaAnterior = Test-Path -LiteralPath $destinoFinal
            try {
                if ($tinhaAnterior) { Rename-Item -LiteralPath $destinoFinal -NewName (Split-Path -Leaf $pastaAnterior) }
                Rename-Item -LiteralPath $pastaTemp -NewName (Split-Path -Leaf $destinoFinal)
            } catch {
                # Volta: se a nova nao entrou e a anterior saiu, devolve.
                if (-not (Test-Path -LiteralPath $destinoFinal) -and (Test-Path -LiteralPath $pastaAnterior)) {
                    Rename-Item -LiteralPath $pastaAnterior -NewName (Split-Path -Leaf $destinoFinal)
                    Escrever-Log 'A troca falhou e a instalacao anterior foi devolvida ao lugar.'
                }
                throw
            }
            if (Test-Path -LiteralPath $pastaAnterior) {
                # So apaga a pasta temporaria "anterior" que este script criou.
                if ((Split-Path -Leaf $pastaAnterior) -like '.StarkOS-Novo-anterior-*') {
                    Remove-Item -LiteralPath $pastaAnterior -Recurse -Force
                }
            }
            Escrever-Log "Pasta do StarkOS Novo atualizada: $destinoFinal"
        } catch {
            if (Test-Path -LiteralPath $pastaTemp) {
                if ((Split-Path -Leaf $pastaTemp) -like '.StarkOS-Novo-instalando-*') {
                    Remove-Item -LiteralPath $pastaTemp -Recurse -Force -ErrorAction SilentlyContinue
                }
            }
            throw
        }
    }

    if (-not $SemAtalhos) {
        $exeFinal = Join-Path $destinoFinal 'StarkOS Novo.exe'
        Criar-Atalho ([Environment]::GetFolderPath('Desktop')) $exeFinal $destinoFinal
        Criar-Atalho (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs') $exeFinal $destinoFinal
    } else {
        Escrever-Log 'Atalhos nao criados (-SemAtalhos).'
    }

    Escrever-Log 'Pronto. StarkOS Novo instalado AO LADO do launcher atual.'
    Escrever-Log 'NAO foi criado autostart, NAO troquei o shell do Windows e NAO mexi em boot/GRUB.'
    Escrever-Log "Para abrir: atalho 'StarkOS Novo' ou $(Join-Path $destinoFinal 'StarkOS Novo.exe')"
    Escrever-Log "Dados do Novo (quando abrir): $(Join-Path $env:APPDATA 'StarkOS Novo') - separados dos dados do atual."
    exit 0
}
catch {
    Escrever-Log "ERRO: $($_.Exception.Message)"
    Escrever-Log 'Instalacao interrompida. Confira a mensagem acima; o launcher atual (1.42.7) nao foi tocado.'
    exit 1
}
