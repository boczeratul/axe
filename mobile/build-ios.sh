#!/bin/bash
# Build a local Release app. Only the device path can request provisioning.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "Axe: $*" >&2; exit 1; }
case "$#:${1:-}:${2:-}" in
  1:simulator:|1:device:|2:device:--build-only) ;;
  *) fail "Usage: ./mobile/build-ios.sh simulator | device [--build-only]" ;;
esac

[[ $(uname -s) == Darwin ]] || fail "Use a Mac with macOS and Xcode."
if [[ -z ${DEVELOPER_DIR:-} && -d /Applications/Xcode.app ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
if ! xcodebuild -version >/dev/null 2>&1 || ! xcrun --sdk iphoneos --show-sdk-path >/dev/null 2>&1; then
  fail "Install full Xcode from the Mac App Store and add iOS in Settings > Components. For a custom location set DEVELOPER_DIR to Xcode.app/Contents/Developer."
fi
xcodebuild -checkFirstLaunchStatus >/dev/null 2>&1 ||
  fail "Open Xcode, accept the license and finish installing components."
if [[ $(node -v 2>/dev/null || true) != v24.* ]] || ! npm -v >/dev/null 2>&1; then
  fail "Install Node.js 24 with npm from https://nodejs.org/ and put it first on PATH."
fi
pod --version >/dev/null 2>&1 ||
  fail "Install CocoaPods with 'brew install cocoapods' and check 'pod --version'."

runtime_help="Install an iOS Simulator runtime in Xcode > Settings > Components."
xcrun simctl list runtimes available -j | node -e '
  const { runtimes } = JSON.parse(require("fs").readFileSync(0));
  process.exit(runtimes.some(r => r.isAvailable && r.name.startsWith("iOS ")) ? 0 : 1);
' || fail "$runtime_help"

unset AXE_IOS_BUNDLE_ID
bundle=io.axe-os.mobile
if [[ $1 == simulator ]]; then
  # Prefer a running iPhone, then the newest installed iOS runtime.
  target=$(xcrun simctl list devices available -j | node -e '
    const { devices } = JSON.parse(require("fs").readFileSync(0));
    const phones = Object.keys(devices).filter(k => k.includes(".iOS-"))
      .sort((a,b) => b.localeCompare(a, "en", {numeric: true}))
      .flatMap(k => devices[k]).filter(d => d.deviceTypeIdentifier.includes(".iPhone-"));
    const id = process.env.SIMULATOR_UDID;
    const phone = id ? phones.find(d => d.udid === id) : phones.find(d => d.state === "Booted") ?? phones[0];
    if (phone) console.log(phone.udid);
  ')
  [[ -n $target ]] || fail "No matching iPhone Simulator. Create one in Xcode or check SIMULATOR_UDID with 'xcrun simctl list devices available'."
  platform=iphonesimulator
  options=(-destination "platform=iOS Simulator,id=$target")
else
  [[ ${TEAM_ID:-} =~ ^[A-Z0-9]{10}$ ]] || fail "Set TEAM_ID to your 10-character Apple development team ID."
  [[ ${BUNDLE_ID:-} =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] &&
    [[ $(echo "$BUNDLE_ID" | tr '[:upper:]' '[:lower:]') != io.axe-os.mobile ]] ||
    fail "Set BUNDLE_ID to a unique reverse-domain ID you control. The simulator ID belongs to upstream."
  bundle=$BUNDLE_ID
  export AXE_IOS_BUNDLE_ID=$bundle
  target=$(xcrun xcdevice list | node -e '
    const devices = JSON.parse(require("fs").readFileSync(0));
    const phones = devices.filter(d => !d.simulator && d.available && d.modelCode?.startsWith("iPhone")
      && (!process.env.DEVICE_UDID || d.identifier === process.env.DEVICE_UDID));
    if (phones.length === 1) console.log(phones[0].identifier);
  ')
  [[ -n $target ]] || fail "Connect and unlock one iPhone, trust this Mac and enable Developer Mode. For multiple phones set DEVICE_UDID from Xcode."
  platform=iphoneos
  options=(-destination "platform=iOS,id=$target" "DEVELOPMENT_TEAM=$TEAM_ID" CODE_SIGN_STYLE=Automatic)
  if [[ ${2:-} != --build-only ]]; then
    options+=(-allowProvisioningUpdates -allowProvisioningDeviceRegistration)
  fi
fi

export EXPO_NO_TELEMETRY=1 COCOAPODS_DISABLE_STATS=true
npm ci --no-audit --no-fund
cd mobile
CI=1 npx expo prebuild --platform ios --no-install --no-clean
(cd ios && pod install)
# Check the generated app target before letting Xcode register anything.
ids=$(sed -nE 's/^[[:space:]]*PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;.*/\1/p' ios/Axe.xcodeproj/project.pbxproj | sort -u)
[[ $ids == "$bundle" ]] || fail "Unexpected generated bundle ID. Move mobile/ios aside and run again."

derived=${AXE_IOS_DERIVED:-"$PWD/.expo/DerivedData"}
mkdir -p "$derived"
log="$derived/build.log"
echo "Building Axe for $platform (log in $log)"
if ! NODE_ENV=production xcodebuild -workspace ios/Axe.xcworkspace -scheme Axe \
  -configuration Release -derivedDataPath "$derived" "${options[@]}" ONLY_ACTIVE_ARCH=YES build >"$log" 2>&1; then
  grep -m 10 'error:' "$log" >&2 || tail -20 "$log" >&2
  fail "Xcode build failed. See $log for details."
fi
app="$derived/Build/Products/Release-$platform/Axe.app"
[[ $(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist") == "$bundle" ]] ||
  fail "Built app has an unexpected bundle ID."
echo "Built $app"
if [[ $1 == simulator ]]; then
  xcrun simctl bootstatus "$target" -b
  xcrun simctl install "$target" "$app"
  xcrun simctl launch --terminate-running-process "$target" "$bundle"
  developer=${DEVELOPER_DIR:-$(xcode-select -p)}
  if [[ -d "$developer/../Applications/DeviceHub.app" ]]; then
    open "$developer/../Applications/DeviceHub.app"
  else
    open -a Simulator
  fi
else
  codesign --verify --deep --strict "$app"
  if [[ ${2:-} != --build-only ]]; then
    xcrun devicectl device install app --device "$target" "$app"
    xcrun devicectl device process launch --device "$target" --terminate-existing "$bundle"
  fi
fi
