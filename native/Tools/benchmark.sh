#!/usr/bin/env bash
# Run a complete Linux Shipping match through Jogar.sh. Each run has an
# independent user directory so it cannot overwrite an existing player's data.
set -euo pipefail
if (( $# < 2 )); then
    echo 'Uso: benchmark.sh PASTA_DO_PACOTE PASTA_DE_TESTE [raster|rt|video] [largura] [altura]' >&2
    exit 2
fi
game=$(realpath "$1")/Jogar.sh
out=$(realpath -m "$2")
type=${3:-raster}
w=${4:-3840}
h=${5:-2160}
[[ -x $game ]] || { echo "Lançador ausente em $game" >&2; exit 1; }
mkdir -p "$out"
run=$(mktemp -d "$out/$type-XXXXXXXX")
echo "Pasta de teste $run"
args=(-RenderOffscreen -Unattended -NoAnalytics -NoP4 -ForceRes "-ResX=$w" "-ResY=$h" "-UserDir=$run/" -CourtTest -CourtBenchmark -CourtUltra)
if [[ ${COURT_TIMING_ONLY:-0} == 1 && $type != video ]]; then args+=(-CourtNoCaptures);fi
case "$type" in
    raster) args+=(-CourtDetails) ;;
    rt) args+=(-CourtDetails -CourtRTX) ;;
    video) args+=(-CourtVideoCheck -CourtRTX) ;;
    *) echo "Tipo desconhecido $type" >&2; exit 2 ;;
esac
unset REGICIDA_LAN REGICIDA_SERVER REGICIDA_BIN
# Use an available loopback port, never a real match.
export REGICIDA_PORT=$(node -e 'const s=require("net").createServer(); s.listen(0,"127.0.0.1",()=>{ console.log(s.address().port); s.close(); });')
ulimit -c 0
timeout --foreground --kill-after=20s 300s "$game" "${args[@]}" > "$run/game.log" 2>&1 || {
    result=$?; tail -c 950 "$run/game.log"; exit "$result";
}
saved="$run/Saved"
report="$saved/benchmark.txt"
cat "$report"
grep -q "last_width=$w last_height=$h" "$report"
if [[ $type == video ]]; then
    grep -q 'preview=1 restored=1' "$saved/video-test.txt"
    test -s "$saved/Screenshots/video.png"
else
    grep -q 'FINISHED 36 tiles, 3 players, 3 rounds, 3 votes' "$saved/court-host.txt"
    if [[ ${COURT_TIMING_ONLY:-0} == 1 ]]; then
        grep -q '^game .*captures=0' "$report"
    else
        for name in menu expansao noite coroacao fim;do
            size=$(magick identify -format '%wx%h' "$saved/Screenshots/$name.png")
            [[ "$size" == "${w}x${h}" ]] || { echo "Resolução inesperada em $name ($size)" >&2; exit 1; }
        done
    fi
    if [[ $type == rt ]]; then
        grep -q 'ray_tracing_available=1 ray_shadows_active=1' "$report"
    else
        grep -q 'ray_shadows_active=0' "$report"
    fi
fi
echo "Regicida $type OK"
