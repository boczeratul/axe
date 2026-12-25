#!/bin/bash
# Pass a booted simulator UDID or omit it to run on the Mac.
set -euo pipefail
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
work=$(mktemp -d /tmp/axe-speech.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
say -v Samantha -o "$work/english.aiff" "Please check the weather in the mountains tomorrow."
say -v Meijia -o "$work/chinese.aiff" "明天請幫我確認臺灣的天氣預報。"
say -v Meijia -o "$work/mixed.aiff" "請幫我 check the calendar 然後安排 meeting。"
sources=(modules/axe-voice/ios/LocalSpeech.swift uitest/Speech/Probe.swift)
run=(env)
if [[ -n "${1:-}" ]]; then
  xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios26.0-simulator "${sources[@]}" -o "$work/probe"
  run=(xcrun simctl spawn "$1")
else
  xcrun swiftc -target arm64-apple-macos26 "${sources[@]}" -o "$work/probe"
fi
status=0
for sample in english chinese mixed; do
  locale=zh-TW
  if [[ "$sample" == english ]]; then locale=en-US; fi
  # Match the recorder's mono, 16 kHz, 16-bit PCM files.
  afconvert -f caff -d LEI16@16000 -c 1 "$work/$sample.aiff" "$work/$sample.caf"
  "${run[@]}" "$work/probe" "$locale" "$work/$sample.caf" || status=1
done
exit "$status"
