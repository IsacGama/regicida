#!/usr/bin/env bash
# Regicida • lançador Linux
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
cd "$root"

falhar() { printf 'Regicida — %s\n' "$*" >&2; exit 1; }

if [[ -x $root/Linux/Regicida.sh && -z ${REGICIDA_BIN:-} ]]; then
    REGICIDA_BIN="$root/Linux/Regicida.sh"
fi
if [[ -x "$root/runtime/node" && -x "$root/Linux/Regicida.sh" ]]; then
    export PATH="$root/runtime:$PATH"
elif ! command -v node >/dev/null && [[ -d "$HOME/.nvm/versions/node" ]]; then
    versao=$(ls -1 "$HOME/.nvm/versions/node" | sort -V | tail -1)
    export PATH="$HOME/.nvm/versions/node/$versao/bin:$PATH"
fi
if [[ -n ${REGICIDA_BIN:-} ]]; then
    cliente=("$REGICIDA_BIN")
else
    ue_root=${UE_ROOT:-"$HOME/JellyGoNova/UE_5.7"}
    cliente=("$ue_root/Engine/Binaries/Linux/UnrealEditor" "$root/native/Regicida.uproject")
    [[ -f ${cliente[1]} ]] || falhar "Projeto ausente em ${cliente[1]}."
fi
[[ -f ${cliente[0]} && -x ${cliente[0]} ]] || falhar "Executável ausente em ${cliente[0]}. Confira UE_ROOT ou REGICIDA_BIN."

# Um /health genérico não basta para identificar uma instância do jogo.
servidor_regicida() {
    if [[ -x "$root/Linux/Regicida.sh" ]]; then
        curl --noproxy '*' -fs --max-time 5 "$url/health" | grep -q '"game":"regicida"'
        return
    fi
    node - "$url" <<'JS'
const { io } = require("socket.io-client");
const client = io(process.argv[2], { transports: ["websocket"], reconnection: false });
const timeout = setTimeout(() => process.exit(1), 3500);
client.on("connect", () => client.emit("list_rooms"));
client.on("connect_error", () => process.exit(1));
client.on("room_list", rooms => {
  clearTimeout(timeout);
  client.disconnect();
  process.exitCode = Array.isArray(rooms) ? 0 : 1;
});
JS
}

preparar_servidor() {
    if [[ -x "$root/Linux/Regicida.sh" && -s "$root/server/dist/index.js" ]]; then return; fi
    if [[ ! -d node_modules ]]; then
        npm ci --no-audit --no-fund
    fi
    [[ -x node_modules/.bin/tsc ]] || falhar "Dependências incompletas. Execute npm ci na raiz."
    local pacote
    for pacote in shared server; do
        local alvo="$pacote/dist/index.js"
        if [[ ! -f $alvo || $pacote/tsconfig.json -nt $alvo || tsconfig.base.json -nt $alvo ||
              shared/dist/index.js -nt $alvo ||
              -n $(find "$pacote/src" -name '*.ts' -newer "$alvo" -print -quit) ]]; then
            npm run build -w "$pacote" -- --noEmitOnError
        fi
    done
}

iniciar_servidor() {
    preparar_servidor
    # Cada lançador segura uma trava compartilhada no descritor 8. O processo
    # abaixo espera a última janela sair antes de encerrar o próprio filho.
    (
        exec 8>&- 9>&-
        trap '' INT HUP
        exec 7>"$runtime/janelas"
        PORT=$porta REGICIDA_BIND=$bind node server/dist/index.js 7>&- &
        filho=$!
        flock -x 7
        if [[ $(jobs -pr) == "$filho" ]]; then
            kill -TERM "$filho" 2>/dev/null || :
        fi
        wait "$filho" || :
    ) </dev/null >"$runtime/servidor.log" 2>&1 &

    if curl --noproxy '*' -fs --max-time 3 --retry-connrefused --retry 90 \
            --retry-delay 1 --retry-max-time 90 "$url/health" >/dev/null; then
        servidor_regicida && return
    fi
    falhar "Não foi possível iniciar em $url. Confira $runtime/servidor.log ou altere REGICIDA_PORT."
}

url=${REGICIDA_SERVER:-}
if [[ -z $url ]]; then
    porta=${REGICIDA_PORT:-3097}
    [[ $porta =~ ^[1-9][0-9]{0,4}$ && $porta -le 65535 ]] || falhar "REGICIDA_PORT inválida."
    bind=127.0.0.1
    if [[ ${REGICIDA_LAN:-0} == 1 ]]; then bind=0.0.0.0; fi
    url="http://127.0.0.1:$porta"
    for comando in node curl flock; do
        command -v "$comando" >/dev/null || falhar "Instale $comando para hospedar uma partida local."
    done
    runtime="${XDG_RUNTIME_DIR:-/tmp}/regicida-$UID-$porta"
    mkdir -m 700 -p -- "$runtime"
    [[ -O $runtime && ! -L $runtime ]] || falhar "Diretório de execução inválido."
    exec 9>"$runtime/inicio" 8>"$runtime/janelas"
    flock -x 9
    flock -s 8
    if curl --noproxy '*' -s --max-time 2 "$url/health" >/dev/null; then
        servidor_regicida || falhar "A porta $porta não responde como Regicida. Use REGICIDA_PORT para escolher outra."
    else
        iniciar_servidor
    fi
    flock -u 9
    exec 9>&-
fi

printf 'Regicida — servidor %s\n' "$url"
# O jogo escolhe o modo nativo na primeira execução e restaura o último modo
# confirmado nas demais. Argumentos explícitos valem só para esta sessão.
video=()
modo=0 tamanho=0 teste=0
for arg in "$@"; do
    case "${arg,,}" in
        -res=*) modo=1 tamanho=1 ;;
        -resx=*|-resy=*) tamanho=1 ;;
        -windowed|-fullscreen) modo=1 ;;
        -renderoffscreen) teste=1 ;;
    esac
done
if (( teste && !tamanho )); then
    # O SDL virtual pode anunciar uma tela de 0 × 0 com -ForceRes.
    video+=(-ResX=1920 -ResY=1080)
fi
if (( !modo && (tamanho || teste) )); then video+=(-windowed); fi
if (( !teste )) && [[ ${XDG_SESSION_TYPE:-} == wayland && ! -v SDL_VIDEO_WAYLAND_SCALE_TO_DISPLAY ]]; then
    # A janela SDL da UE 5.7 não pede HIGH_PIXEL_DENSITY. No Wayland, solicite
    # pixels físicos só para o jogo, sem trocar o driver ou a escala do desktop.
    export SDL_VIDEO_WAYLAND_SCALE_TO_DISPLAY=1
fi
# Mantenha a trava no lançador. Processos auxiliares da Unreal podem sobreviver ao jogo.
"${cliente[@]}" -game -nosplash "-ServerUrl=$url" "${video[@]}" "$@" 8>&-
