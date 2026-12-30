#!/bin/bash
# Build and exercise the real app without using a configured Axe instance.
set -euo pipefail
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export EXPO_NO_TELEMETRY=1
work=$(mktemp -d /tmp/axe-ios.XXXXXXXX)
device=
server=
relay=
tests=(-only-testing:Check/ChatTests/testBadge -only-testing:Check/ChatTests/testExternalAnswers -only-testing:Check/ChatTests/testListSizing -only-testing:Check/ChatTests/testMarkdownFrames -only-testing:Check/ChatTests/testTodos -only-testing:Check/ChatTests/testReferences -only-testing:Check/ChatTests/testThreadInsets -only-testing:Check/ChatTests/testWidthWhileHeld -only-testing:Check/ChatTests/testWidthReadingPosition -only-testing:Check/ChatTests/testSidebar -only-testing:Check/ChatTests/testDrawerRoutes -only-testing:Check/ChatTests/testHistory -only-testing:Check/ChatTests/testCollapse -only-testing:Check/ChatTests/testConversation -only-testing:Check/ChatTests/testBubbleLayout)
auth_flag=--no-auth
mode=${1:-}
if [[ "$mode" == --files ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testTextAttachments)
elif [[ "$mode" == --margins ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testThreadMargins)
elif [[ "$mode" == --column ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testStatusColumn)
elif [[ "$mode" == --refresh ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testTodoRefresh)
elif [[ "$mode" == --rail ]]; then
  shift
  set -- "${1:-iPad-Pro-13-inch-M5-12GB}" "${2:-iOS-27-3}"
  tests=(-only-testing:Check/ChatTests/testRail)
elif [[ "$mode" == --composer ]]; then
  shift
  set -- "${1:-iPad-Pro-13-inch-M5-12GB}" "${2:-iOS-27-3}"
  tests=(-only-testing:Check/ChatTests/testComposerReset)
elif [[ "$mode" == --keyboard ]]; then
  shift
  set -- "${1:-iPad-Pro-13-inch-M5-12GB}" "${2:-iOS-27-3}"
  tests=(-only-testing:Check/ChatTests/testCommandReturn -only-testing:Check/ChatTests/testTelegramCard)
elif [[ "$mode" == --card ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testTelegramCard)
elif [[ "$mode" == --widgets ]]; then
  shift
  : "${AXE_WIDGET_FIXTURES:?Set to directory containing the two public manifests and bundles}"
  : "${AXE_WIDGET_MAP_DOC:?Set to the document path read by the supplied service map widget}"
  tests=(-only-testing:Check/ChatTests/testStoreWidgets)
  export TEST_RUNNER_FIXTURE_WIDGETS=1
  auth_flag=
elif [[ "$mode" == --overviews ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testOverviews -only-testing:Check/ChatTests/testThreadCanvas)
  export TEST_RUNNER_FIXTURE_OVERVIEWS=1
  auth_flag=
elif [[ "$mode" == --canvas ]]; then
  shift
  tests=(-only-testing:Check/ChatTests/testBrowser -only-testing:Check/ChatTests/testBoardFailure -only-testing:Check/ChatTests/testCanvas -only-testing:Check/ChatTests/testPortal)
  auth_flag=
  (cd .. && NEXT_TELEMETRY_DISABLED=1 npm -w web run build && touch crates/axe-server/src/web.rs)
fi
cleanup() {
  if [[ -n "$relay" ]]; then
    kill "$relay" 2>/dev/null || true
    wait "$relay" 2>/dev/null || true
  fi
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
if [[ -n "${AXE_IOS_SERVER_BIN:-}" ]]; then
  cp "$AXE_IOS_SERVER_BIN" "$work/axe"
else
(cd .. && PATH="$work:$(brew --prefix coreutils)/libexec/gnubin:$PATH" scripts/cargo_shared.sh build --locked --bin axe)
cp "${XDG_CACHE_HOME:-$HOME/.cache}/axe-target/debug/axe" "$work/axe"
fi
port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
url="http://127.0.0.1:$port"
fixture() {
  env -i HOME="$work" PATH=/usr/bin:/bin AXE_CONFIG="$work/config.toml" \
    AXE_DB="$work/fixture.db" AXE_SERVER="$url" "$work/axe" "$@"
}
# Background the binary itself so the trap owns its PID.
env -i HOME="$work" PATH=/usr/bin:/bin AXE_CONFIG="$work/config.toml" \
  AXE_DB="$work/fixture.db" AXE_SERVER="$url" "$work/axe" server $auth_flag \
  --listen "127.0.0.1:$port" >"$work/server.log" 2>&1 &
server=$!
for _ in {1..100}; do
  if curl -fs "$url/healthz" >/dev/null; then break; fi
  sleep 0.1
done
curl -fsS "$url/healthz" >/dev/null
if [[ -z "$auth_flag" || "$mode" == --refresh ]]; then
  python3 -B uitest/fixture.py "$work" "$port" "$mode" &
  relay=$!
  for _ in {1..400}; do
    if [[ -s "$work/relay" ]]; then break; fi
    sleep 0.1
  done
  port=$(cat "$work/relay")
  export TEST_RUNNER_FIXTURE_KEY=$(cat "$work/key")
else
  image=$(fixture blob add ../desktop/build/icons/512x512.png)
  export TEST_RUNNER_FIXTURE_IMAGE="$image"
  fixture bot add cedar
  fixture chat send cedar "Welcome"
  fixture bot add birch
  fixture chat send birch "Second chat"
  if [[ "$mode" == --files ]]; then
    printf '# 海岸步道\n\n請帶 **雨衣**。\n\n' > "$work/路線.md"
    for i in {1..35}; do echo "- 第 $i 站，沿著海岸向北走。" >> "$work/路線.md"; done
    echo '集合時間 09:30 **碼頭**' > "$work/集合.txt"
    for file in "$work/路線.md" "$work/集合.txt"; do
      fixture chat send 1 --file "$file"
      thread="$work/週末${file##*/}"
      printf '%s\n' "$(cat "$file")" '週末出發' > "$thread"
      # Store these bytes first as generic data, as a picker without MIME information can do.
      curl -fsS -H 'Content-Type: application/octet-stream' --data-binary "@$thread" "$url/api/blobs" >/dev/null
      fixture chat send 1 --thread 1 --file "$thread"
    done
  fi
  if [[ "$mode" == --composer ]]; then
    sqlite3 "$work/fixture.db" <<'SQL'
CREATE TRIGGER reject_draft BEFORE INSERT ON chat_messages
WHEN NEW.text = 'A' || char(10) || 'B'
BEGIN SELECT RAISE(ABORT, 'Fixture send failure'); END;
SQL
  fi
  if [[ "$mode" == --card || "$mode" == --keyboard ]]; then
    sqlite3 "$work/fixture.db" <<'SQL'
INSERT INTO bot_messages(id,bot_id,direction,chat_id,message_id,kind,text,at)
SELECT 92,id,'out',10,51,'text','<b>Coastal walk</b>
Save a copy of the route before leaving.
<pre><code class="language-sh">mkdir -p maps
cd maps &amp;&amp; ls -la</code></pre>
<a href="https://example.org/trails">Open the trail guide</a>',datetime('now') FROM bots WHERE name='birch';
SQL
  fi
fi

device=$(xcrun simctl create "axe-ios-test-$$" \
  "com.apple.CoreSimulator.SimDeviceType.${1:-iPhone-Duo}" \
  "com.apple.CoreSimulator.SimRuntime.${2:-iOS-27-3}")
xcrun simctl boot "$device"
if [[ "$mode" == --margins && -n "${AXE_IOS_CONTENT_SIZE:-}" ]]; then
  xcrun simctl bootstatus "$device" -b
  xcrun simctl ui "$device" content_size "$AXE_IOS_CONTENT_SIZE"
fi
if [[ "$mode" == --keyboard || "$mode" == --composer ]]; then
  xcrun simctl bootstatus "$device" -b
  xcrun simctl ui "$device" appearance dark
  if [[ "$mode" == --composer ]]; then
    xcrun simctl addmedia "$device" ../desktop/build/icons/512x512.png
  fi
  xcrun clang -fobjc-arc -framework Foundation uitest/keyboard.m -o "$work/keyboard"
fi
if [[ ! -d ios/Axe.xcworkspace ]]; then
  CI=1 npx expo prebuild --platform ios --no-install
  (cd ios && pod install)
fi
derived="${AXE_IOS_DERIVED:-$work/derived}"
NODE_ENV=production xcodebuild -workspace ios/Axe.xcworkspace -scheme Axe -configuration Release \
  -derivedDataPath "$derived" -destination "id=$device" ONLY_ACTIVE_ARCH=YES build
xcrun simctl install "$device" "$derived/Build/Products/Release-iphonesimulator/Axe.app"
if [[ "$mode" == --overviews ]]; then
  xcrun simctl privacy "$device" revoke microphone io.axe-os.mobile
fi
cd uitest
xcodegen generate
TEST_RUNNER_FIXTURE_PORT="$port" xcodebuild test -scheme Check -destination "id=$device" \
  -derivedDataPath "$derived/check" -parallel-testing-enabled NO "${tests[@]}" | while IFS= read -r line; do
    printf '%s\n' "$line"
    if [[ ( "$mode" == --keyboard || "$mode" == --composer ) && "$line" == AXE_FIXTURE_KEY\ * ]]; then
      "$work/keyboard" "$device" "${line##* }"
    fi
  done
if [[ "$mode" == --keyboard ]]; then
  # The seeded chats are 1 and 2. The new thread is 3. Count all new owner sends.
  sent=$(sqlite3 "$work/fixture.db" "SELECT chat_id,text FROM chat_messages WHERE sender='owner' AND id > 2 ORDER BY id")
  [[ "$sent" == $'3|Ridge\n1|Trail\nMap\n2|> Reserve a table?\n\nReserved' ]]
elif [[ "$mode" == --overviews ]]; then
  while read -r hash; do grep -q "^GET /api/blobs/$hash key -$" "$work/requests"; done <"$work/widget-hashes"
  if grep -q '/widget-' "$work/requests"; then exit 1; fi
elif [[ "$mode" == --canvas ]]; then
  # Two fresh connections, one automatic recovery and one manual sign-in.
  [[ $(grep -c '^POST /api/session key -$' "$work/requests") == 4 ]]
  grep -q '^GET /redirect - cookie$' "$work/requests"
  grep -q '^GET /api/tasks - cookie$' "$work/requests"
  grep -q '^POST /api/session-end - cookie$' "$work/requests"
  # Blob navigations must only reach the native file loader, never the portal.
  html=$(cat "$work/html-hash")
  grep -q "^GET /api/blobs/$html key -$" "$work/requests"
  if grep -Eq "^GET /(api/blobs|b)/$html.* cookie$" "$work/requests"; then exit 1; fi
  grep -q '^GET /file-checks - cookie$' "$work/requests"
  # No session lookup during the file checks, even after a sheet closes.
  # Later Back navigations revisit this page between signed-in portal routes.
  awk '/^GET \/file-checks / { files=1 }
       /^GET \/routines / { exit 0 }
       files && /^GET \/api\/session / { exit 1 }' "$work/requests"
  grep -q '^clean$' "$work/outside"
  if grep -qE '^(leak|redirected)$' "$work/outside"; then exit 1; fi
  [[ $(sqlite3 "$work/fixture.db" "SELECT count(*) FROM tokens WHERE kind='session' AND revoked_at IS NULL") == 0 ]]
  echo "Signed in and recovered once, outside request clean, redirects refused, all fixture sessions revoked."
fi
check() {
  TEST_RUNNER_FIXTURE_PORT="$port" xcodebuild test -scheme Check -destination "id=$device" \
    -derivedDataPath "$derived-check" -parallel-testing-enabled NO -only-testing:Check/ChatTests/"$1"
}
if [[ -n "$auth_flag" && "${AXE_IOS_VOICE_TESTS:-}" == 1 ]]; then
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
  sqlite3 "$work/fixture.db" "INSERT INTO channels(bot_id,kind,username,state,created_at,updated_at)
    SELECT id,'telegram','TrailFixtureBot','active',datetime('now'),datetime('now') FROM bots WHERE name='birch'"
  sqlite3 "$work/fixture.db" "INSERT INTO bot_messages(id,bot_id,direction,chat_id,message_id,kind,text,at)
    SELECT 91,id,'out',10,50,'text','Shall we meet by the trail map for lunch?',datetime('now') FROM bots WHERE name='birch'"
  check testTelegramLink
fi
