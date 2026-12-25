#!/bin/bash
# Build and exercise the real app without using a configured Axe instance.
set -euo pipefail
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export EXPO_NO_TELEMETRY=1
work=$(mktemp -d /tmp/axe-ios.XXXXXXXX)
device=
server=
cleanup() {
  if [[ -n "$server" ]]; then
    kill "$server" 2>/dev/null || true
    wait "$server" 2>/dev/null || true
  fi
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" 2>/dev/null || true
    xcrun simctl delete "$device"
  fi
  rm -rf "$work"
}
trap cleanup EXIT

# cargo_shared uses GNU du and a lock on an inherited descriptor.
if ! command -v flock >/dev/null; then
  cat >"$work/flock" <<'PY'
#!/usr/bin/env python3
import fcntl, sys
flags = fcntl.LOCK_EX
if "-n" in sys.argv:
    flags |= fcntl.LOCK_NB
try:
    fcntl.flock(int(sys.argv[-1]), flags)
except BlockingIOError:
    sys.exit(1)
PY
  chmod +x "$work/flock"
fi
(cd .. && PATH="$work:$(brew --prefix coreutils)/libexec/gnubin:$PATH" scripts/cargo_shared.sh build --locked --bin axe)
cp "${XDG_CACHE_HOME:-$HOME/.cache}/axe-target/debug/axe" "$work/axe"
port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
url="http://127.0.0.1:$port"
fixture() {
  env -i HOME="$work" PATH=/usr/bin:/bin AXE_CONFIG="$work/config.toml" \
    AXE_DB="$work/fixture.db" AXE_SERVER="$url" "$work/axe" "$@"
}
# Background the binary itself so the trap owns its PID.
env -i HOME="$work" PATH=/usr/bin:/bin AXE_CONFIG="$work/config.toml" \
  AXE_DB="$work/fixture.db" AXE_SERVER="$url" "$work/axe" server --no-auth \
  --listen "127.0.0.1:$port" >"$work/server.log" 2>&1 &
server=$!
for _ in {1..100}; do
  if curl -fs "$url/healthz" >/dev/null; then break; fi
  sleep 0.1
done
curl -fsS "$url/healthz" >/dev/null
fixture bot add cedar
fixture chat send cedar "Welcome"

device=$(xcrun simctl create "axe-ios-test-$$" \
  "com.apple.CoreSimulator.SimDeviceType.${1:-iPhone-Duo}" \
  "com.apple.CoreSimulator.SimRuntime.${2:-iOS-27-3}")
xcrun simctl boot "$device"
if [[ ! -d ios/Axe.xcworkspace ]]; then
  CI=1 npx expo prebuild --platform ios --no-install
  (cd ios && pod install)
fi
derived="${AXE_IOS_DERIVED:-/tmp/axe-ios-derived}"
NODE_ENV=production xcodebuild -workspace ios/Axe.xcworkspace -scheme Axe -configuration Release \
  -derivedDataPath "$derived" -destination "id=$device" ONLY_ACTIVE_ARCH=YES build
xcrun simctl install "$device" "$derived/Build/Products/Release-iphonesimulator/Axe.app"
cd uitest
xcodegen generate
check() {
  TEST_RUNNER_FIXTURE_PORT="$port" xcodebuild test -scheme Check -destination "id=$device" \
    -derivedDataPath "$derived-check" -parallel-testing-enabled NO -only-testing:Check/ChatTests/"$1"
}
check testConversation
if [[ "${AXE_IOS_VOICE_TESTS:-}" == 1 ]]; then
  xcrun simctl privacy "$device" revoke microphone io.axe-os.mobile
  check testVoiceDenied
  # Bundle the UI fixture separately. Leave the Release product untouched.
  cd ..
  cp -R "$derived/Build/Products/Release-iphonesimulator/Axe.app" "$work/Axe.app"
  NODE_ENV=production npx expo export:embed --platform ios --dev false \
    --entry-file uitest/voice-entry.tsx --bundle-output "$work/Axe.app/main.jsbundle"
  codesign --force --sign - "$work/Axe.app"
  xcrun simctl install "$device" "$work/Axe.app"
  cd uitest
  check testVoiceControls
fi
