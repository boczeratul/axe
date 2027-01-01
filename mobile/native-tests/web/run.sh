#!/bin/bash
# Run against an iOS simulator build and a local axe with its portal embedded.
set -euo pipefail
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}" DO_NOT_TRACK=1
app=$(cd "${1:?Pass the simulator .app directory}" && pwd)
cd "$(dirname "$0")"
work=$(mktemp -d /tmp/axe-web.XXXXXXXX)
device=
server=
relay=
cleanup() {
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" 2>/dev/null || true
    xcrun simctl delete "$device"
  fi
  for pid in "$relay" "$server"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  rm -rf "$work"
}
trap cleanup EXIT
xcrun swiftc ../../modules/axe-web/ios/Origin.swift main.swift -o "$work/unit"
"$work/unit"
ln -s "${AXE_BIN:-$(command -v axe)}" "$work/axe"
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
env -i HOME="$work" PATH=/usr/bin:/bin DO_NOT_TRACK=1 AXE_CONFIG="$work/config.toml" \
  AXE_DB="$work/fixture.db" AXE_SERVER="http://127.0.0.1:$port" "$work/axe" server \
  --listen "127.0.0.1:$port" >"$work/server.log" 2>&1 &
server=$!
curl -fsS --retry 10 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$port/healthz" >/dev/null
python3 -B fixture.py "$work" "$port" &
relay=$!
for _ in {1..200}; do
  if [[ -s "$work/relay" ]]; then break; fi
  sleep .1
done
export TEST_RUNNER_APP_UNDER_TEST=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
export TEST_RUNNER_FIXTURE_PORT=$(cat "$work/relay") TEST_RUNNER_OUTSIDE_PORT=$(cat "$work/outside-port")
export TEST_RUNNER_FIXTURE_KEY=$(cat "$work/key") TEST_RUNNER_DETAILED="${DETAILED:-1}"
device=$(xcrun simctl create "web-$$" "com.apple.CoreSimulator.SimDeviceType.${DEVICE:-iPhone-18-Pro}" \
  "com.apple.CoreSimulator.SimRuntime.${RUNTIME:-iOS-27-3}")
xcrun simctl bootstatus "$device" -b
export TEST_RUNNER_DARK="${DARK:-0}"
if [[ "$TEST_RUNNER_DARK" == 1 ]]; then
  xcrun simctl ui "$device" appearance dark
else
  xcrun simctl ui "$device" appearance light
fi
xcrun simctl install "$device" "$app"
cp -R Tests project.yml "$work"
cd "$work"
xcodegen generate
xcodebuild test -scheme Check -destination "id=$device" -derivedDataPath "$work/derived" \
  -parallel-testing-enabled NO -resultBundlePath "${RESULT:-$work/pages.xcresult}"
grep -q '^GET / - cookie$' requests
grep -q '^POST /api/session-end - cookie$' requests
grep -q '^clean$' outside
! grep -Eq '^(leak|redirected)$' outside || exit 1
if [[ "$TEST_RUNNER_DETAILED" == 1 ]]; then
  # Initial session, one automatic renewal, manual recovery and manual sign-in.
  [[ $(grep -c '^POST /api/session key -$' requests) == 4 ]]
  grep -q '^GET /tunnel/auth key -$' requests
  grep -q '^GET /redirect - cookie$' requests
  grep -q '^GET /api/tasks - cookie$' requests
  grep -q '^GET /file-checks - cookie$' requests
  html=$(cat html-hash)
  grep -q "^GET /api/blobs/$html key -$" requests
  if grep -Eq "^GET /(api/blobs|b)/$html.* cookie$" requests; then exit 1; fi
fi
[[ $(sqlite3 fixture.db "SELECT count(*) FROM tokens WHERE kind='session' AND revoked_at IS NULL") == 0 ]]
echo "Outside origin clean. All fixture sessions revoked."
