#Requires -Version 7.0
param(
    [ValidateRange(1, 1024)]
    [int]$Jobs = $(if ($env:UE_JOBS) { $env:UE_JOBS } else { 2 })
)

$ErrorActionPreference = 'Stop'
if (-not $env:UE_ROOT) { throw 'Defina UE_ROOT com a pasta da Unreal Engine 5.7.4 para Windows.' }
$engine = Join-Path (Get-Item -LiteralPath $env:UE_ROOT).FullName 'Engine'
$build = Join-Path $engine 'Build/BatchFiles/Build.bat'
$editor = Join-Path $engine 'Binaries/Win64/UnrealEditor-Cmd.exe'
$native = Split-Path -Parent $PSScriptRoot
$project = Join-Path $native 'Regicida.uproject'
$art = Join-Path $native 'Intermediate/CourtArt'
$tiles = Join-Path (Split-Path -Parent $native) 'client/public/assets/tiles'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'

& $build RegicidaEditor Win64 Development "-Project=$project" -WaitMutex -NoHotReloadFromIDE "-MaxParallelActions=$Jobs" -NoUBA
if ($LASTEXITCODE) { throw "Falha ao compilar RegicidaEditor ($LASTEXITCODE)." }

# Generate from the tracked art on each release, even on a reused build machine.
[void][IO.Directory]::CreateDirectory($art)
& node (Join-Path $PSScriptRoot 'optics.mjs') $art
if ($LASTEXITCODE) { throw 'Falha ao gerar relevo e iluminação.' }
foreach ($side in 'front_tile', 'back_tile') {
    $image = Join-Path $tiles "$side.png"
    $texture = Join-Path $art "$side.png"
    & magick $image -resize '1024x1024!' -strip -depth 8 "PNG24:$texture"
    if ($LASTEXITCODE) { throw "Falha ao preparar a textura $side." }
}

# The commandlet parses -Script="..." itself and treats backslashes as escapes.
$scriptPath = (Join-Path $PSScriptRoot 'materials.py').Replace('\', '/')
$editorArgs = @(
    ('"{0}"' -f $project), '-run=pythonscript', ('-Script="{0}"' -f $scriptPath),
    '-ini:Engine:[SystemSettings]:Interchange.FeatureFlags.Import.SyncToBrowser=0',
    '-NullRHI', '-NoSound', '-NoSplash', '-Unattended', '-NoP4', '-NoAnalytics', '-stdout', '-FullStdOutLogOutput'
)
$result = Start-Process -FilePath $editor -ArgumentList $editorArgs -Wait -PassThru -NoNewWindow
if ($result.ExitCode) { throw "Falha ao importar a arte da mesa ($($result.ExitCode))." }

$assets = @(
    'M_Enamel', 'M_Paper', 'M_Gold', 'M_Oak', 'M_Vertex', 'M_Glow', 'atlas', 'night', 'walnut',
    'avondale', 'bearh', 'drave', 'gantis', 'halvern', 'naghar', 'front_tile', 'back_tile',
    'hall', 'grain_data', 'patina_data'
)
foreach ($name in $assets) {
    $asset = Get-Item -LiteralPath (Join-Path $native "Content/Court/$name.uasset")
    if (-not $asset.Length) { throw "Recurso vazio após a importação de $name." }
}
