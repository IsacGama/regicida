#Requires -Version 7.0
# Run after npm ci and npm run build. Only the Unreal executable is simulated.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$stage = Join-Path ([IO.Path]::GetTempPath()) "Regicida test $([guid]::NewGuid())"
$clients = [Collections.Generic.List[Diagnostics.Process]]::new()
$external = $null
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source

function Start-Client($Name, $Remote = '') {
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.UseShellExecute = $false
    $info.WorkingDirectory = $root
    $info.Environment['CI'] = 'true'
    $info.Environment['REGICIDA_PORT'] = "$port"
    $info.Environment['REGICIDA_SERVER'] = $Remote
    $info.Environment['REGICIDA_LAN'] = '0'
    $info.Environment['SIGNAL'] = "$stage/$Name"
    foreach ($key in 'TMP', 'TEMP', 'TMPDIR') { $info.Environment[$key] = $stage }
    if ($IsWindows) {
        $info.FileName = $env:ComSpec
        $info.Arguments = '/d /c ""{0}\Jogar.cmd" -CourtUltra -CourtRTX "-UserDir=Client folder""' -f $stage
    } else {
        $info.FileName = Join-Path $PSHOME 'pwsh'
        $info.Arguments = '-NoProfile -File "{0}/Jogar.ps1" -CourtUltra -CourtRTX "-UserDir=Client folder"' -f $stage
    }
    $process = [Diagnostics.Process]::Start($info)
    $clients.Add($process)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (!(Test-Path -LiteralPath "$stage/$Name.ready")) {
        if ($process.HasExited -or $timer.Elapsed.TotalSeconds -gt 35) { throw "Client $Name failed to start." }
        Start-Sleep -Milliseconds 150
    }
    $url = if ($Remote) { $Remote } else { "http://127.0.0.1:$port" }
    $received = [IO.File]::ReadAllLines("$stage/$Name")
    if (($received -join '|') -ne "-game|-nosplash|-ServerUrl=$url|-CourtUltra|-CourtRTX|-UserDir=Client folder") {
        throw "Incorrect arguments for $Name [$received]"
    }
    return $process
}

function Close-Client($Name) {
    [IO.File]::WriteAllText("$stage/$Name.close", '')
}

function Expect-Exit($Process, $Code) {
    if (!$Process.WaitForExit(15000) -or $Process.ExitCode -ne $Code) {
        throw "Expected exit code $Code. Actual result $($Process.ExitCode)."
    }
}

function Assert-Online {
    $data = Invoke-RestMethod "http://127.0.0.1:$port/health" -NoProxy -TimeoutSec 5
    if ($data.game -ne 'regicida' -or $data.status -ne 'ok') { throw 'Server failed its health check.' }
}

function Assert-Closed {
    $client = [Net.Sockets.TcpClient]::new()
    try { $client.Connect('127.0.0.1', $port) }
    catch [Net.Sockets.SocketException] { return }
    finally { $client.Dispose() }
    throw 'The launcher left a server running.'
}

try {
    foreach ($dir in 'Windows', 'server/dist', 'runtime') {
        [void][IO.Directory]::CreateDirectory((Join-Path $stage $dir))
    }
    Copy-Item -LiteralPath "$root/Jogar.cmd", "$root/Jogar.ps1" -Destination $stage
    $tool = if ($IsWindows) { 'esbuild.cmd' } else { 'esbuild' }
    & "$root/node_modules/.bin/$tool" "$root/server/dist/index.js" --bundle --platform=node --target=node18 "--outfile=$stage/server/dist/index.js"
    if ($LASTEXITCODE) { throw 'Server bundle failed.' }
    $exe = "$stage/Windows/Regicida.exe"
    if ($IsWindows) {
        @'
using System;
using System.IO;
using System.Threading;
class Client {
    public static int Main(string[] args) {
        string file = Environment.GetEnvironmentVariable("SIGNAL");
        File.WriteAllLines(file, args);
        File.WriteAllText(file + ".ready", "");
        for (int i = 0; i < 600 && !File.Exists(file + ".close"); ++i) Thread.Sleep(100);
        return file.EndsWith("remote") ? 19 : 0;
    }
}
'@ | Set-Content -LiteralPath "$stage/Client.cs" -Encoding ascii
        # The .NET Framework compiler parses forward slashes as switch prefixes.
        Push-Location -LiteralPath $stage
        try {
            & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo '/out:Windows\Regicida.exe' Client.cs
            if ($LASTEXITCODE) { throw 'Fixture build failed.' }
        } finally {
            Pop-Location
        }
    } else {
        @'
#!/bin/sh
printf '%s\n' "$@" > "$SIGNAL"
touch "$SIGNAL.ready"
n=0
while [ ! -e "$SIGNAL.close" ] && [ "$n" -lt 600 ]; do sleep .1; n=$((n+1)); done
case "$SIGNAL" in *remote) exit 19 ;; esac
exit 0
'@ | Set-Content -LiteralPath $exe -Encoding ascii
        chmod +x $exe
    }
    $socket = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $socket.Start()
    $port = $socket.LocalEndpoint.Port
    $socket.Stop()

    # Use the system Node first, then the bundled runtime.
    $owner = Start-Client owner
    $guest = Start-Client guest
    Close-Client owner
    Start-Sleep -Milliseconds 1200
    Assert-Online
    Close-Client guest
    Expect-Exit $guest 0
    Expect-Exit $owner 0
    Assert-Closed

    if ($IsWindows) { Copy-Item -LiteralPath $node -Destination "$stage/runtime/node.exe" }
    else { [void](New-Item -ItemType SymbolicLink -Path "$stage/runtime/node.exe" -Target $node) }
    $bundled = Start-Client bundled
    Assert-Online
    Close-Client bundled
    Expect-Exit $bundled 0
    Assert-Closed

    # A server started independently must survive the local launcher's exit.
    $info = [Diagnostics.ProcessStartInfo]::new($node, 'server/dist/index.js')
    $info.UseShellExecute = $false
    $info.WorkingDirectory = $stage
    $info.Environment['PORT'] = "$port"
    $info.Environment['REGICIDA_BIND'] = '127.0.0.1'
    $external = [Diagnostics.Process]::Start($info)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        try { Assert-Online; break }
        catch {
            if ($external.HasExited -or $timer.Elapsed.TotalSeconds -gt 15) { throw }
            Start-Sleep -Milliseconds 200
        }
    }
    $joined = Start-Client joined
    Close-Client joined
    Expect-Exit $joined 0
    Assert-Online
    $external.Kill()
    $external.WaitForExit()
    Assert-Closed

    Remove-Item -LiteralPath "$stage/server/dist/index.js"
    $remote = Start-Client remote 'https://example.invalid'
    Close-Client remote
    Expect-Exit $remote 19
    Assert-Closed
    Write-Host 'Launcher OK (local, simultaneous clients, bundled Node, shared server, remote, arguments and exit code).'
} finally {
    foreach ($name in 'owner', 'guest', 'bundled', 'joined', 'remote') { Close-Client $name }
    foreach ($process in $clients) {
        if (!$process.WaitForExit(15000)) { $process.Kill($true) }
        $process.Dispose()
    }
    if ($external) {
        if (!$external.HasExited) { $external.Kill(); $external.WaitForExit() }
        $external.Dispose()
    }
    Remove-Item -LiteralPath $stage -Recurse -Force
}
