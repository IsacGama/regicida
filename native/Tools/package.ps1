#Requires -Version 7.0
param(
    [Parameter(Mandatory)]
    [ValidateNotNullOrEmpty()]
    [string]$OutputDir,
    [ValidateRange(1, 1024)]
    [int]$Jobs = $(if ($env:UE_JOBS) { $env:UE_JOBS } else { 2 }),
    [ValidateRange(1, 1024)]
    [int]$CookCores = $(if ($env:UE_COOK_CORES) { $env:UE_COOK_CORES } else { 8 })
)

$ErrorActionPreference = 'Stop'
$native = Split-Path -Parent $PSScriptRoot
$root = Split-Path -Parent $native
$project = Join-Path $native 'Regicida.uproject'
$out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir)
if ((Test-Path -LiteralPath $out) -and (Get-ChildItem -LiteralPath $out -Force | Select-Object -First 1)) {
    throw "Escolha uma pasta vazia para o pacote. A pasta $out já contém arquivos."
}
if (-not $env:UE_ROOT) { throw 'Defina UE_ROOT com a pasta da Unreal Engine 5.7.4 para Windows.' }
$uat = Join-Path (Get-Item -LiteralPath $env:UE_ROOT).FullName 'Engine/Build/BatchFiles/RunUAT.bat'

Push-Location -LiteralPath $root
try {
    & (Join-Path $PSScriptRoot 'prepare.ps1') -Jobs $Jobs
    [void][IO.Directory]::CreateDirectory($out)
    $uatArgs = @(
        '-WaitForUATMutex', 'BuildCookRun', "-project=$project", '-noP4', '-platform=Win64',
        '-clientconfig=Shipping', '-build', '-cook', '-map=/Engine/Maps/Entry', '-stage', '-pak',
        '-prereqs', "-stagingdirectory=$out", '-unattended', '-nocompileeditor', '-nodebuginfo', '-utf8output',
        "-ubtargs=-MaxParallelActions=$Jobs -NoUBA",
        "-AdditionalCookerOptions=-corelimit=$CookCores -ini:Engine:[DevOptions.Shaders]:PercentageUnusedShaderCompilingThreads=65"
    )
    & $uat @uatArgs
    if ($LASTEXITCODE) { throw "Falha ao empacotar Regicida para Win64 ($LASTEXITCODE)." }

    & npm.cmd run build
    if ($LASTEXITCODE) { throw 'Falha na compilação do cliente web e do servidor.' }
    $server = Join-Path $out 'server/dist/index.js'
    & ./node_modules/.bin/esbuild.cmd server/dist/index.js --bundle --platform=node --target=node18 "--outfile=$server"
    if ($LASTEXITCODE) { throw 'Falha ao empacotar o servidor local.' }
    [void][IO.Directory]::CreateDirectory((Join-Path $out 'client'))
    Copy-Item -LiteralPath 'client/dist' -Destination (Join-Path $out 'client') -Recurse
    Copy-Item -LiteralPath 'Jogar.ps1', 'native/Guia.md' -Destination $out
    # Keep cmd.exe line endings independent of the checkout's autocrlf setting.
    $launcher = (Get-Content -LiteralPath 'Jogar.cmd' -Raw) -replace '\r?\n', "`r`n"
    Set-Content -LiteralPath (Join-Path $out 'Jogar.cmd') -Value $launcher -NoNewline -Encoding ascii

    foreach ($path in 'Windows/Regicida.exe', 'Windows/Regicida/Binaries/Win64/Regicida-Win64-Shipping.exe',
                       'server/dist/index.js', 'client/dist/index.html', 'Jogar.cmd', 'Jogar.ps1', 'Guia.md') {
        if (-not (Get-Item -LiteralPath (Join-Path $out $path)).Length) { throw "Arquivo vazio no pacote: $path." }
    }
    Write-Host "Para abrir a mesa, execute $(Join-Path $out 'Jogar.cmd')"
} finally {
    Pop-Location
}
