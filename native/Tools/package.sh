#!/usr/bin/env bash
# Stage a single portable Linux tree. No duplicate archive or editor.
set -eu
ulimit -c 0
cd "$(dirname "$0")/../.."
root="$PWD"
out=$(realpath -m "${1:-$root/native/Saved/Package}")
ue=${UE_ROOT:-"$HOME/JellyGoNova/UE_5.7"}
export DOTNET_CLI_TELEMETRY_OPTOUT=1
if [[ ! -f native/Content/Court/M_Enamel.uasset ]]; then native/Tools/prepare.sh; fi
mkdir -p "$out"
bash "$ue/Engine/Build/BatchFiles/RunUAT.sh" BuildCookRun \
    "-project=$root/native/Regicida.uproject" -noP4 -platform=Linux -clientconfig=Shipping \
    -build -cook -map=/Engine/Maps/Entry -stage -pak "-stagingdirectory=$out" \
    -unattended -nocompileeditor -nodebuginfo -utf8output \
    "-ubtargs=-MaxParallelActions=${UE_JOBS:-2} -NoUBA" \
    "-AdditionalCookerOptions=-corelimit=5 -ini:Engine:[DevOptions.Shaders]:PercentageUnusedShaderCompilingThreads=80"
test -x "$out/Linux/Regicida.sh"
npm run build
mkdir -p "$out/server/dist" "$out/client/dist"
node_modules/.bin/esbuild server/dist/index.js --bundle --platform=node --target=node18 --outfile="$out/server/dist/index.js"
cp -a --reflink=auto client/dist/. "$out/client/dist/"
cp jogar.sh "$out/Jogar.sh"
cp native/Guia.md "$out/Guia.md"
chmod +x "$out/Jogar.sh"
echo "Para abrir a mesa: $out/Jogar.sh"
