# Axe for iPhone and iPad

This Expo app connects to one Axe server. It runs the same TypeScript data hub as Axe Desktop inside Hermes. The iOS build uses local Expo modules for voice input and the screen regions UIKit reserves for a fold, so use a native build instead of Expo Go.

## Build and run

Use a Mac with Node 24, npm, Xcode, an iOS Simulator runtime and CocoaPods. The Release build was tested with Xcode 27.3 and iOS 27.3. From the repository root, run the following commands.

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
export EXPO_NO_TELEMETRY=1
npm ci
cd mobile
npx expo prebuild --platform ios --no-install
(cd ios && pod install)
npx expo run:ios --configuration Release --device
```

Choose a simulator in the device picker. Release bundles JavaScript locally and runs without Metro. For development, omit `--configuration Release`. Rebuild the native app after changing native dependencies or the local module. The generated `ios/` directory is ignored. Keep the default simulator signing so Keychain works.

No development team is configured. To run on your own phone, open `ios/Axe.xcworkspace` in Xcode, select the Axe target, choose your team under Signing & Capabilities and use a bundle identifier your team can sign. Keep the identifier in `app.json` in sync if you regenerate the project. No Expo account or cloud build is required.

## Connect and chat

Enter the server URL and API key, or run `axe token pair` on a trusted machine and open or paste the one-time link. Check the displayed host before tapping Connect. Both Desktop pairing schemes are registered. Use HTTPS outside a trusted local network. A simulator can reach a server on the Mac at `127.0.0.1`. On a phone, use an address reachable from the phone.

The app saves the connection and drafts in the iOS Keychain. To clear them, tap the ellipsis in Chats and choose Disconnect. Disconnect before pairing a different server.

- Search Chats or expand a chat for recent threads. Use the archive button for archived conversations.
- Long-press a message to copy it, quote it, or reply in a thread. Your first reply creates the thread. Use the compose icon in the chat header to start a separate thread.
- Tap a reply count or open the thread browser to switch threads. The thread menu offers rename, archive and unarchive. Tap **Show in chat** to find the root. The app also understands links such as `axe://thread/42` and same-server `/chats/1?thread=42`.
- Use **+** to attach a photo or file. Tap an attachment to preview or share it. A failed send keeps the draft and reuses its idempotency key on retry.

The available width after safe area insets determines the layout. Below 640 points, navigate from list to chat to thread and swipe from the left edge to go back. At 640 points a thread opens alongside the main chat, with a drawer for the list. At 1,000 points the list stays visible. Each conversation keeps its own list and composer as the window changes size.

## Voice input

Tap the microphone in a chat or thread. The red dot, level meter and timer show that recording has started. Tap the checkmark to transcribe or **×** to cancel. You can also cancel during transcription. Speech is appended to your draft. Review or edit the text and tap Send yourself. The app drops clips shorter than one second and silent recordings, and stops automatically just before five minutes.

Tap the chevron next to the microphone to select English, Mandarin, Cantonese, Japanese or Korean. The choice is remembered on the device. The first choice follows the device language when supported, otherwise English. There is no automatic language detection. Mandarin uses the Taiwan model for Traditional Chinese or a Taiwan region. The app also converts Chinese text to the preferred script. Mixed speech can lose words. In a generated Mandarin sample containing “check the calendar” and “meeting”, Apple’s Taiwan dictation model on a Mac kept “Calendar” and “meeting” but missed “check the”.

Audio stays in a temporary file on the device. The app deletes it after transcription, cancellation or failure. Switching conversations, opening a thread, backgrounding and audio interruptions cancel voice input. Folding or rotating keeps the active controls with their draft. If permission is denied, use **Open Settings**.

On iOS 26 and later, Apple’s SpeechAnalyzer uses SpeechTranscriber or an on-device DictationTranscriber when its model is already installed or the newer transcriber is unavailable. If a download is needed, choose **Download & use** and wait for it to finish, then close options and tap the microphone. You can cancel a download. **Release model** drops Axe’s reservation when it has one. iOS manages shared files and decides when to delete them. Earlier iOS versions require speech permission and a recognizer with on-device support. Axe enforces local recognition and never retries over the network. iOS chooses the microphone. Desktop’s model picker, input device picker and keyboard shortcut are unavailable here.

## Test

From the repository root, run the mobile checks.

```sh
npm run typecheck -w mobile
npm run lint -w mobile
npm test -w mobile
```

For the Release UI test, also install the repository's Rust toolchain, Python 3, XcodeGen and GNU coreutils (`brew install xcodegen coreutils`). Use the default simulator settings with the software keyboard enabled.

```sh
./mobile/test-simulator.sh
./mobile/test-simulator.sh iPhone-17 iOS-27-3
```

The default is an iPhone Duo on iOS 27.3. The script builds Axe with `scripts/cargo_shared.sh`, starts an isolated, unauthenticated server on a free loopback port and creates a disposable simulator. It checks connection, Keychain restore, live messages, replies and server-side archive state. On Duo it also checks live updates in both panes and drafts through folding and rotation. The script shuts down the server and deletes its temporary data and simulator on exit. Set `AXE_IOS_DERIVED` to choose the Xcode build cache.

### Voice checks

Run `AXE_IOS_VOICE_TESTS=1 ./mobile/test-simulator.sh` for the conversation test plus microphone denial and language selection in Release. A separate temporary copy uses `uitest/voice-entry.tsx` to drive the real controls with simulated levels and text, including cancel, Done and switching to a thread. The regular app does not import this entry.

On Apple silicon with macOS 26 or later, run `./mobile/test-speech.sh` for a standalone Swift check, or pass a booted iOS 26+ simulator UDID. It generates English, Taiwan Mandarin and mixed clips with `say` and runs the same Swift transcriber as the app. It reports missing models and never downloads one. The iOS 27.3 simulator tested here had no usable models. It eventually listed English as installed but reported no compatible audio formats, and the analyzer rejected the file. The same files worked on macOS.

On a real phone, grant and deny microphone access and, on older iOS, speech recognition. Download, cancel, retry and release a model. With networking off, check each language, Traditional characters and mixed speech. Try a short clip, silence and background noise. While recording, take a call, disconnect AirPods, switch apps, open another chat or thread and change orientation. Check that the microphone indicator goes out on cancellation, temporary recordings disappear and only the intended draft changes.

## Shared code and limits

- `@axe-os/data-hub` owns subscriptions, paging, message and chat state, read cursors and actions. `@axe-os/api-types` supplies types and decoders. The app imports Desktop's shared frame parser, server and pairing validation, voice languages and time limits, and icon. Metro resolves the mobile copy of React for the native renderer.
- The HTTP and WebSocket transport, Keychain storage, navigation, Markdown rendering and touch controls live here. There is no Electron IPC or desktop DOM. iOS handles WebSocket control frames internally. The app pings every 15 seconds and resumes from the last delivered message after 45 seconds without a visible frame, even on a quiet connection.
- Sealed forms, tasks and docs open in the browser, which may require a separate login. There is no embedded node, canvas, settings section or Android build. The server has no APNs support, so the app cannot notify you while closed.
