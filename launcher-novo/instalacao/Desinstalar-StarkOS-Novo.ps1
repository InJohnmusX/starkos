<#
.SYNOPSIS
  Desinstala SOMENTE o StarkOS Novo, limpo, sem tocar no launcher atual.

.DESCRIPTION
  Remove: atalhos "StarkOS Novo" (area de trabalho e menu Iniciar) e a pasta
  %LOCALAPPDATA%\Programs\StarkOS Novo. Se a instalacao foi feita pelo NSIS,
  remove tambem a entrada de desinstalacao dele no registro do usuario
  (HKCU ...\Uninstall, so a que aponta para esta pasta).

  Antes de apagar qualquer coisa:
    1. Fecha so os processos do StarkOS Novo e dos ajudantes novos
       (StarkOSNovoAjudante / StarkOSInvisivel). Nunca fecha StarkOS.exe
       nem StarkOSAjudante.exe do launcher atual (1.42.7).
    2. Restaura o Windows invisivel: StarkOSInvisivel.exe --restaurar
       <dados do Novo>, se o exe existir.
    3. Restaura o UAC: se existir uac-original.txt nos dados do Novo, chama
       StarkOSInvisivel.exe --uac-restaurar <dados do Novo> elevado (o
       Windows pede Sim/Nao uma vez). O arquivo com o valor original so e
       apagado pelo proprio ajudante DEPOIS de restaurar; se a restauracao
       falhar ou o Sim/Nao for recusado, este script PARA e nao apaga a
       pasta do programa nem os dados, para dar para tentar de novo
       (use -IgnorarFalhaRestaurar so se souber o que esta fazendo).

  Dados %APPDATA%\StarkOS Novo: pergunta antes de apagar; o padrao e MANTER.
  Nunca toca no launcher atual, nos dados dele, em autostart/shell (este
  instalador nem cria) nem em boot/GRUB/dual boot.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\Desinstalar-StarkOS-Novo.ps1
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\Desinstalar-StarkOS-Novo.ps1 -Sim -ManterDados
#>
[CmdletBinding()]
param(
    # Pasta do programa. Padrao: %LOCALAPPDATA%\Programs\StarkOS Novo.
    # Se informada, a ultima pasta TEM que se chamar "StarkOS Novo".
    [string]$PastaPrograma = '',
    # Pasta de dados. Padrao: %APPDATA%\StarkOS Novo.
    [string]$PastaDados = '',
    # Nao perguntar a confirmacao principal (a dos dados continua, salvo
    # -ApagarDados/-ManterDados).
    [switch]$Sim,
    # Apagar tambem os dados, sem perguntar.
    [switch]$ApagarDados,
    # Manter os dados, sem perguntar (e o padrao da pergunta).
    [switch]$ManterDados,
    # Seguir mesmo se restaurar Windows/UAC falhar (nao recomendado).
    [switch]$IgnorarFalhaRestaurar,
    # So mostra o que seria feito. Nao fecha, nao restaura, nao apaga nada.
    [switch]$SomenteConferir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:ArquivoLog = Join-Path $env:TEMP 'StarkOS-Novo-desinstalacao.log'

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

function Conferir-PastaNova {
    param([string]$Pasta, [string]$Rotulo)
    if ((Split-Path -Leaf $Pasta) -ne 'StarkOS Novo') {
        throw "$Rotulo recusada: a pasta final tem que se chamar 'StarkOS Novo' (recebido: '$Pasta'). Nada foi apagado."
    }
    $programaAtual = Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS')
    $dadosAtual = Normalizar-Caminho (Join-Path $env:APPDATA 'StarkOS')
    foreach ($protegida in @($programaAtual, $dadosAtual)) {
        if ($Pasta -ieq $protegida -or (Testar-DentroDe $Pasta $protegida)) {
            throw "$Rotulo recusada: '$Pasta' e do launcher atual (1.42.7). Nada foi apagado."
        }
    }
}

function Perguntar-SimNao {
    param([string]$Pergunta, [bool]$PadraoSim)
    $sufixo = if ($PadraoSim) { '(S/n)' } else { '(s/N)' }
    try {
        $resposta = Read-Host "$Pergunta $sufixo"
    } catch {
        return $PadraoSim
    }
    if ([string]::IsNullOrWhiteSpace($resposta)) { return $PadraoSim }
    return ($resposta.Trim() -match '^(s|sim|y|yes)$')
}

# Processos do Novo: caminho dentro da pasta do programa, ou nome exclusivo
# dos ajudantes novos/app novo quando o caminho nao pode ser lido. Processo
# com caminho conhecido FORA da pasta nunca e encerrado.
function Achar-ProcessosNovos {
    param([string]$PastaProgramaFinal)
    $nomesNovos = @('StarkOS Novo', 'StarkOSNovoAjudante', 'StarkOSInvisivel')
    $alvos = @()
    foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {
        if ($nomesNovos -notcontains $p.ProcessName) { continue }
        $caminho = $null
        try { $caminho = $p.Path } catch { }
        if ($caminho -and -not (Testar-DentroDe $caminho $PastaProgramaFinal)) {
            Escrever-Log "Processo $($p.ProcessName) (PID $($p.Id)) e de outra pasta ($caminho); nao vou fechar."
            continue
        }
        $alvos += $p
    }
    return $alvos
}

function Remover-AtalhoNovo {
    param([string]$PastaAtalho, [string]$PastaProgramaFinal)
    $caminhoAtalho = Join-Path $PastaAtalho 'StarkOS Novo.lnk'
    if (-not (Test-Path -LiteralPath $caminhoAtalho)) {
        Escrever-Log "Atalho nao existe (tudo bem): $caminhoAtalho"
        return
    }
    $alvo = $null
    try {
        $shell = New-Object -ComObject WScript.Shell
        $alvo = $shell.CreateShortcut($caminhoAtalho).TargetPath
    } catch { }
    if ($alvo -and -not (Testar-DentroDe $alvo $PastaProgramaFinal)) {
        Escrever-Log "Atalho $caminhoAtalho aponta para outra pasta ($alvo); nao vou apagar."
        return
    }
    Remove-Item -LiteralPath $caminhoAtalho -Force
    Escrever-Log "Atalho removido: $caminhoAtalho"
}

# So a entrada de desinstalacao do NSIS do Novo (HKCU), se existir.
function Remover-EntradaNsis {
    param([string]$PastaProgramaFinal)
    $raiz = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
    if (-not (Test-Path -LiteralPath $raiz)) { return }
    foreach ($chave in (Get-ChildItem -LiteralPath $raiz -ErrorAction SilentlyContinue)) {
        try {
            $props = Get-ItemProperty -LiteralPath $chave.PSPath -ErrorAction Stop
        } catch { continue }
        $nome = $null; $local = $null
        if ($props.PSObject.Properties['DisplayName']) { $nome = [string]$props.DisplayName }
        if ($props.PSObject.Properties['InstallLocation']) { $local = [string]$props.InstallLocation }
        $localNormalizado = $null
        if ($local) { try { $localNormalizado = Normalizar-Caminho $local } catch { } }
        $ehDoNovo = ($nome -eq 'StarkOS Novo') -and
                    ($localNormalizado -and ($localNormalizado -ieq $PastaProgramaFinal))
        if ($ehDoNovo) {
            Remove-Item -LiteralPath $chave.PSPath -Recurse -Force
            Escrever-Log "Entrada de desinstalacao do NSIS removida: $($chave.PSChildName)"
        }
    }
}

# ---------------------------------------------------------------------------
try {
    Escrever-Log '=== Desinstalar StarkOS Novo (o launcher atual 1.42.7 fica intacto) ==='
    Escrever-Log "Log desta desinstalacao: $script:ArquivoLog"

    if (-not $env:LOCALAPPDATA -or -not $env:APPDATA) {
        throw 'LOCALAPPDATA/APPDATA nao definidos: este script roda no Windows do Joao.'
    }
    if ($ApagarDados -and $ManterDados) {
        throw 'Use so um: -ApagarDados ou -ManterDados.'
    }

    $programa = if ($PastaPrograma) { Normalizar-Caminho $PastaPrograma }
                else { Normalizar-Caminho (Join-Path $env:LOCALAPPDATA 'Programs\StarkOS Novo') }
    $dados = if ($PastaDados) { Normalizar-Caminho $PastaDados }
             else { Normalizar-Caminho (Join-Path $env:APPDATA 'StarkOS Novo') }
    Conferir-PastaNova $programa 'Pasta do programa'
    Conferir-PastaNova $dados 'Pasta de dados'

    $exeInvisivel = Join-Path $programa 'ajudante\StarkOSInvisivel.exe'
    if (-not (Test-Path -LiteralPath $exeInvisivel)) {
        $alternativo = Join-Path $programa 'resources\build-helper\StarkOSInvisivel.exe'
        if (Test-Path -LiteralPath $alternativo) { $exeInvisivel = $alternativo }
    }
    $temExeInvisivel = Test-Path -LiteralPath $exeInvisivel
    $arquivoUacOriginal = Join-Path $dados 'uac-original.txt'
    $arquivoEstado = Join-Path $dados 'invisivel-estado.txt'

    Escrever-Log "Programa: $programa (existe: $(Test-Path -LiteralPath $programa))"
    Escrever-Log "Dados:    $dados (existe: $(Test-Path -LiteralPath $dados))"
    Escrever-Log "Ajudante invisivel: $(if ($temExeInvisivel) { $exeInvisivel } else { 'nao encontrado' })"
    if (Test-Path -LiteralPath $arquivoUacOriginal) {
        Escrever-Log 'Ha um valor original do UAC guardado; ele sera restaurado (com Sim/Nao do Windows) antes de apagar.'
    }

    if ($SomenteConferir) {
        $procs = @(Achar-ProcessosNovos $programa)
        Escrever-Log "SomenteConferir: $($procs.Count) processo(s) do Novo seriam fechados; Windows/UAC seriam restaurados; atalhos e pasta do programa seriam removidos; dados so com confirmacao (padrao: manter). Nada foi feito."
        exit 0
    }

    if (-not $Sim) {
        if (-not (Perguntar-SimNao "Remover o StarkOS Novo de $programa ? (o launcher atual nao e tocado)" $false)) {
            Escrever-Log 'Cancelado por voce. Nada foi apagado.'
            exit 0
        }
    }

    # Se ha estado/original guardado mas o ajudante sumiu, nao da para
    # restaurar: para antes de apagar (a menos que forcem).
    if (-not $temExeInvisivel -and
        ((Test-Path -LiteralPath $arquivoUacOriginal) -or (Test-Path -LiteralPath $arquivoEstado)) -and
        -not $IgnorarFalhaRestaurar) {
        throw "StarkOSInvisivel.exe nao encontrado, mas ha estado/UAC original guardado em $dados. Nao vou apagar nada sem restaurar. Reinstale o Novo (para o ajudante voltar) e desinstale de novo, ou use -IgnorarFalhaRestaurar sabendo o risco."
    }

    # --- 1. Fecha o app novo com calma (ajudantes restauram e saem).
    $procs = @(Achar-ProcessosNovos $programa)
    if ($procs.Count -gt 0) {
        Escrever-Log "Fechando o StarkOS Novo ($($procs.Count) processo(s))..."
        foreach ($p in $procs) {
            if ($p.ProcessName -eq 'StarkOS Novo') {
                try { [void]$p.CloseMainWindow() } catch { }
            }
        }
        Start-Sleep -Seconds 4
    } else {
        Escrever-Log 'StarkOS Novo nao esta aberto.'
    }

    # --- 2. Restaura o Windows invisivel (antes de encerrar ajudante teimoso
    #        e de novo depois, para garantir).
    $restaurarWindows = {
        if ($temExeInvisivel) {
            Escrever-Log "Restaurando o Windows: StarkOSInvisivel --restaurar $dados"
            & $exeInvisivel --restaurar $dados | ForEach-Object { Escrever-Log "  $_" }
            if ($LASTEXITCODE -ne 0) {
                if (-not $IgnorarFalhaRestaurar) {
                    throw "StarkOSInvisivel --restaurar saiu com codigo $LASTEXITCODE. Parei sem apagar a pasta do programa nem os dados."
                }
                Escrever-Log 'AVISO: --restaurar falhou e voce pediu para ignorar (-IgnorarFalhaRestaurar).'
            }
        }
    }
    & $restaurarWindows

    # --- 3. Encerra o que sobrou (so processos do Novo).
    foreach ($p in @(Achar-ProcessosNovos $programa)) {
        try {
            if (-not $p.HasExited) {
                Escrever-Log "Encerrando $($p.ProcessName) (PID $($p.Id))..."
                Stop-Process -Id $p.Id -Force -ErrorAction Stop
            }
        } catch {
            throw "Nao consegui encerrar $($p.ProcessName) (PID $($p.Id)). Feche o StarkOS Novo e rode de novo. Nada foi apagado ainda."
        }
    }
    Start-Sleep -Seconds 1
    & $restaurarWindows

    # --- 4. Restaura o UAC (elevado; o original so some depois de restaurar).
    if (Test-Path -LiteralPath $arquivoUacOriginal) {
        if (-not $temExeInvisivel) {
            # Ja tratado acima, salvo -IgnorarFalhaRestaurar.
            Escrever-Log 'AVISO: uac-original.txt existe mas o ajudante nao; UAC NAO restaurado (voce pediu para ignorar). O arquivo original fica nos dados.'
        } else {
            Escrever-Log 'Restaurando o UAC ao valor original (o Windows vai pedir Sim/Nao uma vez)...'
            $okUac = $false
            try {
                $proc = Start-Process -FilePath $exeInvisivel `
                    -ArgumentList @('--uac-restaurar', "`"$dados`"") `
                    -Verb RunAs -Wait -PassThru -WindowStyle Hidden
                # Sucesso de verdade: o ajudante apaga o uac-original.txt.
                $okUac = -not (Test-Path -LiteralPath $arquivoUacOriginal)
                if (-not $okUac) {
                    Escrever-Log "O ajudante elevado saiu com codigo $($proc.ExitCode) e o uac-original.txt continua la."
                }
            } catch {
                Escrever-Log "Nao consegui elevar para restaurar o UAC: $($_.Exception.Message)"
            }
            if (-not $okUac) {
                if (-not $IgnorarFalhaRestaurar) {
                    throw 'UAC nao restaurado (Sim/Nao recusado ou erro). Parei SEM apagar a pasta do programa nem os dados, para voce tentar de novo. O valor original continua guardado em uac-original.txt.'
                }
                Escrever-Log 'AVISO: UAC nao restaurado e voce pediu para ignorar (-IgnorarFalhaRestaurar). O uac-original.txt fica nos dados (se eles forem mantidos).'
            } else {
                Escrever-Log 'UAC restaurado ao valor original.'
            }
        }
    } else {
        Escrever-Log 'Sem uac-original.txt: nada de UAC para restaurar.'
    }

    # --- 5. Atalhos, entrada NSIS e pasta do programa.
    Remover-AtalhoNovo ([Environment]::GetFolderPath('Desktop')) $programa
    Remover-AtalhoNovo (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs') $programa
    Remover-EntradaNsis $programa

    if (Test-Path -LiteralPath $programa) {
        Conferir-PastaNova $programa 'Pasta do programa'
        Escrever-Log "Removendo a pasta do programa: $programa"
        try {
            Remove-Item -LiteralPath $programa -Recurse -Force -ErrorAction Stop
        } catch {
            Start-Sleep -Seconds 2
            Remove-Item -LiteralPath $programa -Recurse -Force -ErrorAction Stop
        }
        if (Test-Path -LiteralPath $programa) {
            throw "A pasta $programa continua la (arquivo em uso?). Feche o que estiver aberto e rode de novo."
        }
        Escrever-Log 'Pasta do programa removida.'
    } else {
        Escrever-Log 'Pasta do programa ja nao existe (tudo bem).'
    }

    # --- 6. Dados: pergunta, padrao MANTER.
    if (Test-Path -LiteralPath $dados) {
        $apagar = $false
        if ($ApagarDados) { $apagar = $true }
        elseif ($ManterDados) { $apagar = $false }
        else { $apagar = Perguntar-SimNao "Apagar tambem os dados do StarkOS Novo em $dados ? (perfil, configuracoes, login do YouTube dele)" $false }

        if ($apagar) {
            Conferir-PastaNova $dados 'Pasta de dados'
            Remove-Item -LiteralPath $dados -Recurse -Force
            Escrever-Log "Dados removidos: $dados"
        } else {
            Escrever-Log "Dados mantidos em $dados (reinstalar depois reaproveita)."
        }
    } else {
        Escrever-Log 'Pasta de dados nao existe (tudo bem).'
    }

    Escrever-Log 'Pronto. StarkOS Novo desinstalado.'
    Escrever-Log 'O launcher atual (1.42.7), os dados dele, autostart/shell e boot/GRUB nao foram tocados.'
    exit 0
}
catch {
    Escrever-Log "ERRO: $($_.Exception.Message)"
    Escrever-Log 'Desinstalacao interrompida. O launcher atual (1.42.7) nao foi tocado.'
    exit 1
}
