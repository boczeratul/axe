#!/bin/bash
# Run the full suite with a fresh simulator and a disposable server.
set -euo pipefail
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
if [ "$#" != 2 ]; then
    echo "Usage: $0 <simulator-device-type> <simulator-runtime>" >&2
    exit 2
fi
work=$(mktemp -d)
server_pid=
device=
cleanup() {
    if [ -n "${server_pid:-}" ]; then
        kill "$server_pid" 2>/dev/null || true
        wait "$server_pid" 2>/dev/null || true
    fi
    if [ -n "${device:-}" ]; then
        xcrun simctl shutdown "$device" 2>/dev/null || true
        xcrun simctl delete "$device"
    fi
    rm -rf "$work"
}
trap cleanup EXIT
if [ -n "${FIXTURE_BINARY:-}" ]; then
    cp "$FIXTURE_BINARY" "$work/axe"
else
    # macOS ships flock(2) but may lack the command used by cargo_shared.sh.
    if ! command -v flock >/dev/null; then
        cat >"$work/flock" <<'PYTHON'
#!/usr/bin/env python3
import fcntl, sys
try:
    fcntl.flock(int(sys.argv[-1]), fcntl.LOCK_EX | (fcntl.LOCK_NB if "-n" in sys.argv else 0))
except BlockingIOError:
    sys.exit(1)
PYTHON
        chmod +x "$work/flock"
    fi
    (cd .. && PATH="$work:$(brew --prefix coreutils)/libexec/gnubin:$PATH" scripts/cargo_shared.sh build --locked --bin axe)
    cp "${XDG_CACHE_HOME:-$HOME/.cache}/axe-target/debug/axe" "$work/axe"
fi
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
address="127.0.0.1:$port"
fixture=(env -i HOME="$work" PATH=/usr/bin:/bin AXE_CONFIG="$work/config.toml"
         AXE_DB="$work/test.db" AXE_SERVER="http://$address" "$work/axe")
"${fixture[@]}" server --no-auth --listen "$address" >"$work/server.log" 2>&1 &
server_pid=$!
for _ in {1..100}; do
    kill -0 "$server_pid" || { cat "$work/server.log"; exit 1; }
    if curl -fs "http://$address/healthz" >/dev/null; then break; fi
    sleep 0.1
done
curl -fsS "http://$address/healthz" >/dev/null
"${fixture[@]}" bot add meadow
"${fixture[@]}" chat send meadow "Welcome"
device=$(xcrun simctl create "axe-ios-test-$$" "$1" "$2")
xcodegen generate
TEST_RUNNER_AXE_FIXTURE_PORT="$port" xcodebuild test -scheme Axe \
    -destination "id=$device" -parallel-testing-enabled NO
