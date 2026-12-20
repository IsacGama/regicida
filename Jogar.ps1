#Requires -Version 5.1
# Regicida para Windows. O pacote inclui a mesa local e o cliente da Unreal.
$ErrorActionPreference = 'Stop'

function Test-Table([string] $Url) {
    $request = [Net.WebRequest]::Create("$Url/health")
    $request.Proxy = $null
    $request.AllowAutoRedirect = $false
    $request.Timeout = 3000
    $request.ReadWriteTimeout = 3000
    try {
        $response = $request.GetResponse()
    } catch [Net.WebException] {
        if ($_.Exception.Status -eq 'ConnectFailure' -or
            $_.Exception.GetBaseException().SocketErrorCode -eq 'ConnectionRefused') { return $false }
        throw "A porta de $Url não responde como Regicida. Confira REGICIDA_PORT."
    }
    try {
        $reader = [IO.StreamReader]::new($response.GetResponseStream())
        $data = $reader.ReadToEnd() | ConvertFrom-Json
        if ($data.game -ne 'regicida' -or $data.status -ne 'ok') {
            throw "A porta de $Url está em uso por outro serviço. Confira REGICIDA_PORT."
        }
        return $true
    } finally {
        $response.Dispose()
    }
}

function Start-Table([string] $Port) {
    $node = Join-Path $PSScriptRoot 'runtime/node.exe'
    if (!(Test-Path -LiteralPath $node -PathType Leaf)) {
        $installed = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (!$installed) { throw 'Extraia também a pasta runtime ou instale o Node.js.' }
        $node = $installed.Source
    }
    if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'server/dist/index.js') -PathType Leaf)) {
        throw 'Servidor ausente. Extraia o pacote inteiro antes de jogar.'
    }
    $start = [Diagnostics.ProcessStartInfo]::new($node, 'server/dist/index.js')
    $start.WorkingDirectory = $PSScriptRoot
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.EnvironmentVariables['PORT'] = $Port
    $start.EnvironmentVariables['REGICIDA_BIND'] = if ($env:REGICIDA_LAN -eq '1') { '0.0.0.0' } else { '127.0.0.1' }
    return [Diagnostics.Process]::Start($start)
}

# A trava de início serializa a escolha do servidor. A de janelas é compartilhada
# até o último cliente fechar, mesmo quando o primeiro jogador sai antes.
function Open-Lock([string] $Path, [IO.FileShare] $Share, [Diagnostics.Process] $UntilExit) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (!$UntilExit -or !$UntilExit.HasExited) {
        try {
            return [IO.File]::Open($Path, 'OpenOrCreate', 'ReadWrite', $Share)
        } catch [IO.IOException] {
            if (!$UntilExit -and $timer.Elapsed.TotalSeconds -gt 45) { throw }
            Start-Sleep -Milliseconds 200
        }
    }
}

# ProcessStartInfo.ArgumentList ainda não existe no Windows PowerShell 5.1.
function Quote-Argument([string] $Value) {
    if ($Value -and $Value -notmatch '[\s"]') { return $Value }
    return '"' + ($Value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}

$owned = $null
$lease = $null
$code = 1
try {
    $exe = Join-Path $PSScriptRoot 'Windows/Regicida.exe'
    if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {
        throw 'Windows/Regicida.exe ausente. Extraia o pacote inteiro antes de jogar.'
    }

    $url = $env:REGICIDA_SERVER
    if (!$url) {
        $port = if ($env:REGICIDA_PORT) { $env:REGICIDA_PORT } else { '3097' }
        if ($port -notmatch '^[1-9][0-9]{0,4}$' -or [int]$port -gt 65535) { throw 'REGICIDA_PORT inválida.' }
        $url = "http://127.0.0.1:$port"
        $runtime = Join-Path ([IO.Path]::GetTempPath()) "Regicida-$port"
        $startup = Open-Lock "$runtime.start" None
        try {
            $lease = Open-Lock "$runtime.windows" ReadWrite
            if (!(Test-Table $url)) {
                $owned = Start-Table $port
                $timer = [Diagnostics.Stopwatch]::StartNew()
                do {
                    if ($owned.WaitForExit(150) -or $timer.Elapsed.TotalSeconds -gt 30) {
                        throw "Falha ao iniciar o servidor em $url. Confira REGICIDA_PORT e a pasta runtime."
                    }
                } until (Test-Table $url)
            }
        } finally {
            $startup.Dispose()
        }
    }

    Write-Host "Regicida — servidor $url"
    $options = @('-game', '-nosplash', "-ServerUrl=$url") + $args
    $line = ($options | ForEach-Object { Quote-Argument $_ }) -join ' '
    $start = [Diagnostics.ProcessStartInfo]::new($exe, $line)
    $start.WorkingDirectory = Split-Path -Parent $exe
    $start.UseShellExecute = $false
    $game = [Diagnostics.Process]::Start($start)
    $game.WaitForExit()
    $code = $game.ExitCode
    $game.Dispose()
    if ($code -ne 0) { [Console]::Error.WriteLine("Regicida encerrou com código $code.") }
} catch {
    [Console]::Error.WriteLine("Regicida — $($_.Exception.Message)")
} finally {
    if ($lease) { $lease.Dispose() }
    if ($owned) {
        $last = Open-Lock "$runtime.windows" None $owned
        try {
            if (!$owned.HasExited) {
                $owned.Kill()
                $owned.WaitForExit()
            }
        } finally {
            if ($last) { $last.Dispose() }
            $owned.Dispose()
        }
    }
}
exit $code
