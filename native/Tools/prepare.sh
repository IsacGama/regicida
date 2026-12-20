#!/usr/bin/env bash
set -eu
ulimit -c 0
cd "$(dirname "$0")/.."
ue=${UE_ROOT:-"$HOME/JellyGoNova/UE_5.7"}
engine="$ue/Engine"
project="$PWD/Regicida.uproject"
build="$engine/Build/BatchFiles/Linux/Build.sh"
editor="$engine/Binaries/Linux/UnrealEditor-Cmd"
if [[ ! -x "$editor" || ! -f "$build" ]]; then
    echo "Defina UE_ROOT com a instalação Linux da Unreal Engine 5.7.4." >&2
    exit 1
fi
export DOTNET_CLI_TELEMETRY_OPTOUT=1
bash "$build" RegicidaEditor Linux Development -Project="$project" -WaitMutex -NoHotReloadFromIDE -MaxParallelActions="${UE_JOBS:-2}" -NoUBA
tiles=../client/public/assets/tiles
if [[ ! -s Content/Court/M_Enamel.uasset || Tools/materials.py -nt Content/Court/M_Enamel.uasset ||
      Tools/optics.mjs -nt Content/Court/hall.uasset || ! -s Content/Court/grain_data.uasset ||
      ! -s Content/Court/patina_data.uasset ||
      "$tiles/front_tile.png" -nt Content/Court/front_tile.uasset ||
      "$tiles/back_tile.png" -nt Content/Court/back_tile.uasset || "${1:-}" == --materials ]]; then
    # The web's front_tile.png is a 2894 x 2893 JPEG. Use real PNGs with a
    # full mip chain, without changing the originals or committing duplicates.
    mkdir -p Intermediate/CourtArt
    node Tools/optics.mjs Intermediate/CourtArt
    for side in front_tile back_tile; do
        magick "$tiles/$side.png" -resize '1024x1024!' -strip -depth 8 "PNG24:Intermediate/CourtArt/$side.png"
    done
    "$editor" "$project" -run=pythonscript "-script=$PWD/Tools/materials.py" -ini:Engine:[SystemSettings]:Interchange.FeatureFlags.Import.SyncToBrowser=0 -NullRHI -NoSound -NoSplash -Unattended -NoP4 -NoAnalytics -stdout -FullStdOutLogOutput
fi
for asset in M_Enamel M_Paper M_Gold M_Oak M_Vertex M_Glow atlas night walnut avondale bearh drave gantis halvern naghar front_tile back_tile hall grain_data patina_data; do
    test -s "Content/Court/$asset.uasset" || { echo "Falha na criação de $asset" >&2; exit 2; }
done
