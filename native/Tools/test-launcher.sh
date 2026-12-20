#!/usr/bin/env bash
# Run after npm ci and npm run build. Only the Unreal client is simulated.
set -euo pipefail
cd -- "$(dirname -- "$0")/../.."
stage=$(mktemp -d "${TMPDIR:-/tmp}/Regicida test.XXXXXXXX")
cleanup() {
    local result=$?
    touch "$stage/host.close" "$stage/guest.close"
    wait || true
    if (( result != 0 )); then
        cat "$stage"/state/*/servidor.log >&2 2>/dev/null || true
    fi
    rm -rf -- "$stage"
}
trap cleanup EXIT

mkdir -p "$stage"/{Linux,server/dist,state,runtime}
cp jogar.sh "$stage/Jogar.sh"
ln -s "$(command -v node)" "$stage/runtime/node"
node_modules/.bin/esbuild server/dist/index.js --bundle --platform=node --target=node18 \
    "--outfile=$stage/server/dist/index.js"

cat > "$stage/Linux/Regicida.sh" <<'CLIENT'
#!/usr/bin/env bash
set -euo pipefail
[[ $(command -v node) == "$PWD/runtime/node" ]]
[[ $# == 6 && $1 == -game && $2 == -nosplash && $3 == "-ServerUrl=$EXPECTED_URL" ]]
[[ $4 == -CourtUltra && $5 == -CourtRTX && $6 == '-UserDir=Client folder' ]]
if [[ $CLIENT == remote ]]; then exit 19; fi
touch "$CLIENT.ready"
until [[ -f "$CLIENT.close" ]]; do sleep .1; done
CLIENT
chmod +x "$stage/Jogar.sh" "$stage/Linux/Regicida.sh"

unset REGICIDA_SERVER REGICIDA_BIN REGICIDA_LAN
export XDG_RUNTIME_DIR="$stage/state"
REGICIDA_PORT=$(node -e 'const s=require("net").createServer(); s.listen(0,"127.0.0.1",()=>{ console.log(s.address().port); s.close(); });')
export REGICIDA_PORT EXPECTED_URL="http://127.0.0.1:$REGICIDA_PORT"
args=(-CourtUltra -CourtRTX '-UserDir=Client folder')
start() {
    CLIENT=$1 timeout -k 5s 60s "$stage/Jogar.sh" "${args[@]}" &
    client_pid=$!
    for _ in {1..250}; do
        if [[ -f "$stage/$1.ready" ]]; then return; fi
        kill -0 "$client_pid" 2>/dev/null || break
        sleep .1
    done
    echo "Launcher failed to start $1" >&2
    return 1
}
check_server() {
    curl --noproxy '*' -fsS --max-time 5 "$EXPECTED_URL/health" | grep -q '"game":"regicida"'
}
wait_for_shutdown() {
    # A socket accepted just before SIGTERM can close before the HTTP reply.
    # Only connection refusal confirms that the listener has actually gone.
    local code
    for _ in {1..100}; do
        code=0
        curl --noproxy '*' -s --max-time 1 "$EXPECTED_URL/health" >/dev/null || code=$?
        case $code in
            7) return 0 ;;
            0|52|55|56) sleep .1 ;;
            *) break ;;
        esac
    done
    echo "Local port still reachable or unexpected response (curl $code)." >&2
    return 1
}

start host
host=$client_pid
check_server
start guest
guest=$client_pid
touch "$stage/host.close"
wait "$host"
check_server
touch "$stage/guest.close"
wait "$guest"
wait_for_shutdown

# A remote launch needs no local bundle and preserves the game's exit code.
rm -- "$stage/server/dist/index.js"
export REGICIDA_SERVER=https://example.invalid
result=0
CLIENT=remote EXPECTED_URL=$REGICIDA_SERVER timeout -k 5s 15s "$stage/Jogar.sh" "${args[@]}" || result=$?
[[ $result == 19 ]]
echo 'Launcher OK (bundled Node, arguments, shared server, shutdown, remote and exit code).'
